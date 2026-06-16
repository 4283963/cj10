import React, { useEffect, useRef, useState, useCallback } from 'react'
import type { WaveformData, WaveformSelection, WaveformTooltip, SelectionDragMode } from '../../../shared/types'
import { formatDuration } from '../../utils/format'
import './index.css'

interface SelectableWaveformProps {
  waveformData: WaveformData
  onSelectionChange?: (selection: WaveformSelection | null) => void
  onSelectionConfirm?: (selection: WaveformSelection) => void
  height?: number
  waveColor?: string
  selectionColor?: string
  backgroundColor?: string
  gridColor?: string
  cursorColor?: string
}

const SelectableWaveform: React.FC<SelectableWaveformProps> = ({
  waveformData,
  onSelectionChange,
  onSelectionConfirm,
  height = 200,
  waveColor = '#1890ff',
  selectionColor = 'rgba(24, 144, 255, 0.3)',
  backgroundColor = '#000000',
  gridColor = 'rgba(255, 255, 255, 0.1)',
  cursorColor = '#ff4d4f'
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const animationFrameRef = useRef<number | null>(null)
  const isDraggingRef = useRef(false)

  const [selection, setSelection] = useState<WaveformSelection | null>(null)
  const [tooltip, setTooltip] = useState<WaveformTooltip>({
    visible: false,
    x: 0,
    y: 0,
    time: 0
  })
  const [dragMode, setDragMode] = useState<SelectionDragMode>('none')
  const [dragStartX, setDragStartX] = useState(0)
  const [dragStartSelection, setDragStartSelection] = useState<WaveformSelection | null>(null)

  const { duration, channels, waveform } = waveformData
  const channelHeight = height / channels
  const resizeHandleWidth = 8

  const getTimeFromX = useCallback((x: number): number => {
    if (!canvasRef.current) return 0
    const rect = canvasRef.current.getBoundingClientRect()
    const relativeX = Math.max(0, Math.min(x - rect.left, rect.width))
    return (relativeX / rect.width) * duration
  }, [duration])

  const getXFromTime = useCallback((time: number): number => {
    if (!canvasRef.current) return 0
    const rect = canvasRef.current.getBoundingClientRect()
    return (time / duration) * rect.width
  }, [duration])

  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    const width = rect.width
    const actualWidth = width * dpr
    const actualHeight = height * dpr

    if (canvas.width !== actualWidth || canvas.height !== actualHeight) {
      canvas.width = actualWidth
      canvas.height = actualHeight
    }

    ctx.scale(dpr, dpr)

    ctx.fillStyle = backgroundColor
    ctx.fillRect(0, 0, width, height)

    ctx.strokeStyle = gridColor
    ctx.lineWidth = 1

    const timeStep = duration > 60 ? 10 : duration > 30 ? 5 : 1
    for (let t = 0; t <= duration; t += timeStep) {
      const x = (t / duration) * width
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
      ctx.stroke()
    }

    for (let c = 0; c < channels; c++) {
      const channelY = c * channelHeight
      const centerY = channelY + channelHeight / 2

      ctx.strokeStyle = gridColor
      ctx.beginPath()
      ctx.moveTo(0, centerY)
      ctx.lineTo(width, centerY)
      ctx.stroke()

      const channelData = waveform[c] || []
      const samplesPerPixel = Math.max(1, Math.floor(channelData.length / width))

      ctx.fillStyle = waveColor
      ctx.beginPath()

      for (let x = 0; x < width; x++) {
        const startSample = x * samplesPerPixel
        const endSample = Math.min(startSample + samplesPerPixel, channelData.length)

        let peak = 0

        for (let i = startSample; i < endSample; i++) {
          const value = channelData[i] || 0
          if (value > peak) peak = value
        }

        const barHeight = Math.max(1, peak * channelHeight * 0.9)
        const barTop = centerY - barHeight / 2

        ctx.fillRect(x, barTop, 1, barHeight)
      }
    }

    if (selection) {
      const startX = getXFromTime(selection.startTime)
      const endX = getXFromTime(selection.endTime)

      ctx.fillStyle = selectionColor
      ctx.fillRect(startX, 0, endX - startX, height)

      ctx.strokeStyle = cursorColor
      ctx.lineWidth = 2

      ctx.beginPath()
      ctx.moveTo(startX, 0)
      ctx.lineTo(startX, height)
      ctx.stroke()

      ctx.beginPath()
      ctx.moveTo(endX, 0)
      ctx.lineTo(endX, height)
      ctx.stroke()

      ctx.fillStyle = cursorColor
      ctx.fillRect(startX - 4, 0, 8, height)
      ctx.fillRect(endX - 4, 0, 8, height)
    }

    if (tooltip.visible && canvasRef.current) {
      const canvasRect = canvasRef.current.getBoundingClientRect()
      const cursorX = tooltip.x - canvasRect.left

      ctx.strokeStyle = cursorColor
      ctx.lineWidth = 1
      ctx.setLineDash([5, 5])
      ctx.beginPath()
      ctx.moveTo(cursorX, 0)
      ctx.lineTo(cursorX, height)
      ctx.stroke()
      ctx.setLineDash([])
    }

    animationFrameRef.current = requestAnimationFrame(drawWaveform)
  }, [waveformData, height, channels, channelHeight, waveColor, selectionColor, backgroundColor, gridColor, cursorColor, duration, waveform, selection, tooltip, getXFromTime])

  useEffect(() => {
    animationFrameRef.current = requestAnimationFrame(drawWaveform)
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [drawWaveform])

  const getDragModeAtPosition = useCallback((clientX: number): SelectionDragMode => {
    if (!canvasRef.current || !selection) return 'create'

    const rect = canvasRef.current.getBoundingClientRect()
    const x = clientX - rect.left

    const startX = getXFromTime(selection.startTime)
    const endX = getXFromTime(selection.endTime)

    if (Math.abs(x - startX) <= resizeHandleWidth) {
      return 'resize-left'
    } else if (Math.abs(x - endX) <= resizeHandleWidth) {
      return 'resize-right'
    } else if (x > startX && x < endX) {
      return 'move'
    }

    return 'create'
  }, [selection, getXFromTime])

  const getCursorStyle = useCallback((mode: SelectionDragMode): string => {
    switch (mode) {
      case 'resize-left':
      case 'resize-right':
        return 'ew-resize'
      case 'move':
        return 'grab'
      default:
        return 'crosshair'
    }
  }, [])

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return

    const mode = getDragModeAtPosition(e.clientX)
    setDragMode(mode)
    setDragStartX(e.clientX)
    isDraggingRef.current = true

    if (mode === 'create') {
      const time = getTimeFromX(e.clientX)
      const newSelection: WaveformSelection = {
        startTime: time,
        endTime: time
      }
      setSelection(newSelection)
      setDragStartSelection(newSelection)
      onSelectionChange?.(newSelection)
    } else if (mode === 'move' || mode === 'resize-left' || mode === 'resize-right') {
      setDragStartSelection(selection)
    }
  }, [getDragModeAtPosition, getTimeFromX, selection, onSelectionChange])

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return

    const time = getTimeFromX(e.clientX)
    const rect = canvasRef.current.getBoundingClientRect()

    setTooltip({
      visible: true,
      x: e.clientX,
      y: rect.top,
      time
    })

    if (!isDraggingRef.current) {
      const mode = getDragModeAtPosition(e.clientX)
      if (containerRef.current) {
        containerRef.current.style.cursor = getCursorStyle(mode)
      }
      return
    }

    if (!dragStartSelection) return

    const deltaX = e.clientX - dragStartX
    const deltaTime = (deltaX / rect.width) * duration

    let newSelection: WaveformSelection

    switch (dragMode) {
      case 'create':
        newSelection = {
          startTime: Math.min(dragStartSelection.startTime, time),
          endTime: Math.max(dragStartSelection.startTime, time)
        }
        break

      case 'resize-left':
        newSelection = {
          startTime: Math.max(0, Math.min(dragStartSelection.endTime - 0.1, dragStartSelection.startTime + deltaTime)),
          endTime: dragStartSelection.endTime
        }
        break

      case 'resize-right':
        newSelection = {
          startTime: dragStartSelection.startTime,
          endTime: Math.min(duration, Math.max(dragStartSelection.startTime + 0.1, dragStartSelection.endTime + deltaTime))
        }
        break

      case 'move':
        const selectionDuration = dragStartSelection.endTime - dragStartSelection.startTime
        let newStartTime = dragStartSelection.startTime + deltaTime
        newStartTime = Math.max(0, Math.min(duration - selectionDuration, newStartTime))
        newSelection = {
          startTime: newStartTime,
          endTime: newStartTime + selectionDuration
        }
        break

      default:
        return
    }

    setSelection(newSelection)
    onSelectionChange?.(newSelection)
  }, [getTimeFromX, dragMode, dragStartX, dragStartSelection, duration, isDraggingRef, getDragModeAtPosition, getCursorStyle, onSelectionChange])

  const handleMouseUp = useCallback(() => {
    isDraggingRef.current = false
    setDragMode('none')

    if (selection && selection.endTime - selection.startTime > 0.1) {
      onSelectionConfirm?.(selection)
    }
  }, [selection, onSelectionConfirm])

  const handleMouseLeave = useCallback(() => {
    setTooltip(prev => ({ ...prev, visible: false }))
    if (isDraggingRef.current) {
      isDraggingRef.current = false
      setDragMode('none')
      if (selection && selection.endTime - selection.startTime > 0.1) {
        onSelectionConfirm?.(selection)
      }
    }
  }, [selection, onSelectionConfirm])

  const clearSelection = useCallback(() => {
    setSelection(null)
    onSelectionChange?.(null)
  }, [onSelectionChange])

  return (
    <div className="selectable-waveform" ref={containerRef}>
      <canvas
        ref={canvasRef}
        className="waveform-canvas"
        style={{ width: '100%', height: `${height}px` }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
      />

      {tooltip.visible && (
        <div
          className="waveform-tooltip"
          style={{
            left: tooltip.x + 10,
            top: tooltip.y - 30
          }}
        >
          {formatDuration(tooltip.time)}
        </div>
      )}

      {selection && (
        <div className="waveform-selection-info">
          <span>选区: {formatDuration(selection.startTime)} - {formatDuration(selection.endTime)}</span>
          <span className="selection-duration">
            时长: {formatDuration(selection.endTime - selection.startTime)}
          </span>
          <button className="clear-selection-btn" onClick={clearSelection}>
            清除选区
          </button>
        </div>
      )}
    </div>
  )
}

export default SelectableWaveform
