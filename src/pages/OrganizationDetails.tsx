import { useCallback, useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Users,
  FileText,
  Receipt,
  Plus,
  Edit2,
  Trash2,
  Mail,
  Phone,
  MapPin,
  ArrowLeft,
} from 'lucide-react'
import Modal from '../components/Modal'
import ConfirmModal from '../components/ConfirmModal'
import QuoteDetailsModal from '../components/QuoteDetailsModal'
import InvoiceDetailsModal from '../components/InvoiceDetailsModal'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/useToast'
import { ORG_TYPES } from '../lib/taxonomy'
import { formatDateLabel } from '../lib/formatters'
import { fetchEnrichedInvoice, fetchEnrichedQuote } from '../services/enrichment'
import type { Client, Contact, Invoice, Quotation } from '../types/models'

export default function OrganizationDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { addToast } = useToast()

  const [activeOrg, setActiveOrg] = useState<Client | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'contacts' | 'quotes' | 'invoices'>('contacts')

  const [contacts, setContacts] = useState<Contact[]>([])
  const [quotes, setQuotes] = useState<Quotation[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])

  const [showOrgModal, setShowOrgModal] = useState(false)
  const [orgForm, setOrgForm] = useState({ name: '', type: 'Private Laboratory', address: '' })
  const [savingOrg, setSavingOrg] = useState(false)

  const [showContactModal, setShowContactModal] = useState(false)
  const [editingContact, setEditingContact] = useState<Contact | null>(null)
  const [contactForm, setContactForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    role: '',
    is_primary: false,
  })
  const [savingContact, setSavingContact] = useState(false)
  const [deletingContact, setDeletingContact] = useState<Contact | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [showQuoteDetails, setShowQuoteDetails] = useState<Quotation | null>(null)
  const [showInvoiceDetails, setShowInvoiceDetails] = useState<Invoice | null>(null)

  const loadData = useCallback(async (showSpinner = false) => {
    if (!id) return
    if (showSpinner) setLoading(true)
    const { data: orgData, error: orgErr } = await supabase
      .from('clients')
      .select('*')
      .eq('id', id)
      .single()

    if (orgErr || !orgData) {
      addToast('Organization not found', 'error')
      navigate('/organizations')
      return
    }
    setActiveOrg(orgData as Client)

    const [cRes, qRes, iRes] = await Promise.all([
      supabase
        .from('contacts')
        .select('*')
        .eq('client_id', id)
        .order('is_primary', { ascending: false }),
      supabase
        .from('quotations')
        .select('*')
        .eq('client_id', id)
        .order('date_created', { ascending: false }),
      supabase
        .from('invoices')
        .select('*')
        .eq('client_id', id)
        .order('created_at', { ascending: false }),
    ])

    if (cRes.data) setContacts(cRes.data as Contact[])
    if (qRes.data) setQuotes(qRes.data as Quotation[])
    if (iRes.data) setInvoices(iRes.data as Invoice[])
    setLoading(false)
  }, [id, addToast, navigate])

  useEffect(() => {
    void Promise.resolve().then(() => loadData(false))
  }, [loadData])

  const openEditOrg = () => {
    if (!activeOrg) return
    setOrgForm({ name: activeOrg.name, type: activeOrg.type, address: activeOrg.address || '' })
    setShowOrgModal(true)
  }

  const handleOrgSubmit = async () => {
    if (!id || !orgForm.name.trim()) {
      addToast('Organization name is required', 'error')
      return
    }
    setSavingOrg(true)
    const { error } = await supabase
      .from('clients')
      .update({
        name: orgForm.name.trim(),
        type: orgForm.type,
        address: orgForm.address.trim() || null,
      })
      .eq('id', id)
    setSavingOrg(false)

    if (!error) {
      addToast('Organization updated')
      setShowOrgModal(false)
      void loadData()
    } else {
      console.error(error)
      addToast('Failed to update organization', 'error')
    }
  }

  const openAddContact = () => {
    setEditingContact(null)
    setContactForm({
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      role: '',
      is_primary: contacts.length === 0,
    })
    setShowContactModal(true)
  }

  const openEditContact = (c: Contact) => {
    setEditingContact(c)
    setContactForm({
      first_name: c.first_name,
      last_name: c.last_name,
      email: c.email || '',
      phone: c.phone || '',
      role: c.role || '',
      is_primary: c.is_primary,
    })
    setShowContactModal(true)
  }

  const handleContactSubmit = async () => {
    if (!id || !contactForm.first_name.trim() || !contactForm.last_name.trim()) {
      addToast('First and Last name required', 'error')
      return
    }

    setSavingContact(true)
    try {
      if (contactForm.is_primary) {
        const { error: resetErr } = await supabase
          .from('contacts')
          .update({ is_primary: false })
          .eq('client_id', id)
        if (resetErr) throw resetErr
      }

      const body = {
        first_name: contactForm.first_name.trim(),
        last_name: contactForm.last_name.trim(),
        email: contactForm.email.trim() || null,
        phone: contactForm.phone.trim() || null,
        role: contactForm.role.trim() || null,
        is_primary: contactForm.is_primary,
        client_id: id,
      }

      if (editingContact) {
        const { error: updErr } = await supabase
          .from('contacts')
          .update(body)
          .eq('id', editingContact.id)
        if (updErr) throw updErr
        addToast('Contact updated')
      } else {
        const { error: insErr } = await supabase.from('contacts').insert([body])
        if (insErr) throw insErr
        addToast('Contact added')
      }
      setShowContactModal(false)
      void loadData()
    } catch (err) {
      console.error(err)
      addToast('Failed to save contact', 'error')
    } finally {
      setSavingContact(false)
    }
  }

  const confirmDeleteContact = async () => {
    if (!deletingContact) return
    setDeleting(true)
    const { error } = await supabase.from('contacts').delete().eq('id', deletingContact.id)
    setDeleting(false)

    if (!error) {
      addToast('Contact removed')
      setDeletingContact(null)
      setShowContactModal(false)
      void loadData()
    } else {
      addToast('Failed to remove contact (it may be linked to quotes or leads)', 'error')
    }
  }

  const viewQuoteDetails = async (quote: Quotation) => {
    const enriched = await fetchEnrichedQuote(quote.id)
    if (enriched) setShowQuoteDetails(enriched)
    else addToast('Failed to load quotation details', 'error')
  }

  const viewInvoiceDetails = async (invoice: Invoice) => {
    const enriched = await fetchEnrichedInvoice(invoice)
    setShowInvoiceDetails(enriched)
  }

  if (loading || !activeOrg) {
    return <div style={{ padding: 'var(--space-2xl)', textAlign: 'center' }}>Loading...</div>
  }

  return (
    <div className="animate-fade-in" style={{ paddingBottom: 'var(--space-2xl)' }}>
      <button
        type="button"
        className="btn-ghost"
        style={{ marginBottom: 'var(--space-md)' }}
        onClick={() => navigate('/organizations')}
      >
        <ArrowLeft size={16} /> Back to Organizations
      </button>

      {/* Org Header Card */}
      <div
        className="card"
        style={{
          padding: 'var(--space-xl)',
          marginBottom: 'var(--space-lg)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 'var(--space-md)',
        }}
      >
        <div style={{ display: 'flex', gap: 'var(--space-lg)', alignItems: 'center' }}>
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 'var(--radius-lg)',
              background: 'linear-gradient(135deg, var(--primary-500), var(--primary-700))',
              color: 'white',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '2.5rem',
              fontWeight: 800,
              flexShrink: 0,
              boxShadow: '0 4px 12px rgba(185, 28, 28, 0.2)',
            }}
          >
            {activeOrg.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-sm)', marginBottom: 8 }}>
              <span className="badge badge-info" style={{ fontWeight: 600 }}>
                {activeOrg.type}
              </span>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)' }}>
                Created {new Date(activeOrg.created_at).toLocaleDateString()}
              </span>
            </div>
            <h1
              style={{
                fontSize: '2rem',
                fontWeight: 800,
                marginBottom: 8,
                letterSpacing: '-0.02em',
                color: 'var(--text-primary)',
              }}
            >
              {activeOrg.name}
            </h1>
            {activeOrg.address && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 6,
                  color: 'var(--text-secondary)',
                  fontSize: '0.95rem',
                }}
              >
                <MapPin size={16} style={{ marginTop: 2, flexShrink: 0, color: 'var(--text-tertiary)' }} />
                <span>{activeOrg.address}</span>
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 'var(--space-md)' }}>
          <button type="button" className="btn btn-secondary" onClick={openEditOrg}>
            <Edit2 size={15} /> Edit Details
          </button>
          <div style={{ display: 'flex', gap: 'var(--space-md)', textAlign: 'right' }}>
            <div>
              <div
                style={{
                  fontSize: '0.8rem',
                  color: 'var(--text-tertiary)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                Total Invoiced
              </div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-accent)' }}>
                EGP {invoices.reduce((sum, i) => sum + (i.total_amount || 0), 0).toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 20,
          marginBottom: 'var(--space-lg)',
          borderBottom: '1px solid var(--border-primary)',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('contacts')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'none',
            border: 'none',
            padding: '10px 4px',
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: 'pointer',
            color: activeTab === 'contacts' ? 'var(--primary-600)' : 'var(--text-tertiary)',
            borderBottom:
              activeTab === 'contacts' ? '2px solid var(--primary-600)' : '2px solid transparent',
            marginBottom: -1,
            transition: 'all 0.2s',
          }}
        >
          <Users size={16} /> Contacts ({contacts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('quotes')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'none',
            border: 'none',
            padding: '10px 4px',
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: 'pointer',
            color: activeTab === 'quotes' ? 'var(--primary-600)' : 'var(--text-tertiary)',
            borderBottom:
              activeTab === 'quotes' ? '2px solid var(--primary-600)' : '2px solid transparent',
            marginBottom: -1,
            transition: 'all 0.2s',
          }}
        >
          <FileText size={16} /> Quotations ({quotes.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('invoices')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            background: 'none',
            border: 'none',
            padding: '10px 4px',
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: 'pointer',
            color: activeTab === 'invoices' ? 'var(--primary-600)' : 'var(--text-tertiary)',
            borderBottom:
              activeTab === 'invoices' ? '2px solid var(--primary-600)' : '2px solid transparent',
            marginBottom: -1,
            transition: 'all 0.2s',
          }}
        >
          <Receipt size={16} /> Invoices ({invoices.length})
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === 'contacts' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 'var(--space-md)' }}>
            <button type="button" className="btn btn-primary" onClick={openAddContact}>
              <Plus size={15} /> Add Contact
            </button>
          </div>
          {contacts.length === 0 ? (
            <div className="empty-state card">
              <Users size={40} />
              <h3>No contacts yet</h3>
              <p>Add people associated with this organization.</p>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                gap: 'var(--space-md)',
              }}
            >
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className="card"
                  style={{ padding: 'var(--space-lg)', position: 'relative', overflow: 'hidden' }}
                >
                  {c.is_primary && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: 6,
                        height: '100%',
                        background: 'var(--primary-700)',
                        boxShadow: '1px 0 4px #b91c1c66',
                      }}
                    />
                  )}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      marginBottom: 16,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 'var(--space-md)', alignItems: 'center' }}>
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: '50%',
                          background: 'var(--bg-secondary)',
                          color: 'var(--text-accent)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.2rem',
                          fontWeight: 700,
                          flexShrink: 0,
                          border: '2px solid white',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
                        }}
                      >
                        {c.first_name.charAt(0)}
                        {c.last_name.charAt(0)}
                      </div>
                      <div>
                        <h3
                          style={{
                            fontSize: '1.15rem',
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            margin: 0,
                          }}
                        >
                          {c.first_name} {c.last_name}
                        </h3>
                        {c.role && (
                          <div
                            style={{
                              fontSize: '0.85rem',
                              color: 'var(--primary-600)',
                              fontWeight: 600,
                              marginTop: 4,
                            }}
                          >
                            {c.role}
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => openEditContact(c)}
                      style={{
                        color: 'var(--text-tertiary)',
                        padding: 8,
                        background: 'var(--bg-secondary)',
                        borderRadius: '50%',
                        transition: 'all 0.2s',
                      }}
                      title="Edit Contact"
                      aria-label={`Edit ${c.first_name} ${c.last_name}`}
                    >
                      <Edit2 size={15} />
                    </button>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      fontSize: '0.9rem',
                      color: 'var(--text-secondary)',
                      paddingLeft: 64,
                    }}
                  >
                    {c.email && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Mail size={14} style={{ color: 'var(--text-tertiary)' }} />{' '}
                        <a href={`mailto:${c.email}`} style={{ color: 'var(--text-accent)' }}>
                          {c.email}
                        </a>
                      </div>
                    )}
                    {c.phone && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Phone size={14} style={{ color: 'var(--text-tertiary)' }} />{' '}
                        <span>{c.phone}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'quotes' && (
        <div className="card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Quote #</th>
                <th>Status</th>
                <th>Total</th>
                <th>Validity</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {quotes.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 'var(--space-3xl)' }}>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        color: 'var(--text-tertiary)',
                        gap: 'var(--space-sm)',
                      }}
                    >
                      <FileText size={48} style={{ opacity: 0.5 }} />
                      <h3 style={{ margin: 0, color: 'var(--text-secondary)' }}>No quotations yet</h3>
                      <p style={{ margin: 0, fontSize: '0.9rem' }}>
                        Create a quotation from the Quotations page.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                quotes.map((q) => (
                  <tr
                    key={q.id}
                    className="row-hover"
                    style={{ cursor: 'pointer' }}
                    onClick={() => void viewQuoteDetails(q)}
                  >
                    <td style={{ fontWeight: 600, color: 'var(--text-accent)' }}>{q.quote_number}</td>
                    <td>
                      <span
                        className={`badge ${
                          q.status === 'Draft'
                            ? 'badge-draft'
                            : q.status === 'Sent'
                              ? 'badge-info'
                              : q.status === 'Accepted'
                                ? 'badge-success'
                                : 'badge-danger'
                        }`}
                      >
                        {q.status}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700 }}>EGP {q.total?.toLocaleString()}</td>
                    <td>{q.validity_days} days</td>
                    <td style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)' }}>
                      {formatDateLabel(q.date_created || q.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'invoices' && (
        <div className="card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Status</th>
                <th>Total</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: 'var(--space-3xl)' }}>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        color: 'var(--text-tertiary)',
                        gap: 'var(--space-sm)',
                      }}
                    >
                      <Receipt size={48} style={{ opacity: 0.5 }} />
                      <h3 style={{ margin: 0, color: 'var(--text-secondary)' }}>No invoices yet</h3>
                      <p style={{ margin: 0, fontSize: '0.9rem' }}>
                        Invoices generated for this organization will appear here.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                invoices.map((i) => (
                  <tr
                    key={i.id}
                    className="row-hover"
                    style={{ cursor: 'pointer' }}
                    onClick={() => void viewInvoiceDetails(i)}
                  >
                    <td style={{ fontWeight: 600, color: 'var(--text-accent)' }}>{i.invoice_number}</td>
                    <td>
                      <span className={`badge ${i.status === 'Finalized' ? 'badge-success' : 'badge-warning'}`}>
                        {i.status}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700 }}>EGP {i.total_amount?.toLocaleString()}</td>
                    <td style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)' }}>
                      {new Date(i.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Org Modal */}
      <Modal isOpen={showOrgModal} onClose={() => setShowOrgModal(false)} title="Edit Organization">
        <div className="modal-body">
          <div className="form-group">
            <label>Organization Name *</label>
            <input
              className="form-input"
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
            disabled={savingOrg}
          >
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={handleOrgSubmit} disabled={savingOrg}>
            {savingOrg ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </Modal>

      {/* Add/Edit Contact Modal */}
      <Modal
        isOpen={showContactModal}
        onClose={() => setShowContactModal(false)}
        title={editingContact ? 'Edit Contact' : 'Add Contact'}
      >
        <div className="modal-body">
          <div className="form-row">
            <div className="form-group">
              <label>First Name *</label>
              <input
                className="form-input"
                value={contactForm.first_name}
                onChange={(e) => setContactForm({ ...contactForm, first_name: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Last Name *</label>
              <input
                className="form-input"
                value={contactForm.last_name}
                onChange={(e) => setContactForm({ ...contactForm, last_name: e.target.value })}
              />
            </div>
          </div>
          <div className="form-group">
            <label>Job Title / Role</label>
            <input
              className="form-input"
              placeholder="e.g. Lab Director"
              value={contactForm.role}
              onChange={(e) => setContactForm({ ...contactForm, role: e.target.value })}
            />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label>Email</label>
              <input
                className="form-input"
                type="email"
                value={contactForm.email}
                onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Phone</label>
              <input
                className="form-input"
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
              />
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginTop: 'var(--space-sm)' }}>
            <input
              type="checkbox"
              checked={contactForm.is_primary}
              onChange={(e) => setContactForm({ ...contactForm, is_primary: e.target.checked })}
            />
            <span style={{ fontSize: '0.9rem', fontWeight: 500 }}>Make this the Primary Contact</span>
          </label>
        </div>
        <div
          className="modal-footer"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <div>
            {editingContact && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setDeletingContact(editingContact)}
                disabled={savingContact}
              >
                <Trash2 size={15} /> Delete Contact
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 'var(--space-sm)' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowContactModal(false)}
              disabled={savingContact}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleContactSubmit}
              disabled={savingContact}
            >
              {savingContact ? 'Saving...' : 'Save Contact'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={!!deletingContact}
        title="Delete Contact"
        message={
          <>
            Remove{' '}
            <strong>
              {deletingContact?.first_name} {deletingContact?.last_name}
            </strong>{' '}
            from {activeOrg.name}?
          </>
        }
        confirmLabel="Delete Contact"
        loading={deleting}
        onConfirm={confirmDeleteContact}
        onCancel={() => setDeletingContact(null)}
      />

      <QuoteDetailsModal showDetails={showQuoteDetails} onClose={() => setShowQuoteDetails(null)} />
      <InvoiceDetailsModal
        showDetails={showInvoiceDetails}
        onClose={() => setShowInvoiceDetails(null)}
      />
    </div>
  )
}
