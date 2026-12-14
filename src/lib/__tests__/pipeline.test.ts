import { describe, expect, it } from 'vitest'
import {
  computePipelineStats,
  getPresetDateRange,
  isDateInRange,
  isFollowUpDue,
  isLeadOverdue,
  isLostStatus,
  isWonStatus,
  reorderVisibleStages,
  type EditableStage,
} from '../pipeline'
import type { Lead, PipelineStage } from '../../types/models'

describe('reorderVisibleStages', () => {
  it('reorders visible stages by ID without shifting soft-deleted stages', () => {
    const stages: EditableStage[] = [
      { id: 's1', name: 'New', position: 0, color: '#111', _delete: true },
      { id: 's2', name: 'Qualified', position: 1, color: '#222' },
      { id: 's3', name: 'Proposal', position: 2, color: '#333' },
      { id: 's4', name: 'Won', position: 3, color: '#444' },
    ]

    const result = reorderVisibleStages(stages, 's3', -1)
    const visible = result.filter((s) => !s._delete)

    expect(visible.map((s) => s.id)).toEqual(['s3', 's2', 's4'])
    expect(visible.map((s) => s.position)).toEqual([0, 1, 2])
    expect(result.find((s) => s.id === 's1')?._delete).toBe(true)
  })

  it('returns the original array when moving past boundaries', () => {
    const stages: EditableStage[] = [
      { id: 's1', name: 'New', position: 0, color: '#111' },
      { id: 's2', name: 'Won', position: 1, color: '#222' },
    ]
    expect(reorderVisibleStages(stages, 's1', -1)).toBe(stages)
    expect(reorderVisibleStages(stages, 's2', 1)).toBe(stages)
  })
})

describe('SalesPipeline date presets, health indicators & stats', () => {
  const refNow = new Date(2026, 11, 15, 14, 0, 0) // Dec 15, 2026
  const stages: PipelineStage[] = [
    { id: 's1', name: 'Qualified', position: 0, color: '#3b82f6', stage_type: 'open', probability: 20 },
    { id: 's2', name: 'Proposal', position: 1, color: '#f59e0b', stage_type: 'open', probability: 60 },
    { id: 's3', name: 'Contract Signed', position: 2, color: '#22c55e', stage_type: 'won', probability: 100 },
    { id: 's4', name: 'Closed Lost', position: 3, color: '#ef4444', stage_type: 'lost', probability: 0 },
  ]

  it('computes preset date ranges accurately', () => {
    const thisMonth = getPresetDateRange('thisMonth', refNow)
    expect(isDateInRange('2026-12-01T00:00:00', thisMonth)).toBe(true)
    expect(isDateInRange('2026-11-30T23:59:59', thisMonth)).toBe(false)

    const lastMonth = getPresetDateRange('lastMonth', refNow)
    expect(isDateInRange('2026-11-15T12:00:00', lastMonth)).toBe(true)
    expect(isDateInRange('2026-12-01T00:00:00', lastMonth)).toBe(false)

    const last7 = getPresetDateRange('last7', refNow)
    expect(isDateInRange('2026-12-09T08:00:00', last7)).toBe(true)
    expect(isDateInRange('2026-12-08T23:00:00', last7)).toBe(false)

    const custom = getPresetDateRange('custom', refNow, '2026-12-10', '2026-12-12')
    expect(isDateInRange('2026-12-11T10:00:00', custom)).toBe(true)
    expect(isDateInRange('2026-12-13T00:00:00', custom)).toBe(false)
  })

  it('respects custom stage_type for won/lost detection and computes weighted forecast & win rate', () => {
    expect(isWonStatus('Contract Signed', stages)).toBe(true)
    expect(isLostStatus('Closed Lost', stages)).toBe(true)

    const leads: Lead[] = [
      {
        id: '1',
        title: 'Deal A',
        status: 'Proposal',
        priority: 'High',
        expected_value: '5000' as unknown as number,
        expected_close_date: '2026-12-20',
        next_follow_up_date: '2026-12-15',
      },
      {
        id: '2',
        title: 'Deal B',
        status: 'Qualified',
        priority: 'Medium',
        expected_value: 2500,
        expected_close_date: '2026-12-10', // overdue relative to Dec 15
      },
      {
        id: '3',
        title: 'Deal C',
        status: 'Contract Signed',
        priority: 'High',
        expected_value: 10000,
        expected_close_date: '2026-12-10',
      },
      {
        id: '4',
        title: 'Deal D',
        status: 'Closed Lost',
        priority: 'Low',
        expected_value: 3000,
        expected_close_date: '2026-12-05',
      },
    ]

    expect(isLeadOverdue(leads[1], refNow.getTime(), stages)).toBe(true)
    expect(isLeadOverdue(leads[2], refNow.getTime(), stages)).toBe(false)
    expect(isFollowUpDue(leads[0], refNow.getTime(), stages)).toBe(true)

    const monthRange = getPresetDateRange('thisMonth', refNow)
    const stats = computePipelineStats(leads, monthRange, stages, refNow.getTime())

    expect(stats.activeCount).toBe(2)
    expect(stats.activeValue).toBe(7500)
    // Weighted: 5000 * 60% (3000) + 2500 * 20% (500) = 3500
    expect(stats.weightedValue).toBe(3500)
    expect(stats.wonCount).toBe(1)
    expect(stats.wonValue).toBe(10000)
    expect(stats.lostCount).toBe(1)
    expect(stats.lostValue).toBe(3000)
    expect(stats.winRate).toBe(50)
    expect(stats.closingCount).toBe(2)
    expect(stats.overdueCount).toBe(1)
  })
})
