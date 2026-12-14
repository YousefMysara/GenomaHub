import { supabase } from '../lib/supabase'
import type { Contact, Invoice, Lead, LeadActivity, PipelineStage, Quotation } from '../types/models'

export type PipelineQuoteOption = Pick<Quotation, 'id' | 'quote_number' | 'total' | 'status'> & {
  client_id?: string | null
}

export type PipelineInvoiceOption = Pick<
  Invoice,
  'id' | 'invoice_number' | 'total_amount' | 'status'
> & {
  client_id?: string | null
}

export interface PipelineBundle {
  leads: Lead[]
  stages: PipelineStage[]
  contacts: Contact[]
  quotes: PipelineQuoteOption[]
  invoices: PipelineInvoiceOption[]
}

const OPTIONAL_LEAD_COLUMNS = ['closed_at', 'lost_reason', 'next_follow_up_date', 'next_action']

function stripOptionalColumns(payload: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...payload }
  for (const col of OPTIONAL_LEAD_COLUMNS) {
    delete copy[col]
  }
  return copy
}

function isMissingColumnError(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false
  return (
    error.code === 'PGRST204' ||
    Boolean(error.message?.includes('column') && error.message?.includes('schema cache'))
  )
}

export async function fetchPipelineBundle(): Promise<PipelineBundle> {
  const [leadsRes, stagesRes, contactsRes, quotesRes, invoicesRes] = await Promise.all([
    supabase
      .from('leads')
      .select(
        '*, clients(name, id), contacts(first_name, last_name), quotations(id, quote_number, total, status), invoices(id, invoice_number, total_amount, status)'
      )
      .order('updated_at', { ascending: false }),
    supabase.from('pipeline_stages').select('*').order('position'),
    supabase.from('contacts').select('*, clients(name)').order('first_name'),
    supabase
      .from('quotations')
      .select('id, quote_number, total, status, client_id')
      .order('quote_number', { ascending: false }),
    supabase
      .from('invoices')
      .select('id, invoice_number, total_amount, status, client_id')
      .order('invoice_number', { ascending: false }),
  ])

  const firstErr =
    leadsRes.error || stagesRes.error || contactsRes.error || quotesRes.error || invoicesRes.error
  if (firstErr) throw firstErr

  return {
    leads: (leadsRes.data || []) as Lead[],
    stages: (stagesRes.data || []) as PipelineStage[],
    contacts: (contactsRes.data || []) as Contact[],
    quotes: (quotesRes.data || []) as PipelineQuoteOption[],
    invoices: (invoicesRes.data || []) as PipelineInvoiceOption[],
  }
}

export async function fetchLeadActivities(leadId: string): Promise<LeadActivity[]> {
  const { data, error } = await supabase
    .from('lead_activities')
    .select('*')
    .eq('lead_id', leadId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data || []) as LeadActivity[]
}

export interface LeadWritePayload {
  title: string
  client_id?: string | null
  contact_id: string
  status?: string
  priority: string
  source?: string | null
  expected_value?: number | null
  expected_close_date?: string | null
  assigned_to?: string | null
  notes?: string | null
  next_follow_up_date?: string | null
  next_action?: string | null
  closed_at?: string | null
  lost_reason?: string | null
}

export async function createLeadRecord(payload: LeadWritePayload): Promise<Lead> {
  const fullPayload = { ...payload }
  let res = await supabase.from('leads').insert([fullPayload]).select('*').single()

  if (isMissingColumnError(res.error)) {
    res = await supabase
      .from('leads')
      .insert([stripOptionalColumns(fullPayload)])
      .select('*')
      .single()
  }

  if (res.error || !res.data) throw res.error || new Error('Failed to create lead')
  const created = res.data as Lead

  await supabase.from('lead_activities').insert([
    {
      lead_id: created.id,
      type: 'Status Change',
      content: `Lead created in stage "${created.status}"`,
      created_by: payload.assigned_to || 'System',
    },
  ])

  return created
}

export async function updateLeadRecord(
  leadId: string,
  patch: Partial<LeadWritePayload>
): Promise<void> {
  const fullPatch = { ...patch, updated_at: new Date().toISOString() }
  let { error } = await supabase.from('leads').update(fullPatch).eq('id', leadId)

  if (isMissingColumnError(error)) {
    const fallback = stripOptionalColumns(fullPatch)
    const retry = await supabase.from('leads').update(fallback).eq('id', leadId)
    error = retry.error
  }

  if (error) throw error
}

export async function deleteLeadRecord(leadId: string): Promise<void> {
  // Clean up activities explicitly in case ON DELETE CASCADE migration hasn't been applied
  await supabase.from('lead_activities').delete().eq('lead_id', leadId)
  const { error } = await supabase.from('leads').delete().eq('id', leadId)
  if (error) throw error
}

export async function createQuickOrgAndContact(input: {
  orgName: string
  orgType: string
  firstName: string
  lastName: string
  email?: string
  phone?: string
}): Promise<Contact> {
  const { data: org, error: orgErr } = await supabase
    .from('clients')
    .insert([{ name: input.orgName.trim(), type: input.orgType || 'Private Laboratory' }])
    .select('id, name')
    .single()
  if (orgErr || !org) throw orgErr || new Error('Failed to create organization')

  const { data: contact, error: contactErr } = await supabase
    .from('contacts')
    .insert([
      {
        client_id: org.id,
        first_name: input.firstName.trim(),
        last_name: input.lastName.trim(),
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        is_primary: true,
      },
    ])
    .select('*, clients(name)')
    .single()
  if (contactErr || !contact) throw contactErr || new Error('Failed to create contact')

  return contact as Contact
}

export async function logLeadActivity(
  leadId: string,
  type: string,
  content: string,
  createdBy = 'Team'
): Promise<void> {
  const { error } = await supabase.from('lead_activities').insert([
    {
      lead_id: leadId,
      type,
      content: content.trim(),
      created_by: createdBy.trim() || 'Team',
    },
  ])
  if (error) throw error
}

export async function linkQuoteToLead(
  leadId: string,
  quoteId: string | null,
  quoteNumber?: string
): Promise<void> {
  const { error } = await supabase
    .from('leads')
    .update({ quotation_id: quoteId, updated_at: new Date().toISOString() })
    .eq('id', leadId)
  if (error) throw error

  if (quoteId && quoteNumber) {
    await logLeadActivity(leadId, 'Link', `Linked Quote: ${quoteNumber}`, 'System')
  }
}

export async function linkInvoiceToLead(
  leadId: string,
  invoiceId: string | null,
  invoiceNumber?: string
): Promise<void> {
  const { error } = await supabase
    .from('leads')
    .update({ invoice_id: invoiceId, updated_at: new Date().toISOString() })
    .eq('id', leadId)
  if (error) throw error

  if (invoiceId && invoiceNumber) {
    await logLeadActivity(leadId, 'Link', `Linked Invoice: ${invoiceNumber}`, 'System')
  }
}
