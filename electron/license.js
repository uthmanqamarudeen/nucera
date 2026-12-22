import { ipcMain } from 'electron'
import { networkInterfaces } from 'os'
import { execFileSync, execSync } from 'child_process'
import { createDecipheriv, createHash, createPublicKey, verify } from 'crypto'
import { getActiveHardwareId } from './db.js'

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

const DEMO_LEGACY_KEY = 'NuceraDemoDevelopmentSecretKey32'
const DEMO_LEGACY_IV = 'NuceraDemoInit16'
const DEMO_LEGACY_SALT = 'NUCERA_DEMO_SALT'

const HWID_REGEX = /^[0-9A-F]{16}$/
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/
const CLOCK_ROLLBACK_TOLERANCE_MS = 24 * 60 * 60 * 1000

let cachedHwid = null
let cachedPublicKey = undefined

function getEd25519PublicKey() {
  if (cachedPublicKey !== undefined) return cachedPublicKey
  const normalized = String(RAW_PUBLIC_KEY || '').trim().replace(/\\n/g, '\n')
  if (!normalized) {
    cachedPublicKey = null
    return null
  }
  try {
    if (normalized.includes('BEGIN PUBLIC KEY')) {
      cachedPublicKey = createPublicKey({ key: normalized, format: 'pem', type: 'spki' })
    } else {
      const der = Buffer.from(normalized.replace(/\s+/g, ''), 'base64')
      cachedPublicKey = createPublicKey({ key: der, format: 'der', type: 'spki' })
    }
    return cachedPublicKey
  } catch (err) {
    console.error('Invalid MAIN_VITE_LICENSE_PUBLIC_KEY configuration:', err.message)
    cachedPublicKey = null
    return null
  }
}

function getLegacyAesConfig() {
  const hasPublicKey = Boolean(String(RAW_PUBLIC_KEY || '').trim())
  const hasAllExplicit = Boolean(EXPLICIT_LEGACY_KEY && EXPLICIT_LEGACY_IV && EXPLICIT_LEGACY_SALT)

  // Security guard: once Ed25519 is configured, never fall back to public demo AES defaults
  if (hasPublicKey && !hasAllExplicit) {
    return null
  }

  const keyStr = hasAllExplicit ? EXPLICIT_LEGACY_KEY : DEMO_LEGACY_KEY
  const ivStr = hasAllExplicit ? EXPLICIT_LEGACY_IV : DEMO_LEGACY_IV
  const salt = hasAllExplicit ? EXPLICIT_LEGACY_SALT : DEMO_LEGACY_SALT

  const keyBuf = Buffer.from(keyStr, 'utf8')
  const ivBuf = Buffer.from(ivStr, 'utf8')
  if (keyBuf.length !== 32 || ivBuf.length !== 16 || !salt) {
    console.error('Legacy AES license configuration has invalid key/IV length.')
    return null
  }
  return { keyBuf, ivBuf, salt }
}

