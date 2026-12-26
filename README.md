<div align="center">
  <img src="src/assets/logo.png" alt="Nucera Logo" width="88" />
  <h1>Nucera</h1>
  <p><strong>Offline-First Pharmacy POS, FEFO Batch Inventory, Clinical CRM &amp; HMO Reconciliation Desktop Suite</strong></p>

  <p>
    <img src="https://img.shields.io/github/actions/workflow/status/uthmanqamarudeen/nucera/ci.yml?branch=main&style=flat-square&label=CI" alt="CI Build" />
    <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" />
    <img src="https://img.shields.io/badge/Electron-31-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 31" />
    <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 18" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
    <img src="https://img.shields.io/badge/SQLite-SQLCipher_AES-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite Encrypted" />
    <img src="https://img.shields.io/badge/Licensing-Ed25519_HWID-10B981?style=flat-square" alt="Ed25519 Licensing" />
    <img src="https://img.shields.io/badge/Platform-Windows_x64-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows x64" />
  </p>

  <p>
    <a href="#overview">Overview</a> •
    <a href="#system-architecture">Architecture</a> •
    <a href="#core-modules">Core Modules</a> •
    <a href="#security--licensing-model">Security &amp; Licensing</a> •
    <a href="#database-schema">Database Schema</a> •
    <a href="#getting-started">Getting Started</a>
  </p>
</div>

---

## Overview

**Nucera** is a production-oriented, offline-first desktop Enterprise Resource Planning (ERP) and Point of Sale (POS) application engineered for retail and clinical pharmacies. Built on **Electron**, **React**, and **multi-cipher encrypted SQLite**, it is designed to run reliably on local Windows hardware with zero internet dependency, protecting patient records while eliminating checkout downtime.

### Problems Solved
- **Unreliable Connectivity at Checkout:** All inventory, clinical records, analytics, and sales transactions execute locally in transactional SQLite—no cloud latency or ISP outage downtime.
- **Medication Expiry Shrinkage:** Tracks granular stock batches (`product_batches`) and enforces **FEFO (First-Expired, First-Out)** stock deduction on every sale, paired with a 90-day expiry alert pipeline.
- **HMO & Insurance Leakage:** Routes HMO credit sales directly into a dedicated reimbursement ledger (`hmo_payments`) to separate collected cashflow from pending insurance claims.
- **Data Exposure & Software Piracy:** Encrypts the local database using a hardware-derived key and verifies offline activation keys using **Ed25519** asymmetric cryptography.

---

## System Architecture

Nucera enforces strict Electron process isolation between the React UI and privileged OS/database operations:

```mermaid
flowchart LR
    subgraph Renderer["Renderer Process (React 18 + Tailwind + Vite)"]
        UI["Pages: Dashboard, POS, Inventory, CRM, HMO, Alerts, Reports, Settings"]
        Auth["AuthProvider & ProtectedRoute (RBAC)"]
    end

    subgraph Preload["Context-Isolated Bridge"]
        IPC["electron/preload.js (window.api.*)"]
    end

    subgraph Main["Electron Main Process (V8 Bytecode)"]
        DB["electron/db.js (SQLCipher + Transactions)"]
        LIC["electron/license.js (HWID + Ed25519 / AES)"]
        PRT["electron/print.js (Sandboxed Thermal Print)"]
    end

    subgraph OS["Local Storage & Hardware"]
        SQL[("pharmdesk.sqlite (Encrypted WAL)")]
        CIM["Windows CIM / WMIC / MAC"]
        THM["Thermal / System Printers"]
    end

    UI --> Auth --> IPC
    IPC -->|ipcRenderer.invoke| DB
    IPC -->|ipcRenderer.invoke| LIC
    IPC -->|ipcRenderer.invoke| PRT
    DB <--> SQL
    LIC <--> CIM
    LIC <--> DB
    PRT --> THM
```

---

## Core Modules

