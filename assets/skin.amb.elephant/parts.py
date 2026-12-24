"""Authored parts of the healthy elephant's head (x forward, y up, z to its right): the front lobe of the ears, one soft
muzzle around each tusk, the two small horns on the cheek."""

import fast_simplification
import numpy as np
import torso
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
from shape import ease, tube
from skimage.measure import marching_cubes

# The hem of the lobe seen from the side (x, y), from below the ear's middle to the crease behind the cheek.
HEM = np.array([[0.17, 1.8], [0.32, 1.64], [0.46, 1.55], [0.6, 1.475], [0.74, 1.44], [0.89, 1.38], [1.04, 1.345], [1.2, 1.33], [1.33, 1.37], [1.41, 1.47], [1.42, 1.62], [1.36, 1.8], [1.27, 1.97], [1.2, 2.12], [1.16, 2.24]])
CENTRE = np.array([0.74, 1.98])
# Rings from the middle of the lining over the hem to its back: reach, height over the lining (metres).
RINGS = ((0.3, -0.045), (0.52, 0.004), (0.74, 0.016), (0.9, 0.02), (0.98, 0.006), (1.0, -0.018), (0.93, -0.045), (0.62, -0.05))
STEPS = 16


def lobe(points, shares, names, side):
    """The part of an ear that hangs in front of the shoulder, which the scan lacks: points, faces, shares, normals."""
    ear = shares[:, names.index("earL")] + shares[:, names.index("earR")]
    own = (ear > 0.5) & (points[:, 2] * side > 0.5) & (points[:, 0] > -0.1) & (points[:, 1] < 2.5)
    scan = points[own] * [1, 1, side]
    # Outermost skin per place seen from the side: the lining.
    tree = cKDTree(scan[:, :2])
    span = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(HEM, axis=0), axis=1))])
    hem = PchipInterpolator(span, HEM)(np.linspace(0, span[-1], STEPS))
    out, faces = [], []
    for reach, high in RINGS:
        for k, edge in enumerate(hem):
            x, y = CENTRE + (edge - CENTRE) * reach
            near = tree.query_ball_point((x, y), 0.09)
            plane = 0.80 + 0.2 * (1.1 - x) + 0.05 * (y - 1.5)
            z = plane
            if len(near) > 2:
                z = np.percentile(scan[near, 2], 80)
            # In front it runs up into the crease behind the cheek.
            crease = ease((x - 0.92) / 0.2)
            up = ease((y - 1.55) / 0.65)
            # Lower down the corner of the lobe wraps around the front of the shoulder.
            z += (0.84 - 0.27 * up - 0.8 * max(x - 1.08, 0) * (1 - up) - z) * crease
            # Both ends of the sheet dive under the lining of the scan.
            tail = min(k, STEPS - 1 - k)
            out.append((x, y, z, high - ((0.016, 0.006, 0) if k < STEPS / 2 else (0.03, 0.01, 0))[min(tail, 2)] * (high > -0.02)))
    out = np.array(out)
    # One even sheet that clears the shoulder.
    grid = out[:, 2].reshape(len(RINGS), STEPS)
    for _ in range(3):
        g = np.pad(grid, 1, mode="edge")
        grid = 0.4 * grid + 0.15 * (g[2:, 1:-1] + g[:-2, 1:-1] + g[1:-1, 2:] + g[1:-1, :-2])
    p = np.column_stack([out[:, :2], grid.ravel()])
    push = np.zeros(len(p))
    for _ in range(12):
        gap = torso.field(p + np.outer(push, [0.15, 0, 1]))[0]
        push += np.maximum(0.1 - gap, 0) * 0.8
    push = np.array([(push[i] * w).sum() / w.sum() for d in np.linalg.norm(p[:, None, :2] - p[None, :, :2], axis=2) for i, w in [(slice(None), np.exp(-((d / 0.09) ** 2)))]])
    p += np.outer(push, [0.15, 0, 1])
    # Soft folds run out to the hem.
    fold = np.tile(np.cos(np.arange(STEPS) * 2.1), len(RINGS)) * np.repeat([r for r, _ in RINGS], STEPS) ** 2
    p[:, 2] += out[:, 3] + 0.008 * fold
    for r in range(len(RINGS) - 1):
        for k in range(STEPS - 1):
            a, b = r * STEPS + k, r * STEPS + k + 1
            faces += [(a, a + STEPS, b), (b, a + STEPS, b + STEPS)]
    # The middle is closed as well: past the torn lining of the scan one looked right through the ear.
    p = np.vstack([p, p[:STEPS].mean(0) - [0, 0, 0.07]])
    faces += [(len(p) - 1, k, k + 1) for k in range(STEPS - 1)]
    f = np.array(faces)
    a, b, c = (p[f[: 6 * STEPS, i]] for i in range(3))
    if np.cross(b - a, c - a)[:, 2].sum() < 0:
        f = f[:, ::-1]
    p = p * [1, 1, side]
    away, near = cKDTree(points[own]).query(p, k=10)
    pull = np.exp(-((away / 0.1) ** 2)) + 1e-9
    share = (shares[own][near] * pull[..., None]).sum(1)
    # The torn hem of the scan stays behind the sheet.
    points = points.copy()
    mine = np.flatnonzero(own | ((ear > 0.12) & (points[:, 2] * side > 0.4) & (points[:, 1] < 2.3) & (points[:, 0] > 0)))
    front = p[: 6 * STEPS] * [1, 1, side]
    ring = np.repeat([r for r, _ in RINGS[:6]], STEPS)
    away, near = cKDTree(front[:, :2]).query(points[mine][:, :2], k=4)
    pull = 1 / (away + 0.01)
    level, reach = ((v[near] * pull).sum(1) / pull.sum(1) for v in (front[:, 2], ring))
    over = points[mine][:, 2] * side - level + 0.012 + 0.03 * ease((reach - 0.7) / 0.2)
    points[mine, 2] -= side * np.maximum(over, 0) * ease((reach - 0.4) / 0.2) * ease((0.12 - away[:, 0]) / 0.05) * ease((points[mine][:, 0] - 0.18) / 0.15)
    return points, (p, f if side > 0 else f[:, ::-1], share / share.sum(1, keepdims=True))


