import type { ReactElement } from 'react'
import { useT } from '@dorutj/i18n'
import { Button } from '@dorutj/ui'
import { useLocale } from '@/shared/config/locale-provider'

interface GridPagerProps {
  readonly page: number
  readonly totalPages: number
  readonly hasNextPage: boolean
  readonly onGoToPage: (page: number) => void
}

/** Пагинация сетки склада: «вперёд» доступна и на последней загруженной странице, если сервер отдаст ещё. */
export const GridPager = ({ page, totalPages, hasNextPage, onGoToPage }: GridPagerProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <div className="flex items-center justify-between text-sm text-ink-muted">
      <Button
        type="button"
        variant="ghost"
        disabled={page === 0}
        onClick={() => {
          onGoToPage(page - 1)
        }}
        data-testid="bulk-grid-prev-page"
      >
        {t('pharmacy.inventory.bulk_edit.grid_prev_page')}
      </Button>
      <span data-testid="bulk-grid-page-info">
        {t('pharmacy.inventory.bulk_edit.grid_page_info', { page: page + 1, totalPages })}
      </span>
      <Button
        type="button"
        variant="ghost"
        disabled={page >= totalPages - 1 && !hasNextPage}
        onClick={() => {
          onGoToPage(page + 1)
        }}
        data-testid="bulk-grid-next-page"
      >
        {t('pharmacy.inventory.bulk_edit.grid_next_page')}
      </Button>
    </div>
  )
}
