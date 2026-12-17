/**
 * `InventoryBatchUpdateController` (SRS-INV-001..009) — `POST /api/v1/inventory/batch-update`, REST-канал
 * 1С/ERP. Защищён `PharmacyApiKeyGuard`, который кладёт `request.principal = { type: 'pharmacy_system', pharmacyId, chainId }`.
 *
 * Поток (SRS-INV-007/009/055):
 *   1. Zod-парсинг тела (`inventoryBatchUpdateRequestSchema`).
 *   2-4. Идемпотентное создание батча по `batch_id`, `appendRawItems`, outbox-событие `queued`
 *        (`PersistInventorySyncBatchService`, общий с `InventoryExcelImportController`).
 *   5. `created=false` (повтор) — сразу вернуть сохранённый статус.
 *   6. `created=true` — синхронно `IngestInventoryBatchWithMatchingUseCase.execute(command)` (в R1; в R2 — воркер).
 *   7. `202 Accepted` с `{ batchId, status, acceptedForProcessing: true }`.
 *
 * `@RateLimit(...)` — `RATE_LIMIT_1C_BATCH_PER_MIN`, ключ `keyId` из `X-Pharmacy-API-Key` (SRS-API-012, REQ-SYNC-4/D-05).
 * Параметр `req` обязан иметь `@Req()`: Nest резолвит параметры handler'а только по декораторам, а юнит-тест,
 * вызывающий метод напрямую, этого не ловит.
 *
 * TODO(DTJ-157): проверка `PHARMACY_NOT_IN_CHAIN_SCOPE` (`principal.chainId` против `pharmacies.chain_id`, иначе `403`);
 * `bodyLimit: 5 MiB` на уровне Fastify-маршрута (SRS-INV-003); UoW вокруг `createIfNotExists` + `appendRawItems` + `append`
 * (для Drizzle-реализации критично).
 */
import {
  Body,
  Controller,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'
import {
  type InventoryBatchUpdateRequest,
  inventoryBatchUpdateRequestSchema,
  ErrorCode,
  fail,
  ok,
} from '@dorutj/contracts'
import { ZodValidationPipe } from '@/common/validation/zod-validation.pipe.js'
import {
  RateLimit,
  resolveRateLimit1cBatchPerMin,
} from '@/common/http/rate-limit/rate-limit.decorator.js'
import { TIME_CONSTANTS } from '@/config/env.schema.js'
import { CLOCK, type Clock } from '@/shared-kernel/application/ports/clock.port.js'
import { IngestInventoryBatchWithMatchingUseCase } from '@/modules/inventory/application/use-cases/ingest-inventory-batch-with-matching.use-case.js'
import { PersistInventorySyncBatchService } from '@/modules/inventory/application/services/persist-inventory-sync-batch.service.js'
import {
  PharmacyApiKeyGuard,
  type FastifyRequestWithPrincipal,
  type PharmacySystemPrincipal,
} from '../guards/pharmacy-api-key.guard.js'
import { RestInventoryRequestToCommandMapper } from '../mappers/rest-inventory-request-to-command.mapper.js'

const REST_BATCH_MAX_ITEMS = 1000

@Controller({ path: 'inventory', version: '1' })
@UseGuards(PharmacyApiKeyGuard)
export class InventoryBatchUpdateController {
  // Явный @Inject(класс): esbuild (vitest) не эмитит `design:paramtypes` — без него Nest
  // падает на компиляции модуля (DTJ-001).
  constructor(
    @Inject(IngestInventoryBatchWithMatchingUseCase)
    private readonly ingestBatch: IngestInventoryBatchWithMatchingUseCase,
    @Inject(PersistInventorySyncBatchService)
    private readonly persistBatch: PersistInventorySyncBatchService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  @Post('batch-update')
  @RateLimit({ max: resolveRateLimit1cBatchPerMin, windowSec: TIME_CONSTANTS.SECONDS_PER_MINUTE, keyBy: 'pharmacyId' })
  async batchUpdate(
    @Body(new ZodValidationPipe(inventoryBatchUpdateRequestSchema))
    dto: InventoryBatchUpdateRequest,
    @Req() req: FastifyRequestWithPrincipal,
  ): Promise<unknown> {
    const principal = this.requirePrincipal(req)
    this.assertWithinItemLimit(dto)
    // (chain-scope check TODO — см. JSDoc выше)
    const now = this.clock.now()
    const command = RestInventoryRequestToCommandMapper.toCommand(
      dto,
      principal.pharmacyId,
      now,
    )
    // Шаги (1)-(3): идемпотентное создание батча + сырые строки + outbox-событие.
    const { batch, created } = await this.persistBatch.persistAndQueue({
      batchId: command.batchId,
      pharmacyId: command.pharmacyId,
      channel: 'rest',
      syncType: command.syncType,
      fullSyncSessionId: command.fullSyncSessionId,
      isLastPage: command.isLastPage,
      note: null,
      now,
      rows: command.rows,
    })
    if (!created) {
      return ok({
        batchId: batch.id,
        status: batch.status,
        acceptedForProcessing: false,
      })
    }
    // 4) Синхронный вызов use case'а (R1; R2 — через worker).
    const result = await this.ingestBatch.execute(command)
    return ok({
      batchId: result.batchId,
      status: result.status,
      acceptedForProcessing: true,
    })
  }

  private requirePrincipal(req: FastifyRequestWithPrincipal): PharmacySystemPrincipal {
    const principal: PharmacySystemPrincipal | undefined = req.principal
    if (principal === undefined) {
      throw new HttpException(
        fail(ErrorCode.UNAUTHENTICATED, 'pharmacy principal required'),
        HttpStatus.UNAUTHORIZED,
      )
    }
    return principal
  }

  private assertWithinItemLimit(dto: InventoryBatchUpdateRequest): void {
    if (dto.items.length > REST_BATCH_MAX_ITEMS) {
      throw new HttpException(
        fail(
          ErrorCode.VALIDATION_ERROR,
          `items.length must be <= ${String(REST_BATCH_MAX_ITEMS)}`,
        ),
        HttpStatus.UNPROCESSABLE_ENTITY,
      )
    }
  }
}
