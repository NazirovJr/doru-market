import { generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { validateEnv } from '@/config/env.schema'

const KEYS = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})

const VALID_ENV = {
  JWT_PRIVATE_KEY: KEYS.privateKey,
  JWT_PUBLIC_KEY: KEYS.publicKey,
  NODE_ENV: 'development',
  DATABASE_URL: 'postgres://user:pass@localhost:5432/dorutj',
  REDIS_URL: 'redis://localhost:6379',
  CORS_STATIC_ORIGINS: 'http://localhost:5173,https://dorutj.com',
}

describe('validateEnv: JWT-ключи', () => {
  it('без JWT_PRIVATE_KEY падает с подсказкой, как сгенерировать пару', () => {
    const { JWT_PRIVATE_KEY: _k, ...rest } = VALID_ENV
    expect(() => validateEnv(rest)).toThrow(/JWT_PRIVATE_KEY.*pnpm bootstrap/)
  })

  it('без JWT_PUBLIC_KEY падает', () => {
    const { JWT_PUBLIC_KEY: _k, ...rest } = VALID_ENV
    expect(() => validateEnv(rest)).toThrow(/JWT_PUBLIC_KEY/)
  })

  it('мусор вместо PEM отвергается', () => {
    expect(() => validateEnv({ ...VALID_ENV, JWT_PRIVATE_KEY: 'not-a-key' })).toThrow(/JWT_PRIVATE_KEY.*PEM/)
  })

  it('литералы \\n и кавычки нормализуются в настоящий PEM, JWT_KID по умолчанию v1', () => {
    const config = validateEnv({
      ...VALID_ENV,
      JWT_PRIVATE_KEY: `"${KEYS.privateKey.replace(/\n/g, '\\n')}"`,
      JWT_PUBLIC_KEY: KEYS.publicKey.replace(/\n/g, '\\n'),
    })
    expect(config.JWT_PRIVATE_KEY).toBe(KEYS.privateKey.trim())
    expect(config.JWT_PUBLIC_KEY).toBe(KEYS.publicKey.trim())
    expect(config.JWT_KID).toBe('v1')
  })
})

describe('validateEnv', () => {
  it('принимает валидный конфиг и применяет дефолты', () => {
    const config = validateEnv(VALID_ENV)
    expect(config.PORT).toBe(3000)
    expect(config.REQUEST_TIMEOUT_MS).toBe(30_000)
    expect(config.DATABASE_URL).toBe(VALID_ENV.DATABASE_URL)
    expect(config.LOG_LEVEL).toBeUndefined()
    expect(config.PAYMENT_DRIVER).toBe('mock_bank')
    expect(config.MOCK_BANK_AUTO_PAY_DELAY_MS).toBe(2_000)
    expect(config.MOCK_BANK_WEBHOOK_SECRET).toBeUndefined()
  })

  it('DTJ-238: PAYMENT_DRIVER отвергает значение вне допустимого набора', () => {
    expect(() => validateEnv({ ...VALID_ENV, PAYMENT_DRIVER: 'sberbank' })).toThrow(/PAYMENT_DRIVER/)
  })

  it('DTJ-238: MOCK_BANK_AUTO_PAY_DELAY_MS=0 — допустимо (авто-вебхук выключен)', () => {
    const config = validateEnv({ ...VALID_ENV, MOCK_BANK_AUTO_PAY_DELAY_MS: '0' })
    expect(config.MOCK_BANK_AUTO_PAY_DELAY_MS).toBe(0)
  })

  it('принимает явно заданный LOG_LEVEL из допустимого набора', () => {
    const config = validateEnv({ ...VALID_ENV, LOG_LEVEL: 'warn' })
    expect(config.LOG_LEVEL).toBe('warn')
  })

  it('бросает понятную ошибку при отсутствии DATABASE_URL — процесс не должен стартовать', () => {
    const { DATABASE_URL: _DATABASE_URL, ...withoutDatabaseUrl } = VALID_ENV
    expect(() => validateEnv(withoutDatabaseUrl)).toThrow(/DATABASE_URL/)
  })

  it('бросает ошибку при невалидном DATABASE_URL (не URL-формат)', () => {
    expect(() => validateEnv({ ...VALID_ENV, DATABASE_URL: 'not-a-url' })).toThrow(/DATABASE_URL/)
  })

  it('бросает ошибку при отсутствии REDIS_URL', () => {
    const { REDIS_URL: _REDIS_URL, ...withoutRedisUrl } = VALID_ENV
    expect(() => validateEnv(withoutRedisUrl)).toThrow(/REDIS_URL/)
  })

  it('бросает ошибку при отсутствии CORS_STATIC_ORIGINS (SRS-API-065)', () => {
    const { CORS_STATIC_ORIGINS: _CORS_STATIC_ORIGINS, ...rest } = VALID_ENV
    expect(() => validateEnv(rest)).toThrow(/CORS_STATIC_ORIGINS/)
  })

  it('DEV_FIXED_OTP=true в production — процесс не стартует, в development допустимо', () => {
    expect(() => validateEnv({ ...VALID_ENV, NODE_ENV: 'production', DEV_FIXED_OTP: 'true' })).toThrow(
      /DEV_FIXED_OTP/,
    )
    expect(validateEnv({ ...VALID_ENV, NODE_ENV: 'development', DEV_FIXED_OTP: 'true' }).DEV_FIXED_OTP).toBe(
      'true',
    )
  })

  it('E2E_TEST_ENDPOINTS=true в production — процесс не стартует, в development допустимо', () => {
    expect(() => validateEnv({ ...VALID_ENV, NODE_ENV: 'production', E2E_TEST_ENDPOINTS: 'true' })).toThrow(
      /E2E_TEST_ENDPOINTS/,
    )
    expect(
      validateEnv({ ...VALID_ENV, NODE_ENV: 'development', E2E_TEST_ENDPOINTS: 'true' }).E2E_TEST_ENDPOINTS,
    ).toBe('true')
  })

  it('бросает ошибку при недопустимом NODE_ENV', () => {
    expect(() => validateEnv({ ...VALID_ENV, NODE_ENV: 'staging' })).toThrow()
  })
})

