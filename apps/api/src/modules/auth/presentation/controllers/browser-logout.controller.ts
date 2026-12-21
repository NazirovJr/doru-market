/**
 * `POST /api/v1/auth/browser/logout` — выход из веб-приложения (`X-Auth-Client`): отзывает сессию по
 * HttpOnly-cookie и гасит саму cookie. 204 и при уже отозванной сессии, и без cookie.
 *
 * `@Public()`: владение доказывает refresh-токен в cookie. Access-токен к моменту выхода мог истечь,
 * и требование сначала обновить его оставляло бы сессию живой при любом сбое.
 */
import { Controller, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common'
import { Public } from '@/common/decorators/public.decorator.js'
import { LogoutUseCase } from '@/modules/auth/application/use-cases/logout.use-case.js'
import {
  RefreshTokenTransport,
  type TokenTransportReply,
  type TokenTransportRequest,
} from '@/modules/auth/presentation/http/refresh-token-transport.js'

@Controller({ path: 'auth/browser', version: '1' })
export class BrowserLogoutController {
  constructor(
    @Inject(LogoutUseCase) private readonly logoutUseCase: LogoutUseCase,
    @Inject(RefreshTokenTransport) private readonly tokenTransport: RefreshTokenTransport,
  ) {}

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: TokenTransportRequest,
    @Res({ passthrough: true }) reply: TokenTransportReply,
  ): Promise<void> {
    const refreshToken = this.tokenTransport.read(request, undefined)
    if (refreshToken !== null) {
      await this.logoutUseCase.execute({ refreshToken, currentUserId: null })
    }
    this.tokenTransport.clear(request, reply)
  }
}
