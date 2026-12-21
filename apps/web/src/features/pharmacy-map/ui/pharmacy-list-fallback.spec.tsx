import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useT } from '@dorutj/i18n'
import type { MapPin } from '../model/map-pin'
import { PharmacyListFallback } from './pharmacy-list-fallback'

const { t } = useT('ru')

const pin = (overrides: Partial<MapPin>): MapPin => ({
  pharmacyId: '11111111-1111-1111-1111-111111111111',
  name: 'Аптека',
  lat: 38.5,
  lon: 68.7,
  isOpenNow: true,
  is24x7: false,
  offer: null,
  ...overrides,
})

describe('PharmacyListFallback', () => {
  it('показывает сообщение и аптеки списком со статусом работы и ссылкой на внешнюю карту', () => {
    render(
      <PharmacyListFallback
        t={t}
        pins={[pin({ name: 'Открытая' }), pin({ pharmacyId: '2', name: 'Закрытая', isOpenNow: false }), pin({ pharmacyId: '3', name: 'Круглосуточная', is24x7: true })]}
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent(t('map.fallback.notice'))
    expect(screen.getAllByTestId('map-fallback-item')).toHaveLength(3)
    expect(screen.getByText(t('map.pin.open_now'))).toBeInTheDocument()
    expect(screen.getByText(t('map.pin.closed_now'))).toBeInTheDocument()
    expect(screen.getByText(t('map.pin.open_24_7'))).toBeInTheDocument()
    const link = screen.getAllByRole('link')[0]
    expect(link).toHaveAttribute('href', expect.stringContaining('mlat=38.5&mlon=68.7'))
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('без аптек — только сообщение, без пустого списка', () => {
    render(<PharmacyListFallback t={t} pins={[]} />)

    expect(screen.queryByTestId('map-fallback-list')).not.toBeInTheDocument()
  })
})
