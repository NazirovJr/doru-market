import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import { EntityLabel } from './entity-label'

const ID = '3f2b8c1e-aaaa-bbbb-cccc-1234567890ab'

describe('EntityLabel', () => {
  it('показывает название, полный id — в title', () => {
    render(<EntityLabel id={ID} name="Sifat Pharmacy" />)
    expect(screen.getByText('Sifat Pharmacy')).toHaveAttribute('title', ID)
  })

  it('без названия — первые 8 символов id моноширинно, полный id в title', () => {
    render(<EntityLabel id={ID} name={undefined} />)
    const node = screen.getByText('3f2b8c1e')
    expect(node).toHaveClass('font-mono')
    expect(node).toHaveAttribute('title', ID)
  })

  it('null — прочерк', () => {
    render(<EntityLabel id={null} name={undefined} />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})
