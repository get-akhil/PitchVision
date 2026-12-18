# PitchVision

PitchVision turns football tracking coordinates into an interactive match replay. Scrub through a passage of play, compare the space nearest each team and click a player to inspect their movement and speed.

The walkthrough uses the first **60 seconds of Metrica Sports Sample Game 1** on a 105 × 68 m pitch. The browser draws the replay from 1,500 tracking frames at 25 samples per second. No video, GPU or model weights are required.

## Preview

| Dashboard screenshot | Demo video |
| --- | --- |
| _Placeholder for a 1080p screenshot with pitch control enabled._ | _Placeholder for a short replay showing player focus and heatmaps._ |

## Explore the replay

- **Playback** — Play, pause, restart, seek or switch between 0.5×, 1× and 2× speed. Toggle player numbers to clear the pitch.
- **Movement trails** — Follow the last three seconds of each player's movement in team colours.
- **Pitch control** — Compare cyan and coral regions with the current nearest-player space percentages in the sidebar.
- **Heatmaps** — Choose either team or a single player to see where they spent time over the entire clip.
- **Player focus** — Click a player to highlight their five-second trail, dim the others and open their speed chart, current speed, maximum speed, average speed and distance covered. Selection persists while seeking. Press **Esc**, click empty space or choose **Exit focus** to return to match statistics.

## Run locally

Install [Git](https://git-scm.com/downloads) and [uv](https://docs.astral.sh/uv/getting-started/installation/). Use a modern browser. The project supports Python 3.11 or newer. These commands use Python 3.12 and the committed `uv.lock`. The first setup needs internet access for uncached dependencies and sample data.

### 1. Install the Python tools

```sh
git clone https://github.com/get-akhil/PitchVision.git
cd PitchVision
uv sync --locked --python 3.12 --no-editable
```

The Python package and command-line tool retain the upstream name `pitch-replay`. No virtual environment activation or JavaScript build is needed.

### 2. Prepare the sample locally

Run both commands from the repository root.

```sh
uv run --no-sync pitch-replay import metrica --match-id 1 --start 0 --end 60 -o build/open
uv run --no-sync python scripts/export_data.py
```

The importer saves `match.json` and `frames.parquet` in `build/open/`. The exporter reads that directory and writes `dashboard/data/match_data.json`. For this sample, expect **1,500 frames**. Repeat this step when changing clips.

### 3. Start the dashboard

```sh
uv run --no-sync python -m http.server 8000 --bind 127.0.0.1 --directory dashboard
```

Open [localhost:8000](http://127.0.0.1:8000/) and press **Play**. Stop the server with **Ctrl+C**. For later sessions, only the server command is needed while the environment and export remain in place.

If the dashboard cannot load tracking data, check that the export exists and open the HTTP address above. Opening `index.html` directly can block the browser's JSON request.

## Architecture

```mermaid
flowchart TD
    A["Metrica Sports sample data"] --> B["Kloppy and pitch-replay importer"]
    B --> C["Local clip in build/open"]
    C --> D["scripts/export_data.py"]
    C --> E["pitch-replay possession_share"]
    E --> D
    D --> F["Local match_data.json"]
    F -->|HTTP fetch| G["app.js · playback and rendering"]
    G --> H["analysis.js · player metrics and density"]
    G --> I["Canvas pitch and match sidebar"]
    H --> I
    H --> J["Player panel and SVG speed chart"]
```

Python prepares the clip once. During playback the browser reads the exported data into memory and handles interaction locally. The HTTP server only serves files.

| Layer | Technologies and entry points |
| --- | --- |
| Tracking and export | Python, Kloppy, pandas, NumPy and PyArrow · [importer](src/pitch_replay/importers.py), [tracking format](docs/tracking-format.md), [export script](scripts/export_data.py) |
| Interface | HTML and CSS · [index.html](dashboard/index.html), [style.css](dashboard/style.css) |
| Replay | JavaScript, Canvas 2D and `requestAnimationFrame` · [app.js](dashboard/app.js) |
| Player analysis | JavaScript, Canvas 2D and SVG · [analysis.js](dashboard/analysis.js) |

## How to read the analytics

| Metric | Calculation and interpretation |
| --- | --- |
| Ball possession | Python's [`possession_share()`](src/pitch_replay/stats.py) counts frames where an observed player is nearest to the observed ball within 2.5 m. Unassigned frames are excluded. The percentages cover the full clip. |
| Nearest-player space control | `updateControl()` assigns roughly one-metre grid cells to the nearest observed player's team. Opposing ties stay neutral. Results are unavailable with fewer than three observed players on either team. |
| Speed and distance | `prepareAnalysis()` divides straight-line displacement by elapsed time. It skips missing or estimated observations, gaps and speeds above 12 m/s. Average speed is valid distance divided by valid time. Maximum speed and distance also cover the full clip. |
| Trails | `drawTrails()` reconstructs recent valid segments at the playhead and fades older ones. Seeking rebuilds the trail from historical observations. |
| Heatmaps | `buildHeat()` counts observed positions in half-metre cells and applies Gaussian smoothing. Blue through red shows low to high density relative to the selected subject's own peak. |

## What PitchVision adds

**Upstream foundation.** [Sujar Henry's pitch-replay](https://github.com/Sujar-Henry/pitch-replay) provides the Python importer, clip format, possession calculation, desktop viewer and renderer. Its existing analytics include movement statistics, trails, heatmaps and nearest-player space control.

**PitchVision contributions.** The [JSON exporter](scripts/export_data.py) connects that pipeline to a browser dashboard. PitchVision implements Canvas replay with interpolated motion, interactive overlay controls, frame-based control caching, player focus, an SVG speed chart and team or individual heatmaps. The browser adapts upstream analytical methods. The dashboard uses supplied tracking coordinates and involves no computer vision model training.

## Known limitations

- The browser loads one exported clip into memory. Live feeds and full-match performance have not been validated.
- Player numbers are tracking IDs. Proximity estimates cannot establish actual ball ownership or account for acceleration and interception time.
- Missing intervals can reduce measured distance. Tracking noise can still affect peak speed. Heatmap colours cannot be compared as absolute counts across players.
- The separate [upstream video extractor](docs/extract.md) has additional coverage limits. With a typical broadcast camera, off-screen players are often hidden. The dashboard example uses supplied tracking data instead.

## Credits, data and licence

- **Software** — Based on [pitch-replay](https://github.com/Sujar-Henry/pitch-replay). Copyright (c) 2026 Sujar Henry. The original [MIT licence and copyright notice](LICENSE) are preserved.
- **Tracking data** — [Metrica Sports sample data](https://github.com/metrica-sports/sample-data), imported through [Kloppy](https://github.com/PySport/kloppy). Metrica [requests acknowledgement for public use](https://github.com/metrica-sports/sample-data#legal-stuff). An explicit redistribution grant for the coordinates was not verified. Generate the sample locally and keep raw data and exported JSON out of commits and public deployments unless you have permission. The software licence does not grant data rights.
- **Optional video export** — The upstream exporter runs the GPL FFmpeg executable as a separate program. See [dependency licences](docs/dependencies.md) for redistribution considerations.
