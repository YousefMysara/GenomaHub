import { useCallback, useEffect, useState } from 'react'
import { Plus, Search, Edit2, Trash2, ExternalLink, CheckCircle, XCircle, RefreshCw } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import ConfirmModal from '../components/ConfirmModal'
import ProductFormModal, { type AccessoryOption } from '../components/ProductFormModal'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import { useDebounce } from '../hooks/useDebounce'
import { ALL_ITEM_TYPES, PRODUCT_CATEGORIES, TAXONOMY } from '../lib/taxonomy'
import { DEFAULT_FX_RATES, parseRatesFromSettings } from '../lib/fx'
import type { Brand, FxRates, Product, ProductCategory } from '../types/models'

const CATEGORIES = ['All', ...PRODUCT_CATEGORIES]
const ALL_TYPES = ['All', ...ALL_ITEM_TYPES]

export default function Catalog() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const editId = searchParams.get('edit')
  const { addToast } = useToast()

  const [products, setProducts] = useState<Product[]>([])
  const [brands, setBrands] = useState<Brand[]>([])
  const [availableAccessories, setAvailableAccessories] = useState<AccessoryOption[]>([])
  const [rates, setRates] = useState<FxRates>(DEFAULT_FX_RATES)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 250)
  const [category, setCategory] = useState('All')
  const [itemType, setItemType] = useState('All')
  const [brandFilter, setBrandFilter] = useState('All')

  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchReferenceData = useCallback(async () => {
    const [brandsRes, accRes, settingsRes] = await Promise.all([
      supabase.from('brands').select('*').order('name'),
      supabase
        .from('products')
        .select('id, name, item_code, brand_id')
        .neq('item_type', 'Instrument')
        .order('name'),
      supabase.from('settings').select('key, value'),
    ])

    if (brandsRes.data) setBrands(brandsRes.data as Brand[])
    if (accRes.data) setAvailableAccessories(accRes.data as AccessoryOption[])
    if (settingsRes.data) setRates(parseRatesFromSettings(settingsRes.data))
  }, [])

  const fetchProducts = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    let query = supabase.from('products').select('*, brand:brands(name, logo_url)')

    if (category !== 'All') query = query.eq('category', category)
    if (itemType !== 'All') query = query.eq('item_type', itemType)
    if (brandFilter !== 'All') query = query.eq('brand_id', brandFilter)
    if (debouncedSearch.trim()) {
      const q = debouncedSearch.trim()
      query = query.or(`name.ilike.%${q}%,item_code.ilike.%${q}%`)
    }

    const { data, error: fetchErr } = await query.order('created_at', { ascending: false })
    if (fetchErr) {
      console.error(fetchErr)
      setError(fetchErr.message)
    } else {
      setProducts((data || []) as Product[])
      setError(null)
    }
    setLoading(false)
  }, [category, itemType, brandFilter, debouncedSearch])

  useEffect(() => {
    void Promise.resolve().then(() => fetchReferenceData())
  }, [fetchReferenceData])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void fetchProducts(false)
    })
    return () => {
      active = false
    }
  }, [fetchProducts])

  useEffect(() => {
    if (editId && products.length > 0 && !showModal) {
      const targetProduct = products.find((p) => p.id === editId)
      if (targetProduct) {
        void Promise.resolve().then(() => {
          setEditing(targetProduct)
          setShowModal(true)
          const nextParams = new URLSearchParams(searchParams)
          nextParams.delete('edit')
          setSearchParams(nextParams, { replace: true })
        })
      }
    }
  }, [editId, products, searchParams, setSearchParams, showModal])

  const openAdd = () => {
    setEditing(null)
    setShowModal(true)
  }

  const openEdit = (p: Product) => {
    setEditing(p)
    setShowModal(true)
  }

  const confirmDelete = async () => {
    if (!deletingProduct) return
    setDeleting(true)
    const { error: delErr } = await supabase.from('products').delete().eq('id', deletingProduct.id)
    setDeleting(false)
    if (!delErr) {
      addToast('Product deleted')
      setDeletingProduct(null)
      void fetchProducts()
      void fetchReferenceData()
    } else {
      console.error(delErr)
      const msg = delErr.message?.includes('foreign key')
        ? 'Cannot delete: Product is in use by existing quotations or invoices.'
        : 'Failed to delete product'
      addToast(msg, 'error')
      setDeletingProduct(null)
    }
  }

  const typeOptions =
    category === 'All'
      ? ALL_TYPES
      : ['All', ...(TAXONOMY[category as ProductCategory] || [])]

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div className="page-header-row">
          <div>
            <h1>Product Catalog</h1>
            <p>Manage your medical equipment and consumables catalog</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={openAdd}>
            <Plus size={16} /> Add Product
          </button>
        </div>
      </div>

      {error && (
        <div className="error-banner">
          <span>Failed to load catalog: {error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void fetchProducts(true)}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="filter-toolbar">
        <div className="table-search">
          <Search size={16} />
          <input
            placeholder="Search products..."
            aria-label="Search products"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          className="form-input"
          aria-label="Filter by brand"
          style={{ width: 'auto', minWidth: '160px', padding: '8px 12px' }}
          value={brandFilter}
          onChange={(e) => setBrandFilter(e.target.value)}
        >
          <option value="All">All Brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <div className="filters-row">
          {CATEGORIES.map((c) => (
            <button
              type="button"
              key={c}
              className={`filter-chip ${category === c ? 'active' : ''}`}
              onClick={() => {
                setCategory(c)
                setItemType('All')
              }}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="filters-row">
          {typeOptions.map((t) => (
            <button
              type="button"
              key={t}
              className={`filter-chip ${itemType === t ? 'active' : ''}`}
              onClick={() => setItemType(t)}
            >
              {t === 'All' ? 'All Types' : t}
            </button>
          ))}
        </div>
      </div>

      {/* Products Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th>Brand</th>
              <th>Category</th>
              <th>Type</th>
              <th>Price</th>
              <th>Stock Tracking</th>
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
                  Loading catalog...
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  style={{ textAlign: 'center', padding: 'var(--space-2xl)', color: 'var(--text-tertiary)' }}
                >
                  No products found
                </td>
              </tr>
            ) : (
              products.map((p) => (
                <tr
                  key={p.id}
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    const target = e.target as HTMLElement
                    if (target.closest('.actions-cell') || target.closest('button')) return
                    navigate(`/catalog/${p.id}`)
                  }}
                  className="row-hover"
                >
                  <td
                    style={{
                      fontFamily: 'var(--font-mono)',
                      color: 'var(--text-accent)',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                    }}
                  >
                    {p.item_code}
                  </td>
                  <td
                    style={{
                      color: 'var(--text-primary)',
                      fontWeight: 500,
                      maxWidth: 300,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {p.name}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {p.brand?.logo_url ? (
                        <img
                          src={p.brand.logo_url}
                          alt={p.brand.name}
                          style={{
                            width: 22,
                            height: 22,
                            objectFit: 'contain',
                            borderRadius: 4,
                            background: '#fff',
                            border: '1px solid var(--border-secondary)',
                          }}
                        />
                      ) : null}
                      <span>{p.brand?.name || '—'}</span>
                    </div>
                  </td>
                  <td>{p.category}</td>
                  <td>
                    <span
                      className={`badge ${
                        p.item_type === 'Instrument'
                          ? 'badge-equipment'
                          : p.category === 'Software' || p.category === 'Services'
                            ? 'badge-info'
                            : 'badge-kit'
                      }`}
                    >
                      {p.item_type}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600 }}>
                    <div>
                      EGP{' '}
                      {Number(p.base_price || 0).toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                    {p.currency && p.currency !== 'EGP' && p.original_base_price != null && (
                      <div
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--text-secondary)',
                          fontWeight: 400,
                          marginTop: 2,
                        }}
                      >
                        {p.currency === 'USD' ? '$' : '€'}
                        {Number(p.original_base_price).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </div>
                    )}
                  </td>
                  <td>
                    {p.track_stock ? (
                      <span
                        style={{
                          color: 'var(--status-success)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <CheckCircle size={14} /> Yes
                      </span>
                    ) : (
                      <span
                        style={{
                          color: 'var(--text-tertiary)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <XCircle size={14} /> No
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="actions-cell">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        title="Edit"
                        aria-label={`Edit ${p.name}`}
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        type="button"
                        className="delete"
                        onClick={() => setDeletingProduct(p)}
                        title="Delete"
                        aria-label={`Delete ${p.name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/catalog/${p.id}`)}
                        title="View Details"
                        aria-label={`View details for ${p.name}`}
                        style={{ color: 'var(--primary-600)' }}
                      >
                        <ExternalLink size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ProductFormModal
        key={editing ? editing.id : showModal ? 'new-open' : 'new-closed'}
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        product={editing}
        brands={brands}
        availableAccessories={availableAccessories}
        rates={rates}
        onSaved={() => {
          void fetchProducts()
          void fetchReferenceData()
        }}
      />

      <ConfirmModal
        isOpen={!!deletingProduct}
        title="Delete Product"
        message={
          <>
            Delete <strong>{deletingProduct?.name}</strong>? Related inventory records will be
            affected if not referenced by quotations or invoices.
          </>
        }
        confirmLabel="Delete Product"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingProduct(null)}
      />
    </div>
  )
}
