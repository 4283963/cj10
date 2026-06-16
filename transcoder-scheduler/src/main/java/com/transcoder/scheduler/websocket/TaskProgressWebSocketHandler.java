package com.transcoder.scheduler.websocket;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

@Component
public class TaskProgressWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(TaskProgressWebSocketHandler.class);

    private final ObjectMapper objectMapper;
    private final ProgressPushManager pushManager;

    private final Map<String, WebSocketSession> sessions = new ConcurrentHashMap<>();

    public TaskProgressWebSocketHandler(ObjectMapper objectMapper, ProgressPushManager pushManager) {
        this.objectMapper = objectMapper;
        this.pushManager = pushManager;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        String sessionId = session.getId();
        sessions.put(sessionId, session);
        log.info("WebSocket 连接建立: sessionId={}, 当前连接数={}", sessionId, sessions.size());
        pushManager.addSubscriber(session);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        log.debug("收到客户端消息: sessionId={}, msg={}", session.getId(), message.getPayload());
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) throws Exception {
        log.warn("WebSocket 传输错误: sessionId={}, error={}", session.getId(), exception.getMessage());
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) throws Exception {
        String sessionId = session.getId();
        sessions.remove(sessionId);
        pushManager.removeSubscriber(session);
        log.info("WebSocket 连接关闭: sessionId={}, status={}, 当前连接数={}", sessionId, status, sessions.size());
    }

    public int getConnectionCount() {
        return sessions.size();
    }
}