const REPO_ROOT = fileURLToPath(new URL('../../../..', import.meta.url))
const STRONG_SECRET = 'f'.repeat(64)
const PRODUCTION_ENV = {
  ...VALID_ENV,
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://app_role:8c1f0e77@postgres:5432/dorutj',
  REDIS_URL: 'redis://:41ab99cd@redis:6379/0',
  PAYMENT_DRIVER: 'alif_mobi',
  ALIF_MOBI_WEBHOOK_SECRET: STRONG_SECRET,
  INTERNAL_API_KEY: STRONG_SECRET,
}

describe('validateEnv: production (аудит C1, M6, L10)', () => {
  it('стартует с боевым драйвером и своими секретами', () => {
    expect(validateEnv(PRODUCTION_ENV).NODE_ENV).toBe('production')
    expect(
      validateEnv({ ...PRODUCTION_ENV, PAYMENT_DRIVER: 'dc_next', DC_NEXT_WEBHOOK_SECRET: STRONG_SECRET })
        .PAYMENT_DRIVER,
    ).toBe('dc_next')
  })

  it.each([
    ['мок-банк', { PAYMENT_DRIVER: 'mock_bank', MOCK_BANK_WEBHOOK_SECRET: STRONG_SECRET }, /PAYMENT_DRIVER/],
    ['драйвер по умолчанию', { PAYMENT_DRIVER: undefined }, /PAYMENT_DRIVER/],
    ['код OTP в ответе', { MOCK_SMS_EXPOSE_CODE_IN_RESPONSE: 'true' }, /MOCK_SMS_EXPOSE_CODE_IN_RESPONSE/],
    ['LOG_LEVEL=debug', { LOG_LEVEL: 'debug' }, /LOG_LEVEL/],
    ['LOG_LEVEL=trace', { LOG_LEVEL: 'trace' }, /LOG_LEVEL/],
    ['нет INTERNAL_API_KEY', { INTERNAL_API_KEY: undefined }, /INTERNAL_API_KEY/],
    [
      'INTERNAL_API_KEY из compose',
      { INTERNAL_API_KEY: 'dev-only-internal-api-key-change-me' },
      /INTERNAL_API_KEY/,
    ],
    ['пустой секрет Alif', { ALIF_MOBI_WEBHOOK_SECRET: '' }, /ALIF_MOBI_WEBHOOK_SECRET/],
    ['нет секрета DC Next', { PAYMENT_DRIVER: 'dc_next' }, /DC_NEXT_WEBHOOK_SECRET/],
    [
      'пароль app_role из миграции',
      { DATABASE_URL: 'postgres://app_role:dorutj_dev_app_role_password@db:5432/d' },
      /DATABASE_URL/,
    ],
    [
      'пароль Redis из compose',
      { REDIS_URL: 'redis://:dorutj_dev_redis_password@redis:6379/0' },
      /REDIS_URL/,
    ],
  ])('%s: процесс не стартует', (_name, override, message) => {
    expect(() => validateEnv({ ...PRODUCTION_ENV, ...override })).toThrow(message)
  })

  it('тестовая JWT-пара из репозитория запрещена, в development разрешена', () => {
    const testPair = {
      JWT_PRIVATE_KEY: readFileSync(`${REPO_ROOT}/tests/e2e/fixtures/test-jwt-private-key.pem`, 'utf8'),
      JWT_PUBLIC_KEY: readFileSync(`${REPO_ROOT}/tests/e2e/fixtures/test-jwt-public-key.pem`, 'utf8'),
    }
    expect(() => validateEnv({ ...PRODUCTION_ENV, ...testPair })).toThrow(
      /JWT_PRIVATE_KEY.*\n.*JWT_PUBLIC_KEY/,
    )
    expect(validateEnv({ ...VALID_ENV, ...testPair }).NODE_ENV).toBe('development')
  })

  it('PEM с правильными границами, но битым телом отклоняется', () => {
    const broken = '-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----'
    expect(() => validateEnv({ ...PRODUCTION_ENV, JWT_PUBLIC_KEY: broken })).toThrow(/JWT_PUBLIC_KEY/)
  })

  it('перечисляет все проблемы сразу и не печатает значения', () => {
    const run = () => validateEnv({ ...VALID_ENV, NODE_ENV: 'production', INTERNAL_API_KEY: 'leaked-value' })
    expect(run).toThrow(/PAYMENT_DRIVER[\s\S]*INTERNAL_API_KEY/)
    expect(run).not.toThrow(/leaked-value/)
  })

  it('дев-набор из .env.example по-прежнему стартует в development', () => {
    const config = validateEnv({
      ...VALID_ENV,
      DATABASE_URL: 'postgres://app_role:dorutj_dev_app_role_password@localhost:5432/dorutj',
      DEV_FIXED_OTP: 'true',
      LOG_LEVEL: 'debug',
      PAYMENT_DRIVER: 'mock_bank',
    })
    expect(config.PAYMENT_DRIVER).toBe('mock_bank')
  })
})
