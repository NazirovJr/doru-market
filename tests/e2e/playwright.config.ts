/**
 * Playwright-конфиг. В R1 только Chromium (SRS-NFR-059) — ровно один проект.
 *
 * `testMatch: '**\/*.pw.spec.ts'` отделяет Playwright-спеки от Vitest-самопроверок хелперов (`helpers/*.spec.ts`).
 * `retries`: 0 локально / 1 в CI — компенсируют сетевую флакиность Docker-стека, не маскируют баги (SRS-NFR-030:
 * детерминированность через `FixedClockAdapter`/`FixedOtpGeneratorAdapter`/`SequentialTestIdGenerator` обязательна).
 * Таймауты выше дефолтов Playwright (30s/5s) — запас под медленную мобильную сеть.
 *
 * `executablePath`: окружение предустанавливает Chromium фиксированной ревизии (`PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`,
 * `chromium-1194`), а `playwright-core` по умолчанию ищет другую. При смене версии `@playwright/test` обновить ревизию
 * в пути (`ls $PLAYWRIGHT_BROWSERS_PATH`).
 */
import { defineConfig, devices } from '@playwright/test'

const DEFAULT_BASE_URL = 'http://localhost:3000'
const TEST_TIMEOUT_MS = 60_000
const EXPECT_TIMEOUT_MS = 15_000
const CI_RETRIES = 1
const LOCAL_RETRIES = 0

const PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH
const CHROMIUM_EXECUTABLE_PATH =
  PLAYWRIGHT_BROWSERS_PATH !== undefined
    ? `${PLAYWRIGHT_BROWSERS_PATH}/chromium-1194/chrome-linux/chrome`
    : undefined

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.pw.spec.ts',
  globalSetup: './global-setup.ts',
  timeout: TEST_TIMEOUT_MS,
  expect: { timeout: EXPECT_TIMEOUT_MS },
  retries: process.env.CI !== undefined ? CI_RETRIES : LOCAL_RETRIES,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? DEFAULT_BASE_URL,
    trace: 'retain-on-failure',
    launchOptions: CHROMIUM_EXECUTABLE_PATH !== undefined ? { executablePath: CHROMIUM_EXECUTABLE_PATH } : {},
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
