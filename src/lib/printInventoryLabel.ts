import { jsPDF } from 'jspdf'
import { triggerPdfDownload } from './pdfHelpers'

// Subset of Code-39 encoding patterns (1 = wide, 0 = narrow, alternating bar/space starting with bar)
const CODE39_MAP: Record<string, string> = {
  '0': '000110100',
  '1': '100100001',
  '2': '001100001',
  '3': '101100000',
  '4': '000110001',
  '5': '100110000',
  '6': '001110000',
  '7': '000100101',
  '8': '100100100',
  '9': '001100100',
  A: '100001001',
  B: '001001001',
  C: '101001000',
  D: '000011001',
  E: '100011000',
  F: '001011000',
  G: '000001101',
  H: '100001100',
  I: '001001100',
  J: '000011100',
  K: '100000011',
  L: '001000011',
  M: '101000010',
  N: '000010011',
  O: '100010010',
  P: '001010010',
  Q: '000000111',
  R: '100000110',
  S: '001000110',
  T: '000010110',
  U: '110000001',
  V: '011000001',
  W: '111000000',
  X: '010010001',
  Y: '110010000',
  Z: '011010000',
  '-': '010000101',
  '.': '110000100',
  ' ': '011000100',
  '$': '010101000',
  '/': '010100010',
  '+': '010001010',
  '%': '000101010',
  '*': '010010100',
}

function drawCode39(
  doc: jsPDF,
  rawValue: string,
  startX: number,
  startY: number,
  maxWidth: number,
  height: number
): void {
  const sanitized = rawValue
    .toUpperCase()
    .split('')
    .filter((ch) => ch !== '*' && Boolean(CODE39_MAP[ch]))
    .join('')
  const encodedText = `*${sanitized || 'GENOMA'}*`

  // Calculate total units (each char = 9 elements + 1 inter-char narrow space; 3 wide elements = +3*1.5)
  const narrow = Math.min(0.7, maxWidth / (encodedText.length * 14))
  const wide = narrow * 2.4
  let cursorX = startX

  doc.setFillColor(17, 24, 39)
  for (let c = 0; c < encodedText.length; c++) {
    const pattern = CODE39_MAP[encodedText[c]] || CODE39_MAP['-']
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === '1' ? wide : narrow
      if (i % 2 === 0) {
        doc.rect(cursorX, startY, w, height, 'F')
      }
      cursorX += w
    }
    cursorX += narrow // inter-character gap
  }
}

export interface InventoryLabelData {
  productName: string
  itemCode: string
  brandName?: string | null
  isSerial: boolean
  trackingCode: string
  quantity: number
  location?: string | null
  expiryDate?: string | null
  storageConditions?: string | null
}

/**
 * Generate a 100mm x 58mm warehouse / lab sticker PDF with a scannable Code-39 barcode.
 */
export function downloadInventoryLabelPDF(label: InventoryLabelData): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [100, 58],
  })

  // Outer border
  doc.setDrawColor(209, 213, 219)
  doc.setLineWidth(0.4)
  doc.roundedRect(2.5, 2.5, 95, 53, 2, 2)

  // Header strip
  doc.setFillColor(15, 23, 42)
  doc.rect(2.5, 2.5, 95, 9, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.text('GENOMA DIAGNOSTIC SOLUTIONS', 5.5, 8.2)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.text(label.itemCode || '', 94.5, 8.2, { align: 'right' })

  // Product name
  doc.setTextColor(17, 24, 39)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  const titleLines = doc.splitTextToSize(label.productName, 90)
  doc.text(titleLines.slice(0, 2), 5.5, 16.5)

  // Metadata row
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(75, 85, 99)
  const metaParts = [
    label.brandName ? `Brand: ${label.brandName}` : null,
    label.location ? `Loc: ${label.location}` : null,
    label.storageConditions ? `Storage: ${label.storageConditions}` : null,
  ].filter(Boolean)
  doc.text(metaParts.join('  |  ') || 'Standard Storage', 5.5, 26)

  // Key tracking box (SN/LOT, Qty, Expiry)
  doc.setFillColor(243, 244, 246)
  doc.rect(5.5, 28.5, 89, 8.5, 'F')
  doc.setTextColor(17, 24, 39)
  doc.setFont('courier', 'bold')
  doc.setFontSize(8.5)
  const prefix = label.isSerial ? 'SN' : 'LOT'
  doc.text(`${prefix}: ${label.trackingCode || 'N/A'}`, 7.5, 34)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.5)
  const rightInfo = label.expiryDate
    ? `EXP: ${label.expiryDate}  |  QTY: ${label.quantity}`
    : `QTY: ${label.quantity}`
  doc.text(rightInfo, 92.5, 34, { align: 'right' })

  // Scannable Code-39 barcode
  const barcodeValue = label.trackingCode || label.itemCode || 'GENOMA'
  drawCode39(doc, barcodeValue, 6, 39.5, 88, 10)
  doc.setFont('courier', 'normal')
  doc.setFontSize(6.8)
  doc.setTextColor(107, 114, 128)
  doc.text(barcodeValue.toUpperCase(), 50, 52.8, { align: 'center' })

  const safeCode = (label.trackingCode || label.itemCode || 'label').replace(/[^a-zA-Z0-9_-]/g, '_')
  const buf = doc.output('arraybuffer')
  triggerPdfDownload(buf, `Label-${safeCode}.pdf`)
}
