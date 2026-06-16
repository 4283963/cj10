package com.transcoder.scheduler.service;

import com.transcoder.scheduler.config.SchedulerProperties;
import com.transcoder.scheduler.dto.NodeHeartbeatRequest;
import com.transcoder.scheduler.dto.NodeRegisterRequest;
import com.transcoder.scheduler.entity.NodeStatus;
import com.transcoder.scheduler.entity.TranscodeNode;
import com.transcoder.scheduler.exception.BusinessException;
import com.transcoder.scheduler.repository.NodeRepository;
import com.transcoder.scheduler.vo.NodeVO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class NodeService {

    private static final Logger log = LoggerFactory.getLogger(NodeService.class);

    private final NodeRepository nodeRepository;
    private final RedisQueueService redisQueueService;
    private final SchedulerProperties schedulerProperties;

    public NodeService(NodeRepository nodeRepository, RedisQueueService redisQueueService,
                       SchedulerProperties schedulerProperties) {
        this.nodeRepository = nodeRepository;
        this.redisQueueService = redisQueueService;
        this.schedulerProperties = schedulerProperties;
    }

    public NodeVO registerNode(NodeRegisterRequest request) {
        TranscodeNode node = nodeRepository.findByIpAndPort(request.getIp(), request.getPort())
                .orElse(null);

        if (node == null) {
            node = new TranscodeNode();
            BeanUtils.copyProperties(request, node);
            node.setStatus(NodeStatus.ONLINE);
            node.setRegisteredAt(LocalDateTime.now());
            node.setLastHeartbeat(LocalDateTime.now());
        } else {
            node.setName(request.getName());
            node.setCapabilities(request.getCapabilities());
            node.setStatus(NodeStatus.ONLINE);
            node.setLastHeartbeat(LocalDateTime.now());
        }

        TranscodeNode savedNode = nodeRepository.save(node);

        redisQueueService.saveNodeHeartbeat(savedNode.getId(), savedNode);

        log.info("节点注册成功: nodeId={}, name={}, ip={}", savedNode.getId(), savedNode.getName(), savedNode.getIp());
        return convertToVO(savedNode);
    }

    public NodeVO heartbeat(NodeHeartbeatRequest request) {
        TranscodeNode node = nodeRepository.findById(request.getNodeId())
                .orElseThrow(() -> new BusinessException("节点不存在"));

        if (request.getStatus() != null && !request.getStatus().isEmpty()) {
            node.setStatus(NodeStatus.valueOf(request.getStatus()));
        }
        if (request.getCpuUsage() != null) {
            node.setCpuUsage(request.getCpuUsage());
        }
        if (request.getMemoryUsage() != null) {
            node.setMemoryUsage(request.getMemoryUsage());
        }
        if (request.getCapabilities() != null) {
            node.setCapabilities(request.getCapabilities());
        }
        node.setLastHeartbeat(LocalDateTime.now());

        TranscodeNode savedNode = nodeRepository.save(node);

        redisQueueService.saveNodeHeartbeat(savedNode.getId(), savedNode);

        return convertToVO(savedNode);
    }

    public List<NodeVO> getNodeList() {
        List<TranscodeNode> nodes = nodeRepository.findAll();
        return nodes.stream().map(this::convertToVO).collect(Collectors.toList());
    }

    public List<NodeVO> getOnlineNodes() {
        List<TranscodeNode> nodes = redisQueueService.getOnlineNodes();
        if (nodes.isEmpty()) {
            nodes = nodeRepository.findByStatusIn(List.of(NodeStatus.ONLINE, NodeStatus.IDLE, NodeStatus.BUSY));
        }
        return nodes.stream().map(this::convertToVO).collect(Collectors.toList());
    }

    public NodeVO getNodeById(String id) {
        TranscodeNode node = nodeRepository.findById(id)
                .orElseThrow(() -> new BusinessException("节点不存在"));
        return convertToVO(node);
    }

    public void checkAndUpdateOfflineNodes() {
        List<TranscodeNode> allNodes = nodeRepository.findAll();
        LocalDateTime threshold = LocalDateTime.now().minusSeconds(schedulerProperties.getNodeHeartbeatTtl() * 3L);

        for (TranscodeNode node : allNodes) {
            if (node.getLastHeartbeat() != null && node.getLastHeartbeat().isBefore(threshold)) {
                if (node.getStatus() != NodeStatus.OFFLINE) {
                    node.setStatus(NodeStatus.OFFLINE);
                    nodeRepository.save(node);
                    log.warn("节点离线: nodeId={}, name={}", node.getId(), node.getName());
                }
            }
        }
    }

    public List<TranscodeNode> getAvailableNodes() {
        List<TranscodeNode> onlineNodes = redisQueueService.getOnlineNodes();

        if (onlineNodes.isEmpty()) {
            onlineNodes = nodeRepository.findByStatus(NodeStatus.IDLE);
        }

        List<TranscodeNode> availableNodes = new ArrayList<>();
        for (TranscodeNode node : onlineNodes) {
            if (node.getStatus() == NodeStatus.IDLE || node.getStatus() == NodeStatus.ONLINE) {
                availableNodes.add(node);
            }
        }

        return availableNodes;
    }

    public void updateNodeStatus(String nodeId, NodeStatus status) {
        TranscodeNode node = nodeRepository.findById(nodeId)
                .orElseThrow(() -> new BusinessException("节点不存在"));
        node.setStatus(status);
        node.setLastHeartbeat(LocalDateTime.now());
        TranscodeNode savedNode = nodeRepository.save(node);
        redisQueueService.saveNodeHeartbeat(nodeId, savedNode);
    }

    private NodeVO convertToVO(TranscodeNode node) {
        NodeVO vo = new NodeVO();
        BeanUtils.copyProperties(node, vo);
        vo.setStatusDesc(node.getStatus().getDescription());
        return vo;
    }

    public Map<String, Object> getNodeStatistics() {
        long total = nodeRepository.count();
        long online = nodeRepository.findByStatusIn(List.of(NodeStatus.ONLINE, NodeStatus.IDLE, NodeStatus.BUSY)).size();
        long offline = nodeRepository.findByStatus(NodeStatus.OFFLINE).size();

        return Map.of(
                "total", total,
                "online", online,
                "offline", offline
        );
    }
}
