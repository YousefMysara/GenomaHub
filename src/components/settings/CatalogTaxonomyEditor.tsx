import { useState } from 'react'
import { Check, Edit2, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../contexts/useToast'
import {
  BEHAVIOR_OPTIONS,
  cloneTaxonomy,
  DEFAULT_TAXONOMY,
  getAllTaxonomyTypes,
  saveCatalogTaxonomy,
  type CatalogTaxonomy,
  type ItemBehavior,
} from '../../lib/taxonomy'

interface CatalogTaxonomyEditorProps {
  initialTaxonomy: CatalogTaxonomy
  onSaved: (nextTaxonomy: CatalogTaxonomy) => void
}

export default function CatalogTaxonomyEditor({
  initialTaxonomy,
  onSaved,
}: CatalogTaxonomyEditorProps) {
  const { addToast } = useToast()
  const [taxonomy, setTaxonomy] = useState<CatalogTaxonomy>(() => cloneTaxonomy(initialTaxonomy))
  const categories = Object.keys(taxonomy)
  const [selectedCategory, setSelectedCategory] = useState<string>(() => categories[0] || '')

  const [newCategoryName, setNewCategoryName] = useState('')
  const [newTypeName, setNewTypeName] = useState('')
  const [newTypeBehavior, setNewTypeBehavior] = useState<ItemBehavior>('standard')

  const [renamingCategory, setRenamingCategory] = useState(false)
  const [renameDraft, setRenameDraft] = useState('')
  const [categoryRenames, setCategoryRenames] = useState<Array<{ from: string; to: string }>>([])

  const [saving, setSaving] = useState(false)

  const activeCategory = categories.includes(selectedCategory)
    ? selectedCategory
    : categories[0] || ''
  const activeTypes = activeCategory ? taxonomy[activeCategory] || [] : []

  const handleAddCategory = () => {
    const trimmed = newCategoryName.trim()
    if (!trimmed) return
    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      addToast(`Category "${trimmed}" already exists`, 'warning')
      return
    }
    setTaxonomy((prev) => ({ ...prev, [trimmed]: [] }))
    setSelectedCategory(trimmed)
    setNewCategoryName('')
  }

  const handleConfirmRename = () => {
    const nextName = renameDraft.trim()
    if (!nextName || !activeCategory) {
      setRenamingCategory(false)
      return
    }
    if (nextName === activeCategory) {
      setRenamingCategory(false)
      return
    }
    if (categories.some((c) => c.toLowerCase() === nextName.toLowerCase())) {
      addToast(`Category "${nextName}" already exists`, 'warning')
      return
    }

    setTaxonomy((prev) => {
      const next: CatalogTaxonomy = {}
      for (const [key, val] of Object.entries(prev)) {
        next[key === activeCategory ? nextName : key] = val
      }
      return next
    })
    setCategoryRenames((prev) => [...prev, { from: activeCategory, to: nextName }])
    setSelectedCategory(nextName)
    setRenamingCategory(false)
  }

  const handleRemoveCategory = (category: string) => {
    if (categories.length <= 1) {
      addToast('At least one category is required', 'warning')
      return
    }
    const remaining = categories.filter((c) => c !== category)
    setTaxonomy((prev) => {
      const next = { ...prev }
      delete next[category]
      return next
    })
    if (activeCategory === category) {
      setSelectedCategory(remaining[0] || '')
    }
  }

  const handleAddType = () => {
    const trimmed = newTypeName.trim()
    if (!trimmed || !activeCategory) return
    if (activeTypes.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())) {
      addToast(`"${trimmed}" already exists in ${activeCategory}`, 'warning')
      return
    }
    setTaxonomy((prev) => ({
      ...prev,
      [activeCategory]: [...(prev[activeCategory] || []), { name: trimmed, behavior: newTypeBehavior }],
    }))
    setNewTypeName('')
    setNewTypeBehavior('standard')
  }

  const handleChangeTypeBehavior = (typeName: string, behavior: ItemBehavior) => {
    if (!activeCategory) return
    setTaxonomy((prev) => ({
      ...prev,
      [activeCategory]: (prev[activeCategory] || []).map((t) =>
        t.name === typeName ? { ...t, behavior } : t
      ),
    }))
  }

  const handleRemoveType = (typeName: string) => {
    if (!activeCategory) return
    setTaxonomy((prev) => ({
      ...prev,
      [activeCategory]: (prev[activeCategory] || []).filter((t) => t.name !== typeName),
    }))
  }

  const handleSave = async () => {
    const emptyCategories = Object.entries(taxonomy)
      .filter(([, types]) => types.length === 0)
      .map(([cat]) => cat)
    if (emptyCategories.length > 0) {
      setSelectedCategory(emptyCategories[0])
      addToast(`Add at least one item type to: ${emptyCategories.join(', ')}`, 'warning')
      return
    }

    setSaving(true)
    try {
      // Check deleted categories (excluding ones that were renamed)
      const renamedFromSet = new Set(categoryRenames.map((r) => r.from))
      const currentCats = new Set(Object.keys(taxonomy))
      const deletedCats = Object.keys(initialTaxonomy).filter(
        (c) => !currentCats.has(c) && !renamedFromSet.has(c)
      )

      for (const cat of deletedCats) {
        const { count } = await supabase
          .from('products')
          .select('id', { count: 'exact', head: true })
          .eq('category', cat)
        if ((count || 0) > 0) {
          addToast(
            `Cannot remove category "${cat}" — ${count} product(s) still use it`,
            'error'
          )
          setSaving(false)
          return
        }
      }

      // Check deleted item types
      const initialTypes = getAllTaxonomyTypes(initialTaxonomy)
      const nextTypes = new Set(getAllTaxonomyTypes(taxonomy))
      const deletedTypes = initialTypes.filter((t) => !nextTypes.has(t))

      for (const itemType of deletedTypes) {
        const { count } = await supabase
          .from('products')
          .select('id', { count: 'exact', head: true })
          .eq('item_type', itemType)
        if ((count || 0) > 0) {
          addToast(
            `Cannot remove item type "${itemType}" — ${count} product(s) still use it`,
            'error'
          )
          setSaving(false)
          return
        }
      }

      // Cascade category renames to existing products
      for (const rename of categoryRenames) {
        const { error: renErr } = await supabase
          .from('products')
          .update({ category: rename.to })
          .eq('category', rename.from)
        if (renErr) throw renErr
      }

      await saveCatalogTaxonomy(taxonomy)
      setCategoryRenames([])
      onSaved(cloneTaxonomy(taxonomy))
      addToast('Catalog categories & item types saved!')
    } catch (err) {
      console.error(err)
      addToast('Failed to save catalog taxonomy', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ maxWidth: 820 }}>
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Catalog Categories &amp; Item Types</h2>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
          Select a category on the left to manage its item types and behavior presets on the right.
        </p>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="taxonomy-split">
          {/* Left: Categories */}
          <div className="taxonomy-sidebar">
            <div
              style={{
                fontSize: '0.7rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-tertiary)',
                padding: '4px 6px',
              }}
            >
              Categories ({categories.length})
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1 }}>
              {categories.map((cat) => {
                const count = (taxonomy[cat] || []).length
                const isSelected = cat === activeCategory
                return (
                  <button
                    type="button"
                    key={cat}
                    className={`taxonomy-cat-btn ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedCategory(cat)
                      setRenamingCategory(false)
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {cat}
                    </span>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        color: isSelected ? 'var(--primary-700)' : 'var(--text-tertiary)',
                        background: isSelected ? 'var(--primary-50)' : 'var(--bg-tertiary)',
                        padding: '1px 7px',
                        borderRadius: 'var(--radius-full)',
                        flexShrink: 0,
                      }}
                    >
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>

            <div
              style={{
                display: 'flex',
                gap: 6,
                paddingTop: 8,
                borderTop: '1px solid var(--border-primary)',
              }}
            >
              <input
                className="form-input"
                style={{ flex: 1, padding: '6px 9px', fontSize: '0.82rem' }}
                placeholder="New category..."
                aria-label="New category name"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddCategory()
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ padding: '6px 10px' }}
                onClick={handleAddCategory}
                aria-label="Add category"
                title="Add category"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          {/* Right: Item Types for Active Category */}
          <div className="taxonomy-main">
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  paddingBottom: 12,
                  marginBottom: 16,
                  borderBottom: '1px solid var(--border-primary)',
                  flexWrap: 'wrap',
                }}
              >
                {renamingCategory ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
                    <input
                      className="form-input"
                      style={{ padding: '5px 10px', fontSize: '0.92rem', maxWidth: 260 }}
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmRename()
                        if (e.key === 'Escape') setRenamingCategory(false)
                      }}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleConfirmRename}
                      aria-label="Save category rename"
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setRenamingCategory(false)}
                      aria-label="Cancel category rename"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {activeCategory}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-tertiary)', marginTop: 2 }}>
                        {activeTypes.length} {activeTypes.length === 1 ? 'item type' : 'item types'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => {
                        setRenameDraft(activeCategory)
                        setRenamingCategory(true)
                      }}
                      title="Rename category"
                      aria-label={`Rename ${activeCategory}`}
                    >
                      <Edit2 size={14} />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => handleRemoveCategory(activeCategory)}
                  disabled={categories.length <= 1}
                >
                  <Trash2 size={13} /> Delete Category
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {activeTypes.length === 0 ? (
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', padding: '12px 0' }}>
                    No item types in this category yet. Add one below.
                  </div>
                ) : (
                  activeTypes.map((t) => (
                    <div
                      key={t.name}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-primary)',
                        border: '1px solid var(--border-primary)',
                      }}
                    >
                      <span style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                        {t.name}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <select
                          className="form-input"
                          aria-label={`Behavior preset for ${t.name}`}
                          value={t.behavior}
                          onChange={(e) =>
                            handleChangeTypeBehavior(t.name, e.target.value as ItemBehavior)
                          }
                          style={{
                            width: 'auto',
                            padding: '4px 28px 4px 10px',
                            fontSize: '0.78rem',
                          }}
                        >
                          {BEHAVIOR_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveType(t.name)}
                          aria-label={`Remove ${t.name}`}
                          className="btn-icon delete"
                          style={{ padding: 4 }}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                gap: 8,
                paddingTop: 12,
                borderTop: '1px solid var(--border-primary)',
                flexWrap: 'wrap',
              }}
            >
              <input
                className="form-input"
                style={{ flex: '1 1 160px', padding: '7px 12px', fontSize: '0.86rem' }}
                placeholder={`New item type in ${activeCategory}...`}
                aria-label="New item type name"
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddType()
                }}
              />
              <select
                className="form-input"
                aria-label="Behavior preset for new item type"
                value={newTypeBehavior}
                onChange={(e) => setNewTypeBehavior(e.target.value as ItemBehavior)}
                style={{ width: 'auto', padding: '7px 30px 7px 10px', fontSize: '0.82rem' }}
              >
                {BEHAVIOR_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-secondary" onClick={handleAddType}>
                <Plus size={15} /> Add Type
              </button>
            </div>
          </div>
        </div>

        {/* Unified Card Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid var(--border-primary)',
            background: 'var(--bg-primary)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              const defaults = cloneTaxonomy(DEFAULT_TAXONOMY)
              setTaxonomy(defaults)
              setCategoryRenames([])
              setSelectedCategory(Object.keys(defaults)[0] || '')
              addToast('Loaded defaults (click Save Changes to apply)')
            }}
            disabled={saving}
          >
            <RotateCcw size={14} /> Reset to Defaults
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setTaxonomy(cloneTaxonomy(initialTaxonomy))
                setCategoryRenames([])
                addToast('Changes discarded')
              }}
              disabled={saving}
            >
              Discard
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
