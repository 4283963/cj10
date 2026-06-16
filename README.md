# 音视频素材管理与转码协同系统

## 系统架构

```
┌─────────────────────────┐       ┌────────────────────────────┐       ┌───────────────────────┐
│  Desktop Client         │       │  Transcoder Scheduler      │       │  Transcoder Worker    │
│  (Electron + React)     │──────▶│  (Java Spring Boot)        │──────▶│  (Python + FFmpeg)    │
│  - 素材拖拽上传          │  HTTP │  - 任务接收与分发          │  Redis│  - FFmpeg 转码执行    │
│  - 波形图展示            │       │  - 节点管理                │       │  - 实时状态上报        │
│  - 元数据展示            │       │  - 状态聚合                │       │  - 任务消费            │
│  - 转码任务监控          │       │                            │       │                       │
└─────────────────────────┘       └────────────────────────────┘       └───────────────────────┘
```

## 模块说明

### 1. desktop-client - 桌面客户端
- 技术栈：Electron + React + TypeScript + Vite
- 主路由：`/assets/manager`
- 功能：素材拖拽上传、波形图预览、元数据展示、转码任务管理

### 2. transcoder-scheduler - 转码核心调度器
- 技术栈：Java 17 + Spring Boot 3 + Redis
- 功能：任务接收、节点调度、状态管理、REST API

### 3. transcoder-worker - 分布式转码工作节点
- 技术栈：Python 3.10 + FFmpeg + Redis
- 功能：任务消费、FFmpeg 转码、实时进度上报

## 快速开始

详见各模块目录下的 README。
