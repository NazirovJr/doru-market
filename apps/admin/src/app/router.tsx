import { lazy, useMemo, Suspense, type ReactElement } from 'react'
import { createBrowserRouter, Navigate, RouterProvider, type RouteObject } from 'react-router'
import type { UserRole } from '@dorutj/contracts'
import { AppLayout } from '@/app/layout'
import { OnboardingApplicationDetailPage } from '@/features/onboarding-verification/onboarding-application-detail.page'
import { SupportTicketDetailPage } from '@/features/support/support-ticket-detail.page'
import { OrderDetailPage } from '@/features/orders/ui/order-detail-page'
import { getRoutesForRole, type RouteConfig } from '@/app/role-routes'
import { AuthGuard } from '@/shared/auth/auth-guard'
import { useAuthStore } from '@/shared/auth/auth-store'
import { ForbiddenPage } from '@/shared/ui/forbidden.page'
import { PageFallback } from '@/shared/ui/page-fallback'
import { NoAccessPage } from '@/shared/ui/no-access.page'

const TenantSettingsForm = lazy(() =>
  import('@/features/tenants/ui/tenant-settings-form').then((m) => ({ default: m.TenantSettingsForm })),
)

function buildRoleRoute(config: RouteConfig): RouteObject {
  const { Component } = config
  return {
    path: `admin/${config.path}`,
    element: (
      <Suspense fallback={<PageFallback />}>
        <Component titleKey={config.titleKey} />
      </Suspense>
    ),
  }
}

// Первый раздел роли; у роли без разделов (customer/pharmacist/courier) индекс показывает экран «нет доступа».
const IndexRedirect = (): ReactElement => {
  // Роль читается реактивно в момент рендера, а не из замыкания buildRoutes: старый router может
  // домонтировать индекс раньше, чем AppRouter пересоберёт дерево под новую роль.
  const role = useAuthStore((state) => (state.user?.role ?? null) as UserRole | null)
  const first = getRoutesForRole(role)[0]
  return first === undefined ? <NoAccessPage /> : <Navigate to={`/admin/${first.path}`} replace />
}

function buildRoutes(role: UserRole | null): RouteObject[] {
  const roleRoutes = getRoutesForRole(role).map(buildRoleRoute)
  const superAdminDetailRoutes: RouteObject[] =
    role === 'super_admin'
      ? [
          {
            path: 'admin/tenants/:tenantId',
            element: (
              <Suspense fallback={<PageFallback />}>
                <TenantSettingsForm />
              </Suspense>
            ),
          },
          { path: 'admin/onboarding-queue/:subjectType/:id', element: <OnboardingApplicationDetailPage /> },
        ]
      : []
  const supportDetailRoutes: RouteObject[] =
    role === 'super_admin' || role === 'support_agent'
      ? [{ path: 'admin/support-tickets/:id', element: <SupportTicketDetailPage /> }]
      : []

  return [
    {
      path: 'login',
      lazy: async () => {
        const { default: Component } = await import('@/features/auth/ui/login-page')
        return { Component }
      },
    },
    {
      element: <AuthGuard />,
      children: [
        {
          element: <AppLayout />,
          children: [
            { index: true, element: <IndexRedirect /> },
            { path: 'admin/orders/:id', element: <OrderDetailPage /> },
            ...roleRoutes,
            ...superAdminDetailRoutes,
            ...supportDetailRoutes,
            { path: 'admin/*', element: <ForbiddenPage /> },
          ],
        },
      ],
    },
  ]
}

export const AppRouter = (): ReactElement => {
  const role = useAuthStore((state) => (state.user?.role ?? null) as UserRole | null)
  const router = useMemo(() => createBrowserRouter(buildRoutes(role)), [role])
  return <RouterProvider router={router} />
}
