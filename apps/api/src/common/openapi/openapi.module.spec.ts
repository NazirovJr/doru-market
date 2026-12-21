import type { Server } from 'node:http'
import type { INestApplication } from '@nestjs/common'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OpenApiModule } from './openapi.module.js'

const TAGS_WITH_URL = /<(?:link|script)\b[^>]*https:\/\/[^>]*>/gu

describe('OpenApiModule', () => {
  let app: INestApplication

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [OpenApiModule] }).compile()
    const fastifyApp = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await fastifyApp.init()
    await fastifyApp.getHttpAdapter().getInstance().ready()
    app = fastifyApp
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await app.close()
  })

  const get = (path: string): request.Test => request(app.getHttpServer() as Server).get(path)

  it('GET /docs/json отдаёт спецификацию OpenAPI', async () => {
    const response = await get('/docs/json')
    expect(response.status).toBe(200)
    expect((response.body as { openapi: string }).openapi).toMatch(/^3\./u)
  })

  it('внешние файлы Swagger UI закреплены: точная версия, хеш содержимого', async () => {
    const response = await get('/docs')
    expect(response.status).toBe(200)
    const tags = response.text.match(TAGS_WITH_URL) ?? []
    expect(tags).toHaveLength(2)
    for (const tag of tags) {
      expect(tag).toMatch(/swagger-ui-dist@\d+\.\d+\.\d+\//u)
      expect(tag).toMatch(/integrity="sha384-[A-Za-z0-9+/]{64}"/u)
      expect(tag).toContain('crossorigin="anonymous"')
    }
  })

  it('CSP разрешает только эти файлы и встроенный скрипт со своим nonce', async () => {
    const responses = [await get('/docs'), await get('/docs')]
    const nonces = responses.map((response) => {
      const policy = String(response.headers['content-security-policy'])
      expect(policy).toContain("default-src 'none'")
      expect(policy).not.toMatch(/script-src[^;]*unsafe/u)
      const nonce = /script-src [^;]*'nonce-([^']+)'/u.exec(policy)?.[1] ?? ''
      expect(response.text).toContain(`<script nonce="${nonce}">`)
      return nonce
    })
    expect(new Set(nonces).size).toBe(2)
  })

  it('в production без ENABLE_API_DOCS обе страницы отвечают 404', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ENABLE_API_DOCS', undefined)
    expect((await get('/docs')).status).toBe(404)
    expect((await get('/docs/json')).status).toBe(404)
  })
})
