package com.transcoder.scheduler.config;

import com.transcoder.scheduler.websocket.TaskProgressWebSocketHandler;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final TaskProgressWebSocketHandler progressHandler;

    public WebSocketConfig(TaskProgressWebSocketHandler progressHandler) {
        this.progressHandler = progressHandler;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(progressHandler, "/ws/tasks/progress")
                .setAllowedOrigins("*");
    }
}