def sails(near, names, rim):
    """Both ears for the far tiers, each one closed sheet from its outline: points, faces, shares. Scan and lobe simplified
    apart from each other left slabs and a loose corner."""
    out = []
    points, dense = near["points"], np.zeros((len(near["points"]), len(names)))
    np.add.at(dense, (np.arange(len(points))[:, None], near["indices"]), near["weights"])
    for joint, side in (("earL", -1), ("earR", 1)):
        own = np.flatnonzero((dense[:, names.index(joint)] > 0.45) & (points[:, 2] * side > 0.2))
        spot = points[own] * [1, 1, side]
        middle = (spot.min(0) + spot.max(0)) / 2
        # Seen square to the sheet: along it, up, and out of it.
        across = np.linalg.svd((spot - spot.mean(0))[:, [0, 2]], full_matrices=False)[2][0]
        across = np.array([across[0], 0, across[1]]) * (-1 if across[0] > 0 else 1)
        way = np.array([across[2], 0, -across[0]])
        way *= np.sign(way[2])
        u, v, w = (spot - middle) @ across, spot[:, 1] - middle[1], (spot - middle) @ way
        turn, far = np.arctan2(v, u), np.hypot(u, v)
        ring = []
        for k in range(rim):
            gap = np.abs((turn - 2 * np.pi * k / rim + np.pi) % (2 * np.pi) - np.pi) < np.pi / rim
            ring.append(own[gap][np.argmax(far[gap])])
        inner = far < 0.25
        core = middle + across * u[inner].mean() + [0, v[inner].mean(), 0]
        front, back = core + way * (np.percentile(w[inner], 75) + 0.02), core + way * (np.percentile(w[inner], 15) - 0.03)
        p = np.vstack([points[ring], front * [1, 1, side], back * [1, 1, side]])
        share = np.vstack([dense[ring], np.tile(np.eye(len(names))[names.index(joint)], (2, 1))])
        f = np.array([t for k in range(rim) for t in ((k, (k + 1) % rim, rim), ((k + 1) % rim, k, rim + 1))])
        a, b, c = (p[f[::2, i]] for i in range(3))
        if (np.cross(b - a, c - a) @ (way * [1, 1, side])).sum() < 0:
            f = f[:, ::-1]
        out.append((p, f, share))
    return out


def hang(shares, names):
    """An ear hangs from the skull and never from the shoulder it was fused to."""
    shares = shares.copy()
    ears = [names.index("earL"), names.index("earR")]
    ear = shares[:, ears].sum(1)
    firm = ease((ear - 0.25) / 0.15)
    held = [i for i, k in enumerate(names) if k not in ("earL", "earR", "head", "jaw", "trunk", "trunkTip")]
    loose = shares[:, held].sum(1) * firm
    shares[:, held] *= (1 - firm)[:, None]
    shares[:, names.index("head")] += loose
    more = np.maximum(0.7 * firm - ear, 0) * (ear > 0.2)
    room = shares[:, names.index("head")]
    more = np.minimum(more, room)
    shares[:, names.index("head")] -= more
    shares[:, ears] *= ((ear + more) / np.maximum(ear, 1e-6))[:, None]
    return shares


