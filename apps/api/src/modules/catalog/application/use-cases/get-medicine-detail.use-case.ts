/**
 * `GetMedicineDetailUseCase` (DTJ-095, EP-04, R1) — `GET /api/v1/medicines/:id`.
 *
 * Карточка товара: целевая страница любого клика по результату поиска или блоку аналогов.
 * Скрывает черновики и запрещённые к обороту вещества (`psychotropic`/`narcotic`) строже,
 * чем список поиска: прямой запрос по известному `id` — самый частый вектор попытки обхода
 * (SRS-CAT-005/006). Резолвит fallback описания tj→ru (SRS-CAT-008).
 *
 * **Зависимости.**
 *   - `CatalogRepository.findMedicineById(id)` — запись без фильтра видимости
 *     (см. JSDoc порта); фильтр применяет этот use case.
 *   - `AnalogOfferLookupPort` — офферы самого препарата (тот же источник, что поиск и аналоги).
 *   - `FindAnalogsUseCase` с `limit: 1` — признак `hasAnalogs` (аналоги, у которых есть офферы).
 *
 * **Авторизация (SRS-CAT-005/006).** `bypassVisibilityCheck` выставляется
 * ТОЛЬКО presentation-слоем после проверки роли `super_admin`/каталог-оператор
 * (см. риск в тикете). Сам use case НЕ знает про роли (`docs/architecture/clean-architecture.md`
 * §3.4 — авторизация на границе, не внутри бизнес-правил видимости).
 *
 * **404 mapping.** Существование записи не подтверждается постороннему: не найдено,
 * `isPublished=false`, `controlCategory ∈ {psychotropic, narcotic}` — все три случая
 * бросают `MedicineNotFoundError` (404 в `DomainExceptionFilter`). Существующий
 * код ошибки `MEDICINE_NOT_FOUND` не зарегистрирован в `ERROR_HTTP_STATUS`, поэтому
 * этот use case использует `ErrorCode.NOT_FOUND` через бросание `NotFoundError` из
 * `packages/contracts` — фильтр замапит в 404 корректно. Локальный
 * `MedicineNotFoundError` остаётся для других вызывающих и под будущую регистрацию
 * в общем каталоге кодов (TODO вне рамок тикета).
 *
 * @see docs/spec/20-module-catalog-search.md SRS-CAT-005/006/007/008/009/049/050
 * @see docs/history/state-log-to-2026-09-06.md §11.4 задача 3.2 (Волна 3.5)
 */
import { Inject, Injectable } from '@nestjs/common'
import { NotFoundError, SEARCH_DEFAULT_RADIUS_METERS, type PharmacyOfferPublic } from '@dorutj/contracts'
import {
  ANALOG_OFFER_LOOKUP_PORT,
  type AnalogOfferLookupInput,
  type AnalogOfferLookupPort,
} from '../ports/analog-offer-lookup.port.js'
import { FindAnalogsUseCase } from './find-analogs.use-case.js'
import { CONTROL_CATEGORIES_FORBIDDEN_FROM_REMOTE } from '../../domain/medicine.enums.js'
import { CATALOG_REPOSITORY, type CatalogRepository } from '../ports/catalog-repository.port.js'
import type { MedicineRecord } from '../../domain/medicine.types.js'

/**
 * Опции запроса детальной карточки. `locale` — текущая локаль UI),
 * `radiusMeters` и `geo` — зарезервированы для `AnalogOfferLookupPort` (DTJ-101);
 * сейчас use case их НЕ потребляет (см. JSDoc выше), но контракт сигнатуры зафиксирован,
 * чтобы будущая интеграция не меняла публичный API.
 */
export interface GetMedicineDetailInput {
  readonly medicineId: string
  readonly locale: 'tj' | 'ru'
  readonly radiusMeters?: number
  readonly geo?: { readonly lat: number; readonly lon: number }
  /**
   * Флаг обхода фильтра видимости. Выставляется presentation-слоем ТОЛЬКО после
   * проверки роли `super_admin`/каталог-оператор в `RolesGuard` (см. описание риска в тикете).
   * Сейчас в R1 это всегда `false` — ролевой гард ещё не реализован.
   */
  readonly bypassVisibilityCheck: boolean
}

/**
 * Контракт детальной карточки (SRS-CAT-049). Описывает только то, что use case
 * отдаёт в presentation; presentation (контроллер) делает финальный JSON-маппинг,
 * включая подгонку имён полей под публичный DTO.
 *
 * `offers` — офферы препарата (по возрастанию цены, без гео — без фильтра дистанции);
 * `hasAnalogs` — есть ли хотя бы один аналог с офферами в том же радиусе.
 */
