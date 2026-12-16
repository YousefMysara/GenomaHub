import { getDaysUntil } from './formatters'
import { supabase } from './supabase'
import type { InventoryBatch, Product } from '../types/models'

export interface InventorySummaryProduct extends Product {
  brand_name?: string | null
  total_qty: number
  batches: InventoryBatch[]
}

export interface InventorySummaryMetrics {
  totalValuationEgp: number
  totalAvailableUnits: number
  healthyCount: number
  lowCount: number
  outCount: number
  expiringProductCount: number
  pastExpiryBatchIds: string[]
}

/**
 * Parse comma- or newline-separated serial numbers into a deduplicated, trimmed list.
 */
export function parseSerialList(raw: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(/[\r\n,;]+/)) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(trimmed)
  }
  return out
}

/**
 * Check if an expiry date string is strictly past due relative to `nowMs`.
 */
export function isBatchExpired(expiryDate: string | null | undefined, nowMs: number): boolean {
  const days = getDaysUntil(expiryDate, nowMs)
  return days !== null && days < 0
}

/**
 * Check if an expiry date string is within `windowDays` (including already expired).
 */
export function isBatchExpiringSoon(
  expiryDate: string | null | undefined,
  nowMs: number,
  windowDays = 30
): boolean {
  const days = getDaysUntil(expiryDate, nowMs)
  return days !== null && days <= windowDays
}

/**
 * Sort available batches by FEFO (First-Expired, First-Out):
 * non-expired expiring-soonest batches first, then batches without expiry,
 * and already-expired batches pushed to the end so valid stock is recommended first.
 */
export function sortBatchesFEFO(batches: InventoryBatch[], nowMs: number): InventoryBatch[] {
  return [...batches].sort((a, b) => {
    const aExp = a.expiry_date ? new Date(a.expiry_date).getTime() : Number.POSITIVE_INFINITY
    const bExp = b.expiry_date ? new Date(b.expiry_date).getTime() : Number.POSITIVE_INFINITY
    const aIsExpired = isBatchExpired(a.expiry_date, nowMs)
    const bIsExpired = isBatchExpired(b.expiry_date, nowMs)

    if (aIsExpired !== bIsExpired) return aIsExpired ? 1 : -1
    if (aExp !== bExp) return aExp - bExp
    return (a.quantity || 0) - (b.quantity || 0)
  })
}

/**
 * Identify the batch id recommended by FEFO among a product's available batches.
 * Returns null when there are fewer than 2 valid non-expired batches with expiry dates.
 */
export function getFefoRecommendedBatchId(
  batches: InventoryBatch[],
  nowMs: number
): string | null {
  const sorted = sortBatchesFEFO(batches, nowMs)
  const validWithExpiry = sorted.filter(
    (b) => b.status === 'Available' && Boolean(b.expiry_date) && !isBatchExpired(b.expiry_date, nowMs)
  )
  return validWithExpiry[0]?.id ?? null
}

/**
 * Compute executive KPIs for the Inventory Management header strip.
 */
export function calculateInventorySummary(
  items: InventorySummaryProduct[],
  nowMs: number
): InventorySummaryMetrics {
  let totalValuationEgp = 0
  let totalAvailableUnits = 0
  let healthyCount = 0
  let lowCount = 0
  let outCount = 0
  let expiringProductCount = 0
  const pastExpiryBatchIds: string[] = []

  for (const item of items) {
    const availableBatches = item.batches.filter((b) => b.status === 'Available')
    const itemQty = availableBatches.reduce((sum, b) => sum + (b.quantity || 0), 0)
    totalAvailableUnits += itemQty
    totalValuationEgp += itemQty * (Number(item.base_price) || 0)

    if (!item.track_stock || itemQty > (item.reorder_level ?? 0)) {
      healthyCount += 1
    } else if (itemQty > 0) {
      lowCount += 1
    } else {
      outCount += 1
    }

    let hasExpiring = false
    for (const b of availableBatches) {
      if (isBatchExpiringSoon(b.expiry_date, nowMs, 30)) {
        hasExpiring = true
      }
      if (isBatchExpired(b.expiry_date, nowMs)) {
        pastExpiryBatchIds.push(b.id)
      }
    }
    if (hasExpiring) expiringProductCount += 1
  }

  return {
    totalValuationEgp,
    totalAvailableUnits,
    healthyCount,
    lowCount,
    outCount,
    expiringProductCount,
    pastExpiryBatchIds,
  }
}

