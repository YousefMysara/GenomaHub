import { describe, expect, it, vi } from 'vitest'
import {
  buildInventoryCsv,
  calculateInventorySummary,
  getFefoRecommendedBatchId,
  parseSerialList,
  sortBatchesFEFO,
  type InventorySummaryProduct,
} from '../inventoryUtils'
import { downloadInventoryLabelPDF } from '../printInventoryLabel'
import type { InventoryBatch } from '../../types/models'

const NOW = new Date('2026-06-15T12:00:00Z').getTime()

function makeBatch(overrides: Partial<InventoryBatch> = {}): InventoryBatch {
  return {
    id: 'b-1',
    product_id: 'p-1',
    quantity: 5,
    status: 'Available',
    location: 'Fridge A',
    lot_number: 'LOT-100',
    expiry_date: '2026-08-01',
    ...overrides,
  }
}

describe('inventoryUtils', () => {
  it('parses, trims, and deduplicates bulk serial lists', () => {
    const raw = `
      SN-001, SN-002
      sn-001
      SN-003; SN-004

    `
    expect(parseSerialList(raw)).toEqual(['SN-001', 'SN-002', 'SN-003', 'SN-004'])
  })

  it('sorts batches by FEFO and skips expired batches for recommendation', () => {
    const expired = makeBatch({ id: 'exp', expiry_date: '2026-06-01', quantity: 10 })
    const noExpiry = makeBatch({ id: 'none', expiry_date: null, quantity: 3 })
    const later = makeBatch({ id: 'later', expiry_date: '2026-10-01', quantity: 5 })
    const sooner = makeBatch({ id: 'sooner', expiry_date: '2026-06-25', quantity: 2 })

    const sorted = sortBatchesFEFO([expired, noExpiry, later, sooner], NOW)
    expect(sorted.map((b) => b.id)).toEqual(['sooner', 'later', 'none', 'exp'])
    expect(getFefoRecommendedBatchId([expired, noExpiry, later, sooner], NOW)).toBe('sooner')
  })

  it('computes valuation, stock buckets, expiring counts, and past-expiry IDs', () => {
    const items: InventorySummaryProduct[] = [
      {
        id: 'p-1',
        item_code: 'KT-01',
        name: 'qPCR Kit',
        category: 'Reagents',
        item_type: 'Kit',
        base_price: 1000,
        track_stock: true,
        reorder_level: 3,
        total_qty: 6,
        batches: [
          makeBatch({ id: 'b-soon', quantity: 4, expiry_date: '2026-06-30', status: 'Available' }),
          makeBatch({ id: 'b-past', quantity: 2, expiry_date: '2026-06-01', status: 'Available' }),
        ],
      },
      {
        id: 'p-2',
        item_code: 'EQ-01',
        name: 'Thermal Cycler',
        category: 'Capital Equipment',
        item_type: 'Instrument',
        base_price: 50000,
        track_stock: true,
        reorder_level: 2,
        total_qty: 1,
        batches: [makeBatch({ id: 'b-sn1', quantity: 1, serial_number: 'SN-1', expiry_date: null })],
      },
      {
        id: 'p-3',
        item_code: 'CH-01',
        name: 'Ethanol',
        category: 'Reagents',
        item_type: 'Chemical',
        base_price: 200,
        track_stock: true,
        reorder_level: 2,
        total_qty: 0,
        batches: [],
      },
    ]

    const summary = calculateInventorySummary(items, NOW)
    expect(summary.totalAvailableUnits).toBe(7)
    expect(summary.totalValuationEgp).toBe(6 * 1000 + 50000)
    expect(summary.healthyCount).toBe(1)
    expect(summary.lowCount).toBe(1)
    expect(summary.outCount).toBe(1)
    expect(summary.expiringProductCount).toBe(1)
    expect(summary.pastExpiryBatchIds).toEqual(['b-past'])
  })

  it('builds valid escaped CSV respecting inactive batches toggle', () => {
    const items: InventorySummaryProduct[] = [
      {
        id: 'p-1',
        item_code: 'KT-01',
        name: 'Kit, "Special" Edition',
        brand_name: 'Genoma',
        category: 'Reagents',
        item_type: 'Kit',
        base_price: 500,
        track_stock: true,
        reorder_level: 1,
        total_qty: 3,
        batches: [
          makeBatch({ id: 'a', lot_number: 'LOT-1', quantity: 3, status: 'Available' }),
          makeBatch({ id: 'r', lot_number: 'LOT-OLD', quantity: 2, status: 'Removed' }),
        ],
      },
    ]

    const activeCsv = buildInventoryCsv(items, (t) => t === 'Instrument', false)
    expect(activeCsv).toContain('"Kit, ""Special"" Edition"')
    expect(activeCsv).toContain('LOT-1')
    expect(activeCsv).not.toContain('LOT-OLD')

    const allCsv = buildInventoryCsv(items, (t) => t === 'Instrument', true)
    expect(allCsv).toContain('LOT-OLD')
  })

  it('generates barcode sticker PDF without throwing', () => {
    const createObjUrl = vi.fn(() => 'blob:mock')
    const revokeObjUrl = vi.fn()
    vi.stubGlobal('URL', { createObjectURL: createObjUrl, revokeObjectURL: revokeObjUrl })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    expect(() =>
      downloadInventoryLabelPDF({
        productName: 'qPCR MasterMix',
        itemCode: 'REAG-009',
        brandName: 'Roche',
        isSerial: false,
        trackingCode: 'LOT-2026-A1',
        quantity: 10,
        location: 'Freezer -20C',
        expiryDate: '2027-01-15',
        storageConditions: '-20C',
      })
    ).not.toThrow()

    expect(createObjUrl).toHaveBeenCalledTimes(1)
    clickSpy.mockRestore()
    vi.unstubAllGlobals()
  })
})
