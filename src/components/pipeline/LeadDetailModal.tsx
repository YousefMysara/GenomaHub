import { useState } from 'react'
import {
  Activity,
  Edit2,
  FileText,
  Link as LinkIcon,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  Receipt,
  StickyNote,
  Trash2,
  User,
} from 'lucide-react'
import Modal from '../Modal'
import { useToast } from '../../contexts/useToast'
import { formatDateLabel } from '../../lib/formatters'
import { getStageProbability } from '../../lib/pipeline'
import {
  linkInvoiceToLead,
  linkQuoteToLead,
  logLeadActivity,
  updateLeadRecord,
  type PipelineInvoiceOption,
  type PipelineQuoteOption,
} from '../../services/pipelineService'
import type { Lead, LeadActivity, PipelineStage } from '../../types/models'

interface LeadDetailModalProps {
  lead: Lead | null
  stages: PipelineStage[]
  activities: LeadActivity[]
  quotes: PipelineQuoteOption[]
  invoices: PipelineInvoiceOption[]
  onClose: () => void
  onEditLead: (lead: Lead) => void
  onDeleteLead: (lead: Lead) => void
  onSelectStage: (lead: Lead, stageName: string) => void
  onLeadUpdated: (updatedLead: Lead) => void
  onRefreshActivities: (leadId: string) => void
  onRefreshBundle: () => void
  onNavigateOrg: (clientId: string) => void
  onViewQuote: (quote: NonNullable<Lead['quotations']>) => void
  onCreateQuoteForLead: (lead: Lead) => void
  onViewInvoice: (invoice: NonNullable<Lead['invoices']>) => void
  onCreateInvoiceForLead: (lead: Lead) => void
}

function getPriorityColor(p: string) {
  return (
    {
      Urgent: 'var(--status-danger)',
      High: 'var(--status-warning)',
      Medium: 'var(--primary-500)',
      Low: 'var(--text-tertiary)',
    }[p] || 'var(--text-tertiary)'
  )
}

function getActivityIcon(type: string) {
  if (type === 'Note') return <StickyNote size={13} />
  if (type === 'Call') return <Phone size={13} />
  if (type === 'Email') return <Mail size={13} />
  if (type === 'Meeting') return <User size={13} />
  if (type === 'Status Change') return <Activity size={13} />
  if (type === 'Link') return <LinkIcon size={13} />
  return <MessageSquare size={13} />
}

