import { useState, useEffect } from 'react'
import { format } from 'date-fns'

export default function TopBar() {
  const [time, setTime] = useState(new Date())
  const [pharmacyName, setPharmacyName] = useState('My Pharmacy')

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 60000)
    
    // Fetch pharmacy name from settings if API available
    const fetchSettings = async () => {
      if (window.api && window.api.db) {
        try {
          const settings = await window.api.db.getSettings()
          if (settings.pharmacy_name) {
            setPharmacyName(settings.pharmacy_name)
          }
        } catch (error) {
          console.error("Failed to load settings", error)
        }
      }
    }
    fetchSettings()

    const handleSettingsUpdated = (e) => {
      if (e.detail?.pharmacy_name) {
        setPharmacyName(e.detail.pharmacy_name)
      }
    }
    window.addEventListener('settings-updated', handleSettingsUpdated)

    return () => {
      clearInterval(timer)
      window.removeEventListener('settings-updated', handleSettingsUpdated)
    }
  }, [])

  return (
    <header className="h-16 bg-white border-b border-border px-6 flex items-center justify-between shrink-0 shadow-sm z-10">
      <div className="flex-1">
        {/* We can put breadcrumbs or current page title here later based on location */}
      </div>
      
      <div className="flex-1 flex justify-center">
        <h2 className="text-lg font-bold text-primary tracking-wide">
          {pharmacyName}
        </h2>
      </div>

      <div className="flex-1 flex justify-end items-center gap-4 text-textMuted font-medium text-sm">
        <span>{format(time, 'EEEE, d MMMM yyyy')}</span>
        <span className="w-1.5 h-1.5 rounded-full bg-gray-300"></span>
        <span>{format(time, 'h:mm a')}</span>
      </div>
    </header>
  )
}
