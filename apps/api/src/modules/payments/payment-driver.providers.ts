/**
 * Провайдеры `PaymentsModule`, зависящие от `PAYMENT_DRIVER` (SRS-PAY-009, один банк на
 * инсталляцию): адаптеры трёх банков, верификаторы их вебхуков и выбор активного. Вынесены из
 * `payments.module.ts`: он упёрся в предел 300 строк (`max-lines`).
 */
import { Inject, Injectable, type Provider } from '@nestjs/common'
import { AppConfigService } from '@/config/app-config.service.js'
import {
  MOCK_BANK_AUTO_PAY_QUEUE_PROVIDER,
  MockBankProvider,
} from './infrastructure/adapters/mock-bank.provider.js'
import { MockBankWebhookVerifierAdapter } from './infrastructure/adapters/mock-bank-webhook-verifier.adapter.js'
import { AlifMobiProvider } from './infrastructure/adapters/alif-mobi.provider.js'
import { DcNextProvider } from './infrastructure/adapters/dc-next.provider.js'
import { AlifMobiWebhookVerifierAdapter } from './infrastructure/adapters/alif-mobi-webhook-verifier.adapter.js'
import { DcNextWebhookVerifierAdapter } from './infrastructure/adapters/dc-next-webhook-verifier.adapter.js'
import { PAYMENT_PROVIDER_TOKEN, type PaymentProvider } from './application/ports/payment-provider.port.js'
import {
  BANK_WEBHOOK_VERIFIER_PORT,
  type BankWebhookVerifierPort,
} from './application/ports/bank-webhook-verifier.port.js'
import {
  BANK_WEBHOOK_VERIFIER_REGISTRY,
  type BankWebhookVerifierRegistryPort,
} from './application/ports/bank-webhook-verifier-registry.port.js'

type PaymentDriver = 'mock_bank' | 'alif_mobi' | 'dc_next'

/**
 * DTJ-239 (SRS-PAY-009) — переключатель адаптера НА УРОВНЕ DI, не влияет на `application`/
 * `domain` код (Provider Pattern, Charter §3.3). **Не путать со включением реальной оплаты для
 * пользователя** — см. JSDoc `payments.module.ts` «ВАЖНО, прочитать перед тем как менять PAYMENT_DRIVER в
 * проде»: этот резолвер лишь выбирает КЛАСС адаптера, реальный приём платежа блокируется
 * `tenant_settings.enabledPaymentMethods`, не этой функцией.
 */
function resolvePaymentDriverAdapter<T>(
  driver: PaymentDriver,
  adapters: Readonly<Record<PaymentDriver, T>>,
): T {
  return adapters[driver]
}

/**
 * Агрегирует три конкретных `PaymentProvider`-адаптера в ОДИН инжектируемый параметр —
 * иначе `useFactory` ниже нёс бы 4 параметра (3 адаптера + `AppConfigService`), нарушая
 * `max-params` ≤3 (C5). Чисто механическая обвязка DI, без логики.
 */
@Injectable()
class PaymentProviderRegistry {
  public constructor(
    @Inject(MockBankProvider) public readonly mockBank: MockBankProvider,
    @Inject(AlifMobiProvider) public readonly alifMobi: AlifMobiProvider,
    @Inject(DcNextProvider) public readonly dcNext: DcNextProvider,
  ) {}
}

/** Симметрично `PaymentProviderRegistry`, для `BankWebhookVerifierPort`-адаптеров. */
@Injectable()
class BankWebhookVerifierRegistry {
  public constructor(
    @Inject(MockBankWebhookVerifierAdapter) public readonly mockBank: MockBankWebhookVerifierAdapter,
    @Inject(AlifMobiWebhookVerifierAdapter) public readonly alifMobi: AlifMobiWebhookVerifierAdapter,
    @Inject(DcNextWebhookVerifierAdapter) public readonly dcNext: DcNextWebhookVerifierAdapter,
  ) {}
}

export const PAYMENT_DRIVER_PROVIDERS: Provider[] = [
  MOCK_BANK_AUTO_PAY_QUEUE_PROVIDER,
  MockBankProvider,
  MockBankWebhookVerifierAdapter,
  AlifMobiProvider,
  DcNextProvider,
  AlifMobiWebhookVerifierAdapter,
  DcNextWebhookVerifierAdapter,
  PaymentProviderRegistry,
  BankWebhookVerifierRegistry,
  {
    provide: PAYMENT_PROVIDER_TOKEN,
    useFactory: (registry: PaymentProviderRegistry, config: AppConfigService): PaymentProvider =>
      resolvePaymentDriverAdapter<PaymentProvider>(config.paymentDriver, {
        mock_bank: registry.mockBank,
        alif_mobi: registry.alifMobi,
        dc_next: registry.dcNext,
      }),
    inject: [PaymentProviderRegistry, AppConfigService],
  },
  {
    provide: BANK_WEBHOOK_VERIFIER_PORT,
    useFactory: (registry: BankWebhookVerifierRegistry, config: AppConfigService): BankWebhookVerifierPort =>
      resolvePaymentDriverAdapter<BankWebhookVerifierPort>(config.paymentDriver, {
        mock_bank: registry.mockBank,
        alif_mobi: registry.alifMobi,
        dc_next: registry.dcNext,
      }),
    inject: [BankWebhookVerifierRegistry, AppConfigService],
  },
  {
    provide: BANK_WEBHOOK_VERIFIER_REGISTRY,
    // Входящий вебхук принимаем только от активного PAYMENT_DRIVER, см. JSDoc `bank-webhook-verifier-registry.port.ts`.
    useFactory: (
      activeVerifier: BankWebhookVerifierPort,
      config: AppConfigService,
    ): BankWebhookVerifierRegistryPort => ({
      resolve: (providerName: string) => (providerName === config.paymentDriver ? activeVerifier : null),
    }),
    inject: [BANK_WEBHOOK_VERIFIER_PORT, AppConfigService],
  },
]
