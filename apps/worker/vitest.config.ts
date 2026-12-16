import { defineConfig } from 'vitest/config'

/**
 * Конфиг тестов `apps/worker`. `coverage.enabled` валит обычный `vitest run` при покрытии ниже 70%.
 *
 * `pool: 'forks'` + `fileParallelism: false`: интеграционные спеки (`unpaid-order-timeout`, `pickup-sla-timeout`,
 * `payout-execution`) сеют `orders.order_number` независимыми счётчиками с одним префиксом и конфликтуют на
 * `orders_order_number_key` при параллельном запуске файлов против одной БД (тот же приём, что в
 * `apps/api/vitest.integration.config.ts`).
 *
 * Project'ы `unit` и `full-boot-di` (`*.module.spec.ts` поднимают реальный Nest-контейнер): под параллельным
 * `turbo run test` трансформ графа не укладывается в дефолтные 5с, поэтому у `full-boot-di` `testTimeout: 30_000`
 * и отдельный форк. Оба project'а наследуют `forks` и `fileParallelism: false`.
 */

const COVERAGE_THRESHOLD_PERCENT = 70

// Общие исключения для project'ов `unit` и `full-boot-di`.
const COMMON_EXCLUDE = [
  '**/node_modules/**',
  // `dist/**` содержит скомпилированные `*.spec.js`, их повторно запускать не нужно.
  'dist/**',
]

// DI-спеки с реальным Nest-контейнером (см. JSDoc файла).
const FULL_BOOT_DI_INCLUDE = ['src/**/*.module.spec.ts']

export default defineConfig({
  test: {
    environment: 'node',
    coverage: {
      provider: 'v8',
      enabled: true,
      reporter: ['text', 'html'],
      include: ['src/common/**/*.ts', 'src/jobs/**/*.ts'],
      // `*.module.ts` — чистая DI-разводка Nest (метаданные `@Module`, без своей логики).
      // `outbox-relay.scheduler.ts` требует реального BullMQ `Worker`/Redis; логика вынесена в `outbox-relay.processor.ts`.
      exclude: ['**/*.spec.ts', '**/*.d.ts', '**/*.module.ts', '**/outbox-relay.scheduler.ts'],
      thresholds: {
        lines: COVERAGE_THRESHOLD_PERCENT,
        statements: COVERAGE_THRESHOLD_PERCENT,
        branches: COVERAGE_THRESHOLD_PERCENT,
        functions: COVERAGE_THRESHOLD_PERCENT,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          exclude: [...COMMON_EXCLUDE, ...FULL_BOOT_DI_INCLUDE],
          pool: 'forks',
          fileParallelism: false,
        },
      },
      {
        extends: true,
        test: {
          name: 'full-boot-di',
          include: FULL_BOOT_DI_INCLUDE,
          exclude: COMMON_EXCLUDE,
          pool: 'forks',
          fileParallelism: false,
          testTimeout: 30_000,
        },
      },
    ],
  },
})
