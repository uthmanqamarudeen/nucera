import { createContext, useState, useContext, useEffect } from 'react'

const AuthContext = createContext()

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null) // { id, name, role }
  const [loading, setLoading] = useState(true)
  const [license, setLicense] = useState(null)

  useEffect(() => {
    checkLicense()
  }, [])

  const checkLicense = async () => {
    if (window.api && window.api.license) {
      const status = await window.api.license.checkStatus()
      setLicense(status)
    } else {
      // Mock for dev
      setLicense({ valid: true, daysRemaining: 365 })
    }
    setLoading(false)
  }

  const login = async (pin) => {
    if (window.api && window.api.auth) {
      const response = await window.api.auth.login(pin)
      if (response.success) {
        setUser(response.user)
        return { success: true }
      }
      return { success: false, error: response.error }
    }
    // Fallback for dev without electron
    if (pin === '0000') {
      setUser({ id: 1, name: 'Admin', role: 'admin' })
      return { success: true }
    }
    if (pin === '1111') {
      setUser({ id: 2, name: 'Cashier', role: 'cashier' })
      return { success: true }
    }
    return { success: false, error: 'Invalid PIN' }
  }

  const logout = () => {
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, loading, license, checkLicense }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
