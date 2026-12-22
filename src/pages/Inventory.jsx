import { useState, useEffect, useRef } from 'react'
import { Plus, Search, Download, Edit, Trash2, X, Upload } from 'lucide-react'
import { formatCurrency, formatDate, getCurrencySymbol } from '../utils/formatters'
import { motion, AnimatePresence } from 'framer-motion'
import toast from 'react-hot-toast'
import jsPDF from 'jspdf'
import 'jspdf-autotable'
import AnimatedPage from '../components/shared/AnimatedPage'
import SuppliersTab from '../components/inventory/SuppliersTab'
import PurchaseOrdersTab from '../components/inventory/PurchaseOrdersTab'
import CsvMapperModal from '../components/inventory/CsvMapperModal'
import ConfirmModal from '../components/shared/ConfirmModal'

export default function Inventory() {
  const [activeTab, setActiveTab] = useState('products')
  const [products, setProducts] = useState([])
  const [searchTerm, setSearchTerm] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: '', message: '', onConfirm: null })
  const [editingId, setEditingId] = useState(null)
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 50
  
  const [formData, setFormData] = useState({
    name: '', generic_name: '', category: 'Analgesics', barcode: '',
    cost_price: '', selling_price: '', quantity: '', reorder_level: '10', expiry_date: ''
  })
  
  const [mapperFile, setMapperFile] = useState(null)
  const [showMapper, setShowMapper] = useState(false)
  
  const fileInputRef = useRef(null)

  useEffect(() => {
    fetchProducts()
  }, [])

  const fetchProducts = async () => {
    try {
      const data = await window.api.db.getProducts()
      setProducts(data)
    } catch (err) {
      toast.error('Failed to load products')
    }
  }

  const handleDelete = (id, name) => {
    setConfirmModal({
      isOpen: true,
      title: 'Delete Product',
      message: `Are you sure you want to delete ${name}?`,
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }))
        try {
          await window.api.db.deleteProduct(id)
          toast.success('Product archived successfully')
          fetchProducts()
        } catch (err) {
          toast.error('Failed to delete product')
        }
      }
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      if (editingId) {
        await window.api.db.updateProduct(editingId, formData)
        toast.success('Product updated successfully')
      } else {
        await window.api.db.addProduct(formData)
        toast.success('Product added successfully')
      }
      setShowModal(false)
      fetchProducts()
    } catch (err) {
      toast.error('Failed to save product. Ensure barcode is unique.')
    }
  }

  const openAddModal = () => {
    setEditingId(null)
    setFormData({
      name: '', generic_name: '', category: 'Analgesics', barcode: '',
      cost_price: '', selling_price: '', quantity: '', reorder_level: '10', expiry_date: ''
    })
    setShowModal(true)
  }

  const openEditModal = (product) => {
    setEditingId(product.id)
    setFormData({ ...product })
    setShowModal(true)
  }

  const filteredProducts = products.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    (p.barcode && p.barcode.includes(searchTerm)) ||
    (p.generic_name && p.generic_name.toLowerCase().includes(searchTerm.toLowerCase()))
  )

  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage)
  const paginatedProducts = filteredProducts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  const handleFileUpload = (e) => {
    const file = e.target.files[0]
    if (!file) return
    setMapperFile(file)
    setShowMapper(true)
    e.target.value = null
  }

  const handleMapperComplete = async (parsedProducts) => {
    setShowMapper(false)
    setMapperFile(null)
    const toastId = toast.loading('Importing products...')
    try {
      const res = await window.api.db.bulkImportProducts(parsedProducts)
      if (res.success) {
        toast.success(`Import complete: ${res.count} added, ${res.errors} skipped.`, { id: toastId })
        fetchProducts()
      } else {
        toast.error('Failed to import: ' + res.error, { id: toastId })
      }
    } catch(err) {
      toast.error('Import network error', { id: toastId })
    }
  }

  const exportPDF = () => {
    const doc = new jsPDF()
    doc.text("Pharmacy Inventory Report", 14, 15)
    
    const tableColumn = ["Product Name", "Generic", "Category", "Qty", "Cost Price", "Selling Price", "Expiry"]
    const tableRows = []
    
    filteredProducts.forEach(p => {
      tableRows.push([
        p.name,
        p.generic_name || '-',
        p.category,
        p.quantity.toString(),
        p.cost_price.toString(),
        p.selling_price.toString(),
        p.expiry_date ? formatDate(p.expiry_date) : '-'
      ])
    })

    doc.autoTable({
      head: [tableColumn],
      body: tableRows,
      startY: 20,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [41, 128, 185] }
    })
    
    doc.save(`inventory_report_${new Date().toISOString().split('T')[0]}.pdf`)
  }

  return (
    <AnimatedPage className="space-y-6 h-full flex flex-col relative">
      <ConfirmModal 
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal({ ...confirmModal, isOpen: false })}
        confirmText="Delete"
      />

      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-textPrimary">Inventory & Procurement</h2>
        {activeTab === 'products' && (
          <div className="flex gap-3">
            <input 
              type="file" 
              accept=".csv" 
              ref={fileInputRef} 
              style={{ display: 'none' }} 
              onChange={handleFileUpload} 
            />
            <button onClick={() => fileInputRef.current.click()} className="flex items-center gap-2 px-4 py-2 bg-white border border-border rounded-lg text-textPrimary hover:bg-gray-50 transition-colors font-medium shadow-sm">
              <Upload size={18} />
              Import CSV
            </button>
            <button onClick={exportPDF} className="flex items-center gap-2 px-4 py-2 bg-white border border-border rounded-lg text-textPrimary hover:bg-gray-50 transition-colors font-medium shadow-sm">
              <Download size={18} />
              Export PDF
            </button>
            <button onClick={openAddModal} className="flex items-center gap-2 px-4 py-2 bg-accent text-white rounded-lg hover:bg-emerald-600 transition-colors font-bold shadow-sm">
              <Plus size={18} />
              Add New Product
            </button>
          </div>
        )}
      </div>

      <div className="flex gap-4 border-b border-border">
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'products' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('products')}
        >
          Products Stock
        </button>
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'purchase_orders' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('purchase_orders')}
        >
          Purchase Orders
        </button>
        <button 
          className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'suppliers' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`}
          onClick={() => setActiveTab('suppliers')}
        >
          Suppliers
        </button>
      </div>

      {activeTab === 'products' && (
        <>
          <div className="bg-card rounded-xl shadow-sm border border-border flex-1 flex flex-col overflow-hidden">
        <div className="p-4 border-b border-border bg-gray-50 flex gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted" size={18} />
            <input
              type="text"
              placeholder="Search by name, generic, or barcode..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1) }}
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-gray-300 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
            />
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-white sticky top-0 border-b border-border shadow-sm z-10">
              <tr>
                <th className="p-4 text-sm font-semibold text-textMuted uppercase tracking-wider">Product</th>
                <th className="p-4 text-sm font-semibold text-textMuted uppercase tracking-wider">Category</th>
                <th className="p-4 text-sm font-semibold text-textMuted uppercase tracking-wider">Quantity</th>
                <th className="p-4 text-sm font-semibold text-textMuted uppercase tracking-wider">Price</th>
                <th className="p-4 text-sm font-semibold text-textMuted uppercase tracking-wider">Expiry</th>
                <th className="p-4 text-sm font-semibold text-textMuted uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paginatedProducts.length === 0 ? (
                <tr><td colSpan="6" className="p-8 text-center text-textMuted">No products found. Add some to get started!</td></tr>
              ) : paginatedProducts.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="p-4">
                    <p className="font-bold text-textPrimary">{p.name}</p>
                    <p className="text-xs text-textMuted">{p.generic_name || 'N/A'} | {p.barcode || 'No Barcode'}</p>
                  </td>
                  <td className="p-4">
                    <span className="px-2 py-1 bg-gray-100 text-gray-600 rounded-md text-xs font-medium">
                      {p.category}
                    </span>
                  </td>
                  <td className="p-4">
                    <span className={`font-bold ${p.quantity <= p.reorder_level ? 'text-danger' : 'text-textPrimary'}`}>
                      {p.quantity}
                    </span>
                    <span className="text-xs text-textMuted ml-1">/ {p.reorder_level}</span>
                  </td>
                  <td className="p-4">
                    <p className="font-bold text-primary">{formatCurrency(p.selling_price)}</p>
                    <p className="text-xs text-textMuted">Cost: {formatCurrency(p.cost_price)}</p>
                  </td>
                  <td className="p-4">
                    <span className="text-sm font-medium">{p.expiry_date ? formatDate(p.expiry_date) : 'N/A'}</span>
                  </td>
                  <td className="p-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => openEditModal(p)} className="p-2 text-gray-400 hover:text-primary hover:bg-blue-50 rounded-lg transition-colors">
                        <Edit size={16} />
                      </button>
                      <button onClick={() => handleDelete(p.id, p.name)} className="p-2 text-gray-400 hover:text-danger hover:bg-red-50 rounded-lg transition-colors">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {totalPages > 1 && (
          <div className="p-4 border-t border-border bg-gray-50 flex items-center justify-between">
            <span className="text-sm text-textMuted">
              Showing {(currentPage - 1) * itemsPerPage + 1} to {Math.min(currentPage * itemsPerPage, filteredProducts.length)} of {filteredProducts.length} entries
            </span>
            <div className="flex gap-2">
              <button 
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(p => p - 1)}
                className="px-3 py-1 bg-white border border-border rounded hover:bg-gray-50 disabled:opacity-50 text-sm font-bold"
              >
                Prev
              </button>
              <button 
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage(p => p + 1)}
                className="px-3 py-1 bg-white border border-border rounded hover:bg-gray-50 disabled:opacity-50 text-sm font-bold"
              >
                Next
              </button>
            </div>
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
              className="bg-card w-full max-w-2xl rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-full"
            >
              <div className="p-4 border-b border-border flex justify-between items-center bg-gray-50">
              <h3 className="font-bold text-lg">{editingId ? 'Edit Product' : 'Add New Product'}</h3>
              <button onClick={() => setShowModal(false)} className="text-textMuted hover:text-textPrimary"><X size={20} /></button>
            </div>
            <div className="p-6 overflow-y-auto">
              <form id="productForm" onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold mb-1">Product Name *</label>
                    <input required type="text" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Generic Name</label>
                    <input type="text" value={formData.generic_name} onChange={e => setFormData({...formData, generic_name: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Category</label>
                    <select value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none">
                      <option value="Analgesics">Analgesics</option>
                      <option value="Antibiotics">Antibiotics</option>
                      <option value="Antimalarials">Antimalarials</option>
                      <option value="Supplements">Supplements</option>
                      <option value="Others">Others</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Barcode</label>
                    <input type="text" value={formData.barcode} onChange={e => setFormData({...formData, barcode: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Cost Price ({getCurrencySymbol()}) *</label>
                    <input required type="number" min="0" value={formData.cost_price} onChange={e => setFormData({...formData, cost_price: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Selling Price ({getCurrencySymbol()}) *</label>
                    <input required type="number" min="0" value={formData.selling_price} onChange={e => setFormData({...formData, selling_price: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Current Stock Quantity *</label>
                    <input required type="number" min="0" value={formData.quantity} onChange={e => setFormData({...formData, quantity: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Reorder Level *</label>
                    <input required type="number" min="0" value={formData.reorder_level} onChange={e => setFormData({...formData, reorder_level: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1">Expiry Date</label>
                    <input type="date" value={formData.expiry_date} onChange={e => setFormData({...formData, expiry_date: e.target.value})} className="w-full p-2 border border-border rounded focus:border-primary outline-none" />
                  </div>
                </div>
              </form>
            </div>
            <div className="p-4 border-t border-border bg-gray-50 flex justify-end gap-3">
              <button onClick={() => setShowModal(false)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary transition-colors">Cancel</button>
              <button type="submit" form="productForm" className="px-6 py-2 bg-primary text-white rounded hover:bg-accent font-bold shadow-sm transition-colors">Save Product</button>
            </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <CsvMapperModal 
        isOpen={showMapper} 
        file={mapperFile}
        onClose={() => { setShowMapper(false); setMapperFile(null) }}
        onComplete={handleMapperComplete}
      />
        </>
      )}

      {activeTab === 'purchase_orders' && <PurchaseOrdersTab />}
      {activeTab === 'suppliers' && <SuppliersTab />}
    </AnimatedPage>
  )
}
