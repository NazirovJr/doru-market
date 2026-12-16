/**
 * `SkipLink` (WCAG 2.4.1) — первая фокусируемая ссылка страницы «Перейти к содержимому». Скрыта за
 * границей вьюпорта, пока не получит фокус с клавиатуры; ведёт на элемент с `id = targetId`
 * (обычно `<main id="main-content" tabIndex={-1}>`). Подпись приходит от потребителя (i18n).
 * Подключение в приложении: первым ребёнком корневого layout, `<main>` получает `id`+`tabIndex={-1}`.
 */
import { type MouseEvent, type ReactElement } from 'react'
import './skip-link.css'

export interface SkipLinkProps {
  /** `id` целевого элемента без `#`. */
  readonly targetId: string
  readonly children: string
}

export const SkipLink = ({ targetId, children }: SkipLinkProps): ReactElement => {
  // Хэш-навигация SPA-роутера не нужна: фокус переносим на цель вручную, адрес страницы не меняется.
  const handleClick = (event: MouseEvent<HTMLAnchorElement>): void => {
    const target = document.getElementById(targetId)
    if (target === null) {
      return
    }
    event.preventDefault()
    target.focus()
  }
  return (
    <a className="dorutj-skip-link" href={`#${targetId}`} onClick={handleClick}>
      {children}
    </a>
  )
}
