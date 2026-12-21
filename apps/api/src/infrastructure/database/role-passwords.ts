/**
 * Пароли ролей БД после миграций (аудит, находка M6). Миграции 0031 и 0055 создают `app_role` и
 * `audit_retention_role` с дев-паролями из репозитория; применённые миграции не меняются, поэтому
 * контейнер `migrate` каждый раз выставляет пароли из ENV:
 *  - `APP_ROLE_PASSWORD` — пароль `app_role`;
 *  - `AUDIT_RETENTION_DATABASE_URL` — из неё берётся пароль `audit_retention_role`.
 * В production `APP_ROLE_PASSWORD` обязателен, а роль аудита без своей строки подключения теряет право входа.
 * Вне production незаданная переменная оставляет роль как есть.
 */
import { isRepositorySecret } from '@dorutj/contracts'

const APP_ROLE = 'app_role'
const AUDIT_RETENTION_ROLE = 'audit_retention_role'

export interface RolePasswordEnv {
  readonly NODE_ENV?: string | undefined
  readonly APP_ROLE_PASSWORD?: string | undefined
  readonly AUDIT_RETENTION_DATABASE_URL?: string | undefined
}

/** `password: null` — роль теряет право входа. */
export interface RoleChange {
  readonly role: string
  readonly password: string | null
}

export interface SqlClient {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value.length === 0 ? undefined : value
}

function auditRetentionPassword(rawUrl: string): string {
  const url = new URL(rawUrl)
  const password = decodeURIComponent(url.password)
  if (url.username !== AUDIT_RETENTION_ROLE || password.length === 0) {
    throw new Error(`AUDIT_RETENTION_DATABASE_URL: нужны роль ${AUDIT_RETENTION_ROLE} и её пароль`)
  }
  return password
}

function assertOwnPassword(name: string, password: string): void {
  if (isRepositorySecret(password)) {
    throw new Error(`${name}: пароль из репозитория запрещён в production`)
  }
}

/** Проверяет ENV до миграций, чтобы ошибка конфигурации не оставила схему обновлённой наполовину. */
export function planRoleChanges(env: RolePasswordEnv): readonly RoleChange[] {
  const isProduction = env.NODE_ENV === 'production'
  const appPassword = nonEmpty(env.APP_ROLE_PASSWORD)
  const auditUrl = nonEmpty(env.AUDIT_RETENTION_DATABASE_URL)
  const auditPassword = auditUrl === undefined ? undefined : auditRetentionPassword(auditUrl)

  if (isProduction) {
    if (appPassword === undefined) {
      throw new Error(
        'APP_ROLE_PASSWORD обязателен в production: без него app_role остаётся с паролем из репозитория',
      )
    }
    assertOwnPassword('APP_ROLE_PASSWORD', appPassword)
    if (auditPassword !== undefined) assertOwnPassword('AUDIT_RETENTION_DATABASE_URL', auditPassword)
  }

  const changes: RoleChange[] = []
  if (appPassword !== undefined) changes.push({ role: APP_ROLE, password: appPassword })
  if (auditPassword !== undefined) changes.push({ role: AUDIT_RETENTION_ROLE, password: auditPassword })
  else if (isProduction) changes.push({ role: AUDIT_RETENTION_ROLE, password: null })
  return changes
}

/** `ALTER ROLE` не принимает параметры, поэтому имя и пароль экранирует сам Postgres через `format`. */
export async function applyRoleChanges(client: SqlClient, changes: readonly RoleChange[]): Promise<void> {
  await Promise.all(changes.map((change) => applyRoleChange(client, change)))
}

async function applyRoleChange(client: SqlClient, { role, password }: RoleChange): Promise<void> {
  const { rows } =
    password === null
      ? await client.query(`SELECT format('ALTER ROLE %I NOLOGIN PASSWORD NULL', $1::text) AS statement`, [
          role,
        ])
      : await client.query(
          `SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', $1::text, $2::text) AS statement`,
          [role, password],
        )
  await client.query(String(rows[0]?.statement))
}
