import { describe, expect, it, vi, beforeEach } from 'vitest'
import { generateQuotePDF } from '../generateQuotePDF'
import { generateInvoicePDF } from '../generateInvoicePDF'
import type { Invoice, Quotation } from '../../types/models'

const mockText = vi.fn()
const mockLine = vi.fn()
const mockRoundedRect = vi.fn()
const mockAutoTable = vi.fn()
const mockAddPage = vi.fn()

vi.mock('jspdf', () => ({
  jsPDF: vi.fn().mockImplementation(function (this: Record<string, unknown>) {
    this.setFont = vi.fn()
    this.setFontSize = vi.fn()
    this.setTextColor = vi.fn()
    this.setDrawColor = vi.fn()
    this.setFillColor = vi.fn()
    this.setLineWidth = vi.fn()
    this.text = mockText
    this.line = mockLine
    this.roundedRect = mockRoundedRect
    this.splitTextToSize = (str: string) => [str]
    this.addPage = mockAddPage
    this.autoTable = mockAutoTable
    this.lastAutoTable = { finalY: 120 }
    this.output = () => new ArrayBuffer(16)
  }),
}))

vi.mock('jspdf-autotable', () => ({}))

vi.mock('../pdfHelpers', () => ({
  stampLetterheadPDF: vi.fn(async (buf: ArrayBuffer) => buf),
  triggerPdfDownload: vi.fn(),
}))

describe('PDF generation smoke tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('generates a quotation PDF without throwing', async () => {
    const quote: Quotation = {
      id: 'q1',
      quote_number: 'QT-2026-1001',
      validity_days: 30,
      status: 'Draft',
      subtotal: 5000,
      discount_percent: 10,
      total: 4500,
      client_name: 'Cairo Lab',
      lineItems: [
        {
          product_id: 'p1',
          item_code: 'KIT-01',
          product_name: 'PCR Kit',
          quantity: 2,
          quoted_price: 2500,
          discount_percent: 0,
          line_total: 5000,
        },
      ],
    }

    await expect(generateQuotePDF(quote)).resolves.toBeUndefined()
    expect(mockAutoTable).toHaveBeenCalledTimes(1)
  })

  it('generates an invoice PDF without throwing', async () => {
    const invoice: Invoice = {
      id: 'inv1',
      invoice_number: 'INV-1001',
      created_at: '2026-12-01T00:00:00Z',
      total_amount: 10000,
      status: 'Finalized',
      client_name: 'Cairo Lab',
      lineItems: [
        {
          inventory_id: 'b1',
          product_id: 'p1',
          item_code: 'INST-01',
          product_name: 'Analyzer X',
          item_type: 'Instrument',
          serial_number: 'SN-999',
          quantity: 1,
          unit_price: 10000,
        },
      ],
    }

    await expect(generateInvoicePDF(invoice)).resolves.toBeUndefined()
    expect(mockAutoTable).toHaveBeenCalledTimes(1)
  })
})
