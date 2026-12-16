import type { ReactElement, ReactNode } from 'react'
import { useT, type TranslationKey } from '@dorutj/i18n'
import { EmptyState, ErrorState, Skeleton } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'

export type DataStateSkeleton = 'table' | 'cards' | 'form'

export interface DataStateProps {
  readonly isLoading: boolean
  readonly error: unknown
  readonly onRetry: () => void
  /** Список/результат пуст — показываем `EmptyState` вместо `children`. */
  readonly isEmpty?: boolean
  /** Переведённый текст для скринридера на время загрузки. */
  readonly loadingLabel: string
  readonly errorKey: TranslationKey
  readonly emptyKey?: TranslationKey
  readonly skeleton?: DataStateSkeleton
  readonly children: ReactNode
}

const SKELETON_ROWS = 5
const SKELETON_CARDS = 3

const SkeletonBody = ({ kind }: { readonly kind: DataStateSkeleton }): ReactElement => {
  if (kind === 'cards') {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: SKELETON_CARDS }, (_, index) => (
          <Skeleton key={index} variant="card" />
        ))}
      </div>
    )
  }
  if (kind === 'form') {
    return (
      <div className="flex max-w-md flex-col gap-3">
        <Skeleton variant="text" width="40%" />
        <Skeleton variant="text" />
        <Skeleton variant="text" width="40%" />
        <Skeleton variant="text" />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <Skeleton variant="text" width="60%" />
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <Skeleton key={index} variant="row" />
      ))}
    </div>
  )
}

/** Единые состояния загрузки (Skeleton), ошибки с повтором (ErrorState) и пустоты (EmptyState). */
export const DataState = ({
  isLoading,
  error,
  onRetry,
  isEmpty = false,
  loadingLabel,
  errorKey,
  emptyKey,
  skeleton = 'table',
  children,
}: DataStateProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  if (isLoading) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">{loadingLabel}</span>
        <SkeletonBody kind={skeleton} />
      </div>
    )
  }
  if (error !== null && error !== undefined) {
    return (
      <ErrorState
        t={t}
        variant="inline"
        titleKey={errorKey}
        descriptionKey="ux.error.generic_500"
        onRetry={onRetry}
      />
    )
  }
  if (isEmpty && emptyKey !== undefined) {
    return <EmptyState t={t} titleKey={emptyKey} />
  }
  return <>{children}</>
}
