import { generateKeyPairSync } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

/**
 * Конфиг unit-тестов `apps/api`. `test.env` задаёт валидный ENV, чтобы Zod-схема `AppConfigModule` не падала
 * при импорте; unit-тесты самой схемы вызывают `validateEnv(...)` напрямую.
 */

// Одноразовая RSA-пара для JWT_PRIVATE_KEY/JWT_PUBLIC_KEY: схема ENV требует их на старте, а
// секретов в репозитории быть не должно — ключи рождаются при загрузке конфига и живут один прогон.
const JWT_TEST_KEYS = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})

// Порог покрытия ≥70%; `coverage.enabled` валит обычный `vitest run` при просадке без флага `--coverage`.
const COVERAGE_THRESHOLD_PERCENT = 70

// Общие исключения для project'ов `unit` и `full-boot-di`.
const COMMON_EXCLUDE = [
  '**/node_modules/**',
  // `dist/**` содержит скомпилированные `*.spec.js` (tsconfig включает спеки ради `tsc --noEmit`).
  'dist/**',
  // У интеграционного набора свой конфиг (`vitest.integration.config.ts`: `forks`, `fileParallelism: false`): его
  // файлы делят одну Postgres-БД и делают `TRUNCATE`/`INSERT` по общим таблицам. Наборы не должны пересекаться.
  'test/integration/**',
]

// DI-спеки, поднимающие реальный Nest-контейнер целиком (`*.full-boot.di.spec.ts`, `*driver.spec.ts`).
const FULL_BOOT_DI_INCLUDE = ['src/**/*.full-boot.di.spec.ts', 'src/**/*driver.spec.ts']

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://test:test@localhost:5432/dorutj_test',
      REDIS_URL: 'redis://localhost:6379',
      CORS_STATIC_ORIGINS: 'http://localhost:5173',
      LOG_LEVEL: 'error',
      JWT_PRIVATE_KEY: JWT_TEST_KEYS.privateKey,
      JWT_PUBLIC_KEY: JWT_TEST_KEYS.publicKey,
    },
    coverage: {
      provider: 'v8',
      enabled: true,
      reporter: ['text', 'html'],
      include: ['src/common/**/*.ts', 'src/config/**/*.ts'],
      exclude: ['**/*.spec.ts', '**/*.d.ts'],
      thresholds: {
        lines: COVERAGE_THRESHOLD_PERCENT,
        statements: COVERAGE_THRESHOLD_PERCENT,
        branches: COVERAGE_THRESHOLD_PERCENT,
        functions: COVERAGE_THRESHOLD_PERCENT,
      },
    },
    /**
     * Два project'а. Full-boot DI-спеки компилируют граф модулей через `await import(...)` (~9с изолированно,
     * до ~20с под параллельным `turbo run test` на 4 CPU). В разных форках каждый файл прогревал бы трансформ
     * заново, поэтому `full-boot-di` идёт последовательно в одном форке (`pool: 'forks'`, `fileParallelism: false`).
     * `testTimeout: 60_000` — запас ~3× от худшего замера; фактический бюджет задаёт `FULL_BOOT_TIMEOUT_MS` в файлах.
     * `unit` — остальные спеки на дефолтном пуле.
     */
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          exclude: [...COMMON_EXCLUDE, ...FULL_BOOT_DI_INCLUDE],
        },
      },
      {
        extends: true,
        test: {
          name: 'full-boot-di',
          include: FULL_BOOT_DI_INCLUDE,
          exclude: COMMON_EXCLUDE,
          pool: 'forks',
          // Vitest 4 убрал `poolOptions.forks.singleFork`; эквивалент — `fileParallelism: false`.
          fileParallelism: false,
          testTimeout: 60_000,
        },
      },
    ],
  },
})
