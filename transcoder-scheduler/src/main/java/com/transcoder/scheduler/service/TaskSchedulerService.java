package com.transcoder.scheduler.service;

import com.transcoder.scheduler.entity.NodeStatus;
import com.transcoder.scheduler.entity.TaskStatus;
import com.transcoder.scheduler.entity.TranscodeNode;
import com.transcoder.scheduler.entity.TranscodeTask;
import com.transcoder.scheduler.websocket.ProgressPushManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

@Service
public class TaskSchedulerService {

    private static final Logger log = LoggerFactory.getLogger(TaskSchedulerService.class);

    private final TaskService taskService;
    private final NodeService nodeService;
    private final RedisQueueService redisQueueService;
    private final ProgressPushManager progressPushManager;

    public TaskSchedulerService(TaskService taskService, NodeService nodeService,
                                RedisQueueService redisQueueService,
                                ProgressPushManager progressPushManager) {
        this.taskService = taskService;
        this.nodeService = nodeService;
        this.redisQueueService = redisQueueService;
        this.progressPushManager = progressPushManager;
    }

    @Scheduled(fixedRateString = "${transcoder.scheduler.schedule-interval:5000}")
    public void scheduleTasks() {
        try {
            nodeService.checkAndUpdateOfflineNodes();
            syncTaskStatusFromRedis();
            log.debug("调度周期执行完成");
        } catch (Exception e) {
            log.error("任务调度异常", e);
        }
    }

    private void syncTaskStatusFromRedis() {
        List<TranscodeTask> processingTasks = taskService.getTaskRepository().findByStatus(TaskStatus.PROCESSING);
        for (TranscodeTask task : processingTasks) {
            try {
                Map<String, Object> statusMap = redisQueueService.getTaskStatus(task.getId());
                if (statusMap != null && !statusMap.isEmpty()) {
                    String statusStr = (String) statusMap.get("status");
                    Object progressObj = statusMap.get("progress");
                    String nodeId = (String) statusMap.get("node_id");
                    String outputFile = (String) statusMap.get("output_file");
                    String error = (String) statusMap.get("error");

                    Integer progress = null;
                    if (progressObj != null) {
                        progress = ((Number) progressObj).intValue();
                    }

                    TaskStatus newStatus = null;
                    if ("completed".equalsIgnoreCase(statusStr)) {
                        newStatus = TaskStatus.COMPLETED;
                    } else if ("failed".equalsIgnoreCase(statusStr)) {
                        newStatus = TaskStatus.FAILED;
                    } else if ("processing".equalsIgnoreCase(statusStr)) {
                        newStatus = TaskStatus.PROCESSING;
                    }

                    if (newStatus != null || progress != null) {
                        taskService.updateTaskProgress(
                                task.getId(),
                                nodeId,
                                progress,
                                newStatus,
                                outputFile,
                                error
                        );
                    }

                    statusMap.put("task_id", task.getId());
                    statusMap.put("fileName", task.getFileName());
                    statusMap.put("targetFormat", task.getTargetFormat());
                    statusMap.put("resolution", task.getResolution());
                    progressPushManager.updateProgress(task.getId(), statusMap);
                }
            } catch (Exception e) {
                log.warn("同步任务状态失败: taskId={}", task.getId(), e);
            }
        }
    }

    public void requeueFailedTask(String taskId) {
        TranscodeTask task = taskService.getTaskEntityById(taskId);
        if (task != null && task.getStatus() == TaskStatus.FAILED) {
            task.setStatus(TaskStatus.PENDING);
            task.setProgress(0);
            task.setErrorMessage(null);
            task.setWorkerNodeId(null);
            task.setStartedAt(null);
            task.setFinishedAt(null);
            taskService.updateTask(task);
            redisQueueService.pushTask(task);
            log.info("任务重新入队: taskId={}", taskId);
        }
    }

    public List<TranscodeNode> getAvailableNodes() {
        return nodeService.getAvailableNodes();
    }
}
