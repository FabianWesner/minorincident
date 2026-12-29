"""Hooks of surface_transfer.py. Lays the crawler's hands on the ground: his forearms slope, and the worker's hands follow them straight down."""

import json
from pathlib import Path
import sys

import numpy as np

# In the crawl the wrist joint runs this high above the ground (src/render/characters/motion/crawler.ts).
WRIST = 0.104
PIECES = Path.home() / "Workspace/trellis-highs/astra-crawler/sculpted/downstream/fal-trellis-2/matched/lod0.pieces.npz"


ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "assets/skin.inf.crawler"))
import sculpt  # noqa: E402


def wrists(points, config, ring=None):
    """The ring where the forearm's shell meets the palm's, or another one of his right side, on both sides."""
    x, y, d = (sculpt.branch(sculpt.FORE, 8)[-1] if ring is None else ring).T
    ring = np.column_stack([d / sculpt.TALL - config["spine"], (sculpt.GROUND - y) / sculpt.TALL, -x / sculpt.TALL])
    both = np.vstack([ring, ring * [1, 1, -1]])
    return np.linalg.norm(points[:, None] - both[None], axis=2).min(1) < 4e-4


def on(garments, points, config):
    """Which points belong to these pieces of the near figure."""
    if len(points) < 500:
        return np.zeros(len(points), bool)
    from scipy.spatial import cKDTree

    piece = np.load(PIECES)
    _, row = cKDTree(piece["points"]).query(points + [config["spine"], 0, 0])
    return np.isin(piece["part"][row], garments)


def reshape(points, faces, rgb, config):
    """The tufts rise above the scan's crown again."""
    if len(points) > 500:
        low = (sculpt.GROUND - 60) / sculpt.TALL
        points[:, 1] = np.where(points[:, 1] > low, low + (points[:, 1] - low) * sculpt.RISE, points[:, 1])
    return points


# Where every joint lays each point at rest, kept for reweight().
FITTED = []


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
    FITTED[:] = poses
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
    if len(points) > 500:
        # The neck leaves the chest with the trunk and joins the skull with the head.
        neck = np.flatnonzero(on(["throat"], points, config))
        s = sculpt.height_of(sculpt.GROUND - points[neck, 1] * sculpt.TALL)
        share = np.interp(s, (0.55, 0.60, 0.69, 0.77, 0.86), (0, 0.10, 0.42, 0.78, 1))
        nearest[neck, :2], nearest[neck, 2] = [names.index("head"), names.index("torso")], names.index("torso")
        weights[neck] = np.column_stack([share, 1 - share, 0 * share])
        print("neck", len(neck), s.min().round(2), s.max().round(2))
    else:
        # A far sleeve ends in one ring: shared with the forearm it would fold flat at the elbow.
        for path in PIECES.parent.glob("lod[12].pieces.npz"):
            piece = np.load(path)
            from scipy.spatial import cKDTree

            far, row = cKDTree(piece["points"]).query(points + [config["spine"], 0, 0])
            if far.max() > 2e-3:
                continue
            print(path.name, "sleeves on the arm")
            for i in np.flatnonzero(piece["part"][row] == "sleeve"):
                bone = names.index("arm" + ("L" if points[i, 2] < 0 else "R"))
                if points[i, 1] < config["arm"][0][0] - 0.06:
                    nearest[i], weights[i] = bone, [1, 0, 0]
    ring = wrists(points, config)
    if len(points) > 500:
        # The trouser cuff follows thigh and foot alike: on the foot alone it stood off as a stiff plate over a bent knee.
        for i in np.flatnonzero(on(["hem"], points, config)):
            side = "L" if points[i, 2] < 0 else "R"
            foot, leg = names.index("foot" + side), names.index("leg" + side)
            nearest[i], weights[i] = [foot, leg, leg], [0.53, 0.47, 0]
            FITTED[leg][i] = FITTED[foot][i]  # at rest it stays where the foot holds it
        # The shin above it eases from the thigh into the cuff, or the cloth breaks there in one edge.
        low = sculpt.depth_of(sculpt.GROUND - points[:, 1] * sculpt.TALL)
        for i in np.flatnonzero(on(["leg"], points, config) & (low > 0.16)):
            side = "L" if points[i, 2] < 0 else "R"
            foot, leg = names.index("foot" + side), names.index("leg" + side)
            share = np.interp(low[i], (0.16, 0.25), (0, 0.42))
            place = (np.array([FITTED[k][i] for k in nearest[i]]) * weights[i][:, None]).sum(0)
            FITTED[leg][i] = FITTED[foot][i] = place
            nearest[i], weights[i] = [leg, foot, foot], [1 - share, share, 0]
        # A cut forearm takes its whole roll along and leaves the whole sleeve, not shreds of both.
        for piece, stays, goes in (("sleeve", "arm", "foreArm"), ("cuff", "foreArm", "arm")):
            for i in np.flatnonzero(on([piece], points, config)):
                side = "L" if points[i, 2] < 0 else "R"
                other = weights[i][nearest[i] == names.index(goes + side)].sum()
                if other > 0.47:
                    nearest[i], weights[i] = [names.index(stays + side), names.index(goes + side), names.index(goes + side)], [0.53, 0.47, 0]
        elbow = wrists(points, config, sculpt.sleeve()[-1])
        # One share for the whole ring keeps it level.
        for i in np.flatnonzero(elbow):
            side = "L" if points[i, 2] < 0 else "R"
            nearest[i], weights[i] = [names.index("arm" + side), names.index("foreArm" + side), names.index("foreArm" + side)], [0.53, 0.47, 0]
        print("wrist rims", ring.sum(), "sleeve ends", elbow.sum())
        (ROOT / ".cache/assets/figures/inf.crawler.elbows.json").write_text(json.dumps(np.flatnonzero(elbow).tolist()))
        (ROOT / ".cache/assets/figures/inf.crawler.wrists.json").write_text(json.dumps(np.flatnonzero(ring).tolist()))
        for i in np.flatnonzero(ring):
            side = "L" if points[i, 2] < 0 else "R"
            nearest[i, :2], weights[i] = [names.index("foreArm" + side), names.index("hand" + side)], [0.55, 0.45, 0]
    return nearest, weights
