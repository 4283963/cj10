import React from 'react'
import { Card, Tag, Button, Space } from 'antd'
import { PlayCircleOutlined, DeleteOutlined, ThunderboltOutlined, SoundOutlined } from '@ant-design/icons'
import type { VideoMetadata } from '../../../shared/types'
import { formatFileSize, formatDuration } from '../../utils/format'
import './index.css'

interface AssetCardProps {
  asset: VideoMetadata
  onDelete: (id: string) => void
  onTranscode: (asset: VideoMetadata) => void
  onPreview?: (asset: VideoMetadata) => void
  onViewWaveform?: (asset: VideoMetadata) => void
}

const AssetCard: React.FC<AssetCardProps> = ({ asset, onDelete, onTranscode, onPreview, onViewWaveform }) => {
  const resolutionText = asset.width && asset.height ? `${asset.width} x ${asset.height}` : '未知'
  const durationText = formatDuration(asset.duration)
  const sizeText = formatFileSize(asset.fileSize)

  const getResolutionTag = () => {
    if (asset.width >= 3840 || asset.height >= 2160) {
      return <Tag color="purple">4K</Tag>
    } else if (asset.width >= 1920 || asset.height >= 1080) {
      return <Tag color="blue">1080P</Tag>
    } else if (asset.width >= 1280 || asset.height >= 720) {
      return <Tag color="green">720P</Tag>
    }
    return <Tag>未知</Tag>
  }

  return (
    <Card
      className="asset-card"
      hoverable
      cover={
        <div className="asset-thumbnail" onClick={() => onPreview?.(asset)}>
          {asset.thumbnail ? (
            <img src={asset.thumbnail} alt={asset.fileName} />
          ) : (
            <div className="thumbnail-placeholder">
              <PlayCircleOutlined className="play-icon" />
              <span className="duration-text">{durationText}</span>
            </div>
          )}
          {getResolutionTag()}
        </div>
      }
      actions={[
        <Button
          type="text"
          icon={<PlayCircleOutlined />}
          onClick={() => onPreview?.(asset)}
          key="preview"
        >
          预览
        </Button>,
        <Button
          type="text"
          icon={<SoundOutlined />}
          onClick={() => onViewWaveform?.(asset)}
          key="waveform"
        >
          波形
        </Button>,
        <Button
          type="text"
          icon={<ThunderboltOutlined />}
          onClick={() => onTranscode(asset)}
          key="transcode"
        >
          转码
        </Button>,
        <Button
          type="text"
          danger
          icon={<DeleteOutlined />}
          onClick={() => onDelete(asset.id)}
          key="delete"
        >
          删除
        </Button>
      ]}
    >
      <Card.Meta
        title={
          <div className="asset-title" title={asset.fileName}>
            {asset.fileName}
          </div>
        }
        description={
          <Space direction="vertical" size="small" className="asset-meta">
            <div className="meta-item">
              <span className="meta-label">编码格式:</span>
              <span className="meta-value">{asset.codec || '未知'}</span>
            </div>
            <div className="meta-item">
              <span className="meta-label">分辨率:</span>
              <span className="meta-value">{resolutionText}</span>
            </div>
            <div className="meta-item">
              <span className="meta-label">文件大小:</span>
              <span className="meta-value">{sizeText}</span>
            </div>
          </Space>
        }
      />
    </Card>
  )
}

export default AssetCard
