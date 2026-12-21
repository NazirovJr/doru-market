/**
 * `OpenApiModule` (EP-01, DTJ-021) — серверная раздача OpenAPI-документации
 * в dev/test/staging (за `ENABLE_API_DOCS=true` в production).
 *
 * Маршруты:
 *   - `GET /api/docs/json` — сырой JSON (валидный OpenAPI 3.1).
 *   - `GET /api/docs` — Swagger UI (статический HTML, ссылающийся на JSON).
 *
 * **SRS-API-061:** оба маршрута возвращают `404` (НЕ `403`, чтобы не
 * раскрывать факт существования) в production без явного ENV-флага
 * `ENABLE_API_DOCS=true`.
 */
import { randomBytes } from 'node:crypto'
import {
  Controller,
  Get,
  NotFoundException,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Module,
  Res,
  UseGuards,
} from '@nestjs/common'
import { type FastifyReply } from 'fastify'
import { buildOpenApiDocument } from './openapi.builder.js'

const NONCE_BYTES = 16

/**
 * Версия и хеши закреплены: страница открыта на домене API, поэтому подменённый на CDN скрипт выполнился бы с правами
 * этого домена. При смене версии пересчитать хеши: `openssl dgst -sha384 -binary <файл> | openssl base64 -A`.
 */
const SWAGGER_UI_BASE_URL = 'https://unpkg.com/swagger-ui-dist@5.36.0'
const SWAGGER_UI_CSS_URL = `${SWAGGER_UI_BASE_URL}/swagger-ui.css`
const SWAGGER_UI_CSS_INTEGRITY = 'sha384-z/AtSaOHGn5MJ5auAHXUypohywlIWLBZo1jeGmhdpVIbCnFhxAH92cwdV41oyINc'
const SWAGGER_UI_JS_URL = `${SWAGGER_UI_BASE_URL}/swagger-ui-bundle.js`
const SWAGGER_UI_JS_INTEGRITY = 'sha384-fUpRgC19yPykTqzdrUbdAg8NTiu16NEKf9U12J+IJWCg8/1mEI8f2+PEIz60Wyd+'

@Injectable()
class ApiDocsAccessGuard implements CanActivate {
  canActivate(_context: ExecutionContext): boolean {
    const isProduction = process.env.NODE_ENV === 'production'
    const enabled = process.env.ENABLE_API_DOCS === 'true'
    if (isProduction && !enabled) {
      throw new NotFoundException('API docs disabled in production without ENABLE_API_DOCS')
    }
    return true
  }
}

@Controller({ path: 'docs' })
@UseGuards(ApiDocsAccessGuard)
class ApiDocsController {
  @Get('json')
  getJson(@Res() reply: FastifyReply): void {
    const doc = buildOpenApiDocument()
    reply.header('content-type', 'application/json; charset=utf-8')
    reply.send(JSON.stringify(doc, null, 2))
  }

  @Get()
  getUi(@Res() reply: FastifyReply): void {
    const nonce = randomBytes(NONCE_BYTES).toString('base64')
    reply.header('content-type', 'text/html; charset=utf-8')
    reply.header('content-security-policy', buildDocsCsp(nonce))
    reply.send(renderSwaggerHtml(nonce))
  }
}

/** Общая политика `default-src 'self'` не пустила бы Swagger UI; здесь разрешены ровно два его файла и один скрипт. */
function buildDocsCsp(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src ${SWAGGER_UI_JS_URL} 'nonce-${nonce}'`,
    // Swagger UI сам проставляет атрибуты style, без 'unsafe-inline' разметка ломается.
    `style-src ${SWAGGER_UI_CSS_URL} 'unsafe-inline'`,
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
}

function renderSwaggerHtml(nonce: string): string {
  // Минимальный standalone HTML, ссылающийся на /api/docs/json. Полноценный
  // Swagger UI — зона EP-19 (CDN unpkg), здесь — минимальный reference UI.
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>DoruTJ API — Docs</title>
    <link
      rel="stylesheet"
      href="${SWAGGER_UI_CSS_URL}"
      integrity="${SWAGGER_UI_CSS_INTEGRITY}"
      crossorigin="anonymous"
    />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script
      src="${SWAGGER_UI_JS_URL}"
      integrity="${SWAGGER_UI_JS_INTEGRITY}"
      crossorigin="anonymous"
    ></script>
    <script nonce="${nonce}">
      window.onload = () => {
        window.ui = SwaggerUIBundle({ url: '/api/docs/json', dom_id: '#swagger-ui' });
      };
    </script>
  </body>
</html>`
}

// Re-export вложенной guard-функции для unit-тестов.
export { ApiDocsAccessGuard }

@Module({
  controllers: [ApiDocsController],
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- NestJS-модуль: пустое тело класса — его контракт, вся конфигурация в декораторе @Module(...) выше.
export class OpenApiModule {}
