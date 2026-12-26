import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const api = {
  db: {
    getBranding: () => ipcRenderer.invoke('db:getBranding'),
    getSettings: () => ipcRenderer.invoke('db:getSettings'),
    updateSettings: (settings) => ipcRenderer.invoke('db:updateSettings', settings),
    getProducts: () => ipcRenderer.invoke('db:getProducts'),
    addProduct: (product) => ipcRenderer.invoke('db:addProduct', product),
    bulkImportProducts: (products) => ipcRenderer.invoke('db:bulkImportProducts', products),
    updateProduct: (id, product) => ipcRenderer.invoke('db:updateProduct', id, product),
    deleteProduct: (id) => ipcRenderer.invoke('db:deleteProduct', id),
    recordSale: (saleData) => ipcRenderer.invoke('db:recordSale', saleData),
    getHMOProviders: (includeInactive) => ipcRenderer.invoke('db:getHMOProviders', includeInactive),
    addHMOProvider: (data) => ipcRenderer.invoke('db:addHMOProvider', data),
    updateHMOProvider: (id, data) => ipcRenderer.invoke('db:updateHMOProvider', id, data),
    getHMOPayments: () => ipcRenderer.invoke('db:getHMOPayments'),
    recordHMOPayment: (id) => ipcRenderer.invoke('db:recordHMOPayment', id),
    getSuppliers: () => ipcRenderer.invoke('db:getSuppliers'),
    addSupplier: (supplier) => ipcRenderer.invoke('db:addSupplier', supplier),
    getPurchaseOrders: () => ipcRenderer.invoke('db:getPurchaseOrders'),
    createPurchaseOrder: (poData) => ipcRenderer.invoke('db:createPurchaseOrder', poData),
    receivePurchaseOrder: (data) => ipcRenderer.invoke('db:receivePurchaseOrder', data),
    getCustomers: () => ipcRenderer.invoke('db:getCustomers'),
    addCustomer: (data) => ipcRenderer.invoke('db:addCustomer', data),
    getPrescriptions: (customerId) => ipcRenderer.invoke('db:getPrescriptions', customerId),
    addPrescription: (data) => ipcRenderer.invoke('db:addPrescription', data),
    getConsultations: (customerId) => ipcRenderer.invoke('db:getConsultations', customerId),
    addConsultation: (data) => ipcRenderer.invoke('db:addConsultation', data),
    getDashboardStats: () => ipcRenderer.invoke('db:getDashboardStats'),
    getDepletionForecast: () => ipcRenderer.invoke('db:getDepletionForecast'),
    getSalesAnalytics: () => ipcRenderer.invoke('db:getSalesAnalytics'),
    getUsers: () => ipcRenderer.invoke('db:getUsers'),
    addUser: (user) => ipcRenderer.invoke('db:addUser', user),
    resetPin: (id, pin) => ipcRenderer.invoke('db:resetPin', id, pin),
    toggleUserStatus: (id, status) => ipcRenderer.invoke('db:toggleUserStatus', id, status),
    backup: () => ipcRenderer.invoke('db:backup'),
    restore: () => ipcRenderer.invoke('db:restore'),
    getSalesHistory: () => ipcRenderer.invoke('db:getSalesHistory'),
    voidSale: (id) => ipcRenderer.invoke('db:voidSale', id),
    generateZReport: (cashierId) => ipcRenderer.invoke('db:generateZReport', cashierId),
    getExpiryAlerts: () => ipcRenderer.invoke('db:getExpiryAlerts'),
    getStockAlerts: () => ipcRenderer.invoke('db:getStockAlerts')
  },
  auth: {
    needsSetup: () => ipcRenderer.invoke('auth:needsSetup'),
    getSession: () => ipcRenderer.invoke('auth:getSession'),
    bootstrapAdmin: (data) => ipcRenderer.invoke('auth:bootstrapAdmin', data),
    login: (pin) => ipcRenderer.invoke('auth:login', pin),
    logout: () => ipcRenderer.invoke('auth:logout')
  },
  print: {
    receipt: (data) => ipcRenderer.invoke('print:receipt', data),
    getPrinters: () => ipcRenderer.invoke('print:getPrinters'),
    zReport: (data) => ipcRenderer.invoke('print:zReport', data)
  },
  license: {
    checkStatus: () => ipcRenderer.invoke('license:checkStatus'),
    activate: (key) => ipcRenderer.invoke('license:activate', key)
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  window.electron = electronAPI
  window.api = api
}
