/**
 * Способ доставки refresh-токена. Браузерное приложение называет себя заголовком `X-Auth-Client` —
 * тогда API хранит refresh в HttpOnly-cookie и не отдаёт его в теле. Без заголовка (мобильный клиент,
 * SRS-API-035) токен передаётся в теле, как раньше.
 */
export const AUTH_CLIENT_HEADER = 'x-auth-client'

/** У каждого приложения своя cookie: на одном хосте cookie не различаются по порту. */
export const AUTH_BROWSER_CLIENTS = ['web', 'pharmacy', 'admin'] as const

export type AuthBrowserClient = (typeof AUTH_BROWSER_CLIENTS)[number]

export function refreshCookieName(client: AuthBrowserClient): string {
  return `dorutj_rt_${client}`
}
