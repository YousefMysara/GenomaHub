import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import CloseDealModal from '../pipeline/CloseDealModal'
import type { Lead } from '../../types/models'

describe('CloseDealModal', () => {
  const sampleLead: Lead = {
    id: 'l1',
    title: 'Illumina Sequencer Deal',
    status: 'Proposal',
    priority: 'High',
    expected_value: 250000,
  }

  it('submits final value and close date when marking Won', () => {
    const onConfirm = vi.fn()
    render(
      <CloseDealModal
        isOpen={true}
        lead={sampleLead}
        targetStageName="Won"
        outcome="won"
        onConfirm={onConfirm}
        onCancel={() => {}}
      />
    )

    const valueInput = screen.getByDisplayValue('250000')
    fireEvent.change(valueInput, { target: { value: '275000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Won' }))

    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      finalValue: 275000,
      lostReason: null,
    })
  })

  it('submits selected loss reason when marking Lost', () => {
    const onConfirm = vi.fn()
    render(
      <CloseDealModal
        isOpen={true}
        lead={sampleLead}
        targetStageName="Lost"
        outcome="lost"
        onConfirm={onConfirm}
        onCancel={() => {}}
      />
    )

    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'Lost to Competitor' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Lost' }))

    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      lostReason: 'Lost to Competitor',
    })
  })
})
