/**
 * `PharmacyChainsPublicController` (DTJ-064) — контроллер заявки сети, вход не обязателен.
 * Менять уже созданную заявку может только её владелец (`ApplicationAccessService`).
 *
 * Маршруты:
 * - `POST /api/v1/pharmacy-chains` — `SubmitChainApplicationUseCase`
 * - `POST /api/v1/pharmacy-chains/:id/verify-contact-phone` — `VerifyChainContactPhoneUseCase`
 * - `POST /api/v1/pharmacy-chains/:id/request-contact-phone-otp` — отправка OTP
 *
 * DTJ-066: `POST /:id/submit` добавляется в этот же контроллер.
 */
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common'
import { TenantContext } from '@/common/context/tenant-context.js'
import { ZodValidationPipe } from '@/common/validation/zod-validation.pipe.js'
import {
  ok,
  RequestContactPhoneOtpRequestSchema,
  SubmitChainApplicationRequestSchema,
  SubmitChainForReviewRequestSchema,
  VerifyChainContactPhoneRequestSchema,
  type RequestContactPhoneOtpRequest,
  type SubmitChainApplicationRequest,
  type SubmitChainForReviewRequest,
  type VerifyChainContactPhoneRequest,
} from '@dorutj/contracts'
import {
  SubmitChainApplicationUseCase,
  type SubmitChainApplicationInput,
} from '@/modules/onboarding/application/use-cases/submit-chain-application.use-case.js'
import { VerifyChainContactPhoneUseCase } from '@/modules/onboarding/application/use-cases/verify-chain-contact-phone.use-case.js'
import { SubmitChainForReviewUseCase } from '@/modules/onboarding/application/use-cases/submit-chain-for-review.use-case.js'
import { OTP_PORT, type OtpPort } from '@/modules/onboarding/application/ports/otp.port.js'
import {
  PHARMACY_CHAIN_REPOSITORY,
  type PharmacyChainRepositoryPort,
} from '@/modules/onboarding/application/ports/pharmacy-chain.repository.port.js'
import type { ApplicationAccess } from '@/modules/onboarding/application/services/application-access.service.js'
import { CurrentApplicationAccess } from '../decorators/application-access.decorator.js'
import { ApplicationAccessGuard } from '../guards/application-access.guard.js'

/** UUID-валидатор для path-параметра (UUID v4 — `crypto.randomUUID()` ниже). */
const ID_PARSE_UUID = new ParseUUIDPipe({ version: '4' })

@Controller({ path: 'pharmacy-chains', version: '1' })
@UseGuards(ApplicationAccessGuard)
export class PharmacyChainsPublicController {
  /* eslint-disable max-params -- NestJS DI: 4 провайдера в конструкторе — стандартная практика фреймворка */
  constructor(
    // Явный @Inject на каждом параметре: esbuild не эмитит `design:paramtypes` (DTJ-001).
    // Эти три шли ДО декорированных, поэтому попадали в paramtypes как `undefined` и роняли
    // бут: «can't resolve dependencies of the PharmacyChainsPublicController (?, +, +, ...)».
    @Inject(SubmitChainApplicationUseCase)
    private readonly submitChainApplication: SubmitChainApplicationUseCase,
    @Inject(VerifyChainContactPhoneUseCase)
    private readonly verifyChainContactPhone: VerifyChainContactPhoneUseCase,
    @Inject(SubmitChainForReviewUseCase)
    private readonly submitChainForReview: SubmitChainForReviewUseCase,
    @Inject(PHARMACY_CHAIN_REPOSITORY)
    private readonly pharmacyChainRepository: PharmacyChainRepositoryPort,
    @Inject(OTP_PORT)
    private readonly otpPort: OtpPort,
  ) {}
  /* eslint-enable max-params */

  /**
   * Создание новой заявки сети. `id` генерируется сервером
   * через `crypto.randomUUID()` (Web Crypto API доступен в Node 22+).
   */
  @Post()
  async submit(
    @Body(new ZodValidationPipe(SubmitChainApplicationRequestSchema)) body: SubmitChainApplicationRequest,
    @CurrentApplicationAccess() access: ApplicationAccess,
  ): Promise<unknown> {
    const input: SubmitChainApplicationInput = {
      id: globalThis.crypto.randomUUID(),
      legalEntityName: body.legalEntityName,
      tinInn: body.tinInn,
      directorFullName: body.directorFullName,
      contactPhone: body.contactPhone,
      legalAddress: body.legalAddress,
      isWhitelabelRequested: body.isWhitelabelRequested,
      access,
    }
    const result = await this.submitChainApplication.execute(input)
    return ok(result)
  }

  @Post(':id/verify-contact-phone')
  @HttpCode(HttpStatus.OK)
  async verify(
    @Param('id', ID_PARSE_UUID) id: string,
    @Body(new ZodValidationPipe(VerifyChainContactPhoneRequestSchema)) body: VerifyChainContactPhoneRequest,
  ): Promise<unknown> {
    const result = await this.verifyChainContactPhone.execute({
      chainId: id,
      code: body.code,
      tenantId: resolveTenantId(),
    })
    return ok(result)
  }

  @Post(':id/request-contact-phone-otp')
  @HttpCode(HttpStatus.OK)
  async requestOtp(
    @Param('id', ID_PARSE_UUID) id: string,
    @Body(new ZodValidationPipe(RequestContactPhoneOtpRequestSchema)) _body: RequestContactPhoneOtpRequest,
    @Ip() ipAddress: string,
  ): Promise<unknown> {
    // Резолв `contactPhone` через репозиторий
    const chain = await this.pharmacyChainRepository.findById(id)
    if (chain === null) {
      return ok({ sent: false })
    }
    const result = await this.otpPort.requestCode({
      chainId: chain.id,
      phone: chain.contactPhone,
      tenantId: resolveTenantId(),
      ipAddress,
    })
    return ok({ sent: true, challengeId: result.challengeId, expiresAt: result.expiresAt.toISOString() })
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  async submitForReview(
    @Param('id', ID_PARSE_UUID) id: string,
    @Body(new ZodValidationPipe(SubmitChainForReviewRequestSchema)) _body: SubmitChainForReviewRequest,
    @CurrentApplicationAccess() access: ApplicationAccess,
  ): Promise<unknown> {
    const result = await this.submitChainForReview.execute({ chainId: id, access })
    return ok(result)
  }
}

// Публичные маршруты работают под нейтральным тенантом платформы; без резолва OTP не к чему привязать.
function resolveTenantId(): string {
  const tenantId = TenantContext.get()?.tenantId ?? null
  if (tenantId === null) {
    throw new Error(
      'PharmacyChainsPublicController: TenantContext не резолвлен, TenantResolutionMiddleware не подключён',
    )
  }
  return tenantId
}
