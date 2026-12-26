import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../store/authStore'
import { toast } from 'react-hot-toast'
import { ShieldCheck } from 'lucide-react'
import logo from '../assets/logo.png'

export default function Login() {
  const [pin, setPin] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [setupForm, setSetupForm] = useState({ name: '', pin: '', confirmPin: '' })
  const { login, bootstrapAdmin, needsSetup } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (needsSetup) return
    const handleKeyDown = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        setPin(prev => (prev.length < 8 ? prev + e.key : prev))
      } else if (e.key === 'Backspace') {
        setPin(prev => prev.slice(0, -1))
      } else if (e.key === 'Escape') {
        setPin('')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [needsSetup])

  const handleBootstrap = async (e) => {
    e.preventDefault()
    if (setupForm.name.trim().length < 2) {
      toast.error('Please enter an administrator name')
      return
    }
    if (!/^\d{4,8}$/.test(setupForm.pin)) {
      toast.error('PIN must be 4 to 8 digits')
      return
    }
    if (setupForm.pin !== setupForm.confirmPin) {
      toast.error('PIN confirmation does not match')
      return
    }

    setIsLoading(true)
    const result = await bootstrapAdmin({ name: setupForm.name.trim(), pin: setupForm.pin })
    if (result.success) {
      toast.success('Administrator account created')
      navigate('/')
    } else {
      toast.error(result.error || 'Failed to create administrator')
    }
    setIsLoading(false)
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    if (pin.length < 4 || pin.length > 8) {
      toast.error('PIN must be 4 to 8 digits')
      return
    }
    
    setIsLoading(true)
    const result = await login(pin)
    if (result.success) {
      toast.success('Login successful')
      navigate('/')
    } else {
      toast.error(result.error || 'Invalid PIN')
      setPin('')
    }
    setIsLoading(false)
  }

  const handleNumberClick = (num) => {
    if (pin.length < 8) {
      setPin(prev => prev + num)
    }
  }

  const handleDelete = () => {
    setPin(prev => prev.slice(0, -1))
  }

  if (needsSetup) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="bg-card p-6 rounded-2xl shadow-xl w-full max-w-[420px] border border-border">
          <div className="text-center mb-6">
            <div className="w-16 h-16 mx-auto flex items-center justify-center mb-3">
              <img src={logo} alt="Nucera Logo" className="w-full h-full object-contain drop-shadow-md" />
            </div>
            <h1 className="text-xl font-bold text-textPrimary flex items-center justify-center gap-2">
              <ShieldCheck size={20} className="text-primary" />
              Initial Administrator Setup
            </h1>
            <p className="text-textMuted mt-1 text-sm">
              Create your primary administrator credentials to secure Nucera.
            </p>
          </div>

          <form onSubmit={handleBootstrap} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-textPrimary mb-1">Administrator Name *</label>
              <input
                required
                type="text"
                placeholder="e.g. Dr. Amina Yusuf"
                value={setupForm.name}
                onChange={e => setSetupForm({ ...setupForm, name: e.target.value })}
                className="w-full p-2.5 border border-border rounded-lg outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-textPrimary mb-1">PIN (4–8 digits) *</label>
              <input
                required
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="Enter 4–8 digit PIN"
                value={setupForm.pin}
                onChange={e => setSetupForm({ ...setupForm, pin: e.target.value.replace(/\D/g, '') })}
                className="w-full p-2.5 border border-border rounded-lg outline-none focus:border-primary font-mono tracking-widest"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-textPrimary mb-1">Confirm PIN *</label>
              <input
                required
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="Re-enter PIN"
                value={setupForm.confirmPin}
                onChange={e => setSetupForm({ ...setupForm, confirmPin: e.target.value.replace(/\D/g, '') })}
                className="w-full p-2.5 border border-border rounded-lg outline-none focus:border-primary font-mono tracking-widest"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-accent hover:bg-emerald-600 text-white font-bold py-3 rounded-xl disabled:opacity-50 transition-all shadow-md"
            >
              {isLoading ? 'Creating Account...' : 'Create Administrator & Sign In'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="bg-card p-6 rounded-2xl shadow-xl w-full max-w-[380px] border border-border">
        <div className="text-center mb-6">
          <div className="w-16 h-16 mx-auto flex items-center justify-center mb-3">
            <img src={logo} alt="Nucera Logo" className="w-full h-full object-contain drop-shadow-md" />
          </div>
          <h1 className="text-xl font-bold text-textPrimary">Nucera</h1>
          <p className="text-textMuted mt-1 text-sm">Enter your PIN to login</p>
        </div>

        <form onSubmit={handleLogin}>
          <div className="flex justify-center gap-2 mb-6">
            {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
              <div 
                key={i} 
                className={`w-9 h-12 rounded-lg flex items-center justify-center text-2xl font-bold transition-all ${
                  pin[i] ? 'bg-primary text-white scale-105' : 'bg-gray-100 text-gray-400'
                }`}
              >
                {pin[i] ? '•' : ''}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 mb-6 max-w-[220px] mx-auto">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => handleNumberClick(num.toString())}
                className="w-full aspect-square rounded-xl bg-gray-50 text-xl font-bold text-textPrimary hover:bg-gray-200 active:scale-95 transition-all"
              >
                {num}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPin('')}
              className="w-full aspect-square rounded-xl bg-red-50 text-danger font-bold hover:bg-red-100 active:scale-95 transition-all"
            >
              C
            </button>
            <button
              type="button"
              onClick={() => handleNumberClick('0')}
              className="w-full aspect-square rounded-xl bg-gray-50 text-xl font-bold text-textPrimary hover:bg-gray-200 active:scale-95 transition-all"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="w-full aspect-square rounded-xl bg-gray-50 text-xl font-bold text-textPrimary hover:bg-gray-200 active:scale-95 transition-all flex items-center justify-center"
            >
              ⌫
            </button>
          </div>

          <button
            type="submit"
            disabled={isLoading || pin.length < 4}
            className="w-full bg-accent hover:bg-emerald-600 text-white font-bold py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md active:scale-[0.98]"
          >
            {isLoading ? 'Authenticating...' : 'Login'}
          </button>
        </form>
      </div>
    </div>
  )
}
