import { useState, useEffect, useRef } from 'react'
import { Search, Pause, Play } from 'lucide-react'
import { formatCurrency } from '../utils/formatters'
import toast from 'react-hot-toast'
import { useAuth } from '../store/authStore'
import AnimatedPage from '../components/shared/AnimatedPage'

export default function POS() {
  const { user } = useAuth()
  const [searchTerm, setSearchTerm] = useState('')
  const [cart, setCart] = useState([])
  const [products, setProducts] = useState([])
  const [filteredProducts, setFilteredProducts] = useState([])
  const [paymentType, setPaymentType] = useState('cash')
  const [customers, setCustomers] = useState([])
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [heldCarts, setHeldCarts] = useState([])
  const [discountType, setDiscountType] = useState('percent')
  const [discountValue, setDiscountValue] = useState(0)
  
  const [hmoProviders, setHmoProviders] = useState([])
  const [selectedHmoProviderId, setSelectedHmoProviderId] = useState('')
  const [hmoCardNumber, setHmoCardNumber] = useState('')

  const barcodeBufferRef = useRef('')
  const lastKeyTimeRef = useRef(0)
  const productsRef = useRef(products)
  productsRef.current = products

  const loadProducts = async () => {
    try {
      const [data, c, hmos] = await Promise.all([
        window.api.db.getProducts(),
        window.api.db.getCustomers(),
        window.api.db.getHMOProviders()
      ])
      setProducts(data || [])
      setCustomers(c || [])
      setHmoProviders(hmos || [])
    } catch (err) {
      toast.error('Failed to load data for POS')
    }
  }

  const refreshProducts = async () => {
    try {
      const data = await window.api.db.getProducts()
      setProducts(data || [])
    } catch (err) {
      console.error('Failed to refresh products', err)
    }
  }

  useEffect(() => {
    loadProducts()
  }, [])

  useEffect(() => {
    if (searchTerm.length >= 2) {
      setFilteredProducts(products.filter(p => 
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
        (p.generic_name && p.generic_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (p.barcode && p.barcode.includes(searchTerm))
      ))
    } else {
      setFilteredProducts([])
    }
  }, [searchTerm, products])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'F4') {
        e.preventDefault()
        document.getElementById('checkout-btn')?.click()
        return
      }

      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return

      const currentTime = Date.now()
      if (currentTime - lastKeyTimeRef.current > 500) {
        barcodeBufferRef.current = '' 
      }
      
      if (e.key === 'Enter') {
        if (barcodeBufferRef.current.length > 3) {
          const scannedProduct = productsRef.current.find(p => p.barcode === barcodeBufferRef.current)
          if (scannedProduct) {
            addToCart(scannedProduct)
            toast.success(`Scanned: ${scannedProduct.name}`)
          } else {
            toast.error('Barcode not found')
          }
        }
        barcodeBufferRef.current = ''
      } else if (e.key.length === 1) {
        barcodeBufferRef.current += e.key
      }
      
      lastKeyTimeRef.current = currentTime
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const addToCart = (product) => {
    setCart(prevCart => {
      const existing = prevCart.find(item => item.id === product.id)
      if (existing) {
        if (existing.quantity >= product.quantity) {
          toast.error('Not enough stock available')
          return prevCart
        }
        return prevCart.map(item => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item)
      } else {
        if (product.quantity > 0) {
          return [...prevCart, { ...product, quantity: 1 }]
        } else {
          toast.error('Product is out of stock')
          return prevCart
        }
      }
    })
    setSearchTerm('')
  }

  const updateQuantity = (id, newQty) => {
    const product = products.find(p => p.id === id)
    if (!product) return
    if (newQty > product.quantity) {
      toast.error('Not enough stock available')
      return
    }
    if (newQty < 1) return
    setCart(cart.map(item => item.id === id ? { ...item, quantity: newQty } : item))
  }

  const removeFromCart = (id) => {
    setCart(prevCart => prevCart.filter(item => item.id !== id))
  }

  const holdCart = () => {
    if (cart.length === 0) return
    setHeldCarts([...heldCarts, { id: Date.now(), cart }])
    setCart([])
    toast.success('Cart held')
  }

  const resumeCart = (id) => {
    const held = heldCarts.find(hc => hc.id === id)
    if (held) {
      if (cart.length > 0) {
        setHeldCarts([...heldCarts.filter(hc => hc.id !== id), { id: Date.now(), cart }])
      } else {
        setHeldCarts(heldCarts.filter(hc => hc.id !== id))
      }
      setCart(held.cart)
    }
  }

  const subtotal = cart.reduce((sum, item) => sum + (item.selling_price * item.quantity), 0)
  
  let discount = 0
  const maxAllowedDiscount = subtotal * 0.10 // 10% max for both modes
  
  if (discountType === 'percent') {
    const rawVal = parseFloat(discountValue) || 0
    const safePercent = Math.min(10, Math.max(0, rawVal))
    discount = subtotal * (safePercent / 100)
  } else {
    const rawVal = parseFloat(discountValue) || 0
    discount = Math.min(maxAllowedDiscount, Math.max(0, rawVal)) // Cap flat amount to 10% of subtotal
  }
  
  const total = subtotal - discount

  const handleCheckout = async () => {
    if (cart.length === 0) return
    if (paymentType === 'hmo' && !selectedHmoProviderId) {
      toast.error('Please select an HMO Provider')
      return
    }
    setIsProcessing(true)

    const saleData = {
      payment_type: paymentType,
      discount_type: discountType,
      discount_value: Number(discountValue) || 0,
      customer_id: selectedCustomerId ? parseInt(selectedCustomerId, 10) : null,
      hmo_provider_id: selectedHmoProviderId ? parseInt(selectedHmoProviderId, 10) : null,
      hmo_card_number: hmoCardNumber,
      items: cart.map(item => ({
        id: item.id,
        quantity: item.quantity
      }))
    }

    try {
      const result = await window.api.db.recordSale(saleData)
      if (result.success) {
        toast.success(`Sale recorded successfully! Receipt: ${result.receipt_number}`)
        setCart([])
        setSearchTerm('')
        setPaymentType('cash')
        setSelectedCustomerId('')
        setDiscountValue(0)
        setDiscountType('percent')
        setSelectedHmoProviderId('')
        setHmoCardNumber('')
        refreshProducts() // Refresh stock levels
        
        // Fetch settings for receipt
        const settings = await window.api.db.getSettings()
        
        // Trigger thermal print silently using authoritative server-computed totals
        const authoritativeSale = result.sale || {}
        const printData = {
          payment_type: authoritativeSale.payment_type || saleData.payment_type,
          subtotal: authoritativeSale.subtotal ?? subtotal,
          discount: authoritativeSale.discount ?? discount,
          total: authoritativeSale.total ?? total,
          items: authoritativeSale.items || cart,
          patient_name: paymentType === 'hmo' ? 'HMO Patient' : (selectedCustomerId ? customers.find(c => c.id === parseInt(selectedCustomerId, 10))?.name : 'Walk-in'),
          receipt_number: result.receipt_number,
          cashier_name: authoritativeSale.cashier_name || user?.name || 'Staff',
          date: new Date().toLocaleString(),
          settings
        }
        
        const printResult = await window.api.print.receipt(printData)
        if (!printResult.success) {
          toast.error('Printer error: ' + printResult.error)
        }
      } else {
        toast.error(result.error || 'Failed to record sale')
      }
    } catch (err) {
      toast.error('Failed to record sale')
      console.error(err)
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <AnimatedPage className="h-full flex gap-6">
      {/* Left Panel - Search & Products */}
      <div className="flex-1 flex flex-col bg-card rounded-xl shadow-sm border border-border overflow-hidden">
        <div className="p-4 border-b border-border bg-gray-50 flex justify-between items-center">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-textMuted" size={20} />
            <input
              type="text"
              autoFocus
              placeholder="Search products by name or barcode..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-4 py-3 rounded-xl border border-gray-300 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all text-lg"
            />
          </div>
          {heldCarts.length > 0 && (
            <div className="ml-4 flex gap-2 overflow-x-auto max-w-xs">
              {heldCarts.map(hc => (
                <button 
                  key={hc.id}
                  onClick={() => resumeCart(hc.id)}
                  className="flex items-center gap-1 px-3 py-2 bg-orange-100 text-orange-700 rounded-lg hover:bg-orange-200 text-sm font-bold whitespace-nowrap"
                >
                  <Play size={14} /> Resume Cart
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 bg-gray-50">
          {searchTerm.length >= 2 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredProducts.map(p => (
                <div 
                  key={p.id}
                  onClick={() => addToCart(p)}
                  className="bg-white p-4 rounded-xl shadow-sm border border-border cursor-pointer hover:border-primary hover:shadow-md hover:-translate-y-1 transition-all duration-200 flex flex-col"
                >
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-bold text-textPrimary">{p.name}</h3>
                    <span className="font-bold text-accent">{formatCurrency(p.selling_price)}</span>
                  </div>
                  <p className="text-sm text-textMuted mb-4">{p.generic_name}</p>
                  <div className="mt-auto flex justify-between items-center text-sm font-medium">
                    <span className="text-gray-500">Stock:</span>
                    <span className={p.quantity < 10 ? 'text-danger' : 'text-success'}>
                      {p.quantity} units
                    </span>
                  </div>
                </div>
              ))}
              {filteredProducts.length === 0 && (
                <div className="col-span-full text-center py-10 text-textMuted">
                  No products found.
                </div>
              )}
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-textMuted">
              Type at least 2 characters to search...
            </div>
          )}
        </div>
      </div>

      {/* Right Panel - Cart & Checkout */}
      <div className="w-[400px] flex flex-col bg-card rounded-xl shadow-sm border border-border overflow-hidden shrink-0">
        <div className="p-4 border-b border-border bg-gray-50 grid grid-cols-2 gap-2">
          <button 
            className={`py-2 rounded-lg font-bold transition-all ${paymentType === 'cash' ? 'bg-primary text-white shadow-md' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
            onClick={() => setPaymentType('cash')}
          >
            CASH
          </button>
          <button 
            className={`py-2 rounded-lg font-bold transition-all ${paymentType === 'pos' ? 'bg-primary text-white shadow-md' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
            onClick={() => setPaymentType('pos')}
          >
            POS/CARD
          </button>
          <button 
            className={`py-2 rounded-lg font-bold transition-all ${paymentType === 'transfer' ? 'bg-primary text-white shadow-md' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
            onClick={() => setPaymentType('transfer')}
          >
            TRANSFER
          </button>
          <button 
            className={`py-2 rounded-lg font-bold transition-all ${paymentType === 'hmo' ? 'bg-primary text-white shadow-md' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
            onClick={() => setPaymentType('hmo')}
          >
            HMO
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-gray-400 space-y-4">
              <Search size={48} className="opacity-20" />
              <p>Cart is empty</p>
            </div>
          ) : (
            <div className="space-y-4">
              {cart.map(item => (
                <div key={item.id} className="flex gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-textPrimary text-sm truncate">{item.name}</h4>
                    <p className="text-accent font-bold text-sm">{formatCurrency(item.selling_price)}</p>
                  </div>
                  <div className="flex flex-col items-end justify-between">
                    <div className="flex items-center gap-2 bg-white rounded-lg border border-gray-200 px-1">
                      <button className="w-6 h-6 flex items-center justify-center text-gray-500 hover:bg-gray-100 rounded" onClick={() => updateQuantity(item.id, item.quantity - 1)}>-</button>
                      <span className="w-8 text-center text-sm font-bold">{item.quantity}</span>
                      <button className="w-6 h-6 flex items-center justify-center text-gray-500 hover:bg-gray-100 rounded" onClick={() => updateQuantity(item.id, item.quantity + 1)}>+</button>
                    </div>
                    <button className="text-xs text-danger hover:underline mt-2" onClick={() => removeFromCart(item.id)}>Remove</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-border bg-gray-50">
          {paymentType === 'hmo' ? (
            <div className="mb-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-textMuted mb-1 uppercase tracking-wider">HMO Provider *</label>
                <select 
                  value={selectedHmoProviderId} 
                  onChange={e => setSelectedHmoProviderId(e.target.value)}
                  className="w-full p-2 border border-gray-300 rounded-lg outline-none focus:border-primary text-sm"
                >
                  <option value="">-- Select HMO --</option>
                  {hmoProviders.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-textMuted mb-1 uppercase tracking-wider">Enrollee / Card No.</label>
                <input 
                  type="text" 
                  value={hmoCardNumber} 
                  onChange={e => setHmoCardNumber(e.target.value)}
                  placeholder="e.g. HYG-123456"
                  className="w-full p-2 border border-gray-300 rounded-lg outline-none focus:border-primary text-sm"
                />
              </div>
            </div>
          ) : (
            <div className="mb-4">
              <label className="block text-xs font-semibold text-textMuted mb-1 uppercase tracking-wider">Link Patient (Loyalty)</label>
              <select 
                value={selectedCustomerId} 
                onChange={e => setSelectedCustomerId(e.target.value)}
                className="w-full p-2 border border-gray-300 rounded-lg outline-none focus:border-primary text-sm"
              >
                <option value="">-- Walk-in (No Loyalty) --</option>
                {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
          
          <div className="space-y-2 mb-4 text-sm">
            <div className="flex justify-between text-gray-500">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between items-center text-gray-500 pb-2">
              <span>Discount</span>
              <div className="flex items-center gap-2">
                <div className="flex bg-gray-200 rounded-lg p-0.5">
                  <button onClick={() => setDiscountType('percent')} className={`px-2 py-0.5 text-xs font-bold rounded-md transition-colors ${discountType === 'percent' ? 'bg-white shadow-sm text-gray-800' : 'text-gray-500 hover:text-gray-700'}`}>%</button>
                  <button onClick={() => setDiscountType('fixed')} className={`px-2 py-0.5 text-xs font-bold rounded-md transition-colors ${discountType === 'fixed' ? 'bg-white shadow-sm text-gray-800' : 'text-gray-500 hover:text-gray-700'}`}>Flat</button>
                </div>
                <input 
                  type="number" 
                  min="0"
                  max={discountType === 'percent' ? "10" : maxAllowedDiscount}
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-16 p-1 text-right border border-gray-300 rounded text-sm outline-none focus:border-primary font-bold text-gray-700"
                />
              </div>
            </div>
            {((discountType === 'percent' && discountValue > 10) || (discountType === 'fixed' && discountValue > maxAllowedDiscount)) && (
              <div className="text-right text-xs text-orange-500 -mt-2 mb-1">
                Capped at {discountType === 'percent' ? '10%' : formatCurrency(maxAllowedDiscount)} max
              </div>
            )}
            {discount > 0 && (
              <div className="flex justify-between text-gray-500">
                <span className="text-xs text-gray-400 mt-0.5">Amount Saved</span>
                <span className="text-danger font-semibold">-{formatCurrency(discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-lg font-bold text-textPrimary pt-2 border-t border-gray-200 mt-2">
              <span>Total</span>
              <span className="text-accent">{formatCurrency(total)}</span>
            </div>
          </div>
          
          <div className="flex gap-2">
            <button 
              disabled={cart.length === 0 || isProcessing}
              onClick={holdCart}
              className="w-1/3 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold py-4 rounded-xl disabled:opacity-50 transition-all shadow-md active:scale-[0.98] text-lg flex items-center justify-center gap-2"
            >
              <Pause size={18} /> Hold
            </button>
            <button 
              id="checkout-btn"
              disabled={cart.length === 0 || isProcessing}
              onClick={handleCheckout}
              className="w-2/3 bg-accent hover:bg-emerald-600 text-white font-bold py-4 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md active:scale-[0.98] text-lg"
            >
              {isProcessing ? 'Processing...' : 'Checkout (F4)'}
            </button>
          </div>
        </div>
      </div>
    </AnimatedPage>
  )
}
