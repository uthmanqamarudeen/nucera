import { ipcMain } from 'electron'
import { networkInterfaces } from 'os'
import { execFileSync, execSync } from 'child_process'
import { createDecipheriv, createHash } from 'crypto'
import { getActiveHardwareId } from './db.js'

const SECRET_KEY = Buffer.from(
  (import.meta.env && import.meta.env.MAIN_VITE_LICENSE_KEY) ||
    process.env.MAIN_VITE_LICENSE_KEY ||
    'NuceraDemoDevelopmentSecretKey32',
  'utf-8'
)
const SECRET_IV = Buffer.from(
  (import.meta.env && import.meta.env.MAIN_VITE_LICENSE_IV) ||
    process.env.MAIN_VITE_LICENSE_IV ||
    'NuceraDemoInit16',
  'utf-8'
)
const SECRET_SALT =
  (import.meta.env && import.meta.env.MAIN_VITE_LICENSE_SALT) ||
  process.env.MAIN_VITE_LICENSE_SALT ||
  'NUCERA_DEMO_SALT'

let cachedHwid = null

function getHardwareDetails() {
  if (process.platform === 'win32') {
    // 1. Modern PowerShell CIM (standard on Windows 10/11, works even when WMIC is deprecated/removed)
    try {
      const psCmd = '$b=(Get-CimInstance Win32_BaseBoard).SerialNumber;$c=(Get-CimInstance Win32_Processor | Select-Object -First 1).ProcessorId;$d=(Get-CimInstance Win32_DiskDrive | Select-Object -First 1).SerialNumber;"$b|$c|$d"'
      const out = execFileSync(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCmd],
        { encoding: 'utf8', timeout: 15000, stdio: ['pipe', 'pipe', 'ignore'] }
      ).trim()
      if (out && out.includes('|')) {
        return out
      }
    } catch {
      // PowerShell failed or timed out, proceed to WMIC fallback
    }

    // 2. Legacy WMIC (fallback for older Windows versions or systems with WMIC feature enabled)
    try {
      const mb = execSync('wmic baseboard get serialnumber', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).replace('SerialNumber', '').trim()
      const cpu = execSync('wmic cpu get processorid', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).replace('ProcessorId', '').trim()
      const disk = execSync('wmic diskdrive get serialnumber', { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).replace('SerialNumber', '').trim().split('\n')[0].trim()
      if (mb || cpu || disk) {
        return `${mb}|${cpu}|${disk}`
      }
    } catch {
      // WMIC not available
    }
  }

  // 3. Network MAC address fallback
  const interfaces = networkInterfaces()
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (!iface.internal && iface.mac && iface.mac !== '00:00:00:00:00:00') {
        return iface.mac
      }
    }
  }

  return 'DEFAULT_HARDWARE_ID_FALLBACK'
}

export function getHardwareId() {
  if (cachedHwid) return cachedHwid
  try {
    const details = getHardwareDetails()
    cachedHwid = createHash('sha256').update(details).digest('hex').substring(0, 16).toUpperCase()
    return cachedHwid
  } catch (err) {
    console.error('HWID generation error:', err)
    return 'DEFAULT_HARDWARE_ID_FALLBACK'
  }
}

export function getLegacyHardwareIds() {
  const interfaces = networkInterfaces()
  const hwids = new Set()
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (!iface.internal && iface.mac !== '00:00:00:00:00:00') {
        hwids.add(createHash('sha256').update(iface.mac).digest('hex').substring(0, 16).toUpperCase())
      }
    }
  }
  return Array.from(hwids)
}

function validateLicenseKey(key, currentHwId) {
  try {
    // Remove dashes from formatted key
    const base64Key = key.replace(/-/g, '')
    
    const decipher = createDecipheriv('aes-256-cbc', SECRET_KEY, SECRET_IV)
    let decrypted = decipher.update(base64Key, 'base64', 'utf8')
    decrypted += decipher.final('utf8')
    
    // Expected format: hardwareId|expiryDate|SECRET_SALT
    const parts = decrypted.split('|')
    if (parts.length === 3) {
      const [hwid, expiry, salt] = parts
      
      if (hwid === currentHwId && salt === SECRET_SALT) {
        return { valid: true, expiryDate: expiry }
      }
    }
    return { valid: false, error: 'Invalid key contents or hardware ID mismatch.' }
  } catch (err) {
    return { valid: false, error: 'Invalid license key format.' }
  }
}

export function setupLicense(db) {
  const hardwareId = getActiveHardwareId()
  
  // Ensure hardware_id is saved
  db.prepare('UPDATE settings SET value = ? WHERE key = ?').run(hardwareId, 'hardware_id')

  ipcMain.handle('license:checkStatus', () => {
    const licenseKey = db.prepare("SELECT value FROM settings WHERE key = 'license_key'").get()?.value
    const licenseExpiry = db.prepare("SELECT value FROM settings WHERE key = 'license_expiry'").get()?.value
    
    if (!licenseKey || !licenseExpiry) {
      return { valid: false, hardwareId, daysRemaining: 0 }
    }

    const validation = validateLicenseKey(licenseKey, hardwareId)
    if (!validation.valid) {
      return { valid: false, hardwareId, daysRemaining: 0 }
    }

    const expiryDate = new Date(licenseExpiry)
    const now = new Date()
    const daysRemaining = Math.ceil((expiryDate - now) / (1000 * 60 * 60 * 24))

    if (daysRemaining <= 0) {
      return { valid: false, hardwareId, daysRemaining: 0 }
    }

    return { valid: true, hardwareId, daysRemaining }
  })

  ipcMain.handle('license:activate', (_, key) => {
    const validation = validateLicenseKey(key, hardwareId)
    
    if (validation.valid) {
      const updateStmt = db.prepare('UPDATE settings SET value = ? WHERE key = ?')
      db.transaction(() => {
        updateStmt.run(key, 'license_key')
        updateStmt.run(new Date(validation.expiryDate).toISOString(), 'license_expiry')
      })()
      
      const daysRemaining = Math.ceil((new Date(validation.expiryDate) - new Date()) / (1000 * 60 * 60 * 24))
      return { success: true, hardwareId, daysRemaining }
    }
    
    return { success: false, error: validation.error }
  })
}
