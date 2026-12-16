import type { ReactElement } from 'react'
import { Badge } from '@dorutj/ui'
import type { TranslateFunction } from '@dorutj/i18n'
import type { MapPin } from '../model/map-pin'

export interface PharmacyListFallbackProps {
  readonly pins: readonly MapPin[]
  readonly t: TranslateFunction
}

const EXTERNAL_MAP_ZOOM = 17

// Пины карты несут название, координаты и график; адрес и телефон в `GET /pharmacies/map` не отдаются.
function externalMapUrl(pin: MapPin): string {
  const { lat, lon } = pin
  return `https://www.openstreetmap.org/?mlat=${String(lat)}&mlon=${String(lon)}#map=${String(EXTERNAL_MAP_ZOOM)}/${String(lat)}/${String(lon)}`
}

const OpeningBadge = ({ pin, t }: { readonly pin: MapPin; readonly t: TranslateFunction }): ReactElement => {
  if (pin.is24x7) {
    return <Badge tone="success">{t('map.pin.open_24_7')}</Badge>
  }
  return pin.isOpenNow ? (
    <Badge tone="success">{t('map.pin.open_now')}</Badge>
  ) : (
    <Badge tone="neutral">{t('map.pin.closed_now')}</Badge>
  )
}

/** Запасной вид карты: тот же набор аптек списком, когда тайл-сервер недоступен. */
export const PharmacyListFallback = ({ pins, t }: PharmacyListFallbackProps): ReactElement => (
  <div
    data-testid="map-view-unavailable"
    className="relative z-10 flex h-full w-full flex-col gap-3 overflow-y-auto bg-surface p-3"
  >
    <p role="status" className="text-sm text-ink-muted">
      {t('map.fallback.notice')}
    </p>
    <h2 className="text-base font-semibold text-ink">{t('map.fallback.title')}</h2>
    {pins.length === 0 ? null : (
      <ul className="flex flex-col gap-2" data-testid="map-fallback-list">
        {pins.map((pin) => (
          <li
            key={pin.pharmacyId}
            data-testid="map-fallback-item"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line p-3"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-semibold text-ink">{pin.name}</span>
              <span>
                <OpeningBadge pin={pin} t={t} />
              </span>
            </div>
            <a
              href={externalMapUrl(pin)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center text-sm font-semibold text-brand-primary underline"
            >
              {t('map.fallback.open_on_map')}
            </a>
          </li>
        ))}
      </ul>
    )}
  </div>
)
