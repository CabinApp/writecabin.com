"""Encode the approved lake arrival PNGs for browser scrubbing."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess


def encode(frames, output, size):
    name, width, height = size
    prefix = output / f"lake-arrival-{name}"
    poster_quality = "94" if name == "desktop" else "91"
    scale = f"scale={width}:{height}:flags=lanczos:out_color_matrix=bt709"
    still = ["-i", str(frames / "arrival-0001.png"), "-frames:v", "1",
             "-vf", f"{scale},format=yuv420p", "-c:v", "libwebp", "-preset", "picture",
             "-quality", poster_quality, "-compression_level", "6"]

    # Keep the source's sRGB transfer curve and use high precision before
    # smoothing low-contrast steps. Dither at the final bit depth for each codec.
    color = ("zscale=matrixin=gbr:rangein=full:primariesin=709:transferin=iec61966-2-1"
             ":matrix=709:range=limited:primaries=709:transfer=iec61966-2-1")
    gradients = "deband=1thr=0.006:2thr=0.004:3thr=0.004:range=12"
    resize = f"zscale=w={width}:h={height}:filter=lanczos:dither=error_diffusion"
    filtered = f"{color},format=yuv444p16le,{gradients},{resize}"
    video = ["-threads", "2", "-framerate", "30", "-start_number", "1",
             "-i", str(frames / "arrival-%04d.png"), "-frames:v", "360", "-an",
             "-g", "15", "-threads", "4"]
    avc_quality = "20" if name == "desktop" else "22"
    vp9_quality = "28" if name == "desktop" else "31"
    formats = {
        ".webp": still,
        ".mp4": video + ["-vf", f"{filtered},format=yuv420p",
                         "-c:v", "libx264", "-preset", "medium", "-crf", avc_quality,
                         "-keyint_min", "15", "-sc_threshold", "0", "-bf", "0", "-movflags", "+faststart"],
        ".webm": video + ["-vf", f"{filtered},format=yuv420p10le",
                          "-c:v", "libvpx-vp9", "-profile:v", "2", "-deadline", "good", "-cpu-used", "4",
                          "-row-mt", "1", "-crf", vp9_quality, "-b:v", "0"],
    }
    for extension, arguments in formats.items():
        write_media(prefix.with_suffix(extension), arguments)


def write_media(destination, arguments):
    temporary = destination.with_suffix(f".partial{destination.suffix}")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-filter_threads", "2",
                    *arguments, str(temporary)], check=True)
    temporary.replace(destination)
    print(f"{destination.name}: {destination.stat().st_size:,} bytes", flush=True)


def encode_motion(frames, output):
    write_media(output / "lake-arrival-motion.mp4", [
        "-threads", "2", "-framerate", "30", "-start_number", "1",
        "-i", str(frames / "arrival-%04d.png"), "-frames:v", "360", "-an",
        "-vf", "scale=704:396:flags=lanczos:out_color_matrix=bt709,format=yuv420p",
        "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-threads", "4",
        "-g", "12", "-keyint_min", "12", "-sc_threshold", "0", "-bf", "0", "-movflags", "+faststart",
    ])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("frames", type=Path)
    parser.add_argument("--output", type=Path,
                        default=Path(__file__).resolve().parents[2] / "assets" / "cinematic")
    parser.add_argument("--motion-only", action="store_true",
                        help="Rebuild only the compact scroll track")
    args = parser.parse_args()
    if any(not (args.frames / f"arrival-{frame:04d}.png").is_file() for frame in range(1, 361)):
        parser.error("Expected all 360 lake arrival PNGs")
    args.output.mkdir(parents=True, exist_ok=True)
    encode_motion(args.frames, args.output)
    if args.motion_only:
        return
    variants = [("desktop", 1920, 1080), ("mobile", 960, 540)]
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(encode, args.frames, args.output, size) for size in variants]
        for job in jobs:
            job.result()


if __name__ == "__main__":
    main()
