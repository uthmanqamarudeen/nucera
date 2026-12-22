# Nucera — Pharmacy POS, Batch Inventory & HMO Management Suite

Nucera is an offline-first desktop ERP and Point of Sale (POS) application built for retail and clinical pharmacies using **Electron**, **React**, **Tailwind CSS**, and **encrypted SQLite**.

---

## Key Features

- **Point of Sale (POS):** High-speed checkout with barcode scanning, cart hold/resume, percentage or flat discounts (capped at 10%), multi-tender payment methods (`Cash`, `POS/Card`, `Transfer`, `HMO`), and native silent thermal receipt printing.
- **FEFO Inventory & Procurement:** Multi-batch drug tracking using First-Expired-First-Out (FEFO) stock deduction on sales, supplier directory, purchase order creation/receiving, bulk CSV product import with column mapping, and PDF inventory export.
- **HMO & Insurance Reconciliation:** Manage HMO providers, payment terms, credit sales ledgers, and pending/received reimbursement tracking.
- **Clinical CRM & Loyalty:** Patient directory, prescription logs, clinical consultation notes, and automatic POS loyalty point accumulation.
- **Analytics & Alerts:** 7-day revenue trends (Cash/General vs. HMO), 30-day depletion velocity forecasting, low-stock alerts, and expiry alerts (90-day window).
- **Security & Operations:**
  - Encrypted local SQLite storage (`better-sqlite3-multiple-ciphers`) with hardware-bound key derivation and migration fallback.
  - Hardware-ID (HWID) license validation using Windows CIM (`Get-CimInstance`) with legacy WMIC/MAC fallbacks.
  - Role-Based Access Control (`admin` and `cashier`), audit logging, transaction voiding with batch stock restoration, shift Z-Reports, and one-click encrypted database backup/restore.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Desktop Runtime** | Electron 31, Node.js, `electron-vite` |
| **Frontend** | React 18, React Router 6, Tailwind CSS, Framer Motion, Lucide Icons |
| **Charts & Exports** | Recharts, jsPDF, jsPDF-AutoTable, PapaParse |
| **Database & Security** | `better-sqlite3-multiple-ciphers`, Ed25519 (`NC2.`) asymmetric license verification (with optional legacy AES-256-CBC fallback), V8 bytecode & JS obfuscation on build |
| **Packaging** | `electron-builder` (Windows NSIS installer) |

---

## Project Structure

```text
├── build/                  # Application icons and packaging assets
├── docs/                   # QA & UAT test plans (TEST_PLAN.md)
├── electron/               # Electron main process, preload bridge, DB, printing & licensing
│   ├── main.js             # Window lifecycle & ASAR integrity verification
│   ├── preload.js          # Context-isolated IPC bridge (window.api)
│   ├── db.js               # Encrypted SQLite schema, transactions & IPC handlers
│   ├── license.js          # Hardware ID fingerprinting & license key verification
│   └── print.js            # Silent thermal receipt & Z-Report HTML printing
├── samples/                # Sample CSV templates for bulk inventory & PO imports
├── src/                    # React renderer application
│   ├── components/         # Layout, inventory modals/tabs, and shared UI primitives
│   ├── pages/              # Dashboard, POS, Inventory, Patients, HMO, Alerts, Reports, Settings
│   ├── store/              # Auth & license context provider
│   └── utils/              # Currency and date formatters
├── electron.vite.config.js # Electron-Vite build & obfuscation config
└── package.json
```

---

## Getting Started

### Prerequisites
- Node.js 18+ (tested with Node 22)
- Windows 10/11 (for native thermal printing and Windows CIM hardware fingerprinting)

### Installation

```bash
npm install
```

### Environment Configuration (Optional for Local Dev)
Copy `.env.example` to `.env` to customize encryption salts and license keys:

```bash
cp .env.example .env
```

> If `.env` is omitted, the app uses built-in demo defaults for local development.

### Licensing Architecture
- Nucera derives a 16-character Hardware ID (HWID) from Windows CIM system identifiers (`Win32_BaseBoard`, `Win32_Processor`, and `Win32_DiskDrive`) with WMIC and network MAC fallbacks.
- **Recommended (`v2`):** Activation keys (`NC2.<payload>.<signature>`) are verified completely offline using **Ed25519 asymmetric signatures** against `MAIN_VITE_LICENSE_PUBLIC_KEY`. Only the public key is bundled in Nucera; the private signing key remains exclusively in the private **License Manager**.
- **Legacy (`v1`):** Optional AES-256-CBC fallback verification (`MAIN_VITE_LICENSE_KEY`, `MAIN_VITE_LICENSE_IV`, `MAIN_VITE_LICENSE_SALT`). Once `MAIN_VITE_LICENSE_PUBLIC_KEY` is set, built-in demo AES defaults are disabled.
- Expiration is always derived directly from the verified key payload (never trusted from the mutable SQLite `license_expiry` column), with basic monotonic clock-rollback detection (`last_seen_at`).
- For security, the vendor-side **License Manager** utility used to issue production keys is maintained separately and intentionally excluded from this public repository.

### Run in Development

```bash
npm run dev
```

*Default seeded Admin PIN on a fresh database: `0000` (update immediately via **Settings**).*

### Production Build

```bash
npm run build        # Build main, preload, and renderer bundles
npm run build:win    # Build and package Windows NSIS installer into dist/
```

---

## Verification & Documentation
- Manual UAT checklist: [docs/TEST_PLAN.md](docs/TEST_PLAN.md)
- Sample import CSVs: `samples/legacy_inventory.csv` and `samples/supplier_invoice.csv`
