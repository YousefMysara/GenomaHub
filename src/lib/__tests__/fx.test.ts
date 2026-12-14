import { describe, expect, it } from 'vitest'
import {
  calculateLineTotal,
  calculateQuoteTotals,
  convertToEGP,
  DEFAULT_FX_RATES,
  parseRatesFromSettings,
} from '../fx'

describe('FX & Quotation Calculations', () => {
  it('converts USD and EUR to EGP rounded to 2 decimals', () => {
    const rates = { USD_to_EGP: 48.25, EUR_to_EGP: 52.1 }
    expect(convertToEGP(100, 'USD', rates)).toBe(4825)
    expect(convertToEGP(19.99, 'EUR', rates)).toBe(1041.48)
    expect(convertToEGP(500, 'EGP', rates)).toBe(500)
    expect(convertToEGP(Number.NaN, 'USD', rates)).toBe(0)
  })

  it('parses settings rows with safe defaults', () => {
    expect(parseRatesFromSettings(null)).toEqual(DEFAULT_FX_RATES)
    expect(
      parseRatesFromSettings([
        { key: 'USD_to_EGP', value: '50.00' },
        { key: 'EUR_to_EGP', value: 'invalid' },
      ])
    ).toEqual({
      USD_to_EGP: 50,
      EUR_to_EGP: DEFAULT_FX_RATES.EUR_to_EGP,
    })
  })

  it('computes line totals and global quotation discounts accurately', () => {
    expect(calculateLineTotal(3, 1000, 10)).toBe(2700)
    const totals = calculateQuoteTotals(
      [
        { quantity: 2, quoted_price: 500, discount_percent: 0 },
        { quantity: 1, quoted_price: 1000, discount_percent: 20 },
      ],
      10
    )
    expect(totals.subtotal).toBe(1800)
    expect(totals.discountAmount).toBe(180)
    expect(totals.total).toBe(1620)
  })
})
