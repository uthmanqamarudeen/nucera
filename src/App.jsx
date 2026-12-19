import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AnimatePresence } from 'framer-motion'
import { AuthProvider, useAuth } from './store/authStore'
import Sidebar from './components/layout/Sidebar'
import TopBar from './components/layout/TopBar'
import { setCurrencySymbol } from './utils/formatters'
import { useEffect } from 'react'

import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import POS from './pages/POS'
import Inventory from './pages/Inventory'
import Reports from './pages/Reports'
import HMO from './pages/HMO'
import Alerts from './pages/Alerts'
import Settings from './pages/Settings'
import Activation from './pages/Activation'
import Patients from './pages/Patients'

const ProtectedRoute = ({ children, requireAdmin = false }) => {
  const { user, loading, license } = useAuth()
  const location = useLocation()

  if (loading) return <div className="h-screen flex items-center justify-center bg-background text-primary">Loading...</div>
  
  if (!license?.valid && location.pathname !== '/activation') {
    return <Navigate to="/activation" replace />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (requireAdmin && user.role !== 'admin') {
    return <Navigate to="/pos" replace />
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <div className="flex flex-col flex-1 overflow-hidden">
        <TopBar />
        <main className="flex-1 overflow-y-auto p-6">
          {children}
        </main>
      </div>
    </div>
  )
}

const AppRoutes = () => {
  const location = useLocation()
  
  useEffect(() => {
    const loadGlobalSettings = async () => {
      try {
        if (window.api && window.api.db) {
          const settings = await window.api.db.getSettings()
          if (settings?.currency_symbol) {
            setCurrencySymbol(settings.currency_symbol)
          }
        }
      } catch (err) {
        console.error('Failed to load global settings', err)
      }
    }
    loadGlobalSettings()
  }, [])
  
  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/login" element={<Login />} />
        <Route path="/activation" element={<Activation />} />
        
        <Route path="/pos" element={<ProtectedRoute><POS /></ProtectedRoute>} />
        <Route path="/dashboard" element={<ProtectedRoute requireAdmin><Dashboard /></ProtectedRoute>} />
        <Route path="/inventory" element={<ProtectedRoute requireAdmin><Inventory /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute requireAdmin><Reports /></ProtectedRoute>} />
        <Route path="/hmo" element={<ProtectedRoute><HMO /></ProtectedRoute>} />
        <Route path="/patients" element={<ProtectedRoute><Patients /></ProtectedRoute>} />
        <Route path="/alerts" element={<ProtectedRoute><Alerts /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute requireAdmin><Settings /></ProtectedRoute>} />
        
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AnimatePresence>
  )
}

function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Toaster position="top-right" />
        <AppRoutes />
      </HashRouter>
    </AuthProvider>
  )
}

export default App
