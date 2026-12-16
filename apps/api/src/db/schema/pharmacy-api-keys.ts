/**
 * Drizzle-схема `pharmacy_api_keys` (SRS-ADM-043..046) — API-ключи 1С/ERP для HMAC-аутентификации push-канала
 * синхронизации остатков (`PharmacyApiKeyGuard`). Таблица введена миграцией 0015a; CRUD (`POST/GET/PATCH /api-keys`)
 * принадлежит модулю onboarding и может добавлять поля (`description`, `expires_at`, `last_used_at`) своими миграциями.
 *
 * Скоуп ключа: либо `pharmacy_id` (ключ аптеки, `chain_id` NULL), либо `chain_id` (ключ всей сети, `pharmacy_id`
 * NULL) — ровно одно, CHECK `chk_pharmacy_api_keys_exactly_one_scope`.
 *
 * `key_hash` хранит HMAC-вход (argon2 или SHA-256(bcrypt)), не секрет; секрет возвращается клиенту один раз при
 * создании (SRS-ADM-043), сравнение — constant-time в адаптере.
 */
import { sql } from 'drizzle-orm'
import { boolean, check, index, pgTable, text, timestamp, uuid, varchar, type PgColumn } from 'drizzle-orm/pg-core'
import { pharmacies } from './pharmacies.js'
import { pharmacyChains } from './pharmacy-chains.js'
import { users } from './users.js'

export const PHARMACY_API_KEYS_TABLE = 'pharmacy_api_keys'

// Drizzle ORM 0.45: третий параметр pgTable принимает массив; объектная форма остаётся
// доступной до 1.0, но в этой схеме используем массив ради тип-чека.
export const pharmacyApiKeys = pgTable(
  PHARMACY_API_KEYS_TABLE,
  {
    id: uuid('id').primaryKey().default(sql`gen_random_uuid()`),
    // DTJ-142, п.4: `pharmacy_id` БЕЗ `NOT NULL` (может быть NULL, если
    // ключ — на уровне сети). `chain_id` — без `NOT NULL` (может быть NULL,
    // если ключ — на уровне аптеки). CHECK ниже гарантирует «ровно одно».
    pharmacyId: uuid('pharmacy_id').references(() => pharmacies.id, { onDelete: 'cascade' }),
    chainId: uuid('chain_id').references(() => pharmacyChains.id, { onDelete: 'cascade' }),
    // Хеш секрета. `key_prefix` хранит первые 8 символов секрета (для
    // отображения оператору: `dorutj_xxxx...1234`). Полный секрет
    // НИКОГДА не хранится — только его необратимый хеш.
    keyHash: varchar('key_hash', { length: 255 }).notNull(),
    keyPrefix: varchar('key_prefix', { length: 16 }).notNull(),
    // `is_active` — `false` после отзыва (SRS-ADM-046). Мягкое удаление,
    // хеш остаётся в БД для аудита. Захардкоженный `default: true`.
    isActive: boolean('is_active').notNull().default(true),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    // DTJ-365 (0061): требование mTLS, отзыв, ротация с грейс-периодом — см. JSDoc миграции.
    requireMtls: boolean('require_mtls').notNull().default(false),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokeReason: text('revoke_reason'),
    rotationGraceExpiresAt: timestamp('rotation_grace_expires_at', { withTimezone: true }),
    rotatedFromKeyId: uuid('rotated_from_key_id').references((): PgColumn => pharmacyApiKeys.id, { onDelete: 'set null' }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    // Lookup при `PharmacyApiKeyGuard` (DTJ-156): `key_prefix` ищется
    // быстро, потом — `key_hash` (точный матч). `key_prefix` — короткий
    // префикс, индекс по нему НЕ даст выигрыша — индекс по `isActive`
    // отсекает отозванные ключи.
    index('ix_pharmacy_api_keys_active').on(table.isActive),
    index('ix_pharmacy_api_keys_pharmacy').on(table.pharmacyId),
    index('ix_pharmacy_api_keys_chain').on(table.chainId),
    index('ix_pharmacy_api_keys_rotation_grace_pending')
      .on(table.rotationGraceExpiresAt)
      .where(sql`${table.rotationGraceExpiresAt} IS NOT NULL AND ${table.revokedAt} IS NULL`),
    // DTJ-142, п.4: CHECK «ровно один скоуп заполнен». XOR двух условий:
    // (pharmacy_id IS NOT NULL AND chain_id IS NULL) OR
    // (pharmacy_id IS NULL AND chain_id IS NOT NULL).
    check(
      'chk_pharmacy_api_keys_exactly_one_scope',
      sql`(${table.pharmacyId} IS NOT NULL AND ${table.chainId} IS NULL) OR (${table.pharmacyId} IS NULL AND ${table.chainId} IS NOT NULL)`,
    ),
  ],
)

export type PharmacyApiKeyRow = typeof pharmacyApiKeys.$inferSelect
export type PharmacyApiKeyInsert = typeof pharmacyApiKeys.$inferInsert
