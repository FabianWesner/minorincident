"""The infected elephant's fitted scan with a friendly face (x forward, y up, z to its right).

Uses ../skin.inf.elephant/shape.py. New here: the jaw is lifted to a smile with a tongue in it, thick blunt tusks, soft
lids without the heavy brow, an open trunk tip with two nostrils, combed hair on the crown, and four upright legs.
"""

import numpy as np
import gaze  # noqa: F401  sizes the eyes
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree
from shape import (
    BALL, BODY, EYE, GAZE, GUM, HAIR, IVORY, JAW, LID, TUSK, along, ease, hang_trunk, hinge, normals, rounded, smooth, surface, thin, tube,
)

NOSE, TONGUE, PALATE, NAIL = 7, 8, 9, 10
# Thick and blunt; they grow out of the lip.
TUSKS = np.array([
    [1.74, 1.99, 0.35, 0.07], [1.79, 1.88, 0.375, 0.118], [1.86, 1.71, 0.405, 0.132], [1.985, 1.56, 0.41, 0.127],
    [2.19, 1.5, 0.385, 0.108], [2.38, 1.525, 0.34, 0.092], [2.52, 1.61, 0.29, 0.074], [2.58, 1.69, 0.262, 0.046], [2.594, 1.715, 0.256, 0.0],
])
JAW_JOINT, LIFT = np.array([1.5, 1.95]), 0.42
# Middle of the trunk's open end and the way it faces.
TIP, FACING = np.array([2.34, 3.11, 0.0]), np.array([0.96, 0.28, 0.0])


# Feet: where each stands (x forward, z out), half its length and width at the sole, and the angles of its five nails.
STAND = {True: (0.9, 0.58), False: (-0.83, 0.58)}
SOLE = (0.41, 0.385)
NAILS = np.radians([-100, -50, 0, 50, 100])
# Middle line and half axes of each leg from the sole into the body (x, y, z, along, across), and where the scan ends on it.
PILLARS = {
    True: (np.array([
        [0.9, 0, 0.58, 0, 0], [0.9, 0.004, 0.58, 0.37, 0.35], [0.9, 0.06, 0.58, 0.41, 0.385], [0.9, 0.17, 0.58, 0.405, 0.38], [0.895, 0.29, 0.58, 0.36, 0.342],
        [0.88, 0.42, 0.58, 0.33, 0.318], [0.88, 0.64, 0.575, 0.335, 0.322], [0.88, 0.88, 0.57, 0.35, 0.333], [0.87, 1.12, 0.56, 0.37, 0.34],
        [0.85, 1.36, 0.54, 0.385, 0.33], [0.82, 1.6, 0.5, 0.37, 0.29], [0.78, 1.8, 0.44, 0.27, 0.2], [0.76, 1.92, 0.4, 0, 0]]), 1.22),
    False: (np.array([
        [-0.83, 0, 0.58, 0, 0], [-0.83, 0.004, 0.58, 0.37, 0.35], [-0.83, 0.06, 0.58, 0.41, 0.385], [-0.83, 0.17, 0.58, 0.405, 0.38], [-0.835, 0.29, 0.58, 0.36, 0.342],
        [-0.85, 0.42, 0.585, 0.33, 0.318], [-0.86, 0.64, 0.59, 0.338, 0.32], [-0.87, 0.88, 0.6, 0.355, 0.325], [-0.88, 1.0, 0.59, 0.31, 0.28], [-0.88, 1.3, 0.56, 0.24, 0.2], [-0.88, 1.42, 0.55, 0, 0]]), 0.76),
}


def nail(points, front, side):
    """Place on the nearest nail of one foot: across (-1..1 at its edges) and up from the sole (metres)."""
    cx, cz = STAND[front]
    around = np.arctan2((points[:, 2] * side - cz) / SOLE[1], (points[:, 0] - cx) / SOLE[0])
    off = np.abs(around[:, None] - NAILS)
    return off.min(1) / np.radians(21.5), points[:, 1]


