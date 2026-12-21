import { describe, expect, it } from 'vitest'
import { scopeParamsToActorTenant } from './report-export.controller.js'

const TOKEN_TENANT = '11111111-1111-4111-8111-111111111111'
const FOREIGN_TENANT = '22222222-2222-4222-8222-222222222222'

describe('scopeParamsToActorTenant', () => {
  it('pharmacy_admin: клиентский tenantId подменяется тенантом из токена, прочие params сохраняются', () => {
    const result = scopeParamsToActorTenant({ tenantId: FOREIGN_TENANT, period: '2026-09' }, { role: 'pharmacy_admin', tenantId: TOKEN_TENANT })
    expect(result).toEqual({ tenantId: TOKEN_TENANT, period: '2026-09' })
  })

  it('pharmacy_admin без tenantId в params: берётся из токена', () => {
    expect(scopeParamsToActorTenant({ period: '2026-09' }, { role: 'pharmacy_admin', tenantId: TOKEN_TENANT })).toEqual({
      tenantId: TOKEN_TENANT,
      period: '2026-09',
    })
  })

  it('super_admin: тенант задаётся явно, params не меняются', () => {
    const params = { tenantId: FOREIGN_TENANT, period: '2026-09' }
    expect(scopeParamsToActorTenant(params, { role: 'super_admin', tenantId: null })).toBe(params)
  })
})
