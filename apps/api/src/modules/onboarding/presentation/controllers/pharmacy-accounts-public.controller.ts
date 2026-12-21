/**
 * `PharmacyAccountsPublicController` (DTJ-065) — контроллер заявки аптечной точки, вход не обязателен.
 * Добавить точку в сеть и отправить её на проверку может только владелец (`ApplicationAccessService`).
 *
 * Маршруты:
 * - `POST /api/v1/pharmacy-accounts` — `SubmitPharmacyApplicationUseCase`
 * - `POST /api/v1/pharmacy-accounts/:id/submit` — DTJ-066, `submitForReview`
 *
 * `POST /:id/request-reactivation` — в `PharmacyReactivationController`: ему нужен вход.
 */
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common'
import { ZodValidationPipe } from '@/common/validation/zod-validation.pipe.js'
import {
  ok,
  SubmitPharmacyApplicationRequestSchema,
  SubmitPharmacyForReviewRequestSchema,
  type SubmitPharmacyApplicationRequest,
  type SubmitPharmacyForReviewRequest,
} from '@dorutj/contracts'
import {
  SubmitPharmacyApplicationUseCase,
  type SubmitPharmacyApplicationInput,
} from '@/modules/onboarding/application/use-cases/submit-pharmacy-application.use-case.js'
import { SubmitPharmacyForReviewUseCase } from '@/modules/onboarding/application/use-cases/submit-pharmacy-for-review.use-case.js'
import type { ApplicationAccess } from '@/modules/onboarding/application/services/application-access.service.js'
import { CurrentApplicationAccess } from '../decorators/application-access.decorator.js'
import { ApplicationAccessGuard } from '../guards/application-access.guard.js'

const ID_PARSE_UUID = new ParseUUIDPipe({ version: '4' })

@Controller({ path: 'pharmacy-accounts', version: '1' })
@UseGuards(ApplicationAccessGuard)
export class PharmacyAccountsPublicController {
  // Явный @Inject: esbuild (vitest) не эмитит `design:paramtypes` — см. DTJ-001,
  // тот же приём, что и в `CategoriesController`.
  constructor(
    @Inject(SubmitPharmacyApplicationUseCase)
    private readonly submitPharmacyApplication: SubmitPharmacyApplicationUseCase,
    @Inject(SubmitPharmacyForReviewUseCase)
    private readonly submitPharmacyForReview: SubmitPharmacyForReviewUseCase,
  ) {}

  @Post()
  async submit(
    @Body(new ZodValidationPipe(SubmitPharmacyApplicationRequestSchema))
    body: SubmitPharmacyApplicationRequest,
    @CurrentApplicationAccess() access: ApplicationAccess,
  ): Promise<unknown> {
    const input: SubmitPharmacyApplicationInput = {
      id: globalThis.crypto.randomUUID(),
      chainId: body.chainId ?? null,
      tinInn: body.tinInn,
      name: body.name,
      addressText: body.addressText,
      landmarkTj: body.landmarkTj ?? null,
      latitude: body.latitude,
      longitude: body.longitude,
      phone: body.phone,
      isOpen247: body.isOpen247,
      openingTime: body.openingTime ?? null,
      closingTime: body.closingTime ?? null,
      licenseNumber: body.licenseNumber,
      licenseIssuingAuthority: body.licenseIssuingAuthority ?? null,
      licenseIssueDate:
        body.licenseIssueDate === undefined || body.licenseIssueDate === null
          ? null
          : new Date(body.licenseIssueDate),
      licenseExpiryDate: new Date(body.licenseExpiryDate),
      licenseScanUrl: body.licenseScanUrl ?? null,
      pharmacistInChargeName: body.pharmacistInChargeName,
      access,
    }
    const result = await this.submitPharmacyApplication.execute(input)
    return ok(result)
  }

  /** `POST /:id/submit` — DTJ-066: переход `draft → pending_review`. */
  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  async submitForReview(
    @Param('id', ID_PARSE_UUID) id: string,
    @Body(new ZodValidationPipe(SubmitPharmacyForReviewRequestSchema)) _body: SubmitPharmacyForReviewRequest,
    @CurrentApplicationAccess() access: ApplicationAccess,
  ): Promise<unknown> {
    const result = await this.submitPharmacyForReview.execute({ pharmacyId: id, access })
    return ok(result)
  }
}
