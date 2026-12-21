import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FastifyRequest } from 'fastify'
import { RateLimit, resolveRateLimit1cBatchPerMin } from './rate-limit.decorator.js'

const ROUTE_CONFIG_KEY = '__fastify_route_config__'
const WINDOW_SEC = 60

interface RouteRateLimit {
  max: number | ((request: FastifyRequest) => number)
  timeWindow: number
  keyGenerator: (request: FastifyRequest) => string
}

function readConfig(options: Parameters<typeof RateLimit>[0]): RouteRateLimit {
  const handler = (): void => undefined
  RateLimit(options)({}, 'handler', { value: handler })
  const metadata = Reflect.getMetadata(ROUTE_CONFIG_KEY, handler) as { rateLimit: RouteRateLimit }
  return metadata.rateLimit
}

function requestWithKey(header: string | string[] | undefined): FastifyRequest {
  return {
    headers: header === undefined ? {} : { 'x-pharmacy-api-key': header },
  } as unknown as FastifyRequest
}

describe('@RateLimit', () => {
  it('числовой max и окно в миллисекундах попадают в RouteConfig', () => {
    const config = readConfig({ max: 20, windowSec: WINDOW_SEC, keyBy: 'pharmacyId' })
    expect(config.max).toBe(20)
    expect(config.timeWindow).toBe(WINDOW_SEC * 1000)
  })

  it('геттер max вычисляется лениво при каждом запросе', () => {
    const getter = vi.fn(() => 7)
    const config = readConfig({ max: getter, windowSec: WINDOW_SEC, keyBy: 'pharmacyId' })
    expect(getter).not.toHaveBeenCalled()
    expect((config.max as (r: FastifyRequest) => number)(requestWithKey(undefined))).toBe(7)
    expect(getter).toHaveBeenCalledTimes(1)
  })

  it('ключ — keyId из X-Pharmacy-API-Key без секрета', () => {
    const { keyGenerator } = readConfig({ max: 1, windowSec: WINDOW_SEC, keyBy: 'pharmacyId' })
    expect(keyGenerator(requestWithKey('key42.secret'))).toBe('pharmacy:key42')
  })

  it('массив значений заголовка — берётся первый', () => {
    const { keyGenerator } = readConfig({ max: 1, windowSec: WINDOW_SEC, keyBy: 'pharmacyId' })
    expect(keyGenerator(requestWithKey(['a.s', 'b.s']))).toBe('pharmacy:a')
  })

  it.each([undefined, 'nodot', '.secret'])('заголовок %s даёт общий ключ unknown', (header) => {
    const { keyGenerator } = readConfig({ max: 1, windowSec: WINDOW_SEC, keyBy: 'pharmacyId' })
    expect(keyGenerator(requestWithKey(header))).toBe('pharmacy:unknown')
  })

  it('keyBy=ip: ключ — адрес клиента, заголовок ключа аптеки не учитывается', () => {
    const { keyGenerator } = readConfig({ max: 1, windowSec: WINDOW_SEC, keyBy: 'ip' })
    const request = {
      ip: '203.0.113.7',
      headers: { 'x-pharmacy-api-key': 'key42.secret' },
    } as unknown as FastifyRequest
    expect(keyGenerator(request)).toBe('ip:203.0.113.7')
  })
})

describe('resolveRateLimit1cBatchPerMin', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('без ENV — значение по умолчанию из схемы', () => {
    vi.stubEnv('RATE_LIMIT_1C_BATCH_PER_MIN', undefined)
    expect(resolveRateLimit1cBatchPerMin()).toBe(20)
  })

  it('читает заданное значение', () => {
    vi.stubEnv('RATE_LIMIT_1C_BATCH_PER_MIN', '35')
    expect(resolveRateLimit1cBatchPerMin()).toBe(35)
  })

  it('отвергает нечисловое значение', () => {
    vi.stubEnv('RATE_LIMIT_1C_BATCH_PER_MIN', 'abc')
    expect(() => resolveRateLimit1cBatchPerMin()).toThrow()
  })
})
