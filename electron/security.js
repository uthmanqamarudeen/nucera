import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'crypto'

export const ALLOWED_PAYMENT_TYPES = new Set(['cash', 'pos', 'transfer', 'hmo'])

export const ALLOWED_SETTING_KEYS = new Set([
  'pharmacy_name',
  'pharmacy_address',
  'pharmacy_phone',
  'pharmacist_name',
  'pcn_number',
  'currency_symbol',
  'receipt_footer',
  'default_printer'
])

export const PUBLIC_BRANDING_KEYS = ['pharmacy_name', 'currency_symbol']

export const IPC_ACCESS_POLICY = {
  // Public (required pre-login for activation, branding, and initial setup)
  'auth:needsSetup': 'PUBLIC',
  'auth:bootstrapAdmin': 'PUBLIC',
  'auth:login': 'PUBLIC',
  'auth:logout': 'PUBLIC',
  'auth:getSession': 'PUBLIC',
  'db:getBranding': 'PUBLIC',
  'license:checkStatus': 'PUBLIC',
  'license:activate': 'PUBLIC',

  // Authenticated (Admin or Cashier)
  'db:getSettings': 'AUTH',
  'db:getProducts': 'AUTH',
  'db:recordSale': 'AUTH',
  'db:generateZReport': 'AUTH',
  'db:getHMOProviders': 'AUTH',
  'db:addHMOProvider': 'AUTH',
  'db:updateHMOProvider': 'AUTH',
  'db:getHMOPayments': 'AUTH',
  'db:recordHMOPayment': 'AUTH',
  'db:getCustomers': 'AUTH',
  'db:addCustomer': 'AUTH',
  'db:getPrescriptions': 'AUTH',
  'db:addPrescription': 'AUTH',
  'db:getConsultations': 'AUTH',
  'db:addConsultation': 'AUTH',
  'db:getExpiryAlerts': 'AUTH',
  'db:getStockAlerts': 'AUTH',
  'print:getPrinters': 'AUTH',
  'print:receipt': 'AUTH',
  'print:zReport': 'AUTH',

  // Admin only
  'db:updateSettings': 'ADMIN',
  'db:getUsers': 'ADMIN',
  'db:addUser': 'ADMIN',
  'db:resetPin': 'ADMIN',
  'db:toggleUserStatus': 'ADMIN',
  'db:addProduct': 'ADMIN',
  'db:bulkImportProducts': 'ADMIN',
  'db:updateProduct': 'ADMIN',
  'db:deleteProduct': 'ADMIN',
  'db:getSalesHistory': 'ADMIN',
  'db:voidSale': 'ADMIN',
  'db:getSuppliers': 'ADMIN',
  'db:addSupplier': 'ADMIN',
  'db:getPurchaseOrders': 'ADMIN',
  'db:createPurchaseOrder': 'ADMIN',
  'db:receivePurchaseOrder': 'ADMIN',
  'db:getDashboardStats': 'ADMIN',
  'db:getDepletionForecast': 'ADMIN',
  'db:getSalesAnalytics': 'ADMIN',
  'db:backup': 'ADMIN',
  'db:restore': 'ADMIN'
}

export function validatePinFormat(pin) {
  const str = String(pin ?? '').trim()
  if (!/^\d{4,8}$/.test(str)) {
    return { valid: false, error: 'PIN must be 4 to 8 digits.' }
  }
  return { valid: true, pin: str }
}

export function hashPin(pin) {
  const check = validatePinFormat(pin)
  if (!check.valid) {
    throw new Error(check.error)
  }
  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(check.pin, salt, 64).toString('hex')
  return `scrypt:${salt}:${derived}`
}

export function verifyPin(candidatePin, storedHash) {
  const pinStr = String(candidatePin ?? '').trim()
  if (!pinStr || !storedHash || typeof storedHash !== 'string') {
    return { valid: false, needsRehash: false }
  }

  if (storedHash.startsWith('scrypt:')) {
    const parts = storedHash.split(':')
    if (parts.length !== 3) return { valid: false, needsRehash: false }
    const [, salt, hexHash] = parts
    try {
      const expectedBuf = Buffer.from(hexHash, 'hex')
      const actualBuf = scryptSync(pinStr, salt, expectedBuf.length)
      if (actualBuf.length !== expectedBuf.length) {
        return { valid: false, needsRehash: false }
      }
      return { valid: timingSafeEqual(actualBuf, expectedBuf), needsRehash: false }
    } catch {
      return { valid: false, needsRehash: false }
    }
  }

  // Legacy SHA-256 compatibility for pre-existing local databases (upgraded to scrypt on login)
  if (/^[a-f0-9]{64}$/i.test(storedHash)) {
    const legacyBuf = Buffer.from(
      createHash('sha256').update(pinStr).digest('hex'),
      'hex'
    )
    const storedBuf = Buffer.from(storedHash, 'hex')
    if (legacyBuf.length === storedBuf.length && timingSafeEqual(legacyBuf, storedBuf)) {
      return { valid: true, needsRehash: true }
    }
  }

  return { valid: false, needsRehash: false }
}

