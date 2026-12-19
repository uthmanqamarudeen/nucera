import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../store/authStore'
import { toast } from 'react-hot-toast'
import logo from '../assets/logo.png'

export default function Login() {
  const [pin, setPin] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()

  const handleLogin = async (e) => {
    e.preventDefault()
    if (pin.length !== 4) {
      toast.error('PIN must be 4 digits')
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
    if (pin.length < 4) {
      setPin(prev => prev + num)
    }
  }

  const handleDelete = () => {
    setPin(prev => prev.slice(0, -1))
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
          <div className="flex justify-center gap-3 mb-6">
            {[0, 1, 2, 3].map((i) => (
              <div 
                key={i} 
                className={`w-10 h-12 rounded-lg flex items-center justify-center text-2xl font-bold transition-all ${
                  pin[i] ? 'bg-primary text-white scale-110' : 'bg-gray-100 text-gray-400'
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
            disabled={isLoading || pin.length !== 4}
            className="w-full bg-accent hover:bg-emerald-600 text-white font-bold py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md active:scale-[0.98]"
          >
            {isLoading ? 'Authenticating...' : 'Login'}
          </button>
        </form>
      </div>
    </div>
  )
}
