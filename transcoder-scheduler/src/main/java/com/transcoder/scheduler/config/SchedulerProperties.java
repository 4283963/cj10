package com.transcoder.scheduler.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "transcoder.scheduler")
public class SchedulerProperties {

    private String pendingTasksKey = "transcode:tasks:pending";

    private String processingTasksKey = "transcode:tasks:processing";

    private String taskStatusPrefix = "transcode:task:";

    private String taskResultPrefix = "transcode:task:result:";

    private Integer taskStatusTtl = 86400;

    private String nodeHashKey = "transcode:nodes";

    private String nodePrefix = "transcode:node:";

    private Integer nodeHeartbeatTtl = 30;

    private Integer scheduleInterval = 5000;

    public String getPendingTasksKey() {
        return pendingTasksKey;
    }

    public void setPendingTasksKey(String pendingTasksKey) {
        this.pendingTasksKey = pendingTasksKey;
    }

    public String getProcessingTasksKey() {
        return processingTasksKey;
    }

    public void setProcessingTasksKey(String processingTasksKey) {
        this.processingTasksKey = processingTasksKey;
    }

    public String getTaskStatusPrefix() {
        return taskStatusPrefix;
    }

    public void setTaskStatusPrefix(String taskStatusPrefix) {
        this.taskStatusPrefix = taskStatusPrefix;
    }

    public String getTaskResultPrefix() {
        return taskResultPrefix;
    }

    public void setTaskResultPrefix(String taskResultPrefix) {
        this.taskResultPrefix = taskResultPrefix;
    }

    public Integer getTaskStatusTtl() {
        return taskStatusTtl;
    }

    public void setTaskStatusTtl(Integer taskStatusTtl) {
        this.taskStatusTtl = taskStatusTtl;
    }

    public String getNodeHashKey() {
        return nodeHashKey;
    }

    public void setNodeHashKey(String nodeHashKey) {
        this.nodeHashKey = nodeHashKey;
    }

    public String getNodePrefix() {
        return nodePrefix;
    }

    public void setNodePrefix(String nodePrefix) {
        this.nodePrefix = nodePrefix;
    }

    public Integer getNodeHeartbeatTtl() {
        return nodeHeartbeatTtl;
    }

    public void setNodeHeartbeatTtl(Integer nodeHeartbeatTtl) {
        this.nodeHeartbeatTtl = nodeHeartbeatTtl;
    }

    public Integer getScheduleInterval() {
        return scheduleInterval;
    }

    public void setScheduleInterval(Integer scheduleInterval) {
        this.scheduleInterval = scheduleInterval;
    }
}
