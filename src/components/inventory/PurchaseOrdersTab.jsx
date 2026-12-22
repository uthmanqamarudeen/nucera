import { useState, useEffect } from 'react'
import { Plus, CheckCircle, Package } from 'lucide-react'
import toast from 'react-hot-toast'
import { formatCurrency, formatDate } from '../../utils/formatters'
import { motion, AnimatePresence } from 'framer-motion'
import CsvPoMapperModal from './CsvPoMapperModal'
import ConfirmModal from '../shared/ConfirmModal'

export default function PurchaseOrdersTab() {
  const [pos, setPos] = useState([])
  const [showModal, setShowModal] = useState(false)
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: '', message: '', onConfirm: null })
  
  const [suppliers, setSuppliers] = useState([])
  const [products, setProducts] = useState([])
  
  const [formData, setFormData] = useState({ supplier_id: '', items: [] })
  const [selectedProduct, setSelectedProduct] = useState('')
  const [poQty, setPoQty] = useState('')
  const [poCost, setPoCost] = useState('')
  
  const [mapperFile, setMapperFile] = useState(null)
  const [showMapper, setShowMapper] = useState(false)

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      const posData = await window.api.db.getPurchaseOrders()
      setPos(posData)
      const supData = await window.api.db.getSuppliers()
      setSuppliers(supData)
      const prodData = await window.api.db.getProducts()
      setProducts(prodData)
    } catch (err) {
      toast.error('Failed to load PO data')
    }
  }

  const handleAddItem = () => {
    if (!selectedProduct || !poQty || !poCost) return
    const p = products.find(prod => prod.id === parseInt(selectedProduct))
    if (!p) return
    
    const newItem = {
      product_id: p.id,
      name: p.name,
      quantity: parseInt(poQty),
      expected_cost: parseFloat(poCost)
    }
    
    setFormData({ ...formData, items: [...formData.items, newItem] })
    setSelectedProduct('')
    setPoQty('')
    setPoCost('')
  }

  const handleRemoveItem = (index) => {
    const newItems = [...formData.items]
    newItems.splice(index, 1)
    setFormData({ ...formData, items: newItems })
  }

  const handleFileUpload = (e) => {
    const file = e.target.files[0]
    if (!file) return
    setMapperFile(file)
    setShowMapper(true)
    e.target.value = null
  }

  const handleMapperComplete = async ({ items, newProducts }) => {
    setShowMapper(false)
    setMapperFile(null)
    
    // Create new products first if any
    if (newProducts && newProducts.length > 0) {
      const toastId = toast.loading('Creating new master products...')
      try {
        const res = await window.api.db.bulkImportProducts(newProducts)
        if (!res.success) {
          toast.error('Failed to create new products: ' + res.error, { id: toastId })
          return
        }
        toast.success(`Created ${res.count} new products`, { id: toastId })
        // Refresh products list so they have real IDs
        const updatedProducts = await window.api.db.getProducts()
        setProducts(updatedProducts)
        
        // Map the real IDs back into the items list
        items = items.map(item => {
          if (item.is_new) {
            const newlyCreated = updatedProducts.find(p => p.name === item.name)
            if (newlyCreated) return { ...item, product_id: newlyCreated.id }
          }
          return item
        })
      } catch (e) {
        toast.error('Network error creating products', { id: toastId })
        return
      }
    }
    
    // Add to PO
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, ...items.filter(i => i.product_id)]
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (formData.items.length === 0) return toast.error('Add at least one item')
    if (!formData.supplier_id) return toast.error('Select a supplier')
    
    const total_amount = formData.items.reduce((sum, item) => sum + (item.quantity * item.expected_cost), 0)
    
    try {
      const res = await window.api.db.createPurchaseOrder({
        supplier_id: parseInt(formData.supplier_id),
        total_amount,
        items: formData.items
      })
      if (res.success) {
        toast.success('PO Created successfully')
        setShowModal(false)
        fetchData()
      } else {
        toast.error('Failed to create PO: ' + res.error)
      }
    } catch (err) {
      toast.error('Network error creating PO')
    }
  }

  const handleReceive = (po) => {
    setConfirmModal({
      isOpen: true,
      title: 'Receive Purchase Order',
      message: `Receive PO ${po.po_number}? This will automatically add the ordered quantities into your active stock.`,
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }))
        try {
          const res = await window.api.db.receivePurchaseOrder(po.id)
          if (res.success) {
            toast.success('PO Received successfully! Stock updated.')
            fetchData()
          } else {
            toast.error('Failed to receive PO: ' + res.error)
          }
        } catch (err) {
          toast.error('Network error receiving PO')
        }
      }
    })
  }

  return (
    <div className="flex flex-col h-full space-y-4">
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
        confirmText="Receive Stock"
        isDestructive={false}
      />
      <div className="flex justify-end">
        <button onClick={() => { setFormData({supplier_id:'', items:[]}); setShowModal(true) }} className="flex items-center gap-2 px-4 py-2 bg-accent text-white rounded-lg hover:bg-emerald-600 font-bold shadow-sm">
          <Plus size={18} /> New Purchase Order
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-border flex-1 overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead className="bg-gray-50 border-b border-border sticky top-0">
            <tr>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase">PO Number</th>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase">Supplier</th>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase">Date</th>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase">Total Amount</th>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase">Status</th>
              <th className="p-4 text-sm font-semibold text-textMuted uppercase text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pos.map(po => (
              <tr key={po.id} className="hover:bg-gray-50">
                <td className="p-4 font-bold text-textPrimary">{po.po_number}</td>
                <td className="p-4 text-textMuted font-medium">{po.supplier_name || 'Unknown'}</td>
                <td className="p-4 text-textMuted">{formatDate(po.created_at)}</td>
                <td className="p-4 font-bold text-primary">{formatCurrency(po.total_amount)}</td>
                <td className="p-4">
                  <span className={`px-2 py-1 rounded-md text-xs font-bold ${po.status === 'received' ? 'bg-green-100 text-success' : 'bg-orange-100 text-orange-600'}`}>
                    {po.status.toUpperCase()}
                  </span>
                </td>
                <td className="p-4 text-right">
                  {po.status === 'pending' && (
                    <button onClick={() => handleReceive(po)} className="px-3 py-1 bg-primary text-white text-xs font-bold rounded-md hover:bg-accent transition-colors flex items-center gap-1 ml-auto">
                      <CheckCircle size={14} /> Receive
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {pos.length === 0 && (
              <tr><td colSpan="6" className="p-8 text-center text-textMuted">No purchase orders found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      
      {/* Basic PO Modal */}
      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-card w-full max-w-2xl rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
              <div className="p-4 border-b border-border flex justify-between items-center bg-gray-50">
                <h3 className="font-bold text-lg">Create Purchase Order</h3>
                <button onClick={() => setShowModal(false)} className="text-textMuted hover:text-textPrimary">✕</button>
              </div>
              <div className="p-6 overflow-y-auto flex-1 space-y-6">
                <div>
                  <label className="block text-sm font-semibold mb-1">Select Supplier *</label>
                  <select value={formData.supplier_id} onChange={e => setFormData({...formData, supplier_id: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none">
                    <option value="">-- Choose Supplier --</option>
                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                
                <div className="border border-border rounded-lg p-4 bg-gray-50">
                  <div className="flex justify-between items-center mb-3">
                    <h4 className="font-bold flex items-center gap-2"><Package size={18} /> Add Items</h4>
                    <label className="cursor-pointer px-3 py-1.5 bg-blue-100 text-blue-700 hover:bg-blue-200 font-semibold text-sm rounded-md transition-colors flex items-center gap-2">
                      <span>Upload Invoice (CSV)</span>
                      <input type="file" accept=".csv" className="hidden" onChange={handleFileUpload} />
                    </label>
                  </div>
                  <div className="flex gap-2 mb-4">
                    <select value={selectedProduct} onChange={e => setSelectedProduct(e.target.value)} className="flex-1 p-2 border border-border rounded focus:border-primary outline-none text-sm">
                      <option value="">Select Product...</option>
                      {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                    <input type="number" placeholder="Qty" value={poQty} onChange={e => setPoQty(e.target.value)} className="w-20 p-2 border border-border rounded text-sm outline-none" />
                    <input type="number" placeholder="Cost" value={poCost} onChange={e => setPoCost(e.target.value)} className="w-24 p-2 border border-border rounded text-sm outline-none" />
                    <button type="button" onClick={handleAddItem} className="px-4 bg-accent text-white rounded font-bold hover:bg-emerald-600 text-sm">Add</button>
                  </div>
                  
                  {formData.items.length > 0 && (
                    <table className="w-full text-left text-sm bg-white rounded border border-gray-200">
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="p-2">Product</th>
                          <th className="p-2">Qty</th>
                          <th className="p-2">Cost</th>
                          <th className="p-2">Total</th>
                          <th className="p-2"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {formData.items.map((item, idx) => (
                          <tr key={idx}>
                            <td className="p-2">{item.name}</td>
                            <td className="p-2">{item.quantity}</td>
                            <td className="p-2">{formatCurrency(item.expected_cost)}</td>
                            <td className="p-2 font-bold">{formatCurrency(item.quantity * item.expected_cost)}</td>
                            <td className="p-2 text-right">
                              <button type="button" onClick={() => handleRemoveItem(idx)} className="text-danger hover:underline">Remove</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
              <div className="p-4 border-t border-border bg-gray-50 flex justify-between items-center">
                <div className="font-bold text-lg">
                  Total: <span className="text-primary">{formatCurrency(formData.items.reduce((s,i) => s + (i.quantity * i.expected_cost), 0))}</span>
                </div>
                <div className="flex gap-3">
                  <button onClick={() => setShowModal(false)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary">Cancel</button>
                  <button onClick={handleSubmit} className="px-6 py-2 bg-primary text-white rounded hover:bg-accent font-bold">Generate PO</button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      
      <CsvPoMapperModal 
        isOpen={showMapper}
        file={mapperFile}
        products={products}
        onClose={() => { setShowMapper(false); setMapperFile(null) }}
        onComplete={handleMapperComplete}
      />
    </div>
  )
}
