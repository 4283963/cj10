import os
import json
import time
import threading
import logging
from typing import Dict, Optional
from datetime import datetime

from utils.redis_client import RedisClient
from worker.transcoder import Transcoder, TranscodeError
from worker.node_manager import NodeManager
from worker.waveform_extractor import extract_waveform_for_task, WaveformExtractError

logger = logging.getLogger(__name__)


class TaskStatus:
    PENDING = "pending"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class TaskConsumer:
    PENDING_TASKS_KEY = "transcode:tasks:pending"
    PROCESSING_TASKS_KEY = "transcode:tasks:processing"
    TASK_STATUS_PREFIX = "transcode:task:"
    TASK_RESULT_PREFIX = "transcode:task:result:"
    TASK_WAVEFORM_SUFFIX = ":waveform"
    TASK_CHANNEL_PREFIX = "transcode:task:channel:"

    def __init__(
        self,
        redis_client: RedisClient,
        transcoder: Transcoder,
        node_manager: NodeManager,
        worker_config: Dict,
        ffmpeg_config: Dict = None,
        paths_config: Dict = None,
    ):
        self.redis = redis_client
        self.transcoder = transcoder
        self.node_manager = node_manager
        self.worker_config = worker_config
        self.ffmpeg_config = ffmpeg_config or {}
        self.paths_config = paths_config or {}

        self.task_timeout = worker_config.get("task_timeout", 3600)
        self.concurrency = worker_config.get("concurrency", 2)
        self.extract_waveform = worker_config.get("extract_waveform", True)

        self._running = False
        self._threads = []
        self._lock = threading.Lock()
        self._active_tasks = {}

    def _get_task_status_key(self, task_id: str) -> str:
        return f"{self.TASK_STATUS_PREFIX}{task_id}"

    def _get_task_result_key(self, task_id: str) -> str:
        return f"{self.TASK_RESULT_PREFIX}{task_id}"

    def _get_task_channel(self, task_id: str) -> str:
        return f"{self.TASK_CHANNEL_PREFIX}{task_id}"

    def _get_task_waveform_key(self, task_id: str) -> str:
        return f"{self.TASK_STATUS_PREFIX}{task_id}{self.TASK_WAVEFORM_SUFFIX}"

    def _extract_and_save_waveform(self, task_id: str, output_file: str):
        if not self.extract_waveform:
            return

        try:
            logger.info(f"Extracting waveform for task {task_id} from {output_file}")

            ffmpeg_path = self.ffmpeg_config.get("ffmpeg_path", "/usr/bin/ffmpeg")
            ffprobe_path = self.ffmpeg_config.get("ffprobe_path", "/usr/bin/ffprobe")

            waveform_data = extract_waveform_for_task(
                video_path=output_file,
                task_id=task_id,
                ffmpeg_path=ffmpeg_path,
                ffprobe_path=ffprobe_path,
                target_sample_rate=10
            )

            waveform_key = self._get_task_waveform_key(task_id)
            self.redis.set_json(waveform_key, waveform_data)

            logger.info(f"Waveform saved for task {task_id}: {waveform_data['channels']} channels, {waveform_data['total_samples']} samples")

        except WaveformExtractError as e:
            logger.error(f"Waveform extraction failed for task {task_id}: {e}")
        except Exception as e:
            logger.exception(f"Unexpected error during waveform extraction for task {task_id}: {e}")

    def _update_task_status(self, task_id: str, status: str, extra: Dict = None):
        try:
            status_key = self._get_task_status_key(task_id)
            status_data = {
                "task_id": task_id,
                "status": status,
                "node_id": self.node_manager.node_id,
                "node_name": self.node_manager.node_name,
                "updated_at": datetime.now().isoformat(),
            }
            if extra:
                status_data.update(extra)

            self.redis.set_json(status_key, status_data)
            self.redis.publish_json(self._get_task_channel(task_id), status_data)

            logger.debug(f"Task {task_id} status updated to {status}")
        except Exception as e:
            logger.error(f"Failed to update task status for {task_id}: {e}")

    def _set_task_progress(self, task_id: str, progress: float, progress_data: Dict):
        try:
            status_key = self._get_task_status_key(task_id)
            current_status = self.redis.get_json(status_key) or {}

            current_status.update({
                "status": TaskStatus.PROCESSING,
                "progress": round(progress, 2),
                "current_time": progress_data.get("current_time", 0),
                "duration": progress_data.get("duration", 0),
                "size": progress_data.get("size", 0),
                "fps": progress_data.get("fps", 0),
                "bitrate": progress_data.get("bitrate", 0),
                "speed": progress_data.get("speed", 0),
                "updated_at": datetime.now().isoformat(),
            })

            self.redis.set_json(status_key, current_status)
        except Exception as e:
            logger.debug(f"Failed to set task progress for {task_id}: {e}")

    def _save_task_result(self, task_id: str, result: Dict):
        try:
            result_key = self._get_task_result_key(task_id)
            result_data = {
                "task_id": task_id,
                "success": result.get("success", False),
                "output_file": result.get("output_file"),
                "output_size": result.get("output_size", 0),
                "duration": result.get("duration", 0),
                "error": result.get("error"),
                "error_details": result.get("error_details"),
                "completed_at": datetime.now().isoformat(),
                "node_id": self.node_manager.node_id,
            }
            self.redis.set_json(result_key, result_data)
        except Exception as e:
            logger.error(f"Failed to save task result for {task_id}: {e}")

    def _move_to_processing(self, task_id: str) -> bool:
        try:
            self.redis.sadd(self.PROCESSING_TASKS_KEY, task_id)
            return True
        except Exception as e:
            logger.error(f"Failed to move task {task_id} to processing: {e}")
            return False

    def _remove_from_processing(self, task_id: str):
        try:
            self.redis.srem(self.PROCESSING_TASKS_KEY, task_id)
        except Exception as e:
            logger.error(f"Failed to remove task {task_id} from processing: {e}")

    def _parse_task(self, task_data: str) -> Optional[Dict]:
        try:
            task = json.loads(task_data)
            if not task.get("task_id"):
                logger.error("Task missing task_id")
                return None
            return task
        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse task data: {e}")
            return None

    def _execute_task(self, task: Dict):
        task_id = task.get("task_id")
        task_params = task.get("params", {})

        logger.info(f"Executing task: {task_id}")

        self._move_to_processing(task_id)
        self._update_task_status(task_id, TaskStatus.PROCESSING, {
            "started_at": datetime.now().isoformat(),
            "params": task_params,
        })

        try:
            if not self.transcoder.validate_task(task_params):
                raise TranscodeError("Task validation failed")

            def progress_callback(progress_data: Dict):
                progress = progress_data.get("progress", 0.0)
                self._set_task_progress(task_id, progress, progress_data)

            result = self.transcoder.transcode(
                task_params,
                progress_callback=progress_callback,
                timeout=self.task_timeout
            )

            if result.get("success"):
                self._update_task_status(task_id, TaskStatus.COMPLETED, {
                    "progress": 100.0,
                    "completed_at": datetime.now().isoformat(),
                })
                logger.info(f"Task completed: {task_id}")

                output_file = result.get("output_file", "")
                if output_file and os.path.exists(output_file):
                    self._extract_and_save_waveform(task_id, output_file)
                else:
                    logger.warning(f"Output file not found for waveform extraction: {output_file}")
            else:
                self._update_task_status(task_id, TaskStatus.FAILED, {
                    "error": result.get("error", "Unknown error"),
                    "error_details": result.get("error_details"),
                    "failed_at": datetime.now().isoformat(),
                })
                logger.error(f"Task failed: {task_id}, error: {result.get('error')}")

            self._save_task_result(task_id, result)

        except TranscodeError as e:
            error_msg = str(e)
            self._update_task_status(task_id, TaskStatus.FAILED, {
                "error": error_msg,
                "failed_at": datetime.now().isoformat(),
            })
            self._save_task_result(task_id, {
                "success": False,
                "error": error_msg,
            })
            logger.error(f"Task failed with TranscodeError: {task_id}, {error_msg}")
        except Exception as e:
            error_msg = f"Unexpected error: {str(e)}"
            self._update_task_status(task_id, TaskStatus.FAILED, {
                "error": error_msg,
                "failed_at": datetime.now().isoformat(),
            })
            self._save_task_result(task_id, {
                "success": False,
                "error": error_msg,
            })
            logger.exception(f"Task failed with unexpected error: {task_id}")
        finally:
            self._remove_from_processing(task_id)
            self.node_manager.decrement_tasks()
            with self._lock:
                self._active_tasks.pop(task_id, None)

    def _worker_thread(self, thread_id: int):
        logger.info(f"Worker thread {thread_id} started")
        while self._running:
            try:
                if not self.node_manager.can_accept_task():
                    time.sleep(0.5)
                    continue

                task_data = self.redis.brpop(self.PENDING_TASKS_KEY, timeout=1)

                if not task_data:
                    continue

                task = self._parse_task(task_data)
                if not task:
                    continue

                task_id = task.get("task_id")

                with self._lock:
                    if not self._running:
                        self.redis.lpush(self.PENDING_TASKS_KEY, task_data)
                        break
                    self._active_tasks[task_id] = task

                self.node_manager.increment_tasks()
                self._execute_task(task)

            except Exception as e:
                logger.error(f"Worker thread {thread_id} error: {e}")
                time.sleep(1)

        logger.info(f"Worker thread {thread_id} stopped")

    def start(self):
        if self._running:
            logger.warning("Task consumer already running")
            return

        self._running = True

        for i in range(self.concurrency):
            thread = threading.Thread(
                target=self._worker_thread,
                args=(i,),
                daemon=True,
                name=f"task-worker-{i}"
            )
            thread.start()
            self._threads.append(thread)

        logger.info(f"Task consumer started with {self.concurrency} workers")

    def stop(self):
        if not self._running:
            return

        logger.info("Stopping task consumer...")
        self._running = False

        with self._lock:
            active_tasks = list(self._active_tasks.keys())

        for task_id in active_tasks:
            logger.warning(f"Task {task_id} will be interrupted due to shutdown")

        for thread in self._threads:
            thread.join(timeout=10)

        self._threads.clear()
        logger.info("Task consumer stopped")

    def get_active_tasks_count(self) -> int:
        with self._lock:
            return len(self._active_tasks)

    def get_active_tasks(self) -> Dict:
        with self._lock:
            return dict(self._active_tasks)