### 1. Enterprise Point of Sale (POS)
- **Global Barcode Listener:** Captures hardware barcode scanner keystrokes from anywhere on the POS screen without requiring input focus, plus instant name/generic/barcode search.
- **Multi-Cart Hold & Resume:** Park active customer carts mid-checkout and swap back seamlessly while serving the next customer.
- **Controlled Discounting & Multi-Tender Checkout:** Supports percentage or flat discounts (enforced cap at `10%` of subtotal) across `Cash`, `POS/Card`, `Transfer`, and `HMO` payment types, with `F4` keyboard checkout.
- **Atomic Stock & Batch Deduction:** Every checkout runs inside a single SQLite transaction that validates stock availability (`quantity >= ?`), deducts global stock, depletes earliest-expiring `product_batches` (FEFO), credits patient loyalty points (`1 pt / 100` spent), creates HMO receivable entries, and writes an `audit_logs` record.
- **Silent Thermal Printing & Shift Z-Reports:** Prints formatted 80mm thermal receipts and per-cashier end-of-shift Z-Reports (`Cash`, `POS/Card`, `Transfer`, `HMO` breakdown) without OS print dialogs.

### 2. FEFO Inventory, Procurement & Smart CSV Import
- **Batch-Aware Stock Management:** Tracks active products (`50` items/page pagination), initializes `product_batches` on manual add or bulk import, and exports formatted PDF inventory reports (`jsPDF` + `jspdf-autotable`).
- **Interactive CSV Bulk Onboarding (`CsvMapperModal`):** Parses arbitrary legacy spreadsheets via `PapaParse`, auto-matches headers, lets admins map required/optional columns with fallback defaults, and previews rows before transactional import.
- **Procurement & Invoice Reconciliation (`PurchaseOrdersTab`, `CsvPoMapperModal`):** Manages suppliers and purchase orders (`PENDING` → `RECEIVED`). Supports uploading supplier CSV invoices, auto-matching against the catalog, linking unmatched items or creating new SKUs inline, and auto-creating new inventory batches upon PO receipt.

### 3. HMO & Insurance Management
- **Provider Directory:** Register, edit, activate/deactivate HMO providers with contact details, codes, and payment terms (`15`–`90` days). Deactivated providers remain editable in HMO Management while excluded from POS checkout selection.
- **Payment Reconciliation Ledger:** Automatically logs pending HMO claims from POS sales and allows reconciling settlements (`pending` → `received` with timestamp).

### 4. Clinical CRM & Patient Loyalty
- **Patient Directory & Loyalty Tracking:** Registers patients and tracks earned loyalty points across POS visits.
- **Prescriptions & Consultations:** Logs physician prescriptions (doctor, hospital/clinic, notes) and pharmacist consultation records (symptoms, diagnosis, treatment plan) linked to patient profiles.

### 5. Business Intelligence, Forecasting & Alerts
- **Executive Dashboard:** Displays today's revenue, HMO sales, transaction count, low-stock count, live 7-day revenue trend (`Cash/General` vs. `HMO` via `Recharts`), top 5 expiring items, and recent transactions.
- **30-Day Depletion Forecasting (`Reports`):** Computes per-product daily sales velocity (`sold_last_30_days / 30.0`) and classifies inventory into `Depleted`, `Critical` (≤ 7 days), `Warning` (≤ 14 days), and `Safe`, with PDF export.
- **Sales Ledger & Transaction Voiding:** View recent receipts, reprint receipts, and void mistaken transactions (Admin only)—atomically marking the sale voided, restoring product/batch quantities, and logging the void in `audit_logs`.
- **Alerts Center (`Alerts`):** Dedicated **Expiry Alerts** (90-day lookahead with days-remaining badges) and **Low Stock Alerts** (deficit calculation) with live sidebar badge counts and PDF export.

### 6. Administration & Disaster Recovery
- **Role-Based Access Control (RBAC):** PIN-authenticated `admin` and `cashier` roles with user creation, PIN resets, and account activation/deactivation.
- **Encrypted Backup & Restore:** Safe online `VACUUM INTO` database backups to external drives/USB and one-click atomic restore with automatic app relaunch.

---

## Security & Licensing Model

