/**
 * `InventoryManualEntryController` (SRS-INV-015/016) — `POST /api/v1/inventory-manual-entry`: точечное
 * (`rows.length===1`) и массовое (сетка UI, до 1000 строк) редактирование остатков, когда медикамент уже выбран через
 * каталожный автокомплит (`medicineId` известен, composite-матчинг не нужен; см. JSDoc маппера).
 *
 * Вызов синхронный (намеренно): контроллер зовёт `IngestInventoryBatchWithMatchingUseCase.execute(command)` прямо в
 * обработчике и возвращает `200` с финальным результатом, а не `202 queued` — объём мал (практически ≤100 строк),
 * resolved-строки не проходят fuzzy-матчинг. `PersistInventorySyncBatchService` не используется: батч терминален к
 * моменту ответа, `queued`-событие было бы ложным; сырые строки не пишутся (`rawRow` в отчёте для этого канала всегда `null`).
 *
 * RBAC: только `pharmacy_admin`/`super_admin`, не `pharmacist` — по `12-api-conventions-auth-tenancy.md` §4
 * (`inventory:ingest`), хотя SRS-INV-015 упоминает фармацевта. Меняется в одном месте — `@Roles(...)`.
 *
 * `pharmacyId` — из `claims.pharmacyId`; сетевой `pharmacy_admin` выбирает аптеку query-параметром `?pharmacyId=`
 * (аптека обязана быть из его сети, иначе `403`), см. `resolveActingPharmacyId`.
 *
 * «Товара нет в списке» (SRS-INV-016) здесь не обрабатывается: черновик `catalog_match_queue` создаёт отдельный
 * эндпоинт `catalog`/`moderation`.
 */
import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Query, UseGuards } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import {
  manualEntryRequestSchema,
  ok,
  type ManualEntryRequest,
  type ManualEntryResponse,
} from '@dorutj/contracts'
import { ZodValidationPipe } from '@/common/validation/zod-validation.pipe.js'
import { AuthGuard, CurrentUser, Roles, RolesGuard, type JwtClaims } from '@/modules/auth/index.js'
import { CLOCK, type Clock } from '@/shared-kernel/application/ports/clock.port.js'
import { IngestInventoryBatchWithMatchingUseCase } from '@/modules/inventory/application/use-cases/ingest-inventory-batch-with-matching.use-case.js'
import {
  INVENTORY_SYNC_BATCH_REPOSITORY,
  type InventorySyncBatchRepository,
} from '@/modules/inventory/application/ports/inventory-sync-batch.repository.port.js'
import { resolveActingPharmacyId } from '../http/resolve-acting-pharmacy-id.js'
import { ManualEntryRequestToCommandMapper } from '../mappers/manual-entry-request-to-command.mapper.js'

const ISO_DATE_LENGTH = 10

@Controller({ path: 'inventory-manual-entry', version: '1' })
@UseGuards(AuthGuard, RolesGuard)
@Roles('pharmacy_admin', 'super_admin')
export class InventoryManualEntryController {
  constructor(
    @Inject(IngestInventoryBatchWithMatchingUseCase)
    private readonly ingestBatch: IngestInventoryBatchWithMatchingUseCase,
    @Inject(INVENTORY_SYNC_BATCH_REPOSITORY)
    private readonly syncBatchRepository: InventorySyncBatchRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async submit(
    @Body(new ZodValidationPipe(manualEntryRequestSchema)) dto: ManualEntryRequest,
    @CurrentUser() claims: JwtClaims,
    @Query('pharmacyId') pharmacyIdRaw?: string,
  ): Promise<unknown> {
    const pharmacyId = await this.resolvePharmacyId(claims, pharmacyIdRaw)
    const now = this.clock.now()
    const todayIso = now.toISOString().slice(0, ISO_DATE_LENGTH)
    const batchId = randomUUID()
    const command = ManualEntryRequestToCommandMapper.toCommand({ dto, pharmacyId, batchId, todayIso })

    // Батч создаётся здесь (НЕ через `PersistInventorySyncBatchService`, см. JSDoc файла) —
    // `execute()` ниже требует, чтобы строка `inventory_sync_batches` уже существовала
    // (`findById` внутри `uow.run`, тот же контракт, что REST/Excel-каналы).
    await this.syncBatchRepository.createIfNotExists({
      id: batchId,
      pharmacyId,
      channel: 'manual',
      syncType: 'delta',
      fullSyncSessionId: null,
      isLastPage: true,
      totalRows: command.rows.length,
      note: null,
      now,
    })

    const result = await this.ingestBatch.execute(command)
    const rowErrors = await this.syncBatchRepository.findRowErrorsByBatchId(batchId)

    const response: ManualEntryResponse = {
      batchId: result.batchId,
      status: result.status,
      acceptedRows: result.acceptedRows,
      rejectedRows: result.rejectedRows,
      errors: rowErrors.map((error) => ({
        rowIndex: error.rowIndex,
        errorCode: error.errorCode,
        reason: error.reason,
      })),
    }
    return ok(response)
  }

  /** См. `resolveActingPharmacyId`: аптека из токена либо `?pharmacyId=` сетевого pharmacy_admin. */
  private resolvePharmacyId(claims: JwtClaims, pharmacyIdRaw: string | undefined): Promise<string> {
    return resolveActingPharmacyId(claims, pharmacyIdRaw, {
      purpose: 'edit inventory for',
      lookup: this.syncBatchRepository,
    })
  }
}
