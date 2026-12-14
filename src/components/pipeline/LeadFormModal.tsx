import { useState } from 'react'
import { Plus } from 'lucide-react'
import Modal from '../Modal'
import { useToast } from '../../contexts/useToast'
import { ORG_TYPES } from '../../lib/taxonomy'
import {
  createLeadRecord,
  createQuickOrgAndContact,
  updateLeadRecord,
} from '../../services/pipelineService'
import type { Contact, Lead, PipelineStage } from '../../types/models'

const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent']
const SOURCES = ['Referral', 'Website', 'Cold Call', 'Exhibition', 'Existing Client', 'Other']

interface LeadFormModalProps {
  isOpen: boolean
  onClose: () => void
  lead: Lead | null
  stages: PipelineStage[]
  contacts: Contact[]
  onContactAdded: (contact: Contact) => void
  onSaved: () => void
}

interface LeadFormState {
  title: string
  contact_id: string
  priority: string
  source: string
  expected_value: string
  expected_close_date: string
  assigned_to: string
  next_follow_up_date: string
  next_action: string
  notes: string
}

function buildInitialLeadForm(lead: Lead | null): LeadFormState {
  if (!lead) {
    return {
      title: '',
      contact_id: '',
      priority: 'Medium',
      source: '',
      expected_value: '',
      expected_close_date: '',
      assigned_to: '',
      next_follow_up_date: '',
      next_action: '',
      notes: '',
    }
  }
  return {
    title: lead.title || '',
    contact_id: lead.contact_id || '',
    priority: lead.priority || 'Medium',
    source: lead.source || '',
    expected_value: lead.expected_value != null ? String(lead.expected_value) : '',
    expected_close_date: lead.expected_close_date || '',
    assigned_to: lead.assigned_to || '',
    next_follow_up_date: lead.next_follow_up_date || '',
    next_action: lead.next_action || '',
    notes: lead.notes || '',
  }
}

