import type { ReactElement } from 'react'
import { Button } from '@dorutj/ui'

export interface LoadMoreProps {
  readonly label: string
  readonly onClick: () => void
  readonly isLoading?: boolean
}

/** Кнопка «Показать ещё» под накопительным списком. */
export const LoadMore = ({ label, onClick, isLoading = false }: LoadMoreProps): ReactElement => (
  <div className="flex justify-center">
    <Button type="button" variant="secondary" loading={isLoading} onClick={onClick}>
      {label}
    </Button>
  </div>
)
