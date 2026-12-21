import type { MouseEvent, ReactElement } from 'react'
import { MedicineCard, PharmacyOfferRow } from '@dorutj/ui'
import type { Locale, TranslateFunction } from '@dorutj/i18n'
import type { PharmacyOfferDto, SearchResultItemDto } from '@dorutj/contracts'
import { formatDosageForm } from '@/shared/lib/dosage-form'
import { minutesSince } from '@/shared/lib/minutes-since'
import { formatDistanceLabel } from '../model/offer-view'

export interface SearchResultCardProps {
  readonly item: SearchResultItemDto
  readonly locale: Locale
  readonly t: TranslateFunction
  readonly dimmed: boolean
  readonly onOpen: (medicineId: string) => void
  readonly onAddToCart: (medicineId: string, pharmacyId: string) => void
}

interface OfferProps {
  readonly medicineId: string
  readonly offer: PharmacyOfferDto
  readonly locale: Locale
  readonly t: TranslateFunction
  readonly onAddToCart: SearchResultCardProps['onAddToCart']
}

// Строка предложения — соседний узел карточки, а не её потомок: кнопка внутри кнопки-карточки невалидна для a11y.
const OfferRow = ({ medicineId, offer, locale, t, onAddToCart }: OfferProps): ReactElement => {
  const distanceLabel = formatDistanceLabel(offer.distanceMeters, locale, t)
  return (
    <PharmacyOfferRow
      pharmacyName={offer.pharmacyName}
      priceDiram={offer.priceDiram}
      inStock={offer.stockQuantity > 0}
      isStale={offer.isStale}
      minutesAgo={minutesSince(offer.lastSyncedAt, Date.now())}
      locale={locale}
      t={t}
      onAddToCart={() => {
        onAddToCart(medicineId, offer.pharmacyId)
      }}
      {...(distanceLabel === undefined ? {} : { distanceLabel })}
    />
  )
}

// Новый дизайн: карточка товара и строка цены — одна белая плитка. Рамку и тень внутренней карточки
// снимаем (у неё inline-стили, поэтому `!`), строке цены даём те же поля, что у карточки.
const CARD_SHELL =
  'flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-sm [&>div>*]:!rounded-none [&>div>*]:!border-0 [&>div>*]:!shadow-none [&>[data-testid=pharmacy-offer-row]]:!px-4 [&>[data-testid=pharmacy-offer-row]]:!py-3'

// MedicineCard (ui) отдаёт только `href` без события клика: перехватываем всплывший клик по ссылке, чтобы
// обычный переход шёл через SPA-роутер, а клик с модификатором (новая вкладка) оставался за браузером.
const isPlainLeftClick = (event: MouseEvent<HTMLElement>): boolean =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

export const SearchResultCard = ({
  item,
  locale,
  t,
  dimmed,
  onOpen,
  onAddToCart,
}: SearchResultCardProps): ReactElement => {
  const handleClick = (event: MouseEvent<HTMLElement>): void => {
    if (isPlainLeftClick(event) && (event.target as HTMLElement).closest('a') !== null) {
      event.preventDefault()
      onOpen(item.medicineId)
    }
  }
  return (
    <article
      data-testid="search-result-card"
      data-medicine-id={item.medicineId}
      className={`${CARD_SHELL} ${dimmed ? 'opacity-60' : ''}`}
    >
      <div onClick={handleClick} role="presentation">
        <MedicineCard
          tradeName={item.tradeName}
          innName={item.innName}
          dosageForm={formatDosageForm(item.dosageForm, t)}
          dosageStrength={item.dosageStrength}
          controlCategory={item.isPrescriptionRequired ? 'prescription_only' : 'none'}
          inStock={item.cheapestOffer !== null}
          locale={locale}
          t={t}
          href={`/medicines/${item.medicineId}`}
        />
      </div>
      {item.cheapestOffer === null ? null : (
        <OfferRow
          medicineId={item.medicineId}
          offer={item.cheapestOffer}
          locale={locale}
          t={t}
          onAddToCart={onAddToCart}
        />
      )}
    </article>
  )
}
