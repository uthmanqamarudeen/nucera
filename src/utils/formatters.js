import { format, parseISO } from 'date-fns'

let currentSymbol = '₦'

export const setCurrencySymbol = (symbol) => {
  if (symbol) currentSymbol = symbol
}

export const getCurrencySymbol = () => currentSymbol

export const formatCurrency = (amount) => {
  const formattedAmount = parseFloat(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
  return `${currentSymbol}${formattedAmount}`
}

export const formatDate = (dateStr) => {
  if (!dateStr) return ''
  try {
    // If it's just a date 'YYYY-MM-DD', parseISO handles it, but let's be safe
    const date = typeof dateStr === 'string' ? parseISO(dateStr) : dateStr
    return format(date, 'dd/MM/yyyy')
  } catch {
    return dateStr
  }
}

export const formatDateTime = (dateStr) => {
  if (!dateStr) return ''
  try {
    const date = typeof dateStr === 'string' ? parseISO(dateStr) : dateStr
    return format(date, 'dd/MM/yyyy hh:mm a')
  } catch {
    return dateStr
  }
}
