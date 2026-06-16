import axios, { AxiosInstance } from 'axios'
import type { WaveformData } from '../../shared/types'
import { DEFAULT_CONFIG } from '../../shared/constants'
import type { ApiResult } from './api'

let backendUrl = DEFAULT_CONFIG.backendUrl

export const setWaveformBackendUrl = (url: string) => {
  backendUrl = url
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

export const waveformApi = {
  getWaveform: async (taskId: string): Promise<WaveformData> => {
    const client = createApiClient()
    const response = await client.get<ApiResult<WaveformData>>(`/api/waveform/${taskId}`)
    return handleResponse(response)
  },

  getSlicePreview: async (taskId: string, startTime: number, duration: number): Promise<string> => {
    const client = createApiClient()
    const response = await client.get(`/api/preview/slice`, {
      params: {
        taskId,
        startTime,
        duration
      },
      responseType: 'blob'
    })

    const contentType = typeof response.headers['content-type'] === 'string'
      ? response.headers['content-type']
      : 'video/mp4'
    const blob = new Blob([response.data], { type: contentType })
    return URL.createObjectURL(blob)
  }
}
