import { useState, useEffect } from 'react'
import { Plus, Trash2, Edit, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { motion, AnimatePresence } from 'framer-motion'

export default function SuppliersTab() {
  const [suppliers, setSuppliers] = useState([])
  const [showModal, setShowModal] = useState(false)
  const [formData, setFormData] = useState({ name: '', contact_person: '', phone: '', email: '', address: '' })

  useEffect(() => {
    fetchSuppliers()
  }, [])

  const fetchSuppliers = async () => {
    try {
      const data = await window.api.db.getSuppliers()
      setSuppliers(data)
    } catch (err) {
      toast.error('Failed to load suppliers')
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      await window.api.db.addSupplier(formData)
      toast.success('Supplier added successfully')
      setShowModal(false)
      fetchSuppliers()
    } catch (err) {
      toast.error('Failed to save supplier')
    }
  }

  return (
    <div className="flex flex-col h-full space-y-4">
      <div className="flex justify-end">
        <button onClick={() => { setFormData({name:'', contact_person:'', phone:'', email:'', address:''}); setShowModal(true) }} className="flex items-center gap-2 px-4 py-2 bg-accent text-white rounded-lg hover:bg-emerald-600 font-bold shadow-sm">
          <Plus size={18} /> Add Supplier
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-border flex-1 overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead className="bg-gray-50 border-b border-border sticky top-0">
            <tr>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase">Supplier Name</th>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase">Contact Person</th>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase">Phone</th>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase">Email</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {suppliers.map(s => (
              <tr key={s.id} className="hover:bg-gray-50">
                <td className="p-4 font-bold text-textPrimary">{s.name}</td>
                <td className="p-4 text-textMuted">{s.contact_person}</td>
                <td className="p-4 text-textMuted">{s.phone}</td>
                <td className="p-4 text-textMuted">{s.email}</td>
              </tr>
            ))}
            {suppliers.length === 0 && (
              <tr><td colSpan="4" className="p-8 text-center text-textMuted">No suppliers added yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-card w-full max-w-md rounded-xl shadow-2xl overflow-hidden flex flex-col">
              <div className="p-4 border-b border-border flex justify-between items-center bg-gray-50">
                <h3 className="font-bold text-lg">Add Supplier</h3>
                <button onClick={() => setShowModal(false)} className="text-textMuted hover:text-textPrimary"><X size={20} /></button>
              </div>
              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-semibold mb-1">Company Name *</label>
                  <input required type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Contact Person</label>
                  <input type="text" value={formData.contact_person} onChange={e => setFormData({...formData, contact_person: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Phone</label>
                  <input type="text" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Email</label>
                  <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1">Address</label>
                  <textarea value={formData.address} onChange={e => setFormData({...formData, address: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" rows={2} />
                </div>
                <div className="pt-4 flex justify-end gap-3">
                  <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary">Cancel</button>
                  <button type="submit" className="px-6 py-2 bg-primary text-white rounded hover:bg-blue-900 font-bold">Save Supplier</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}
