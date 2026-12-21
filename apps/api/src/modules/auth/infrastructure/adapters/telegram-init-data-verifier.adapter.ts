/**
 * `TelegramInitDataVerifierAdapter` (EP-01, DTJ-027, SRS-API-031) — адаптер
 * порта `TelegramInitDataVerifierPort`, реализующий 10-шаговый алгоритм
 * проверки `initData` от Telegram WebApp.
 *
 * Алгоритм (дословно по SRS-API-031 шаги 1-10, см. полный текст в
 * `docs/spec/12-api-conventions-auth-tenancy.md` §3.5):
 *   1. URL-decode parse: `URLSearchParams`.
 *   2. Извлечь `hash`, удалить из списка.
 *   3. Сортировка оставшихся пар по ключу, конкатенация `{k}={v}\n` (значения
 *      — без URL-decode, как есть в исходной строке; это не очевидно из
 *      стандартных доков Telegram, но проверено в их исходниках и в
 *      SRS-API-031 шаге 3 дословно).
 *   4. `secret_key = HMAC_SHA256(key='WebAppData', data=botToken)` — байтовый
 *      результат (НЕ hex).
 *   5. `computed = HEX(HMAC_SHA256(key=secret_key, data=data_check_string))`.
 *   6. Constant-time compare: `crypto.timingSafeEqual(Buffer.from(computed),
 *      Buffer.from(hash, 'hex'))` (оба — Buffer длины 32 байта).
 *   7. Проверка `auth_date` (unixtime seconds) ≤ `now - maxAgeSeconds`.
 *   8. `JSON.parse(user)`.
 *
 * Шаги 9-10 — ВНЕ этого адаптера (в `TelegramAuthUseCase`).
 *
 * **`botToken === undefined` → 503 `TelegramBotNotConfiguredError`** — но
 * этот адаптер НЕ получает `undefined` (контроллер проверяет заранее и
 * бросает раньше, см. `TelegramAuthController`). Тем не менее, адаптер
 * делает type-narrowing: если `botToken` — пустая строка, считаем как
 * «не настроено» (защита от ENV=`TELEGRAM_BOT_TOKEN_NEUTRAL=""`).
 */
import { Injectable } from '@nestjs/common'
import { createHmac, timingSafeEqual } from 'node:crypto'
import {
  InvalidTelegramInitDataError,
  TelegramAuthDateExpiredError,
  TelegramBotNotConfiguredError,
} from '@dorutj/contracts'
import {
  TELEGRAM_INIT_DATA_VERIFIER,
  type TelegramInitDataVerified,
  type TelegramInitDataVerifierPort,
  type TelegramInitDataVerifierVerifyInput,
  type TelegramUser,
} from '@/modules/auth/application/ports/telegram-init-data-verifier.port.js'

const HMAC_SHA256_OUTPUT_BYTES = 32
const HEX_CHARS_PER_BYTE = 2
const HMAC_SHA256_HEX_LENGTH = HMAC_SHA256_OUTPUT_BYTES * HEX_CHARS_PER_BYTE
const TELEGRAM_WEBAPP_DATA_LABEL = 'WebAppData'
/** Допустимое опережение часов Telegram относительно наших. */
const MAX_CLOCK_SKEW_SECONDS = 60

@Injectable()
export class TelegramInitDataVerifierAdapter implements TelegramInitDataVerifierPort {
  async verify(input: TelegramInitDataVerifierVerifyInput): Promise<TelegramInitDataVerified> {
    assertBotConfigured(input.botToken)

    // Шаги 1-3: парсинг + сборка data_check_string.
    const { params, hash, dataCheckString } = buildDataCheckString(input.initData)

    // Шаги 4-6: подпись (HMAC_SHA256 ×2 + constant-time compare).
    verifySignature(input.botToken, dataCheckString, hash)

    // Шаг 7: auth_date ≤ now - maxAgeSeconds.
    const authDate = verifyAuthDate(params, input.now, input.maxAgeSeconds)

    // Шаг 8: распарсить JSON-поле `user`.
    const user = parseUserField(params)

    return Promise.resolve({
      telegramUserId: user.id,
      authDate,
      user,
    })
  }
}

/**
 * Защита от `TELEGRAM_BOT_TOKEN_NEUTRAL=""` — НЕ валидный токен, лучше 503,
 * чем подделывать подпись.
 */
function assertBotConfigured(botToken: string): void {
  if (botToken.length === 0) {
    throw new TelegramBotNotConfiguredError()
  }
}

/**
 * Шаг 1: парсинг initData как application/x-www-form-urlencoded.
 * Шаги 2+3: собрать data_check_string (значения — как есть, не
 * URL-декодированные; Telegram не декодирует).
 */
