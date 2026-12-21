/**
 * NestJS-модуль `auth` (EP-01, DTJ-022/023/024/025/026/027; волна 5 блок A —
 * персистентность, см. `docs/history/briefs/cto-decision-wave5.md` §3). Barrel-файл (D-27) —
 * правится ТОЛЬКО добавлением строк.
 *
 * Поставщики (нарастающий итог по тикетам EP-01):
 *   - `JWT_SIGNER` → `Rs256JwtSignerAdapter`        (DTJ-022)
 *   - `USERS_REPOSITORY` → `DrizzleUsersRepository`  (DTJ-022/024; волна 5 — подключён)
 *   - `OTP_GENERATOR` → `CryptoOtpGeneratorAdapter`  (DTJ-010, DTJ-023)
 *   - `OTP_CODES_REPOSITORY` → `DrizzleOtpCodesRepository` (DTJ-015/023/024; волна 5)
 *   - `SMS_PROVIDER` → `MockSmsProviderAdapter`      (DTJ-023, Charter §3.3)
 *   - `RATE_LIMIT_CHECKER` → `RedisRateLimitCheckerAdapter` (DTJ-023; волна 5 —
 *     подключён на общий `REDIS_CLIENT`, см. `RedisModule`)
 *   - `AUTH_SESSIONS_REPOSITORY` → `DrizzleAuthSessionsRepository` (DTJ-024/025; волна 5)
 *   - `REFRESH_TOKEN_GENERATOR` → `CryptoRefreshTokenGeneratorAdapter` (DTJ-024)
 *   - `UNIT_OF_WORK` → `DrizzleUnitOfWorkAdapter`    (DTJ-024; волна 5 — `db.transaction`)
 *   - `TELEGRAM_INIT_DATA_VERIFIER` → `TelegramInitDataVerifierAdapter` (DTJ-027)
 *   - `USER_TELEGRAM_IDENTITIES_REPOSITORY` → `DrizzleUserTelegramIdentitiesRepository` (DTJ-027; волна 5)
 *   - `PINO_LOGGER` — глобальный, берётся из `LoggerModule` (DTJ-001, `@Global()`).
 *
 * `InMemory*`-адаптеры НЕ удалены — используются юнит/security-тестами
 * (`*.use-case.spec.ts`, `test/integration/auth/__tests__/test-app.ts`), которые
 * инстанцируют их напрямую, минуя DI этого модуля.
 *
 * `imports: [DatabaseModule, RedisModule]` — оба `@Global()` (их провайдеры и
 * так видны из `AppModule`), но НАПРЯМУЮ импортированы здесь, чтобы изолированный
 * тестовый harness (`Test.createTestingModule({ imports: [AuthModule] })`,
 * без `AppModule`) тоже резолвил `DRIZZLE_DB`/`REDIS_CLIENT` — тот же приём,
 * что уже применён в `InventoryModule` (`imports: [AuthModule, RedisModule]`).
 *
 * `RefreshTokenUseCase` (DTJ-025) использует `PINO_LOGGER` для security-лога
 * при detect-reuse (SRS-API-027).
 *
 * Guard'ы/декораторы — экспортируются через `modules/auth/index.ts`, контроллеры
 * других модулей импортируют их ТОЛЬКО через barrel (DTJ-022 §«DoD» п.5).
 */
