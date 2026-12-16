import { describe, expect, it } from 'vitest'
import { ORDER_STATUS_VALUES } from '@dorutj/contracts'
import { useT, type Locale } from '@dorutj/i18n'
import { isFinalOrderStatus, orderStatusLabelKey, orderStatusTone } from './order-status'

const LOCALES: readonly Locale[] = ['tj', 'ru', 'en']
const MISSING_KEY_MARKER = '[[missing:'

describe('order-status', () => {
  it.each(LOCALES)('%s — подпись есть для каждого статуса заказа', (locale) => {
    const { t } = useT(locale)
    for (const status of ORDER_STATUS_VALUES) {
      expect(t(orderStatusLabelKey(status))).not.toContain(MISSING_KEY_MARKER)
      expect(orderStatusTone(status)).toBeTruthy()
    }
  })

  it('финальные статусы — delivered, cancelled, refunded', () => {
    expect(ORDER_STATUS_VALUES.filter(isFinalOrderStatus)).toEqual(['delivered', 'cancelled', 'refunded'])
  })
})
