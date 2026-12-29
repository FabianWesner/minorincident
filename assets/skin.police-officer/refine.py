"""Fit of the officer's trunk and gear: the vest bends at the waist, everything on the belt rides the hip."""

from pathlib import Path
import json

import numpy as np
from scipy.spatial import cKDTree

MATCHED = Path.home() / "Workspace/trellis-highs/astra-live-police-officer/sculpted/downstream/fal-trellis-2/matched"
BELT = ["belt", "pouch", "lid", "stud"]



def pieces(points):
    """The piece of every welded vertex, from the level these points belong to."""
    best = None
    for lod in range(3):
        level = np.load(MATCHED / f"lod{lod}.pieces.npz")
        far, row = cKDTree(level["points"]).query(points)
        if best is None or far.max() < best[0]:
            best = far.max(), level["part"][row]
    return best[1]


def repose(names, poses, points, rest, config):
    """Hip and chest share one even stretch, so belt and vest keep their height at the waist."""
    y = np.interp(points[:, 1], [0.234, 0.434, 0.62, 0.7, 0.762, 0.962], [0.359, 0.655, 0.912, 1.028, 1.099, 1.395])
    trunk = np.column_stack([points[:, 0] * config["height"], y, points[:, 2] * config["height"]])
    return [trunk if name in ("hip", "torso") else pose for name, pose in zip(names, poses)]


def reweight(nearest, weights, names, points, faces, rgb, config):
    part = pieces(points)
    Path(config["owners"]).write_text(json.dumps(part.tolist()))
    hip, torso = names.index("hip"), names.index("torso")
    chest = np.clip((points[:, 1] - 0.535) / 0.12, 0, 1)
    chest = chest * chest * (3 - 2 * chest)
    chest[np.isin(part, BELT)] = 0
    rows = np.isin(part, [*BELT, "vest", "shirt", "patch", "web"])
    nearest, weights = nearest.copy(), weights.copy()
    nearest[rows] = [hip, torso, torso]
    weights[rows] = np.column_stack([1 - chest, chest, chest * 0])[rows]
    return nearest, weights
