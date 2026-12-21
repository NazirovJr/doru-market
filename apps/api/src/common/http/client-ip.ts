/**
 * IP клиента для auth-лимитов и записи сессий. Источник — `request.ip` Fastify: адрес сокета,
 * а за доверенным прокси (`trustProxy` в `main.ts`) — адрес из `X-Forwarded-For` на нужной
 * глубине. Подделанный заголовок от недоверенного источника Fastify не учитывает, поэтому
 * заголовки здесь не читаем.
 */
export interface RequestWithIp {
  readonly ip?: string
}

/** Значение, когда сокет не дал адреса (inject без remoteAddress): не может совпасть с реальным клиентом. */
export const UNKNOWN_CLIENT_IP = '0.0.0.0'

export function getClientIp(request: RequestWithIp): string {
  const ip = request.ip
  return ip === undefined || ip === '' ? UNKNOWN_CLIENT_IP : ip
}
