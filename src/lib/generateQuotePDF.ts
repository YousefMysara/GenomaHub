import type { Quotation } from '../types/models'
import { stampLetterheadPDF, triggerPdfDownload } from './pdfHelpers'

type JsPdfWithAutoTable = InstanceType<typeof import('jspdf').jsPDF> & {
  autoTable: (options: Record<string, unknown>) => void
  lastAutoTable: { finalY: number }
}

export async function generateQuotePDF(data: Quotation): Promise<void> {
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
    discount: [220, 38, 38] as [number, number, number],
    divider: [200, 200, 200] as [number, number, number],
  }
  const FONT = { family: 'helvetica' }
  const STATUS_COLORS: Record<string, [number, number, number]> = {
    Draft: [107, 114, 128],
    Sent: [37, 99, 235],
    Accepted: [5, 150, 105],
    Rejected: [220, 38, 38],
  }

  const doc = new jsPDF() as JsPdfWithAutoTable
  let y = MARGINS.top

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...COLORS.primary)
  doc.text('QUOTATION', MARGINS.left, y)

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(12)
  doc.setTextColor(...COLORS.textDark)
  doc.text(data.quote_number || 'DRAFT', PAGE.width - MARGINS.right, y, { align: 'right' })

  y += 7
  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...COLORS.textMuted)
  const dateStr = new Date(data.created_at || data.date_created || Date.now()).toLocaleDateString()
  doc.text(`Date: ${dateStr}  |  Validity: ${data.validity_days || 30} days`, MARGINS.left, y)

  const statusText = data.status || 'Draft'
  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...(STATUS_COLORS[statusText] || STATUS_COLORS.Draft))
  doc.text(statusText.toUpperCase(), PAGE.width - MARGINS.right, y, { align: 'right' })

  y += 4
  doc.setDrawColor(...COLORS.divider)
  doc.setLineWidth(0.3)
  doc.line(MARGINS.left, y, PAGE.width - MARGINS.right, y)

  y += 7
  doc.setFillColor(...COLORS.bgBox)
  doc.roundedRect(MARGINS.left, y - 4, PAGE.width - MARGINS.left - MARGINS.right, 22, 2, 2, 'F')

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(7)
  doc.setTextColor(...COLORS.primary)
  doc.text('BILLED TO', MARGINS.left + 5, y + 1)

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(10)
  doc.setTextColor(...COLORS.textDark)
  doc.text(data.client_name || 'N/A', MARGINS.left + 5, y + 7)

  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...COLORS.textMuted)
  if (data.contact_person) doc.text(`Attn: ${data.contact_person}`, MARGINS.left + 5, y + 12)
  if (data.email) doc.text(data.email, MARGINS.left + 5, y + 16)

  if (data.address) {
    const addrLines = doc.splitTextToSize(data.address, 80)
    doc.text(addrLines, PAGE.width / 2, y + 7)
  }

  y += 28

  const tableData = (data.lineItems || []).map((li, i) => [
    i + 1,
    li.item_code || '',
    li.product_name || '',
    li.quantity,
    `EGP ${Number(li.quoted_price || 0).toLocaleString()}`,
    li.discount_percent > 0 ? `${li.discount_percent}%` : '—',
    `EGP ${Number(li.line_total || 0).toLocaleString()}`,
  ])

  doc.autoTable({
    startY: y,
    head: [['#', 'Code', 'Description', 'Qty', 'Unit Price', 'Disc.', 'Total']],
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
      cellPadding: 2,
      font: FONT.family,
    },
    alternateRowStyles: { fillColor: [250, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { cellWidth: 24 },
      2: { cellWidth: 'auto' },
      3: { halign: 'center', cellWidth: 12 },
      4: { halign: 'right', cellWidth: 26 },
      5: { halign: 'center', cellWidth: 14 },
      6: { halign: 'right', cellWidth: 26 },
    },
    margin: { left: MARGINS.left, right: MARGINS.right, bottom: MARGINS.bottom },
  })

  y = doc.lastAutoTable.finalY + 6
  if (y + 30 > PAGE.height - MARGINS.bottom) {
    doc.addPage()
    y = MARGINS.top
  }

  const totalsX = 130
  const totalsValX = PAGE.width - MARGINS.right

  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...COLORS.textMuted)
  doc.text('Subtotal:', totalsX, y)
  doc.text(`EGP ${(data.subtotal || 0).toLocaleString()}`, totalsValX, y, { align: 'right' })

  if (data.discount_percent > 0) {
    y += 6
    doc.setTextColor(...COLORS.discount)
    doc.text(`Discount (${data.discount_percent}%):`, totalsX, y)
    doc.text(
      `-EGP ${(((data.subtotal || 0) * data.discount_percent) / 100).toLocaleString()}`,
      totalsValX,
      y,
      { align: 'right' }
    )
  }

  y += 8
  doc.setDrawColor(...COLORS.primary)
  doc.setLineWidth(0.5)
  doc.line(totalsX - 2, y - 3, totalsValX, y - 3)
  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.primary)
  doc.text('Total:', totalsX, y + 2)
  doc.text(`EGP ${(data.total || 0).toLocaleString()}`, totalsValX, y + 2, { align: 'right' })

  if (data.terms_conditions) {
    y += 14
    if (y + 20 > PAGE.height - MARGINS.bottom) {
      doc.addPage()
      y = MARGINS.top
    }
    doc.setDrawColor(...COLORS.divider)
    doc.setLineWidth(0.3)
    doc.line(MARGINS.left, y - 4, PAGE.width - MARGINS.right, y - 4)

    doc.setFont(FONT.family, 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...COLORS.textDark)
    doc.text('Terms & Conditions', MARGINS.left, y)

    doc.setFont(FONT.family, 'normal')
    doc.setFontSize(7)
    doc.setTextColor(...COLORS.textMuted)
    const termsLines = doc.splitTextToSize(
      data.terms_conditions,
      PAGE.width - MARGINS.left - MARGINS.right
    )
    doc.text(termsLines, MARGINS.left, y + 5)
  }

  const jsPdfBuffer = doc.output('arraybuffer')
  const finalBytes = await stampLetterheadPDF(jsPdfBuffer)
  triggerPdfDownload(finalBytes, `${data.quote_number || 'Quotation'}.pdf`)
}
