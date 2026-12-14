import type { CurrencyCode, FxRates } from '../types/models'

export const DEFAULT_FX_RATES: FxRates = {
  USD_to_EGP: 47.5,
  EUR_to_EGP: 51.2,
}

export function getRateForCurrency(currency: CurrencyCode | string, rates: FxRates): number {
  if (currency === 'USD') return rates.USD_to_EGP
  if (currency === 'EUR') return rates.EUR_to_EGP
  return 1
}

export function convertToEGP(
  amount: number,
  currency: CurrencyCode | string,
  rates: FxRates
): number {
  if (!Number.isFinite(amount)) return 0
  const rate = getRateForCurrency(currency, rates)
  return Math.round(amount * rate * 100) / 100
}

export function calculateLineTotal(
  quantity: number,
  unitPrice: number,
  discountPercent = 0
): number {
  const qty = Number.isFinite(quantity) ? quantity : 0
  const price = Number.isFinite(unitPrice) ? unitPrice : 0
  const disc = Number.isFinite(discountPercent) ? discountPercent : 0
  return qty * price * (1 - disc / 100)
}

export function calculateQuoteTotals(
  lineItems: Array<{ quantity: number; quoted_price: number; discount_percent?: number }>,
  globalDiscountPercent = 0
): { subtotal: number; discountAmount: number; total: number } {
  const subtotal = lineItems.reduce(
    (sum, li) => sum + calculateLineTotal(li.quantity, li.quoted_price, li.discount_percent || 0),
    0
  )
  const discountAmount = (subtotal * (globalDiscountPercent || 0)) / 100
  return {
    subtotal,
    discountAmount,
    total: subtotal - discountAmount,
  }
}

export function parseRatesFromSettings(
  rows: Array<{ key: string; value: string }> | null | undefined
): FxRates {
  const rates: FxRates = { ...DEFAULT_FX_RATES }
  rows?.forEach((r) => {
    if (r.key === 'USD_to_EGP') {
      rates.USD_to_EGP = parseFloat(r.value) || DEFAULT_FX_RATES.USD_to_EGP
    }
    if (r.key === 'EUR_to_EGP') {
      rates.EUR_to_EGP = parseFloat(r.value) || DEFAULT_FX_RATES.EUR_to_EGP
    }
  })
  return rates
}
