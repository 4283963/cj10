package com.transcoder.scheduler.websocket;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

@Component
public class ProgressPushManager {

    private static final Logger log = LoggerFactory.getLogger(ProgressPushManager.class);

    public static final int PUSH_INTERVAL_MS = 500;
    public static final int MIN_PROGRESS_DELTA = 1;

    private final ObjectMapper objectMapper;

    private final Map<String, Map<String, Object>> progressBuffer = new ConcurrentHashMap<>();
    private final List<WebSocketSession> subscribers = new CopyOnWriteArrayList<>();
    private final Map<String, Double> lastPushedProgress = new ConcurrentHashMap<>();

    private ScheduledExecutorService scheduler;
    private final AtomicBoolean hasUpdates = new AtomicBoolean(false);

    public ProgressPushManager(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public void init() {
        scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "progress-push-thread");
            t.setDaemon(true);
            return t;
        });

        scheduler.scheduleAtFixedRate(
                this::flushBuffer,
                PUSH_INTERVAL_MS,
                PUSH_INTERVAL_MS,
                TimeUnit.MILLISECONDS
        );

        log.info("进度推送管理器已启动，推送间隔={}ms", PUSH_INTERVAL_MS);
    }

    @PreDestroy
    public void shutdown() {
        if (scheduler != null) {
            scheduler.shutdown();
            try {
                if (!scheduler.awaitTermination(2, TimeUnit.SECONDS)) {
                    scheduler.shutdownNow();
                }
            } catch (InterruptedException e) {
                scheduler.shutdownNow();
                Thread.currentThread().interrupt();
            }
        }
        log.info("进度推送管理器已关闭");
    }

    public void updateProgress(String taskId, Map<String, Object> statusData) {
        if (taskId == null || statusData == null) return;

        Object progressObj = statusData.get("progress");
        if (progressObj != null) {
            double currentProgress = ((Number) progressObj).doubleValue();
            Double last = lastPushedProgress.get(taskId);
            if (last != null && currentProgress < 100 && (currentProgress - last) < MIN_PROGRESS_DELTA) {
                return;
            }
        }

        progressBuffer.put(taskId, statusData);
        hasUpdates.set(true);
    }

    public void batchUpdateProgress(Collection<Map<String, Object>> statusList) {
        if (statusList == null || statusList.isEmpty()) return;
        for (Map<String, Object> status : statusList) {
            Object taskId = status.get("task_id");
            if (taskId != null) {
                updateProgress(taskId.toString(), status);
            }
        }
    }

    public void addSubscriber(WebSocketSession session) {
        if (session != null && session.isOpen()) {
            if (!subscribers.contains(session)) {
                subscribers.add(session);
            }
            log.debug("新增推送订阅者: sessionId={}, 总订阅数={}", session.getId(), subscribers.size());
        }
    }

    public void removeSubscriber(WebSocketSession session) {
        subscribers.remove(session);
        log.debug("移除推送订阅者: sessionId={}, 总订阅数={}", session.getId(), subscribers.size());
    }

    private void flushBuffer() {
        try {
            if (!hasUpdates.get() || progressBuffer.isEmpty()) {
                return;
            }

            if (subscribers.isEmpty()) {
                progressBuffer.clear();
                hasUpdates.set(false);
                return;
            }

            List<Map<String, Object>> snapshot = new ArrayList<>(progressBuffer.values());
            progressBuffer.clear();
            hasUpdates.set(false);

            for (Map<String, Object> item : snapshot) {
                Object taskId = item.get("task_id");
                Object progress = item.get("progress");
                if (taskId != null && progress != null) {
                    lastPushedProgress.put(taskId.toString(), ((Number) progress).doubleValue());
                }
            }

            Map<String, Object> pushPayload = Map.of(
                    "type", "tasks.progress.batch",
                    "timestamp", System.currentTimeMillis(),
                    "count", snapshot.size(),
                    "data", snapshot
            );

            String json = objectMapper.writeValueAsString(pushPayload);
            TextMessage message = new TextMessage(json);

            int pushedCount = 0;
            for (WebSocketSession session : subscribers) {
                try {
                    if (session.isOpen()) {
                        session.sendMessage(message);
                        pushedCount++;
                    }
                } catch (Exception e) {
                    log.warn("推送进度失败: sessionId={}, error={}", session.getId(), e.getMessage());
                }
            }

            log.debug("批量推送进度: 任务数={}, 订阅者数={}", snapshot.size(), pushedCount);

            cleanupOldProgressCache();

        } catch (Exception e) {
            log.error("刷新进度缓冲区异常", e);
        }
    }

    private void cleanupOldProgressCache() {
        if (lastPushedProgress.size() > 500) {
            List<String> toRemove = new ArrayList<>();
            int count = 0;
            for (Map.Entry<String, Double> entry : lastPushedProgress.entrySet()) {
                if (entry.getValue() >= 100.0 && count++ < 200) {
                    toRemove.add(entry.getKey());
                }
            }
            for (String key : toRemove) {
                lastPushedProgress.remove(key);
            }
        }
    }

    public int getBufferSize() {
        return progressBuffer.size();
    }

    public int getSubscriberCount() {
        return subscribers.size();
    }
}
