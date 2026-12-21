import { randomBytes } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LocalObjectStorageAdapter } from './local-object-storage.adapter.js'

const BUCKET = 'onboarding-docs-spec'
const OPTIONS = { bucket: BUCKET, allowedMimeTypes: ['image/*', 'application/pdf'], maxSizeBytes: 1024 }
const TTL_SECONDS = 60
const KEY_BYTES = 32

function parseLink(url: string): { key: string; expires: number; signature: string } {
  const parsed = new URL(url, 'http://localhost')
  return {
    key: parsed.pathname.split('/').pop() ?? '',
    expires: Number(parsed.searchParams.get('expires')),
    signature: parsed.searchParams.get('signature') ?? '',
  }
}

async function uploadPdf(adapter: LocalObjectStorageAdapter, body = 'pdf-bytes'): Promise<string> {
  const buffer = Buffer.from(body)
  return (
    await adapter.upload({ buffer, mimeType: 'application/pdf', sizeBytes: buffer.byteLength }, OPTIONS)
  ).url
}

describe('LocalObjectStorageAdapter — временные ссылки', () => {
  it('выдаёт ссылку на загруженный файл и открывает его по подписи', async () => {
    const adapter = new LocalObjectStorageAdapter()
    const storedUrl = await uploadPdf(adapter)
    const link = adapter.createTemporaryLink({ storedUrl, bucket: BUCKET, ttlSeconds: TTL_SECONDS })
    expect(link?.contentType).toBe('application/pdf')
    const opened = await adapter.openTemporary({ bucket: BUCKET, ...parseLink(link?.url ?? '') })
    expect(opened?.body.toString()).toBe('pdf-bytes')
    expect(opened?.contentType).toBe('application/pdf')
  })

  it('не подписывает URL вне своего каталога и не-file URL', () => {
    const adapter = new LocalObjectStorageAdapter()
    for (const storedUrl of [
      'file:///etc/passwd',
      `storage://${BUCKET}/../../etc/passwd`,
      'storage://other/a.pdf',
      'https://example.com/a.pdf',
      'javascript:alert(1)',
    ]) {
      expect(adapter.createTemporaryLink({ storedUrl, bucket: BUCKET, ttlSeconds: TTL_SECONDS })).toBeNull()
    }
  })

  it('отказывает при чужой подписи, истёкшем сроке и подделанном ключе', async () => {
    const adapter = new LocalObjectStorageAdapter()
    const link = adapter.createTemporaryLink({
      storedUrl: await uploadPdf(adapter),
      bucket: BUCKET,
      ttlSeconds: TTL_SECONDS,
    })
    const parsed = parseLink(link?.url ?? '')
    expect(
      await adapter.openTemporary({
        bucket: BUCKET,
        ...parsed,
        signature: '0'.repeat(parsed.signature.length),
      }),
    ).toBeNull()
    expect(await adapter.openTemporary({ bucket: BUCKET, ...parsed, key: '../../etc/passwd' })).toBeNull()
    const expired = adapter.createTemporaryLink({
      storedUrl: await uploadPdf(adapter),
      bucket: BUCKET,
      ttlSeconds: -1,
    })
    expect(await adapter.openTemporary({ bucket: BUCKET, ...parseLink(expired?.url ?? '') })).toBeNull()
    expect(await adapter.openTemporary({ bucket: BUCKET, ...parsed, expires: Number.NaN })).toBeNull()
  })

  it('адрес файла не раскрывает путь на сервере', async () => {
    expect(await uploadPdf(new LocalObjectStorageAdapter())).toMatch(
      new RegExp(`^storage://${BUCKET}/[0-9a-f-]{36}\\.pdf$`, 'u'),
    )
  })

  it('ссылка с другим ключом подписи не открывается', async () => {
    const issuer = new LocalObjectStorageAdapter()
    const link = issuer.createTemporaryLink({
      storedUrl: await uploadPdf(issuer),
      bucket: BUCKET,
      ttlSeconds: TTL_SECONDS,
    })
    expect(
      await new LocalObjectStorageAdapter().openTemporary({ bucket: BUCKET, ...parseLink(link?.url ?? '') }),
    ).toBeNull()
  })

  it('небезопасные типы (svg) хранит как octet-stream', async () => {
    const adapter = new LocalObjectStorageAdapter()
    const buffer = Buffer.from('<svg/>')
    const { url } = await adapter.upload(
      { buffer, mimeType: 'image/svg+xml', sizeBytes: buffer.byteLength },
      OPTIONS,
    )
    expect(
      adapter.createTemporaryLink({ storedUrl: url, bucket: BUCKET, ttlSeconds: TTL_SECONDS })?.contentType,
    ).toBe('application/octet-stream')
  })
})

describe('LocalObjectStorageAdapter — настраиваемый каталог', () => {
  it('пишет в rootDir; ссылка одного экземпляра открывается другим с тем же ключом', async () => {
    const root = await mkdtemp(join(tmpdir(), 'local-storage-spec-'))
    try {
      const signingKey = randomBytes(KEY_BYTES)
      const issuer = new LocalObjectStorageAdapter(root, signingKey)
      const storedUrl = await uploadPdf(issuer, 'persisted')
      expect(await readdir(join(root, BUCKET))).toHaveLength(1)

      const link = issuer.createTemporaryLink({ storedUrl, bucket: BUCKET, ttlSeconds: TTL_SECONDS })
      const opened = await new LocalObjectStorageAdapter(root, signingKey).openTemporary({
        bucket: BUCKET,
        ...parseLink(link?.url ?? ''),
      })
      expect(opened?.body.toString()).toBe('persisted')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('старые записи с file:// открываются, но только из своего каталога', async () => {
    const root = await mkdtemp(join(tmpdir(), 'local-storage-spec-'))
    try {
      const adapter = new LocalObjectStorageAdapter(root)
      const fileName = (await uploadPdf(adapter)).split('/').pop() ?? ''
      const linkFor = (dir: string): unknown =>
        adapter.createTemporaryLink({
          storedUrl: `file://${join(dir, BUCKET, fileName)}`,
          bucket: BUCKET,
          ttlSeconds: TTL_SECONDS,
        })
      expect(linkFor(root)).not.toBeNull()
      expect(linkFor(tmpdir())).toBeNull()
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
