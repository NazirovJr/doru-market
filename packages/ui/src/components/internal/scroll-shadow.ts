import type { CSSProperties } from 'react'

const COVER_WIDTH = '32px'
const SHADOW_WIDTH = '12px'
const SHADOW_COLOR = 'color-mix(in srgb, var(--brand-text) 28%, transparent)'
const COVER_LEFT = 'linear-gradient(to right, var(--brand-surface) 30%, transparent)'
const COVER_RIGHT = 'linear-gradient(to left, var(--brand-surface) 30%, transparent)'
const SHADOW_LEFT = `radial-gradient(farthest-side at 0 50%, ${SHADOW_COLOR}, transparent)`
const SHADOW_RIGHT = `radial-gradient(farthest-side at 100% 50%, ${SHADOW_COLOR}, transparent)`

/**
 * Рамка горизонтально прокручиваемой таблицы с «тенями прокрутки» у краёв: тень видна, только пока за
 * краем есть скрытое содержимое. Чистый CSS — фоны с `background-attachment: local` (закрывающие
 * градиенты едут вместе с содержимым и прячут тень у края прокрутки), без JS и без своих цветов.
 */
export const SCROLL_SHADOW_STYLE: CSSProperties = {
  overflowX: 'auto',
  background: [
    `${COVER_LEFT} left center / ${COVER_WIDTH} 100% no-repeat local`,
    `${COVER_RIGHT} right center / ${COVER_WIDTH} 100% no-repeat local`,
    `${SHADOW_LEFT} left center / ${SHADOW_WIDTH} 100% no-repeat scroll`,
    `${SHADOW_RIGHT} right center / ${SHADOW_WIDTH} 100% no-repeat scroll`,
    'var(--brand-surface)',
  ].join(', '),
}
