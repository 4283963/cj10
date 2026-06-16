import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS } from '../shared/constants'
import type { VideoMetadata, IpcResponse, AppConfig, TranscodeTask } from '../shared/types'

const electronAPI = {
  getVideoMetadata: (filePath: string): Promise<IpcResponse<VideoMetadata>> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_VIDEO_METADATA, filePath),

  readFile: (filePath: string): Promise<IpcResponse<ArrayBuffer>> =>
    ipcRenderer.invoke(IPC_CHANNELS.READ_FILE, filePath),

  openFileDialog: (options?: Electron.OpenDialogOptions): Promise<IpcResponse<string[]>> =>
    ipcRenderer.invoke(IPC_CHANNELS.OPEN_FILE_DIALOG, options),

  getAppConfig: (): Promise<IpcResponse<AppConfig>> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_APP_CONFIG),

  setAppConfig: (config: Partial<AppConfig>): Promise<IpcResponse<AppConfig>> =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_APP_CONFIG, config),

  getThumbnail: (filePath: string): Promise<IpcResponse<string | null>> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_THUMBNAIL, filePath),

  getAudioBuffer: (filePath: string): Promise<IpcResponse<ArrayBuffer | null>> =>
    ipcRenderer.invoke(IPC_CHANNELS.GET_AUDIO_BUFFER, filePath)
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)

export type ElectronAPI = typeof electronAPI
