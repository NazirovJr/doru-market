import { AUTH_CLIENT_HEADER, type AuthBrowserClient } from '@dorutj/contracts'
import { useAuthStore } from '@/shared/api/auth-store'
import {
  parseRefreshPayload,
  type ParsedRefreshPayload,
  type RefreshResponseBody,
} from '@/shared/api/refresh-response'

/**
 * `http-client.ts` (DTJ-166) — тонкая обёртка над fetch, единственный слой, которому разрешено
 * делать сетевые запросы (`docs/architecture/clean-architecture.md` §5: «fetch/axios внутри
 * компонента запрещён — только через слой api»). Портировано из
 * `apps/web/src/shared/api/http-client.ts` (EP-01, DTJ-028) — ТОТ ЖЕ контракт `/auth/otp/*` и
 * `/auth/refresh` (DTJ-166 «Технический контекст»). TODO(EP-18): вынести в общий пакет, когда
 * появится shared http-слой для всех фронтендов (см. DTJ-166 «Риски»).
 *
 * Интерсептор: 401 с кодом `TOKEN_EXPIRED` → `POST /auth/refresh` РОВНО ОДИН РАЗ → повтор
 * исходного запроса. Повторный `401` после рефреша (или неуспешный рефреш) → редирект на
 * `/login`, БЕЗ повторного рефреша — защита от бесконечного цикла (критерий приёмки 3 DTJ-166,
 * веб-эквивалент dio-интерцептора мобильных клиентов, `SRS-API-035`).
 *
 * Отличие от `apps/web`: там редирект на `/login` — заглушка (`TODO(DTJ-028.5+)`, только
 * `console.warn` + очистка стора). Здесь редирект РЕАЛЬНЫЙ (критерий приёмки 3 требует именно
 * редирект, не заглушку) — через `window.location.assign`, а не `router.navigate(...)`:
 * `shared/api` не имеет права импортировать `app/router` (правило `fe-shared-is-lowest`,
 * `.dependency-cruiser.cjs` §5) — жёсткая навигация браузера остаётся единственным способом
 * инициировать переход отсюда, не нарушая направление зависимостей фронтенда.
 *
 * Refresh-токен живёт в HttpOnly-cookie (`X-Auth-Client`), здесь его не видно.
 *
 * `VITE_API_BASE_URL` — безопасный дефолт `http://localhost:3000` вместо fail-fast `apps/web`
 * (см. `vite.config.ts`, комментарий про паттерн `apps/admin`).
 */

const HTTP_STATUS_UNAUTHORIZED = 401
const TOKEN_EXPIRED_ERROR_CODE = 'TOKEN_EXPIRED'
const AUTH_PATH_PREFIX = '/api/v1/auth/'
const AUTH_REFRESH_PATH = `${AUTH_PATH_PREFIX}refresh`
const AUTH_LOGOUT_PATH = `${AUTH_PATH_PREFIX}browser/logout`
const AUTH_CLIENT: AuthBrowserClient = 'pharmacy'
const SESSION_LOCK_NAME = `dorutj.session.${AUTH_CLIENT}`
const LOGIN_PATH = '/login'
const DEFAULT_API_BASE_URL = 'http://localhost:3000'

const TENANT_SLUG_HEADER = 'X-Tenant-Slug'

interface ClientEnv {
  readonly apiBaseUrl: string
  /** Только dev: на localhost Host не резолвит тенанта, слот задаётся явно (`VITE_TENANT_SLUG`). */
  readonly tenantSlug: string | null
}

function getClientEnv(): ClientEnv {
  const raw: unknown = import.meta.env.VITE_API_BASE_URL
  const slug: unknown = import.meta.env.VITE_TENANT_SLUG
  return {
    apiBaseUrl: typeof raw === 'string' && raw.length > 0 ? raw : DEFAULT_API_BASE_URL,
    tenantSlug: typeof slug === 'string' && slug.length > 0 ? slug : null,
  }
}

function withTenantHeader(headers: Headers): Headers {
  const { tenantSlug } = getClientEnv()
  if (tenantSlug !== null) {
    headers.set(TENANT_SLUG_HEADER, tenantSlug)
  }
  return headers
}

type HttpClientOptions = RequestInit

interface ApiErrorBody {
  readonly error?: { readonly code?: string }
}

async function readErrorCode(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.clone().json()) as ApiErrorBody
    return body.error?.code
  } catch {
    return undefined
  }
}

async function isTokenExpired(response: Response): Promise<boolean> {
  if (response.status !== HTTP_STATUS_UNAUTHORIZED) {
    return false
  }
  return (await readErrorCode(response)) === TOKEN_EXPIRED_ERROR_CODE
}

function buildHeaders(init?: HeadersInit): Headers {
  const headers = new Headers(init)
  const accessToken = useAuthStore.getState().accessToken
  if (accessToken !== null) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }
  return withTenantHeader(headers)
}

