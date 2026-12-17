import { describe, expect, it } from 'vitest'
import type Redis from 'ioredis'
import { OrderNumberSequenceExhaustedError } from '@/shared-kernel/domain/errors/order-number-sequence-exhausted.error.js'
import type { DrizzleDb } from '@/infrastructure/database/drizzle.provider.js'
import { RedisOrderNumberGeneratorAdapter } from './redis-order-number-generator.adapter.js'

/**
 * Фейковый `ioredis`-клиент (in-memory `Map`) — покрывает ТОЛЬКО контракт, который использует
 * адаптер (`get`/`set ... NX`/`incr`), не полный API `ioredis`. Реальный Redis + Postgres —
 * в `test/integration/orders/order-number-generator.integration.spec.ts`.
 */
class FakeRedis {
  private readonly counters = new Map<string, number>()
  readonly setCalls: { key: string; value: number; ttl: number }[] = []

  get(key: string): Promise<string | null> {
    const value = this.counters.get(key)
    return Promise.resolve(value === undefined ? null : String(value))
  }

  set(key: string, value: number, ...opts: readonly [ex: 'EX', ttl: number, nx: 'NX']): Promise<'OK' | null> {
    const ttl = opts[1]
    if (this.counters.has(key)) {
      return Promise.resolve(null)
    }
    this.counters.set(key, value)
    this.setCalls.push({ key, value, ttl })
    return Promise.resolve('OK')
  }

  incr(key: string): Promise<number> {
    const next = (this.counters.get(key) ?? 0) + 1
    this.counters.set(key, next)
    return Promise.resolve(next)
  }
}

/** Фейк цепочки `db.select().from().where()` → `[{ last }]`; считает обращения к БД. */
class FakeDb {
  queries = 0
  constructor(private readonly lastNumber: string | null) {}

  select(): { from: () => { where: () => Promise<{ last: string | null }[]> } } {
    return {
      from: () => ({
        where: () => {
          this.queries += 1
          return Promise.resolve([{ last: this.lastNumber }])
        },
      }),
    }
  }
}

function makeAdapter(lastNumber: string | null = null): {
  adapter: RedisOrderNumberGeneratorAdapter
  redis: FakeRedis
  db: FakeDb
} {
  const redis = new FakeRedis()
  const db = new FakeDb(lastNumber)
  return {
    adapter: new RedisOrderNumberGeneratorAdapter(redis as unknown as Redis, db as unknown as DrizzleDb),
    redis,
    db,
  }
}

describe('RedisOrderNumberGeneratorAdapter (DTJ-221, SRS-DOM-085)', () => {
  it('пустой день → seq=1, ключ инициализирован нулём с TTL 48ч, БД опрошена один раз', async () => {
    const { adapter, redis, db } = makeAdapter()
    const first = await adapter.generate('260827')
    expect(first.value).toBe('DTJ-260827-00001')
    expect(redis.setCalls).toEqual([{ key: 'order_seq:260827', value: 0, ttl: 172_800 }])

    const second = await adapter.generate('260827')
    expect(second.value).toBe('DTJ-260827-00002')
    expect(db.queries).toBe(1)
  })

  it('ключа нет, а в БД уже есть заказы дня → следующий свободный номер', async () => {
    const { adapter, redis } = makeAdapter('DTJ-260827-00007')
    expect((await adapter.generate('260827')).value).toBe('DTJ-260827-00008')
    expect(redis.setCalls[0]?.value).toBe(7)
    expect((await adapter.generate('260827')).value).toBe('DTJ-260827-00009')
  })

  it('ключ уже есть → БД не опрашивается, счётчик не перезаписывается', async () => {
    const { adapter, redis, db } = makeAdapter('DTJ-260827-00050')
    await redis.incr('order_seq:260827')
    expect((await adapter.generate('260827')).value).toBe('DTJ-260827-00002')
    expect(db.queries).toBe(0)
  })

  it('независимые счётчики для разных календарных дней', async () => {
    const { adapter } = makeAdapter()
    await adapter.generate('260827')
    const otherDay = await adapter.generate('260828')
    expect(otherDay.value).toBe('DTJ-260828-00001')
  })

  it('исчерпание последовательности (seq > 99999) → OrderNumberSequenceExhaustedError', async () => {
    const { adapter } = makeAdapter('DTJ-260829-99999')
    await expect(adapter.generate('260829')).rejects.toBeInstanceOf(OrderNumberSequenceExhaustedError)
  })
})
