import { useEffect, useState } from 'react'
import Modal from './Modal'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import {
  DEFAULT_TAXONOMY,
  getCategoryTypeNames,
  getFormCapabilities,
  getTaxonomyCategories,
  isSerialTrackedType,
  type CatalogTaxonomy,
} from '../lib/taxonomy'
import { convertToEGP, getRateForCurrency } from '../lib/fx'
import type { Brand, CurrencyCode, FxRates, Product } from '../types/models'

export type AccessoryOption = Pick<Product, 'id' | 'name' | 'item_code' | 'brand_id'>

interface ProductFormModalProps {
  isOpen: boolean
  onClose: () => void
  product: Product | null
  brands: Brand[]
  availableAccessories: AccessoryOption[]
  rates: FxRates
  taxonomy?: CatalogTaxonomy
  onSaved: () => void
}

interface ProductFormState {
  item_code: string
  name: string
  category: string
  item_type: string
  description: string
  base_price: string
  currency: CurrencyCode | string
  original_base_price: string
  datasheet_url: string
  storage_conditions: string
  brand_id: string
  track_stock: boolean
  reorder_level: string
  accessories: string[]
  uom: string
  purity_grade: string
  hazmat_class: string
  power_requirements: string
  dimensions: string
  weight: string
  warranty_period: string
  packaging_size: string
  sterility: boolean
  license_type: string
  delivery_method: string
}

const EMPTY_FORM: ProductFormState = {
  item_code: '',
  name: '',
  category: 'Consumables',
  item_type: 'Labware',
  description: '',
  base_price: '',
  currency: 'EGP',
  original_base_price: '',
  datasheet_url: '',
  storage_conditions: '',
  brand_id: '',
  track_stock: true,
  reorder_level: '5',
  accessories: [],
  uom: '',
  purity_grade: '',
  hazmat_class: '',
  power_requirements: '',
  dimensions: '',
  weight: '',
  warranty_period: '',
  packaging_size: '',
  sterility: false,
  license_type: '',
  delivery_method: '',
}

function buildInitialForm(product: Product | null): ProductFormState {
  if (!product) return EMPTY_FORM
  return {
    item_code: product.item_code || '',
    name: product.name || '',
    category: product.category || 'Consumables',
    item_type: product.item_type || 'Labware',
    description: product.description || '',
    base_price: String(product.base_price ?? ''),
    currency: product.currency || 'EGP',
    original_base_price:
      product.original_base_price !== null && product.original_base_price !== undefined
        ? String(product.original_base_price)
        : String(product.base_price ?? ''),
    datasheet_url: product.datasheet_url || '',
    storage_conditions: product.storage_conditions || '',
    brand_id: product.brand_id || '',
    track_stock: product.track_stock ?? true,
    reorder_level: String(product.reorder_level ?? 5),
    accessories: [],
    uom: product.uom || '',
    purity_grade: product.purity_grade || '',
    hazmat_class: product.hazmat_class || '',
    power_requirements: product.power_requirements || '',
    dimensions: product.dimensions || '',
    weight: product.weight || '',
    warranty_period: product.warranty_period || '',
    packaging_size: product.packaging_size || '',
    sterility: Boolean(product.sterility),
    license_type: product.license_type || '',
    delivery_method: product.delivery_method || '',
  }
}

