import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ErrorBoundary from '../ErrorBoundary'

let shouldThrow = true

function Bomb() {
  if (shouldThrow) throw new Error('Boom!')
  return <div>Recovered safely</div>
}

describe('ErrorBoundary', () => {
  it('catches render errors and allows recovery via Try Again', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    shouldThrow = true

    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    )

    expect(screen.getByText('Something went wrong')).toBeInTheDocument()
    expect(screen.getByText('Boom!')).toBeInTheDocument()

    shouldThrow = false
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(screen.getByText('Recovered safely')).toBeInTheDocument()

    consoleSpy.mockRestore()
  })
})
