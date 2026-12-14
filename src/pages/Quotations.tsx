import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FileText,
  Plus,
  Eye,
  Trash2,
  Download,
  Send,
  CheckCircle,
  XCircle,
  Edit2,
  RefreshCw,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import Modal from '../components/Modal'
import ConfirmModal from '../components/ConfirmModal'
import SearchInput from '../components/SearchInput'
import { TableSkeletonRows } from '../components/Skeleton'
import QuoteDetailsModal from '../components/QuoteDetailsModal'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import { generateQuotePDF } from '../lib/generateQuotePDF'
import { fetchEnrichedQuote } from '../services/enrichment'
import { DEFAULT_QUOTE_TERMS } from '../lib/taxonomy'
import { calculateLineTotal, calculateQuoteTotals } from '../lib/fx'
import { formatDateLabel, generateQuoteNumber } from '../lib/formatters'
import { linkQuoteToLead } from '../services/pipelineService'
import type { Contact, Lead, Product, Quotation, QuoteLineItem } from '../types/models'

type ContactOption = Pick<Contact, 'id' | 'first_name' | 'last_name' | 'client_id'> & {
  clients?: { name?: string } | Array<{ name?: string }> | null
}

function getContactOrgName(c: ContactOption): string {
  if (!c.clients) return ''
  return Array.isArray(c.clients) ? c.clients[0]?.name || '' : c.clients.name || ''
}

const STATUS_OPTIONS = ['All', 'Draft', 'Sent', 'Accepted', 'Rejected']

interface BuilderForm {
  contact_id: string
  validity_days: number
  terms_conditions: string
  notes: string
  discount_percent: number
}

const INITIAL_BUILDER_FORM: BuilderForm = {
  contact_id: '',
  validity_days: 30,
  terms_conditions: DEFAULT_QUOTE_TERMS,
  notes: '',
  discount_percent: 0,
}

