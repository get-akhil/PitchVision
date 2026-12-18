"""Export the imported Metrica clip for PitchVision."""

import json
import math
from dataclasses import asdict
from pathlib import Path

from pitch_replay.stats import possession_share
from pitch_replay.tracking import load_clip

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "dashboard/data/match_data.json"


def export_frame(clip, index):
    rows = clip.at(index)
    times = rows.t.dropna()
    timestamp = float(times.iloc[0]) if len(times) else None
    if timestamp is not None and not math.isfinite(timestamp):
        timestamp = None

    # The clip format represents missing positions by omitting the track.
    players = []
    ball = None
    for row in rows.itertuples():
        position = {"id": row.track_id, "x": row.x, "y": row.y, "observed": row.observed}
        if row.role == "ball":
            ball = position
        else:
            players.append({**position, "team": row.role})
    return {"frame": index, "t": timestamp, "players": players, "ball": ball}


def main():
    clip = load_clip(ROOT / "build/open")
    data = {
        "meta": asdict(clip.meta),
        "possession_share": possession_share(clip),
        "frames": [export_frame(clip, i) for i in range(clip.meta.n_frames)],
    }
    payload = json.dumps(data, allow_nan=False, separators=(",", ":"))
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(payload, encoding="utf-8")
    print(f"Wrote {len(data['frames'])} frames to {OUTPUT}")


if __name__ == "__main__":
    main()
