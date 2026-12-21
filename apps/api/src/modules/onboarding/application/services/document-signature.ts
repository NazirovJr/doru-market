/** Тип документа по первым байтам файла: заявленному клиентом MIME верить нельзя (HTML с типом `image/png`). */
const ASCII = 'latin1'
const RIFF_TYPE_OFFSET = 8

interface DocumentSignature {
  readonly mimeType: string
  readonly parts: readonly { readonly offset: number; readonly bytes: Buffer }[]
}

const startsWith = (mimeType: string, text: string): DocumentSignature => ({
  mimeType,
  parts: [{ offset: 0, bytes: Buffer.from(text, ASCII) }],
})

const SIGNATURES: readonly DocumentSignature[] = [
  startsWith('application/pdf', '%PDF-'),
  startsWith('image/png', '\x89PNG\r\n\x1a\n'),
  startsWith('image/jpeg', '\xff\xd8\xff'),
  startsWith('image/gif', 'GIF87a'),
  startsWith('image/gif', 'GIF89a'),
  {
    mimeType: 'image/webp',
    parts: [
      { offset: 0, bytes: Buffer.from('RIFF', ASCII) },
      { offset: RIFF_TYPE_OFFSET, bytes: Buffer.from('WEBP', ASCII) },
    ],
  },
]

/** `null` — содержимое не похоже ни на один разрешённый тип документа. */
export function detectDocumentMimeType(buffer: Buffer): string | null {
  const found = SIGNATURES.find((signature) =>
    signature.parts.every(({ offset, bytes }) =>
      buffer.subarray(offset, offset + bytes.length).equals(bytes),
    ),
  )
  return found?.mimeType ?? null
}
