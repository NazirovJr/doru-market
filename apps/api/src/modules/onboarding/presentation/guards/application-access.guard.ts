/**
 * `ApplicationAccessGuard` — маршруты заявки доступны и без входа. Если запрос без токена заявки, но с `Authorization`,
 * JWT проверяет обычный `AuthGuard` (так `pharmacy_admin` добавляет точку в свою сеть). Владение проверяет use case.
 */
import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common'
import { AuthGuard } from '@/modules/auth/index.js'
import {
  readApplicationToken,
  type ApplicationAccessRequest,
} from '../decorators/application-access.decorator.js'

@Injectable()
export class ApplicationAccessGuard implements CanActivate {
  constructor(@Inject(AuthGuard) private readonly authGuard: AuthGuard) {}

  canActivate(context: ExecutionContext): Promise<boolean> | boolean {
    const request = context.switchToHttp().getRequest<ApplicationAccessRequest>()
    if (readApplicationToken(request) !== null || request.headers.authorization === undefined) {
      return true
    }
    return this.authGuard.canActivate(context)
  }
}
