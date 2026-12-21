import { describe, expect, it } from 'vitest'
import { findCommonProductionIssues, findSecretIssue, isRepositorySecret } from './production-env.js'

const STRONG_SECRET = 'a'.repeat(32)
const SAFE_ENV = {
  DATABASE_URL: 'postgres://app_role:8c1f0e@postgres:5432/dorutj',
  REDIS_URL: 'redis://:77ab31@redis:6379/0',
  INTERNAL_API_KEY: STRONG_SECRET,
  LOG_LEVEL: 'info',
}

const namesOf = (env: Parameters<typeof findCommonProductionIssues>[0]) =>
  findCommonProductionIssues(env).map((issue) => issue.name)

describe('isRepositorySecret', () => {
  it.each([
    'dorutj_dev_only_password',
    'dorutj_dev_app_role_password',
    'dorutj_dev_audit_retention_password',
    'dorutj_dev_redis_password',
    'dev-only-internal-api-key-change-me',
    'CHANGE_ME',
  ])('узнаёт %s', (value) => {
    expect(isRepositorySecret(value)).toBe(true)
  })

  it('не трогает случайное значение', () => {
    expect(isRepositorySecret('9f3c2b7e5d')).toBe(false)
  })
})

describe('findSecretIssue', () => {
  it.each([undefined, '', 'short', 'dev-only-internal-api-key-change-me'])('отклоняет %s', (value) => {
    expect(findSecretIssue('INTERNAL_API_KEY', value)?.name).toBe('INTERNAL_API_KEY')
  })

  it('принимает длинный случайный секрет', () => {
    expect(findSecretIssue('INTERNAL_API_KEY', STRONG_SECRET)).toBeUndefined()
  })

  it('не раскрывает значение в сообщении', () => {
    expect(findSecretIssue('INTERNAL_API_KEY', 'short-secret')?.message).not.toContain('short-secret')
  })
})

describe('findCommonProductionIssues', () => {
  it('безопасное окружение проходит, LOG_LEVEL можно не задавать', () => {
    const { LOG_LEVEL: _level, ...withoutLevel } = SAFE_ENV
    expect(findCommonProductionIssues(SAFE_ENV)).toEqual([])
    expect(findCommonProductionIssues(withoutLevel)).toEqual([])
  })

  it('перечисляет все проблемы сразу', () => {
    expect(
      namesOf({
        DATABASE_URL: 'postgres://app_role:dorutj_dev_app_role_password@postgres:5432/dorutj',
        REDIS_URL: 'redis://:dorutj_dev_redis_password@redis:6379/0',
        LOG_LEVEL: 'debug',
      }),
    ).toEqual(['DATABASE_URL', 'REDIS_URL', 'INTERNAL_API_KEY', 'LOG_LEVEL'])
  })
})
