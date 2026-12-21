import { useState, type ReactElement } from 'react'
import { Button, MapView } from '@dorutj/ui'
import type { TranslateFunction } from '@dorutj/i18n'
import { locatePrecisely } from '@/shared/geo/locate-precisely'
import { isInDeliveryArea, parseCoordinates, type DeliveryPoint } from '../model/delivery-point'

/**
 * Точка доставки: нажатие на карте, «моё местоположение» или координаты текстом. Последнее показываем,
 * только если карта не загрузилась (нет tile-сервера): без него заказ был бы невозможен, когда и
 * геолокация запрещена. Точка по умолчанию НЕ подставляется — центр города уехал бы курьеру как адрес.
 */

const DEFAULT_CENTER = { lat: 38.5598, lng: 68.787 } // Душанбе — только стартовый вид карты
const CITY_ZOOM = 12
const STREET_ZOOM = 16
const DISPLAY_FRACTION_DIGITS = 5
const POINT_ID = 'delivery-point'

type PickerProblem = 'denied' | 'unavailable' | 'outside'

const PROBLEM_KEY: Readonly<Record<PickerProblem, string>> = {
  denied: 'checkout.address.locate_denied',
  unavailable: 'checkout.address.locate_unavailable',
  outside: 'checkout.address.point_outside',
}

const CoordinatesInput = ({
  onPick,
  t,
}: {
  readonly onPick: (point: DeliveryPoint) => void
  readonly t: TranslateFunction
}): ReactElement => {
  const [raw, setRaw] = useState('')
  const isInvalid = raw.trim().length > 0 && parseCoordinates(raw) === null
  return (
    <div className="flex h-full flex-col justify-center gap-2 bg-surface p-3">
      <label className="text-sm text-ink" htmlFor="checkout-address-coordinates">
        {t('checkout.address.coordinates_label')}
      </label>
      <input
        id="checkout-address-coordinates"
        data-testid="checkout-address-coordinates-input"
        value={raw}
        placeholder={t('checkout.address.coordinates_placeholder')}
        aria-invalid={isInvalid}
        onChange={(event) => {
          setRaw(event.target.value)
          const point = parseCoordinates(event.target.value)
          if (point !== null) {
            onPick(point)
          }
        }}
        className="w-full rounded-md border border-line bg-surface p-3 text-sm text-ink placeholder:text-ink-muted"
      />
      {isInvalid ? (
        <p
          role="alert"
          data-testid="checkout-address-coordinates-invalid"
          className="text-xs text-brand-danger"
        >
          {t('checkout.address.coordinates_invalid')}
        </p>
      ) : null}
    </div>
  )
}

export interface DeliveryPointPickerProps {
  readonly latitude: number | null
  readonly longitude: number | null
  readonly onPick: (latitude: number, longitude: number) => void
  readonly t: TranslateFunction
}

export const DeliveryPointPicker = ({
  latitude,
  longitude,
  onPick,
  t,
}: DeliveryPointPickerProps): ReactElement => {
  const [isLocating, setIsLocating] = useState(false)
  const [problem, setProblem] = useState<PickerProblem | null>(null)
  // MapView берёт стартовый вид один раз — новый key переносит карту к найденному местоположению.
  const [locatedCount, setLocatedCount] = useState(0)
  const selected = latitude === null || longitude === null ? null : { lat: latitude, lng: longitude }

  const pick = (point: DeliveryPoint): boolean => {
    if (!isInDeliveryArea(point)) {
      setProblem('outside')
      return false
    }
    setProblem(null)
    onPick(point.latitude, point.longitude)
    return true
  }

  const locate = async (): Promise<void> => {
    setIsLocating(true)
    const location = await locatePrecisely()
    setIsLocating(false)
    if (!location.ok) {
      setProblem(location.reason)
    } else if (pick({ latitude: location.coords.lat, longitude: location.coords.lon })) {
      setLocatedCount((count) => count + 1)
    }
  }

  return (
    <div className="mb-3 flex flex-col gap-2" data-testid="checkout-address-map-picker">
      <span className="text-sm font-semibold text-ink">{t('checkout.address.map_picker_label')}</span>
      <div className="h-64 overflow-hidden rounded-md border border-line">
        <MapView
          key={locatedCount}
          points={selected === null ? [] : [{ id: POINT_ID, ...selected }]}
          center={selected ?? DEFAULT_CENTER}
          zoom={selected === null ? CITY_ZOOM : STREET_ZOOM}
          mode="full"
          tileStyleUrl={import.meta.env.VITE_TILESERVER_URL}
          onMapClick={({ lat, lng }) => {
            pick({ latitude: lat, longitude: lng })
          }}
          unavailableSlot={<CoordinatesInput onPick={pick} t={t} />}
        />
      </div>
      <p className="text-xs text-ink-muted" data-testid="checkout-address-map-picker-status">
        {selected === null
          ? t('checkout.address.map_picker_not_selected')
          : t('checkout.address.map_picker_selected', {
              latitude: selected.lat.toFixed(DISPLAY_FRACTION_DIGITS),
              longitude: selected.lng.toFixed(DISPLAY_FRACTION_DIGITS),
            })}
      </p>
      {problem === null ? null : (
        <p
          role="alert"
          data-testid="checkout-address-map-picker-problem"
          className="text-xs text-brand-danger"
        >
          {t(PROBLEM_KEY[problem])}
        </p>
      )}
      <Button
        variant="secondary"
        data-testid="checkout-address-locate"
        loading={isLocating}
        onClick={() => {
          void locate()
        }}
      >
        {t('checkout.address.locate_cta')}
      </Button>
    </div>
  )
}
