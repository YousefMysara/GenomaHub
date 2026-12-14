import { useState } from 'react'
import Modal from '../Modal'
import type { Lead } from '../../types/models'

const LOSS_REASONS = [
  'Price / Budget',
  'Lost to Competitor',
  'Timeline / Delayed',
  'Technical / Spec Mismatch',
  'No Response',
  'Other',
]

interface CloseDealModalProps {
  isOpen: boolean
  lead: Lead | null
  targetStageName: string
  outcome: 'won' | 'lost'
  submitting?: boolean
  onConfirm: (payload: {
    closedAt: string
    finalValue?: number | null
    lostReason?: string | null
  }) => void
  onCancel: () => void
}

export default function CloseDealModal({
  isOpen,
  lead,
  targetStageName,
  outcome,
  submitting = false,
  onConfirm,
  onCancel,
}: CloseDealModalProps) {
  const [closedDate, setClosedDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [finalValue, setFinalValue] = useState(() =>
    lead?.expected_value != null ? String(lead.expected_value) : ''
  )
  const [lostReason, setLostReason] = useState(lead?.lost_reason || 'Price / Budget')

  if (!lead) return null

  const handleConfirm = () => {
    const closedAt = closedDate
      ? new Date(`${closedDate}T12:00:00`).toISOString()
      : new Date().toISOString()
    onConfirm({
      closedAt,
      finalValue: outcome === 'won' ? (finalValue === '' ? null : parseFloat(finalValue) || 0) : undefined,
      lostReason: outcome === 'lost' ? lostReason : null,
    })
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title={outcome === 'won' ? `Mark Deal Won (${targetStageName})` : `Mark Deal Lost (${targetStageName})`}
    >
      <div className="modal-body">
        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: 'var(--space-md)' }}>
          Confirm closing details for <strong>{lead.title}</strong>.
        </p>

        <div className="form-group">
          <label>Close Date</label>
          <input
            type="date"
            className="form-input"
            value={closedDate}
            onChange={(e) => setClosedDate(e.target.value)}
          />
        </div>

        {outcome === 'won' ? (
          <div className="form-group">
            <label>Final Deal Value (EGP)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              className="form-input"
              value={finalValue}
              onChange={(e) => setFinalValue(e.target.value)}
            />
          </div>
        ) : (
          <div className="form-group">
            <label>Loss Reason</label>
            <select
              className="form-input"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
            >
              {LOSS_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className="modal-footer">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
        <button
          type="button"
          className={`btn ${outcome === 'lost' ? 'btn-danger' : 'btn-primary'}`}
          onClick={handleConfirm}
          disabled={submitting}
        >
          {submitting ? 'Saving...' : outcome === 'won' ? 'Confirm Won' : 'Confirm Lost'}
        </button>
      </div>
    </Modal>
  )
}
