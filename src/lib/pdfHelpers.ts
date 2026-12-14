/**
 * Shared pdf-lib letterhead stamping and browser download utilities.
 */
export async function stampLetterheadPDF(jsPdfBuffer: ArrayBuffer): Promise<Uint8Array | ArrayBuffer> {
  const { PDFDocument } = await import('pdf-lib')

  try {
    const { letterheadBase64 } = await import('./letterheadBase64')
    const binaryString = atob(letterheadBase64)
    const bytes = new Uint8Array(binaryString.length)
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i)
    }

    const finalDoc = await PDFDocument.load(bytes)
    const contentDoc = await PDFDocument.load(jsPdfBuffer)
    const contentPages = contentDoc.getPageCount()

    // Parse template once instead of reloading bytes on every extra page
    const templateDoc = contentPages > 1 ? await PDFDocument.load(bytes) : null

    for (let i = 0; i < contentPages; i++) {
      let targetPage
      if (i === 0) {
        targetPage = finalDoc.getPages()[0]
      } else if (templateDoc) {
        const [extraPage] = await finalDoc.copyPages(templateDoc, [0])
        finalDoc.addPage(extraPage)
        targetPage = finalDoc.getPages()[i]
      } else {
        continue
      }

      const [contentXObj] = await finalDoc.embedPdf(contentDoc, [i])
      targetPage.drawPage(contentXObj)
    }

    return await finalDoc.save()
  } catch (err) {
    console.warn('Letterhead merge failed — downloading content without letterhead:', err)
    return jsPdfBuffer
  }
}

export function triggerPdfDownload(bytes: Uint8Array | ArrayBuffer, filename: string): void {
  const blobPart = bytes instanceof Uint8Array ? new Uint8Array(bytes) : bytes
  const blob = new Blob([blobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
