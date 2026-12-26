import { describe, it, expect } from 'vitest'
import { generateKeyPairSync, sign } from 'crypto'
import {
  checkClockRollback,
  getDaysRemaining,
  parseExpiryEndMs,
  resolveLegacyAesConfig,
  validateLicenseKey
} from '../electron/licenseCore.js'

const TEST_HWID = '435ACF870CFBF401'

function signV2Key(payload, privateKey) {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = sign(null, Buffer.from(`NC2.${encodedPayload}`, 'utf8'), privateKey).toString('base64url')
  return `NC2.${encodedPayload}.${sig}`
}

describe('Ed25519 NC2 licensing verification', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const pubBase64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')

  it('verifies a valid NC2 license matching the Hardware ID', () => {
    const key = signV2Key(
      { v: 2, id: 'lic_123', hwid: TEST_HWID, exp: '2028-12-31', plan: 'pro', iat: '2026-01-01' },
      privateKey
    )
    const result = validateLicenseKey(key, TEST_HWID, { rawPublicKey: pubBase64 })
    expect(result).toMatchObject({
      valid: true,
      version: 2,
      licenseId: 'lic_123',
      plan: 'pro',
      expiryDate: '2028-12-31'
    })
  })

  it('rejects tampered payloads and mismatched Hardware IDs', () => {
    const key = signV2Key({ v: 2, hwid: TEST_HWID, exp: '2028-12-31', plan: 'standard' }, privateKey)
    const parts = key.split('.')
    const forgedPayload = Buffer.from(
      JSON.stringify({ v: 2, hwid: TEST_HWID, exp: '2099-12-31', plan: 'enterprise' }),
      'utf8'
    ).toString('base64url')
    const forgedKey = `${parts[0]}.${forgedPayload}.${parts[2]}`

    expect(validateLicenseKey(forgedKey, TEST_HWID, { rawPublicKey: pubBase64 }).valid).toBe(false)
    expect(validateLicenseKey(key, 'FFFFFFFFFFFFFFFF', { rawPublicKey: pubBase64 }).valid).toBe(false)
  })

  it('disables built-in demo AES fallback once an Ed25519 public key is configured', () => {
    expect(resolveLegacyAesConfig({ rawPublicKey: pubBase64 })).toBeNull()
    expect(resolveLegacyAesConfig({ rawPublicKey: '' })).not.toBeNull()
  })
})

describe('Strict calendar expiry & monotonic clock rollback protection', () => {
  it('rejects invalid calendar dates like Feb 30 or month 13', () => {
    expect(parseExpiryEndMs('2026-02-30')).toBeNull()
    expect(parseExpiryEndMs('2026-13-01')).toBeNull()
    expect(parseExpiryEndMs('not-a-date')).toBeNull()
    expect(parseExpiryEndMs('2026-12-31')).not.toBeNull()
  })

  it('returns 0 days remaining past expiry end-of-day UTC', () => {
    const afterExpiry = Date.UTC(2027, 0, 1, 0, 0, 1)
    expect(getDaysRemaining('2026-12-31', afterExpiry)).toBe(0)
    const beforeExpiry = Date.UTC(2026, 11, 30, 12, 0, 0)
    expect(getDaysRemaining('2026-12-31', beforeExpiry)).toBeGreaterThan(0)
  })

  it('flags clock rollback beyond 24h tolerance while permitting small drift', () => {
    const lastSeen = new Date(Date.UTC(2026, 11, 20, 12, 0, 0)).toISOString()
    const withinTolerance = Date.UTC(2026, 11, 20, 6, 0, 0)
    const rolledBack = Date.UTC(2026, 11, 18, 11, 0, 0)

    expect(checkClockRollback(lastSeen, withinTolerance).ok).toBe(true)
    expect(checkClockRollback(lastSeen, rolledBack).ok).toBe(false)
  })
})
