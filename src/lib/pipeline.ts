import type { Lead, PipelineStage, StageType } from '../types/models'

export interface EditableStage extends PipelineStage {
  _new?: boolean
  _delete?: boolean
}

export type DatePreset =
  | 'all'
  | 'today'
  | 'last7'
  | 'thisMonth'
  | 'lastMonth'
  | 'thisQuarter'
  | 'thisYear'
  | 'custom'

export type LeadDateField = 'created_at' | 'updated_at' | 'expected_close_date' | 'closed_at'

export interface DateRange {
  start: Date | null
  end: Date | null
}

export const DATE_PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: 'all', label: 'All Time' },
  { key: 'today', label: 'Today' },
  { key: 'last7', label: 'Last 7 Days' },
  { key: 'thisMonth', label: 'This Month' },
  { key: 'lastMonth', label: 'Last Month' },
  { key: 'thisQuarter', label: 'This Quarter' },
  { key: 'thisYear', label: 'This Year' },
  { key: 'custom', label: 'Custom' },
]

export function reorderVisibleStages(
  allStages: EditableStage[],
  stageId: string,
  direction: -1 | 1
): EditableStage[] {
  const visible = allStages.filter((s) => !s._delete)
  const visibleIdx = visible.findIndex((s) => s.id === stageId)
  const targetIdx = visibleIdx + direction
  if (visibleIdx < 0 || targetIdx < 0 || targetIdx >= visible.length) return allStages

  const reordered = [...visible]
  ;[reordered[visibleIdx], reordered[targetIdx]] = [reordered[targetIdx], reordered[visibleIdx]]
  const withPositions = reordered.map((s, idx) => ({ ...s, position: idx }))

  const deleted = allStages.filter((s) => s._delete)
  return [...withPositions, ...deleted]
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)
}

export function getPresetDateRange(
  preset: DatePreset,
  now: Date = new Date(),
  customFrom = '',
  customTo = ''
): DateRange {
  switch (preset) {
    case 'all':
      return { start: null, end: null }
    case 'today':
      return { start: startOfDay(now), end: endOfDay(now) }
    case 'last7': {
      const start = new Date(now)
      start.setDate(start.getDate() - 6)
      return { start: startOfDay(start), end: endOfDay(now) }
    }
    case 'thisMonth':
      return {
        start: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
        end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
      }
    case 'lastMonth':
      return {
        start: new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0),
        end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999),
      }
    case 'thisQuarter': {
      const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3
      return {
        start: new Date(now.getFullYear(), quarterStartMonth, 1, 0, 0, 0, 0),
        end: new Date(now.getFullYear(), quarterStartMonth + 3, 0, 23, 59, 59, 999),
      }
    }
    case 'thisYear':
      return {
        start: new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0),
        end: new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999),
      }
    case 'custom': {
      const start = customFrom ? startOfDay(new Date(`${customFrom}T00:00:00`)) : null
      const end = customTo ? endOfDay(new Date(`${customTo}T00:00:00`)) : null
      return {
        start: start && !Number.isNaN(start.getTime()) ? start : null,
        end: end && !Number.isNaN(end.getTime()) ? end : null,
      }
    }
  }
}

export function isDateInRange(dateStr: string | null | undefined, range: DateRange): boolean {
  if (!range.start && !range.end) return true
  if (!dateStr) return false
  const dt = new Date(dateStr)
  if (Number.isNaN(dt.getTime())) return false
  if (range.start && dt < range.start) return false
  if (range.end && dt > range.end) return false
  return true
}

export function isWonStatus(status: string, stages: PipelineStage[] = []): boolean {
  const matched = stages.find((s) => s.name.toLowerCase() === status.trim().toLowerCase())
  if (matched?.stage_type) return matched.stage_type === 'won'
  const s = status.trim().toLowerCase()
  return s === 'won' || s === 'closed won' || s === 'closed-won'
}

