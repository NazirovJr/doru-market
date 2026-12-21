#!/usr/bin/env node
/**
 * `pnpm bootstrap` — локальный старт одной командой (Linux/macOS/Windows, только Node).
 *
 * Шаги: проверка Node/pnpm/docker -> недостающие `.env` из `.env.example` (+ JWT-ключи для api и compose) ->
 * Postgres и Redis (docker compose) и ожидание их порта -> миграции мигратором -> сборка пакетов ->
 * сид демо-данных. Повторный запуск безопасен: существующие `.env` не перезаписываются
 * (пустые JWT-ключи дополняются), миграции и сид идемпотентны.
 *
 * `--no-docker` — Postgres и Redis уже запущены, docker не нужен и не проверяется. Адреса берутся
 * из переменных окружения (`MIGRATOR_DATABASE_URL`, `DATABASE_URL`, `REDIS_URL`), иначе из `apps/api/.env`.
 * `--env-only` — только создать недостающие `.env`; этого достаточно перед `pnpm docker:up`.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import {
  buildNewEnv,
  fillMissingEnv,
  hostPortFromUrl,
  isVersionAtLeast,
  jwtEnvValues,
  minVersionFromRange,
  parseArgs,
  parseEnv,
} from './setup-lib.mjs'

const require = createRequire(import.meta.url)
const { generateJwtKeyPair } = require('../data/generate-jwt-keys.cjs')

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const COMPOSE_FILE = 'infra/docker/docker-compose.yml'
// infra/docker/.env читает docker compose; он создаётся и с --no-docker, чтобы `pnpm docker:up` работал позже.
const ENV_DIRS = ['apps/api', 'apps/worker', 'apps/web', 'apps/pharmacy', 'apps/admin', 'infra/docker']
const ENV_DIRS_WITH_JWT = ['apps/api', 'infra/docker']
const DEFAULT_POSTGRES_PORT = 5432
const DEFAULT_REDIS_PORT = 6379
const PORT_WAIT_TIMEOUT_MS = 120_000
const PORT_POLL_MS = 1_000
const TCP_PROBE_TIMEOUT_MS = 1_500
const IS_WINDOWS = process.platform === 'win32'

class SetupError extends Error {
  constructor(message, hint) {
    super(message)
    this.hint = hint
  }
}

const log = (message) => console.log(`[setup] ${message}`)
const step = (title) => console.log(`\n[setup] ${title}`)

function run(command, args, { env, allowFail = false, capture = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: REPO_ROOT,
    env: { ...process.env, ...env },
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    shell: IS_WINDOWS, // pnpm/docker — .cmd/.exe-шимы, без shell Windows их не находит
  })
  if (result.error && !allowFail) throw result.error
  return result
}

function checkTooling(noDocker) {
  step('Проверка окружения')
  const pkg = JSON.parse(readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'))
  const nodeMin = minVersionFromRange(pkg.engines?.node)
  if (nodeMin && !isVersionAtLeast(process.versions.node, nodeMin)) {
    throw new SetupError(
      `Node ${process.versions.node} старше требуемого ${nodeMin}.`,
      `Установите Node ${nodeMin}+ (nvm install ${nodeMin.split('.')[0]} / https://nodejs.org) и повторите.`,
    )
  }
  const pnpm = run('pnpm', ['--version'], { allowFail: true, capture: true })
  if (pnpm.status !== 0) {
    throw new SetupError('pnpm не найден.', 'Выполните `corepack enable` (или `npm i -g pnpm`) и повторите.')
  }
  const pnpmMin = minVersionFromRange(pkg.engines?.pnpm)
  if (pnpmMin && !isVersionAtLeast(pnpm.stdout.trim(), pnpmMin)) {
    throw new SetupError(
      `pnpm ${pnpm.stdout.trim()} старше требуемого ${pnpmMin}.`,
      'Выполните `corepack prepare pnpm@latest --activate` или `npm i -g pnpm`.',
    )
  }
  log(`Node ${process.versions.node}, pnpm ${pnpm.stdout.trim()}`)
  if (noDocker) return log('Docker пропущен (--no-docker): Postgres и Redis должны быть уже запущены.')
  const docker = run('docker', ['compose', 'version'], { allowFail: true, capture: true })
  if (docker.status !== 0) {
    throw new SetupError(
      'docker compose не найден.',
      'Установите Docker (Desktop или Engine + compose-плагин) либо поднимите Postgres и Redis сами и запустите `pnpm bootstrap --no-docker`.',
    )
  }
  log(docker.stdout.trim())
}

function ensureEnvFiles() {
  step('Файлы .env')
  const keys = jwtEnvValues(generateJwtKeyPair())
  for (const dir of ENV_DIRS) {
    const example = path.join(REPO_ROOT, dir, '.env.example')
    const target = path.join(REPO_ROOT, dir, '.env')
    if (!existsSync(example)) continue
    const needsJwt = ENV_DIRS_WITH_JWT.includes(dir)
    const extra = needsJwt ? keys : {}
    if (!existsSync(target)) {
      writeFileSync(target, buildNewEnv(readFileSync(example, 'utf8'), extra))
      log(`${dir}/.env создан из .env.example${needsJwt ? ' (+ новые JWT-ключи)' : ''}`)
      continue
    }
    const filled = needsJwt ? fillMissingEnv(readFileSync(target, 'utf8'), extra) : null
    if (filled === null) {
      log(`${dir}/.env уже есть — не трогаю`)
    } else {
      writeFileSync(target, filled)
      log(`${dir}/.env уже есть — дописаны только пустые JWT-ключи, остальное не тронуто`)
    }
  }
}

/** Значение переменной: окружение процесса важнее `apps/api/.env`. */
function resolveVar(name) {
  if (process.env[name]) return process.env[name]
  const envPath = path.join(REPO_ROOT, 'apps/api/.env')
  return existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')).get(name) : undefined
}

