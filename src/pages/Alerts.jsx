import { useState, useEffect } from 'react'
import { AlertTriangle, Clock, Download, ShieldCheck } from 'lucide-react'
import jsPDF from 'jspdf'
import 'jspdf-autotable'
import toast from 'react-hot-toast'
import { formatDate } from '../utils/formatters'
import AnimatedPage from '../components/shared/AnimatedPage'

export default function Alerts() {
  const [activeTab, setActiveTab] = useState('expiry')
  
  const [expiryAlerts, setExpiryAlerts] = useState([])
  const [stockAlerts, setStockAlerts] = useState([])

  useEffect(() => {
    loadAlerts()
  }, [])

  const loadAlerts = async () => {
    try {
      const eAlerts = await window.api.db.getExpiryAlerts()
      const sAlerts = await window.api.db.getStockAlerts()
      setExpiryAlerts(eAlerts || [])
      setStockAlerts(sAlerts || [])
    } catch (err) {
      console.error('Failed to load alerts', err)
    }
  }

  const exportPDF = () => {
    const isExpiry = activeTab === 'expiry'
    const rows = isExpiry ? expiryAlerts : stockAlerts
    if (rows.length === 0) {
      toast('No alerts to export')
      return
    }

    const doc = new jsPDF()
    doc.text(isExpiry ? 'Expiry Alerts Report' : 'Low Stock Alerts Report', 14, 15)

    const head = isExpiry
      ? [['Product', 'Quantity', 'Expiry Date', 'Days Remaining']]
      : [['Product', 'Category', 'Current Stock', 'Reorder Level', 'Deficit']]

    const body = isExpiry
      ? expiryAlerts.map(a => [a.name, String(a.quantity), formatDate(a.expiry_date), `${a.days_remaining} days`])
      : stockAlerts.map(a => [a.name, a.category || '-', String(a.current_stock), String(a.reorder_level), `-${a.deficit}`])

    doc.autoTable({
      head,
      body,
      startY: 20,
      styles: { fontSize: 9 }
    })
    doc.save(`${isExpiry ? 'expiry' : 'low_stock'}_alerts_${new Date().toISOString().split('T')[0]}.pdf`)
    toast.success('Alerts PDF exported')
  }

  return (
    <AnimatedPage className="space-y-6 h-full flex flex-col">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-textPrimary flex items-center gap-2">
          <AlertTriangle className="text-warning" size={28} />
          System Alerts
        </h2>
        <button onClick={exportPDF} className="flex items-center gap-2 px-4 py-2 bg-white border border-border rounded-lg text-textPrimary hover:bg-gray-50 transition-colors font-medium shadow-sm">
          <Download size={18} />
          Export PDF
        </button>
      </div>

      <div className="flex gap-4 border-b border-border">
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'expiry' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('expiry')}
        >
          Expiry Alerts
        </button>
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'stock' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('stock')}
        >
          Low Stock Alerts
        </button>
      </div>

      <div className="bg-card rounded-xl shadow-sm border border-border flex-1 flex flex-col overflow-hidden">
        {activeTab === 'expiry' && (
          <div className="flex-1 overflow-auto">
            {expiryAlerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-textMuted py-20">
                <ShieldCheck size={64} className="text-success/50 mb-4" />
                <h3 className="text-xl font-bold text-textPrimary">All Working Well</h3>
                <p className="mt-2">There are no expiry alerts at the moment.</p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="bg-gray-50 sticky top-0 border-b border-border">
                  <tr>
                    <th className="p-4 text-sm font-semibold text-textMuted uppercase">Product</th>
                    <th className="p-4 text-sm font-semibold text-textMuted uppercase">Quantity</th>
                    <th className="p-4 text-sm font-semibold text-textMuted uppercase">Expiry Date</th>
                    <th className="p-4 text-sm font-semibold text-textMuted uppercase">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {expiryAlerts.map(alert => (
                    <tr key={alert.id} className="hover:bg-gray-50 transition-colors">
                      <td className="p-4 font-bold text-textPrimary">{alert.name}</td>
                      <td className="p-4 text-textMuted">{alert.quantity} units</td>
                      <td className="p-4 font-medium">{formatDate(alert.expiry_date)}</td>
                      <td className="p-4">
                        {alert.days_remaining <= 30 ? (
                          <span className="px-3 py-1 bg-red-100 text-danger rounded-full text-xs font-bold flex items-center gap-1 w-max">
                            <Clock size={12} /> {alert.days_remaining} days left
                          </span>
                        ) : (
                          <span className="px-3 py-1 bg-yellow-100 text-warning rounded-full text-xs font-bold flex items-center gap-1 w-max">
                            <Clock size={12} /> {alert.days_remaining} days left
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === 'stock' && (
          <div className="flex-1 overflow-auto">
            {stockAlerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-textMuted py-20">
                <ShieldCheck size={64} className="text-success/50 mb-4" />
                <h3 className="text-xl font-bold text-textPrimary">Stock Levels Healthy</h3>
                <p className="mt-2">There are no low stock alerts at the moment.</p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="bg-gray-50 sticky top-0 border-b border-border">
                  <tr>
                    <th className="p-4 text-sm font-semibold text-textMuted uppercase">Product</th>
                    <th className="p-4 text-sm font-semibold text-textMuted uppercase">Category</th>
                    <th className="p-4 text-sm font-semibold text-textMuted uppercase">Current Stock</th>
                    <th className="p-4 text-sm font-semibold text-textMuted uppercase">Deficit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stockAlerts.map(alert => (
                    <tr key={alert.id} className="hover:bg-gray-50 transition-colors">
                      <td className="p-4 font-bold text-textPrimary">{alert.name}</td>
                      <td className="p-4 text-textMuted">{alert.category}</td>
                      <td className="p-4">
                        <span className="px-3 py-1 bg-red-100 text-danger rounded-full text-xs font-bold flex items-center w-max">
                          {alert.current_stock} / {alert.reorder_level} min
                        </span>
                      </td>
                      <td className="p-4 text-danger font-medium">-{alert.deficit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </AnimatedPage>
  )
}
