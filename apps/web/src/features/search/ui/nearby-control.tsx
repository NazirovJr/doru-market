import type { ReactElement } from 'react'
import { Button } from '@dorutj/ui'
import type { TranslateFunction } from '@dorutj/i18n'
import type { GeoStatus } from '@/shared/geo/geo-store'

export interface NearbyControlProps {
  readonly status: GeoStatus
  readonly onRequest: () => void
  readonly t: TranslateFunction
}

const STATUS_MESSAGE_KEY: Readonly<Record<Exclude<GeoStatus, 'idle'>, string>> = {
  pending: 'catalog.geo.pending',
  granted: 'catalog.geo.active',
  denied: 'catalog.geo.denied',
  unavailable: 'catalog.geo.unavailable',
}

const PIN_ICON_SIZE_PX = 18

const PinIcon = (): ReactElement => (
  <svg
    aria-hidden="true"
    className="mr-2 inline shrink-0 align-text-bottom"
    width={PIN_ICON_SIZE_PX}
    height={PIN_ICON_SIZE_PX}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </svg>
)

const canRequest = (status: GeoStatus): boolean => status === 'idle' || status === 'unavailable'

export const NearbyControl = ({ status, onRequest, t }: NearbyControlProps): ReactElement => (
  <div data-testid="nearby-control" className="flex flex-col items-start gap-2">
    {status === 'idle' ? null : (
      <p role="status" data-testid="nearby-status" data-status={status} className="text-sm text-ink-muted">
        {t(STATUS_MESSAGE_KEY[status])}
      </p>
    )}
    {canRequest(status) ? (
      <Button variant="ghost" onClick={onRequest} data-testid="nearby-request" className="self-start">
        <PinIcon />
        {t('catalog.geo.request_cta')}
      </Button>
    ) : null}
  </div>
)
