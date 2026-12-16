import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plus, CheckCircle, Trash2, Package, Eye, Edit, Download, RefreshCw } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import Modal from '../components/Modal'
import ConfirmModal from '../components/ConfirmModal'
import SearchInput from '../components/SearchInput'
import { TableSkeletonRows } from '../components/Skeleton'
import InvoiceDetailsModal from '../components/InvoiceDetailsModal'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import { generateInvoicePDF } from '../lib/generateInvoicePDF'
import { fetchEnrichedInvoice } from '../services/enrichment'
import { generateInvoiceNumber, getDaysUntil } from '../lib/formatters'
import { getFefoRecommendedBatchId, isBatchExpired, sortBatchesFEFO } from '../lib/inventoryUtils'
import { linkInvoiceToLead } from '../services/pipelineService'
import {
  DEFAULT_TAXONOMY,
  getTypeBadgeClass,
  isSerialTrackedType,
  parseTaxonomyFromSetting,
  type CatalogTaxonomy,
} from '../lib/taxonomy'
import type { Contact, InventoryBatch, Invoice, Lead, Product, Quotation } from '../types/models'

type ContactOption = Pick<Contact, 'id' | 'first_name' | 'last_name' | 'client_id'> & {
  clients?: { name?: string } | Array<{ name?: string }> | null
}

function getContactOrgName(c: ContactOption): string {
  if (!c.clients) return ''
  return Array.isArray(c.clients) ? c.clients[0]?.name || '' : c.clients.name || ''
}

interface ProductWithBatches extends Product {
  brand_name?: string | null
  available_batches: InventoryBatch[]
}

interface DraftLineItem {
  product_id: string
  product_name: string
  item_code: string
  item_type: string
  batch_id: string
  lot_or_serial: string
  max_qty: number
  quantity: number
  unit_price: number
}

