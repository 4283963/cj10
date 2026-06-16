import sys
import json
import argparse
import uuid
from pathlib import Path

BASE_DIR = Path(__file__).parent
sys.path.insert(0, str(BASE_DIR))

from config import get_config
from utils.redis_client import RedisClient


def push_task(redis_client: RedisClient, task_params: dict) -> str:
    task_id = str(uuid.uuid4())
    task_data = {
        "task_id": task_id,
        "params": task_params,
        "created_at": __import__("datetime").datetime.now().isoformat(),
    }

    task_json = json.dumps(task_data, ensure_ascii=False)
    redis_client.lpush("transcode:tasks:pending", task_json)

    print(f"Task pushed: {task_id}")
    print(f"Task params: {json.dumps(task_params, indent=2, ensure_ascii=False)}")
    return task_id


def main():
    parser = argparse.ArgumentParser(description="Push transcode task to Redis queue")
    parser.add_argument("-c", "--config", type=str, default=None, help="Path to config file")
    parser.add_argument("-i", "--input", type=str, required=True, help="Input file path")
    parser.add_argument("-o", "--output", type=str, default=None, help="Output file name")
    parser.add_argument("-f", "--format", type=str, default="mp4", help="Output format (mp4, mov, avi, webm, mkv)")
    parser.add_argument("-r", "--resolution", type=str, default=None, help="Resolution (e.g., 1920x1080, 1280x720)")
    parser.add_argument("--video-codec", type=str, default=None, help="Video codec (libx264, libx265, libvpx)")
    parser.add_argument("--audio-codec", type=str, default=None, help="Audio codec (aac, mp3, opus)")
    parser.add_argument("--video-bitrate", type=str, default=None, help="Video bitrate (e.g., 2M, 1000k)")
    parser.add_argument("--audio-bitrate", type=str, default=None, help="Audio bitrate (e.g., 128k)")
    parser.add_argument("--preset", type=str, default=None, help="Encoding preset (ultrafast, fast, medium, slow, veryslow)")
    parser.add_argument("--crf", type=int, default=None, help="CRF quality (0-51, lower is better)")
    parser.add_argument("--start-time", type=str, default=None, help="Start time for slicing (e.g., 00:00:10)")
    parser.add_argument("--duration", type=str, default=None, help="Duration for slicing (e.g., 00:00:30)")
    parser.add_argument("--frame-rate", type=float, default=None, help="Frame rate (fps)")

    args = parser.parse_args()

    config = get_config(args.config)
    redis_config = config.get_redis_config()
    redis_client = RedisClient(redis_config)

    task_params = {
        "input_file": args.input,
        "output_format": args.format,
    }

    if args.output:
        task_params["output_file"] = args.output

    if args.resolution:
        task_params["resolution"] = args.resolution

    if args.video_codec:
        task_params["video_codec"] = args.video_codec

    if args.audio_codec:
        task_params["audio_codec"] = args.audio_codec

    if args.video_bitrate:
        task_params["video_bitrate"] = args.video_bitrate

    if args.audio_bitrate:
        task_params["audio_bitrate"] = args.audio_bitrate

    if args.preset:
        task_params["preset"] = args.preset

    if args.crf is not None:
        task_params["crf"] = args.crf

    if args.start_time:
        task_params["start_time"] = args.start_time

    if args.duration:
        task_params["duration"] = args.duration

    if args.frame_rate:
        task_params["frame_rate"] = args.frame_rate

    task_id = push_task(redis_client, task_params)

    redis_client.close()
    print(f"\nTo check task status:")
    print(f"  redis-cli GET transcode:task:{task_id}")
    print(f"  redis-cli GET transcode:task:result:{task_id}")


if __name__ == "__main__":
    main()
