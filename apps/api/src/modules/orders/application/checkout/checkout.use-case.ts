/**
 * `CheckoutUseCase` (EP-09, DTJ-227/228/229/230/231) — ЕДИНСТВЕННЫЙ публичный use case для
 * `POST /api/v1/orders` (SRS-ORD-017..020, SRS-DOM-166, SRS-API-009/010). Сплит корзины на N
 * групп по аптекам, атомарная обработка КАЖДОЙ группы в СВОЕЙ транзакции (`OrdersUnitOfWorkPort`,
 * D-EP09-21), композитный ответ с частичным успехом.
 *
 * **Синхронный `PaymentInvoicePort.createInvoice` ПОСЛЕ commit (D-EP09-17, решение CTO,
 * закрыто).** Компромисс между SRS-ORD-018 (вызов после commit) и SRS-DOM-166 (синхронный
 * `503` клиенту): таймаут/ошибка `createInvoice` НЕ откатывает уже закоммиченный заказ — он
 * остаётся в `pending_payment` без `paymentTransactionId`, группа отвечает
 * `paymentPending: true`. `cash_courier` НИКОГДА не вызывает `createInvoice` (D-25).
 *
 * **Подключение DTJ-228/229/230 (эта правка).** Шаги 4a/4b(частично)/4d/4e/4f, оставленные
 * DTJ-227 заглушками (`TODO(DTJ-228/229/230)`), теперь подключены:
 *   - DTJ-228: `CalculateOrderCostService` резолвит `commissionBps`/`platformFeeDiram` НА
 *     КАЖДУЮ позицию + `deliveryFeeDiram` ДО `Order.create()` (заменяет `ZERO_COMMISSION_BPS`/
 *     `deliveryFee=0` заглушки); `ResolveBillingStrategyService` снэпшотит `billingStrategy`.
 *   - DTJ-229: `ResolveDeliveryAddressService` заменяет свободную функцию `resolveDeliveryAddress`
 *     (`checkout.util.ts`) — теперь резолвит И сохранённый адрес (`UserAddressFacadePort`), не
 *     только инлайн; `PaymentMethodEnabledPolicyService`/`CodPolicyService` — РАННИЕ проверки
 *     ДО транзакции группы (whole-checkout-level 422, не похоронены в `failedGroups`).
 *   - DTJ-230: `ExcludeUnverifiedRxItemsService` — Rx-исключение шагом ПЕРВЫМ (ДО расчёта
 *     стоимости); `assertOrderConfirmationInvariant` — явная D-25 assertion сразу после
 *     `Order.create()` (`InvariantViolationError`, НЕ доменная ошибка, D-EP09-35).
 * `Order.create()` (DTJ-221) остаётся финальным рубежом инвариантов
 * (`order-create.validators.ts`) независимо от РАННИХ, точных по коду ошибок этой правки.
 *
 * **Подключение DTJ-231 (SRS-ORD-023, гонки/дрейф цены/двойной клик).**
 * `DetectPriceDriftService.check()` вызывается в `createAndSaveOrder` ПОСЛЕ
 * `CalculateOrderCostService.calculate()`, ДО `Order.create()` — расхождение откатывает ТОЛЬКО
 * текущую группу (`PriceOrStockChangedError`, обычная `DomainError`, ловится существующей
 * catch-веткой `processGroup`). Одновременно эта правка
 * чинит `runCheckout`: проверка «нечего оформлять» (`NoOrderableItemsError`, SRS-ORD-016) теперь
 * смотрит на `groups.length` (ничего не исключалось до сплита по аптекам), а не на
 * `orders.length` — старая проверка ложно ловила и сценарий «группы БЫЛИ, но каждая провалилась
 * своей ошибкой» (например, `PriceOrStockChangedError`/`InsufficientStockError` на ВСЕ группы),
 * для которого SRS-ORD-019/DTJ-233 AC4 требуют композитный `200` с пустым `orders` и непустым
 * `failedGroups`, а не `422`, прячущий `failedGroups` целиком (foundIssue, зафиксировано в отчёте
 * сдачи DTJ-231). Двойной клик/конкурентный дубль (`Idempotency-Key`/`checkout_attempt_id`) и
 * гонка за последнюю единицу товара уже покрыты существующим механизмом `execute()` (идемпотентность
 * попытки, DTJ-227) и `InventoryFacadeAdapter.reserveStock` (`SELECT ... FOR UPDATE`, DTJ-227) —
 * DTJ-231 добавляет им явные тесты РЕАЛЬНОЙ конкурентности (`test/integration/orders/`), без
 * изменения кода этих путей.
 *
 * `processGroup` читает снимок каталога ДО открытия `tx` группы: запрос через общий пул внутри
 * транзакции — self-deadlock при конкурентности групп ≥ `DEFAULT_POOL_MAX` (спека
 * `checkout-race-conditions.integration.spec.ts`).
 *
 * **Поправка CTO (волна 6, SRS-ORD-023) — исправление дрейфа цены при мультиаптечной корзине.**
 * `cmd.expectedTotalDiram` (одно число на весь запрос, DTJ-231) переименован в
 * `cmd.expectedTotalDiramByPharmacy` (ключ — `pharmacyId`, `checkout-command.dto.ts`) —
 * `createAndSaveOrder` резолвит запись ИМЕННО текущей группы ПЕРЕД вызовом `check()`. До этой
 * правки `check()` уже вызывался НА ГРУППУ, но сверял её с ОДНИМ общим числом — при корзине из
 * двух и более аптек (главный сценарий продукта) любое переданное значение совпадало максимум с
 * одной группой и давало ложный `PRICE_OR_STOCK_CHANGED` всем остальным, то есть защита не
 * работала ни в каком виде (дефект независимо обнаружили DTJ-231 и DTJ-235, см. JSDoc
 * `DetectPriceDriftService`). Заодно сравнение переведено на `cost.itemsTotalDiram` (сумма
 * позиций) вместо `cost.totalAmountDiram` (позиции + доставка) — доставку считает сервер,
 * клиент её на момент подтверждения не знает, сверка с ней была невыполнима по построению.
 *
 * `execute()`/`runCheckout()` ≤40 строк (C1) — декомпозированы на приватные шаги ниже.
 */
