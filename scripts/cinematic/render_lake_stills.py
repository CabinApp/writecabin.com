"""Render only the three approval stills and write per-frame GPU measurements."""

import argparse
import json
from pathlib import Path
import subprocess
import sys
import threading
import time

import bpy


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    args.directory.mkdir(parents=True, exist_ok=True)

    scene = bpy.context.scene
    if scene.name != "Lake arrival" or scene.render.engine != "CYCLES" or scene.cycles.device != "GPU":
        raise RuntimeError("Open the Cycles GPU Lake arrival scene before rendering")

    preferences = bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type = "OPTIX"
    options = preferences.get_devices_for_type("OPTIX")
    for device in options:
        device.use = device.type == "OPTIX" and "5060" in device.name
    selected = [device.name for device in options if device.use]
    if len(selected) != 1:
        raise RuntimeError(f"Expected one OptiX RTX 5060, got {selected}")
    print("Cycles OptiX device:", selected[0], flush=True)

    monitor = subprocess.Popen(
        ["nvidia-smi", "--query-gpu=memory.used,memory.total,utilization.gpu",
         "--format=csv,noheader,nounits", "--loop-ms=200"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    readings = []

    def sample():
        for line in monitor.stdout:
            values = line.strip().split(", ")
            if len(values) == 3 and all(value.isdecimal() for value in values):
                readings.append((time.perf_counter(), *map(int, values)))

    sensor = threading.Thread(target=sample, daemon=True)
    sensor.start()
    try:
        deadline = time.perf_counter() + 5
        while not readings and time.perf_counter() < deadline and monitor.poll() is None:
            time.sleep(.1)
        if not readings:
            raise RuntimeError("nvidia-smi returned no GPU readings")

        baseline = readings[-1][1]
        frames = []
        for frame in (1, 194, 360):
            scene.frame_set(frame)
            scene.render.filepath = str(args.directory / f"arrival-{frame:04d}.png")
            start = time.perf_counter()
            bpy.ops.render.render(write_still=True)
            end = time.perf_counter()
            samples = [row for row in readings if start <= row[0] <= end]
            if not samples:
                raise RuntimeError(f"No GPU samples for rendered frame {frame}")
            record = {
                "frame": frame,
                "file": Path(scene.render.filepath).name,
                "seconds": round(end - start, 2),
                "peak_vram_mib": max(row[1] for row in samples),
                "peak_gpu_percent": max(row[3] for row in samples),
            }
            frames.append(record)
            print(json.dumps(record), flush=True)
            report = {
                "device": selected[0],
                "backend": "OPTIX",
                "resolution": [scene.render.resolution_x, scene.render.resolution_y],
                "samples": scene.cycles.samples,
                "adaptive_threshold": scene.cycles.adaptive_threshold,
                "denoiser": scene.cycles.denoiser,
                "duration_frames": scene.frame_end - scene.frame_start + 1,
                "fps": scene.render.fps,
                "baseline_vram_mib": baseline,
                "total_vram_mib": readings[0][2],
                "frames": frames,
            }
            (args.directory / "benchmark.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    finally:
        monitor.terminate()
        monitor.wait(timeout=5)
        sensor.join(timeout=5)


if __name__ == "__main__":
    main()
