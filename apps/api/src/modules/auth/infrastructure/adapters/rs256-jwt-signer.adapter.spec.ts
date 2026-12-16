import { generateKeyPairSync } from 'node:crypto'
import { isOk } from '@dorutj/domain-kernel'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { JwtClaims } from '@/modules/auth/application/ports/jwt-signer.port.js'
import { Rs256JwtSignerAdapter } from './rs256-jwt-signer.adapter.js'

const CLAIMS: JwtClaims = {
  sub: 'user-1',
  role: 'customer',
  tenantId: 'tenant-1',
  pharmacyId: null,
  chainId: null,
  sessionId: 'session-1',
}

describe('Rs256JwtSignerAdapter: чтение ключей из ENV', () => {
  let privatePem = ''
  let publicPem = ''
  const saved = { ...process.env }

  beforeAll(() => {
    const pair = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    })
    privatePem = pair.privateKey
    publicPem = pair.publicKey
  })

  afterEach(() => {
    process.env = { ...saved }
  })

  it('принимает ключи с литералами \\n (как после shell/compose)', () => {
    process.env.JWT_PRIVATE_KEY = privatePem.replace(/\n/g, '\\n')
    process.env.JWT_PUBLIC_KEY = publicPem.replace(/\n/g, '\\n')
    const adapter = new Rs256JwtSignerAdapter()
    const token = adapter.sign(CLAIMS)
    expect(isOk(adapter.verify(token))).toBe(true)
  })

  it('принимает ключи в обрамляющих кавычках', () => {
    process.env.JWT_PRIVATE_KEY = `"${privatePem.replace(/\n/g, '\\n')}"`
    process.env.JWT_PUBLIC_KEY = `"${publicPem.replace(/\n/g, '\\n')}"`
    const adapter = new Rs256JwtSignerAdapter()
    expect(isOk(adapter.verify(adapter.sign(CLAIMS)))).toBe(true)
  })

  it('принимает настоящий многострочный PEM', () => {
    process.env.JWT_PRIVATE_KEY = privatePem
    process.env.JWT_PUBLIC_KEY = publicPem
    const adapter = new Rs256JwtSignerAdapter()
    expect(isOk(adapter.verify(adapter.sign(CLAIMS)))).toBe(true)
  })

  it('без JWT_PRIVATE_KEY бросает понятную ошибку', () => {
    delete process.env.JWT_PRIVATE_KEY
    process.env.JWT_PUBLIC_KEY = publicPem
    expect(() => new Rs256JwtSignerAdapter()).toThrow(/JWT_PRIVATE_KEY/)
  })
})
