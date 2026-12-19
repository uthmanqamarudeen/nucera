import { useState, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ArrowRight, CheckCircle, AlertTriangle, Search } from 'lucide-react'
import Papa from 'papaparse'
import toast from 'react-hot-toast'

export default function CsvPoMapperModal({ isOpen, onClose, file, products, onComplete }) {
  const [csvHeaders, setCsvHeaders] = useState([])
  const [csvData, setCsvData] = useState([])
  const [mapping, setMapping] = useState({})
  
  const [step, setStep] = useState(1) // 1: Mapping, 2: Reconciliation, 3: Preview

  const [matchedItems, setMatchedItems] = useState([])
  const [unmatchedItems, setUnmatchedItems] = useState([])

  const systemFields = [
    { key: 'identifier', label: 'Product Name / Barcode', required: true },
    { key: 'quantity', label: 'Quantity', required: true },
    { key: 'cost_price', label: 'Expected Cost Price', required: true }
  ]

  useEffect(() => {
    if (file && isOpen) {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          if (results.data.length === 0) {
            toast.error('The CSV file is empty.')
            onClose()
            return
          }
          setCsvHeaders(results.meta.fields || [])
          setCsvData(results.data)
          
          const initialMapping = {}
          const fields = results.meta.fields || []
          systemFields.forEach(sf => {
            const match = fields.find(f => f.toLowerCase().replace(/[^a-z]/g, '') === sf.key.replace(/_/g, ''))
            if (match) initialMapping[sf.key] = match
          })
          setMapping(initialMapping)
          setStep(1)
        },
        error: (err) => {
          toast.error('Failed to parse CSV: ' + err.message)
          onClose()
        }
      })
    } else {
      setStep(1)
      setMatchedItems([])
      setUnmatchedItems([])
    }
  }, [file, isOpen])

  const handleMappingChange = (sysKey, csvHeader) => {
    setMapping(prev => ({ ...prev, [sysKey]: csvHeader }))
  }

  // --- Step 1 to Step 2: Cross Reference ---
  const handleProcessMapping = () => {
    const missing = systemFields.filter(f => f.required && !mapping[f.key])
    if (missing.length > 0) {
      return toast.error(`Please map required fields: ${missing.map(m => m.label).join(', ')}`)
    }

    const matched = []
    const unmatched = []

    csvData.forEach((row, idx) => {
      const identifier = row[mapping.identifier]
      const quantity = parseInt(row[mapping.quantity]) || 0
      const expected_cost = parseFloat(row[mapping.cost_price]) || 0

      if (!identifier || quantity <= 0) return // Skip invalid rows

      // Try exact match by barcode or name (case insensitive)
      const foundProduct = products.find(p => 
        (p.barcode && p.barcode === identifier) || 
        (p.name.toLowerCase() === identifier.toLowerCase())
      )

      const itemData = { csvRowIndex: idx, rawIdentifier: identifier, quantity, expected_cost }

      if (foundProduct) {
        matched.push({ ...itemData, product_id: foundProduct.id, name: foundProduct.name })
      } else {
        // Find a suggestion (simple includes)
        const suggestion = products.find(p => 
          p.name.toLowerCase().includes(identifier.toLowerCase()) || 
          identifier.toLowerCase().includes(p.name.toLowerCase())
        )
        unmatched.push({ 
          ...itemData, 
          suggested_product_id: suggestion ? suggestion.id : '',
          action: 'link', // 'link' or 'create'
          linked_product_id: suggestion ? suggestion.id : '',
          new_selling_price: expected_cost * 1.2 // Default 20% markup
        })
      }
    })

    setMatchedItems(matched)
    setUnmatchedItems(unmatched)

    if (unmatched.length > 0) {
      setStep(2) // Go to reconciliation
    } else {
      setStep(3) // Skip to preview
    }
  }

  // --- Step 2 to Step 3 ---
  const handleReconcileComplete = () => {
    // Validate that all unmatched items have a resolution
    for (const item of unmatchedItems) {
      if (item.action === 'link' && !item.linked_product_id) {
        return toast.error(`Please select a product for "${item.rawIdentifier}" or choose "Create New".`)
      }
    }
    setStep(3)
  }

  const updateUnmatchedItem = (index, updates) => {
    const newItems = [...unmatchedItems]
    newItems[index] = { ...newItems[index], ...updates }
    setUnmatchedItems(newItems)
  }

  // --- Final Submit ---
  const handleImport = () => {
    const finalItems = [...matchedItems]
    const productsToCreate = []

    unmatchedItems.forEach(item => {
      if (item.action === 'link') {
        const p = products.find(prod => prod.id === parseInt(item.linked_product_id))
        if (p) {
          finalItems.push({
            product_id: p.id,
            name: p.name,
            quantity: item.quantity,
            expected_cost: item.expected_cost
          })
        }
      } else if (item.action === 'create') {
        productsToCreate.push({
          name: item.rawIdentifier,
          cost_price: item.expected_cost,
          selling_price: item.new_selling_price,
          quantity: 0, 
          reorder_level: 10,
          category: 'Others'
        })
        finalItems.push({
          is_new: true,
          name: item.rawIdentifier,
          quantity: item.quantity,
          expected_cost: item.expected_cost
        })
      }
    })

    onComplete({ items: finalItems, newProducts: productsToCreate })
  }

  if (!isOpen) return null

  return (
    <AnimatePresence>
      <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
        <motion.div 
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          className="bg-card w-full max-w-4xl rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          <div className="p-4 border-b border-border flex justify-between items-center bg-gray-50">
            <h3 className="font-bold text-lg">
              {step === 1 && 'Map Invoice Columns'}
              {step === 2 && 'Resolve Mismatches'}
              {step === 3 && 'Preview PO Import'}
            </h3>
            <button onClick={onClose} className="text-textMuted hover:text-textPrimary"><X size={20} /></button>
          </div>
          
          <div className="p-6 overflow-y-auto flex-1">
            {step === 1 && (
              <div className="space-y-6">
                <div className="bg-blue-50 text-blue-800 p-4 rounded-lg flex items-start gap-3 border border-blue-100">
                  <AlertTriangle className="shrink-0 mt-0.5" size={18} />
                  <p className="text-sm">
                    Match your supplier's CSV columns to the required Purchase Order fields.
                  </p>
                </div>

                <div className="space-y-3">
                  {systemFields.map(sf => (
                    <div key={sf.key} className="grid grid-cols-[1fr_auto_1fr] gap-4 items-center bg-white p-3 rounded border border-gray-200 shadow-sm">
                      <span className="font-bold text-sm flex items-center gap-2">
                        {sf.label} <span className="text-danger">*</span>
                      </span>
                      <ArrowRight className="text-gray-300" size={16} />
                      <select 
                        className="p-2 border border-border rounded focus:border-primary outline-none text-sm"
                        value={mapping[sf.key] || ''}
                        onChange={(e) => handleMappingChange(sf.key, e.target.value)}
                      >
                        <option value="">-- Ignore / Do not map --</option>
                        {csvHeaders.map(h => <option key={h} value={h}>{h}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <div className="bg-orange-50 text-orange-800 p-4 rounded-lg flex items-start gap-3 border border-orange-100">
                  <AlertTriangle className="shrink-0 mt-0.5" size={18} />
                  <div>
                    <h4 className="font-bold">Unmatched Items Found</h4>
                    <p className="text-sm mt-1">
                      {unmatchedItems.length} items from the invoice do not perfectly match your existing Master Catalog. 
                      Please link them to an existing product, or create a new profile for them.
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  {unmatchedItems.map((item, idx) => (
                    <div key={idx} className="border border-border rounded-lg p-4 bg-gray-50 flex flex-col gap-3 shadow-sm">
                      <div className="flex justify-between items-center">
                        <div>
                          <span className="font-bold text-lg text-primary">{item.rawIdentifier}</span>
                          <span className="text-sm text-textMuted ml-3">Qty: {item.quantity} | Cost: {item.expected_cost}</span>
                        </div>
                      </div>
                      
                      <div className="flex gap-4 items-center bg-white p-3 rounded border border-gray-200">
                        <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold">
                          <input 
                            type="radio" 
                            name={`action-${idx}`} 
                            checked={item.action === 'link'}
                            onChange={() => updateUnmatchedItem(idx, { action: 'link' })}
                            className="accent-primary"
                          />
                          Link to Existing:
                        </label>
                        
                        <div className="flex-1 relative flex items-center">
                          <input
                            type="text"
                            list={`products-list-${idx}`}
                            className="w-full p-2 border border-border rounded text-sm disabled:opacity-50"
                            placeholder="Type to search products..."
                            disabled={item.action !== 'link'}
                            defaultValue={products.find(p => p.id === parseInt(item.linked_product_id))?.name || ''}
                            onChange={(e) => {
                              const match = products.find(p => p.name === e.target.value)
                              if (match) updateUnmatchedItem(idx, { linked_product_id: match.id })
                            }}
                          />
                          <datalist id={`products-list-${idx}`}>
                            {products.map(p => <option key={p.id} value={p.name} />)}
                          </datalist>
                        </div>
                      </div>

                      <div className="flex gap-4 items-center bg-white p-3 rounded border border-gray-200">
                        <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold whitespace-nowrap">
                          <input 
                            type="radio" 
                            name={`action-${idx}`} 
                            checked={item.action === 'create'}
                            onChange={() => updateUnmatchedItem(idx, { action: 'create' })}
                            className="accent-primary"
                          />
                          Create New Product Profile
                        </label>
                        
                        {item.action === 'create' && (
                          <div className="flex items-center gap-2 ml-auto">
                            <span className="text-xs text-textMuted">Set Selling Price:</span>
                            <input 
                              type="number" 
                              className="w-24 p-1.5 border border-border rounded text-sm outline-none focus:border-primary"
                              value={item.new_selling_price}
                              onChange={e => updateUnmatchedItem(idx, { new_selling_price: parseFloat(e.target.value) })}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="bg-green-50 text-green-800 p-4 rounded-lg flex items-center gap-3 border border-green-100">
                  <CheckCircle size={20} />
                  <p className="text-sm font-medium">Ready to import {matchedItems.length + unmatchedItems.length} items into the Purchase Order.</p>
                </div>
                
                <div className="overflow-x-auto border border-border rounded-lg max-h-[400px]">
                  <table className="w-full text-left text-sm bg-white">
                    <thead className="bg-gray-50 border-b border-border sticky top-0">
                      <tr>
                        <th className="p-3 font-semibold">Product Name</th>
                        <th className="p-3 font-semibold">Action</th>
                        <th className="p-3 font-semibold">Qty</th>
                        <th className="p-3 font-semibold">Expected Cost</th>
                        <th className="p-3 font-semibold">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {matchedItems.map((item, idx) => (
                        <tr key={`m-${idx}`}>
                          <td className="p-3 font-medium">{item.name}</td>
                          <td className="p-3 text-xs text-gray-500">Exact Match</td>
                          <td className="p-3">{item.quantity}</td>
                          <td className="p-3">{item.expected_cost}</td>
                          <td className="p-3 font-bold">{(item.quantity * item.expected_cost).toFixed(2)}</td>
                        </tr>
                      ))}
                      {unmatchedItems.map((item, idx) => {
                        const isCreate = item.action === 'create'
                        const linkedName = isCreate ? item.rawIdentifier : (products.find(p => p.id === parseInt(item.linked_product_id))?.name || 'Unknown')
                        return (
                          <tr key={`u-${idx}`} className={isCreate ? 'bg-blue-50/50' : 'bg-orange-50/50'}>
                            <td className="p-3 font-medium">{linkedName}</td>
                            <td className="p-3 text-xs">
                              {isCreate ? <span className="text-blue-600 font-bold">Will Create New</span> : <span className="text-orange-600 font-bold">Manually Linked</span>}
                            </td>
                            <td className="p-3">{item.quantity}</td>
                            <td className="p-3">{item.expected_cost}</td>
                            <td className="p-3 font-bold">{(item.quantity * item.expected_cost).toFixed(2)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 border-t border-border bg-gray-50 flex justify-between items-center">
            <button onClick={onClose} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary transition-colors">Cancel</button>
            
            {step === 1 && <button onClick={handleProcessMapping} className="px-6 py-2 bg-primary text-white rounded hover:bg-blue-900 font-bold shadow-sm transition-colors">Process Matches</button>}
            
            {step === 2 && (
              <div className="flex gap-3">
                <button onClick={() => setStep(1)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary transition-colors">Back</button>
                <button onClick={handleReconcileComplete} className="px-6 py-2 bg-primary text-white rounded hover:bg-blue-900 font-bold shadow-sm transition-colors">Next: Preview</button>
              </div>
            )}

            {step === 3 && (
              <div className="flex gap-3">
                <button onClick={() => setStep(unmatchedItems.length > 0 ? 2 : 1)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary transition-colors">Back</button>
                <button onClick={handleImport} className="px-6 py-2 bg-accent text-white rounded hover:bg-emerald-600 font-bold shadow-sm transition-colors">Import into PO</button>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
