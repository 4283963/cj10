import os
import logging
import tempfile
import subprocess
import threading
import uuid
from typing import Dict, Optional
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse, StreamingResponse, FileResponse
from pydantic import BaseModel, Field

from utils.redis_client import RedisClient

logger = logging.getLogger(__name__)

WAVEFORM_KEY_PREFIX = "transcode:task:"
WAVEFORM_KEY_SUFFIX = ":waveform"


class SliceRequest(BaseModel):
    task_id: str = Field(..., description="任务ID")
    start_time: float = Field(..., ge=0, description="开始时间（秒）")
    duration: float = Field(..., gt=0, le=3600, description="切片时长（秒）")


class PreviewServer:
    def __init__(
        self,
        redis_client: RedisClient,
        ffmpeg_path: str = "/usr/bin/ffmpeg",
        ffprobe_path: str = "/usr/bin/ffprobe",
        temp_dir: str = "/data/tmp",
        host: str = "0.0.0.0",
        port: int = 8000,
    ):
        self.redis = redis_client
        self.ffmpeg_path = ffmpeg_path
        self.ffprobe_path = ffprobe_path
        self.temp_dir = temp_dir
        self.host = host
        self.port = port

        self._ensure_temp_dir()
        self.app = self._create_app()
        self._server_thread = None
        self._running = False

    def _ensure_temp_dir(self):
        Path(self.temp_dir).mkdir(parents=True, exist_ok=True)

    def _get_waveform_key(self, task_id: str) -> str:
        return f"{WAVEFORM_KEY_PREFIX}{task_id}{WAVEFORM_KEY_SUFFIX}"

    def _create_app(self) -> FastAPI:
        app = FastAPI(
            title="Transcoder Preview API",
            description="转码预览服务 - 波形数据和实时视频切片",
            version="1.0.0"
        )

        @app.get("/api/health")
        async def health_check():
            return {"status": "ok", "service": "preview-server"}

        @app.get("/api/preview/waveform")
        async def get_waveform(
            task_id: str = Query(..., description="任务ID"),
            request: Request = None
        ):
            try:
                if not task_id:
                    raise HTTPException(status_code=400, detail="task_id is required")

                key = self._get_waveform_key(task_id)
                waveform_data = self.redis.get_json(key)

                if not waveform_data:
                    raise HTTPException(
                        status_code=404,
                        detail=f"Waveform data not found for task {task_id}"
                    )

                return JSONResponse(content={
                    "success": True,
                    "data": waveform_data
                })

            except HTTPException:
                raise
            except Exception as e:
                logger.exception(f"Error getting waveform for task {task_id}: {e}")
                raise HTTPException(status_code=500, detail=str(e))

        @app.post("/api/preview/slice")
        async def create_slice(
            slice_request: SliceRequest,
            request: Request = None
        ):
            try:
                task_id = slice_request.task_id
                start_time = slice_request.start_time
                duration = slice_request.duration

                result_key = f"transcode:task:result:{task_id}"
                result_data = self.redis.get_json(result_key)

                if not result_data:
                    raise HTTPException(
                        status_code=404,
                        detail=f"Task result not found for task {task_id}"
                    )

                if not result_data.get("success", False):
                    raise HTTPException(
                        status_code=400,
                        detail=f"Task {task_id} did not complete successfully"
                    )

                output_file = result_data.get("output_file")
                if not output_file:
                    raise HTTPException(
                        status_code=404,
                        detail=f"Output file not found in task result"
                    )

                if not os.path.exists(output_file):
                    raise HTTPException(
                        status_code=404,
                        detail=f"Output file does not exist: {output_file}"
                    )

                video_duration = result_data.get("duration", 0)
                if start_time + duration > video_duration and video_duration > 0:
                    duration = max(0.1, video_duration - start_time)
                    if duration <= 0:
                        raise HTTPException(
                            status_code=400,
                            detail=f"Start time {start_time}s exceeds video duration {video_duration}s"
                        )

                slice_id = f"{task_id}_{uuid.uuid4().hex[:8]}"
                output_path = os.path.join(self.temp_dir, f"slice_{slice_id}.mp4")

                cmd = [
                    self.ffmpeg_path,
                    "-y",
                    "-ss", str(start_time),
                    "-i", output_file,
                    "-t", str(duration),
                    "-c:v", "libx264",
                    "-c:a", "aac",
                    "-movflags", "+faststart",
                    "-preset", "ultrafast",
                    output_path
                ]

                logger.debug(f"Creating slice with command: {' '.join(cmd)}")

                process = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=120
                )

                if process.returncode != 0:
                    logger.error(f"FFmpeg slice failed: {process.stderr}")
                    raise HTTPException(
                        status_code=500,
                        detail=f"Failed to create video slice: {process.stderr[:200]}"
                    )

                if not os.path.exists(output_path):
                    raise HTTPException(
                        status_code=500,
                        detail="Slice file was not created"
                    )

                file_size = os.path.getsize(output_path)

                def cleanup_after_send(file_path: str):
                    def _cleanup():
                        import time
                        time.sleep(60)
                        try:
                            if os.path.exists(file_path):
                                os.unlink(file_path)
                                logger.debug(f"Cleaned up slice file: {file_path}")
                        except Exception as e:
                            logger.warning(f"Failed to cleanup slice file {file_path}: {e}")

                    threading.Thread(target=_cleanup, daemon=True).start()

                cleanup_after_send(output_path)

                return FileResponse(
                    path=output_path,
                    media_type="video/mp4",
                    filename=f"slice_{slice_id}.mp4",
                    headers={
                        "X-Slice-ID": slice_id,
                        "X-Task-ID": task_id,
                        "X-Start-Time": str(start_time),
                        "X-Duration": str(duration),
                        "X-File-Size": str(file_size),
                    }
                )

            except HTTPException:
                raise
            except subprocess.TimeoutExpired:
                raise HTTPException(status_code=504, detail="Video slice creation timed out")
            except Exception as e:
                logger.exception(f"Error creating slice for task {task_id}: {e}")
                raise HTTPException(status_code=500, detail=str(e))

        @app.get("/api/preview/slice")
        async def create_slice_get(
            taskId: Optional[str] = Query(None, description="任务ID（camelCase）"),
            task_id: Optional[str] = Query(None, description="任务ID（snake_case）"),
            startTime: Optional[float] = Query(None, ge=0, description="开始时间（秒，camelCase）"),
            start_time: Optional[float] = Query(None, ge=0, description="开始时间（秒，snake_case）"),
            duration: Optional[float] = Query(None, gt=0, le=3600, description="切片时长（秒）"),
        ):
            actual_task_id = taskId or task_id
            actual_start_time = startTime if startTime is not None else start_time

            if not actual_task_id:
                raise HTTPException(status_code=400, detail="taskId or task_id is required")
            if actual_start_time is None:
                raise HTTPException(status_code=400, detail="startTime or start_time is required")
            if duration is None:
                raise HTTPException(status_code=400, detail="duration is required")

            slice_request = SliceRequest(
                task_id=actual_task_id,
                start_time=actual_start_time,
                duration=duration
            )
            return await create_slice(slice_request)

        return app

    def start(self):
        if self._running:
            logger.warning("Preview server already running")
            return

        logger.info(f"Starting preview server on {self.host}:{self.port}")

        import uvicorn

        config = uvicorn.Config(
            app=self.app,
            host=self.host,
            port=self.port,
            log_level="info",
            access_log=True,
        )
        server = uvicorn.Server(config)

        def run_server():
            try:
                server.run()
            except Exception as e:
                logger.error(f"Preview server error: {e}")

        self._server_thread = threading.Thread(
            target=run_server,
            daemon=True,
            name="preview-server"
        )
        self._server_thread.start()
        self._running = True

        logger.info(f"Preview server started on {self.host}:{self.port}")

    def stop(self):
        if not self._running:
            return

        logger.info("Stopping preview server...")
        self._running = False

        try:
            import uvicorn
            if hasattr(self.app, 'state') and hasattr(self.app.state, 'server'):
                self.app.state.server.should_exit = True
        except Exception as e:
            logger.debug(f"Error during preview server stop: {e}")

        if self._server_thread:
            self._server_thread.join(timeout=5)
            self._server_thread = None

        logger.info("Preview server stopped")

    def wait(self):
        if self._server_thread:
            self._server_thread.join()
