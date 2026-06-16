import React, { useRef, useState, useEffect, useCallback } from 'react'
import { Slider, Button, Space, Tooltip } from 'antd'
import {
  PlayCircleOutlined,
  PauseCircleOutlined,
  MutedOutlined,
  SoundOutlined,
  ReloadOutlined,
  FullscreenOutlined
} from '@ant-design/icons'
import { formatDuration } from '../../utils/format'
import './index.css'

interface VideoPreviewPlayerProps {
  src: string
  autoPlay?: boolean
  onEnded?: () => void
  onLoadedMetadata?: (duration: number) => void
}

const VideoPreviewPlayer: React.FC<VideoPreviewPlayerProps> = ({
  src,
  autoPlay = false,
  onEnded,
  onLoadedMetadata
}) => {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(1)
  const [isMuted, setIsMuted] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    const handleLoadedMetadata = () => {
      setDuration(video.duration)
      setIsLoading(false)
      onLoadedMetadata?.(video.duration)
      if (autoPlay) {
        video.play().catch(() => setIsPlaying(false))
      }
    }

    const handleTimeUpdate = () => {
      setCurrentTime(video.currentTime)
    }

    const handlePlay = () => setIsPlaying(true)
    const handlePause = () => setIsPlaying(false)
    const handleEnded = () => {
      setIsPlaying(false)
      onEnded?.()
    }
    const handleWaiting = () => setIsLoading(true)
    const handleCanPlay = () => setIsLoading(false)

    video.addEventListener('loadedmetadata', handleLoadedMetadata)
    video.addEventListener('timeupdate', handleTimeUpdate)
    video.addEventListener('play', handlePlay)
    video.addEventListener('pause', handlePause)
    video.addEventListener('ended', handleEnded)
    video.addEventListener('waiting', handleWaiting)
    video.addEventListener('canplay', handleCanPlay)

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata)
      video.removeEventListener('timeupdate', handleTimeUpdate)
      video.removeEventListener('play', handlePlay)
      video.removeEventListener('pause', handlePause)
      video.removeEventListener('ended', handleEnded)
      video.removeEventListener('waiting', handleWaiting)
      video.removeEventListener('canplay', handleCanPlay)
    }
  }, [src, autoPlay, onEnded, onLoadedMetadata])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.volume = volume
  }, [volume])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = isMuted
  }, [isMuted])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return

    if (isPlaying) {
      video.pause()
    } else {
      video.play().catch(() => {})
    }
  }, [isPlaying])

  const handleSeek = useCallback((value: number) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = value
    setCurrentTime(value)
  }, [])

  const handleVolumeChange = useCallback((value: number) => {
    setVolume(value)
    if (value > 0 && isMuted) {
      setIsMuted(false)
    }
  }, [isMuted])

  const toggleMute = useCallback(() => {
    setIsMuted(prev => !prev)
  }, [])

  const handleReload = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    setIsLoading(true)
    video.load()
    setCurrentTime(0)
    setIsPlaying(false)
  }, [])

  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current
    if (!container) return

    if (!document.fullscreenElement) {
      container.requestFullscreen().catch(() => {})
    } else {
      document.exitFullscreen().catch(() => {})
    }
  }, [])

  return (
    <div className="video-preview-player" ref={containerRef}>
      <div className="video-container">
        <video
          ref={videoRef}
          src={src}
          className="video-element"
          onClick={togglePlay}
          playsInline
        />

        {isLoading && (
          <div className="video-loading-overlay">
            <div className="loading-spinner" />
            <span className="loading-text">加载中...</span>
          </div>
        )}

        {!isPlaying && !isLoading && (
          <div className="video-play-overlay" onClick={togglePlay}>
            <PlayCircleOutlined className="play-button" />
          </div>
        )}
      </div>

      <div className="video-controls">
        <div className="progress-section">
          <span className="time-display">{formatDuration(currentTime)}</span>
          <Slider
            className="progress-slider"
            min={0}
            max={duration || 100}
            step={0.1}
            value={currentTime}
            onChange={handleSeek}
            tooltip={{ formatter: (value) => formatDuration(value || 0) }}
          />
          <span className="time-display">{formatDuration(duration)}</span>
        </div>

        <div className="control-buttons">
          <Space size="small">
            <Tooltip title={isPlaying ? '暂停' : '播放'}>
              <Button
                type="text"
                icon={isPlaying ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                onClick={togglePlay}
                className="control-btn"
              />
            </Tooltip>

            <Tooltip title="重新播放">
              <Button
                type="text"
                icon={<ReloadOutlined />}
                onClick={handleReload}
                className="control-btn"
              />
            </Tooltip>

            <div className="volume-control">
              <Tooltip title={isMuted ? '取消静音' : '静音'}>
                <Button
                  type="text"
                  icon={isMuted || volume === 0 ? <MutedOutlined /> : <SoundOutlined />}
                  onClick={toggleMute}
                  className="control-btn"
                />
              </Tooltip>
              <Slider
                className="volume-slider"
                min={0}
                max={1}
                step={0.01}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                tooltip={{ formatter: (value) => `${Math.round((value || 0) * 100)}%` }}
              />
            </div>

            <Tooltip title="全屏">
              <Button
                type="text"
                icon={<FullscreenOutlined />}
                onClick={toggleFullscreen}
                className="control-btn"
              />
            </Tooltip>
          </Space>
        </div>
      </div>
    </div>
  )
}

export default VideoPreviewPlayer
