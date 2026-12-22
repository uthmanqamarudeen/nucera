import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { DollarSign, ShieldPlus, Activity, AlertTriangle, Clock } from 'lucide-react'
import StatCard from '../components/shared/StatCard'
import { formatCurrency, formatDate, getCurrencySymbol } from '../utils/formatters'
import AnimatedPage from '../components/shared/AnimatedPage'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function parseSqliteDate(dateStr) {
  if (!dateStr) return new Date()
  return new Date(dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z')
}

export default function Dashboard() {
  const navigate = useNavigate()
  const [stats, setStats] = useState({
    todayRevenue: 0,
    hmoSales: 0,
    totalTransactions: 0,
    lowStockItems: 0,
    recentSales: []
  })

  const [chartData, setChartData] = useState([])
  const [expiryAlerts, setExpiryAlerts] = useState([])

  useEffect(() => {
    async function loadStats() {
      try {
        const [data, analytics, expiry] = await Promise.all([
          window.api.db.getDashboardStats(),
          window.api.db.getSalesAnalytics(),
          window.api.db.getExpiryAlerts()
        ])
        setStats({
          todayRevenue: data.todayRevenue || 0,
          hmoSales: data.hmoSales || 0,
          totalTransactions: data.totalTransactionsToday || 0,
          lowStockItems: data.lowStockCount || 0,
          recentSales: data.recentSales || []
        })

        const formattedChart = (analytics || []).map(a => ({
          name: DAYS[parseInt(a.day_index)] || 'Day',
          cash: a.cash || 0,
          hmo: a.hmo || 0
        }))
        setChartData(formattedChart)
        setExpiryAlerts((expiry || []).slice(0, 5))
      } catch (err) {
        console.error('Failed to load dashboard stats', err)
      }
    }
    loadStats()
  }, [])

  return (
    <AnimatedPage className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard 
          title="Today's Revenue" 
          value={stats.todayRevenue} 
          formatFn={formatCurrency}
          icon={DollarSign}
          subtitle="All payment methods today"
        />
        <StatCard 
          title="HMO Sales Today" 
          value={stats.hmoSales}
          formatFn={formatCurrency}
          icon={ShieldPlus}
          subtitle="Pending insurance claims"
        />
        <StatCard 
          title="Total Transactions Today" 
          value={stats.totalTransactions} 
          icon={Activity}
          subtitle="Completed checkouts"
        />
        <StatCard 
          title="Low Stock Items" 
          value={stats.lowStockItems} 
          icon={AlertTriangle}
          subtitle="Items below reorder level"
        />
      </div>

      <div className="bg-card rounded-2xl shadow-sm border border-gray-100 p-6 hover:shadow-md transition-shadow duration-300">
        <h3 className="text-lg font-bold text-textPrimary mb-6">Revenue Trend (Last 7 Days)</h3>
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#718096' }} dy={10} />
              <YAxis 
                axisLine={false} 
                tickLine={false} 
                tick={{ fill: '#718096' }}
                tickFormatter={(value) => `${getCurrencySymbol()}${value/1000}k`}
              />
              <Tooltip 
                formatter={(value) => formatCurrency(value)}
                contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
              />
              <Legend iconType="circle" wrapperStyle={{ paddingTop: '20px' }} />
              <Line type="monotone" name="Cash Sales" dataKey="cash" stroke="#111827" strokeWidth={3} dot={{ r: 4, strokeWidth: 2 }} activeDot={{ r: 6 }} />
              <Line type="monotone" name="HMO Sales" dataKey="hmo" stroke="#10B981" strokeWidth={3} dot={{ r: 4, strokeWidth: 2 }} activeDot={{ r: 6 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-card rounded-2xl shadow-sm border border-gray-100 p-6 hover:shadow-md transition-shadow duration-300">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-textPrimary">Expiry Alerts</h3>
            <button onClick={() => navigate('/alerts')} className="text-sm font-medium text-primary hover:underline">View All</button>
          </div>
          <div className="space-y-3">
            {expiryAlerts.length === 0 ? (
              <div className="p-4 bg-gray-50 rounded-lg text-center text-textMuted text-sm">
                No products expiring soon.
              </div>
            ) : (
              expiryAlerts.map(alert => (
                <div key={alert.id} className="flex justify-between items-center p-3 border border-gray-100 rounded-lg">
                  <div>
                    <p className="font-bold text-sm text-textPrimary">{alert.name}</p>
                    <p className="text-xs text-textMuted">{alert.quantity} units • Exp: {formatDate(alert.expiry_date)}</p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${alert.days_remaining <= 30 ? 'bg-red-100 text-danger' : 'bg-yellow-100 text-warning'}`}>
                    <Clock size={12} /> {alert.days_remaining}d
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-card rounded-2xl shadow-sm border border-gray-100 p-6 hover:shadow-md transition-shadow duration-300">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-textPrimary">Recent Transactions</h3>
          </div>
          <div className="space-y-4">
            {stats.recentSales.length === 0 ? (
              <div className="p-4 bg-gray-50 rounded-lg text-center text-textMuted text-sm">
                No recent transactions.
              </div>
            ) : (
              stats.recentSales.map(sale => (
                <div key={sale.id} className="flex justify-between items-center p-3 border border-gray-100 rounded-lg">
                  <div>
                    <p className="font-bold text-sm text-textPrimary">{sale.receipt_number}</p>
                    <p className="text-xs text-textMuted">{parseSqliteDate(sale.created_at).toLocaleTimeString()}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-sm text-primary">{formatCurrency(sale.total)}</p>
                    <span className="text-[10px] uppercase font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{sale.payment_type}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </AnimatedPage>
  )
}