import { Inject, Injectable } from '@nestjs/common'
import { DomainError, NoOrderableItemsError, type BillingStrategy } from '@dorutj/contracts'
import { AppConfigService } from '@/config/app-config.service.js'
import { CLOCK, ID_GENERATOR, type Clock, type IdGenerator } from '@/shared-kernel/index.js'
import {
  ORDER_NUMBER_GENERATOR,
  type OrderNumberGeneratorPort,
} from '@/shared-kernel/application/ports/order-number-generator.port.js'
import type { PharmacyGroup } from '@/modules/orders/application/cart/split-cart-by-pharmacy.use-case.js'
import {
  CATALOG_FACADE_PORT,
  type CatalogFacadePort,
  type MedicineOrderSnapshot,
} from '@/modules/orders/application/ports/catalog-facade.port.js'
import {
  INVENTORY_FACADE_PORT,
  type InventoryFacadePort,
  type ReservedStockLine,
} from '@/modules/orders/application/ports/inventory-facade.port.js'
import {
  PAYMENT_INVOICE_PORT,
  type PaymentInvoicePort,
} from '@/modules/orders/application/ports/payment-invoice.port.js'
import {
  TENANCY_FACADE_PORT,
  type CommissionCategory,
  type TenancyFacadePort,
} from '@/modules/orders/application/ports/tenancy-facade.port.js'
import {
  ORDER_REPOSITORY_PORT,
  type OrderRepositoryPort,
  type OrderUnitOfWorkTx,
} from '@/modules/orders/application/ports/order-repository.port.js'
import {
  ORDERS_UNIT_OF_WORK,
  type OrdersUnitOfWorkPort,
} from '@/modules/orders/application/ports/unit-of-work.port.js'
import {
  ORDERS_OUTBOX,
  type OrdersOutboxPort,
} from '@/modules/orders/application/ports/orders-outbox.port.js'
import {
  IDEMPOTENCY_ATTEMPT_ADAPTER,
  type IdempotencyAttemptAdapter,
} from '@/modules/orders/application/ports/idempotency-attempt.port.js'
import { RecordOrdersPlacedService } from './record-orders-placed.service.js'
import { BuildCheckoutGroupsService } from './build-checkout-groups.service.js'
import { PrepareCheckoutService } from './prepare-checkout.service.js'
import { ClearOrderedCartItemsService } from './clear-ordered-cart-items.service.js'
import type { OrderCreateCommand } from '@/modules/orders/domain/order-create-command.js'
import { Order } from '@/modules/orders/domain/order.entity.js'
import { CalculateOrderCostService } from './calculate-order-cost.service.js'
import { ResolveBillingStrategyService } from './resolve-billing-strategy.service.js'
import { ResolveDeliveryAddressService } from './resolve-delivery-address.service.js'
import { PaymentMethodEnabledPolicyService } from '@/modules/orders/application/policies/payment-method-enabled-policy.service.js'
import { PaymentMethodNotEnabledError } from './errors/payment-method-not-enabled.error.js'
import { DetectPriceDriftService } from './detect-price-drift.service.js'
import type { CheckoutCommand } from './dto/checkout-command.dto.js'
import type { CheckoutOrderResultDto, CheckoutResultDto } from './dto/checkout-result.dto.js'
import {
  assertOrderConfirmationInvariant,
  buildCostInputItems,
  buildInvoiceDescription,
  buildItemCommands,
  buildOrderCreateCommand,
  collectFailedGroups,
  extractCreatedOrders,
  resolveCommissionRatesByCategory,
  toDushanbeYYMMDD,
  withTimeout,
  type GroupOutcome,
  type ResolvedAddress,
} from './checkout.util.js'

