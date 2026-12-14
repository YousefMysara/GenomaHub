import { supabase } from '../lib/supabase'
import type { Contact, Invoice, InvoiceItem, Quotation, QuoteLineItem } from '../types/models'

/**
 * Loads a quotation with client, primary/assigned contact, and line items.
 * Shared across Quotations, OrganizationDetails, and SalesPipeline deep-links.
 */
export async function fetchEnrichedQuote(quoteId: string): Promise<Quotation | null> {
  const [{ data: quote, error: quoteErr }, { data: lines, error: linesErr }] = await Promise.all([
    supabase
      .from('quotations')
      .select('*, clients(name, address), contacts(first_name, last_name, email, phone)')
      .eq('id', quoteId)
      .single(),
    supabase
      .from('quote_line_items')
      .select('*, products(name, item_code, item_type)')
      .eq('quote_id', quoteId),
  ])

  if (quoteErr || !quote) {
    if (quoteErr) console.error('Failed to load quotation details:', quoteErr)
    return null
  }
  if (linesErr) console.error('Failed to load quotation line items:', linesErr)

  let primaryContact: Partial<Contact> = (quote.contacts as Partial<Contact> | null) || {}
  if (!quote.contacts && quote.client_id) {
    const { data: contacts } = await supabase
      .from('contacts')
      .select('first_name, last_name, email, phone')
      .eq('client_id', quote.client_id)
      .order('is_primary', { ascending: false })
      .limit(1)
    primaryContact = contacts?.[0] || {}
  }

  const mappedLines: QuoteLineItem[] = (lines || []).map((li: QuoteLineItem) => ({
    ...li,
    product_name: li.products?.name,
    item_code: li.products?.item_code,
    item_type: li.products?.item_type,
  }))

  return {
    ...(quote as Quotation),
    client_name: quote.clients?.name,
    contact_person: primaryContact.first_name
      ? `${primaryContact.first_name} ${primaryContact.last_name || ''}`.trim()
      : '',
    email: primaryContact.email || null,
    address: quote.clients?.address || null,
    lineItems: mappedLines,
  }
}

/**
 * Loads an invoice with organization details, primary contact, payment terms, and line items.
 * Shared across Invoices, OrganizationDetails, and SalesPipeline deep-links.
 */
export async function fetchEnrichedInvoice(invoice: Invoice): Promise<Invoice> {
  const [linesRes, clientRes, contactRes, termsRes] = await Promise.all([
    supabase
      .from('invoice_items')
      .select('*, products(name, item_code, item_type), inventory(lot_number, serial_number, expiry_date)')
      .eq('invoice_id', invoice.id),
    invoice.client_id
      ? supabase
          .from('clients')
          .select('name, address, email, phone')
          .eq('id', invoice.client_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    invoice.client_id
      ? supabase
          .from('contacts')
          .select('first_name, last_name, email, phone, is_primary')
          .eq('client_id', invoice.client_id)
          .order('is_primary', { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from('settings').select('value').eq('key', 'payment_terms').maybeSingle(),
  ])

  const clientData = clientRes.data
  const contactData = contactRes.data
  const paymentTerms = termsRes.data?.value || null

  const mappedLines: InvoiceItem[] = (linesRes.data || []).map((li: InvoiceItem) => ({
    ...li,
    product_name: li.products?.name,
    item_code: li.products?.item_code,
    item_type: li.products?.item_type,
    lot_number: li.inventory?.lot_number,
    serial_number: li.inventory?.serial_number,
    expiry_date: li.inventory?.expiry_date,
  }))

  return {
    ...invoice,
    client_name: clientData?.name || invoice.client?.name || 'Customer',
    address: clientData?.address || '',
    client_email: clientData?.email || '',
    client_phone: clientData?.phone || '',
    contact_person: contactData
      ? `${contactData.first_name || ''} ${contactData.last_name || ''}`.trim()
      : '',
    contact_email: contactData?.email || '',
    contact_phone: contactData?.phone || '',
    payment_terms: paymentTerms,
    lineItems: mappedLines,
  }
}
