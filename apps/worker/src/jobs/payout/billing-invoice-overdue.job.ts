/**
 * `BillingInvoiceOverdueJob` (SRS-DOM-161, SRS-PAY-037..039, TC-PAY-013) — сеть, не оплатившая B2B-инвойс за
 * `cash_courier`-комиссию дольше grace period, теряет право принимать новые заказы. Уже оформленные заказы клиентов
 * не прерываются, джоба `orders` не трогает.
 *
 * Джоба сканирует `platform_billing_invoices` своим `pg.Pool` (`BillingInvoiceOverduePort`), а приостановку
 * `pharmacy_chains` делегирует HTTP-мостом в `apps/api` (`requestSuspendChainForUnpaidInvoice`): `apps/worker` не
 * зависит от `@dorutj/api`. Блокировку при чекауте читает `OnboardingFacade.isPharmacyActive` (та же ветка, что у
 * регуляторной приостановки, REQ-ONBOARD-13).
 *
 * Порядок: сначала HTTP suspend, потом локальный `issued → overdue`. При сбое HTTP инвойс остаётся `issued` и будет
 * найден следующим тиком; после успеха скан `WHERE status='issued'` его больше не видит, повторных вызовов нет.
 * `Promise.allSettled`: ошибка одной сети не прерывает остальные в тике.
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { BILLING_INVOICE_OVERDUE_GRACE_PERIOD_DAYS, SUSPEND_CHAIN_CLIENT_DEPS } from './billing-invoice-overdue.constants.js'
import { requestSuspendChainForUnpaidInvoice, type SuspendChainClientDeps } from './suspend-chain.client.js'

/** DI-токен порта (тот же приём, что `CASH_COMMISSION_AGGREGATION_PORT`/`UNPAID_ORDER_SCANNER` — живёт при своём job-файле, не в `constants.ts`). */
export const BILLING_INVOICE_OVERDUE_PORT = Symbol.for('@dorutj/worker/billing-invoice-overdue-port')

export interface OverdueUnpaidInvoice {
  readonly invoiceId: string
  readonly chainId: string
}

export interface BillingInvoiceOverduePort {
  /** `status='issued' AND due_at IS NOT NULL AND due_at + gracePeriodDays дней < now` (АС1 тикета). */
  findOverdueUnpaidInvoices(now: Date, gracePeriodDays: number): Promise<readonly OverdueUnpaidInvoice[]>
  /** `issued → overdue`. Given инвойс уже НЕ `issued` (повторный вызов/гонка) → no-op, не бросает (см. JSDoc джобы). */
  markOverdue(invoiceId: string): Promise<void>
}

export interface BillingInvoiceOverdueResult {
  readonly scanned: number
  readonly suspended: number
  readonly failed: number
}

type InvoiceOutcome = 'suspended'

@Injectable()
export class BillingInvoiceOverdueJob {
  private readonly logger = new Logger(BillingInvoiceOverdueJob.name)

  // 3 параметра (порт + ENV-скаляр + deps-объект) — в пределах `max-params` ≤3 (C5), тот же
  // приём, что `UnpaidOrderTimeoutJob` (порт + 2 ENV-скаляра); здесь `apiInternalUrl`/
  // `internalApiKey` уже объединены в `SuspendChainClientDeps` (`suspend-chain.client.ts`),
  // иначе было бы 4 параметра.
  constructor(
    @Inject(BILLING_INVOICE_OVERDUE_PORT) private readonly port: BillingInvoiceOverduePort,
    @Inject(BILLING_INVOICE_OVERDUE_GRACE_PERIOD_DAYS) private readonly gracePeriodDays: number,
    @Inject(SUSPEND_CHAIN_CLIENT_DEPS) private readonly deps: SuspendChainClientDeps,
  ) {}

  /** Один тик: сканирует просроченные неоплаченные инвойсы, приостанавливает каждую сеть через HTTP-мост, ничего не пропускает молча. */
  async runOnce(now: Date = new Date()): Promise<BillingInvoiceOverdueResult> {
    const overdue = await this.port.findOverdueUnpaidInvoices(now, this.gracePeriodDays)
    const settled = await Promise.allSettled(overdue.map((invoice) => this.processOne(invoice)))
    this.logSettledErrors(settled, overdue)
    const result = this.summarize(overdue.length, settled)
    this.logger.log(
      `billing-invoice-overdue: тик выполнен — просканировано ${String(result.scanned)}, ` +
        `приостановлено ${String(result.suspended)}, ошибок ${String(result.failed)}`,
    )
    return result
  }

  /** Suspend HTTP СНАЧАЛА, markOverdue локально ПОСЛЕ (см. JSDoc файла про порядок и идемпотентность). */
  private async processOne(invoice: OverdueUnpaidInvoice): Promise<InvoiceOutcome> {
    await requestSuspendChainForUnpaidInvoice(this.deps, invoice.chainId)
    await this.port.markOverdue(invoice.invoiceId)
    return 'suspended'
  }

  private summarize(scanned: number, settled: readonly PromiseSettledResult<InvoiceOutcome>[]): BillingInvoiceOverdueResult {
    const suspended = settled.filter((r) => r.status === 'fulfilled').length
    const failed = settled.filter((r) => r.status === 'rejected').length
    return { scanned, suspended, failed }
  }

  private logSettledErrors(settled: readonly PromiseSettledResult<InvoiceOutcome>[], invoices: readonly OverdueUnpaidInvoice[]): void {
    const errors = settled.flatMap((result, idx) => {
      if (result.status !== 'rejected') return []
      const invoiceId = invoices[idx]?.invoiceId ?? '?'
      return [`${invoiceId}: ${String(result.reason)}`]
    })
    if (errors.length > 0) {
      this.logger.error(`billing-invoice-overdue: ${String(errors.length)} ошибок обработки — ${errors.join('; ')}`)
    }
  }
}
