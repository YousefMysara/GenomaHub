import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Search,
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
  RefreshCw,
} from 'lucide-react'
import Modal from '../components/Modal'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import { ALL_ITEM_TYPES } from '../lib/taxonomy'
import { getDaysUntil } from '../lib/formatters'
import type { InventoryBatch, Product } from '../types/models'

interface EnrichedInventoryProduct extends Product {
  brand_name?: string | null
  brand_logo?: string | null
  total_qty: number
  batches: InventoryBatch[]
}

const TYPE_FILTERS = ['All', ...ALL_ITEM_TYPES]
const STOCK_FILTERS = [
  { key: 'All', label: 'All' },
  { key: 'ok', label: '✓ Healthy' },
  { key: 'low', label: '⚠ Low' },
  { key: 'out', label: '✗ Out' },
]

export default function Inventory() {
  const { addToast } = useToast()

  const [catalogItems, setCatalogItems] = useState<EnrichedInventoryProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nowMs] = useState(() => Date.now())

  const [search, setSearch] = useState('')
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
      const [pRes, iRes] = await Promise.all([
        supabase.from('products').select('*, brands(name, logo_url)').order('name'),
        supabase.from('inventory').select('*').order('expiry_date', { ascending: true }),
      ])

      if (pRes.error) throw pRes.error
      if (iRes.error) throw iRes.error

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

  const availableBrands = useMemo(
    () => ['All', ...Array.from(new Set(catalogItems.map((c) => c.brand_name || 'Generic'))).sort()],
    [catalogItems]
  )

  const products = useMemo(() => {
    let result = catalogItems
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
    if (stockFilter !== 'All') {
      result = result.filter((r) => {
        if (!r.track_stock) return stockFilter === 'ok'
        if (stockFilter === 'ok') return r.total_qty > (r.reorder_level ?? 0)
        if (stockFilter === 'low') return r.total_qty <= (r.reorder_level ?? 0) && r.total_qty > 0
        if (stockFilter === 'out') return r.total_qty === 0
        return true
      })
    }
    return result
  }, [catalogItems, typeFilter, brandFilter, search, stockFilter])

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
      quantity: selectedProduct?.item_type === 'Instrument' ? 1 : parsedQty,
      location: form.location || null,
      status: form.status,
      updated_at: new Date().toISOString(),
    }

    setSubmitting(true)
    try {
      if (selectedProduct?.item_type === 'Instrument') {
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

      {/* Filters */}
      <div
        className="filter-toolbar"
        style={{
          background: 'var(--bg-secondary)',
          padding: 'var(--space-md)',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--border-primary)',
        }}
      >
        <div className="table-search" style={{ flex: '1 1 200px', margin: 0, width: 'auto' }}>
          <Search size={16} />
          <input
            placeholder="Search products, lot #, serial #..."
            aria-label="Search inventory"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: '1 1 140px' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-tertiary)' }}>
            TYPE
          </span>
          <select
            className="form-input"
            aria-label="Filter by product type"
            style={{ width: '100%', padding: '7px 10px', fontSize: '0.85rem' }}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            {TYPE_FILTERS.map((t) => (
              <option key={t} value={t}>
                {t === 'All' ? 'All Types' : t}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: '1 1 140px' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-tertiary)' }}>
            BRAND
          </span>
          <select
            className="form-input"
            aria-label="Filter by brand"
            style={{ width: '100%', padding: '7px 10px', fontSize: '0.85rem' }}
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
          >
            {availableBrands.map((b) => (
              <option key={b} value={b}>
                {b === 'All' ? 'All Brands' : b}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: '1 1 120px' }}>
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-tertiary)' }}>
            STOCK
          </span>
          <select
            className="form-input"
            aria-label="Filter by stock level"
            style={{ width: '100%', padding: '7px 10px', fontSize: '0.85rem' }}
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value)}
          >
            {STOCK_FILTERS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div
          className="mobile-hide-separator"
          style={{ width: 1, height: 24, background: 'var(--border-secondary)', margin: '0 4px' }}
        />

        <button
          type="button"
          className={`btn-ghost ${showInactive ? 'active' : ''}`}
          onClick={() => setShowInactive(!showInactive)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            fontSize: '0.85rem',
            color: showInactive ? 'var(--status-warning)' : 'var(--text-secondary)',
            flex: '1 1 auto',
          }}
        >
          {showInactive ? <Eye size={16} /> : <EyeOff size={16} />}
          {showInactive ? 'Hide Expired/Removed/Sold' : 'Show Expired/Removed/Sold'}
        </button>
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
              <tr>
                <td
                  colSpan={8}
                  style={{ textAlign: 'center', padding: 'var(--space-2xl)', color: 'var(--text-tertiary)' }}
                >
                  Loading inventory...
                </td>
              </tr>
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
                          className={`badge ${p.item_type === 'Instrument' ? 'badge-equipment' : 'badge-kit'}`}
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
                      <tr
                        style={{
                          background: 'var(--bg-secondary)',
                          borderBottom: '1px solid var(--border-primary)',
                        }}
                      >
                        <td />
                        <td colSpan={7} style={{ padding: '0 var(--space-md) var(--space-md)' }}>
                          <div
                            style={{
                              background: 'var(--bg-primary)',
                              borderRadius: 'var(--radius-md)',
                              padding: 'var(--space-md)',
                              border: '1px solid var(--border-primary)',
                              overflowX: 'auto',
                            }}
                          >
                            {(() => {
                              const activeBatches = showInactive
                                ? p.batches
                                : p.batches.filter(
                                    (b) => !['Quarantined', 'Expired', 'Removed', 'Sold'].includes(b.status)
                                  )

                              if (p.batches.length === 0) {
                                return (
                                  <div
                                    style={{
                                      fontSize: '0.85rem',
                                      color: 'var(--text-tertiary)',
                                      textAlign: 'center',
                                    }}
                                  >
                                    No batches logged. Click &quot;Receive Batch&quot; to add shipments.
                                  </div>
                                )
                              }

                              if (activeBatches.length === 0) {
                                return (
                                  <div
                                    style={{
                                      fontSize: '0.85rem',
                                      color: 'var(--text-tertiary)',
                                      textAlign: 'center',
                                      padding: 'var(--space-sm)',
                                    }}
                                  >
                                    All batches are defective / expired / removed / sold.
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
                                      }}
                                    >
                                      Show them
                                    </button>
                                  </div>
                                )
                              }

                              return (
                                <table style={{ width: '100%', fontSize: '0.85rem' }}>
                                  <thead>
                                    <tr
                                      style={{
                                        color: 'var(--text-tertiary)',
                                        textAlign: 'left',
                                        borderBottom: '1px solid var(--border-secondary)',
                                      }}
                                    >
                                      <th style={{ paddingBottom: 8, fontWeight: 500 }}>Batch / Serial</th>
                                      <th style={{ paddingBottom: 8, fontWeight: 500 }}>Location</th>
                                      <th style={{ paddingBottom: 8, fontWeight: 500 }}>Qty</th>
                                      <th style={{ paddingBottom: 8, fontWeight: 500 }}>Status</th>
                                      <th style={{ paddingBottom: 8, fontWeight: 500 }}>Expiry</th>
                                      <th style={{ paddingBottom: 8, fontWeight: 500 }}>Notes</th>
                                      <th style={{ paddingBottom: 8, textAlign: 'right' }}>Actions</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {activeBatches.map((batch) => {
                                      const days = getDaysUntilExpiry(batch.expiry_date)
                                      const isExpiring = days !== null && days <= 30
                                      const isRemoved = batch.status === 'Removed'
                                      return (
                                        <tr
                                          key={batch.id}
                                          style={{
                                            borderBottom: '1px solid var(--border-secondary)',
                                            opacity: isRemoved ? 0.55 : 1,
                                          }}
                                        >
                                          <td
                                            style={{
                                              padding: '8px 0',
                                              fontFamily: 'var(--font-mono)',
                                              textDecoration: isRemoved ? 'line-through' : 'none',
                                            }}
                                          >
                                            {p.item_type === 'Instrument'
                                              ? `SN: ${batch.serial_number || 'N/A'}`
                                              : `LOT: ${batch.lot_number || 'N/A'}`}
                                          </td>
                                          <td style={{ padding: '8px 0' }}>{batch.location || '—'}</td>
                                          <td
                                            style={{
                                              padding: '8px 0',
                                              fontWeight: 700,
                                              color:
                                                batch.status === 'Available'
                                                  ? 'var(--text-primary)'
                                                  : 'var(--text-tertiary)',
                                            }}
                                          >
                                            {batch.quantity}
                                          </td>
                                          <td style={{ padding: '8px 0' }}>
                                            <span
                                              className={`badge ${
                                                batch.status === 'Available'
                                                  ? 'badge-success'
                                                  : batch.status === 'Removed'
                                                    ? 'badge-warning'
                                                    : 'badge-danger'
                                              }`}
                                              style={{ fontSize: '0.7rem' }}
                                            >
                                              {batch.status}
                                            </span>
                                          </td>
                                          <td style={{ padding: '8px 0' }}>
                                            {batch.expiry_date ? (
                                              <span
                                                style={{
                                                  display: 'inline-flex',
                                                  alignItems: 'center',
                                                  gap: 4,
                                                  color: isExpiring
                                                    ? 'var(--status-danger)'
                                                    : 'var(--text-secondary)',
                                                  fontWeight: isExpiring ? 600 : 400,
                                                }}
                                              >
                                                {isExpiring && <Clock size={12} />} {batch.expiry_date}
                                              </span>
                                            ) : (
                                              '—'
                                            )}
                                          </td>
                                          <td
                                            style={{
                                              padding: '8px 0',
                                              fontSize: '0.75rem',
                                              color: 'var(--text-tertiary)',
                                              maxWidth: 140,
                                              overflow: 'hidden',
                                              textOverflow: 'ellipsis',
                                              whiteSpace: 'nowrap',
                                            }}
                                            title={batch.notes || undefined}
                                          >
                                            {batch.notes || '—'}
                                          </td>
                                          <td style={{ padding: '8px 0', textAlign: 'right' }}>
                                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
                                              <button
                                                type="button"
                                                className="btn-icon"
                                                onClick={() => openEditBatch(p, batch)}
                                                style={{ padding: 4 }}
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
                                                  style={{ padding: 4, color: 'var(--status-danger)' }}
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
                              )
                            })()}
                          </div>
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
                              quantity: c.item_type === 'Instrument' ? '1' : '1',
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
                            className={`badge ${c.item_type === 'Instrument' ? 'badge-equipment' : 'badge-kit'}`}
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
                    disabled={selectedProduct.item_type === 'Instrument'}
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  />
                  {selectedProduct.item_type === 'Instrument' && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                      Instruments are logged 1 at a time (per serial).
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

              {selectedProduct.item_type === 'Instrument' ? (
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
