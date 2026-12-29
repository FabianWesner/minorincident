"""Barrel, breast and the four legs of the healthy elephant as one closed skin (x forward, y up, z to its right).

The scan strides on torn, bent legs, so none of it is used below the neck. Legs and barrel are distance fields that melt into
each other: shoulder and haunch run into the body without an edge.
"""

import fast_simplification
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
from shape import ease
from skimage.measure import marching_cubes

# Feet: where each stands (x forward, z out), half its length and width at the sole, the angles of its nails and half the angle one spans.
STAND = {True: (0.9, 0.58), False: (-0.83, 0.58)}
SOLE = (0.41, 0.39)
NAILS, REACH = np.radians([-88, -44, 0, 44, 88]), np.radians(22)
# Rings of the legs: height, middle (x, z), half axes (along, across).
LEGS = {
    True: np.array([
        [0, 0.9, 0.58, 0.385, 0.365], [0.1, 0.9, 0.58, 0.41, 0.39], [0.22, 0.9, 0.58, 0.415, 0.395], [0.33, 0.895, 0.58, 0.375, 0.355],
        [0.45, 0.88, 0.58, 0.322, 0.31], [0.62, 0.875, 0.58, 0.325, 0.312], [0.82, 0.88, 0.575, 0.355, 0.335], [0.98, 0.88, 0.565, 0.355, 0.33],
        [1.14, 0.87, 0.54, 0.35, 0.315], [1.36, 0.83, 0.49, 0.38, 0.29], [1.6, 0.77, 0.42, 0.4, 0.27], [1.9, 0.72, 0.34, 0.33, 0.2]]),
    False: np.array([
        [0, -0.83, 0.58, 0.385, 0.365], [0.1, -0.83, 0.58, 0.41, 0.39], [0.22, -0.83, 0.58, 0.415, 0.395], [0.33, -0.835, 0.58, 0.375, 0.355],
        [0.45, -0.85, 0.58, 0.322, 0.31], [0.62, -0.86, 0.58, 0.33, 0.315], [0.85, -0.86, 0.57, 0.375, 0.335], [1.1, -0.85, 0.55, 0.45, 0.36],
        [1.4, -0.82, 0.49, 0.5, 0.35], [1.7, -0.78, 0.4, 0.45, 0.28], [2.0, -0.74, 0.34, 0.34, 0.2]]),
}
# Rings of the barrel: x, middle height, half height above and below it, half width.
BARREL = np.array([
    [-1.44, 1.78, 0.02, 0.02, 0.02], [-1.38, 1.76, 0.28, 0.3, 0.27], [-1.24, 1.73, 0.5, 0.52, 0.47], [-1.0, 1.7, 0.69, 0.7, 0.66], [-0.7, 1.67, 0.85, 0.8, 0.77],
    [-0.3, 1.64, 0.94, 0.84, 0.82], [0.1, 1.62, 0.9, 0.82, 0.8], [0.45, 1.64, 0.8, 0.76, 0.72], [0.8, 1.68, 0.72, 0.68, 0.64],
    [1.08, 1.72, 0.6, 0.62, 0.53], [1.3, 1.77, 0.42, 0.53, 0.42], [1.46, 1.8, 0.24, 0.36, 0.29], [1.56, 1.82, 0.02, 0.02, 0.02]])
CELL, LOW, HIGH = 0.026, np.array([-1.62, -0.06, -1.08]), np.array([1.72, 2.86, 1.08])


def nail(points, front, side):
    """Place on the nearest nail of one foot: across (-1..1 at its edges) and up from the sole (metres)."""
    cx, cz = STAND[front]
    around = np.arctan2((points[:, 2] * side - cz) / SOLE[1], (points[:, 0] - cx) / SOLE[0])
    return np.abs(around[:, None] - NAILS).min(1) / REACH, points[:, 1]


def girth(front, y):
    """Middle (x, z) and half axes (along, across) of a leg at height y."""
    rows = LEGS[front]
    return PchipInterpolator(rows[:, 0], rows[:, 1:])(np.clip(y, 0, rows[-1, 0])).T


