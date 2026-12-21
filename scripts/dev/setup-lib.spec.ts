/**
 * Тесты чистой логики `scripts/dev/setup-lib.mjs`: генерация и слияние `.env`, версии, разбор URL.
 */
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import {
  applyEnvValues,
  buildNewEnv,
  fillMissingEnv,
  hostPortFromUrl,
  isVersionAtLeast,
  jwtEnvValues,
  maskUrl,
  minVersionFromRange,
  parseArgs,
  parseEnv,
} from './setup-lib.mjs'

const require = createRequire(import.meta.url)
const { generateJwtKeyPair } = require('../data/generate-jwt-keys.cjs') as {
  generateJwtKeyPair: () => { privateKey: string; publicKey: string; kid: string }
}

const EXAMPLE = [
  '# комментарий с JWT_PRIVATE_KEY=не-трогать',
  'PORT=3000',
  'JWT_PRIVATE_KEY=',
  'JWT_PUBLIC_KEY=',
  'JWT_KID=v1',
  '',
].join('\n')

describe('parseEnv', () => {
  it('пропускает комментарии, снимает кавычки и разворачивает \\n в двойных кавычках', () => {
    const env = parseEnv('# c\nA=1\nB="x\\ny"\nC=\'z\'\nexport D = 4\n')
    expect(env.get('A')).toBe('1')
    expect(env.get('B')).toBe('x\ny')
    expect(env.get('C')).toBe('z')
    expect(env.get('D')).toBe('4')
    expect(env.size).toBe(4)
  })
})

describe('генерация и слияние .env', () => {
  const pair = generateJwtKeyPair()

  it('сгенерированная пара — однострочные PEM-значения с литералами \\n', () => {
    expect(pair.privateKey).toContain('-----BEGIN PRIVATE KEY-----\\n')
    expect(pair.privateKey).not.toContain('\n')
    expect(pair.publicKey).toContain('-----BEGIN PUBLIC KEY-----\\n')
  })

  it('buildNewEnv подставляет ключи в пример, сохраняя комментарии и прочие строки', () => {
    const text = buildNewEnv(EXAMPLE, jwtEnvValues(pair))
    const env = parseEnv(text)
    expect(text).toContain('# комментарий с JWT_PRIVATE_KEY=не-трогать')
    expect(env.get('PORT')).toBe('3000')
    expect(env.get('JWT_PRIVATE_KEY')).toBe(pair.privateKey.replace(/\\n/g, '\n'))
    expect(env.get('JWT_PUBLIC_KEY')).toContain('BEGIN PUBLIC KEY')
    expect(env.get('JWT_KID')).toBe('v1')
  })

  it('без дополнительных значений пример копируется как есть', () => {
    expect(buildNewEnv(EXAMPLE)).toBe(EXAMPLE)
  })

  it('отсутствующие в примере ключи дописываются в конец', () => {
    const text = applyEnvValues('PORT=1\n', { NEW_KEY: 'v' }, { onlyEmpty: false })
    expect(text).toBe('PORT=1\nNEW_KEY=v\n')
  })

  it('fillMissingEnv не перезаписывает заданные значения и заполняет пустые', () => {
    const existing = 'PORT=1\nJWT_PRIVATE_KEY=мой-ключ\nJWT_PUBLIC_KEY=\n'
    const text = fillMissingEnv(existing, jwtEnvValues(pair))
    const env = parseEnv(text ?? '')
    expect(env.get('JWT_PRIVATE_KEY')).toBe('мой-ключ')
    expect(env.get('JWT_PUBLIC_KEY')).toContain('BEGIN PUBLIC KEY')
    expect(env.get('JWT_KID')).toBe('v1')
    expect(env.get('PORT')).toBe('1')
  })

  it('fillMissingEnv возвращает null, когда всё уже задано', () => {
    const full = buildNewEnv(EXAMPLE, jwtEnvValues(pair))
    expect(fillMissingEnv(full, jwtEnvValues(generateJwtKeyPair()))).toBeNull()
  })

  it('сохраняет CRLF-переводы строк', () => {
    const text = buildNewEnv('A=\r\nB=2\r\n', { A: '1' })
    expect(text).toBe('A=1\r\nB=2\r\n')
  })
})

describe('версии', () => {
  it('сравнивает по компонентам', () => {
    expect(isVersionAtLeast('22.13.0', '22.13.0')).toBe(true)
    expect(isVersionAtLeast('v24.1.0', '22.13.0')).toBe(true)
    expect(isVersionAtLeast('22.12.9', '22.13.0')).toBe(false)
    expect(isVersionAtLeast('20.0.0', '22')).toBe(false)
  })

  it('достаёт минимум из диапазона engines', () => {
    expect(minVersionFromRange('>=22.13.0')).toBe('22.13.0')
    expect(minVersionFromRange('>=10')).toBe('10')
    expect(minVersionFromRange('^22')).toBeNull()
    expect(minVersionFromRange(undefined)).toBeNull()
  })
})

describe('URL и аргументы', () => {
  it('hostPortFromUrl подставляет порт по умолчанию и отвергает мусор', () => {
    expect(hostPortFromUrl('postgres://u:p@db.local:6543/x', 5432)).toEqual({ host: 'db.local', port: 6543 })
    expect(hostPortFromUrl('redis://:pw@localhost/0', 6379)).toEqual({ host: 'localhost', port: 6379 })
    expect(hostPortFromUrl('не url', 5432)).toBeNull()
  })

  it('maskUrl прячет пароль', () => {
    expect(maskUrl('postgres://user:secret@h:5432/db')).toBe('postgres://user:***@h:5432/db')
  })

  it('parseArgs различает флаги и неизвестные аргументы', () => {
    expect(parseArgs(['--no-docker'])).toEqual({ noDocker: true, envOnly: false, help: false, unknown: [] })
    expect(parseArgs(['--env-only']).envOnly).toBe(true)
    expect(parseArgs(['--help']).help).toBe(true)
    expect(parseArgs(['--nodocker']).unknown).toEqual(['--nodocker'])
  })
})
