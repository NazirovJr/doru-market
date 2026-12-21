/**
 * Чистая логика `scripts/dev/itest.mjs`: разбор аргументов, адреса, сравнение прогонов по именам
 * тестов (порт `scripts/coordinator/cmp.js`). Без побочных эффектов — покрыта `itest-lib.spec.ts`.
 */

export const DEFAULT_DB = 'dorutj_test'
export const DEFAULT_PG_HOST = 'localhost'
export const DEFAULT_PG_PORT = 5432
export const DEFAULT_REDIS_PORT = 6380
/** Порт Redis, на котором может жить чужой проект: интеграционные спеки чистят БД Redis, сюда нельзя. */
export const FORBIDDEN_REDIS_PORT = 6379

/** Разбор `pnpm itest [тег] [--baseline тег]... [--db имя] [--redis-db N] [--baseline-dir путь] [-- файлы vitest]`. */
export function parseItestArgs(argv) {
  const separator = argv.indexOf('--')
  const own = separator === -1 ? argv : argv.slice(0, separator)
  const vitestArgs = separator === -1 ? [] : argv.slice(separator + 1)
  const result = {
    tag: undefined,
    baselines: [],
    db: undefined,
    redisDb: undefined,
    baselineDir: undefined,
    help: false,
    errors: [],
    vitestArgs,
  }
  for (let i = 0; i < own.length; i += 1) {
    const arg = own[i]
    const takeValue = (name) => {
      const value = own[i + 1]
      if (value === undefined || value.startsWith('--')) result.errors.push(`${name} требует значение`)
      else i += 1
      return value
    }
    if (arg === '--help' || arg === '-h') result.help = true
    else if (arg === '--baseline') {
      const value = takeValue(arg)
      if (value !== undefined) result.baselines.push(value)
    } else if (arg === '--db') result.db = takeValue(arg)
    else if (arg === '--redis-db') result.redisDb = takeValue(arg)
    else if (arg === '--baseline-dir') result.baselineDir = takeValue(arg)
    else if (arg.startsWith('--')) result.errors.push(`неизвестный флаг ${arg}`)
    else if (result.tag === undefined) result.tag = arg
    else result.errors.push(`лишний аргумент ${arg}`)
  }
  return result
}

/** Имя БД попадает в SQL как идентификатор — допускаем только безопасные символы. */
export function isSafeDbName(name) {
  return /^[a-z_][a-z0-9_]{0,62}$/.test(name)
}

/** Тег попадает в имя файла отчёта. */
export function isSafeTag(tag) {
  return /^[A-Za-z0-9._-]+$/.test(tag)
}

export function buildRedisUrl({ password, port, db }) {
  return `redis://:${encodeURIComponent(password)}@localhost:${port}/${db}`
}

export function buildPgUrl({ user, password, host, port, db }) {
  return `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${db}`
}

/** Номер порта из URL Redis (для защиты от 6379). */
export function redisPortOf(url) {
  try {
    const parsed = new URL(url)
    return parsed.port === '' ? FORBIDDEN_REDIS_PORT : Number.parseInt(parsed.port, 10)
  } catch {
    return Number.NaN
  }
}

/**
 * Множество упавших тестов отчёта vitest `--reporter=json`. Упавший файл учитывается отдельной
 * записью `<file failed>`: при падении в beforeAll vitest помечает все его тесты как skipped.
 */
export function collectFailures(report) {
  const failures = new Set()
  for (const file of report.testResults ?? []) {
    const name = String(file.name)
      .replace(/.*test[\\/]integration[\\/]/, '')
      .replace(/\\/g, '/')
    if (file.status === 'failed') failures.add(`${name} :: <file failed>`)
    for (const assertion of file.assertionResults ?? []) {
      if (assertion.status === 'failed') failures.add(`${name} :: ${assertion.fullName}`)
    }
  }
  return failures
}

/** Падения `current`, которых нет ни в одном из эталонов (`baselines` — массив множеств). */
export function newFailures(current, baselines) {
  const known = new Set(baselines.flatMap((set) => [...set]))
  return [...current].filter((name) => !known.has(name))
}

/** Строка итога прогона. */
export function summarize(tag, report) {
  return `[${tag}] files failed=${report.numFailedTestSuites} tests failed=${report.numFailedTests} passed=${report.numPassedTests} pending=${report.numPendingTests}`
}
