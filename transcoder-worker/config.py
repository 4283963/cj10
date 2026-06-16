import os
import yaml
import uuid
import socket
from typing import Any, Dict
from pathlib import Path


class Config:
    _instance = None

    def __new__(cls, config_path: str = None):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._load_config(config_path)
        return cls._instance

    def _load_config(self, config_path: str = None):
        if config_path is None:
            base_dir = Path(__file__).parent
            config_path = os.path.join(base_dir, "config", "config.yaml")

        if not os.path.exists(config_path):
            raise FileNotFoundError(f"Config file not found: {config_path}")

        with open(config_path, "r", encoding="utf-8") as f:
            self._config = yaml.safe_load(f)

        self._init_node_info()

    def _init_node_info(self):
        worker_config = self._config.get("worker", {})

        if not worker_config.get("node_id"):
            worker_config["node_id"] = f"node-{uuid.uuid4().hex[:8]}"

        if not worker_config.get("node_name"):
            worker_config["node_name"] = f"worker-{socket.gethostname()}"

        try:
            worker_config["node_ip"] = socket.gethostbyname(socket.gethostname())
        except socket.gaierror:
            worker_config["node_ip"] = "127.0.0.1"

    def get(self, key: str, default: Any = None) -> Any:
        keys = key.split(".")
        value = self._config
        for k in keys:
            if isinstance(value, dict) and k in value:
                value = value[k]
            else:
                return default
        return value

    def get_redis_config(self) -> Dict[str, Any]:
        redis_config = self._config.get("redis", {})
        return {
            "host": redis_config.get("host", "localhost"),
            "port": redis_config.get("port", 6379),
            "password": redis_config.get("password"),
            "db": redis_config.get("db", 0),
            "max_connections": redis_config.get("max_connections", 10),
            "socket_timeout": redis_config.get("socket_timeout", 5),
            "socket_connect_timeout": redis_config.get("socket_connect_timeout", 5),
        }

    def get_worker_config(self) -> Dict[str, Any]:
        return self._config.get("worker", {})

    def get_ffmpeg_config(self) -> Dict[str, Any]:
        return self._config.get("ffmpeg", {})

    def get_paths_config(self) -> Dict[str, Any]:
        return self._config.get("paths", {})

    def get_preview_server_config(self) -> Dict[str, Any]:
        return self._config.get("preview_server", {})


def get_config(config_path: str = None) -> Config:
    return Config(config_path)
