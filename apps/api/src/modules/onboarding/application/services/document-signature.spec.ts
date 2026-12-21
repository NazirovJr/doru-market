import { describe, expect, it } from 'vitest'
import { detectDocumentMimeType } from './document-signature.js'

describe('detectDocumentMimeType', () => {
  it.each([
    ['application/pdf', '%PDF-1.7\n'],
    ['image/png', '\x89PNG\r\n\x1a\n....'],
    ['image/jpeg', '\xff\xd8\xff\xe0....'],
    ['image/gif', 'GIF89a....'],
    ['image/webp', 'RIFF\x10\x00\x00\x00WEBPVP8 '],
  ])('узнаёт %s', (mimeType, content) => {
    expect(detectDocumentMimeType(Buffer.from(content, 'latin1'))).toBe(mimeType)
  })

  it.each([
    ['html', '<!doctype html><script>alert(1)</script>'],
    ['svg', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['elf', '\x7fELF\x02\x01'],
    ['RIFF, но не webp', 'RIFF\x10\x00\x00\x00WAVEfmt '],
    ['обрезанная сигнатура', '%PD'],
    ['сигнатура не в начале', '<html>%PDF-1.4'],
    ['пустой файл', ''],
  ])('отклоняет %s', (_name, content) => {
    expect(detectDocumentMimeType(Buffer.from(content, 'latin1'))).toBeNull()
  })
})
