import { describe, expect, it } from 'vitest'
import { SCROLL_SHADOW_STYLE } from './scroll-shadow'

describe('SCROLL_SHADOW_STYLE', () => {
  it('включает горизонтальную прокрутку и рисует тени у обоих краёв', () => {
    expect(SCROLL_SHADOW_STYLE.overflowX).toBe('auto')
    const background = String(SCROLL_SHADOW_STYLE.background)
    expect(background.match(/radial-gradient/g)).toHaveLength(2)
    expect(background.match(/ local/g)).toHaveLength(2)
  })

  it('берёт цвета только из токенов бренда', () => {
    const background = String(SCROLL_SHADOW_STYLE.background)
    expect(background).toContain('var(--brand-surface)')
    expect(background).toContain('var(--brand-text)')
    expect(background).not.toMatch(/#[0-9a-f]{3,8}|rgba?\(/i)
  })
})
