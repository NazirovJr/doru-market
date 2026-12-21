import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useT } from '@dorutj/i18n'
import type { SearchResultItemDto } from '@dorutj/contracts'
import { SearchResultCard } from './search-result-card'

const { t } = useT('ru')

const item: SearchResultItemDto = {
  medicineId: '11111111-1111-1111-1111-111111111111',
  tradeName: 'Парацетамол',
  innName: 'Парацетамол',
  dosageForm: 'tablet',
  dosageStrength: '500 мг',
  isPrescriptionRequired: false,
  cheapestOffer: null,
} as SearchResultItemDto

describe('SearchResultCard', () => {
  it('название лекарства — ссылка на /medicines/:id, обычный клик идёт через onOpen', () => {
    const onOpen = vi.fn()
    render(<SearchResultCard item={item} locale="ru" t={t} dimmed={false} onOpen={onOpen} onAddToCart={vi.fn()} />)

    const link = screen.getByRole('link', { name: 'Парацетамол' })
    expect(link).toHaveAttribute('href', `/medicines/${item.medicineId}`)
    fireEvent.click(link)
    expect(onOpen).toHaveBeenCalledWith(item.medicineId)
  })

  it('клик с модификатором оставляет переход браузеру', () => {
    const onOpen = vi.fn()
    render(<SearchResultCard item={item} locale="ru" t={t} dimmed={false} onOpen={onOpen} onAddToCart={vi.fn()} />)

    const link = screen.getByRole('link', { name: 'Парацетамол' })
    link.addEventListener('click', (event) => {
      event.preventDefault() // jsdom не умеет навигацию — проверяем только, что onOpen не вызван
    })
    fireEvent.click(link, { ctrlKey: true })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('форма выпуска переводится вместо сырого кода', () => {
    render(<SearchResultCard item={item} locale="ru" t={t} dimmed={false} onOpen={vi.fn()} onAddToCart={vi.fn()} />)

    expect(screen.getByRole('link')).toHaveTextContent('таблетки 500 мг')
    expect(screen.getByRole('link')).not.toHaveTextContent('tablet ')
  })
})
