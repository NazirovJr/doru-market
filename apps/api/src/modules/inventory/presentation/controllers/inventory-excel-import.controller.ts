/**
 * `InventoryExcelImportController` (SRS-INV-014) — `POST /api/v1/inventory-excel-import`
 * (`multipart/form-data`: файл `.xlsx`/`.csv` + поле `mode`).
 *
 * Файл может быть больше лимита одного батча (1000, REQ-SYNC-4), поэтому контроллер:
 *   1. Синхронно парсит файл (`ExcelInventoryParserPort`); если все строки отклонены — `400 VALIDATION_ERROR`.
 *   2. Делит валидные строки на чанки по 1000 (`buildExcelImportBatchPlans`) и персистирует каждый тем же
 *      путём, что REST-канал (`PersistInventorySyncBatchService`): свой `batch_id`, raw items, outbox-событие
 *      `queued`. Батчи одной загрузки связаны серверным `sourceUploadId`.
 *   3. `full_replace` — все батчи делят один `fullSyncSessionId` (= `sourceUploadId`); `append_update` — независимые
 *      delta-батчи. Приоритет очереди решает воркер по `channel`/`syncType`.
 *   4. Отвечает `202 { sourceUploadId, totalBatches, totalRows, rejectedByParser }`.
 *
 * Батчи обрабатываются асинхронно воркером; без него остаются в статусе `queued` (как и у REST-канала).
 *
 * Атомарности «N батчей в одной транзакции» нет: `createIfNotExists`/`appendRawItems` не принимают `tx`.
 * При сбое посреди цикла первые K чанков остаются сохранёнными.
 *
 * `pharmacyId` — из `claims.pharmacyId`; сетевой `pharmacy_admin` (`pharmacyId===null`) выбирает аптеку
 * query-параметром `?pharmacyId=`, чужая сеть — `403`. `super_admin` без аптеки и сети — `400 VALIDATION_ERROR`.
 *
 * Если парсер отклонил строки, создаётся один синтетический батч-контейнер (`channel='excel'`,
 * `status='failed_validation'`, `totalRows=0`, тот же `sourceUploadId`) с ошибками парсинга, чтобы отчёт
 * (`GET .../error-report`) читал единый источник. Он идёт мимо `PersistInventorySyncBatchService`: контейнер
 * терминален, `queued`-событие для него было бы ложным.
 */
import { Controller, HttpCode, HttpException, HttpStatus, Inject, Post, Query, Req, UseGuards } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
// Side-effect type import: регистрирует module augmentation FastifyRequest.parts() из @fastify/multipart
// (иначе апстрим только через main.ts — недостижимо из изолированных TS-программ вроде tests/invariants).
import type {} from '@fastify/multipart'
import {
  ErrorCode,
  fail,
  inventoryExcelImportModeSchema,
  ok,
  type InventoryExcelImportAcceptedResponse,
  type InventoryExcelImportMode,
} from '@dorutj/contracts'
import { AuthGuard, CurrentUser, Roles, RolesGuard, type JwtClaims } from '@/modules/auth/index.js'
import { CLOCK, type Clock } from '@/shared-kernel/application/ports/clock.port.js'
import {
  EXCEL_INVENTORY_PARSER,
  type ExcelInventoryParserPort,
  type RejectedExcelRow,
} from '@/modules/inventory/application/ports/excel-inventory-parser.port.js'
import {
  INVENTORY_SYNC_BATCH_REPOSITORY,
  type InventorySyncBatchRepository,
} from '@/modules/inventory/application/ports/inventory-sync-batch.repository.port.js'
import { PersistInventorySyncBatchService } from '@/modules/inventory/application/services/persist-inventory-sync-batch.service.js'
import { buildExcelImportBatchPlans } from '../mappers/excel-inventory-request-to-command.mapper.js'

const DEFAULT_MIMETYPE = 'application/octet-stream'

