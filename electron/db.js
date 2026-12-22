import Database from 'better-sqlite3-multiple-ciphers'
import { app, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { createHash } from 'crypto'
import fs from 'fs'
import { networkInterfaces } from 'os'

import { getHardwareId, getLegacyHardwareIds } from './license.js'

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

  // Seed default admin if empty
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count
  if (userCount === 0) {
    const pinHash = createHash('sha256').update('0000').digest('hex')
    db.prepare('INSERT INTO users (name, role, pin) VALUES (?, ?, ?)')
      .run('Administrator', 'admin', pinHash)
  }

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
  ipcMain.handle('db:getSettings', () => {
    const rows = db.prepare('SELECT key, value FROM settings').all()
    const settings = {}
    rows.forEach(r => { settings[r.key] = r.value })
    return settings
  })

  ipcMain.handle('db:updateSettings', (_, newSettings) => {
    const updateStmt = db.prepare('UPDATE settings SET value = ? WHERE key = ?')
    const transaction = db.transaction((settingsObj) => {
      for (const [key, value] of Object.entries(settingsObj)) {
        updateStmt.run(value, key)
      }
    })
    try {
      transaction(newSettings)
      return { success: true }
    } catch (error) {
      console.error(error)
      return { success: false, error: error.message }
    }
  })

  // --- AUTH & USER HANDLERS ---
  ipcMain.handle('auth:login', (_, pin) => {
    const pinHash = createHash('sha256').update(pin).digest('hex')
    const user = db.prepare('SELECT id, name, role FROM users WHERE pin = ? AND is_active = 1').get(pinHash)
    if (user) {
      return { success: true, user }
    }
    return { success: false, error: 'Invalid PIN or deactivated account' }
  })

  ipcMain.handle('db:getUsers', () => {
    return db.prepare('SELECT id, name, role, is_active FROM users ORDER BY name ASC').all()
  })

  ipcMain.handle('db:addUser', (_, userData) => {
    const { name, role, pin } = userData
    const pinHash = createHash('sha256').update(pin).digest('hex')
    const stmt = db.prepare('INSERT INTO users (name, role, pin) VALUES (?, ?, ?)')
    return stmt.run(name, role, pinHash)
  })

  ipcMain.handle('db:resetPin', (_, id, newPin) => {
    const pinHash = createHash('sha256').update(newPin).digest('hex')
    return db.prepare('UPDATE users SET pin = ? WHERE id = ?').run(pinHash, id)
  })

  ipcMain.handle('db:toggleUserStatus', (_, id, is_active) => {
    return db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, id)
  })

  // --- INVENTORY HANDLERS ---
  ipcMain.handle('db:getProducts', () => {
    return db.prepare('SELECT * FROM products WHERE is_active = 1 ORDER BY name ASC').all()
  })

  ipcMain.handle('db:addProduct', (_, product) => {
    const insertProduct = db.prepare(`
      INSERT INTO products (name, generic_name, category, barcode, cost_price, selling_price, quantity, reorder_level, expiry_date)
      VALUES (@name, @generic_name, @category, @barcode, @cost_price, @selling_price, @quantity, @reorder_level, @expiry_date)
    `)
    const insertBatch = db.prepare(`
      INSERT INTO product_batches (product_id, batch_number, quantity, cost_price, expiry_date)
      VALUES (?, ?, ?, ?, ?)
    `)

    const qty = parseInt(product.quantity) || 0
    const cost = parseFloat(product.cost_price) || 0
    const cleanProduct = {
      name: product.name,
      generic_name: product.generic_name || '',
      category: product.category || 'Others',
      barcode: product.barcode && String(product.barcode).trim() !== '' ? String(product.barcode).trim() : null,
      cost_price: cost,
      selling_price: parseFloat(product.selling_price) || 0,
      quantity: qty,
      reorder_level: parseInt(product.reorder_level) || 10,
      expiry_date: product.expiry_date || null
    }

    return db.transaction(() => {
      const info = insertProduct.run(cleanProduct)
      if (qty > 0) {
        insertBatch.run(info.lastInsertRowid, 'INIT-' + info.lastInsertRowid, qty, cost, cleanProduct.expiry_date)
      }
      return info
    })()
  })

  ipcMain.handle('db:bulkImportProducts', (_, products) => {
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
          const qty = parseInt(p.quantity) || 0
          const cost = parseFloat(p.cost_price) || 0
          const expiry = p.expiry_date || null
          const info = stmt.run({
            name: p.name,
            generic_name: p.generic_name || '',
            category: p.category || 'Others',
            barcode: p.barcode && String(p.barcode).trim() !== '' ? String(p.barcode).trim() : null,
            cost_price: cost,
            selling_price: parseFloat(p.selling_price) || 0,
            quantity: qty,
            reorder_level: parseInt(p.reorder_level) || 10,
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

  ipcMain.handle('db:updateProduct', (_, id, product) => {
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
      barcode: product.barcode && String(product.barcode).trim() !== '' ? String(product.barcode).trim() : null,
      expiry_date: product.expiry_date || null
    })
  })

  ipcMain.handle('db:deleteProduct', (_, id) => {
    // Soft Delete
    return db.prepare('UPDATE products SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(id)
  })

  // --- SALES HANDLERS ---
  ipcMain.handle('db:recordSale', (_, saleData) => {
    const { payment_type, subtotal, discount, total, cashier_id, patient_name, customer_id, items, hmo_provider_id, hmo_card_number } = saleData
    const receipt_number = 'REC-' + Date.now() + Math.floor(Math.random() * 1000)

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

    const transaction = db.transaction(() => {
      const info = insertSale.run(receipt_number, payment_type, subtotal, discount, total, cashier_id, patient_name, hmo_provider_id || null, hmo_card_number || null)
      saleId = info.lastInsertRowid

      for (const item of items) {
        insertItem.run(saleId, item.id, item.name, item.quantity, item.selling_price, item.quantity * item.selling_price)
        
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

      if (customer_id) {
        // Give 1 point for every 100 spent
        const pointsEarned = Math.floor(total / 100)
        if (pointsEarned > 0) updateLoyalty.run(pointsEarned, customer_id)
      }

      if (payment_type === 'hmo' && hmo_provider_id) {
        const insertHmoPayment = db.prepare(`
          INSERT INTO hmo_payments (hmo_provider_id, amount, period_start, period_end, status)
          VALUES (?, ?, date('now', 'localtime'), date('now', 'localtime'), 'pending')
        `)
        insertHmoPayment.run(hmo_provider_id, total)
      }

      insertAudit.run(cashier_id, 'SALE', `Processed sale ${receipt_number} for total ${total}`)
    })

    try {
      transaction()
      return { success: true, saleId, receipt_number }
    } catch (err) {
      console.error('Sale transaction failed:', err)
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('db:getSalesHistory', () => {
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

  ipcMain.handle('db:voidSale', (_, saleId, adminId) => {
    // A void must reverse stock deductions, deduct loyalty points, and mark as voided.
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
      insertAudit.run(adminId || 1, 'VOID_SALE', `Voided sale ${sale.receipt_number}`)
    })

    try {
      transaction()
      return { success: true }
    } catch(err) {
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('db:generateZReport', (_, cashierId) => {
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
    `).get(cashierId)

    return stats
  })

  // --- HMO HANDLERS ---
  ipcMain.handle('db:getHMOProviders', (_, includeInactive = false) => {
    if (includeInactive) {
      return db.prepare('SELECT * FROM hmo_providers ORDER BY name ASC').all()
    }
    return db.prepare('SELECT * FROM hmo_providers WHERE is_active = 1 ORDER BY name ASC').all()
  })

  ipcMain.handle('db:addHMOProvider', (_, provider) => {
    const stmt = db.prepare(`
      INSERT INTO hmo_providers (name, code, contact_person, phone, email, payment_terms)
      VALUES (@name, @code, @contact_person, @phone, @email, @payment_terms)
    `)
    return stmt.run(provider)
  })

  ipcMain.handle('db:updateHMOProvider', (_, id, provider) => {
    const stmt = db.prepare(`
      UPDATE hmo_providers 
      SET name = @name, code = @code, contact_person = @contact_person, phone = @phone, email = @email, payment_terms = @payment_terms, is_active = @is_active
      WHERE id = @id
    `)
    return stmt.run({ ...provider, id })
  })

  ipcMain.handle('db:getHMOPayments', () => {
    return db.prepare(`
      SELECT p.*, h.name as provider 
      FROM hmo_payments p 
      JOIN hmo_providers h ON p.hmo_provider_id = h.id 
      ORDER BY p.created_at DESC
    `).all()
  })

  ipcMain.handle('db:recordHMOPayment', (_, paymentId) => {
    const stmt = db.prepare(`
      UPDATE hmo_payments 
      SET status = 'received', received_date = CURRENT_TIMESTAMP 
      WHERE id = ?
    `)
    return stmt.run(paymentId)
  })

  // --- PROCUREMENT HANDLERS ---
  ipcMain.handle('db:getSuppliers', () => {
    return db.prepare('SELECT * FROM suppliers ORDER BY name ASC').all()
  })

  ipcMain.handle('db:addSupplier', (_, supplier) => {
    const stmt = db.prepare(`
      INSERT INTO suppliers (name, contact_person, phone, email, address)
      VALUES (@name, @contact_person, @phone, @email, @address)
    `)
    return stmt.run(supplier)
  })

  ipcMain.handle('db:getPurchaseOrders', () => {
    return db.prepare(`
      SELECT p.*, s.name as supplier_name 
      FROM purchase_orders p
      LEFT JOIN suppliers s ON p.supplier_id = s.id
      ORDER BY p.created_at DESC
    `).all()
  })

  ipcMain.handle('db:createPurchaseOrder', (_, poData) => {
    const { supplier_id, total_amount, items } = poData
    const po_number = 'PO-' + Date.now() + Math.floor(Math.random() * 1000)

    let poId = null
    const transaction = db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO purchase_orders (po_number, supplier_id, total_amount) VALUES (?, ?, ?)
      `).run(po_number, supplier_id, total_amount)
      poId = info.lastInsertRowid

      const insertItem = db.prepare(`
        INSERT INTO purchase_order_items (po_id, product_id, quantity, expected_cost) VALUES (?, ?, ?, ?)
      `)
      for (const item of items) {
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

  ipcMain.handle('db:receivePurchaseOrder', (_, po_id) => {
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
  ipcMain.handle('db:getCustomers', () => {
    return db.prepare('SELECT * FROM customers ORDER BY name ASC').all()
  })

  ipcMain.handle('db:addCustomer', (_, customer) => {
    const stmt = db.prepare(`
      INSERT INTO customers (name, phone, email, points)
      VALUES (@name, @phone, @email, @points)
    `)
    return stmt.run({ ...customer, points: customer.points || 0 })
  })

  ipcMain.handle('db:getPrescriptions', (_, customer_id) => {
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

  ipcMain.handle('db:addPrescription', (_, rx) => {
    const stmt = db.prepare(`
      INSERT INTO prescriptions (customer_id, doctor_name, hospital, notes)
      VALUES (@customer_id, @doctor_name, @hospital, @notes)
    `)
    return stmt.run(rx)
  })

  ipcMain.handle('db:getConsultations', (_, customer_id) => {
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

  ipcMain.handle('db:addConsultation', (_, log) => {
    const stmt = db.prepare(`
      INSERT INTO consultations (customer_id, pharmacist_id, symptoms, diagnosis, treatment_plan)
      VALUES (@customer_id, @pharmacist_id, @symptoms, @diagnosis, @treatment_plan)
    `)
    return stmt.run(log)
  })

  // --- REPORTS & DASHBOARD HANDLERS ---
  ipcMain.handle('db:getDashboardStats', () => {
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

  ipcMain.handle('db:getDepletionForecast', () => {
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

  ipcMain.handle('db:getSalesAnalytics', () => {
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
  ipcMain.handle('db:getExpiryAlerts', () => {
    return db.prepare(`
      SELECT b.id, p.name, p.category, b.quantity, b.expiry_date, 
             CAST(julianday(b.expiry_date) - julianday('now', 'localtime') AS INTEGER) as days_remaining
      FROM product_batches b 
      JOIN products p ON b.product_id = p.id 
      WHERE p.is_active = 1 AND b.quantity > 0 AND b.expiry_date IS NOT NULL AND b.expiry_date <= date('now', 'localtime', '+90 days') 
      ORDER BY b.expiry_date ASC
    `).all()
  })

  ipcMain.handle('db:getStockAlerts', () => {
    return db.prepare(`
      SELECT id, name, category, quantity as current_stock, reorder_level, (reorder_level - quantity) as deficit 
      FROM products 
      WHERE is_active = 1 AND quantity <= reorder_level 
      ORDER BY deficit DESC
    `).all()
  })

  // --- DATA MANAGEMENT (BACKUP & RESTORE) ---
  ipcMain.handle('db:backup', async () => {
    const dbPath = join(app.getPath('userData'), 'pharmdesk.sqlite')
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

  ipcMain.handle('db:restore', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Restore Database Backup',
      properties: ['openFile'],
      filters: [{ name: 'SQLite Database', extensions: ['sqlite'] }]
    })

    if (!canceled && filePaths.length > 0) {
      const dbPath = join(app.getPath('userData'), 'pharmdesk.sqlite')
      const sourcePath = filePaths[0]
      try {
        db.close() // Close current connection
        fs.copyFileSync(sourcePath, dbPath) // Overwrite DB
        app.relaunch() // Restart app to load new DB
        app.exit(0)
        return { success: true }
      } catch(err) {
        return { success: false, error: err.message }
      }
    }
    return { success: false, canceled: true }
  })
}

export function getDb() {
  return db
}