export interface MedicineDetail {
  readonly record: MedicineRecord
  readonly description: string | null
  readonly offers: readonly PharmacyOfferPublic[]
  readonly hasAnalogs: boolean
}

@Injectable()
export class GetMedicineDetailUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly catalogRepository: CatalogRepository,
    @Inject(ANALOG_OFFER_LOOKUP_PORT)
    private readonly offerLookup: AnalogOfferLookupPort,
    @Inject(FindAnalogsUseCase)
    private readonly findAnalogs: FindAnalogsUseCase,
  ) {}

  /**
   * Основной метод use case. Возвращает `MedicineDetail` для одной записи.
   * Бросает `NotFoundError` (`ErrorCode.NOT_FOUND`, маппится в 404) для:
   *   - несуществующего `medicineId`;
   *   - `isPublished = false` И `bypassVisibilityCheck = false`;
   *   - `controlCategory ∈ {psychotropic, narcotic}` И `bypassVisibilityCheck = false`.
   */
  async execute(input: GetMedicineDetailInput): Promise<MedicineDetail> {
    const record = await this.catalogRepository.findMedicineById(input.medicineId)
    if (record === null) {
      // Не раскрываем факт существования/несуществования (SRS-CAT-006).
      throw new NotFoundError({ resource: 'medicine' })
    }

    if (!input.bypassVisibilityCheck) {
      if (!record.isPublished) {
        throw new NotFoundError({ resource: 'medicine' })
      }
      if (CONTROL_CATEGORIES_FORBIDDEN_FROM_REMOTE.has(record.controlCategory)) {
        throw new NotFoundError({ resource: 'medicine' })
      }
    }

    const description = resolveDescription(input.locale, record.descriptionTj, record.descriptionRu)

    const { offers, hasAnalogs } = await this.loadOffersAndAnalogs(input, record)

    return { record, description, offers, hasAnalogs }
  }

  /** Офферы препарата и признак аналогов — параллельно; гео/радиус общие (по умолчанию радиус карточки). */
  private async loadOffersAndAnalogs(
    input: GetMedicineDetailInput,
    record: MedicineRecord,
  ): Promise<{ readonly offers: readonly PharmacyOfferPublic[]; readonly hasAnalogs: boolean }> {
    const radiusMeters = input.radiusMeters ?? SEARCH_DEFAULT_RADIUS_METERS
    const geoPart = input.geo === undefined ? {} : { geo: input.geo }
    const lookupInput: AnalogOfferLookupInput = { medicineIds: [input.medicineId], radiusMeters, ...geoPart }
    // Скрытая запись (доступна только при `bypassVisibilityCheck`) аналогов не ищет:
    // `FindAnalogsUseCase` на ней бросает `MedicineNotFoundError`.
    const isVisible =
      record.isPublished && !CONTROL_CATEGORIES_FORBIDDEN_FROM_REMOTE.has(record.controlCategory)
    const [offerMap, analogs] = await Promise.all([
      this.offerLookup.getOffersForMedicines(lookupInput),
      isVisible
        ? this.findAnalogs.execute({ medicineId: input.medicineId, radiusMeters, limit: 1, ...geoPart })
        : Promise.resolve(null),
    ])
    return { offers: offerMap.get(input.medicineId) ?? [], hasAnalogs: analogs !== null && analogs.items.length > 0 }
  }
}

/**
 * Резолв описания с фолбэком tj→ru (SRS-CAT-008). `en` как поле НЕ существует —
 * это сознательное решение SRS (`11-database-schema.md` хранит только `description_tj`
 * и `description_ru`).
 *
 * Логика:
 *   - locale='tj': description_tj ?? description_ru ?? null
 *   - locale='ru': description_ru ?? null
 *
 * Пустая строка `""` и строка из одних пробелов трактуется как отсутствие (БД иногда
 * хранит `''` для «поле не заполнено» из-за разных админских UI — `'' → null` устраняет
 * ложные пробелы в UI).
 */
export function resolveDescription(
  locale: 'tj' | 'ru',
  descriptionTj: string | null,
  descriptionRu: string | null,
): string | null {
  if (locale === 'tj') {
    return nonEmptyTrimmed(descriptionTj) ?? nonEmptyTrimmed(descriptionRu) ?? null
  }
  return nonEmptyTrimmed(descriptionRu) ?? null
}

/**
 * Возвращает `trim()` непустой строки или `null` для `null`/`undefined`/`''`/`'   '`.
 * Используется в `resolveDescription` для резолва fallback описания с защитой
 * от пустых/пробельных значений из БД.
 */
function nonEmptyTrimmed(value: string | null): string | null {
  if (value === null) return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}