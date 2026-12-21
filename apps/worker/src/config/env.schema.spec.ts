import { describe, expect, it } from 'vitest'
import { validateWorkerEnv } from './env.schema.js'

const VALID_ENV = {
  REDIS_URL: 'redis://localhost:6379',
  DATABASE_URL: 'postgres://user:pass@localhost:5432/dorutj',
}

describe('validateWorkerEnv', () => {
  it('принимает валидный набор ENV и подставляет дефолты WORKER_HEALTH_PORT/LOG_LEVEL', () => {
    const result = validateWorkerEnv(VALID_ENV)

    expect(result.REDIS_URL).toBe(VALID_ENV.REDIS_URL)
    expect(result.DATABASE_URL).toBe(VALID_ENV.DATABASE_URL)
    expect(result.WORKER_HEALTH_PORT).toBe(3001)
    expect(result.LOG_LEVEL).toBe('info')
    expect(result.API_INTERNAL_URL).toBe('http://localhost:3000')
    expect(result.MOCK_BANK_WEBHOOK_SECRET).toBeUndefined()
  })

  it('DTJ-238: уважает явно заданные API_INTERNAL_URL/MOCK_BANK_WEBHOOK_SECRET', () => {
    const result = validateWorkerEnv({
      ...VALID_ENV,
      API_INTERNAL_URL: 'http://api:3000',
      MOCK_BANK_WEBHOOK_SECRET: 'test-secret',
    })

    expect(result.API_INTERNAL_URL).toBe('http://api:3000')
    expect(result.MOCK_BANK_WEBHOOK_SECRET).toBe('test-secret')
  })

  it('DTJ-238: бросает на невалидный API_INTERNAL_URL', () => {
    expect(() => validateWorkerEnv({ ...VALID_ENV, API_INTERNAL_URL: 'not-a-url' })).toThrow(
      /API_INTERNAL_URL/,
    )
  })

  it('уважает явно заданные WORKER_HEALTH_PORT и LOG_LEVEL', () => {
    const result = validateWorkerEnv({ ...VALID_ENV, WORKER_HEALTH_PORT: '4000', LOG_LEVEL: 'debug' })

    expect(result.WORKER_HEALTH_PORT).toBe(4000)
    expect(result.LOG_LEVEL).toBe('debug')
  })

  it('бросает, когда REDIS_URL не задан (AC4 DTJ-002)', () => {
    const { REDIS_URL: _omit, ...withoutRedis } = VALID_ENV
    expect(() => validateWorkerEnv(withoutRedis)).toThrow(/REDIS_URL/)
  })

  it('бросает, когда REDIS_URL не является валидным URL', () => {
    expect(() => validateWorkerEnv({ ...VALID_ENV, REDIS_URL: 'not-a-url' })).toThrow()
  })

  it('бросает, когда DATABASE_URL не задан', () => {
    const { DATABASE_URL: _omit, ...withoutDb } = VALID_ENV
    expect(() => validateWorkerEnv(withoutDb)).toThrow(/DATABASE_URL/)
  })

  it('бросает на неизвестное значение LOG_LEVEL', () => {
    expect(() => validateWorkerEnv({ ...VALID_ENV, LOG_LEVEL: 'verbose' })).toThrow()
  })

  it('DTJ-377: дефолты AUDIT_LOG_RETENTION_*, AUDIT_RETENTION_DATABASE_URL не задан по умолчанию', () => {
    const result = validateWorkerEnv(VALID_ENV)

    expect(result.AUDIT_LOG_RETENTION_YEARS).toBe(5)
    expect(result.AUDIT_LOG_RETENTION_CRON).toBe('0 3 1 */3 *')
    expect(result.AUDIT_LOG_RETENTION_BATCH_SIZE).toBe(1000)
    expect(result.AUDIT_RETENTION_DATABASE_URL).toBeUndefined()
  })

  it('DTJ-377: уважает явно заданный AUDIT_RETENTION_DATABASE_URL, бросает на невалидный', () => {
    const result = validateWorkerEnv({
      ...VALID_ENV,
      AUDIT_RETENTION_DATABASE_URL: 'postgres://a:b@localhost:5432/x',
    })
    expect(result.AUDIT_RETENTION_DATABASE_URL).toBe('postgres://a:b@localhost:5432/x')

    expect(() => validateWorkerEnv({ ...VALID_ENV, AUDIT_RETENTION_DATABASE_URL: 'not-a-url' })).toThrow(
      /AUDIT_RETENTION_DATABASE_URL/,
    )
  })
})

describe('validateWorkerEnv: production (аудит C1, M6)', () => {
  const PRODUCTION_ENV = {
    NODE_ENV: 'production',
    REDIS_URL: 'redis://:41ab99cd@redis:6379/0',
    DATABASE_URL: 'postgres://app_role:8c1f0e77@postgres:5432/dorutj',
    INTERNAL_API_KEY: 'f'.repeat(64),
  }

  it('стартует со своими секретами, без NODE_ENV остаётся development', () => {
    expect(validateWorkerEnv(PRODUCTION_ENV).NODE_ENV).toBe('production')
    expect(validateWorkerEnv(VALID_ENV).NODE_ENV).toBe('development')
  })

  it.each([
    ['INTERNAL_API_KEY', undefined],
    ['INTERNAL_API_KEY', 'dev-only-internal-api-key-change-me'],
    ['REDIS_URL', 'redis://:dorutj_dev_redis_password@redis:6379/0'],
    ['DATABASE_URL', 'postgres://app_role:dorutj_dev_app_role_password@postgres:5432/dorutj'],
    [
      'AUDIT_RETENTION_DATABASE_URL',
      'postgres://audit_retention_role:dorutj_dev_audit_retention_password@db:5432/d',
    ],
    ['LOG_LEVEL', 'debug'],
  ])('%s=%s: процесс не стартует', (name, value) => {
    expect(() => validateWorkerEnv({ ...PRODUCTION_ENV, [name]: value })).toThrow(new RegExp(name))
  })
})
