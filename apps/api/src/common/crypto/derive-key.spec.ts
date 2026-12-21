import { describe, expect, it } from 'vitest'
import { deriveHmacKey } from './derive-key.js'

describe('deriveHmacKey', () => {
  it('одинаков для одного секрета и назначения, различается для разных', () => {
    const key = deriveHmacKey('secret', 'a')
    expect(key).toHaveLength(32)
    expect(deriveHmacKey('secret', 'a').equals(key)).toBe(true)
    expect(deriveHmacKey('secret', 'b').equals(key)).toBe(false)
    expect(deriveHmacKey('other', 'a').equals(key)).toBe(false)
  })

  it('пустой секрет отклоняется', () => {
    expect(() => deriveHmacKey('', 'a')).toThrow()
  })
})
