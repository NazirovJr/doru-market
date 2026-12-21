/**
 * Порт `BankWebhookVerifierRegistryPort` (EP-10, DTJ-242, SRS-PAY-019, `21-module-orders-
 * payments-escrow.md` §5.2 п.1) — резолвит `BankWebhookVerifierPort` по заголовку
 * `X-Payment-Provider` для `HandlePaymentWebhookUseCase`.
 *
 * Заголовок присылает клиент, поэтому он НЕ выбирает провайдера, а только сверяется с
 * `PAYMENT_DRIVER` (SRS-PAY-009, один банк на инсталляцию). Раньше отвечал любой из трёх
 * верификаторов, и при боевом банке подписью мок-банка можно было «оплатить» заказ (аудит, H4).
 */
import type { BankWebhookVerifierPort } from './bank-webhook-verifier.port.js'

export const BANK_WEBHOOK_VERIFIER_REGISTRY = Symbol.for('@dorutj/payments/bank-webhook-verifier-registry')

export interface BankWebhookVerifierRegistryPort {
  /** `null` — `providerName` неизвестен ИЛИ это не активный `PAYMENT_DRIVER` (SRS-PAY-019: `400 WEBHOOK_PROVIDER_UNKNOWN`). */
  resolve(providerName: string): BankWebhookVerifierPort | null
}
