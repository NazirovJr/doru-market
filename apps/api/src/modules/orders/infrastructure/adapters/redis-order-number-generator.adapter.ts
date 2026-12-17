/**
 * `RedisOrderNumberGeneratorAdapter` (EP-09, DTJ-221, SRS-DOM-085) — реализация
 * `OrderNumberGeneratorPort` (порт+VO уже существуют: `shared-kernel/application/ports/
 * order-number-generator.port.ts`, `shared-kernel/domain/value-objects/order-number.vo.ts`,
 * EP-01 DTJ-011 — не заводить вторую копию, `AGENTS.md` правило 12).
 *
 * `INCR order_seq:{dateYYMMDD}` + `EXPIRE` на первый инкремент дня (48ч — переживает возможную
 * задержку релея outbox через полночь по Asia/Dushanbe). Переиспользует общий `REDIS_CLIENT`
 * (`@/infrastructure/redis`) — не поднимает новое соединение (DTJ-221 «Технический контекст»).
 *
 * Redis без персистентности после рестарта теряет счётчик, а номера в БД остаются (UNIQUE
 * `orders.order_number`) — поэтому при ОТСУТСТВИИ ключа дня счётчик сначала инициализируется
 * максимальным номером дня из БД: `SET key <max> NX EX` (NX — из нескольких конкурентных
 * первых вызовов побеждает один, остальные видят уже инициализированный ключ), затем `INCR`.
 * Дальше путь — только Redis, без запросов в БД. Номер глобально уникален (не на тенанта),
 * поэтому `MAX` берётся по всей таблице.
 *
 * `dateYYMMDD` вычисляется ВЫЗЫВАЮЩИМ кодом (порт принимает готовую строку — JSDoc порта) —
 * этот адаптер не знает о таймзонах.
 */
import { Inject, Injectable } from '@nestjs/common'
import { like, max } from 'drizzle-orm'
import type Redis from 'ioredis'
import { orders } from '@/db/schema/orders.js'
import { DRIZZLE_DB, type DrizzleDb } from '@/infrastructure/database/drizzle.provider.js'
import {
  ORDER_NUMBER_GENERATOR,
  type OrderNumberGeneratorPort,
} from '@/shared-kernel/application/ports/order-number-generator.port.js'
import { OrderNumber } from '@/shared-kernel/domain/value-objects/order-number.vo.js'
import { REDIS_CLIENT } from '@/infrastructure/redis/redis.token.js'

const ORDER_SEQ_KEY_PREFIX = 'order_seq:'
const ORDER_SEQ_TTL_SECONDS = 172_800
const SEQ_DIGITS = 5

@Injectable()
export class RedisOrderNumberGeneratorAdapter implements OrderNumberGeneratorPort {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
  ) {}

  async generate(dateYYMMDD: string): Promise<OrderNumber> {
    const key = `${ORDER_SEQ_KEY_PREFIX}${dateYYMMDD}`
    if ((await this.redis.get(key)) === null) {
      const lastUsed = await this.findLastUsedSeq(dateYYMMDD)
      await this.redis.set(key, lastUsed, 'EX', ORDER_SEQ_TTL_SECONDS, 'NX')
    }
    const seq = await this.redis.incr(key)
    // seq > 99999 → OrderNumberSequenceExhaustedError, брошенная самим VO (двойной рубеж защиты).
    return OrderNumber.fromParts(dateYYMMDD, seq)
  }

  /** Наибольший `seq5`, уже занятый в БД за день (0, если заказов за день нет). */
  private async findLastUsedSeq(dateYYMMDD: string): Promise<number> {
    const rows = await this.db
      .select({ last: max(orders.orderNumber) })
      .from(orders)
      .where(like(orders.orderNumber, `DTJ-${dateYYMMDD}-%`))
    const last = rows[0]?.last
    if (last === null || last === undefined) {
      return 0
    }
    const seq = Number.parseInt(last.slice(-SEQ_DIGITS), 10)
    return Number.isFinite(seq) ? seq : 0
  }
}

export { ORDER_NUMBER_GENERATOR }
