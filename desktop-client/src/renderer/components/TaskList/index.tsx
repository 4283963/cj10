import React, { useState, useMemo, useCallback } from 'react'
import { Button, Space, Table, ConfigProvider } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import type { TranscodeTask } from '../../../shared/types'
import MemoizedTaskRow from '../TaskRow'
import './index.css'

interface TaskListProps {
  tasks: TranscodeTask[]
  onCancel?: (taskId: string) => void
  onRetry?: (taskId: string) => void
  loading?: boolean
  onRefresh?: () => void
  stats?: {
    total: number
    pending: number
    processing: number
    completed: number
    failed: number
  }
}

const TABLE_HEADER = (
  <tr>
    <th style={{ width: 250 }}>文件名</th>
    <th style={{ width: 100 }}>目标格式</th>
    <th style={{ width: 120 }}>目标分辨率</th>
    <th style={{ width: 120 }}>状态</th>
    <th style={{ width: 200 }}>进度</th>
    <th style={{ width: 160 }}>创建时间</th>
    <th style={{ width: 120 }}>操作</th>
  </tr>
)

const TaskList: React.FC<TaskListProps> = ({ tasks, onCancel, onRetry, loading, onRefresh, stats }) => {
  const [pageSize, setPageSize] = useState(10)
  const [currentPage, setCurrentPage] = useState(1)

  const computedStats = useMemo(() => {
    if (stats) return stats
    let pending = 0, processing = 0, completed = 0, failed = 0
    for (let i = 0; i < tasks.length; i++) {
      const s = tasks[i].status
      if (s === 'pending') pending++
      else if (s === 'processing') processing++
      else if (s === 'completed') completed++
      else if (s === 'failed') failed++
    }
    return {
      total: tasks.length,
      pending,
      processing,
      completed,
      failed,
    }
  }, [tasks, stats])

  const pagedTasks = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return tasks.slice(start, start + pageSize)
  }, [tasks, currentPage, pageSize])

  const handlePageChange = useCallback((page: number, size: number) => {
    setCurrentPage(page)
    setPageSize(size)
  }, [])

  const handleShowSizeChange = useCallback((_current: number, size: number) => {
    setPageSize(size)
    setCurrentPage(1)
  }, [])

  return (
    <div className="task-list-container">
      <div className="task-stats">
        <div className="stat-item">
          <span className="stat-label">总任务</span>
          <span className="stat-value">{computedStats.total}</span>
        </div>
        <div className="stat-item pending">
          <span className="stat-label">排队中</span>
          <span className="stat-value">{computedStats.pending}</span>
        </div>
        <div className="stat-item processing">
          <span className="stat-label">转码中</span>
          <span className="stat-value">{computedStats.processing}</span>
        </div>
        <div className="stat-item completed">
          <span className="stat-label">已完成</span>
          <span className="stat-value">{computedStats.completed}</span>
        </div>
        <div className="stat-item failed">
          <span className="stat-label">失败</span>
          <span className="stat-value">{computedStats.failed}</span>
        </div>
        <div style={{ marginLeft: 'auto' }}>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={onRefresh} loading={loading}>
              刷新
            </Button>
          </Space>
        </div>
      </div>

      <ConfigProvider renderEmpty={() => <div style={{ padding: 40, textAlign: 'center', color: '#999' }}>暂无任务</div>}>
        <Table
          style={{ background: '#fff' }}
          rowKey="id"
          loading={loading}
          size="middle"
          dataSource={pagedTasks}
          pagination={{
            current: currentPage,
            pageSize,
            total: tasks.length,
            showSizeChanger: true,
            showQuickJumper: true,
            onChange: handlePageChange,
            onShowSizeChange: handleShowSizeChange,
            pageSizeOptions: ['10', '20', '50', '100'],
            showTotal: (total) => `共 ${total} 条任务`,
          }}
          components={{
            header: {
              wrapper: ({ children: _children }: { children: React.ReactNode }) => <thead>{TABLE_HEADER}</thead>,
            },
            body: {
              row: ({ children: _children, ...props }: any) => {
                const index = props['data-row-key']
                const task = pagedTasks.find((t) => t.id === index)
                if (!task) return null
                return (
                  <MemoizedTaskRow
                    task={task}
                    onCancel={onCancel}
                    onRetry={onRetry}
                  />
                )
              },
            },
          }}
          columns={[
            { title: '文件名', dataIndex: 'fileName' },
            { title: '目标格式', dataIndex: 'targetFormat' },
            { title: '目标分辨率', dataIndex: 'targetResolution' },
            { title: '状态', dataIndex: 'status' },
            { title: '进度', dataIndex: 'progress' },
            { title: '创建时间', dataIndex: 'createdAt' },
            { title: '操作', dataIndex: 'actions' },
          ]}
        />
      </ConfigProvider>

      <style>{`
        @keyframes animate-progress-shine {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(200%); }
        }
        .task-row {
          transition: background 0.15s ease;
        }
        .task-row:hover {
          background: #fafafa;
        }
        .task-cell {
          padding: 12px 16px;
          border-bottom: 1px solid #f0f0f0;
          font-size: 14px;
          vertical-align: middle;
        }
      `}</style>
    </div>
  )
}

export default TaskList
