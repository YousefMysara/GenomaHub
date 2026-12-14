export function formatDateLabel(dateStr?: string | null): string {
  if (!dateStr) return '—'
  const parsed = new Date(dateStr)
  if (Number.isNaN(parsed.getTime())) return '—'
  return parsed.toLocaleDateString()
}

export function getDaysUntil(dateStr: string | null | undefined, nowMs: number): number | null {
  if (!dateStr) return null
  return Math.ceil((new Date(dateStr).getTime() - nowMs) / (1000 * 60 * 60 * 24))
}

export function generateQuoteNumber(): string {
  const uniqueSuffix = `${Date.now().toString(36).toUpperCase().slice(-4)}${Math.floor(
    100 + Math.random() * 900
  )}`
  return `QT-${new Date().getFullYear()}-${uniqueSuffix}`
}

export function generateInvoiceNumber(): string {
  return `INV-${Date.now().toString(36).toUpperCase()}`
}
