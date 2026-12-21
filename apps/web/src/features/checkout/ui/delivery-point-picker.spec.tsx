import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type * as DorutjUi from '@dorutj/ui'
import type { MapViewProps } from '@dorutj/ui'
import { useT } from '@dorutj/i18n'
import { DeliveryPointPicker } from './delivery-point-picker'

const { t } = useT('ru')
const KHUJAND = { latitude: 40.2833, longitude: 69.6222 }

const mapState = vi.hoisted(() => ({ isAvailable: true, props: [] as unknown[] }))

vi.mock('@dorutj/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof DorutjUi>()),
  // eslint-disable-next-line @typescript-eslint/naming-convention -- имя экспорта @dorutj/ui, который подменяет мок
  MapView: (props: MapViewProps) => {
    mapState.props.push(props)
    return mapState.isAvailable ? <div data-testid="map" /> : props.unavailableSlot
  },
}))

type Success = (position: {
  readonly coords: { readonly latitude: number; readonly longitude: number }
}) => void
type Failure = (error: { readonly code: number }) => void

function stubGeolocation(impl: (success: Success, failure: Failure) => void): void {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: impl } })
}

function lastMapProps(): MapViewProps {
  return mapState.props.at(-1) as MapViewProps
}

function renderPicker(
  point: { latitude: number; longitude: number } | null = null,
): ReturnType<typeof vi.fn> {
  const onPick = vi.fn()
  render(
    <DeliveryPointPicker
      latitude={point?.latitude ?? null}
      longitude={point?.longitude ?? null}
      onPick={onPick}
      t={t}
    />,
  )
  return onPick
}

beforeEach(() => {
  mapState.isAvailable = true
  mapState.props = []
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'geolocation')
})

describe('DeliveryPointPicker', () => {
  it('точку по умолчанию не подставляет: пока покупатель не выбрал, onPick не зовётся', () => {
    const onPick = renderPicker()
    expect(onPick).not.toHaveBeenCalled()
    expect(lastMapProps().points).toEqual([])
    expect(screen.getByTestId('checkout-address-map-picker-status')).toHaveTextContent('Точка не выбрана')
  })

  it('нажатие на карту отдаёт именно эту точку', () => {
    const onPick = renderPicker()
    lastMapProps().onMapClick?.({ lat: KHUJAND.latitude, lng: KHUJAND.longitude })
    expect(onPick).toHaveBeenCalledWith(KHUJAND.latitude, KHUJAND.longitude)
  })

  it('выбранная точка стоит маркером на карте', () => {
    renderPicker(KHUJAND)
    expect(lastMapProps().points).toMatchObject([{ lat: KHUJAND.latitude, lng: KHUJAND.longitude }])
  })

  it('«Моё местоположение» отдаёт координаты без округления', async () => {
    stubGeolocation((success) => {
      success({ coords: { latitude: 40.283312, longitude: 69.622245 } })
    })
    const onPick = renderPicker()
    fireEvent.click(screen.getByTestId('checkout-address-locate'))
    await waitFor(() => {
      expect(onPick).toHaveBeenCalledWith(40.283312, 69.622245)
    })
  })

  it('заказ из-за границы: своё местоположение не становится адресом доставки', async () => {
    stubGeolocation((success) => {
      success({ coords: { latitude: 55.7558, longitude: 37.6173 } })
    })
    const onPick = renderPicker()
    fireEvent.click(screen.getByTestId('checkout-address-locate'))
    expect(await screen.findByTestId('checkout-address-map-picker-problem')).toHaveTextContent('Таджикистана')
    expect(onPick).not.toHaveBeenCalled()
  })

  it('геолокация запрещена — объясняем, что делать', async () => {
    stubGeolocation((_success, failure) => {
      failure({ code: 1 })
    })
    renderPicker()
    fireEvent.click(screen.getByTestId('checkout-address-locate'))
    expect(await screen.findByTestId('checkout-address-map-picker-problem')).toHaveTextContent('запрещён')
  })

  it('карта недоступна — точку можно задать координатами, неверные не принимаются', () => {
    mapState.isAvailable = false
    const onPick = renderPicker()
    const input = screen.getByTestId('checkout-address-coordinates-input')

    fireEvent.change(input, { target: { value: '69.6222, 40.2833' } })
    expect(screen.getByTestId('checkout-address-coordinates-invalid')).toBeInTheDocument()
    expect(onPick).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '40.2833, 69.6222' } })
    expect(onPick).toHaveBeenCalledWith(KHUJAND.latitude, KHUJAND.longitude)
  })
})
