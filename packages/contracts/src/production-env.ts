/**
 * Проверки ENV при `NODE_ENV=production`, общие для apps/api и apps/worker: с дев-паролями из
 * репозитория и подробными логами процесс не стартует. Значения переменных в сообщения не попадают.
 */

/** Общий секрет короче подбирается; `openssl rand -hex 32` даёт 64 символа. */
export const PRODUCTION_SECRET_MIN_LENGTH = 32

/** Подстроки дев-паролей и плейсхолдеров, которые лежат в этом репозитории (compose, миграции, `.env.example`). */
const REPOSITORY_SECRET_MARKERS = ['dorutj_dev_', 'dev-only-', 'change-me', 'change_me'] as const

const VERBOSE_LOG_LEVELS: readonly string[] = ['debug', 'trace']

export interface ProductionEnvIssue {
  readonly name: string
  readonly message: string
}

export interface ProductionEnv {
  readonly DATABASE_URL: string
  readonly REDIS_URL: string
  readonly INTERNAL_API_KEY?: string | undefined
  readonly LOG_LEVEL?: string | undefined
}

/** Пароль или строка подключения с паролем, известным из репозитория. */
export function isRepositorySecret(value: string): boolean {
  const normalized = value.toLowerCase()
  return REPOSITORY_SECRET_MARKERS.some((marker) => normalized.includes(marker))
}

/** Обязательный секрет: задан, достаточно длинный и не взят из репозитория. */
export function findSecretIssue(name: string, value: string | undefined): ProductionEnvIssue | undefined {
  if (value === undefined || value.length === 0) {
    return { name, message: 'обязателен в production' }
  }
  if (isRepositorySecret(value)) {
    return { name, message: 'значение из репозитория запрещено в production, сгенерируйте своё' }
  }
  if (value.length < PRODUCTION_SECRET_MIN_LENGTH) {
    return { name, message: `в production нужно не меньше ${String(PRODUCTION_SECRET_MIN_LENGTH)} символов` }
  }
  return undefined
}

export function findCommonProductionIssues(env: ProductionEnv): readonly ProductionEnvIssue[] {
  const issues: ProductionEnvIssue[] = []
  for (const name of ['DATABASE_URL', 'REDIS_URL'] as const) {
    if (isRepositorySecret(env[name])) {
      issues.push({ name, message: 'пароль из репозитория запрещён в production' })
    }
  }
  const internalKeyIssue = findSecretIssue('INTERNAL_API_KEY', env.INTERNAL_API_KEY)
  if (internalKeyIssue !== undefined) {
    issues.push(internalKeyIssue)
  }
  if (env.LOG_LEVEL !== undefined && VERBOSE_LOG_LEVELS.includes(env.LOG_LEVEL)) {
    issues.push({
      name: 'LOG_LEVEL',
      message: `${env.LOG_LEVEL} запрещён в production, используйте info и выше`,
    })
  }
  return issues
}
