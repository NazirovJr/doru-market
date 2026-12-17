/**
 * Аптека, от имени которой работает вызывающий (DTJ-441): `claims.pharmacyId`, если он есть; иначе сетевой
 * `pharmacy_admin` (`chainId` задан) выбирает аптеку query-параметром `?pharmacyId=`, и аптека обязана принадлежать
 * его сети (иначе `403`). Без аптеки и сети — `400 VALIDATION_ERROR`. Query-параметр аптека-привязанного
 * пользователя игнорируется — скоуп доступа принудительный.
 */
import { HttpException, HttpStatus } from '@nestjs/common'
import { ErrorCode, fail } from '@dorutj/contracts'
import type { JwtClaims } from '@/modules/auth/index.js'

/** Узкий порт: достаточно `InventorySyncBatchRepository`. */
export interface PharmacyChainLookup {
  findPharmacyChainId(pharmacyId: string): Promise<string | null>
}

function pharmacyIdError(message: string): HttpException {
  return new HttpException(
    fail(ErrorCode.VALIDATION_ERROR, message, { field: 'pharmacyId' }),
    HttpStatus.BAD_REQUEST,
  )
}

export interface ResolveActingPharmacyOptions {
  /** Хвост сообщения «acting user has no associated pharmacy to <purpose>». */
  readonly purpose: string
  readonly lookup: PharmacyChainLookup
}

export async function resolveActingPharmacyId(
  claims: JwtClaims,
  requestedPharmacyId: string | undefined,
  { purpose, lookup }: ResolveActingPharmacyOptions,
): Promise<string> {
  if (claims.pharmacyId !== null) {
    return claims.pharmacyId
  }
  if (claims.chainId === null) {
    throw pharmacyIdError(`acting user has no associated pharmacy to ${purpose}`)
  }
  if (requestedPharmacyId === undefined || requestedPharmacyId.length === 0) {
    throw pharmacyIdError('pharmacyId query parameter is required for chain-level pharmacy_admin')
  }
  const targetChainId = await lookup.findPharmacyChainId(requestedPharmacyId)
  if (targetChainId !== claims.chainId) {
    throw new HttpException(
      fail(ErrorCode.FORBIDDEN, 'pharmacy does not belong to the caller chain'),
      HttpStatus.FORBIDDEN,
    )
  }
  return requestedPharmacyId
}
