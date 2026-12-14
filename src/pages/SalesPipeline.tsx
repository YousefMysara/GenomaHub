import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import {
  Plus,
  Search,
  Building2,
  User,
  Calendar,
  X,
  MessageSquare,
  Phone,
  Mail,
  Link as LinkIcon,
  StickyNote,
  Activity,
  Target,
  List,
  Check,
  FileText,
  Receipt,
  RefreshCw,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import Modal from '../components/Modal'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import type { Contact, Invoice, Lead, LeadActivity, PipelineStage, Quotation } from '../types/models'

const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent']
const SOURCES = ['Referral', 'Website', 'Cold Call', 'Exhibition', 'Existing Client', 'Other']

export default function SalesPipeline() {
  const navigate = useNavigate()
  const { addToast } = useToast()

  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [leads, setLeads] = useState<Lead[]>([])
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [quotes, setQuotes] = useState<Array<Quotation & { client_id?: string | null }>>([])
  const [invoices, setInvoices] = useState<Array<Invoice & { client_id?: string | null }>>([])

  const [activeLead, setActiveLead] = useState<Lead | null>(null)
  const [activities, setActivities] = useState<LeadActivity[]>([])
  const [noteText, setNoteText] = useState('')
  const [activityForm, setActivityForm] = useState({ type: 'Call', content: '', created_by: '' })

  const [showCreateModal, setShowCreateModal] = useState(false)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({
    title: '',
    contact_id: '',
    priority: 'Medium',
    source: '',
    expected_value: '',
    expected_close_date: '',
    assigned_to: '',
  })

  const dragLeadRef = useRef<Lead | null>(null)

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    try {
      const [leadsRes, stagesRes, contactsRes, quotesRes, invoicesRes] = await Promise.all([
        supabase
          .from('leads')
          .select(
            '*, clients(name, id), contacts(first_name, last_name), quotations(id, quote_number, total, status), invoices(id, invoice_number, total_amount, status)'
          )
          .order('updated_at', { ascending: false }),
        supabase.from('pipeline_stages').select('*').order('position'),
        supabase.from('contacts').select('*, clients(name)'),
        supabase
          .from('quotations')
          .select('id, quote_number, total, status, client_id')
          .order('quote_number', { ascending: false }),
        supabase
          .from('invoices')
          .select('id, invoice_number, total_amount, status, client_id')
          .order('invoice_number', { ascending: false }),
      ])

      const firstErr =
        leadsRes.error ||
        stagesRes.error ||
        contactsRes.error ||
        quotesRes.error ||
        invoicesRes.error
      if (firstErr) throw firstErr

      setLeads((leadsRes.data || []) as Lead[])
      setStages((stagesRes.data || []) as PipelineStage[])
      setContacts((contactsRes.data || []) as Contact[])
      setQuotes((quotesRes.data || []) as Array<Quotation & { client_id?: string | null }>)
      setInvoices((invoicesRes.data || []) as Array<Invoice & { client_id?: string | null }>)
      setError(null)
    } catch (err) {
      console.error('Error loading sales pipeline:', err)
      setError(err instanceof Error ? err.message : 'Failed to load pipeline.')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadActivities = async (leadId: string) => {
    const { data } = await supabase
      .from('lead_activities')
      .select('*')
      .eq('lead_id', leadId)
      .order('created_at', { ascending: false })
    if (data) setActivities(data as LeadActivity[])
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadData(false))
  }, [loadData])

  const handleCreateSubmit = async () => {
    if (!form.title.trim() || !form.contact_id) {
      addToast('Title and Contact are required', 'error')
      return
    }
    const contact = contacts.find((c) => c.id === form.contact_id)
    setCreating(true)
    try {
      const { data, error: insErr } = await supabase
        .from('leads')
        .insert([
          {
            title: form.title.trim(),
            client_id: contact?.client_id,
            contact_id: form.contact_id,
            status: stages[0]?.name || 'New',
            priority: form.priority,
            source: form.source || null,
            expected_value: parseFloat(form.expected_value) || null,
            expected_close_date: form.expected_close_date || null,
            assigned_to: form.assigned_to.trim() || null,
          },
        ])
        .select('*')
        .single()

      if (insErr || !data) throw insErr || new Error('Failed to create lead')

      await supabase.from('lead_activities').insert([
        {
          lead_id: data.id,
          type: 'Status Change',
          content: 'Lead created in pipeline',
          created_by: form.assigned_to.trim() || 'System',
        },
      ])

      addToast('Lead created')
      setShowCreateModal(false)
      void loadData()
    } catch (err) {
      console.error(err)
      addToast('Failed to create lead', 'error')
    } finally {
      setCreating(false)
    }
  }

  const openLead = (lead: Lead) => {
    setActiveLead(lead)
    setNoteText('')
    void loadActivities(lead.id)
  }

  const updateLeadStatus = async (newStatus: string) => {
    if (!activeLead || activeLead.status === newStatus) return
    const oldStatus = activeLead.status
    const { error: updErr } = await supabase
      .from('leads')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', activeLead.id)

    if (updErr) {
      addToast('Failed to update deal stage', 'error')
      return
    }

    setActiveLead((prev) => (prev ? { ...prev, status: newStatus } : prev))
    setLeads((prev) => prev.map((l) => (l.id === activeLead.id ? { ...l, status: newStatus } : l)))
    await supabase.from('lead_activities').insert([
      {
        lead_id: activeLead.id,
        type: 'Status Change',
        content: `Moved from ${oldStatus} to ${newStatus}`,
        created_by: 'System',
      },
    ])
    void loadActivities(activeLead.id)
  }

  const logNote = async () => {
    if (!activeLead || !noteText.trim()) return
    const { error: insErr } = await supabase.from('lead_activities').insert([
      {
        lead_id: activeLead.id,
        type: 'Note',
        content: noteText.trim(),
        created_by: activityForm.created_by.trim() || 'Team',
      },
    ])
    if (!insErr) {
      setNoteText('')
      void loadActivities(activeLead.id)
      addToast('Note saved')
    } else {
      addToast('Failed to save note', 'error')
    }
  }

  const logActivity = async () => {
    if (!activeLead || !activityForm.content.trim()) return
    const { error: insErr } = await supabase.from('lead_activities').insert([
      {
        lead_id: activeLead.id,
        type: activityForm.type,
        content: activityForm.content.trim(),
        created_by: activityForm.created_by.trim() || 'Team',
      },
    ])
    if (!insErr) {
      setActivityForm((prev) => ({ ...prev, content: '' }))
      void loadActivities(activeLead.id)
      addToast('Activity logged')
    } else {
      addToast('Failed to log activity', 'error')
    }
  }

  const linkQuote = async (qId: string) => {
    if (!activeLead) return
    const { error: updErr } = await supabase
      .from('leads')
      .update({ quotation_id: qId || null, updated_at: new Date().toISOString() })
      .eq('id', activeLead.id)
    if (updErr) {
      addToast('Failed to update quote link', 'error')
      return
    }
    const q = quotes.find((x) => x.id === qId) || null
    setActiveLead((prev) => (prev ? { ...prev, quotation_id: qId || null, quotations: q } : prev))
    if (qId && q) {
      await supabase.from('lead_activities').insert([
        {
          lead_id: activeLead.id,
          type: 'Link',
          content: `Linked Quote: ${q.quote_number}`,
          created_by: 'System',
        },
      ])
      void loadActivities(activeLead.id)
    }
    void loadData()
  }

  const linkInvoice = async (iId: string) => {
    if (!activeLead) return
    const { error: updErr } = await supabase
      .from('leads')
      .update({ invoice_id: iId || null, updated_at: new Date().toISOString() })
      .eq('id', activeLead.id)
    if (updErr) {
      addToast('Failed to update invoice link', 'error')
      return
    }
    const inv = invoices.find((x) => x.id === iId) || null
    setActiveLead((prev) => (prev ? { ...prev, invoice_id: iId || null, invoices: inv } : prev))
    if (iId && inv) {
      await supabase.from('lead_activities').insert([
        {
          lead_id: activeLead.id,
          type: 'Link',
          content: `Linked Invoice: ${inv.invoice_number}`,
          created_by: 'System',
        },
      ])
      void loadActivities(activeLead.id)
    }
    void loadData()
  }

  const handleDragStart = (e: DragEvent<HTMLDivElement>, lead: Lead) => {
    dragLeadRef.current = lead
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
  }

  const handleDrop = async (e: DragEvent<HTMLDivElement>, stageName: string) => {
    e.preventDefault()
    const lead = dragLeadRef.current
    dragLeadRef.current = null
    if (!lead || lead.status === stageName) return

    const oldStatus = lead.status
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, status: stageName } : l)))

    const { error: updErr } = await supabase
      .from('leads')
      .update({ status: stageName, updated_at: new Date().toISOString() })
      .eq('id', lead.id)

    if (updErr) {
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, status: oldStatus } : l)))
      addToast('Failed to move deal', 'error')
      return
    }

    await supabase.from('lead_activities').insert([
      {
        lead_id: lead.id,
        type: 'Status Change',
        content: `Dragged from ${oldStatus} to ${stageName}`,
        created_by: 'System',
      },
    ])
  }

  const now = new Date()
  const thisMonth = (d?: string | null) => {
    if (!d) return false
    const dt = new Date(d)
    return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear()
  }
  const wonStages = stages.filter((s) => s.name.toLowerCase() === 'won').map((s) => s.name)
  const lostStages = stages.filter((s) => s.name.toLowerCase() === 'lost').map((s) => s.name)
  const activeLeads = leads.filter(
    (l) => !wonStages.includes(l.status) && !lostStages.includes(l.status)
  )
  const wonThisMonth = leads.filter(
    (l) => wonStages.includes(l.status) && thisMonth(l.updated_at)
  )
  const lostThisMonth = leads.filter(
    (l) => lostStages.includes(l.status) && thisMonth(l.updated_at)
  )
  const closingThisMonth = leads.filter(
    (l) =>
      l.expected_close_date &&
      thisMonth(l.expected_close_date) &&
      !wonStages.includes(l.status) &&
      !lostStages.includes(l.status)
  )
  const pipelineValue = activeLeads.reduce((s, l) => s + (l.expected_value || 0), 0)

  const filteredLeads = leads.filter(
    (l) =>
      (l.title || '').toLowerCase().includes(search.toLowerCase()) ||
      (l.clients?.name || '').toLowerCase().includes(search.toLowerCase())
  )

  const getPriorityColor = (p: string) =>
    ({
      Urgent: 'var(--status-danger)',
      High: 'var(--status-warning)',
      Medium: 'var(--primary-500)',
      Low: 'var(--text-tertiary)',
    })[p] || 'var(--text-tertiary)'

  const getActivityIcon = (type: string) => {
    if (type === 'Note') return <StickyNote size={13} />
    if (type === 'Call') return <Phone size={13} />
    if (type === 'Email') return <Mail size={13} />
    if (type === 'Meeting') return <User size={13} />
    if (type === 'Status Change') return <Activity size={13} />
    if (type === 'Link') return <LinkIcon size={13} />
    return <MessageSquare size={13} />
  }

  const clientQuotes = activeLead?.client_id
    ? quotes.filter((q) => q.client_id === activeLead.client_id)
    : quotes
  const clientInvoices = activeLead?.client_id
    ? invoices.filter((i) => i.client_id === activeLead.client_id)
    : invoices

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div className="page-header-row">
          <div>
            <h1>Sales Pipeline</h1>
            <p>Track deals, manage leads, and log interactions</p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setForm({
                title: '',
                contact_id: '',
                priority: 'Medium',
                source: '',
                expected_value: '',
                expected_close_date: '',
                assigned_to: '',
              })
              setShowCreateModal(true)
            }}
          >
            <Plus size={16} /> New Lead
          </button>
        </div>
      </div>

      {error && (
        <div className="error-banner">
          <span>Failed to load pipeline: {error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadData(true)}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Stats Bar */}
      <div className="pipeline-stats-grid">
        {[
          {
            label: 'Active Pipeline',
            value: `EGP ${pipelineValue.toLocaleString()}`,
            sub: `${activeLeads.length} deals`,
            color: 'var(--primary-600)',
            icon: <Target size={20} />,
          },
          {
            label: 'Won This Month',
            value: wonThisMonth.length,
            sub: `EGP ${wonThisMonth.reduce((s, l) => s + (l.expected_value || 0), 0).toLocaleString()}`,
            color: 'var(--status-success)',
            icon: <Check size={20} />,
          },
          {
            label: 'Lost This Month',
            value: lostThisMonth.length,
            sub: 'deals lost',
            color: 'var(--status-danger)',
            icon: <X size={20} />,
          },
          {
            label: 'Closing This Month',
            value: closingThisMonth.length,
            sub: 'expected to close',
            color: 'var(--status-warning)',
            icon: <Calendar size={20} />,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="card"
            style={{
              padding: 'var(--space-md)',
              borderLeft: `4px solid ${stat.color}`,
              display: 'flex',
              gap: 12,
              alignItems: 'center',
            }}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 'var(--radius-md)',
                background: `${stat.color}18`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: stat.color,
                flexShrink: 0,
              }}
            >
              {stat.icon}
            </div>
            <div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, lineHeight: 1 }}>{stat.value}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
                {stat.label}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{stat.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 'var(--space-md)',
          gap: 'var(--space-md)',
          flexWrap: 'wrap',
        }}
      >
        <div className="table-search" style={{ maxWidth: 280, margin: 0 }}>
          <Search size={16} />
          <input
            placeholder="Search deals..."
            aria-label="Search deals"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div
          style={{
            display: 'flex',
            background: 'var(--bg-secondary)',
            borderRadius: 'var(--radius-md)',
            padding: 3,
          }}
        >
          {(
            [
              ['kanban', <Target key="k" size={15} />, 'Kanban'],
              ['table', <List key="t" size={15} />, 'Table'],
            ] as const
          ).map(([mode, icon, label]) => (
            <button
              type="button"
              key={mode}
              onClick={() => setViewMode(mode)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 12px',
                fontSize: '0.85rem',
                borderRadius: 'var(--radius-sm)',
                fontWeight: 500,
                background: viewMode === mode ? 'var(--bg-primary)' : 'transparent',
                color: viewMode === mode ? 'var(--text-primary)' : 'var(--text-tertiary)',
                border: 'none',
                cursor: 'pointer',
                boxShadow: viewMode === mode ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              {icon} {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 'var(--space-2xl)', color: 'var(--text-tertiary)' }}>
            Loading pipeline...
          </div>
        ) : viewMode === 'kanban' ? (
          <div
            className="kanban-board"
            style={{
              display: 'flex',
              gap: 10,
              height: '100%',
              overflowX: 'auto',
              overflowY: 'hidden',
              paddingBottom: 12,
            }}
          >
            {stages.map((stage) => {
              const stageLeads = filteredLeads.filter((l) => l.status === stage.name)
              const total = stageLeads.reduce((s, l) => s + (l.expected_value || 0), 0)
              return (
                <div
                  key={stage.id}
                  className="kanban-column"
                  onDragOver={handleDragOver}
                  onDrop={(e) => void handleDrop(e, stage.name)}
                  style={{
                    flex: '1 1 0',
                    minWidth: 180,
                    display: 'flex',
                    flexDirection: 'column',
                    background: 'var(--bg-secondary)',
                    borderRadius: 'var(--radius-lg)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      padding: '10px 12px 8px',
                      borderTop: `3px solid ${stage.color}`,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontWeight: 700, fontSize: '0.85rem' }}>{stage.name}</span>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          background: 'var(--bg-tertiary)',
                          padding: '1px 6px',
                          borderRadius: 10,
                          color: 'var(--text-tertiary)',
                        }}
                      >
                        {stageLeads.length}
                      </span>
                    </div>
                    {total > 0 && (
                      <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-tertiary)' }}>
                        EGP {total.toLocaleString()}
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      flex: 1,
                      overflowY: 'auto',
                      padding: '0 8px 8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    {stageLeads.map((lead) => (
                      <div
                        key={lead.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, lead)}
                        onClick={() => openLead(lead)}
                        className="card row-hover"
                        style={{
                          padding: '10px 12px',
                          cursor: 'grab',
                          borderLeft: `3px solid ${getPriorityColor(lead.priority)}`,
                          userSelect: 'none',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: '0.85rem', marginBottom: 4, lineHeight: 1.3 }}>
                          {lead.title}
                        </div>
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: 'var(--text-secondary)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 4,
                            marginBottom: 8,
                          }}
                        >
                          <Building2 size={11} /> {lead.clients?.name || 'No org'}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>
                            {lead.contacts ? `${lead.contacts.first_name} ${lead.contacts.last_name}` : ''}
                          </span>
                          {lead.expected_value ? (
                            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary-600)' }}>
                              EGP {lead.expected_value.toLocaleString()}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                    {stageLeads.length === 0 && (
                      <div
                        style={{
                          padding: '20px 8px',
                          textAlign: 'center',
                          color: 'var(--text-tertiary)',
                          fontSize: '0.8rem',
                          border: '1px dashed var(--border-secondary)',
                          borderRadius: 'var(--radius-md)',
                          marginTop: 4,
                        }}
                      >
                        Drop here
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="table-container" style={{ height: '100%', overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Deal</th>
                  <th>Organization</th>
                  <th>Stage</th>
                  <th>Priority</th>
                  <th>Value</th>
                  <th>Close Date</th>
                  <th>Assigned</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeads.map((lead) => (
                  <tr
                    key={lead.id}
                    className="row-hover"
                    style={{ cursor: 'pointer' }}
                    onClick={() => openLead(lead)}
                  >
                    <td style={{ fontWeight: 600 }}>{lead.title}</td>
                    <td>{lead.clients?.name}</td>
                    <td>
                      <span
                        className="badge"
                        style={{ background: 'var(--bg-tertiary)', color: 'var(--text-secondary)' }}
                      >
                        {lead.status}
                      </span>
                    </td>
                    <td>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: '0.8rem',
                          color: getPriorityColor(lead.priority),
                          fontWeight: 600,
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background: 'currentColor',
                            display: 'inline-block',
                          }}
                        />
                        {lead.priority}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>
                      {lead.expected_value ? `EGP ${lead.expected_value.toLocaleString()}` : '-'}
                    </td>
                    <td style={{ color: 'var(--text-tertiary)' }}>
                      {lead.expected_close_date
                        ? new Date(lead.expected_close_date).toLocaleDateString()
                        : '-'}
                    </td>
                    <td style={{ color: 'var(--text-tertiary)' }}>{lead.assigned_to || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CREATE LEAD MODAL */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create New Lead"
      >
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
            <label>
              Contact *{' '}
              <span style={{ color: 'var(--text-tertiary)', fontWeight: 400 }}>
                (auto-links Organization)
              </span>
            </label>
            <select
              className="form-input"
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
          <div className="form-group">
            <label>Assigned To</label>
            <input
              className="form-input"
              placeholder="e.g. Sarah Smith"
              value={form.assigned_to}
              onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowCreateModal(false)}
            disabled={creating}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCreateSubmit}
            disabled={creating}
          >
            {creating ? 'Creating...' : 'Create Deal'}
          </button>
        </div>
      </Modal>

      {/* LEAD DETAIL MODAL */}
      <Modal
        isOpen={!!activeLead}
        onClose={() => setActiveLead(null)}
        title={activeLead ? `${activeLead.title}` : ''}
        wide
      >
        {activeLead && (
          <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '72vh', overflow: 'hidden' }}>
            <div
              style={{
                padding: '10px 24px',
                borderBottom: '1px solid var(--border-primary)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <span
                className="badge"
                style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)', fontSize: '0.7rem' }}
              >
                LEAD-{activeLead.id.slice(0, 6).toUpperCase()}
              </span>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: getPriorityColor(activeLead.priority) }}>
                {activeLead.priority} Priority
              </span>
              {activeLead.assigned_to && (
                <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                  Assigned to <strong>{activeLead.assigned_to}</strong>
                </span>
              )}
            </div>

            <div className="lead-modal-body">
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
                {/* Change Status */}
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
                    Change Status
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {stages.map((s) => {
                      const isActive = activeLead.status === s.name
                      return (
                        <button
                          type="button"
                          key={s.id}
                          onClick={() => void updateLeadStatus(s.name)}
                          style={{
                            padding: '7px 14px',
                            fontSize: '0.82rem',
                            fontWeight: 700,
                            borderRadius: 20,
                            cursor: 'pointer',
                            border: isActive ? 'none' : `2px solid ${s.color}30`,
                            background: isActive ? s.color : 'var(--bg-primary)',
                            color: isActive ? '#fff' : 'var(--text-secondary)',
                            boxShadow: isActive ? `0 2px 10px ${s.color}55` : 'none',
                            transform: isActive ? 'scale(1.05)' : 'scale(1)',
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
                    Lead Info
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                        Organization
                      </span>
                      <span
                        style={{ fontSize: '0.82rem', color: 'var(--primary-600)', fontWeight: 600, cursor: 'pointer' }}
                        onClick={() => {
                          const cid = activeLead.client_id
                          setActiveLead(null)
                          if (cid) navigate(`/organizations/${cid}`)
                        }}
                      >
                        {activeLead.clients?.name || '-'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                        Contact
                      </span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {activeLead.contacts
                          ? `${activeLead.contacts.first_name} ${activeLead.contacts.last_name}`
                          : '-'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                        Value
                      </span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {activeLead.expected_value
                          ? `EGP ${activeLead.expected_value.toLocaleString()}`
                          : '-'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                        Close Date
                      </span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {activeLead.expected_close_date
                          ? new Date(activeLead.expected_close_date).toLocaleDateString()
                          : '-'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>
                        Source
                      </span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {activeLead.source || '-'}
                      </span>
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
                  {activeLead.quotations ? (
                    <div>
                      {activeLead.quotations.status === 'Accepted' && (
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
                          Quote accepted - ready to invoice!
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
                          <strong>{activeLead.quotations.quote_number}</strong>
                          <span className="badge" style={{ fontSize: '0.68rem', marginLeft: 4 }}>
                            {activeLead.quotations.status}
                          </span>
                        </span>
                        <span style={{ fontWeight: 700 }}>
                          EGP {(activeLead.quotations.total || 0).toLocaleString()}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1, padding: '4px', fontSize: '0.75rem', justifyContent: 'center' }}
                          onClick={() => {
                            const linked = activeLead.quotations
                            setActiveLead(null)
                            navigate('/quotations', { state: { openQuote: linked } })
                          }}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1, padding: '4px', fontSize: '0.75rem', justifyContent: 'center' }}
                          onClick={() => void linkQuote('')}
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
                        onChange={(e) => void linkQuote(e.target.value)}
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
                        onClick={() => {
                          setActiveLead(null)
                          navigate('/quotations')
                        }}
                      >
                        <Plus size={12} /> Create New Quote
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
                  {activeLead.invoices ? (
                    <div>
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
                          <strong>{activeLead.invoices.invoice_number}</strong>
                          <span className="badge" style={{ fontSize: '0.68rem', marginLeft: 4 }}>
                            {activeLead.invoices.status}
                          </span>
                        </span>
                        <span style={{ fontWeight: 700 }}>
                          EGP {(activeLead.invoices.total_amount || 0).toLocaleString()}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1, padding: '4px', fontSize: '0.75rem', justifyContent: 'center' }}
                          onClick={() => {
                            const linked = activeLead.invoices
                            setActiveLead(null)
                            navigate('/invoices', { state: { openInvoice: linked } })
                          }}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ flex: 1, padding: '4px', fontSize: '0.75rem', justifyContent: 'center' }}
                          onClick={() => void linkInvoice('')}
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
                        onChange={(e) => void linkInvoice(e.target.value)}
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
                        onClick={() => {
                          setActiveLead(null)
                          navigate('/invoices')
                        }}
                      >
                        <Plus size={12} /> Create New Invoice
                      </button>
                    </div>
                  )}
                </div>

                {/* Notes Box */}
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
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      maxHeight: 200,
                      overflowY: 'auto',
                      marginBottom: 8,
                    }}
                  >
                    {activities.filter((a) => a.type === 'Note').length === 0 ? (
                      <div
                        style={{
                          fontSize: '0.8rem',
                          color: 'var(--text-tertiary)',
                          textAlign: 'center',
                          padding: '12px 0',
                        }}
                      >
                        No notes yet.
                      </div>
                    ) : (
                      activities
                        .filter((a) => a.type === 'Note')
                        .map((act) => (
                          <div
                            key={act.id}
                            style={{
                              background: 'var(--bg-secondary)',
                              borderRadius: 6,
                              padding: '7px 10px',
                              borderLeft: '3px solid var(--status-warning)',
                            }}
                          >
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', marginBottom: 3 }}>
                              {act.created_by || 'System'} - {new Date(act.created_at).toLocaleDateString()}
                            </div>
                            <div
                              style={{
                                fontSize: '0.82rem',
                                color: 'var(--text-secondary)',
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {act.content}
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    <input
                      className="form-input"
                      style={{ flex: 1, padding: '5px 8px', fontSize: '0.8rem' }}
                      placeholder="Add a note..."
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void logNote()
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '0 10px', fontSize: '0.78rem' }}
                      onClick={logNote}
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>

              {/* RIGHT: Activity Log */}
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
                    Add Log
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
                          background:
                            activityForm.type === t ? 'var(--primary-100)' : 'transparent',
                          color:
                            activityForm.type === t
                              ? 'var(--primary-700)'
                              : 'var(--text-tertiary)',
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
                        if (e.key === 'Enter') void logActivity()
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
                        onClick={logActivity}
                      >
                        Log
                      </button>
                    </div>
                  </div>
                </div>

                <div style={{ flex: 1, overflowY: 'auto', padding: '14px 20px' }}>
                  <div
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      color: 'var(--text-tertiary)',
                      marginBottom: 12,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    Activity Log
                  </div>
                  {activities.length === 0 ? (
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
                    activities.map((act) => (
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
        )}
      </Modal>
    </div>
  )
}
