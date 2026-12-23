"""Hooks of surface_transfer.py. Lays the crawler's hands on the ground: his forearms slope, and the worker's hands follow them straight down."""

import numpy as np

# In the crawl the wrist joint runs this high above the ground (src/render/characters/motion/crawler.ts).
WRIST = 0.104


def repose(names, poses, points, rest, config):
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
    return nearest, weights
