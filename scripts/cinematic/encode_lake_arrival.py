"""Encode the approved lake arrival PNGs for browser scrubbing."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess


def encode(frames, output, size):
    name, width, height = size
    prefix = output / f"lake-arrival-{name}"
    scale = f"scale={width}:{height}:flags=lanczos:out_color_matrix=bt709"
    still = ["-i", str(frames / "arrival-0001.png"), "-frames:v", "1",
             "-vf", scale, "-c:v", "libwebp", "-quality", "86", "-compression_level", "6"]
    video = ["-threads", "2", "-framerate", "30", "-start_number", "1",
             "-i", str(frames / "arrival-%04d.png"), "-frames:v", "360", "-an",
             "-vf", f"{scale},format=yuv420p", "-g", "15", "-threads", "4",
             "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
    formats = {
        ".webp": still,
        ".mp4": video + ["-c:v", "libx264", "-preset", "medium", "-crf", "24",
                         "-keyint_min", "15", "-sc_threshold", "0", "-bf", "0", "-movflags", "+faststart"],
        ".webm": video + ["-c:v", "libvpx-vp9", "-deadline", "good", "-cpu-used", "4",
                          "-row-mt", "1", "-crf", "35", "-b:v", "0"],
    }
    for extension, arguments in formats.items():
        destination = prefix.with_suffix(extension)
        temporary = prefix.with_suffix(f".partial{extension}")
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-filter_threads", "2",
                        *arguments, str(temporary)], check=True)
        temporary.replace(destination)
        print(f"{destination.name}: {destination.stat().st_size:,} bytes", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("frames", type=Path)
    parser.add_argument("--output", type=Path,
                        default=Path(__file__).resolve().parents[2] / "assets" / "cinematic")
    args = parser.parse_args()
    if any(not (args.frames / f"arrival-{frame:04d}.png").is_file() for frame in range(1, 361)):
        parser.error("Expected all 360 lake arrival PNGs")
    args.output.mkdir(parents=True, exist_ok=True)
    variants = [("desktop", 1600, 900), ("mobile", 960, 540)]
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(encode, args.frames, args.output, size) for size in variants]
        for job in jobs:
            job.result()


if __name__ == "__main__":
    main()
