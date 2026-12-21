/**
 * Ключ HMAC для служебных подписей (токен заявителя, временные ссылки на файлы), выведенный из `JWT_PRIVATE_KEY`
 * через HKDF. Отдельный секрет не нужен: у всех реплик API ключ один и переживает рестарт. `purpose` разделяет
 * назначения: подпись одного вида не подходит для другого.
 */
import { hkdfSync } from 'node:crypto'

const HASH = 'sha256'
const KEY_BYTES = 32
const NO_SALT = ''
const INFO_PREFIX = 'dorutj/v1/'

export function deriveHmacKey(masterSecret: string, purpose: string): Buffer {
  if (masterSecret.length === 0) {
    throw new Error('deriveHmacKey: пустой исходный секрет')
  }
  return Buffer.from(hkdfSync(HASH, masterSecret, NO_SALT, `${INFO_PREFIX}${purpose}`, KEY_BYTES))
}