/** Объект-параметр `processGroup` (C5, `max-params` ≤3) — весь контекст ОДНОЙ группы. */
interface ProcessGroupInput {
  readonly group: PharmacyGroup
  readonly cmd: CheckoutCommand
  readonly address: ResolvedAddress
  readonly billingStrategy: BillingStrategy
  readonly codLimitDiram: bigint
}

/** Объект-параметр `createAndSaveOrder` (C5, `max-params` ≤3) — весь контекст ОДНОЙ группы + результат резерва. */
interface CreateOrderInput extends ProcessGroupInput {
  readonly snapshots: ReadonlyMap<string, MedicineOrderSnapshot>
  readonly reservedLines: readonly ReservedStockLine[]
  readonly tx: OrderUnitOfWorkTx
}

@Injectable()
export class CheckoutUseCase {
  // 22 зависимости (DTJ-231 добавил DetectPriceDriftService) — центральный оркестратор эпика,
  // собирающий воедино ВСЕ порты DTJ-220 +
  // все application-сервисы DTJ-228/229/230 + идемпотентность + UoW + outbox (см. JSDoc
  // файла). Тот же приём, что `GetCartUseCase`/`AddCartItemUseCase` (explicit @Inject на
  // каждом параметре сохраняет граф зависимостей видимым в providers[] модуля, а не скрывает
  // его за анонимной фабрикой), только с бОльшим числом портов — это и есть единственное
  // место, где ВСЕ они сходятся.
  // eslint-disable-next-line max-params -- см. комментарий выше, C5 недостижим без сокрытия графа зависимостей за фабрикой
  constructor(
    @Inject(CATALOG_FACADE_PORT) private readonly catalogFacade: CatalogFacadePort,
    @Inject(INVENTORY_FACADE_PORT) private readonly inventoryFacade: InventoryFacadePort,
    @Inject(PAYMENT_INVOICE_PORT) private readonly paymentInvoice: PaymentInvoicePort,
    @Inject(TENANCY_FACADE_PORT) private readonly tenancyFacade: TenancyFacadePort,
    @Inject(ORDER_REPOSITORY_PORT) private readonly orderRepository: OrderRepositoryPort,
    @Inject(ORDERS_UNIT_OF_WORK) private readonly unitOfWork: OrdersUnitOfWorkPort,
    @Inject(ORDERS_OUTBOX) private readonly ordersOutbox: OrdersOutboxPort,
    @Inject(ORDER_NUMBER_GENERATOR) private readonly orderNumberGenerator: OrderNumberGeneratorPort,
    @Inject(IDEMPOTENCY_ATTEMPT_ADAPTER) private readonly idempotency: IdempotencyAttemptAdapter,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ID_GENERATOR) private readonly idGenerator: IdGenerator,
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(CalculateOrderCostService) private readonly calculateOrderCost: CalculateOrderCostService,
    @Inject(ResolveBillingStrategyService)
    private readonly resolveBillingStrategy: ResolveBillingStrategyService,
    @Inject(ResolveDeliveryAddressService)
    private readonly resolveDeliveryAddress: ResolveDeliveryAddressService,
    @Inject(PaymentMethodEnabledPolicyService)
    private readonly paymentMethodEnabledPolicy: PaymentMethodEnabledPolicyService,
    // DTJ-231 (SRS-ORD-023), поправка CTO волна 6 — сверка ПО ГРУППЕ (`expectedTotalDiramByPharmacy`)
    // с суммой ПОЗИЦИЙ, ПОСЛЕ `CalculateOrderCostService`, ДО `Order.create()` (см. вызов в
    // `createAndSaveOrder`).
    @Inject(DetectPriceDriftService) private readonly detectPriceDrift: DetectPriceDriftService,
    // DTJ-380 (SRS-ADM-068/069) — гостевая правка, см. вызов в `runCheckout` ниже.
    @Inject(RecordOrdersPlacedService) private readonly recordOrdersPlaced: RecordOrdersPlacedService,
    @Inject(ClearOrderedCartItemsService)
    private readonly clearOrderedCartItems: ClearOrderedCartItemsService,
    @Inject(PrepareCheckoutService) private readonly prepareCheckout: PrepareCheckoutService,
    @Inject(BuildCheckoutGroupsService) private readonly buildCheckoutGroups: BuildCheckoutGroupsService,
  ) {}

  async execute(cmd: CheckoutCommand): Promise<CheckoutResultDto> {
    const cached = await this.idempotency.findCompleted(cmd.customerId, cmd.checkoutAttemptId, cmd)
    if (cached !== null) {
      return cached
    }
    const attemptId = await this.idempotency.begin(cmd.customerId, cmd.checkoutAttemptId, cmd)
    try {
      const result = await this.runCheckout(cmd)
      await this.idempotency.complete(attemptId, result)
      return result
    } catch (error) {
      await this.idempotency.release(attemptId)
      throw error
    }
  }

  private async runCheckout(cmd: CheckoutCommand): Promise<CheckoutResultDto> {
    await this.assertPaymentMethodEnabled(cmd)
    const address = await this.resolveDeliveryAddress.resolve(cmd)
    const billingStrategy = this.resolveBillingStrategy.resolve(cmd.tenantId, cmd.paymentMethod)
    const codLimitDiram = await this.tenancyFacade.getCodLimitDiram(cmd.tenantId)
    // Бренд для описания счёта — до любой транзакции группы (запрос через общий пул во время чужих tx = self-deadlock).
    const brandName = await this.tenancyFacade.getBrandName(cmd.tenantId)
    const { orderableItems, excludedItems, snapshots } = await this.prepareCheckout.prepare(cmd)
    const groups = await this.buildCheckoutGroups.build(orderableItems, snapshots)
    // SRS-ORD-016 — «ни одной группы для оформления»: проверяется на GROUPS (нечего было даже
    // ПОПРОБОВАТЬ оформить — вся корзина исключена приостановкой/Rx ДО сплита по аптекам), а не
    // на итоговом `orders.length` (DTJ-231, foundIssue). Прежняя проверка `orders.length === 0`
    // ложно ловила и сценарий «группы БЫЛИ, но каждая провалилась своей доменной ошибкой»
    // (например, `PriceOrStockChangedError`/`InsufficientStockError` на ВСЕ группы разом) —
    // тогда правильный ответ композитный `200` с пустым `orders`/непустым `failedGroups`
    // (SRS-ORD-019, DTJ-233 AC4), а не `422 NO_ORDERABLE_ITEMS`, скрывающий failedGroups целиком.
    if (groups.length === 0) {
      throw new NoOrderableItemsError({
        checkoutAttemptId: cmd.checkoutAttemptId,
        excludedItemsCount: excludedItems.length,
        failedGroupsCount: 0,
      })
    }
    const outcomes = await Promise.all(
      groups.map((group) => this.processGroup({ group, cmd, address, billingStrategy, codLimitDiram })),
    )
    // DTJ-380 — ПОСЛЕ этой точки транзакция КАЖДОЙ группы (`unitOfWork.run` внутри `processGroup`)
    // уже завершена (закоммичена или откатилась) — заказ оформлен независимо от исхода аналитики.
    const createdOrders = extractCreatedOrders(outcomes)
    await this.recordOrdersPlaced.recordAll(createdOrders, {
      tenantId: cmd.tenantId,
      sessionId: cmd.sessionId,
    })
    await this.clearOrderedCartItems.clear(createdOrders, orderableItems, cmd)
    const orders = await this.finalizeCreatedOrders(outcomes, cmd, brandName)
    return { orders, failedGroups: collectFailedGroups(outcomes), meta: { excludedItems } }
  }

  /** DTJ-229 — структурная/config-проверка, не зависит от корзины: РАНЬШЕ загрузки cart_items. */
  private async assertPaymentMethodEnabled(cmd: CheckoutCommand): Promise<void> {
    const enabled = await this.paymentMethodEnabledPolicy.isEnabled(cmd.paymentMethod, cmd.tenantId)
    if (!enabled) {
      throw new PaymentMethodNotEnabledError({ paymentMethod: cmd.paymentMethod, tenantId: cmd.tenantId })
    }
  }

  /**
   * СВОЯ транзакция НА ГРУППУ (SRS-ORD-019, DoD тикета) — провал одной аптеки не откатывает
   * уже закоммиченную другую. `reserveStock`/`Order.create()`/`save()` — на переданном `tx`.
   * Доменная ошибка внутри транзакции брошена намеренно (не `Result`) — откатывает ЭТУ
   * транзакцию целиком (резерв остатка включительно), ловится СНАРУЖИ `unitOfWork.run`.
   *
   * **Дефект (найден при сдаче DTJ-231/233, self-deadlock пула соединений, исправлено
   * здесь).** `getMedicineSnapshot` — ПЕРЕД `unitOfWork.run`, НЕ внутри него. Причина:
   * `unitOfWork.run` держит ОДНО соединение пула на всю транзакцию группы;
   * `CatalogFacadeAdapter.getMedicineSnapshot` ходит через СВОЙ `@Inject(DRIZZLE_DB)` (порт
   * `getMedicineSnapshot(medicineIds)` не принимает `tx` — межмодульный фасад `catalog`,
   * втягивать его в транзакцию `orders` неверно архитектурно) — вызов ВНУТРИ `tx` просил бы у
   * ТОГО ЖЕ пула ВТОРОЕ соединение, не отдавая первое. `groups.map(...)` в `runCheckout`
   * обрабатывает группы конкурентно — при конкурентности ≥ `DEFAULT_POOL_MAX`
   * (`infrastructure/database/drizzle.provider.ts`) каждая группа держит своё единственное
   * соединение под `tx` и одновременно просит второе — пул исчерпан навсегда (не «медленно»),
   * воспроизведено `test/integration/orders/checkout-race-conditions.integration.spec.ts`
   * (нагрузочный тест, 50 групп/пул 10) через `pg_stat_activity`: все соединения пула
   * `idle in transaction`/`query='begin'`/`wait_event=ClientRead`, `pg_locks` пуст — то есть
   * это НЕ конкуренция за блокировку строки. Снимок каталога здесь — чтение справочных
   * данных (Rx/`controlCategory` метаданные для `buildItemCommands`/`buildCostInputItems`),
   * НЕ принадлежит транзакционной границе заказа: authoritative-цена позиции всё равно берётся
   * из `reserveResult.value` (`InventoryFacadePort.reserveStock`, race-free лот) ниже, не
   * отсюда (см. JSDoc `buildItemCommands`). Вынос ДО `tx` не меняет свежесть данных
   * (запрашивается непосредственно перед открытием транзакции той же группы, как и раньше).
   * Тот же дефект повторно (DTJ-358) — `resolveCommissionRatesByCategory` ниже вынесена сюда же по той же причине.
   */
  private async processGroup(input: ProcessGroupInput): Promise<GroupOutcome> {
    const { group } = input
    try {
      const snapshots = await this.catalogFacade.getMedicineSnapshot(
        group.items.map((item) => item.medicineId),
      )
      const commissionRatesByCategory = await resolveCommissionRatesByCategory({
        tenancyFacade: this.tenancyFacade,
        tenantId: input.cmd.tenantId,
        group,
        snapshots,
      })
      return await this.unitOfWork.run<GroupOutcome>(async (tx) => {
        const reserveResult = await this.inventoryFacade.reserveStock(
          group.pharmacyId,
          group.items.map((item) => ({ medicineId: item.medicineId, quantity: item.quantity })),
          tx,
        )
        if (!reserveResult.ok) {
          return {
            kind: 'failed',
            pharmacyId: group.pharmacyId,
            reason: reserveResult.error.code,
            details: { medicineId: reserveResult.error.medicineId },
          }
        }
        const order = await this.createAndSaveOrder(
          { ...input, snapshots, reservedLines: reserveResult.value, tx },
          commissionRatesByCategory,
        )
        return { kind: 'created', order }
      })
    } catch (error) {
      if (error instanceof DomainError) {
        return { kind: 'failed', pharmacyId: group.pharmacyId, reason: error.code, details: error.details }
      }
      throw error
    }
  }

  /** Расчёт стоимости группы + проверка дрейфа цены + команды позиций; ДО `Order.create()`. */
  private async priceGroup(
    input: CreateOrderInput,
    commissionRatesByCategory: ReadonlyMap<CommissionCategory, number>,
  ) {
    const { group, cmd, address, snapshots, reservedLines } = input
    const cost = await this.calculateOrderCost.calculate({
      tenantId: cmd.tenantId,
      // TODO: `OnboardingFacadePort` не резолвит принадлежность аптеки к сети/её координаты
      // (foundIssue DTJ-228, см. `CalculateOrderCostInput` JSDoc) — оба `null` структурно, не
      // временная заглушка этой правки.
      chainId: null,
      items: buildCostInputItems(group, reservedLines, snapshots),
      pharmacyGeoPoint: null,
      deliveryGeoPoint: address.geoPoint,
      commissionRatesByCategory,
    })
    // DTJ-231 (SRS-ORD-023), поправка CTO волна 6 — ПОСЛЕ расчёта актуальной суммы, ДО
    // Order.create(): ожидание резолвится ключом `group.pharmacyId` (ПО ГРУППАМ, не одно число
    // на весь запрос) и сравнивается с `cost.itemsTotalDiram` (позиции БЕЗ доставки — доставку
    // клиент на момент подтверждения не знает, см. JSDoc `DetectPriceDriftService`). Расхождение
    // откатывает ТОЛЬКО эту группу (PriceOrStockChangedError — DomainError, ловится catch-веткой
    // processGroup, см. её JSDoc), реверсируя уже выполненный reserveStock этой же группы.
    const expectedItemsTotalDiram = cmd.expectedTotalDiramByPharmacy[group.pharmacyId] ?? null
    this.detectPriceDrift.check(expectedItemsTotalDiram, cost.itemsTotalDiram)
    const commissionByMedicine = new Map(cost.items.map((line) => [line.medicineId, line.commissionBps]))
    const items = buildItemCommands({
      group,
      snapshots,
      reservedLines,
      idGenerator: this.idGenerator,
      commissionByMedicine,
    })
    return { cost, items }
  }

  private async createAndSaveOrder(
    input: CreateOrderInput,
    commissionRatesByCategory: ReadonlyMap<CommissionCategory, number>,
  ): Promise<Order> {
    const { group, cmd, address, billingStrategy, codLimitDiram, tx } = input
    const now = this.clock.now()
    const { cost, items } = await this.priceGroup(input, commissionRatesByCategory)
    const orderNumber = await this.orderNumberGenerator.generate(toDushanbeYYMMDD(now))
    const createCmd: OrderCreateCommand = buildOrderCreateCommand({
      cmd,
      group,
      address,
      items,
      cost,
      billingStrategy,
      orderNumber,
      codLimitDiram,
      idGenerator: this.idGenerator,
      now,
    })
    const orderResult = Order.create(createCmd)
    if (!orderResult.ok) {
      throw orderResult.error
    }
    assertOrderConfirmationInvariant(orderResult.value) // D-25/D-EP09-35 (DTJ-230) — программная ошибка, не доменная
    await this.orderRepository.save(orderResult.value, tx)
    // SRS-DOM-151/D-EP09-27 (решение CTO) — outbox-запись В ТОЙ ЖЕ транзакции группы, что
    // save(): OrderConfirmedEvent (D-25, cash_courier) — единственное событие, реально
    // возможное на этом шаге (остальные методы-намерения Order — не часть checkout).
    await this.ordersOutbox.appendAll(cmd.tenantId, orderResult.value.pullDomainEvents(), tx)
    return orderResult.value
  }

  /** ПОСЛЕ commit (D-EP09-17) — non-cash → `createInvoice`, ошибка/таймаут → `paymentPending: true`, заказ не трогается. */
  private async finalizeCreatedOrders(
    outcomes: readonly GroupOutcome[],
    cmd: CheckoutCommand,
    brandName: string,
  ): Promise<CheckoutOrderResultDto[]> {
    return Promise.all(
      extractCreatedOrders(outcomes).map((order) => this.finalizeOneOrder(order, cmd, brandName)),
    )
  }

  private async finalizeOneOrder(
    order: Order,
    cmd: CheckoutCommand,
    brandName: string,
  ): Promise<CheckoutOrderResultDto> {
    const invoiceSucceeded =
      order.paymentMethod === 'cash_courier' || (await this.tryCreateInvoice(order, cmd, brandName))
    return {
      orderId: order.id,
      orderNumber: order.orderNumber.value,
      pharmacyId: order.pharmacyId,
      status: order.status,
      totalAmountDiram: Number(order.totalAmount.diram),
      paymentPending: !invoiceSucceeded,
    }
  }

  /** D-25 — вызывается ТОЛЬКО для non-cash (проверено вызывающим `finalizeOneOrder`). */
  private async tryCreateInvoice(order: Order, cmd: CheckoutCommand, brandName: string): Promise<boolean> {
    try {
      const { ok } = await withTimeout(
        this.paymentInvoice.createInvoice({
          orderId: order.id,
          amountDiram: order.totalAmount.diram,
          currency: 'TJS',
          idempotencyKey: `${cmd.checkoutAttemptId}:${order.pharmacyId}`,
          description: buildInvoiceDescription(brandName, order.orderNumber.value),
          customerPhone: cmd.customerPhone,
        }),
        this.config.paymentProviderTimeoutMs,
      )
      return ok
    } catch {
      return false
    }
  }
}
