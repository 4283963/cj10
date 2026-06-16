import re
import logging
from typing import Dict, Optional, Tuple

logger = logging.getLogger(__name__)


class FFmpegParser:
    _DURATION_PATTERN = re.compile(
        r"Duration:\s*(\d+):(\d+):(\d+\.\d+)",
        re.IGNORECASE
    )

    _TIME_PATTERN = re.compile(
        r"time=(\d+):(\d+):(\d+\.\d+)",
        re.IGNORECASE
    )

    _SIZE_PATTERN = re.compile(
        r"size=\s*(\d+)(kB|MB|GB)",
        re.IGNORECASE
    )

    _FPS_PATTERN = re.compile(
        r"fps=\s*([\d.]+)",
        re.IGNORECASE
    )

    _BITRATE_PATTERN = re.compile(
        r"bitrate=\s*([\d.]+)(kbits/s|mbits/s)",
        re.IGNORECASE
    )

    _SPEED_PATTERN = re.compile(
        r"speed=\s*([\d.]+)x",
        re.IGNORECASE
    )

    _RESOLUTION_PATTERN = re.compile(
        r"(\d{2,5})x(\d{2,5})",
        re.IGNORECASE
    )

    @staticmethod
    def parse_duration(line: str) -> Optional[float]:
        match = FFmpegParser._DURATION_PATTERN.search(line)
        if match:
            hours = int(match.group(1))
            minutes = int(match.group(2))
            seconds = float(match.group(3))
            total_seconds = hours * 3600 + minutes * 60 + seconds
            return total_seconds
        return None

    @staticmethod
    def parse_time(line: str) -> Optional[float]:
        match = FFmpegParser._TIME_PATTERN.search(line)
        if match:
            hours = int(match.group(1))
            minutes = int(match.group(2))
            seconds = float(match.group(3))
            total_seconds = hours * 3600 + minutes * 60 + seconds
            return total_seconds
        return None

    @staticmethod
    def parse_size(line: str) -> Optional[int]:
        match = FFmpegParser._SIZE_PATTERN.search(line)
        if match:
            size = float(match.group(1))
            unit = match.group(2).lower()
            if unit == "kb":
                return int(size * 1024)
            elif unit == "mb":
                return int(size * 1024 * 1024)
            elif unit == "gb":
                return int(size * 1024 * 1024 * 1024)
        return None

    @staticmethod
    def parse_fps(line: str) -> Optional[float]:
        match = FFmpegParser._FPS_PATTERN.search(line)
        if match:
            return float(match.group(1))
        return None

    @staticmethod
    def parse_bitrate(line: str) -> Optional[float]:
        match = FFmpegParser._BITRATE_PATTERN.search(line)
        if match:
            bitrate = float(match.group(1))
            unit = match.group(2).lower()
            if unit == "kbits/s":
                return bitrate
            elif unit == "mbits/s":
                return bitrate * 1000
        return None

    @staticmethod
    def parse_speed(line: str) -> Optional[float]:
        match = FFmpegParser._SPEED_PATTERN.search(line)
        if match:
            return float(match.group(1))
        return None

    @staticmethod
    def parse_resolution(line: str) -> Optional[Tuple[int, int]]:
        match = FFmpegParser._RESOLUTION_PATTERN.search(line)
        if match:
            return (int(match.group(1)), int(match.group(2)))
        return None

    @staticmethod
    def parse_progress_line(line: str) -> Dict:
        progress = {}

        current_time = FFmpegParser.parse_time(line)
        if current_time is not None:
            progress["current_time"] = current_time

        size = FFmpegParser.parse_size(line)
        if size is not None:
            progress["size"] = size

        fps = FFmpegParser.parse_fps(line)
        if fps is not None:
            progress["fps"] = fps

        bitrate = FFmpegParser.parse_bitrate(line)
        if bitrate is not None:
            progress["bitrate"] = bitrate

        speed = FFmpegParser.parse_speed(line)
        if speed is not None:
            progress["speed"] = speed

        return progress

    @staticmethod
    def calculate_progress(current_time: float, duration: float) -> float:
        if duration <= 0:
            return 0.0
        progress = (current_time / duration) * 100
        return min(max(progress, 0.0), 100.0)

    @staticmethod
    def format_time(seconds: float) -> str:
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = seconds % 60
        return f"{hours:02d}:{minutes:02d}:{secs:06.3f}"

    @staticmethod
    def is_error_line(line: str) -> bool:
        error_keywords = [
            "error",
            "invalid",
            "failed",
            "no such file",
            "permission denied",
            "cannot open",
            "unable to",
            "not found",
            "out of memory",
        ]
        line_lower = line.lower()
        return any(keyword in line_lower for keyword in error_keywords)

    @staticmethod
    def is_progress_line(line: str) -> bool:
        return "time=" in line and "bitrate=" in line

    @staticmethod
    def is_duration_line(line: str) -> bool:
        return "Duration:" in line
