import { describe, expect, it } from 'vitest'
import { getRoutesForRole, NAV_GROUPS } from './role-routes'

// DTJ-357 — 'finance' заменён тремя реальными подразделами (см. role-routes.ts).
const SUPER_ADMIN_PATHS = [
  'tenants',
  'feature-flags',
  'users',
  'audit-log',
  'pharmacies',
  'onboarding-queue',
  'orders',
  'finance/escrow-ledger',
  'finance/payout-schedule',
  'finance/reconciliation-alerts',
  'finance/billing-invoices',
  'finance/commission-rates',
  'analytics/funnel',
  'analytics/platform-metrics',
  'analytics/top-analogs',
  'analytics/onboarding-funnel',
  'support-tickets',
  'undelivered-notifications',
  'settings',
]
const PHARMACY_ADMIN_PATHS = ['my-pharmacies', 'schedule', 'staff', 'integration-keys', 'my-orders']

describe('getRoutesForRole', () => {
  it('super_admin получает все разделы админ-панели, включая модерацию и поддержку', () => {
    const routes = getRoutesForRole('super_admin')
    expect(routes.map((r) => r.path)).toEqual(SUPER_ADMIN_PATHS)
  })

  it('pharmacy_admin получает разделы кабинета аптеки без заглушки «Отчёты»', () => {
    const routes = getRoutesForRole('pharmacy_admin')
    expect(routes.map((r) => r.path)).toEqual(PHARMACY_ADMIN_PATHS)
  })

  it('support_agent получает очередь обращений поддержки', () => {
    expect(getRoutesForRole('support_agent').map((r) => r.path)).toEqual(['support-tickets'])
  })

  it('очередь верификации доступна только super_admin (зеркало @Roles API)', () => {
    expect(getRoutesForRole('pharmacy_admin').map((r) => r.path)).not.toContain('onboarding-queue')
    expect(getRoutesForRole('support_agent').map((r) => r.path)).not.toContain('onboarding-queue')
  })

  it('у каждого маршрута есть группа меню', () => {
    const allRoutes = [...getRoutesForRole('super_admin'), ...getRoutesForRole('pharmacy_admin')]
    for (const route of allRoutes) {
      expect(NAV_GROUPS).toContain(route.group)
    }
  })

  it.each(['customer', 'pharmacist', 'courier'] as const)(
    'роль %s получает ПУСТОЙ список маршрутов /admin/*',
    (role) => {
      expect(getRoutesForRole(role)).toEqual([])
    },
  )

  it('null (нет сессии) получает пустой список', () => {
    expect(getRoutesForRole(null)).toEqual([])
  })

  it('ни один путь super_admin не совпадает с путём pharmacy_admin (нет коллизий в общем /admin/*)', () => {
    const overlap = SUPER_ADMIN_PATHS.filter((p) => (PHARMACY_ADMIN_PATHS as readonly string[]).includes(p))
    expect(overlap).toEqual([])
  })

  it('каждый маршрут имеет непустой titleKey (i18n, не хардкод)', () => {
    const allRoutes = [...getRoutesForRole('super_admin'), ...getRoutesForRole('pharmacy_admin')]
    for (const route of allRoutes) {
      expect(route.titleKey).toMatch(/^admin\.nav\./)
    }
  })
})
