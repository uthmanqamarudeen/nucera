import fs from 'fs'
import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'

// Setup database
import { getDb, setupDb } from './db.js'
import { setupPrinter } from './print.js'
import { setupLicense } from './license.js'

function verifyAsar() {
  if (app.isPackaged) {
    if (!__dirname.includes('app.asar')) {
      dialog.showErrorBox('Security Violation', 'Application integrity check failed. Tampering detected.')
      app.quit()
      process.exit(1)
    }
  }
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/preload.js'),
      sandbox: false
    }
  })

  mainWindow.maximize()

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
    if (is.dev) {
      mainWindow.webContents.openDevTools()
    }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  verifyAsar()
  electronApp.setAppUserModelId('com.glamourstudios.nucera')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  try {
    setupDb()
    setupLicense(getDb())
    setupPrinter()
    createWindow()
  } catch (err) {
    console.error('Fatal startup error:', err)
    dialog.showErrorBox('Startup Error', err?.message || 'Failed to initialize application.')
    app.quit()
  }

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
