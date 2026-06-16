import axios, { AxiosInstance } from 'axios'
import type { VideoMetadata, TranscodeTask, WaveformData } from '../../shared/types'
import { DEFAULT_CONFIG } from '../../shared/constants'

let backendUrl = DEFAULT_CONFIG.backendUrl

export const setBackendUrl = (url: string) => {
  backendUrl = url
}

export const getBackendUrl = () => backendUrl

export interface ApiResult<T = unknown> {
  code: number
  message: string
  data: T
}

export interface PageResult<T> {
  total: number
  pageNum: number
  pageSize: number
  list: T[]
}

export interface TaskVO {
  id: string
  fileName: string
  fileSize: number
  sourcePath: string
  targetFormat: string
  resolution: string
  bitrate: number
  status: string
  statusDesc: string
  progress: number
  createdAt: string
  startedAt?: string
  finishedAt?: string
  workerNodeId?: string
  outputPath?: string
  errorMessage?: string
}

const createApiClient = (): AxiosInstance => {
  return axios.create({
    baseURL: backendUrl,
    timeout: 30000,
    headers: {
      'Content-Type': 'application/json'
    }
  })
}

const handleResponse = <T>(response: { data: ApiResult<T> }): T => {
  if (response.data.code === 200 || response.data.code === 0) {
    return response.data.data
  }
  throw new Error(response.data.message || '请求失败')
}

export const taskApi = {
  getTasks: async (pageNum = 1, pageSize = 20, status?: string, keyword?: string): Promise<PageResult<TaskVO>> => {
    const client = createApiClient()
    const params: Record<string, unknown> = { pageNum, pageSize }
    if (status) params.status = status
    if (keyword) params.keyword = keyword
    const response = await client.get<ApiResult<PageResult<TaskVO>>>('/api/tasks', { params })
    return handleResponse(response)
  },

  getTaskById: async (id: string): Promise<TaskVO> => {
    const client = createApiClient()
    const response = await client.get<ApiResult<TaskVO>>(`/api/tasks/${id}`)
    return handleResponse(response)
  },

  getTaskStatus: async (id: string): Promise<TaskVO> => {
    const client = createApiClient()
    const response = await client.get<ApiResult<TaskVO>>(`/api/tasks/${id}/status`)
    return handleResponse(response)
  },

  createTask: async (params: {
    fileName: string
    fileSize?: number
    sourcePath: string
    targetFormat?: string
    resolution?: string
    bitrate?: number
  }): Promise<TaskVO> => {
    const client = createApiClient()
    const response = await client.post<ApiResult<TaskVO>>('/api/tasks', params)
    return handleResponse(response)
  },

  getTaskStatistics: async (): Promise<Record<string, number>> => {
    const client = createApiClient()
    const response = await client.get<ApiResult<Record<string, number>>>('/api/tasks/statistics')
    return handleResponse(response)
  }
}

export const nodeApi = {
  getNodes: async (): Promise<Array<Record<string, unknown>>> => {
    const client = createApiClient()
    const response = await client.get<ApiResult<Array<Record<string, unknown>>>>('/api/nodes')
    return handleResponse(response)
  },

  getOnlineNodes: async (): Promise<Array<Record<string, unknown>>> => {
    const client = createApiClient()
    const response = await client.get<ApiResult<Array<Record<string, unknown>>>>('/api/nodes/online')
    return handleResponse(response)
  }
}

export const convertTaskVOToTranscodeTask = (vo: TaskVO): TranscodeTask => {
  const statusMap: Record<string, TranscodeTask['status']> = {
    'PENDING': 'pending',
    'PROCESSING': 'processing',
    'COMPLETED': 'completed',
    'FAILED': 'failed'
  }

  return {
    id: vo.id,
    assetId: '',
    fileName: vo.fileName,
    status: statusMap[vo.status] || 'pending',
    progress: vo.progress || 0,
    targetFormat: vo.targetFormat || '',
    targetResolution: vo.resolution,
    errorMessage: vo.errorMessage,
    createdAt: vo.createdAt ? new Date(vo.createdAt).getTime() : Date.now(),
    startedAt: vo.startedAt ? new Date(vo.startedAt).getTime() : undefined,
    completedAt: vo.finishedAt ? new Date(vo.finishedAt).getTime() : undefined
  }
}

export const assetApi = {
  getAssets: async (): Promise<VideoMetadata[]> => {
    const client = createApiClient()
    const response = await client.get('/api/assets')
    return response.data
  },

  getAssetById: async (id: string): Promise<VideoMetadata> => {
    const client = createApiClient()
    const response = await client.get(`/api/assets/${id}`)
    return response.data
  },

  uploadAsset: async (file: File, metadata: Partial<VideoMetadata>): Promise<VideoMetadata> => {
    const client = createApiClient()
    const formData = new FormData()
    formData.append('file', file)
    formData.append('metadata', JSON.stringify(metadata))
    const response = await client.post('/api/assets/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data'
      }
    })
    return response.data
  },

  deleteAsset: async (id: string): Promise<void> => {
    const client = createApiClient()
    await client.delete(`/api/assets/${id}`)
  }
}

export const waveformApi = {
  getWaveform: async (taskId: string): Promise<WaveformData> => {
    const client = createApiClient()
    const response = await client.get<ApiResult<WaveformData>>(`/api/waveform/${taskId}`)
    return handleResponse(response)
  }
}

export const previewApi = {
  getPreviewUrl: (taskId: string, start: number, end: number): string => {
    return `${backendUrl}/api/assets/${taskId}/preview?start=${start}&end=${end}`
  }
}
