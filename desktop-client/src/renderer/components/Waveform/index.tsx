import React, { useEffect, useRef, useState } from 'react'
import { Spin, message } from 'antd'
import WaveSurfer from 'wavesurfer.js'
import './index.css'

interface WaveformProps {
  audioUrl?: string
  audioBuffer?: ArrayBuffer
  height?: number
  waveColor?: string
  progressColor?: string
}

const Waveform: React.FC<WaveformProps> = ({
  audioUrl,
  audioBuffer,
  height = 128,
  waveColor = '#1890ff',
  progressColor = '#52c41a'
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const wavesurferRef = useRef<WaveSurfer | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)

  useEffect(() => {
    if (!containerRef.current) return

    setIsLoading(true)

    const ws = WaveSurfer.create({
      container: containerRef.current,
      height,
      waveColor,
      progressColor,
      cursorColor: '#f5222d',
      barWidth: 2,
      barRadius: 3,
      barGap: 2
    })

    wavesurferRef.current = ws

    ws.on('ready', () => {
      setIsLoading(false)
      setDuration(ws.getDuration())
    })

    ws.on('audioprocess', () => {
      setCurrentTime(ws.getCurrentTime())
    })

    ws.on('play', () => setIsPlaying(true))
    ws.on('pause', () => setIsPlaying(false))
    ws.on('finish', () => setIsPlaying(false))

    ws.on('error', (err) => {
      setIsLoading(false)
      message.error('音频加载失败: ' + err)
    })

    return () => {
      ws.destroy()
      wavesurferRef.current = null
    }
  }, [height, waveColor, progressColor])

  useEffect(() => {
    if (!wavesurferRef.current) return

    if (audioUrl) {
      setIsLoading(true)
      wavesurferRef.current.load(audioUrl)
    } else if (audioBuffer) {
      setIsLoading(true)
      wavesurferRef.current.loadBlob(new Blob([audioBuffer]))
    }
  }, [audioUrl, audioBuffer])

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60)
    const secs = Math.floor(seconds % 60)
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  const togglePlay = () => {
    wavesurferRef.current?.playPause()
  }

  return (
    <div className="waveform-container">
      <div ref={containerRef} className="waveform-canvas">
        {isLoading && (
          <div className="waveform-loading">
            <Spin tip="加载中..." />
          </div>
        )}
      </div>
      <div className="waveform-controls">
        <span className="time-display">{formatTime(currentTime)}</span>
        <button
          className="play-btn"
          onClick={togglePlay}
          disabled={isLoading || duration === 0}
        >
          {isPlaying ? '暂停' : '播放'}
        </button>
        <span className="time-display">{formatTime(duration)}</span>
      </div>
    </div>
  )
}

export default Waveform
