import { ipcMain } from 'electron'
import { networkInterfaces } from 'os'
import { execFileSync, execSync } from 'child_process'
import { createHash } from 'crypto'
import { getActiveHardwareId } from './db.js'
import { registerIpcHandler } from './security.js'
import {
  checkClockRollback,
  getDaysRemaining,
  parseEd25519PublicKey,
  resolveLegacyAesConfig,
  validateLicenseKey as validateLicenseKeyCore
} from './licenseCore.js'

const RAW_PUBLIC_KEY =
  (import.meta.env && import.meta.env.MAIN_VITE_LICENSE_PUBLIC_KEY) ||
  process.env.MAIN_VITE_LICENSE_PUBLIC_KEY ||
  ''

const EXPLICIT_LEGACY_KEY =
  (import.meta.env && import.meta.env.MAIN_VITE_LICENSE_KEY) ||
  process.env.MAIN_VITE_LICENSE_KEY ||
  ''
const EXPLICIT_LEGACY_IV =
  (import.meta.env && import.meta.env.MAIN_VITE_LICENSE_IV) ||
  process.env.MAIN_VITE_LICENSE_IV ||
  ''
const EXPLICIT_LEGACY_SALT =
  (import.meta.env && import.meta.env.MAIN_VITE_LICENSE_SALT) ||
  process.env.MAIN_VITE_LICENSE_SALT ||
  ''

let cachedHwid = null
let cachedPublicKey = undefined

function getEd25519PublicKey() {
  if (cachedPublicKey !== undefined) return cachedPublicKey
  cachedPublicKey = parseEd25519PublicKey(RAW_PUBLIC_KEY)
  return cachedPublicKey
}

function getLegacyAesConfig() {
  return resolveLegacyAesConfig({
    rawPublicKey: RAW_PUBLIC_KEY,
    explicitKey: EXPLICIT_LEGACY_KEY,
    explicitIv: EXPLICIT_LEGACY_IV,
    explicitSalt: EXPLICIT_LEGACY_SALT
  })
}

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

function validateLicenseKey(rawKey, currentHwId) {
  return validateLicenseKeyCore(rawKey, currentHwId, {
    publicKey: getEd25519PublicKey(),
    legacyConfig: getLegacyAesConfig()
  })
}

function upsertSetting(db, key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value)
}

function checkAndUpdateClock(db) {
  const nowMs = Date.now()
  const rawLastSeen = db.prepare("SELECT value FROM settings WHERE key = 'last_seen_at'").get()?.value
  const result = checkClockRollback(rawLastSeen, nowMs)
  if (result.ok && result.shouldPersist) {
    upsertSetting(db, 'last_seen_at', new Date(nowMs).toISOString())
  }
  return result
}

export function setupLicense(db) {
  const hardwareId = getActiveHardwareId()

  // Ensure hardware_id is saved
  upsertSetting(db, 'hardware_id', hardwareId)

  if (!getEd25519PublicKey()) {
    console.warn('[license] MAIN_VITE_LICENSE_PUBLIC_KEY is not set; falling back to legacy AES verification.')
  }

  registerIpcHandler(ipcMain, 'license:checkStatus', () => {
    const licenseKey = db.prepare("SELECT value FROM settings WHERE key = 'license_key'").get()?.value
    if (!licenseKey) {
      return { valid: false, hardwareId, daysRemaining: 0 }
    }

    const validation = validateLicenseKey(licenseKey, hardwareId)
    if (!validation.valid) {
      return { valid: false, hardwareId, daysRemaining: 0, error: validation.error }
    }

    const clock = checkAndUpdateClock(db)
    if (!clock.ok) {
      return {
        valid: false,
        clockTampered: true,
        hardwareId,
        daysRemaining: 0,
        expiryDate: validation.expiryDate,
        error: 'System clock appears to have been moved backward. Please correct your date and time.'
      }
    }

    // Always derive expiry strictly from the cryptographically verified key payload
    const daysRemaining = getDaysRemaining(validation.expiryDate, clock.nowMs)
    if (daysRemaining <= 0) {
      return {
        valid: false,
        expired: true,
        hardwareId,
        daysRemaining: 0,
        expiryDate: validation.expiryDate,
        plan: validation.plan,
        version: validation.version,
        error: 'Your license has expired.'
      }
    }

    return {
      valid: true,
      hardwareId,
      daysRemaining,
      expiryDate: validation.expiryDate,
      plan: validation.plan,
      licenseId: validation.licenseId,
      version: validation.version
    }
  })

  registerIpcHandler(ipcMain, 'license:activate', (_, rawKey) => {
    const key = String(rawKey || '').trim()
    const validation = validateLicenseKey(key, hardwareId)
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }

    const nowMs = Date.now()
    const daysRemaining = getDaysRemaining(validation.expiryDate, nowMs)
    if (daysRemaining <= 0) {
      return { success: false, error: `This license key expired on ${validation.expiryDate}.` }
    }

    db.transaction(() => {
      upsertSetting(db, 'license_key', key)
      // Stored strictly for informational display; checkStatus never trusts this field
      upsertSetting(db, 'license_expiry', validation.expiryDate)
      const rawLastSeen = db.prepare("SELECT value FROM settings WHERE key = 'last_seen_at'").get()?.value
      const lastSeenMs = rawLastSeen ? Date.parse(rawLastSeen) : NaN
      if (Number.isNaN(lastSeenMs) || nowMs > lastSeenMs) {
        upsertSetting(db, 'last_seen_at', new Date(nowMs).toISOString())
      }
    })()

    return {
      success: true,
      hardwareId,
      daysRemaining,
      expiryDate: validation.expiryDate,
      plan: validation.plan,
      licenseId: validation.licenseId,
      version: validation.version
    }
  })
}
