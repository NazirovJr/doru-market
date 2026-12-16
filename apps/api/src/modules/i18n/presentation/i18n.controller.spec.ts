import { describe, expect, it, vi } from 'vitest'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { getDictionary } from '@dorutj/i18n'
import { GetI18nDictionaryUseCase } from '../application/get-i18n-dictionary.use-case.js'
import { I18nController } from './i18n.controller.js'

function harness(ifNoneMatch?: string) {
  const reply = { header: vi.fn(), status: vi.fn(), send: vi.fn() }
  reply.header.mockReturnValue(reply)
  reply.status.mockReturnValue(reply)
  const request = { headers: ifNoneMatch === undefined ? {} : { 'if-none-match': ifNoneMatch } } as unknown as FastifyRequest
  return { reply, request, controller: new I18nController(new GetI18nDictionaryUseCase()) }
}

describe('I18nController', () => {
  it('200: конверт { data: { locale, dictionary } } с ключами словаря ru, ETag и Cache-Control', () => {
    const { controller, reply, request } = harness()
    controller.get('ru', request, reply as unknown as FastifyReply)

    const body = JSON.parse(reply.send.mock.calls[0]?.[0] as string) as { data: { locale: string; dictionary: Record<string, string> } }
    expect(body.data.locale).toBe('ru')
    expect(Object.keys(body.data.dictionary)).toEqual(Object.keys(getDictionary('ru')))
    expect(reply.header).toHaveBeenCalledWith('ETag', expect.stringMatching(/^"[0-9a-f]{64}"$/))
    expect(reply.header).toHaveBeenCalledWith('Cache-Control', expect.stringContaining('max-age'))
  })

  it('304 без тела при совпадающем If-None-Match (в том числе слабом)', () => {
    const first = harness()
    first.controller.get('en', first.request, first.reply as unknown as FastifyReply)
    const etag = first.reply.header.mock.calls.find((call) => call[0] === 'ETag')?.[1] as string

    const second = harness(`W/${etag}`)
    second.controller.get('en', second.request, second.reply as unknown as FastifyReply)
    expect(second.reply.status).toHaveBeenCalledWith(304)
    expect(second.reply.send).toHaveBeenCalledWith()
  })

  it('неизвестная локаль → ошибка валидации', () => {
    const { controller, reply, request } = harness()
    expect(() => { controller.get('de', request, reply as unknown as FastifyReply) }).toThrow(/Unsupported locale/)
  })
})
