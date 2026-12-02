"""Render the approved lake arrival as a resumable PNG sequence."""

import argparse
import ctypes
from pathlib import Path
import sys
from time import perf_counter

import bpy


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    output = parser.parse_args(sys.argv[sys.argv.index("--") + 1:]).directory
    output.mkdir(parents=True, exist_ok=True)
    staging = output / ".rendering"
    staging.mkdir(exist_ok=True)

    scene = bpy.context.scene
    if scene.name != "Lake arrival" or (scene.frame_start, scene.frame_end) != (1, 360):
        raise RuntimeError("Expected the approved 360-frame Lake arrival scene")
    scene.render.engine = "CYCLES"
    scene.cycles.device = "GPU"
    scene.render.image_settings.file_format = "PNG"

    preferences = bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type = "OPTIX"
    devices = preferences.get_devices_for_type("OPTIX")
    selected = [device for device in devices if device.type == "OPTIX" and "5060" in device.name]
    if len(selected) != 1:
        raise RuntimeError("The RTX 5060 OptiX device is unavailable")
    for device in devices:
        device.use = device.type == "OPTIX" and device.name == selected[0].name

    complete = output / "COMPLETE.txt"
    complete.unlink(missing_ok=True)
    print(f"Rendering frames 1–360 with Cycles OptiX on {selected[0].name}", flush=True)
    print(f"Output: {output}", flush=True)
    start = perf_counter()
    for frame in range(scene.frame_start, scene.frame_end + 1):
        filename = f"arrival-{frame:04d}.png"
        final = output / filename
        if final.is_file() and final.stat().st_size:
            print(f"Frame {frame}/360 already saved", flush=True)
            continue
        temporary = staging / filename
        scene.frame_set(frame)
        scene.render.filepath = str(temporary)
        frame_start = perf_counter()
        bpy.ops.render.render(write_still=True)
        temporary.replace(final)
        print(f"Saved frame {frame}/360 ({perf_counter() - frame_start:.1f} s)", flush=True)

    message = f"Complete. 360 of 360 frames saved. Elapsed this run: {(perf_counter() - start) / 60:.1f} minutes."
    complete.write_text(message + "\n", encoding="utf-8")
    print(message, flush=True)


if __name__ == "__main__":
    keep_awake = ctypes.windll.kernel32.SetThreadExecutionState if sys.platform == "win32" else None
    if keep_awake:
        keep_awake(0x80000001)
    try:
        main()
    finally:
        if keep_awake:
            keep_awake(0x80000000)
