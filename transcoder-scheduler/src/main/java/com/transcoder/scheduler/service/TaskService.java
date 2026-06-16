package com.transcoder.scheduler.service;

import com.transcoder.scheduler.config.SchedulerProperties;
import com.transcoder.scheduler.dto.TaskQueryRequest;
import com.transcoder.scheduler.dto.TaskSubmitRequest;
import com.transcoder.scheduler.entity.TaskStatus;
import com.transcoder.scheduler.entity.TranscodeTask;
import com.transcoder.scheduler.exception.BusinessException;
import com.transcoder.scheduler.repository.TaskRepository;
import com.transcoder.scheduler.vo.PageResult;
import com.transcoder.scheduler.vo.TaskStatusVO;
import com.transcoder.scheduler.vo.TaskVO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeanUtils;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class TaskService {

    private static final Logger log = LoggerFactory.getLogger(TaskService.class);

    private final TaskRepository taskRepository;
    private final RedisQueueService redisQueueService;
    private final SchedulerProperties schedulerProperties;

    public TaskService(TaskRepository taskRepository, RedisQueueService redisQueueService,
                       SchedulerProperties schedulerProperties) {
        this.taskRepository = taskRepository;
        this.redisQueueService = redisQueueService;
        this.schedulerProperties = schedulerProperties;
    }

    public TaskVO submitTask(TaskSubmitRequest request) {
        TranscodeTask task = new TranscodeTask();
        BeanUtils.copyProperties(request, task);
        task.setStatus(TaskStatus.PENDING);
        task.setProgress(0);
        task.setCreatedAt(LocalDateTime.now());

        TranscodeTask savedTask = taskRepository.save(task);

        redisQueueService.pushTask(savedTask);

        updateTaskStatusInRedis(savedTask);

        log.info("任务提交成功: taskId={}, fileName={}", savedTask.getId(), savedTask.getFileName());
        return convertToVO(savedTask);
    }

    public PageResult<TaskVO> getTaskList(TaskQueryRequest request) {
        int pageNum = request.getPageNum() != null ? request.getPageNum() : 1;
        int pageSize = request.getPageSize() != null ? request.getPageSize() : 10;

        Pageable pageable = PageRequest.of(
                pageNum - 1,
                pageSize,
                Sort.by(Sort.Direction.DESC, "createdAt")
        );

        Page<TranscodeTask> taskPage;

        if (request.getStatus() != null && !request.getStatus().isEmpty()
                && request.getKeyword() != null && !request.getKeyword().isEmpty()) {
            TaskStatus status = TaskStatus.valueOf(request.getStatus());
            taskPage = taskRepository.findByStatusAndFileNameContaining(status, request.getKeyword(), pageable);
        } else if (request.getStatus() != null && !request.getStatus().isEmpty()) {
            TaskStatus status = TaskStatus.valueOf(request.getStatus());
            taskPage = taskRepository.findByStatus(status, pageable);
        } else if (request.getKeyword() != null && !request.getKeyword().isEmpty()) {
            taskPage = taskRepository.findByFileNameContaining(request.getKeyword(), pageable);
        } else {
            taskPage = taskRepository.findAll(pageable);
        }

        List<TaskVO> taskVOList = taskPage.getContent().stream()
                .map(this::convertToVO)
                .collect(Collectors.toList());

        return new PageResult<>(taskPage.getTotalElements(), pageNum, pageSize, taskVOList);
    }

    public TaskVO getTaskById(String id) {
        TranscodeTask task = taskRepository.findById(id)
                .orElseThrow(() -> new BusinessException("任务不存在"));
        return convertToVO(task);
    }

    public TaskStatusVO getTaskStatus(String id) {
        Map<String, Object> statusMap = redisQueueService.getTaskStatus(id);

        TranscodeTask task = taskRepository.findById(id)
                .orElseThrow(() -> new BusinessException("任务不存在"));

        TaskStatusVO statusVO = new TaskStatusVO();
        statusVO.setTaskId(id);

        if (statusMap != null && !statusMap.isEmpty()) {
            String statusStr = (String) statusMap.get("status");
            if (statusStr != null) {
                try {
                    statusVO.setStatus(convertStatus(statusStr));
                } catch (Exception e) {
                    statusVO.setStatus(task.getStatus());
                }
            } else {
                statusVO.setStatus(task.getStatus());
            }

            Object progress = statusMap.get("progress");
            if (progress != null) {
                statusVO.setProgress(((Number) progress).intValue());
            } else {
                statusVO.setProgress(task.getProgress());
            }

            statusVO.setWorkerNodeId((String) statusMap.get("node_id"));
            statusVO.setOutputPath((String) statusMap.get("output_file"));
            statusVO.setErrorMessage((String) statusMap.get("error"));
        } else {
            statusVO.setStatus(task.getStatus());
            statusVO.setProgress(task.getProgress());
            statusVO.setWorkerNodeId(task.getWorkerNodeId());
            statusVO.setOutputPath(task.getOutputPath());
            statusVO.setErrorMessage(task.getErrorMessage());
        }

        statusVO.setStatusDesc(statusVO.getStatus().getDescription());
        return statusVO;
    }

    private TaskStatus convertStatus(String status) {
        return switch (status.toLowerCase()) {
            case "pending" -> TaskStatus.PENDING;
            case "processing" -> TaskStatus.PROCESSING;
            case "completed" -> TaskStatus.COMPLETED;
            case "failed" -> TaskStatus.FAILED;
            case "cancelled" -> TaskStatus.FAILED;
            default -> TaskStatus.PENDING;
        };
    }

    public TranscodeTask getTaskEntityById(String id) {
        return taskRepository.findById(id).orElse(null);
    }

    public void updateTask(TranscodeTask task) {
        taskRepository.save(task);
        updateTaskStatusInRedis(task);
    }

    public List<TaskVO> getPendingTasks() {
        List<TranscodeTask> tasks = taskRepository.findPendingTasks(TaskStatus.PENDING);
        return tasks.stream().map(this::convertToVO).collect(Collectors.toList());
    }

    public void updateTaskProgress(String taskId, String nodeId, Integer progress,
                                   TaskStatus status, String outputPath, String errorMessage) {
        TranscodeTask task = taskRepository.findById(taskId)
                .orElseThrow(() -> new BusinessException("任务不存在"));

        if (progress != null) {
            task.setProgress(progress);
        }
        if (status != null) {
            task.setStatus(status);
            if (status == TaskStatus.PROCESSING && task.getStartedAt() == null) {
                task.setStartedAt(LocalDateTime.now());
            }
            if (status == TaskStatus.COMPLETED || status == TaskStatus.FAILED) {
                task.setFinishedAt(LocalDateTime.now());
            }
        }
        if (nodeId != null) {
            task.setWorkerNodeId(nodeId);
        }
        if (outputPath != null) {
            task.setOutputPath(outputPath);
        }
        if (errorMessage != null) {
            task.setErrorMessage(errorMessage);
        }

        taskRepository.save(task);
        updateTaskStatusInRedis(task);
    }

    private void updateTaskStatusInRedis(TranscodeTask task) {
        Map<String, Object> statusMap = Map.of(
                "task_id", task.getId(),
                "status", task.getStatus().name().toLowerCase(),
                "progress", task.getProgress() != null ? task.getProgress() : 0,
                "node_id", task.getWorkerNodeId() != null ? task.getWorkerNodeId() : "",
                "output_file", task.getOutputPath() != null ? task.getOutputPath() : "",
                "error", task.getErrorMessage() != null ? task.getErrorMessage() : "",
                "updated_at", LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME)
        );
        redisQueueService.setTaskStatus(task.getId(), statusMap);
    }

    private TaskVO convertToVO(TranscodeTask task) {
        TaskVO vo = new TaskVO();
        BeanUtils.copyProperties(task, vo);
        vo.setStatusDesc(task.getStatus().getDescription());
        return vo;
    }

    private TaskStatusVO convertToStatusVO(TranscodeTask task) {
        TaskStatusVO vo = new TaskStatusVO();
        vo.setTaskId(task.getId());
        vo.setStatus(task.getStatus());
        vo.setStatusDesc(task.getStatus().getDescription());
        vo.setProgress(task.getProgress());
        vo.setWorkerNodeId(task.getWorkerNodeId());
        vo.setOutputPath(task.getOutputPath());
        vo.setErrorMessage(task.getErrorMessage());
        return vo;
    }

    public Map<String, Long> getTaskStatistics() {
        return Map.of(
                "total", taskRepository.count(),
                "pending", taskRepository.countByStatus(TaskStatus.PENDING),
                "processing", taskRepository.countByStatus(TaskStatus.PROCESSING),
                "completed", taskRepository.countByStatus(TaskStatus.COMPLETED),
                "failed", taskRepository.countByStatus(TaskStatus.FAILED)
        );
    }

    public TaskRepository getTaskRepository() {
        return taskRepository;
    }
}
