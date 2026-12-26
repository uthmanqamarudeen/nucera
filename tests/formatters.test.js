import { describe, it, expect, beforeEach } from 'vitest'
import { formatCurrency, formatDate, getCurrencySymbol, setCurrencySymbol } from '../src/utils/formatters.js'

describe('formatters utility', () => {
  beforeEach(() => {
    setCurrencySymbol('₦')
  })

  it('formats currency with the active symbol and 2 decimal places', () => {
    expect(formatCurrency(1500)).toBe('₦1,500.00')
    setCurrencySymbol('$')
    expect(getCurrencySymbol()).toBe('$')
    expect(formatCurrency(42.5)).toBe('$42.50')
  })

  it('formats ISO date strings cleanly and handles empty input', () => {
    expect(formatDate('')).toBe('')
    expect(formatDate('2026-12-26')).toBe('26/12/2026')
  })
})
