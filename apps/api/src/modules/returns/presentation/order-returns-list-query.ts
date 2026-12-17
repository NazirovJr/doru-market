/** Разбор query списка «входящих» возвратов (`GET /order-returns`): limit/cursor и фильтр статусов. */
import {
  cursorQuerySchema,
  decodeCursor,
  InvalidCursorError,
  RETURN_STATUS_VALUES,
  ValidationError,
  type ReturnStatus,
} from '@dorutj/contracts'

const DEFAULT_INCOMING_STATUSES: readonly ReturnStatus[] = ['return_in_transit', 'return_rejected']

export interface ParsedListQuery {
  readonly limit: number
  readonly cursor: { readonly v: string; readonly id: string } | null
}

export function parseListQuery(limitRaw: string | undefined, cursorRaw: string | undefined): ParsedListQuery {
  const parsed = cursorQuerySchema.safeParse({ limit: limitRaw, cursor: cursorRaw })
  if (!parsed.success) {
    throw new ValidationError('Invalid limit/cursor query parameters', { issues: parsed.error.issues })
  }
  const { limit, cursor: rawCursor } = parsed.data
  if (rawCursor === undefined) {
    return { limit, cursor: null }
  }
  const decoded = decodeCursor(rawCursor)
  if (decoded === null || typeof decoded.v !== 'string') {
    throw new InvalidCursorError(`Cannot decode cursor: "${rawCursor}"`, { raw: rawCursor })
  }
  return { limit, cursor: { v: decoded.v, id: decoded.id } }
}

function isReturnStatus(value: string): value is ReturnStatus {
  return (RETURN_STATUS_VALUES as readonly string[]).includes(value)
}

export function parseStatusFilter(raw: string | undefined): readonly ReturnStatus[] {
  if (raw === undefined || raw.length === 0) {
    return DEFAULT_INCOMING_STATUSES
  }
  const values = raw.split(',').map((value) => value.trim())
  if (!values.every(isReturnStatus)) {
    throw new ValidationError('Invalid filter[status][in] value', { raw })
  }
  return values
}