function buildDataCheckString(initData: string): {
  params: URLSearchParams
  hash: string
  dataCheckString: string
} {
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (hash === null || hash.length === 0) {
    throw new InvalidTelegramInitDataError({ reason: 'missing_hash' })
  }
  params.delete('hash')

  const pairs: string[] = []
  for (const [key, value] of params.entries()) {
    pairs.push(`${key}=${value}`)
  }
  pairs.sort((a, b) => a.localeCompare(b))
  return { params, hash, dataCheckString: pairs.join('\n') }
}

/**
 * Шаг 4: secret_key = HMAC_SHA256('WebAppData', botToken).
 * Шаг 5: computed = HEX(HMAC_SHA256(secretKey, data_check_string)).
 * Шаг 6: constant-time compare.
 */
function verifySignature(botToken: string, dataCheckString: string, hash: string): void {
  const secretKey = createHmac('sha256', TELEGRAM_WEBAPP_DATA_LABEL).update(botToken).digest()
  const computed = createHmac('sha256', secretKey).update(dataCheckString).digest('hex')

  if (computed.length !== HMAC_SHA256_HEX_LENGTH || hash.length !== HMAC_SHA256_HEX_LENGTH) {
    throw new InvalidTelegramInitDataError({ reason: 'hash_length_mismatch' })
  }
  const computedBuf = Buffer.from(computed, 'hex')
  const hashBuf = Buffer.from(hash, 'hex')
  if (computedBuf.length !== hashBuf.length || !timingSafeEqual(computedBuf, hashBuf)) {
    throw new InvalidTelegramInitDataError({ reason: 'signature_mismatch' })
  }
}

/** Шаг 7: now - maxAgeSeconds ≤ auth_date ≤ now + допуск на расхождение часов. */
function verifyAuthDate(params: URLSearchParams, now: Date, maxAgeSeconds: number): Date {
  const authDateStr = params.get('auth_date')
  if (authDateStr === null) {
    throw new InvalidTelegramInitDataError({ reason: 'missing_auth_date' })
  }
  const authDateSec = Number.parseInt(authDateStr, 10)
  if (!Number.isFinite(authDateSec) || authDateSec <= 0) {
    throw new InvalidTelegramInitDataError({ reason: 'invalid_auth_date' })
  }
  const nowSec = Math.floor(now.getTime() / 1000)
  if (authDateSec - nowSec > MAX_CLOCK_SKEW_SECONDS) {
    // Дата из будущего обходила бы окно maxAgeSeconds: такой initData не устаревал бы до неё.
    throw new InvalidTelegramInitDataError({ reason: 'auth_date_in_future' })
  }
  if (nowSec - authDateSec > maxAgeSeconds) {
    throw new TelegramAuthDateExpiredError({
      ageSeconds: nowSec - authDateSec,
      maxAgeSeconds,
    })
  }
  return new Date(authDateSec * 1000)
}

/** Шаг 8: распарсить JSON-поле `user`. */
function parseUserField(params: URLSearchParams): TelegramUser {
  const userJson = params.get('user')
  if (userJson === null) {
    throw new InvalidTelegramInitDataError({ reason: 'missing_user' })
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(userJson)
  } catch (_err) {
    throw new InvalidTelegramInitDataError({ reason: 'user_not_json' })
  }
  return parseTelegramUser(parsed)
}

/**
 * `parseTelegramUser` — type-guard для `TelegramUser`. ВАЖНО: это НЕ
 * отдельный VO (тикет DTJ-027 явно решил: «`telegramUserId` — НЕ отдельный
 * VO, хранится как `string`/`bigint`»). Преобразования: `id` →
 * `string` (Telegram отдаёт `number` в JSON, но для 64-bit совместимости
 * в `user_telegram_identities.telegram_user_id BIGINT` безопасно хранить
 * как string, а конвертировать в bigint на границе Drizzle-репозитория).
 */
/**
 * `id` может прийти как number или string (если Telegram > 2^53 — редко, но
 * Postgres BIGINT принимает оба).
 */
function parseTelegramUserId(obj: Record<string, unknown>): string {
  if (typeof obj.id === 'number' && Number.isFinite(obj.id) && obj.id > 0) {
    return String(obj.id)
  }
  if (typeof obj.id === 'string' && obj.id.length > 0) {
    return obj.id
  }
  throw new InvalidTelegramInitDataError({ reason: 'invalid_user_id' })
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function parseTelegramUser(value: unknown): TelegramUser {
  if (typeof value !== 'object' || value === null) {
    throw new InvalidTelegramInitDataError({ reason: 'user_not_object' })
  }
  const obj = value as Record<string, unknown>
  const idStr = parseTelegramUserId(obj)
  if (typeof obj.first_name !== 'string' || obj.first_name.length === 0) {
    throw new InvalidTelegramInitDataError({ reason: 'missing_first_name' })
  }
  return {
    id: idStr,
    firstName: obj.first_name,
    lastName: optionalString(obj.last_name),
    username: optionalString(obj.username),
    languageCode: optionalString(obj.language_code),
  }
}

export { TELEGRAM_INIT_DATA_VERIFIER }
