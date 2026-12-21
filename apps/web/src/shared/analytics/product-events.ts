import type { ProductEventInput } from '@dorutj/contracts'
import { httpFireAndForget } from '@/shared/api/fire-and-forget'
import { getAnalyticsSessionId } from './session-id'

// Продуктовая воронка (SRS-ADM-067/068): события копятся и уходят пачкой, ошибка отправки не видна
// покупателю. `order_placed` пишет сам сервер, экономию (`savingsDiram`) тоже считает он.

export type ClientProductEventType = 'search_performed' | 'analog_shown' | 'analog_clicked' | 'added_to_cart'

export interface ClientProductEvent {
  readonly eventType: ClientProductEventType
  readonly medicineId?: string
  /** Препарат, к которому показан аналог. */
  readonly referenceMedicineId?: string
  readonly pharmacyId?: string
}

const EVENTS_PATH = '/api/v1/analytics/events'
const FLUSH_DELAY_MS = 100 // хватает, чтобы собрать показы одного экрана, и мало, чтобы потерять клик при уходе
const MAX_BATCH_SIZE = 50 // ограничение контракта `ProductEventsBatchSchema`

let queue: ProductEventInput[] = []
let flushTimer: ReturnType<typeof setTimeout> | null = null
let isHiddenHandled = false

export function flushProductEvents(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  const events = queue
  queue = []
  for (let start = 0; start < events.length; start += MAX_BATCH_SIZE) {
    void httpFireAndForget(EVENTS_PATH, events.slice(start, start + MAX_BATCH_SIZE))
  }
}

function flushWhenHidden(): void {
  if (document.visibilityState === 'hidden') {
    flushProductEvents()
  }
}

export function trackProductEvent(event: ClientProductEvent): void {
  if (!isHiddenHandled) {
    isHiddenHandled = true
    document.addEventListener('visibilitychange', flushWhenHidden)
  }
  queue.push({ ...event, sessionId: getAnalyticsSessionId() })
  flushTimer ??= setTimeout(flushProductEvents, FLUSH_DELAY_MS)
}
