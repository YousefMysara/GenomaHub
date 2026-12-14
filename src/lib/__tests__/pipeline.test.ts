import { describe, expect, it } from 'vitest'
import { reorderVisibleStages, type EditableStage } from '../pipeline'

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
