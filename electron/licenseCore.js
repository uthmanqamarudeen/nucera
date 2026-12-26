import { createDecipheriv, createPublicKey, verify } from 'crypto'

const DEMO_LEGACY_KEY = 'NuceraDemoDevelopmentSecretKey32'
const DEMO_LEGACY_IV = 'NuceraDemoInit16'
const DEMO_LEGACY_SALT = 'NUCERA_DEMO_SALT'

export const HWID_REGEX = /^[0-9A-F]{16}$/
export const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/
export const CLOCK_ROLLBACK_TOLERANCE_MS = 24 * 60 * 60 * 1000

export function parseEd25519PublicKey(rawPublicKey) {
  const normalized = String(rawPublicKey || '').trim().replace(/\\n/g, '\n')
  if (!normalized) return null
  try {
    if (normalized.includes('BEGIN PUBLIC KEY')) {
      return createPublicKey({ key: normalized, format: 'pem', type: 'spki' })
    }
    const der = Buffer.from(normalized.replace(/\s+/g, ''), 'base64')
    return createPublicKey({ key: der, format: 'der', type: 'spki' })
  } catch (err) {
    console.error('Invalid MAIN_VITE_LICENSE_PUBLIC_KEY configuration:', err.message)
    return null
  }
}

export function resolveLegacyAesConfig({
  rawPublicKey = '',
  explicitKey = '',
  explicitIv = '',
  explicitSalt = ''
} = {}) {
  const hasPublicKey = Boolean(String(rawPublicKey || '').trim())
  const hasAllExplicit = Boolean(explicitKey && explicitIv && explicitSalt)

  // Security guard: once Ed25519 is configured, never fall back to public demo AES defaults
  if (hasPublicKey && !hasAllExplicit) {
    return null
  }

  const keyStr = hasAllExplicit ? explicitKey : DEMO_LEGACY_KEY
  const ivStr = hasAllExplicit ? explicitIv : DEMO_LEGACY_IV
  const salt = hasAllExplicit ? explicitSalt : DEMO_LEGACY_SALT

  const keyBuf = Buffer.from(keyStr, 'utf8')
  const ivBuf = Buffer.from(ivStr, 'utf8')
  if (keyBuf.length !== 32 || ivBuf.length !== 16 || !salt) {
    console.error('Legacy AES license configuration has invalid key/IV length.')
    return null
  }
  return { keyBuf, ivBuf, salt }
}

export function parseExpiryEndMs(dateStr) {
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

export function getDaysRemaining(expiryDateStr, nowMs = Date.now()) {
  const expiryMs = parseExpiryEndMs(expiryDateStr)
  if (expiryMs === null) return 0
  if (nowMs > expiryMs) return 0
  return Math.ceil((expiryMs - nowMs) / 86400000)
}

export function validateV2LicenseKey(key, currentHwId, publicKey) {
  if (!publicKey) {
    return { valid: false, error: 'Ed25519 public key is not configured in this build.' }
  }

  const parts = String(key || '').split('.')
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

export function validateV1LicenseKey(key, currentHwId, legacyConfig) {
  if (!legacyConfig) {
    return { valid: false, error: 'Legacy license keys are disabled in this build.' }
  }

  try {
    const base64Key = String(key || '').replace(/[-\s]/g, '')
    const decipher = createDecipheriv('aes-256-cbc', legacyConfig.keyBuf, legacyConfig.ivBuf)
    let decrypted = decipher.update(base64Key, 'base64', 'utf8')
    decrypted += decipher.final('utf8')

    const parts = decrypted.split('|')
    if (parts.length !== 3) {
      return { valid: false, error: 'Invalid key contents.' }
    }
    const [hwid, expiry, salt] = parts
    if (salt !== legacyConfig.salt || String(hwid).toUpperCase() !== String(currentHwId || '').toUpperCase()) {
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

export function validateLicenseKey(rawKey, currentHwId, options = {}) {
  const key = String(rawKey || '').trim()
  if (!key) {
    return { valid: false, error: 'License key is required.' }
  }
  if (key.startsWith('NC2.')) {
    const publicKey =
      options.publicKey !== undefined
        ? options.publicKey
        : parseEd25519PublicKey(options.rawPublicKey)
    return validateV2LicenseKey(key, currentHwId, publicKey)
  }
  const legacyConfig =
    options.legacyConfig !== undefined
      ? options.legacyConfig
      : resolveLegacyAesConfig(options)
  return validateV1LicenseKey(key, currentHwId, legacyConfig)
}

export function checkClockRollback(rawLastSeen, nowMs = Date.now(), toleranceMs = CLOCK_ROLLBACK_TOLERANCE_MS) {
  const lastSeenMs = rawLastSeen ? Date.parse(rawLastSeen) : NaN
  if (Number.isNaN(lastSeenMs)) {
    return { ok: true, nowMs, shouldPersist: true }
  }
  if (nowMs + toleranceMs < lastSeenMs) {
    return { ok: false, nowMs, shouldPersist: false }
  }
  return { ok: true, nowMs, shouldPersist: nowMs > lastSeenMs }
}
