/**
 * `TenantScopedRepository<TEntity>` — базовый класс репозиториев таблиц с прямой колонкой `tenant_id`
 * (`users`, `orders`, `cart`, `prescriptions`, `notifications`, `i18n_overrides`; `11-database-schema.md` §«Изоляция тенантов»).
 *
 * Charter §3.4 требует теста на утечку данных между тенантами. `dependency-cruiser` не видит `WHERE tenant_id = ?`
 * в SQL, поэтому гарантия держится на типе (обязательный `tenantId`) и поведенческом
 * `describeTenantIsolationContract` (`testing/tenant-isolation.contract-test.ts`).
 *
 * Не применим к таблицам с транзитивным скоупом (`pharmacies`, `pharmacy_inventory` — через `chain_id`): их
 * изоляция проверяется JOIN-цепочкой конкретного репозитория (см. `tenant.repository.ts`).
 *
 * Контракт наследника: любой публичный метод чтения/записи принимает `tenantId: TenantId` ПЕРВЫМ параметром;
 * `InvalidTenantIdError` — рантайм-рубеж на случай обхода типов через `any`/`unknown`. Query-логику базовый класс не диктует.
 *
 * Пример наследника:
 *
 * ```ts
 * class UserRepository extends TenantScopedRepository<User> {
 *   findById(tenantId: TenantId, id: string): Promise<User | null> {
 *     this.assertTenantId(tenantId) // рантайм-рубеж
 *     return this.db.query.users.findFirst({
 *       where: and(eq(users.id, id), eq(users.tenant_id, tenantId.value)),
 *     })
 *   }
 * }
 * ```
 *
 * @see docs/guides/developer-handbook.md §6 (направление зависимостей)
 * @see apps/api/src/modules/tenancy/testing/tenant-isolation.contract-test.ts
 *   переиспользуемый contract-test (обязателен для каждого тенант-скоупного
 *   репозитория в `pnpm verify`).
 */
import type { TenantId } from '@/modules/tenancy/domain/value-objects/tenant-id.vo.js'

/**
 * Ошибка рантайм-рубежа: вызывающий код передал `undefined`/`null` вместо
 * валидного `TenantId`. Это второй рубеж после типов — на случай, если
 * TypeScript обойдён через `any`/`unknown` или ошибка миграции в типах.
 *
 * Намеренно выделена в отдельный класс, чтобы ревьюер/мониторинг мог
 * отличить «забыли передать tenantId» от других ошибок репозитория.
 */
export class InvalidTenantIdError extends Error {
  constructor(message = 'tenantId is required') {
    super(message)
    this.name = 'InvalidTenantIdError'
  }
}

// TEntity — compile-time маркер для контракта наследника (см. _entityBrand),
// не используется в сигнатурах методов намеренно: базовый класс не знает о
// query-логике. ESLint no-unnecessary-type-parameters здесь срабатывает ошибочно.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- compile-time маркер через _entityBrand для контракта наследника; не сигнатурный, а type-level инвариант базового класса
export abstract class TenantScopedRepository<TEntity> {
  /**
   * Рантайм-проверка `tenantId` — вызывается наследником ПЕРЕД query, чтобы
   * случайный `undefined`/`null`/`''` не превратился в `WHERE tenant_id = NULL`
   * (Postgres-семантика: `NULL = NULL` → `NULL` → ни одной строки, то есть
   * ВСЕ записи тенанта возвращаются как null). Это страховка от обхода
   * типов; первичная защита — TypeScript-сигнатура.
   */
  protected assertTenantId(tenantId: TenantId): void {
    // Защита от обхода типов через `any`/`unknown`. TypeScript видит, что
    // параметр типа `TenantId` (не может быть null), но runtime-рубеж
    // обязан защитить от обходов. `== null` покрывает и `null`, и `undefined`.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- runtime-рубеж: TypeScript-тип не может быть null, но обход через any делает возможным null/undefined в рантайме
    if (tenantId == null) {
      throw new InvalidTenantIdError('tenantId must be a TenantId instance, got undefined/null')
    }
    // Пустая строка после toString — ещё один обходной путь (`new TenantId('')` невозможен
    // из-за uuid-валидации, но защищаем рантайм-рубеж на случай подмены через any).
    if (typeof tenantId.value !== 'string' || tenantId.value.length === 0) {
      throw new InvalidTenantIdError('tenantId.value must be a non-empty UUID string')
    }
  }

  /**
   * Шаблонный метод для подкласса: проверяет tenantId и возвращает
   * «охраняемое» замыкание. Используется наследниками, которые хотят
   * централизованно валидировать перед каждым query (пример:
   * `await this.scoped(tenantId, async (id) => this.db.query...)`).
   *
   * @template T тип возвращаемого значения query-функции
   * @param tenantId проверенный `TenantId`
   * @param fn query-функция, получающая валидированный `tenantId`
   */
  // `async` обязателен: иначе `assertTenantId` бросает синхронно, и `repo.scoped(bad, fn).catch(...)` не поймает ошибку.
  protected async scoped<T>(tenantId: TenantId, fn: (id: TenantId) => Promise<T>): Promise<T> {
    this.assertTenantId(tenantId)
    return fn(tenantId)
  }

  /**
   * Маркер для compile-time проверки, что подкласс действительно
   * параметризован `TEntity`. Не вызывается в рантайме — нужен только для
   * того, чтобы TS-компаратор свёл тип и предъявил ошибку, если наследник
   * «забудет» указать `TEntity`.
   */
  protected readonly _entityBrand?: TEntity
}