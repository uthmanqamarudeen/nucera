import { describe, it, expect } from 'vitest'
import {
  IPC_ACCESS_POLICY,
  assertAuthorized,
  computeAuthoritativeSale,
  hashPin,
  sanitizeSettingsUpdate,
  validatePinFormat,
  verifyPin
} from '../electron/security.js'

describe('PIN format & scrypt hashing (CWE-1392 defense)', () => {
  it('enforces 4-to-8 numeric digit PIN format', () => {
    expect(validatePinFormat('123').valid).toBe(false)
    expect(validatePinFormat('123456789').valid).toBe(false)
    expect(validatePinFormat('12ab').valid).toBe(false)
    expect(validatePinFormat('4829').valid).toBe(true)
    expect(validatePinFormat('849201').valid).toBe(true)
  })

  it('hashes PINs with unique per-user scrypt salts and verifies safely', () => {
    const h1 = hashPin('4829')
    const h2 = hashPin('4829')
    expect(h1.startsWith('scrypt:')).toBe(true)
    expect(h1).not.toBe(h2)
    expect(verifyPin('4829', h1)).toEqual({ valid: true, needsRehash: false })
    expect(verifyPin('9999', h1)).toEqual({ valid: false, needsRehash: false })
  })
})

describe('IPC RBAC & authorization policy (CWE-862 defense)', () => {
  it('blocks unauthenticated callers on protected pharmacy & admin routes', () => {
    expect(() => assertAuthorized(null, 'AUTH')).toThrow(/Authentication required/)
    expect(() => assertAuthorized(null, 'ADMIN')).toThrow(/Authentication required/)
  })

  it('blocks cashier privilege escalation onto admin endpoints', () => {
    const cashier = { id: 2, name: 'Cashier', role: 'cashier' }
    expect(assertAuthorized(cashier, 'AUTH')).toEqual(cashier)
    expect(() => assertAuthorized(cashier, 'ADMIN')).toThrow(/Administrator privileges required/)
  })

  it('grants admin access across ADMIN and AUTH channels', () => {
    const admin = { id: 1, name: 'Admin', role: 'admin' }
    expect(assertAuthorized(admin, 'ADMIN')).toEqual(admin)
    expect(IPC_ACCESS_POLICY['db:resetPin']).toBe('ADMIN')
    expect(IPC_ACCESS_POLICY['db:recordSale']).toBe('AUTH')
    expect(IPC_ACCESS_POLICY['auth:login']).toBe('PUBLIC')
  })

  it('strips protected internal settings keys from updates', () => {
    const clean = sanitizeSettingsUpdate({
      pharmacy_name: 'CarePlus Pharmacy',
      currency_symbol: '₦',
      license_key: 'FORGED',
      license_expiry: '2099-12-31',
      last_seen_at: '1999-01-01',
      hardware_id: 'AAAAAAAAAAAAAAAA'
    })
    expect(clean).toEqual({
      pharmacy_name: 'CarePlus Pharmacy',
      currency_symbol: '₦'
    })
  })
})

describe('Authoritative server-side sale calculation (CWE-602 defense)', () => {
  const catalog = {
    1: { id: 1, name: 'Paracetamol 500mg', selling_price: 500, quantity: 20, is_active: 1 },
    2: { id: 2, name: 'Amoxicillin 250mg', selling_price: 1200, quantity: 5, is_active: 1 },
    3: { id: 3, name: 'Discontinued Item', selling_price: 100, quantity: 10, is_active: 0 }
  }
  const lookup = (id) => catalog[id]

  it('ignores client-tampered prices, totals, and discounts', () => {
    const sale = computeAuthoritativeSale(
      {
        payment_type: 'cash',
        discount_type: 'percent',
        discount_value: 50, // exceeds 10% cap -> clamped to 10%
        subtotal: 1, // tampered client value -> ignored
        total: -999, // tampered client value -> ignored
        items: [
          { id: 1, quantity: 2, selling_price: 0.01 }, // tampered price -> ignored
          { id: 2, quantity: 1, selling_price: 0 }
        ]
      },
      lookup
    )

    // Authoritative subtotal = 2*500 + 1*1200 = 2200; 10% max discount = 220; total = 1980
    expect(sale.subtotal).toBe(2200)
    expect(sale.discount).toBe(220)
    expect(sale.total).toBe(1980)
    expect(sale.items[0].selling_price).toBe(500)
    expect(sale.items[1].selling_price).toBe(1200)
  })

  it('rejects negative, fractional, or zero quantities and inactive products', () => {
    expect(() =>
      computeAuthoritativeSale({ payment_type: 'cash', items: [{ id: 1, quantity: -2 }] }, lookup)
    ).toThrow(/positive whole number/)

    expect(() =>
      computeAuthoritativeSale({ payment_type: 'cash', items: [{ id: 1, quantity: 1.5 }] }, lookup)
    ).toThrow(/positive whole number/)

    expect(() =>
      computeAuthoritativeSale({ payment_type: 'cash', items: [{ id: 3, quantity: 1 }] }, lookup)
    ).toThrow(/not found or inactive/)
  })

  it('detects stock exhaustion across duplicate product lines in cart', () => {
    expect(() =>
      computeAuthoritativeSale(
        {
          payment_type: 'cash',
          items: [
            { id: 2, quantity: 3 },
            { id: 2, quantity: 4 } // 7 total > 5 in stock
          ]
        },
        lookup
      )
    ).toThrow(/Insufficient stock/)
  })
})