def stand(points, legs):
    """The scan strides on bent legs. Sets all four upright under the body as round columns with an even ring of toes.

    legs: how far each of FL, FR, BL, BR carries a point."""
    points = points.copy()
    x, y, z = points.T
    # The tail hangs right behind them, and some of it leans on their joints.
    tail = (x < -1.2) & (np.abs(z) < 0.32) & (y > 0.4)
    legs = np.where(tail[:, None], 0, legs)
    for column, (front, side) in enumerate(((True, -1), (True, 1), (False, -1), (False, 1))):
        hold = legs[:, column]
        own = hold > 0.6
        low = points[own]
        points[:, 1] -= low[:, 1].min() * hold * np.clip((0.95 - points[:, 1]) / 0.6, 0, 1)
        cx, cz = STAND[front]
        level = np.arange(0.06, 1.2, 0.08)
        rows = []
        for y in level:
            ring = low[np.abs(low[:, 1] - y) < 0.09]
            a, b = np.percentile(ring[:, [0, 2]], [3, 97], axis=0)
            half = np.minimum((b - a) / 2, 0.4)
            # Higher up the ring runs into the belly: count from the free side of the leg.
            rows.append([b[0] - half[0] if front else a[0] + half[0], (b[1] - half[1]) if side > 0 else a[1] + half[1], *half])
        rows = gaussian_filter1d(np.array(rows), 1.0, axis=0, mode="nearest")
        x, z, wide, deep = (np.interp(points[:, 1], level, k) for k in rows.T)
        # Column: a thick shank flaring to the toes.
        flare = np.interp(points[:, 1], [0, 0.12, 0.3, 0.45, 0.7, 0.95], [1, 1.0, 0.95, 0.86, 0.87, 0.95])
        fade = hold * ease((1.5 - points[:, 1]) / 0.6)
        slim = hold * ease((1.15 - points[:, 1]) / 0.4)
        sx = 1 + (np.clip(SOLE[0] * flare / wide, 0.7, 1.4) - 1) * slim
        sz = 1 + (np.clip(SOLE[1] * flare / deep, 0.7, 1.4) - 1) * slim
        lean = 0.05 * ease((points[:, 1] - 0.15) / 0.4)
        points[:, 0] += (cx - lean - x) * fade + (points[:, 0] - x) * (sx - 1)
        points[:, 2] += (cz * side - z) * fade + (points[:, 2] - z) * (sz - 1)
        # The scan's own toes make way for a smooth rim with a dome under every nail.
        u, v = (points[:, 0] - cx) / SOLE[0], (points[:, 2] * side - cz) / SOLE[1]
        turn, far = np.arctan2(v, u), np.hypot(u, v)
        bins = np.linspace(-np.pi, np.pi, 25)
        rim = own & (points[:, 1] < 0.3) & (points[:, 1] > 0.03)
        reach = np.array([far[rim & (np.abs((turn - t + np.pi) % (2 * np.pi) - np.pi) < 0.2)].max(initial=0.8) for t in bins[:-1]])
        reach = np.interp(turn, bins, np.append(reach, reach[0]))
        across, up = nail(points, front, side)
        dome = 0.115 * np.clip(1 - across**2, 0, 1) * np.clip(1 - (up / 0.27) ** 4, 0, 1)
        share = own * ease((0.46 - points[:, 1]) / 0.2) * 0.85
        k = 1 + ((1 + dome) / reach - 1) * share
        points[:, 0] = np.where(share > 0, cx + (points[:, 0] - cx) * k, points[:, 0])
        points[:, 2] = np.where(share > 0, (cz + (points[:, 2] * side - cz) * k) * side, points[:, 2])
    return points


def girth(front, y):
    """Middle and half axes of a leg at height y."""
    rows = PILLARS[front][0][1 : -1 if front else -3]
    return (np.interp(y, rows[:, 1], rows[:, k]) for k in (0, 2, 3, 4))


def carry(y, names, front, side):
    """How the joints share a leg at height y: wide, soft bends."""
    s = "LR"[side > 0]
    out = np.zeros((len(y), len(names)))
    paw, upper = 1 - ease((y - 0.1) / 0.45), ease((y - 0.5) / 0.8)
    trunk = 0.75 * ease((y - 1.2) / 0.6)
    out[:, names.index(("pawF" if front else "pawB") + s)] = paw
    out[:, names.index(("foreArm" if front else "shin") + s)] = np.maximum(1 - paw - upper, 0)
    out[:, names.index(("legF" if front else "legB") + s)] = upper * (1 - trunk)
    out[:, names.index("body")] = upper * trunk
    return out / out.sum(1, keepdims=True)


def dock(points, faces, dense, names, skull):
    """The scan's torn legs end where the pillars of `columns` take over: which faces go, with the rim tucked under the new skin."""
    points, dense, gone = points.copy(), dense.copy(), np.zeros(len(faces), bool)
    for front in (True, False):
        end = PILLARS[front][1]
        for side in (-1, 1):
            x, y, z = points[:, 0], points[:, 1], points[:, 2] * side
            cx, cz, long, wide = girth(front, y)
            u, v = (x - cx) / long, (z - cz) / wide
            far = np.hypot(u, v)
            tail = dense[:, names.index("tail")] > 0.4
            near = (skull < 0.3) & (z > 0.05) & ~tail & (y < end + 0.5)
            own = near & (y < end) & (far < np.where(y < 0.75, 2.1, 1.12))
            cut = own[faces].all(1)
            gone |= cut
            rim = np.zeros(len(points), bool)
            rim[faces[~cut & own[faces].any(1)]] = True
            hold = np.where(rim & near, 1.0, near * ease((end + 0.42 - y) / 0.4) * ease((1.22 - far) / 0.12 if front else (1.45 - far) / 0.3))
            # The shoulder lies on the scan; the thigh closes over its leg.
            goal = 0.93 if front else np.interp(y, [end, end + 0.12], [0.93, 1.02])
            k = 1 + (goal / np.maximum(far, 0.05) - 1) * hold * ((far > goal) | (far > 0.75) & (not front))
            points[near, 0] = (cx + (x - cx) * k)[near]
            points[near, 2] = ((cz + (z - cz) * k) * side)[near]
            dense += (carry(y, names, front, side) - dense) * hold[:, None]
    return points, dense, gone


