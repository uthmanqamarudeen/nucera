import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Key, ShieldAlert } from 'lucide-react'
import { motion } from 'framer-motion'
import toast from 'react-hot-toast'
import { useAuth } from '../store/authStore'

export default function Activation() {
  const { license, checkLicense } = useAuth()
  const navigate = useNavigate()
  const [activationKey, setActivationKey] = useState('')
  const [isActivating, setIsActivating] = useState(false)

  useEffect(() => {
    if (license?.valid) {
      navigate('/login', { replace: true })
    }
  }, [license, navigate])

  const handleActivate = async (e) => {
    e.preventDefault()
    const trimmedKey = activationKey.trim()
    if (!trimmedKey || trimmedKey.length < 16) return toast.error('Invalid key length')
    
    setIsActivating(true)
    try {
      const res = await window.api.license.activate(trimmedKey)
      if (res.success) {
        toast.success('License Activated successfully!')
        await checkLicense()
      } else {
        toast.error(res.error || 'Failed to activate license')
      }
    } catch(err) {
      toast.error('Activation failed.')
    } finally {
      setIsActivating(false)
    }
  }

  return (
    <div className="h-screen flex items-center justify-center bg-gray-50">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white max-w-md w-full p-8 rounded-2xl shadow-xl border border-gray-100"
      >
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center text-primary mb-4">
            <Key size={32} />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Activate Nucera</h1>
          <p className="text-gray-500 text-sm">
            {license?.error || 'Your license is invalid or has expired. Please activate your software to continue.'}
          </p>
        </div>

        <div className="bg-red-50 text-danger p-4 rounded-xl flex gap-3 mb-6 items-start text-sm border border-red-100">
          <ShieldAlert size={20} className="shrink-0" />
          <p>
            Please contact Glamour Studios with your <strong>Hardware ID</strong> below to purchase a license.
          </p>
        </div>

        <div className="space-y-6">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">Hardware ID</label>
            <div className="flex gap-2">
              <input type="text" readOnly value={license?.hardwareId || 'Loading...'} className="flex-1 p-3 bg-gray-50 border border-gray-200 rounded-lg font-mono font-bold text-gray-600 outline-none text-sm" />
              <button onClick={() => { navigator.clipboard.writeText(license?.hardwareId); toast.success('Copied to clipboard') }} className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold rounded-lg transition-colors text-sm">Copy</button>
            </div>
          </div>
          
          <form onSubmit={handleActivate} className="space-y-6">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">License Key</label>
              <input 
                type="text" 
                value={activationKey} 
                onChange={e => setActivationKey(e.target.value)} 
                placeholder="Paste NC2.xxxx... or legacy license key" 
                className="w-full p-3 border border-gray-300 rounded-lg focus:border-primary outline-none font-mono text-sm" 
              />
            </div>
            
            <button 
              type="submit" 
              disabled={isActivating || !license?.hardwareId} 
              className="w-full py-3 bg-primary text-white rounded-lg hover:bg-accent transition-colors font-bold shadow-sm disabled:opacity-50"
            >
              {isActivating ? 'Verifying...' : 'Activate License'}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  )
}
