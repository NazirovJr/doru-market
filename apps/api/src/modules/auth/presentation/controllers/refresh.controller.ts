/**
 * `RefreshController` (EP-01, DTJ-025, SRS-API-026) — `POST /api/v1/auth/refresh`.
 *
 * Принимает `{ refreshToken }` или, от браузера, HttpOnly-cookie (`RefreshTokenTransport`) → `200 { data: { accessToken, refreshToken, user } }`
 * (SRS-API-026) или `401` (`REFRESH_TOKEN_INVALID` / `REFRESH_TOKEN_REUSE_DETECTED`).
 *
 * `@Public()` (DTJ-025 §3): сам refresh-токен — механизм аутентификации этого
 * запроса, не JWT `Authorization`-заголовок.
 *
 * `tenantId` — заглушка до полного `TenantResolutionMiddleware` (EP-02);
 * параметр use case в R1 не используется (см. `RefreshTokenInput`).
 */
import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common'
import { ok, RefreshTokenInvalidError, type ErrorEnvelope, type SuccessEnvelope } from '@dorutj/contracts'
import { isOk } from '@dorutj/domain-kernel'
import { Public } from '@/common/decorators/public.decorator.js'
// Внутренние импорты — ПРЯМО из файла (D-27: barrel — только для межмодульного).
import {
  RefreshTokenUseCase,
  type RefreshTokenResult,
} from '@/modules/auth/application/use-cases/refresh-token.use-case.js'
import { type RefreshDto, refreshDtoSchema } from '@/modules/auth/presentation/dto/refresh.dto.js'
import { ZodValidationPipe } from '@/common/validation/zod-validation.pipe.js'
import { HTTP_STATUS_OK } from '@/common/http/http-status.constants.js'
import { getClientIp } from '@/common/http/client-ip.js'
import {
  RefreshTokenTransport,
  type TokenTransportReply,
  type TokenTransportRequest,
} from '@/modules/auth/presentation/http/refresh-token-transport.js'

interface FastifyLikeRequest extends TokenTransportRequest {
  readonly ip?: string
}

interface RefreshResponseBody {
  readonly accessToken: string
  /** Нет в ответе браузеру: токен уходит в HttpOnly-cookie. */
  readonly refreshToken?: string
  readonly user: {
    readonly id: string
    readonly role: string
    readonly tenantId: string | null
    readonly phoneNumber: string
    readonly fullName: string | null
  }
}

@Controller({ path: 'auth', version: '1' })
export class RefreshController {
  // Явный @Inject: esbuild (vitest) не эмитит `design:paramtypes` — см. DTJ-001,
  // тот же приём, что и в `HealthController`.
  constructor(
    @Inject(RefreshTokenUseCase) private readonly useCase: RefreshTokenUseCase,
    @Inject(RefreshTokenTransport) private readonly tokenTransport: RefreshTokenTransport,
  ) {}

  @Public()
  @Post('refresh')
  @HttpCode(HTTP_STATUS_OK)
  async refresh(
    @Body(new ZodValidationPipe(refreshDtoSchema)) dto: RefreshDto,
    @Req() request: FastifyLikeRequest,
    @Res({ passthrough: true }) reply: TokenTransportReply,
  ): Promise<SuccessEnvelope<RefreshResponseBody> | ErrorEnvelope> {
    const refreshToken = this.tokenTransport.read(request, dto.refreshToken)
    if (refreshToken === null) throw new RefreshTokenInvalidError()
    const result = await this.useCase.execute({ refreshToken, ipAddress: getClientIp(request) })
    if (!isOk(result)) {
      this.tokenTransport.clear(request, reply)
      throw result.error
    }
    return ok(this.tokenTransport.issue(request, reply, toResponseBody(result.value)))
  }
}

function toResponseBody(value: RefreshTokenResult): RefreshResponseBody & { readonly refreshToken: string } {
  return {
    accessToken: value.accessToken,
    refreshToken: value.refreshToken,
    user: {
      id: value.user.id,
      role: value.user.role,
      tenantId: value.user.tenantId,
      // Refresh (DTJ-025) перевыпускает токен для пользователя, у которого
      // `phoneNumber` мог быть null (Telegram-путь DTJ-027). В этом случае
      // возвращаем пустую строку — клиент использует `accessToken` для
      // дальнейших запросов, phone здесь — диагностический.
      phoneNumber: value.user.phoneNumber ?? '',
      fullName: value.user.fullName,
    },
  }
}