function parseExpiryEndMs(dateStr) {
  if (typeof dateStr !== 'string') return null
  const match = DATE_REGEX.exec(dateStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const check = new Date(Date.UTC(year, month - 1, day))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return Date.UTC(year, month - 1, day, 23, 59, 59, 999)
}

function getDaysRemaining(expiryDateStr, nowMs = Date.now()) {
  const expiryMs = parseExpiryEndMs(expiryDateStr)
  if (expiryMs === null) return 0
  if (nowMs > expiryMs) return 0
  return Math.ceil((expiryMs - nowMs) / 86400000)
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

function validateV2LicenseKey(key, currentHwId) {
  const publicKey = getEd25519PublicKey()
  if (!publicKey) {
    return { valid: false, error: 'Ed25519 public key is not configured in this build.' }
  }

  const parts = key.split('.')
  if (parts.length !== 3 || parts[0] !== 'NC2' || !parts[1] || !parts[2]) {
    return { valid: false, error: 'Invalid license key format.' }
  }

  let sigBuf
  try {
    sigBuf = Buffer.from(parts[2], 'base64url')
  } catch {
    return { valid: false, error: 'Invalid license signature encoding.' }
  }
  if (sigBuf.length !== 64) {
    return { valid: false, error: 'Invalid license signature.' }
  }

  let signatureValid = false
  try {
    signatureValid = verify(null, Buffer.from(`NC2.${parts[1]}`, 'utf8'), publicKey, sigBuf)
  } catch {
    signatureValid = false
  }
  if (!signatureValid) {
    return { valid: false, error: 'License signature verification failed.' }
  }

  let payload
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  } catch {
    return { valid: false, error: 'Malformed license payload.' }
  }

  if (
    !payload ||
    payload.v !== 2 ||
    typeof payload.hwid !== 'string' ||
    !HWID_REGEX.test(payload.hwid.toUpperCase()) ||
    parseExpiryEndMs(payload.exp) === null
  ) {
    return { valid: false, error: 'Invalid license key contents.' }
  }

  if (payload.hwid.toUpperCase() !== String(currentHwId || '').toUpperCase()) {
    return { valid: false, error: 'License key does not match this Hardware ID.' }
  }

  return {
    valid: true,
    version: 2,
    licenseId: payload.id || null,
    plan: payload.plan || 'standard',
    expiryDate: payload.exp.trim(),
    issuedAt: payload.iat || null
  }
}

function validateV1LicenseKey(key, currentHwId) {
  const legacy = getLegacyAesConfig()
  if (!legacy) {
    return { valid: false, error: 'Legacy license keys are disabled in this build.' }
  }

  try {
    const base64Key = key.replace(/[-\s]/g, '')
    const decipher = createDecipheriv('aes-256-cbc', legacy.keyBuf, legacy.ivBuf)
    let decrypted = decipher.update(base64Key, 'base64', 'utf8')
    decrypted += decipher.final('utf8')

    // Expected format: hardwareId|expiryDate|SECRET_SALT
    const parts = decrypted.split('|')
    if (parts.length !== 3) {
      return { valid: false, error: 'Invalid key contents.' }
    }
    const [hwid, expiry, salt] = parts
    if (salt !== legacy.salt || String(hwid).toUpperCase() !== String(currentHwId || '').toUpperCase()) {
      return { valid: false, error: 'Invalid key contents or hardware ID mismatch.' }
    }
    if (parseExpiryEndMs(expiry) === null) {
      return { valid: false, error: 'Invalid license expiry date.' }
    }
    return {
      valid: true,
      version: 1,
      licenseId: null,
      plan: 'legacy',
      expiryDate: expiry.trim(),
      issuedAt: null
    }
  } catch {
    return { valid: false, error: 'Invalid license key format.' }
  }
}

function validateLicenseKey(rawKey, currentHwId) {
  const key = String(rawKey || '').trim()
  if (!key) {
    return { valid: false, error: 'License key is required.' }
  }
  if (key.startsWith('NC2.')) {
    return validateV2LicenseKey(key, currentHwId)
  }
  return validateV1LicenseKey(key, currentHwId)
}

function upsertSetting(db, key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value)
}

function checkAndUpdateClock(db) {
  const nowMs = Date.now()
  const rawLastSeen = db.prepare("SELECT value FROM settings WHERE key = 'last_seen_at'").get()?.value
  const lastSeenMs = rawLastSeen ? Date.parse(rawLastSeen) : NaN

  if (!Number.isNaN(lastSeenMs)) {
    if (nowMs + CLOCK_ROLLBACK_TOLERANCE_MS < lastSeenMs) {
      return { ok: false, nowMs }
    }
    if (nowMs > lastSeenMs) {
      upsertSetting(db, 'last_seen_at', new Date(nowMs).toISOString())
    }
  } else {
    upsertSetting(db, 'last_seen_at', new Date(nowMs).toISOString())
  }
  return { ok: true, nowMs }
}

export function setupLicense(db) {
  const hardwareId = getActiveHardwareId()

  // Ensure hardware_id is saved
  upsertSetting(db, 'hardware_id', hardwareId)

  if (!getEd25519PublicKey()) {
    console.warn('[license] MAIN_VITE_LICENSE_PUBLIC_KEY is not set; falling back to legacy AES verification.')
  }

  ipcMain.handle('license:checkStatus', () => {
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

  ipcMain.handle('license:activate', (_, rawKey) => {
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
