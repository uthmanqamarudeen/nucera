import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { IPC_ACCESS_POLICY } from '../electron/security.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

const failures = []

function fail(rule, detail) {
  failures.push(`[${rule}] ${detail}`)
}

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

function walkFiles(relDir, exts) {
  const results = []
  const absDir = path.join(ROOT, relDir)
  if (!fs.existsSync(absDir)) return results
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const rel = path.join(relDir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(rel, exts))
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(rel)
    }
  }
  return results
}

// 1. Verify every Electron IPC handler uses registerIpcHandler + declared policy (CWE-862)
const electronFiles = walkFiles('electron', ['.js'])
const registeredChannels = new Set()

for (const file of electronFiles) {
  const content = readRel(file)
  if (file !== path.join('electron', 'security.js') && /ipcMain\.handle\s*\(/.test(content)) {
    fail('CWE-862', `${file} calls raw ipcMain.handle() directly instead of registerIpcHandler()`)
  }

  for (const match of content.matchAll(/registerIpcHandler\s*\(\s*ipcMain\s*,\s*['"`]([^'"`]+)['"`]/g)) {
    const channel = match[1]
    registeredChannels.add(channel)
    if (!IPC_ACCESS_POLICY[channel]) {
      fail('CWE-862', `IPC channel "${channel}" in ${file} is missing from IPC_ACCESS_POLICY`)
    }
  }
}

for (const policyChannel of Object.keys(IPC_ACCESS_POLICY)) {
  if (!registeredChannels.has(policyChannel)) {
    fail('CWE-862', `IPC_ACCESS_POLICY declares "${policyChannel}" but no handler registers it`)
  }
}

const MUST_BE_ADMIN = [
  'db:getUsers',
  'db:addUser',
  'db:resetPin',
  'db:toggleUserStatus',
  'db:updateSettings',
  'db:addProduct',
  'db:bulkImportProducts',
  'db:updateProduct',
  'db:deleteProduct',
  'db:getSalesHistory',
  'db:voidSale',
  'db:backup',
  'db:restore',
  'db:getDashboardStats',
  'db:getDepletionForecast',
  'db:getSalesAnalytics'
]
for (const ch of MUST_BE_ADMIN) {
  if (IPC_ACCESS_POLICY[ch] !== 'ADMIN') {
    fail('CWE-862', `Sensitive channel "${ch}" must require ADMIN authorization`)
  }
}

const MUST_NOT_BE_PUBLIC = [
  'db:getSettings',
  'db:getProducts',
  'db:recordSale',
  'db:getCustomers',
  'db:getPrescriptions',
  'db:getConsultations',
  'db:getHMOProviders',
  'db:getHMOPayments',
  'print:receipt',
  'print:zReport'
]
for (const ch of MUST_NOT_BE_PUBLIC) {
  if (!IPC_ACCESS_POLICY[ch] || IPC_ACCESS_POLICY[ch] === 'PUBLIC') {
    fail('CWE-862', `Protected pharmacy channel "${ch}" must not be PUBLIC`)
  }
}

// 2. Verify no default/bootstrap PINs or mock credential bypasses (CWE-1392)
const dbContent = readRel('electron/db.js')
if (/createHash\(['"]sha256['"]\)\.update\(['"](0000|1111|1234)['"]\)/.test(dbContent)) {
  fail('CWE-1392', 'electron/db.js seeds a hardcoded default bootstrap PIN')
}
if (/auth:login[\s\S]{0,600}createHash\(['"]sha256['"]\)/.test(dbContent)) {
  fail('CWE-1392', 'electron/db.js uses raw SHA-256 instead of scrypt verifyPin() in auth:login')
}

const authStoreContent = readRel('src/store/authStore.jsx')
if (/pin\s*===\s*['"](0000|1111|1234)['"]/.test(authStoreContent)) {
  fail('CWE-1392', 'src/store/authStore.jsx contains hardcoded mock PIN fallback')
}

// 3. Verify server-side sale calculation and settings sanitization (CWE-602)
if (!dbContent.includes('computeAuthoritativeSale(')) {
  fail('CWE-602', 'electron/db.js must compute sale totals/prices authoritatively via computeAuthoritativeSale()')
}
if (!dbContent.includes('sanitizeSettingsUpdate(')) {
  fail('CWE-602', 'electron/db.js must filter db:updateSettings keys via sanitizeSettingsUpdate()')
}

// 4. Electron hardening & frontend XSS / secret scans
for (const file of electronFiles) {
  const content = readRel(file)
  if (/nodeIntegration\s*:\s*true/.test(content)) {
    fail('ELECTRON', `${file} enables nodeIntegration: true`)
  }
  if (/contextIsolation\s*:\s*false/.test(content)) {
    fail('ELECTRON', `${file} disables contextIsolation`)
  }
}

const mainContent = readRel('electron/main.js')
if (/openDevTools\s*\(/.test(mainContent) && !/if\s*\(\s*is\.dev\s*\)/.test(mainContent)) {
  fail('ELECTRON', 'electron/main.js calls openDevTools() without an is.dev guard')
}

const srcFiles = walkFiles('src', ['.js', '.jsx'])
for (const file of [...electronFiles, ...srcFiles]) {
  const content = readRel(file)
  if (/dangerouslySetInnerHTML|\.innerHTML\s*=/.test(content)) {
    fail('XSS', `${file} uses unsafe HTML injection`)
  }
  if (/BEGIN (?:RSA |EC |OPENSSH |ED25519 )?PRIVATE KEY/.test(content)) {
    fail('SECRETS', `${file} contains an embedded private key`)
  }
  if (/[A-Za-z]:\\Users\\|[A-Za-z]:\/Users\//.test(content)) {
    fail('HYGIENE', `${file} contains a hardcoded local user directory path`)
  }
}

if (failures.length > 0) {
  console.error('\nSecurity Check FAILED:\n')
  for (const issue of failures) {
    console.error(`  - ${issue}`)
  }
  console.error('')
  process.exit(1)
}

console.log(`Security Check PASSED (${registeredChannels.size} IPC channels verified across CWE-862, CWE-1392, CWE-602, and Electron hardening rules).`)
