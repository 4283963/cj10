import time
import threading
import logging
import platform
from typing import Dict
from datetime import datetime

import psutil

from utils.redis_client import RedisClient

logger = logging.getLogger(__name__)


class NodeManager:
    NODES_KEY = "transcode:nodes"
    NODE_INFO_PREFIX = "transcode:node:"
    HEARTBEAT_PREFIX = "transcode:node:heartbeat:"
    NODE_STATUS_ONLINE = "online"
    NODE_STATUS_OFFLINE = "offline"
    NODE_STATUS_BUSY = "busy"

    def __init__(
        self,
        redis_client: RedisClient,
        worker_config: Dict,
        ffmpeg_config: Dict,
    ):
        self.redis = redis_client
        self.worker_config = worker_config
        self.ffmpeg_config = ffmpeg_config

        self.node_id = worker_config.get("node_id", f"node-{int(time.time())}")
        self.node_name = worker_config.get("node_name", self.node_id)
        self.node_ip = worker_config.get("node_ip", "127.0.0.1")
        self.heartbeat_interval = worker_config.get("heartbeat_interval", 5)
        self.heartbeat_timeout = self.heartbeat_interval * 3

        self._status = self.NODE_STATUS_ONLINE
        self._running = False
        self._heartbeat_thread = None
        self._lock = threading.Lock()
        self._current_tasks = 0
        self._max_tasks = worker_config.get("concurrency", 2)

    @property
    def status(self) -> str:
        with self._lock:
            return self._status

    @status.setter
    def status(self, value: str):
        with self._lock:
            self._status = value

    @property
    def current_tasks(self) -> int:
        with self._lock:
            return self._current_tasks

    def increment_tasks(self):
        with self._lock:
            self._current_tasks += 1
            if self._current_tasks >= self._max_tasks:
                self._status = self.NODE_STATUS_BUSY

    def decrement_tasks(self):
        with self._lock:
            self._current_tasks = max(0, self._current_tasks - 1)
            if self._current_tasks < self._max_tasks and self._status == self.NODE_STATUS_BUSY:
                self._status = self.NODE_STATUS_ONLINE

    def _get_system_info(self) -> Dict:
        try:
            cpu_percent = psutil.cpu_percent(interval=0.5)
            memory = psutil.virtual_memory()
            disk = psutil.disk_usage("/")
            load_avg = psutil.getloadavg() if hasattr(psutil, "getloadavg") else (0, 0, 0)
        except Exception as e:
            logger.error(f"Failed to get system info: {e}")
            cpu_percent = 0.0
            memory = type("obj", (object,), {"percent": 0.0, "total": 0, "used": 0})()
            disk = type("obj", (object,), {"percent": 0.0, "total": 0, "used": 0})()
            load_avg = (0, 0, 0)

        return {
            "cpu_percent": cpu_percent,
            "memory_percent": memory.percent,
            "memory_total": memory.total,
            "memory_used": memory.used,
            "disk_percent": disk.percent,
            "disk_total": disk.total,
            "disk_used": disk.used,
            "load_avg_1min": load_avg[0],
            "load_avg_5min": load_avg[1],
            "load_avg_15min": load_avg[2],
        }

    def _get_node_info(self) -> Dict:
        system_info = self._get_system_info()
        supported_formats = self.ffmpeg_config.get("supported_formats", [])
        supported_video_codecs = self.ffmpeg_config.get("supported_video_codecs", [])
        supported_audio_codecs = self.ffmpeg_config.get("supported_audio_codecs", [])

        node_info = {
            "node_id": self.node_id,
            "node_name": self.node_name,
            "node_ip": self.node_ip,
            "status": self.status,
            "current_tasks": self.current_tasks,
            "max_tasks": self._max_tasks,
            "os": platform.system(),
            "os_version": platform.version(),
            "python_version": platform.python_version(),
            "architecture": platform.machine(),
            "supported_formats": supported_formats,
            "supported_video_codecs": supported_video_codecs,
            "supported_audio_codecs": supported_audio_codecs,
            "last_heartbeat": datetime.now().isoformat(),
            "start_time": getattr(self, "_start_time", datetime.now().isoformat()),
        }
        node_info.update(system_info)
        return node_info

    def register(self) -> bool:
        try:
            self._start_time = datetime.now().isoformat()
            node_info = self._get_node_info()
            node_key = f"{self.NODE_INFO_PREFIX}{self.node_id}"

            self.redis.hset_json(self.NODES_KEY, self.node_id, node_info)
            self.redis.set_json(node_key, node_info, ex=self.heartbeat_timeout)

            logger.info(f"Node registered: {self.node_id} ({self.node_name})")
            return True
        except Exception as e:
            logger.error(f"Failed to register node: {e}")
            return False

    def unregister(self) -> bool:
        try:
            node_key = f"{self.NODE_INFO_PREFIX}{self.node_id}"

            offline_info = self._get_node_info()
            offline_info["status"] = self.NODE_STATUS_OFFLINE

            self.redis.hset_json(self.NODES_KEY, self.node_id, offline_info)
            self.redis.delete(node_key)

            logger.info(f"Node unregistered: {self.node_id}")
            return True
        except Exception as e:
            logger.error(f"Failed to unregister node: {e}")
            return False

    def send_heartbeat(self) -> bool:
        try:
            node_info = self._get_node_info()
            node_key = f"{self.NODE_INFO_PREFIX}{self.node_id}"
            heartbeat_key = f"{self.HEARTBEAT_PREFIX}{self.node_id}"

            self.redis.hset_json(self.NODES_KEY, self.node_id, node_info)
            self.redis.set_json(node_key, node_info, ex=self.heartbeat_timeout)
            self.redis.set_json(heartbeat_key, {
                "node_id": self.node_id,
                "timestamp": time.time(),
                "status": self.status,
            }, ex=self.heartbeat_timeout)

            logger.debug(f"Heartbeat sent: {self.node_id}, status={self.status}")
            return True
        except Exception as e:
            logger.error(f"Failed to send heartbeat: {e}")
            return False

    def _heartbeat_loop(self):
        logger.info(f"Heartbeat loop started, interval={self.heartbeat_interval}s")
        while self._running:
            try:
                self.send_heartbeat()
            except Exception as e:
                logger.error(f"Heartbeat error: {e}")

            for _ in range(self.heartbeat_interval * 10):
                if not self._running:
                    break
                time.sleep(0.1)

        logger.info("Heartbeat loop stopped")

    def start(self):
        if self._running:
            logger.warning("Node manager already running")
            return

        if not self.register():
            raise RuntimeError("Failed to register node")

        self._running = True
        self._heartbeat_thread = threading.Thread(target=self._heartbeat_loop, daemon=True)
        self._heartbeat_thread.start()
        logger.info("Node manager started")

    def stop(self):
        if not self._running:
            return

        self._running = False
        if self._heartbeat_thread:
            self._heartbeat_thread.join(timeout=5)

        self.unregister()
        logger.info("Node manager stopped")

    def can_accept_task(self) -> bool:
        with self._lock:
            return self._current_tasks < self._max_tasks and self._status != self.NODE_STATUS_OFFLINE
