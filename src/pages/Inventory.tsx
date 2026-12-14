import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus,
  Edit2,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  CheckCircle,
  Clock,
  Trash2,
  Eye,
  EyeOff,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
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
  const [showInactive, setShowInactive] = useState(false)

  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())
  const [showModal, setShowModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [selectedProduct, setSelectedProduct] = useState<EnrichedInventoryProduct | null>(null)
  const [editingBatch, setEditingBatch] = useState<InventoryBatch | null>(null)

  const [productSearch, setProductSearch] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const [deletingBatch, setDeletingBatch] = useState<InventoryBatch | null>(null)
  const [deleteReason, setDeleteReason] = useState('')
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [removing, setRemoving] = useState(false)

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
    if (search.trim()) {
      const s = search.trim().toLowerCase()
      result = result.filter(
        (r) =>
          r.name?.toLowerCase().includes(s) ||
          r.item_code?.toLowerCase().includes(s) ||
          r.batches.some(
            (b) => b.serial_number?.toLowerCase().includes(s) || b.lot_number?.toLowerCase().includes(s)
          )
      )
    }
    return result
  }, [catalogItems, categoryFilter, typeFilter, brandFilter, search])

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
    categoryFilter !== 'All' ||
    typeFilter !== 'All' ||
    stockFilter !== 'All' ||
    showInactive

  const resetFilters = () => {
    setSearch('')
    setBrandFilter('All')
    setCategoryFilter('All')
    setTypeFilter('All')
    setStockFilter('All')
    setShowInactive(false)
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
      addToast('Batch removed from active inventory')
      setShowDeleteModal(false)
      setDeletingBatch(null)
      setDeleteReason('')
      void fetchInventory()
    } else {
      addToast('Failed to remove batch', 'error')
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

    const parsedQty = parseInt(form.quantity, 10)
    if (!Number.isFinite(parsedQty) || (editingBatch ? parsedQty < 0 : parsedQty <= 0)) {
      addToast(
        editingBatch ? 'Quantity cannot be negative' : 'Quantity received must be greater than 0',
        'error'
      )
      return
    }

    const body: Record<string, unknown> = {
      product_id: form.product_id,
      quantity: isSerialTrackedType(selectedProduct?.item_type, taxonomy) ? 1 : parsedQty,
      location: form.location || null,
      status: form.status,
      updated_at: new Date().toISOString(),
    }

    setSubmitting(true)
    try {
      if (isSerialTrackedType(selectedProduct?.item_type, taxonomy)) {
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

      const { error: saveErr } = editingBatch
        ? await supabase.from('inventory').update(body).eq('id', editingBatch.id)
        : await supabase.from('inventory').insert(body)

      if (saveErr) throw saveErr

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
          <button type="button" className="btn btn-primary" onClick={() => openReceiveStock(null)}>
            <Plus size={18} /> Receive Stock
          </button>
        </div>
      </div>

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
            placeholder="Search products, code, lot #, or serial #..."
            ariaLabel="Search inventory"
            value={search}
            onChange={setSearch}
            style={{ flex: '1 1 240px', maxWidth: 400 }}
          />

          <select
            className="form-input"
            aria-label="Filter by brand"
            style={{ width: 'auto', minWidth: 170, padding: '8px 34px 8px 12px', fontSize: '0.85rem' }}
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
          >
            {availableBrands.map((b) => (
              <option key={b} value={b}>
                {b === 'All' ? 'All Brands' : b}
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
                            const activeBatches = showInactive
                              ? p.batches
                              : p.batches.filter(
                                  (b) => !['Quarantined', 'Expired', 'Removed', 'Sold'].includes(b.status)
                                )
                            const hiddenCount = p.batches.length - activeBatches.length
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
                                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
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
                  placeholder="e.g. Fridge A, Shelf 3"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                />
              </div>

              {isSerialTrackedType(selectedProduct.item_type, taxonomy) ? (
                <div className="form-group">
                  <label>Serial Number (Critical) *</label>
                  <input
                    className="form-input"
                    placeholder="Scan or type SN..."
                    value={form.serial_number}
                    onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                  />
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
    </div>
  )
}
