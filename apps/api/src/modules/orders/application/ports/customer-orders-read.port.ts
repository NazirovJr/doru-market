/**
 * Read-порт «Мои заказы» покупателя. Все методы скоупятся по `tenantId` И `customerId`:
 * чужой заказ неотличим от несуществующего (`null`/пустой список), SRS-API-043/046.
 */
import type { OrderPaymentMethod, OrderStatus } from '@dorutj/contracts'

export const CUSTOMER_ORDERS_READ_REPOSITORY = Symbol.for('@dorutj/orders/customer-orders-read-repository')

export interface CustomerOrderListRow {
  readonly id: string
  readonly orderNumber: string
  readonly status: OrderStatus
  readonly createdAt: Date
  readonly pharmacyName: string | null
  readonly totalAmountDiram: number
  readonly itemsCount: number
}

export interface CustomerOrderListQuery {
  readonly tenantId: string
  readonly customerId: string
  /** Выбрать `limit + 1` строк: лишняя — признак `hasMore`. */
  readonly limit: number
  readonly after: { readonly createdAt: Date; readonly id: string } | null
}

export interface CustomerOrderItemRow {
  readonly id: string
  readonly medicineId: string
  readonly medicineName: string
  readonly quantity: number
  readonly unitPriceDiram: number
  readonly totalPriceDiram: number
}

export interface CustomerOrderPharmacyRow {
  readonly id: string
  readonly name: string
  readonly address: string
  readonly phone: string
}

export interface CustomerOrderDetailRow {
  readonly id: string
  readonly orderNumber: string
  readonly status: OrderStatus
  readonly paymentMethod: OrderPaymentMethod
  readonly itemsTotalDiram: number
  readonly deliveryFeeDiram: number
  readonly totalAmountDiram: number
  readonly deliveryAddress: string
  readonly cancelReason: string | null
  readonly createdAt: Date
  readonly updatedAt: Date
  readonly processingStartedAt: Date | null
  readonly pickedUpAt: Date | null
  readonly deliveredAt: Date | null
  readonly pharmacy: CustomerOrderPharmacyRow | null
  readonly items: readonly CustomerOrderItemRow[]
}

/** Данные, от которых зависит «можно ли запросить возврат». */
export interface CustomerOrderReturnContext {
  readonly disputeWindowHours: number
  readonly hasActiveReturn: boolean
}

export interface CustomerOrdersReadPort {
  list(query: CustomerOrderListQuery): Promise<readonly CustomerOrderListRow[]>
  findDetail(tenantId: string, customerId: string, orderId: string): Promise<CustomerOrderDetailRow | null>
  getReturnContext(tenantId: string, orderId: string): Promise<CustomerOrderReturnContext>
}
