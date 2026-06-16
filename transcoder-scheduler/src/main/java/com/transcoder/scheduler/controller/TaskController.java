package com.transcoder.scheduler.controller;

import com.transcoder.scheduler.common.Result;
import com.transcoder.scheduler.dto.TaskQueryRequest;
import com.transcoder.scheduler.dto.TaskSubmitRequest;
import com.transcoder.scheduler.service.TaskService;
import com.transcoder.scheduler.vo.PageResult;
import com.transcoder.scheduler.vo.TaskStatusVO;
import com.transcoder.scheduler.vo.TaskVO;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {

    private final TaskService taskService;

    public TaskController(TaskService taskService) {
        this.taskService = taskService;
    }

    @PostMapping
    public Result<TaskVO> submitTask(@Valid @RequestBody TaskSubmitRequest request) {
        TaskVO taskVO = taskService.submitTask(request);
        return Result.success(taskVO);
    }

    @GetMapping
    public Result<PageResult<TaskVO>> getTaskList(TaskQueryRequest request) {
        PageResult<TaskVO> pageResult = taskService.getTaskList(request);
        return Result.success(pageResult);
    }

    @GetMapping("/{id}")
    public Result<TaskVO> getTaskById(@PathVariable String id) {
        TaskVO taskVO = taskService.getTaskById(id);
        return Result.success(taskVO);
    }

    @GetMapping("/{id}/status")
    public Result<TaskStatusVO> getTaskStatus(@PathVariable String id) {
        TaskStatusVO statusVO = taskService.getTaskStatus(id);
        return Result.success(statusVO);
    }

    @GetMapping("/statistics")
    public Result<Map<String, Long>> getTaskStatistics() {
        Map<String, Long> statistics = taskService.getTaskStatistics();
        return Result.success(statistics);
    }
}
