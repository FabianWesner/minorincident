"""Hooks of surface_transfer.py. Lays the crawler's hands on the ground: his forearms slope, and the worker's hands follow them straight down."""

import json
from pathlib import Path
import sys

import numpy as np

# In the crawl the wrist joint runs this high above the ground (src/render/characters/motion/crawler.ts).
WRIST = 0.104


ROOT = Path(__file__).resolve().parents[2]


def wrists(points, config):
    """The ring where the forearm's shell meets the palm's, on both sides."""
    sys.path.insert(0, str(ROOT / "assets/skin.inf.crawler"))
    import sculpt

    x, y, d = sculpt.branch(sculpt.FORE, 8)[-1].T
    ring = np.column_stack([d / sculpt.TALL - config["spine"], (sculpt.GROUND - y) / sculpt.TALL, -x / sculpt.TALL])
    both = np.vstack([ring, ring * [1, 1, -1]])
    return np.linalg.norm(points[:, None] - both[None], axis=2).min(1) < 4e-4


def on(garments, points, config):
    """Which points belong to these pieces of the near figure."""
    if len(points) < 500:
        return np.zeros(len(points), bool)
    from scipy.spatial import cKDTree

    piece = np.load(Path.home() / "Workspace/trellis-highs/astra-crawler/sculpted/downstream/fal-trellis-2/matched/lod0.pieces.npz")
    _, row = cKDTree(piece["points"]).query(points + [config["spine"], 0, 0])
    return np.isin(piece["part"][row], garments)


def repose(names, poses, points, rest, config):
    poses[names.index("head")] = poses[names.index("head")] - [0, config["sunk"], 0]
    for side, sign in (("L", -1), ("R", 1)):
        i, wrist = names.index("hand" + side), rest["hand" + side]
        mine = (points[:, 1] < config["arm"][2][0]) & (points[:, 2] * sign > 0.30)
        delta = poses[i] - wrist
        for turn in np.radians(np.arange(0, 60)):
            c, s = np.cos(turn), np.sin(turn)
            bent = delta @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1.0]])
            if bent[mine, 1].min() > -WRIST:
                break
        print("hand", side, "raised by", round(float(np.degrees(turn))), "degrees")
        poses[i] = bent + wrist
    return poses


def reweight(nearest, weights, names, points, faces, rgb, config):
    """The palm hangs on the hand alone: what shares a wrist is the end of the forearm and stays when the hand is cut."""
    kind = np.array([name[:-1] if name[-1] in "LR" else name for name in names])[nearest]
    fore, hand = (np.where(kind == k, weights, 0).sum(1) for k in ("foreArm", "hand"))
    shared = (fore > 0.02) & (hand > 0.45 * (fore + hand))
    for k, share in (("foreArm", 0.55), ("hand", 0.45)):
        scale = np.where(shared, share * (fore + hand) / np.maximum({"foreArm": fore, "hand": hand}[k], 1e-9), 1)
        weights = np.where(kind == k, weights * scale[:, None], weights)
    # The skirt of the shirt goes with the thighs but belongs to the hip: it stays when a leg is lost.
    cloth = np.isin(kind[:, 0], ["leg"]) & (points[:, 1] > 0.30) & on(["shirt", "rag"], points, config)
    for i in np.flatnonzero(cloth):
        leg = nearest[i, 0]
        nearest[i], weights[i] = [names.index("hip"), leg, leg], [0.52, 0.48, 0]
    ring = wrists(points, config)
    if len(points) > 500:
        print("wrist rims", ring.sum())
        (ROOT / ".cache/assets/figures/inf.crawler.wrists.json").write_text(json.dumps(np.flatnonzero(ring).tolist()))
        for i in np.flatnonzero(ring):
            side = "L" if points[i, 2] < 0 else "R"
            nearest[i, :2], weights[i] = [names.index("foreArm" + side), names.index("hand" + side)], [0.55, 0.45, 0]
    return nearest, weights
