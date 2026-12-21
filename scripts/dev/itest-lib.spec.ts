/**
 * Тесты чистой логики `scripts/dev/itest-lib.mjs`: аргументы, адреса, сравнение прогонов по именам тестов.
 */
import { describe, expect, it } from 'vitest'
import {
  buildPgUrl,
  buildRedisUrl,
  collectFailures,
  isSafeDbName,
  isSafeTag,
  newFailures,
  parseItestArgs,
  redisPortOf,
  summarize,
} from './itest-lib.mjs'

const report = (files: { name: string; status: string; tests?: [string, string][] }[]) => ({
  numFailedTestSuites: 1,
  numFailedTests: 2,
  numPassedTests: 10,
  numPendingTests: 3,
  testResults: files.map((f) => ({
    name: f.name,
    status: f.status,
    assertionResults: (f.tests ?? []).map(([fullName, status]) => ({ fullName, status })),
  })),
})

describe('parseItestArgs', () => {
  it('тег, эталоны, флаги и остаток для vitest', () => {
    const args = parseItestArgs([
      'w1',
      '--baseline',
      'base',
      '--baseline',
      'b2',
      '--db',
      'x_db',
      '--redis-db',
      '3',
      '--',
      'a.spec.ts',
    ])
    expect(args).toMatchObject({
      tag: 'w1',
      baselines: ['base', 'b2'],
      db: 'x_db',
      redisDb: '3',
      vitestArgs: ['a.spec.ts'],
      errors: [],
    })
  })

  it('сообщает о неизвестных флагах, лишних аргументах и флаге без значения', () => {
    expect(parseItestArgs(['--wat']).errors).toEqual(['неизвестный флаг --wat'])
    expect(parseItestArgs(['a', 'b']).errors).toEqual(['лишний аргумент b'])
    expect(parseItestArgs(['--db']).errors).toEqual(['--db требует значение'])
  })

  it('--help распознаётся', () => {
    expect(parseItestArgs(['--help']).help).toBe(true)
  })
})

describe('безопасные имена и адреса', () => {
  it('имя БД и тег проверяются', () => {
    expect(isSafeDbName('dorutj_test_w1')).toBe(true)
    expect(isSafeDbName('x; DROP DATABASE dorutj')).toBe(false)
    expect(isSafeDbName('Upper')).toBe(false)
    expect(isSafeTag('w1.run-2')).toBe(true)
    expect(isSafeTag('../etc')).toBe(false)
  })

  it('URL строятся с экранированием пароля, порт Redis извлекается', () => {
    expect(buildRedisUrl({ password: 'p@ss', port: 6380, db: 2 })).toBe('redis://:p%40ss@localhost:6380/2')
    expect(buildPgUrl({ user: 'u', password: 'p', host: 'h', port: 5432, db: 'd' })).toBe(
      'postgres://u:p@h:5432/d',
    )
    expect(redisPortOf('redis://:x@localhost:6380/1')).toBe(6380)
    expect(redisPortOf('redis://localhost/0')).toBe(6379)
    expect(redisPortOf('мусор')).toBeNaN()
  })
})

describe('сравнение прогонов', () => {
  const base = report([
    {
      name: '/r/apps/api/test/integration/orders/a.spec.ts',
      status: 'failed',
      tests: [
        ['A one', 'failed'],
        ['A two', 'passed'],
      ],
    },
  ])
  const current = report([
    {
      name: 'C:\\r\\apps\\api\\test\\integration\\orders\\a.spec.ts',
      status: 'failed',
      tests: [
        ['A one', 'failed'],
        ['A two', 'failed'],
      ],
    },
    { name: '/r/apps/api/test/integration/cart/b.spec.ts', status: 'failed' },
  ])

  it('имена нормализуются, упавший файл — отдельная запись', () => {
    expect([...collectFailures(base)].sort()).toEqual([
      'orders/a.spec.ts :: <file failed>',
      'orders/a.spec.ts :: A one',
    ])
  })

  it('регрессия — падение, которого нет ни в одном эталоне', () => {
    const fresh = newFailures(collectFailures(current), [collectFailures(base)])
    expect(fresh.sort()).toEqual(['cart/b.spec.ts :: <file failed>', 'orders/a.spec.ts :: A two'])
  })

  it('несколько эталонов объединяются, без регрессий список пуст', () => {
    expect(newFailures(collectFailures(base), [collectFailures(base)])).toEqual([])
  })

  it('summarize печатает счётчики', () => {
    expect(summarize('t', base)).toBe('[t] files failed=1 tests failed=2 passed=10 pending=3')
  })
})
