import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Layout, Tabs, Button, Space, message, Modal, Form, Input, Select, Empty, Row, Col, Spin, Alert } from 'antd'
import { SettingOutlined, UploadOutlined, ReloadOutlined, ThunderboltOutlined, PlayCircleOutlined } from '@ant-design/icons'
import DragUpload from '../../components/DragUpload'
import AssetCard from '../../components/AssetCard'
import TaskList from '../../components/TaskList'
import Waveform from '../../components/Waveform'
import SelectableWaveform from '../../components/SelectableWaveform'
import VideoPreviewPlayer from '../../components/VideoPreviewPlayer'
import type { VideoMetadata, TranscodeTask, WaveformData, WaveformSelection } from '../../../shared/types'
import { generateId, formatFileSize, formatDuration } from '../../utils/format'
import { setBackendUrl as setApiBackendUrl, taskApi, convertTaskVOToTranscodeTask } from '../../services/api'
import { waveformApi, setWaveformBackendUrl } from '../../services/waveformApi'
import { taskProgressWs } from '../../services/taskProgressWs'
import useTaskStore from '../../hooks/useTaskStore'
import './index.css'

const { Header, Content } = Layout
const { Option } = Select

const generateMockWaveform = (duration: number, channels: number = 2): WaveformData => {
  const sampleRate = 10
  const samplesPerChannel = Math.floor(duration * sampleRate)
  const waveform: number[][] = []
  const channelNames: string[] = []

  const stdChannelNames = ['L', 'R', 'C', 'LFE', 'BL', 'BR']

  for (let c = 0; c < channels; c++) {
    const channelData: number[] = []
    for (let i = 0; i < samplesPerChannel; i++) {
      const t = i / samplesPerChannel
      const envelope = 0.3 + 0.6 * Math.sin(t * Math.PI)
      const value = (0.3 + 0.4 * Math.sin(t * Math.PI * 8 + c) + 0.2 * Math.random()) * envelope
      channelData.push(Math.max(0, Math.min(1, value)))
    }
    waveform.push(channelData)
    channelNames.push(stdChannelNames[c] || `CH${c + 1}`)
  }

  return {
    duration,
    sampleRate,
    channels,
    channelNames,
    waveform,
    totalSamples: samplesPerChannel
  }
}