export default function ProductFormModal({
  isOpen,
  onClose,
  product,
  brands,
  availableAccessories,
  rates,
  taxonomy = DEFAULT_TAXONOMY,
  onSaved,
}: ProductFormModalProps) {
  const { addToast } = useToast()
  const [form, setForm] = useState<ProductFormState>(() => buildInitialForm(product))
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!isOpen || !product || !isSerialTrackedType(product.item_type, taxonomy)) return
    let cancelled = false

    supabase
      .from('product_relations')
      .select('child_product_id')
      .eq('parent_product_id', product.id)
      .then(({ data: rels }) => {
        if (!cancelled && rels) {
          setForm((prev) => ({
            ...prev,
            accessories: rels.map((r: { child_product_id: string }) => r.child_product_id),
          }))
        }
      })

    return () => {
      cancelled = true
    }
  }, [isOpen, product, taxonomy])

  const handleCurrencyChange = (newCurr: CurrencyCode | string) => {
    setForm((prev) => {
      if (newCurr === 'EGP') {
        return {
          ...prev,
          currency: 'EGP',
          original_base_price: prev.base_price,
        }
      }
      const originalRaw = prev.original_base_price || prev.base_price
      const numVal = parseFloat(originalRaw) || 0
      const converted = numVal > 0 ? convertToEGP(numVal, newCurr, rates) : 0
      return {
        ...prev,
        currency: newCurr,
        original_base_price: originalRaw,
        base_price: converted ? String(converted) : prev.base_price,
      }
    })
  }

  const toggleAccessory = (accId: string) => {
    setForm((prev) => ({
      ...prev,
      accessories: prev.accessories.includes(accId)
        ? prev.accessories.filter((id) => id !== accId)
        : [...prev.accessories, accId],
    }))
  }

  const handleSubmit = async () => {
    if (!form.item_code.trim() || !form.name.trim() || form.base_price === '') {
      addToast('Please fill in required fields (Code, Name, Price)', 'error')
      return
    }

    const calculatedBasePrice = parseFloat(form.base_price) || 0
    const originalPrice =
      form.currency === 'EGP' ? calculatedBasePrice : parseFloat(form.original_base_price) || 0
    const parsedReorder = parseInt(form.reorder_level, 10)
    const reorderLevel = Number.isFinite(parsedReorder) && parsedReorder >= 0 ? parsedReorder : 5

    const productBody = {
      item_code: form.item_code.trim(),
      name: form.name.trim(),
      category: form.category,
      item_type: form.item_type,
      description: form.description,
      base_price: calculatedBasePrice,
      currency: form.currency,
      original_base_price: originalPrice,
      datasheet_url: form.datasheet_url,
      storage_conditions: form.storage_conditions,
      brand_id: form.brand_id || null,
      track_stock: form.track_stock,
      uom: form.uom || null,
      purity_grade: form.purity_grade || null,
      hazmat_class: form.hazmat_class || null,
      power_requirements: form.power_requirements || null,
      dimensions: form.dimensions || null,
      weight: form.weight || null,
      warranty_period: form.warranty_period || null,
      packaging_size: form.packaging_size || null,
      sterility: form.sterility,
      license_type: form.license_type || null,
      delivery_method: form.delivery_method || null,
      reorder_level: reorderLevel,
      updated_at: new Date().toISOString(),
    }

    setSubmitting(true)
    try {
      let productId = product?.id

      if (product) {
        const { error } = await supabase.from('products').update(productBody).eq('id', product.id)
        if (error) throw error
      } else {
        const { data, error } = await supabase
          .from('products')
          .insert([productBody])
          .select('id')
          .single()
        if (error) throw error
        productId = data?.id
      }

      if (isSerialTrackedType(form.item_type, taxonomy) && productId) {
        const { error: delRelErr } = await supabase
          .from('product_relations')
          .delete()
          .eq('parent_product_id', productId)
        if (delRelErr) throw delRelErr

        if (form.accessories.length > 0) {
          const relations = form.accessories.map((accId) => ({
            parent_product_id: productId,
            child_product_id: accId,
            relation_type: 'Accessory',
          }))
          const { error: relErr } = await supabase.from('product_relations').insert(relations)
          if (relErr) throw relErr
        }
      }

      addToast(product ? 'Product updated successfully' : 'Product added successfully')
      onClose()
      onSaved()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      addToast(`Failed to save product: ${msg}`, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const baseCategories = getTaxonomyCategories(taxonomy)
  const categoryOptions =
    form.category && !baseCategories.includes(form.category)
      ? [form.category, ...baseCategories]
      : baseCategories
  const rawCategoryTypes = getCategoryTypeNames(taxonomy, form.category)
  const categoryTypes =
    form.item_type && !rawCategoryTypes.includes(form.item_type)
      ? [form.item_type, ...rawCategoryTypes]
      : rawCategoryTypes
  const caps = getFormCapabilities(form.item_type, form.category, taxonomy)
  const brandAccessories = availableAccessories.filter(
    (acc) => acc.brand_id === form.brand_id && acc.id !== product?.id
  )

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={product ? 'Edit Product' : 'Add Product'}>
      <div className="modal-body">
        <div className="form-row">
          <div className="form-group">
            <label>Item Code *</label>
            <input
              className="form-input"
              placeholder="e.g. NGS-ILL-001"
              value={form.item_code}
              onChange={(e) => setForm({ ...form, item_code: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Base Price Currency *</label>
            <select
              className="form-input"
              value={form.currency}
              onChange={(e) => handleCurrencyChange(e.target.value)}
            >
              <option value="EGP">EGP - Egyptian Pound</option>
              <option value="USD">USD - US Dollar</option>
              <option value="EUR">EUR - Euro</option>
            </select>
          </div>
        </div>

        <div className="form-row">
          {form.currency === 'EGP' ? (
            <div className="form-group">
              <label>Base Price (EGP) *</label>
              <input
                className="form-input"
                type="number"
                step="0.01"
                placeholder="0.00"
                value={form.base_price}
                onChange={(e) =>
                  setForm({
                    ...form,
                    base_price: e.target.value,
                    original_base_price: e.target.value,
                  })
                }
              />
            </div>
          ) : (
            <>
              <div className="form-group">
                <label>Original Base Price ({form.currency}) *</label>
                <input
                  className="form-input"
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={form.original_base_price}
                  onChange={(e) => {
                    const rawVal = e.target.value
                    const numVal = parseFloat(rawVal) || 0
                    const converted = convertToEGP(numVal, form.currency, rates)
                    setForm((prev) => ({
                      ...prev,
                      original_base_price: rawVal,
                      base_price: converted ? String(converted) : '',
                    }))
                  }}
                />
              </div>
              <div
                className="form-group"
                style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}
              >
                <label style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  Converted EGP Price
                </label>
                <div
                  style={{
                    padding: '8px 12px',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-primary)',
                    borderRadius: 'var(--radius-md)',
                    fontWeight: 600,
                    color: 'var(--text-accent)',
                  }}
                >
                  EGP{' '}
                  {parseFloat(form.base_price || '0').toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </div>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                  Rate: 1 {form.currency} = {getRateForCurrency(form.currency, rates)} EGP
                </span>
              </div>
            </>
          )}
        </div>

        <div className="form-group">
          <label>Product Name *</label>
          <input
            className="form-input"
            placeholder="Full product name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>Brand / Vendor</label>
            <select
              className="form-input"
              value={form.brand_id}
              onChange={(e) => setForm({ ...form, brand_id: e.target.value })}
            >
              <option value="">No Brand Selected</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Category</label>
            <select
              className="form-input"
              value={form.category}
              onChange={(e) => {
                const nextCategory = e.target.value
                setForm({
                  ...form,
                  category: nextCategory,
                  item_type: getCategoryTypeNames(taxonomy, nextCategory)[0] || 'General',
                })
              }}
            >
              {categoryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>Item Type</label>
            <select
              className="form-input"
              value={form.item_type}
              onChange={(e) => setForm({ ...form, item_type: e.target.value })}
            >
              {categoryTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Track Stock for Alerts?</label>
            <select
              className="form-input"
              value={form.track_stock ? 'yes' : 'no'}
              onChange={(e) => setForm({ ...form, track_stock: e.target.value === 'yes' })}
            >
              <option value="yes">Yes (Track Inventory)</option>
              <option value="no">No (e.g. Services, Software)</option>
            </select>
          </div>
        </div>

        {form.track_stock && (
          <div className="form-group">
            <label>Minimum Stock Alert (Reorder Level)</label>
            <input
              className="form-input"
              type="number"
              min="0"
              placeholder="e.g. 5"
              value={form.reorder_level}
              onChange={(e) => setForm({ ...form, reorder_level: e.target.value })}
            />
            <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
              Alert triggered if stock drops below this number.
            </div>
          </div>
        )}

        {caps.showUom && (
          <div className="form-row">
            <div className="form-group">
              <label>Unit of Measure (UOM)</label>
              <select
                className="form-input"
                value={form.uom}
                onChange={(e) => setForm({ ...form, uom: e.target.value })}
              >
                <option value="">Select UOM...</option>
                {['mL', 'L', 'mg', 'g', 'kg', 'rxns', 'tests'].map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            {caps.showChemicalFields && (
              <div className="form-group">
                <label>Purity Grade</label>
                <select
                  className="form-input"
                  value={form.purity_grade}
                  onChange={(e) => setForm({ ...form, purity_grade: e.target.value })}
                >
                  <option value="">Select Grade...</option>
                  {['ACS', 'HPLC', 'Molecular Biology', 'Technical', 'USP/EP'].map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {caps.showChemicalFields && (
          <div className="form-group">
            <label>Hazmat Class</label>
            <select
              className="form-input"
              value={form.hazmat_class}
              onChange={(e) => setForm({ ...form, hazmat_class: e.target.value })}
            >
              <option value="">Non-Hazardous</option>
              {['Flammable', 'Corrosive', 'Toxic', 'Biohazard', 'Oxidizer'].map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </div>
        )}

        {caps.isInstrument && (
          <>
            <div className="form-row">
              <div className="form-group">
                <label>Power Requirements</label>
                <input
                  className="form-input"
                  placeholder="e.g. 110V/220V, 50/60Hz"
                  value={form.power_requirements}
                  onChange={(e) => setForm({ ...form, power_requirements: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Warranty Period</label>
                <select
                  className="form-input"
                  value={form.warranty_period}
                  onChange={(e) => setForm({ ...form, warranty_period: e.target.value })}
                >
                  <option value="">No Warranty</option>
                  {['1 Year', '2 Years', '3 Years', '5 Years', 'Lifetime'].map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Dimensions (W x D x H)</label>
                <input
                  className="form-input"
                  placeholder="e.g. 50 x 40 x 30 cm"
                  value={form.dimensions}
                  onChange={(e) => setForm({ ...form, dimensions: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Weight</label>
                <input
                  className="form-input"
                  placeholder="e.g. 45 kg"
                  value={form.weight}
                  onChange={(e) => setForm({ ...form, weight: e.target.value })}
                />
              </div>
            </div>
            <div className="form-group">
              <label>Compatible Accessories / Parts</label>
              <div
                style={{
                  maxHeight: 150,
                  overflowY: 'auto',
                  border: form.brand_id
                    ? '1px solid var(--border-primary)'
                    : '1px dashed var(--border-secondary)',
                  borderRadius: 'var(--radius-md)',
                  padding: 8,
                }}
              >
                {!form.brand_id ? (
                  <div
                    style={{
                      color: 'var(--text-tertiary)',
                      fontSize: '0.85rem',
                      textAlign: 'center',
                      padding: '12px 0',
                    }}
                  >
                    Please select a Brand to filter compatible accessories.
                  </div>
                ) : brandAccessories.length === 0 ? (
                  <div
                    style={{
                      color: 'var(--text-tertiary)',
                      fontSize: '0.85rem',
                      textAlign: 'center',
                      padding: '12px 0',
                    }}
                  >
                    No accessories found for this brand.
                  </div>
                ) : (
                  brandAccessories.map((acc) => (
                    <label
                      key={acc.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 4px',
                        cursor: 'pointer',
                        fontSize: '0.85rem',
                        textTransform: 'none',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={form.accessories.includes(acc.id)}
                        onChange={() => toggleAccessory(acc.id)}
                      />
                      <span style={{ color: 'var(--text-accent)', fontFamily: 'var(--font-mono)' }}>
                        {acc.item_code}
                      </span>
                      <span>{acc.name}</span>
                    </label>
                  ))
                )}
              </div>
            </div>
          </>
        )}

        {caps.showPackaging && (
          <div className="form-row">
            <div className="form-group">
              <label>Packaging Size</label>
              <input
                className="form-input"
                placeholder='e.g. "Pack of 500"'
                value={form.packaging_size}
                onChange={(e) => setForm({ ...form, packaging_size: e.target.value })}
              />
            </div>
            {caps.showSterility && (
              <div className="form-group">
                <label>Sterility</label>
                <select
                  className="form-input"
                  value={form.sterility ? 'yes' : 'no'}
                  onChange={(e) => setForm({ ...form, sterility: e.target.value === 'yes' })}
                >
                  <option value="no">Non-Sterile</option>
                  <option value="yes">Sterile</option>
                </select>
              </div>
            )}
          </div>
        )}

        {caps.showLicenseType && (
          <div className="form-group">
            <label>License Type</label>
            <select
              className="form-input"
              value={form.license_type}
              onChange={(e) => setForm({ ...form, license_type: e.target.value })}
            >
              <option value="">Select Type...</option>
              {['Perpetual', 'Annual Subscription', 'Monthly Subscription', 'User-Seat'].map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        )}

        {caps.showDeliveryMethod && (
          <div className="form-group">
            <label>Delivery Method</label>
            <select
              className="form-input"
              value={form.delivery_method}
              onChange={(e) => setForm({ ...form, delivery_method: e.target.value })}
            >
              <option value="">Select Method...</option>
              {['Electronic Delivery', 'On-Site', 'Remote', 'Shipped Media'].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="form-group">
          <label>Description (Optional)</label>
          <textarea
            className="form-input"
            placeholder="Short description for quotation line items"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        {caps.showStorage && (
          <div className="form-group">
            <label>Storage Conditions</label>
            <select
              className="form-input"
              value={form.storage_conditions}
              onChange={(e) => setForm({ ...form, storage_conditions: e.target.value })}
            >
              <option value="">Not specified</option>
              <option value="Room Temperature">Room Temperature</option>
              <option value="2-8°C">2-8°C</option>
              <option value="-20°C">-20°C</option>
              <option value="-80°C">-80°C</option>
            </select>
          </div>
        )}

        <div className="form-group">
          <label>Datasheet URL</label>
          <input
            className="form-input"
            placeholder="https://..."
            value={form.datasheet_url}
            onChange={(e) => setForm({ ...form, datasheet_url: e.target.value })}
          />
        </div>
      </div>

      <div className="modal-footer">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
          {submitting ? 'Saving...' : product ? 'Update Product' : 'Add Product'}
        </button>
      </div>
    </Modal>
  )
}
