import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppConfigService } from '@/config/app-config.service.js'
import { PhoneNumber } from '@/modules/auth/domain/value-objects/phone-number.vo.js'
import { MockSmsProviderAdapter } from './mock-sms-provider.adapter.js'

const PHONE = '+992917123456'
const CODE = '483920'

function build(isProduction: boolean): MockSmsProviderAdapter {
  return new MockSmsProviderAdapter({
    isProduction,
    mockSmsExposeCodeInResponse: true,
  } as unknown as AppConfigService)
}

describe('MockSmsProviderAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('production: код не попадает ни в лог, ни в память процесса (аудит L6)', async () => {
    const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    const provider = build(true)

    await provider.sendOtp(PhoneNumber.parse(PHONE), CODE, 'login')

    expect(provider.peekLast()).toBeNull()
    expect(provider.peekLastFor(PHONE)).toBeNull()
    expect(stdout).not.toHaveBeenCalled()
  })

  it('вне production последняя отправка доступна тестам', async () => {
    vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    const provider = build(false)

    await provider.sendOtp(PhoneNumber.parse(PHONE), CODE, 'login')

    expect(provider.peekLastFor(PHONE)?.code).toBe(CODE)
  })
})
