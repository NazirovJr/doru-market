import { describe, expect, it, vi } from 'vitest'
import { PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common'
import { ForbiddenError } from '@dorutj/contracts'
import type { ObjectStoragePort } from '../ports/object-storage.port.js'
import {
  NO_APPLICATION_ACCESS,
  type ApplicationAccessService,
} from '../services/application-access.service.js'
import { UploadOnboardingDocumentUseCase } from './upload-onboarding-document.use-case.js'

const MAX_SIZE_BYTES = 10_485_760
const PDF = Buffer.from('%PDF-1.7\n')

function build(assertion: () => Promise<void> = () => Promise.resolve()) {
  const upload = vi.fn<ObjectStoragePort['upload']>(() => Promise.resolve({ url: 'storage://docs/a.pdf' }))
  const access = { assertCanManageChainId: vi.fn(assertion) } as unknown as ApplicationAccessService
  return {
    useCase: new UploadOnboardingDocumentUseCase({ upload } as unknown as ObjectStoragePort, access),
    upload,
  }
}

const input = (buffer: Buffer, declaredMimeType = 'application/pdf') => ({
  chainId: 'chain-1',
  buffer,
  declaredMimeType,
  access: NO_APPLICATION_ACCESS,
})

describe('UploadOnboardingDocumentUseCase', () => {
  it('владелец заявки загружает PDF', async () => {
    const { useCase, upload } = build()
    await expect(useCase.execute(input(PDF))).resolves.toEqual({ url: 'storage://docs/a.pdf' })
    expect(upload.mock.calls[0]?.[0].mimeType).toBe('application/pdf')
  })

  it('чужая заявка: файл не сохраняется', async () => {
    const { useCase, upload } = build(() => Promise.reject(new ForbiddenError()))
    await expect(useCase.execute(input(PDF))).rejects.toBeInstanceOf(ForbiddenError)
    expect(upload).not.toHaveBeenCalled()
  })

  it.each([
    ['HTML под видом картинки', Buffer.from('<html><script>1</script>'), 'image/png'],
    ['PDF под видом картинки', PDF, 'image/png'],
  ])('%s отклоняется', async (_name, buffer, mimeType) => {
    const { useCase, upload } = build()
    await expect(useCase.execute(input(buffer, mimeType))).rejects.toBeInstanceOf(
      UnsupportedMediaTypeException,
    )
    expect(upload).not.toHaveBeenCalled()
  })

  it('файл больше 10 МБ отклоняется', async () => {
    const buffer = Buffer.concat([PDF, Buffer.alloc(MAX_SIZE_BYTES)])
    await expect(build().useCase.execute(input(buffer))).rejects.toBeInstanceOf(PayloadTooLargeException)
  })
})
