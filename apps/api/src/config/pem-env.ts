/**
 * PEM-ключи в `.env`, shell и compose приходят в трёх видах: настоящий многострочный текст,
 * однострочная строка с литералами `\n` (так их печатает `scripts/data/generate-jwt-keys.cjs`)
 * и то же самое в обрамляющих кавычках. `jsonwebtoken` понимает только первый вид, поэтому
 * остальные приводятся к нему здесь — единственное место нормализации для схемы и адаптера.
 */
export function normalizePem(raw: string): string {
  let value = raw.trim()
  const first = value.charAt(0)
  if ((first === '"' || first === "'") && value.endsWith(first) && value.length >= 2) {
    value = value.slice(1, -1)
  }
  return value.replace(/\\n/g, '\n').trim()
}

/** Грубая проверка формы PEM (заголовок и подвал) — достаточно для fail-fast на старте. */
export function looksLikePem(value: string, label: 'PRIVATE KEY' | 'PUBLIC KEY'): boolean {
  return value.includes(`-----BEGIN ${label}-----`) && value.includes(`-----END ${label}-----`)
}