export default function Quotations() {
  const { addToast } = useToast()
  const location = useLocation()
  const navigate = useNavigate()

  const [quotes, setQuotes] = useState<Quotation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  const [showBuilder, setShowBuilder] = useState(false)
  const [showDetails, setShowDetails] = useState<Quotation | null>(null)
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null)
  const [linkedLeadId, setLinkedLeadId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [deletingQuote, setDeletingQuote] = useState<Quotation | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [contacts, setContacts] = useState<ContactOption[]>([])
  const [products, setProducts] = useState<Product[]>([])

  const [builderForm, setBuilderForm] = useState<BuilderForm>(INITIAL_BUILDER_FORM)
  const [lineItems, setLineItems] = useState<QuoteLineItem[]>([])
  const [productSearch, setProductSearch] = useState('')
  const [showProductDropdown, setShowProductDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const fetchQuotes = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    let query = supabase
      .from('quotations')
      .select('*, clients(name), contacts(first_name, last_name)')
    if (statusFilter !== 'All') query = query.eq('status', statusFilter)

    const { data, error: fetchErr } = await query
    if (fetchErr) {
      console.error('Fetch Quotes Error:', fetchErr)
      setError(fetchErr.message)
      setLoading(false)
      return
    }

    const result: Quotation[] = ((data || []) as Quotation[]).map((q) => ({
      ...q,
      client_name: q.clients?.name,
      contact_name: q.contacts ? `${q.contacts.first_name} ${q.contacts.last_name}` : '',
    }))

    result.sort(
      (a, b) =>
        new Date(b.created_at || b.date_created || 0).getTime() -
        new Date(a.created_at || a.date_created || 0).getTime()
    )
    setQuotes(result)
    setError(null)
    setLoading(false)
  }, [statusFilter])

  useEffect(() => {
    void Promise.resolve().then(() => fetchQuotes(false))
  }, [fetchQuotes])

  useEffect(() => {
    void Promise.all([
      supabase
        .from('contacts')
        .select('id, first_name, last_name, client_id, clients(name)')
        .order('first_name'),
      supabase
        .from('products')
        .select('id, name, item_code, base_price, currency, original_base_price, item_type')
        .order('name'),
    ]).then(([cRes, pRes]) => {
      if (cRes.data) setContacts(cRes.data as unknown as ContactOption[])
      if (pRes.data) setProducts(pRes.data as Product[])
    })
  }, [])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowProductDropdown(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const viewDetails = useCallback(
    async (id: string) => {
      const mapped = await fetchEnrichedQuote(id)
      if (mapped) setShowDetails(mapped)
      else addToast('Failed to load quotation details', 'error')
    },
    [addToast]
  )

  useEffect(() => {
    const state = location.state as { openQuote?: Quotation; fromLead?: Lead } | null
    if (state?.openQuote) {
      const targetQuote = state.openQuote
      void Promise.resolve().then(() => {
        if (targetQuote.lineItems) {
          setShowDetails(targetQuote)
        } else {
          void viewDetails(targetQuote.id)
        }
        navigate(location.pathname, { replace: true, state: {} })
      })
    } else if (state?.fromLead) {
      const lead = state.fromLead
      void Promise.resolve().then(() => {
        setEditingQuoteId(null)
        setLinkedLeadId(lead.id)
        setBuilderForm({
          ...INITIAL_BUILDER_FORM,
          contact_id: lead.contact_id || '',
          notes: `Deal: ${lead.title}`,
        })
        setLineItems([])
        setShowBuilder(true)
        navigate(location.pathname, { replace: true, state: {} })
      })
    }
  }, [location.state, location.pathname, navigate, viewDetails])

  const filteredQuotes = useMemo(() => {
    if (!search.trim()) return quotes
    const s = search.trim().toLowerCase()
    return quotes.filter(
      (q) =>
        q.quote_number.toLowerCase().includes(s) ||
        q.client_name?.toLowerCase().includes(s) ||
        q.contact_name?.toLowerCase().includes(s)
    )
  }, [quotes, search])

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.item_code.toLowerCase().includes(productSearch.toLowerCase())
  )

  const addLineItem = (product: Product) => {
    if (lineItems.find((li) => li.product_id === product.id)) {
      setLineItems((prev) =>
        prev.map((li) => (li.product_id === product.id ? { ...li, quantity: li.quantity + 1 } : li))
      )
    } else {
      setLineItems((prev) => [
        ...prev,
        {
          product_id: product.id,
          product_name: product.name,
          item_code: product.item_code,
          quantity: 1,
          quoted_price: product.base_price,
          discount_percent: 0,
        },
      ])
    }
    setProductSearch('')
    setShowProductDropdown(false)
  }

  const updateLineItem = (
    index: number,
    field: 'quantity' | 'quoted_price' | 'discount_percent',
    value: number
  ) => {
    setLineItems((prev) => prev.map((li, i) => (i === index ? { ...li, [field]: value } : li)))
  }

  const removeLineItem = (index: number) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index))
  }

  const { subtotal, discountAmount, total } = calculateQuoteTotals(
    lineItems,
    builderForm.discount_percent
  )

  const openEditQuote = async (quote: Quotation) => {
    setEditingQuoteId(quote.id)
    setBuilderForm({
      contact_id: quote.contact_id || '',
      validity_days: quote.validity_days || 30,
      terms_conditions: quote.terms_conditions || DEFAULT_QUOTE_TERMS,
      notes: quote.notes || '',
      discount_percent: quote.discount_percent || 0,
    })

    try {
      const { data: lines, error: linesErr } = await supabase
        .from('quote_line_items')
        .select('*, products(name, item_code, base_price)')
        .eq('quote_id', quote.id)
      if (linesErr) throw linesErr

      setLineItems(
        ((lines || []) as QuoteLineItem[]).map((li) => ({
          product_id: li.product_id,
          product_name: li.products?.name || 'Unknown Product',
          item_code: li.products?.item_code || '',
          quantity: li.quantity,
          quoted_price: li.quoted_price,
          discount_percent: li.discount_percent || 0,
        }))
      )
      setShowBuilder(true)
    } catch (err) {
      console.error('Error fetching quote lines for editing:', err)
      addToast('Failed to load quote details', 'error')
    }
  }

  const resetBuilder = () => {
    setShowBuilder(false)
    setEditingQuoteId(null)
    setLinkedLeadId(null)
    setLineItems([])
    setBuilderForm(INITIAL_BUILDER_FORM)
  }

  const handleCreateQuote = async () => {
    if (!builderForm.contact_id) {
      addToast('Please select a contact person', 'warning')
      return
    }
    if (lineItems.length === 0) {
      addToast('Please add at least one product', 'warning')
      return
    }

    const selectedContact = contacts.find((c) => c.id === builderForm.contact_id)
    if (!selectedContact) {
      addToast('Invalid contact selected', 'error')
      return
    }

    setSubmitting(true)
    try {
      let targetQuoteId = editingQuoteId
      let createdQuoteNumber = ''

      if (editingQuoteId) {
        const { error: updErr } = await supabase
          .from('quotations')
          .update({
            client_id: selectedContact.client_id,
            contact_id: selectedContact.id,
            subtotal,
            discount_percent: builderForm.discount_percent || 0,
            total,
            validity_days: builderForm.validity_days,
            terms_conditions: builderForm.terms_conditions,
            notes: builderForm.notes,
          })
          .eq('id', editingQuoteId)
        if (updErr) throw updErr

        const { error: delErr } = await supabase
          .from('quote_line_items')
          .delete()
          .eq('quote_id', editingQuoteId)
        if (delErr) throw delErr
      } else {
        const quoteNumber = generateQuoteNumber()
        createdQuoteNumber = quoteNumber
        const { data: created, error: insErr } = await supabase
          .from('quotations')
          .insert([
            {
              quote_number: quoteNumber,
              client_id: selectedContact.client_id,
              contact_id: selectedContact.id,
              status: 'Draft',
              subtotal,
              discount_percent: builderForm.discount_percent || 0,
              total,
              validity_days: builderForm.validity_days,
              terms_conditions: builderForm.terms_conditions,
              notes: builderForm.notes,
            },
          ])
          .select('id')
          .single()
        if (insErr || !created) throw insErr || new Error('Failed to create quotation')
        targetQuoteId = created.id
      }

      const lineItemsData = lineItems.map((li) => ({
        quote_id: targetQuoteId,
        product_id: li.product_id,
        quantity: li.quantity,
        quoted_price: li.quoted_price,
        discount_percent: li.discount_percent || 0,
        line_total: calculateLineTotal(li.quantity, li.quoted_price, li.discount_percent || 0),
      }))

      const { error: lineError } = await supabase.from('quote_line_items').insert(lineItemsData)
      if (lineError) throw lineError

      if (!editingQuoteId && linkedLeadId && targetQuoteId) {
        await linkQuoteToLead(linkedLeadId, targetQuoteId, createdQuoteNumber)
      }

      addToast(
        editingQuoteId ? 'Quotation updated successfully!' : 'Quotation created successfully!'
      )
      resetBuilder()
      void fetchQuotes()
    } catch (err) {
      console.error(err)
      addToast(editingQuoteId ? 'Failed to update quotation' : 'Failed to create quotation', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const updateStatus = async (id: string, status: string) => {
    const { error: updErr } = await supabase.from('quotations').update({ status }).eq('id', id)
    if (!updErr) {
      addToast(`Status updated to ${status}`)
      void fetchQuotes()
      if (showDetails?.id === id) void viewDetails(id)
    } else {
      addToast('Failed to update status', 'error')
    }
  }

  const confirmDeleteQuote = async () => {
    if (!deletingQuote) return
    setDeleting(true)
    const { error: delErr } = await supabase.from('quotations').delete().eq('id', deletingQuote.id)
    setDeleting(false)
    if (!delErr) {
      addToast('Quotation deleted')
      setDeletingQuote(null)
      void fetchQuotes()
    } else {
      addToast('Failed to delete quotation', 'error')
    }
  }

  const downloadPDF = async (quote: Quotation) => {
    try {
      const fullQuote = quote.lineItems ? quote : await fetchEnrichedQuote(quote.id)
      if (!fullQuote) {
        addToast('Failed to load quotation for PDF', 'error')
        return
      }
      await generateQuotePDF(fullQuote)
      addToast('PDF downloaded!')
    } catch (err) {
      console.error('PDF error:', err)
      addToast('Failed to generate PDF', 'error')
    }
  }

  const getStatusClass = (status: string) =>
    ({
      Draft: 'badge-draft',
      Sent: 'badge-info',
      Accepted: 'badge-success',
      Rejected: 'badge-danger',
    })[status] || 'badge-draft'

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div className="page-header-row">
          <div>
            <h1>Quotations</h1>
            <p>Create and manage client quotations</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setShowBuilder(true)}>
            <Plus size={16} /> New Quotation
          </button>
        </div>
      </div>

      {error && (
        <div className="error-banner">
          <span>Failed to load quotations: {error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void fetchQuotes(true)}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      <div className="filter-toolbar">
        <SearchInput
          placeholder="Search quotations..."
          ariaLabel="Search quotations"
          value={search}
          onChange={setSearch}
        />
        <div className="filters-row">
          {STATUS_OPTIONS.map((s) => (
            <button
              type="button"
              key={s}
              className={`filter-chip ${statusFilter === s ? 'active' : ''}`}
              onClick={() => setStatusFilter(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Quote #</th>
              <th>Contact</th>
              <th>Organization</th>
              <th>Status</th>
              <th>Subtotal</th>
              <th>Discount</th>
              <th>Total</th>
              <th>Validity</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeletonRows rows={6} cols={10} />
            ) : filteredQuotes.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  style={{ textAlign: 'center', padding: 'var(--space-2xl)', color: 'var(--text-tertiary)' }}
                >
                  No quotations found
                </td>
              </tr>
            ) : (
              filteredQuotes.map((q) => (
                <tr key={q.id}>
                  <td style={{ color: 'var(--primary-700)', fontWeight: 700 }}>{q.quote_number}</td>
                  <td style={{ fontWeight: 500 }}>{q.contact_name || '—'}</td>
                  <td style={{ color: 'var(--text-primary)' }}>{q.client_name || '—'}</td>
                  <td>
                    <span className={`badge ${getStatusClass(q.status)}`}>{q.status}</span>
                  </td>
                  <td>EGP {q.subtotal?.toLocaleString()}</td>
                  <td>{q.discount_percent > 0 ? `${q.discount_percent}%` : '—'}</td>
                  <td style={{ fontWeight: 700, color: 'var(--primary-700)' }}>
                    EGP {q.total?.toLocaleString()}
                  </td>
                  <td>{q.validity_days} days</td>
                  <td>{formatDateLabel(q.created_at || q.date_created)}</td>
                  <td>
                    <div className="actions-cell">
                      <button
                        type="button"
                        onClick={() => void viewDetails(q.id)}
                        title="View"
                        aria-label={`View ${q.quote_number}`}
                      >
                        <Eye size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadPDF(q)}
                        title="Download PDF"
                        aria-label={`Download ${q.quote_number}`}
                      >
                        <Download size={15} />
                      </button>
                      {q.status === 'Draft' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void openEditQuote(q)}
                            title="Edit Draft"
                            aria-label={`Edit ${q.quote_number}`}
                          >
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void updateStatus(q.id, 'Sent')}
                            title="Mark as Sent"
                            aria-label={`Send ${q.quote_number}`}
                          >
                            <Send size={15} />
                          </button>
                        </>
                      )}
                      {q.status === 'Sent' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void updateStatus(q.id, 'Accepted')}
                            title="Accept"
                            aria-label={`Accept ${q.quote_number}`}
                            style={{ color: 'var(--status-success)' }}
                          >
                            <CheckCircle size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void updateStatus(q.id, 'Rejected')}
                            title="Reject"
                            aria-label={`Reject ${q.quote_number}`}
                            style={{ color: 'var(--status-danger)' }}
                          >
                            <XCircle size={15} />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="delete"
                        onClick={() => setDeletingQuote(q)}
                        title="Delete"
                        aria-label={`Delete ${q.quote_number}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Quote Builder Modal */}
      <Modal
        isOpen={showBuilder}
        onClose={resetBuilder}
        title={editingQuoteId ? 'Edit Draft Quotation' : 'Build New Quotation'}
        wide
      >
        <div className="modal-body">
          <div className="quote-builder">
            <div className="form-row" style={{ display: 'flex', gap: 'var(--space-md)' }}>
              <div className="form-group" style={{ flex: 1.5 }}>
                <label>Contact Person *</label>
                <select
                  className="form-input"
                  value={builderForm.contact_id}
                  onChange={(e) => setBuilderForm({ ...builderForm, contact_id: e.target.value })}
                >
                  <option value="">Select contact...</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.first_name} {c.last_name} ({getContactOrgName(c)})
                    </option>
                  ))}
                </select>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 4 }}>
                  The quotation will automatically be mapped to their Organization.
                </div>
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label>Validity (days)</label>
                <select
                  className="form-input"
                  value={builderForm.validity_days}
                  onChange={(e) =>
                    setBuilderForm({ ...builderForm, validity_days: parseInt(e.target.value, 10) })
                  }
                >
                  <option value={30}>30 days</option>
                  <option value={60}>60 days</option>
                  <option value={90}>90 days</option>
                </select>
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label>Total Discount (%)</label>
                <input
                  className="form-input"
                  type="number"
                  min="0"
                  max="100"
                  value={builderForm.discount_percent}
                  onChange={(e) =>
                    setBuilderForm({
                      ...builderForm,
                      discount_percent: Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)),
                    })
                  }
                />
              </div>
            </div>

            <div className="form-group">
              <label style={{ fontWeight: 600, display: 'block', marginTop: 'var(--space-md)' }}>
                Add Quotation Lines
              </label>
              <div className="product-search-dropdown" ref={dropdownRef}>
                <input
                  className="form-input"
                  placeholder="Search by product name or code..."
                  value={productSearch}
                  onChange={(e) => {
                    setProductSearch(e.target.value)
                    setShowProductDropdown(true)
                  }}
                  onFocus={() => setShowProductDropdown(true)}
                />
                {showProductDropdown && productSearch && (
                  <div className="product-search-results">
                    {filteredProducts.length === 0 ? (
                      <div style={{ padding: 12, color: 'var(--text-tertiary)', fontSize: '0.85rem' }}>
                        No products found
                      </div>
                    ) : (
                      filteredProducts.slice(0, 8).map((p) => (
                        <div
                          key={p.id}
                          className="product-search-item"
                          onClick={() => addLineItem(p)}
                        >
                          <div>
                            <span className="item-name">{p.name}</span>
                            {p.currency && p.currency !== 'EGP' && p.original_base_price != null && (
                              <span
                                style={{
                                  marginLeft: 8,
                                  fontSize: '0.75rem',
                                  color: 'var(--primary-600)',
                                  fontWeight: 500,
                                }}
                              >
                                ({p.currency === 'USD' ? '$' : '€'}
                                {Number(p.original_base_price).toLocaleString()})
                              </span>
                            )}
                            <span style={{ marginLeft: 8, fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                              {p.item_code}
                            </span>
                          </div>
                          <span className="item-price">EGP {p.base_price.toLocaleString()}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            {lineItems.length > 0 && (
              <div
                style={{
                  border: '1px solid var(--border-primary)',
                  borderRadius: 'var(--radius-md)',
                  overflowX: 'auto',
                }}
              >
                <table className="line-items-table">
                  <thead>
                    <tr>
                      <th style={{ width: 40 }}>#</th>
                      <th>Product</th>
                      <th style={{ width: 70 }}>Qty</th>
                      <th style={{ width: 110 }}>Unit Price</th>
                      <th style={{ width: 80 }}>Disc. %</th>
                      <th style={{ width: 110 }}>Total</th>
                      <th style={{ width: 40 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {lineItems.map((li, i) => (
                      <tr key={li.product_id}>
                        <td style={{ textAlign: 'center', color: 'var(--text-tertiary)' }}>{i + 1}</td>
                        <td>
                          <div style={{ color: 'var(--text-primary)', fontWeight: 500, fontSize: '0.85rem' }}>
                            {li.product_name}
                          </div>
                          <div style={{ color: 'var(--text-tertiary)', fontSize: '0.75rem' }}>
                            {li.item_code}
                          </div>
                        </td>
                        <td>
                          <input
                            type="number"
                            min="1"
                            value={li.quantity}
                            onChange={(e) =>
                              updateLineItem(i, 'quantity', Math.max(1, parseInt(e.target.value, 10) || 1))
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={li.quoted_price}
                            onChange={(e) =>
                              updateLineItem(
                                i,
                                'quoted_price',
                                Math.max(0, parseFloat(e.target.value) || 0)
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={li.discount_percent}
                            onChange={(e) =>
                              updateLineItem(
                                i,
                                'discount_percent',
                                Math.max(0, Math.min(100, parseFloat(e.target.value) || 0))
                              )
                            }
                          />
                        </td>
                        <td
                          style={{
                            fontWeight: 600,
                            color: 'var(--primary-700)',
                            textAlign: 'right',
                            paddingRight: 14,
                          }}
                        >
                          EGP{' '}
                          {calculateLineTotal(
                            li.quantity,
                            li.quoted_price,
                            li.discount_percent || 0
                          ).toLocaleString()}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-ghost btn-icon"
                            onClick={() => removeLineItem(i)}
                            aria-label={`Remove ${li.product_name}`}
                            style={{ color: 'var(--status-danger)' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="quote-summary">
                  <div className="summary-row">
                    <span style={{ color: 'var(--text-secondary)' }}>Subtotal</span>
                    <span>EGP {subtotal.toLocaleString()}</span>
                  </div>
                  {builderForm.discount_percent > 0 && (
                    <div className="summary-row">
                      <span style={{ color: 'var(--status-danger)' }}>
                        Discount ({builderForm.discount_percent}%)
                      </span>
                      <span style={{ color: 'var(--status-danger)' }}>
                        -EGP {discountAmount.toLocaleString()}
                      </span>
                    </div>
                  )}
                  <div className="summary-row total">
                    <span>Total</span>
                    <span>EGP {total.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            )}

            <div className="form-group" style={{ marginTop: 'var(--space-md)' }}>
              <label>Terms & Conditions</label>
              <textarea
                className="form-input"
                rows={3}
                value={builderForm.terms_conditions}
                onChange={(e) =>
                  setBuilderForm({ ...builderForm, terms_conditions: e.target.value })
                }
              />
            </div>
            <div className="form-group">
              <label>Notes (Internal)</label>
              <textarea
                className="form-input"
                rows={2}
                placeholder="Internal notes..."
                value={builderForm.notes}
                onChange={(e) => setBuilderForm({ ...builderForm, notes: e.target.value })}
              />
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={resetBuilder}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleCreateQuote}
            disabled={lineItems.length === 0 || !builderForm.contact_id || submitting}
          >
            <FileText size={16} />{' '}
            {submitting ? 'Saving...' : editingQuoteId ? 'Save Changes' : 'Create Quotation'}
          </button>
        </div>
      </Modal>

      <QuoteDetailsModal
        showDetails={showDetails}
        onClose={() => setShowDetails(null)}
        onUpdateStatus={updateStatus}
        onEditDraft={(q) => {
          setShowDetails(null)
          void openEditQuote(q)
        }}
        onConvertToInvoice={(q) => {
          setShowDetails(null)
          navigate('/invoices', { state: { fromQuote: q } })
        }}
      />

      <ConfirmModal
        isOpen={!!deletingQuote}
        title="Delete Quotation"
        message={
          <>
            Delete quotation <strong>{deletingQuote?.quote_number}</strong>?
          </>
        }
        confirmLabel="Delete Quotation"
        loading={deleting}
        onConfirm={confirmDeleteQuote}
        onCancel={() => setDeletingQuote(null)}
      />
    </div>
  )
}
