/**
 * `UploadOnboardingDocumentUseCase` (SRS-ADM-006) — скан к заявке: загрузить его может только владелец заявки,
 * а тип файла определяется по содержимому и обязан совпасть с заявленным.
 */
import { Inject, Injectable, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common'
import { ErrorCode } from '@dorutj/contracts'
import {
  OBJECT_STORAGE,
  ONBOARDING_DOCS_BUCKET,
  type ObjectStoragePort,
} from '@/modules/onboarding/application/ports/object-storage.port.js'
import {
  ApplicationAccessService,
  type ApplicationAccess,
} from '@/modules/onboarding/application/services/application-access.service.js'
import { detectDocumentMimeType } from '@/modules/onboarding/application/services/document-signature.js'

const MAX_SIZE_MB = 10
const BYTES_PER_KB = 1024
const KB_PER_MB = 1024
const MAX_SIZE_BYTES = MAX_SIZE_MB * KB_PER_MB * BYTES_PER_KB

export interface UploadOnboardingDocumentInput {
  readonly chainId: string
  readonly buffer: Buffer
  readonly declaredMimeType: string
  readonly access: ApplicationAccess
}

@Injectable()
export class UploadOnboardingDocumentUseCase {
  constructor(
    @Inject(OBJECT_STORAGE) private readonly objectStorage: ObjectStoragePort,
    @Inject(ApplicationAccessService) private readonly applicationAccess: ApplicationAccessService,
  ) {}

  async execute(input: UploadOnboardingDocumentInput): Promise<{ readonly url: string }> {
    await this.applicationAccess.assertCanManageChainId(input.chainId, input.access)
    const { buffer } = input
    if (buffer.byteLength > MAX_SIZE_BYTES) {
      throw new PayloadTooLargeException({
        code: ErrorCode.PAYLOAD_TOO_LARGE,
        message: 'File is larger than 10 MB',
      })
    }
    const mimeType = detectDocumentMimeType(buffer)
    if (mimeType === null || mimeType !== input.declaredMimeType) {
      throw new UnsupportedMediaTypeException({
        code: ErrorCode.UNSUPPORTED_MEDIA_TYPE,
        message: 'File content must be PDF, PNG, JPEG, WebP or GIF and match the declared mimeType',
      })
    }
    return this.objectStorage.upload(
      { buffer, mimeType, sizeBytes: buffer.byteLength },
      { bucket: ONBOARDING_DOCS_BUCKET, allowedMimeTypes: [mimeType], maxSizeBytes: MAX_SIZE_BYTES },
    )
  }
}
