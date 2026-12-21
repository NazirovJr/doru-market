/**
 * Чистая логика `scripts/dev/setup.mjs`: разбор и слияние `.env`, сравнение версий, разбор URL.
 * Без побочных эффектов (файлы, процессы, сеть) — поэтому покрывается спекой `setup-lib.spec.ts`.
 */

const ENV_LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/

/** Значение `.env` без обрамляющих кавычек; в двойных кавычках `\n` — перевод строки (как у Node `--env-file`). */
export function unquoteEnvValue(raw) {
  const value = raw.trim()
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\n/g, '\n').replace(/\\"/g, '"')
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1)
  return value
}

/** Разбирает текст `.env` в `Map` (комментарии и пустые строки пропускаются). */
export function parseEnv(text) {
  const result = new Map()
  for (const line of text.split(/\r?\n/)) {
    if (line.trimStart().startsWith('#')) continue
    const match = ENV_LINE.exec(line)
    if (match) result.set(match[1], unquoteEnvValue(match[2]))
  }
  return result
}

/**
 * Подставляет значения в текст `.env.example`, сохраняя комментарии и порядок строк.
 * `onlyEmpty: false` — заменяет значения указанных ключей; `true` — только пустые/отсутствующие
 * (так дополняется уже существующий `.env`, не затрагивая то, что человек задал сам).
 * Отсутствующие в тексте ключи дописываются в конец. `values`: `{ KEY: 'готовое .env-значение' }`.
 */
export function applyEnvValues(text, values, { onlyEmpty }) {
  const pending = new Map(Object.entries(values))
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(/\r?\n/).map((line) => {
    if (line.trimStart().startsWith('#')) return line
    const match = ENV_LINE.exec(line)
    if (!match || !pending.has(match[1])) return line
    const key = match[1]
    const replacement = pending.get(key)
    pending.delete(key)
    if (onlyEmpty && unquoteEnvValue(match[2]) !== '') return line
    return `${key}=${replacement}`
  })
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  for (const [key, replacement] of pending) lines.push(`${key}=${replacement}`)
  return lines.join(eol) + eol
}

/** Значения JWT-переменных для `.env` из пары `generateJwtKeyPair()`. */
export function jwtEnvValues(pair) {
  return { JWT_PRIVATE_KEY: `"${pair.privateKey}"`, JWT_PUBLIC_KEY: `"${pair.publicKey}"`, JWT_KID: pair.kid }
}

/** Содержимое нового `.env` для приложения: пример как есть, для `apps/api` — плюс свежие JWT-ключи. */
export function buildNewEnv(exampleText, extraValues = {}) {
  return applyEnvValues(exampleText, extraValues, { onlyEmpty: false })
}

/** Дополнение существующего `.env`: заполняются только пустые/отсутствующие ключи. Возвращает `null`, если менять нечего. */
export function fillMissingEnv(existingText, values) {
  const parsed = parseEnv(existingText)
  const missing = Object.fromEntries(Object.entries(values).filter(([key]) => (parsed.get(key) ?? '') === ''))
  if (Object.keys(missing).length === 0) return null
  return applyEnvValues(existingText, missing, { onlyEmpty: true })
}

/** `22.13.0` -> [22, 13, 0]; нечисловые хвосты игнорируются. */
export function parseVersion(version) {
  return version
    .replace(/^v/, '')
    .split('.')
    .slice(0, 3)
    .map((part) => Number.parseInt(part, 10) || 0)
    .concat([0, 0, 0])
    .slice(0, 3)
}

/** `true`, если `actual` >= `minimum` (оба — строки вида `22.13.0`). */
export function isVersionAtLeast(actual, minimum) {
  const a = parseVersion(actual)
  const m = parseVersion(minimum)
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== m[i]) return a[i] > m[i]
  }
  return true
}

/** Минимальная версия из диапазона `engines` вида `>=22.13.0`; `null`, если формат другой. */
export function minVersionFromRange(range) {
  const match = /^>=\s*(\d+(?:\.\d+){0,2})/.exec(range ?? '')
  return match ? match[1] : null
}

/** Хост и порт из URL подключения (`postgres://...`, `redis://...`); `null`, если URL невалиден. */
export function hostPortFromUrl(rawUrl, defaultPort) {
  try {
    const url = new URL(rawUrl)
    const port = url.port === '' ? defaultPort : Number.parseInt(url.port, 10)
    return { host: url.hostname, port }
  } catch {
    return null
  }
}

/** URL без пароля — для сообщений в консоли. */
export function maskUrl(rawUrl) {
  return rawUrl.replace(/:\/\/([^:/@]*):[^@]*@/, '://$1:***@')
}

/** Разбор аргументов CLI: известные флаги и список неизвестных. */
export function parseArgs(argv) {
  const known = new Set(['--no-docker', '--env-only', '--help', '-h'])
  const flags = new Set(argv.filter((arg) => known.has(arg)))
  // `pnpm bootstrap` — встроенная команда pnpm; в части версий она передаёт скрипту слово `setup` первым аргументом.
  const unknown = argv.filter((arg) => !known.has(arg) && arg !== 'setup')
  return {
    noDocker: flags.has('--no-docker'),
    envOnly: flags.has('--env-only'),
    help: flags.has('--help') || flags.has('-h'),
    unknown,
  }
}