function probePort({ host, port }) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    const done = (ok) => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(TCP_PROBE_TIMEOUT_MS, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

async function waitForPort(label, target, hint) {
  const deadline = Date.now() + PORT_WAIT_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (await probePort(target)) return log(`${label} отвечает на ${target.host}:${target.port}`)
    await new Promise((resolve) => setTimeout(resolve, PORT_POLL_MS))
  }
  throw new SetupError(
    `${label} не отвечает на ${target.host}:${target.port} за ${PORT_WAIT_TIMEOUT_MS / 1000} с.`,
    hint,
  )
}

async function startInfra(noDocker) {
  step(noDocker ? 'Ожидание уже запущенных Postgres и Redis' : 'Postgres и Redis (docker compose)')
  if (!noDocker) {
    const up = run('docker', ['compose', '-f', COMPOSE_FILE, 'up', '-d', '--wait', 'postgres', 'redis'], {
      allowFail: true,
    })
    if (up.status !== 0) {
      throw new SetupError(
        'docker compose не смог поднять postgres/redis.',
        'Проверьте, что демон Docker запущен и порты 5432/6379 свободны (другой порт — POSTGRES_PORT/REDIS_PORT в infra/docker/.env и тот же в apps/api/.env; `docker ps`, `docker compose -f infra/docker/docker-compose.yml logs postgres`).',
      )
    }
  }
  const dbUrl = resolveVar('MIGRATOR_DATABASE_URL') ?? resolveVar('DATABASE_URL')
  const redisUrl = resolveVar('REDIS_URL')
  const db = dbUrl && hostPortFromUrl(dbUrl, DEFAULT_POSTGRES_PORT)
  const redis = redisUrl && hostPortFromUrl(redisUrl, DEFAULT_REDIS_PORT)
  if (!db || !redis) {
    throw new SetupError(
      'Не удалось определить адреса Postgres/Redis.',
      'Проверьте DATABASE_URL и REDIS_URL в apps/api/.env.',
    )
  }
  const hint = noDocker
    ? 'Запустите Postgres и Redis или поправьте адреса в apps/api/.env (MIGRATOR_DATABASE_URL, REDIS_URL).'
    : 'Посмотрите `docker compose -f infra/docker/docker-compose.yml ps`.'
  await waitForPort('Postgres', db, hint)
  await waitForPort('Redis', redis, hint)
}

function runPnpm(title, args, hint, env) {
  step(title)
  const result = run('pnpm', args, { allowFail: true, env })
  if (result.status !== 0) throw new SetupError(`Команда не удалась: pnpm ${args.join(' ')}`, hint)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(
      'Использование: pnpm bootstrap [--no-docker | --env-only]\n  --no-docker  Postgres и Redis уже запущены, docker не используется\n  --env-only   только создать недостающие .env (например, перед `pnpm docker:up`)',
    )
    return
  }
  if (args.unknown.length > 0) {
    throw new SetupError(
      `Неизвестные аргументы: ${args.unknown.join(' ')}`,
      'Допустимы только --no-docker и --env-only.',
    )
  }
  if (args.envOnly) return ensureEnvFiles()
  checkTooling(args.noDocker)
  ensureEnvFiles()
  await startInfra(args.noDocker)
  runPnpm(
    'Миграции БД (мигратор)',
    ['db:migrate'],
    'Проверьте MIGRATOR_DATABASE_URL в apps/api/.env: роль dorutj_migrator, пароль и имя БД должны совпадать с вашим Postgres.',
  )
  runPnpm(
    'Сборка пакетов',
    ['exec', 'turbo', 'run', 'build', '--filter=@dorutj/api^...', '--filter=@dorutj/worker^...'],
    'Смотрите ошибку выше; после исправления повторите `pnpm bootstrap` (миграции идемпотентны).',
  )
  runPnpm(
    'Сид демо-данных',
    ['db:seed'],
    'Убедитесь, что миграции применены к той же БД, что в DATABASE_URL (apps/api/.env), и повторите `pnpm bootstrap`.',
    // Сид пишет по строке на каждый уже существующий препарат на debug-уровне — в консоли это шум.
    process.env.LOG_LEVEL ? undefined : { LOG_LEVEL: 'info' },
  )
  console.log('\n[setup] Готово. Запуск: pnpm dev')
  console.log(
    '[setup] web http://localhost:5173 | pharmacy http://localhost:5174 | admin http://localhost:5175 | api http://localhost:3000',
  )
  console.log('[setup] Вход в демо: OTP 000000 (телефоны — в README, «Быстрый старт»)')
}

main().catch((error) => {
  console.error(`\n[setup] ОШИБКА: ${error.message}`)
  if (error.hint) console.error(`[setup] Что сделать: ${error.hint}`)
  process.exit(1)
})
