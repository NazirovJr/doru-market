#!/usr/bin/env node
/**
 * `pnpm itest [тег]` — интеграционные тесты apps/api одной командой, без PowerShell и docker exec.
 * Порт `scripts/coordinator/itest.ps1` + `cmp.js`: пересоздаёт тестовую БД, мигрирует мигратором,
 * выдаёт `app_role` роли `test`, чистит ТОЛЬКО свою БД Redis (FLUSHDB), гоняет набор с json-отчётом
 * и сравнивает падения с эталонами по именам тестов.
 *
 * Postgres и Redis должны быть запущены (`pnpm docker:up` или свои). Redis — тестовый, порт 6380,
 * порт 6379 запрещён. Пароли — dev-значения из infra/docker/docker-compose.yml, переопределяются
 * POSTGRES_PASSWORD / REDIS_PASSWORD. Подробности и переменные — docs/guides/integration-tests.md.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildPgUrl,
  buildRedisUrl,
  collectFailures,
  DEFAULT_DB,
  DEFAULT_PG_HOST,
  DEFAULT_PG_PORT,
  DEFAULT_REDIS_PORT,
  FORBIDDEN_REDIS_PORT,
  isSafeDbName,
  isSafeTag,
  newFailures,
  parseItestArgs,
  redisPortOf,
  summarize,
} from './itest-lib.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const API_DIR = path.join(REPO_ROOT, 'apps', 'api')
const IS_WINDOWS = process.platform === 'win32'
const requireFromApi = createRequire(path.join(API_DIR, 'package.json'))

const USAGE = `Использование: pnpm itest [тег] [--baseline тег]... [--db имя] [--redis-db N] [--baseline-dir путь] [-- файлы vitest]
  тег             имя прогона (по умолчанию local); отчёт — itest-<тег>.json в каталоге эталонов
  --baseline тег  сравнить падения с отчётом itest-<тег>.json (можно несколько раз)
  --db имя        тестовая БД, ПЕРЕСОЗДАЁТСЯ (по умолчанию ${DEFAULT_DB})
  --redis-db N    номер БД тестового Redis (по умолчанию 0), чистится FLUSHDB
  --baseline-dir  каталог отчётов (по умолчанию ITEST_BASELINE_DIR или <tmp>/dorutj-coordinator/itest-baselines)
  -- файлы        передать остаток vitest (например test/integration/orders/x.spec.ts)`

function fail(message, hint) {
  console.error(`[itest] ОШИБКА: ${message}`)
  if (hint) console.error(`[itest] Что сделать: ${hint}`)
  process.exit(1)
}

const log = (message) => console.log(`[itest] ${message}`)

function connectHint(target) {
  return `Проверьте, что ${target} запущен (pnpm docker:up) и пароль верный (POSTGRES_PASSWORD / REDIS_PASSWORD).`
}

async function recreateDatabase({ pg, adminUrl, db }) {
  const { Client } = pg
  const admin = new Client({ connectionString: adminUrl })
  await admin.connect()
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`)
    const role = await admin.query("SELECT 1 FROM pg_roles WHERE rolname = 'test'")
    if (role.rowCount === 0) {
      await admin.query(
        "CREATE ROLE test WITH LOGIN PASSWORD 'test' NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION",
      )
    }
    await admin.query(`CREATE DATABASE ${db} OWNER test`)
  } finally {
    await admin.end()
  }
}

/** Права роли `test` — те же, что у infra/docker/postgres-init/01-test-database.sql (после `\c <db>`). */
async function grantTestRole({ pg, dbUrl }) {
  const { Client } = pg
  const client = new Client({ connectionString: dbUrl })
  await client.connect()
  try {
    await client.query('ALTER SCHEMA public OWNER TO test')
    await client.query('GRANT ALL ON SCHEMA public TO test')
    await client.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE dorutj_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON TABLES TO test',
    )
    await client.query(
      'ALTER DEFAULT PRIVILEGES FOR ROLE dorutj_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO test',
    )
  } finally {
    await client.end()
  }
}

async function grantAppRole({ pg, dbUrl }) {
  const { Client } = pg
  const client = new Client({ connectionString: dbUrl })
  await client.connect()
  try {
    await client.query('GRANT app_role TO test')
  } finally {
    await client.end()
  }
}

async function flushRedisDb(redisUrl) {
  const Redis = requireFromApi('ioredis')
  const redis = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 })
  try {
    await redis.connect()
    await redis.flushdb() // FLUSHDB, не FLUSHALL: чужие БД Redis не трогаем
  } finally {
    redis.disconnect()
  }
}

function runApi(args, env) {
  return spawnSync('pnpm', ['exec', ...args], {
    cwd: API_DIR,
    env: { ...process.env, ...env },
    stdio: 'inherit',
    shell: IS_WINDOWS,
  })
}

