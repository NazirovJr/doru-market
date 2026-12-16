/**
 * `SupportTicketDetail` (DTJ-283) — деталь тикета: метаданные, лента сообщений, поле ответа
 * (`use-respond-ticket.ts`), кнопки смены статуса (`use-change-ticket-status.ts`) — скрыты для
 * терминального `closed` (АС3 тикета: «терминальное состояние визуально финально»).
 *
 * `NEXT_STATUS_BY_CURRENT` — клиентское ЗЕРКАЛО `ALLOWED_TRANSITIONS` домена
 * (`support-ticket.entity.ts`, DTJ-278) — ТОЛЬКО подсказка UX (какие кнопки показать), не рубеж
 * защиты: реальная валидация перехода — сервер (`409 INVALID_TICKET_STATUS_TRANSITION`/
 * `TICKET_ALREADY_TERMINAL`, DTJ-282). Тот же принцип, что RBAC-кнопки: «скрываются на клиенте
 * для чистоты UX, не как единственный рубеж защиты» (DTJ-283 «Что сделать» п.5).
 */
import { useState, type ReactElement, type SyntheticEvent } from 'react'
import type { SupportTicketStatus } from '@dorutj/contracts'
import { useT } from '@dorutj/i18n'
import { useLocale } from '@/shared/config/locale-provider'
import { useSupportTicketDetail } from '../api/use-support-ticket-detail'
import { useRespondTicket } from '../api/use-respond-ticket'
import { useChangeTicketStatus, type StatusTransition } from '../api/use-change-ticket-status'
import { Button } from '@dorutj/ui'
import { ALERT_BANNER_CLASS, CARD_CLASS, FIELD_CLASS } from '@/shared/ui/classes'
import { DataState } from '@/shared/ui/data-state'
import { PageShell } from '@/shared/ui/page-shell'
import { SlaBadge } from './SlaBadge'

const TERMINAL_STATUS: SupportTicketStatus = 'closed'

const NEXT_STATUS_BY_CURRENT: Readonly<Record<SupportTicketStatus, readonly StatusTransition[]>> = {
  open: ['in_progress', 'resolved'],
  in_progress: ['resolved'],
  resolved: ['closed', 'in_progress'],
  closed: [],
}

export interface SupportTicketDetailProps {
  readonly ticketId: string
}

interface TicketDetailFallbackProps {
  readonly isLoading: boolean
  readonly onRetry: () => void
}

const TicketDetailFallback = ({ isLoading, onRetry }: TicketDetailFallbackProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  return (
    <PageShell title={t('admin.support.detail.title')}>
      <DataState
        isLoading={isLoading}
        error={isLoading ? null : new Error('ticket not loaded')}
        onRetry={onRetry}
        isEmpty={false}
        loadingLabel={t('admin.support.detail.loading')}
        errorKey="admin.support.detail.error"
        emptyKey="admin.support.detail.error"
        skeleton="cards"
      >
        {null}
      </DataState>
    </PageShell>
  )
}

export const SupportTicketDetail = ({ ticketId }: SupportTicketDetailProps): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const detailQuery = useSupportTicketDetail(ticketId)
  const respond = useRespondTicket(ticketId)
  const changeStatus = useChangeTicketStatus(ticketId)
  const [replyBody, setReplyBody] = useState('')

  if (detailQuery.data === undefined) {
    return (
      <TicketDetailFallback isLoading={detailQuery.isLoading} onRetry={() => void detailQuery.refetch()} />
    )
  }

  const ticket = detailQuery.data
  const isTerminal = ticket.status === TERMINAL_STATUS
  const nextStatuses = NEXT_STATUS_BY_CURRENT[ticket.status]

  function handleReplySubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (replyBody.trim().length === 0) {
      return
    }
    respond.mutate(replyBody, {
      onSuccess: () => {
        setReplyBody('')
      },
    })
  }

  return (
    <PageShell title={t('admin.support.detail.title')} testId="support-ticket-detail">
      <div className="flex flex-col gap-4">
        <dl
          className={`${CARD_CLASS} grid grid-cols-[minmax(0,10rem)_1fr] gap-x-4 gap-y-2 text-sm [&_dt]:text-ink-muted [&_dd]:text-ink`}
        >
          <dt>{t('admin.support.detail.category')}</dt>
          <dd>{t(`support.category.${ticket.category}`)}</dd>
          <dt>{t('admin.support.detail.channel')}</dt>
          <dd>{ticket.channel}</dd>
          <dt>{t('admin.support.detail.status')}</dt>
          <dd>{t(`support.status.${ticket.status}`)}</dd>
          {ticket.orderId !== null ? (
            <>
              <dt>{t('admin.support.detail.order')}</dt>
              <dd className="break-all">{ticket.orderId}</dd>
            </>
          ) : null}
          {ticket.description !== null ? (
            <>
              <dt>{t('admin.support.detail.description')}</dt>
              <dd>{ticket.description}</dd>
            </>
          ) : null}
        </dl>
        <div>
          <SlaBadge
            firstResponseDueAt={ticket.firstResponseDueAt}
            firstRespondedAt={ticket.firstRespondedAt}
          />
        </div>
        <ul data-testid="support-ticket-messages" className={`${CARD_CLASS} flex flex-col gap-3 text-sm`}>
          {ticket.messages.map((message) => (
            <li key={message.id} className="text-ink">
              <strong>{t(`admin.support.author_role.${message.authorRole}`)}</strong>: {message.body}
            </li>
          ))}
        </ul>
        <form
          onSubmit={handleReplySubmit}
          data-testid="support-ticket-reply-form"
          className={`${CARD_CLASS} flex flex-col gap-3`}
        >
          <label className={FIELD_CLASS}>
            {t('admin.support.detail.reply_label')}
            <textarea
              rows={4}
              value={replyBody}
              onChange={(event) => {
                setReplyBody(event.target.value)
              }}
            />
          </label>
          <div>
            <Button
              type="submit"
              variant="primary"
              disabled={respond.isPending || replyBody.trim().length === 0}
            >
              {t('admin.support.detail.reply_submit')}
            </Button>
          </div>
          {respond.error !== null ? (
            <p role="alert" className={ALERT_BANNER_CLASS}>
              {t('admin.support.detail.reply_error')}
            </p>
          ) : null}
        </form>
        {!isTerminal && nextStatuses.length > 0 ? (
          <div data-testid="support-ticket-status-actions" className="flex flex-wrap gap-3">
            {nextStatuses.map((status) => (
              <Button
                key={status}
                type="button"
                variant="secondary"
                onClick={() => {
                  changeStatus.mutate(status)
                }}
                disabled={changeStatus.isPending}
              >
                {t(`admin.support.status_action.${status}`)}
              </Button>
            ))}
          </div>
        ) : null}
      </div>
    </PageShell>
  )
}
