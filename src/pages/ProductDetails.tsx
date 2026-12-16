import { useCallback, useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Link as LinkIcon,
  AlertTriangle,
  CheckCircle,
  Info,
  ExternalLink,
  Edit2,
  Clock,
  History,
  Search,
  RefreshCw,
} from 'lucide-react'
import ProductFormModal, { type AccessoryOption } from '../components/ProductFormModal'
import { supabase } from '../lib/supabase'
import { DEFAULT_FX_RATES, parseRatesFromSettings } from '../lib/fx'
import {
  DEFAULT_TAXONOMY,
  getFormCapabilities,
  getTypeBadgeClass,
  isSerialTrackedType,
  parseTaxonomyFromSetting,
  type CatalogTaxonomy,
} from '../lib/taxonomy'
import { getDaysUntil } from '../lib/formatters'
import type { Brand, FxRates, InventoryBatch, InventoryMovement, Product } from '../types/models'

const STATUS_STYLE: Record<string, { badge: string; border: string }> = {
  Available: { badge: 'badge-success', border: 'var(--status-success)' },
  'In Use': { badge: 'badge-info', border: 'var(--primary-500)' },
  Sold: { badge: 'badge-warning', border: 'var(--status-warning)' },
  Quarantined: { badge: 'badge-danger', border: 'var(--status-danger)' },
  Expired: { badge: 'badge-danger', border: 'var(--status-danger)' },
  Removed: { badge: 'badge-warning', border: 'var(--text-tertiary)' },
}

type LinkedAccessory = Pick<Product, 'id' | 'name' | 'item_code' | 'base_price'>

