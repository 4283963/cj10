import React from 'react'
import { Table, Tag, Progress, Button, Space, Tooltip } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { PlayCircleOutlined, CheckCircleOutlined, CloseCircleOutlined, ClockCircleOutlined, StopOutlined } from '@ant-design/icons'
import type { TranscodeTask, TaskStatus } from '../../../shared/types'
import './index.css'

interface TaskListProps {
  tasks: TranscodeTask[]
  onCancel?: (taskId: string) => void
  onRetry?: (taskId: string) => void
  loading?: boolean
}

const statusMap: Record<TaskStatus, { text: string; color: string; icon: React.ReactNode }> = {
  pending: {
    text: '排队中',
    color: 'default',
    icon: <ClockCircleOutlined />
  },
  processing: {
    text: '转码中',
    color: 'processing',
    icon: <PlayCircleOutlined spin />
  },
  completed: {
    text: '已完成',
    color: 'success',
    icon: <CheckCircleOutlined />
  },
  failed: {
    text: '失败',
    color: 'error',
    icon: <CloseCircleOutlined />
  }
}

const TaskList: React.FC<TaskListProps> = ({ tasks, onCancel, onRetry, loading }) => {
  const columns: ColumnsType<TranscodeTask> = [
    {
      title: '文件名',
      dataIndex: 'fileName',
      key: 'fileName',
      width: 250,
      ellipsis: true,
      render: (text: string) => (
        <Tooltip title={text}>
          <span className="task-filename">{text}</span>
        </Tooltip>
      )
    },
    {
      title: '目标格式',
      dataIndex: 'targetFormat',
      key: 'targetFormat',
      width: 100,
      render: (format: string) => <Tag color="blue">{format.toUpperCase()}</Tag>
    },
    {
      title: '目标分辨率',
      dataIndex: 'targetResolution',
      key: 'targetResolution',
      width: 120,
      render: (res?: string) => res || '-'
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (status: TaskStatus) => {
        const info = statusMap[status]
        return (
          <Tag icon={info.icon} color={info.color}>
            {info.text}
          </Tag>
        )
      }
    },
    {
      title: '进度',
      dataIndex: 'progress',
      key: 'progress',
      width: 200,
      render: (progress: number, record) => (
        <Progress
          percent={Math.round(progress)}
          size="small"
          status={record.status === 'failed' ? 'exception' : record.status === 'completed' ? 'success' : 'active'}
        />
      )
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 160,
      render: (time: number) => new Date(time).toLocaleString('zh-CN')
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      render: (_, record) => (
        <Space size="small">
          {record.status === 'pending' && onCancel && (
            <Button
              type="text"
              size="small"
              danger
              icon={<StopOutlined />}
              onClick={() => onCancel(record.id)}
            >
              取消
            </Button>
          )}
          {record.status === 'processing' && onCancel && (
            <Button
              type="text"
              size="small"
              danger
              icon={<StopOutlined />}
              onClick={() => onCancel(record.id)}
            >
              取消
            </Button>
          )}
          {record.status === 'failed' && onRetry && (
            <Button
              type="text"
              size="small"
              onClick={() => onRetry(record.id)}
            >
              重试
            </Button>
          )}
        </Space>
      )
    }
  ]

  const stats = {
    total: tasks.length,
    pending: tasks.filter(t => t.status === 'pending').length,
    processing: tasks.filter(t => t.status === 'processing').length,
    completed: tasks.filter(t => t.status === 'completed').length,
    failed: tasks.filter(t => t.status === 'failed').length
  }

  return (
    <div className="task-list-container">
      <div className="task-stats">
        <div className="stat-item">
          <span className="stat-label">总任务</span>
          <span className="stat-value">{stats.total}</span>
        </div>
        <div className="stat-item pending">
          <span className="stat-label">排队中</span>
          <span className="stat-value">{stats.pending}</span>
        </div>
        <div className="stat-item processing">
          <span className="stat-label">转码中</span>
          <span className="stat-value">{stats.processing}</span>
        </div>
        <div className="stat-item completed">
          <span className="stat-label">已完成</span>
          <span className="stat-value">{stats.completed}</span>
        </div>
        <div className="stat-item failed">
          <span className="stat-label">失败</span>
          <span className="stat-value">{stats.failed}</span>
        </div>
      </div>
      <Table
        columns={columns}
        dataSource={tasks}
        rowKey="id"
        loading={loading}
        size="middle"
        pagination={{
          pageSize: 10,
          showSizeChanger: true,
          showQuickJumper: true,
          showTotal: (total) => `共 ${total} 条任务`
        }}
      />
    </div>
  )
}

export default TaskList
