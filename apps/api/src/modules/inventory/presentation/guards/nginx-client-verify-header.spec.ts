/**
 * Регрессия аудита M3: `PharmacyApiKeyGuard` верит `X-SSL-Client-Verify`, поэтому граничный nginx обязан
 * сам задавать этот заголовок в каждом location, ведущем в API. Пропущенная строка = клиент подделает mTLS.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const CONF_DIR = new URL('../../../../../../../infra/docker/nginx/conf.d/', import.meta.url)
const HEADER_LINE = 'proxy_set_header X-SSL-Client-Verify $ssl_client_verify;'

function apiLocations(file: string): string[] {
  const conf = readFileSync(fileURLToPath(new URL(file, CONF_DIR)), 'utf8')
  return [...conf.matchAll(/location [^{]*\{[^}]*\}/g)]
    .map(([block]) => block)
    .filter((b) => b.includes('api_upstream'))
}

describe('nginx: X-SSL-Client-Verify не приходит от клиента', () => {
  it.each(['api-locations.inc', '01-tls.conf.disabled'])(
    '%s — заголовок задан в каждом location API',
    (file) => {
      const locations = apiLocations(file)
      expect(locations.length).toBeGreaterThan(0)
      expect(locations.filter((block) => !block.includes(HEADER_LINE))).toEqual([])
    },
  )
})
