import { useState, useEffect } from 'react'
import { Save, UserPlus, Key, X } from 'lucide-react'
import AnimatedPage from '../components/shared/AnimatedPage'
import ConfirmModal from '../components/shared/ConfirmModal'
import { motion, AnimatePresence } from 'framer-motion'
import toast from 'react-hot-toast'
import { useAuth } from '../store/authStore'
import { setCurrencySymbol } from '../utils/formatters'

export default function Settings() {
  const { license, checkLicense } = useAuth()
  const [activeTab, setActiveTab] = useState('pharmacy')
  const [users, setUsers] = useState([])
  const [showUserModal, setShowUserModal] = useState(false)
  const [showPinModal, setShowPinModal] = useState(false)
  const [selectedUser, setSelectedUser] = useState(null)
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: '', message: '', onConfirm: null })
  
  const [settingsForm, setSettingsForm] = useState({
    pharmacy_name: '',
    pharmacy_address: '',
    pharmacy_phone: '',
    pcn_number: '',
    currency_symbol: '',
    receipt_footer: '',
    default_printer: ''
  })
  const [systemPrinters, setSystemPrinters] = useState([])
  const [isSavingSettings, setIsSavingSettings] = useState(false)
  
  const [userForm, setUserForm] = useState({ name: '', role: 'cashier', pin: '' })
  const [pinForm, setPinForm] = useState({ pin: '' })

  useEffect(() => {
    if (activeTab === 'users') {
      loadUsers()
    } else if (activeTab === 'pharmacy') {
      loadSettings()
      loadPrinters()
    }
  }, [activeTab])

  const loadSettings = async () => {
    try {
      const data = await window.api.db.getSettings()
      setSettingsForm(prev => ({ ...prev, ...data }))
    } catch (err) {
      toast.error('Failed to load settings')
    }
  }

  const loadPrinters = async () => {
    try {
      if (window.api && window.api.print && window.api.print.getPrinters) {
        const printers = await window.api.print.getPrinters()
        setSystemPrinters(printers.map(p => p.name))
      }
    } catch (err) {
      console.error('Failed to load printers', err)
    }
  }

  const handleSaveSettings = async () => {
    setIsSavingSettings(true)
    try {
      const res = await window.api.db.updateSettings(settingsForm)
      if (res.success) {
        if (settingsForm.currency_symbol) {
          setCurrencySymbol(settingsForm.currency_symbol)
        }
        window.dispatchEvent(new CustomEvent('settings-updated', { detail: settingsForm }))
        toast.success('Settings saved successfully!')
      } else {
        toast.error('Failed to save settings: ' + res.error)
      }
    } catch (err) {
      toast.error('Network error. Failed to save.')
    } finally {
      setIsSavingSettings(false)
    }
  }

  const loadUsers = async () => {
    try {
      const data = await window.api.db.getUsers()
      setUsers(data)
    } catch (err) {
      toast.error('Failed to load users')
    }
  }

  const handleAddUser = async (e) => {
    e.preventDefault()
    if (userForm.pin.length < 4) return toast.error('PIN must be at least 4 digits')
    try {
      await window.api.db.addUser(userForm)
      toast.success('User added successfully')
      setShowUserModal(false)
      setUserForm({ name: '', role: 'cashier', pin: '' })
      loadUsers()
    } catch (err) {
      toast.error('Failed to add user')
    }
  }

  const handleResetPin = async (e) => {
    e.preventDefault()
    if (pinForm.pin.length < 4) return toast.error('PIN must be at least 4 digits')
    try {
      await window.api.db.resetPin(selectedUser.id, pinForm.pin)
      toast.success('PIN reset successfully')
      setShowPinModal(false)
      setPinForm({ pin: '' })
    } catch (err) {
      toast.error('Failed to reset PIN')
    }
  }

  const toggleUserStatus = async (user) => {
    try {
      await window.api.db.toggleUserStatus(user.id, user.is_active === 1 ? 0 : 1)
      toast.success(`User ${user.is_active === 1 ? 'deactivated' : 'activated'}`)
      loadUsers()
    } catch (err) {
      toast.error('Failed to update status')
    }
  }

  const [activationKey, setActivationKey] = useState('')
  const [isActivating, setIsActivating] = useState(false)

  const handleActivate = async () => {
    const trimmedKey = activationKey.trim()
    if (!trimmedKey || trimmedKey.length < 16) return toast.error('Invalid key length')
    setIsActivating(true)
    try {
      const res = await window.api.license.activate(trimmedKey)
      if (res.success) {
        toast.success('License Activated successfully!')
        setActivationKey('')
        await checkLicense()
      } else {
        toast.error(res.error || 'Failed to activate license')
      }
    } catch(err) {
      toast.error('Network error. Failed to activate.')
    } finally {
      setIsActivating(false)
    }
  }

  const [isBackingUp, setIsBackingUp] = useState(false)
  const [isRestoring, setIsRestoring] = useState(false)

  const handleBackup = async () => {
    setIsBackingUp(true)
    try {
      const res = await window.api.db.backup()
      if (res.canceled) return
      if (res.success) {
        toast.success(`Database backed up successfully to: ${res.filePath}`)
      } else {
        toast.error('Backup failed: ' + res.error)
      }
    } catch (err) {
      toast.error('Failed to create backup')
    } finally {
      setIsBackingUp(false)
    }
  }

  const handleRestore = () => {
    setConfirmModal({
      isOpen: true,
      title: 'Restore Database Backup',
      message: 'WARNING: Restoring a backup will OVERWRITE your current database. The app will restart automatically. Proceed?',
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }))
        setIsRestoring(true)
        try {
          const res = await window.api.db.restore()
          if (res.canceled) {
            setIsRestoring(false)
            return
          }
          if (res.success) {
            // App will restart
          } else {
            toast.error('Restore failed: ' + res.error)
            setIsRestoring(false)
          }
        } catch (err) {
          toast.error('Failed to restore database')
          setIsRestoring(false)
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
        confirmText="Restore Backup"
      />
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-textPrimary">System Settings</h2>
        {activeTab === 'pharmacy' && (
          <button 
            disabled={isSavingSettings}
            onClick={handleSaveSettings}
            className="flex items-center gap-2 px-6 py-2 bg-primary text-white rounded-lg hover:bg-accent transition-colors font-bold shadow-sm disabled:opacity-50"
          >
            <Save size={18} />
            {isSavingSettings ? 'Saving...' : 'Save Changes'}
          </button>
        )}
      </div>

      <div className="flex gap-4 border-b border-border">
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'pharmacy' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('pharmacy')}
        >
          Pharmacy Profile
        </button>
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'users' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('users')}
        >
          User Management
        </button>
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'license' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('license')}
        >
          License Information
        </button>
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'data' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('data')}
        >
          Data Management
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'pharmacy' && (
          <div className="bg-card rounded-xl shadow-sm border border-border p-6 max-w-2xl">
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-textPrimary mb-1">Pharmacy Name</label>
                <input type="text" value={settingsForm.pharmacy_name || ''} onChange={e => setSettingsForm({...settingsForm, pharmacy_name: e.target.value})} placeholder="My Pharmacy" className="w-full p-2 border border-gray-300 rounded-lg focus:border-primary outline-none" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-textPrimary mb-1">Address</label>
                <textarea rows={2} value={settingsForm.pharmacy_address || ''} onChange={e => setSettingsForm({...settingsForm, pharmacy_address: e.target.value})} placeholder="123 Health Ave" className="w-full p-2 border border-gray-300 rounded-lg focus:border-primary outline-none" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-textPrimary mb-1">Phone Number</label>
                  <input type="text" value={settingsForm.pharmacy_phone || ''} onChange={e => setSettingsForm({...settingsForm, pharmacy_phone: e.target.value})} placeholder="08012345678" className="w-full p-2 border border-gray-300 rounded-lg focus:border-primary outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-textPrimary mb-1">PCN Number</label>
                  <input type="text" value={settingsForm.pcn_number || ''} onChange={e => setSettingsForm({...settingsForm, pcn_number: e.target.value})} placeholder="PCN-123456" className="w-full p-2 border border-gray-300 rounded-lg focus:border-primary outline-none" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-textPrimary mb-1">Receipt Footer Message</label>
                  <input type="text" value={settingsForm.receipt_footer || ''} onChange={e => setSettingsForm({...settingsForm, receipt_footer: e.target.value})} placeholder="Thank you for your patronage!" className="w-full p-2 border border-gray-300 rounded-lg focus:border-primary outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-textPrimary mb-1">Currency Symbol</label>
                  <input type="text" value={settingsForm.currency_symbol || ''} onChange={e => setSettingsForm({...settingsForm, currency_symbol: e.target.value})} placeholder="₦" className="w-full p-2 border border-gray-300 rounded-lg focus:border-primary outline-none" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-textPrimary mb-1">Default Receipt Printer</label>
                <select value={settingsForm.default_printer || ''} onChange={e => setSettingsForm({...settingsForm, default_printer: e.target.value})} className="w-full p-2 border border-gray-300 rounded-lg focus:border-primary outline-none">
                  <option value="">Default System Printer</option>
                  {systemPrinters.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'users' && (
          <div className="bg-card rounded-xl shadow-sm border border-border overflow-hidden">
            <div className="p-4 border-b border-border bg-gray-50 flex justify-end">
              <button onClick={() => setShowUserModal(true)} className="flex items-center gap-2 px-4 py-2 bg-accent text-white rounded-lg hover:bg-emerald-600 transition-colors font-bold shadow-sm text-sm">
                <UserPlus size={16} />
                Add User
              </button>
            </div>
            <table className="w-full text-left border-collapse">
              <thead className="bg-white sticky top-0 border-b border-border">
                <tr>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Name</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Role</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Status</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map(u => (
                  <tr key={u.id} className="hover:bg-gray-50 transition-colors">
                    <td className="p-4 font-bold text-textPrimary">{u.name}</td>
                    <td className="p-4 capitalize text-textMuted font-medium">{u.role}</td>
                    <td className="p-4">
                      <span className={`px-2 py-1 rounded-md text-xs font-bold ${u.is_active === 1 ? 'bg-green-100 text-success' : 'bg-red-100 text-danger'}`}>
                        {u.is_active === 1 ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-3 items-center">
                        <button 
                          onClick={() => { setSelectedUser(u); setShowPinModal(true); }}
                          className="text-sm text-primary font-bold hover:underline"
                        >
                          Reset PIN
                        </button>
                        <button 
                          onClick={() => toggleUserStatus(u)}
                          className={`text-sm font-bold hover:underline ${u.is_active === 1 ? 'text-danger' : 'text-success'}`}
                        >
                          {u.is_active === 1 ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'license' && (
          <div className="bg-card rounded-xl shadow-sm border border-border p-6 max-w-2xl">
            <div className="flex items-center gap-4 mb-6 pb-6 border-b border-border">
              <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center text-primary">
                <Key size={32} />
              </div>
              <div>
                <h3 className="text-xl font-bold text-textPrimary">{license?.valid ? 'License Valid' : 'License Invalid / Expired'}</h3>
                <p className={`${license?.valid ? 'text-success' : 'text-danger'} font-medium`}>
                  {license?.valid
                    ? `Expires in ${license.daysRemaining} days${license.expiryDate ? ` (${license.expiryDate})` : ''}${license.plan ? ` · ${license.plan.toUpperCase()}` : ''}`
                    : (license?.error || 'Your license has expired. Please renew to continue using Nucera.')}
                </p>
              </div>
            </div>

            <div className="space-y-6">
              <div>
                <label className="block text-sm font-semibold text-textPrimary mb-1">Hardware ID</label>
                <div className="flex gap-2">
                  <input type="text" readOnly value={license?.hardwareId || 'Loading...'} className="flex-1 p-3 bg-gray-50 border border-gray-300 rounded-lg font-mono font-bold text-gray-700 outline-none" />
                  <button onClick={() => { navigator.clipboard.writeText(license?.hardwareId); toast.success('Copied to clipboard') }} className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold rounded-lg transition-colors">Copy</button>
                </div>
                <p className="text-xs text-textMuted mt-1">Provide this ID to Glamour Studios to renew your license.</p>
              </div>
              
              <div>
                <label className="block text-sm font-semibold text-textPrimary mb-1">Enter New License Key</label>
                <input type="text" value={activationKey} onChange={e => setActivationKey(e.target.value)} placeholder="Paste NC2.xxxx... or legacy license key" className="w-full p-3 border border-gray-300 rounded-lg focus:border-primary outline-none font-mono text-sm" />
              </div>
              
              <button disabled={isActivating} onClick={handleActivate} className="w-full py-3 bg-accent text-white rounded-lg hover:bg-emerald-600 transition-colors font-bold shadow-sm disabled:opacity-50">
                {isActivating ? 'Activating...' : 'Activate License'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'data' && (
          <div className="bg-card rounded-xl shadow-sm border border-border p-6 max-w-2xl">
            <div className="flex items-center gap-4 mb-6 pb-6 border-b border-border">
              <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center text-primary">
                <Save size={32} />
              </div>
              <div>
                <h3 className="text-xl font-bold text-textPrimary">Database Management</h3>
                <p className="text-textMuted font-medium text-sm">
                  Securely backup and restore your offline database.
                </p>
              </div>
            </div>

            <div className="space-y-6">
              <div className="p-4 border border-border rounded-lg bg-gray-50 flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-textPrimary">Create Backup</h4>
                  <p className="text-xs text-textMuted mt-1 max-w-sm">Save a secure copy of your entire database (products, sales, settings) to a safe location like a USB drive.</p>
                </div>
                <button 
                  onClick={handleBackup} 
                  disabled={isBackingUp}
                  className="px-4 py-2 bg-primary text-white font-bold rounded-lg hover:bg-accent disabled:opacity-50 transition-colors"
                >
                  {isBackingUp ? 'Saving...' : 'Backup Database'}
                </button>
              </div>

              <div className="p-4 border border-red-200 rounded-lg bg-red-50 flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-danger">Restore Database</h4>
                  <p className="text-xs text-textMuted mt-1 max-w-sm">Replace your current database with a backup file. <strong className="text-danger">WARNING: This will overwrite all current data.</strong></p>
                </div>
                <button 
                  onClick={handleRestore}
                  disabled={isRestoring}
                  className="px-4 py-2 bg-danger text-white font-bold rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
                >
                  {isRestoring ? 'Restoring...' : 'Restore Backup'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <AnimatePresence>
        {showUserModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-card w-full max-w-sm rounded-xl shadow-2xl overflow-hidden flex flex-col"
            >
              <div className="p-4 border-b border-border flex justify-between items-center bg-gray-50">
                <h3 className="font-bold text-lg">Add New User</h3>
                <button onClick={() => setShowUserModal(false)} className="text-textMuted hover:text-textPrimary"><X size={20} /></button>
              </div>
              <form onSubmit={handleAddUser} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-semibold mb-1">Full Name</label>
                  <input required type="text" value={userForm.name} onChange={e => setUserForm({...userForm, name: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary" />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Role</label>
                  <select value={userForm.role} onChange={e => setUserForm({...userForm, role: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary">
                    <option value="cashier">Cashier</option>
                    <option value="admin">Administrator</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Login PIN (Min 4 digits)</label>
                  <input required type="password" maxLength={8} value={userForm.pin} onChange={e => setUserForm({...userForm, pin: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary tracking-widest font-mono" />
                </div>
                <div className="pt-4 flex justify-end gap-3">
                  <button type="button" onClick={() => setShowUserModal(false)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary">Cancel</button>
                  <button type="submit" className="px-6 py-2 bg-primary text-white rounded hover:bg-accent font-bold">Save User</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {showPinModal && selectedUser && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-card w-full max-w-sm rounded-xl shadow-2xl overflow-hidden flex flex-col"
            >
              <div className="p-4 border-b border-border flex justify-between items-center bg-gray-50">
                <h3 className="font-bold text-lg">Reset PIN</h3>
                <button onClick={() => setShowPinModal(false)} className="text-textMuted hover:text-textPrimary"><X size={20} /></button>
              </div>
              <form onSubmit={handleResetPin} className="p-6 space-y-4">
                <p className="text-sm text-textMuted mb-4">Set a new login PIN for <strong className="text-textPrimary">{selectedUser.name}</strong>.</p>
                <div>
                  <label className="block text-sm font-semibold mb-1">New PIN (Min 4 digits)</label>
                  <input required type="password" maxLength={8} value={pinForm.pin} onChange={e => setPinForm({pin: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary tracking-widest font-mono" />
                </div>
                <div className="pt-4 flex justify-end gap-3">
                  <button type="button" onClick={() => setShowPinModal(false)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary">Cancel</button>
                  <button type="submit" className="px-6 py-2 bg-danger text-white rounded hover:bg-red-700 font-bold">Reset PIN</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AnimatedPage>
  )
}