def columns(names):
    """Four clean legs with a raised horn nail over each toe: skin, nails, and the joints that carry them."""
    skin, horn = [], []
    for front in (True, False):
        for side in (-1, 1):
            p, f = tube(PILLARS[front][0], 14)
            flip = lambda f: f if side > 0 else f[:, ::-1]
            skin.append((p * [1, 1, side], flip(f), carry(p[:, 1], names, front, side)))
            for turn in NAILS:
                out = []
                for share, count in ((1.0, 10), (0.7, 10), (0.0, 1)):
                    for k in range(count):
                        q = 2 * np.pi * (k + 0.5) / 10
                        a, b = (np.sign(t) * abs(t) ** 0.9 * share for t in (np.cos(q), np.sin(q)))
                        y = max(0.122 + 0.124 * b, 0.002)
                        cx, cz, long, wide = girth(front, y)
                        r = 0.975 + 0.15 * np.sqrt(1 - share**2) - 0.03 * max(b, 0)
                        t = turn + a * np.radians(21.5)
                        out.append([cx + np.cos(t) * long * r, y, cz + np.sin(t) * wide * r])
                tri = [t for k in range(10) for t in ((k, k + 10, (k + 1) % 10), ((k + 1) % 10, k + 10, (k + 1) % 10 + 10), (k + 10, 20, (k + 1) % 10 + 10))]
                p, f = np.array(out), np.array(tri)
                a, b, c = (p[f[:, i]] for i in range(3))
                if (np.cross(b - a, c - a) @ [np.cos(turn), 0.2, np.sin(turn)]).sum() < 0:
                    f = f[:, ::-1]
                horn.append((p * [1, 1, side], flip(f), carry(p[:, 1] * 0 + 0.05, names, front, side)))
    return skin, horn


def chest(points, dense, names):
    """The deep breast between the forelegs, up to the throat."""
    rows = [[1.6, 1.9, 0, 0, 0], [1.5, 1.8, 0, 0.17, 0.27], [1.31, 1.6, 0, 0.27, 0.38], [1.1, 1.38, 0, 0.29, 0.42], [0.86, 1.2, 0, 0.22, 0.36], [0.6, 1.12, 0, 0, 0]]
    p, f = tube(rows, 12)
    up = ease((p[:, 1] - 1.35) / 0.4)
    share = np.zeros((len(p), len(names)))
    share[:, names.index("body")], share[:, names.index("neck")] = 1 - up, up
    return p, f, share


def pillars(points, skull, top):
    """Makes each foreleg one straight pillar from the shoulder to the toes. The scan's shoulder falls back over an elbow that
    juts forward and out, and ends behind in a torn shelf.

    skull: how far head and ears carry a point; top: where the pillar ends in the shoulder."""
    points = points.copy()
    level, turns = np.arange(0.3, 1.86, 0.06), np.linspace(-np.pi, np.pi, 37)
    ax, az = 0.86, 0.55
    for side in (-1, 1):
        x, y, z = points[:, 0] - ax, points[:, 1], points[:, 2] * side - az
        turn, far = np.arctan2(z, x), np.hypot(x, z)
        near = (skull < 0.3) & (points[:, 2] * side > 0.08) & (np.abs(x) < 0.78) & (y < 1.95)
        reach = np.zeros((len(level), len(turns) - 1))
        for i, h in enumerate(level):
            row = near & (np.abs(y - h) < 0.07)
            for k, t in enumerate(turns[:-1]):
                ring = far[row & (np.abs((turn - t + np.pi) % (2 * np.pi) - np.pi) < 0.16)]
                reach[i, k] = np.percentile(ring, 92) if len(ring) else np.nan
        # Gaps under the ear take the reach of the ring below them.
        for i in range(1, len(level)):
            reach[i] = np.where(np.isnan(reach[i]), reach[i - 1], reach[i])
        reach = gaussian_filter1d(gaussian_filter1d(np.nan_to_num(reach, nan=0.35), 0.8, axis=0, mode="nearest"), 1.0, axis=1, mode="wrap")
        reach = np.column_stack([reach, reach[:, 0]])
        now = map_coordinates(reach, [(y - level[0]) / 0.06, (turn + np.pi) / (turns[1] - turns[0])], order=1, mode="nearest")
        # The shoulder grows out of the pillar without a step; behind it lies the flank.
        long = np.interp(y, [0.3, 0.6, 1.0, 1.35, 1.7], [0.35, 0.345, 0.345, 0.37, 0.42])
        wide = np.interp(y, [0.3, 0.6, 1.0, 1.35, 1.7], [0.34, 0.335, 0.335, 0.33, 0.27])
        c, s = np.cos(turn), np.sin(turn)
        goal = 1 / np.sqrt((c / long) ** 2 + (s / wide) ** 2)
        flank = np.where((c < 0) & (s > 0.05), 0.115 / np.maximum(s, 0.05), 0)
        goal = np.maximum(goal, np.minimum(flank, now))
        # Inside, the leg runs into the belly higher up.
        open_side = ease((s + 0.55 + 0.6 * np.clip(c, 0, 1)) / 0.5)
        share = near * ease((y - 0.34) / 0.16) * ease((top - y) / 0.3) * (1 - ease((skull - 0.05) / 0.25))
        share *= 1 - (1 - open_side) * ease((y - 0.6) / 0.75)
        share *= ease((0.68 - np.abs(x)) / 0.12)
        k = 1 + (goal / np.maximum(now, 0.05) - 1) * share * 0.92
        points[:, 0] = ax + x * k
        out = az + z * k
        # What is left of the shelf lies down on the flank.
        x = points[:, 0] - ax
        roof = np.maximum(0.668, az + wide * np.sqrt(np.clip(1 - (x / long) ** 2, 0, 1)))
        flat = near * (1 - ease((skull - 0.05) / 0.25)) * ease((y - 1.1) / 0.2) * ease((1.9 - y) / 0.15) * ease((0.02 - x) / 0.2) * ease((x + 0.76) / 0.12)
        points[:, 2] = (out - np.maximum(out - roof, 0) * 0.93 * flat) * side
    return points


