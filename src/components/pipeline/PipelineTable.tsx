import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, AlertTriangle } from 'lucide-react'
import { isLeadOverdue } from '../../lib/pipeline'
import { formatDateLabel } from '../../lib/formatters'
import type { Lead, PipelineStage } from '../../types/models'

type SortField = 'expected_value' | 'expected_close_date' | 'priority' | 'updated_at'

interface PipelineTableProps {
  leads: Lead[]
  stages: PipelineStage[]
  nowMs: number
  onOpenLead: (lead: Lead) => void
}

const PRIORITY_RANK: Record<string, number> = {
  Urgent: 4,
  High: 3,
  Medium: 2,
  Low: 1,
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

export default function PipelineTable({ leads, stages, nowMs, onOpenLead }: PipelineTableProps) {
  const [sortField, setSortField] = useState<SortField>('updated_at')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir('desc')
    }
  }

  const sorted = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1
    return [...leads].sort((a, b) => {
      if (sortField === 'expected_value') {
        return ((Number(a.expected_value) || 0) - (Number(b.expected_value) || 0)) * dir
      }
      if (sortField === 'priority') {
        return ((PRIORITY_RANK[a.priority] || 0) - (PRIORITY_RANK[b.priority] || 0)) * dir
      }
      if (sortField === 'expected_close_date') {
        const ta = a.expected_close_date ? new Date(a.expected_close_date).getTime() : 0
        const tb = b.expected_close_date ? new Date(b.expected_close_date).getTime() : 0
        return (ta - tb) * dir
      }
      const ta = new Date(a.updated_at || a.created_at || 0).getTime()
      const tb = new Date(b.updated_at || b.created_at || 0).getTime()
      return (ta - tb) * dir
    })
  }, [leads, sortField, sortDir])

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return null
    return sortDir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
  }

  return (
    <div className="table-container" style={{ height: '100%', overflowY: 'auto' }}>
      <table className="data-table">
        <thead>
          <tr>
            <th>Deal</th>
            <th>Organization</th>
            <th>Stage</th>
            <th onClick={() => toggleSort('priority')}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Priority {renderSortIcon('priority')}
              </span>
            </th>
            <th onClick={() => toggleSort('expected_value')}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Value {renderSortIcon('expected_value')}
              </span>
            </th>
            <th onClick={() => toggleSort('expected_close_date')}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Close Date {renderSortIcon('expected_close_date')}
              </span>
            </th>
            <th>Assigned</th>
            <th onClick={() => toggleSort('updated_at')}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                Updated {renderSortIcon('updated_at')}
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td
                colSpan={8}
                style={{ textAlign: 'center', padding: 'var(--space-2xl)', color: 'var(--text-tertiary)' }}
              >
                No deals match your filters.
              </td>
            </tr>
          ) : (
            sorted.map((lead) => {
              const overdue = isLeadOverdue(lead, nowMs, stages)
              return (
                <tr
                  key={lead.id}
                  className="row-hover"
                  style={{ cursor: 'pointer' }}
                  onClick={() => onOpenLead(lead)}
                >
                  <td style={{ fontWeight: 600 }}>
                    {lead.title}
                    {overdue && (
                      <span
                        className="badge badge-danger"
                        style={{ marginLeft: 8, fontSize: '0.62rem', padding: '1px 6px' }}
                      >
                        <AlertTriangle size={10} /> Overdue
                      </span>
                    )}
                  </td>
                  <td>{lead.clients?.name || '—'}</td>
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
                    {lead.expected_value ? `EGP ${Number(lead.expected_value).toLocaleString()}` : '—'}
                  </td>
                  <td style={{ color: overdue ? 'var(--status-danger)' : 'var(--text-tertiary)' }}>
                    {formatDateLabel(lead.expected_close_date)}
                  </td>
                  <td style={{ color: 'var(--text-tertiary)' }}>{lead.assigned_to || '—'}</td>
                  <td style={{ color: 'var(--text-tertiary)' }}>
                    {formatDateLabel(lead.updated_at || lead.created_at)}
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
