/**
 * Детерминированные EAN-13 для сида каталога. Нужны сканеру терминала фармацевта
 * (`resolveMedicineIdByBarcode` матчит `medicines.barcode`): без них ни одну позицию заказа не собрать.
 *
 * Штрихкод выводится из логического ключа сида `(trade_name, dosage_strength, manufacturer_name)` —
 * тот же ключ делает вставку идемпотентной, поэтому повторный сид даёт те же значения. Префикс `46`
 * — обычный диапазон GS1 (не внутренний `2`, иначе `Barcode` не считал бы код глобальным ключом).
 */
import { createHash } from 'node:crypto'

const SEED_BARCODE_PREFIX = '46'
const BODY_DIGITS = 10
const EAN_ODD_WEIGHT = 3
const DECIMAL_BASE = 10
const BODY_MODULUS = BigInt(DECIMAL_BASE) ** BigInt(BODY_DIGITS)

function ean13CheckDigit(first12: string): number {
  const sum = first12
    .split('')
    .reduce((acc, ch, index) => acc + Number(ch) * (index % 2 === 0 ? 1 : EAN_ODD_WEIGHT), 0)
  return (DECIMAL_BASE - (sum % DECIMAL_BASE)) % DECIMAL_BASE
}

export function deriveSeedBarcode(
  tradeName: string,
  dosageStrength: string,
  manufacturerName: string,
): string {
  const digest = createHash('sha256')
    .update(`${tradeName}\u0000${dosageStrength}\u0000${manufacturerName}`)
    .digest('hex')
  const body = (BigInt(`0x${digest}`) % BODY_MODULUS).toString().padStart(BODY_DIGITS, '0')
  const first12 = `${SEED_BARCODE_PREFIX}${body}`
  return `${first12}${String(ean13CheckDigit(first12))}`
}
