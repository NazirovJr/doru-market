// SRS-ADM-019: вывести приостановленную аптеку на повторную проверку может только `pharmacy_admin` её сети.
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
import {
  ok,
  SubmitPharmacyForReviewRequestSchema,
  type SubmitPharmacyForReviewRequest,
} from '@dorutj/contracts'
import { ZodValidationPipe } from '@/common/validation/zod-validation.pipe.js'
import { AuthGuard, CurrentUser, Roles, RolesGuard, type JwtClaims } from '@/modules/auth/index.js'
import { RequestReactivationUseCase } from '@/modules/onboarding/application/use-cases/request-reactivation.use-case.js'

const ID_PARSE_UUID = new ParseUUIDPipe({ version: '4' })

@Controller({ path: 'pharmacy-accounts', version: '1' })
@UseGuards(AuthGuard, RolesGuard)
@Roles('pharmacy_admin')
export class PharmacyReactivationController {
  constructor(
    @Inject(RequestReactivationUseCase) private readonly requestReactivation: RequestReactivationUseCase,
  ) {}

  /** `POST /:id/request-reactivation` — DTJ-074: `suspended → pending_review`. */
  @Post(':id/request-reactivation')
  @HttpCode(HttpStatus.OK)
  async request(
    @Param('id', ID_PARSE_UUID) id: string,
    @Body(new ZodValidationPipe(SubmitPharmacyForReviewRequestSchema)) _body: SubmitPharmacyForReviewRequest,
    @CurrentUser() claims: JwtClaims,
  ): Promise<unknown> {
    const result = await this.requestReactivation.execute({
      pharmacyId: id,
      actor: { userId: claims.sub, chainId: claims.chainId },
    })
    return ok(result)
  }
}
