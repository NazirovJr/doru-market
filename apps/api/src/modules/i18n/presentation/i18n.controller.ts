// Res() без passthrough — нужен 304 без тела и собственные заголовки кэша; конверт `{ data }` строится вручную (как tenancy-branding.controller).
import { Controller, Get, Inject, Param, Req, Res } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { ok } from '@dorutj/contracts'
import { Public } from '@/common/decorators/public.decorator.js'
import { GetI18nDictionaryUseCase } from '../application/get-i18n-dictionary.use-case.js'

const HTTP_NOT_MODIFIED = 304
const PUBLIC_CACHE_CONTROL = 'public, max-age=300, must-revalidate'

@Controller({ path: 'i18n', version: '1' })
export class I18nController {
  public constructor(@Inject(GetI18nDictionaryUseCase) private readonly getDictionary: GetI18nDictionaryUseCase) {}

  @Get(':locale')
  @Public()
  public get(@Param('locale') locale: string, @Req() request: FastifyRequest, @Res() reply: FastifyReply): void {
    const { body, version } = this.getDictionary.execute(locale)
    const etag = `"${version}"`
    reply.header('ETag', etag).header('Cache-Control', PUBLIC_CACHE_CONTROL)
    if (matchesEtag(request.headers['if-none-match'], etag)) {
      reply.status(HTTP_NOT_MODIFIED).send()
      return
    }
    reply.header('Content-Type', 'application/json; charset=utf-8').send(JSON.stringify(ok(body)))
  }
}

// Прокси/сжатие могут сделать валидатор слабым (W/"...") или прислать список.
function matchesEtag(header: string | undefined, etag: string): boolean {
  return header?.split(',').some((candidate) => candidate.trim().replace(/^W\//u, '') === etag) ?? false
}
