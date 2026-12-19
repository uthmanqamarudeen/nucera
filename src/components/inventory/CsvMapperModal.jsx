import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ArrowRight, CheckCircle, AlertTriangle } from 'lucide-react'
import Papa from 'papaparse'
import toast from 'react-hot-toast'

export default function CsvMapperModal({ isOpen, onClose, file, onComplete }) {
  const [csvHeaders, setCsvHeaders] = useState([])
  const [csvData, setCsvData] = useState([])
  const [mapping, setMapping] = useState({})
  const [defaults, setDefaults] = useState({
    category: 'Others',
    reorder_level: '10'
  })
  const [step, setStep] = useState(1) // 1: Mapping, 2: Preview

  const systemFields = [
    { key: 'name', label: 'Product Name', required: true },
    { key: 'generic_name', label: 'Generic Name', required: false },
    { key: 'category', label: 'Category', required: false, hasDefault: true },
    { key: 'barcode', label: 'Barcode', required: false },
    { key: 'cost_price', label: 'Cost Price', required: true },
    { key: 'selling_price', label: 'Selling Price', required: true },
    { key: 'quantity', label: 'Stock Quantity', required: true },
    { key: 'reorder_level', label: 'Reorder Level', required: false, hasDefault: true },
    { key: 'expiry_date', label: 'Expiry Date', required: false }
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
          
          // Auto-mapping logic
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
    }
  }, [file, isOpen])

  const handleMappingChange = (sysKey, csvHeader) => {
    setMapping(prev => ({ ...prev, [sysKey]: csvHeader }))
  }

  const handleDefaultChange = (sysKey, val) => {
    setDefaults(prev => ({ ...prev, [sysKey]: val }))
  }

  const handleNext = () => {
    // Validate required mappings
    const missing = systemFields.filter(f => f.required && !mapping[f.key])
    if (missing.length > 0) {
      toast.error(`Please map required fields: ${missing.map(m => m.label).join(', ')}`)
      return
    }
    setStep(2)
  }

  const handleImport = async () => {
    const formattedData = csvData.map(row => {
      const p = {}
      systemFields.forEach(sf => {
        if (mapping[sf.key]) {
          p[sf.key] = row[mapping[sf.key]]
        } else if (sf.hasDefault) {
          p[sf.key] = defaults[sf.key]
        }
      })
      return p
    }).filter(p => p.name) // name is absolutely required

    onComplete(formattedData)
  }

  if (!isOpen) return null

  // Generate preview data
  const previewRows = csvData.slice(0, 3).map(row => {
    const p = {}
    systemFields.forEach(sf => {
      if (mapping[sf.key]) p[sf.key] = row[mapping[sf.key]]
      else if (sf.hasDefault) p[sf.key] = defaults[sf.key]
    })
    return p
  })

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
            <h3 className="font-bold text-lg">{step === 1 ? 'Map CSV Columns' : 'Preview & Import'}</h3>
            <button onClick={onClose} className="text-textMuted hover:text-textPrimary"><X size={20} /></button>
          </div>
          
          <div className="p-6 overflow-y-auto flex-1">
            {step === 1 ? (
              <div className="space-y-6">
                <div className="bg-blue-50 text-blue-800 p-4 rounded-lg flex items-start gap-3 border border-blue-100">
                  <AlertTriangle className="shrink-0 mt-0.5" size={18} />
                  <p className="text-sm">
                    Match your CSV file's columns (on the right) to Nucera's required fields (on the left). If a field is missing from your CSV, you can set a default fallback.
                  </p>
                </div>
                
                <div className="grid grid-cols-[1fr_auto_1fr] gap-4 items-center mb-2 px-2">
                  <div className="font-bold text-sm text-textMuted uppercase">Nucera Fields</div>
                  <div className="w-8"></div>
                  <div className="font-bold text-sm text-textMuted uppercase">Your CSV Columns</div>
                </div>

                <div className="space-y-3">
                  {systemFields.map(sf => (
                    <div key={sf.key} className="grid grid-cols-[1fr_auto_1fr] gap-4 items-center bg-white p-3 rounded border border-gray-200 shadow-sm">
                      <div>
                        <span className="font-bold text-sm flex items-center gap-2">
                          {sf.label} 
                          {sf.required && <span className="text-danger">*</span>}
                        </span>
                      </div>
                      <ArrowRight className="text-gray-300" size={16} />
                      <div className="flex gap-2">
                        <select 
                          className="flex-1 p-2 border border-border rounded focus:border-primary outline-none text-sm"
                          value={mapping[sf.key] || ''}
                          onChange={(e) => handleMappingChange(sf.key, e.target.value)}
                        >
                          <option value="">-- Ignore / Do not map --</option>
                          {csvHeaders.map(h => (
                            <option key={h} value={h}>{h}</option>
                          ))}
                        </select>
                        
                        {sf.hasDefault && !mapping[sf.key] && (
                          <input 
                            type="text" 
                            className="w-1/3 p-2 border border-border rounded focus:border-primary outline-none text-sm"
                            placeholder="Default"
                            value={defaults[sf.key]}
                            onChange={(e) => handleDefaultChange(sf.key, e.target.value)}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <h4 className="font-bold">Data Preview (First 3 Rows)</h4>
                <div className="overflow-x-auto border border-border rounded-lg">
                  <table className="w-full text-left text-sm bg-white">
                    <thead className="bg-gray-50 border-b border-border">
                      <tr>
                        {systemFields.filter(sf => mapping[sf.key] || sf.hasDefault).map(sf => (
                          <th key={sf.key} className="p-3 font-semibold whitespace-nowrap">{sf.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {previewRows.map((row, idx) => (
                        <tr key={idx}>
                          {systemFields.filter(sf => mapping[sf.key] || sf.hasDefault).map(sf => (
                            <td key={sf.key} className="p-3 truncate max-w-[150px]">{row[sf.key] || '-'}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="bg-green-50 text-green-800 p-4 rounded-lg flex items-center gap-3 border border-green-100 mt-4">
                  <CheckCircle size={20} />
                  <p className="text-sm font-medium">Ready to import {csvData.length} products.</p>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 border-t border-border bg-gray-50 flex justify-between items-center">
            <button onClick={onClose} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary transition-colors">Cancel</button>
            {step === 1 ? (
              <button onClick={handleNext} className="px-6 py-2 bg-primary text-white rounded hover:bg-blue-900 font-bold shadow-sm transition-colors">Next: Preview</button>
            ) : (
              <div className="flex gap-3">
                <button onClick={() => setStep(1)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary transition-colors">Back</button>
                <button onClick={handleImport} className="px-6 py-2 bg-accent text-white rounded hover:bg-emerald-600 font-bold shadow-sm transition-colors">Start Bulk Import</button>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