| Mechanism | Implementation Details |
| :--- | :--- |
| **Encrypted Database** | `better-sqlite3-multiple-ciphers` encrypted with `SHA-256(HWID + MAIN_VITE_DB_SALT)`. Automatically migrates legacy MAC/fallback-encrypted databases via `PRAGMA rekey`. |
| **Hardware Fingerprinting** | Derives a 16-character uppercase hex HWID from Windows CIM (`Win32_BaseBoard`, `Win32_Processor`, `Win32_DiskDrive`) via `execFileSync` (no shell injection), with legacy `wmic` and network MAC fallbacks. |
| **Ed25519 Offline Licensing (`v2`)** | Verifies `NC2.<base64url-payload>.<base64url-sig>` keys offline using `crypto.verify` against an embedded SPKI `MAIN_VITE_LICENSE_PUBLIC_KEY`. The private signing key never ships in the client app—it resides solely in the private vendor **License Manager**. |
| **Legacy Compatibility (`v1`)** | Optional AES-256-CBC key verification (`MAIN_VITE_LICENSE_KEY`, `MAIN_VITE_LICENSE_IV`, `MAIN_VITE_LICENSE_SALT`). Automatically disables public demo AES defaults as soon as `MAIN_VITE_LICENSE_PUBLIC_KEY` is configured. |
| **Tamper & Rollback Defenses** | Expiration is derived strictly from the verified key payload (never trusted from the mutable `license_expiry` row), validated with strict calendar `YYYY-MM-DD` checks, and guarded by `last_seen_at` monotonic clock-rollback detection (24h tolerance). |
| **Role-Based Access Control** | Interactive first-run **Initial Administrator Setup** (zero default/shared PINs). PINs hashed with per-user random 16-byte salts via `crypto.scryptSync` and verified with `timingSafeEqual` + 30s lockout after 5 failed attempts. |
| **Main-Process IPC Policy** | Every `ipcMain` channel is registered through `registerIpcHandler()` in `electron/security.js` against an explicit `PUBLIC` / `AUTH` / `ADMIN` policy matrix (`CWE-862` protection). |
| **Authoritative POS Math** | `db:recordSale` and `db:createPurchaseOrder` ignore client-supplied prices, totals, and user IDs, recomputing totals from catalog prices and enforcing the `10%` discount cap inside SQLite transactions (`CWE-602` protection). |
| **Runtime & Build Hardening** | Strict Content Security Policy (`index.html`), context-isolated IPC (`preload.js`), sandboxed print windows with HTML escaping (`print.js`), ASAR integrity check (`verifyAsar`), V8 bytecode compilation (`main`/`preload`), and renderer JS obfuscation on production builds. |

---

## Database Schema

All application data is persisted locally inside an encrypted SQLite database (`pharmdesk.sqlite` in Electron `userData`) across **15 relational tables**:

- **Core & Auth:** `settings`, `users`, `audit_logs`
- **Catalog & Stock:** `products`, `product_batches`
- **POS & Sales:** `sales`, `sale_items`
- **HMO & Billing:** `hmo_providers`, `hmo_payments`
- **Procurement:** `suppliers`, `purchase_orders`, `purchase_order_items`
- **Clinical & CRM:** `customers`, `prescriptions`, `consultations`

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Desktop Shell & Build** | Electron 31, Node.js, `electron-vite` (bytecode plugin), `electron-builder` (NSIS x64) |
| **Frontend UI & Motion** | React 18, React Router 6 (`HashRouter`), Tailwind CSS 3.4, Framer Motion, Lucide Icons, `react-hot-toast` |
| **Data Visualization & Docs** | Recharts, jsPDF, jsPDF-AutoTable, PapaParse, `date-fns` |
| **Persistence & Cryptography** | `better-sqlite3-multiple-ciphers`, Node.js `crypto` (Ed25519, AES-256-CBC, SHA-256), `javascript-obfuscator` |

---

## Project Structure

