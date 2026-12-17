/**
 * Контракты «Мои заказы» покупателя: `GET /orders/mine` и `GET /orders/mine/:id`.
 * Ответы — `interface` (сервер формирует их сам, как `OrderDto` в `orders.ts`); деньги — целые дирамы.
 */
import type { OrderPaymentMethod, OrderStatus } from './orders.js'

/** Строка списка «Мои заказы». */
export interface CustomerOrderListItemDto {
  readonly id: string
  readonly orderNumber: string
  readonly status: OrderStatus
  readonly createdAt: string
  readonly pharmacyName: string | null
  readonly totalAmountDiram: number
  readonly itemsCount: number
}

/** Достигнутая стадия заказа; восстанавливается из временных меток заказа (отдельной истории статусов в БД нет). */
export interface CustomerOrderStatusHistoryEntryDto {
  readonly status: OrderStatus
  readonly at: string
}

export interface CustomerOrderItemDto {
  readonly id: string
  readonly medicineId: string
  readonly medicineName: string
  readonly quantity: number
  readonly unitPriceDiram: number
  readonly totalPriceDiram: number
}

export interface CustomerOrderPharmacyDto {
  readonly id: string
  readonly name: string
  readonly address: string
  readonly phone: string
}

/** Что покупатель может сделать с заказом прямо сейчас (правила домена, а не клиентская эвристика). */
export interface CustomerOrderActionsDto {
  readonly canCancel: boolean
  readonly canRequestReturn: boolean
}

export interface CustomerOrderDetailDto {
  readonly id: string
  readonly orderNumber: string
  readonly status: OrderStatus
  readonly createdAt: string
  readonly paymentMethod: OrderPaymentMethod
  readonly itemsTotalDiram: number
  readonly deliveryFeeDiram: number
  readonly totalAmountDiram: number
  readonly deliveryAddress: string
  readonly cancelReason: string | null
  readonly pharmacy: CustomerOrderPharmacyDto | null
  readonly items: readonly CustomerOrderItemDto[]
  readonly statusHistory: readonly CustomerOrderStatusHistoryEntryDto[]
  readonly actions: CustomerOrderActionsDto
}
