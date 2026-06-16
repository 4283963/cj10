package com.transcoder.scheduler.entity;

public enum TaskStatus {
    PENDING("排队中"),
    PROCESSING("转码中"),
    COMPLETED("已完成"),
    FAILED("失败");

    private final String description;

    TaskStatus(String description) {
        this.description = description;
    }

    public String getDescription() {
        return description;
    }
}
