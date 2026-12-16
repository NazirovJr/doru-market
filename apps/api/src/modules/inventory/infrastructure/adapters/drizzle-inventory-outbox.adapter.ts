/**
 * Drizzle-реализация `InventoryOutboxPort`. Пишет в общую таблицу `outbox` (ту же, что читает `OutboxRelayWorker`);
 * `aggregateId` — реальный UUID агрегата: `UnmatchedInventoryRowEvent` → `pharmacyId`, `FullSyncSessionStuckEvent` →
 * `fullSyncSessionId`, `InventoryBatchQueuedEvent` → `batchId` (составной ключ in-memory-версии в UUID-колонку не годится).
 *
 * Fire-and-forget по контракту порта: `append`/`appendStuckSession`/`appendBatchQueued` синхронные `void`, поэтому
 * `INSERT` запускается без ожидания (`void promise.catch(...)`), ошибка записи проглатывается (best-effort).
 *
 * `hasStuckAlert` читает с `await`, поэтому дедупликация теоретически может не сработать между соседними прогонами
 * watchdog-крона; в рамках одного прогона `DetectStuckFullSyncSessionsUseCase` вызывает `hasStuckAlert` до `appendStuckSession`.
 */
import { Inject, Injectable } from '@nestjs/common'
import { and, eq, gte } from 'drizzle-orm'
import { DRIZZLE_DB, type DrizzleDb } from '@/infrastructure/database/drizzle.provider.js'
import { outbox } from '@/db/schema/outbox.schema.js'
import {
  INVENTORY_OUTBOX,
  type FullSyncSessionStuckEvent,
  type InventoryBatchQueuedEvent,
  type InventoryOutboxPort,
  type UnmatchedInventoryRowEvent,
} from '@/modules/inventory/application/ports/inventory-outbox.port.js'

const MS_PER_MINUTE = 60_000
const STUCK_SESSION_EVENT_TYPE = 'inventory.full_sync_session.stuck'

@Injectable()
export class DrizzleInventoryOutboxAdapter implements InventoryOutboxPort {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}

  append(event: UnmatchedInventoryRowEvent): void {
    this.fireAndForget(
      this.db.insert(outbox).values({
        eventType: event.eventType,
        aggregateType: 'inventory_sync_row',
        aggregateId: event.pharmacyId,
        payload: event,
      }),
    )
  }

  appendStuckSession(event: FullSyncSessionStuckEvent): void {
    this.fireAndForget(
      this.db.insert(outbox).values({
        eventType: event.eventType,
        aggregateType: 'inventory_full_sync_session',
        aggregateId: event.fullSyncSessionId,
        payload: event,
      }),
    )
  }

  appendBatchQueued(event: InventoryBatchQueuedEvent): void {
    this.fireAndForget(
      this.db.insert(outbox).values({
        eventType: event.eventType,
        aggregateType: 'inventory_sync_batch',
        aggregateId: event.batchId,
        payload: event,
      }),
    )
  }

  async hasStuckAlert(fullSyncSessionId: string, withinMinutes: number): Promise<boolean> {
    const cutoff = new Date(Date.now() - withinMinutes * MS_PER_MINUTE)
    const rows = await this.db
      .select({ id: outbox.id })
      .from(outbox)
      .where(
        and(
          eq(outbox.eventType, STUCK_SESSION_EVENT_TYPE),
          eq(outbox.aggregateId, fullSyncSessionId),
          gte(outbox.createdAt, cutoff),
        ),
      )
      .limit(1)
    return rows.length > 0
  }

  /** См. JSDoc файла — порт объявляет `append*` синхронными, запись — best-effort. */
  private fireAndForget(promise: Promise<unknown>): void {
    void promise.catch(() => {
      // Best-effort: outbox-запись — не источник правды для самой операции
      // (батч/матчинг уже применены к моменту вызова append*), а сигнал для
      // асинхронных потребителей (worker/watchdog). Проглатываем ошибку по
      // тому же принципу, что `applyTrigramSimilarityThreshold`
      // (`drizzle.provider.ts`) — не роняем вызывающий синхронный код.
    })
  }
}

export const INVENTORY_OUTBOX_DRIZZLE_PROVIDER = {
  provide: INVENTORY_OUTBOX,
  useClass: DrizzleInventoryOutboxAdapter,
} as const
