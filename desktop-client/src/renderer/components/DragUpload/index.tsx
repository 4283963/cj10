import React, { useState, useCallback } from 'react'
import { Upload, message } from 'antd'
import { InboxOutlined } from '@ant-design/icons'
import type { UploadProps } from 'antd'
import './index.css'

const { Dragger } = Upload

interface DragUploadProps {
  onFilesSelected: (files: File[]) => void
}

const DragUpload: React.FC<DragUploadProps> = ({ onFilesSelected }) => {
  const [isDragging, setIsDragging] = useState(false)

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)

    const files = Array.from(e.dataTransfer.files).filter(file => {
      const videoTypes = ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/x-matroska', 'video/webm', 'video/x-m4v', 'video/x-flv']
      const name = file.name.toLowerCase()
      return videoTypes.includes(file.type) ||
        name.endsWith('.mp4') ||
        name.endsWith('.mov') ||
        name.endsWith('.avi') ||
        name.endsWith('.mkv') ||
        name.endsWith('.webm') ||
        name.endsWith('.m4v') ||
        name.endsWith('.flv')
    })

    if (files.length === 0) {
      message.warning('请拖入视频文件')
      return
    }

    onFilesSelected(files)
  }, [onFilesSelected])

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
  }, [])

  const uploadProps: UploadProps = {
    name: 'file',
    multiple: true,
    showUploadList: false,
    accept: '.mp4,.mov,.avi,.mkv,.webm,.m4v,.flv,video/*',
    beforeUpload: () => {
      return false
    },
    onChange(info) {
      const { status } = info.file
      if (status === 'done' || status === 'uploading') {
        const fileList = info.fileList
          .map(f => f.originFileObj as File)
          .filter(Boolean)
        if (fileList.length > 0) {
          onFilesSelected(fileList)
        }
      }
    }
  }

  return (
    <div
      className={`drag-upload-container ${isDragging ? 'dragging' : ''}`}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
    >
      <Dragger {...uploadProps} className="custom-dragger">
        <p className="ant-upload-drag-icon">
          <InboxOutlined />
        </p>
        <p className="ant-upload-text">点击或拖拽视频文件到此区域上传</p>
        <p className="ant-upload-hint">
          支持 MP4、MOV、AVI、MKV、WEBM 等格式的 4K 原始视频素材
        </p>
      </Dragger>
    </div>
  )
}

export default DragUpload
