export type CurrencyCode = 'EGP' | 'USD' | 'EUR'

export type ProductCategory =
  | 'Capital Equipment'
  | 'Reagents'
  | 'Consumables'
  | 'Software'
  | 'Services'

export type ItemType =
  | 'Instrument'
  | 'Spare Parts'
  | 'Kit'
  | 'Chemical'
  | 'Control'
  | 'Labware'
  | 'General'
  | 'License'
  | 'Maintenance'
  | 'Training'

export type InventoryStatus =
  | 'Available'
  | 'Reserved'
  | 'In Use'
  | 'Sold'
  | 'Quarantined'
  | 'Expired'
  | 'Removed'

export type QuoteStatus = 'Draft' | 'Sent' | 'Accepted' | 'Rejected'
export type InvoiceStatus = 'Draft' | 'Finalized'
export type LeadPriority = 'Low' | 'Medium' | 'High' | 'Urgent'
export type OrgType = 'Hospital' | 'Private Laboratory' | 'Research Center' | 'Academic'

export interface Brand {
  id: string
  name: string
  description?: string | null
  logo_url?: string | null
  website?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  notes?: string | null
  created_at?: string
}

export interface Product {
  id: string
  item_code: string
  name: string
  brand_id?: string | null
  category: ProductCategory | string
  item_type: ItemType | string
  description?: string | null
  base_price: number
  currency?: CurrencyCode | string | null
  original_base_price?: number | null
  datasheet_url?: string | null
  storage_conditions?: string | null
  track_stock: boolean
  uom?: string | null
  purity_grade?: string | null
  hazmat_class?: string | null
  power_requirements?: string | null
  dimensions?: string | null
  weight?: string | null
  warranty_period?: string | null
  packaging_size?: string | null
  sterility?: boolean | null
  license_type?: string | null
  delivery_method?: string | null
  reorder_level: number
  created_at?: string
  updated_at?: string
  brand?: Pick<Brand, 'name' | 'logo_url'> | Brand | null
  brands?: Pick<Brand, 'name' | 'logo_url'> | null
}

export interface InventoryBatch {
  id: string
  product_id: string
  quantity: number
  location?: string | null
  lot_number?: string | null
  serial_number?: string | null
  expiry_date?: string | null
  status: InventoryStatus | string
  sold_to_client?: string | null
  sold_date?: string | null
  cost_price?: number | null
  supplier?: string | null
  po_number?: string | null
  next_calibration_date?: string | null
  loaned_to_client?: string | null
  loan_return_date?: string | null
  notes?: string | null
  updated_at?: string | null
}

export interface InventoryMovement {
  id: string
  inventory_id?: string | null
  product_id: string
  movement_type: string
  quantity_delta: number
  previous_qty?: number | null
  new_qty?: number | null
  from_location?: string | null
  to_location?: string | null
  reason?: string | null
  reference_number?: string | null
  created_at: string
}

export interface Client {
  id: string
  name: string
  type: OrgType | string
  contact_person?: string | null
  email?: string | null
  phone?: string | null
  address?: string | null
  created_at: string
  contacts?: Array<{ count: number }>
}

export interface Contact {
  id: string
  client_id: string
  first_name: string
  last_name: string
  email?: string | null
  phone?: string | null
  role?: string | null
  is_primary: boolean
  created_at?: string
  clients?: Pick<Client, 'name'> | null
}

export interface QuoteLineItem {
  id?: string
  quote_id?: string
  product_id: string
  product_name?: string
  item_code?: string
  item_type?: string
  quantity: number
  quoted_price: number
  discount_percent: number
  line_total?: number
  products?: Pick<Product, 'name' | 'item_code' | 'item_type' | 'base_price'> | null
}

export interface Quotation {
  id: string
  quote_number: string
  client_id?: string | null
  contact_id?: string | null
  date_created?: string
  created_at?: string
  validity_days: number
  status: QuoteStatus | string
  terms_conditions?: string | null
  subtotal: number
  discount_percent: number
  total: number
  notes?: string | null
  clients?: Pick<Client, 'name' | 'address'> | null
  contacts?: Pick<Contact, 'first_name' | 'last_name' | 'email' | 'phone'> | null
  client_name?: string
  contact_name?: string
  contact_person?: string
  email?: string | null
  address?: string | null
  lineItems?: QuoteLineItem[]
}

export interface InvoiceItem {
  id?: string
  invoice_id?: string
  inventory_id: string
  product_id: string
  quantity: number
  unit_price: number
  products?: Pick<Product, 'name' | 'item_code' | 'item_type'> | null
  inventory?: Pick<InventoryBatch, 'lot_number' | 'serial_number' | 'quantity' | 'expiry_date'> | null
  product_name?: string
  item_code?: string
  item_type?: string
  lot_number?: string | null
  serial_number?: string | null
  expiry_date?: string | null
}

export interface Invoice {
  id: string
  invoice_number: string
  client_id?: string | null
  invoice_date?: string
  created_at: string
  date_created?: string
  notes?: string | null
  total_amount: number
  status: InvoiceStatus | string
  client?: Pick<Client, 'name' | 'address' | 'email' | 'phone'> | Client | null
  client_name?: string
  address?: string
  client_email?: string
  client_phone?: string
  contact_person?: string
  contact_email?: string
  contact_phone?: string
  payment_terms?: string | null
  lineItems?: InvoiceItem[]
}

export type StageType = 'open' | 'won' | 'lost'

export interface PipelineStage {
  id: string
  name: string
  position: number
  color: string
  stage_type?: StageType | string
  probability?: number
  created_at?: string
}

export interface Lead {
  id: string
  title: string
  client_id?: string | null
  contact_id?: string | null
  status: string
  priority: LeadPriority | string
  source?: string | null
  expected_value?: number | null
  expected_close_date?: string | null
  assigned_to?: string | null
  quotation_id?: string | null
  invoice_id?: string | null
  notes?: string | null
  closed_at?: string | null
  lost_reason?: string | null
  next_follow_up_date?: string | null
  next_action?: string | null
  created_at?: string
  updated_at?: string
  clients?: Pick<Client, 'id' | 'name'> | null
  contacts?: Pick<Contact, 'first_name' | 'last_name'> | null
  quotations?: Pick<Quotation, 'id' | 'quote_number' | 'total' | 'status'> | null
  invoices?: Pick<Invoice, 'id' | 'invoice_number' | 'total_amount' | 'status'> | null
}

export interface LeadActivity {
  id: string
  lead_id: string
  type: string
  content: string
  created_by?: string | null
  metadata?: Record<string, unknown> | null
  created_at: string
}

export interface CriticalAlertRow {
  alert_key: string
  alert_type: 'low_stock' | 'expiring' | 'expired'
  product_id: string
  product_name: string
  item_code: string
  item_type: string
  inventory_id?: string | null
  lot_number?: string | null
  serial_number?: string | null
  quantity: number
  reorder_level: number
  expiry_date?: string | null
  days_until_expiry?: number | null
  urgency: string
}

export interface FxRates {
  USD_to_EGP: number
  EUR_to_EGP: number
}
