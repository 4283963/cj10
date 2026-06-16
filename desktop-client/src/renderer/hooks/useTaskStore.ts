import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import type { TranscodeTask, TaskStatus } from '../../shared/types'
import { taskProgressWs, type TaskProgressData } from '../services/taskProgressWs'
import { taskApi, convertTaskVOToTranscodeTask } from '../services/api'

interface TaskStoreSnapshot {
  tasks: TranscodeTask[]
  stats: {
    total: number
    pending: number
    processing: number
    completed: number
    failed: number
  }
  version: number
}

const STATUS_MAP: Record<string, TaskStatus> = {
  pending: 'pending',
  processing: 'processing',
  completed: 'completed',
  failed: 'failed',
  cancelled: 'failed',
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
}

function normalizeStatus(s: string | undefined | null): TaskStatus {
  if (!s) return 'pending'
  return STATUS_MAP[s] || 'pending'
}

function mergeProgressToTask(task: TranscodeTask, data: TaskProgressData): TranscodeTask {
  const newStatus = normalizeStatus(data.status)
  const progress = typeof data.progress === 'number' ? Math.min(100, Math.max(0, data.progress)) : task.progress

  let startedAt = task.startedAt
  let completedAt = task.completedAt

  if (newStatus === 'processing' && !startedAt) {
    startedAt = data.started_at ? new Date(data.started_at).getTime() : Date.now()
  }
  if (newStatus === 'completed' || newStatus === 'failed') {
    completedAt = data.completed_at || data.failed_at
      ? new Date(data.completed_at || data.failed_at!).getTime()
      : Date.now()
  }

  return {
    ...task,
    id: data.task_id || task.id,
    status: newStatus,
    progress,
    fileName: data.fileName || task.fileName,
    targetFormat: data.targetFormat || task.targetFormat,
    targetResolution: data.resolution || task.targetResolution,
    errorMessage: data.error || task.errorMessage,
    startedAt,
    completedAt,
  }
}

export function useTaskStore(initialTasks: TranscodeTask[] = []) {
  const taskMapRef = useRef<Map<string, TranscodeTask>>(new Map())
  const [, setTick] = useState(0)
  const statsCacheRef = useRef<TaskStoreSnapshot['stats'] | null>(null)
  const versionRef = useRef(0)
  const wsConnectedRef = useRef(false)

  const forceRender = useCallback(() => {
    setTick(t => (t + 1) & 0xffff)
  }, [])

  useEffect(() => {
    for (const task of initialTasks) {
      taskMapRef.current.set(task.id, task)
    }
    statsCacheRef.current = null
  }, [])

  useEffect(() => {
    if (wsConnectedRef.current) return

    const initWs = async () => {
      try {
        await taskProgressWs.connect()
        wsConnectedRef.current = true
      } catch {
        wsConnectedRef.current = false
      }
    }
    initWs()

    const unsubscribe = taskProgressWs.subscribe((updates) => {
      if (updates.size === 0) return

      let changed = false
      for (const [taskId, data] of updates) {
        const existing = taskMapRef.current.get(taskId)
        if (existing) {
          const newProgress = typeof data.progress === 'number'
            ? Math.min(100, Math.max(0, data.progress))
            : existing.progress
          const newStatus = normalizeStatus(data.status)

          const shouldUpdate =
            existing.progress !== newProgress ||
            existing.status !== newStatus ||
            !!data.error !== !!existing.errorMessage

          if (shouldUpdate) {
            taskMapRef.current.set(taskId, mergeProgressToTask(existing, data))
            changed = true
          }
        }
      }

      if (changed) {
        statsCacheRef.current = null
        versionRef.current++
        forceRender()
      }
    })

    const pollInterval = setInterval(async () => {
      if (taskMapRef.current.size === 0) return

      const processingTasks = Array.from(taskMapRef.current.values()).filter(
        t => t.status === 'processing' || t.status === 'pending'
      )
      if (processingTasks.length === 0) return

      try {
        const result = await taskApi.getTasks(1, 50)
        if (result?.list) {
          let changed = false
          for (const vo of result.list) {
            const converted = convertTaskVOToTranscodeTask(vo)
            const existing = taskMapRef.current.get(converted.id)
            if (existing) {
              if (
                existing.progress !== converted.progress ||
                existing.status !== converted.status ||
                existing.errorMessage !== converted.errorMessage
              ) {
                taskMapRef.current.set(converted.id, converted)
                changed = true
              }
            } else {
              taskMapRef.current.set(converted.id, converted)
              changed = true
            }
          }
          if (changed) {
            statsCacheRef.current = null
            versionRef.current++
            forceRender()
          }
        }
      } catch {
      }
    }, 3000)

    return () => {
      unsubscribe()
      clearInterval(pollInterval)
    }
  }, [forceRender])

  const getTasks = useCallback((): TranscodeTask[] => {
    return Array.from(taskMapRef.current.values()).sort((a, b) => b.createdAt - a.createdAt)
  }, [])

  const getTaskById = useCallback((id: string): TranscodeTask | undefined => {
    return taskMapRef.current.get(id)
  }, [])

  const addTask = useCallback((task: TranscodeTask) => {
    taskMapRef.current.set(task.id, task)
    statsCacheRef.current = null
    versionRef.current++
    forceRender()
  }, [forceRender])

  const updateTask = useCallback((id: string, patch: Partial<TranscodeTask>) => {
    const existing = taskMapRef.current.get(id)
    if (existing) {
      taskMapRef.current.set(id, { ...existing, ...patch })
      statsCacheRef.current = null
      versionRef.current++
      forceRender()
    }
  }, [forceRender])

  const batchUpdateTasks = useCallback((patches: Array<{ id: string; patch: Partial<TranscodeTask> }>) => {
    let changed = false
    for (const { id, patch } of patches) {
      const existing = taskMapRef.current.get(id)
      if (existing) {
        taskMapRef.current.set(id, { ...existing, ...patch })
        changed = true
      }
    }
    if (changed) {
      statsCacheRef.current = null
      versionRef.current++
      forceRender()
    }
  }, [forceRender])

  const removeTask = useCallback((id: string) => {
    if (taskMapRef.current.has(id)) {
      taskMapRef.current.delete(id)
      statsCacheRef.current = null
      versionRef.current++
      forceRender()
    }
  }, [forceRender])

  const setTasks = useCallback((tasks: TranscodeTask[]) => {
    taskMapRef.current.clear()
    for (const t of tasks) {
      taskMapRef.current.set(t.id, t)
    }
    statsCacheRef.current = null
    versionRef.current++
    forceRender()
  }, [forceRender])

  const stats = useMemo<TaskStoreSnapshot['stats']>(() => {
    if (statsCacheRef.current) {
      return statsCacheRef.current
    }

    let pending = 0
    let processing = 0
    let completed = 0
    let failed = 0

    for (const task of taskMapRef.current.values()) {
      switch (task.status) {
        case 'pending': pending++; break
        case 'processing': processing++; break
        case 'completed': completed++; break
        case 'failed': failed++; break
      }
    }

    const result = {
      total: taskMapRef.current.size,
      pending,
      processing,
      completed,
      failed,
    }
    statsCacheRef.current = result
    return result
  }, [])

  return {
    tasks: getTasks(),
    stats,
    version: versionRef.current,
    getTaskById,
    addTask,
    updateTask,
    batchUpdateTasks,
    removeTask,
    setTasks,
  }
}

export default useTaskStore
