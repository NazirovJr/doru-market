import { describe, expect, it } from 'vitest'
import { applyDocumentLang } from './document-lang.js'

describe('applyDocumentLang', () => {
  it('ставит BCP-47 тег локали (tj → tg)', () => {
    const target = { lang: 'ru' }
    applyDocumentLang('tj', target)
    expect(target.lang).toBe('tg')
    applyDocumentLang('en', target)
    expect(target.lang).toBe('en')
  })

  it('без document и без target не падает', () => {
    expect(() => {
      applyDocumentLang('ru')
    }).not.toThrow()
  })
})