interface MultipartUpload {
  readonly fileBuffer: Buffer | null
  readonly mimetype: string | null
  readonly mode: string | null
}

@Controller({ path: 'inventory-excel-import', version: '1' })
@UseGuards(AuthGuard, RolesGuard)
@Roles('pharmacy_admin', 'super_admin')
export class InventoryExcelImportController {
  // 4 DI-инъекции (DTJ-164 добавил прямой доступ к InventorySyncBatchRepository для
  // синтетического parser-errors контейнера, см. JSDoc файла) — тот же приём, что исходный
  // InventoryBatchUpdateController до рефакторинга DTJ-161.
  // eslint-disable-next-line max-params -- см. комментарий выше
  constructor(
    @Inject(EXCEL_INVENTORY_PARSER) private readonly parser: ExcelInventoryParserPort,
    @Inject(PersistInventorySyncBatchService)
    private readonly persistBatch: PersistInventorySyncBatchService,
    @Inject(INVENTORY_SYNC_BATCH_REPOSITORY)
    private readonly syncBatchRepository: InventorySyncBatchRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async import(
    @Req() request: FastifyRequest,
    @CurrentUser() claims: JwtClaims,
    @Query('pharmacyId') pharmacyIdRaw?: string,
  ): Promise<unknown> {
    const pharmacyId = await this.resolvePharmacyId(claims, pharmacyIdRaw)
    const upload = await readMultipartUpload(request)
    const mode = parseMode(upload.mode)
    if (upload.fileBuffer === null) {
      throw validationError('file', 'a file part is required')
    }

    const parseResult = await this.parser.parse(upload.fileBuffer, upload.mimetype ?? DEFAULT_MIMETYPE)
    if (parseResult.rows.length === 0) {
      throw validationError('file', 'file has no valid rows to import')
    }

    const sourceUploadId = randomUUID()
    const plans = buildExcelImportBatchPlans({
      parsedRows: parseResult.rows,
      pharmacyId,
      mode,
      sourceUploadId,
      generateBatchId: randomUUID,
    })
    await this.persistPlans(plans)
    await this.persistParserErrorsContainerIfNeeded({
      pharmacyId,
      sourceUploadId,
      rejectedRows: parseResult.rejectedRows,
    })

    const response: InventoryExcelImportAcceptedResponse = {
      sourceUploadId,
      totalBatches: plans.length,
      totalRows: parseResult.rows.length,
      rejectedByParser: parseResult.rejectedRows.length,
    }
    return ok(response)
  }

  /** Последовательно, БЕЗ общей транзакции — см. JSDoc файла «Атомарность». */
  private async persistPlans(plans: ReturnType<typeof buildExcelImportBatchPlans>): Promise<void> {
    const now = this.clock.now()
    for (const plan of plans) {
      // Намеренно последовательно (не Promise.all) — см. JSDoc файла «Атомарность»: порт
      // репозитория не поддерживает `tx` для createIfNotExists/appendRawItems, последовательный
      // цикл — самый предсказуемый порядок персистенции при частичном сбое посередине.
      // eslint-disable-next-line no-await-in-loop -- см. комментарий выше
      await this.persistBatch.persistAndQueue({
        batchId: plan.batchId,
        pharmacyId: plan.pharmacyId,
        channel: plan.channel,
        syncType: plan.syncType,
        fullSyncSessionId: plan.fullSyncSessionId,
        isLastPage: plan.isLastPage,
        note: null,
        now,
        sourceUploadId: plan.sourceUploadId,
        rows: plan.rows,
      })
    }
  }

  /**
   * DTJ-164 «Что сделать» п.1 — синтетический батч-контейнер ТОЛЬКО если парсер отклонил
   * хотя бы одну строку. `syncType='delta'`/`fullSyncSessionId=null` независимо от режима
   * загрузки (`mode`) — контейнер не участвует в FSM полной синхронизации, это чистый
   * контейнер ошибок. НЕ используем `PersistInventorySyncBatchService` — см. JSDoc файла.
   */
  private async persistParserErrorsContainerIfNeeded(input: {
    readonly pharmacyId: string
    readonly sourceUploadId: string
    readonly rejectedRows: readonly RejectedExcelRow[]
  }): Promise<void> {
    if (input.rejectedRows.length === 0) return
    const now = this.clock.now()
    const { batch } = await this.syncBatchRepository.createIfNotExists({
      id: randomUUID(),
      pharmacyId: input.pharmacyId,
      channel: 'excel',
      syncType: 'delta',
      fullSyncSessionId: null,
      isLastPage: true,
      totalRows: 0,
      note: 'parser-errors container (DTJ-160/164)',
      now,
      sourceUploadId: input.sourceUploadId,
    })
    batch.markProcessing()
    batch.markFailedValidation(
      input.rejectedRows.map((row) => ({ rowIndex: row.rowIndex, reason: row.reason })),
      now,
    )
    await this.syncBatchRepository.save(batch)
    await this.syncBatchRepository.appendRawItems(
      batch.id,
      input.rejectedRows.map((row) => ({ rowIndex: row.rowIndex, payload: row.rawRow })),
    )
    await this.syncBatchRepository.appendErrors(
      input.rejectedRows.map((row) => ({
        batchId: batch.id,
        rowIndex: row.rowIndex,
        errorCode: row.errorCode,
        reason: row.reason,
      })),
    )
  }

  /** См. JSDoc файла «pharmacyId». */
  private async resolvePharmacyId(claims: JwtClaims, pharmacyIdRaw: string | undefined): Promise<string> {
    if (claims.pharmacyId !== null) {
      return claims.pharmacyId
    }
    if (claims.chainId === null) {
      throw validationError('pharmacyId', 'acting user has no associated pharmacy to import into')
    }
    if (pharmacyIdRaw === undefined || pharmacyIdRaw.length === 0) {
      throw validationError('pharmacyId', 'pharmacyId query parameter is required for chain-level pharmacy_admin')
    }
    const targetChainId = await this.syncBatchRepository.findPharmacyChainId(pharmacyIdRaw)
    if (targetChainId !== claims.chainId) {
      throw forbiddenError('pharmacy does not belong to the caller chain')
    }
    return pharmacyIdRaw
  }
}

function parseMode(raw: string | null): InventoryExcelImportMode {
  const result = inventoryExcelImportModeSchema.safeParse(raw)
  if (!result.success) {
    throw validationError('mode', 'mode is required and must be "append_update" or "full_replace"')
  }
  return result.data
}

function validationError(field: string, message: string): HttpException {
  return new HttpException(fail(ErrorCode.VALIDATION_ERROR, message, { field }), HttpStatus.BAD_REQUEST)
}

function forbiddenError(message: string): HttpException {
  return new HttpException(fail(ErrorCode.FORBIDDEN, message), HttpStatus.FORBIDDEN)
}

/**
 * Дренирует ВЕСЬ multipart-поток через `request.parts()` (не `request.file()`) —
 * `@fastify/multipart` кладёт в `MultipartFile.fields` ТОЛЬКО поля, пришедшие ДО файловой
 * части потока (известная особенность библиотеки); `parts()` устойчив к порядку полей
 * формы (клиент может прислать `mode` до ИЛИ после файла).
 */
async function readMultipartUpload(request: FastifyRequest): Promise<MultipartUpload> {
  let fileBuffer: Buffer | null = null
  let mimetype: string | null = null
  let mode: string | null = null
  for await (const part of request.parts()) {
    if (part.type === 'file') {
      fileBuffer = await part.toBuffer()
      mimetype = part.mimetype
    } else if (part.fieldname === 'mode') {
      mode = typeof part.value === 'string' ? part.value : String(part.value)
    }
  }
  return { fileBuffer, mimetype, mode }
}