def membrane(points, faces, share, rounds):
    """Pulls folds and shards flat between the skin around them, as far as `share` says."""
    points = points.copy()
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    count = np.maximum(np.bincount(edges[:, 0], minlength=len(points)), 1)[:, None]
    for _ in range(rounds):
        mean = np.zeros_like(points)
        np.add.at(mean, edges[:, 0], points[edges[:, 1]])
        points += (mean / count - points) * share[:, None]
    return points


def fan(points, ear):
    """Rounds the outline of each ear: a broad fan without the pinched corner and the torn hem."""
    points = points.copy()
    for side in (-1, 1):
        own = (ear > 0.5) & (points[:, 2] * side > 0)
        root = np.array([1.05, 2.35, 0.5 * side])
        off = points[own] - root
        # Along the ear away from the head, and up.
        out = off[np.hypot(off[:, 0], off[:, 2]) > 0.35][:, [0, 2]].mean(0)
        out /= np.linalg.norm(out)
        u, v = off[:, [0, 2]] @ out, off[:, 1]
        turn, far = np.arctan2(v, u), np.hypot(u, v)
        bins = np.linspace(-1.7, 1.7, 46)
        edge = np.array([far[np.abs(turn - t) < 0.06].max(initial=0) for t in bins])
        edge = np.where(edge < 0.2, np.interp(bins, bins[edge >= 0.2], edge[edge >= 0.2]), edge)
        even = gaussian_filter1d(edge, 4.0, mode="nearest")
        k = np.interp(turn, bins, even / edge)
        inner = np.clip(far / np.interp(turn, bins, edge), 0, 1) ** 3 * (np.abs(turn) < 1.7)
        k = 1 + (k - 1) * inner * ease((ear[own] - 0.5) / 0.4)
        points[own] = root + off * k[:, None]
    return points


def shut(points, share, angle=LIFT):
    """Turns points up around the jaw joint."""
    points = points.copy()
    a = angle * share
    x, y = points[:, 0] - JAW_JOINT[0], points[:, 1] - JAW_JOINT[1]
    points[:, 0] = JAW_JOINT[0] + x * np.cos(a) - y * np.sin(a)
    points[:, 1] = JAW_JOINT[1] + x * np.sin(a) + y * np.cos(a)
    return points


def spread(points, share):
    """The healthy ears are larger: `share` of the ear joint opens each one out, down and back from its root."""
    root = np.array([1.05, 2.45, 0.5])
    side = np.sign(points[:, 2:]) * [0, 0, 1] + [1, 1, 0]
    off = points * side - root
    grow = off * [0.3, 0.26, 0.26] * [1, 1, 1]
    grow[:, 0] = np.minimum(grow[:, 0], 0)
    grow[:, 1] = np.minimum(grow[:, 1], 0)
    grow[:, 2] = np.maximum(grow[:, 2], 0)
    return points + grow * side * ease(share)[:, None]


def socket(points, faces, side):
    """Skin gathered around one eye: thin lids, a soft fold above, laughing bags below."""
    mirror = np.array([1, 1, side])
    gaze, eye = GAZE * mirror, EYE * mirror
    front = np.cross([0, 1.0, 0], gaze)
    front /= np.linalg.norm(front)
    if front[0] < 0:
        front = -front
    up = np.cross(gaze, front)
    up *= np.sign(up[1])
    n, out, tri = 12, [], []
    for ring in range(4):
        for k in range(n):
            q = 2 * np.pi * k / n
            c, s = np.cos(q), np.sin(q)
            fold = np.clip(s, 0, 1)
            if ring == 0:
                a, b = 0.091 * c, s * (0.029 if s > 0 else 0.045)
                height = np.sqrt(max(BALL**2 - a * a - b * b, 0)) + 0.007
                at = eye + front * a + up * b + gaze * height
            else:
                reach, rise = ((0.111, 0.014 + 0.028 * fold), (0.152, 0.008 + 0.018 * fold), (0.22, -0.012))[ring - 1]
                at = eye + front * c * reach * 1.1 + up * s * reach
                t = surface(points, faces, at + gaze * 0.4, -gaze)
                floor = 0.4 - t if t is not None and t < 0.6 else 0.0
                if ring == 1:
                    floor = max(floor, np.sqrt(max(BALL**2 - reach**2, 0)) - 0.004, 0.022)
                at = at + gaze * (floor + rise)
            out.append(at)
    for r in range(3):
        for k in range(n):
            a, b = r * n + k, r * n + (k + 1) % n
            tri += [(a, a + n, b), (b, a + n, b + n)]
    out, tri = np.array(out), np.array(tri)
    a, b, c = (out[tri[:, i]] for i in range(3))
    if (np.cross(b - a, c - a) @ gaze).sum() < 0:
        tri = tri[:, ::-1]
    return out, tri