export default function LeadFormModal({
  isOpen,
  onClose,
  lead,
  stages,
  contacts,
  onContactAdded,
  onSaved,
}: LeadFormModalProps) {
  const { addToast } = useToast()
  const [form, setForm] = useState<LeadFormState>(() => buildInitialLeadForm(lead))
  const [submitting, setSubmitting] = useState(false)

  // Quick-add Organization + Contact inline
  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const [quickAdding, setQuickAdding] = useState(false)
  const [quickOrg, setQuickOrg] = useState({
    orgName: '',
    orgType: 'Private Laboratory',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
  })

  const handleQuickCreateContact = async () => {
    if (!quickOrg.orgName.trim() || !quickOrg.firstName.trim() || !quickOrg.lastName.trim()) {
      addToast('Organization name, first name, and last name are required', 'error')
      return
    }
    setQuickAdding(true)
    try {
      const created = await createQuickOrgAndContact(quickOrg)
      onContactAdded(created)
      setForm((prev) => ({ ...prev, contact_id: created.id }))
      setShowQuickAdd(false)
      setQuickOrg({
        orgName: '',
        orgType: 'Private Laboratory',
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
      })
      addToast('Organization & contact created')
    } catch (err) {
      console.error(err)
      addToast('Failed to create organization & contact', 'error')
    } finally {
      setQuickAdding(false)
    }
  }

  const handleSubmit = async () => {
    if (!form.title.trim() || !form.contact_id) {
      addToast('Opportunity title and contact are required', 'error')
      return
    }
    const val = form.expected_value === '' ? null : parseFloat(form.expected_value)
    if (val !== null && (Number.isNaN(val) || val < 0)) {
      addToast('Expected value cannot be negative', 'error')
      return
    }

    const contact = contacts.find((c) => c.id === form.contact_id)
    setSubmitting(true)
    try {
      if (lead) {
        await updateLeadRecord(lead.id, {
          title: form.title.trim(),
          client_id: contact?.client_id ?? lead.client_id ?? null,
          contact_id: form.contact_id,
          priority: form.priority,
          source: form.source || null,
          expected_value: val,
          expected_close_date: form.expected_close_date || null,
          assigned_to: form.assigned_to.trim() || null,
          next_follow_up_date: form.next_follow_up_date || null,
          next_action: form.next_action.trim() || null,
          notes: form.notes.trim() || null,
        })
        addToast('Deal updated')
      } else {
        await createLeadRecord({
          title: form.title.trim(),
          client_id: contact?.client_id ?? null,
          contact_id: form.contact_id,
          status: stages[0]?.name || 'New',
          priority: form.priority,
          source: form.source || null,
          expected_value: val,
          expected_close_date: form.expected_close_date || null,
          assigned_to: form.assigned_to.trim() || null,
          next_follow_up_date: form.next_follow_up_date || null,
          next_action: form.next_action.trim() || null,
          notes: form.notes.trim() || null,
        })
        addToast('Lead created')
      }
      onClose()
      onSaved()
    } catch (err) {
      console.error(err)
      addToast(lead ? 'Failed to update deal' : 'Failed to create lead', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={lead ? `Edit Deal: ${lead.title}` : 'Create New Lead'}>
      <div className="modal-body">
        <div className="form-group">
          <label>Opportunity Title *</label>
          <input
            className="form-input"
            placeholder="e.g. NextSeq 2000 Upgrade for Lab X"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </div>

        <div className="form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label style={{ marginBottom: 0 }}>
              Contact *{' '}
              <span style={{ color: 'var(--text-tertiary)', fontWeight: 400 }}>
                (auto-links Organization)
              </span>
            </label>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 8px', fontSize: '0.75rem' }}
              onClick={() => setShowQuickAdd(!showQuickAdd)}
            >
              <Plus size={12} /> {showQuickAdd ? 'Cancel New Contact' : 'Quick-Add Org & Contact'}
            </button>
          </div>
          <select
            className="form-input"
            style={{ marginTop: 6 }}
            value={form.contact_id}
            onChange={(e) => setForm({ ...form, contact_id: e.target.value })}
          >
            <option value="">-- Select Contact --</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.first_name} {c.last_name} ({c.clients?.name})
              </option>
            ))}
          </select>
        </div>

        {showQuickAdd && (
          <div
            style={{
              padding: 'var(--space-md)',
              background: 'var(--bg-primary)',
              border: '1px solid var(--border-secondary)',
              borderRadius: 'var(--radius-md)',
              marginBottom: 'var(--space-md)',
            }}
          >
            <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: 10 }}>
              Quick-Add Organization &amp; Primary Contact
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Organization Name *</label>
                <input
                  className="form-input"
                  value={quickOrg.orgName}
                  onChange={(e) => setQuickOrg({ ...quickOrg, orgName: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Type</label>
                <select
                  className="form-input"
                  value={quickOrg.orgType}
                  onChange={(e) => setQuickOrg({ ...quickOrg, orgType: e.target.value })}
                >
                  {ORG_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>First Name *</label>
                <input
                  className="form-input"
                  value={quickOrg.firstName}
                  onChange={(e) => setQuickOrg({ ...quickOrg, firstName: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Last Name *</label>
                <input
                  className="form-input"
                  value={quickOrg.lastName}
                  onChange={(e) => setQuickOrg({ ...quickOrg, lastName: e.target.value })}
                />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Email</label>
                <input
                  className="form-input"
                  type="email"
                  value={quickOrg.email}
                  onChange={(e) => setQuickOrg({ ...quickOrg, email: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Phone</label>
                <input
                  className="form-input"
                  value={quickOrg.phone}
                  onChange={(e) => setQuickOrg({ ...quickOrg, phone: e.target.value })}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleQuickCreateContact}
                disabled={quickAdding}
              >
                {quickAdding ? 'Creating...' : 'Save & Select Contact'}
              </button>
            </div>
          </div>
        )}

        <div className="form-row">
          <div className="form-group">
            <label>Priority</label>
            <select
              className="form-input"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Source</label>
            <select
              className="form-input"
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
            >
              <option value="">-</option>
              {SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>Expected Value (EGP)</label>
            <input
              className="form-input"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={form.expected_value}
              onChange={(e) => setForm({ ...form, expected_value: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Expected Close Date</label>
            <input
              className="form-input"
              type="date"
              value={form.expected_close_date}
              onChange={(e) => setForm({ ...form, expected_close_date: e.target.value })}
            />
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>Assigned To</label>
            <input
              className="form-input"
              placeholder="e.g. Sarah Smith"
              value={form.assigned_to}
              onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Next Follow-Up Date</label>
            <input
              className="form-input"
              type="date"
              value={form.next_follow_up_date}
              onChange={(e) => setForm({ ...form, next_follow_up_date: e.target.value })}
            />
          </div>
        </div>

        <div className="form-group">
          <label>Next Action</label>
          <input
            className="form-input"
            placeholder="e.g. Send technical specs & schedule demo"
            value={form.next_action}
            onChange={(e) => setForm({ ...form, next_action: e.target.value })}
          />
        </div>

        <div className="form-group">
          <label>Deal Summary / Notes</label>
          <textarea
            className="form-input"
            rows={2}
            placeholder="Background context, requirements..."
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </div>
      </div>

      <div className="modal-footer">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
          {submitting ? 'Saving...' : lead ? 'Save Changes' : 'Create Deal'}
        </button>
      </div>
    </Modal>
  )
}
