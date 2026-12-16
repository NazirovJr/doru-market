/**
 * `OpenApiBuilder` (EP-01, DTJ-021, SRS-API-060/061/062) — единый источник
 * правды для OpenAPI 3.1 спецификации (`docs/api/openapi.json`).
 *
 * Использует `@asteasolutions/zod-to-openapi` (мост Zod→OpenAPI). Каждый
 * последующий контроллер регистрирует СВОИ Zod DTO через
 * `registry.registerPath(...)` в момент `bootstrap'а` модуля.
 *
 * **`buildOpenApiDocument()`** — собирает финальный документ. Возвращает
 * пустую спеку с метаданными проекта, если ни один путь не зарегистрирован
 * (для DTJ-021 это валидный граничный случай: ни одного эндпоинта ещё нет).
 */
import { OpenApiGeneratorV3, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi'
import type { DiscoveredRoute } from './route-scanner.js'

export interface ProjectMetadata {
  title: string
  version: string
  description: string
  serverUrl: string
}

const PROJECT_METADATA: ProjectMetadata = {
  title: 'DoruTJ API',
  version: '0.1.0',
  description: 'DoruTJ — единый API для заказа и доставки лекарств в Таджикистане.',
  serverUrl: 'http://localhost:3000',
}

const registry = new OpenAPIRegistry()

/** Singleton-реестр путей/схем, доступный из любого модуля через `getRegistry()`. */
export function getRegistry(): OpenAPIRegistry {
  return registry
}

/** Регистрирует маршруты, найденные сканером контроллеров (пути и методы без схем). */
export function registerDiscoveredRoutes(routes: readonly DiscoveredRoute[]): void {
  for (const route of routes) {
    registry.registerPath({
      method: route.method,
      path: route.path,
      tags: [route.controller],
      responses: { '200': { description: 'OK' } },
    })
  }
}

/**
 * Дописывает описание path-параметров (`{id}`) в операции: zod-to-openapi v7 не распознаёт
 * объекты zod 4 в `request.params`, поэтому параметры добавляются после генерации.
 */
function addPathParameters(doc: ReturnType<OpenApiGeneratorV3['generateDocument']>): void {
  for (const [route, item] of Object.entries(doc.paths)) {
    const names = [...route.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1])
    if (names.length === 0) continue
    for (const operation of Object.values(item as Record<string, { parameters?: unknown[] }>)) {
      operation.parameters = names.map((name) => ({
        name,
        in: 'path',
        required: true,
        schema: { type: 'string' },
      }))
    }
  }
}

export function buildOpenApiDocument(): ReturnType<OpenApiGeneratorV3['generateDocument']> {
  const generator = new OpenApiGeneratorV3(registry.definitions)
  const doc = generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: PROJECT_METADATA.title,
      version: PROJECT_METADATA.version,
      description: PROJECT_METADATA.description,
    },
    servers: [{ url: PROJECT_METADATA.serverUrl, description: 'local' }],
  })
  addPathParameters(doc)
  return doc
}
