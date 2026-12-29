"""Fit of the pilot's suit: shoulders stay on the chest, sleeves bend softly, boot shafts follow the shin."""

from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

MATCHED = Path.home() / "Workspace/trellis-highs/astra-live-helicopter-pilot/sculpted/downstream/fal-trellis-2/matched"
SLEEVE = ("sleeve", "patch")
TRUNK = ("jacket", "strap", "chest", "belt", "buckle", "pouch", "loop")


def pieces(points):
    """The piece of every welded vertex, from the level these points belong to."""
    best = None
    for lod in range(3):
        level = np.load(MATCHED / f"lod{lod}.pieces.npz")
        far, row = cKDTree(level["points"]).query(points)
        if best is None or far.max() < best[0]:
            best = far.max(), level["part"][row]
    return best[1]


def smooth(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def repose(names, poses, points, rest, config):
    """The rig's chest joint sits close over the hip. One even stretch for both keeps the belts at the waist."""
    pelvis, neck = config["leg"][0][0], config["neck"]
    rise = (rest["head"][1] - rest["hip"][1]) / (neck - pelvis)
    trunk = np.column_stack([points[:, 0] * config["height"], rest["hip"][1] + (points[:, 1] - pelvis) * rise, points[:, 2] * config["height"]])
    return [trunk if name in ("hip", "torso") else pose for name, pose in zip(names, poses)]


def reweight(nearest, weights, names, points, faces, rgb, config):
    height = points[:, 1]
    part = pieces(points)
    nearest, weights = nearest.copy(), weights.copy()
    # Belts and hem ride the hip, the blouse bends over them.
    rows = np.isin(part, TRUNK)
    chest = smooth(0.478, 0.56, height)
    nearest[rows] = [names.index("hip"), names.index("torso"), names.index("torso")]
    weights[rows] = np.column_stack([1 - chest, chest, chest * 0])[rows]
    shoulder, elbow = (np.array(row) for row in config["arm"][:2])
    axis = elbow - shoulder
    length = np.linalg.norm(axis)
    for side, sign in (("L", -1), ("R", 1)):
        foot, shin = names.index("foot" + side), names.index("shin" + side)
        rows = np.flatnonzero((nearest[:, 0] == foot) & (height > 0.066))
        share = np.clip((height[rows] - 0.066) / 0.036, 0, 1)
        nearest[rows] = [foot, shin, shin]
        weights[rows] = np.column_stack([1 - share, share, np.zeros(len(rows))])
        # The back of the bloused hem gives way to the heel when the toes point down.
        rows = np.flatnonzero((part == "leg") & (points[:, 2] * sign > 0) & (height < 0.21))
        share = 0.5 * smooth(-0.21, -0.14, -height[rows]) * smooth(-0.005, 0.03, -points[rows, 0])
        nearest[rows] = [foot, shin, shin]
        weights[rows] = np.column_stack([share, 1 - share, np.zeros(len(rows))])
        # Distance down the upper arm: chest, then arm, then forearm, each handing over across a hand's width.
        rows = np.flatnonzero(np.isin(part, SLEEVE) & (points[:, 2] * sign > 0))
        down = (points[rows][:, 1:] * [1, sign] - shoulder) @ axis / length
        arm = smooth(-0.036, 0.036, down)
        fore = smooth(length - 0.03, length + 0.03, down)
        nearest[rows] = [names.index("torso"), names.index("arm" + side), names.index("foreArm" + side)]
        weights[rows] = np.column_stack([1 - arm, arm * (1 - fore), arm * fore])
    return nearest, weights
