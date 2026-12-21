import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/api/auth-store'
import { getClientEnv } from '@/shared/config/env'
import { flushProductEvents, trackProductEvent } from './product-events'
import { getAnalyticsSessionId } from './session-id'

const EVENTS_URL = `${getClientEnv().apiBaseUrl}/api/v1/analytics/events`
const MEDICINE_ID = '11111111-1111-4111-8111-111111111111'

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>

let fetchMock: ReturnType<typeof vi.fn<FetchImpl>>

function sentBatch(call: number): unknown[] {
  return JSON.parse(fetchMock.mock.calls[call]?.[1]?.body as string) as unknown[]
}

beforeEach(() => {
  vi.useFakeTimers()
  window.localStorage.clear()
  fetchMock = vi.fn<FetchImpl>(() => Promise.resolve(new Response(null, { status: 202 })))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  flushProductEvents()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  useAuthStore.setState({ accessToken: null, user: null })
})

describe('trackProductEvent', () => {
  it('события копятся и уходят одной пачкой с одним id сессии', () => {
    trackProductEvent({ eventType: 'analog_shown', medicineId: MEDICINE_ID })
    trackProductEvent({ eventType: 'analog_clicked', medicineId: MEDICINE_ID })
    expect(fetchMock).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(EVENTS_URL)
    const sessionId = getAnalyticsSessionId()
    expect(sentBatch(0)).toEqual([
      { eventType: 'analog_shown', medicineId: MEDICINE_ID, sessionId },
      { eventType: 'analog_clicked', medicineId: MEDICINE_ID, sessionId },
    ])
  })

  it('больше 50 событий делятся на пачки: лимит контракта', () => {
    for (let index = 0; index < 51; index += 1) {
      trackProductEvent({ eventType: 'analog_shown', medicineId: MEDICINE_ID })
    }
    flushProductEvents()
    expect(sentBatch(0)).toHaveLength(50)
    expect(sentBatch(1)).toHaveLength(1)
  })

  it('вкладку закрывают — очередь уходит сразу', () => {
    trackProductEvent({ eventType: 'added_to_cart', medicineId: MEDICINE_ID })
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })

  it('токен не прикладывается: протухшая сессия не должна увести покупателя на вход', () => {
    useAuthStore.setState({ accessToken: 'expired' })
    trackProductEvent({ eventType: 'search_performed' })
    flushProductEvents()
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).has('Authorization')).toBe(false)
  })

  it('сбой сети не всплывает наружу', async () => {
    fetchMock.mockRejectedValue(new Error('offline'))
    trackProductEvent({ eventType: 'search_performed' })
    flushProductEvents()
    await vi.runAllTimersAsync()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
