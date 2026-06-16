import React, { memo, useMemo } from 'react'
import { Tag, Button, Space, Tooltip } from 'antd'
import {
  PlayCircleOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ClockCircleOutlined,
  StopOutlined,
  RetweetOutlined,
} from '@ant-design/icons'
import type { TranscodeTask, TaskStatus } from '../../../shared/types'
import AnimatedProgress from '../AnimatedProgress'

interface TaskRowProps {
  task: TranscodeTask
  onCancel?: (taskId: string) => void
  onRetry?: (taskId: string) => void
}

const STATUS_INFO: Record<TaskStatus, { text: string; color: string; icon: React.ReactNode }> = {
  pending: {
    text: '排队中',
    color: 'default',
    icon: <ClockCircleOutlined />,
  },
  processing: {
    text: '转码中',
    color: 'processing',
    icon: <PlayCircleOutlined spin />,
  },
  completed: {
    text: '已完成',
    color: 'success',
    icon: <CheckCircleOutlined />,
  },
  failed: {
    text: '失败',
    color: 'error',
    icon: <CloseCircleOutlined />,
  },
}

const TaskRow: React.FC<TaskRowProps> = ({ task, onCancel, onRetry }) => {
  const info = STATUS_INFO[task.status]

  const status: 'normal' | 'success' | 'exception' | 'active' =
    task.status === 'failed'
      ? 'exception'
      : task.status === 'completed'
        ? 'success'
        : task.status === 'processing'
          ? 'active'
          : 'normal'

  const createdAtStr = useMemo(
    () => new Date(task.createdAt).toLocaleString('zh-CN'),
    [task.createdAt]
  )

  return (
    <tr className="task-row">
      <td className="task-cell" style={{ width: 250 }}>
        <Tooltip title={task.fileName}>
          <span className="task-filename" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'nowrap', maxWidth: 240 }}>
            {task.fileName}
          </span>
        </Tooltip>
      </td>
      <td className="task-cell" style={{ width: 100 }}>
        <Tag color="blue">{task.targetFormat?.toUpperCase() || '-'}</Tag>
      </td>
      <td className="task-cell" style={{ width: 120 }}>
        {task.targetResolution || '-'}
      </td>
      <td className="task-cell" style={{ width: 120 }}>
        <Tag icon={info.icon} color={info.color}>
          {info.text}
        </Tag>
      </td>
      <td className="task-cell" style={{ width: 200 }}>
        <AnimatedProgress percent={task.progress} status={status} size="small" />
      </td>
      <td className="task-cell" style={{ width: 160 }}>
        {createdAtStr}
      </td>
      <td className="task-cell" style={{ width: 120 }}>
        <Space size="small">
          {(task.status === 'pending' || task.status === 'processing') && onCancel && (
            <Button
              type="text"
              size="small"
              danger
              icon={<StopOutlined />}
              onClick={() => onCancel(task.id)}
            >
              取消
            </Button>
          )}
          {task.status === 'failed' && onRetry && (
            <Button
              type="text"
              size="small"
              icon={<RetweetOutlined />}
              onClick={() => onRetry(task.id)}
            >
              重试
            </Button>
          )}
        </Space>
      </td>
    </tr>
  )
}

function areTaskRowsEqual(prevProps: TaskRowProps, nextProps: TaskRowProps): boolean {
  const a = prevProps.task
  const b = nextProps.task
  return (
    a.id === b.id &&
    a.status === b.status &&
    Math.abs((a.progress || 0) - (b.progress || 0)) < 2 &&
    a.fileName === b.fileName &&
    a.targetFormat === b.targetFormat &&
    a.targetResolution === b.targetResolution &&
    a.errorMessage === b.errorMessage &&
    prevProps.onCancel === nextProps.onCancel &&
    prevProps.onRetry === nextProps.onRetry
  )
}

const MemoizedTaskRow = memo(TaskRow, areTaskRowsEqual)
MemoizedTaskRow.displayName = 'MemoizedTaskRow'

export default MemoizedTaskRow
