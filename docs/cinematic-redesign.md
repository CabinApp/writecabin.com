# Cabin cinematic redesign

## Baseline audit

The production Cabin baseline and local checkout both resolve to `65956d5`. The Socra source snapshot inspected was `1f198ff`. Desktop browser captures and route responses are in the sibling `Cinematic Production/audit` folder.

| Cabin route | What the original establishes | What the redesign needs to carry forward |
| --- | --- | --- |
| Home | The lake, door, and writing room structure a clear arrival. The spacious left-aligned Lora headline lets the viewer read the place and the product together. The writing mockup introduces tools in stages. | Keep the single journey and early product explanation. Replace the simplified environment with offline cinematography, and let the visitor add or remove tools in an editable sample manuscript. Label the sample as a demonstration. |
| Philosophy | A large opening statement and a draggable set of eight principles give the explanation a tactile, editorial character. | Keep all eight principles and a reachable keyboard reading order. Use the cabin interior as context for discovery, with plain text available throughout. |
| Roadmap | The twelve milestones are placed along a winding mountain trail. A magnified overlay makes the active sign legible. The original trail and signs depend on a live world and Lenis. | Keep the trail, milestone order, copy and status. Link motion to the physical signposts and give visitors direct access to every milestone. |
| About | The biography begins in generous whitespace. A notebook, laptop and typewriter represent student, developer and writer. An accessible transcript backs the live desk. | Keep the three objects and transcript. Move the desk into the same cabin, with windows and daylight establishing the connection. |
| Blog and four articles | A purpose-built Markdown publishing flow produces static cards, full articles and date and reading-time metadata. The literary type and constrained width keep attention on reading. | Preserve `blog/index.json`, the Markdown sources, all generated clean URLs, and the build process. Keep article pages light enough to read immediately. |
| 404 | The standalone illustration and home/back actions communicate a quiet wrong turn. GitHub Pages returns HTTP 404 for invalid paths. | Keep the direct recovery actions and HTTP status. Use the moment where a trail disappears into fog as the image. |
| Bouncy Buttons | A standalone interaction demo survives at its original `.html` URL. | Keep its route, native navigation and button behavior. |

