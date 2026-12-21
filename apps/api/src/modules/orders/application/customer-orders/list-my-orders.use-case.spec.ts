import { describe, expect, it, vi } from 'vitest'
import { decodeCursor, encodeCursor, InvalidCursorError } from '@dorutj/contracts'
import type { CustomerOrderListRow, CustomerOrdersReadPort } from '@/modules/orders/application/ports/customer-orders-read.port.js'
import { ListMyOrdersUseCase } from './list-my-orders.use-case.js'

function listRow(n: number): CustomerOrderListRow {
  return {
    id: `order-${String(n)}`,
    orderNumber: `DT-${String(n)}`,
    status: 'processing',
    createdAt: new Date(Date.UTC(2026, 2, 10, 12, 0, 0) - n * 1000),
    pharmacyName: 'Аптека',
    totalAmountDiram: 12_550,
    itemsCount: 2,
  }
}

function setup(rows: readonly CustomerOrderListRow[]) {
  const list = vi.fn<CustomerOrdersReadPort['list']>().mockResolvedValue(rows)
  const repository: CustomerOrdersReadPort = { list, findDetail: vi.fn(), getReturnContext: vi.fn() }
  return { useCase: new ListMyOrdersUseCase(repository), list }
}

describe('ListMyOrdersUseCase', () => {
  it('передаёт tenantId и customerId в репозиторий и маппит DTO', async () => {
    const { useCase, list } = setup([listRow(1)])
    const result = await useCase.execute({ tenantId: 't1', customerId: 'c1', limit: 20, cursor: null })
    expect(list).toHaveBeenCalledWith({ tenantId: 't1', customerId: 'c1', limit: 20, after: null })
    expect(result).toEqual({
      items: [
        {
          id: 'order-1',
          orderNumber: 'DT-1',
          status: 'processing',
          createdAt: '2026-03-10T11:59:59.000Z',
          pharmacyName: 'Аптека',
          totalAmountDiram: 12_550,
          itemsCount: 2,
        },
      ],
      hasMore: false,
      nextCursor: null,
    })
  })

  it('лишняя строка → hasMore и курсор на последнюю возвращённую', async () => {
    const { useCase } = setup([listRow(1), listRow(2), listRow(3)])
    const result = await useCase.execute({ tenantId: 't1', customerId: 'c1', limit: 2, cursor: null })
    expect(result.items.map((i) => i.id)).toEqual(['order-1', 'order-2'])
    expect(result.hasMore).toBe(true)
    expect(decodeCursor(result.nextCursor ?? '')).toEqual({ v: '2026-03-10T11:59:58.000Z', id: 'order-2' })
  })

  it('курсор раскодируется в after', async () => {
    const { useCase, list } = setup([])
    const cursor = encodeCursor({ v: '2026-03-10T11:59:58.000Z', id: 'order-2' })
    await useCase.execute({ tenantId: 't1', customerId: 'c1', limit: 5, cursor })
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ after: { createdAt: new Date('2026-03-10T11:59:58.000Z'), id: 'order-2' } }))
  })

  it('битый курсор → InvalidCursorError', async () => {
    const { useCase } = setup([])
    await expect(useCase.execute({ tenantId: 't1', customerId: 'c1', limit: 5, cursor: '%%%' })).rejects.toBeInstanceOf(InvalidCursorError)
    const badDate = encodeCursor({ v: 'not-a-date', id: 'x' })
    await expect(useCase.execute({ tenantId: 't1', customerId: 'c1', limit: 5, cursor: badDate })).rejects.toBeInstanceOf(InvalidCursorError)
  })
})
