/**
 * Подхватывает `.env` из текущего каталога процесса (`apps/<имя>` при `pnpm dev`/`start:prod`)
 * ДО создания приложения. Уже заданные переменные окружения не перезаписываются, а в контейнере
 * файла нет — тогда это no-op. Должен импортироваться в `main.ts` первым: ESM вычисляет
 * импорты по порядку, и модули, читающие `process.env`, увидят уже загруженные значения.
 */
import { existsSync } from 'node:fs'

const ENV_FILE = '.env'

if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE)
}