Cabin uses a static GitHub Pages checkout with `CNAME`, `.nojekyll`, canonical and Open Graph metadata, clean index documents, and legacy URL normalization. `scripts/build_routes.py` generates the public route map and blog. `js/router.js` restores history and scroll position while `js/page-scope.js` owns cleanup. Preserve these contracts and the existing external links. No tracked sitemap generator, feed, or analytics integration was found in the baseline. [Cabin source](https://github.com/CabinApp/writecabin.com/tree/65956d56b08335752058ec87e6e4458f8645fdf5)

Socra's homepage uses a sparse navigation bar, an oversized sculpture cropped toward the right, and pools of light to direct reading. The museum wall gives the typography a physical surface. Later, a bright paper field changes the pace and provides room for the interactive workspace. The 404 turns the recurring bust into a visual metaphor for a wrong turn, using lit fractures and a short recovery path. The source uses photographed-style WebP imagery, depth layers, requestAnimationFrame scroll updates, and a reduced-motion path. Pricing and authentication are visually quieter. The public App and Metrics URLs redirect to authentication, so those screens were reviewed from the repository source. [Socra homepage](https://socra.in/) · [Socra 404](https://socra.in/404.html) · [Socra source](https://github.com/SocraApp/socraapp.github.io)

## Art direction

This is a marketing site for writers, with a Scandinavian lakeshore and editorial typography. The design dials are low energy, varied composition, and scroll-driven camera motion. An empty stretch of water becomes the margin around the first line of the page. The cabin grows from a distant lit window into a place to work, then the same idea carries into the product demonstration as visitors decide which tools to bring into their manuscript.

- Use the valley's rock, moss and soft sky for the large fields. Reserve lamp amber for the eye's destination.
- Preserve Lora and Geist from Cabin. Let Lora carry the product argument and keep navigation, controls and status in Geist.
- Keep a calm area left of the cabin in the opening shot. On phones, preserve the cabin and put copy on its own readable surface if the crop needs it.
- Use the lake, the boardwalk and the approach to the desk as distinct camera compositions. Use spatial movement as the primary transition, with dedicated text and demonstrations after the camera beats.
- Repeat the wooden window frame as an architectural motif across the arrival, Philosophy, and About. Ground the Roadmap in the same valley and the 404 in a quiet side path.

The visual reference was assembled from Lake Lovatnet's layered glacial valley and shoreline reflection, the original Cabin model's gable and boardwalk, and Poly Haven's Pine Forest material references. The proof of concept borrows the valley topography and builds a fictional wooded shore at its foot. [Lovatnet photograph](https://commons.wikimedia.org/wiki/File:Lovatnet.jpg) · [Pine Forest collection](https://polyhaven.com/collections/pine_forest)

## Lake arrival proof of concept

The 360-frame camera track is in `Cinematic Production/Lake arrival.blend`, outside the website checkout. At 30 fps it spans 12 seconds. It moves from over the lake to the boardwalk, passes through opening doors and settles on the writing desk. The scene also animates the water and includes marker frames for the approach, threshold and desk.

The first still pass exposed geometric placeholder rocks, low exterior exposure and a tight interior view with a nondescript backdrop. The second pass removed those rocks, opened up the sky and mountains, and added a scanned chair. The review pass moves the desk to the lake-facing window and adds a turned cup, clothbound notebooks, a written manuscript, and cool window light.

From the website root, use a working Python 3 executable and Blender 5.2.2.

```powershell
$production = Join-Path (Split-Path $PWD.Path) 'Cinematic Production'
$blender = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe'
python scripts/cinematic/fetch_lake_assets.py (Join-Path $production 'assets')
& $blender --background --factory-startup --python-exit-code 1 --python scripts/cinematic/build_lake.py
& $blender --background --factory-startup (Join-Path $production 'Lake arrival.blend') --python-exit-code 1 --python scripts/cinematic/render_lake_stills.py -- (Join-Path $production 'stills/review')
```

The build script can also run through Blender MCP in a fresh Blender session. It reads the tracked walkthrough source and writes an editable copy with packed image inputs. Change the camera poses in `route` or edit the Dolly keyframes in Blender. The build exports the pier, threshold and desk coordinates to `lake-anchors.json` for each frame. The projected coordinates use a top-left origin in the uncropped camera frame and include camera depth. The review script selects the RTX 5060 for Cycles OptiX and writes frames 1, 194 and 360, plus timings and total device memory sampled every 200 ms using NVIDIA SMI.

### Review benchmark

Blender 5.2.2 rendered the PNGs at 1920 × 1080 with Cycles OptiX, 64 maximum samples, adaptive threshold 0.02 and OptiX denoising. The GPU reached 97–99% utilization during the samples.

| Frame | Render time | Peak device VRAM |
| --- | ---: | ---: |
| 1, lake | 23.26 s | 3,369 MiB |
| 194, boardwalk | 31.35 s | 3,356 MiB |
| 360, desk | 22.93 s | 2,922 MiB |

The device had 8,151 MiB of VRAM and a measured 1,107 MiB baseline. For 360 frames, the mean sample time projects to 2 h 35 min, and the slowest sample projects to 3 h 08 min if sustained. The sampled PNG sizes project to about 1.05 GiB before encoding. These estimates exclude footage encoding. The detailed readings are in `Cinematic Production/stills/review/benchmark.json`.

The approved animation rendered in 113.9 minutes. All 360 PNGs are in `Cinematic Production/renders/lake-arrival`.

## Homepage playback

The homepage uses the rendered lake arrival between the introduction and the writing-workspace demonstration. Once the responsive WebP poster loads, the browser warms a shared 0.89 MB motion track. This track handles scrolling first, with the full-resolution poster still displayed at the opening position. HD begins loading after the motion track finishes buffering and the visitor starts scrolling. While the visitor scrolls, the browser uses HD when the requested frame is already buffered. During a pause it can seek that HD position in the background. The motion track keeps responding while the detail rendition catches up, and the two videos switch at matching scroll positions. Captions follow the visible camera position.

Re-encode from the website root after rendering a new approved sequence. Keep the original PNGs in the sibling production directory.

```powershell
$production = Join-Path (Split-Path $PWD.Path) 'Cinematic Production'
python scripts/cinematic/encode_lake_arrival.py (Join-Path $production 'renders/lake-arrival')
```

| Rendition | WebP poster | H.264 MP4 | VP9 WebM |
| --- | ---: | ---: | ---: |
| Desktop, 1920 × 1080 | 268 KB | 26.07 MB | 26.28 MB |
| Mobile and portrait tablet, 960 × 540 | 61 KB | 5.04 MB | 5.40 MB |
| Shared motion track, 704 × 396 | | 0.89 MB | |

The detail renditions use a half-second keyframe interval, and the motion track uses a 0.4-second interval. The HD pipeline smooths low-contrast steps in a 16-bit intermediate before dithering to each codec's bit depth. Desktop prefers 10-bit VP9 WebM when the browser supports it. The mobile rendition prefers H.264 MP4, which has fast-start metadata and no B-frames. The local preview server supports byte ranges for both formats. If both detail formats fail, the compact track stays usable. When video is unavailable or motion is reduced, the poster and the workspace link remain available.

The previous 1920 × 1080 player took 6.4 seconds to show its first changed frame on a cold Chromium connection throttled to 4.19 Mbps with 110 ms latency. With the compact track warming after the poster, the same scripted test reached its first requested frame in about 23 ms from the first scroll and followed the reversal during the loading window. The compact track may display at lower detail while the matching HD frames arrive. The 34-pixel paper-grid overlay remains removed. Chromium confirmed forward and reverse seeks, the HD handoff, and fallback playback. Mobile checks used an emulated viewport.

## Source and license manifest

| Asset | Use | License or credit |
| --- | --- | --- |
| [Cabin walkthrough](../assets/nordic/README.md) | Original architectural and desk geometry | Existing Cabin project source |
| [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | Nine z12 Terrarium inputs. Lodalen terrain transformed in scale and orientation, with the near shore reworked for the cabin. | Norway terrain data © Kartverket, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Terrain Tiles accessed 2026-12-02. [Attribution requirements](https://github.com/tilezen/joerd/blob/master/docs/attribution.md#datakartverketno-digital-terrengmodell) |
| [Fir Sapling Medium](https://polyhaven.com/a/fir_sapling_medium) | Shared low-detail tree meshes | Poly Haven, CC0 |
| [Fern 02](https://polyhaven.com/a/fern_02) and [Grass Medium 01](https://polyhaven.com/a/grass_medium_01) | Linked shore undergrowth | Poly Haven, CC0 |
| [Rock Moss Set 01](https://polyhaven.com/a/rock_moss_set_01) | Scanned boulders and shoreline rock | Poly Haven, CC0 |
| [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) and [Wood Planks Dirt](https://polyhaven.com/a/wood_planks_dirt) | Forest floor and boardwalk color and relief | Poly Haven, CC0 |
| [Painted Wooden Chair 02](https://polyhaven.com/a/painted_wooden_chair_02) | Desk chair with worn paint | Poly Haven, CC0 |
| [Kloppenheim 01 Pure Sky](https://polyhaven.com/a/kloppenheim_01_puresky) | Overcast sky and ambient fill | Poly Haven, CC0 |
| [Lovatnet photograph](https://commons.wikimedia.org/wiki/File:Lovatnet.jpg) | Reference only | CC0 |

The [Poly Haven asset license](https://polyhaven.com/license) permits commercial use and does not require attribution. Raw input downloads and rendered frames are stored outside the website tree. Include the Kartverket credit alongside the finished footage when it is published.
