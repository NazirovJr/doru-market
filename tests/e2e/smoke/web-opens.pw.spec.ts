/**
 * Живой smoke-тест открытия `apps/web` (DTJ-417, не CUJ — см. JSDoc `api-health.pw.spec.ts`).
 *
 * `E2E_WEB_URL` — адрес `apps/web`: в CI это nginx compose-стека (`http://localhost`), локально —
 * `pnpm --filter @dorutj/web dev` (CORS API разрешает только origin вида `http://localhost:<порт>`).
 * Без `E2E_WEB_URL` — `test.skip` (осознанный пропуск, не флак).
 */
import { test, expect } from '@playwright/test'

test.describe('smoke: apps/web открывается (DTJ-417, не CUJ)', () => {
  const webUrl = process.env.E2E_WEB_URL
  test.skip(webUrl === undefined, 'запускается только с E2E_WEB_URL=<адрес поднятого apps/web>')

  test('главная страница apps/web загружается и рендерит контент', async ({ page }) => {
    await page.goto(webUrl!)
    await expect(page.locator('body')).not.toBeEmpty()
    await expect(page).toHaveTitle(/.+/)
  })
})
