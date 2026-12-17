import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SkipLink } from './skip-link'

describe('SkipLink', () => {
  afterEach(cleanup)

  it('рендерит ссылку на цель с переданной подписью', () => {
    render(<SkipLink targetId="main-content">К содержимому</SkipLink>)
    expect(screen.getByRole('link', { name: 'К содержимому' })).toHaveAttribute('href', '#main-content')
  })

  it('по клику переносит фокус на целевой элемент', () => {
    render(
      <>
        <SkipLink targetId="main-content">К содержимому</SkipLink>
        <main id="main-content" tabIndex={-1} />
      </>,
    )
    fireEvent.click(screen.getByRole('link', { name: 'К содержимому' }))
    expect(document.getElementById('main-content')).toHaveFocus()
  })
})
