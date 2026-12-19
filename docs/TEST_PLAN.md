# PharmDesk ERP: Master Test Plan

This document serves as the comprehensive User Acceptance Testing (UAT) plan to verify all features implemented during the massive ERP overhaul (Sprints 1 through 5).

## 🛠 Sprint 1: Core Architecture & Setup
**Objective**: Verify database migrations, settings persistence, and hardware printer integration.

### Test 1.1: System Settings & Database Persistence
- [ ] Launch the app (`npm run dev`) and log in as an Administrator.
- [ ] Navigate to **Settings**.
- [ ] Update the `Pharmacy Name`, `Currency Symbol` (e.g., to `$`), and `Receipt Footer`.
- [ ] Click **Save Settings**.
- [ ] **Expected**: A success toast appears. If you restart the app, these settings should persist and be loaded automatically.

### Test 1.2: Hardware Printer Detection
- [ ] In the **Settings** menu, look at the `Default Receipt Printer` dropdown.
- [ ] **Expected**: The dropdown should display a list of the *actual* hardware printers connected to or installed on your Windows machine (e.g., "Microsoft Print to PDF", "EPSON TM-T20").

---

## 🛒 Sprint 2: The Enterprise POS
**Objective**: Verify high-speed barcode scanning, cart management, and FEFO deduction.

### Test 2.1: Global Barcode Scanning
- [ ] Navigate to the **Point of Sale** screen.
- [ ] Ensure you are *not* clicking inside the search input box.
- [ ] Rapidly type a barcode that exists in your inventory and press `Enter` (simulating a barcode scanner).
- [ ] **Expected**: The product should instantly drop into the cart on the right side.

### Test 2.2: Hold & Resume Cart
- [ ] Add 2-3 items to the cart.
- [ ] Click the **Hold** button.
- [ ] **Expected**: The cart clears, and an orange `Resume Cart` button appears at the top right of the product search area.
- [ ] Add a different item to the current empty cart.
- [ ] Click the `Resume Cart` button for the held cart.
- [ ] **Expected**: The carts should swap seamlessly.

### Test 2.3: FEFO (First Expired, First Out) Logic
- [ ] Add a product to the cart and hit **Checkout (F4)**.
- [ ] **Expected**: The sale processes successfully. Under the hood, the backend logic deducts the stock from the specific `product_batches` that expires earliest, and an entry is permanently logged in the `audit_logs` table.

---

## 📦 Sprint 3: Procurement & Inventory
**Objective**: Verify supplier management, Purchase Orders, pagination, and PDF exports.

### Test 3.1: Supplier Management
- [ ] Navigate to **Inventory & Procurement** -> **Suppliers** tab.
- [ ] Click **Add Supplier** and fill out the details for a test vendor.
- [ ] **Expected**: The supplier is saved and appears immediately in the table.

### Test 3.2: Purchase Orders
- [ ] Navigate to the **Purchase Orders** tab.
- [ ] Click **New Purchase Order**.
- [ ] Select the test supplier you just created, add a product with a quantity and cost, and generate the PO.
- [ ] **Expected**: The PO appears in the table with a `PENDING` status. 
- [ ] Click the **Receive** button on the PO.
- [ ] **Expected**: The PO status changes to `RECEIVED` (Note: Backend adds to `product_batches` and updates product quantity).

### Test 3.3: Pagination & PDF Export
- [ ] Navigate back to the **Products Stock** tab.
- [ ] If you have more than 50 products, scroll to the bottom and verify the `Next` and `Prev` pagination buttons work correctly.
- [ ] Click the **Export PDF** button at the top right.
- [ ] **Expected**: A timestamped PDF report of your current inventory downloads automatically.

---

## 🏥 Sprint 4: Clinical & CRM
**Objective**: Verify patient registration, prescription tracking, and POS loyalty points.

### Test 4.1: Patient & Clinical EMR
- [ ] Navigate to the new **Clinical & CRM** page in the sidebar.
- [ ] Click **New Patient** and register a test patient (e.g., "John Doe").
- [ ] Click **Log Prescription**, select "John Doe", and fill in doctor/hospital details.
- [ ] Click **New Consultation**, select "John Doe", and write a test diagnosis.
- [ ] **Expected**: Prescriptions and Consultations appear flawlessly under their respective tabs.

### Test 4.2: POS Loyalty Points Engine
- [ ] Navigate to the **Point of Sale**.
- [ ] Add items to the cart totaling a high amount (e.g., ₦1,500).
- [ ] Above the subtotal, click the **Link Patient (Loyalty)** dropdown and select "John Doe".
- [ ] Process the checkout.
- [ ] Navigate back to **Clinical & CRM** -> **Patient Directory**.
- [ ] **Expected**: "John Doe" should now have exactly 15 loyalty points (1 point per ₦100 spent).

