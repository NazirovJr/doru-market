// READ-ONLY диагностический экран — ни одного мутирующего действия, повторная отправка вне скоупа.
import { useEffect, useState, type ReactElement } from 'react'
import { useT, type TranslateFunction } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { formatIsoDateTime } from '@/shared/lib/format'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'
import {
  useUndeliveredNotifications,
  type UndeliveredNotificationDto,
} from '../api/use-undelivered-notifications'

export const UndeliveredNotificationsPage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [cursor, setCursor] = useState<string | null>(null)
  const [items, setItems] = useState<readonly UndeliveredNotificationDto[]>([])

  const query = useUndeliveredNotifications(cursor)

  useEffect(() => {
    if (query.data === undefined) return
    setItems((prev) => (cursor === null ? query.data.items : [...prev, ...query.data.items]))
  }, [query.data])

  function loadMore(): void {
    if (query.data?.nextCursor != null) {
      setCursor(query.data.nextCursor)
    }
  }

  const columns: readonly DataTableColumn<UndeliveredNotificationDto>[] = [
    {
      key: 'recipient',
      header: t('admin.undelivered_notifications.column.recipient'),
      render: (group) => group.userId,
    },
    {
      key: 'event',
      header: t('admin.undelivered_notifications.column.event'),
      render: (group) => group.eventType,
    },
    {
      key: 'channels',
      header: t('admin.undelivered_notifications.column.channels'),
      render: (group) => <AttemptsList group={group} t={t} />,
    },
    {
      key: 'lastAttempt',
      header: t('admin.undelivered_notifications.column.last_attempt'),
      render: (group) => formatIsoDateTime(group.lastAttemptAt),
    },
  ]

  return (
    <PageShell
      title={t('admin.undelivered_notifications.title')}
      description={t('admin.undelivered_notifications.description')}
      testId="undelivered-notifications-page"
    >
      <DataState
        isLoading={query.isLoading && items.length === 0}
        error={query.error}
        onRetry={() => void query.refetch()}
        isEmpty={items.length === 0 && !query.isLoading}
        loadingLabel={t('admin.undelivered_notifications.loading')}
        errorKey="admin.undelivered_notifications.error"
        emptyKey="admin.undelivered_notifications.empty"
      >
        <DataTable
          ariaLabel={t('admin.undelivered_notifications.title')}
          columns={columns}
          rows={items}
          getRowKey={(group) => `${group.userId}:${group.sourceEventId}`}
          rowTestId="undelivered-notifications-row"
        />
        {query.data?.hasMore === true ? (
          <LoadMore label={t('admin.undelivered_notifications.load_more')} onClick={loadMore} />
        ) : null}
      </DataState>
    </PageShell>
  )
}

interface AttemptsListProps {
  readonly group: UndeliveredNotificationDto
  readonly t: TranslateFunction
}

const AttemptsList = ({ group, t }: AttemptsListProps): ReactElement => (
  <ul className="flex flex-col gap-1">
    {group.attempts.map((attempt) => (
      <li key={attempt.channel}>
        {t(`admin.undelivered_notifications.channel.${attempt.channel}`)}
        {': '}
        {t(`admin.undelivered_notifications.status.${attempt.status}`)}
        {attempt.failedReason !== null ? ` — ${attempt.failedReason}` : ''}
      </li>
    ))}
  </ul>
)
