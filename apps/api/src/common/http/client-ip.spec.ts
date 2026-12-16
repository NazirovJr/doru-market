import { describe, expect, it } from 'vitest'
import { getClientIp, UNKNOWN_CLIENT_IP } from './client-ip.js'

describe('getClientIp', () => {
  it('возвращает request.ip', () => {
    expect(getClientIp({ ip: '203.0.113.7' })).toBe('203.0.113.7')
  })
  it('IPv6 отдаёт как есть', () => {
    expect(getClientIp({ ip: '2001:db8::1' })).toBe('2001:db8::1')
  })
  it('без адреса — запасное значение', () => {
    expect(getClientIp({})).toBe(UNKNOWN_CLIENT_IP)
    expect(getClientIp({ ip: '' })).toBe(UNKNOWN_CLIENT_IP)
  })
})
