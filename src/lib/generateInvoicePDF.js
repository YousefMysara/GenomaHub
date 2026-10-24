/**
 * Generates and downloads a branded PDF Invoice using the GENOMA letterhead as a background.
 *
 * HOW IT WORKS:
 * 1. Generates the invoice content using jsPDF and jspdf-autotable.
 * 2. Stamped on top of native Letterhead using pdf-lib and letterheadBase64.
 * 3. Keeps vector letterhead resolution sharp and triggers single download.
 *
 * @param {object} data - The invoice object with lineItems, client details, totals, notes, etc.
 */
export async function generateInvoicePDF(data) {
  const { jsPDF } = await import('jspdf')
  await import('jspdf-autotable')
  const { PDFDocument } = await import('pdf-lib')

  // ==========================================
  // 🎨 CONFIG: DESIGN SYSTEM & MARGINS
  // ==========================================
  const PAGE = { width: 210, height: 297 } // A4 in mm

  const MARGINS = {
    top: 45,       // Below letterhead header
    bottom: 35,    // Above letterhead footer
    left: 15,      // Left margin
    right: 15,     // Right margin
  }

  const COLORS = {
    primary: [185, 28, 28],          // Brand red (headings, total, table headers)
    textDark: [27, 27, 27],          // Primary dark for headings
    textMain: [40, 40, 40],          // Body text
    textMuted: [100, 100, 100],      // Secondary / metadata
    bgBox: [248, 248, 250],          // Card / box background
    divider: [215, 215, 220],        // Divider lines
  }

  const FONT = {
    family: 'helvetica',
  }

  const STATUS_COLORS = {
    Draft: [107, 114, 128],       // Neutral Grey
    Finalized: [5, 150, 105],     // Success Green
  }

  const getStatusColor = (status) => STATUS_COLORS[status] || STATUS_COLORS.Draft

  // ==========================================
  // 📄 STEP 1: Generate jsPDF Document
  // ==========================================
  const doc = new jsPDF()

  // ── "INVOICE" Title & Invoice Number ──────────────────────
  let y = MARGINS.top

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...COLORS.primary)
  doc.text('TAX INVOICE', MARGINS.left, y)

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(12)
  doc.setTextColor(...COLORS.textDark)
  doc.text(data.invoice_number || 'INV-DRAFT', PAGE.width - MARGINS.right, y, { align: 'right' })

  // ── Date & Status Row ────────────────────────────────────
  y += 7
  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...COLORS.textMuted)
  const dateStr = new Date(data.created_at || data.date_created || Date.now()).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  })
  doc.text(`Invoice Date: ${dateStr}`, MARGINS.left, y)

  const statusText = (data.status || 'Draft').toUpperCase()
  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...getStatusColor(data.status))
  doc.text(statusText, PAGE.width - MARGINS.right, y, { align: 'right' })

  // ── Divider ───────────────────────────────────────────────
  y += 4
  doc.setDrawColor(...COLORS.divider)
  doc.setLineWidth(0.3)
  doc.line(MARGINS.left, y, PAGE.width - MARGINS.right, y)

  // ── Billed To Info Box ────────────────────────────────────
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
  if (data.contact_email || data.email || data.client_email) {
    const emailVal = data.contact_email || data.email || data.client_email
    contactLine += contactLine ? `  •  ${emailVal}` : emailVal
  }
  if (data.contact_phone || data.phone || data.client_phone) {
    const phoneVal = data.contact_phone || data.phone || data.client_phone
    contactLine += contactLine ? `  •  Tel: ${phoneVal}` : `Tel: ${phoneVal}`
  }

  if (contactLine) {
    doc.text(contactLine, MARGINS.left + 5, y + 16)
  }

  if (data.address) {
    const addrLines = doc.splitTextToSize(`Address: ${data.address}`, 85)
    doc.text(addrLines, PAGE.width / 2 + 5, y + 11)
  }

  // ── Line Items Table ──────────────────────────────────────
  y += boxHeight + 7

  const tableData = (data.lineItems || []).map((li, i) => {
    // Resolve batch / serial info for medical lab traceability
    let batchInfo = '—'
    if (li.serial_number) {
      batchInfo = `SN: ${li.serial_number}`
    } else if (li.lot_number) {
      batchInfo = `LOT: ${li.lot_number}`
    } else if (li.lot_or_serial) {
      batchInfo = li.lot_or_serial
    } else if (li.inventory?.serial_number) {
      batchInfo = `SN: ${li.inventory.serial_number}`
    } else if (li.inventory?.lot_number) {
      batchInfo = `LOT: ${li.inventory.lot_number}`
    } else if (li.products?.item_type === 'Instrument') {
      batchInfo = 'SN: Pending'
    }

    const qty = parseInt(li.quantity || 1, 10)
    const price = parseFloat(li.unit_price || 0)
    const lineTotal = qty * price

    return [
      i + 1,
      li.item_code || li.products?.item_code || '',
      li.product_name || li.products?.name || li.name || '',
      batchInfo,
      qty,
      `EGP ${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      `EGP ${lineTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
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

  // ── Totals Section ────────────────────────────────────────
  y = doc.lastAutoTable.finalY + 6

  if (y + 35 > PAGE.height - MARGINS.bottom) {
    doc.addPage()
    y = MARGINS.top
  }

  const totalsX = 125
  const totalsValX = PAGE.width - MARGINS.right
  const totalAmount = parseFloat(data.total_amount ?? data.total ?? 0)

  // Subtotal line
  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...COLORS.textMuted)
  doc.text('Subtotal:', totalsX, y)
  doc.text(`EGP ${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, totalsValX, y, { align: 'right' })

  // Total line with separator
  y += 7
  doc.setDrawColor(...COLORS.primary)
  doc.setLineWidth(0.6)
  doc.line(totalsX - 2, y - 2, totalsValX, y - 2)

  doc.setFont(FONT.family, 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.primary)
  doc.text('Total Due:', totalsX, y + 3)
  doc.text(`EGP ${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, totalsValX, y + 3, { align: 'right' })

  // ── Notes / PO Reference Section ──────────────────────────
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
    y += (notesLines.length * 4) + 4
  }

  // ── Payment Terms & Bank Wire Details ─────────────────────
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

  const defaultTerms = data.payment_terms || 
    'Payment due within 30 days of invoice date.\nPlease remit wire transfer to: Genoma Diagnostic Solutions | Bank: Commercial International Bank (CIB) Egypt | Account: EGP-0102938475 | IBAN: EG380010000000000102938475'

  doc.setFont(FONT.family, 'normal')
  doc.setFontSize(7)
  doc.setTextColor(...COLORS.textMuted)
  const termsLines = doc.splitTextToSize(defaultTerms, PAGE.width - MARGINS.left - MARGINS.right)
  doc.text(termsLines, MARGINS.left, y + 4.5)

  // Get raw jsPDF output as arraybuffer
  const jsPdfBuffer = doc.output('arraybuffer')

  // ==========================================
  // 📄 STEP 2: Stamp Content onto Vector Letterhead
  // ==========================================
  let finalBytes

  try {
    const { letterheadBase64 } = await import('./letterheadBase64')
    const binaryString = atob(letterheadBase64)
    const len = binaryString.length
    const bytes = new Uint8Array(len)
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i)
    }

    const finalDoc = await PDFDocument.load(bytes)
    const contentDoc = await PDFDocument.load(jsPdfBuffer)
    const contentPages = contentDoc.getPageCount()

    for (let i = 0; i < contentPages; i++) {
      let targetPage
      if (i === 0) {
        targetPage = finalDoc.getPages()[0]
      } else {
        const [extraPage] = await finalDoc.copyPages(
          await PDFDocument.load(bytes), [0]
        )
        finalDoc.addPage(extraPage)
        targetPage = finalDoc.getPages()[i]
      }

      const [contentXObj] = await finalDoc.embedPdf(contentDoc, [i])
      targetPage.drawPage(contentXObj)
    }

    finalBytes = await finalDoc.save()
  } catch (err) {
    console.warn('Letterhead merge failed — downloading content without letterhead:', err)
    finalBytes = jsPdfBuffer
  }

  // ==========================================
  // 📥 STEP 3: Trigger Clean Single Download
  // ==========================================
  const blob = new Blob([finalBytes], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${data.invoice_number || 'Invoice'}.pdf`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