```text
├── build/                           # Application icon and Windows packaging assets
├── docs/
│   └── TEST_PLAN.md                 # End-to-end UAT & QA verification checklist
├── electron/
│   ├── main.js                      # BrowserWindow lifecycle, ASAR check & startup handling
│   ├── preload.js                   # Context-isolated IPC bridge (window.api)
│   ├── security.js                  # IPC RBAC policy matrix, scrypt PIN auth & sale validation
│   ├── db.js                        # Encrypted SQLite schema, migrations & IPC handlers
│   ├── license.js                   # CIM/WMIC/MAC HWID fingerprinting & IPC handlers
│   ├── licenseCore.js               # Pure Ed25519 / legacy AES verification & clock checks
│   └── print.js                     # Sandboxed silent receipt & Z-Report printing
├── scripts/
│   └── security-check.mjs           # Automated pre-push static security & CWE gate
├── tests/                           # Vitest unit & security test suite
├── samples/
│   ├── legacy_inventory.csv         # Sample CSV for testing product bulk import mapper
│   └── supplier_invoice.csv         # Sample CSV for testing PO invoice reconciliation
├── src/
│   ├── assets/                      # Bundled brand assets (logo.png)
│   ├── components/
│   │   ├── inventory/               # CsvMapperModal, CsvPoMapperModal, PurchaseOrdersTab, SuppliersTab
│   │   ├── layout/                  # Sidebar (RBAC nav + Z-Report), TopBar (live pharmacy header)
│   │   └── shared/                  # AnimatedPage, ConfirmModal, StatCard
│   ├── pages/                       # Activation, Login, Dashboard, POS, Inventory, Patients, HMO, Alerts, Reports, Settings
│   ├── store/                       # AuthProvider & license state context
│   └── utils/                       # Currency & date formatting helpers
├── .env.example                     # Safe environment variable template
├── electron.vite.config.js          # Main/preload bytecode & renderer obfuscation config
├── package.json                     # Dependencies, scripts & electron-builder config
└── tailwind.config.js               # Custom color tokens & Outfit typography
```

---

## Getting Started

### Prerequisites
- **Node.js** 18+ (tested on Node 22)
- **Windows 10 / 11** (required for Windows CIM hardware fingerprinting and native silent printer spooling; `better-sqlite3-multiple-ciphers` builds natively for the host platform)

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables (Optional for Local Dev)

```bash
cp .env.example .env
```

| Variable | Purpose | Notes |
| :--- | :--- | :--- |
| `MAIN_VITE_LICENSE_PUBLIC_KEY` | Ed25519 SPKI public key (single-line base64 or PEM) | Recommended for production (`NC2.` keys). Disables public demo AES defaults when set. |
| `MAIN_VITE_LICENSE_KEY` | Legacy v1 32-byte AES-256-CBC key | Optional fallback for legacy `v1` keys. |
| `MAIN_VITE_LICENSE_IV` | Legacy v1 16-byte AES initialization vector | Optional fallback for legacy `v1` keys. |
| `MAIN_VITE_LICENSE_SALT` | Legacy v1 validation salt | Optional fallback for legacy `v1` keys. |
| `MAIN_VITE_DB_SALT` | Salt mixed with HWID to derive the SQLite encryption key | Keep consistent across upgrades to preserve access to existing databases. |

> If `.env` is omitted, Nucera falls back to safe demo defaults for local development.

### 3. Run in Development

```bash
npm run dev
```

- **First-Run Administrator Setup:** On a fresh database, Nucera presents an **Initial Administrator Setup** screen so you define your own Admin name and 4–8 digit PIN (no shared default PIN is ever seeded).
- **License Activation:** On a fresh database without an active license key, Nucera opens the **Activation** screen displaying your machine's 16-character Hardware ID.

### 4. Verification, Security Gate & Production Build

```bash
npm run lint            # ESLint static checks across Electron, React & tests
npm run security:check  # Pre-push CWE-862 / CWE-1392 / CWE-602 security gate
npm test                # Run Vitest unit & security test suite
npm run verify          # Run lint + security gate + tests + production build
npm run build           # Compile main/preload to V8 bytecode and bundle renderer into out/
npm run build:win       # Run production build and package NSIS installer (.exe) into dist/
```

---

## Testing & Sample Data

- **Automated Tests & Security Gate:** Run `npm run verify` locally (also enforced via `.githooks/pre-push` and `.github/workflows/ci.yml`).
- **QA / UAT Checklist:** Follow [docs/TEST_PLAN.md](docs/TEST_PLAN.md) to verify POS barcode scanning, FEFO batch deductions, CSV mapping, PO receiving, loyalty points, depletion forecasting, void stock restoration, and backup/restore.
- **Sample Import Files:** Ready-to-test CSV templates are included in [`samples/legacy_inventory.csv`](samples/legacy_inventory.csv) and [`samples/supplier_invoice.csv`](samples/supplier_invoice.csv).

---

## Future Roadmap

- [ ] Multi-branch stock synchronization & cloud backup adapter (optional add-on)
- [ ] Automated purchase order email dispatch to suppliers

---

## License & Author

Licensed under the [MIT License](LICENSE). Built by **Glamour Studios** (`uthmanqamarudeen`).
