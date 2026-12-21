import { getClientEnv } from '@/shared/config/env'

/**
 * Отправка без ответа и без ошибок наверх (телеметрия). Намеренно мимо `requestWithAuthRetry` и без
 * `Authorization`: протухшая сессия не должна из-за аналитики уводить покупателя на `/login`.
 * `keepalive` — чтобы запрос пережил закрытие вкладки.
 */
export async function httpFireAndForget(path: string, body: unknown): Promise<void> {
  try {
    // eslint-disable-next-line no-restricted-globals -- телеметрия идёт мимо http-client: без токена и без повтора после 401.
    await fetch(`${getClientEnv().apiBaseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    })
  } catch {
    // Потерянное событие аналитики не повод показывать ошибку.
  }
}