def carry(y, names, front, side):
    """How the joints share a leg at height y: wide, soft bends."""
    s = "LR"[side > 0]
    out = np.zeros((len(y), len(names)))
    paw, upper = 1 - ease((y - 0.1) / 0.45), ease((y - 0.5) / 0.8)
    body = 0.9 * ease((y - 1.0) / 0.8)
    out[:, names.index(("pawF" if front else "pawB") + s)] = paw
    out[:, names.index(("foreArm" if front else "shin") + s)] = np.maximum(1 - paw - upper, 0)
    out[:, names.index(("legF" if front else "legB") + s)] = upper * (1 - body)
    out[:, names.index("body")] = upper * body
    return out / out.sum(1, keepdims=True)


def melt(a, b, soft):
    """Union of two distance fields with a fillet."""
    h = np.maximum(soft - np.abs(a - b), 0) / soft
    return np.minimum(a, b) - h * h * soft / 4


def barrel(p):
    row = PchipInterpolator(BARREL[:, 0], BARREL[:, 1:])(np.clip(p[:, 0], BARREL[0, 0], BARREL[-1, 0])).T
    middle, above, below, wide = row
    y = p[:, 1] - middle
    tall = np.where(y > 0, above, below)
    far = np.hypot(y / tall, p[:, 2] / wide)
    past = np.maximum(BARREL[0, 0] - p[:, 0], p[:, 0] - BARREL[-1, 0])
    return np.maximum((far - 1) * np.minimum(tall, wide), past)