import { Module } from '@nestjs/common'
import { JWT_SIGNER, type JwtSignerPort } from './application/ports/jwt-signer.port.js'
import { USERS_REPOSITORY, type UsersRepository } from './application/ports/users.repository.port.js'
import { OTP_GENERATOR, type OtpGeneratorPort } from './application/ports/otp-generator.port.js'
import {
  OTP_CODES_REPOSITORY,
  type OtpCodesRepository,
} from './application/ports/otp-codes.repository.port.js'
import { SMS_PROVIDER, type SmsProviderPort } from './application/ports/sms-provider.port.js'
import { RATE_LIMIT_CHECKER, type RateLimitCheckerPort } from './application/ports/rate-limit-checker.port.js'
import {
  AUTH_SESSIONS_REPOSITORY,
  type AuthSessionsRepository,
  type RevokeReason,
  type RotateAuthSessionInput,
} from './application/ports/auth-sessions.repository.port.js'
import {
  REFRESH_TOKEN_GENERATOR,
  type RefreshTokenGeneratorPort,
} from './application/ports/refresh-token-generator.port.js'
import { UNIT_OF_WORK, type UnitOfWorkPort } from './application/ports/unit-of-work.port.js'
import { PHARMACY_CHAIN_LOOKUP } from './application/ports/pharmacy-chain-lookup.port.js'
import { DrizzlePharmacyChainLookupAdapter } from './infrastructure/adapters/drizzle-pharmacy-chain-lookup.adapter.js'
import { SESSION_STATUS_CACHE } from './application/ports/session-status-cache.port.js'
import { RedisSessionStatusCacheAdapter } from './infrastructure/adapters/redis-session-status-cache.adapter.js'
import { SessionStatusService } from './application/services/session-status.service.js'
import { Rs256JwtSignerAdapter } from './infrastructure/adapters/rs256-jwt-signer.adapter.js'
import { CryptoOtpGeneratorAdapter } from './infrastructure/adapters/crypto-otp-generator.adapter.js'
import { MockSmsProviderAdapter } from './infrastructure/adapters/mock-sms-provider.adapter.js'
import { RedisRateLimitCheckerAdapter } from './infrastructure/adapters/redis-rate-limit-checker.adapter.js'
import { CryptoRefreshTokenGeneratorAdapter } from './infrastructure/adapters/crypto-refresh-token-generator.adapter.js'
import { DrizzleUnitOfWorkAdapter } from './infrastructure/adapters/drizzle-unit-of-work.adapter.js'
import { DrizzleUsersRepository } from './infrastructure/repositories/drizzle-users.repository.js'
import { DrizzleOtpCodesRepository } from './infrastructure/repositories/drizzle-otp-codes.repository.js'
import { DrizzleAuthSessionsRepository } from './infrastructure/repositories/drizzle-auth-sessions.repository.js'
import { RequestOtpUseCase } from './application/use-cases/request-otp.use-case.js'
import { VerifyOtpUseCase } from './application/use-cases/verify-otp.use-case.js'
import { RefreshTokenUseCase } from './application/use-cases/refresh-token.use-case.js'
import { LogoutUseCase } from './application/use-cases/logout.use-case.js'
import { LogoutAllUseCase } from './application/use-cases/logout-all.use-case.js'
import { ListSessionsUseCase } from './application/use-cases/list-sessions.use-case.js'
import { RevokeSessionUseCase } from './application/use-cases/revoke-session.use-case.js'
import { TelegramAuthUseCase } from './application/use-cases/telegram-auth.use-case.js'
import { CreateStaffAccountUseCase } from './application/use-cases/create-staff-account.use-case.js'
import { GetMeUseCase } from './application/use-cases/get-me.use-case.js'
import { OtpRequestController } from './presentation/controllers/otp-request.controller.js'
import { OtpVerifyController } from './presentation/controllers/otp-verify.controller.js'
import { RefreshController } from './presentation/controllers/refresh.controller.js'
import { SessionsController } from './presentation/controllers/sessions.controller.js'
import { BrowserLogoutController } from './presentation/controllers/browser-logout.controller.js'
import { TelegramAuthController } from './presentation/controllers/telegram-auth.controller.js'
import { StaffAccountsController } from './presentation/controllers/staff-accounts.controller.js'
import { MeController } from './presentation/controllers/me.controller.js'
import { E2eLastOtpController } from './presentation/controllers/e2e-last-otp.controller.js'
import { AuthGuard } from './presentation/guards/auth.guard.js'
import { RefreshTokenTransport } from './presentation/http/refresh-token-transport.js'
import { RolesGuard } from './presentation/guards/roles.guard.js'
import {
  TELEGRAM_INIT_DATA_VERIFIER,
  TelegramInitDataVerifierAdapter,
} from './infrastructure/adapters/telegram-init-data-verifier.adapter.js'
import {
  USER_TELEGRAM_IDENTITIES_REPOSITORY,
  DrizzleUserTelegramIdentitiesRepository,
} from './infrastructure/repositories/drizzle-user-telegram-identities.repository.js'
import { DatabaseModule } from '@/infrastructure/database/database.module.js'
import { RedisModule } from '@/infrastructure/redis/redis.module.js'
// ВАЖНО: внутренние импорты `auth.module.ts` идут ПРЯМО из файлов,
// не через barrel `./index.ts` — иначе цикл `module → barrel → module`
// (dependency-cruiser `no-circular` отвергает). Barrel `index.ts` предназначен
// ТОЛЬКО для межмодульного использования (D-27).