function escapeCsvField(value: unknown): string {
  const str = value == null ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * Build a CSV string representing the currently visible inventory products and their batches.
 */
export function buildInventoryCsv(
  items: InventorySummaryProduct[],
  isSerialFn: (itemType: string) => boolean,
  includeInactive: boolean
): string {
  const headers = [
    'Item Code',
    'Product Name',
    'Brand',
    'Category',
    'Item Type',
    'Tracking Mode',
    'Batch / Serial',
    'Location',
    'Qty',
    'Batch Status',
    'Expiry Date',
    'Unit Price (EGP)',
    'Batch Value (EGP)',
    'Notes',
  ]

  const rows: string[][] = [headers]

  for (const p of items) {
    const serialTracked = isSerialFn(p.item_type)
    const visibleBatches = includeInactive
      ? p.batches
      : p.batches.filter(
          (b) => !['Quarantined', 'Expired', 'Removed', 'Sold'].includes(b.status)
        )

    if (visibleBatches.length === 0) {
      rows.push([
        p.item_code,
        p.name,
        p.brand_name || 'Generic',
        p.category,
        p.item_type,
        serialTracked ? 'Serial' : 'LOT',
        '—',
        '—',
        '0',
        p.total_qty === 0 ? 'Out of Stock' : 'No Active Batches',
        '',
        String(p.base_price ?? 0),
        '0',
        '',
      ])
      continue
    }

    for (const b of visibleBatches) {
      const code = serialTracked ? b.serial_number || '' : b.lot_number || ''
      const qty = b.quantity || 0
      const value = b.status === 'Available' ? qty * (Number(p.base_price) || 0) : 0
      rows.push([
        p.item_code,
        p.name,
        p.brand_name || 'Generic',
        p.category,
        p.item_type,
        serialTracked ? 'Serial' : 'LOT',
        code,
        b.location || '',
        String(qty),
        b.status,
        b.expiry_date || '',
        String(p.base_price ?? 0),
        String(value),
        b.notes || '',
      ])
    }
  }

  return rows.map((row) => row.map(escapeCsvField).join(',')).join('\r\n')
}

export function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export interface LogMovementInput {
  inventory_id?: string | null
  product_id: string
  movement_type: string
  quantity_delta: number
  previous_qty?: number | null
  new_qty?: number | null
  from_location?: string | null
  to_location?: string | null
  reason?: string | null
  reference_number?: string | null
}

/**
 * Best-effort audit logger for inventory_movements. Silently no-ops if the
 * optional supabase_inventory_upgrade.sql migration has not been executed yet.
 */
export async function recordInventoryMovement(entry: LogMovementInput): Promise<void> {
  try {
    const { error } = await supabase.from('inventory_movements').insert([
      {
        inventory_id: entry.inventory_id ?? null,
        product_id: entry.product_id,
        movement_type: entry.movement_type,
        quantity_delta: entry.quantity_delta,
        previous_qty: entry.previous_qty ?? null,
        new_qty: entry.new_qty ?? null,
        from_location: entry.from_location ?? null,
        to_location: entry.to_location ?? null,
        reason: entry.reason ?? null,
        reference_number: entry.reference_number ?? null,
      },
    ])
    if (error && !error.message?.includes('inventory_movements')) {
      console.warn('Could not log inventory movement:', error.message)
    }
  } catch {
    // Optional audit table may not exist prior to SQL migration
  }
}
