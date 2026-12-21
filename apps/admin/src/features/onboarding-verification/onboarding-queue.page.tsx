/**
 * `OnboardingQueuePage` (DTJ-075) — экран `/admin/onboarding-queue`. Список
 * заявок `pending_review` с переключателем «Сети / Аптеки», старые первыми,
 * догрузка страниц по курсору.
 */
import { useState, type ReactElement } from 'react'
import { Link } from 'react-router'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useT } from '@dorutj/i18n'
import { Badge, Tabs } from '@dorutj/ui'
import { httpRequest } from '@/shared/api/http-client'
import { useLocale } from '@/shared/config/locale-provider'
import { formatIsoDate } from '@/shared/lib/format'
import { LINK_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { DataTable, type DataTableColumn } from '@/shared/ui/data-table'
import { LoadMore } from '@/shared/ui/load-more'
import { PageShell } from '@/shared/ui/page-shell'

type SubjectType = 'pharmacy-chains' | 'pharmacy-accounts'

interface QueueItem {
  readonly id: string
  readonly status: string
  readonly submittedAt: string | null
  readonly reviewReason: string | null
  readonly slaTargetAt: string | null
}

interface QueuePageData {
  readonly items: readonly QueueItem[]
  readonly nextCursor: string | null
}

interface QueueResponse {
  readonly data: QueuePageData
}

async function fetchQueuePage(subjectType: SubjectType, cursor: string | null): Promise<QueuePageData> {
  const params = new URLSearchParams({ status: 'pending_review' })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  const res = await httpRequest(`/api/v1/admin/verifications/${subjectType}?${params.toString()}`)
  if (!res.ok) {
    throw new Error(`queue request failed: ${String(res.status)}`)
  }
  return ((await res.json()) as QueueResponse).data
}

export const OnboardingQueuePage = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const [subjectType, setSubjectType] = useState<SubjectType>('pharmacy-accounts')
  const queue = useInfiniteQuery({
    queryKey: ['onboarding-queue', subjectType],
    queryFn: ({ pageParam }) => fetchQueuePage(subjectType, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  })
  const items = (queue.data?.pages ?? []).flatMap((page) => page.items)

  const columns: readonly DataTableColumn<QueueItem>[] = [
    {
      key: 'id',
      header: t('admin.onboarding_queue.column.id'),
      render: (item) => (
        <Link className={LINK_CLASS} to={`/admin/onboarding-queue/${subjectType}/${item.id}`}>
          {item.id}
        </Link>
      ),
    },
    {
      key: 'status',
      header: t('admin.onboarding_queue.column.status'),
      render: (item) => <Badge tone="warning">{item.status}</Badge>,
    },
    {
      key: 'submittedAt',
      header: t('admin.onboarding_queue.column.submitted_at'),
      render: (item) => (item.submittedAt === null ? '—' : formatIsoDate(item.submittedAt)),
    },
  ]

  return (
    <PageShell
      title={t('admin.onboarding_queue.title')}
      testId="onboarding-queue"
      actions={
        <Tabs
          aria-label={t('admin.onboarding_queue.subject_aria_label')}
          activeId={subjectType}
          tabs={[
            { id: 'pharmacy-chains', label: t('admin.onboarding_queue.chains') },
            { id: 'pharmacy-accounts', label: t('admin.onboarding_queue.pharmacies') },
          ]}
          onChange={(id) => {
            setSubjectType(id as SubjectType)
          }}
        />
      }
    >
      <DataState
        isLoading={queue.isLoading}
        error={queue.isError ? queue.error : null}
        onRetry={() => void queue.refetch()}
        isEmpty={queue.isSuccess && items.length === 0}
        loadingLabel={t('admin.onboarding_queue.loading')}
        errorKey="admin.onboarding_queue.error"
        emptyKey="admin.onboarding_queue.empty"
      >
        <DataTable
          ariaLabel={t('admin.onboarding_queue.title')}
          columns={columns}
          rows={items}
          getRowKey={(item) => item.id}
        />
        {queue.hasNextPage ? (
          <LoadMore
            label={t('admin.onboarding_queue.load_more')}
            onClick={() => {
              void queue.fetchNextPage()
            }}
            isLoading={queue.isFetchingNextPage}
          />
        ) : null}
      </DataState>
    </PageShell>
  )
}