const AssetManager: React.FC = () => {
  const [assets, setAssets] = useState<VideoMetadata[]>([])
  const [loading, setLoading] = useState(false)
  const [configModalVisible, setConfigModalVisible] = useState(false)
  const [transcodeModalVisible, setTranscodeModalVisible] = useState(false)
  const [waveformModalVisible, setWaveformModalVisible] = useState(false)
  const [selectedAsset, setSelectedAsset] = useState<VideoMetadata | null>(null)
  const [waveformAsset, setWaveformAsset] = useState<VideoMetadata | null>(null)
  const [backendUrl, setBackendUrlState] = useState('http://localhost:8080')
  const [form] = Form.useForm()
  const [transcodeForm] = Form.useForm()

  const [waveformData, setWaveformData] = useState<WaveformData | null>(null)
  const [waveformLoading, setWaveformLoading] = useState(false)
  const [waveformSelection, setWaveformSelection] = useState<WaveformSelection | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)

  const {
    tasks,
    stats,
    addTask,
    updateTask,
    setTasks: setTaskStore,
  } = useTaskStore([])

  const progressTimersRef = useRef<Map<string, number>>(new Map())

  useEffect(() => {
    loadConfig()
    loadMockData()
    initWebSocket()

    return () => {
      progressTimersRef.current.forEach((timerId) => {
        clearInterval(timerId)
      })
      progressTimersRef.current.clear()
    }
  }, [])

  const loadConfig = async () => {
    try {
      if (window.electronAPI) {
        const result = await window.electronAPI.getAppConfig()
        if (result.success && result.data) {
          setBackendUrlState(result.data.backendUrl)
          setApiBackendUrl(result.data.backendUrl)
        }
      }
    } catch (error) {
      console.error('加载配置失败:', error)
    }
  }

  const initWebSocket = async () => {
    try {
      taskProgressWs.setBackendUrl(backendUrl)
      await taskProgressWs.connect()
      console.log('[WS] 实时进度推送已连接')
    } catch (e) {
      console.warn('[WS] WebSocket 连接失败，将使用轮询模式')
    }
  }

  const loadMockData = () => {
    const mockAssets: VideoMetadata[] = [
      {
        id: generateId(),
        fileName: 'sample_4k_demo.mp4',
        filePath: '/Users/demo/Videos/sample_4k_demo.mp4',
        duration: 125,
        width: 3840,
        height: 2160,
        bitrate: 45000000,
        codec: 'H.264',
        fileSize: 786432000,
        createdAt: Date.now() - 86400000
      },
      {
        id: generateId(),
        fileName: 'intro_mov.mov',
        filePath: '/Users/demo/Videos/intro_mov.mov',
        duration: 45,
        width: 1920,
        height: 1080,
        bitrate: 12000000,
        codec: 'ProRes',
        fileSize: 262144000,
        createdAt: Date.now() - 172800000
      },
      {
        id: generateId(),
        fileName: 'b_roll_footage.mkv',
        filePath: '/Users/demo/Videos/b_roll_footage.mkv',
        duration: 300,
        width: 3840,
        height: 2160,
        bitrate: 60000000,
        codec: 'H.265',
        fileSize: 2621440000,
        createdAt: Date.now() - 259200000
      }
    ]

    const mockTasks: TranscodeTask[] = [
      {
        id: generateId(),
        assetId: mockAssets[0].id,
        fileName: mockAssets[0].fileName,
        status: 'completed',
        progress: 100,
        targetFormat: 'mp4',
        targetResolution: '1920x1080',
        createdAt: Date.now() - 7200000,
        startedAt: Date.now() - 7000000,
        completedAt: Date.now() - 6500000
      },
      {
        id: generateId(),
        assetId: mockAssets[2].id,
        fileName: mockAssets[2].fileName,
        status: 'processing',
        progress: 67,
        targetFormat: 'mp4',
        targetResolution: '1920x1080',
        createdAt: Date.now() - 3600000,
        startedAt: Date.now() - 2400000
      },
      {
        id: generateId(),
        assetId: mockAssets[1].id,
        fileName: mockAssets[1].fileName,
        status: 'pending',
        progress: 0,
        targetFormat: 'webm',
        targetResolution: '1280x720',
        createdAt: Date.now() - 1800000
      },
      {
        id: generateId(),
        assetId: 'mock-failed',
        fileName: 'failed_video.avi',
        status: 'failed',
        progress: 35,
        targetFormat: 'mp4',
        errorMessage: '编码格式不支持',
        createdAt: Date.now() - 86400000
      }
    ]

    setAssets(mockAssets)
    setTaskStore(mockTasks)
  }

  const handleFilesSelected = useCallback(async (files: File[]) => {
    const newAssets: VideoMetadata[] = files.map(file => ({
      id: generateId(),
      fileName: file.name,
      filePath: file.webkitRelativePath || file.name,
      duration: 0,
      width: 0,
      height: 0,
      bitrate: 0,
      codec: '检测中...',
      fileSize: file.size,
      createdAt: Date.now()
    }))

    setAssets(prev => [...newAssets, ...prev])
    message.success(`已添加 ${files.length} 个视频文件`)

    try {
      if (window.electronAPI) {
        for (let i = 0; i < newAssets.length; i++) {
          const file = files[i] as File & { path?: string }
          if (file.path) {
            const result = await window.electronAPI.getVideoMetadata(file.path)
            if (result.success && result.data) {
              setAssets(prev => prev.map(a =>
                a.id === newAssets[i].id
                  ? { ...a, ...result.data!, id: a.id, fileName: a.fileName, filePath: a.filePath, fileSize: a.fileSize, createdAt: a.createdAt }
                  : a
              ))
            }
          }
        }
      }
    } catch (error) {
      console.error('获取元数据失败:', error)
    }
  }, [])

  const handleDeleteAsset = useCallback((id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '确定要删除这个素材吗？',
      okText: '删除',
      okType: 'danger',
      cancelText: '取消',
      onOk: () => {
        setAssets(prev => prev.filter(a => a.id !== id))
        message.success('已删除素材')
      }
    })
  }, [])

  const handleTranscode = useCallback((asset: VideoMetadata) => {
    setSelectedAsset(asset)
    transcodeForm.resetFields()
    transcodeForm.setFieldsValue({
      format: 'mp4',
      resolution: '1920x1080'
    })
    setTranscodeModalVisible(true)
  }, [transcodeForm])

  const handleStartTranscode = async () => {
    try {
      const values = await transcodeForm.validateFields()

      if (selectedAsset) {
        const newTask: TranscodeTask = {
          id: generateId(),
          assetId: selectedAsset.id,
          fileName: selectedAsset.fileName,
          status: 'pending',
          progress: 0,
          targetFormat: values.format,
          targetResolution: values.resolution,
          createdAt: Date.now()
        }

        addTask(newTask)
        message.success('转码任务已创建')
        setTranscodeModalVisible(false)

        try {
          await taskApi.createTask({
            fileName: selectedAsset.fileName,
            fileSize: selectedAsset.fileSize,
            sourcePath: selectedAsset.filePath,
            targetFormat: values.format,
            resolution: values.resolution,
          })
        } catch {
          setTimeout(() => {
            updateTask(newTask.id, { status: 'processing', startedAt: Date.now() })
            startSimulatedProgress(newTask.id)
          }, 2000)
        }
      }
    } catch (error) {
      console.error('创建转码任务失败:', error)
    }
  }

  const startSimulatedProgress = useCallback((taskId: string) => {
    if (progressTimersRef.current.has(taskId)) {
      return
    }

    let progress = 0
    const timerId = window.setInterval(() => {
      progress += Math.random() * 6
      if (progress >= 100) {
        progress = 100
        clearInterval(timerId)
        progressTimersRef.current.delete(taskId)
        updateTask(taskId, {
          status: 'completed',
          progress: 100,
          completedAt: Date.now()
        })
      } else {
        updateTask(taskId, { progress })
      }
    }, 1500)

    progressTimersRef.current.set(taskId, timerId)
  }, [updateTask])

  const handleCancelTask = useCallback((taskId: string) => {
    Modal.confirm({
      title: '确认取消',
      content: '确定要取消这个转码任务吗？',
      okText: '取消任务',
      okType: 'danger',
      cancelText: '继续',
      onOk: () => {
        const timerId = progressTimersRef.current.get(taskId)
        if (timerId) {
          clearInterval(timerId)
          progressTimersRef.current.delete(taskId)
        }
        updateTask(taskId, { status: 'failed', errorMessage: '用户取消' })
        message.success('任务已取消')
      }
    })
  }, [updateTask])

  const handleRetryTask = useCallback((taskId: string) => {
    updateTask(taskId, { status: 'pending', progress: 0, errorMessage: undefined })
    message.success('任务已重新排队')
  }, [updateTask])

  const handleSaveConfig = async () => {
    try {
      const values = await form.validateFields()
      if (window.electronAPI) {
        const result = await window.electronAPI.setAppConfig({
          backendUrl: values.backendUrl
        })
        if (result.success) {
          setBackendUrlState(values.backendUrl)
          setApiBackendUrl(values.backendUrl)
          setWaveformBackendUrl(values.backendUrl)
          taskProgressWs.setBackendUrl(values.backendUrl)
          taskProgressWs.connect().catch(() => {})
          message.success('配置已保存')
          setConfigModalVisible(false)
        }
      } else {
        setBackendUrlState(values.backendUrl)
        setApiBackendUrl(values.backendUrl)
        setWaveformBackendUrl(values.backendUrl)
        taskProgressWs.setBackendUrl(values.backendUrl)
        taskProgressWs.connect().catch(() => {})
        message.success('配置已保存')
        setConfigModalVisible(false)
      }
    } catch (error) {
      console.error('保存配置失败:', error)
    }
  }

  const handleViewWaveform = useCallback(async (asset: VideoMetadata) => {
    setWaveformAsset(asset)
    setWaveformModalVisible(true)
    setWaveformData(null)
    setWaveformSelection(null)
    setPreviewUrl(null)
    setPreviewError(null)

    setWaveformLoading(true)
    try {
      if (asset.waveformTaskId) {
        const data = await waveformApi.getWaveform(asset.waveformTaskId)
        setWaveformData(data)
      } else {
        await new Promise(resolve => setTimeout(resolve, 500))
        const mockData = generateMockWaveform(asset.duration || 60, 2)
        setWaveformData(mockData)
      }
    } catch (error) {
      console.error('加载波形失败:', error)
      message.error('加载波形失败，使用模拟数据')
      const mockData = generateMockWaveform(asset.duration || 60, 2)
      setWaveformData(mockData)
    } finally {
      setWaveformLoading(false)
    }
  }, [])

  const handlePreviewSlice = useCallback(async () => {
    if (!waveformSelection || !waveformAsset) return

    const duration = waveformSelection.endTime - waveformSelection.startTime
    if (duration < 0.1) {
      message.warning('请选择有效的时间段')
      return
    }

    setPreviewLoading(true)
    setPreviewError(null)

    try {
      if (waveformAsset.waveformTaskId) {
        const url = await waveformApi.getSlicePreview(
          waveformAsset.waveformTaskId,
          waveformSelection.startTime,
          duration
        )
        setPreviewUrl(url)
      } else {
        message.info('演示模式：实际使用时将从后端获取切片视频')
        await new Promise(resolve => setTimeout(resolve, 1000))
        setPreviewUrl('')
        setPreviewError('演示模式：请配置后端服务以获取实际切片视频')
      }
    } catch (error) {
      console.error('获取切片预览失败:', error)
      setPreviewError('获取切片预览失败，请稍后重试')
      message.error('获取切片预览失败')
    } finally {
      setPreviewLoading(false)
    }
  }, [waveformSelection, waveformAsset])

  const handleCloseWaveformModal = useCallback(() => {
    setWaveformModalVisible(false)
    setWaveformData(null)
    setWaveformSelection(null)
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl)
    }
    setPreviewUrl(null)
    setPreviewError(null)
  }, [previewUrl])

  const handleRefresh = useCallback(() => {
    setLoading(true)
    taskApi.getTasks(1, 100)
      .then((result) => {
        if (result?.list) {
          const converted = result.list.map(vo => convertTaskVOToTranscodeTask(vo))
          setTaskStore(converted)
        }
      })
      .catch(() => {})
      .finally(() => {
        setLoading(false)
      })
  }, [setTaskStore])

  const handleOpenFileDialog = async () => {
    try {
      if (window.electronAPI) {
        const result = await window.electronAPI.openFileDialog()
        if (result.success && result.data && result.data.length > 0) {
          const newAssets: VideoMetadata[] = result.data.map((filePath: string) => {
            const pathParts = filePath.split('/')
            const fileName = pathParts[pathParts.length - 1]
            return {
              id: generateId(),
              fileName,
              filePath,
              duration: 0,
              width: 0,
              height: 0,
              bitrate: 0,
              codec: '检测中...',
              fileSize: 0,
              createdAt: Date.now()
            }
          })
          setAssets(prev => [...newAssets, ...prev])
          message.success(`已添加 ${result.data.length} 个视频文件`)
        }
      }
    } catch (error) {
      message.error('打开文件失败')
    }
  }

  const tabItems = useMemo(() => [
    {
      key: 'assets',
      label: '素材列表',
      children: (
        <div className="assets-content">
          <div className="assets-toolbar">
            <Space>
              <Button
                type="primary"
                icon={<UploadOutlined />}
                onClick={handleOpenFileDialog}
              >
                选择文件
              </Button>
              <Button icon={<ReloadOutlined />} onClick={handleRefresh} loading={loading}>
                刷新
              </Button>
            </Space>
            <div className="assets-count">
              共 {assets.length} 个素材
            </div>
          </div>

          <DragUpload onFilesSelected={handleFilesSelected} />

          {assets.length > 0 ? (
            <Row gutter={[16, 16]} className="assets-grid">
              {assets.map(asset => (
                <Col xs={24} sm={12} md={8} lg={6} xl={6} key={asset.id}>
                  <AssetCard
                    asset={asset}
                    onDelete={handleDeleteAsset}
                    onTranscode={handleTranscode}
                    onViewWaveform={handleViewWaveform}
                  />
                </Col>
              ))}
            </Row>
          ) : (
            <Empty description="暂无素材，点击上方按钮或拖拽文件添加" />
          )}
        </div>
      )
    },
    {
      key: 'tasks',
      label: '转码任务',
      children: (
        <div className="tasks-content">
          <div className="tasks-toolbar">
            <Space>
              <Button icon={<ReloadOutlined />} onClick={handleRefresh} loading={loading}>
                刷新
              </Button>
              <Button
                type="primary"
                icon={<ThunderboltOutlined />}
                onClick={() => {
                  if (assets.length > 0) {
                    handleTranscode(assets[0])
                  } else {
                    message.warning('请先添加素材')
                  }
                }}
              >
                新建转码任务
              </Button>
            </Space>
          </div>
          <TaskList
            tasks={tasks}
            onCancel={handleCancelTask}
            onRetry={handleRetryTask}
            loading={loading}
            onRefresh={handleRefresh}
            stats={stats}
          />
        </div>
      )
    },
    {
      key: 'waveform',
      label: '音频波形',
      children: (
        <div className="waveform-content">
          <div className="waveform-description">
            <h3>音频波形预览</h3>
            <p>选择一个视频文件来查看其音频波形图</p>
          </div>
          {selectedAsset ? (
            <div className="waveform-demo">
              <div className="waveform-asset-info">
                <span>当前文件: {selectedAsset.fileName}</span>
                <span>文件大小: {formatFileSize(selectedAsset.fileSize)}</span>
              </div>
              <Waveform
                height={150}
                waveColor="#1890ff"
                progressColor="#52c41a"
              />
              <p className="waveform-tip">
                提示: 实际使用时，波形图将从视频文件中提取音频数据进行渲染
              </p>
            </div>
          ) : (
            <Empty description="请先选择一个视频素材" />
          )}
        </div>
      )
    }
  ], [
    assets,
    tasks,
    stats,
    loading,
    handleFilesSelected,
    handleDeleteAsset,
    handleTranscode,
    handleCancelTask,
    handleRetryTask,
    handleRefresh,
    handleOpenFileDialog,
    selectedAsset,
  ])

  return (
    <Layout className="asset-manager-layout">
      <Header className="asset-manager-header">
        <div className="header-left">
          <h1 className="app-title">CJ10 Media Manager</h1>
          <span className="app-subtitle">素材管理与转码调度</span>
        </div>
        <div className="header-right">
          <span className="backend-status">
            后端: {backendUrl}
          </span>
          <Button
            icon={<SettingOutlined />}
            onClick={() => {
              form.setFieldsValue({ backendUrl: backendUrl })
              setConfigModalVisible(true)
            }}
          >
            设置
          </Button>
        </div>
      </Header>

      <Content className="asset-manager-content">
        <Tabs
          defaultActiveKey="assets"
          items={tabItems}
          size="large"
          className="main-tabs"
        />
      </Content>

      <Modal
        title="系统设置"
        open={configModalVisible}
        onOk={handleSaveConfig}
        onCancel={() => setConfigModalVisible(false)}
        okText="保存"
        cancelText="取消"
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ backendUrl: backendUrl }}
        >
          <Form.Item
            name="backendUrl"
            label="后端服务地址"
            rules={[
              { required: true, message: '请输入后端服务地址' },
              { type: 'url', message: '请输入有效的URL地址' }
            ]}
          >
            <Input placeholder="http://localhost:8080" />
          </Form.Item>
          <p className="form-tip">
            默认连接到本地 Java 后端调度器，可根据实际情况修改
          </p>
        </Form>
      </Modal>

      <Modal
        title="新建转码任务"
        open={transcodeModalVisible}
        onOk={handleStartTranscode}
        onCancel={() => setTranscodeModalVisible(false)}
        okText="开始转码"
        cancelText="取消"
        okButtonProps={{ type: 'primary' }}
        destroyOnClose
      >
        {selectedAsset && (
          <div className="transcode-asset-info">
            <p><strong>素材文件:</strong> {selectedAsset.fileName}</p>
            <p><strong>当前分辨率:</strong> {selectedAsset.width} x {selectedAsset.height}</p>
          </div>
        )}
        <Form
          form={transcodeForm}
          layout="vertical"
          className="transcode-form"
        >
          <Form.Item
            name="format"
            label="目标格式"
            rules={[{ required: true, message: '请选择目标格式' }]}
          >
            <Select placeholder="请选择目标格式">
              <Option value="mp4">MP4 (H.264)</Option>
              <Option value="webm">WebM (VP9)</Option>
              <Option value="mov">MOV (ProRes)</Option>
              <Option value="mkv">MKV (H.265)</Option>
            </Select>
          </Form.Item>
          <Form.Item
            name="resolution"
            label="目标分辨率"
            rules={[{ required: true, message: '请选择目标分辨率' }]}
          >
            <Select placeholder="请选择目标分辨率">
              <Option value="3840x2160">4K (3840 x 2160)</Option>
              <Option value="2560x1440">2K (2560 x 1440)</Option>
              <Option value="1920x1080">1080P (1920 x 1080)</Option>
              <Option value="1280x720">720P (1280 x 720)</Option>
              <Option value="854x480">480P (854 x 480)</Option>
            </Select>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={
          <div className="waveform-modal-title">
            <span>波形分析 - {waveformAsset?.fileName}</span>
            {waveformAsset && (
              <span className="waveform-modal-subtitle">
                时长: {formatDuration(waveformAsset.duration)}
              </span>
            )}
          </div>
        }
        open={waveformModalVisible}
        onCancel={handleCloseWaveformModal}
        width={900}
        footer={null}
        destroyOnClose
        className="waveform-modal"
      >
        <div className="waveform-modal-content">
          <Spin spinning={waveformLoading} tip="加载波形数据中...">
            {waveformData && (
              <div className="waveform-section">
                <div className="section-title">
                  <h4>音频波形</h4>
                  <span className="section-tip">拖拽选择时间段，支持调整选区边缘</span>
                </div>
                <SelectableWaveform
                  waveformData={waveformData}
                  height={200}
                  onSelectionChange={setWaveformSelection}
                  onSelectionConfirm={setWaveformSelection}
                />
              </div>
            )}
          </Spin>

          {waveformSelection && (
            <div className="preview-section">
              <div className="section-title">
                <h4>切片预览</h4>
                <span className="selection-info">
                  已选择: {formatDuration(waveformSelection.startTime)} - {formatDuration(waveformSelection.endTime)}
                  <span className="selection-duration">
                    ({formatDuration(waveformSelection.endTime - waveformSelection.startTime)})
                  </span>
                </span>
                <Button
                  type="primary"
                  icon={<PlayCircleOutlined />}
                  onClick={handlePreviewSlice}
                  loading={previewLoading}
                  disabled={!waveformSelection || waveformSelection.endTime - waveformSelection.startTime < 0.1}
                >
                  {previewLoading ? '加载中...' : '预览切片'}
                </Button>
              </div>

              {previewLoading && (
                <div className="preview-loading">
                  <Spin tip="正在生成切片预览..." />
                </div>
              )}

              {previewError && !previewLoading && (
                <Alert
                  message="预览提示"
                  description={previewError}
                  type="info"
                  showIcon
                />
              )}

              {previewUrl && !previewLoading && !previewError && (
                <VideoPreviewPlayer
                  src={previewUrl}
                  autoPlay
                />
              )}
            </div>
          )}

          {!waveformSelection && !waveformLoading && (
            <div className="no-selection-hint">
              <Alert
                message="操作提示"
                description="在上方波形图上拖拽鼠标选择时间段，然后点击「预览切片」按钮查看视频片段"
                type="info"
                showIcon
              />
            </div>
          )}
        </div>
      </Modal>
    </Layout>
  )
}

export default AssetManager
