/**
 * Карта `role → RouteConfig[]` раздела `/admin/*`. `router.tsx` строит дерево маршрутов из неё,
 * фильтруя по роли из JWT (`shared/auth/current-role.ts`): чужие разделы физически не монтируются.
 * `layout.tsx` группирует пункты бокового меню по `group`. Права — зеркало `@Roles` контроллеров API:
 * очередь верификации — только `super_admin`; обращения читают и резолвят `support_agent` и `super_admin`.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import { USER_ROLES, type UserRole } from '@dorutj/contracts'

export interface RouteComponentProps {
  readonly titleKey: string
}

export const NAV_GROUPS = [
  'platform',
  'pharmacies',
  'orders',
  'finance',
  'analytics',
  'support',
  'settings',
] as const
export type NavGroup = (typeof NAV_GROUPS)[number]

export interface RouteConfig {
  /** Относительно `/admin/`, напр. `'tenants'` → `/admin/tenants`. */
  readonly path: string
  /** Ключ словаря `@dorutj/i18n` (`admin.nav.*`) для пункта меню/заголовка страницы. */
  readonly titleKey: string
  /** Группа бокового меню (`admin.nav.group.*`). */
  readonly group: NavGroup
  readonly Component: LazyExoticComponent<ComponentType<RouteComponentProps>>
}

const FeatureFlagsPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/feature-flags/ui/feature-flags-page').then((m) => ({ default: m.FeatureFlagsPage })),
)

const TenantsListPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/tenants/ui/tenants-list-page').then((m) => ({ default: m.TenantsListPage })),
)

const AuditLogPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/audit-log/ui/audit-log-page').then((m) => ({ default: m.AuditLogPage })),
)

const UndeliveredNotificationsPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/notifications/ui/undelivered-notifications-page').then((m) => ({
    default: m.UndeliveredNotificationsPage,
  })),
)

const FunnelPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/analytics/ui/funnel-page').then((m) => ({ default: m.FunnelPage })),
)

const PlatformMetricsPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/analytics/ui/platform-metrics-page').then((m) => ({ default: m.PlatformMetricsPage })),
)

const TopAnalogsPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/analytics/ui/top-analogs-page').then((m) => ({ default: m.TopAnalogsPage })),
)

const OnboardingFunnelPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/analytics/ui/onboarding-funnel-page').then((m) => ({ default: m.OnboardingFunnelPage })),
)

const UsersPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/users/ui/users-page').then((m) => ({ default: m.UsersPage })),
)

const PharmacyAccountsPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/pharmacies-crud/ui/pharmacy-accounts-page').then((m) => ({
    default: m.PharmacyAccountsPage,
  })),
)

const OwnPharmaciesPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/pharmacies-crud/ui/own-pharmacies-page').then((m) => ({ default: m.OwnPharmaciesPage })),
)

const StaffAccountsPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/staff/ui/staff-accounts-page').then((m) => ({ default: m.StaffAccountsPage })),
)

const PharmacySchedulePage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/schedule/ui/pharmacy-schedule-page').then((m) => ({ default: m.PharmacySchedulePage })),
)

const OrdersListPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/orders/ui/orders-list-page').then((m) => ({ default: m.OrdersListPage })),
)

const OwnOrdersPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/orders/ui/own-orders-page').then((m) => ({ default: m.OwnOrdersPage })),
)

const ApiKeysPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/api-keys/ui/api-keys-page').then((m) => ({ default: m.ApiKeysPage })),
)

const EscrowLedgerPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/finance/ui/escrow-ledger-page').then((m) => ({ default: m.EscrowLedgerPage })),
)
const PayoutSchedulePage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/finance/ui/payout-schedule-page').then((m) => ({ default: m.PayoutSchedulePage })),
)
const ReconciliationAlertsPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/finance/ui/reconciliation-alerts-page').then((m) => ({
    default: m.ReconciliationAlertsPage,
  })),
)
const BillingInvoicesPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/finance/ui/billing-invoices-page').then((m) => ({ default: m.BillingInvoicesPage })),
)

const PlatformSettingsPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/platform-settings/ui/platform-settings-page').then((m) => ({
    default: m.PlatformSettingsPage,
  })),
)

const CommissionRatesPage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/finance/ui/commission-rates-page').then((m) => ({ default: m.CommissionRatesPage })),
)

const OnboardingQueuePage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/onboarding-verification/onboarding-queue.page').then((m) => ({
    default: m.OnboardingQueuePage,
  })),
)

const SupportTicketsQueuePage: LazyExoticComponent<ComponentType<RouteComponentProps>> = lazy(() =>
  import('@/features/support/support-tickets-queue.page').then((m) => ({
    default: m.SupportTicketsQueuePage,
  })),
)

const SUPPORT_TICKETS_ROUTE: RouteConfig = {
  path: 'support-tickets',
  titleKey: 'admin.nav.support_tickets',
  group: 'support',
  Component: SupportTicketsQueuePage,
}

