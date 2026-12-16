/**
 * Сканер маршрутов для генерации OpenAPI: читает метаданные Nest (`@Controller`, `@Get`/`@Post`...)
 * у всех `*.controller.ts`, не поднимая приложение (без БД и Redis). Описывает только пути и
 * методы; схемы тел и ответов в спецификацию попадают только там, где контроллер сам
 * зарегистрировал их через `getRegistry().registerPath(...)`.
 */
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { RequestMethod } from '@nestjs/common'

export interface DiscoveredRoute {
  readonly method: 'get' | 'post' | 'put' | 'patch' | 'delete' | 'options' | 'head'
  readonly path: string
  readonly controller: string
}

type AnyClass = (abstract new (...args: never[]) => unknown) & { readonly name: string }

const SRC_ROOT = path.resolve(import.meta.dirname, '..', '..')
const GLOBAL_PREFIX = 'api'
const DEFAULT_VERSION = '1'
const METHOD_NAMES: Record<number, DiscoveredRoute['method'] | undefined> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.DELETE]: 'delete',
  [RequestMethod.OPTIONS]: 'options',
  [RequestMethod.HEAD]: 'head',
}

function findControllerFiles(dir: string): string[] {
  const result: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      result.push(...findControllerFiles(full))
    } else if (entry.name.endsWith('.controller.ts')) {
      result.push(full)
    }
  }
  return result.sort()
}

function firstPath(value: unknown): string {
  const raw: unknown = Array.isArray(value) ? (value as unknown[])[0] : value
  return typeof raw === 'string' ? raw : ''
}

function firstVersion(value: unknown): string {
  const raw: unknown = Array.isArray(value) ? (value as unknown[])[0] : value
  return typeof raw === 'string' ? raw : DEFAULT_VERSION
}

function joinPath(...parts: string[]): string {
  const joined = parts
    .flatMap((p) => p.split('/'))
    .filter((p) => p.length > 0)
    .join('/')
  return `/${joined}`
}

/** `:id` -> `{id}` (синтаксис путей OpenAPI). */
function toOpenApiPath(p: string): string {
  return p.replace(/:([A-Za-z0-9_]+)/g, '{$1}')
}

function routesOfController(controller: AnyClass): DiscoveredRoute[] {
  const controllerPath: unknown = Reflect.getMetadata('path', controller)
  if (controllerPath === undefined) return []
  const controllerVersion: unknown = Reflect.getMetadata('__version__', controller)
  const proto = controller.prototype as Record<string, unknown>
  const routes: DiscoveredRoute[] = []
  for (const name of Object.getOwnPropertyNames(proto)) {
    const handler = proto[name]
    if (typeof handler !== 'function') continue
    const methodId: unknown = Reflect.getMetadata('method', handler)
    const method = typeof methodId === 'number' ? METHOD_NAMES[methodId] : undefined
    if (method === undefined) continue
    const handlerVersion: unknown = Reflect.getMetadata('__version__', handler)
    const full = joinPath(
      GLOBAL_PREFIX,
      `v${firstVersion(handlerVersion ?? controllerVersion)}`,
      firstPath(controllerPath),
      firstPath(Reflect.getMetadata('path', handler)),
    )
    routes.push({ method, path: toOpenApiPath(full), controller: controller.name })
  }
  return routes
}

export async function discoverRoutes(): Promise<DiscoveredRoute[]> {
  const modules = await Promise.all(
    findControllerFiles(SRC_ROOT).map(
      (file) => import(pathToFileURL(file).href) as Promise<Record<string, unknown>>,
    ),
  )
  return modules
    .flatMap((mod) => Object.values(mod))
    .filter((exported): exported is AnyClass => typeof exported === 'function')
    .flatMap((controller) => routesOfController(controller))
}
