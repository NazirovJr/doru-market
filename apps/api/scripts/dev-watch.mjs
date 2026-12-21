#!/usr/bin/env node
/**
 * `pnpm dev` для api: `nest build --watch` + переписывание алиасов `@/...` + перезапуск.
 *
 * `nest start --watch` запускает `dist/main.js` сразу после эмита tsc и не даёт
 * выполнить постбилд-шаг `rewrite-dist-aliases.mjs`, поэтому Node ESM падал с
 * `ERR_MODULE_NOT_FOUND '@/common'`. Здесь после каждой успешной компиляции
 * («Found 0 errors») алиасы переписываются, и только потом сервер (пере)запускается.
 */

import { spawn, spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const SUCCESS_LINE = /Found 0 errors?\. Watching for file changes/u
const isWindows = process.platform === 'win32'

let server = null

function runNodeScript(script) {
  spawnSync(process.execPath, [join(appDir, 'scripts', script)], { cwd: appDir, stdio: 'inherit' })
}

function startServer() {
  server = spawn(process.execPath, ['--enable-source-maps', 'dist/main.js'], { cwd: appDir, stdio: 'inherit' })
  server.on('exit', () => {
    server = null
  })
}

function restartServer() {
  runNodeScript('rewrite-dist-aliases.mjs')
  if (server === null) {
    startServer()
    return
  }
  const previous = server
  previous.once('exit', startServer)
  previous.kill('SIGTERM')
}

runNodeScript('clean-build-cache.mjs')

const compiler = spawn(isWindows ? 'pnpm.cmd' : 'pnpm', ['exec', 'nest', 'build', '--watch', '--preserveWatchOutput'], {
  cwd: appDir,
  stdio: ['inherit', 'pipe', 'inherit'],
  shell: isWindows,
})

let buffered = ''
compiler.stdout.on('data', (chunk) => {
  process.stdout.write(chunk)
  buffered += chunk.toString()
  const lines = buffered.split(/\r?\n/u)
  buffered = lines.pop() ?? ''
  if (lines.some((line) => SUCCESS_LINE.test(line))) restartServer()
})

function shutdown() {
  server?.kill('SIGTERM')
  compiler.kill('SIGTERM')
  process.exit(0)
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, shutdown)
// Не оставлять осиротевший сервер на порту 3000, если наш процесс завершается иначе.
process.on('exit', () => server?.kill('SIGTERM'))
compiler.on('exit', (code) => {
  server?.kill('SIGTERM')
  process.exit(code ?? 0)
})