/** Эндпоинтам auth называем приложение и разрешаем cookie: refresh-токен живёт в HttpOnly-cookie. */
function withAuthClient(path: string, init: RequestInit & { readonly headers: Headers }): RequestInit {
  if (!path.startsWith(AUTH_PATH_PREFIX)) {
    return init
  }
  init.headers.set(AUTH_CLIENT_HEADER, AUTH_CLIENT)
  return { ...init, credentials: 'include' }
}

function performRequest(path: string, init: HttpClientOptions): Promise<Response> {
  const url = `${getClientEnv().apiBaseUrl}${path}`
  // eslint-disable-next-line no-restricted-globals -- этот файл И ЕСТЬ разрешённый слой api (§5).
  return fetch(url, withAuthClient(path, { ...init, headers: buildHeaders(init.headers) }))
}

function applyRefreshResult(parsed: ParsedRefreshPayload): void {
  const { user, setSession, setAccessToken } = useAuthStore.getState()
  const resolvedUser = parsed.user ?? user
  if (resolvedUser === null) {
    setAccessToken(parsed.accessToken)
  } else {
    setSession({ accessToken: parsed.accessToken, user: resolvedUser })
  }
}

/** POST на эндпоинт auth с пустым телом: всё нужное серверу — в cookie. */
function postAuth(path: string): Promise<Response> {
  const headers = withTenantHeader(new Headers({ 'Content-Type': 'application/json' }))
  // eslint-disable-next-line no-restricted-globals -- см. performRequest.
  return fetch(
    `${getClientEnv().apiBaseUrl}${path}`,
    withAuthClient(path, { method: 'POST', headers, body: '{}' }),
  )
}

/**
 * Вкладки делят одну cookie, а сервер принимает повторно предъявленный refresh-токен за кражу и отзывает
 * сессию. Поэтому обращения к cookie из разных вкладок идут по очереди; без Web Locks (не HTTPS) — как есть.
 */
async function withSessionLock(task: () => Promise<boolean>): Promise<boolean> {
  const locks = (navigator as { readonly locks?: LockManager }).locks
  return locks === undefined ? task() : locks.request(SESSION_LOCK_NAME, task)
}

/** Сколько раз пользователь вышел: refresh, начатый до выхода, не должен воскресить сессию. */
let logoutCount = 0

/** `POST /api/v1/auth/refresh` по HttpOnly-cookie: обновляет стор, при 401 очищает его. */
async function refreshAccessToken(): Promise<boolean> {
  const logoutCountAtStart = logoutCount
  try {
    const response = await postAuth(AUTH_REFRESH_PATH)
    if (!response.ok) {
      // 429 и 5xx — временный отказ: сервер сессию не отзывал, забывать вход нельзя.
      if (response.status === HTTP_STATUS_UNAUTHORIZED) useAuthStore.getState().clear()
      return false
    }
    const parsed = parseRefreshPayload((await response.json()) as RefreshResponseBody)
    if (parsed === null || logoutCount !== logoutCountAtStart) {
      return false
    }
    applyRefreshResult(parsed)
    return true
  } catch {
    return false
  }
}

async function closeServerSession(): Promise<boolean> {
  const response = await postAuth(AUTH_LOGOUT_PATH)
  return response.ok
}

/**
 * Выход: интерфейс сразу гостевой, сервер отзывает сессию по cookie в фоне. Если сети нет, cookie
 * останется, но без сохранённого профиля приложение её не использует.
 */
export function logout(): void {
  logoutCount += 1
  useAuthStore.getState().clear()
  withSessionLock(closeServerSession).catch(() => false)
}

/** Реальный редирект (критерий приёмки 3) — очищаем стор, чтобы AuthGuard не увидел протухшую
 * сессию, и уводим браузер на /login жёсткой навигацией (см. JSDoc файла). */
function redirectToLogin(): void {
  useAuthStore.getState().clear()
  window.location.assign(LOGIN_PATH)
}

/** Дедупликация параллельных refresh'ей: несколько 401 TOKEN_EXPIRED одновременно ждут ОДИН
 * общий `POST /auth/refresh`, а не гонку ротации refresh-токена. */
let inFlightRefresh: Promise<boolean> | null = null

function refreshAccessTokenOnce(): Promise<boolean> {
  inFlightRefresh ??= withSessionLock(refreshAccessToken).finally(() => {
    inFlightRefresh = null
  })
  return inFlightRefresh
}

async function requestWithAuthRetry(
  path: string,
  init: HttpClientOptions,
  alreadyRetried: boolean,
): Promise<Response> {
  // accessToken живёт только в памяти: после перезагрузки страницы есть лишь сохранённый user — обновляем
  // сессию до первого запроса, иначе он уйдёт без Authorization и получит 401 без TOKEN_EXPIRED.
  const state = useAuthStore.getState()
  if (!alreadyRetried && state.accessToken === null && state.user !== null) {
    if (!(await refreshAccessTokenOnce())) {
      redirectToLogin()
    }
  }
  const response = await performRequest(path, init)
  if (!(await isTokenExpired(response))) {
    return response
  }
  // Второй 401 TOKEN_EXPIRED подряд (уже после одного refresh+повтора) — редирект БЕЗ повторного
  // рефреша, иначе неуспешный рефреш уводит клиент в бесконечный цикл.
  if (alreadyRetried) {
    redirectToLogin()
    return response
  }

  const refreshed = await refreshAccessTokenOnce()
  if (!refreshed) {
    redirectToLogin()
    return response
  }

  return requestWithAuthRetry(path, init, true)
}

