package com.transcoder.scheduler.common;

public enum ResultCode {

    SUCCESS(200, "操作成功"),
    FAIL(500, "操作失败"),
    PARAM_ERROR(400, "参数错误"),
    UNAUTHORIZED(401, "未授权"),
    FORBIDDEN(403, "禁止访问"),
    NOT_FOUND(404, "资源不存在"),

    TASK_NOT_FOUND(1001, "任务不存在"),
    TASK_STATUS_ERROR(1002, "任务状态错误"),

    NODE_NOT_FOUND(2001, "节点不存在"),
    NODE_OFFLINE(2002, "节点已离线");

    private final Integer code;
    private final String message;

    ResultCode(Integer code, String message) {
        this.code = code;
        this.message = message;
    }

    public Integer getCode() {
        return code;
    }

    public String getMessage() {
        return message;
    }
}
