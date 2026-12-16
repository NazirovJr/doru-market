import { describe, expect, it, vi } from 'vitest'
import { TenantContext } from '@/common/context/tenant-context.js'
import { OtpRequestController } from '@/modules/auth/presentation/controllers/otp-request.controller.js'
import type {
  RequestOtpInput,
  RequestOtpUseCase,
} from '@/modules/auth/application/use-cases/request-otp.use-case.js'

const TENANT = '00000000-0000-4000-8000-000000000001'

describe('OtpRequestController — IP клиента', () => {
  it('передаёт в use case request.ip, разные клиенты — разные IP', async () => {
    const seen: RequestOtpInput[] = []
    const useCase = {
      execute: vi.fn((input: RequestOtpInput) => {
        seen.push(input)
        return Promise.resolve({ otpRequestId: 'id', expiresInSeconds: 300 })
      }),
    } as unknown as RequestOtpUseCase
    const controller = new OtpRequestController(useCase)
    const store = TenantContext.forTenant({ tenantId: TENANT, slug: 'neutral', chainId: null, isNeutral: true })
    await TenantContext.run(store, async () => {
      await controller.request({ phone: '+992900000001' }, { ip: '198.51.100.1' })
      await controller.request({ phone: '+992900000001' }, { ip: '198.51.100.2' })
    })
    expect(seen.map((i) => i.ipAddress)).toEqual(['198.51.100.1', '198.51.100.2'])
  })
})