export default function LeadDetailModal({
  lead,
  stages,
  activities,
  quotes,
  invoices,
  onClose,
  onEditLead,
  onDeleteLead,
  onSelectStage,
  onLeadUpdated,
  onRefreshActivities,
  onRefreshBundle,
  onNavigateOrg,
  onViewQuote,
  onCreateQuoteForLead,
  onViewInvoice,
  onCreateInvoiceForLead,
}: LeadDetailModalProps) {
  const { addToast } = useToast()
  const [noteText, setNoteText] = useState('')
  const [activityForm, setActivityForm] = useState({ type: 'Call', content: '', created_by: '' })
  const [timelineFilter, setTimelineFilter] = useState<'all' | 'interactions' | 'notes' | 'system'>('all')
  const [followUpDate, setFollowUpDate] = useState(lead?.next_follow_up_date || '')
  const [nextAction, setNextAction] = useState(lead?.next_action || '')
  const [savingFollowUp, setSavingFollowUp] = useState(false)

  if (!lead) return null

  const clientQuotes = lead.client_id ? quotes.filter((q) => q.client_id === lead.client_id) : quotes
  const clientInvoices = lead.client_id
    ? invoices.filter((i) => i.client_id === lead.client_id)
    : invoices

  const probability = getStageProbability(lead.status, stages)

  const handleSaveFollowUp = async () => {
    setSavingFollowUp(true)
    try {
      await updateLeadRecord(lead.id, {
        next_follow_up_date: followUpDate || null,
        next_action: nextAction.trim() || null,
      })
      onLeadUpdated({
        ...lead,
        next_follow_up_date: followUpDate || null,
        next_action: nextAction.trim() || null,
      })
      await logLeadActivity(
        lead.id,
        'Note',
        `Updated follow-up: ${nextAction.trim() || 'Scheduled'}${
          followUpDate ? ` (${followUpDate})` : ''
        }`,
        activityForm.created_by || 'Team'
      )
      onRefreshActivities(lead.id)
      onRefreshBundle()
      addToast('Follow-up saved')
    } catch (err) {
      console.error(err)
      addToast('Failed to save follow-up', 'error')
    } finally {
      setSavingFollowUp(false)
    }
  }

  const handleSaveNote = async () => {
    if (!noteText.trim()) return
    try {
      await logLeadActivity(lead.id, 'Note', noteText, activityForm.created_by || 'Team')
      setNoteText('')
      onRefreshActivities(lead.id)
      addToast('Note saved')
    } catch {
      addToast('Failed to save note', 'error')
    }
  }

  const handleLogActivity = async () => {
    if (!activityForm.content.trim()) return
    try {
      await logLeadActivity(
        lead.id,
        activityForm.type,
        activityForm.content,
        activityForm.created_by || 'Team'
      )
      setActivityForm((prev) => ({ ...prev, content: '' }))
      onRefreshActivities(lead.id)
      addToast('Activity logged')
    } catch {
      addToast('Failed to log activity', 'error')
    }
  }

  const handleLinkQuote = async (qId: string) => {
    try {
      const q = quotes.find((x) => x.id === qId) || null
      await linkQuoteToLead(lead.id, qId || null, q?.quote_number)
      onLeadUpdated({ ...lead, quotation_id: qId || null, quotations: q })
      onRefreshActivities(lead.id)
      onRefreshBundle()
    } catch {
      addToast('Failed to update quote link', 'error')
    }
  }

  const handleLinkInvoice = async (iId: string) => {
    try {
      const inv = invoices.find((x) => x.id === iId) || null
      await linkInvoiceToLead(lead.id, iId || null, inv?.invoice_number)
      onLeadUpdated({ ...lead, invoice_id: iId || null, invoices: inv })
      onRefreshActivities(lead.id)
      onRefreshBundle()
    } catch {
      addToast('Failed to update invoice link', 'error')
    }
  }

  const filteredActivities = activities.filter((act) => {
    if (timelineFilter === 'all') return true
    if (timelineFilter === 'notes') return act.type === 'Note'
    if (timelineFilter === 'interactions') return ['Call', 'Email', 'Meeting'].includes(act.type)
    return ['Status Change', 'Link'].includes(act.type)
  })

  return (
    <Modal isOpen={!!lead} onClose={onClose} title={lead.title} wide>
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '76vh', overflow: 'hidden' }}>
        {/* Header Meta & Actions */}
        <div
          style={{
            padding: '10px 24px',
            borderBottom: '1px solid var(--border-primary)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span
              className="badge"
              style={{
                background: 'var(--bg-secondary)',
                color: 'var(--text-secondary)',
                fontSize: '0.7rem',
              }}
            >
              LEAD-{lead.id.slice(0, 6).toUpperCase()}
            </span>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: getPriorityColor(lead.priority) }}>
              {lead.priority} Priority
            </span>
            <span className="badge badge-info" style={{ fontSize: '0.68rem' }}>
              {probability}% Win Prob.
            </span>
            {lead.assigned_to && (
              <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                Assigned to <strong>{lead.assigned_to}</strong>
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onEditLead(lead)}
            >
              <Edit2 size={13} /> Edit Deal
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => onDeleteLead(lead)}
            >
              <Trash2 size={13} /> Delete
            </button>
          </div>
        </div>

        <div className="lead-modal-body">
          {/* LEFT PANEL */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              overflowY: 'auto',
              padding: '16px 20px',
              background: 'var(--bg-secondary)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              borderRight: '1px solid var(--border-primary)',
            }}
          >
            {/* Stage Stepper */}
            <div className="card" style={{ padding: 12 }}>
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--text-tertiary)',
                  marginBottom: 10,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                Pipeline Stage
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {stages.map((s) => {
                  const isActive = lead.status === s.name
                  return (
                    <button
                      type="button"
                      key={s.id}
                      onClick={() => onSelectStage(lead, s.name)}
                      style={{
                        padding: '6px 12px',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        borderRadius: 20,
                        cursor: 'pointer',
                        border: isActive ? 'none' : `2px solid ${s.color}30`,
                        background: isActive ? s.color : 'var(--bg-primary)',
                        color: isActive ? '#fff' : 'var(--text-secondary)',
                        boxShadow: isActive ? `0 2px 10px ${s.color}55` : 'none',
                        transition: 'all 0.15s',
                      }}
                    >
                      {s.name}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Lead Info */}
            <div className="card" style={{ padding: 12 }}>
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--text-tertiary)',
                  marginBottom: 10,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                Deal Overview
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                    Organization
                  </span>
                  <span
                    style={{
                      fontSize: '0.82rem',
                      color: 'var(--primary-600)',
                      fontWeight: 600,
                      cursor: lead.client_id ? 'pointer' : 'default',
                    }}
                    onClick={() => {
                      if (lead.client_id) onNavigateOrg(lead.client_id)
                    }}
                  >
                    {lead.clients?.name || '—'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                    Contact
                  </span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {lead.contacts ? `${lead.contacts.first_name} ${lead.contacts.last_name}` : '—'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                    Expected Value
                  </span>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {lead.expected_value ? `EGP ${Number(lead.expected_value).toLocaleString()}` : '—'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                    Expected Close
                  </span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {formatDateLabel(lead.expected_close_date)}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                    Source
                  </span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {lead.source || '—'}
                  </span>
                </div>
                {lead.closed_at && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                      Closed On
                    </span>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      {formatDateLabel(lead.closed_at)}
                    </span>
                  </div>
                )}
                {lead.lost_reason && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                      Loss Reason
                    </span>
                    <span style={{ fontSize: '0.82rem', color: 'var(--status-danger)', fontWeight: 600 }}>
                      {lead.lost_reason}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Next Follow-up */}
            <div className="card" style={{ padding: 12 }}>
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--text-tertiary)',
                  marginBottom: 8,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                Next Follow-Up
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <input
                  className="form-input"
                  style={{ padding: '5px 8px', fontSize: '0.8rem' }}
                  placeholder="Next action (e.g. Call lab director)"
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="date"
                    className="form-input"
                    style={{ flex: 1, padding: '5px 8px', fontSize: '0.8rem' }}
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleSaveFollowUp}
                    disabled={savingFollowUp}
                  >
                    {savingFollowUp ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            </div>

            {/* Quotation */}
            <div className="card" style={{ padding: 12, borderLeft: '3px solid var(--primary-500)' }}>
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--text-tertiary)',
                  marginBottom: 8,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <FileText size={12} /> Quotation
              </div>
              {lead.quotations ? (
                <div>
                  {lead.quotations.status === 'Accepted' && (
                    <div
                      style={{
                        fontSize: '0.72rem',
                        background: '#dcfce7',
                        color: '#166534',
                        borderRadius: 5,
                        padding: '3px 7px',
                        marginBottom: 7,
                        fontWeight: 600,
                      }}
                    >
                      Quote accepted — ready to invoice!
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: '0.85rem',
                      marginBottom: 7,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>
                      <strong>{lead.quotations.quote_number}</strong>
                      <span className="badge" style={{ fontSize: '0.68rem', marginLeft: 4 }}>
                        {lead.quotations.status}
                      </span>
                    </span>
                    <span style={{ fontWeight: 700 }}>
                      EGP {(lead.quotations.total || 0).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1, padding: '4px', fontSize: '0.75rem', justifyContent: 'center' }}
                      onClick={() => lead.quotations && onViewQuote(lead.quotations)}
                    >
                      View
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1, padding: '4px', fontSize: '0.75rem', justifyContent: 'center' }}
                      onClick={() => void handleLinkQuote('')}
                    >
                      Unlink
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <select
                    className="form-input"
                    style={{ fontSize: '0.78rem', padding: '5px 8px' }}
                    value=""
                    onChange={(e) => void handleLinkQuote(e.target.value)}
                  >
                    <option value="">Link existing quote...</option>
                    {clientQuotes.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.quote_number} - EGP {q.total}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.78rem', padding: '5px' }}
                    onClick={() => onCreateQuoteForLead(lead)}
                  >
                    <Plus size={12} /> Create Quote for Deal
                  </button>
                </div>
              )}
            </div>

            {/* Invoice */}
            <div className="card" style={{ padding: 12, borderLeft: '3px solid var(--status-success)' }}>
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--text-tertiary)',
                  marginBottom: 8,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Receipt size={12} /> Invoice
              </div>
              {lead.invoices ? (
                <div>
                  {lead.invoices.status === 'Finalized' && (
                    <div
                      style={{
                        fontSize: '0.72rem',
                        background: '#dcfce7',
                        color: '#166534',
                        borderRadius: 5,
                        padding: '3px 7px',
                        marginBottom: 7,
                        fontWeight: 600,
                      }}
                    >
                      Invoice finalized — deal ready to mark Won!
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: '0.85rem',
                      marginBottom: 7,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>
                      <strong>{lead.invoices.invoice_number}</strong>
                      <span className="badge" style={{ fontSize: '0.68rem', marginLeft: 4 }}>
                        {lead.invoices.status}
                      </span>
                    </span>
                    <span style={{ fontWeight: 700 }}>
                      EGP {(lead.invoices.total_amount || 0).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1, padding: '4px', fontSize: '0.75rem', justifyContent: 'center' }}
                      onClick={() => lead.invoices && onViewInvoice(lead.invoices)}
                    >
                      View
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1, padding: '4px', fontSize: '0.75rem', justifyContent: 'center' }}
                      onClick={() => void handleLinkInvoice('')}
                    >
                      Unlink
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <select
                    className="form-input"
                    style={{ fontSize: '0.78rem', padding: '5px 8px' }}
                    value=""
                    onChange={(e) => void handleLinkInvoice(e.target.value)}
                  >
                    <option value="">Link existing invoice...</option>
                    {clientInvoices.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.invoice_number} - EGP {i.total_amount}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.78rem', padding: '5px' }}
                    onClick={() => onCreateInvoiceForLead(lead)}
                  >
                    <Plus size={12} /> Create Invoice for Deal
                  </button>
                </div>
              )}
            </div>

            {/* Quick Notes */}
            <div className="card" style={{ padding: 12 }}>
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--text-tertiary)',
                  marginBottom: 8,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <StickyNote size={12} /> Notes
              </div>
              <div style={{ display: 'flex', gap: 5 }}>
                <input
                  className="form-input"
                  style={{ flex: 1, padding: '5px 8px', fontSize: '0.8rem' }}
                  placeholder="Add a quick note..."
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSaveNote()
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0 10px', fontSize: '0.78rem' }}
                  onClick={handleSaveNote}
                >
                  Save
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: Activity Timeline */}
          <div className="lead-modal-aside">
            <div
              style={{
                padding: '14px 20px',
                borderBottom: '1px solid var(--border-primary)',
                background: 'var(--bg-primary)',
              }}
            >
              <div
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--text-tertiary)',
                  marginBottom: 8,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                Log Activity
              </div>
              <div style={{ display: 'flex', gap: 4, marginBottom: 7 }}>
                {['Call', 'Email', 'Meeting', 'Note', 'Link'].map((t) => (
                  <button
                    type="button"
                    key={t}
                    onClick={() => setActivityForm((prev) => ({ ...prev, type: t }))}
                    style={{
                      padding: '3px 9px',
                      fontSize: '0.73rem',
                      borderRadius: 'var(--radius-sm)',
                      border: 'none',
                      cursor: 'pointer',
                      fontWeight: 600,
                      background: activityForm.type === t ? 'var(--primary-100)' : 'transparent',
                      color:
                        activityForm.type === t ? 'var(--primary-700)' : 'var(--text-tertiary)',
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <input
                  className="form-input"
                  style={{ padding: '6px 9px', fontSize: '0.83rem' }}
                  placeholder={`Log ${activityForm.type.toLowerCase()}...`}
                  value={activityForm.content}
                  onChange={(e) =>
                    setActivityForm((prev) => ({ ...prev, content: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleLogActivity()
                  }}
                />
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="form-input"
                    style={{ flex: 1, padding: '5px 8px', fontSize: '0.83rem' }}
                    placeholder="Your name"
                    value={activityForm.created_by}
                    onChange={(e) =>
                      setActivityForm((prev) => ({ ...prev, created_by: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '0 16px', flexShrink: 0 }}
                    onClick={handleLogActivity}
                  >
                    Log
                  </button>
                </div>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 20px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 12,
                  gap: 6,
                }}
              >
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: 'var(--text-tertiary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                  }}
                >
                  Activity Log
                </span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(
                    [
                      ['all', 'All'],
                      ['interactions', 'Calls/Mtgs'],
                      ['notes', 'Notes'],
                      ['system', 'System'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      type="button"
                      key={k}
                      onClick={() => setTimelineFilter(k)}
                      style={{
                        padding: '2px 6px',
                        fontSize: '0.68rem',
                        borderRadius: 'var(--radius-sm)',
                        border: 'none',
                        cursor: 'pointer',
                        background:
                          timelineFilter === k ? 'var(--primary-100)' : 'var(--bg-secondary)',
                        color:
                          timelineFilter === k ? 'var(--primary-700)' : 'var(--text-tertiary)',
                      }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {filteredActivities.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    color: 'var(--text-tertiary)',
                    padding: '32px 0',
                    fontSize: '0.85rem',
                  }}
                >
                  No activity yet.
                </div>
              ) : (
                filteredActivities.map((act) => (
                  <div key={act.id} style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
                    <div
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border-primary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-secondary)',
                        flexShrink: 0,
                      }}
                    >
                      {getActivityIcon(act.type)}
                    </div>
                    <div
                      style={{
                        flex: 1,
                        background: 'var(--bg-secondary)',
                        borderRadius: 'var(--radius-md)',
                        padding: '6px 10px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 600 }}>
                          {act.created_by || 'System'}
                          <span style={{ fontWeight: 400, color: 'var(--text-tertiary)' }}>
                            {' '}
                            - {act.type}
                          </span>
                        </span>
                        <span style={{ fontSize: '0.66rem', color: 'var(--text-tertiary)' }}>
                          {new Date(act.created_at).toLocaleString([], {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {act.content}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
