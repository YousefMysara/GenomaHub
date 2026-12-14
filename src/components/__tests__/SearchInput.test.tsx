import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import SearchInput from '../SearchInput'

describe('SearchInput', () => {
  it('shows clear button only when non-empty and clears on click', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <SearchInput
        value=""
        onChange={onChange}
        placeholder="Search..."
        ariaLabel="Search items"
      />
    )

    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()

    rerender(
      <SearchInput
        value="PCR"
        onChange={onChange}
        placeholder="Search..."
        ariaLabel="Search items"
      />
    )

    const clearBtn = screen.getByRole('button', { name: 'Clear search' })
    fireEvent.click(clearBtn)
    expect(onChange).toHaveBeenCalledWith('')
  })
})
