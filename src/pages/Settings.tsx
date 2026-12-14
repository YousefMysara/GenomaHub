import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import {
  Plus,
  Edit2,
  Trash2,
  Globe,
  Phone,
  Mail,
  MapPin,
  Building2,
  GripVertical,
  ChevronUp,
  ChevronDown,
  UploadCloud,
  FileText,
  Shield,
} from 'lucide-react'
import Modal from '../components/Modal'
import ConfirmModal from '../components/ConfirmModal'
import CatalogTaxonomyEditor from '../components/settings/CatalogTaxonomyEditor'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import {
  DEFAULT_PAYMENT_TERMS,
  DEFAULT_TAXONOMY,
  parseTaxonomyFromSetting,
  type CatalogTaxonomy,
} from '../lib/taxonomy'
import { convertToEGP, DEFAULT_FX_RATES, parseRatesFromSettings } from '../lib/fx'
import { getStageType, reorderVisibleStages, type EditableStage } from '../lib/pipeline'
import type { Brand, PipelineStage, Product, StageType } from '../types/models'

const STAGE_COLORS = ['#6366f1', '#3b82f6', '#0ea5e9', '#f59e0b', '#f97316', '#22c55e', '#ef4444']

export default function Settings() {
  const { addToast } = useToast()
  const [activeTab, setActiveTab] = useState<'brands' | 'pipeline' | 'catalog' | 'general' | 'users'>('pipeline')
  const [catalogTaxonomy, setCatalogTaxonomy] = useState<CatalogTaxonomy>(DEFAULT_TAXONOMY)

  // Brands
  const [brands, setBrands] = useState<Brand[]>([])
  const [loadingBrands, setLoadingBrands] = useState(true)
  const [showBrandModal, setShowBrandModal] = useState(false)
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null)
  const [savingBrand, setSavingBrand] = useState(false)
  const [deletingBrand, setDeletingBrand] = useState<Brand | null>(null)
  const [deletingBrandBusy, setDeletingBrandBusy] = useState(false)
  const [brandForm, setBrandForm] = useState({
    name: '',
    logo_url: '',
    website: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
  })
  const [uploading, setUploading] = useState(false)

  // Pipeline
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [stageEdits, setStageEdits] = useState<EditableStage[]>([])
  const [loadingStages, setLoadingStages] = useState(true)
  const [savingStages, setSavingStages] = useState(false)

  // General & FX
  const [fxRates, setFxRates] = useState({
    USD_to_EGP: String(DEFAULT_FX_RATES.USD_to_EGP.toFixed(2)),
    EUR_to_EGP: String(DEFAULT_FX_RATES.EUR_to_EGP.toFixed(2)),
  })
  const [savingFx, setSavingFx] = useState(false)
  const [syncingCatalog, setSyncingCatalog] = useState(false)
  const [paymentTerms, setPaymentTerms] = useState(DEFAULT_PAYMENT_TERMS)
  const [savingTerms, setSavingTerms] = useState(false)

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) {
      setLoadingBrands(true)
      setLoadingStages(true)
    }

    const [bRes, sRes, settingsRes] = await Promise.all([
      supabase.from('brands').select('*').order('name'),
      supabase.from('pipeline_stages').select('*').order('position'),
      supabase.from('settings').select('*'),
    ])

    if (bRes.data) setBrands(bRes.data as Brand[])
    setLoadingBrands(false)

    if (sRes.data) {
      const loadedStages = sRes.data as PipelineStage[]
      setStages(loadedStages)
      setStageEdits(loadedStages.map((s) => ({ ...s })))
    }
    setLoadingStages(false)

    if (settingsRes.data) {
      const rates = {
        USD_to_EGP: String(DEFAULT_FX_RATES.USD_to_EGP.toFixed(2)),
        EUR_to_EGP: String(DEFAULT_FX_RATES.EUR_to_EGP.toFixed(2)),
      }
      settingsRes.data.forEach((r: { key: string; value: string }) => {
        if (r.key === 'USD_to_EGP') rates.USD_to_EGP = r.value
        if (r.key === 'EUR_to_EGP') rates.EUR_to_EGP = r.value
        if (r.key === 'payment_terms' && r.value) setPaymentTerms(r.value)
        if (r.key === 'catalog_taxonomy') setCatalogTaxonomy(parseTaxonomyFromSetting(r.value))
      })
      setFxRates(rates)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => loadData(false))
  }, [loadData])

  // Brand Manager
  const openAddBrand = () => {
    setEditingBrand(null)
    setBrandForm({
      name: '',
      logo_url: '',
      website: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
    })
    setShowBrandModal(true)
  }

  const openEditBrand = (b: Brand) => {
    setEditingBrand(b)
    setBrandForm({
      name: b.name || '',
      logo_url: b.logo_url || '',
      website: b.website || '',
      phone: b.phone || '',
      email: b.email || '',
      address: b.address || '',
      notes: b.notes || '',
    })
    setShowBrandModal(true)
  }

  const confirmDeleteBrand = async () => {
    if (!deletingBrand) return
    setDeletingBrandBusy(true)
    const { count } = await supabase
      .from('products')
      .select('*', { count: 'exact', head: true })
      .eq('brand_id', deletingBrand.id)

    if ((count || 0) > 0) {
      setDeletingBrandBusy(false)
      addToast(`Cannot delete ${deletingBrand.name} - it is linked to ${count} product(s)`, 'error')
      setDeletingBrand(null)
      return
    }

    const { error } = await supabase.from('brands').delete().eq('id', deletingBrand.id)
    setDeletingBrandBusy(false)
    setDeletingBrand(null)

    if (error) {
      console.error(error)
      addToast('Failed to delete brand', 'error')
    } else {
      addToast('Brand deleted')
      void loadData()
    }
  }

  const handleBrandSubmit = async () => {
    if (!brandForm.name.trim()) {
      addToast('Brand name is required', 'error')
      return
    }
    const payload = {
      name: brandForm.name.trim(),
      logo_url: brandForm.logo_url.trim() || null,
      website: brandForm.website.trim() || null,
      phone: brandForm.phone.trim() || null,
      email: brandForm.email.trim() || null,
      address: brandForm.address.trim() || null,
      notes: brandForm.notes.trim() || null,
    }

    setSavingBrand(true)
    const { error } = editingBrand
      ? await supabase.from('brands').update(payload).eq('id', editingBrand.id)
      : await supabase.from('brands').insert([payload])
    setSavingBrand(false)

    if (error) {
      console.error(error)
      addToast(
        error.message?.includes('duplicate key')
          ? 'Brand name already exists'
          : 'Failed to save brand',
        'error'
      )
    } else {
      addToast(`Brand ${editingBrand ? 'updated' : 'created'} successfully`)
      setShowBrandModal(false)
      void loadData()
    }
  }

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    const fileExt = file.name.split('.').pop()
    const fileName = `${Math.random().toString(36).substring(2, 15)}_${Date.now()}.${fileExt}`
    try {
      const { error: uploadError } = await supabase.storage
        .from('brand-logos')
        .upload(fileName, file)
      if (uploadError) throw uploadError
      const { data } = supabase.storage.from('brand-logos').getPublicUrl(fileName)
      setBrandForm((prev) => ({ ...prev, logo_url: data.publicUrl }))
      addToast('Logo uploaded successfully')
    } catch (err) {
      console.error('Upload error:', err)
      addToast(
        `Failed to upload logo: ${err instanceof Error ? err.message : 'Unknown error'}`,
        'error'
      )
    } finally {
      setUploading(false)
    }
  }

  // Pipeline Stages
  const saveStages = async () => {
    setSavingStages(true)
    let hasError = false
    const { data: activeLeads } = await supabase.from('leads').select('status')
    const leads = (activeLeads || []) as Array<{ status: string }>

    for (const s of stageEdits) {
      const original = stages.find((orig) => orig.id === s.id)
      if (s._delete) {
        if (s._new) continue
        const targetName = original?.name || s.name
        if (leads.some((l) => l.status === targetName)) {
          addToast(`Cannot delete "${targetName}" - it has active leads`, 'error')
          continue
        }
        const { error } = await supabase.from('pipeline_stages').delete().eq('id', s.id)
        if (error) {
          console.error(error)
          hasError = true
        }
      } else if (s._new) {
        const stageType = getStageType(s)
        const prob = typeof s.probability === 'number' ? s.probability : stageType === 'won' ? 100 : stageType === 'lost' ? 0 : 25
        let { error } = await supabase
          .from('pipeline_stages')
          .insert([{ name: s.name.trim(), position: s.position, color: s.color, stage_type: stageType, probability: prob }])
        if (error?.message?.includes('schema cache')) {
          const retry = await supabase
            .from('pipeline_stages')
            .insert([{ name: s.name.trim(), position: s.position, color: s.color }])
          error = retry.error
        }
        if (error) {
          console.error(error)
          hasError = true
        }
      } else {
        const nextName = s.name.trim()
        const stageType = getStageType(s)
        const prob = typeof s.probability === 'number' ? s.probability : stageType === 'won' ? 100 : stageType === 'lost' ? 0 : 25
        let { error } = await supabase
          .from('pipeline_stages')
          .update({ name: nextName, position: s.position, color: s.color, stage_type: stageType, probability: prob })
          .eq('id', s.id)
        if (error?.message?.includes('schema cache')) {
          const retry = await supabase
            .from('pipeline_stages')
            .update({ name: nextName, position: s.position, color: s.color })
            .eq('id', s.id)
          error = retry.error
        }
        if (error) {
          console.error(error)
          hasError = true
        } else if (original && original.name !== nextName) {
          // Keep leads attached when a stage is renamed
          const { error: cascadeErr } = await supabase
            .from('leads')
            .update({ status: nextName })
            .eq('status', original.name)
          if (cascadeErr) {
            console.error(cascadeErr)
            hasError = true
          }
        }
      }
    }

    setSavingStages(false)
    if (hasError) addToast('Some stages failed to save', 'error')
    else addToast('Pipeline stages saved successfully')
    void loadData()
  }

  const resetStages = () => {
    setStageEdits(stages.map((s) => ({ ...s })))
    addToast('Changes discarded')
  }

  const addStageEdit = () => {
    setStageEdits((prev) => {
      const visibleCount = prev.filter((s) => !s._delete).length
      return [
        ...prev,
        {
          id: `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: 'New Stage',
          position: visibleCount,
          color: STAGE_COLORS[visibleCount % STAGE_COLORS.length],
          stage_type: 'open',
          probability: 25,
          _new: true,
        },
      ]
    })
  }

  const updateStageField = (id: string, patch: Partial<EditableStage>) => {
    setStageEdits((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }

  const moveStage = (id: string, dir: -1 | 1) => {
    setStageEdits((prev) => reorderVisibleStages(prev, id, dir))
  }

  const handleSaveFxRates = async () => {
    try {
      setSavingFx(true)
      const updates = [
        { key: 'USD_to_EGP', value: String(parseFloat(fxRates.USD_to_EGP) || DEFAULT_FX_RATES.USD_to_EGP) },
        { key: 'EUR_to_EGP', value: String(parseFloat(fxRates.EUR_to_EGP) || DEFAULT_FX_RATES.EUR_to_EGP) },
      ]
      const { error } = await supabase.from('settings').upsert(updates)
      if (error) throw error
      addToast('Exchange rates saved successfully')
    } catch (err) {
      console.error(err)
      addToast('Failed to save exchange rates', 'error')
    } finally {
      setSavingFx(false)
    }
  }

  const handleSavePaymentTerms = async () => {
    try {
      setSavingTerms(true)
      const { error } = await supabase
        .from('settings')
        .upsert([{ key: 'payment_terms', value: paymentTerms }])
      if (error) throw error
      addToast('Invoice payment terms saved successfully')
    } catch (err) {
      console.error(err)
      addToast('Failed to save payment terms', 'error')
    } finally {
      setSavingTerms(false)
    }
  }

  const handleSyncCatalog = async () => {
    try {
      setSyncingCatalog(true)
      const { data: sRates } = await supabase.from('settings').select('key, value')
      const rates = parseRatesFromSettings(sRates)

      const { data: prods, error: prodErr } = await supabase
        .from('products')
        .select('id, currency, original_base_price, name')
        .neq('currency', 'EGP')
      if (prodErr) throw prodErr

      const foreignProds = ((prods || []) as Product[]).filter(
        (p) => p.original_base_price !== null && p.original_base_price !== undefined
      )

      if (foreignProds.length === 0) {
        addToast('No foreign currency products found to sync')
        return
      }

      const results = await Promise.all(
        foreignProds.map((p) => {
          const newEgpPrice = convertToEGP(
            Number(p.original_base_price),
            p.currency || 'EGP',
            rates
          )
          return supabase.from('products').update({ base_price: newEgpPrice }).eq('id', p.id)
        })
      )

      const succeeded = results.filter((r) => !r.error).length
      const failed = results.length - succeeded
      if (failed > 0) {
        addToast(`Synced ${succeeded} products (${failed} failed)`, 'warning')
      } else {
        addToast(`Successfully synced ${succeeded} foreign catalog products!`)
      }
    } catch (err) {
      console.error(err)
      addToast(
        `Catalog sync failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
        'error'
      )
    } finally {
      setSyncingCatalog(false)
    }
  }

  const visibleStages = stageEdits.filter((s) => !s._delete)

  return (
    <div className="animate-fade-in" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div className="page-header">
        <div className="page-header-row">
          <div>
            <h1>Settings</h1>
            <p>Manage application preferences and core data</p>
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            gap: 20,
            marginTop: 24,
            borderBottom: '1px solid var(--border-primary)',
          }}
        >
          {(['Brands', 'Pipeline', 'Catalog', 'General', 'Users'] as const).map((tab) => {
            const key = tab.toLowerCase() as 'brands' | 'pipeline' | 'catalog' | 'general' | 'users'
            return (
              <button
                type="button"
                key={tab}
                onClick={() => setActiveTab(key)}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: '10px 4px',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  color: activeTab === key ? 'var(--primary-600)' : 'var(--text-tertiary)',
                  borderBottom:
                    activeTab === key ? '2px solid var(--primary-600)' : '2px solid transparent',
                  marginBottom: -1,
                  transition: 'all 0.2s',
                }}
              >
                {tab}
              </button>
            )
          })}
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 'var(--space-lg) 0' }}>
        {activeTab === 'brands' && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 20,
              }}
            >
              <h2 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Brand Manager</h2>
              <button type="button" className="btn btn-primary" onClick={openAddBrand}>
                <Plus size={16} /> Add Brand
              </button>
            </div>

            {loadingBrands ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-tertiary)' }}>
                Loading brands...
              </div>
            ) : brands.length === 0 ? (
              <div className="card" style={{ padding: 40, textAlign: 'center' }}>
                <Building2 size={32} style={{ color: 'var(--text-tertiary)', margin: '0 auto 16px' }} />
                <h3 style={{ fontSize: '1.1rem', marginBottom: 8 }}>No brands found</h3>
                <p style={{ color: 'var(--text-tertiary)', marginBottom: 16 }}>
                  Get started by adding your first manufacturer or brand.
                </p>
                <button type="button" className="btn btn-primary" onClick={openAddBrand}>
                  Add Brand
                </button>
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                  gap: 'var(--space-md)',
                }}
              >
                {brands.map((brand) => (
                  <div key={brand.id} className="card row-hover" style={{ display: 'flex', flexDirection: 'column' }}>
                    <div
                      style={{
                        padding: '20px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 16,
                        borderBottom: '1px solid var(--border-primary)',
                      }}
                    >
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 8,
                          border: '1px solid var(--border-secondary)',
                          background: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        {brand.logo_url ? (
                          <img
                            src={brand.logo_url}
                            alt={brand.name}
                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                          />
                        ) : (
                          <span style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-tertiary)' }}>
                            {brand.name.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '1rem',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {brand.name}
                        </div>
                        {brand.website && (
                          <a
                            href={
                              brand.website.startsWith('http')
                                ? brand.website
                                : `https://${brand.website}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              fontSize: '0.75rem',
                              color: 'var(--primary-600)',
                              textDecoration: 'none',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              marginTop: 4,
                            }}
                          >
                            <Globe size={11} /> {brand.website.replace(/^https?:\/\//, '')}
                          </a>
                        )}
                      </div>
                    </div>

                    <div
                      style={{
                        padding: '16px 20px',
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        fontSize: '0.8rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {brand.phone && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Phone size={14} style={{ color: 'var(--text-tertiary)' }} /> {brand.phone}
                        </div>
                      )}
                      {brand.email && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Mail size={14} style={{ color: 'var(--text-tertiary)' }} /> {brand.email}
                        </div>
                      )}
                      {brand.address && (
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                          <MapPin
                            size={14}
                            style={{ color: 'var(--text-tertiary)', marginTop: 2, flexShrink: 0 }}
                          />{' '}
                          <span>{brand.address}</span>
                        </div>
                      )}
                      {brand.notes && (
                        <div
                          style={{
                            marginTop: 8,
                            padding: 10,
                            background: 'var(--bg-secondary)',
                            borderRadius: 6,
                            fontSize: '0.75rem',
                            color: 'var(--text-tertiary)',
                            fontStyle: 'italic',
                          }}
                        >
                          &quot;{brand.notes}&quot;
                        </div>
                      )}
                    </div>

                    <div
                      style={{
                        padding: '12px 20px',
                        borderTop: '1px solid var(--border-primary)',
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: 8,
                        background: 'var(--bg-secondary)',
                        borderBottomLeftRadius: 'inherit',
                        borderBottomRightRadius: 'inherit',
                      }}
                    >
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => openEditBrand(brand)}
                        title="Edit"
                        aria-label={`Edit ${brand.name}`}
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon delete"
                        onClick={() => setDeletingBrand(brand)}
                        title="Delete"
                        aria-label={`Delete ${brand.name}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'pipeline' && (
          <div style={{ maxWidth: 640 }}>
            <div style={{ marginBottom: 20 }}>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Sales Pipeline Stages</h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                Configure the stages for your sales pipeline. Use arrows to reorder. Stages with
                active leads cannot be deleted.
              </p>
            </div>

            {loadingStages ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-tertiary)' }}>
                Loading stages...
              </div>
            ) : (
              <div className="card" style={{ padding: 'var(--space-md)' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {visibleStages.map((s, visibleIdx) => (
                    <div
                      key={s.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 12px',
                        background: 'var(--bg-secondary)',
                        borderRadius: 'var(--radius-md)',
                        borderLeft: `4px solid ${s.color}`,
                      }}
                    >
                      <GripVertical size={14} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
                      <input
                        type="color"
                        aria-label={`Stage color for ${s.name}`}
                        value={s.color}
                        onChange={(e) => updateStageField(s.id, { color: e.target.value })}
                        style={{
                          width: 24,
                          height: 24,
                          border: 'none',
                          padding: 0,
                          borderRadius: 4,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      />
                      <input
                        className="form-input"
                        aria-label={`Stage name ${s.name}`}
                        value={s.name}
                        onChange={(e) => updateStageField(s.id, { name: e.target.value })}
                        style={{ flex: 1, padding: '4px 8px', fontSize: '0.9rem' }}
                      />
                      <select
                        className="form-input"
                        aria-label={`Stage type for ${s.name}`}
                        value={getStageType(s)}
                        onChange={(e) => {
                          const nextType = e.target.value as StageType
                          updateStageField(s.id, {
                            stage_type: nextType,
                            probability:
                              nextType === 'won' ? 100 : nextType === 'lost' ? 0 : s.probability ?? 25,
                          })
                        }}
                        style={{ width: 105, padding: '4px 26px 4px 8px', fontSize: '0.8rem' }}
                      >
                        <option value="open">Open</option>
                        <option value="won">Won</option>
                        <option value="lost">Lost</option>
                      </select>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        aria-label={`Win probability % for ${s.name}`}
                        title="Win probability (%)"
                        className="form-input"
                        value={s.probability ?? (getStageType(s) === 'won' ? 100 : getStageType(s) === 'lost' ? 0 : 25)}
                        onChange={(e) =>
                          updateStageField(s.id, {
                            probability: Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0)),
                          })
                        }
                        style={{ width: 64, padding: '4px 6px', fontSize: '0.8rem', textAlign: 'center' }}
                      />
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => moveStage(s.id, -1)}
                        disabled={visibleIdx === 0}
                        aria-label={`Move ${s.name} up`}
                      >
                        <ChevronUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => moveStage(s.id, 1)}
                        disabled={visibleIdx === visibleStages.length - 1}
                        aria-label={`Move ${s.name} down`}
                      >
                        <ChevronDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon delete"
                        onClick={() => updateStageField(s.id, { _delete: true })}
                        aria-label={`Delete ${s.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="btn-ghost"
                  style={{ marginTop: 16, width: '100%', padding: '10px' }}
                  onClick={addStageEdit}
                >
                  <Plus size={15} /> Add Stage
                </button>

                <div
                  style={{
                    marginTop: 24,
                    paddingTop: 16,
                    borderTop: '1px solid var(--border-primary)',
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: 12,
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={resetStages}
                    disabled={savingStages}
                  >
                    Discard Changes
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={saveStages}
                    disabled={savingStages}
                  >
                    {savingStages ? 'Saving...' : 'Save Pipeline Config'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'catalog' && (
          <CatalogTaxonomyEditor
            key={JSON.stringify(catalogTaxonomy)}
            initialTaxonomy={catalogTaxonomy}
            onSaved={(next) => setCatalogTaxonomy(next)}
          />
        )}

        {activeTab === 'general' && (
          <div style={{ maxWidth: 640 }}>
            <div style={{ marginBottom: 20 }}>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 700 }}>General Settings & FX Shield</h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                Configure multi-currency settings, default Egyptian Pound (EGP) conversion
                multipliers, and shield active catalog profit margins.
              </p>
            </div>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <div>
                <h3
                  className="section-title"
                  style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, border: 'none', padding: 0 }}
                >
                  <Globe size={18} style={{ color: 'var(--primary-700)' }} /> Exchange Rates Configuration
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 16 }}>
                  Define the default exchange rate multiplier used to compute live EGP prices from
                  native USD or EUR catalog items.
                </p>
                <div className="form-row">
                  <div className="form-group">
                    <label>USD to EGP Rate *</label>
                    <input
                      className="form-input"
                      type="number"
                      step="0.01"
                      placeholder="47.50"
                      value={fxRates.USD_to_EGP}
                      onChange={(e) => setFxRates({ ...fxRates, USD_to_EGP: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>EUR to EGP Rate *</label>
                    <input
                      className="form-input"
                      type="number"
                      step="0.01"
                      placeholder="51.20"
                      value={fxRates.EUR_to_EGP}
                      onChange={(e) => setFxRates({ ...fxRates, EUR_to_EGP: e.target.value })}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSaveFxRates}
                    disabled={savingFx}
                  >
                    {savingFx ? 'Saving...' : 'Save Exchange Rates'}
                  </button>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border-primary)', paddingTop: 20 }}>
                <h3
                  className="section-title"
                  style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, border: 'none', padding: 0 }}
                >
                  <Building2 size={18} style={{ color: 'var(--primary-700)' }} /> Sync Catalog Prices
                  (FX Shield Pipeline)
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 16 }}>
                  Recalculate and update the EGP <code>base_price</code> of all products configured
                  with a native foreign base price (USD or EUR) inside the Catalog.
                </p>
                <div
                  style={{
                    background: 'var(--bg-primary)',
                    padding: 16,
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-primary)',
                    fontSize: '0.82rem',
                    color: 'var(--text-secondary)',
                    marginBottom: 16,
                  }}
                >
                  <strong>Important:</strong> Clicking sync performs a bulk recalculation inside the
                  database. It does not modify manually priced EGP products.
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSyncCatalog}
                    disabled={syncingCatalog}
                  >
                    {syncingCatalog ? 'Syncing Catalog...' : 'Sync Catalog Prices'}
                  </button>
                </div>
              </div>

              <div style={{ borderTop: '1px solid var(--border-primary)', paddingTop: 20 }}>
                <h3
                  className="section-title"
                  style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, border: 'none', padding: 0 }}
                >
                  <FileText size={18} style={{ color: 'var(--primary-700)' }} /> Default Invoice
                  Payment Terms &amp; Banking
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 16 }}>
                  Configure the legal payment terms, due window, and remittance bank wire details
                  printed at the bottom of generated PDF invoices.
                </p>
                <div className="form-group">
                  <textarea
                    className="form-input"
                    rows={3}
                    style={{ resize: 'vertical', fontFamily: 'inherit', width: '100%', lineHeight: 1.5 }}
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value)}
                    placeholder="e.g. Payment due within 30 days..."
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSavePaymentTerms}
                    disabled={savingTerms}
                  >
                    {savingTerms ? 'Saving...' : 'Save Payment Terms'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'users' && (
          <div className="card" style={{ maxWidth: 560, padding: 'var(--space-xl)', textAlign: 'center' }}>
            <Shield size={36} style={{ color: 'var(--primary-700)', marginBottom: 12 }} />
            <h3 style={{ marginBottom: 8 }}>Team &amp; Role Management</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.6 }}>
              User directory and role-based access controls will become active once Supabase
              Authentication &amp; Row Level Security policies are enabled.
            </p>
          </div>
        )}
      </div>

      <Modal
        isOpen={showBrandModal}
        onClose={() => setShowBrandModal(false)}
        title={editingBrand ? `Edit Brand: ${editingBrand.name}` : 'Add New Brand'}
      >
        <div className="modal-body">
          <div className="form-group">
            <label>Brand Name *</label>
            <input
              className="form-input"
              placeholder="e.g. Illumina"
              value={brandForm.name}
              onChange={(e) => setBrandForm({ ...brandForm, name: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Brand Logo</label>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
              {brandForm.logo_url ? (
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-secondary)',
                    background: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src={brandForm.logo_url}
                    alt="Logo preview"
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                </div>
              ) : (
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 'var(--radius-md)',
                    border: '1px dashed var(--border-secondary)',
                    background: 'var(--bg-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--text-tertiary)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    textAlign: 'center',
                    lineHeight: 1.2,
                    flexShrink: 0,
                  }}
                >
                  No Logo
                </div>
              )}
              <div style={{ flex: 1, position: 'relative' }}>
                <input
                  type="file"
                  accept="image/*"
                  aria-label="Upload brand logo"
                  style={{
                    opacity: 0,
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    cursor: 'pointer',
                    zIndex: 2,
                  }}
                  onChange={handleImageUpload}
                  disabled={uploading}
                />
                <div
                  style={{
                    padding: '12px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    border: uploading
                      ? '1px dashed var(--primary-400)'
                      : '1px dashed var(--border-secondary)',
                    borderRadius: 'var(--radius-md)',
                    background: uploading ? 'var(--primary-50)' : 'var(--bg-secondary)',
                    color: uploading ? 'var(--primary-600)' : 'var(--text-secondary)',
                    transition: 'all 0.2s',
                  }}
                >
                  <UploadCloud size={20} />
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {uploading ? 'Uploading logo...' : 'Click or drop image to upload'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
                      JPG, PNG, SVG up to 2MB
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Website</label>
              <input
                className="form-input"
                placeholder="www.example.com"
                value={brandForm.website}
                onChange={(e) => setBrandForm({ ...brandForm, website: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Phone</label>
              <input
                className="form-input"
                placeholder="+1..."
                value={brandForm.phone}
                onChange={(e) => setBrandForm({ ...brandForm, phone: e.target.value })}
              />
            </div>
          </div>
          <div className="form-group">
            <label>Email Support / Sales</label>
            <input
              className="form-input"
              type="email"
              placeholder="support@brand.com"
              value={brandForm.email}
              onChange={(e) => setBrandForm({ ...brandForm, email: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Address / HQ</label>
            <textarea
              className="form-input"
              rows={2}
              value={brandForm.address}
              onChange={(e) => setBrandForm({ ...brandForm, address: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Internal Notes</label>
            <textarea
              className="form-input"
              rows={2}
              placeholder="Account numbers, special instructions..."
              value={brandForm.notes}
              onChange={(e) => setBrandForm({ ...brandForm, notes: e.target.value })}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowBrandModal(false)}
            disabled={savingBrand}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleBrandSubmit}
            disabled={savingBrand}
          >
            {savingBrand ? 'Saving...' : editingBrand ? 'Save Changes' : 'Create Brand'}
          </button>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={!!deletingBrand}
        title="Delete Brand"
        message={
          <>
            Are you sure you want to delete <strong>{deletingBrand?.name}</strong>?
          </>
        }
        confirmLabel="Delete Brand"
        loading={deletingBrandBusy}
        onConfirm={confirmDeleteBrand}
        onCancel={() => setDeletingBrand(null)}
      />
    </div>
  )
}
