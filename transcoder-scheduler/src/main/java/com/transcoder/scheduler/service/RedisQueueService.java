package com.transcoder.scheduler.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.transcoder.scheduler.config.SchedulerProperties;
import com.transcoder.scheduler.entity.TranscodeNode;
import com.transcoder.scheduler.entity.TranscodeTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.concurrent.TimeUnit;

@Service
public class RedisQueueService {

    private static final Logger log = LoggerFactory.getLogger(RedisQueueService.class);

    private final SchedulerProperties schedulerProperties;
    private final RedisTemplate<String, Object> redisTemplate;
    private final ObjectMapper objectMapper;

    public RedisQueueService(SchedulerProperties schedulerProperties,
                             RedisTemplate<String, Object> redisTemplate,
                             ObjectMapper objectMapper) {
        this.schedulerProperties = schedulerProperties;
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
    }

    public void pushTask(TranscodeTask task) {
        try {
            Map<String, Object> taskData = buildTaskPayload(task);
            String taskJson = objectMapper.writeValueAsString(taskData);
            redisTemplate.opsForList().leftPush(schedulerProperties.getPendingTasksKey(), taskJson);
            log.debug("任务入队: taskId={}", task.getId());
        } catch (JsonProcessingException e) {
            log.error("任务序列化失败: taskId={}", task.getId(), e);
        }
    }

    private Map<String, Object> buildTaskPayload(TranscodeTask task) {
        Map<String, Object> taskData = new HashMap<>();
        taskData.put("task_id", task.getId());
        taskData.put("file_name", task.getFileName());

        Map<String, Object> params = new HashMap<>();
        params.put("input_file", task.getSourcePath());
        params.put("output_format", task.getTargetFormat());
        params.put("resolution", task.getResolution());
        if (task.getBitrate() != null) {
            params.put("video_bitrate", task.getBitrate() + "k");
        }
        taskData.put("params", params);

        return taskData;
    }

    public Long getPendingQueueSize() {
        return redisTemplate.opsForList().size(schedulerProperties.getPendingTasksKey());
    }

    public void setTaskStatus(String taskId, Map<String, Object> status) {
        String key = schedulerProperties.getTaskStatusPrefix() + taskId;
        try {
            String json = objectMapper.writeValueAsString(status);
            redisTemplate.opsForValue().set(key, json, schedulerProperties.getTaskStatusTtl(), TimeUnit.SECONDS);
        } catch (JsonProcessingException e) {
            log.error("任务状态序列化失败: taskId={}", taskId, e);
        }
    }

    public Map<String, Object> getTaskStatus(String taskId) {
        String key = schedulerProperties.getTaskStatusPrefix() + taskId;
        Object value = redisTemplate.opsForValue().get(key);
        if (value == null) {
            return null;
        }
        try {
            return objectMapper.readValue(value.toString(), Map.class);
        } catch (JsonProcessingException e) {
            log.error("任务状态反序列化失败: taskId={}", taskId, e);
            return null;
        }
    }

    public boolean hasTaskStatus(String taskId) {
        String key = schedulerProperties.getTaskStatusPrefix() + taskId;
        return Boolean.TRUE.equals(redisTemplate.hasKey(key));
    }

    public void deleteTaskStatus(String taskId) {
        String key = schedulerProperties.getTaskStatusPrefix() + taskId;
        redisTemplate.delete(key);
    }

    public Map<String, Object> getTaskResult(String taskId) {
        String key = schedulerProperties.getTaskResultPrefix() + taskId;
        Object value = redisTemplate.opsForValue().get(key);
        if (value == null) {
            return null;
        }
        try {
            return objectMapper.readValue(value.toString(), Map.class);
        } catch (JsonProcessingException e) {
            log.error("任务结果反序列化失败: taskId={}", taskId, e);
            return null;
        }
    }

    public void saveNodeHeartbeat(String nodeId, TranscodeNode node) {
        String key = schedulerProperties.getNodePrefix() + nodeId;
        try {
            String json = objectMapper.writeValueAsString(node);
            redisTemplate.opsForValue().set(key, json, schedulerProperties.getNodeHeartbeatTtl(), TimeUnit.SECONDS);
            redisTemplate.opsForHash().put(schedulerProperties.getNodeHashKey(), nodeId, json);
        } catch (JsonProcessingException e) {
            log.error("节点信息序列化失败: nodeId={}", nodeId, e);
        }
    }

    public TranscodeNode getNodeFromRedis(String nodeId) {
        String key = schedulerProperties.getNodePrefix() + nodeId;
        Object value = redisTemplate.opsForValue().get(key);
        if (value == null) {
            return null;
        }
        try {
            return objectMapper.readValue(value.toString(), TranscodeNode.class);
        } catch (JsonProcessingException e) {
            log.error("节点信息反序列化失败: nodeId={}", nodeId, e);
            return null;
        }
    }

    public List<TranscodeNode> getOnlineNodes() {
        Map<Object, Object> nodeMap = redisTemplate.opsForHash().entries(schedulerProperties.getNodeHashKey());
        List<TranscodeNode> nodes = new ArrayList<>();
        for (Object value : nodeMap.values()) {
            try {
                TranscodeNode node = objectMapper.readValue(value.toString(), TranscodeNode.class);
                String key = schedulerProperties.getNodePrefix() + node.getId();
                if (Boolean.TRUE.equals(redisTemplate.hasKey(key))) {
                    nodes.add(node);
                } else {
                    redisTemplate.opsForHash().delete(schedulerProperties.getNodeHashKey(), node.getId());
                }
            } catch (JsonProcessingException e) {
                log.warn("节点信息解析失败", e);
            }
        }
        return nodes;
    }

    public Set<Object> getOnlineNodeIds() {
        return redisTemplate.opsForHash().keys(schedulerProperties.getNodeHashKey());
    }

    public void removeNode(String nodeId) {
        redisTemplate.opsForHash().delete(schedulerProperties.getNodeHashKey(), nodeId);
        redisTemplate.delete(schedulerProperties.getNodePrefix() + nodeId);
    }

    public void addToProcessingSet(String taskId) {
        redisTemplate.opsForSet().add(schedulerProperties.getProcessingTasksKey(), taskId);
    }

    public void removeFromProcessingSet(String taskId) {
        redisTemplate.opsForSet().remove(schedulerProperties.getProcessingTasksKey(), taskId);
    }

    public boolean isTaskProcessing(String taskId) {
        return Boolean.TRUE.equals(redisTemplate.opsForSet().isMember(schedulerProperties.getProcessingTasksKey(), taskId));
    }
}
