import Fastify from 'fastify'
import { describe, expect, it } from 'vitest'
import { isTrustedProxy } from './trusted-proxy.js'

const PROXY = '172.18.0.5'
const CLIENT = '198.51.100.10'

async function resolve(remoteAddress: string, headers: Record<string, string>): Promise<unknown> {
  const app = Fastify({ trustProxy: isTrustedProxy })
  app.get('/', (request) => ({ ip: request.ip, protocol: request.protocol }))
  const response = await app.inject({ method: 'GET', url: '/', remoteAddress, headers })
  await app.close()
  return response.json()
}

describe('isTrustedProxy', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.18.0.5', '192.168.1.1', '::1', 'fd00::1', '::ffff:172.18.0.5'])(
    'сосед с приватного адреса %s доверенный',
    (address) => {
      expect(isTrustedProxy(address, 0)).toBe(true)
    },
  )

  it.each(['198.51.100.10', '172.32.0.1', '2001:db8::1', '::ffff:198.51.100.10', 'not-an-ip', ''])(
    'адресу %s не доверяем',
    (address) => {
      expect(isTrustedProxy(address, 0)).toBe(false)
    },
  )

  it('второму хопу и сокету без адреса не доверяем', () => {
    expect(isTrustedProxy(PROXY, 1)).toBe(false)
    expect(isTrustedProxy(undefined, 0)).toBe(false)
  })

  it('за nginx request.ip и protocol берутся из заголовков nginx', async () => {
    const headers = { 'x-forwarded-for': CLIENT, 'x-forwarded-proto': 'https' }
    expect(await resolve(PROXY, headers)).toEqual({ ip: CLIENT, protocol: 'https' })
  })

  it('левый элемент X-Forwarded-For, присланный клиентом, не подменяет IP — даже если клиент в приватной сети', async () => {
    expect(await resolve(PROXY, { 'x-forwarded-for': `203.0.113.99, ${CLIENT}` })).toMatchObject({
      ip: CLIENT,
    })
    expect(await resolve(PROXY, { 'x-forwarded-for': '203.0.113.99, 10.0.0.7' })).toMatchObject({
      ip: '10.0.0.7',
    })
  })

  it('прямой запрос из интернета в обход nginx: заголовки игнорируются', async () => {
    const headers = { 'x-forwarded-for': '203.0.113.99', 'x-forwarded-proto': 'https' }
    expect(await resolve(CLIENT, headers)).toEqual({ ip: CLIENT, protocol: 'http' })
  })
})
