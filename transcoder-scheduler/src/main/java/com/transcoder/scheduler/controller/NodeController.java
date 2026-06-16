package com.transcoder.scheduler.controller;

import com.transcoder.scheduler.common.Result;
import com.transcoder.scheduler.dto.NodeHeartbeatRequest;
import com.transcoder.scheduler.dto.NodeRegisterRequest;
import com.transcoder.scheduler.service.NodeService;
import com.transcoder.scheduler.vo.NodeVO;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/nodes")
public class NodeController {

    private final NodeService nodeService;

    public NodeController(NodeService nodeService) {
        this.nodeService = nodeService;
    }

    @GetMapping
    public Result<List<NodeVO>> getNodeList() {
        List<NodeVO> nodes = nodeService.getNodeList();
        return Result.success(nodes);
    }

    @GetMapping("/online")
    public Result<List<NodeVO>> getOnlineNodes() {
        List<NodeVO> nodes = nodeService.getOnlineNodes();
        return Result.success(nodes);
    }

    @GetMapping("/{id}")
    public Result<NodeVO> getNodeById(@PathVariable String id) {
        NodeVO nodeVO = nodeService.getNodeById(id);
        return Result.success(nodeVO);
    }

    @PostMapping("/register")
    public Result<NodeVO> registerNode(@Valid @RequestBody NodeRegisterRequest request) {
        NodeVO nodeVO = nodeService.registerNode(request);
        return Result.success(nodeVO);
    }

    @PostMapping("/heartbeat")
    public Result<NodeVO> heartbeat(@Valid @RequestBody NodeHeartbeatRequest request) {
        NodeVO nodeVO = nodeService.heartbeat(request);
        return Result.success(nodeVO);
    }

    @GetMapping("/statistics")
    public Result<Map<String, Object>> getNodeStatistics() {
        Map<String, Object> statistics = nodeService.getNodeStatistics();
        return Result.success(statistics);
    }
}