export default function Invoices() {
  const { addToast } = useToast()
  const location = useLocation()
  const navigate = useNavigate()

  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')

  const [showModal, setShowModal] = useState(false)
  const [showDetails, setShowDetails] = useState<Invoice | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [contacts, setContacts] = useState<ContactOption[]>([])
  const [allProducts, setAllProducts] = useState<ProductWithBatches[]>([])
  const [form, setForm] = useState({ contact_id: '', notes: '' })
  const [lineItems, setLineItems] = useState<DraftLineItem[]>([])
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null)
  const [linkedLeadId, setLinkedLeadId] = useState<string | null>(null)
  const [quotedHint, setQuotedHint] = useState<string | null>(null)

  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [finalizingInvoice, setFinalizingInvoice] = useState<Invoice | null>(null)
  const [finalizing, setFinalizing] = useState(false)

  const [productSearch, setProductSearch] = useState('')
  const [showProductDropdown, setShowProductDropdown] = useState(false)
  const [taxonomy, setTaxonomy] = useState<CatalogTaxonomy>(DEFAULT_TAXONOMY)
  const [nowMs] = useState(() => Date.now())
  const dropdownRef = useRef<HTMLDivElement>(null)

  const fetchInvoices = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    const { data, error: fetchErr } = await supabase
      .from('invoices')
      .select('*, client:client_id(name)')
      .order('created_at', { ascending: false })
    if (fetchErr) {
      console.error(fetchErr)
      setError(fetchErr.message)
    } else {
      setInvoices((data || []) as Invoice[])
      setError(null)
    }
    setLoading(false)
  }, [])

  const fetchFormData = useCallback(async (): Promise<{
    contacts: ContactOption[]
    products: ProductWithBatches[]
    taxonomy: CatalogTaxonomy
  }> => {
    const [cRes, pRes, bRes, sRes] = await Promise.all([
      supabase
        .from('contacts')
        .select('id, first_name, last_name, client_id, clients(name)')
        .order('first_name'),
      supabase.from('products').select('*, brands(name)').order('name'),
      supabase.from('inventory').select('*').eq('status', 'Available'),
      supabase.from('settings').select('value').eq('key', 'catalog_taxonomy').maybeSingle(),
    ])

    const activeTaxonomy = parseTaxonomyFromSetting(sRes.data?.value)
    setTaxonomy(activeTaxonomy)

    const loadedContacts = (cRes.data || []) as unknown as ContactOption[]
    setContacts(loadedContacts)

    const batches = (bRes.data || []) as InventoryBatch[]
    const enrichedProducts: ProductWithBatches[] = ((pRes.data || []) as Product[]).map((p) => ({
      ...p,
      brand_name: p.brands?.name || null,
      available_batches: sortBatchesFEFO(
        batches.filter((b) => b.product_id === p.id),
        Date.now()
      ),
    }))
    setAllProducts(enrichedProducts)

    return { contacts: loadedContacts, products: enrichedProducts, taxonomy: activeTaxonomy }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => fetchInvoices(false))
  }, [fetchInvoices])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowProductDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const viewDetails = useCallback(
    async (invoice: Invoice) => {
      const enriched = await fetchEnrichedInvoice(invoice)
      setShowDetails(enriched)
    },
    []
  )

  useEffect(() => {
    const state = location.state as {
      openInvoice?: Invoice
      fromQuote?: Quotation
      fromLead?: Lead
    } | null
    if (state?.openInvoice) {
      const targetInv = state.openInvoice
      void Promise.resolve().then(() => {
        void viewDetails(targetInv)
        navigate(location.pathname, { replace: true, state: {} })
      })
    } else if (state?.fromQuote || state?.fromLead) {
      const quote = state.fromQuote
      const lead = state.fromLead
      navigate(location.pathname, { replace: true, state: {} })
      void (async () => {
        const { contacts: loadedContacts } = await fetchFormData()
        setEditingInvoice(null)
        setLinkedLeadId(lead?.id || null)
        const matchedContact =
          loadedContacts.find((c) => c.id === (lead?.contact_id || quote?.contact_id)) ||
          loadedContacts.find((c) => c.client_id === (lead?.client_id || quote?.client_id))
        setForm({
          contact_id: matchedContact?.id || '',
          notes: quote
            ? `Converted from ${quote.quote_number}${lead ? ` (${lead.title})` : ''}`
            : lead
              ? `Deal: ${lead.title}`
              : '',
        })
        setLineItems([])
        setQuotedHint(
          quote
            ? `Quote ${quote.quote_number} loaded — select physical inventory batches below.`
            : lead
              ? `Deal "${lead.title}" loaded — select physical inventory batches below.`
              : null
        )
        setProductSearch('')
        setShowProductDropdown(false)
        setShowModal(true)
      })()
    }
  }, [location.state, location.pathname, navigate, viewDetails, fetchFormData])

  const openCreate = () => {
    setEditingInvoice(null)
    setLinkedLeadId(null)
    setQuotedHint(null)
    setForm({ contact_id: '', notes: '' })
    setLineItems([])
    setProductSearch('')
    setShowProductDropdown(false)
    void fetchFormData()
    setShowModal(true)
  }

  const openEdit = async (invoice: Invoice) => {
    setEditingInvoice(invoice)
    setQuotedHint(null)
    const [{ contacts: loadedContacts, taxonomy: activeTaxonomy }, { data: lines }] = await Promise.all([
      fetchFormData(),
      supabase
        .from('invoice_items')
        .select('*, products(name, item_code, item_type), inventory(lot_number, serial_number, quantity)')
        .eq('invoice_id', invoice.id),
    ])

    const formattedLines: DraftLineItem[] = (lines || []).map(
      (li: {
        product_id: string
        inventory_id: string
        quantity: number
        unit_price?: number
        products?: { name?: string; item_code?: string; item_type?: string } | null
        inventory?: { lot_number?: string; serial_number?: string; quantity?: number } | null
      }) => ({
        product_id: li.product_id,
        product_name: li.products?.name || 'Unknown Product',
        item_code: li.products?.item_code || '',
        item_type: li.products?.item_type || 'Kit',
        batch_id: li.inventory_id,
        lot_or_serial:
          isSerialTrackedType(li.products?.item_type, activeTaxonomy)
            ? `SN: ${li.inventory?.serial_number || 'N/A'}`
            : `LOT: ${li.inventory?.lot_number || 'N/A'}`,
        // Draft invoices haven't deducted inventory yet, so max_qty is the actual available batch quantity
        max_qty: li.inventory?.quantity || 0,
        quantity: li.quantity,
        unit_price: li.unit_price || 0,
      })
    )

    const associatedContact = loadedContacts.find((c) => c.client_id === invoice.client_id)

    setForm({
      contact_id: associatedContact?.id || '',
      notes: invoice.notes || '',
    })
    setLineItems(formattedLines)
    setProductSearch('')
    setShowProductDropdown(false)
    setShowModal(true)
  }

  const confirmDeleteInvoice = async () => {
    if (!deletingInvoice) return
    if (deletingInvoice.status === 'Finalized') {
      addToast('Cannot delete finalized invoice', 'error')
      setDeletingInvoice(null)
      return
    }
    setDeleting(true)
    try {
      const { error: itemsErr } = await supabase
        .from('invoice_items')
        .delete()
        .eq('invoice_id', deletingInvoice.id)
      if (itemsErr) throw itemsErr

      const { error: invErr } = await supabase
        .from('invoices')
        .delete()
        .eq('id', deletingInvoice.id)
      if (invErr) throw invErr

      addToast(`Invoice ${deletingInvoice.invoice_number} deleted successfully`)
      setDeletingInvoice(null)
      void fetchInvoices()
    } catch (err) {
      console.error(err)
      const msg = err instanceof Error ? err.message : 'Unknown error'
      addToast(`Failed to delete invoice: ${msg}`, 'error')
    } finally {
      setDeleting(false)
    }
  }

  const quickDownload = async (invoice: Invoice) => {
    try {
      addToast('Generating Invoice PDF...')
      const enriched = await fetchEnrichedInvoice(invoice)
      await generateInvoicePDF(enriched)
      addToast(`Downloaded ${invoice.invoice_number}.pdf`)
    } catch (err) {
      console.error('Invoice PDF error:', err)
      addToast('Failed to generate PDF', 'error')
    }
  }

  const addLineItem = (product: ProductWithBatches, batch: InventoryBatch) => {
    if (lineItems.find((l) => l.batch_id === batch.id)) {
      addToast('This batch is already in the invoice', 'error')
      return
    }
    setLineItems((prev) => [
      ...prev,
      {
        product_id: product.id,
        product_name: product.name,
        item_code: product.item_code,
        item_type: product.item_type,
        batch_id: batch.id,
        lot_or_serial:
          isSerialTrackedType(product.item_type, taxonomy)
            ? `SN: ${batch.serial_number || 'N/A'}`
            : `LOT: ${batch.lot_number || 'N/A'}`,
        max_qty: batch.quantity,
        quantity: isSerialTrackedType(product.item_type, taxonomy) ? 1 : batch.quantity,
        unit_price: product.base_price || 0,
      },
    ])
    setProductSearch('')
    setShowProductDropdown(false)
  }

  const removeLineItem = (idx: number) => {
    setLineItems((prev) => prev.filter((_, i) => i !== idx))
  }

  const updateLineQty = (idx: number, qtyStr: string) => {
    const parsed = parseInt(qtyStr, 10) || 0
    setLineItems((prev) =>
      prev.map((item, i) =>
        i === idx ? { ...item, quantity: Math.max(1, Math.min(parsed, item.max_qty || parsed)) } : item
      )
    )
  }

  const updateLinePrice = (idx: number, priceStr: string) => {
    const parsed = parseFloat(priceStr) || 0
    setLineItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, unit_price: Math.max(0, parsed) } : item))
    )
  }

  const totalAmount = lineItems.reduce((sum, l) => sum + l.quantity * l.unit_price, 0)

  const handleSaveInvoice = async () => {
    if (!form.contact_id) {
      addToast('Please select a contact person', 'error')
      return
    }
    if (lineItems.length === 0) {
      addToast('Add at least one item', 'error')
      return
    }

    const selectedContact = contacts.find((c) => c.id === form.contact_id)
    if (!selectedContact) {
      addToast('Invalid contact selected', 'error')
      return
    }

    setSubmitting(true)
    try {
      if (editingInvoice) {
        const { error: invErr } = await supabase
          .from('invoices')
          .update({
            client_id: selectedContact.client_id,
            notes: form.notes || null,
            total_amount: totalAmount,
          })
          .eq('id', editingInvoice.id)
        if (invErr) throw invErr

        const { error: delErr } = await supabase
          .from('invoice_items')
          .delete()
          .eq('invoice_id', editingInvoice.id)
        if (delErr) throw delErr

        const items = lineItems.map((l) => ({
          invoice_id: editingInvoice.id,
          inventory_id: l.batch_id,
          product_id: l.product_id,
          quantity: l.quantity,
          unit_price: l.unit_price,
        }))

        const { error: itemErr } = await supabase.from('invoice_items').insert(items)
        if (itemErr) throw itemErr

        addToast(`Invoice ${editingInvoice.invoice_number} updated successfully`)
        setEditingInvoice(null)
      } else {
        const invoiceNumber = generateInvoiceNumber()
        const { data: inv, error: invErr } = await supabase
          .from('invoices')
          .insert({
            invoice_number: invoiceNumber,
            client_id: selectedContact.client_id,
            notes: form.notes || null,
            total_amount: totalAmount,
            status: 'Draft',
          })
          .select()
          .single()

        if (invErr || !inv) throw invErr || new Error('Failed to create invoice')

        const items = lineItems.map((l) => ({
          invoice_id: inv.id,
          inventory_id: l.batch_id,
          product_id: l.product_id,
          quantity: l.quantity,
          unit_price: l.unit_price,
        }))

        const { error: itemErr } = await supabase.from('invoice_items').insert(items)
        if (itemErr) throw itemErr

        if (linkedLeadId) {
          await linkInvoiceToLead(linkedLeadId, inv.id, invoiceNumber)
          setLinkedLeadId(null)
        }

        addToast(`Invoice ${invoiceNumber} created as Draft`)
      }

      setShowModal(false)
      void fetchInvoices()
    } catch (err) {
      console.error(err)
      addToast(
        `Failed to save invoice: ${err instanceof Error ? err.message : 'Unknown error'}`,
        'error'
      )
    } finally {
      setSubmitting(false)
    }
  }

  const confirmFinalizeInvoice = async () => {
    if (!finalizingInvoice || finalizingInvoice.status === 'Finalized') return
    setFinalizing(true)
    try {
      const { error: rpcErr } = await supabase.rpc('finalize_invoice', {
        inv_id: finalizingInvoice.id,
      })
      if (rpcErr) throw rpcErr

      addToast(
        `Invoice ${finalizingInvoice.invoice_number} finalized. Stock deducted atomically.`
      )
      setFinalizingInvoice(null)
      void fetchInvoices()
    } catch (err) {
      console.error('Finalization error:', err)
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Check inventory availability'
      addToast(`Finalization failed: ${msg}`, 'error')
    } finally {
      setFinalizing(false)
    }
  }

  const filtered = useMemo(() => {
    let list = invoices
    if (statusFilter !== 'All') list = list.filter((i) => i.status === statusFilter)
    if (search.trim()) {
      const s = search.trim().toLowerCase()
      list = list.filter(
        (i) =>
          i.invoice_number?.toLowerCase().includes(s) || i.client?.name?.toLowerCase().includes(s)
      )
    }
    return list
  }, [invoices, statusFilter, search])

  const matchingProducts = allProducts.filter(
    (p) =>
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.item_code.toLowerCase().includes(productSearch.toLowerCase())
  )

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div className="page-header-row">
          <div>
            <h1>Invoices</h1>
            <p>Create sales invoices and automatically deduct inventory on finalization</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={18} /> New Invoice
          </button>
        </div>
      </div>

      {error && (
        <div className="error-banner">
          <span>Failed to load invoices: {error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void fetchInvoices(true)}>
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
        <SearchInput
          placeholder="Search invoices..."
          ariaLabel="Search invoices"
          value={search}
          onChange={setSearch}
        />
        <div className="filters-row">
          {['All', 'Draft', 'Finalized'].map((s) => (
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
              <th>Invoice #</th>
              <th>Organization</th>
              <th>Date</th>
              <th>Total</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeletonRows rows={6} cols={6} />
            ) : filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  style={{ textAlign: 'center', padding: 'var(--space-2xl)', color: 'var(--text-tertiary)' }}
                >
                  No invoices found.
                </td>
              </tr>
            ) : (
              filtered.map((inv) => (
                <tr key={inv.id}>
                  <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-accent)' }}>
                    {inv.invoice_number}
                  </td>
                  <td style={{ fontWeight: 500 }}>{inv.client?.name || '—'}</td>
                  <td style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)' }}>
                    {new Date(inv.created_at).toLocaleDateString()}
                  </td>
                  <td style={{ fontWeight: 700, color: 'var(--primary-700)' }}>
                    EGP {inv.total_amount?.toLocaleString()}
                  </td>
                  <td>
                    <span className={`badge ${inv.status === 'Finalized' ? 'badge-success' : 'badge-warning'}`}>
                      {inv.status}
                    </span>
                  </td>
                  <td>
                    <div className="actions-cell" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => void viewDetails(inv)}
                        title="View Details"
                        aria-label={`View ${inv.invoice_number}`}
                        className="btn-icon"
                        style={{ padding: 4 }}
                      >
                        <Eye size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void quickDownload(inv)}
                        title="Download PDF"
                        aria-label={`Download ${inv.invoice_number}`}
                        className="btn-icon"
                        style={{ padding: 4 }}
                      >
                        <Download size={14} />
                      </button>
                      {inv.status === 'Draft' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void openEdit(inv)}
                            title="Edit Draft"
                            aria-label={`Edit ${inv.invoice_number}`}
                            className="btn-icon"
                            style={{ color: 'var(--text-secondary)', padding: 4 }}
                          >
                            <Edit size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingInvoice(inv)}
                            title="Delete Draft"
                            aria-label={`Delete ${inv.invoice_number}`}
                            className="btn-icon"
                            style={{ color: 'var(--status-danger)', padding: 4 }}
                          >
                            <Trash2 size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn"
                            style={{
                              padding: '4px 10px',
                              fontSize: '0.72rem',
                              background: '#dcfce7',
                              color: '#15803d',
                              border: '1px solid #bbf7d0',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontWeight: 600,
                              borderRadius: 'var(--radius-sm)',
                              marginLeft: 4,
                              width: 'auto',
                            }}
                            onClick={() => setFinalizingInvoice(inv)}
                          >
                            <CheckCircle size={13} /> Finalize
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <InvoiceDetailsModal
        showDetails={showDetails}
        taxonomy={taxonomy}
        onClose={() => setShowDetails(null)}
        onFinalize={(inv) => {
          setShowDetails(null)
          setFinalizingInvoice(inv)
        }}
        onEdit={(inv) => {
          setShowDetails(null)
          void openEdit(inv)
        }}
        onDelete={(inv) => {
          setShowDetails(null)
          setDeletingInvoice(inv)
        }}
      />

      <Modal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false)
          setEditingInvoice(null)
          setQuotedHint(null)
        }}
        title={
          editingInvoice
            ? `Edit Draft Invoice (${editingInvoice.invoice_number})`
            : 'Create Draft Invoice'
        }
        wide
      >
        <div className="modal-body">
          {quotedHint && (
            <div
              style={{
                padding: '10px 14px',
                background: 'rgba(37, 99, 235, 0.08)',
                border: '1px solid rgba(37, 99, 235, 0.2)',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.85rem',
                color: 'var(--status-info)',
                marginBottom: 'var(--space-md)',
              }}
            >
              {quotedHint}
            </div>
          )}

          <div className="form-row">
            <div className="form-group" style={{ flex: 1 }}>
              <label>Select Contact Person *</label>
              <select
                className="form-input"
                value={form.contact_id}
                onChange={(e) => setForm({ ...form, contact_id: e.target.value })}
              >
                <option value="">-- Choose Contact --</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.first_name} {c.last_name} ({getContactOrgName(c)})
                  </option>
                ))}
              </select>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 6 }}>
                The invoice will automatically be addressed to their Organization.
              </div>
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label>Internal Notes (optional)</label>
              <input
                className="form-input"
                placeholder="PO number, references..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </div>

          <div
            style={{
              borderTop: '1px solid var(--border-primary)',
              marginTop: 'var(--space-md)',
              paddingTop: 'var(--space-md)',
            }}
          >
            <label style={{ fontWeight: 600, marginBottom: 'var(--space-sm)', display: 'block' }}>
              Add Line Items
            </label>
            <div ref={dropdownRef} style={{ position: 'relative', marginBottom: 'var(--space-md)' }}>
              <input
                className="form-input"
                placeholder="Search product to add..."
                value={productSearch}
                onChange={(e) => {
                  setProductSearch(e.target.value)
                  setShowProductDropdown(true)
                }}
                onFocus={() => setShowProductDropdown(true)}
              />

              {showProductDropdown && productSearch.length > 0 && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 50,
                    maxHeight: 250,
                    overflowY: 'auto',
                    background: 'var(--bg-primary)',
                    border: '1px solid var(--border-primary)',
                    borderRadius: 'var(--radius-md)',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    marginTop: 4,
                  }}
                >
                  {matchingProducts.map((p) => (
                    <div key={p.id}>
                      <div
                        style={{
                          padding: '6px 12px',
                          background: 'var(--bg-secondary)',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          color: 'var(--text-secondary)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <span>
                          {p.name}{' '}
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.7rem',
                              color: 'var(--text-tertiary)',
                              marginLeft: 4,
                            }}
                          >
                            ({p.item_code})
                          </span>
                        </span>
                        <span
                          className={`badge ${getTypeBadgeClass(p.item_type, taxonomy)}`}
                          style={{ fontSize: '0.65rem', padding: '2px 8px' }}
                        >
                          {p.item_type}
                        </span>
                      </div>
                      {p.available_batches.length === 0 && (
                        <div style={{ padding: '6px 12px 10px', fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
                          No available batches
                        </div>
                      )}
                      {(() => {
                        const fefoId =
                          p.available_batches.length > 1
                            ? getFefoRecommendedBatchId(p.available_batches, nowMs)
                            : null
                        return p.available_batches.map((batch) => {
                          const expired = isBatchExpired(batch.expiry_date, nowMs)
                          const days = getDaysUntil(batch.expiry_date, nowMs)
                          const isFefoPick = batch.id === fefoId
                          return (
                            <div
                              key={batch.id}
                              className="row-hover"
                              style={{
                                padding: '6px 12px 6px 24px',
                                cursor: 'pointer',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 8,
                                fontSize: '0.8rem',
                                borderBottom: '1px solid var(--border-primary)',
                                opacity: expired ? 0.72 : 1,
                              }}
                              onClick={() => addLineItem(p, batch)}
                            >
                              <span style={{ fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                <span>
                                  {isSerialTrackedType(p.item_type, taxonomy)
                                    ? `SN: ${batch.serial_number || 'N/A'}`
                                    : `LOT: ${batch.lot_number || 'N/A'}`}
                                </span>
                                <span style={{ color: 'var(--text-tertiary)' }}>Qty: {batch.quantity}</span>
                                {batch.expiry_date && (
                                  <span style={{ color: expired ? 'var(--status-danger)' : days !== null && days <= 30 ? 'var(--status-warning)' : 'var(--text-tertiary)' }}>
                                    · Exp {batch.expiry_date}
                                  </span>
                                )}
                                {isFefoPick && (
                                  <span className="badge badge-info" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                                    FEFO First
                                  </span>
                                )}
                                {expired && (
                                  <span className="badge badge-danger" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                                    Expired
                                  </span>
                                )}
                              </span>
                              <span className="badge badge-success" style={{ fontSize: '0.65rem', flexShrink: 0 }}>
                                + Add
                              </span>
                            </div>
                          )
                        })
                      })()}
                    </div>
                  ))}
                  {matchingProducts.length === 0 && (
                    <div
                      style={{
                        padding: 'var(--space-md)',
                        color: 'var(--text-tertiary)',
                        textAlign: 'center',
                        fontSize: '0.85rem',
                      }}
                    >
                      No matching products
                    </div>
                  )}
                </div>
              )}
            </div>

            {lineItems.length === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: 'var(--space-xl)',
                  color: 'var(--text-tertiary)',
                  fontSize: '0.85rem',
                  background: 'var(--bg-tertiary)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <Package size={32} style={{ marginBottom: 12, opacity: 0.4 }} />
                <br />
                Search and click batches above to add them to this invoice
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-sm)' }}>
                {lineItems.map((line, idx) => (
                  <div
                    key={line.batch_id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--space-sm)',
                      padding: '8px 10px',
                      background: 'var(--bg-secondary)',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '0.85rem',
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 500 }}>{line.product_name}</div>
                      <div
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.75rem',
                          color: 'var(--text-tertiary)',
                        }}
                      >
                        {line.lot_or_serial}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-xs)' }}>
                      <label style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>Qty</label>
                      <input
                        type="number"
                        min="1"
                        max={line.max_qty}
                        value={line.quantity}
                        disabled={isSerialTrackedType(line.item_type, taxonomy)}
                        onChange={(e) => updateLineQty(idx, e.target.value)}
                        style={{
                          width: 56,
                          padding: '2px 4px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border-primary)',
                          textAlign: 'center',
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-xs)' }}>
                      <label style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)' }}>EGP</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.unit_price}
                        onChange={(e) => updateLinePrice(idx, e.target.value)}
                        style={{
                          width: 80,
                          padding: '2px 4px',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border-primary)',
                          textAlign: 'center',
                        }}
                      />
                    </div>
                    <div
                      style={{
                        fontWeight: 700,
                        minWidth: 80,
                        textAlign: 'right',
                        color: 'var(--primary-700)',
                      }}
                    >
                      EGP {(line.quantity * line.unit_price).toLocaleString()}
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => removeLineItem(idx)}
                      aria-label={`Remove ${line.product_name}`}
                      style={{ color: 'var(--status-danger)', padding: 4 }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    gap: 'var(--space-md)',
                    padding: '10px 10px 0',
                    borderTop: '1px solid var(--border-primary)',
                    marginTop: 'var(--space-xs)',
                  }}
                >
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Total:</span>
                  <span style={{ fontWeight: 800, fontSize: '1.2rem', color: 'var(--primary-700)' }}>
                    EGP {totalAmount.toLocaleString()}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setShowModal(false)
              setEditingInvoice(null)
              setQuotedHint(null)
            }}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSaveInvoice}
            disabled={lineItems.length === 0 || submitting}
          >
            {submitting
              ? 'Saving...'
              : editingInvoice
                ? 'Save Changes'
                : 'Create Draft Invoice'}
          </button>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={!!deletingInvoice}
        title="Delete Draft Invoice"
        message={
          <>
            Delete draft invoice <strong>{deletingInvoice?.invoice_number}</strong>? This action
            cannot be undone.
          </>
        }
        confirmLabel="Delete Draft"
        loading={deleting}
        onConfirm={confirmDeleteInvoice}
        onCancel={() => setDeletingInvoice(null)}
      />

      <ConfirmModal
        isOpen={!!finalizingInvoice}
        title="Finalize Invoice"
        message={
          <>
            Finalize <strong>{finalizingInvoice?.invoice_number}</strong>? This will lock the
            invoice and permanently deduct quantities from inventory batches.
          </>
        }
        confirmLabel="Finalize Invoice"
        variant="primary"
        loading={finalizing}
        onConfirm={confirmFinalizeInvoice}
        onCancel={() => setFinalizingInvoice(null)}
      />
    </div>
  )
}
