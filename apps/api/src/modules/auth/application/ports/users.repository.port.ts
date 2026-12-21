/**
 * Порт `UsersRepository` (EP-01, DTJ-022, DTJ-024).
 *
 * Минимальный набор операций для R1:
 *   - `findByTenantAndPhone(tenantId, phoneNumber)` — для OTP verify (DTJ-024);
 *     возвращает `null`, если не найден (НЕ бросает — это «не найдено», не «ошибка»).
 *   - `findById(id)` — для guards/HTTP-контроллеров, достать `User` по `sub` из JWT.
 *   - `create(command)` — для DTJ-024 (find-or-create при первом входе).
 *   - `findOrCreateByTenantAndPhone(command)` (DTJ-024) — атомарно
 *     `findByTenantAndPhone` + `create` (если не найден). Drizzle-реализация
 *     использует `INSERT ... ON CONFLICT (tenantId, phoneNumber) WHERE
 *     deletedAt IS NULL DO NOTHING RETURNING *` + `SELECT`. InMemory —
 *     sequential find/create (гонок нет, Map синхронен).
 *   - `update(id, patch)` — для редактирования профиля (R2, здесь — заглушка).
 *
 * Soft-delete (`deletedAt IS NULL`) применяется ВСЕГДА в `findBy*` — это
 * первый и единственный репозиторий на `users`, абстракцию `soft-deletable.repository.ts`
 * не выделяем (C15, DTJ-014 §«Что сделать» п.4 — выделить при появлении ВТОРОГО потребителя).
 */
import { type UserRole } from '@dorutj/contracts'
import { type User } from '../../domain/user.js'
import { type UnitOfWorkTx } from './unit-of-work.port.js'

export const USERS_REPOSITORY = Symbol.for('@dorutj/auth/users-repository')

export interface CreateUserInput {
  readonly tenantId: string
  /**
   * [DTJ-027, SRS-API-031] NULLABLE: Telegram-путь первого входа (без
   * телефона). OTP-путь (DTJ-024) — всегда непустая строка.
   */
  readonly phoneNumber: string | null
  readonly role: UserRole
  readonly fullName: string | null
  /**
   * [DTJ-030, SRS-API-035] `pharmacyId` — обязателен для `pharmacist`
   * (EP-03 связь с конкретной аптекой), `null` для остальных ролей.
   * Опционален в порту, чтобы не ломать существующих потребителей
   * (findOrCreateByTenantAndPhone в VerifyOtp/Telegram use case'ах —
   * для `customer` `pharmacyId` всегда null).
   */
  readonly pharmacyId?: string | null
  /** [DTJ-030, SRS-API-035] `chainId` — обязателен для `pharmacist`/`courier` собственного флота. */
  readonly chainId?: string | null
}

export interface UpdateUserPatch {
  readonly fullName: string | null
  readonly preferredLocale: string | null
  readonly telegramChatId: bigint | null
}

// phoneLike — ILIKE '%value%', не точное совпадение.
export interface UsersListFilter {
  readonly role?: UserRole
  /** [DTJ-364] Набор ролей (staff-accounts: pharmacist+courier) — SQL `IN (...)`, не постфильтрация в памяти. */
  readonly roles?: readonly UserRole[]
  readonly phoneLike?: string
  readonly tenantId?: string
  readonly chainId?: string // DTJ-364, pharmacy_admin scope=own — независимо от tenantId
}

export interface UsersListCursor {
  readonly v: string
  readonly id: string
}

export interface UsersListQuery {
  readonly filter: UsersListFilter
  readonly limit: number
  readonly cursor?: UsersListCursor | null
}

export interface UsersListPage {
  readonly items: readonly User[]
  readonly nextCursor: UsersListCursor | null
  readonly hasMore: boolean
}

export interface UsersRepository {
  /**
   * `tx?` (волна 6, self-deadlock пула соединений — найдено при сдаче checkout,
   * DTJ-231/233, тот же класс дефекта воспроизведён и здесь: `VerifyOtpUseCase`/
   * `TelegramAuthUseCase` открывают `uow.run(tx => ...)`, а вызовы репозитория
   * внутри шли своим `@Inject(DRIZZLE_DB)` — второе соединение пула поверх уже
   * удержанного, при конкурентности ≥ размера пула тупик навсегда). Опционален —
   * вызов вне транзакции (например, guard'ы/`GetMeUseCase`) не обязан его знать.
   */
  findByTenantAndPhone(tenantId: string, phoneNumber: string, tx?: UnitOfWorkTx): Promise<User | null>
  findById(id: string, tx?: UnitOfWorkTx): Promise<User | null>
  create(input: CreateUserInput, tx?: UnitOfWorkTx): Promise<User>
  findOrCreateByTenantAndPhone(input: CreateUserInput, tx?: UnitOfWorkTx): Promise<User>
  /**
   * Незаблокированный (`is_active`) и неудалённый пользователь с блокировкой строки `FOR SHARE` до
   * конца `tx`. Обязателен перед выпуском любой сессии: блокировка пользователя (`setActive(false)` +
   * отзыв сессий) ждёт этот `tx` и отзывает созданную в нём сессию, а начатая раньше блокировка
   * заставляет этот вызов дождаться её и вернуть `null`.
   */
  findActiveByIdForShare(id: string, tx: UnitOfWorkTx): Promise<User | null>
  update(id: string, patch: UpdateUserPatch): Promise<User>
  list(query: UsersListQuery): Promise<UsersListPage>
  setActive(id: string, isActive: boolean, tx?: UnitOfWorkTx): Promise<User | null>
  setRole(id: string, role: UserRole, tx?: UnitOfWorkTx): Promise<User | null>
}