let currentSessionUser = null

export function getSessionUser() {
  return currentSessionUser ? { ...currentSessionUser } : null
}

export function setSessionUser(user) {
  currentSessionUser = user ? { id: user.id, name: user.name, role: user.role } : null
  return getSessionUser()
}

export function clearSessionUser() {
  currentSessionUser = null
}

export function registerIpcHandler(ipcMain, channel, handler) {
  const requiredLevel = IPC_ACCESS_POLICY[channel]
  if (!requiredLevel) {
    throw new Error(`Security policy missing for IPC channel: ${channel}`)
  }
  ipcMain.handle(channel, (event, ...args) => {
    assertAuthorized(currentSessionUser, requiredLevel)
    return handler(event, ...args)
  })
}

export function assertAuthorized(sessionUser, requiredLevel = 'AUTH') {
  if (requiredLevel === 'PUBLIC') return sessionUser
  if (!sessionUser || !sessionUser.id) {
    throw new Error('Authentication required. Please log in.')
  }
  if (requiredLevel === 'ADMIN' && sessionUser.role !== 'admin') {
    throw new Error('Administrator privileges required.')
  }
  return sessionUser
}

export function sanitizeSettingsUpdate(settingsObj) {
  if (!settingsObj || typeof settingsObj !== 'object' || Array.isArray(settingsObj)) {
    return {}
  }
  const clean = {}
  for (const [key, value] of Object.entries(settingsObj)) {
    if (ALLOWED_SETTING_KEYS.has(key)) {
      clean[key] = value === null || value === undefined ? '' : String(value)
    }
  }
  return clean
}

export function computeAuthoritativeSale(salePayload, getProductById) {
  if (!salePayload || typeof salePayload !== 'object') {
    throw new Error('Invalid sale payload.')
  }

  const paymentType = String(salePayload.payment_type || '').toLowerCase()
  if (!ALLOWED_PAYMENT_TYPES.has(paymentType)) {
    throw new Error('Unsupported payment type.')
  }

  if (!Array.isArray(salePayload.items) || salePayload.items.length === 0) {
    throw new Error('Sale must contain at least one item.')
  }

  // Aggregate quantities by product ID so duplicate cart lines cannot bypass stock checks
  const aggregatedQuantities = new Map()
  for (const rawItem of salePayload.items) {
    const productId = Number(rawItem?.id)
    const quantity = Number(rawItem?.quantity)
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new Error('Invalid product ID in sale items.')
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error('Item quantity must be a positive whole number.')
    }
    aggregatedQuantities.set(productId, (aggregatedQuantities.get(productId) || 0) + quantity)
  }

  const authoritativeItems = []
  let subtotal = 0

  for (const [productId, quantity] of aggregatedQuantities.entries()) {
    const product = getProductById(productId)
    if (!product || product.is_active === 0) {
      throw new Error(`Product #${productId} not found or inactive.`)
    }

    const unitPrice = Number(product.selling_price)
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error(`Invalid price configured for ${product.name}.`)
    }
    if (Number(product.quantity) < quantity) {
      throw new Error(`Insufficient stock for ${product.name}.`)
    }

    const lineTotal = Number((unitPrice * quantity).toFixed(2))
    subtotal = Number((subtotal + lineTotal).toFixed(2))

    authoritativeItems.push({
      id: product.id,
      name: product.name,
      selling_price: unitPrice,
      quantity,
      line_total: lineTotal
    })
  }

  const maxDiscount = Number((subtotal * 0.1).toFixed(2))
  let discount = 0

  const discountType = salePayload.discount_type
  if (discountType === 'percent' || discountType === 'fixed') {
    const rawValue = Number(salePayload.discount_value ?? 0)
    if (!Number.isFinite(rawValue) || rawValue < 0) {
      throw new Error('Discount cannot be negative.')
    }
    if (discountType === 'percent') {
      const clampedPercent = Math.min(10, Math.max(0, rawValue))
      discount = Number(((subtotal * clampedPercent) / 100).toFixed(2))
    } else {
      discount = Number(Math.min(maxDiscount, Math.max(0, rawValue)).toFixed(2))
    }
  } else if (salePayload.discount !== undefined) {
    const rawDiscount = Number(salePayload.discount)
    if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
      throw new Error('Discount cannot be negative.')
    }
    discount = Number(Math.min(maxDiscount, rawDiscount).toFixed(2))
  }

  const total = Number(Math.max(0, subtotal - discount).toFixed(2))

  return {
    payment_type: paymentType,
    subtotal,
    discount,
    total,
    items: authoritativeItems
  }
}
