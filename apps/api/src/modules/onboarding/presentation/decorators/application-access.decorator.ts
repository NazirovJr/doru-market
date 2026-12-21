import { createParamDecorator, type ExecutionContext } from '@nestjs/common'
import { APPLICATION_TOKEN_HEADER } from '@dorutj/contracts'
import type { JwtClaims } from '@/modules/auth/index.js'
import type { ApplicationAccess } from '@/modules/onboarding/application/services/application-access.service.js'

const MAX_APPLICATION_TOKEN_LENGTH = 128

export interface ApplicationAccessRequest {
  readonly headers: Record<string, string | string[] | undefined>
  readonly authClaims?: JwtClaims
}

export function readApplicationToken(request: ApplicationAccessRequest): string | null {
  const raw = request.headers[APPLICATION_TOKEN_HEADER]
  return typeof raw === 'string' && raw.length > 0 && raw.length <= MAX_APPLICATION_TOKEN_LENGTH ? raw : null
}

/** Доказательство владения заявкой: токен из `X-Application-Token` или claims, проверенные `ApplicationAccessGuard`. */
export const CurrentApplicationAccess = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ApplicationAccess => {
    const request = ctx.switchToHttp().getRequest<ApplicationAccessRequest>()
    const claims = request.authClaims
    return {
      applicationToken: readApplicationToken(request),
      actor: claims === undefined ? null : { role: claims.role, chainId: claims.chainId },
    }
  },
)
