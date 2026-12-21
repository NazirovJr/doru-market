import { describe, expect, it } from 'vitest'
import { applyRoleChanges, planRoleChanges, type SqlClient } from './role-passwords.js'

const AUDIT_URL = 'postgres://audit_retention_role:p%40ss@postgres:5432/dorutj'

describe('planRoleChanges вне production', () => {
  it('без переменных роли не трогает', () => {
    expect(planRoleChanges({})).toEqual([])
    expect(
      planRoleChanges({ NODE_ENV: 'development', APP_ROLE_PASSWORD: '', AUDIT_RETENTION_DATABASE_URL: '' }),
    ).toEqual([])
  })

  it('дев-пароль из compose разрешён', () => {
    expect(planRoleChanges({ APP_ROLE_PASSWORD: 'dorutj_dev_app_role_password' })).toEqual([
      { role: 'app_role', password: 'dorutj_dev_app_role_password' },
    ])
  })
})

describe('planRoleChanges в production', () => {
  it('без APP_ROLE_PASSWORD миграции не запускаются', () => {
    expect(() => planRoleChanges({ NODE_ENV: 'production' })).toThrow(/APP_ROLE_PASSWORD/)
  })

  it('пароли из репозитория запрещены', () => {
    expect(() =>
      planRoleChanges({ NODE_ENV: 'production', APP_ROLE_PASSWORD: 'dorutj_dev_app_role_password' }),
    ).toThrow(/APP_ROLE_PASSWORD/)
    expect(() =>
      planRoleChanges({
        NODE_ENV: 'production',
        APP_ROLE_PASSWORD: 'own',
        AUDIT_RETENTION_DATABASE_URL:
          'postgres://audit_retention_role:dorutj_dev_audit_retention_password@db:5432/d',
      }),
    ).toThrow(/AUDIT_RETENTION_DATABASE_URL/)
  })

  it('без строки подключения аудита роль аудита теряет право входа', () => {
    expect(planRoleChanges({ NODE_ENV: 'production', APP_ROLE_PASSWORD: 'own' })).toEqual([
      { role: 'app_role', password: 'own' },
      { role: 'audit_retention_role', password: null },
    ])
  })

  it('пароль роли аудита берётся из строки подключения в раскодированном виде', () => {
    expect(
      planRoleChanges({
        NODE_ENV: 'production',
        APP_ROLE_PASSWORD: 'own',
        AUDIT_RETENTION_DATABASE_URL: AUDIT_URL,
      }),
    ).toContainEqual({ role: 'audit_retention_role', password: 'p@ss' })
  })

  it('чужая роль или пустой пароль в строке подключения аудита отклоняются', () => {
    for (const url of ['postgres://app_role:x@db:5432/d', 'postgres://audit_retention_role@db:5432/d']) {
      expect(() => planRoleChanges({ AUDIT_RETENTION_DATABASE_URL: url })).toThrow(/audit_retention_role/)
    }
  })
})

describe('applyRoleChanges', () => {
  it('пароль уходит параметром, выполняется готовая инструкция от Postgres', async () => {
    const prepared: { text: string; values: unknown[] }[] = []
    const executed: string[] = []
    const client: SqlClient = {
      query: (text, values) => {
        if (values === undefined) executed.push(text)
        else prepared.push({ text, values })
        return Promise.resolve({
          rows: values === undefined ? [] : [{ statement: `-- ${String(values[0])}` }],
        })
      },
    }

    await applyRoleChanges(client, [
      { role: 'app_role', password: "it's" },
      { role: 'audit_retention_role', password: null },
    ])

    expect(prepared.map((call) => call.values)).toEqual([['app_role', "it's"], ['audit_retention_role']])
    expect(prepared[0]?.text).toContain('LOGIN PASSWORD %L')
    expect(prepared[1]?.text).toContain('NOLOGIN')
    expect(executed).toEqual(['-- app_role', '-- audit_retention_role'])
  })
})
