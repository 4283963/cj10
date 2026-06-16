export interface TaskProgressData {
  task_id: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  progress: number
  node_id?: string
  node_name?: string
  output_file?: string
  error?: string
  fileName?: string
  targetFormat?: string
  resolution?: string
  current_time?: number
  duration?: number
  size?: number
  fps?: number
  bitrate?: number
  speed?: number
  updated_at?: string
  started_at?: string
  completed_at?: string
  failed_at?: string
  params?: Record<string, unknown>
}

export interface WsBatchMessage {
  type: 'tasks.progress.batch' | string
  timestamp: number
  count: number
  data: TaskProgressData[]
}

export interface TaskProgressListener {
  (updates: Map<string, TaskProgressData>): void
}

type ListenerMap = Map<number, TaskProgressListener>

const WS_PATH = '/ws/tasks/progress'
const RECONNECT_DELAY_BASE = 1000
const RECONNECT_DELAY_MAX = 15000
const BATCH_TIMEOUT_MS = 16

class TaskProgressWebSocketClient {
  private ws: WebSocket | null = null
  private baseUrl: string = ''
  private listeners: ListenerMap = new Map()
  private listenerIdCounter = 0
  private reconnectAttempts = 0
  private shouldReconnect = true
  private manualClose = false
  private connected = false

  private buffer: Map<string, TaskProgressData> = new Map()
  private rafScheduled = false
  private rafId: number | null = null
  private batchTimerId: number | null = null

  constructor() {
    if (typeof window !== 'undefined') {
      this.baseUrl = this.getDefaultBaseUrl()
    }
  }

  private getDefaultBaseUrl(): string {
    if (typeof window === 'undefined') return ''
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const host = window.location.hostname
    return `${protocol}//${host}:8080`
  }

  setBackendUrl(httpUrl: string) {
    try {
      const url = new URL(httpUrl)
      const wsProtocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      this.baseUrl = `${wsProtocol}//${url.host}`
    } catch {
      this.baseUrl = httpUrl
        .replace(/^https?:\/\//, (match) => (match.includes('https') ? 'wss://' : 'ws://'))
    }
  }

  connect(customUrl?: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.connected && this.ws?.readyState === WebSocket.OPEN) {
        resolve()
        return
      }

      this.manualClose = false
      const url = (customUrl || this.baseUrl) + WS_PATH

      try {
        this.ws = new WebSocket(url)
      } catch (e) {
        reject(e)
        return
      }

      const openHandler = () => {
        this.connected = true
        this.reconnectAttempts = 0
        this.ws?.removeEventListener('open', openHandler)
        this.ws?.removeEventListener('error', errorHandler)
        resolve()
      }

      const errorHandler = (err: Event) => {
        this.ws?.removeEventListener('open', openHandler)
        this.ws?.removeEventListener('error', errorHandler)
        reject(err)
      }

      this.ws.addEventListener('open', openHandler)
      this.ws.addEventListener('error', errorHandler)

      this.ws.addEventListener('message', this.handleMessage.bind(this))
      this.ws.addEventListener('close', this.handleClose.bind(this))
      this.ws.addEventListener('error', this.handleError.bind(this))
    })
  }

  disconnect() {
    this.manualClose = true
    this.shouldReconnect = false
    this.clearAllTimers()
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
    this.connected = false
  }

  private handleMessage(event: MessageEvent) {
    try {
      const message: WsBatchMessage = JSON.parse(event.data)

      if (message.type === 'tasks.progress.batch' && Array.isArray(message.data)) {
        for (const update of message.data) {
          if (update?.task_id) {
            this.buffer.set(update.task_id, update)
          }
        }
        this.scheduleFlush()
      }
    } catch (e) {
      console.error('[WS] Failed to parse message:', e)
    }
  }

  private scheduleFlush() {
    if (this.rafScheduled) return

    this.rafScheduled = true

    const hasRAF = typeof requestAnimationFrame !== 'undefined'
    if (hasRAF) {
      this.rafId = requestAnimationFrame(() => this.flush())
    } else {
      this.batchTimerId = setTimeout(() => this.flush(), BATCH_TIMEOUT_MS) as unknown as number
    }
  }

  private flush() {
    this.rafScheduled = false
    this.rafId = null
    this.batchTimerId = null

    if (this.buffer.size === 0) return

    const snapshot = new Map(this.buffer)
    this.buffer.clear()

    this.notifyListeners(snapshot)
  }

  private notifyListeners(updates: Map<string, TaskProgressData>) {
    if (this.listeners.size === 0) return

    for (const listener of this.listeners.values()) {
      try {
        listener(updates)
      } catch (e) {
        console.error('[WS] Listener error:', e)
      }
    }
  }

  private handleClose(_event: CloseEvent) {
    this.connected = false
    this.clearAllTimers()

    if (!this.manualClose && this.shouldReconnect) {
      this.scheduleReconnect()
    }
  }

  private handleError(_event: Event) {}

  private scheduleReconnect() {
    const delay = Math.min(
      RECONNECT_DELAY_BASE * Math.pow(2, this.reconnectAttempts),
      RECONNECT_DELAY_MAX
    )
    this.reconnectAttempts++

    setTimeout(() => {
      if (!this.manualClose && this.shouldReconnect) {
        this.connect().catch(() => {})
      }
    }, delay)
  }

  private clearAllTimers() {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId)
    }
    if (this.batchTimerId !== null) {
      clearTimeout(this.batchTimerId)
    }
    this.rafScheduled = false
    this.rafId = null
    this.batchTimerId = null
  }

  subscribe(listener: TaskProgressListener): () => void {
    const id = ++this.listenerIdCounter
    this.listeners.set(id, listener)

    return () => {
      this.listeners.delete(id)
    }
  }

  getListenerCount(): number {
    return this.listeners.size
  }

  isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN
  }

  forceFlush() {
    this.flush()
  }
}

export const taskProgressWs = new TaskProgressWebSocketClient()
export default taskProgressWs
