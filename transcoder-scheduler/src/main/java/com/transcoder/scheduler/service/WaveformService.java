package com.transcoder.scheduler.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.transcoder.scheduler.config.SchedulerProperties;
import com.transcoder.scheduler.entity.TranscodeNode;
import com.transcoder.scheduler.entity.TranscodeTask;
import com.transcoder.scheduler.entity.WaveformData;
import com.transcoder.scheduler.exception.BusinessException;
import com.transcoder.scheduler.repository.TaskRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.io.InputStream;
import java.util.List;
import java.util.Map;

@Service
public class WaveformService {

    private static final Logger log = LoggerFactory.getLogger(WaveformService.class);

    private final RedisTemplate<String, Object> redisTemplate;
    private final ObjectMapper objectMapper;
    private final SchedulerProperties schedulerProperties;
    private final TaskRepository taskRepository;
    private final RedisQueueService redisQueueService;
    private final RestTemplate restTemplate;

    @Value("${transcoder.preview.connect-timeout:5000}")
    private int connectTimeout;

    @Value("${transcoder.preview.read-timeout:30000}")
    private int readTimeout;

    public WaveformService(RedisTemplate<String, Object> redisTemplate,
                           ObjectMapper objectMapper,
                           SchedulerProperties schedulerProperties,
                           TaskRepository taskRepository,
                           RedisQueueService redisQueueService,
                           RestTemplate restTemplate) {
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
        this.schedulerProperties = schedulerProperties;
        this.taskRepository = taskRepository;
        this.redisQueueService = redisQueueService;
        this.restTemplate = restTemplate;
    }

    public WaveformData getWaveformData(String taskId) {
        String key = schedulerProperties.getTaskStatusPrefix() + taskId + ":waveform";
        Object value = redisTemplate.opsForValue().get(key);
        
        if (value == null) {
            throw new BusinessException("波形数据不存在，任务ID: " + taskId);
        }
        
        try {
            WaveformData waveformData = objectMapper.readValue(value.toString(), WaveformData.class);
            if (waveformData.getTaskId() == null) {
                waveformData.setTaskId(taskId);
            }
            return waveformData;
        } catch (JsonProcessingException e) {
            log.error("波形数据反序列化失败: taskId={}", taskId, e);
            throw new BusinessException("波形数据解析失败");
        }
    }

    public InputStream requestSlicePreview(String taskId, double startTime, double duration) {
        TranscodeTask task = taskRepository.findById(taskId)
                .orElseThrow(() -> new BusinessException("任务不存在，任务ID: " + taskId));

        String workerNodeId = task.getWorkerNodeId();
        TranscodeNode targetNode = null;

        if (workerNodeId != null && !workerNodeId.isEmpty()) {
            targetNode = redisQueueService.getNodeFromRedis(workerNodeId);
            if (targetNode == null) {
                log.warn("任务指定的节点不在线，尝试从数据库获取: nodeId={}", workerNodeId);
            }
        }

        if (targetNode == null) {
            List<TranscodeNode> onlineNodes = redisQueueService.getOnlineNodes();
            if (onlineNodes.isEmpty()) {
                throw new BusinessException("没有可用的在线节点");
            }
            targetNode = onlineNodes.get(0);
            log.info("使用第一个可用节点处理预览请求: nodeId={}, name={}", targetNode.getId(), targetNode.getName());
        }

        String nodeUrl = buildNodeUrl(targetNode, taskId, startTime, duration);
        log.info("转发切片预览请求到节点: nodeId={}, url={}", targetNode.getId(), nodeUrl);

        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setAccept(List.of(MediaType.APPLICATION_OCTET_STREAM));
            HttpEntity<Void> requestEntity = new HttpEntity<>(headers);

            ResponseEntity<byte[]> response = restTemplate.exchange(
                    nodeUrl,
                    HttpMethod.GET,
                    requestEntity,
                    byte[].class
            );

            if (response.getStatusCode() == HttpStatus.OK && response.getBody() != null) {
                return new java.io.ByteArrayInputStream(response.getBody());
            } else {
                throw new BusinessException("节点返回非预期响应: " + response.getStatusCode());
            }
        } catch (Exception e) {
            log.error("转发切片预览请求失败: nodeId={}, taskId={}", targetNode.getId(), taskId, e);
            throw new BusinessException("切片预览请求失败: " + e.getMessage());
        }
    }

    private String buildNodeUrl(TranscodeNode node, String taskId, double startTime, double duration) {
        String ip = node.getIp();
        Integer port = node.getPort();
        if (port == null) {
            port = 8000;
        }
        return String.format("http://%s:%d/api/preview/slice?taskId=%s&startTime=%.2f&duration=%.2f",
                ip, port, taskId, startTime, duration);
    }

    public Map<String, Object> getTaskStatusFromRedis(String taskId) {
        return redisQueueService.getTaskStatus(taskId);
    }
}