def nose(sides=16):
    """A thick soft rim on the end of the trunk around the sunken nostrils."""
    way = FACING / np.linalg.norm(FACING)
    rows = [(-0.19, 0.11), (-0.085, 0.142), (-0.01, 0.17), (0.045, 0.163), (0.068, 0.128), (0.03, 0.082), (0.012, 0)]
    return tube([[*(TIP + way * a), r] for a, r in rows], sides)


def hairs(points, faces, rng):
    """Combed locks over the crown and the tail's tuft: bent blades of three faces. Returns the tint of each face too."""
    n = normals(points, faces)
    a, b, c = (points[faces[:, i]] for i in range(3))
    middle, area = (a + b + c) / 3, np.linalg.norm(np.cross(b - a, c - a), axis=1)
    way = n[faces].mean(1)
    x, y, z = middle.T
    side = np.abs(z)
    crown = (way[:, 1] > 0.5) & (side < 0.22) & (y > 2.55) & (x > 1.0) & (x < 1.6)
    tuft = (x < -1.38) & (y < 0.95) & (side < 0.25)
    out, row = [], 0
    for where, count, long, broad, dark in ((crown, 122, (0.24, 0.5), 0.0058, 0), (tuft, 24, (0.16, 0.27), 0.017, 1)):
        pick = rng.choice(len(faces), count, p=where * area / (where * area).sum())
        s, t = rng.random((2, count, 1))
        s, t = np.where(s + t > 1, 1 - s, s), np.where(s + t > 1, 1 - t, t)
        root = a[pick] * (1 - s - t) + b[pick] * s + c[pick] * t
        up = way[pick] / np.linalg.norm(way[pick], axis=1, keepdims=True)
        if dark:
            comb = np.array([0, -1.0, 0]) + rng.normal(0, 0.14, (count, 3))
            lift = 0.3
        else:
            # Swept back from the forehead, a little to each side.
            comb = np.array([-1.0, 0, 0]) + rng.normal(0, 0.11, (count, 3)) + np.sign(root[:, 2:]) * [0, 0, 0.25]
            lift = rng.uniform(0.12, 0.42, (count, 1))
        comb -= up * (comb * up).sum(1, keepdims=True)
        comb /= np.linalg.norm(comb, axis=1, keepdims=True)
        length = rng.uniform(*long, (count, 1))
        wide = np.cross(comb, up + rng.normal(0, 0.35, (count, 3)))
        wide *= broad / np.linalg.norm(wide, axis=1, keepdims=True)
        root = root - up * 0.008
        bend = root + (comb * 0.5 + up * 0.42 * lift) * length
        tip = root + (comb + up * 0.12 * lift) * length
        out.append((np.stack([root - wide, root + wide, bend - wide * 0.8, bend + wide * 0.8, tip], 1).reshape(-1, 3), faces[pick, 0], up, np.full(count, dark)))
    points, joint, shade, tint = (np.concatenate(k) for k in zip(*out))
    first = np.arange(len(joint))[:, None, None] * 5
    faces = (first + [[0, 1, 2], [2, 1, 3], [2, 3, 4]]).reshape(-1, 3)
    return points, faces, np.repeat(joint, 5), np.repeat(shade, 5, axis=0), np.repeat(tint, 3)


def worth(at):
    """The outlines of the ears keep their edges longer."""
    ear = (np.abs(at[:, 2]) > 0.62) & (at[:, 0] < 1.25) & (at[:, 1] > 1.45)
    return np.where(ear, 1.9, 1.0)


