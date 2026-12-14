import { List, Target } from 'lucide-react'
import SearchInput from '../SearchInput'
import { DATE_PRESETS, type DatePreset, type LeadDateField } from '../../lib/pipeline'
import type { PipelineStage } from '../../types/models'

interface PipelineToolbarProps {
  search: string
  onSearchChange: (val: string) => void
  viewMode: 'kanban' | 'table'
  onViewModeChange: (mode: 'kanban' | 'table') => void
  datePreset: DatePreset
  onDatePresetChange: (preset: DatePreset) => void
  dateField: LeadDateField
  onDateFieldChange: (field: LeadDateField) => void
  customFrom: string
  onCustomFromChange: (val: string) => void
  customTo: string
  onCustomToChange: (val: string) => void
  stageFilter: string
  onStageFilterChange: (val: string) => void
  priorityFilter: string
  onPriorityFilterChange: (val: string) => void
  assigneeFilter: string
  onAssigneeFilterChange: (val: string) => void
  stages: PipelineStage[]
  assignees: string[]
  onResetAll: () => void
}

export default function PipelineToolbar({
  search,
  onSearchChange,
  viewMode,
  onViewModeChange,
  datePreset,
  onDatePresetChange,
  dateField,
  onDateFieldChange,
  customFrom,
  onCustomFromChange,
  customTo,
  onCustomToChange,
  stageFilter,
  onStageFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  assigneeFilter,
  onAssigneeFilterChange,
  stages,
  assignees,
  onResetAll,
}: PipelineToolbarProps) {
  const hasFilters =
    datePreset !== 'all' ||
    Boolean(search.trim()) ||
    stageFilter !== 'All' ||
    priorityFilter !== 'All' ||
    assigneeFilter !== 'All'

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-sm)',
        marginBottom: 'var(--space-md)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 'var(--space-sm)',
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 'var(--space-sm)',
            alignItems: 'center',
            flexWrap: 'wrap',
            flex: 1,
          }}
        >
          <SearchInput
            placeholder="Search deals, orgs..."
            ariaLabel="Search deals"
            value={search}
            onChange={onSearchChange}
            style={{ maxWidth: 240, margin: 0 }}
          />

          <select
            className="form-input"
            aria-label="Filter by stage"
            value={stageFilter}
            onChange={(e) => onStageFilterChange(e.target.value)}
            style={{ width: 'auto', padding: '7px 32px 7px 12px', fontSize: '0.84rem' }}
          >
            <option value="All">All Stages</option>
            {stages.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            className="form-input"
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => onPriorityFilterChange(e.target.value)}
            style={{ width: 'auto', padding: '7px 32px 7px 12px', fontSize: '0.84rem' }}
          >
            <option value="All">All Priorities</option>
            {['Urgent', 'High', 'Medium', 'Low'].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {assignees.length > 0 && (
            <select
              className="form-input"
              aria-label="Filter by assignee"
              value={assigneeFilter}
              onChange={(e) => onAssigneeFilterChange(e.target.value)}
              style={{ width: 'auto', padding: '7px 32px 7px 12px', fontSize: '0.84rem' }}
            >
              <option value="All">All Assignees</option>
              {assignees.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          )}

          <select
            className="form-input"
            aria-label="Date filter field"
            value={dateField}
            onChange={(e) => onDateFieldChange(e.target.value as LeadDateField)}
            style={{ width: 'auto', padding: '7px 32px 7px 12px', fontSize: '0.84rem' }}
          >
            <option value="updated_at">Date: Updated</option>
            <option value="created_at">Date: Created</option>
            <option value="expected_close_date">Date: Expected Close</option>
            <option value="closed_at">Date: Closed</option>
          </select>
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
              onClick={() => onViewModeChange(mode)}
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

      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)', flexWrap: 'wrap' }}>
        <div className="filters-row">
          {DATE_PRESETS.map((preset) => (
            <button
              type="button"
              key={preset.key}
              className={`filter-chip ${datePreset === preset.key ? 'active' : ''}`}
              onClick={() => onDatePresetChange(preset.key)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {datePreset === 'custom' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="date"
              aria-label="From date"
              className="form-input"
              style={{ width: 'auto', padding: '5px 10px', fontSize: '0.82rem' }}
              value={customFrom}
              onChange={(e) => onCustomFromChange(e.target.value)}
            />
            <span style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>to</span>
            <input
              type="date"
              aria-label="To date"
              className="form-input"
              style={{ width: 'auto', padding: '5px 10px', fontSize: '0.82rem' }}
              value={customTo}
              onChange={(e) => onCustomToChange(e.target.value)}
            />
          </div>
        )}

        {hasFilters && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onResetAll}>
            Reset All
          </button>
        )}
      </div>
    </div>
  )
}
