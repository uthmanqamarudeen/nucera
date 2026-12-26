import { ipcMain, BrowserWindow } from 'electron'
import { registerIpcHandler } from './security.js'

export function setupPrinter() {
  registerIpcHandler(ipcMain, 'print:getPrinters', async () => {
    const existingWin = BrowserWindow.getAllWindows()[0]
    if (existingWin) {
      return await existingWin.webContents.getPrintersAsync()
    }
    const win = new BrowserWindow({ show: false })
    const printers = await win.webContents.getPrintersAsync()
    win.destroy()
    return printers
  })

  registerIpcHandler(ipcMain, 'print:receipt', async (_, receiptData) => {
    return new Promise((resolve) => {
      let printWindow = new BrowserWindow({
        show: false,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      })

      const html = generateReceiptHTML(receiptData)
      printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)

      printWindow.webContents.on('did-finish-load', () => {
        const deviceName = receiptData.settings?.default_printer
        const printOptions = { 
          silent: true, 
          printBackground: true,
          margins: { marginType: 'custom', top: 0, bottom: 0, left: 0, right: 0 }
        }
        
        if (deviceName && deviceName !== 'Default System Printer') {
          printOptions.deviceName = deviceName
        }

        printWindow.webContents.print(printOptions, (success, errorType) => {
          printWindow.close()
          printWindow = null
          if (!success) {
            console.error('Print failed:', errorType)
            resolve({ success: false, error: errorType })
          } else {
            resolve({ success: true })
          }
        })
      })
    })
  })

  registerIpcHandler(ipcMain, 'print:zReport', async (_, data) => {
    return new Promise((resolve) => {
      let printWindow = new BrowserWindow({
        show: false,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true
        }
      })

      const html = generateZReportHTML(data)
      printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)

      printWindow.webContents.on('did-finish-load', () => {
        const deviceName = data.settings?.default_printer
        const printOptions = { 
          silent: true, 
          printBackground: true,
          margins: { marginType: 'custom', top: 0, bottom: 0, left: 0, right: 0 }
        }
        if (deviceName && deviceName !== 'Default System Printer') {
          printOptions.deviceName = deviceName
        }

        printWindow.webContents.print(printOptions, (success, errorType) => {
          printWindow.close()
          printWindow = null
          resolve({ success, errorType })
        })
      })
    })
  })
}