export default function ProductDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [product, setProduct] = useState<Product | null>(null)
  const [inventory, setInventory] = useState<InventoryBatch[]>([])
  const [allBatches, setAllBatches] = useState<InventoryBatch[]>([])
  const [movements, setMovements] = useState<InventoryMovement[]>([])
  const [accessories, setAccessories] = useState<LinkedAccessory[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [nowMs] = useState(() => Date.now())

  const [ledgerSearch, setLedgerSearch] = useState('')
  const [ledgerStatus, setLedgerStatus] = useState('All')

  const [showEditModal, setShowEditModal] = useState(false)
  const [brands, setBrands] = useState<Brand[]>([])
  const [availableAccessories, setAvailableAccessories] = useState<AccessoryOption[]>([])
  const [rates, setRates] = useState<FxRates>(DEFAULT_FX_RATES)
  const [taxonomy, setTaxonomy] = useState<CatalogTaxonomy>(DEFAULT_TAXONOMY)

  const fetchDetails = useCallback(async (showSpinner = false) => {
    if (!id) return
    if (showSpinner) setLoading(true)
    try {
      const [productRes, batchesRes, settingsRes] = await Promise.all([
        supabase.from('products').select('*, brand:brands(*)').eq('id', id).single(),
        supabase.from('inventory').select('*').eq('product_id', id).order('updated_at', { ascending: false }),
        supabase.from('settings').select('key, value'),
      ])

      if (productRes.error) throw productRes.error
      if (batchesRes.error) throw batchesRes.error

      let activeTaxonomy = DEFAULT_TAXONOMY
      if (settingsRes.data) {
        setRates(parseRatesFromSettings(settingsRes.data))
        const taxRow = settingsRes.data.find((r: { key: string; value: string }) => r.key === 'catalog_taxonomy')
        activeTaxonomy = parseTaxonomyFromSetting(taxRow?.value)
        setTaxonomy(activeTaxonomy)
      }

      const pData = productRes.data as Product
      setProduct(pData)

      const iData = (batchesRes.data || []) as InventoryBatch[]
      setAllBatches(iData)
      setInventory(iData.filter((b) => b.status === 'Available'))

      // Best-effort audit ledger fetch (silent if supabase_inventory_upgrade.sql is not run yet)
      const { data: movData, error: movErr } = await supabase
        .from('inventory_movements')
        .select('*')
        .eq('product_id', id)
        .order('created_at', { ascending: false })
        .limit(40)
      if (!movErr && movData) {
        setMovements(movData as InventoryMovement[])
      } else {
        setMovements([])
      }

      if (isSerialTrackedType(pData.item_type, activeTaxonomy)) {
        const { data: rels } = await supabase
          .from('product_relations')
          .select('child_product_id, products!child_product_id(id, name, item_code, base_price)')
          .eq('parent_product_id', id)
        if (rels) {
          const mapped = rels
            .map((r: { products: LinkedAccessory | LinkedAccessory[] | null }) =>
              Array.isArray(r.products) ? r.products[0] : r.products
            )
            .filter((x): x is LinkedAccessory => Boolean(x))
          setAccessories(mapped)
        }
      } else {
        setAccessories([])
      }
      setError(null)
    } catch (err) {
      console.error('Error loading product details:', err)
      setError(err instanceof Error ? err.message : 'Failed to load product details.')
    } finally {
      setLoading(false)
    }
  }, [id])

  const openEdit = async () => {
    const [bRes, aRes, sRes] = await Promise.all([
      supabase.from('brands').select('*').order('name'),
      supabase.from('products').select('id, name, item_code, brand_id, item_type').order('name'),
      supabase.from('settings').select('key, value'),
    ])
    let activeTaxonomy = taxonomy
    if (sRes.data) {
      setRates(parseRatesFromSettings(sRes.data))
      const taxRow = sRes.data.find((r: { key: string; value: string }) => r.key === 'catalog_taxonomy')
      activeTaxonomy = parseTaxonomyFromSetting(taxRow?.value)
      setTaxonomy(activeTaxonomy)
    }
    if (bRes.data) setBrands(bRes.data as Brand[])
    if (aRes.data) {
      const rows = aRes.data as Array<AccessoryOption & { item_type?: string }>
      setAvailableAccessories(rows.filter((r) => !isSerialTrackedType(r.item_type, activeTaxonomy)))
    }
    setShowEditModal(true)
  }

  useEffect(() => {
    void Promise.resolve().then(() => fetchDetails(false))
  }, [fetchDetails])

  if (loading) {
    return <div style={{ padding: 'var(--space-2xl)', textAlign: 'center' }}>Loading...</div>
  }

  if (error) {
    return (
      <div className="error-banner">
        <span>{error}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void fetchDetails(true)}>
            <RefreshCw size={14} /> Retry
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/catalog')}>
            Back to Catalog
          </button>
        </div>
      </div>
    )
  }

  if (!product) {
    return <div style={{ padding: 'var(--space-2xl)', textAlign: 'center' }}>Product not found.</div>
  }

  const brandName = product.brand?.name || ''
  const totalOnHand = inventory.reduce((s, b) => s + (b.quantity || 0), 0)
  const totalSold = allBatches
    .filter((b) => b.status === 'Sold')
    .reduce((s, b) => s + (b.quantity || 0), 0)
  const totalReceived = allBatches.reduce((s, b) => s + (b.quantity || 0), 0)
  const isLow = totalOnHand <= (product.reorder_level ?? 0) && totalOnHand > 0
  const isOut = totalOnHand === 0

  const LEDGER_STATUSES = ['All', 'Available', 'In Use', 'Sold', 'Quarantined', 'Expired', 'Removed']
  const filteredBatches = allBatches.filter((b) => {
    const matchStatus = ledgerStatus === 'All' || b.status === ledgerStatus
    const matchSearch =
      !ledgerSearch ||
      [b.lot_number, b.serial_number, b.location, b.notes].some((v) =>
        v?.toLowerCase().includes(ledgerSearch.toLowerCase())
      )
    return matchStatus && matchSearch
  })

  const specs = [
    ['UOM', product.uom],
    ['Purity Grade', product.purity_grade],
    ['Hazmat Class', product.hazmat_class],
    ['Power', product.power_requirements],
    ['Dimensions', product.dimensions],
    ['Weight', product.weight],
    ['Warranty', product.warranty_period],
    ['Packaging', product.packaging_size],
    ['License Type', product.license_type],
    ['Delivery', product.delivery_method],
    getFormCapabilities(product.item_type, product.category, taxonomy).showSterility
      ? ['Sterility', product.sterility ? 'Sterile' : 'Non-Sterile']
      : null,
    product.storage_conditions ? ['Storage', product.storage_conditions] : null,
  ].filter((entry): entry is [string, string] => Boolean(entry && entry[1]))

  return (
    <div className="animate-fade-in" style={{ paddingBottom: 'var(--space-2xl)' }}>
      {/* HEADER BAR */}
      <div
        className="page-header-row"
        style={{ marginBottom: 'var(--space-lg)' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
          <button
            type="button"
            className="btn-icon"
            onClick={() => navigate('/catalog')}
            aria-label="Back to catalog"
            style={{ background: 'var(--bg-secondary)', borderRadius: 'var(--radius-md)', padding: 8 }}
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)', marginBottom: 2 }}>
              <span
                className={`badge ${getTypeBadgeClass(product.item_type, taxonomy)}`}
                style={{ fontSize: '0.7rem' }}
              >
                {product.item_type}
              </span>
              <span style={{ color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>
                {product.category}
              </span>
            </div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: 2 }}>{product.name}</h1>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
              {product.item_code}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
          <div style={{ textAlign: 'right', marginRight: 'var(--space-sm)' }}>
            <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--primary-700)' }}>
              EGP {product.base_price?.toLocaleString()}
            </div>
            {product.currency && product.currency !== 'EGP' && product.original_base_price != null && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {product.currency === 'USD' ? '$' : '€'}
                {Number(product.original_base_price).toLocaleString()}
              </div>
            )}
            {brandName && (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>{brandName}</div>
            )}
          </div>
          <button type="button" className="btn btn-secondary" onClick={openEdit} style={{ whiteSpace: 'nowrap' }}>
            <Edit2 size={15} /> Edit Product
          </button>
        </div>
      </div>

      {/* TWO-COLUMN MIDDLE */}
      <div className="product-details-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
          <div className="card" style={{ padding: 'var(--space-md)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 'var(--space-sm)' }}>
              <Info size={15} style={{ color: 'var(--text-tertiary)' }} />
              <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Description</span>
              {product.datasheet_url && (
                <a
                  href={product.datasheet_url}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    marginLeft: 'auto',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: '0.8rem',
                    color: 'var(--primary-700)',
                  }}
                >
                  Datasheet <ExternalLink size={12} />
                </a>
              )}
            </div>
            <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0, fontSize: '0.9rem' }}>
              {product.description || 'No description.'}
            </p>
          </div>

          {specs.length > 0 && (
            <div className="card" style={{ padding: 'var(--space-md)' }}>
              <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: 'var(--space-sm)' }}>
                Specifications
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(180px,1fr))',
                  gap: 'var(--space-sm)',
                }}
              >
                {specs.map(([label, value]) => (
                  <div
                    key={label}
                    style={{
                      padding: '6px 10px',
                      background: 'var(--bg-secondary)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.7rem',
                        color: 'var(--text-tertiary)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      {label}
                    </div>
                    <div style={{ fontWeight: 500, fontSize: '0.85rem', marginTop: 2 }}>{value}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isSerialTrackedType(product.item_type, taxonomy) && accessories.length > 0 && (
            <div className="card" style={{ padding: 'var(--space-md)' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 600,
                  fontSize: '0.9rem',
                  marginBottom: 'var(--space-sm)',
                }}
              >
                <LinkIcon size={15} style={{ color: 'var(--text-tertiary)' }} /> Compatible Accessories
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {accessories.map((acc) => (
                  <div
                    key={acc.id}
                    className="row-hover"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      background: 'var(--bg-secondary)',
                      borderRadius: 'var(--radius-sm)',
                      cursor: 'pointer',
                    }}
                    onClick={() => navigate(`/catalog/${acc.id}`)}
                  >
                    <div>
                      <div style={{ fontWeight: 500, fontSize: '0.85rem' }}>{acc.name}</div>
                      <div
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.75rem',
                          color: 'var(--text-tertiary)',
                        }}
                      >
                        {acc.item_code}
                      </div>
                    </div>
                    <div style={{ fontWeight: 700, color: 'var(--primary-700)', fontSize: '0.9rem' }}>
                      EGP {acc.base_price?.toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
          <div className="card" style={{ padding: 'var(--space-lg)' }}>
            <div style={{ fontWeight: 700, fontSize: '1rem', marginBottom: 'var(--space-md)' }}>
              Inventory Status
            </div>

            {!product.track_stock ? (
              <div
                style={{
                  color: 'var(--text-tertiary)',
                  fontSize: '0.85rem',
                  textAlign: 'center',
                  padding: 'var(--space-md)',
                }}
              >
                Stock tracking disabled
              </div>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-end',
                    marginBottom: 'var(--space-md)',
                    paddingBottom: 'var(--space-md)',
                    borderBottom: '1px solid var(--border-primary)',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--text-tertiary)',
                        textTransform: 'uppercase',
                        fontWeight: 600,
                      }}
                    >
                      Available
                    </div>
                    <div
                      style={{
                        fontSize: '2.8rem',
                        fontWeight: 800,
                        lineHeight: 1,
                        color: isOut
                          ? 'var(--status-danger)'
                          : isLow
                            ? 'var(--status-warning)'
                            : 'var(--text-primary)',
                      }}
                    >
                      {totalOnHand}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    {isOut ? (
                      <span
                        style={{
                          color: 'var(--status-danger)',
                          fontWeight: 600,
                          fontSize: '0.8rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <AlertTriangle size={13} /> OUT
                      </span>
                    ) : isLow ? (
                      <span
                        style={{
                          color: 'var(--status-warning)',
                          fontWeight: 600,
                          fontSize: '0.8rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <AlertTriangle size={13} /> LOW
                      </span>
                    ) : (
                      <span
                        style={{
                          color: 'var(--status-success)',
                          fontWeight: 600,
                          fontSize: '0.8rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <CheckCircle size={13} /> OK
                      </span>
                    )}
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                      Min: {product.reorder_level ?? 0}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 6,
                    marginBottom: 'var(--space-md)',
                  }}
                >
                  {[
                    ['Ever In', totalReceived],
                    ['Available', totalOnHand],
                    ['Sold', totalSold],
                  ].map(([lbl, val]) => (
                    <div
                      key={String(lbl)}
                      style={{
                        textAlign: 'center',
                        padding: '8px 4px',
                        background: 'var(--bg-secondary)',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>{val}</div>
                      <div
                        style={{
                          fontSize: '0.65rem',
                          color: 'var(--text-tertiary)',
                          textTransform: 'uppercase',
                        }}
                      >
                        {lbl}
                      </div>
                    </div>
                  ))}
                </div>

                {inventory.length > 0 ? (
                  <div>
                    <div
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: 'var(--text-tertiary)',
                        textTransform: 'uppercase',
                        marginBottom: 6,
                      }}
                    >
                      In Stock
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 180, overflowY: 'auto' }}>
                      {inventory.map((b) => (
                        <div
                          key={b.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '5px 8px',
                            background: 'var(--bg-secondary)',
                            borderRadius: 'var(--radius-sm)',
                            fontSize: '0.8rem',
                            borderLeft: '3px solid var(--status-success)',
                          }}
                        >
                          <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-accent)' }}>
                            {isSerialTrackedType(product.item_type, taxonomy)
                              ? `SN: ${b.serial_number || 'N/A'}`
                              : `LOT: ${b.lot_number || 'N/A'}`}
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              gap: 8,
                              alignItems: 'center',
                              color: 'var(--text-tertiary)',
                              fontSize: '0.75rem',
                            }}
                          >
                            {b.location && <span>{b.location}</span>}
                            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                              ×{b.quantity}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      textAlign: 'center',
                      color: 'var(--text-tertiary)',
                      fontSize: '0.85rem',
                      padding: 'var(--space-sm)',
                    }}
                  >
                    No available stock
                  </div>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={() => navigate('/inventory')}
          >
            Open Inventory Manager
          </button>
        </div>
      </div>

      {/* FULL-WIDTH STOCK LEDGER TABLE */}
      {allBatches.length > 0 && (
        <div className="card" style={{ padding: 'var(--space-lg)' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 'var(--space-md)',
              flexWrap: 'wrap',
              gap: 'var(--space-sm)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)' }}>
              <History size={16} style={{ color: 'var(--text-tertiary)' }} />
              <span style={{ fontWeight: 700, fontSize: '1rem' }}>Stock Ledger</span>
              <span
                style={{
                  background: 'var(--bg-secondary)',
                  padding: '2px 8px',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.75rem',
                  color: 'var(--text-tertiary)',
                  fontWeight: 600,
                }}
              >
                {allBatches.length} entries
              </span>
            </div>
            <div style={{ display: 'flex', gap: 'var(--space-sm)', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                {LEDGER_STATUSES.map((s) => (
                  <button
                    type="button"
                    key={s}
                    className={`filter-chip ${ledgerStatus === s ? 'active' : ''}`}
                    style={{ fontSize: '0.72rem', padding: '2px 7px' }}
                    onClick={() => setLedgerStatus(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="table-search" style={{ minWidth: 180 }}>
                <Search size={14} />
                <input
                  placeholder="Search LOT, SN, location..."
                  aria-label="Search stock ledger"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  style={{ fontSize: '0.85rem' }}
                />
              </div>
            </div>
          </div>

          {(ledgerSearch || ledgerStatus !== 'All') && (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginBottom: 'var(--space-sm)' }}>
              Showing {filteredBatches.length} of {allBatches.length} entries
            </div>
          )}

          <div style={{ overflowX: 'auto', maxHeight: 480, overflowY: 'auto' }}>
            <table className="data-table" style={{ fontSize: '0.85rem' }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 1, background: 'var(--bg-primary)' }}>
                <tr>
                  <th style={{ minWidth: 160 }}>
                    {isSerialTrackedType(product.item_type, taxonomy) ? 'Serial Number' : 'LOT / Batch'}
                  </th>
                  <th>Status</th>
                  <th>Qty</th>
                  <th>Location</th>
                  <th>Expiry</th>
                  <th>Last Updated</th>
                  <th>Notes / Reason</th>
                </tr>
              </thead>
              <tbody>
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      style={{ textAlign: 'center', padding: 'var(--space-xl)', color: 'var(--text-tertiary)' }}
                    >
                      No entries match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredBatches.map((batch) => {
                    const style = STATUS_STYLE[batch.status] || {
                      badge: 'badge-warning',
                      border: 'var(--border-secondary)',
                    }
                    const isInactive = ['Sold', 'Removed', 'Expired'].includes(batch.status)
                    const daysLeft = getDaysUntil(batch.expiry_date, nowMs)
                    const isExpiring = daysLeft !== null && daysLeft <= 30

                    return (
                      <tr
                        key={batch.id}
                        style={{ opacity: isInactive ? 0.65 : 1, borderLeft: `3px solid ${style.border}` }}
                      >
                        <td
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 500,
                            textDecoration: batch.status === 'Removed' ? 'line-through' : 'none',
                            color: 'var(--text-accent)',
                          }}
                        >
                          {isSerialTrackedType(product.item_type, taxonomy)
                            ? batch.serial_number || '—'
                            : batch.lot_number || '—'}
                        </td>
                        <td>
                          <span className={`badge ${style.badge}`} style={{ fontSize: '0.7rem' }}>
                            {batch.status}
                          </span>
                        </td>
                        <td
                          style={{
                            fontWeight: 700,
                            color:
                              batch.status === 'Available' ? 'var(--text-primary)' : 'var(--text-tertiary)',
                          }}
                        >
                          {batch.quantity}
                        </td>
                        <td style={{ color: 'var(--text-secondary)' }}>{batch.location || '—'}</td>
                        <td>
                          {batch.expiry_date ? (
                            <span
                              style={{
                                color: isExpiring ? 'var(--status-danger)' : 'var(--text-secondary)',
                                fontWeight: isExpiring ? 600 : 400,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                              }}
                            >
                              {isExpiring && <Clock size={11} />} {batch.expiry_date}
                              {daysLeft !== null && daysLeft > 0 && (
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', marginLeft: 4 }}>
                                  ({daysLeft}d)
                                </span>
                              )}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td style={{ color: 'var(--text-tertiary)', fontSize: '0.78rem' }}>
                          {batch.updated_at ? new Date(batch.updated_at).toLocaleDateString() : '—'}
                        </td>
                        <td
                          style={{
                            color: 'var(--text-tertiary)',
                            fontSize: '0.8rem',
                            maxWidth: 220,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={batch.notes || undefined}
                        >
                          {batch.notes || '—'}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {movements.length > 0 && (
        <div className="card" style={{ padding: 'var(--space-md)', marginTop: 'var(--space-lg)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 'var(--space-md)' }}>
            <History size={16} style={{ color: 'var(--primary-700)' }} />
            <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Stock Movement Audit Log</span>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)' }}>
              Latest {movements.length} recorded changes
            </span>
          </div>
          <div style={{ overflowX: 'auto', maxHeight: 320, overflowY: 'auto' }}>
            <table className="data-table" style={{ fontSize: '0.83rem' }}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Action</th>
                  <th style={{ textAlign: 'center' }}>Delta</th>
                  <th style={{ textAlign: 'center' }}>New Qty</th>
                  <th>Location</th>
                  <th>Reason / Reference</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td style={{ color: 'var(--text-tertiary)', fontSize: '0.78rem' }}>
                      {new Date(m.created_at).toLocaleString()}
                    </td>
                    <td>
                      <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>
                        {m.movement_type}
                      </span>
                    </td>
                    <td
                      style={{
                        textAlign: 'center',
                        fontWeight: 700,
                        color:
                          m.quantity_delta > 0
                            ? 'var(--status-success)'
                            : m.quantity_delta < 0
                              ? 'var(--status-danger)'
                              : 'var(--text-tertiary)',
                      }}
                    >
                      {m.quantity_delta > 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 600 }}>
                      {m.new_qty ?? '—'}
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {m.from_location && m.to_location && m.from_location !== m.to_location
                        ? `${m.from_location} → ${m.to_location}`
                        : m.to_location || m.from_location || '—'}
                    </td>
                    <td style={{ color: 'var(--text-tertiary)' }}>
                      {m.reason || m.reference_number || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ProductFormModal
        key={product.id}
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        product={product}
        brands={brands}
        availableAccessories={availableAccessories}
        rates={rates}
        taxonomy={taxonomy}
        onSaved={() => void fetchDetails()}
      />
    </div>
  )
}
