import type { Page } from '@playwright/test'
import type { ApiSession } from './login-via-api.js'

// Сажает результат `loginViaApi()` в `apps/web` без прогона формы логина — в том же виде, что после
// реального входа: refresh-токен в HttpOnly-cookie API, в localStorage только `user` (признак входа).
// Access-токен приложение получит само через `/auth/refresh`, поэтому cookie одноразовая: refresh ротируется.
const AUTH_STORAGE_KEY = 'dorutj.auth'
const ZUSTAND_PERSIST_DEFAULT_VERSION = 0
const REFRESH_COOKIE_NAME = 'dorutj_rt_web'
const REFRESH_COOKIE_PATH = '/api/v1/auth'

export async function injectBrowserSession(page: Page, session: ApiSession, apiUrl: string): Promise<void> {
  await page.context().addCookies([
    {
      name: REFRESH_COOKIE_NAME,
      value: session.refreshToken,
      domain: new URL(apiUrl).hostname,
      path: REFRESH_COOKIE_PATH,
      httpOnly: true,
      sameSite: 'Strict',
    },
  ])
  const persisted = { state: { user: session.user }, version: ZUSTAND_PERSIST_DEFAULT_VERSION }
  await page.addInitScript(
    ([key, value]) => {
      window.localStorage.setItem(key, value)
    },
    [AUTH_STORAGE_KEY, JSON.stringify(persisted)] as const,
  )
}
