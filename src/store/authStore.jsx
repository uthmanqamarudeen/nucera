import { createContext, useState, useContext, useEffect, useCallback } from 'react'

const AuthContext = createContext()

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null) // { id, name, role }
  const [loading, setLoading] = useState(true)
  const [license, setLicense] = useState(null)
  const [needsSetup, setNeedsSetup] = useState(false)

  const checkLicense = useCallback(async () => {
    if (window.api?.license) {
      const status = await window.api.license.checkStatus()
      setLicense(status)
    } else {
      setLicense({ valid: false, error: 'Desktop runtime API unavailable.' })
    }
  }, [])

  useEffect(() => {
    async function initializeAuth() {
      try {
        await checkLicense()
        if (window.api?.auth?.getSession) {
          const session = await window.api.auth.getSession()
          setUser(session?.user || null)
          setNeedsSetup(Boolean(session?.needsSetup))
        }
      } finally {
        setLoading(false)
      }
    }
    initializeAuth()
  }, [checkLicense])

  const bootstrapAdmin = async ({ name, pin }) => {
    if (!window.api?.auth?.bootstrapAdmin) {
      return { success: false, error: 'Desktop authentication bridge unavailable.' }
    }
    const response = await window.api.auth.bootstrapAdmin({ name, pin })
    if (response.success) {
      setUser(response.user)
      setNeedsSetup(false)
      return { success: true }
    }
    return { success: false, error: response.error }
  }

  const login = async (pin) => {
    if (!window.api?.auth?.login) {
      return { success: false, error: 'Desktop authentication bridge unavailable.' }
    }
    const response = await window.api.auth.login(pin)
    if (response.success) {
      setUser(response.user)
      return { success: true }
    }
    return { success: false, error: response.error }
  }

  const logout = async () => {
    try {
      if (window.api?.auth?.logout) {
        await window.api.auth.logout()
      }
    } finally {
      setUser(null)
    }
  }

  return (
    <AuthContext.Provider value={{ user, login, logout, bootstrapAdmin, needsSetup, loading, license, checkLicense }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
