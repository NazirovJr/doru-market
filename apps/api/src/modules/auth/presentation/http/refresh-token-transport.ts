/**
 * Доставка refresh-токена клиенту и обратно (SRS-API-025/026).
 *
 * Браузер (`X-Auth-Client: web|pharmacy|admin`) получает токен только в HttpOnly-cookie: скрипт
 * страницы не может его прочитать, поэтому XSS не уносит 30-дневную сессию. Остальные клиенты
 * передают токен в теле.
 *
 * CSRF: cookie `SameSite=Strict`, а чтение cookie требует нестандартного заголовка — чужая страница
 * не отправит его без preflight, который пропускает только CORS-allowlist.
 */
import { BadRequestException, Inject, Injectable } from '@nestjs/common'
import {
  AUTH_BROWSER_CLIENTS,
  AUTH_CLIENT_HEADER,
  ErrorCode,
  refreshCookieName,
  type AuthBrowserClient,
} from '@dorutj/contracts'
import { AppConfigService } from '@/config/app-config.service.js'
import { AUTH_SESSION_ABSOLUTE_TTL_DAYS } from '@/modules/auth/application/ports/auth-sessions.repository.port.js'

const SECONDS_PER_DAY = 86_400
const COOKIE_MAX_AGE_SECONDS = AUTH_SESSION_ABSOLUTE_TTL_DAYS * SECONDS_PER_DAY
/** Cookie уходит только на эндпоинты auth — остальному API она не нужна. */
const COOKIE_PATH = '/api/v1/auth'
const SECURE_PROTOCOL = 'https'

export interface TokenTransportRequest {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
  /** `request.protocol` Fastify: учитывает `X-Forwarded-Proto` доверенного прокси. */
  readonly protocol?: string
}

export interface TokenTransportReply {
  header(name: string, value: string): unknown
}

@Injectable()
export class RefreshTokenTransport {
  constructor(@Inject(AppConfigService) private readonly config: AppConfigService) {}

  /** Токен из cookie (браузер; `null` — cookie нет) либо из тела. От браузера токен в теле не принимаем. */
  read(request: TokenTransportRequest, bodyToken: string | undefined): string | null {
    const client = resolveBrowserClient(request)
    if (client === null) {
      return requireBodyToken(bodyToken)
    }
    return readCookie(request.headers.cookie, refreshCookieName(client))
  }

  /** Поля ответа с парой токенов: браузеру refresh ставится в cookie и в тело не попадает. */
  issue<T extends { readonly refreshToken: string }>(
    request: TokenTransportRequest,
    reply: TokenTransportReply,
    body: T,
  ): T | Omit<T, 'refreshToken'> {
    const client = resolveBrowserClient(request)
    if (client === null) {
      return body
    }
    const { refreshToken, ...rest } = body
    this.setCookie(request, reply, { client, value: refreshToken, maxAge: COOKIE_MAX_AGE_SECONDS })
    return rest
  }

  /** Удаляет cookie браузера; для остальных клиентов ничего не делает. */
  clear(request: TokenTransportRequest, reply: TokenTransportReply): void {
    const client = resolveBrowserClient(request)
    if (client !== null) {
      this.setCookie(request, reply, { client, value: '', maxAge: 0 })
    }
  }

  private setCookie(
    request: TokenTransportRequest,
    reply: TokenTransportReply,
    cookie: { readonly client: AuthBrowserClient; readonly value: string; readonly maxAge: number },
  ): void {
    const attributes = [
      `${refreshCookieName(cookie.client)}=${cookie.value}`,
      `Path=${COOKIE_PATH}`,
      `Max-Age=${String(cookie.maxAge)}`,
      'HttpOnly',
      'SameSite=Strict',
    ]
    // Без TLS (локальный стек) браузер не сохранил бы Secure-cookie; в production она такая всегда.
    if (this.config.isProduction || request.protocol === SECURE_PROTOCOL) {
      attributes.push('Secure')
    }
    reply.header('set-cookie', attributes.join('; '))
    reply.header('cache-control', 'no-store')
  }
}

function resolveBrowserClient(request: TokenTransportRequest): AuthBrowserClient | null {
  const header = request.headers[AUTH_CLIENT_HEADER]
  return AUTH_BROWSER_CLIENTS.find((client) => client === header) ?? null
}

function readCookie(header: string | string[] | undefined, name: string): string | null {
  const raw = Array.isArray(header) ? header.join('; ') : (header ?? '')
  for (const pair of raw.split(';')) {
    const separator = pair.indexOf('=')
    if (separator > 0 && pair.slice(0, separator).trim() === name) {
      const value = pair.slice(separator + 1).trim()
      return value === '' ? null : value
    }
  }
  return null
}

function requireBodyToken(token: string | undefined): string {
  if (token !== undefined) {
    return token
  }
  throw new BadRequestException({
    error: {
      code: ErrorCode.VALIDATION_ERROR,
      message: 'Validation failed',
      details: { issues: [{ path: 'refreshToken', message: 'refreshToken is required' }] },
    },
  })
}
