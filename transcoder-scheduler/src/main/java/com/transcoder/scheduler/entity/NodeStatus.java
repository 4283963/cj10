package com.transcoder.scheduler.entity;

public enum NodeStatus {
    ONLINE("在线"),
    OFFLINE("离线"),
    BUSY("忙碌"),
    IDLE("空闲");

    private final String description;

    NodeStatus(String description) {
        this.description = description;
    }

    public String getDescription() {
        return description;
    }
}
