/**
 * `DrizzleCustomerOrdersReadRepository` — read-модель «Мои заказы» покупателя. Каждый запрос
 * фильтрует по `tenant_id` и `customer_id` (SRS-API-043/046), мягко удалённые заказы не отдаются.
 * Суммы хранятся как `NUMERIC(10,2)` TJS — наружу уходят целыми дирамами (`Money.fromDbDecimalTjs`).
 */
import { Inject, Injectable } from '@nestjs/common'
import { and, asc, desc, eq, isNull, lt, or, sql } from 'drizzle-orm'
import { type DrizzleDb, DRIZZLE_DB } from '@/infrastructure/database/drizzle.provider.js'
import { Money } from '@/shared-kernel/domain/value-objects/money.vo.js'
import { orders, orderItems } from '@/db/schema/orders.js'
import { pharmacies } from '@/db/schema/pharmacies.js'
import { medicines } from '@/db/schema/medicines.js'
import { orderReturns } from '@/db/schema/returns.js'
import { tenantSettings } from '@/db/schema/tenants.js'
import {
  CUSTOMER_ORDERS_READ_REPOSITORY,
  type CustomerOrderDetailRow,
  type CustomerOrderItemRow,
  type CustomerOrderListQuery,
  type CustomerOrderListRow,
  type CustomerOrderReturnContext,
  type CustomerOrdersReadPort,
} from '@/modules/orders/application/ports/customer-orders-read.port.js'

/** Терминальный статус возврата — все остальные считаются активными (как `findActiveByOrderId` модуля returns). */
const RETURN_TERMINAL_STATUS = 'return_confirmed'
const DEFAULT_DISPUTE_WINDOW_HOURS = 24

function toDiram(tjs: string): number {
  return Number(Money.fromDbDecimalTjs(tjs).diram)
}

@Injectable()
export class DrizzleCustomerOrdersReadRepository implements CustomerOrdersReadPort {
  constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}

  async list(query: CustomerOrderListQuery): Promise<readonly CustomerOrderListRow[]> {
    const { after } = query
    const rows = await this.db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
        createdAt: orders.createdAt,
        pharmacyName: pharmacies.name,
        totalAmountTjs: orders.totalAmountTjs,
        itemsCount: sql<number>`(SELECT count(*)::int FROM ${orderItems} WHERE ${orderItems.orderId} = ${orders.id})`,
      })
      .from(orders)
      .leftJoin(pharmacies, eq(pharmacies.id, orders.pharmacyId))
      .where(
        and(
          eq(orders.tenantId, query.tenantId),
          eq(orders.customerId, query.customerId),
          isNull(orders.deletedAt),
          after === null
            ? undefined
            : or(lt(orders.createdAt, after.createdAt), and(eq(orders.createdAt, after.createdAt), lt(orders.id, after.id))),
        ),
      )
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(query.limit + 1)
    return rows.map((row) => ({
      id: row.id,
      orderNumber: row.orderNumber,
      status: row.status ?? 'pending_payment',
      createdAt: row.createdAt ?? new Date(0),
      pharmacyName: row.pharmacyName,
      totalAmountDiram: toDiram(row.totalAmountTjs),
      itemsCount: row.itemsCount,
    }))
  }

  async findDetail(tenantId: string, customerId: string, orderId: string): Promise<CustomerOrderDetailRow | null> {
    const rows = await this.db
      .select({ order: orders, pharmacy: pharmacies })
      .from(orders)
      .leftJoin(pharmacies, eq(pharmacies.id, orders.pharmacyId))
      .where(and(eq(orders.id, orderId), eq(orders.tenantId, tenantId), eq(orders.customerId, customerId), isNull(orders.deletedAt)))
      .limit(1)
    const row = rows[0]
    if (row === undefined) return null
    const { order, pharmacy } = row
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status ?? 'pending_payment',
      paymentMethod: order.paymentMethod as CustomerOrderDetailRow['paymentMethod'],
      itemsTotalDiram: toDiram(order.itemsTotalTjs),
      deliveryFeeDiram: toDiram(order.deliveryFeeTjs),
      totalAmountDiram: toDiram(order.totalAmountTjs),
      deliveryAddress: order.deliveryAddress,
      cancelReason: order.cancelReason,
      createdAt: order.createdAt ?? new Date(0),
      updatedAt: order.updatedAt ?? order.createdAt ?? new Date(0),
      processingStartedAt: order.processingStartedAt,
      pickedUpAt: order.pickedUpAt,
      deliveredAt: order.deliveredAt,
      pharmacy:
        pharmacy === null ? null : { id: pharmacy.id, name: pharmacy.name, address: pharmacy.addressText, phone: pharmacy.phone },
      items: await this.findItems(orderId),
    }
  }

  async getReturnContext(tenantId: string, orderId: string): Promise<CustomerOrderReturnContext> {
    const settings = await this.db
      .select({ hours: tenantSettings.disputeWindowHours })
      .from(tenantSettings)
      .where(eq(tenantSettings.tenantId, tenantId))
      .limit(1)
    const active = await this.db
      .select({ id: orderReturns.id })
      .from(orderReturns)
      .where(and(eq(orderReturns.orderId, orderId), sql`${orderReturns.status} <> ${RETURN_TERMINAL_STATUS}`))
      .limit(1)
    return { disputeWindowHours: settings[0]?.hours ?? DEFAULT_DISPUTE_WINDOW_HOURS, hasActiveReturn: active.length > 0 }
  }

  private async findItems(orderId: string): Promise<readonly CustomerOrderItemRow[]> {
    const rows = await this.db
      .select({
        id: orderItems.id,
        medicineId: orderItems.medicineId,
        medicineName: medicines.tradeName,
        quantity: orderItems.quantity,
        unitPriceTjs: orderItems.unitPriceTjs,
        totalPriceTjs: orderItems.totalPriceTjs,
      })
      .from(orderItems)
      .innerJoin(medicines, eq(medicines.id, orderItems.medicineId))
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(medicines.tradeName), asc(orderItems.id))
    return rows.map((row) => ({
      id: row.id,
      medicineId: row.medicineId ?? '',
      medicineName: row.medicineName,
      quantity: row.quantity,
      unitPriceDiram: toDiram(row.unitPriceTjs),
      totalPriceDiram: toDiram(row.totalPriceTjs),
    }))
  }
}

export const CUSTOMER_ORDERS_READ_REPOSITORY_PROVIDER = {
  provide: CUSTOMER_ORDERS_READ_REPOSITORY,
  useClass: DrizzleCustomerOrdersReadRepository,
} as const
