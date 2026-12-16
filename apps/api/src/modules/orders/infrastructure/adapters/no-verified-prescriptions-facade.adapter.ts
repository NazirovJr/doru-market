/**
 * `PrescriptionsFacadePort` для R1: модуля `prescriptions` и таблиц рецептов ещё нет, поэтому ни у одного
 * покупателя не может быть верифицированного рецепта — это факт данных, а не заглушка разрешения.
 * Рецептурная позиция попадает в `meta.excludedItems` с причиной `PRESCRIPTION_NOT_VERIFIED`
 * (SRS-ORD-015), остальные позиции корзины оформляются. Сам checkout не падает.
 *
 * Появится модуль `prescriptions` — этот адаптер заменяется реальным в DI-биндинге `orders.module.ts`.
 */
import { Injectable } from '@nestjs/common'
import type { PrescriptionsFacadePort } from '@/modules/orders/application/ports/prescriptions-facade.port.js'

@Injectable()
export class NoVerifiedPrescriptionsFacadeAdapter implements PrescriptionsFacadePort {
  isVerifiedFor(): Promise<boolean> {
    return Promise.resolve(false)
  }
}
