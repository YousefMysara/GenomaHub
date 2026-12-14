import type { PipelineStage } from '../types/models'

export interface EditableStage extends PipelineStage {
  _new?: boolean
  _delete?: boolean
}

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
