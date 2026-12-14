import { useCallback, useEffect, useState } from 'react'
import { Building2, Users, MapPin, Plus, Search, RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import Modal from '../components/Modal'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import { useDebounce } from '../hooks/useDebounce'
import { ORG_TYPES } from '../lib/taxonomy'
import type { Client } from '../types/models'

const ORG_TYPE_FILTERS = ['All', ...ORG_TYPES]

export default function Organizations() {
  const navigate = useNavigate()
  const { addToast } = useToast()

  const [orgs, setOrgs] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebounce(search, 250)
  const [typeFilter, setTypeFilter] = useState('All')

  const [showOrgModal, setShowOrgModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [orgForm, setOrgForm] = useState({ name: '', type: 'Private Laboratory', address: '' })

  const fetchOrgs = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    let query = supabase
      .from('clients')
      .select('*, contacts(count)')
      .order('created_at', { ascending: false })
    if (typeFilter !== 'All') query = query.eq('type', typeFilter)
    if (debouncedSearch.trim()) query = query.ilike('name', `%${debouncedSearch.trim()}%`)

    const { data, error: fetchErr } = await query
    if (fetchErr) {
      console.error(fetchErr)
      setError(fetchErr.message)
    } else {
      setOrgs((data || []) as Client[])
      setError(null)
    }
    setLoading(false)
  }, [typeFilter, debouncedSearch])

  useEffect(() => {
    void Promise.resolve().then(() => fetchOrgs(false))
  }, [fetchOrgs])

  const openAddOrg = () => {
    setOrgForm({ name: '', type: 'Private Laboratory', address: '' })
    setShowOrgModal(true)
  }

  const handleOrgSubmit = async () => {
    if (!orgForm.name.trim()) {
      addToast('Organization name is required', 'error')
      return
    }
    setSubmitting(true)
    const { error: insErr } = await supabase.from('clients').insert([
      {
        name: orgForm.name.trim(),
        type: orgForm.type,
        address: orgForm.address.trim() || null,
      },
    ])
    setSubmitting(false)

    if (!insErr) {
      addToast('Organization added')
      setShowOrgModal(false)
      void fetchOrgs()
    } else {
      console.error(insErr)
      addToast('Failed to add organization', 'error')
    }
  }

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div className="page-header-row">
          <div>
            <h1>Organizations</h1>
            <p>Manage your CRM: Hospitals, Labs, and Clinics</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={openAddOrg}>
            <Plus size={16} /> Add Organization
          </button>
        </div>
      </div>

      {error && (
        <div className="error-banner">
          <span>Failed to load organizations: {error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void fetchOrgs(true)}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          gap: 'var(--space-md)',
          marginBottom: 'var(--space-lg)',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <div className="table-search">
          <Search size={16} />
          <input
            placeholder="Search organizations..."
            aria-label="Search organizations"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="filters-row">
          {ORG_TYPE_FILTERS.map((t) => (
            <button
              type="button"
              key={t}
              className={`filter-chip ${typeFilter === t ? 'active' : ''}`}
              onClick={() => setTypeFilter(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
          gap: 'var(--space-md)',
        }}
      >
        {loading ? (
          <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
            <p>Loading organizations...</p>
          </div>
        ) : orgs.length === 0 ? (
          <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
            <Building2 size={48} />
            <h3>No organizations found</h3>
            <p>Add your first organization to get started</p>
          </div>
        ) : (
          orgs.map((org) => {
            const contactCount = org.contacts?.[0]?.count || 0
            return (
              <div
                className="card row-hover"
                key={org.id}
                onClick={() => navigate(`/organizations/${org.id}`)}
                style={{
                  padding: 'var(--space-xl)',
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  border: '1px solid transparent',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--primary-300)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'transparent'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: 12,
                  }}
                >
                  <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {org.name}
                  </h3>
                  <span className="badge badge-info">{org.type}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 'var(--space-md)',
                    color: 'var(--text-secondary)',
                    fontSize: '0.85rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Users size={14} style={{ color: 'var(--text-tertiary)' }} /> {contactCount} Contacts
                  </div>
                  {org.address && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        maxWidth: 180,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <MapPin size={14} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />{' '}
                      {org.address}
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      <Modal isOpen={showOrgModal} onClose={() => setShowOrgModal(false)} title="Add Organization">
        <div className="modal-body">
          <div className="form-group">
            <label>Organization Name *</label>
            <input
              className="form-input"
              placeholder="e.g. Cairo Diagnostic Lab"
              value={orgForm.name}
              onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Type</label>
            <select
              className="form-input"
              value={orgForm.type}
              onChange={(e) => setOrgForm({ ...orgForm, type: e.target.value })}
            >
              {ORG_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Physical Address</label>
            <textarea
              className="form-input"
              placeholder="Full address"
              value={orgForm.address}
              onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowOrgModal(false)}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleOrgSubmit}
            disabled={submitting}
          >
            {submitting ? 'Adding...' : 'Add Organization'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