def chain(p, rows):
    """Distance to a bent, swelling tube. rows: x, y, z, radius."""
    best = np.full(len(p), 9.0)
    for a, b in zip(rows[:-1], rows[1:]):
        d = b[:3] - a[:3]
        t = np.clip((p - a[:3]) @ d / (d @ d), 0, 1)
        best = np.minimum(best, np.linalg.norm(p - a[:3] - t[:, None] * d, axis=1) - (a[3] + (b[3] - a[3]) * t))
    return best


LIP = np.array([[1.7, 2.05, 0.29, 0.05], [1.745, 1.97, 0.335, 0.115], [1.785, 1.885, 0.367, 0.138], [1.82, 1.79, 0.388, 0.146], [1.85, 1.7, 0.397, 0.146]])
PAD = np.array([[1.63, 2.05, 0.3, 0.06], [1.645, 1.93, 0.31, 0.11], [1.655, 1.8, 0.31, 0.115], [1.665, 1.69, 0.3, 0.07]])
RIDGE = np.array([[1.84, 1.93, 0.4, 0.07], [1.9, 1.885, 0.29, 0.1], [1.95, 1.875, 0.17, 0.08]])


def muzzle(side, budget=150):
    """Lip, corner of the mouth and the root of the trunk around one tusk as one soft form."""
    cell, low = 0.018, np.array([1.42, 1.5, 0.02])
    axes = [np.arange(a, b, cell) for a, b in zip(low, (2.1, 2.2, 0.62))]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    p = grid.reshape(-1, 3)
    out = torso.melt(torso.melt(chain(p, LIP), chain(p, PAD), 0.12), chain(p, RIDGE), 0.12)
    # The lip ends in a soft rim, lower at the back than in front.
    end = (p - [1.83, 1.775, 0.39]) @ np.array([0.42, -0.9, 0.1])
    out = -torso.melt(-out, -end, 0.07)
    value = out.reshape(grid.shape[:3])
    v, f, _, _ = marching_cubes(value, 0, spacing=(cell,) * 3)
    v, f = fast_simplification.simplify((v + low).astype(np.float32), f.astype(np.uint32), target_count=budget, agg=6)
    v, f = v.astype(float), f.astype(int)
    slope = np.stack(np.gradient(value, cell), -1)
    n = np.stack([map_coordinates(slope[..., k], ((v - low) / cell).T, order=1, mode="nearest") for k in range(3)], 1)
    a, b, c = (v[f[:, k]] for k in range(3))
    if (np.cross(b - a, c - a) * n[f].mean(1)).sum() < 0:
        f = f[:, ::-1]
    return v * [1, 1, side], f if side > 0 else f[:, ::-1]


HORNS = ((np.array([1.91, 1.95, 0.445]), 0.17, 0.046), (np.array([2.05, 2.075, 0.22]), 0.18, 0.042))


def horn_line(base, long, t):
    """A small horn's middle line: it bends out of the skin, its root well inside it."""
    way, curl, skin = np.array([-0.28, 0.1, 0.95]), np.array([-0.35, 0.3, 0.0]), np.array([0.6, 0.0, 0.77])
    return base + way * (t * 1.15 - 0.15) * long - (skin * 0.12 + [0, 0.07, 0]) * (1 - t) ** 2 + curl * t * t * 0.1


def grown(p):
    """How far along its horn each point lies, 0 at the root."""
    steps = np.linspace(0, 1, 40)
    spots = np.concatenate([[horn_line(base, long, t) for t in steps] for base, long, _ in HORNS])
    return np.tile(steps, len(HORNS))[cKDTree(spots).query(p)[1]]


def horns(side):
    """Two small blunt horns on the cheek above the tusk, each in a collar of skin."""
    out = []
    for base, long, thick in HORNS:
        rows = [[*horn_line(base, long, t), r * thick] for t, r in ((0, 0.8), (0.3, 1.3), (0.62, 0.95), (0.9, 0.68), (1, 0))]
        p, f = tube(rows, 7)
        out.append((p * [1, 1, side], f if side > 0 else f[:, ::-1]))
    return out