export function isLostStatus(status: string, stages: PipelineStage[] = []): boolean {
  const matched = stages.find((s) => s.name.toLowerCase() === status.trim().toLowerCase())
  if (matched?.stage_type) return matched.stage_type === 'lost'
  const s = status.trim().toLowerCase()
  return s === 'lost' || s === 'closed lost' || s === 'closed-lost'
}

export function getStageType(stage: PipelineStage): StageType {
  if (stage.stage_type === 'won' || stage.stage_type === 'lost' || stage.stage_type === 'open') {
    return stage.stage_type
  }
  if (isWonStatus(stage.name)) return 'won'
  if (isLostStatus(stage.name)) return 'lost'
  return 'open'
}

export function getStageProbability(status: string, stages: PipelineStage[]): number {
  const matched = stages.find((s) => s.name === status)
  if (matched && typeof matched.probability === 'number') {
    return matched.probability
  }
  if (isWonStatus(status, stages)) return 100
  if (isLostStatus(status, stages)) return 0
  return 25
}

export function isLeadOverdue(lead: Lead, nowMs: number, stages: PipelineStage[] = []): boolean {
  if (!lead.expected_close_date) return false
  if (isWonStatus(lead.status, stages) || isLostStatus(lead.status, stages)) return false
  const closeEnd = endOfDay(new Date(`${lead.expected_close_date}T00:00:00`)).getTime()
  return !Number.isNaN(closeEnd) && closeEnd < nowMs
}

export function isFollowUpDue(lead: Lead, nowMs: number, stages: PipelineStage[] = []): boolean {
  if (!lead.next_follow_up_date) return false
  if (isWonStatus(lead.status, stages) || isLostStatus(lead.status, stages)) return false
  const followStart = startOfDay(new Date(`${lead.next_follow_up_date}T00:00:00`)).getTime()
  return !Number.isNaN(followStart) && followStart <= nowMs
}

export function getDaysSince(dateStr: string | null | undefined, nowMs: number): number | null {
  if (!dateStr) return null
  const ms = new Date(dateStr).getTime()
  if (Number.isNaN(ms)) return null
  return Math.max(0, Math.floor((nowMs - ms) / (1000 * 60 * 60 * 24)))
}

export interface PipelineStats {
  activeCount: number
  activeValue: number
  weightedValue: number
  wonCount: number
  wonValue: number
  lostCount: number
  lostValue: number
  winRate: number | null
  closingCount: number
  closingValue: number
  overdueCount: number
}

export function computePipelineStats(
  leads: Lead[],
  closingRange: DateRange,
  stages: PipelineStage[] = [],
  nowMs: number = Date.now()
): PipelineStats {
  let activeCount = 0
  let activeValue = 0
  let weightedValue = 0
  let wonCount = 0
  let wonValue = 0
  let lostCount = 0
  let lostValue = 0
  let closingCount = 0
  let closingValue = 0
  let overdueCount = 0

  for (const lead of leads) {
    const val = Number(lead.expected_value) || 0
    if (isWonStatus(lead.status, stages)) {
      wonCount += 1
      wonValue += val
    } else if (isLostStatus(lead.status, stages)) {
      lostCount += 1
      lostValue += val
    } else {
      activeCount += 1
      activeValue += val
      const prob = getStageProbability(lead.status, stages)
      weightedValue += Math.round((val * prob) / 100)

      if (lead.expected_close_date && isDateInRange(lead.expected_close_date, closingRange)) {
        closingCount += 1
        closingValue += val
      }
      if (isLeadOverdue(lead, nowMs, stages)) {
        overdueCount += 1
      }
    }
  }

  const closedTotal = wonCount + lostCount
  const winRate = closedTotal > 0 ? Math.round((wonCount / closedTotal) * 100) : null

  return {
    activeCount,
    activeValue,
    weightedValue,
    wonCount,
    wonValue,
    lostCount,
    lostValue,
    winRate,
    closingCount,
    closingValue,
    overdueCount,
  }
}
