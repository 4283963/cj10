package com.transcoder.scheduler.dto;

import jakarta.validation.constraints.NotBlank;

public class NodeRegisterRequest {

    @NotBlank(message = "节点名称不能为空")
    private String name;

    @NotBlank(message = "节点IP不能为空")
    private String ip;

    private Integer port;

    private String capabilities;

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getIp() {
        return ip;
    }

    public void setIp(String ip) {
        this.ip = ip;
    }

    public Integer getPort() {
        return port;
    }

    public void setPort(Integer port) {
        this.port = port;
    }

    public String getCapabilities() {
        return capabilities;
    }

    public void setCapabilities(String capabilities) {
        this.capabilities = capabilities;
    }
}
