import os
import logging
import tempfile
import subprocess
from typing import Dict, List, Optional, Tuple
from pathlib import Path

import numpy as np

logger = logging.getLogger(__name__)

CHANNEL_NAMES = ["L", "R", "C", "LFE", "BL", "BR", "SL", "SR", "TFL", "TFC", "TFR", "TBL", "TBC", "TBR"]


class WaveformExtractError(Exception):
    pass


class WaveformExtractor:
    def __init__(self, ffmpeg_path: str = "/usr/bin/ffmpeg", ffprobe_path: str = "/usr/bin/ffprobe"):
        self.ffmpeg_path = ffmpeg_path
        self.ffprobe_path = ffprobe_path
        self.target_sample_rate = 10

    def _extract_audio_to_temp(self, video_path: str) -> str:
        if not os.path.exists(video_path):
            raise WaveformExtractError(f"Video file not found: {video_path}")

        temp_dir = tempfile.gettempdir()
        temp_audio = os.path.join(temp_dir, f"waveform_extract_{os.getpid()}_{os.urandom(4).hex()}.wav")

        try:
            cmd = [
                self.ffmpeg_path,
                "-y",
                "-i", video_path,
                "-vn",
                "-acodec", "pcm_s16le",
                "-ar", "48000",
                temp_audio
            ]

            logger.debug(f"Extracting audio with command: {' '.join(cmd)}")

            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=300
            )

            if result.returncode != 0:
                logger.error(f"FFmpeg audio extraction failed: {result.stderr}")
                raise WaveformExtractError(f"Failed to extract audio: {result.stderr[:200]}")

            if not os.path.exists(temp_audio):
                raise WaveformExtractError("Audio extraction failed: output file not created")

            logger.debug(f"Audio extracted to: {temp_audio}")
            return temp_audio

        except subprocess.TimeoutExpired:
            raise WaveformExtractError("Audio extraction timed out")
        except Exception as e:
            if os.path.exists(temp_audio):
                try:
                    os.unlink(temp_audio)
                except:
                    pass
            raise

    def _get_audio_info(self, audio_path: str) -> Tuple[int, int]:
        try:
            cmd = [
                self.ffprobe_path,
                "-v", "error",
                "-select_streams", "a:0",
                "-show_entries", "stream=channels,sample_rate",
                "-of", "json",
                audio_path
            ]

            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=30
            )

            if result.returncode != 0:
                raise WaveformExtractError(f"Failed to get audio info: {result.stderr}")

            import json
            info = json.loads(result.stdout)
            streams = info.get("streams", [])
            if not streams:
                raise WaveformExtractError("No audio streams found")

            stream = streams[0]
            channels = stream.get("channels", 2)
            sample_rate = int(stream.get("sample_rate", 48000))

            return channels, sample_rate

        except Exception as e:
            logger.warning(f"Failed to get audio info via ffprobe: {e}")
            return 2, 48000

    def _load_audio_with_librosa(self, audio_path: str, original_channels: int) -> Tuple[np.ndarray, float]:
        import librosa

        try:
            if original_channels == 1:
                y, sr = librosa.load(audio_path, mono=True, sr=None)
                y = y.reshape(1, -1)
            else:
                y, sr = librosa.load(audio_path, mono=False, sr=None)

            if y.ndim == 1:
                y = y.reshape(1, -1)

            actual_channels = y.shape[0]
            if actual_channels != original_channels:
                logger.warning(f"Channel count mismatch: expected {original_channels}, got {actual_channels}")

            duration = len(y[0]) / sr if sr > 0 else 0.0

            return y, duration

        except Exception as e:
            raise WaveformExtractError(f"Failed to load audio with librosa: {e}")

    def _normalize_waveform(self, y: np.ndarray) -> np.ndarray:
        if y.size == 0:
            return y

        max_val = np.max(np.abs(y))
        if max_val > 0:
            y = y / max_val

        return y

    def _resample_waveform(self, y: np.ndarray, original_sr: int, target_sr: int) -> np.ndarray:
        if original_sr == target_sr:
            return y

        import librosa

        try:
            num_channels = y.shape[0]
            resampled = []

            for ch in range(num_channels):
                channel_data = y[ch]
                resampled_ch = librosa.resample(channel_data, orig_sr=original_sr, target_sr=target_sr)
                resampled.append(resampled_ch)

            return np.array(resampled)

        except Exception as e:
            raise WaveformExtractError(f"Failed to resample waveform: {e}")

    def _compute_peak_waveform(self, y: np.ndarray, original_sr: int, target_sr: int) -> np.ndarray:
        num_samples = int(np.ceil(y.shape[1] / original_sr * target_sr))
        num_channels = y.shape[0]

        if num_samples == 0:
            return np.zeros((num_channels, 0))

        peaks = np.zeros((num_channels, num_samples))
        samples_per_window = max(1, int(original_sr / target_sr))

        for ch in range(num_channels):
            for i in range(num_samples):
                start = i * samples_per_window
                end = min(start + samples_per_window, y.shape[1])
                if start < end:
                    window = y[ch, start:end]
                    if window.size > 0:
                        peaks[ch, i] = np.max(np.abs(window))

        return peaks

    def _get_channel_names(self, num_channels: int) -> List[str]:
        if num_channels <= len(CHANNEL_NAMES):
            return CHANNEL_NAMES[:num_channels]

        names = list(CHANNEL_NAMES)
        for i in range(len(CHANNEL_NAMES), num_channels):
            names.append(f"CH{i + 1}")
        return names

    def extract_waveform(
        self,
        video_path: str,
        target_sample_rate: Optional[int] = None,
        use_peak_detection: bool = True
    ) -> Dict:
        if target_sample_rate is None:
            target_sample_rate = self.target_sample_rate

        temp_audio = None
        try:
            logger.info(f"Extracting waveform from: {video_path}")

            temp_audio = self._extract_audio_to_temp(video_path)

            original_channels, original_sr = self._get_audio_info(temp_audio)
            logger.debug(f"Audio info: {original_channels} channels, {original_sr} Hz")

            y, duration = self._load_audio_with_librosa(temp_audio, original_channels)
            actual_channels = y.shape[0]

            logger.debug(f"Loaded audio: {actual_channels} channels, {duration:.2f}s, {original_sr} Hz")

            y_normalized = self._normalize_waveform(y)

            if use_peak_detection:
                waveform_data = self._compute_peak_waveform(y_normalized, original_sr, target_sample_rate)
            else:
                waveform_data = self._resample_waveform(y_normalized, original_sr, target_sample_rate)
                waveform_data = np.abs(waveform_data)

            waveform_data = np.clip(waveform_data, 0, 1)

            num_samples = waveform_data.shape[1]
            actual_channels = waveform_data.shape[0]

            channel_names = self._get_channel_names(actual_channels)

            waveform_list = []
            for ch in range(actual_channels):
                channel_waveform = waveform_data[ch].tolist()
                expected_samples = int(duration * target_sample_rate)

                if len(channel_waveform) < expected_samples:
                    padding = expected_samples - len(channel_waveform)
                    channel_waveform.extend([0.0] * padding)
                elif len(channel_waveform) > expected_samples:
                    channel_waveform = channel_waveform[:expected_samples]

                waveform_list.append([round(v, 6) for v in channel_waveform])

            result = {
                "duration": round(duration, 3),
                "sampleRate": target_sample_rate,
                "channels": actual_channels,
                "channelNames": channel_names,
                "waveform": waveform_list,
                "totalSamples": len(waveform_list[0]) if waveform_list else 0,
            }

            logger.info(
                f"Waveform extracted: {actual_channels} channels, "
                f"{result['totalSamples']} samples, "
                f"{duration:.2f}s"
            )

            return result

        except WaveformExtractError:
            raise
        except Exception as e:
            logger.exception(f"Waveform extraction failed: {e}")
            raise WaveformExtractError(f"Waveform extraction failed: {str(e)}")
        finally:
            if temp_audio and os.path.exists(temp_audio):
                try:
                    os.unlink(temp_audio)
                except Exception as e:
                    logger.warning(f"Failed to cleanup temp audio file: {e}")


def extract_waveform_for_task(
    video_path: str,
    task_id: str,
    ffmpeg_path: str = "/usr/bin/ffmpeg",
    ffprobe_path: str = "/usr/bin/ffprobe",
    target_sample_rate: int = 10
) -> Dict:
    extractor = WaveformExtractor(ffmpeg_path, ffprobe_path)
    waveform_data = extractor.extract_waveform(video_path, target_sample_rate)

    result = {
        "task_id": task_id,
        "file_path": video_path,
        **waveform_data,
    }

    return result
