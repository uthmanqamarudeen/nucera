import { useState, useEffect } from 'react'
import { BarChart2, Download, Printer, XCircle } from 'lucide-react'
import { formatCurrency, getCurrencySymbol } from '../utils/formatters'
import AnimatedPage from '../components/shared/AnimatedPage'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import toast from 'react-hot-toast'
import jsPDF from 'jspdf'
import 'jspdf-autotable'
import { useAuth } from '../store/authStore'
import ConfirmModal from '../components/shared/ConfirmModal'

export default function Reports() {
  const [activeTab, setActiveTab] = useState('analytics')
  const [stats, setStats] = useState({ totalSales: 0, totalCost: 0, grossProfit: 0 })
  const [salesData, setSalesData] = useState([])
  const [forecastData, setForecastData] = useState([])
  const [ledgerData, setLedgerData] = useState([])
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: '', message: '', onConfirm: null })
  const { user } = useAuth()

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const s = await window.api.db.getDashboardStats()
      setStats(s)
      
      const chartData = await window.api.db.getSalesAnalytics()
      setSalesData(chartData)
      
      const forecast = await window.api.db.getDepletionForecast()
      setForecastData(forecast)

      const history = await window.api.db.getSalesHistory()
      setLedgerData(history)
    } catch (err) {
      toast.error('Failed to load reports')
    }
  }

  const exportForecastPDF = () => {
    const doc = new jsPDF()
    doc.text("Stock Depletion Forecast", 14, 15)
    
    const tableColumn = ["Product", "Current Stock", "Velocity (Qty/Day)", "Est. Depletion (Days)", "Status"]
    const tableRows = forecastData.map(f => {
      const velocity = f.daily_velocity
      let daysLeft = 'N/A'
      let status = 'Safe'
      if (velocity > 0) {
        daysLeft = Math.floor(f.quantity / velocity)
        if (daysLeft <= 7) status = 'Critical'
        else if (daysLeft <= 14) status = 'Warning'
      } else if (f.quantity === 0) {
        daysLeft = 0
        status = 'Depleted'
      }

      return [
        f.name,
        f.quantity.toString(),
        velocity.toFixed(2),
        daysLeft.toString(),
        status
      ]
    })

    doc.autoTable({
      head: [tableColumn],
      body: tableRows,
      startY: 20,
      styles: { fontSize: 9 }
    })
    doc.save("depletion_forecast.pdf")
  }

  const handleVoidSale = (sale) => {
    setConfirmModal({
      isOpen: true,
      title: 'Void Sale',
      message: 'Are you sure you want to void this sale? This will return stock and deduct revenue.',
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }))
        const res = await window.api.db.voidSale(sale.id, user.id)
        if (res.success) {
          toast.success('Sale voided successfully')
          loadData()
        } else {
          toast.error('Failed to void: ' + res.error)
        }
      }
    })
  }

  return (
    <AnimatedPage className="space-y-6 h-full flex flex-col relative">
      <ConfirmModal 
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal({ ...confirmModal, isOpen: false })}
        confirmText="Void Sale"
      />
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-textPrimary flex items-center gap-2">
          <BarChart2 className="text-primary" size={28} />
          Intelligence & Analytics
        </h2>
        <div className="flex gap-3">
          <button onClick={exportForecastPDF} className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-accent transition-colors font-bold shadow-sm">
            <Download size={18} />
            Export Forecast
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-card p-6 rounded-xl border border-border shadow-sm">
          <h3 className="text-textMuted font-semibold mb-2">Total Sales Revenue (30d)</h3>
          <p className="text-3xl font-bold text-textPrimary">{formatCurrency(stats.totalSales || 0)}</p>
        </div>
        <div className="bg-card p-6 rounded-xl border border-border shadow-sm">
          <h3 className="text-textMuted font-semibold mb-2">Total Cost of Goods (30d)</h3>
          <p className="text-3xl font-bold text-gray-700">{formatCurrency(stats.totalCost || 0)}</p>
        </div>
        <div className="bg-card p-6 rounded-xl border border-border shadow-sm bg-gradient-to-br from-green-50 to-emerald-100">
          <h3 className="text-emerald-800 font-semibold mb-2">Gross Profit (30d)</h3>
          <p className="text-3xl font-bold text-emerald-900">{formatCurrency(stats.grossProfit || 0)}</p>
        </div>
      </div>

      <div className="flex gap-4 border-b border-border">
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'analytics' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('analytics')}
        >
          Sales Analytics
        </button>
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'forecasting' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('forecasting')}
        >
          Depletion Forecasting
        </button>
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'ledger' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('ledger')}
        >
          Sales Ledger
        </button>
      </div>

      <div className="bg-card rounded-xl shadow-sm border border-border flex-1 flex flex-col overflow-hidden p-6">
        
        {activeTab === 'analytics' && (
          <div className="flex-1 flex flex-col h-[400px]">
            <h3 className="font-bold text-textPrimary mb-6">7-Day Revenue Trend</h3>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="date" tick={{fontSize: 12, fill: '#6B7280'}} axisLine={false} tickLine={false} />
                <YAxis tick={{fontSize: 12, fill: '#6B7280'}} axisLine={false} tickLine={false} tickFormatter={val => `${getCurrencySymbol()}${val.toLocaleString()}`} />
                <Tooltip 
                  cursor={{fill: '#F3F4F6'}} 
                  contentStyle={{borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'}}
                  formatter={(value) => formatCurrency(value)}
                />
                <Bar dataKey="revenue" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {activeTab === 'forecasting' && (
          <div className="flex-1 overflow-auto -mx-6 -my-6">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50 border-b border-border sticky top-0">
                <tr>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Product</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Current Stock</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Velocity (Qty/Day)</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Est. Depletion (Days)</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {forecastData.map(f => {
                  const velocity = f.daily_velocity
                  let daysLeft = 'N/A'
                  let status = 'Safe'
                  let statusColor = 'bg-gray-100 text-gray-700'
                  
                  if (velocity > 0) {
                    daysLeft = Math.floor(f.quantity / velocity)
                    if (daysLeft <= 7) {
                      status = 'Critical'
                      statusColor = 'bg-red-100 text-red-700'
                    } else if (daysLeft <= 14) {
                      status = 'Warning'
                      statusColor = 'bg-orange-100 text-orange-700'
                    } else {
                      status = 'Safe'
                      statusColor = 'bg-green-100 text-green-700'
                    }
                  } else if (f.quantity === 0) {
                    daysLeft = 0
                    status = 'Depleted'
                    statusColor = 'bg-red-100 text-red-700'
                  }

                  return (
                    <tr key={f.id} className="hover:bg-gray-50">
                      <td className="p-4 font-bold text-textPrimary">{f.name}</td>
                      <td className="p-4 font-bold">{f.quantity}</td>
                      <td className="p-4 text-textMuted">{velocity.toFixed(2)}</td>
                      <td className="p-4 text-textMuted font-bold">{daysLeft}</td>
                      <td className="p-4">
                        <span className={`px-3 py-1 text-xs font-bold rounded-full ${statusColor}`}>
                          {status}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'ledger' && (
          <div className="flex-1 overflow-auto -mx-6 -my-6">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50 border-b border-border sticky top-0">
                <tr>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Date & Receipt</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Cashier</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Payment</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Total</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ledgerData.map(sale => (
                  <tr key={sale.id} className={`hover:bg-gray-50 ${sale.is_voided ? 'opacity-50' : ''}`}>
                    <td className="p-4">
                      <p className="font-bold text-textPrimary">{sale.receipt_number}</p>
                      <p className="text-xs text-textMuted">{new Date(sale.created_at.includes('T') ? sale.created_at : sale.created_at.replace(' ', 'T') + 'Z').toLocaleString()}</p>
                    </td>
                    <td className="p-4 font-medium text-textPrimary">{sale.cashier_name || 'Admin'}</td>
                    <td className="p-4">
                      <span className="uppercase text-xs font-bold bg-gray-100 text-gray-600 px-2 py-1 rounded-md">{sale.payment_type}</span>
                    </td>
                    <td className="p-4">
                      <p className={`font-bold ${sale.is_voided ? 'line-through text-textMuted' : 'text-primary'}`}>
                        {formatCurrency(sale.total)}
                      </p>
                      {sale.is_voided ? <p className="text-xs text-danger font-bold">VOIDED</p> : null}
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button 
                          onClick={async () => {
                            const settings = await window.api.db.getSettings()
                            await window.api.print.receipt({
                              settings, receipt_number: sale.receipt_number,
                              cashier_name: sale.cashier_name, payment_type: sale.payment_type,
                              items: sale.items, subtotal: sale.subtotal, discount: sale.discount,
                              total: sale.total, patient_name: sale.patient_name, date: new Date(sale.created_at.includes('T') ? sale.created_at : sale.created_at.replace(' ', 'T') + 'Z').toLocaleString()
                            })
                            toast.success('Receipt sent to printer')
                          }}
                          className="flex items-center gap-1 px-3 py-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg text-sm font-bold transition-colors"
                        >
                          <Printer size={14} /> Reprint
                        </button>
                        {!sale.is_voided && user?.role === 'admin' && (
                          <button 
                            onClick={() => handleVoidSale(sale)}
                            className="flex items-center gap-1 px-3 py-1.5 bg-red-50 text-red-600 hover:bg-red-100 rounded-lg text-sm font-bold transition-colors"
                          >
                            <XCircle size={14} /> Void
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      </div>
    </AnimatedPage>
  )
}
