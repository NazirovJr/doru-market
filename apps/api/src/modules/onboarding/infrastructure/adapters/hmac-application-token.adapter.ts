/**
 * Токен владельца заявки: `<exp>.<hmac>`, где HMAC покрывает срок, сеть и контактный телефон. В БД ничего не хранится.
 * Утерянный или истёкший токен заявитель получает заново через OTP на контактный телефон.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Clock } from '@/shared-kernel/index.js'
import type {
  ApplicationTokenPort,
  ApplicationTokenSubject,
} from '@/modules/onboarding/application/ports/application-token.port.js'

export const APPLICATION_TOKEN_KEY_PURPOSE = 'onboarding-application-token'

const TOKEN_TTL_DAYS = 30
const HOURS_PER_DAY = 24
const SECONDS_PER_HOUR = 3600
const MS_PER_SECOND = 1000
const TOKEN_TTL_SECONDS = TOKEN_TTL_DAYS * HOURS_PER_DAY * SECONDS_PER_HOUR
const TOKEN_PATTERN = /^(\d{1,12})\.([0-9a-f]{64})$/u

export class HmacApplicationTokenAdapter implements ApplicationTokenPort {
  constructor(
    private readonly key: Buffer,
    private readonly clock: Clock,
  ) {}

  issue(subject: ApplicationTokenSubject): string {
    const expires = this.nowSeconds() + TOKEN_TTL_SECONDS
    return `${String(expires)}.${this.sign(subject, expires)}`
  }

  verify(subject: ApplicationTokenSubject, token: string): boolean {
    const match = TOKEN_PATTERN.exec(token)
    if (match === null) {
      return false
    }
    const expires = Number(match[1])
    const actual = Buffer.from(match[2] ?? '', 'hex')
    const expected = Buffer.from(this.sign(subject, expires), 'hex')
    return timingSafeEqual(actual, expected) && expires > this.nowSeconds()
  }

  private nowSeconds(): number {
    return Math.floor(this.clock.now().getTime() / MS_PER_SECOND)
  }

  private sign(subject: ApplicationTokenSubject, expires: number): string {
    return createHmac('sha256', this.key)
      .update(JSON.stringify([expires, subject.chainId, subject.contactPhone]))
      .digest('hex')
  }
}
