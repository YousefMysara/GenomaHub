import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import ConfirmModal from '../components/ConfirmModal'
import CloseDealModal from '../components/pipeline/CloseDealModal'
import LeadDetailModal from '../components/pipeline/LeadDetailModal'
import LeadFormModal from '../components/pipeline/LeadFormModal'
import PipelineKanban from '../components/pipeline/PipelineKanban'
import PipelineStats from '../components/pipeline/PipelineStats'
import PipelineTable from '../components/pipeline/PipelineTable'
import PipelineToolbar from '../components/pipeline/PipelineToolbar'
import { useToast } from '../contexts/useToast'
import {
  computePipelineStats,
  DATE_PRESETS,
  getPresetDateRange,
  isDateInRange,
  isLostStatus,
  isWonStatus,
  type DatePreset,
  type LeadDateField,
} from '../lib/pipeline'
import {
  deleteLeadRecord,
  fetchLeadActivities,
  fetchPipelineBundle,
  logLeadActivity,
  updateLeadRecord,
  type PipelineInvoiceOption,
  type PipelineQuoteOption,
} from '../services/pipelineService'
import type { Contact, Lead, LeadActivity, PipelineStage } from '../types/models'

export default function SalesPipeline() {
  const navigate = useNavigate()
  const { addToast } = useToast()

  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban')
  const [search, setSearch] = useState('')
  const [datePreset, setDatePreset] = useState<DatePreset>('all')
  const [dateField, setDateField] = useState<LeadDateField>('updated_at')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [stageFilter, setStageFilter] = useState('All')
  const [priorityFilter, setPriorityFilter] = useState('All')
  const [assigneeFilter, setAssigneeFilter] = useState('All')
  const [refDate] = useState(() => new Date())
  const [nowMs] = useState(() => Date.now())

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [leads, setLeads] = useState<Lead[]>([])
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [quotes, setQuotes] = useState<PipelineQuoteOption[]>([])
  const [invoices, setInvoices] = useState<PipelineInvoiceOption[]>([])

  const [activeLead, setActiveLead] = useState<Lead | null>(null)
  const [activities, setActivities] = useState<LeadActivity[]>([])

  const [showFormModal, setShowFormModal] = useState(false)
  const [editingLead, setEditingLead] = useState<Lead | null>(null)

  const [deletingLead, setDeletingLead] = useState<Lead | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [pendingClose, setPendingClose] = useState<{
    lead: Lead
    targetStage: string
    outcome: 'won' | 'lost'
  } | null>(null)
  const [closingDeal, setClosingDeal] = useState(false)

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    try {
      const bundle = await fetchPipelineBundle()
      setLeads(bundle.leads)
      setStages(bundle.stages)
      setContacts(bundle.contacts)
      setQuotes(bundle.quotes)
      setInvoices(bundle.invoices)
      setError(null)
    } catch (err) {
      console.error('Error loading sales pipeline:', err)
      setError(err instanceof Error ? err.message : 'Failed to load pipeline.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => loadData(false))
  }, [loadData])

  const loadActivities = useCallback(async (leadId: string) => {
    try {
      const rows = await fetchLeadActivities(leadId)
      setActivities(rows)
    } catch (err) {
      console.error('Failed to load lead activities:', err)
    }
  }, [])

  const openLead = (lead: Lead) => {
    setActiveLead(lead)
    void loadActivities(lead.id)
  }

  const commitStageChange = async (
    lead: Lead,
    targetStage: string,
    extra: { closedAt?: string | null; finalValue?: number | null; lostReason?: string | null } = {}
  ) => {
    const oldStatus = lead.status
    const oldUpdatedAt = lead.updated_at
    const updatedAt = new Date().toISOString()

    const optimisticPatch: Partial<Lead> = {
      status: targetStage,
      updated_at: updatedAt,
      closed_at: extra.closedAt !== undefined ? extra.closedAt : lead.closed_at,
      lost_reason: extra.lostReason !== undefined ? extra.lostReason : lead.lost_reason,
      expected_value:
        extra.finalValue !== undefined ? extra.finalValue : lead.expected_value,
    }

    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, ...optimisticPatch } : l)))
    if (activeLead?.id === lead.id) {
      setActiveLead((prev) => (prev ? { ...prev, ...optimisticPatch } : prev))
    }

    try {
      await updateLeadRecord(lead.id, {
        status: targetStage,
        closed_at: extra.closedAt !== undefined ? extra.closedAt : lead.closed_at,
        lost_reason: extra.lostReason !== undefined ? extra.lostReason : lead.lost_reason,
        ...(extra.finalValue !== undefined ? { expected_value: extra.finalValue } : {}),
      })

      const detail =
        extra.lostReason && isLostStatus(targetStage, stages)
          ? `Moved from ${oldStatus} to ${targetStage} (Reason: ${extra.lostReason})`
          : `Moved from ${oldStatus} to ${targetStage}`
      await logLeadActivity(lead.id, 'Status Change', detail, 'System')
      if (activeLead?.id === lead.id) {
        void loadActivities(lead.id)
      }
    } catch (err) {
      console.error(err)
      setLeads((prev) =>
        prev.map((l) =>
          l.id === lead.id ? { ...l, status: oldStatus, updated_at: oldUpdatedAt } : l
        )
      )
      if (activeLead?.id === lead.id) {
        setActiveLead((prev) => (prev ? { ...prev, status: oldStatus, updated_at: oldUpdatedAt } : prev))
      }
      addToast('Failed to update deal stage', 'error')
    }
  }

  const handleMoveLeadStage = (lead: Lead, targetStageName: string) => {
    if (lead.status === targetStageName) return

    const goingWon = isWonStatus(targetStageName, stages)
    const goingLost = isLostStatus(targetStageName, stages)
    if (goingWon || goingLost) {
      setPendingClose({
        lead,
        targetStage: targetStageName,
        outcome: goingWon ? 'won' : 'lost',
      })
      return
    }

    // Reopening a closed deal clears closed_at & lost_reason
    const wasClosed = isWonStatus(lead.status, stages) || isLostStatus(lead.status, stages)
    void commitStageChange(
      lead,
      targetStageName,
      wasClosed ? { closedAt: null, lostReason: null } : {}
    )
  }

  const handleConfirmCloseDeal = async (payload: {
    closedAt: string
    finalValue?: number | null
    lostReason?: string | null
  }) => {
    if (!pendingClose) return
    setClosingDeal(true)
    await commitStageChange(pendingClose.lead, pendingClose.targetStage, payload)
    setClosingDeal(false)
    setPendingClose(null)
  }

  const handleConfirmDeleteLead = async () => {
    if (!deletingLead) return
    setDeleting(true)
    try {
      await deleteLeadRecord(deletingLead.id)
      addToast('Deal deleted')
      if (activeLead?.id === deletingLead.id) setActiveLead(null)
      setDeletingLead(null)
      void loadData(false)
    } catch (err) {
      console.error(err)
      addToast('Failed to delete deal', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const assignees = useMemo(
    () =>
      Array.from(
        new Set(leads.map((l) => l.assigned_to?.trim()).filter((x): x is string => Boolean(x)))
      ).sort(),
    [leads]
  )

  const activeDateRange = useMemo(
    () => getPresetDateRange(datePreset, refDate, customFrom, customTo),
    [datePreset, refDate, customFrom, customTo]
  )

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase()
    return leads.filter((l) => {
      if (stageFilter !== 'All' && l.status !== stageFilter) return false
      if (priorityFilter !== 'All' && l.priority !== priorityFilter) return false
      if (assigneeFilter !== 'All' && (l.assigned_to || '') !== assigneeFilter) return false
      if (
        q &&
        !(l.title || '').toLowerCase().includes(q) &&
        !(l.clients?.name || '').toLowerCase().includes(q)
      ) {
        return false
      }
      const dateValue =
        dateField === 'closed_at' ? l.closed_at || l.updated_at : l[dateField]
      return isDateInRange(dateValue, activeDateRange)
    })
  }, [leads, stageFilter, priorityFilter, assigneeFilter, search, dateField, activeDateRange])

  const closingRange = useMemo(
    () => (datePreset === 'all' ? getPresetDateRange('thisMonth', refDate) : activeDateRange),
    [datePreset, refDate, activeDateRange]
  )

  const stats = useMemo(
    () => computePipelineStats(filteredLeads, closingRange, stages, nowMs),
    [filteredLeads, closingRange, stages, nowMs]
  )

  const activePresetLabel =
    DATE_PRESETS.find((p) => p.key === datePreset)?.label || 'All Time'

  return (
    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="page-header">
        <div className="page-header-row">
          <div>
            <h1>Sales Pipeline</h1>
            <p>Track deals from first touch through quotation, invoicing, and close</p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditingLead(null)
              setShowFormModal(true)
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

      <PipelineStats
        stats={stats}
        datePreset={datePreset}
        activePresetLabel={activePresetLabel}
      />

      <PipelineToolbar
        search={search}
        onSearchChange={setSearch}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        datePreset={datePreset}
        onDatePresetChange={setDatePreset}
        dateField={dateField}
        onDateFieldChange={setDateField}
        customFrom={customFrom}
        onCustomFromChange={setCustomFrom}
        customTo={customTo}
        onCustomToChange={setCustomTo}
        stageFilter={stageFilter}
        onStageFilterChange={setStageFilter}
        priorityFilter={priorityFilter}
        onPriorityFilterChange={setPriorityFilter}
        assigneeFilter={assigneeFilter}
        onAssigneeFilterChange={setAssigneeFilter}
        stages={stages}
        assignees={assignees}
        onResetAll={() => {
          setDatePreset('all')
          setCustomFrom('')
          setCustomTo('')
          setSearch('')
          setStageFilter('All')
          setPriorityFilter('All')
          setAssigneeFilter('All')
        }}
      />

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 'var(--space-2xl)', color: 'var(--text-tertiary)' }}>
            Loading pipeline...
          </div>
        ) : viewMode === 'kanban' ? (
          <PipelineKanban
            stages={stages}
            leads={filteredLeads}
            nowMs={nowMs}
            onOpenLead={openLead}
            onMoveLeadStage={handleMoveLeadStage}
          />
        ) : (
          <PipelineTable
            leads={filteredLeads}
            stages={stages}
            nowMs={nowMs}
            onOpenLead={openLead}
          />
        )}
      </div>

      <LeadFormModal
        key={editingLead ? editingLead.id : showFormModal ? 'new-lead' : 'closed-lead'}
        isOpen={showFormModal}
        onClose={() => {
          setShowFormModal(false)
          setEditingLead(null)
        }}
        lead={editingLead}
        stages={stages}
        contacts={contacts}
        onContactAdded={(newContact) => setContacts((prev) => [...prev, newContact])}
        onSaved={() => void loadData(false)}
      />

      <LeadDetailModal
        key={activeLead?.id || 'no-lead'}
        lead={activeLead}
        stages={stages}
        activities={activities}
        quotes={quotes}
        invoices={invoices}
        onClose={() => setActiveLead(null)}
        onEditLead={(lead) => {
          setActiveLead(null)
          setEditingLead(lead)
          setShowFormModal(true)
        }}
        onDeleteLead={(lead) => setDeletingLead(lead)}
        onSelectStage={handleMoveLeadStage}
        onLeadUpdated={(updated) => {
          setActiveLead(updated)
          setLeads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)))
        }}
        onRefreshActivities={(leadId) => void loadActivities(leadId)}
        onRefreshBundle={() => void loadData(false)}
        onNavigateOrg={(clientId) => {
          setActiveLead(null)
          navigate(`/organizations/${clientId}`)
        }}
        onViewQuote={(quote) => {
          setActiveLead(null)
          navigate('/quotations', { state: { openQuote: quote } })
        }}
        onCreateQuoteForLead={(lead) => {
          setActiveLead(null)
          navigate('/quotations', { state: { fromLead: lead } })
        }}
        onViewInvoice={(invoice) => {
          setActiveLead(null)
          navigate('/invoices', { state: { openInvoice: invoice } })
        }}
        onCreateInvoiceForLead={(lead) => {
          setActiveLead(null)
          navigate('/invoices', { state: { fromLead: lead, fromQuote: lead.quotations || undefined } })
        }}
      />

      <CloseDealModal
        key={pendingClose ? `${pendingClose.lead.id}-${pendingClose.targetStage}` : 'close-idle'}
        isOpen={!!pendingClose}
        lead={pendingClose?.lead || null}
        targetStageName={pendingClose?.targetStage || ''}
        outcome={pendingClose?.outcome || 'won'}
        submitting={closingDeal}
        onConfirm={(payload) => void handleConfirmCloseDeal(payload)}
        onCancel={() => setPendingClose(null)}
      />

      <ConfirmModal
        isOpen={!!deletingLead}
        title="Delete Deal"
        message={
          <>
            Delete <strong>{deletingLead?.title}</strong> and its activity history? This cannot be
            undone.
          </>
        }
        confirmLabel="Delete Deal"
        loading={deleting}
        onConfirm={handleConfirmDeleteLead}
        onCancel={() => setDeletingLead(null)}
      />
    </div>
  )
}