@Module({
  imports: [DatabaseModule, RedisModule],
  providers: [
    { provide: JWT_SIGNER, useClass: Rs256JwtSignerAdapter },
    { provide: USERS_REPOSITORY, useClass: DrizzleUsersRepository },
    { provide: OTP_GENERATOR, useClass: CryptoOtpGeneratorAdapter },
    { provide: OTP_CODES_REPOSITORY, useClass: DrizzleOtpCodesRepository },
    { provide: SMS_PROVIDER, useClass: MockSmsProviderAdapter },
    { provide: RATE_LIMIT_CHECKER, useClass: RedisRateLimitCheckerAdapter },
    { provide: AUTH_SESSIONS_REPOSITORY, useClass: DrizzleAuthSessionsRepository },
    { provide: REFRESH_TOKEN_GENERATOR, useClass: CryptoRefreshTokenGeneratorAdapter },
    { provide: UNIT_OF_WORK, useClass: DrizzleUnitOfWorkAdapter },
    { provide: TELEGRAM_INIT_DATA_VERIFIER, useClass: TelegramInitDataVerifierAdapter },
    { provide: USER_TELEGRAM_IDENTITIES_REPOSITORY, useClass: DrizzleUserTelegramIdentitiesRepository },
    { provide: PHARMACY_CHAIN_LOOKUP, useClass: DrizzlePharmacyChainLookupAdapter },
    { provide: SESSION_STATUS_CACHE, useClass: RedisSessionStatusCacheAdapter },
    SessionStatusService,
    Rs256JwtSignerAdapter,
    CryptoOtpGeneratorAdapter,
    MockSmsProviderAdapter,
    RedisRateLimitCheckerAdapter,
    CryptoRefreshTokenGeneratorAdapter,
    DrizzleUnitOfWorkAdapter,
    DrizzleUsersRepository,
    DrizzleOtpCodesRepository,
    DrizzleAuthSessionsRepository,
    DrizzleUserTelegramIdentitiesRepository,
    TelegramInitDataVerifierAdapter,
    RequestOtpUseCase,
    VerifyOtpUseCase,
    RefreshTokenUseCase,
    LogoutUseCase,
    LogoutAllUseCase,
    ListSessionsUseCase,
    RevokeSessionUseCase,
    TelegramAuthUseCase,
    CreateStaffAccountUseCase,
    GetMeUseCase,
    RefreshTokenTransport,
    AuthGuard,
    RolesGuard,
  ],
  controllers: [
    OtpRequestController,
    OtpVerifyController,
    RefreshController,
    SessionsController,
    BrowserLogoutController,
    TelegramAuthController,
    StaffAccountsController,
    MeController,
    E2eLastOtpController,
  ],
  exports: [
    JWT_SIGNER,
    USERS_REPOSITORY,
    OTP_GENERATOR,
    OTP_CODES_REPOSITORY,
    SMS_PROVIDER,
    RATE_LIMIT_CHECKER,
    AUTH_SESSIONS_REPOSITORY,
    REFRESH_TOKEN_GENERATOR,
    UNIT_OF_WORK,
    TELEGRAM_INIT_DATA_VERIFIER,
    USER_TELEGRAM_IDENTITIES_REPOSITORY,
    RequestOtpUseCase,
    VerifyOtpUseCase,
    RefreshTokenUseCase,
    LogoutUseCase,
    LogoutAllUseCase,
    ListSessionsUseCase,
    RevokeSessionUseCase,
    TelegramAuthUseCase,
    CreateStaffAccountUseCase,
    GetMeUseCase,
    SessionStatusService,
    AuthGuard,
    RolesGuard,
  ],
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- NestJS-модуль: пустое тело класса — его контракт, вся конфигурация в декораторе @Module(...) выше.
export class AuthModule {}

// Типобезопасный re-export портов (для использования в других модулях)
export type {
  JwtSignerPort,
  UsersRepository,
  OtpGeneratorPort,
  OtpCodesRepository,
  SmsProviderPort,
  RateLimitCheckerPort,
  AuthSessionsRepository,
  RefreshTokenGeneratorPort,
  UnitOfWorkPort,
  RotateAuthSessionInput,
  RevokeReason,
}