---

## 🧠 Sprint 5: Intelligence & Analytics
**Objective**: Verify the dynamic charting and stock depletion algorithms.

### Test 5.1: Sales Analytics Charting
- [ ] Navigate to **Reports** (Intelligence & Analytics).
- [ ] Under the **Sales Analytics** tab, observe the bar chart.
- [ ] **Expected**: The chart (`recharts`) should visualize the revenue for the last 7 days. If you processed a test sale today, there should be a blue bar corresponding to today's date and revenue.

### Test 5.2: Depletion Forecasting
- [ ] Switch to the **Depletion Forecasting** tab.
- [ ] **Expected**: The table displays a complex SQL calculation for every active product. It shows the `Velocity (Qty/Day)` over the last 30 days, calculates the `Est. Depletion (Days)`, and assigns a color-coded status (`Safe`, `Warning`, `Critical`, or `Depleted`).
- [ ] Click **Export Forecast**.
- [ ] **Expected**: A clean PDF of your priority shopping list downloads successfully.

---

## 💎 Sprint 6: Enterprise Polish & Data Management
**Objective**: Verify state resets, dashboard data wiring, HMO reconciliation, Bulk Imports, and Disaster Recovery.

### Test 6.1: POS State Reset
- [ ] Navigate to **Point of Sale**.
- [ ] Select an HMO provider as the payment method, and select a Patient.
- [ ] Complete the checkout.
- [ ] **Expected**: Immediately after checkout, the payment method should revert to "CASH" and the patient dropdown should revert to "Walk-in".

### Test 6.2: Live Dashboard Analytics
- [ ] Navigate to the **Dashboard**.
- [ ] **Expected**: The "HMO Sales Today" stat card should accurately reflect any HMO sales processed today. The Revenue Trend chart should load data and distinguish between Cash Sales and HMO Sales lines.

### Test 6.3: HMO Payment Reconciliation
- [ ] Navigate to the **HMO** module.
- [ ] In the **Payment Reconciliation** tab, find a pending HMO payment record (generated from testing the POS).
- [ ] Click **Record Payment**.
- [ ] **Expected**: A success toast appears, the button disappears, and the status changes from a yellow "Pending" to a green "Received".

### Test 6.4: Bulk CSV Product Import
- [ ] Navigate to **Inventory & Procurement** -> **Products Stock**.
- [ ] Create a dummy `.csv` file on your desktop with headers: `name, generic_name, cost_price, selling_price, quantity, reorder_level`.
- [ ] Add 2 rows of dummy data.
- [ ] Click **Import CSV** and select your file.
- [ ] **Expected**: A success toast appears confirming the number of products imported, and the new products instantly appear in the data table.

### Test 6.5: Database Disaster Recovery (Backup/Restore)
- [ ] Navigate to **Settings** -> **Data Management**.
- [ ] Click **Backup Database**.
- [ ] **Expected**: Your native OS file save dialog opens. Save the file to your Desktop.
- [ ] Click **Restore Backup**.
- [ ] **Expected**: A warning prompt appears. Confirm, then select the `.sqlite` file you just saved. The app should successfully restore the database and immediately restart itself.

---

## 🧾 Sprint 7: Sales Ledger & Shift Management
**Objective**: Verify the chronological transaction history, receipt reprinting, voiding functionality, and end-of-shift Z-Reports.

### Test 7.1: Receipt Reprinting
- [ ] Navigate to the **Point of Sale**.
- [ ] Process a dummy sale (e.g., cash payment).
- [ ] Navigate to **Reports** -> **Sales Ledger** tab.
- [ ] Locate the dummy sale at the top of the table.
- [ ] Click the **Reprint** button next to it.
- [ ] **Expected**: A success toast appears, and the exact same receipt is fired to the hardware printer.

### Test 7.2: Transaction Voiding & Stock Restoration
- [ ] In the **Sales Ledger**, note the receipt number of the dummy sale you just made.
- [ ] Before voiding, check the current stock of the product you sold in **Inventory**.
- [ ] Go back to the **Sales Ledger** and click the **Void** button next to the dummy sale.
- [ ] **Expected**: A confirmation prompt appears. Click OK. The row should become slightly transparent with a red "VOIDED" tag, and the revenue is struck through.
- [ ] Check the **Inventory** again.
- [ ] **Expected**: The exact quantity of the voided items has been added back to your stock count.

### Test 7.3: Shift Management (Z-Report)
- [ ] Look at the bottom of the left-hand **Sidebar**.
- [ ] Click the **End Shift** button (above Logout).
- [ ] **Expected**: A success toast appears, and a specialized "Z-Report" receipt prints out from the hardware printer detailing your specific transaction count, cash revenue, and HMO revenue for the day.
