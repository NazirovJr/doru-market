/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  /** Только dev: заголовок X-Tenant-Slug (на localhost Host не определяет тенанта). */
  readonly VITE_TENANT_SLUG?: string
}
