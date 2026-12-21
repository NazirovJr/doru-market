/**
 * `OnboardingDocumentsController` (DTJ-065) — загрузка документов для онбординга
 * (`licenseScanUrl`, `registrationCertificateUrl` и др.). Вход не обязателен, но загрузка привязана к заявке:
 * нужен её токен или `pharmacy_admin` этой сети. Типы и размер проверяет `UploadOnboardingDocumentUseCase`.
 *
 * В ответе — внутренний адрес `storage://…`, а не путь на сервере.
 * `GET files/:key` отдаёт файл по подписанной временной ссылке (подпись — единственный допуск).
 */
import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common'
import type { FastifyReply } from 'fastify'
import { Public } from '@/common/decorators/public.decorator.js'
import { RateLimit } from '@/common/http/rate-limit/rate-limit.decorator.js'
import { ZodValidationPipe } from '@/common/validation/zod-validation.pipe.js'
import {
  ok,
  OnboardingDocumentUploadRequestSchema,
  type OnboardingDocumentUploadRequest,
} from '@dorutj/contracts'
import {
  OBJECT_STORAGE,
  ONBOARDING_DOCS_BUCKET,
  type ObjectStoragePort,
} from '@/modules/onboarding/application/ports/object-storage.port.js'
import type { ApplicationAccess } from '@/modules/onboarding/application/services/application-access.service.js'
import { UploadOnboardingDocumentUseCase } from '@/modules/onboarding/application/use-cases/upload-onboarding-document.use-case.js'
import { CurrentApplicationAccess } from '../decorators/application-access.decorator.js'
import { ApplicationAccessGuard } from '../guards/application-access.guard.js'

/** Загрузок с одного IP в час: заявке нужны единицы файлов, остальное — попытка забить диск. */
const UPLOADS_PER_HOUR = 30
const UPLOAD_WINDOW_SECONDS = 3600
const DOCUMENT_CACHE_CONTROL = 'private, no-store'

@Controller({ path: 'onboarding-documents', version: '1' })
export class OnboardingDocumentsController {
  constructor(
    @Inject(OBJECT_STORAGE) private readonly objectStorage: ObjectStoragePort,
    @Inject(UploadOnboardingDocumentUseCase) private readonly uploadDocument: UploadOnboardingDocumentUseCase,
  ) {}

  @Post()
  @UseGuards(ApplicationAccessGuard)
  @RateLimit({ max: UPLOADS_PER_HOUR, windowSec: UPLOAD_WINDOW_SECONDS, keyBy: 'ip' })
  async upload(
    @Body(new ZodValidationPipe(OnboardingDocumentUploadRequestSchema)) body: OnboardingDocumentUploadRequest,
    @CurrentApplicationAccess() access: ApplicationAccess,
  ): Promise<unknown> {
    const result = await this.uploadDocument.execute({
      chainId: body.chainId,
      buffer: Buffer.from(body.base64, 'base64'),
      declaredMimeType: body.mimeType,
      access,
    })
    return ok({ url: result.url })
  }

  @Get('files/:key')
  @Public()
  async download(
    @Param('key') key: string,
    @Query() query: { readonly expires?: string; readonly signature?: string },
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const opened = await this.objectStorage.openTemporary({
      bucket: ONBOARDING_DOCS_BUCKET,
      key,
      expires: Number(query.expires),
      signature: query.signature ?? '',
    })
    if (opened === null) {
      throw new NotFoundException()
    }
    reply.header('content-type', opened.contentType)
    reply.header('cache-control', DOCUMENT_CACHE_CONTROL)
    // Файл присылает заявитель: nosniff не даёт браузеру исполнить его как страницу.
    reply.header('x-content-type-options', 'nosniff')
    await reply.send(opened.body)
  }
}