export function httpRequest(path: string, init: HttpClientOptions = {}): Promise<Response> {
  return requestWithAuthRetry(path, init, false)
}

/**
 * `HttpError` — код ошибки для маппинга в `login-flow.model.errorCodeToI18nKey`.
 * `details` — опциональная программно-читаемая часть ошибки (см. apps/web, тот же контракт).
 */
export class HttpError extends Error {
  public readonly status: number
  public readonly code: string
  public readonly details: unknown

  constructor(
    status: number,
    code: string,
    options?: { readonly message?: string | undefined; readonly details?: unknown },
  ) {
    super(options?.message ?? code)
    this.name = 'HttpError'
    this.status = status
    this.code = code
    this.details = options?.details
  }
}

// Непрозрачная форма meta конверта — не типизируем конкретной формой пагинации, чтобы shared-слой не знал о форме ответа одного эндпоинта.
export type JsonMeta = Readonly<Record<string, unknown>>

interface SuccessEnvelope<T> {
  readonly data: T
  readonly meta?: JsonMeta
}
interface ErrorEnvelope {
  readonly error: { readonly code: string; readonly message?: string; readonly details?: unknown }
}

function isSuccessEnvelope<T>(value: unknown): value is SuccessEnvelope<T> {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  return 'data' in value
}

function isErrorEnvelope(value: unknown): value is ErrorEnvelope {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const err = (value as { error?: unknown }).error
  if (typeof err !== 'object' || err === null) {
    return false
  }
  return typeof (err as { code?: unknown }).code === 'string'
}

function parseResponseBody(text: string, path: string, status: number): unknown {
  if (text.length === 0) {
    return null
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(status, 'INVALID_RESPONSE', { message: `Invalid JSON from ${path}` })
  }
}

export interface JsonEnvelopeResult<T> {
  readonly data: T
  readonly meta: SuccessEnvelope<T>['meta']
}

export async function requestJsonEnvelope<T>(
  path: string,
  init: HttpClientOptions = {},
): Promise<JsonEnvelopeResult<T>> {
  const headers = new Headers(init.headers)
  // FormData-тело — boundary расставляет fetch сам, ручной Content-Type сломал бы парсинг.
  const isFormDataBody = init.body instanceof FormData
  if (!headers.has('Content-Type') && init.body !== undefined && !isFormDataBody) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await httpRequest(path, { ...init, headers })
  const text = await response.text()
  const parsed = parseResponseBody(text, path, response.status)
  if (response.ok && isSuccessEnvelope<T>(parsed)) {
    return { data: parsed.data, meta: parsed.meta }
  }
  if (!response.ok && isErrorEnvelope(parsed)) {
    throw new HttpError(response.status, parsed.error.code, {
      message: parsed.error.message,
      details: parsed.error.details,
    })
  }
  throw new HttpError(response.status, 'UNKNOWN_ERROR', {
    message: `Unexpected response shape from ${path} (status=${String(response.status)})`,
  })
}

export async function httpRequestJson<T>(path: string, init: HttpClientOptions = {}): Promise<T> {
  return (await requestJsonEnvelope<T>(path, init)).data
}

/** Удобный helper для POST/JSON (auth-эндпоинты: `otp/request`, `otp/verify`). */
export function httpPostJson<T>(path: string, body: unknown): Promise<T> {
  return httpRequestJson<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** POST `multipart/form-data`. */
export function httpPostForm<T>(path: string, formData: FormData): Promise<T> {
  return httpRequestJson<T>(path, { method: 'POST', body: formData })
}

export type QueryParams = Readonly<Record<string, string | undefined>>

/** `undefined`-значения опускаются из query-строки, а не сериализуются как `"undefined"`. */
function buildQueryString(params: QueryParams): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      search.set(key, value)
    }
  }
  const serialized = search.toString()
  return serialized.length > 0 ? `?${serialized}` : ''
}

function buildGetUrl(path: string, params?: QueryParams): string {
  return `${path}${params !== undefined ? buildQueryString(params) : ''}`
}

export function httpGetJson<T>(path: string, params?: QueryParams): Promise<T> {
  return httpRequestJson<T>(buildGetUrl(path, params))
}

// Как httpGetJson, но не отбрасывает meta конверта (нужна для курсорной пагинации).
export function httpGetJsonWithMeta<T>(path: string, params?: QueryParams): Promise<JsonEnvelopeResult<T>> {
  return requestJsonEnvelope<T>(buildGetUrl(path, params))
}
