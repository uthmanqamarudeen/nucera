import { useState, useEffect } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { 
  LayoutDashboard, 
  ShoppingCart, 
  Package, 
  Bell, 
  BarChart2, 
  Building2, 
  HeartPulse,
  Settings,
  LogOut,
  Printer
} from 'lucide-react'
import { useAuth } from '../../store/authStore'
import toast from 'react-hot-toast'
import logo from '../../assets/logo.png'

export default function Sidebar() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const [alertCount, setAlertCount] = useState(0)

  useEffect(() => {
    async function loadAlertCount() {
      try {
        if (window.api?.db) {
          const [exp, stock] = await Promise.all([
            window.api.db.getExpiryAlerts(),
            window.api.db.getStockAlerts()
          ])
          setAlertCount((exp?.length || 0) + (stock?.length || 0))
        }
      } catch {
        // Ignore badge load error
      }
    }
    loadAlertCount()
  }, [location.pathname])
  
  const adminLinks = [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/pos', icon: ShoppingCart, label: 'Point of Sale' },
    { to: '/inventory', icon: Package, label: 'Inventory' },
    { to: '/patients', icon: HeartPulse, label: 'Clinical & CRM' },
    { to: '/alerts', icon: Bell, label: 'Alerts', badge: alertCount },
    { to: '/reports', icon: BarChart2, label: 'Reports' },
    { to: '/hmo', icon: Building2, label: 'HMO Management' },
    { to: '/settings', icon: Settings, label: 'Settings' },
  ]

  const cashierLinks = [
    { to: '/pos', icon: ShoppingCart, label: 'Point of Sale' },
    { to: '/patients', icon: HeartPulse, label: 'Clinical & CRM' },
    { to: '/alerts', icon: Bell, label: 'Alerts', badge: alertCount },
    { to: '/hmo', icon: Building2, label: 'HMO Management' },
  ]

  const links = user?.role === 'admin' ? adminLinks : cashierLinks

  return (
    <aside className="w-60 h-full bg-white/90 backdrop-blur-xl text-sidebar-text flex flex-col shadow-2xl z-20 border-r border-gray-100/50">
      <div className="h-16 flex items-center justify-center border-b border-gray-100 shrink-0 gap-3">
        <img src={logo} alt="Nucera Logo" className="w-12 h-12 object-contain" />
        <h1 className="text-xl font-bold tracking-wide text-gray-900">Nucera</h1>
      </div>
      
      <nav className="flex-1 overflow-y-auto py-6 flex flex-col gap-1 px-3">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            className={({ isActive }) => `
              flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-300 hover:translate-x-1 active:scale-[0.98]
              ${isActive 
                ? 'bg-sidebar-activeBg text-primary font-semibold shadow-sm' 
                : 'text-gray-500 hover:bg-primary/5 hover:text-gray-900'}
            `}
          >
            <link.icon size={20} className="shrink-0" />
            <span className="font-medium">{link.label}</span>
            {link.badge !== undefined && link.badge > 0 && (
              <span className="ml-auto bg-danger text-white text-xs font-bold px-2 py-0.5 rounded-full">
                {link.badge}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-gray-100 shrink-0">
        <div className="flex items-center gap-3 mb-4 px-2">
          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-lg">
            {user?.name.charAt(0)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-gray-900 truncate">{user?.name}</p>
            <p className="text-xs text-gray-500 capitalize font-medium">{user?.role}</p>
          </div>
        </div>
        <button
          onClick={async () => {
            try {
              const stats = await window.api.db.generateZReport(user.id)
              const settings = await window.api.db.getSettings()
              await window.api.print.zReport({
                settings,
                pharmacyName: settings?.pharmacy_name || 'Pharmacy',
                address: settings?.pharmacy_address || '',
                phone: settings?.pharmacy_phone || '',
                pcn: settings?.pcn_number || '',
                cashierName: user.name,
                date: new Date().toLocaleDateString(),
                time: new Date().toLocaleTimeString(),
                ...stats
              })
              toast.success('Z-Report printing...')
            } catch (err) {
              toast.error('Failed to print Z-Report')
            }
          }}
          className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-gray-50 hover:bg-blue-50 hover:text-blue-600 text-gray-600 rounded-xl transition-colors font-medium mb-2"
        >
          <Printer size={18} />
          End Shift
        </button>
        <button
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-gray-50 hover:bg-red-50 hover:text-red-600 text-gray-600 rounded-xl transition-colors font-medium"
        >
          <LogOut size={18} />
          Logout
        </button>
      </div>
    </aside>
  )
}
