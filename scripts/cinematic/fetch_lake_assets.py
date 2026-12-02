"""Acquire the local inputs for the lake arrival. Run with Python 3."""

import argparse
import concurrent.futures
import json
import math
from pathlib import Path
from urllib.request import Request, urlopen


POLY_HAVEN = "https://api.polyhaven.com/files/"
ELEVATION = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"
LATITUDE, LONGITUDE, ZOOM = 61.815, 6.961, 12
TILE_RADIUS = 1


def request(url):
    return urlopen(Request(url, headers={"User-Agent": "Cabin cinematic production/1.0"}), timeout=90)


def download(url, path, size=None):
    if path.is_file() and (size is None or path.stat().st_size == size):
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".part")
    with request(url) as source, temporary.open("wb") as out:
        while block := source.read(1024 * 1024):
            out.write(block)
    if size is not None and temporary.stat().st_size != size:
        raise IOError(f"Unexpected download size for {path.name}")
    temporary.replace(path)
    print(f"{path.name} ({path.stat().st_size / 1048576:.1f} MiB)", flush=True)


def poly_haven_files(root, asset_id, selector):
    with request(POLY_HAVEN + asset_id) as reply:
        metadata = json.load(reply)
    for group, resolution, extension in selector:
        main = metadata[group][resolution][extension]
        directory = root / asset_id
        yield main["url"], directory / main["url"].rsplit("/", 1)[1], main["size"]
        for path, item in main.get("include", {}).items():
            yield item["url"], directory / path, item["size"]


def tiles(root):
    n = 2**ZOOM
    center_x = int((LONGITUDE + 180) / 360 * n)
    center_y = int((1 - math.asinh(math.tan(math.radians(LATITUDE))) / math.pi) / 2 * n)
    for x in range(center_x - TILE_RADIUS, center_x + TILE_RADIUS + 1):
        for y in range(center_y - TILE_RADIUS, center_y + TILE_RADIUS + 1):
            yield f"{ELEVATION}/{ZOOM}/{x}/{y}.png", root / "elevation" / f"{x}-{y}.png", None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    root = parser.parse_args().directory
    gltf_1k = [("gltf", "1k", "gltf")]
    native_1k = [("blend", "1k", "blend")]
    asset_types = {
        "rock_moss_set_01": gltf_1k,
        "painted_wooden_chair_02": gltf_1k,
        "forest_ground_04": gltf_1k,
        "wood_planks_dirt": gltf_1k,
        "fir_sapling_medium": native_1k,
        "grass_medium_01": native_1k,
        "fern_02": native_1k,
        "kloppenheim_01_puresky": [("hdri", "4k", "hdr")],
    }
    files = list(tiles(root))
    for asset_id, selector in asset_types.items():
        files.extend(poly_haven_files(root, asset_id, selector))
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for task in concurrent.futures.as_completed([pool.submit(download, *file) for file in files]):
            task.result()


if __name__ == "__main__":
    main()
