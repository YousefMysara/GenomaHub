import { useRef, type DragEvent } from 'react'
import { AlertTriangle, Building2, Clock } from 'lucide-react'
import { getDaysSince, isFollowUpDue, isLeadOverdue } from '../../lib/pipeline'
import type { Lead, PipelineStage } from '../../types/models'

interface PipelineKanbanProps {
  stages: PipelineStage[]
  leads: Lead[]
  nowMs: number
  onOpenLead: (lead: Lead) => void
  onMoveLeadStage: (lead: Lead, targetStageName: string) => void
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

export default function PipelineKanban({
  stages,
  leads,
  nowMs,
  onOpenLead,
  onMoveLeadStage,
}: PipelineKanbanProps) {
  const dragLeadRef = useRef<Lead | null>(null)

  const handleDragStart = (e: DragEvent<HTMLDivElement>, lead: Lead) => {
    dragLeadRef.current = lead
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
  }

  const handleDrop = (e: DragEvent<HTMLDivElement>, stageName: string) => {
    e.preventDefault()
    const lead = dragLeadRef.current
    dragLeadRef.current = null
    if (!lead || lead.status === stageName) return
    onMoveLeadStage(lead, stageName)
  }

  return (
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
        const stageLeads = leads.filter((l) => l.status === stage.name)
        const total = stageLeads.reduce((s, l) => s + (Number(l.expected_value) || 0), 0)

        return (
          <div
            key={stage.id}
            className="kanban-column"
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, stage.name)}
            style={{
              flex: '1 1 0',
              minWidth: 210,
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
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span style={{ fontWeight: 700, fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                  {stage.name}
                </span>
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
                <span style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--text-tertiary)' }}>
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
              {stageLeads.map((lead) => {
                const overdue = isLeadOverdue(lead, nowMs, stages)
                const followDue = isFollowUpDue(lead, nowMs, stages)
                const ageDays = getDaysSince(lead.updated_at || lead.created_at, nowMs)

                return (
                  <div
                    key={lead.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, lead)}
                    onClick={() => onOpenLead(lead)}
                    className="card row-hover"
                    style={{
                      padding: '10px 12px',
                      cursor: 'grab',
                      borderLeft: `3px solid ${getPriorityColor(lead.priority)}`,
                      userSelect: 'none',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 6,
                        marginBottom: 4,
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: '0.85rem', lineHeight: 1.3 }}>
                        {lead.title}
                      </div>
                      {ageDays !== null && ageDays > 0 && (
                        <span
                          title={`Last updated ${ageDays} day(s) ago`}
                          style={{
                            fontSize: '0.68rem',
                            color: ageDays >= 14 ? 'var(--status-warning)' : 'var(--text-tertiary)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {ageDays}d
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        marginBottom: 6,
                      }}
                    >
                      <Building2 size={11} /> {lead.clients?.name || 'No org'}
                    </div>

                    {(overdue || followDue) && (
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
                        {overdue && (
                          <span
                            className="badge badge-danger"
                            style={{ fontSize: '0.62rem', padding: '1px 6px' }}
                          >
                            <AlertTriangle size={10} /> Overdue
                          </span>
                        )}
                        {followDue && (
                          <span
                            className="badge badge-warning"
                            style={{ fontSize: '0.62rem', padding: '1px 6px' }}
                          >
                            <Clock size={10} /> Follow-up
                          </span>
                        )}
                      </div>
                    )}

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>
                        {lead.contacts
                          ? `${lead.contacts.first_name} ${lead.contacts.last_name}`
                          : ''}
                      </span>
                      {lead.expected_value ? (
                        <span
                          style={{
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            color: 'var(--primary-600)',
                          }}
                        >
                          EGP {Number(lead.expected_value).toLocaleString()}
                        </span>
                      ) : null}
                    </div>

                    {/* Accessible quick stage switcher */}
                    <div
                      style={{ marginTop: 6 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        aria-label={`Change stage for ${lead.title}`}
                        className="form-input"
                        value={lead.status}
                        onChange={(e) => onMoveLeadStage(lead, e.target.value)}
                        style={{
                          padding: '2px 24px 2px 6px',
                          fontSize: '0.72rem',
                          backgroundColor: 'var(--bg-primary)',
                        }}
                      >
                        {stages.map((s) => (
                          <option key={s.id} value={s.name}>
                            Stage: {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )
              })}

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
  )
}
