import { useState, useEffect } from 'react'
import { Plus, Search, HeartPulse, UserCircle, FileText } from 'lucide-react'
import { formatCurrency, formatDate } from '../utils/formatters'
import { motion, AnimatePresence } from 'framer-motion'
import toast from 'react-hot-toast'
import AnimatedPage from '../components/shared/AnimatedPage'

export default function Patients() {
  const [activeTab, setActiveTab] = useState('patients')
  const [customers, setCustomers] = useState([])
  const [prescriptions, setPrescriptions] = useState([])
  const [consultations, setConsultations] = useState([])
  
  const [showModal, setShowModal] = useState(false)
  const [modalType, setModalType] = useState('patient') // patient, prescription, consultation
  
  // Patient Form
  const [patientData, setPatientData] = useState({ name: '', phone: '', email: '' })
  
  // Prescription Form
  const [rxData, setRxData] = useState({ customer_id: '', doctor_name: '', hospital: '', notes: '' })
  
  // Consultation Form
  const [consultData, setConsultData] = useState({ customer_id: '', pharmacist_id: 1, symptoms: '', diagnosis: '', treatment_plan: '' })

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      const c = await window.api.db.getCustomers()
      setCustomers(c)
      const r = await window.api.db.getPrescriptions()
      setPrescriptions(r)
      const co = await window.api.db.getConsultations()
      setConsultations(co)
    } catch (err) {
      toast.error('Failed to load data')
    }
  }

  const handlePatientSubmit = async (e) => {
    e.preventDefault()
    try {
      await window.api.db.addCustomer(patientData)
      toast.success('Patient added successfully')
      setShowModal(false)
      fetchData()
    } catch (err) { toast.error('Failed to save patient') }
  }

  const handleRxSubmit = async (e) => {
    e.preventDefault()
    try {
      await window.api.db.addPrescription(rxData)
      toast.success('Prescription added')
      setShowModal(false)
      fetchData()
    } catch (err) { toast.error('Failed to save prescription') }
  }

  const handleConsultSubmit = async (e) => {
    e.preventDefault()
    try {
      await window.api.db.addConsultation(consultData)
      toast.success('Consultation logged')
      setShowModal(false)
      fetchData()
    } catch (err) { toast.error('Failed to log consultation') }
  }

  const openModal = (type) => {
    setModalType(type)
    setShowModal(true)
  }

  return (
    <AnimatedPage className="space-y-6 h-full flex flex-col relative">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-textPrimary">Clinical & CRM</h2>
        <div className="flex gap-3">
          <button onClick={() => openModal('patient')} className="flex items-center gap-2 px-4 py-2 bg-white border border-border text-primary rounded-lg hover:bg-gray-50 transition-colors font-bold shadow-sm">
            <UserCircle size={18} /> New Patient
          </button>
          <button onClick={() => openModal('prescription')} className="flex items-center gap-2 px-4 py-2 bg-white border border-border text-orange-600 rounded-lg hover:bg-gray-50 transition-colors font-bold shadow-sm">
            <FileText size={18} /> Log Prescription
          </button>
          <button onClick={() => openModal('consultation')} className="flex items-center gap-2 px-4 py-2 bg-accent text-white rounded-lg hover:bg-emerald-600 transition-colors font-bold shadow-sm">
            <HeartPulse size={18} /> New Consultation
          </button>
        </div>
      </div>

      <div className="flex gap-4 border-b border-border">
        <button className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'patients' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`} onClick={() => setActiveTab('patients')}>
          Patient Directory & Loyalty
        </button>
        <button className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'prescriptions' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`} onClick={() => setActiveTab('prescriptions')}>
          Prescription Logs
        </button>
        <button className={`py-3 px-6 font-bold text-sm border-b-2 transition-colors ${activeTab === 'consultations' ? 'border-primary text-primary' : 'border-transparent text-textMuted hover:text-textPrimary'}`} onClick={() => setActiveTab('consultations')}>
          Consultations
        </button>
      </div>

      <div className="bg-card rounded-xl shadow-sm border border-border flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-auto p-0">
          
          {/* PATIENTS TAB */}
          {activeTab === 'patients' && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50 border-b border-border sticky top-0">
                <tr>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Patient Name</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Contact</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Loyalty Points</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {customers.map(c => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="p-4 font-bold text-textPrimary">{c.name}</td>
                    <td className="p-4 text-sm text-textMuted">{c.phone || '-'} <br/> {c.email || '-'}</td>
                    <td className="p-4">
                      <span className="px-3 py-1 bg-yellow-100 text-yellow-800 font-bold rounded-full text-xs">
                        ⭐ {c.points} pts
                      </span>
                    </td>
                    <td className="p-4 text-sm text-textMuted">{formatDate(c.created_at)}</td>
                  </tr>
                ))}
                {customers.length === 0 && <tr><td colSpan="4" className="p-8 text-center text-textMuted">No patients registered.</td></tr>}
              </tbody>
            </table>
          )}

          {/* PRESCRIPTIONS TAB */}
          {activeTab === 'prescriptions' && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50 border-b border-border sticky top-0">
                <tr>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Date</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Patient</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Doctor / Hospital</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {prescriptions.map(p => (
                  <tr key={p.id} className="hover:bg-gray-50">
                    <td className="p-4 text-sm font-medium">{formatDate(p.created_at)}</td>
                    <td className="p-4 font-bold text-primary">{p.customer_name || 'Unknown'}</td>
                    <td className="p-4 text-sm text-textMuted font-bold">{p.doctor_name} <br/><span className="font-normal">{p.hospital}</span></td>
                    <td className="p-4 text-sm text-textMuted">{p.notes}</td>
                  </tr>
                ))}
                {prescriptions.length === 0 && <tr><td colSpan="4" className="p-8 text-center text-textMuted">No prescriptions logged.</td></tr>}
              </tbody>
            </table>
          )}

          {/* CONSULTATIONS TAB */}
          {activeTab === 'consultations' && (
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50 border-b border-border sticky top-0">
                <tr>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Date</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Patient</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Symptoms</th>
                  <th className="p-4 text-sm font-semibold text-textMuted uppercase">Diagnosis & Plan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {consultations.map(c => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="p-4 text-sm font-medium">{formatDate(c.created_at)}</td>
                    <td className="p-4 font-bold text-primary">{c.customer_name || 'Unknown'}</td>
                    <td className="p-4 text-sm text-textMuted">{c.symptoms}</td>
                    <td className="p-4 text-sm">
                      <p className="font-bold text-textPrimary">Dx: {c.diagnosis}</p>
                      <p className="text-textMuted mt-1">{c.treatment_plan}</p>
                    </td>
                  </tr>
                ))}
                {consultations.length === 0 && <tr><td colSpan="4" className="p-8 text-center text-textMuted">No consultations logged.</td></tr>}
              </tbody>
            </table>
          )}

        </div>
      </div>

      {/* MODALS */}
      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} className="bg-card w-full max-w-lg rounded-xl shadow-2xl overflow-hidden flex flex-col">
              <div className="p-4 border-b border-border flex justify-between items-center bg-gray-50">
                <h3 className="font-bold text-lg">
                  {modalType === 'patient' ? 'Register Patient' : modalType === 'prescription' ? 'Log Prescription' : 'New Consultation'}
                </h3>
                <button onClick={() => setShowModal(false)} className="text-textMuted hover:text-textPrimary">✕</button>
              </div>
              <div className="p-6">
                
                {modalType === 'patient' && (
                  <form id="pForm" onSubmit={handlePatientSubmit} className="space-y-4">
                    <div><label className="block text-sm font-semibold mb-1">Full Name *</label><input required type="text" value={patientData.name} onChange={e => setPatientData({...patientData, name: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary" /></div>
                    <div><label className="block text-sm font-semibold mb-1">Phone</label><input type="text" value={patientData.phone} onChange={e => setPatientData({...patientData, phone: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary" /></div>
                    <div><label className="block text-sm font-semibold mb-1">Email</label><input type="email" value={patientData.email} onChange={e => setPatientData({...patientData, email: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary" /></div>
                  </form>
                )}

                {modalType === 'prescription' && (
                  <form id="rxForm" onSubmit={handleRxSubmit} className="space-y-4">
                    <div>
                      <label className="block text-sm font-semibold mb-1">Patient *</label>
                      <select required value={rxData.customer_id} onChange={e => setRxData({...rxData, customer_id: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary">
                        <option value="">-- Select Patient --</option>
                        {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                    <div><label className="block text-sm font-semibold mb-1">Doctor Name</label><input type="text" value={rxData.doctor_name} onChange={e => setRxData({...rxData, doctor_name: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary" /></div>
                    <div><label className="block text-sm font-semibold mb-1">Hospital/Clinic</label><input type="text" value={rxData.hospital} onChange={e => setRxData({...rxData, hospital: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary" /></div>
                    <div><label className="block text-sm font-semibold mb-1">Prescription Notes</label><textarea value={rxData.notes} onChange={e => setRxData({...rxData, notes: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary" rows={3}></textarea></div>
                  </form>
                )}

                {modalType === 'consultation' && (
                  <form id="cForm" onSubmit={handleConsultSubmit} className="space-y-4">
                    <div>
                      <label className="block text-sm font-semibold mb-1">Patient *</label>
                      <select required value={consultData.customer_id} onChange={e => setConsultData({...consultData, customer_id: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary">
                        <option value="">-- Select Patient --</option>
                        {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                    <div><label className="block text-sm font-semibold mb-1">Symptoms reported</label><textarea value={consultData.symptoms} onChange={e => setConsultData({...consultData, symptoms: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary" rows={2}></textarea></div>
                    <div><label className="block text-sm font-semibold mb-1">Diagnosis</label><input type="text" value={consultData.diagnosis} onChange={e => setConsultData({...consultData, diagnosis: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary" /></div>
                    <div><label className="block text-sm font-semibold mb-1">Treatment Plan / Drugs Dispensed</label><textarea value={consultData.treatment_plan} onChange={e => setConsultData({...consultData, treatment_plan: e.target.value})} className="w-full p-2 border rounded outline-none focus:border-primary" rows={3}></textarea></div>
                  </form>
                )}

              </div>
              <div className="p-4 border-t border-border bg-gray-50 flex justify-end gap-3">
                <button onClick={() => setShowModal(false)} className="px-4 py-2 font-bold text-textMuted hover:text-textPrimary">Cancel</button>
                <button type="submit" form={modalType === 'patient' ? 'pForm' : modalType === 'prescription' ? 'rxForm' : 'cForm'} className="px-6 py-2 bg-primary text-white rounded hover:bg-blue-900 font-bold">Save</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AnimatedPage>
  )
}
