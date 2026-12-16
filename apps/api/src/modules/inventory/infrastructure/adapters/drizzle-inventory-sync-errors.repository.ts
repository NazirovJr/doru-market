/**
 * Drizzle-реализация записи построчных ошибок батча в `inventory_sync_errors` (SRS-INV-011).
 *
 * Не реализует `InventorySyncBatchRepository`: `inventory_sync_errors.batch_id` — `NOT NULL REFERENCES
 * inventory_sync_batch(id) ON DELETE CASCADE` (миграция 0020), а батч создаёт `DrizzleInventorySyncBatchRepository`,
 * который и делегирует сюда `appendErrors(...)`. Класс остаётся отдельным DI-провайдером `inventory.module.ts`.
 */
import { Inject, Injectable } from '@nestjs/common'
import { type DrizzleDb, DRIZZLE_DB } from '@/infrastructure/database/drizzle.provider.js'
import { inventorySyncErrors } from '@/db/schema/inventory-sync-errors.js'
import type { InventorySyncRowError } from '@/modules/inventory/application/ports/inventory-sync-batch.repository.port.js'
import type { UnitOfWorkTx } from '@/modules/auth/index.js'
import { resolveDrizzleClient } from './drizzle-tx.util.js'

@Injectable()
export class DrizzleInventorySyncErrorsRepository {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}

  /**
   * Батчевый INSERT — один SQL-запрос на весь массив ошибок пачки
   * (SRS-INV-052 п.1: не «по одному в цикле»). Пустой массив — no-op,
   * без обращения к БД.
   *
   * `tx?` (волна 6, self-deadlock пула соединений) — прокидывается сюда из
   * `DrizzleInventorySyncBatchRepository.appendErrors` (см. её JSDoc).
   */
  async appendErrors(errors: readonly InventorySyncRowError[], tx?: UnitOfWorkTx): Promise<void> {
    if (errors.length === 0) {
      return
    }
    const client = resolveDrizzleClient(this.db, tx)
    await client.insert(inventorySyncErrors).values(
      errors.map((error) => ({
        batchId: error.batchId,
        rowIndex: error.rowIndex,
        errorCode: error.errorCode,
        reason: error.reason,
      })),
    )
  }
}