function escapeHtml(value) {
  if (value === null || value === undefined) return ''
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function generateReceiptHTML(data) {
  const { pharmacy_name, pharmacy_address, pharmacy_phone, receipt_footer, currency_symbol } = data.settings || {}
  const curr = escapeHtml(currency_symbol || '₦')
  const { receipt_number, cashier_name, payment_type, items = [], subtotal = 0, discount = 0, total = 0, patient_name, hmo_provider, date } = data

  const itemsHtml = items.map(item => {
    const itemName = escapeHtml(item.name || item.product_name)
    const itemPrice = Number(item.selling_price !== undefined ? item.selling_price : item.unit_price) || 0
    const qty = Number(item.quantity) || 0
    const itemTotal = qty * itemPrice
    return `
      <tr class="item">
        <td colspan="4" style="text-align: left; padding-bottom: 2px;">${itemName}</td>
      </tr>
      <tr class="item-details">
        <td>${qty}</td>
        <td>x</td>
        <td>${itemPrice.toLocaleString()}</td>
        <td style="text-align: right;">${itemTotal.toLocaleString()}</td>
      </tr>
    `
  }).join('')

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Receipt_${escapeHtml(receipt_number)}</title>
      <style>
        @page { margin: 0; }
        body {
          font-family: 'Courier New', Courier, monospace;
          width: 80mm;
          margin: 0;
          padding: 10px;
          font-size: 12px;
          color: #000;
        }
        .text-center { text-align: center; }
        .text-right { text-align: right; }
        .font-bold { font-weight: bold; }
        .border-bottom { border-bottom: 1px dashed #000; margin-bottom: 5px; padding-bottom: 5px; }
        .border-top { border-top: 1px dashed #000; margin-top: 5px; padding-top: 5px; }
        table { width: 100%; border-collapse: collapse; }
        td { vertical-align: top; }
        h2, h3, p { margin: 2px 0; }
        h2 { font-size: 16px; text-transform: uppercase; }
      </style>
    </head>
    <body>
      <div class="text-center border-bottom">
        <h2>${escapeHtml(pharmacy_name || 'My Pharmacy')}</h2>
        <p>${escapeHtml(pharmacy_address || '')}</p>
        <p>${pharmacy_phone ? 'Tel: ' + escapeHtml(pharmacy_phone) : ''}</p>
      </div>
      
      <div class="border-bottom">
        <p>Receipt: ${escapeHtml(receipt_number)}</p>
        <p>Date: ${escapeHtml(date || new Date().toLocaleString())}</p>
        <p>Cashier: ${escapeHtml(cashier_name || 'Admin')}</p>
        ${patient_name ? `<p>Patient: ${escapeHtml(patient_name)}</p>` : ''}
        ${hmo_provider ? `<p>HMO: ${escapeHtml(hmo_provider)}</p>` : ''}
      </div>

      <table>
        <thead>
          <tr class="border-bottom text-left">
            <th>Qty</th>
            <th></th>
            <th>Price</th>
            <th class="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml}
        </tbody>
      </table>

      <div class="border-top border-bottom">
        <table style="margin-top: 5px;">
          <tr>
            <td>Subtotal:</td>
            <td class="text-right">${subtotal.toLocaleString()}</td>
          </tr>
          ${discount > 0 ? `
          <tr>
            <td>Discount:</td>
            <td class="text-right">-${discount.toLocaleString()}</td>
          </tr>` : ''}
          <tr class="font-bold" style="font-size: 14px;">
            <td style="padding-top: 5px;">TOTAL:</td>
            <td class="text-right" style="padding-top: 5px;">${curr}${total.toLocaleString()}</td>
          </tr>
        </table>
        <p style="margin-top: 5px;">Payment: <span class="font-bold">${escapeHtml((payment_type || '').toUpperCase())}</span></p>
      </div>

      <div class="text-center" style="margin-top: 10px;">
        <p>${escapeHtml(receipt_footer || 'Thank you for your patronage!')}</p>
      </div>
    </body>
    </html>
  `
}

function generateZReportHTML(data) {
  const curr = escapeHtml(data.settings?.currency_symbol || '₦')
  const { 
    pharmacyName = '', address = '', phone = '', pcn = '',
    cashierName = '', date = '', time = '', 
    transactionCount = 0, totalRevenue = 0, cashRevenue = 0, posRevenue = 0, transferRevenue = 0, hmoRevenue = 0 
  } = data

  const formatCurrency = (amount) => curr + (parseFloat(amount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>ZReport_${escapeHtml(String(date).replace(/\//g, '-'))}_${escapeHtml(cashierName)}</title>
      <style>
        body { font-family: 'Courier New', Courier, monospace; width: 300px; margin: 0; padding: 10px; font-size: 12px; color: #000; }
        .center { text-align: center; }
        .bold { font-weight: bold; }
        .divider { border-top: 1px dashed #000; margin: 10px 0; }
        .flex { display: flex; justify-content: space-between; }
        h2 { margin: 0 0 5px 0; font-size: 16px; }
        p { margin: 2px 0; }
      </style>
    </head>
    <body>
      <div class="center">
        <h2>${escapeHtml(pharmacyName)}</h2>
        <p>${escapeHtml(address)}</p>
        <p>Tel: ${escapeHtml(phone)}</p>
        ${pcn ? `<p>PCN: ${escapeHtml(pcn)}</p>` : ''}
        <br>
        <h2 style="text-decoration: underline;">END OF SHIFT (Z-REPORT)</h2>
      </div>
      
      <div class="divider"></div>
      <p>Cashier: <span class="bold">${escapeHtml(cashierName)}</span></p>
      <p>Date: ${escapeHtml(date)}</p>
      <p>Time Printed: ${escapeHtml(time)}</p>
      
      <div class="divider"></div>
      
      <div class="flex">
        <span>Transactions:</span>
        <span class="bold">${transactionCount}</span>
      </div>
      
      <div class="divider"></div>
      
      <div class="flex">
        <span>Cash:</span>
        <span>${formatCurrency(cashRevenue)}</span>
      </div>
      <div class="flex">
        <span>POS/Card:</span>
        <span>${formatCurrency(posRevenue)}</span>
      </div>
      <div class="flex">
        <span>Transfer:</span>
        <span>${formatCurrency(transferRevenue)}</span>
      </div>
      <div class="flex">
        <span>HMO:</span>
        <span>${formatCurrency(hmoRevenue)}</span>
      </div>
      
      <div class="divider"></div>
      
      <div class="flex bold" style="font-size: 14px;">
        <span>TOTAL SALES:</span>
        <span>${formatCurrency(totalRevenue)}</span>
      </div>
      
      <div class="divider"></div>
      <div class="center">
        <p>*** END OF REPORT ***</p>
      </div>
    </body>
    </html>
  `
}