def nape(p):
    """The neck, which ends inside the scanned head."""
    a, d = np.array([0.35, 1.98, 0]), np.array([0.7, 0.36, 0])
    t = np.clip((p - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(p - a - t[:, None] * d, axis=1) - 0.45


def limb(p, front, side):
    cx, cz, long, wide = girth(front, p[:, 1])
    u, v = p[:, 0] - cx, p[:, 2] * side - cz
    # The pad swells over every nail.
    toe = np.min(np.abs(np.arctan2(v / wide, u / long)[:, None] - NAILS), axis=1) / REACH
    swell = 1 + 0.055 * np.clip(1 - toe**2, 0, 1) * ease((p[:, 1] - 0.05) / 0.12) * ease((0.4 - p[:, 1]) / 0.14)
    return np.maximum((np.hypot(u / long, v / wide) / swell - 1) * np.minimum(long, wide), p[:, 1] - LEGS[front][-1, 0])


def field(p):
    """Distance to the skin (negative inside) and how much each of the four legs, FL FR BL BR, owns of a place."""
    body = melt(barrel(p), nape(p), 0.3)
    out, own = body, []
    for front in (True, False):
        for side in (-1, 1):
            leg = limb(p, front, side)
            own.append(np.maximum(ease((body - leg) / 0.75 + 0.4), ease((1.05 - p[:, 1]) / 0.25) * ease((0.14 - leg) / 0.12)) * ease((0.24 - leg) / 0.2))
            out = melt(out, leg, 0.3 if front else 0.2)
    return np.maximum(out, 0.004 - p[:, 1]), own


def tuck(points, share):
    """Lays the hem of the scanned neck onto the new skin, `share` of the way to just below it."""
    out = field(points)[0]
    step = 1e-3 * np.eye(3)
    way = np.stack([field(points + k)[0] - field(points - k)[0] for k in step], 1)
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
    return points - way * ((out + 0.025) * share * (out > -0.025))[:, None]


def neck(p, share, names):
    """`share` with the neck's part spread evenly from the withers and the breast up to the skull, so no fold forms when the head moves."""
    share = share.copy()
    share[:, names.index("body")] += share[:, names.index("neck")] + share[:, names.index("head")]
    share[:, [names.index("neck"), names.index("head")]] = 0
    part = (ease((p[:, 0] - 0.55) / 0.9) * ease((p[:, 1] - 1.3) / 0.8))[:, None]
    share *= 1 - part
    skull = (ease((p[:, 0] - 1.0) / 0.45) * ease((p[:, 1] - 1.5) / 0.45))[:, None]
    share[:, [names.index("neck"), names.index("head")]] += part * np.hstack([1 - skull, skull])
    return share


def skin(points, dense, names, budget):
    """The skin with its faces, joint shares and normals. points, dense: the scan, whose shares the barrel keeps."""
    axes = [np.arange(a, b, CELL) for a, b in zip(LOW, HIGH)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    value = field(grid.reshape(-1, 3))[0].reshape(grid.shape[:3])
    p, f, _, _ = marching_cubes(value, 0, spacing=(CELL,) * 3)
    p, f = fast_simplification.simplify((p + LOW).astype(np.float32), f.astype(np.uint32), target_count=budget, agg=7)
    p, f = p.astype(float), f.astype(int)
    slope = np.stack(np.gradient(value, CELL), -1)
    n = np.stack([map_coordinates(slope[..., k], ((p - LOW) / CELL).T, order=1, mode="nearest") for k in range(3)], 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    a, b, c = (p[f[:, k]] for k in range(3))
    if (np.cross(b - a, c - a) * n[f].mean(1)).sum() < 0:
        f = f[:, ::-1]
    # Shares of the scan without its legs, tail and ears, evened out over a hand's breadth.
    keep = np.array([k in ("body", "torso", "hip", "neck", "head") for k in names])
    trust = dense[:, keep].sum(1)
    solid = trust > 0.5
    away, near = cKDTree(points[solid]).query(p, k=40)
    pull = np.exp(-((away / 0.22) ** 2)) + 1e-9
    share = (dense[solid][near] * keep * pull[..., None]).sum(1)
    share /= share.sum(1, keepdims=True)
    share = neck(p, share, names)
    own, at = field(p)[1], 0
    for front in (True, False):
        for side in (-1, 1):
            # Belly and breast beside a leg follow its shoulder, never its shank.
            level = p[:, 1] + 3 * np.maximum(limb(p, front, side) - 0.03, 0)
            share += (carry(level, names, front, side) - share) * own[at][:, None]
            at += 1
    # No fold where shoulder, breast and neck pull apart.
    away, near = cKDTree(p).query(p, k=24)
    pull = np.exp(-((away / 0.16) ** 2))
    for _ in range(8):
        even = (share[near] * pull[..., None]).sum(1) / pull.sum(1, keepdims=True)
        share += (even - share) * ease((p[:, 1] - 0.55) / 0.3)[:, None]
    return p, f, share, n


def horn(names):
    """A row of domed nails around each foot, each touching the next: points, faces, shares, normals."""
    out = []
    for front in (True, False):
        for side in (-1, 1):
            for turn in NAILS:
                p, way, count = [], [], 10
                for share in (1.0, 0.72, 0.0):
                    for k in range(count if share else 1):
                        q = 2 * np.pi * (k + 0.5) / count
                        a, b = (np.sign(t) * abs(t) ** 0.94 * share for t in (np.cos(q), np.sin(q)))
                        y = 0.128 + 0.13 * b
                        cx, cz, long, wide = girth(front, np.array([y]))[:, 0]
                        r = 1.0 + 0.235 * np.sqrt(1 - share**2) - 0.03 * max(b, 0)
                        t = turn + a * REACH
                        p.append([cx + np.cos(t) * long * r, y, cz + np.sin(t) * wide * r])
                        # Lit as a dome, whatever its few faces say.
                        out_, along_ = np.array([np.cos(t), 0, np.sin(t)]), np.array([-np.sin(t), 0, np.cos(t)])
                        way.append((out_ * np.sqrt(1.15 - a * a - b * b if a * a + b * b < 1.1 else 0.05) + along_ * a * 0.95 + np.array([0, b * 0.95, 0])) * [1, 1, side])
                f = [t for k in range(count) for j in [(k + 1) % count] for t in ((k, k + count, j), (j, k + count, j + count), (k + count, 2 * count, j + count))]
                p, f = np.array(p), np.array(f)
                a, b, c = (p[f[:, i]] for i in range(3))
                if (np.cross(b - a, c - a) @ [np.cos(turn), 0.2, np.sin(turn)]).sum() < 0:
                    f = f[:, ::-1]
                out.append((p * [1, 1, side], f if side > 0 else f[:, ::-1], carry(p[:, 1] * 0 + 0.05, names, front, side), np.array(way)))
    return out
