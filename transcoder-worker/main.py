import os
import sys
import signal
import logging
import argparse
from pathlib import Path

BASE_DIR = Path(__file__).parent
sys.path.insert(0, str(BASE_DIR))

from config import get_config
from utils.redis_client import RedisClient
from worker.transcoder import Transcoder, TranscodeError
from worker.node_manager import NodeManager
from worker.task_consumer import TaskConsumer
from worker.http_preview_server import PreviewServer


def setup_logging(log_level: str = "INFO"):
    log_format = "%(asctime)s - %(name)s - %(levelname)s - %(message)s"
    logging.basicConfig(
        level=getattr(logging, log_level.upper(), logging.INFO),
        format=log_format,
        handlers=[
            logging.StreamHandler(sys.stdout),
        ]
    )


class TranscodeWorker:
    def __init__(self, config_path: str = None):
        self.config = get_config(config_path)
        self.worker_config = self.config.get_worker_config()
        self.ffmpeg_config = self.config.get_ffmpeg_config()
        self.paths_config = self.config.get_paths_config()
        self.preview_server_config = self.config.get_preview_server_config()

        self.redis_client = None
        self.transcoder = None
        self.node_manager = None
        self.task_consumer = None
        self.preview_server = None

        self._running = False
        self._shutdown_callbacks = []

    def _register_shutdown_callback(self, callback):
        self._shutdown_callbacks.append(callback)

    def _handle_shutdown(self, signum, frame):
        logger = logging.getLogger(__name__)
        logger.info(f"Received signal {signum}, shutting down...")
        self.stop()

    def _init_redis(self):
        logger = logging.getLogger(__name__)
        logger.info("Initializing Redis client...")
        redis_config = self.config.get_redis_config()
        self.redis_client = RedisClient.get_instance(redis_config)
        logger.info("Redis client initialized")

    def _init_transcoder(self):
        logger = logging.getLogger(__name__)
        logger.info("Initializing transcoder...")
        self.transcoder = Transcoder(self.ffmpeg_config, self.paths_config)
        logger.info("Transcoder initialized")

    def _init_node_manager(self):
        logger = logging.getLogger(__name__)
        logger.info("Initializing node manager...")
        self.node_manager = NodeManager(
            self.redis_client,
            self.worker_config,
            self.ffmpeg_config,
        )
        self._register_shutdown_callback(self.node_manager.stop)
        logger.info("Node manager initialized")

    def _init_task_consumer(self):
        logger = logging.getLogger(__name__)
        logger.info("Initializing task consumer...")
        self.task_consumer = TaskConsumer(
            self.redis_client,
            self.transcoder,
            self.node_manager,
            self.worker_config,
            self.ffmpeg_config,
            self.paths_config,
        )
        self._register_shutdown_callback(self.task_consumer.stop)
        logger.info("Task consumer initialized")

    def _init_preview_server(self):
        logger = logging.getLogger(__name__)
        if not self.preview_server_config.get("enabled", True):
            logger.info("Preview server is disabled in config")
            return

        logger.info("Initializing preview server...")
        self.preview_server = PreviewServer(
            redis_client=self.redis_client,
            ffmpeg_path=self.ffmpeg_config.get("ffmpeg_path", "/usr/bin/ffmpeg"),
            ffprobe_path=self.ffmpeg_config.get("ffprobe_path", "/usr/bin/ffprobe"),
            temp_dir=self.paths_config.get("temp_dir", "/data/tmp"),
            host=self.preview_server_config.get("host", "0.0.0.0"),
            port=self.preview_server_config.get("port", 8000),
        )
        self._register_shutdown_callback(self.preview_server.stop)
        logger.info("Preview server initialized")

    def start(self):
        logger = logging.getLogger(__name__)
        if self._running:
            logger.warning("Worker already running")
            return

        logger.info("Starting transcode worker...")

        try:
            self._init_redis()
            self._init_transcoder()
            self._init_node_manager()
            self._init_task_consumer()
            self._init_preview_server()

            self.node_manager.start()
            self.task_consumer.start()
            if self.preview_server:
                self.preview_server.start()

            self._running = True
            logger.info("Transcode worker started successfully")

        except TranscodeError as e:
            logger.error(f"FFmpeg initialization failed: {e}")
            raise
        except Exception as e:
            logger.exception(f"Failed to start worker: {e}")
            self.stop()
            raise

    def stop(self):
        logger = logging.getLogger(__name__)
        if not self._running:
            return

        logger.info("Stopping transcode worker...")
        self._running = False

        for callback in reversed(self._shutdown_callbacks):
            try:
                callback()
            except Exception as e:
                logger.error(f"Error during shutdown callback: {e}")

        if self.redis_client:
            try:
                self.redis_client.close()
            except Exception as e:
                logger.error(f"Error closing Redis client: {e}")

        logger.info("Transcode worker stopped")

    def wait(self):
        import time
        while self._running:
            time.sleep(1)

    def run(self):
        self.start()
        try:
            self.wait()
        except KeyboardInterrupt:
            logging.getLogger(__name__).info("Keyboard interrupt received")
            self.stop()


def main():
    parser = argparse.ArgumentParser(description="Distributed Transcode Worker")
    parser.add_argument(
        "-c", "--config",
        type=str,
        default=None,
        help="Path to config file"
    )
    parser.add_argument(
        "-l", "--log-level",
        type=str,
        default=None,
        help="Log level (DEBUG, INFO, WARNING, ERROR)"
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Check configuration and dependencies only"
    )

    args = parser.parse_args()

    config = get_config(args.config)
    worker_config = config.get_worker_config()

    log_level = args.log_level or worker_config.get("log_level", "INFO")
    setup_logging(log_level)

    logger = logging.getLogger("main")

    if args.check:
        logger.info("Checking configuration and dependencies...")
        try:
            redis_config = config.get_redis_config()
            redis_client = RedisClient(redis_config)
            redis_client.close()
            logger.info("Redis connection: OK")
        except Exception as e:
            logger.error(f"Redis connection: FAILED - {e}")
            sys.exit(1)

        try:
            ffmpeg_config = config.get_ffmpeg_config()
            paths_config = config.get_paths_config()
            transcoder = Transcoder(ffmpeg_config, paths_config)
            logger.info("FFmpeg: OK")
        except Exception as e:
            logger.error(f"FFmpeg: FAILED - {e}")
            sys.exit(1)

        logger.info("All checks passed!")
        sys.exit(0)

    worker = TranscodeWorker(args.config)

    signal.signal(signal.SIGINT, worker._handle_shutdown)
    signal.signal(signal.SIGTERM, worker._handle_shutdown)

    try:
        worker.run()
    except Exception as e:
        logger.exception(f"Worker failed: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
