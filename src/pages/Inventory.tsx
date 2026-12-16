import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus,
  Edit2,
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CheckCircle,
  Clock,
  Download,
  Trash2,
  Eye,
  EyeOff,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react'
import Modal from '../components/Modal'
import SearchInput from '../components/SearchInput'
import { TableSkeletonRows } from '../components/Skeleton'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import {
  DEFAULT_TAXONOMY,
  getAllTaxonomyTypes,
  getCategoryTypeNames,
  getTaxonomyCategories,
  getTypeBadgeClass,
  isSerialTrackedType,
  parseTaxonomyFromSetting,
  type CatalogTaxonomy,
} from '../lib/taxonomy'
import { getDaysUntil } from '../lib/formatters'
import {
  buildInventoryCsv,
  calculateInventorySummary,
  parseSerialList,
  recordInventoryMovement,
  triggerCsvDownload,
} from '../lib/inventoryUtils'
import { downloadInventoryLabelPDF } from '../lib/printInventoryLabel'
import type { InventoryBatch, Product } from '../types/models'

interface EnrichedInventoryProduct extends Product {
  brand_name?: string | null
  brand_logo?: string | null
  total_qty: number
  batches: InventoryBatch[]
}

const STOCK_FILTERS = [
  { key: 'All', label: 'All Stock', dotColor: '' },
  { key: 'ok', label: 'Healthy', dotColor: 'var(--status-success)' },
  { key: 'low', label: 'Low Stock', dotColor: 'var(--status-warning)' },
  { key: 'out', label: 'Out of Stock', dotColor: 'var(--status-danger)' },
  { key: 'expiring', label: 'Expiring ≤30d', dotColor: '#ea580c' },
] as const