function loadReport(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

async function main() {
  const args = parseItestArgs(process.argv.slice(2))
  if (args.help) return console.log(USAGE)
  if (args.errors.length > 0) fail(args.errors.join('; '), USAGE)

  const tag = args.tag ?? 'local'
  const db = args.db ?? process.env.ITEST_DB ?? DEFAULT_DB
  const redisDb = args.redisDb ?? process.env.ITEST_REDIS_DB ?? '0'
  if (!isSafeTag(tag)) fail(`недопустимый тег «${tag}»`, 'Используйте буквы, цифры, ._-')
  if (!isSafeDbName(db))
    fail(`недопустимое имя БД «${db}»`, 'Используйте строчные латинские буквы, цифры и _.')
  if (!/^\d{1,2}$/.test(String(redisDb)))
    fail(`недопустимый номер БД Redis «${redisDb}»`, 'Номер от 0 до 99.')

  const pgPassword = process.env.POSTGRES_PASSWORD ?? 'dorutj_dev_only_password'
  const redisPassword = process.env.REDIS_PASSWORD ?? 'dorutj_dev_redis_password'
  const pgHost = process.env.POSTGRES_HOST ?? DEFAULT_PG_HOST
  const pgPort = Number(process.env.POSTGRES_PORT ?? DEFAULT_PG_PORT)
  const redisUrl =
    process.env.ITEST_REDIS_URL ??
    buildRedisUrl({ password: redisPassword, port: DEFAULT_REDIS_PORT, db: redisDb })
  if (redisPortOf(redisUrl) === FORBIDDEN_REDIS_PORT) {
    fail(
      `REDIS_URL указывает на порт ${FORBIDDEN_REDIS_PORT}`,
      'На 6379 может жить чужой Redis, а спеки делают FLUSHDB. Используйте тестовый Redis на порту 6380.',
    )
  }

  const baselineDir = path.resolve(
    args.baselineDir ??
      process.env.ITEST_BASELINE_DIR ??
      path.join(os.tmpdir(), 'dorutj-coordinator', 'itest-baselines'),
  )
  mkdirSync(baselineDir, { recursive: true })
  const out = path.join(baselineDir, `itest-${tag}.json`)

  if (!existsSync(path.join(API_DIR, 'node_modules', 'pg'))) {
    fail(
      'зависимости не установлены (нет apps/api/node_modules/pg)',
      'Выполните `pnpm install` в корне репозитория.',
    )
  }
  const pg = requireFromApi('pg')
  const migratorUrl = (dbName) =>
    buildPgUrl({ user: 'dorutj_migrator', password: pgPassword, host: pgHost, port: pgPort, db: dbName })

  log(`Пересоздаю БД ${db} (Postgres ${pgHost}:${pgPort})`)
  try {
    await recreateDatabase({ pg, adminUrl: migratorUrl('dorutj'), db })
    await grantTestRole({ pg, dbUrl: migratorUrl(db) })
  } catch (error) {
    fail(`Postgres: ${error.message}`, connectHint('Postgres'))
  }

  log('Миграции мигратором')
  const migrate = runApi(['tsx', 'src/infrastructure/database/migrate.ts'], {
    DATABASE_URL: migratorUrl(db),
    MIGRATOR_DATABASE_URL: migratorUrl(db),
  })
  if (migrate.status !== 0) fail('миграции не применились', 'Смотрите ошибку выше.')
  await grantAppRole({ pg, dbUrl: migratorUrl(db) })

  log(`FLUSHDB только БД ${redisDb} тестового Redis`)
  try {
    await flushRedisDb(redisUrl)
  } catch (error) {
    fail(`Redis: ${error.message}`, connectHint('тестовый Redis (порт 6380)'))
  }

  log(`Прогон интеграционного набора → ${out}`)
  const vitest = runApi(
    [
      'vitest',
      'run',
      '--config',
      'vitest.integration.config.ts',
      '--reporter=json',
      `--outputFile=${out}`,
      ...args.vitestArgs,
    ],
    {
      DATABASE_URL: buildPgUrl({ user: 'test', password: 'test', host: pgHost, port: pgPort, db }),
      REDIS_URL: redisUrl,
    },
  )
  if (!existsSync(out)) fail(`vitest не записал отчёт (код ${vitest.status})`, 'Смотрите вывод выше.')

  const report = loadReport(out)
  console.log(summarize(tag, report))

  if (args.baselines.length > 0) {
    const baselines = args.baselines.map((baseTag) => {
      const file = path.join(baselineDir, `itest-${baseTag}.json`)
      if (!existsSync(file))
        fail(`нет эталона ${file}`, 'Сначала прогоните `pnpm itest <тег-эталона>` на эталонной ветке.')
      return collectFailures(loadReport(file))
    })
    const current = collectFailures(report)
    const fresh = newFailures(current, baselines)
    console.log(`${tag}: failures ${current.size}, new vs [${args.baselines.join(', ')}]: ${fresh.length}`)
    for (const name of fresh) console.log(`  ${name.slice(0, 220)}`)
    process.exitCode = fresh.length === 0 ? 0 : 1
  } else {
    process.exitCode = report.numFailedTests === 0 && report.numFailedTestSuites === 0 ? 0 : 1
  }
}

main().catch((error) => fail(error.message))
