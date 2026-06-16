import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import path from 'path'
import fs from 'fs'
import { IPC_CHANNELS, DEFAULT_CONFIG } from '../shared/constants'
import type { VideoMetadata, IpcResponse, AppConfig } from '../shared/types'

let mainWindow: BrowserWindow | null = null
let appConfig: AppConfig = { ...DEFAULT_CONFIG }

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'CJ10 Media Manager',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2)
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

ipcMain.handle(
  IPC_CHANNELS.GET_VIDEO_METADATA,
  async (event, filePath: string): Promise<IpcResponse<VideoMetadata>> => {
    try {
      const stats = fs.statSync(filePath)
      const fileName = path.basename(filePath)

      const metadata: VideoMetadata = {
        id: generateId(),
        fileName,
        filePath,
        duration: 0,
        width: 0,
        height: 0,
        bitrate: 0,
        codec: '未知',
        fileSize: stats.size,
        createdAt: Date.now()
      }

      return { success: true, data: metadata }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '获取视频元数据失败'
      }
    }
  }
)

ipcMain.handle(
  IPC_CHANNELS.OPEN_FILE_DIALOG,
  async (event, options?: Electron.OpenDialogOptions): Promise<IpcResponse<string[]>> => {
    try {
      const result = await dialog.showOpenDialog(mainWindow!, {
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: '视频文件', extensions: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v', 'flv'] },
          { name: '所有文件', extensions: ['*'] }
        ],
        ...options
      })

      if (result.canceled) {
        return { success: true, data: [] }
      }

      return { success: true, data: result.filePaths }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '打开文件对话框失败'
      }
    }
  }
)

ipcMain.handle(
  IPC_CHANNELS.READ_FILE,
  async (event, filePath: string): Promise<IpcResponse<ArrayBuffer>> => {
    try {
      const buffer = fs.readFileSync(filePath)
      return { success: true, data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '读取文件失败'
      }
    }
  }
)

ipcMain.handle(
  IPC_CHANNELS.GET_APP_CONFIG,
  async (): Promise<IpcResponse<AppConfig>> => {
    return { success: true, data: appConfig }
  }
)

ipcMain.handle(
  IPC_CHANNELS.SET_APP_CONFIG,
  async (event, config: Partial<AppConfig>): Promise<IpcResponse<AppConfig>> => {
    appConfig = { ...appConfig, ...config }
    return { success: true, data: appConfig }
  }
)

ipcMain.handle(
  IPC_CHANNELS.GET_THUMBNAIL,
  async (event, filePath: string): Promise<IpcResponse<string | null>> => {
    return { success: true, data: null }
  }
)

ipcMain.handle(
  IPC_CHANNELS.GET_AUDIO_BUFFER,
  async (event, filePath: string): Promise<IpcResponse<ArrayBuffer | null>> => {
    try {
      const buffer = fs.readFileSync(filePath)
      return { success: true, data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : '读取音频失败'
      }
    }
  }
)
