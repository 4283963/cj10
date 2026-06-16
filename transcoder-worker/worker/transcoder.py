import os
import subprocess
import logging
import threading
import time
from typing import Dict, Optional, Callable, List
from pathlib import Path

from utils.ffmpeg_parser import FFmpegParser

logger = logging.getLogger(__name__)


class TranscodeError(Exception):
    pass


class Transcoder:
    def __init__(self, ffmpeg_config: Dict, paths_config: Dict):
        self.ffmpeg_path = ffmpeg_config.get("ffmpeg_path", "/usr/bin/ffmpeg")
        self.ffprobe_path = ffmpeg_config.get("ffprobe_path", "/usr/bin/ffprobe")
        self.default_video_codec = ffmpeg_config.get("default_video_codec", "libx264")
        self.default_audio_codec = ffmpeg_config.get("default_audio_codec", "aac")
        self.default_preset = ffmpeg_config.get("default_preset", "medium")
        self.default_crf = ffmpeg_config.get("default_crf", 23)
        self.supported_formats = ffmpeg_config.get("supported_formats", [])
        self.supported_video_codecs = ffmpeg_config.get("supported_video_codecs", [])
        self.supported_audio_codecs = ffmpeg_config.get("supported_audio_codecs", [])

        self.input_dir = paths_config.get("input_dir", "/data/input")
        self.output_dir = paths_config.get("output_dir", "/data/output")
        self.temp_dir = paths_config.get("temp_dir", "/data/tmp")

        self._ensure_directories()
        self._check_ffmpeg()

    def _ensure_directories(self):
        for directory in [self.input_dir, self.output_dir, self.temp_dir]:
            Path(directory).mkdir(parents=True, exist_ok=True)

    def _check_ffmpeg(self):
        try:
            result = subprocess.run(
                [self.ffmpeg_path, "-version"],
                capture_output=True,
                text=True,
                timeout=10
            )
            if result.returncode != 0:
                raise TranscodeError(f"FFmpeg check failed: {result.stderr}")
            logger.info("FFmpeg check passed")
        except FileNotFoundError:
            raise TranscodeError(f"FFmpeg not found at {self.ffmpeg_path}")
        except subprocess.TimeoutExpired:
            raise TranscodeError("FFmpeg check timed out")

    def _get_input_path(self, input_file: str) -> str:
        if os.path.isabs(input_file):
            return input_file
        return os.path.join(self.input_dir, input_file)

    def _get_output_path(self, output_file: str) -> str:
        if os.path.isabs(output_file):
            return output_file
        return os.path.join(self.output_dir, output_file)

    def build_command(self, task_params: Dict) -> List[str]:
        input_file = task_params.get("input_file")
        if not input_file:
            raise TranscodeError("Input file not specified")

        input_path = self._get_input_path(input_file)
        if not os.path.exists(input_path):
            raise TranscodeError(f"Input file not found: {input_path}")

        output_format = task_params.get("output_format", "mp4").lower()
        if output_format not in self.supported_formats:
            raise TranscodeError(f"Unsupported output format: {output_format}")

        output_file = task_params.get("output_file")
        if not output_file:
            base_name = os.path.splitext(os.path.basename(input_file))[0]
            output_file = f"{base_name}.{output_format}"

        output_path = self._get_output_path(output_file)
        output_dir = os.path.dirname(output_path)
        Path(output_dir).mkdir(parents=True, exist_ok=True)

        cmd = [self.ffmpeg_path, "-y", "-i", input_path]

        video_codec = task_params.get("video_codec", self.default_video_codec)
        if video_codec and video_codec in self.supported_video_codecs:
            cmd.extend(["-vcodec", video_codec])

        audio_codec = task_params.get("audio_codec", self.default_audio_codec)
        if audio_codec and audio_codec in self.supported_audio_codecs:
            cmd.extend(["-acodec", audio_codec])

        resolution = task_params.get("resolution")
        if resolution:
            cmd.extend(["-s", resolution])

        video_bitrate = task_params.get("video_bitrate")
        if video_bitrate:
            cmd.extend(["-b:v", str(video_bitrate)])

        audio_bitrate = task_params.get("audio_bitrate")
        if audio_bitrate:
            cmd.extend(["-b:a", str(audio_bitrate)])

        preset = task_params.get("preset", self.default_preset)
        if preset:
            cmd.extend(["-preset", preset])

        crf = task_params.get("crf", self.default_crf)
        if crf is not None and video_codec in ["libx264", "libx265"]:
            cmd.extend(["-crf", str(crf)])

        start_time = task_params.get("start_time")
        if start_time:
            cmd.extend(["-ss", str(start_time)])

        duration = task_params.get("duration")
        if duration:
            cmd.extend(["-t", str(duration)])

        frame_rate = task_params.get("frame_rate")
        if frame_rate:
            cmd.extend(["-r", str(frame_rate)])

        audio_channels = task_params.get("audio_channels")
        if audio_channels:
            cmd.extend(["-ac", str(audio_channels)])

        sample_rate = task_params.get("sample_rate")
        if sample_rate:
            cmd.extend(["-ar", str(sample_rate)])

        additional_options = task_params.get("additional_options", [])
        if additional_options:
            cmd.extend(additional_options)

        cmd.append(output_path)

        return cmd

    def get_duration(self, input_file: str) -> float:
        input_path = self._get_input_path(input_file)
        try:
            result = subprocess.run(
                [
                    self.ffprobe_path,
                    "-v", "error",
                    "-show_entries", "format=duration",
                    "-of", "default=noprint_wrappers=1:nokey=1",
                    input_path
                ],
                capture_output=True,
                text=True,
                timeout=30
            )
            if result.returncode == 0 and result.stdout.strip():
                return float(result.stdout.strip())
        except (subprocess.SubprocessError, ValueError) as e:
            logger.warning(f"Failed to get duration with ffprobe: {e}")

        return 0.0

    def transcode(
        self,
        task_params: Dict,
        progress_callback: Optional[Callable[[Dict], None]] = None,
        timeout: int = 3600
    ) -> Dict:
        cmd = self.build_command(task_params)
        input_file = task_params.get("input_file")
        output_file = task_params.get("output_file", "")

        logger.info(f"Starting transcode: {' '.join(cmd)}")

        duration = self.get_duration(input_file)

        start_time = task_params.get("start_time", 0)
        task_duration = task_params.get("duration")
        if task_duration:
            effective_duration = task_duration
        elif duration > 0 and start_time > 0:
            effective_duration = max(duration - start_time, 0)
        else:
            effective_duration = duration

        result = {
            "success": False,
            "output_file": output_file,
            "duration": effective_duration,
            "error": None,
        }

        try:
            process = subprocess.Popen(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                universal_newlines=True,
                bufsize=1
            )

            output_lines = []
            current_progress = {
                "progress": 0.0,
                "current_time": 0.0,
                "duration": effective_duration,
                "size": 0,
                "fps": 0.0,
                "bitrate": 0.0,
                "speed": 0.0,
            }

            def monitor_progress():
                nonlocal current_progress
                for line in process.stdout:
                    line = line.strip()
                    output_lines.append(line)

                    if FFmpegParser.is_progress_line(line):
                        progress_data = FFmpegParser.parse_progress_line(line)
                        current_progress.update(progress_data)

                        if effective_duration > 0 and "current_time" in progress_data:
                            progress_percent = FFmpegParser.calculate_progress(
                                progress_data["current_time"],
                                effective_duration
                            )
                            current_progress["progress"] = progress_percent

                        if progress_callback:
                            try:
                                progress_callback(dict(current_progress))
                            except Exception as e:
                                logger.error(f"Progress callback error: {e}")

                    elif FFmpegParser.is_duration_line(line) and effective_duration == 0:
                        parsed_duration = FFmpegParser.parse_duration(line)
                        if parsed_duration:
                            effective_duration = parsed_duration
                            current_progress["duration"] = parsed_duration

            monitor_thread = threading.Thread(target=monitor_progress, daemon=True)
            monitor_thread.start()

            try:
                return_code = process.wait(timeout=timeout)
            except subprocess.TimeoutExpired:
                process.kill()
                monitor_thread.join(timeout=5)
                raise TranscodeError(f"Transcode timed out after {timeout} seconds")

            monitor_thread.join(timeout=5)

            if return_code == 0:
                result["success"] = True
                result["progress"] = 100.0
                output_path = self._get_output_path(output_file)
                if os.path.exists(output_path):
                    result["output_size"] = os.path.getsize(output_path)
                logger.info(f"Transcode completed successfully: {output_file}")
            else:
                error_msg = "\n".join(output_lines[-20:]) if output_lines else "Unknown error"
                result["error"] = f"FFmpeg exited with code {return_code}"
                result["error_details"] = error_msg
                logger.error(f"Transcode failed with code {return_code}: {error_msg}")

        except TranscodeError:
            raise
        except Exception as e:
            result["error"] = str(e)
            logger.exception(f"Transcode error: {e}")
            raise TranscodeError(str(e)) from e

        return result

    def validate_task(self, task_params: Dict) -> bool:
        try:
            input_file = task_params.get("input_file")
            if not input_file:
                logger.error("Task validation failed: no input file")
                return False

            input_path = self._get_input_path(input_file)
            if not os.path.exists(input_path):
                logger.error(f"Task validation failed: input file not found: {input_path}")
                return False

            output_format = task_params.get("output_format", "mp4").lower()
            if output_format not in self.supported_formats:
                logger.error(f"Task validation failed: unsupported format: {output_format}")
                return False

            video_codec = task_params.get("video_codec")
            if video_codec and video_codec not in self.supported_video_codecs:
                logger.error(f"Task validation failed: unsupported video codec: {video_codec}")
                return False

            audio_codec = task_params.get("audio_codec")
            if audio_codec and audio_codec not in self.supported_audio_codecs:
                logger.error(f"Task validation failed: unsupported audio codec: {audio_codec}")
                return False

            return True
        except Exception as e:
            logger.error(f"Task validation error: {e}")
            return False
