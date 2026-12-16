import type { ReactElement } from 'react'
import { Skeleton } from '@dorutj/ui'

/** Заглушка `Suspense` на время подгрузки ленивой страницы. */
export const PageFallback = (): ReactElement => (
  <div className="mx-auto flex w-full max-w-6xl flex-col gap-4" role="status" aria-busy="true">
    <Skeleton variant="text" width="30%" />
    <Skeleton variant="row" />
    <Skeleton variant="row" />
  </div>
)
