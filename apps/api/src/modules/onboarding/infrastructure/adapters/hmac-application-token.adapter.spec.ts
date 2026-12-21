import { describe, expect, it } from 'vitest'
import { HmacApplicationTokenAdapter } from './hmac-application-token.adapter.js'

const DAY_MS = 86_400_000
const START_MS = Date.UTC(2026, 11, 21)
const SUBJECT = { chainId: 'chain-1', contactPhone: '+992900000001' }

function build(key = 'k'.repeat(32), nowMs = START_MS): HmacApplicationTokenAdapter {
  return new HmacApplicationTokenAdapter(Buffer.from(key), { now: () => new Date(nowMs) })
}

describe('HmacApplicationTokenAdapter', () => {
  it('токен подходит к своей заявке, в том числе на другой реплике с тем же ключом', () => {
    expect(build().verify(SUBJECT, build().issue(SUBJECT))).toBe(true)
  })

  it('не подходит к чужой заявке, после смены контактного телефона и с другим ключом', () => {
    const token = build().issue(SUBJECT)
    expect(build().verify({ ...SUBJECT, chainId: 'chain-2' }, token)).toBe(false)
    expect(build().verify({ ...SUBJECT, contactPhone: '+992900000002' }, token)).toBe(false)
    expect(build('x'.repeat(32)).verify(SUBJECT, token)).toBe(false)
  })

  it('действует 30 дней; продлить срок подменой числа нельзя', () => {
    const token = build().issue(SUBJECT)
    expect(build(undefined, START_MS + 29 * DAY_MS).verify(SUBJECT, token)).toBe(true)
    expect(build(undefined, START_MS + 30 * DAY_MS).verify(SUBJECT, token)).toBe(false)
    const [expires = '', signature = ''] = token.split('.')
    expect(build().verify(SUBJECT, `${String(Number(expires) + 1)}.${signature}`)).toBe(false)
  })

  it.each(['', 'abc', '1.2', `${'9'.repeat(13)}.${'a'.repeat(64)}`, `1.${'z'.repeat(64)}`])(
    'мусор %s отклоняется',
    (token) => {
      expect(build().verify(SUBJECT, token)).toBe(false)
    },
  )
})
