import { useState, useEffect } from 'react'
import { Building2, Plus, CreditCard } from 'lucide-react'
import { formatCurrency, formatDate } from '../utils/formatters'
import AnimatedPage from '../components/shared/AnimatedPage'
import { motion, AnimatePresence } from 'framer-motion'
import toast from 'react-hot-toast'

export default function HMO() {
  const [activeTab, setActiveTab] = useState('providers')
  const [providers, setProviders] = useState([])
  const [reconciliations, setReconciliations] = useState([])
  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [formData, setFormData] = useState({ name: '', code: '', contact_person: '', phone: '', email: '', payment_terms: '30 Days' })

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const p = await window.api.db.getHMOProviders(true)
      const r = await window.api.db.getHMOPayments()
      setProviders(p || [])
      setReconciliations(r || [])
    } catch (err) {
      console.error('Failed to load HMO data', err)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      if (editingId) {
        await window.api.db.updateHMOProvider(editingId, formData)
        toast.success('HMO Provider updated successfully')
      } else {
        await window.api.db.addHMOProvider(formData)
        toast.success('HMO Provider added successfully')
      }
      setShowModal(false)
      loadData()
    } catch (err) {
      toast.error(editingId ? 'Failed to update provider' : 'Failed to add provider')
      console.error(err)
    }
  }

  const openAddModal = () => {
    setEditingId(null)
    setFormData({ name: '', code: '', contact_person: '', phone: '', email: '', payment_terms: '30 Days' })
    setShowModal(true)
  }

  const openEditModal = (provider) => {
    setEditingId(provider.id)
    setFormData({ ...provider })
    setShowModal(true)
  }

  const handleRecordPayment = async (id) => {
    try {
      await window.api.db.recordHMOPayment(id)
      toast.success('Payment recorded successfully')
      loadData()
    } catch (err) {
      toast.error('Failed to record payment')
    }
  }

  return (
    <AnimatedPage className="space-y-6 h-full flex flex-col">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-textPrimary flex items-center gap-2">
          <Building2 className="text-primary" size={28} />
          HMO Management
        </h2>
        {activeTab === 'providers' && (
          <button onClick={openAddModal} className="flex items-center gap-2 px-4 py-2 bg-accent text-white rounded-lg hover:bg-emerald-600 transition-colors font-bold shadow-sm">
            <Plus size={18} />
            Add Provider
          </button>
        )}
      </div>

      <div className="flex gap-4 border-b border-border">
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'providers' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('providers')}
        >
          HMO Providers
        </button>
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'reconciliation' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('reconciliation')}
        >
          Payment Reconciliation
        </button>
      </div>

      <div className="bg-card rounded-xl shadow-sm border border-border flex-1 flex flex-col overflow-hidden">
        {activeTab === 'providers' && (
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50 sticky top-0 border-b border-border">
                <tr>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Provider Name</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Contact Person</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Payment Terms</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Status</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {providers.map(p => (
                  <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                    <td className="p-4">
                      <p className="font-bold text-textPrimary">{p.name}</p>
                      <p className="text-xs text-textMuted">Code: {p.code}</p>
                    </td>
                    <td className="p-4">
                      <p className="font-medium text-textPrimary">{p.contact_person}</p>
                      <p className="text-xs text-textMuted">{p.phone}</p>
                    </td>
                    <td className="p-4 font-medium text-textMuted">{p.payment_terms}</td>
                    <td className="p-4">
                      <span className={`px-2 py-1 rounded-md text-xs font-bold ${p.is_active ? 'bg-green-100 text-success' : 'bg-red-100 text-danger'}`}>
                        {p.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <button onClick={() => openEditModal(p)} className="text-sm text-primary font-bold hover:underline">Edit</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'reconciliation' && (
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50 sticky top-0 border-b border-border">
                <tr>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Provider</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Period</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Amount</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Status</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reconciliations.map(r => (
                  <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                    <td className="p-4 font-bold text-textPrimary">{r.provider}</td>
                    <td className="p-4 font-medium text-textMuted">{formatDate(r.period_start)}</td>
                    <td className="p-4 font-bold text-textPrimary">{formatCurrency(r.amount)}</td>
                    <td className="p-4">
                      {r.status === 'pending' ? (
                        <span className="px-2 py-1 bg-yellow-100 text-warning rounded-md text-xs font-bold">
                          Pending
                        </span>
                      ) : (
                        <div>
                          <span className="px-2 py-1 bg-green-100 text-success rounded-md text-xs font-bold block w-max mb-1">
                            Received
                          </span>
                          <span className="text-xs text-textMuted">{formatDate(r.received_date)}</span>
                        </div>
                      )}
                    </td>
                    <td className="p-4 text-right">
                      {r.status === 'pending' && (
                        <button 
                          onClick={() => handleRecordPayment(r.id)}
                          className="flex items-center justify-end gap-1 text-sm text-accent font-bold hover:underline ml-auto"
                        >
                          <CreditCard size={16} /> Record Payment
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ type: 'spring', duration: 0.3 }}
              className="bg-card w-full max-w-lg rounded-xl shadow-2xl overflow-hidden flex flex-col"
            >
              <div className="p-4 border-b border-border flex justify-between items-center bg-gray-50">
                <h3 className="font-bold text-lg">{editingId ? 'Edit' : 'Add'} HMO Provider</h3>
                <button onClick={() => setShowModal(false)} className="text-textMuted hover:text-textPrimary">&times;</button>
              </div>
              <div className="p-6">
                <form id="hmoForm" onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-semibold mb-1">Provider Name *</label>
                    <input required type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Code</label>
                    <input type="text" value={formData.code} onChange={e => setFormData({...formData, code: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary" />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold mb-1">Contact Person</label>
                      <input type="text" value={formData.contact_person} onChange={e => setFormData({...formData, contact_person: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary" />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold mb-1">Phone</label>
                      <input type="text" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold mb-1">Email</label>
                      <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary" />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold mb-1">Payment Terms</label>
                      <select value={formData.payment_terms} onChange={e => setFormData({...formData, payment_terms: e.target.value})} className="w-full p-2 border border-border rounded outline-none focus:border-primary bg-white">
                        <option value="15 Days">15 Days</option>
                        <option value="30 Days">30 Days</option>
                        <option value="45 Days">45 Days</option>
                        <option value="60 Days">60 Days</option>
                        <option value="90 Days">90 Days</option>
                      </select>
                    </div>
                  </div>
                  {editingId && (
                    <div className="flex items-center gap-2 mt-4 pt-4 border-t border-border">
                      <input 
                        type="checkbox" 
                        id="isActiveToggle" 
                        checked={formData.is_active === 1} 
                        onChange={e => setFormData({...formData, is_active: e.target.checked ? 1 : 0})} 
                        className="w-4 h-4 text-primary rounded focus:ring-primary accent-primary"
                      />
                      <label htmlFor="isActiveToggle" className="text-sm font-semibold cursor-pointer">
                        Provider is Active
                      </label>
                    </div>
                  )}
                </form>
              </div>
              <div className="p-4 border-t border-border bg-gray-50 flex justify-end gap-3">
                <button onClick={() => setShowModal(false)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary transition-colors">Cancel</button>
                <button type="submit" form="hmoForm" className="px-6 py-2 bg-primary text-white rounded hover:bg-accent font-bold shadow-sm transition-colors">Save Provider</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AnimatedPage>
  )
}