def build(points, faces, uv, indices, weights, names, lod, budget):
    """The finished surface with the kind of every face, its shading normals and the tint of the hair blades."""
    if lod == 0:
        points = rounded(points, faces)
        # The scanned tusks end in torn stumps and the scanned teeth are loose shards.
        m = points[faces].mean(1)
        off, s = along(m * [1, 1, 0] + np.abs(m) * [0, 0, 1], TUSK[:, :3])
        gone = (off < 0.17) & (s > 0.31) & (np.abs(m[:, 2]) > 0.26)
        gone |= (np.abs(m[:, 2]) < 0.26) & (m[:, 0] > 1.84) & (m[:, 1] > 1.48) & (m[:, 1] < 1.71)
        gone |= (np.abs(m[:, 2]) > 0.24) & (np.abs(m[:, 2]) < 0.54) & (m[:, 0] > 1.7) & (m[:, 0] < 2.05) & (m[:, 1] > 1.42) & (m[:, 1] < 1.77)
        gone |= (off < 0.135) & (m[:, 1] < 1.85) & (m[:, 0] > 1.7)
        # The donor's closed trunk tip would poke through the open one.
        way = FACING / np.linalg.norm(FACING)
        ahead = (points[faces] - TIP) @ way
        gone |= (ahead.max(1) > -0.03) & (np.linalg.norm(np.cross(m - TIP, way), axis=1) < 0.17) & (m[:, 1] > 2.88)
        faces, uv = faces[~gone], uv[~gone]
        indices, weights = hang_trunk(points, indices, weights, names)
        dense = np.zeros((len(points), len(names)))
        np.put_along_axis(dense, indices, weights, 1)
        dense[:, names.index("head")] += dense[:, names.index("jaw")]
        dense[:, names.index("jaw")] = 0
        share = hinge(points)[:, None]
        dense *= 1 - share
        dense[:, [names.index("jaw")]] += share
        indices = np.argsort(-dense, axis=1)[:, :3]
        weights = np.take_along_axis(dense, indices, 1)
        weights /= weights.sum(1, keepdims=True)
        points = shut(points, share[:, 0])
        # The flank under the ear is no part of the ear, or `spread` pulls it out into a shelf and every flap drags it along.
        x, y, z = points[:, 0], points[:, 1], np.abs(points[:, 2])
        under = ease((0.76 - 0.1 * ease((y - 1.75) / 0.25) - z) / 0.06) * ease((0.95 - x) / 0.25) * ease((2.45 + 0.25 * ease((0.45 - x) / 0.3) - y) / 0.2)
        lobes = dense[:, [names.index("earL"), names.index("earR")]]
        free = lobes * (1 - under)[:, None]
        # Where the scan fused the back of the ear to the shoulder, the skin between them gives way evenly.
        fused = ease((x - 0.3) / 0.15) * ease((1.05 - x) / 0.15) * ease((2.65 - y) / 0.15) * ease((y - 1.3) / 0.1)
        free = membrane(free, faces, 0.7 * fused, 14)
        dense[:, names.index("body")] += (lobes - free).sum(1)
        dense[:, [names.index("earL"), names.index("earR")]] = free
        dense = np.maximum(dense, 0)
        # The barrel between the legs is the body's: hung on the legs, the belly stretched whenever they parted.
        barrel = ease((0.6 - np.abs(x - 0.04)) / 0.42) * ease((y - 0.7) / 0.15)
        limbs = [names.index(k) for k in names if k[:3] in ("arm", "leg", "for", "shi")]
        moved = dense[:, limbs] * barrel[:, None]
        dense[:, limbs] -= moved
        dense[:, names.index("body")] += moved.sum(1)
        seams = ease((1.0 - np.abs(x - 0.04)) / 0.2) * ease((y - 0.75) / 0.15) * ease((2.5 - y) / 0.2) * (np.abs(x - 0.04) < 1)
        dense = membrane(dense, faces, 0.7 * seams, 16)
        # Softer ankles for the folded legs of a kneeling body.
        dense = membrane(dense, faces, 0.6 * ease((y - 0.14) / 0.1) * ease((0.8 - y) / 0.15) * (x > 0.2), 8)
        indices = np.argsort(-dense, axis=1)[:, :3]
        weights = np.take_along_axis(dense, indices, 1)
        weights /= weights.sum(1, keepdims=True)
        ear = dense[:, names.index("earL")] + dense[:, names.index("earR")]
        # The scan's flat brow slopes away; a healthy one is domed.
        x, y, z = points.T
        dome = np.exp(-(((x - 1.46) / 0.34) ** 2) - ((z / 0.33) ** 2)) * ease((y - 2.38) / 0.35) * (1 - ear)
        points = points + dome[:, None] * [0.12, 0.2, 0]
        # Front and back of an ear open out together.
        near = cKDTree(points).query(points, k=14)[1]
        points = fan(spread(points, ear[near].mean(1)), ear[near].mean(1))
        leg = lambda joints: dense[:, [names.index(k) for k in joints if k in names]].sum(1)
        points = stand(points, np.column_stack([leg([f"{k}{s}" for k in chain]) for chain in
            (("arm", "legF", "foreArm", "hand", "pawF"), ("leg", "legB", "shin", "foot", "pawB")) for s in "LR"]))
        for top in (1.86, 1.45):
            points = pillars(points, leg(("head", "neck", "earL", "earR", "jaw", "trunk", "trunkTip")), top)
        # Soft armpits, and no shards along the back of the shoulder.
        y, z = points[:, 1], np.abs(points[:, 2])
        arm = ease((points[:, 0] - 0.05) / 0.2) * ease((1.35 - points[:, 0]) / 0.15) * ease((y - 0.5) / 0.25) * ease((1.75 - y) / 0.2)
        points = smooth(points, faces, 8, 0.8 * arm * ease((0.62 - z) / 0.2))
        # The flank behind the shoulder, and the hem of the ear where the scan fused it to the shoulder.
        x, y, z = points[:, 0], points[:, 1], np.abs(points[:, 2])
        flank = ease((x - 0.02) / 0.12) * ease((0.62 - x) / 0.12) * ease((y - 1.12) / 0.15) * ease((1.85 - y) / 0.15) * ease((0.82 - z) / 0.05) * (z > 0.45)
        flank = flank * (1 - ease((leg(("earL", "earR")) - 0.2) / 0.3))
        hem = ease((0.32 - np.hypot(x - 1.0, y - 1.5)) / 0.12) * ease((z - 0.58) / 0.1)
        points = membrane(points, faces, 0.9 * flank, 60)
        # Its front corner ends round, not in a spike.
        hem = np.maximum(hem, ease((0.27 - np.hypot(x - 1.15, y - 1.42)) / 0.14) * ease((z - 0.33) / 0.1))
        points = membrane(points, faces, 0.8 * hem, 30)
        # Fins on the back and the inside of the upper leg.
        pit = np.maximum(ease((0.64 - x) / 0.1), ease((0.36 - z) / 0.1)) * ease((x - 0.1) / 0.15) * ease((1.3 - x) / 0.1) * ease((y - 0.4) / 0.15) * ease((1.4 - y) / 0.15)
        points = membrane(points, faces, 0.7 * pit, 18)
        # Clean columns replace the scan's legs, and a deep breast fills the hollow under the chin.
        points, dense, gone = dock(points, faces, dense, names, leg(("head", "neck", "earL", "earR", "jaw", "trunk", "trunkTip")))
        faces, uv = faces[~gone], uv[~gone]
        skin, horn = columns(names)
        grown_skin = [*skin, chest(points, dense, names)]
        parts = [(BODY, *k) for k in grown_skin] + [(NAIL, *k) for k in horn]
        indices = np.argsort(-dense, axis=1)[:, :3]
        weights = np.take_along_axis(dense, indices, 1)
        weights /= weights.sum(1, keepdims=True)
    extra = []
    if lod == 0:
        extra += [(p, f, share, kind) for kind, p, f, share in parts]
    for side in (-1, 1):
        rows = TUSKS.copy()
        rows[:, 2] *= side
        if lod:
            rows = rows[[1, 2, 4, 6, 8]] if lod == 1 else rows[[1, 4, 8]]
            rows[:, 3] *= (1, 1.15, 1.3)[lod]
        extra.append((*tube(rows, (12, 4, 3)[lod]), "head", IVORY))
        if lod == 0:
            # The lip rolls over the root of the tusk, lower at the back than in front.
            rows = np.array([[1.68, 2.07, 0.28, 0.05], [1.735, 1.97, 0.33, 0.115], [1.785, 1.875, 0.37, 0.148], [1.815, 1.805, 0.388, 0.15], [1.835, 1.762, 0.397, 0.134]])
            p, f = tube(rows, 16)
            slope = np.clip((p[:, 1] - 2.05) / -0.2, 0, 1)
            p[:, 1] -= slope * ((1.8 - p[:, 0]) * 0.35 + 0.012 * np.sin(p[:, 0] * 47 + p[:, 2] * 31))
            extra.append((p * [1, 1, side], f if side > 0 else f[:, ::-1], "head", GUM))
            # Behind it a pad of cheek closes the tear the scan leaves at the corner of the mouth.
            pad = np.array([[1.63, 2.0, 0.31, 0, 0], [1.645, 1.93, 0.32, 0.1, 0.06], [1.655, 1.82, 0.32, 0.135, 0.07], [1.665, 1.72, 0.31, 0.1, 0.055], [1.67, 1.66, 0.31, 0, 0]])
            p, f = tube(pad, 7)
            extra.append((p * [1, 1, side], f if side > 0 else f[:, ::-1], "head", GUM))
            extra.append((*socket(points, faces, side), "head", LID))
    if lod == 0:
        rows = [[1.4, 1.78, 0, 0.2, 0.29], [1.56, 1.61, 0, 0.15, 0.285], [1.73, 1.47, 0, 0.11, 0.255], [1.88, 1.4, 0, 0.07, 0.19], [1.95, 1.39, 0, 0, 0]]
        p, f = tube(rows, 8)
        extra.append((shut(p, ease((p[:, 0] - 1.42) / 0.24)), f, "jaw", JAW))
        # The roof of the mouth, behind the gaps the donor's teeth left.
        roof = [[1.42, 1.9, 0, 0.08, 0.24], [1.62, 1.86, 0, 0.08, 0.29], [1.82, 1.83, 0, 0.075, 0.29], [1.98, 1.83, 0, 0.05, 0.22], [2.06, 1.84, 0, 0, 0]]
        extra.append((*tube(roof, 8), "head", PALATE))
        tongue = [[1.55, 1.72, 0, 0.05, 0.13], [1.68, 1.64, 0, 0.055, 0.15], [1.8, 1.565, 0, 0.05, 0.13], [1.89, 1.54, 0, 0.03, 0.08], [1.92, 1.54, 0, 0, 0]]
        p, f = tube(tongue, 7)
        extra.append((shut(p, np.ones(len(p))), f, "jaw", TONGUE))
        extra.append((*nose(), "trunkTip", NOSE))
    tint = np.zeros(0)
    grown = 438 if lod == 0 else 0
    if lod == 0:
        points, faces, uv = thin(points, faces, uv, budget - sum(len(e[1]) for e in extra) - grown, worth)
    kinds = np.zeros(len(faces), int)
    scanned = len(points)
    custom = None
    if grown:
        p, f, root, custom, tint = hairs(points, faces, np.random.default_rng(7))
        extra.append((p, f, root, HAIR))
    for p, f, joint, kind in extra:
        base = len(points)
        points, faces = np.concatenate([points, p]), np.concatenate([faces, f + base])
        uv = np.concatenate([uv, np.zeros((len(f), 3, 2))])
        kinds = np.append(kinds, np.full(len(f), kind))
        if isinstance(joint, str):
            row = np.tile([names.index(joint), names.index("head"), 0], (len(p), 1))
            hold = ease((p[:, 0] - 1.42) / 0.24) if kind == JAW else np.ones(len(p))
            share = np.column_stack([hold, 1 - hold, np.zeros(len(p))])
        elif np.ndim(joint) == 2:
            row = np.argsort(-joint, axis=1)[:, :3]
            share = np.take_along_axis(joint, row, 1)
            share /= share.sum(1, keepdims=True)
        else:
            row, share = indices[joint], weights[joint]
        indices, weights = np.concatenate([indices, row]), np.concatenate([weights, share])
    used, faces = np.unique(faces, return_inverse=True)
    faces = faces.reshape(-1, 3)
    shade = normals(points[used], faces)
    # The gathered skin lights as part of the hide it grows from.
    lid = np.unique(faces[kinds == LID])
    if len(lid):
        hide = np.unique(faces[kinds == BODY])
        spot = points[used]
        near = np.argmin(((spot[lid][:, None] - spot[hide][None]) ** 2).sum(2), axis=1)
        ring = np.tile(np.repeat([0.0, 0.0, 0.25, 1.0], 12), 2)[:, None]
        shade[lid] = shade[lid] * (1 - ring) + shade[hide[near]] * ring
    if lod == 0:
        spot = points[used]
        # Where the breast grows out of the scan it lights like the hide around it.
        first = scanned + sum(len(k[0]) for k in skin)
        fresh, old = np.flatnonzero((used >= first) & (used < first + len(grown_skin[-1][0]))), np.flatnonzero(used < scanned)
        away, near = cKDTree(spot[old]).query(spot[fresh])
        share = (0.75 * np.clip(1.5 - away / 0.1, 0, 1))[:, None]
        shade[fresh] = shade[fresh] * (1 - share) + shade[old[near]] * share
        # Around each joint of scan and leg both light as one round column.
        for front in (True, False):
            end = PILLARS[front][1]
            for side in (-1, 1):
                x, y, z = spot[:, 0], spot[:, 1], spot[:, 2] * side
                cx, cz, long, wide = girth(front, y)
                u, v = (x - cx) / long, (z - cz) / wide
                far = np.hypot(u, v)
                share = np.where(used < scanned, ease((1.08 - far) / 0.06), far < 1.3) * ease((end + 0.42 - y) / 0.4) * ease((y - end + 0.45) / 0.2) * (used < first)
                way = np.column_stack([u / long, np.zeros(len(u)), v / wide * side])
                way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
                shade += (way - shade) * share[:, None]
        shade /= np.maximum(np.linalg.norm(shade, axis=1, keepdims=True), 1e-9)
    # So does the lip around each tusk, all but its rim.
    lip = np.unique(faces[kinds == GUM])
    if len(lip):
        spot = points[used]
        away, near = cKDTree(spot[hide]).query(spot[lip])
        share = 0.8 * np.maximum(np.clip((spot[lip][:, 1] - 1.78) / 0.12, 0, 1), np.clip(1.6 - away / 0.07, 0, 1) * (spot[lip][:, 0] < 1.7))[:, None]
        shade[lip] = shade[lip] * (1 - share) + shade[hide[near]] * share
    # The open end of the trunk is one soft disc.
    disc = np.unique(faces[kinds == NOSE])
    if len(disc):
        way = FACING / np.linalg.norm(FACING)
        off = points[used][disc] - TIP
        level = 0.6 * np.clip((0.15 - np.linalg.norm(np.cross(off, way), axis=1)) / 0.05, 0, 1) * (off @ way > 0.02)
        shade[disc] += (way - shade[disc]) * level[:, None]
    if custom is not None:
        shade[-len(custom):] = custom
    print("elephant lod", lod, np.bincount(kinds).tolist(), len(faces))
    return points[used], faces, uv, indices[used], weights[used], kinds, shade, tint
