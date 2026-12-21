/**
 * `migrate.ts` (EP-01, DTJ-012, SRS-DB-031/032) — программный раннер
 * `drizzle-kit migrate` для вызова из контейнера `migrate` (target `migrator`) и CI.
 *
 * Идемпотентен (журнал `drizzle/meta/_journal.json` отслеживает применённые
 * миграции). При недоступности БД — бросает с понятным сообщением и
 * таймаутом (`DB_CONNECT_TIMEOUT_MS` из ENV, SRS-DB-032).
 *
 * После миграций выставляет пароли прикладных ролей из ENV — см. `role-passwords.ts`.
 */
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'
import pino from 'pino'
import { isRepositorySecret } from '@dorutj/contracts'
import { applyRoleChanges, planRoleChanges } from './role-passwords.js'

const DEFAULT_DB_CONNECT_TIMEOUT_MS = 5_000
const DB_POOL_MAX_DEFAULT = 10

// Миграции идут под ролью-мигратором (`dorutj_migrator`): роль `app_role`, под которой живёт
// приложение (DATABASE_URL), создаёт сама миграция 0031, то есть на чистой БД её ещё нет.
// Без MIGRATOR_DATABASE_URL — прежнее поведение (DATABASE_URL), его задают CI и контейнер `migrate`.
const dbUrl = [process.env.MIGRATOR_DATABASE_URL, process.env.DATABASE_URL].find(
  (value) => value !== undefined && value.length > 0,
)
if (dbUrl === undefined) {
  // eslint-disable-next-line no-console -- CLI-скрипт, не часть Nest-приложения.
  console.error('MIGRATOR_DATABASE_URL (или DATABASE_URL) is required for db:migrate')
  process.exit(1)
}

const connectTimeoutMs = Number(process.env.DB_CONNECT_TIMEOUT_MS) || DEFAULT_DB_CONNECT_TIMEOUT_MS
const poolMax = Number(process.env.DB_POOL_MAX) || DB_POOL_MAX_DEFAULT

// Standalone pino-логгер: миграция запускается ДО bootstrap'а Nest, без DI.
const logger = pino({ name: 'db-migrate', level: process.env.LOG_LEVEL ?? 'info' })
const pool = new Pool({
  connectionString: dbUrl,
  max: poolMax,
  connectionTimeoutMillis: connectTimeoutMs,
})

async function runMigrations(connectionUrl: string): Promise<void> {
  if (process.env.NODE_ENV === 'production' && isRepositorySecret(connectionUrl)) {
    throw new Error('пароль мигратора из репозитория запрещён в production, задайте свой POSTGRES_PASSWORD')
  }
  const roleChanges = planRoleChanges(process.env)
  const db = drizzle(pool)
  logger.info('Applying migrations from ./migrations...')
  await migrate(db, { migrationsFolder: './migrations' })
  logger.info('Migrations applied successfully')
  await applyRoleChanges(pool, roleChanges)
  logger.info({ roles: roleChanges.map(({ role }) => role) }, 'Database role passwords synced from ENV')
  await pool.end()
}

runMigrations(dbUrl).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  logger.error({ err: error }, `Migration failed: ${message}`)
  void pool.end().finally(() => {
    process.exit(1)
  })
})
