import Database from 'better-sqlite3-multiple-ciphers'
import { app, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { createHash } from 'crypto'
import fs from 'fs'

import { getHardwareId, getLegacyHardwareIds } from './license.js'
import {
  ALLOWED_SETTING_KEYS,
  PUBLIC_BRANDING_KEYS,
  clearSessionUser,
  computeAuthoritativeSale,
  getSessionUser,
  hashPin,
  registerIpcHandler,
  sanitizeSettingsUpdate,
  setSessionUser,
  validatePinFormat,
  verifyPin
} from './security.js'

const MAX_FAILED_PIN_ATTEMPTS = 5
const LOGIN_LOCKOUT_MS = 30 * 1000
let failedPinAttempts = 0
let loginLockoutUntil = 0

const DB_SALT =
  (import.meta.env && import.meta.env.MAIN_VITE_DB_SALT) ||
  process.env.MAIN_VITE_DB_SALT ||
  'NUCERA_DEMO_DB_SALT'

let db
let activeHardwareId = null

export function getActiveHardwareId() {
  return activeHardwareId || getHardwareId()
}

function getAllPossibleHardwareIds() {
  const hwids = new Set()
  hwids.add(getHardwareId()) // New Composite HWID
  
  // Add legacy MAC-based HWIDs for migration fallback
  for (const hwid of getLegacyHardwareIds()) {
    hwids.add(hwid)
  }
  
  hwids.add('DEFAULT_HARDWARE_ID_FALLBACK')
  return Array.from(hwids)
}

export function setupDb() {
  const dbPath = join(app.getPath('userData'), 'pharmdesk.sqlite')
  
  // Try all possible hardware IDs to decrypt (in case network interfaces changed order)
  const possibleHwIds = getAllPossibleHardwareIds()
  let decrypted = false
  
  for (const hwid of possibleHwIds) {
    const dbKey = createHash('sha256').update(hwid + DB_SALT).digest('hex')
    try {
      if (fs.existsSync(dbPath)) {
        db = new Database(dbPath)
        db.pragma(`key = '${dbKey}'`)
        db.pragma('journal_mode = WAL')
        db.prepare('SELECT 1 FROM sqlite_master').get() // test query
        decrypted = true
        activeHardwareId = hwid
        
        // MIGRATION: If the successful key was NOT the primary composite HWID, upgrade the database!
        const primaryHwid = getHardwareId()
        if (hwid !== primaryHwid) {
          db.pragma('journal_mode = DELETE') // Rekeying is not supported while in WAL mode
          const newDbKey = createHash('sha256').update(primaryHwid + DB_SALT).digest('hex')
          db.pragma(`rekey = '${newDbKey}'`)
          db.pragma('journal_mode = WAL') // Restore WAL mode for performance
          activeHardwareId = primaryHwid
        }
        break
      } else {
        db = new Database(dbPath)
        db.pragma(`key = '${dbKey}'`)
        db.pragma('journal_mode = WAL')
        decrypted = true
        activeHardwareId = hwid
        break
      }
    } catch (e) {
      if (db) db.close()
      if (e.message.includes('file is not a database')) {
        continue // Try the next key
      }
      throw e // Other errors
    }
  }

  if (!decrypted) {
    throw new Error('Failed to decrypt database. Hardware ID may have changed completely.')
  }

  // Create tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      pin TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      generic_name TEXT,
      category TEXT,
      barcode TEXT UNIQUE,
      cost_price REAL NOT NULL DEFAULT 0,
      selling_price REAL NOT NULL DEFAULT 0,
      quantity INTEGER NOT NULL DEFAULT 0,
      reorder_level INTEGER NOT NULL DEFAULT 10,
      unit TEXT DEFAULT 'piece',
      expiry_date TEXT,
      manufacturer TEXT,
      nafdac_number TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS hmo_providers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT,
      contact_person TEXT,
      phone TEXT,
      email TEXT,
      payment_terms TEXT DEFAULT '30 days',
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number TEXT UNIQUE NOT NULL,
      payment_type TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL DEFAULT 0,
      total REAL NOT NULL,
      cashier_id INTEGER,
      hmo_provider_id INTEGER,
      patient_name TEXT,
      hmo_card_number TEXT,
      employer TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL REFERENCES sales(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hmo_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      hmo_provider_id INTEGER NOT NULL REFERENCES hmo_providers(id),
      amount REAL NOT NULL,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      received_date TEXT,
      status TEXT DEFAULT 'pending',
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact_person TEXT,
      phone TEXT,
      email TEXT,
      address TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      points INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      details TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS product_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id),
      batch_number TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      cost_price REAL NOT NULL DEFAULT 0,
      expiry_date TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER REFERENCES customers(id),
      doctor_name TEXT,
      hospital TEXT,
      notes TEXT,
      image_path TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS consultations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER REFERENCES customers(id),
      pharmacist_id INTEGER REFERENCES users(id),
      symptoms TEXT,
      diagnosis TEXT,
      treatment_plan TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS purchase_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_number TEXT UNIQUE NOT NULL,
      supplier_id INTEGER REFERENCES suppliers(id),
      status TEXT DEFAULT 'pending',
      total_amount REAL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS purchase_order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_id INTEGER NOT NULL REFERENCES purchase_orders(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      quantity INTEGER NOT NULL,
      expected_cost REAL NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `)

  // Seed settings if empty
  const settingsCount = db.prepare('SELECT COUNT(*) as count FROM settings').get().count
  if (settingsCount === 0) {
    const defaultSettings = [
      ['pharmacy_name', 'My Pharmacy'],
      ['pharmacy_address', ''],
      ['pharmacy_phone', ''],
      ['pharmacist_name', ''],
      ['pcn_number', ''],
      ['currency_symbol', '₦'],
      ['receipt_footer', 'Thank you for your patronage'],
      ['license_key', ''],
      ['license_expiry', ''],
      ['hardware_id', '']
    ]
    const insertSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)')
    db.transaction(() => {
      for (const [k, v] of defaultSettings) {
        insertSetting.run(k, v)
      }
    })()
  }

  // Initial admin account is created interactively via auth:bootstrapAdmin when users table is empty (no default PIN seeded)

  try {
    db.exec('ALTER TABLE products ADD COLUMN is_active INTEGER DEFAULT 1')
  } catch (e) {
    // Column might already exist
  }

  try {
    db.exec('ALTER TABLE sales ADD COLUMN is_voided INTEGER DEFAULT 0')
  } catch (e) {
    // Column might already exist
  }

  setupIpc()
}

function setupIpc() {
  registerIpcHandler(ipcMain, 'db:getBranding', () => {
    const placeholders = PUBLIC_BRANDING_KEYS.map(() => '?').join(', ')
    const rows = db.prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`).all(...PUBLIC_BRANDING_KEYS)
    const branding = {}
    rows.forEach(r => { branding[r.key] = r.value })
    return branding
  })

  registerIpcHandler(ipcMain, 'db:getSettings', () => {
    const allowedKeys = Array.from(ALLOWED_SETTING_KEYS)
    const placeholders = allowedKeys.map(() => '?').join(', ')
    const rows = db.prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`).all(...allowedKeys)
    const settings = {}
    rows.forEach(r => { settings[r.key] = r.value })
    return settings
  })

  registerIpcHandler(ipcMain, 'db:updateSettings', (_, newSettings) => {
    const sanitized = sanitizeSettingsUpdate(newSettings)
    const updateStmt = db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
    const transaction = db.transaction((settingsObj) => {
      for (const [key, value] of Object.entries(settingsObj)) {
        updateStmt.run(value, key)
      }
    })
    try {
      transaction(sanitized)
      return { success: true }
    } catch (error) {
      console.error(error)
      return { success: false, error: error.message }
    }
  })

  // --- AUTH & USER HANDLERS ---
  registerIpcHandler(ipcMain, 'auth:needsSetup', () => {
    const count = db.prepare('SELECT COUNT(*) as count FROM users').get().count
    return { needsSetup: count === 0 }
  })

  registerIpcHandler(ipcMain, 'auth:getSession', () => {
    const count = db.prepare('SELECT COUNT(*) as count FROM users').get().count
    return { user: getSessionUser(), needsSetup: count === 0 }
  })

  registerIpcHandler(ipcMain, 'auth:bootstrapAdmin', (_, { name, pin } = {}) => {
    const cleanName = String(name || '').trim()
    if (cleanName.length < 2) {
      return { success: false, error: 'Administrator name must be at least 2 characters.' }
    }
    const pinCheck = validatePinFormat(pin)
    if (!pinCheck.valid) {
      return { success: false, error: pinCheck.error }
    }

    try {
      const createdUser = db.transaction(() => {
        const count = db.prepare('SELECT COUNT(*) as count FROM users').get().count
        if (count > 0) {
          throw new Error('Initial administrator setup has already been completed.')
        }
        const pinHash = hashPin(pinCheck.pin)
        const info = db.prepare('INSERT INTO users (name, role, pin) VALUES (?, ?, ?)').run(cleanName, 'admin', pinHash)
        const user = { id: Number(info.lastInsertRowid), name: cleanName, role: 'admin' }
        db.prepare('INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)').run(
          user.id,
          'BOOTSTRAP_ADMIN',
          `Initial administrator created: ${cleanName}`
        )
        return user
      })()

      setSessionUser(createdUser)
      failedPinAttempts = 0
      loginLockoutUntil = 0
      return { success: true, user: createdUser }
    } catch (err) {
      return { success: false, error: err.message }
    }
  })

  registerIpcHandler(ipcMain, 'auth:login', (_, pin) => {
    const now = Date.now()
    if (now < loginLockoutUntil) {
      const waitSeconds = Math.ceil((loginLockoutUntil - now) / 1000)
      return { success: false, error: `Too many failed attempts. Try again in ${waitSeconds}s.` }
    }

    const pinStr = String(pin ?? '').trim()
    if (!pinStr) {
      return { success: false, error: 'PIN is required.' }
    }

    const activeUsers = db.prepare('SELECT id, name, role, pin FROM users WHERE is_active = 1').all()
    for (const candidate of activeUsers) {
      const verification = verifyPin(pinStr, candidate.pin)
      if (verification.valid) {
        if (verification.needsRehash) {
          db.prepare('UPDATE users SET pin = ? WHERE id = ?').run(hashPin(pinStr), candidate.id)
        }
        failedPinAttempts = 0
        loginLockoutUntil = 0
        const sessionUser = setSessionUser({ id: candidate.id, name: candidate.name, role: candidate.role })
        db.prepare('INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)').run(
          sessionUser.id,
          'LOGIN',
          `User ${sessionUser.name} signed in`
        )
        return { success: true, user: sessionUser }
      }
    }

    failedPinAttempts += 1
    if (failedPinAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
      loginLockoutUntil = now + LOGIN_LOCKOUT_MS
      failedPinAttempts = 0
    }
    return { success: false, error: 'Invalid PIN or deactivated account' }
  })

  registerIpcHandler(ipcMain, 'auth:logout', () => {
    clearSessionUser()
    return { success: true }
  })

  registerIpcHandler(ipcMain, 'db:getUsers', () => {
    return db.prepare('SELECT id, name, role, is_active FROM users ORDER BY name ASC').all()
  })

  registerIpcHandler(ipcMain, 'db:addUser', (_, userData) => {
    const cleanName = String(userData?.name || '').trim()
    const role = userData?.role === 'admin' ? 'admin' : 'cashier'
    if (cleanName.length < 2) {
      throw new Error('User name must be at least 2 characters.')
    }
    const pinHash = hashPin(userData?.pin)
    const stmt = db.prepare('INSERT INTO users (name, role, pin) VALUES (?, ?, ?)')
    return stmt.run(cleanName, role, pinHash)
  })

  registerIpcHandler(ipcMain, 'db:resetPin', (_, id, newPin) => {
    const pinHash = hashPin(newPin)
    return db.prepare('UPDATE users SET pin = ? WHERE id = ?').run(pinHash, id)
  })

  registerIpcHandler(ipcMain, 'db:toggleUserStatus', (_, id, is_active) => {
    const activeUser = getSessionUser()
    if (!is_active && activeUser && Number(id) === Number(activeUser.id)) {
      throw new Error('Cannot deactivate your own active administrator account.')
    }
    if (!is_active) {
      const target = db.prepare('SELECT role, is_active FROM users WHERE id = ?').get(id)
      if (target?.role === 'admin' && target.is_active === 1) {
        const remainingAdmins = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?").get(id).count
        if (remainingAdmins === 0) {
          throw new Error('At least one active administrator account must remain.')
        }
      }
    }
    return db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, id)
  })

  // --- INVENTORY HANDLERS ---
  registerIpcHandler(ipcMain, 'db:getProducts', () => {
    return db.prepare('SELECT * FROM products WHERE is_active = 1 ORDER BY name ASC').all()
  })

  registerIpcHandler(ipcMain, 'db:addProduct', (_, product) => {
    const insertProduct = db.prepare(`
      INSERT INTO products (name, generic_name, category, barcode, cost_price, selling_price, quantity, reorder_level, expiry_date)
      VALUES (@name, @generic_name, @category, @barcode, @cost_price, @selling_price, @quantity, @reorder_level, @expiry_date)
    `)
    const insertBatch = db.prepare(`
      INSERT INTO product_batches (product_id, batch_number, quantity, cost_price, expiry_date)
      VALUES (?, ?, ?, ?, ?)
    `)

    const qty = Math.max(0, parseInt(product.quantity, 10) || 0)
    const cost = Math.max(0, parseFloat(product.cost_price) || 0)
    const selling = Math.max(0, parseFloat(product.selling_price) || 0)
    const reorder = Math.max(0, parseInt(product.reorder_level, 10) || 10)
    const cleanProduct = {
      name: String(product.name || '').trim(),
      generic_name: product.generic_name || '',
      category: product.category || 'Others',
      barcode: product.barcode && String(product.barcode).trim() !== '' ? String(product.barcode).trim() : null,
      cost_price: cost,
      selling_price: selling,
      quantity: qty,
      reorder_level: reorder,
      expiry_date: product.expiry_date || null
    }
    if (!cleanProduct.name) throw new Error('Product name is required.')

    return db.transaction(() => {
      const info = insertProduct.run(cleanProduct)
      if (qty > 0) {
        insertBatch.run(info.lastInsertRowid, 'INIT-' + info.lastInsertRowid, qty, cost, cleanProduct.expiry_date)
      }
      return info
    })()
  })

  registerIpcHandler(ipcMain, 'db:bulkImportProducts', (_, products) => {
    const stmt = db.prepare(`
      INSERT INTO products (name, generic_name, category, barcode, cost_price, selling_price, quantity, reorder_level, expiry_date)
      VALUES (@name, @generic_name, @category, @barcode, @cost_price, @selling_price, @quantity, @reorder_level, @expiry_date)
    `)
    const insertBatch = db.prepare(`
      INSERT INTO product_batches (product_id, batch_number, quantity, cost_price, expiry_date)
      VALUES (?, ?, ?, ?, ?)
    `)
    const transaction = db.transaction((prods) => {
      let count = 0
      let errors = 0
      for (const p of prods) {
        if (!p.name) {
          errors++
          continue
        }
        try {
          const qty = Math.max(0, parseInt(p.quantity, 10) || 0)
          const cost = Math.max(0, parseFloat(p.cost_price) || 0)
          const selling = Math.max(0, parseFloat(p.selling_price) || 0)
          const reorder = Math.max(0, parseInt(p.reorder_level, 10) || 10)
          const expiry = p.expiry_date || null
          const info = stmt.run({
            name: String(p.name).trim(),
            generic_name: p.generic_name || '',
            category: p.category || 'Others',
            barcode: p.barcode && String(p.barcode).trim() !== '' ? String(p.barcode).trim() : null,
            cost_price: cost,
            selling_price: selling,
            quantity: qty,
            reorder_level: reorder,
            expiry_date: expiry
          })
          if (qty > 0) {
            insertBatch.run(info.lastInsertRowid, 'IMP-' + info.lastInsertRowid, qty, cost, expiry)
          }
          count++
        } catch (e) {
          console.error('Row insert failed:', e.message)
          errors++
        }
      }
      return { count, errors }
    })
    
    try {
      const result = transaction(products)
      return { success: true, count: result.count, errors: result.errors }
    } catch(err) {
      console.error(err)
      return { success: false, error: err.message }
    }
  })

  registerIpcHandler(ipcMain, 'db:updateProduct', (_, id, product) => {
    const stmt = db.prepare(`
      UPDATE products 
      SET name = @name, generic_name = @generic_name, category = @category, barcode = @barcode, 
          cost_price = @cost_price, selling_price = @selling_price, quantity = @quantity, 
          reorder_level = @reorder_level, expiry_date = @expiry_date, updated_at = CURRENT_TIMESTAMP
      WHERE id = @id
    `)
    return stmt.run({
      ...product,
      id,
      cost_price: Math.max(0, parseFloat(product.cost_price) || 0),
      selling_price: Math.max(0, parseFloat(product.selling_price) || 0),
      quantity: Math.max(0, parseInt(product.quantity, 10) || 0),
      reorder_level: Math.max(0, parseInt(product.reorder_level, 10) || 10),
      barcode: product.barcode && String(product.barcode).trim() !== '' ? String(product.barcode).trim() : null,
      expiry_date: product.expiry_date || null
    })
  })

  registerIpcHandler(ipcMain, 'db:deleteProduct', (_, id) => {
    // Soft Delete
    return db.prepare('UPDATE products SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(id)
  })

  // --- SALES HANDLERS ---
  registerIpcHandler(ipcMain, 'db:recordSale', (_, saleData) => {
    const sessionUser = getSessionUser()
    const cashier_id = sessionUser.id
    const customer_id = saleData?.customer_id ? parseInt(saleData.customer_id, 10) : null
    const hmo_provider_id = saleData?.hmo_provider_id ? parseInt(saleData.hmo_provider_id, 10) : null
    const hmo_card_number = saleData?.hmo_card_number ? String(saleData.hmo_card_number).trim() : null
    const receipt_number = 'REC-' + Date.now() + Math.floor(Math.random() * 1000)

    const getProductById = db.prepare('SELECT id, name, selling_price, quantity, is_active FROM products WHERE id = ?')
    const insertSale = db.prepare(`
      INSERT INTO sales (receipt_number, payment_type, subtotal, discount, total, cashier_id, patient_name, hmo_provider_id, hmo_card_number)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const insertItem = db.prepare(`
      INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, total)
      VALUES (?, ?, ?, ?, ?, ?)
    `)

    const deductStock = db.prepare(`
      UPDATE products SET quantity = quantity - ? WHERE id = ? AND quantity >= ?
    `)

    const getBatches = db.prepare(`
      SELECT id, quantity FROM product_batches WHERE product_id = ? AND quantity > 0 ORDER BY expiry_date ASC
    `)

    const deductBatch = db.prepare(`
      UPDATE product_batches SET quantity = quantity - ? WHERE id = ?
    `)

    const insertAudit = db.prepare(`
      INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)
    `)

    const updateLoyalty = db.prepare(`
      UPDATE customers SET points = points + ? WHERE id = ?
    `)

    let saleId = null
    let authoritativeSale = null

    const transaction = db.transaction(() => {
      authoritativeSale = computeAuthoritativeSale(saleData, (productId) => getProductById.get(productId))

      let resolvedPatientName = 'Walk-in'
      if (authoritativeSale.payment_type === 'hmo') {
        if (!hmo_provider_id) {
          throw new Error('HMO Provider is required for HMO sales.')
        }
        const provider = db.prepare('SELECT id FROM hmo_providers WHERE id = ? AND is_active = 1').get(hmo_provider_id)
        if (!provider) {
          throw new Error('Selected HMO Provider is invalid or inactive.')
        }
        resolvedPatientName = 'HMO Patient'
      } else if (customer_id) {
        const customer = db.prepare('SELECT id, name FROM customers WHERE id = ?').get(customer_id)
        if (!customer) {
          throw new Error('Selected customer not found.')
        }
        resolvedPatientName = customer.name
      }

      const info = insertSale.run(
        receipt_number,
        authoritativeSale.payment_type,
        authoritativeSale.subtotal,
        authoritativeSale.discount,
        authoritativeSale.total,
        cashier_id,
        resolvedPatientName,
        authoritativeSale.payment_type === 'hmo' ? hmo_provider_id : null,
        authoritativeSale.payment_type === 'hmo' ? hmo_card_number : null
      )
      saleId = info.lastInsertRowid

      for (const item of authoritativeSale.items) {
        insertItem.run(saleId, item.id, item.name, item.quantity, item.selling_price, item.line_total)
        
        // 1. Deduct from global aggregate safely
        const stockUpdate = deductStock.run(item.quantity, item.id, item.quantity)
        if (stockUpdate.changes === 0) {
          throw new Error(`Insufficient stock for ${item.name}`)
        }

        // 2. FEFO Batch Deduction
        let remainingToDeduct = item.quantity
        const batches = getBatches.all(item.id)
        for (const batch of batches) {
          if (remainingToDeduct <= 0) break
          const deductAmount = Math.min(batch.quantity, remainingToDeduct)
          deductBatch.run(deductAmount, batch.id)
          remainingToDeduct -= deductAmount
        }
      }

      if (customer_id && authoritativeSale.payment_type !== 'hmo') {
        // Give 1 point for every 100 spent
        const pointsEarned = Math.floor(authoritativeSale.total / 100)
        if (pointsEarned > 0) updateLoyalty.run(pointsEarned, customer_id)
      }

      if (authoritativeSale.payment_type === 'hmo' && hmo_provider_id) {
        const insertHmoPayment = db.prepare(`
          INSERT INTO hmo_payments (hmo_provider_id, amount, period_start, period_end, status)
          VALUES (?, ?, date('now', 'localtime'), date('now', 'localtime'), 'pending')
        `)
        insertHmoPayment.run(hmo_provider_id, authoritativeSale.total)
      }

      insertAudit.run(cashier_id, 'SALE', `Processed sale ${receipt_number} for total ${authoritativeSale.total}`)
    })

    try {
      transaction()
      return {
        success: true,
        saleId,
        receipt_number,
        sale: {
          ...authoritativeSale,
          cashier_name: sessionUser.name
        }
      }
    } catch (err) {
      console.error('Sale transaction failed:', err)
      return { success: false, error: err.message }
    }
  })

  registerIpcHandler(ipcMain, 'db:getSalesHistory', () => {
    const sales = db.prepare(`
      SELECT s.*, u.name as cashier_name
      FROM sales s
      LEFT JOIN users u ON s.cashier_id = u.id
      ORDER BY s.created_at DESC
      LIMIT 100
    `).all()

    const getItems = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?')
    
    return sales.map(s => ({
      ...s,
      items: getItems.all(s.id)
    }))
  })

  registerIpcHandler(ipcMain, 'db:voidSale', (_, saleId) => {
    const sessionUser = getSessionUser()
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId)
    if (!sale || sale.is_voided === 1) return { success: false, error: 'Sale not found or already voided' }

    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId)
    
    const restoreStock = db.prepare('UPDATE products SET quantity = quantity + ? WHERE id = ?')
    const markVoided = db.prepare('UPDATE sales SET is_voided = 1 WHERE id = ?')
    const insertAudit = db.prepare('INSERT INTO audit_logs (user_id, action, details) VALUES (?, ?, ?)')
    
    // Batch restoration preparation
    const getBatch = db.prepare('SELECT id FROM product_batches WHERE product_id = ? ORDER BY id DESC LIMIT 1')
    const restoreBatchStock = db.prepare('UPDATE product_batches SET quantity = quantity + ? WHERE id = ?')
    const insertNewBatch = db.prepare('INSERT INTO product_batches (product_id, batch_number, quantity, cost_price, expiry_date) VALUES (?, ?, ?, ?, ?)')
    const getProduct = db.prepare('SELECT cost_price, expiry_date FROM products WHERE id = ?')

    const transaction = db.transaction(() => {
      markVoided.run(saleId)
      for (const item of items) {
        restoreStock.run(item.quantity, item.product_id)
        
        // Restore to batch to prevent FEFO engine desync
        const batch = getBatch.get(item.product_id)
        if (batch) {
          restoreBatchStock.run(item.quantity, batch.id)
        } else {
          const prod = getProduct.get(item.product_id)
          insertNewBatch.run(item.product_id, 'RESTORE-' + saleId, item.quantity, prod?.cost_price || 0, prod?.expiry_date || null)
        }
      }
      insertAudit.run(sessionUser.id, 'VOID_SALE', `Voided sale ${sale.receipt_number}`)
    })

    try {
      transaction()
      return { success: true }
    } catch(err) {
      return { success: false, error: err.message }
    }
  })

  registerIpcHandler(ipcMain, 'db:generateZReport', (_, requestedCashierId) => {
    const sessionUser = getSessionUser()
    const targetCashierId =
      sessionUser.role === 'admin' && Number.isInteger(Number(requestedCashierId))
        ? Number(requestedCashierId)
        : sessionUser.id

    // Calculates shift totals for today for this specific cashier
    const stats = db.prepare(`
      SELECT 
        COUNT(id) as transactionCount,
        COALESCE(SUM(total), 0) as totalRevenue,
        COALESCE(SUM(CASE WHEN payment_type = 'cash' THEN total ELSE 0 END), 0) as cashRevenue,
        COALESCE(SUM(CASE WHEN payment_type = 'pos' THEN total ELSE 0 END), 0) as posRevenue,
        COALESCE(SUM(CASE WHEN payment_type = 'transfer' THEN total ELSE 0 END), 0) as transferRevenue,
        COALESCE(SUM(CASE WHEN payment_type = 'hmo' THEN total ELSE 0 END), 0) as hmoRevenue
      FROM sales
      WHERE cashier_id = ? 
        AND is_voided = 0 
        AND date(created_at, 'localtime') = date('now', 'localtime')
    `).get(targetCashierId)

    return stats
  })

  // --- HMO HANDLERS ---
  registerIpcHandler(ipcMain, 'db:getHMOProviders', (_, includeInactive = false) => {
    if (includeInactive) {
      return db.prepare('SELECT * FROM hmo_providers ORDER BY name ASC').all()
    }
    return db.prepare('SELECT * FROM hmo_providers WHERE is_active = 1 ORDER BY name ASC').all()
  })

  registerIpcHandler(ipcMain, 'db:addHMOProvider', (_, provider) => {
    const stmt = db.prepare(`
      INSERT INTO hmo_providers (name, code, contact_person, phone, email, payment_terms)
      VALUES (@name, @code, @contact_person, @phone, @email, @payment_terms)
    `)
    return stmt.run(provider)
  })

  registerIpcHandler(ipcMain, 'db:updateHMOProvider', (_, id, provider) => {
    const stmt = db.prepare(`
      UPDATE hmo_providers 
      SET name = @name, code = @code, contact_person = @contact_person, phone = @phone, email = @email, payment_terms = @payment_terms, is_active = @is_active
      WHERE id = @id
    `)
    return stmt.run({ ...provider, id })
  })

  registerIpcHandler(ipcMain, 'db:getHMOPayments', () => {
    return db.prepare(`
      SELECT p.*, h.name as provider 
      FROM hmo_payments p 
      JOIN hmo_providers h ON p.hmo_provider_id = h.id 
      ORDER BY p.created_at DESC
    `).all()
  })

  registerIpcHandler(ipcMain, 'db:recordHMOPayment', (_, paymentId) => {
    const stmt = db.prepare(`
      UPDATE hmo_payments 
      SET status = 'received', received_date = CURRENT_TIMESTAMP 
      WHERE id = ?
    `)
    return stmt.run(paymentId)
  })

  // --- PROCUREMENT HANDLERS ---
  registerIpcHandler(ipcMain, 'db:getSuppliers', () => {
    return db.prepare('SELECT * FROM suppliers ORDER BY name ASC').all()
  })

  registerIpcHandler(ipcMain, 'db:addSupplier', (_, supplier) => {
    const stmt = db.prepare(`
      INSERT INTO suppliers (name, contact_person, phone, email, address)
      VALUES (@name, @contact_person, @phone, @email, @address)
    `)
    return stmt.run(supplier)
  })

  registerIpcHandler(ipcMain, 'db:getPurchaseOrders', () => {
    return db.prepare(`
      SELECT p.*, s.name as supplier_name 
      FROM purchase_orders p
      LEFT JOIN suppliers s ON p.supplier_id = s.id
      ORDER BY p.created_at DESC
    `).all()
  })

  registerIpcHandler(ipcMain, 'db:createPurchaseOrder', (_, poData) => {
    const supplier_id = Number(poData?.supplier_id)
    const items = Array.isArray(poData?.items) ? poData.items : []
    if (!Number.isInteger(supplier_id) || supplier_id <= 0 || items.length === 0) {
      return { success: false, error: 'Valid supplier and at least one item are required.' }
    }

    const po_number = 'PO-' + Date.now() + Math.floor(Math.random() * 1000)

    let poId = null
    const transaction = db.transaction(() => {
      let computedTotal = 0
      const cleanItems = items.map(item => {
        const product_id = Number(item.product_id)
        const quantity = Number(item.quantity)
        const expected_cost = Number(item.expected_cost)
        if (!Number.isInteger(product_id) || product_id <= 0) {
          throw new Error('Invalid product in purchase order.')
        }
        if (!Number.isInteger(quantity) || quantity <= 0) {
          throw new Error('Purchase order item quantity must be a positive whole number.')
        }
        if (!Number.isFinite(expected_cost) || expected_cost < 0) {
          throw new Error('Purchase order cost cannot be negative.')
        }
        computedTotal = Number((computedTotal + quantity * expected_cost).toFixed(2))
        return { product_id, quantity, expected_cost }
      })

      const info = db.prepare(`
        INSERT INTO purchase_orders (po_number, supplier_id, total_amount) VALUES (?, ?, ?)
      `).run(po_number, supplier_id, computedTotal)
      poId = info.lastInsertRowid

      const insertItem = db.prepare(`
        INSERT INTO purchase_order_items (po_id, product_id, quantity, expected_cost) VALUES (?, ?, ?, ?)
      `)
      for (const item of cleanItems) {
        insertItem.run(poId, item.product_id, item.quantity, item.expected_cost)
      }
    })
    try {
      transaction()
      return { success: true, poId, po_number }
    } catch (err) {
      console.error(err)
      return { success: false, error: err.message }
    }
  })

  registerIpcHandler(ipcMain, 'db:receivePurchaseOrder', (_, po_id) => {
    const transaction = db.transaction(() => {
      const po = db.prepare('SELECT * FROM purchase_orders WHERE id = ?').get(po_id)
      if (!po || po.status === 'received') throw new Error('PO not found or already received')

      const items = db.prepare('SELECT * FROM purchase_order_items WHERE po_id = ?').all(po_id)
      const batch_number = 'BATCH-' + Date.now()

      db.prepare(`UPDATE purchase_orders SET status = 'received' WHERE id = ?`).run(po_id)
      
      const insertBatch = db.prepare(`
        INSERT INTO product_batches (product_id, batch_number, quantity, cost_price, expiry_date)
        VALUES (?, ?, ?, ?, ?)
      `)
      const updateProductStock = db.prepare(`
        UPDATE products SET quantity = quantity + ?, cost_price = ? WHERE id = ?
      `)

      for (const item of items) {
        // Expiry date defaults to 1 year from now for auto-receive
        const expiry = new Date()
        expiry.setFullYear(expiry.getFullYear() + 1)
        
        insertBatch.run(item.product_id, batch_number, item.quantity, item.expected_cost, expiry.toISOString().split('T')[0])
        updateProductStock.run(item.quantity, item.expected_cost, item.product_id)
      }
    })
    try {
      transaction()
      return { success: true }
    } catch(err) {
      console.error(err)
      return { success: false, error: err.message }
    }
  })

  // --- CLINICAL & CRM HANDLERS ---
  registerIpcHandler(ipcMain, 'db:getCustomers', () => {
    return db.prepare('SELECT * FROM customers ORDER BY name ASC').all()
  })

  registerIpcHandler(ipcMain, 'db:addCustomer', (_, customer) => {
    const stmt = db.prepare(`
      INSERT INTO customers (name, phone, email, points)
      VALUES (@name, @phone, @email, 0)
    `)
    return stmt.run(customer)
  })

  registerIpcHandler(ipcMain, 'db:getPrescriptions', (_, customer_id) => {
    if (customer_id) {
      return db.prepare('SELECT * FROM prescriptions WHERE customer_id = ? ORDER BY created_at DESC').all(customer_id)
    }
    return db.prepare(`
      SELECT p.*, c.name as customer_name 
      FROM prescriptions p
      LEFT JOIN customers c ON p.customer_id = c.id
      ORDER BY p.created_at DESC
    `).all()
  })

  registerIpcHandler(ipcMain, 'db:addPrescription', (_, rx) => {
    const stmt = db.prepare(`
      INSERT INTO prescriptions (customer_id, doctor_name, hospital, notes)
      VALUES (@customer_id, @doctor_name, @hospital, @notes)
    `)
    return stmt.run(rx)
  })

  registerIpcHandler(ipcMain, 'db:getConsultations', (_, customer_id) => {
    if (customer_id) {
      return db.prepare('SELECT * FROM consultations WHERE customer_id = ? ORDER BY created_at DESC').all(customer_id)
    }
    return db.prepare(`
      SELECT c.*, cust.name as customer_name, u.name as pharmacist_name
      FROM consultations c
      LEFT JOIN customers cust ON c.customer_id = cust.id
      LEFT JOIN users u ON c.pharmacist_id = u.id
      ORDER BY c.created_at DESC
    `).all()
  })

  registerIpcHandler(ipcMain, 'db:addConsultation', (_, log) => {
    const sessionUser = getSessionUser()
    const stmt = db.prepare(`
      INSERT INTO consultations (customer_id, pharmacist_id, symptoms, diagnosis, treatment_plan)
      VALUES (@customer_id, @pharmacist_id, @symptoms, @diagnosis, @treatment_plan)
    `)
    return stmt.run({ ...log, pharmacist_id: sessionUser.id })
  })

  // --- REPORTS & DASHBOARD HANDLERS ---
  registerIpcHandler(ipcMain, 'db:getDashboardStats', () => {
    const stats = db.prepare(`
      SELECT 
        COALESCE(SUM(total), 0) as totalSales,
        COALESCE(SUM(CASE WHEN payment_type = 'hmo' THEN total ELSE 0 END), 0) as hmoSales,
        COUNT(id) as totalTransactionsToday
      FROM sales 
      WHERE date(created_at, 'localtime') = date('now', 'localtime') AND is_voided = 0
    `).get()
    
    // For 30 day metrics in Reports:
    const monthSales = db.prepare(`
      SELECT COALESCE(SUM(total), 0) as totalSales
      FROM sales 
      WHERE strftime('%Y-%m', created_at, 'localtime') = strftime('%Y-%m', 'now', 'localtime') AND is_voided = 0
    `).get()

    const monthCost = db.prepare(`
      SELECT COALESCE(SUM(si.quantity * p.cost_price), 0) as totalCost
      FROM sales s
      JOIN sale_items si ON s.id = si.sale_id
      JOIN products p ON si.product_id = p.id
      WHERE strftime('%Y-%m', s.created_at, 'localtime') = strftime('%Y-%m', 'now', 'localtime') AND s.is_voided = 0
    `).get()

    const lowStockCount = db.prepare(`
      SELECT COUNT(*) as count FROM products WHERE quantity <= reorder_level AND is_active = 1
    `).get().count

    const recentSales = db.prepare(`
      SELECT * FROM sales WHERE is_voided = 0 ORDER BY created_at DESC LIMIT 5
    `).all()

    return {
      totalSales: monthSales.totalSales,
      totalCost: monthCost.totalCost,
      grossProfit: monthSales.totalSales - monthCost.totalCost,
      todayRevenue: stats.totalSales,
      hmoSales: stats.hmoSales,
      totalTransactionsToday: stats.totalTransactionsToday,
      lowStockCount,
      recentSales
    }
  })

  registerIpcHandler(ipcMain, 'db:getDepletionForecast', () => {
    // Calculates average daily sales for each product over the last 30 days
    // Then divides current stock by average daily sales to get days until depletion.
    return db.prepare(`
      SELECT 
        p.id, 
        p.name, 
        p.quantity, 
        p.reorder_level,
        COALESCE(SUM(si.quantity), 0) as sold_last_30_days,
        (COALESCE(SUM(si.quantity), 0) / 30.0) as daily_velocity
      FROM products p
      LEFT JOIN sale_items si ON p.id = si.product_id
      LEFT JOIN sales s ON si.sale_id = s.id AND s.created_at >= date('now', '-30 days') AND s.is_voided = 0
      WHERE p.is_active = 1
      GROUP BY p.id
      ORDER BY daily_velocity DESC
    `).all()
  })

  registerIpcHandler(ipcMain, 'db:getSalesAnalytics', () => {
    // Group sales by day for the last 7 days for charting, split by payment type
    return db.prepare(`
      SELECT 
        date(created_at, 'localtime') as date,
        strftime('%w', created_at, 'localtime') as day_index,
        SUM(CASE WHEN payment_type != 'hmo' THEN total ELSE 0 END) as cash,
        SUM(CASE WHEN payment_type = 'hmo' THEN total ELSE 0 END) as hmo,
        SUM(total) as revenue,
        COUNT(id) as transaction_count
      FROM sales
      WHERE date(created_at, 'localtime') >= date('now', 'localtime', '-7 days') AND is_voided = 0
      GROUP BY date(created_at, 'localtime')
      ORDER BY date(created_at, 'localtime') ASC
    `).all()
  })

  // --- ALERTS HANDLERS ---
  registerIpcHandler(ipcMain, 'db:getExpiryAlerts', () => {
    return db.prepare(`
      SELECT b.id, p.name, p.category, b.quantity, b.expiry_date, 
             CAST(julianday(b.expiry_date) - julianday('now', 'localtime') AS INTEGER) as days_remaining
      FROM product_batches b 
      JOIN products p ON b.product_id = p.id 
      WHERE p.is_active = 1 AND b.quantity > 0 AND b.expiry_date IS NOT NULL AND b.expiry_date <= date('now', 'localtime', '+90 days') 
      ORDER BY b.expiry_date ASC
    `).all()
  })

  registerIpcHandler(ipcMain, 'db:getStockAlerts', () => {
    return db.prepare(`
      SELECT id, name, category, quantity as current_stock, reorder_level, (reorder_level - quantity) as deficit 
      FROM products 
      WHERE is_active = 1 AND quantity <= reorder_level 
      ORDER BY deficit DESC
    `).all()
  })

  // --- DATA MANAGEMENT (BACKUP & RESTORE) ---
  registerIpcHandler(ipcMain, 'db:backup', async () => {
    const defaultPath = join(app.getPath('documents'), `pharmdesk_backup_${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`)
    
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Save Database Backup',
      defaultPath,
      filters: [{ name: 'SQLite Database', extensions: ['sqlite'] }]
    })

    if (!canceled && filePath) {
      try {
        // WAL mode requires VACUUM INTO to create a safe backup; escape single quotes in file path
        const escapedPath = filePath.replace(/'/g, "''")
        db.prepare(`VACUUM INTO '${escapedPath}'`).run()
        return { success: true, filePath }
      } catch(err) {
        return { success: false, error: err.message }
      }
    }
    return { success: false, canceled: true }
  })

  registerIpcHandler(ipcMain, 'db:restore', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Restore Database Backup',
      properties: ['openFile'],
      filters: [{ name: 'SQLite Database', extensions: ['sqlite'] }]
    })

    if (!canceled && filePaths.length > 0) {
      const dbPath = join(app.getPath('userData'), 'pharmdesk.sqlite')
      const sourcePath = filePaths[0]
      let testDb = null
      try {
        // Verify backup can be decrypted with current hardware key and contains expected schema
        const activeKey = createHash('sha256').update(getActiveHardwareId() + DB_SALT).digest('hex')
        testDb = new Database(sourcePath, { readonly: true })
        testDb.pragma(`key = '${activeKey}'`)
        const usersTable = testDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get()
        testDb.close()
        testDb = null
        if (!usersTable) {
          return { success: false, error: 'Selected file is not a valid Nucera database backup.' }
        }

        db.close() // Close current connection
        fs.copyFileSync(sourcePath, dbPath) // Overwrite DB
        app.relaunch() // Restart app to load new DB
        app.exit(0)
        return { success: true }
      } catch(err) {
        if (testDb) try { testDb.close() } catch { /* ignore */ }
        return { success: false, error: err.message }
      }
    }
    return { success: false, canceled: true }
  })
}

export function getDb() {
  return db
}
