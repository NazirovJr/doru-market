import { AUTH_CLIENT_HEADER, type AuthBrowserClient } from '@dorutj/contracts'
import {
  parseRefreshPayload,
  type ParsedRefreshPayload,
  type RefreshResponseBody,
} from '@/shared/api/refresh-response'
import { useAuthStore } from '@/shared/auth/auth-store'

// httpRequest добавляет Bearer/retry-refresh; envelope-хелперы ниже не меняют сигнатуру (admin-client.ts зависит от неё).

interface Env {
  readonly apiBaseUrl: string
  /** Только dev: `X-Tenant-Slug` для запросов, когда Host (localhost) не определяет тенанта. */
  readonly tenantSlug: string | null
}

const DEFAULT_API_BASE_URL = 'http://localhost:3000'

export function getClientEnv(): Env {
  const raw: unknown = import.meta.env.VITE_API_BASE_URL
  const rawSlug: unknown = import.meta.env.VITE_TENANT_SLUG
  return {
    apiBaseUrl: typeof raw === 'string' && raw.length > 0 ? raw : DEFAULT_API_BASE_URL,
    tenantSlug: typeof rawSlug === 'string' && rawSlug.length > 0 ? rawSlug : null,
  }
}

const TENANT_SLUG_HEADER = 'X-Tenant-Slug'

function applyTenantSlug(headers: Headers): void {
  const { tenantSlug } = getClientEnv()
  if (tenantSlug !== null) {
    headers.set(TENANT_SLUG_HEADER, tenantSlug)
  }
}

type HttpClientOptions = RequestInit

const HTTP_STATUS_UNAUTHORIZED = 401
const TOKEN_EXPIRED_ERROR_CODE = 'TOKEN_EXPIRED'
const AUTH_PATH_PREFIX = '/api/v1/auth/'
const AUTH_REFRESH_PATH = `${AUTH_PATH_PREFIX}refresh`
const AUTH_LOGOUT_PATH = `${AUTH_PATH_PREFIX}browser/logout`
const AUTH_CLIENT: AuthBrowserClient = 'admin'
const SESSION_LOCK_NAME = `dorutj.session.${AUTH_CLIENT}`
const LOGIN_PATH = '/login'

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
  applyTenantSlug(headers)
  return headers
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
  // eslint-disable-next-line no-restricted-globals -- этот файл И ЕСТЬ разрешённый слой api.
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
  const headers = new Headers({ 'Content-Type': 'application/json' })
  applyTenantSlug(headers)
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

function redirectToLogin(): void {
  useAuthStore.getState().clear()
  window.location.assign(LOGIN_PATH)
}

// Дедупликация параллельных refresh — несколько 401 TOKEN_EXPIRED одновременно ждут один POST.
let inFlightRefresh: Promise<boolean> | null = null

function refreshAccessTokenOnce(): Promise<boolean> {
  inFlightRefresh ??= withSessionLock(refreshAccessToken).finally(() => {
    inFlightRefresh = null
  })
  return inFlightRefresh
}

// После перезагрузки accessToken пуст (живёт только в памяти), а профиль сохранён: запрос без Bearer получает 401 и лечится refresh'ем.
async function needsRefresh(response: Response, sentWithoutToken: boolean): Promise<boolean> {
  const wasSignedIn = useAuthStore.getState().user !== null
  if (sentWithoutToken && wasSignedIn && response.status === HTTP_STATUS_UNAUTHORIZED) {
    return true
  }
  return isTokenExpired(response)
}

/** До первого рендера: разделы читают роль, тенанта и сеть из access-токена синхронно. */
export async function restoreSession(): Promise<void> {
  const { accessToken, user } = useAuthStore.getState()
  if (accessToken === null && user !== null) {
    await refreshAccessTokenOnce()
  }
}

// accessToken живёт только в памяти: после F5 есть лишь сохранённый профиль — обновляем сессию ДО первого запроса
// (общий промис с дедупликацией для параллельных запросов), а не после заведомого 401.
async function ensureAccessToken(path: string): Promise<void> {
  const { accessToken, user } = useAuthStore.getState()
  if (accessToken === null && user !== null && !path.startsWith(AUTH_PATH_PREFIX)) {
    await refreshAccessTokenOnce()
  }
}

async function requestWithAuthRetry(
  path: string,
  init: HttpClientOptions,
  alreadyRetried: boolean,
): Promise<Response> {
  await ensureAccessToken(path)
  const sentWithoutToken = useAuthStore.getState().accessToken === null
  const response = await performRequest(path, init)
  if (!(await needsRefresh(response, sentWithoutToken))) {
    return response
  }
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

export async function httpRequest(path: string, init: HttpClientOptions = {}): Promise<Response> {
  return requestWithAuthRetry(path, init, false)
}

export class HttpError extends Error {
  public readonly status: number
  public readonly code: string
  public readonly details: unknown

  constructor(
    status: number,
    code: string,
    options?: { readonly message?: string; readonly details?: unknown },
  ) {
    super(options?.message ?? code)
    this.name = 'HttpError'
    this.status = status
    this.code = code
    this.details = options?.details
  }
}

export type JsonMeta = Readonly<Record<string, unknown>>

interface SuccessEnvelope<T> {
  readonly data: T
  readonly meta?: JsonMeta
}
interface ErrorEnvelope {
  readonly error: { readonly code: string; readonly message?: string; readonly details?: unknown }
}

function isSuccessEnvelope<T>(value: unknown): value is SuccessEnvelope<T> {
  return typeof value === 'object' && value !== null && 'data' in value
}

function isErrorEnvelope(value: unknown): value is ErrorEnvelope {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const err = (value as { error?: unknown }).error
  return typeof err === 'object' && err !== null && typeof (err as { code?: unknown }).code === 'string'
}

export interface JsonEnvelopeResult<T> {
  readonly data: T
  readonly meta: JsonMeta | undefined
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

async function requestJsonEnvelope<T>(
  path: string,
  init: HttpClientOptions = {},
): Promise<JsonEnvelopeResult<T>> {
  const headers = new Headers(init.headers)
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
      ...(parsed.error.message !== undefined && { message: parsed.error.message }),
      details: parsed.error.details,
    })
  }
  throw new HttpError(response.status, 'UNKNOWN_ERROR', {
    message: `Unexpected response shape from ${path} (status=${String(response.status)})`,
  })
}

export type QueryParams = Readonly<Record<string, string | undefined>>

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

export function httpGetJson<T>(path: string, params?: QueryParams): Promise<T> {
  return requestJsonEnvelope<T>(`${path}${params !== undefined ? buildQueryString(params) : ''}`).then(
    (r) => r.data,
  )
}

export function httpGetJsonWithMeta<T>(path: string, params?: QueryParams): Promise<JsonEnvelopeResult<T>> {
  return requestJsonEnvelope<T>(`${path}${params !== undefined ? buildQueryString(params) : ''}`)
}

export function httpPostJson<T>(path: string, body: unknown, headers?: HeadersInit): Promise<T> {
  return requestJsonEnvelope<T>(path, {
    method: 'POST',
    body: JSON.stringify(body),
    ...(headers !== undefined && { headers }),
  }).then((r) => r.data)
}

export function httpPatchJson<T>(path: string, body: unknown): Promise<T> {
  return requestJsonEnvelope<T>(path, { method: 'PATCH', body: JSON.stringify(body) }).then((r) => r.data)
}
