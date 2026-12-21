/**
 * Проверки ENV apps/api при `NODE_ENV=production` (аудит, находка C1): процесс не стартует с мок-банком,
 * dev-флагами, паролями или JWT-ключами из репозитория. Общая с apps/worker часть — в `@dorutj/contracts`.
 */
import { createHash, createPublicKey } from 'node:crypto'
import {
  findCommonProductionIssues,
  findSecretIssue,
  type ProductionEnv,
  type ProductionEnvIssue,
} from '@dorutj/contracts'

const FORBIDDEN_FLAGS = ['DEV_FIXED_OTP', 'E2E_TEST_ENDPOINTS', 'MOCK_SMS_EXPOSE_CODE_IN_RESPONSE'] as const

/** SHA-256 публичного ключа (SPKI, DER) тестовой JWT-пары: её приватная половина лежит в tests/e2e/fixtures. */
const TEST_JWT_KEY_FINGERPRINT = 'e671a6fb4041486347c820c76a12c8529deb879bdaf89ab327d1a96dc79cc1a0'

export interface ApiProductionEnv extends ProductionEnv {
  readonly DEV_FIXED_OTP: string
  readonly E2E_TEST_ENDPOINTS: string
  readonly MOCK_SMS_EXPOSE_CODE_IN_RESPONSE: string
  readonly PAYMENT_DRIVER: 'mock_bank' | 'alif_mobi' | 'dc_next'
  readonly ALIF_MOBI_WEBHOOK_SECRET?: string | undefined
  readonly DC_NEXT_WEBHOOK_SECRET?: string | undefined
  readonly JWT_PRIVATE_KEY: string
  readonly JWT_PUBLIC_KEY: string
}

function findPaymentIssue(env: ApiProductionEnv): ProductionEnvIssue | undefined {
  switch (env.PAYMENT_DRIVER) {
    case 'mock_bank':
      return {
        name: 'PAYMENT_DRIVER',
        message: 'mock_bank запрещён в production, задайте alif_mobi или dc_next',
      }
    case 'alif_mobi':
      return findSecretIssue('ALIF_MOBI_WEBHOOK_SECRET', env.ALIF_MOBI_WEBHOOK_SECRET)
    case 'dc_next':
      return findSecretIssue('DC_NEXT_WEBHOOK_SECRET', env.DC_NEXT_WEBHOOK_SECRET)
  }
}

/** Из приватного PEM `createPublicKey` выводит публичный ключ, поэтому отпечаток у пары один. */
function publicKeyFingerprint(pem: string): string | undefined {
  try {
    const der = createPublicKey(pem).export({ type: 'spki', format: 'der' })
    return createHash('sha256').update(der).digest('hex')
  } catch {
    return undefined
  }
}

function findJwtKeyIssue(
  name: 'JWT_PRIVATE_KEY' | 'JWT_PUBLIC_KEY',
  pem: string,
): ProductionEnvIssue | undefined {
  const fingerprint = publicKeyFingerprint(pem)
  if (fingerprint === undefined) {
    return { name, message: 'не читается как ключ PEM' }
  }
  return fingerprint === TEST_JWT_KEY_FINGERPRINT
    ? { name, message: 'тестовый ключ из репозитория запрещён в production, сгенерируйте свою пару' }
    : undefined
}

export function findProductionIssues(env: ApiProductionEnv): readonly ProductionEnvIssue[] {
  const flagIssues = FORBIDDEN_FLAGS.filter((flag) => env[flag] === 'true').map((name) => ({
    name,
    message: 'запрещён в production',
  }))
  const ownIssues = [
    findPaymentIssue(env),
    findJwtKeyIssue('JWT_PRIVATE_KEY', env.JWT_PRIVATE_KEY),
    findJwtKeyIssue('JWT_PUBLIC_KEY', env.JWT_PUBLIC_KEY),
  ].filter((issue) => issue !== undefined)
  return [...flagIssues, ...ownIssues, ...findCommonProductionIssues(env)]
}
