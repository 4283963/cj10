export interface WaveformData {
  taskId?: string
  duration: number
  sampleRate: number
  channels: number
  channelNames?: string[]
  waveform: number[][]
  filePath?: string
  totalSamples?: number
}

export interface VideoMetadata {
  id: string
  fileName: string
  filePath: string
  duration: number
  width: number
  height: number
  bitrate: number
  codec: string
  fileSize: number
  thumbnail?: string
  createdAt: number
  waveformTaskId?: string
}

export type TaskStatus = 'pending' | 'processing' | 'completed' | 'failed'

export interface TranscodeTask {
  id: string
  assetId: string
  fileName: string
  status: TaskStatus
  progress: number
  targetFormat: string
  targetResolution?: string
  errorMessage?: string
  createdAt: number
  startedAt?: number
  completedAt?: number
}

export interface IpcResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
}

export interface WaveformSelection {
  startTime: number
  endTime: number
}

export interface WaveformTooltip {
  visible: boolean
  x: number
  y: number
  time: number
}

export type SelectionDragMode = 'create' | 'resize-left' | 'resize-right' | 'move' | 'none'

export interface AppConfig {
  backendUrl: string
}