export default function Inventory() {
  const { addToast } = useToast()

  const [catalogItems, setCatalogItems] = useState<EnrichedInventoryProduct[]>([])
  const [taxonomy, setTaxonomy] = useState<CatalogTaxonomy>(DEFAULT_TAXONOMY)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nowMs] = useState(() => Date.now())

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [typeFilter, setTypeFilter] = useState('All')
  const [stockFilter, setStockFilter] = useState('All')
  const [brandFilter, setBrandFilter] = useState('All')
  const [locationFilter, setLocationFilter] = useState('All')
  const [showInactive, setShowInactive] = useState(false)

  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())
  const [showModal, setShowModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [serialMode, setSerialMode] = useState<'single' | 'bulk'>('single')
  const [bulkSerials, setBulkSerials] = useState('')
  const [quarantiningExpired, setQuarantiningExpired] = useState(false)

  const [selectedProduct, setSelectedProduct] = useState<EnrichedInventoryProduct | null>(null)
  const [editingBatch, setEditingBatch] = useState<InventoryBatch | null>(null)

  const [productSearch, setProductSearch] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const [deletingBatch, setDeletingBatch] = useState<InventoryBatch | null>(null)
  const [deleteReason, setDeleteReason] = useState('')
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [removing, setRemoving] = useState(false)

  const [adjustTarget, setAdjustTarget] = useState<{
    product: EnrichedInventoryProduct
    batch: InventoryBatch
  } | null>(null)
  const [adjustMode, setAdjustMode] = useState<'delta' | 'set'>('delta')
  const [adjustValue, setAdjustValue] = useState('-1')
  const [adjustReason, setAdjustReason] = useState('')
  const [adjusting, setAdjusting] = useState(false)

  const [transferTarget, setTransferTarget] = useState<{
    product: EnrichedInventoryProduct
    batch: InventoryBatch
  } | null>(null)
  const [transferLocation, setTransferLocation] = useState('')
  const [transferQty, setTransferQty] = useState('1')
  const [transferReason, setTransferReason] = useState('')
  const [transferring, setTransferring] = useState(false)

  const [form, setForm] = useState({
    product_id: '',
    quantity: '1',
    location: '',
    lot_number: '',
    serial_number: '',
    expiry_date: '',
    status: 'Available',
  })

  const fetchInventory = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    try {
      const [pRes, iRes, sRes] = await Promise.all([
        supabase.from('products').select('*, brands(name, logo_url)').order('name'),
        supabase.from('inventory').select('*').order('expiry_date', { ascending: true }),
        supabase.from('settings').select('value').eq('key', 'catalog_taxonomy').maybeSingle(),
      ])

      if (pRes.error) throw pRes.error
      if (iRes.error) throw iRes.error
      setTaxonomy(parseTaxonomyFromSetting(sRes.data?.value))

      const iData = (iRes.data || []) as InventoryBatch[]
      const result: EnrichedInventoryProduct[] = ((pRes.data || []) as Product[]).map((p) => {
        const batches = iData.filter((i) => i.product_id === p.id)
        const total_qty = batches
          .filter((b) => b.status === 'Available')
          .reduce((sum, b) => sum + (b.quantity || 0), 0)
        return {
          ...p,
          brand_name: p.brands?.name || null,
          brand_logo: p.brands?.logo_url || null,
          total_qty,
          batches,
        }
      })

      setCatalogItems(result)
      setError(null)
    } catch (err) {
      console.error('Error fetching inventory:', err)
      setError(err instanceof Error ? err.message : 'Failed to load inventory.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => fetchInventory(false))
  }, [fetchInventory])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const categories = useMemo(
    () => ['All', ...getTaxonomyCategories(taxonomy)],
    [taxonomy]
  )

  const typeFilters = useMemo(
    () =>
      categoryFilter === 'All'
        ? ['All', ...getAllTaxonomyTypes(taxonomy)]
        : ['All', ...getCategoryTypeNames(taxonomy, categoryFilter)],
    [taxonomy, categoryFilter]
  )

  const availableBrands = useMemo(
    () => ['All', ...Array.from(new Set(catalogItems.map((c) => c.brand_name || 'Generic'))).sort()],
    [catalogItems]
  )

  const warehouseLocations = useMemo(() => {
    const locs = new Set<string>()
    for (const item of catalogItems) {
      for (const b of item.batches) {
        if (b.location?.trim()) locs.add(b.location.trim())
      }
    }
    return Array.from(locs).sort((a, b) => a.localeCompare(b))
  }, [catalogItems])

  const summary = useMemo(
    () => calculateInventorySummary(catalogItems, nowMs),
    [catalogItems, nowMs]
  )

  const hasExpiringBatch = useCallback(
    (item: EnrichedInventoryProduct) =>
      item.batches.some((b) => {
        if (b.status !== 'Available' || !b.expiry_date) return false
        const days = getDaysUntil(b.expiry_date, nowMs)
        return days !== null && days <= 30
      }),
    [nowMs]
  )

  const baseFilteredProducts = useMemo(() => {
    let result = catalogItems
    if (categoryFilter !== 'All') result = result.filter((r) => r.category === categoryFilter)
    if (typeFilter !== 'All') result = result.filter((r) => r.item_type === typeFilter)
    if (brandFilter !== 'All') result = result.filter((r) => (r.brand_name || 'Generic') === brandFilter)
    if (locationFilter !== 'All') {
      result = result.filter((r) =>
        locationFilter === '__unassigned__'
          ? r.batches.some((b) => !b.location?.trim())
          : r.batches.some((b) => (b.location || '').trim() === locationFilter)
      )
    }
    if (search.trim()) {
      const s = search.trim().toLowerCase()
      result = result.filter(
        (r) =>
          r.name?.toLowerCase().includes(s) ||
          r.item_code?.toLowerCase().includes(s) ||
          r.batches.some(
            (b) =>
              b.serial_number?.toLowerCase().includes(s) ||
              b.lot_number?.toLowerCase().includes(s) ||
              b.location?.toLowerCase().includes(s)
          )
      )
    }
    return result
  }, [catalogItems, categoryFilter, typeFilter, brandFilter, locationFilter, search])

  const stockCounts = useMemo(() => {
    const counts: Record<string, number> = {
      All: baseFilteredProducts.length,
      ok: 0,
      low: 0,
      out: 0,
      expiring: 0,
    }
    for (const r of baseFilteredProducts) {
      if (!r.track_stock || r.total_qty > (r.reorder_level ?? 0)) counts.ok += 1
      else if (r.total_qty > 0) counts.low += 1
      else counts.out += 1
      if (hasExpiringBatch(r)) counts.expiring += 1
    }
    return counts
  }, [baseFilteredProducts, hasExpiringBatch])

  const products = useMemo(() => {
    if (stockFilter === 'All') return baseFilteredProducts
    return baseFilteredProducts.filter((r) => {
      if (stockFilter === 'expiring') return hasExpiringBatch(r)
      if (!r.track_stock) return stockFilter === 'ok'
      if (stockFilter === 'ok') return r.total_qty > (r.reorder_level ?? 0)
      if (stockFilter === 'low') return r.total_qty <= (r.reorder_level ?? 0) && r.total_qty > 0
      if (stockFilter === 'out') return r.total_qty === 0
      return true
    })
  }, [baseFilteredProducts, stockFilter, hasExpiringBatch])

  const hasActiveFilters =
    Boolean(search.trim()) ||
    brandFilter !== 'All' ||
    locationFilter !== 'All' ||
    categoryFilter !== 'All' ||
    typeFilter !== 'All' ||
    stockFilter !== 'All' ||
    showInactive

  const resetFilters = () => {
    setSearch('')
    setBrandFilter('All')
    setLocationFilter('All')
    setCategoryFilter('All')
    setTypeFilter('All')
    setStockFilter('All')
    setShowInactive(false)
  }

  const allExpanded = products.length > 0 && products.every((p) => expandedRows.has(p.id))
  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedRows(new Set())
    } else {
      setExpandedRows(new Set(products.map((p) => p.id)))
    }
  }

  const handleExportCsv = () => {
    const csv = buildInventoryCsv(
      products,
      (itemType) => isSerialTrackedType(itemType, taxonomy),
      showInactive
    )
    const stamp = new Date().toISOString().slice(0, 10)
    triggerCsvDownload(csv, `genoma-inventory-${stamp}.csv`)
    addToast(`Exported ${products.length} products to CSV`)
  }

  const handleQuarantineExpired = async () => {
    if (summary.pastExpiryBatchIds.length === 0) return
    setQuarantiningExpired(true)
    const { error: updErr } = await supabase
      .from('inventory')
      .update({
        status: 'Expired',
        notes: 'Marked Expired during inventory expiry review',
        updated_at: new Date().toISOString(),
      })
      .in('id', summary.pastExpiryBatchIds)
    setQuarantiningExpired(false)

    if (updErr) {
      addToast('Failed to mark expired batches', 'error')
      return
    }

    const expiredSet = new Set(summary.pastExpiryBatchIds)
    const movementPromises: Promise<void>[] = []
    for (const item of catalogItems) {
      for (const b of item.batches) {
        if (expiredSet.has(b.id)) {
          movementPromises.push(
            recordInventoryMovement({
              inventory_id: b.id,
              product_id: item.id,
              movement_type: 'Expired',
              quantity_delta: -(b.quantity || 0),
              previous_qty: b.quantity,
              new_qty: 0,
              from_location: b.location,
              reason: 'Auto-marked expired from inventory review',
            })
          )
        }
      }
    }
    await Promise.all(movementPromises)
    addToast(`Marked ${summary.pastExpiryBatchIds.length} expired batch(es) as Expired`)
    void fetchInventory()
  }

  const handleDeleteBatch = async () => {
    if (!deletingBatch) return
    setRemoving(true)
    const { error: remErr } = await supabase
      .from('inventory')
      .update({
        status: 'Removed',
        notes: deleteReason.trim() || 'No reason provided',
        updated_at: new Date().toISOString(),
      })
      .eq('id', deletingBatch.id)
    setRemoving(false)

    if (!remErr) {
      await recordInventoryMovement({
        inventory_id: deletingBatch.id,
        product_id: deletingBatch.product_id,
        movement_type: 'Remove',
        quantity_delta: -(deletingBatch.quantity || 0),
        previous_qty: deletingBatch.quantity,
        new_qty: 0,
        from_location: deletingBatch.location,
        reason: deleteReason.trim() || 'Removed from inventory',
      })
      addToast('Batch removed from active inventory')
      setShowDeleteModal(false)
      setDeletingBatch(null)
      setDeleteReason('')
      void fetchInventory()
    } else {
      addToast('Failed to remove batch', 'error')
    }
  }

  const openAdjustModal = (product: EnrichedInventoryProduct, batch: InventoryBatch) => {
    setAdjustTarget({ product, batch })
    setAdjustMode('delta')
    setAdjustValue('-1')
    setAdjustReason('')
  }

  const handleSaveAdjust = async () => {
    if (!adjustTarget) return
    const { product, batch } = adjustTarget
    const numericInput = parseInt(adjustValue, 10)
    if (!Number.isFinite(numericInput)) {
      addToast('Enter a valid whole number', 'error')
      return
    }
    const nextQty = adjustMode === 'delta' ? (batch.quantity || 0) + numericInput : numericInput
    if (nextQty < 0) {
      addToast('Adjusted quantity cannot be negative', 'error')
      return
    }
    const delta = nextQty - (batch.quantity || 0)
    if (delta === 0) {
      addToast('Quantity is unchanged', 'error')
      return
    }

    setAdjusting(true)
    const reasonText = adjustReason.trim() || 'Stock count adjustment'
    const nextNotes = batch.notes ? `${batch.notes} | ${reasonText}` : reasonText
    const { error: adjErr } = await supabase
      .from('inventory')
      .update({
        quantity: nextQty,
        notes: nextNotes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', batch.id)
    setAdjusting(false)

    if (adjErr) {
      addToast('Failed to update stock quantity', 'error')
      return
    }

    await recordInventoryMovement({
      inventory_id: batch.id,
      product_id: product.id,
      movement_type: 'Adjust',
      quantity_delta: delta,
      previous_qty: batch.quantity,
      new_qty: nextQty,
      from_location: batch.location,
      reason: reasonText,
    })

    addToast(`Adjusted ${product.name} (${delta > 0 ? `+${delta}` : delta})`)
    setAdjustTarget(null)
    void fetchInventory()
  }

  const openTransferModal = (product: EnrichedInventoryProduct, batch: InventoryBatch) => {
    setTransferTarget({ product, batch })
    setTransferLocation('')
    setTransferQty(String(batch.quantity || 1))
    setTransferReason('')
  }

  const handleSaveTransfer = async () => {
    if (!transferTarget) return
    const { product, batch } = transferTarget
    const dest = transferLocation.trim()
    if (!dest) {
      addToast('Destination location is required', 'error')
      return
    }
    if (dest === (batch.location || '').trim()) {
      addToast('Choose a different destination location', 'error')
      return
    }
    const serialTracked = isSerialTrackedType(product.item_type, taxonomy)
    const moveQty = serialTracked ? 1 : parseInt(transferQty, 10)
    if (!Number.isFinite(moveQty) || moveQty <= 0 || moveQty > (batch.quantity || 0)) {
      addToast(`Transfer quantity must be between 1 and ${batch.quantity}`, 'error')
      return
    }

    setTransferring(true)
    const nowIso = new Date().toISOString()
    const reasonText = transferReason.trim() || `Transferred from ${batch.location || 'Unassigned'} to ${dest}`

    try {
      if (serialTracked || moveQty === batch.quantity) {
        const { error: trErr } = await supabase
          .from('inventory')
          .update({
            location: dest,
            notes: batch.notes ? `${batch.notes} | Moved to ${dest}` : `Moved to ${dest}`,
            updated_at: nowIso,
          })
          .eq('id', batch.id)
        if (trErr) throw trErr

        await recordInventoryMovement({
          inventory_id: batch.id,
          product_id: product.id,
          movement_type: 'Transfer',
          quantity_delta: 0,
          previous_qty: batch.quantity,
          new_qty: batch.quantity,
          from_location: batch.location,
          to_location: dest,
          reason: reasonText,
        })
      } else {
        const remainingQty = (batch.quantity || 0) - moveQty
        const { error: decErr } = await supabase
          .from('inventory')
          .update({ quantity: remainingQty, updated_at: nowIso })
          .eq('id', batch.id)
        if (decErr) throw decErr

        const { data: splitRow, error: insErr } = await supabase
          .from('inventory')
          .insert([
            {
              product_id: product.id,
              quantity: moveQty,
              location: dest,
              lot_number: batch.lot_number || null,
              expiry_date: batch.expiry_date || null,
              status: batch.status,
              notes: `Split from ${batch.location || 'Unassigned'}${transferReason.trim() ? ` (${transferReason.trim()})` : ''}`,
              updated_at: nowIso,
            },
          ])
          .select('id')
          .single()
        if (insErr) throw insErr

        await Promise.all([
          recordInventoryMovement({
            inventory_id: batch.id,
            product_id: product.id,
            movement_type: 'Transfer Out',
            quantity_delta: -moveQty,
            previous_qty: batch.quantity,
            new_qty: remainingQty,
            from_location: batch.location,
            to_location: dest,
            reason: reasonText,
          }),
          recordInventoryMovement({
            inventory_id: splitRow?.id ?? null,
            product_id: product.id,
            movement_type: 'Transfer In',
            quantity_delta: moveQty,
            previous_qty: 0,
            new_qty: moveQty,
            from_location: batch.location,
            to_location: dest,
            reason: reasonText,
          }),
        ])
      }

      addToast(`Transferred ${moveQty} unit(s) to ${dest}`)
      setTransferTarget(null)
      void fetchInventory()
    } catch (err) {
      console.error(err)
      addToast('Failed to transfer stock', 'error')
    } finally {
      setTransferring(false)
    }
  }

  const toggleRow = (id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const openReceiveStock = (product: EnrichedInventoryProduct | null = null) => {
    setSelectedProduct(product)
    setEditingBatch(null)
    setProductSearch('')
    setShowDropdown(false)
    setSerialMode('single')
    setBulkSerials('')
    setForm({
      product_id: product ? product.id : '',
      quantity: '1',
      location: '',
      lot_number: '',
      serial_number: '',
      expiry_date: '',
      status: 'Available',
    })
    setShowModal(true)
  }

  const openEditBatch = (p: EnrichedInventoryProduct, batch: InventoryBatch) => {
    setSelectedProduct(p)
    setEditingBatch(batch)
    setSerialMode('single')
    setBulkSerials('')
    setForm({
      product_id: p.id,
      quantity: String(batch.quantity),
      location: batch.location || '',
      lot_number: batch.lot_number || '',
      serial_number: batch.serial_number || '',
      expiry_date: batch.expiry_date || '',
      status: batch.status || 'Available',
    })
    setShowModal(true)
  }

  const handleSubmit = async () => {
    if (!form.product_id) {
      addToast('Please select a product first', 'error')
      return
    }

    const serialTracked = isSerialTrackedType(selectedProduct?.item_type, taxonomy)

    // Bulk multi-serial receive mode
    if (!editingBatch && serialTracked && serialMode === 'bulk') {
      const serials = parseSerialList(bulkSerials)
      if (serials.length === 0) {
        addToast('Enter at least one Serial Number', 'error')
        return
      }
      setSubmitting(true)
      try {
        const { data: existingSN } = await supabase
          .from('inventory')
          .select('serial_number')
          .in('serial_number', serials)
        if (existingSN && existingSN.length > 0) {
          const dupes = existingSN
            .map((r: { serial_number?: string | null }) => r.serial_number)
            .filter(Boolean)
            .slice(0, 3)
            .join(', ')
          addToast(`Duplicate serial number(s) already in system: ${dupes}`, 'error')
          return
        }

        const nowIso = new Date().toISOString()
        const rows = serials.map((sn) => ({
          product_id: form.product_id,
          quantity: 1,
          location: form.location || null,
          status: form.status,
          serial_number: sn,
          updated_at: nowIso,
        }))

        const { data: insertedRows, error: bulkErr } = await supabase
          .from('inventory')
          .insert(rows)
          .select('id, serial_number')
        if (bulkErr) throw bulkErr

        await Promise.all(
          (insertedRows || []).map((row: { id: string; serial_number?: string | null }) =>
            recordInventoryMovement({
              inventory_id: row.id,
              product_id: form.product_id,
              movement_type: 'Receive',
              quantity_delta: 1,
              previous_qty: 0,
              new_qty: 1,
              to_location: form.location || null,
              reason: `Bulk received SN ${row.serial_number || ''}`,
            })
          )
        )

        addToast(`Received ${serials.length} serialized units successfully`)
        setShowModal(false)
        void fetchInventory()
      } catch (err) {
        console.error(err)
        addToast('Failed to save bulk serials to inventory', 'error')
      } finally {
        setSubmitting(false)
      }
      return
    }

    const parsedQty = parseInt(form.quantity, 10)
    if (!Number.isFinite(parsedQty) || (editingBatch ? parsedQty < 0 : parsedQty <= 0)) {
      addToast(
        editingBatch ? 'Quantity cannot be negative' : 'Quantity received must be greater than 0',
        'error'
      )
      return
    }

    const finalQty = serialTracked ? 1 : parsedQty
    const body: Record<string, unknown> = {
      product_id: form.product_id,
      quantity: finalQty,
      location: form.location || null,
      status: form.status,
      updated_at: new Date().toISOString(),
    }

    setSubmitting(true)
    try {
      if (serialTracked) {
        if (!form.serial_number?.trim()) {
          addToast('Serial Number is required', 'error')
          return
        }
        let query = supabase
          .from('inventory')
          .select('id')
          .eq('serial_number', form.serial_number.trim())
        if (editingBatch) query = query.neq('id', editingBatch.id)
        const { data: existingSN } = await query
        if (existingSN && existingSN.length > 0) {
          addToast('Error: This Serial Number is already registered', 'error')
          return
        }
        body.serial_number = form.serial_number.trim()
      } else {
        if (!form.lot_number?.trim()) {
          addToast('Lot Number is required', 'error')
          return
        }
        let query = supabase
          .from('inventory')
          .select('id')
          .eq('product_id', form.product_id)
          .eq('lot_number', form.lot_number.trim())
        if (editingBatch) query = query.neq('id', editingBatch.id)
        const { data: existingLot } = await query
        if (existingLot && existingLot.length > 0) {
          addToast(
            'Error: This Lot Number already exists for this product. Please edit the existing batch instead.',
            'error'
          )
          return
        }
        body.lot_number = form.lot_number.trim()
        body.expiry_date = form.expiry_date || null
      }

      if (editingBatch) {
        const { error: saveErr } = await supabase.from('inventory').update(body).eq('id', editingBatch.id)
        if (saveErr) throw saveErr
        await recordInventoryMovement({
          inventory_id: editingBatch.id,
          product_id: form.product_id,
          movement_type: 'Edit',
          quantity_delta: finalQty - (editingBatch.quantity || 0),
          previous_qty: editingBatch.quantity,
          new_qty: finalQty,
          from_location: editingBatch.location,
          to_location: form.location || null,
          reason: 'Batch edited',
        })
      } else {
        const { data: insertedRow, error: saveErr } = await supabase
          .from('inventory')
          .insert(body)
          .select('id')
          .single()
        if (saveErr) throw saveErr
        await recordInventoryMovement({
          inventory_id: insertedRow?.id ?? null,
          product_id: form.product_id,
          movement_type: 'Receive',
          quantity_delta: finalQty,
          previous_qty: 0,
          new_qty: finalQty,
          to_location: form.location || null,
          reason: 'Stock received',
        })
      }

      addToast(`Batch ${editingBatch ? 'updated' : 'received'} successfully`)
      setShowModal(false)
      void fetchInventory()
    } catch (err) {
      console.error(err)
      addToast('Failed to save to inventory', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const getDaysUntilExpiry = (date?: string | null) => getDaysUntil(date, nowMs)

  const matchingCatalogItems = catalogItems.filter(
    (c) =>
      c.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      c.item_code.toLowerCase().includes(productSearch.toLowerCase())
  )

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div className="page-header-row">
          <div>
            <h1>Inventory Management</h1>
            <p>Track stock levels, shipments, lots, and serial numbers in real time</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={toggleExpandAll}
              disabled={products.length === 0}
              title={allExpanded ? 'Collapse all products' : 'Expand all products'}
            >
              <ChevronsUpDown size={16} /> {allExpanded ? 'Collapse All' : 'Expand All'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleExportCsv}
              disabled={products.length === 0}
              title="Export filtered inventory to CSV"
            >
              <Download size={16} /> Export CSV
            </button>
            <button type="button" className="btn btn-primary" onClick={() => openReceiveStock(null)}>
              <Plus size={18} /> Receive Stock
            </button>
          </div>
        </div>
      </div>

      {!loading && (
        <div className="inventory-kpi-grid">
          <button
            type="button"
            className={`inventory-kpi-card ${stockFilter === 'All' ? 'active' : ''}`}
            onClick={() => setStockFilter('All')}
          >
            <span className="inventory-kpi-label">Stock Valuation</span>
            <span className="inventory-kpi-value" style={{ color: 'var(--primary-700)' }}>
              EGP {summary.totalValuationEgp.toLocaleString()}
            </span>
            <span className="inventory-kpi-sub">
              {summary.totalAvailableUnits.toLocaleString()} units across {catalogItems.length} SKUs
            </span>
          </button>

          <button
            type="button"
            className={`inventory-kpi-card ${stockFilter === 'ok' ? 'active' : ''}`}
            onClick={() => setStockFilter(stockFilter === 'ok' ? 'All' : 'ok')}
          >
            <span className="inventory-kpi-label">Healthy SKUs</span>
            <span className="inventory-kpi-value" style={{ color: 'var(--status-success)' }}>
              {summary.healthyCount}
            </span>
            <span className="inventory-kpi-sub">Above reorder level</span>
          </button>

          <button
            type="button"
            className={`inventory-kpi-card ${stockFilter === 'low' ? 'active' : ''}`}
            onClick={() => setStockFilter(stockFilter === 'low' ? 'All' : 'low')}
          >
            <span className="inventory-kpi-label">Low Stock</span>
            <span className="inventory-kpi-value" style={{ color: 'var(--status-warning)' }}>
              {summary.lowCount}
            </span>
            <span className="inventory-kpi-sub">Below minimum threshold</span>
          </button>

          <button
            type="button"
            className={`inventory-kpi-card ${stockFilter === 'out' ? 'active' : ''}`}
            onClick={() => setStockFilter(stockFilter === 'out' ? 'All' : 'out')}
          >
            <span className="inventory-kpi-label">Out of Stock</span>
            <span className="inventory-kpi-value" style={{ color: 'var(--status-danger)' }}>
              {summary.outCount}
            </span>
            <span className="inventory-kpi-sub">Zero available stock</span>
          </button>

          <button
            type="button"
            className={`inventory-kpi-card ${stockFilter === 'expiring' ? 'active' : ''}`}
            onClick={() => setStockFilter(stockFilter === 'expiring' ? 'All' : 'expiring')}
          >
            <span className="inventory-kpi-label">Expiring ≤30d</span>
            <span className="inventory-kpi-value" style={{ color: '#ea580c' }}>
              {summary.expiringProductCount}
            </span>
            <span className="inventory-kpi-sub">
              {summary.pastExpiryBatchIds.length > 0
                ? `${summary.pastExpiryBatchIds.length} past expiry`
                : 'Active near-expiry lots'}
            </span>
          </button>
        </div>
      )}

      {summary.pastExpiryBatchIds.length > 0 && (
        <div className="inventory-expiry-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} style={{ color: 'var(--status-danger)', flexShrink: 0 }} />
            <span>
              <strong>{summary.pastExpiryBatchIds.length}</strong> available{' '}
              {summary.pastExpiryBatchIds.length === 1 ? 'batch has' : 'batches have'} passed expiry and
              should not be invoiced.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ borderColor: 'rgba(239,68,68,0.4)', color: 'var(--status-danger)' }}
            disabled={quarantiningExpired}
            onClick={() => void handleQuarantineExpired()}
          >
            {quarantiningExpired ? 'Updating...' : 'Mark All as Expired'}
          </button>
        </div>
      )}

      {error && (
        <div className="error-banner">
          <span>Failed to load inventory: {error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void fetchInventory(true)}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Structured Filters */}
      <div className="catalog-filter-panel">
        <div className="catalog-filter-top">
          <SearchInput
            placeholder="Search products, code, lot #, serial #, or location..."
            ariaLabel="Search inventory"
            value={search}
            onChange={setSearch}
            style={{ flex: '1 1 240px', maxWidth: 400 }}
          />

          <select
            className="form-input"
            aria-label="Filter by brand"
            style={{ width: 'auto', minWidth: 160, padding: '8px 34px 8px 12px', fontSize: '0.85rem' }}
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
          >
            {availableBrands.map((b) => (
              <option key={b} value={b}>
                {b === 'All' ? 'All Brands' : b}
              </option>
            ))}
          </select>

          <select
            className="form-input"
            aria-label="Filter by storage location"
            style={{ width: 'auto', minWidth: 165, padding: '8px 34px 8px 12px', fontSize: '0.85rem' }}
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
          >
            <option value="All">All Locations</option>
            <option value="__unassigned__">Unassigned Location</option>
            {warehouseLocations.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`inventory-toggle-pill ${showInactive ? 'active' : ''}`}
            onClick={() => setShowInactive((prev) => !prev)}
            title="Show or hide sold, expired, quarantined, and removed batches inside expanded products"
          >
            {showInactive ? <Eye size={15} /> : <EyeOff size={15} />}
            <span>{showInactive ? 'Showing Inactive Batches' : 'Show Inactive Batches'}</span>
          </button>

          <div className="catalog-filter-meta">
            <span className="catalog-count-pill">
              {loading ? 'Loading...' : `${products.length} ${products.length === 1 ? 'product' : 'products'}`}
            </span>
            {hasActiveFilters && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
                <RotateCcw size={13} /> Reset
              </button>
            )}
          </div>
        </div>

        <div className="catalog-filter-rows">
          <div className="catalog-filter-group">
            <span className="catalog-filter-label">Stock</span>
            <div className="catalog-segmented" role="group" aria-label="Filter by stock status">
              {STOCK_FILTERS.map((s) => (
                <button
                  type="button"
                  key={s.key}
                  className={`catalog-seg-btn ${stockFilter === s.key ? 'active' : ''}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  onClick={() => setStockFilter(s.key)}
                >
                  {s.dotColor && (
                    <span
                      className="inventory-status-dot"
                      style={{ backgroundColor: s.dotColor }}
                    />
                  )}
                  <span>{s.label}</span>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      opacity: stockFilter === s.key ? 0.9 : 0.65,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    ({stockCounts[s.key] ?? 0})
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="catalog-filter-group">
            <span className="catalog-filter-label">Category</span>
            <div className="catalog-segmented" role="group" aria-label="Filter by category">
              {categories.map((c) => (
                <button
                  type="button"
                  key={c}
                  className={`catalog-seg-btn ${categoryFilter === c ? 'active' : ''}`}
                  onClick={() => {
                    setCategoryFilter(c)
                    setTypeFilter('All')
                  }}
                >
                  {c === 'All' ? 'All Categories' : c}
                </button>
              ))}
            </div>
          </div>

          <div className="catalog-filter-group">
            <span className="catalog-filter-label">Item Type</span>
            <div className="filters-row" role="group" aria-label="Filter by product type">
              {typeFilters.map((t) => (
                <button
                  type="button"
                  key={t}
                  className={`filter-chip ${typeFilter === t ? 'active' : ''}`}
                  onClick={() => setTypeFilter(t)}
                >
                  {t === 'All' ? 'All Types' : t}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="table-container">
        <table className="data-table" style={{ borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ width: 40 }} />
              <th>Master Product</th>
              <th>Code / Vendor</th>
              <th>Type</th>
              <th title="Click to edit" style={{ textAlign: 'center' }}>
                Min. Qty
              </th>
              <th style={{ textAlign: 'center' }}>On Hand</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeletonRows rows={6} cols={8} />
            ) : products.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  style={{ textAlign: 'center', padding: 'var(--space-2xl)', color: 'var(--text-tertiary)' }}
                >
                  No tracked products found. Enable &quot;Track Stock&quot; on a product in the Catalog.
                </td>
              </tr>
            ) : (
              products.map((p) => {
                const expanded = expandedRows.has(p.id)
                const reorderLevel = p.reorder_level ?? 0
                const hasLowStock = p.total_qty <= reorderLevel && p.total_qty > 0
                const isOut = p.total_qty === 0

                return (
                  <Fragment key={p.id}>
                    <tr
                      className="row-hover"
                      style={{
                        background: expanded ? 'var(--bg-secondary)' : 'transparent',
                        borderBottom: expanded ? 'none' : '1px solid var(--border-primary)',
                      }}
                    >
                      <td>
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => toggleRow(p.id)}
                          aria-label={expanded ? `Collapse ${p.name}` : `Expand ${p.name}`}
                          style={{ padding: 4 }}
                        >
                          {expanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                        </button>
                      </td>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{p.name}</td>
                      <td>
                        <div
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.8rem',
                            color: 'var(--text-accent)',
                          }}
                        >
                          {p.item_code}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: '0.75rem',
                            color: 'var(--text-tertiary)',
                            marginTop: 2,
                          }}
                        >
                          {p.brand_logo && (
                            <img
                              src={p.brand_logo}
                              alt={p.brand_name || ''}
                              style={{ width: 14, height: 14, objectFit: 'contain', borderRadius: 2 }}
                            />
                          )}
                          {p.brand_name || 'Generic'}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`badge ${getTypeBadgeClass(p.item_type, taxonomy)}`}
                        >
                          {p.item_type}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {p.track_stock ? (
                          <input
                            type="number"
                            min="0"
                            defaultValue={reorderLevel}
                            aria-label={`Minimum quantity for ${p.name}`}
                            title="Click to edit minimum quantity"
                            style={{
                              width: 52,
                              background: 'transparent',
                              border: '1px solid transparent',
                              borderRadius: 'var(--radius-sm)',
                              padding: '2px 6px',
                              fontSize: '0.9rem',
                              color: 'var(--text-tertiary)',
                              textAlign: 'center',
                              transition: 'all 0.2s',
                              margin: '0 auto',
                              display: 'block',
                            }}
                            onFocus={(e) => {
                              e.target.style.borderColor = 'var(--border-secondary)'
                              e.target.style.background = 'var(--bg-secondary)'
                            }}
                            onBlur={async (e) => {
                              e.target.style.borderColor = 'transparent'
                              e.target.style.background = 'transparent'
                              const val = Math.max(0, parseInt(e.target.value, 10) || 0)
                              if (val !== reorderLevel) {
                                const { error: updErr } = await supabase
                                  .from('products')
                                  .update({ reorder_level: val })
                                  .eq('id', p.id)
                                if (updErr) {
                                  addToast('Failed to update reorder level', 'error')
                                } else {
                                  addToast('Reorder level updated')
                                  void fetchInventory()
                                }
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                            }}
                          />
                        ) : (
                          <div style={{ color: 'var(--text-tertiary)' }}>—</div>
                        )}
                      </td>
                      <td
                        style={{
                          fontWeight: 800,
                          fontSize: '1.1rem',
                          textAlign: 'center',
                          color: !p.track_stock
                            ? 'var(--text-tertiary)'
                            : isOut
                              ? 'var(--status-danger)'
                              : hasLowStock
                                ? 'var(--status-warning)'
                                : 'var(--text-primary)',
                        }}
                      >
                        {p.total_qty}
                      </td>
                      <td>
                        {!p.track_stock ? (
                          <span
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              color: 'var(--text-tertiary)',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                            }}
                          >
                            NOT TRACKED
                          </span>
                        ) : isOut ? (
                          <span
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              color: 'var(--status-danger)',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                            }}
                          >
                            <AlertTriangle size={14} /> OUT
                          </span>
                        ) : hasLowStock ? (
                          <span
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              color: 'var(--status-warning)',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                            }}
                          >
                            <AlertTriangle size={14} /> LOW
                          </span>
                        ) : (
                          <span
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              color: 'var(--status-success)',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                            }}
                          >
                            <CheckCircle size={14} /> OK
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                          onClick={() => openReceiveStock(p)}
                        >
                          Receive Batch
                        </button>
                      </td>
                    </tr>

                    {expanded && (
                      <tr className="inventory-subrow">
                        <td colSpan={8} className="inventory-subrow-cell">
                          {(() => {
                            const serialTracked = isSerialTrackedType(p.item_type, taxonomy)
                            const statusFilteredBatches = showInactive
                              ? p.batches
                              : p.batches.filter(
                                  (b) => !['Quarantined', 'Expired', 'Removed', 'Sold'].includes(b.status)
                                )
                            const activeBatches =
                              locationFilter === 'All'
                                ? statusFilteredBatches
                                : statusFilteredBatches.filter((b) =>
                                    locationFilter === '__unassigned__'
                                      ? !b.location?.trim()
                                      : (b.location || '').trim() === locationFilter
                                  )
                            const hiddenCount = p.batches.length - statusFilteredBatches.length
                            const visibleUnits = activeBatches
                              .filter((b) => b.status === 'Available')
                              .reduce((sum, b) => sum + (b.quantity || 0), 0)

                            return (
                              <div className="inventory-subpanel">
                                <div className="inventory-subpanel-header">
                                  <div className="inventory-subpanel-title">
                                    <Package size={14} style={{ color: 'var(--primary-600)' }} />
                                    <span>{serialTracked ? 'Serial Units' : 'Lots & Batches'}</span>
                                    <span className="inventory-subpanel-pill">
                                      {activeBatches.length}{' '}
                                      {activeBatches.length === 1 ? 'entry' : 'entries'}
                                    </span>
                                    <span className="inventory-subpanel-pill">
                                      {visibleUnits} available
                                    </span>
                                    {hiddenCount > 0 && !showInactive && (
                                      <button
                                        type="button"
                                        className="inventory-subpanel-pill-btn"
                                        onClick={() => setShowInactive(true)}
                                      >
                                        +{hiddenCount} hidden (Sold / Expired / Removed)
                                      </button>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => openReceiveStock(p)}
                                  >
                                    <Plus size={13} /> Receive {serialTracked ? 'Unit' : 'Batch'}
                                  </button>
                                </div>

                                {p.batches.length === 0 ? (
                                  <div className="inventory-subpanel-empty">
                                    No batches logged yet. Click &quot;Receive {serialTracked ? 'Unit' : 'Batch'}&quot; to log incoming stock.
                                  </div>
                                ) : activeBatches.length === 0 ? (
                                  <div className="inventory-subpanel-empty">
                                    All {p.batches.length} {p.batches.length === 1 ? 'entry is' : 'entries are'} quarantined, expired, removed, or sold.
                                    <button
                                      type="button"
                                      onClick={() => setShowInactive(true)}
                                      style={{
                                        marginLeft: 8,
                                        fontSize: '0.8rem',
                                        color: 'var(--primary-700)',
                                        background: 'none',
                                        border: 'none',
                                        cursor: 'pointer',
                                        textDecoration: 'underline',
                                        fontWeight: 600,
                                      }}
                                    >
                                      Show all
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inventory-subtable-wrap">
                                    <table className="inventory-subtable">
                                      <thead>
                                        <tr>
                                          <th>{serialTracked ? 'Serial Number' : 'Batch / LOT'}</th>
                                          <th>Location</th>
                                          <th style={{ textAlign: 'center' }}>Qty</th>
                                          <th>Status</th>
                                          <th>Expiry</th>
                                          <th>Notes</th>
                                          <th style={{ textAlign: 'right' }}>Actions</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {activeBatches.map((batch) => {
                                          const days = getDaysUntilExpiry(batch.expiry_date)
                                          const isExpiring = days !== null && days <= 30
                                          const isExpired = days !== null && days < 0
                                          const isRemoved = batch.status === 'Removed'
                                          const statusBadgeClass =
                                            batch.status === 'Available'
                                              ? 'badge-success'
                                              : batch.status === 'Removed'
                                                ? 'badge-warning'
                                                : batch.status === 'Sold'
                                                  ? 'badge-info'
                                                  : 'badge-danger'

                                          return (
                                            <tr
                                              key={batch.id}
                                              style={{ opacity: isRemoved ? 0.6 : 1 }}
                                            >
                                              <td>
                                                <span
                                                  className="inventory-code-pill"
                                                  style={{
                                                    textDecoration: isRemoved ? 'line-through' : 'none',
                                                  }}
                                                >
                                                  <span className="inventory-code-prefix">
                                                    {serialTracked ? 'SN' : 'LOT'}
                                                  </span>
                                                  <span>
                                                    {serialTracked
                                                      ? batch.serial_number || 'N/A'
                                                      : batch.lot_number || 'N/A'}
                                                  </span>
                                                </span>
                                              </td>
                                              <td>
                                                {batch.location ? (
                                                  <span
                                                    style={{
                                                      display: 'inline-flex',
                                                      alignItems: 'center',
                                                      gap: 5,
                                                      color: 'var(--text-secondary)',
                                                    }}
                                                  >
                                                    <MapPin size={12} style={{ color: 'var(--text-tertiary)' }} />
                                                    {batch.location}
                                                  </span>
                                                ) : (
                                                  <span style={{ color: 'var(--text-tertiary)' }}>—</span>
                                                )}
                                              </td>
                                              <td
                                                style={{
                                                  textAlign: 'center',
                                                  fontWeight: 700,
                                                  fontVariantNumeric: 'tabular-nums',
                                                  color:
                                                    batch.status === 'Available'
                                                      ? 'var(--text-primary)'
                                                      : 'var(--text-tertiary)',
                                                }}
                                              >
                                                {batch.quantity}
                                              </td>
                                              <td>
                                                <span
                                                  className={`badge ${statusBadgeClass}`}
                                                  style={{ fontSize: '0.7rem' }}
                                                >
                                                  {batch.status}
                                                </span>
                                              </td>
                                              <td>
                                                {batch.expiry_date ? (
                                                  <span
                                                    style={{
                                                      display: 'inline-flex',
                                                      alignItems: 'center',
                                                      gap: 6,
                                                      color: isExpiring
                                                        ? 'var(--status-danger)'
                                                        : 'var(--text-secondary)',
                                                      fontWeight: isExpiring ? 600 : 400,
                                                      fontVariantNumeric: 'tabular-nums',
                                                    }}
                                                  >
                                                    {isExpiring && <Clock size={12} />}
                                                    <span>{batch.expiry_date}</span>
                                                    {isExpiring && days !== null && (
                                                      <span
                                                        className="badge badge-danger"
                                                        style={{ fontSize: '0.65rem', padding: '1px 6px' }}
                                                      >
                                                        {isExpired ? 'Expired' : `${days}d`}
                                                      </span>
                                                    )}
                                                  </span>
                                                ) : (
                                                  <span style={{ color: 'var(--text-tertiary)' }}>—</span>
                                                )}
                                              </td>
                                              <td
                                                style={{
                                                  fontSize: '0.78rem',
                                                  color: 'var(--text-tertiary)',
                                                  maxWidth: 180,
                                                  overflow: 'hidden',
                                                  textOverflow: 'ellipsis',
                                                  whiteSpace: 'nowrap',
                                                }}
                                                title={batch.notes || undefined}
                                              >
                                                {batch.notes || '—'}
                                              </td>
                                              <td style={{ textAlign: 'right' }}>
                                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
                                                  {!serialTracked && batch.status === 'Available' && (
                                                    <button
                                                      type="button"
                                                      className="btn-icon"
                                                      onClick={() => openAdjustModal(p, batch)}
                                                      style={{ padding: 5 }}
                                                      title="Quick adjust quantity (+/-)"
                                                      aria-label="Quick adjust batch quantity"
                                                    >
                                                      <SlidersHorizontal size={14} />
                                                    </button>
                                                  )}
                                                  {batch.status === 'Available' && (
                                                    <button
                                                      type="button"
                                                      className="btn-icon"
                                                      onClick={() => openTransferModal(p, batch)}
                                                      style={{ padding: 5 }}
                                                      title="Transfer location / split batch"
                                                      aria-label="Transfer batch location"
                                                    >
                                                      <ArrowRightLeft size={14} />
                                                    </button>
                                                  )}
                                                  <button
                                                    type="button"
                                                    className="btn-icon"
                                                    onClick={() =>
                                                      downloadInventoryLabelPDF({
                                                        productName: p.name,
                                                        itemCode: p.item_code,
                                                        brandName: p.brand_name,
                                                        isSerial: serialTracked,
                                                        trackingCode: serialTracked
                                                          ? batch.serial_number || 'N/A'
                                                          : batch.lot_number || 'N/A',
                                                        quantity: batch.quantity,
                                                        location: batch.location,
                                                        expiryDate: batch.expiry_date,
                                                        storageConditions: p.storage_conditions,
                                                      })
                                                    }
                                                    style={{ padding: 5 }}
                                                    title="Print barcode label PDF"
                                                    aria-label="Print barcode label PDF"
                                                  >
                                                    <Printer size={14} />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    className="btn-icon"
                                                    onClick={() => openEditBatch(p, batch)}
                                                    style={{ padding: 5 }}
                                                    title="Edit"
                                                    aria-label="Edit batch"
                                                  >
                                                    <Edit2 size={14} />
                                                  </button>
                                                  {!['Removed', 'Sold'].includes(batch.status) && (
                                                    <button
                                                      type="button"
                                                      className="btn-icon"
                                                      onClick={() => {
                                                        setDeletingBatch(batch)
                                                        setDeleteReason('')
                                                        setShowDeleteModal(true)
                                                      }}
                                                      style={{ padding: 5, color: 'var(--status-danger)' }}
                                                      title="Remove from inventory"
                                                      aria-label="Remove batch from inventory"
                                                    >
                                                      <Trash2 size={14} />
                                                    </button>
                                                  )}
                                                </div>
                                              </td>
                                            </tr>
                                          )
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            )
                          })()}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Batch Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editingBatch ? 'Edit Batch' : 'Receive Stock'}
      >
        <div className="modal-body">
          <div className="form-group" style={{ position: 'relative' }} ref={dropdownRef}>
            <label>Master Product</label>
            {editingBatch || selectedProduct ? (
              <input className="form-input" disabled value={selectedProduct?.name || ''} />
            ) : (
              <>
                <input
                  className="form-input"
                  placeholder="Type to search products..."
                  value={productSearch}
                  onChange={(e) => {
                    setProductSearch(e.target.value)
                    setShowDropdown(true)
                  }}
                  onFocus={() => setShowDropdown(true)}
                />
                {showDropdown && productSearch.length > 0 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      zIndex: 50,
                      maxHeight: 200,
                      overflowY: 'auto',
                      background: 'var(--bg-primary)',
                      border: '1px solid var(--border-primary)',
                      borderRadius: 'var(--radius-md)',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                      marginTop: 4,
                    }}
                  >
                    {matchingCatalogItems.length === 0 ? (
                      <div
                        style={{
                          padding: 'var(--space-md)',
                          color: 'var(--text-tertiary)',
                          fontSize: '0.85rem',
                          textAlign: 'center',
                        }}
                      >
                        No products match &quot;{productSearch}&quot;
                      </div>
                    ) : (
                      matchingCatalogItems.map((c) => (
                        <div
                          key={c.id}
                          style={{
                            padding: '8px 12px',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            borderBottom: '1px solid var(--border-primary)',
                            transition: 'background 0.15s',
                          }}
                          className="row-hover"
                          onClick={() => {
                            setSelectedProduct(c)
                            setForm({
                              ...form,
                              product_id: c.id,
                              quantity: isSerialTrackedType(c.item_type, taxonomy) ? '1' : '1',
                            })
                            setProductSearch(c.name)
                            setShowDropdown(false)
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 500, fontSize: '0.85rem' }}>{c.name}</div>
                            <div
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.75rem',
                                color: 'var(--text-tertiary)',
                              }}
                            >
                              {c.item_code} · {c.brand_name || 'Generic'}
                            </div>
                          </div>
                          <span
                            className={`badge ${getTypeBadgeClass(c.item_type, taxonomy)}`}
                            style={{ fontSize: '0.65rem' }}
                          >
                            {c.item_type}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {selectedProduct && (
            <>
              <div className="form-row">
                <div className="form-group">
                  <label>Quantity Received</label>
                  <input
                    className="form-input"
                    type="number"
                    min={editingBatch ? '0' : '1'}
                    disabled={isSerialTrackedType(selectedProduct.item_type, taxonomy)}
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  />
                  {isSerialTrackedType(selectedProduct.item_type, taxonomy) && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                      Serial-tracked items are logged 1 at a time (per serial).
                    </div>
                  )}
                </div>
                <div className="form-group">
                  <label>Status</label>
                  <select
                    className="form-input"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    disabled={editingBatch?.status === 'Sold'}
                  >
                    <option value="Available">Available</option>
                    <option value="Quarantined">Quarantined / Defective</option>
                    <option value="Expired">Expired</option>
                    {editingBatch?.status === 'In Use' && <option value="In Use">In Use (Legacy)</option>}
                    {editingBatch?.status === 'Sold' && <option value="Sold">Sold</option>}
                  </select>
                  {editingBatch?.status === 'Sold' && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                      Status is locked because this item was sold via an invoice.
                    </div>
                  )}
                </div>
              </div>

              <div className="form-group">
                <label>Storage Location</label>
                <input
                  className="form-input"
                  list="warehouse-locations-list"
                  placeholder="e.g. Fridge A, Shelf 3"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
                <datalist id="warehouse-locations-list">
                  {warehouseLocations.map((loc) => (
                    <option key={loc} value={loc} />
                  ))}
                </datalist>
              </div>

              {isSerialTrackedType(selectedProduct.item_type, taxonomy) ? (
                <div className="form-group">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <label style={{ margin: 0 }}>
                      {serialMode === 'bulk' ? 'Serial Numbers (Comma or Line Separated) *' : 'Serial Number (Critical) *'}
                    </label>
                    {!editingBatch && (
                      <div className="catalog-segmented" role="group" aria-label="Serial entry mode">
                        <button
                          type="button"
                          className={`catalog-seg-btn ${serialMode === 'single' ? 'active' : ''}`}
                          onClick={() => setSerialMode('single')}
                        >
                          Single
                        </button>
                        <button
                          type="button"
                          className={`catalog-seg-btn ${serialMode === 'bulk' ? 'active' : ''}`}
                          onClick={() => setSerialMode('bulk')}
                        >
                          Bulk Paste
                        </button>
                      </div>
                    )}
                  </div>

                  {!editingBatch && serialMode === 'bulk' ? (
                    <>
                      <textarea
                        className="form-input"
                        rows={4}
                        placeholder="SN-2026-001&#10;SN-2026-002&#10;SN-2026-003"
                        value={bulkSerials}
                        onChange={(e) => setBulkSerials(e.target.value)}
                      />
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                        {parseSerialList(bulkSerials).length} unique serial(s) detected (1 unit created per serial).
                      </div>
                    </>
                  ) : (
                    <input
                      className="form-input"
                      placeholder="Scan or type SN..."
                      value={form.serial_number}
                      onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                    />
                  )}
                </div>
              ) : (
                <div className="form-row">
                  <div className="form-group">
                    <label>Lot / Batch Number *</label>
                    <input
                      className="form-input"
                      placeholder="LOT-XXXXX"
                      value={form.lot_number}
                      onChange={(e) => setForm({ ...form, lot_number: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Expiry Date</label>
                    <input
                      className="form-input"
                      type="date"
                      value={form.expiry_date}
                      onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowModal(false)}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={!selectedProduct || submitting}
          >
            {submitting ? 'Saving...' : 'Save to Ledger'}
          </button>
        </div>
      </Modal>

      {/* Remove Batch Confirmation Modal */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Remove Batch from Inventory"
      >
        <div className="modal-body">
          <div
            style={{
              padding: 'var(--space-md)',
              background: 'rgba(239,68,68,0.08)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid rgba(239,68,68,0.2)',
              marginBottom: 'var(--space-md)',
            }}
          >
            <div style={{ fontWeight: 600, color: 'var(--status-danger)', marginBottom: 4 }}>
              ⚠ Soft Remove
            </div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              This batch will be marked as <strong>Removed</strong> and hidden from active inventory. It
              will still appear in the product&apos;s history on the Product Details page.
            </div>
          </div>
          {deletingBatch && (
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.85rem',
                color: 'var(--text-tertiary)',
                marginBottom: 'var(--space-md)',
                padding: '6px 10px',
                background: 'var(--bg-secondary)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              {deletingBatch.lot_number
                ? `LOT: ${deletingBatch.lot_number}`
                : deletingBatch.serial_number
                  ? `SN: ${deletingBatch.serial_number}`
                  : `Batch ID: ${deletingBatch.id.slice(0, 8)}`}
            </div>
          )}
          <div className="form-group">
            <label>
              Reason for removal{' '}
              <span style={{ color: 'var(--text-tertiary)', fontWeight: 400 }}>(required)</span>
            </label>
            <input
              className="form-input"
              placeholder="e.g. Failed QC, contaminated, wrong item received..."
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowDeleteModal(false)}
            disabled={removing}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ background: 'var(--status-danger)', borderColor: 'var(--status-danger)' }}
            onClick={handleDeleteBatch}
            disabled={!deleteReason.trim() || removing}
          >
            {removing ? 'Removing...' : 'Confirm Remove'}
          </button>
        </div>
      </Modal>

      {/* Quick Stock Adjustment Modal */}
      <Modal
        isOpen={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title="Quick Stock Adjustment"
      >
        {adjustTarget && (
          <>
            <div className="modal-body">
              <div
                style={{
                  padding: 'var(--space-sm) var(--space-md)',
                  background: 'var(--bg-secondary)',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: 'var(--space-md)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{adjustTarget.product.name}</div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                    LOT: {adjustTarget.batch.lot_number || 'N/A'}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', textTransform: 'uppercase' }}>
                    Current Qty
                  </div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800 }}>{adjustTarget.batch.quantity}</div>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Adjustment Mode</label>
                  <select
                    className="form-input"
                    value={adjustMode}
                    onChange={(e) => {
                      const mode = e.target.value as 'delta' | 'set'
                      setAdjustMode(mode)
                      setAdjustValue(mode === 'delta' ? '-1' : String(adjustTarget.batch.quantity))
                    }}
                  >
                    <option value="delta">Add / Subtract (+/-)</option>
                    <option value="set">Set Exact Count</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>{adjustMode === 'delta' ? 'Change (+/-)' : 'New Quantity'}</label>
                  <input
                    className="form-input"
                    type="number"
                    value={adjustValue}
                    onChange={(e) => setAdjustValue(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 'var(--space-md)' }}>
                {['Damaged / Broken', 'QC Sample Used', 'Physical Count Correction', 'Internal Demo'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`filter-chip ${adjustReason === preset ? 'active' : ''}`}
                    onClick={() => setAdjustReason(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="form-group">
                <label>Reason / Audit Note</label>
                <input
                  className="form-input"
                  placeholder="Optional reason for ledger..."
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAdjustTarget(null)}
                disabled={adjusting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSaveAdjust()}
                disabled={adjusting}
              >
                {adjusting ? 'Updating...' : 'Apply Adjustment'}
              </button>
            </div>
          </>
        )}
      </Modal>

      {/* Location Transfer / Split Batch Modal */}
      <Modal
        isOpen={Boolean(transferTarget)}
        onClose={() => setTransferTarget(null)}
        title="Transfer Storage Location"
      >
        {transferTarget && (
          <>
            <div className="modal-body">
              <div
                style={{
                  padding: 'var(--space-sm) var(--space-md)',
                  background: 'var(--bg-secondary)',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: 'var(--space-md)',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{transferTarget.product.name}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
                  Current Location: <strong>{transferTarget.batch.location || 'Unassigned'}</strong> · Available Qty:{' '}
                  <strong>{transferTarget.batch.quantity}</strong>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Destination Location *</label>
                  <input
                    className="form-input"
                    list="warehouse-locations-list"
                    placeholder="e.g. Freezer -20°C, Lab Bench 2"
                    value={transferLocation}
                    onChange={(e) => setTransferLocation(e.target.value)}
                  />
                </div>
                {!isSerialTrackedType(transferTarget.product.item_type, taxonomy) && (
                  <div className="form-group">
                    <label>Quantity to Move (max {transferTarget.batch.quantity})</label>
                    <input
                      className="form-input"
                      type="number"
                      min="1"
                      max={transferTarget.batch.quantity}
                      value={transferQty}
                      onChange={(e) => setTransferQty(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div className="form-group">
                <label>Transfer Note (Optional)</label>
                <input
                  className="form-input"
                  placeholder="e.g. Moved to cold storage after QC check"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setTransferTarget(null)}
                disabled={transferring}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleSaveTransfer()}
                disabled={!transferLocation.trim() || transferring}
              >
                {transferring ? 'Transferring...' : 'Confirm Transfer'}
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  )
}