const SUPER_ADMIN_ROUTES: readonly RouteConfig[] = [
  { path: 'tenants', titleKey: 'admin.nav.tenants', group: 'platform', Component: TenantsListPage },
  {
    path: 'feature-flags',
    titleKey: 'admin.nav.feature_flags',
    group: 'platform',
    Component: FeatureFlagsPage,
  },
  { path: 'users', titleKey: 'admin.nav.users', group: 'platform', Component: UsersPage },
  { path: 'audit-log', titleKey: 'admin.nav.audit_log', group: 'platform', Component: AuditLogPage },
  {
    path: 'pharmacies',
    titleKey: 'admin.nav.pharmacies',
    group: 'pharmacies',
    Component: PharmacyAccountsPage,
  },
  {
    path: 'onboarding-queue',
    titleKey: 'admin.nav.onboarding_queue',
    group: 'pharmacies',
    Component: OnboardingQueuePage,
  },
  { path: 'orders', titleKey: 'admin.nav.orders', group: 'orders', Component: OrdersListPage },
  {
    path: 'finance/escrow-ledger',
    titleKey: 'admin.nav.finance_escrow_ledger',
    group: 'finance',
    Component: EscrowLedgerPage,
  },
  {
    path: 'finance/payout-schedule',
    titleKey: 'admin.nav.finance_payout_schedule',
    group: 'finance',
    Component: PayoutSchedulePage,
  },
  {
    path: 'finance/reconciliation-alerts',
    titleKey: 'admin.nav.finance_reconciliation_alerts',
    group: 'finance',
    Component: ReconciliationAlertsPage,
  },
  {
    path: 'finance/billing-invoices',
    titleKey: 'admin.nav.finance_billing_invoices',
    group: 'finance',
    Component: BillingInvoicesPage,
  },
  {
    path: 'finance/commission-rates',
    titleKey: 'admin.nav.finance_commission_rates',
    group: 'finance',
    Component: CommissionRatesPage,
  },
  {
    path: 'analytics/funnel',
    titleKey: 'admin.nav.analytics_funnel',
    group: 'analytics',
    Component: FunnelPage,
  },
  {
    path: 'analytics/platform-metrics',
    titleKey: 'admin.nav.platform_metrics',
    group: 'analytics',
    Component: PlatformMetricsPage,
  },
  {
    path: 'analytics/top-analogs',
    titleKey: 'admin.nav.top_analogs',
    group: 'analytics',
    Component: TopAnalogsPage,
  },
  {
    path: 'analytics/onboarding-funnel',
    titleKey: 'admin.nav.onboarding_funnel',
    group: 'analytics',
    Component: OnboardingFunnelPage,
  },
  SUPPORT_TICKETS_ROUTE,
  {
    path: 'undelivered-notifications',
    titleKey: 'admin.nav.undelivered_notifications',
    group: 'support',
    Component: UndeliveredNotificationsPage,
  },
  { path: 'settings', titleKey: 'admin.nav.settings', group: 'settings', Component: PlatformSettingsPage },
]

/** «Отчёты» у `pharmacy_admin` убраны: экспорт живёт кнопкой на страницах аналитики. */
const PHARMACY_ADMIN_ROUTES: readonly RouteConfig[] = [
  {
    path: 'my-pharmacies',
    titleKey: 'admin.nav.my_pharmacies',
    group: 'pharmacies',
    Component: OwnPharmaciesPage,
  },
  { path: 'schedule', titleKey: 'admin.nav.schedule', group: 'pharmacies', Component: PharmacySchedulePage },
  { path: 'staff', titleKey: 'admin.nav.staff', group: 'pharmacies', Component: StaffAccountsPage },
  {
    path: 'integration-keys',
    titleKey: 'admin.nav.integration_keys',
    group: 'pharmacies',
    Component: ApiKeysPage,
  },
  { path: 'my-orders', titleKey: 'admin.nav.my_orders', group: 'orders', Component: OwnOrdersPage },
]

const SUPPORT_AGENT_ROUTES: readonly RouteConfig[] = [SUPPORT_TICKETS_ROUTE]

const EMPTY_ROUTES: readonly RouteConfig[] = []

/** Компилятор гарантирует запись для всех 6 ролей; у ролей без раздела админки пусто — для них `NoAccessPage`. */
const ROLE_ROUTES: Readonly<Record<UserRole, readonly RouteConfig[]>> = {
  super_admin: SUPER_ADMIN_ROUTES,
  pharmacy_admin: PHARMACY_ADMIN_ROUTES,
  customer: EMPTY_ROUTES,
  pharmacist: EMPTY_ROUTES,
  courier: EMPTY_ROUTES,
  support_agent: SUPPORT_AGENT_ROUTES,
}

/** Маршруты `/admin/*` роли по её декодированному значению (`null` — нет сессии). */
export function getRoutesForRole(role: UserRole | null): readonly RouteConfig[] {
  if (role === null || !(USER_ROLES as readonly string[]).includes(role)) {
    return EMPTY_ROUTES
  }
  // `Record<UserRole, V>` — НЕ индекс-сигнатура (`{ [key: string]: V }`), а явные свойства на
  // каждый литерал объединения — `noUncheckedIndexedAccess` не добавляет `| undefined` для такого
  // доступа, когда `role` уже сужен до `UserRole` (проверено выше). Фолбэк `?? EMPTY_ROUTES` был
  // бы недостижимым кодом (`@typescript-eslint/no-unnecessary-condition` ловит именно это).
  return ROLE_ROUTES[role]
}
