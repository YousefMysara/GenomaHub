import type { Invoice } from '../types/models'
import { DEFAULT_PAYMENT_TERMS } from './taxonomy'
import { stampLetterheadPDF, triggerPdfDownload } from './pdfHelpers'

type JsPdfWithAutoTable = InstanceType<typeof import('jspdf').jsPDF> & {
  autoTable: (options: Record<string, unknown>) => void
  lastAutoTable: { finalY: number }
}

export async function generateInvoicePDF(data: Invoice): Promise<void> {
  const { jsPDF } = await import('jspdf')
  await import('jspdf-autotable')

  const PAGE = { width: 210, height: 297 }
  const MARGINS = { top: 45, bottom: 35, left: 15, right: 15 }
  const COLORS = {
    primary: [185, 28, 28] as [number, number, number],
    textDark: [27, 27, 27] as [number, number, number],
    textMain: [40, 40, 40] as [number, number, number],
    textMuted: [100, 100, 100] as [number, number, number],
    bgBox: [248, 248, 250] as [number, number, number],
    divider: [215, 215, 220] as [number, number, number],
  }
  const FONT = { family: 'helvetica' }
  const STATUS_COLORS: Record<string, [number, number, number]> = {
    Draft: [107, 114, 128],
    Finalized: [5, 150, 105],
  }

  const doc = new jsPDF() as JsPdfWithAutoTable
  let y = MARGINS.top

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...COLORS.primary)
  doc.text('TAX INVOICE', MARGINS.left, y)

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(12)
  doc.setTextColor(...COLORS.textDark)
  doc.text(data.invoice_number || 'INV-DRAFT', PAGE.width - MARGINS.right, y, { align: 'right' })

  y += 7
  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...COLORS.textMuted)
  const dateStr = new Date(data.created_at || data.date_created || Date.now()).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
  doc.text(`Invoice Date: ${dateStr}`, MARGINS.left, y)

  const statusText = (data.status || 'Draft').toUpperCase()
  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...(STATUS_COLORS[data.status] || STATUS_COLORS.Draft))
  doc.text(statusText, PAGE.width - MARGINS.right, y, { align: 'right' })

  y += 4
  doc.setDrawColor(...COLORS.divider)
  doc.setLineWidth(0.3)
  doc.line(MARGINS.left, y, PAGE.width - MARGINS.right, y)

  y += 6
  const boxHeight = 25
  doc.setFillColor(...COLORS.bgBox)
  doc.roundedRect(MARGINS.left, y, PAGE.width - MARGINS.left - MARGINS.right, boxHeight, 2, 2, 'F')

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(7)
  doc.setTextColor(...COLORS.primary)
  doc.text('BILLED TO (CUSTOMER / ORGANIZATION)', MARGINS.left + 5, y + 5)

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(10)
  doc.setTextColor(...COLORS.textDark)
  doc.text(data.client_name || data.client?.name || 'N/A', MARGINS.left + 5, y + 11)

  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...COLORS.textMuted)

  let contactLine = ''
  if (data.contact_person) contactLine += `Attn: ${data.contact_person}`
  const emailVal = data.contact_email || data.client_email
  if (emailVal) contactLine += contactLine ? `  •  ${emailVal}` : emailVal
  const phoneVal = data.contact_phone || data.client_phone
  if (phoneVal) contactLine += contactLine ? `  •  Tel: ${phoneVal}` : `Tel: ${phoneVal}`
  if (contactLine) doc.text(contactLine, MARGINS.left + 5, y + 16)

  if (data.address) {
    const addrLines = doc.splitTextToSize(`Address: ${data.address}`, 85)
    doc.text(addrLines, PAGE.width / 2 + 5, y + 11)
  }

  y += boxHeight + 7

  const tableData = (data.lineItems || []).map((li, i) => {
    let batchInfo = '—'
    if (li.serial_number) batchInfo = `SN: ${li.serial_number}`
    else if (li.lot_number) batchInfo = `LOT: ${li.lot_number}`
    else if (li.inventory?.serial_number) batchInfo = `SN: ${li.inventory.serial_number}`
    else if (li.inventory?.lot_number) batchInfo = `LOT: ${li.inventory.lot_number}`
    else if (li.products?.item_type === 'Instrument') batchInfo = 'SN: Pending'

    const qty = Number(li.quantity || 1)
    const price = Number(li.unit_price || 0)
    const lineTotal = qty * price

    return [
      i + 1,
      li.item_code || li.products?.item_code || '',
      li.product_name || li.products?.name || '',
      batchInfo,
      qty,
      `EGP ${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      `EGP ${lineTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    ]
  })

  doc.autoTable({
    startY: y,
    head: [['#', 'Item Code', 'Description', 'Batch / Serial No.', 'Qty', 'Unit Price', 'Total Amount']],
    body: tableData,
    theme: 'grid',
    headStyles: {
      fillColor: COLORS.primary,
      textColor: [255, 255, 255],
      fontSize: 7.5,
      fontStyle: 'bold',
      halign: 'center',
      font: FONT.family,
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: COLORS.textMain,
      cellPadding: 2.2,
      font: FONT.family,
    },
    alternateRowStyles: { fillColor: [250, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { cellWidth: 26 },
      2: { cellWidth: 'auto' },
      3: { halign: 'center', cellWidth: 32 },
      4: { halign: 'center', cellWidth: 12 },
      5: { halign: 'right', cellWidth: 26 },
      6: { halign: 'right', cellWidth: 28 },
    },
    margin: { left: MARGINS.left, right: MARGINS.right, bottom: MARGINS.bottom },
  })

  y = doc.lastAutoTable.finalY + 6
  if (y + 35 > PAGE.height - MARGINS.bottom) {
    doc.addPage()
    y = MARGINS.top
  }

  const totalsX = 125
  const totalsValX = PAGE.width - MARGINS.right
  const totalAmount = Number(data.total_amount ?? 0)

  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...COLORS.textMuted)
  doc.text('Subtotal:', totalsX, y)
  doc.text(
    `EGP ${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    totalsValX,
    y,
    { align: 'right' }
  )

  y += 7
  doc.setDrawColor(...COLORS.primary)
  doc.setLineWidth(0.6)
  doc.line(totalsX - 2, y - 2, totalsValX, y - 2)

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.primary)
  doc.text('Total Due:', totalsX, y + 3)
  doc.text(
    `EGP ${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    totalsValX,
    y + 3,
    { align: 'right' }
  )

  if (data.notes) {
    y += 12
    if (y + 25 > PAGE.height - MARGINS.bottom) {
      doc.addPage()
      y = MARGINS.top
    }
    doc.setDrawColor(...COLORS.divider)
    doc.setLineWidth(0.3)
    doc.line(MARGINS.left, y - 4, PAGE.width - MARGINS.right, y - 4)

    doc.setFont(FONT.family, 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...COLORS.textDark)
    doc.text('Notes / Purchase Order Ref:', MARGINS.left, y)

    doc.setFont(FONT.family, 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...COLORS.textMuted)
    const notesLines = doc.splitTextToSize(data.notes, PAGE.width - MARGINS.left - MARGINS.right)
    doc.text(notesLines, MARGINS.left, y + 5)
    y += notesLines.length * 4 + 4
  }

  y += 10
  if (y + 28 > PAGE.height - MARGINS.bottom) {
    doc.addPage()
    y = MARGINS.top
  }

  doc.setDrawColor(...COLORS.divider)
  doc.setLineWidth(0.3)
  doc.line(MARGINS.left, y - 4, PAGE.width - MARGINS.right, y - 4)

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...COLORS.textDark)
  doc.text('Payment Terms & Bank Wire Information', MARGINS.left, y)

  const terms = data.payment_terms || DEFAULT_PAYMENT_TERMS
  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(7)
  doc.setTextColor(...COLORS.textMuted)
  const termsLines = doc.splitTextToSize(terms, PAGE.width - MARGINS.left - MARGINS.right)
  doc.text(termsLines, MARGINS.left, y + 4.5)

  const jsPdfBuffer = doc.output('arraybuffer')
  const finalBytes = await stampLetterheadPDF(jsPdfBuffer)
  triggerPdfDownload(finalBytes, `${data.invoice_number || 'Invoice'}.pdf`)
}
