"""What the scan lacks: a round neck, shirt collar, knotted tie, chain, belt, ragged hems and a brow. Grown on the reduced
scan, each piece with its own chart in a strip under the atlas.

Points are (depth, height, lateral) in fractions of his height, triangles face outward.
"""

from pathlib import Path
import sys

import cv2
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).parent))
from paint import cover, raster, rough, skin_tone, smooth, suit, wave  # noqa: E402

# Share of the atlas height handed to the grown pieces.
STRIP = 0.23
# Grown pieces in order: first point, first face, joint they follow (None: like the scan beside them), painter, chart.
PIECES = []
# Number of grown faces.
GROWN = [0]


def surface(points, faces, across, up, out, region, cell=0.002):
    """Smoothed relief of the scan seen along `out`: a function giving its height over (up, across)."""
    (u0, u1), (v0, v1) = region
    w, h = int((u1 - u0) / cell), int((v1 - v0) / cell)
    screen = np.stack([(across - u0) / cell, (up - v0) / cell, out], 1)
    _, depth, _ = raster(screen[faces], w, h)
    gaps = depth < -1e8
    depth[gaps] = np.nan
    row = np.array([np.nanmedian(line) if np.isfinite(line).any() else np.nan for line in depth])
    row = np.interp(np.arange(h), np.flatnonzero(np.isfinite(row)), row[np.isfinite(row)])
    depth = np.where(gaps, row[:, None], depth).astype(np.float32)
    depth = cv2.GaussianBlur(cv2.medianBlur(depth, 5), (0, 0), 4)

    def at(v, u):
        x, y = np.clip((np.asarray(u) - u0) / cell, 0, w - 1), np.clip((np.asarray(v) - v0) / cell, 0, h - 1)
        return cv2.remap(depth, np.float32(np.atleast_2d(x)), np.float32(np.atleast_2d(y)), cv2.INTER_LINEAR).reshape(np.shape(x))

    return at


def grow(points, faces, uv, rgb, config):
    if len(faces) < 2000:
        return points, faces, uv, rgb
    PIECES.clear()
    whole = faces
    x, h, z = points.T
    wide, tall = np.abs(points[whole][:, :, 2]).max(1), points[whole][:, :, 1].max(1)
    chest = surface(points, whole[(wide < 0.16) & (tall < 0.645)], z, h, x, ((-0.16, 0.16), (0.24, 0.66)))
    # The same from behind and the sides, as a distance from the spine over the angle.
    angle, radius = np.arctan2(z, -(x - 0.01)), np.hypot(x - 0.01, z)
    trunk = (wide < 0.232) & (tall < 0.70) & (points[whole][:, :, 0].mean(1) < 0.09) & (np.ptp(angle[whole], axis=1) < 2)
    girth = surface(points, whole[trunk], angle, h, radius, ((-2.4, 2.4), (0.27, 0.70)), 0.006)

    new_points, new_faces, new_uv = [points], [faces], [uv]
    count = [len(points), len(faces)]

    def add(grid, painter, joint, size, flip=False, both=False, close=False):
        """A sheet of rows x columns, painted on a chart of `size` pixels."""
        grid = np.asarray(grid, float)
        rows, columns = grid.shape[:2]
        PIECES.append((count[0], count[1], joint, painter, size))
        at = np.arange(rows * columns).reshape(rows, columns)
        a, b, c, d = at[:-1, :-1], at[:-1, 1:], at[1:, 1:], at[1:, :-1]
        tri = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
        if flip:
            tri = tri[:, ::-1]
        v, u = np.mgrid[0 : 1 : rows * 1j, 0 : 1 : columns * 1j]
        chart = np.stack([u, v], -1).reshape(-1, 2)
        new_points.append(grid.reshape(-1, 3))
        new_faces.append(tri + count[0])
        new_uv.append(chart[tri])
        count[0] += rows * columns
        count[1] += len(tri)
        if both:
            add(grid, painter, joint, None, not flip)

    linspace = np.linspace
    # Neck: a round column out of the chest into the skull.
    turn = linspace(-np.pi, np.pi, 15)
    rings = [(0.018, 0.545, 0.05, 0.07), (0.034, 0.59, 0.054, 0.06), (0.05, 0.625, 0.057, 0.06), (0.06, 0.668, 0.06, 0.063), (0.058, 0.69, 0.02, 0.02)]
    add([[(o + deep * np.cos(a), y, wide * np.sin(a)) for a in turn] for o, y, deep, wide in rings], throat, None, (260, 130), flip=True)
    # Lining behind the open jacket and collar.
    rings = [(0.0, 0.55, 0.05, 0.10), (0.0, 0.59, 0.066, 0.115), (0.0, 0.625, 0.066, 0.105)]
    add([[(o + deep * np.cos(a), y, wide * np.sin(a)) for a in turn] for o, y, deep, wide in rings], shade, None, (32, 16), flip=True)

    # Inside of the collar behind the neck, seen once the head is gone.
    back = linspace(1.25, 2 * np.pi - 1.25, 9)
    add([[(o + deep * np.cos(a), y, wide * np.sin(a)) for a in back] for o, y, deep, wide in ((0.034, 0.60, 0.05, 0.055), (0.0, 0.655, 0.10, 0.125))], shade, None, (32, 16))

    # The head's own floor behind the jaw, so no angle looks up into the skull.
    turn = linspace(-np.pi, np.pi, 11)
    ring = lambda o, y, deep, wide: [(o + deep * np.cos(a), y, wide * np.sin(a)) for a in turn]
    add([ring(0.055, 0.63, 0.004, 0.004), ring(0.05, 0.648, 0.078, 0.082), ring(0.045, 0.69, 0.085, 0.092)], throat, "head", (120, 60), flip=True)

    # Shirt front, smooth over the scan's torn planes.
    across, down = linspace(-0.1, 0.1, 9), linspace(0.612, 0.372, 8)
    add([[(chest(y, k * w) + 0.004 - 0.012 * (abs(k) > 0.95), y, k * w) for k in across / 0.1] for y, w in zip(down, np.interp(down, [0.37, 0.45, 0.55, 0.602], [0.104, 0.1, 0.092, 0.07]))], linen, None, (300, 324))
    # Its ragged hem hangs out over the belt.
    rag = np.array([0, 0.018, -0.004, 0.02, 0.004, 0.024, -0.002, 0.012, 0.022, 0.0, 0.02, 0.006, 0])
    across = linspace(-0.115, 0.115, 13)
    waist = chest(np.full(13, 0.405), across)
    add([waist_row(waist, across, 0.408, 0.005), waist_row(waist, across, 0.383, 0.022), waist_row(waist, across, 0.345 + 0.95 * rag, 0.034)], shirt_tail, None, (330, 110), both=True)

    # The jacket's open front: both edges stand off the shirt, turn in, and carry a notched lapel.
    for k in (-1, 1):
        down = np.array([0.65, 0.61, 0.57, 0.53, 0.49, 0.45, 0.41, 0.37, 0.335, 0.30])
        edge = np.interp(down, [0.30, 0.335, 0.37, 0.41, 0.45, 0.49, 0.53, 0.57, 0.61, 0.66], [0.150, 0.130, 0.110, 0.094, 0.082, 0.075, 0.072, 0.073, 0.077, 0.082])
        broad = np.interp(down, [0.30, 0.37, 0.45], [0.062, 0.075, 0.05])
        # Below the waist the front corners fall free, outside the thighs.
        off = np.interp(down, [0.30, 0.335, 0.37, 0.41], [0.052, 0.042, 0.023, 0.0])
        rows = []
        for i, (y, e, w, o) in enumerate(zip(down, edge, broad, off)):
            lat = np.array([e + 0.004, e, e + 0.45 * w, e + w])
            lay = chest(np.full(4, max(y, 0.40)), k * np.minimum(lat, 0.15))
            fringe = np.array([0.012, 0.0, -0.014, 0.008]) if i == len(down) - 1 else 0.0
            rows.append(np.stack([lay + [0.004, 0.017, 0.016, -0.004] + o - [0, 0, 0.2 * o, 0.9 * o], y + fringe + np.zeros(4), k * lat], 1))
        add(rows, tail, None, (130, 420), flip=k < 0)
        add(rows[-4:], shade, None, (32, 16), flip=k > 0)
        lapel = []
        for y, e, w in ((0.652, 0.076, 0.03), (0.622, 0.077, 0.052), (0.602, 0.0745, 0.056), (0.592, 0.074, 0.046), (0.55, 0.0715, 0.044), (0.505, 0.073, 0.026), (0.468, 0.078, 0.006)):
            lat = np.array([e - 0.001, e + 0.5 * w, e + w, e + w])
            lay = chest(np.full(4, y), k * lat)
            lapel.append(np.stack([lay + [0.020, 0.024, 0.017, -0.004], np.full(4, y), k * lat], 1))
        add(lapel, lapel_cloth, None, (130, 300), flip=k < 0)

    # Shirt collar: stands round the neck, folds over and ends in two points.
    for k in (-1, 1):
        t = linspace(0, 1, 8)
        a = np.radians(np.interp(t, [0, 1], [150, 17]))
        fold = np.stack([0.034 + 0.076 * np.cos(a), np.interp(t, [0, 0.45, 1], [0.662, 0.655, 0.617]), k * 0.078 * np.sin(a)], 1)
        base = np.stack([0.032 + 0.066 * np.cos(a), fold[:, 1] - 0.034, k * 0.068 * np.sin(a)], 1)
        length = np.interp(t, [0, 0.55, 0.84, 1], [0.026, 0.034, 0.066, 0.036])
        out = np.stack([np.cos(a), np.zeros(8), k * np.sin(a)], 1)
        spread = np.interp(t, [0, 0.6, 0.84, 1], [0.55, 0.5, 0.5, 0.2])
        fall = fold + length[:, None] * (out * spread[:, None] + [0, -0.86, 0])
        fall[:, 2] += k * np.interp(t, [0.6, 0.84, 1], [0, 0.012, 0.0])
        front = fall[:, 0] > 0.05
        fall[front, 0] = np.maximum(fall[front, 0], chest(fall[front, 1], fall[front, 2]) + 0.012)
        middle = (fold + fall) / 2 + 0.006 * out + [0, 0.004, 0]
        add([base, fold], collar_in, None, (200, 30), flip=k > 0)
        add([fold, middle, fall], collar_out, None, (260, 100), flip=k > 0, both=True)

    # The jacket's own collar, folded down over the shoulders.
    a = linspace(-1.75, 1.75, 17)
    wrap = lambda y, lift: np.stack([0.01 - (girth(y, a) + lift) * np.cos(a), y, (girth(y, a) + lift) * np.sin(a)], 1)
    drop = 0.010 * np.abs(a)
    roll = [wrap(0.688 - 0.5 * drop, -0.004), wrap(0.686 - 0.5 * drop, 0.012), wrap(0.662 - drop, 0.016), wrap(0.632 - drop, 0.015), wrap(0.628 - drop, 0.002)]
    add(roll, turned_collar, None, (420, 90), flip=True)

    # Loose torn hem of the jacket, bridging the seat.
    a = linspace(-1.72, 1.72, 23)
    hull = lambda y: np.array([girth(np.full(9, y), i + linspace(-0.25, 0.25, 9)).max() for i in a])
    wide = np.maximum(hull(0.40), hull(0.37))
    loose = smooth(1.72, 1.2, np.abs(a))
    tear = 0.024 * np.abs(np.sin(5.3 * a + 0.6)) + 0.014 * np.sin(17 * a) ** 2
    round_ = lambda r, y: np.stack([0.01 - r * np.cos(a), y + 0 * a, r * np.sin(a)], 1)
    skirt = [round_(girth(0.475 + 0 * a, a) - 0.003, 0.475), round_(girth(0.43 + 0 * a, a) * 0.5 + 0.5 * hull(0.43) + 0.006 * loose, 0.43), round_(wide + 0.008 * loose, 0.375), round_(wide + 0.014 * loose, 0.312 + tear)]
    add(skirt, jacket, None, (640, 150), flip=True)
    add(skirt[-2:], shade, None, (32, 16))
    # Pocket flaps over the hips.
    for k in (-1, 1):
        t = linspace(-0.23, 0.23, 4)
        at = lambda y, lift: np.stack([0.01 - (girth(np.full(4, y), k * 1.72 + t) + lift) * np.cos(k * 1.72 + t), np.full(4, y), (girth(np.full(4, y), k * 1.72 + t) + lift) * np.sin(k * 1.72 + t)], 1)
        add([at(0.446, 0.004), at(0.443, 0.016), at(0.418, 0.021), at(0.416, 0.006)], flap, None, (110, 60), flip=True)

    # Tie: a wrapped knot, then one blade that lies on the shirt and ends torn below the belt.
    lay = lambda y: float(chest(y, 0.0))
    top = max(lay(0.60), 0.082)
    knot = []
    for y, wide_, deep in ((0.612, 0.019, 0.008), (0.604, 0.027, 0.018), (0.585, 0.026, 0.022), (0.568, 0.018, 0.016), (0.562, 0.014, 0.006)):
        x0 = max(lay(y), 0.08) + 0.002
        knot.append([(x0 - 0.004, y, -wide_), (x0 + 0.75 * deep, y, -0.7 * wide_), (x0 + deep, y, 0), (x0 + 0.75 * deep, y, 0.7 * wide_), (x0 - 0.004, y, wide_)])
    add(knot, scarlet, None, (90, 90))
    blade = []
    for y, wide_ in ((0.568, 0.015), (0.545, 0.021), (0.50, 0.027), (0.45, 0.033), (0.405, 0.037), (0.37, 0.036), (0.342, 0.031)):
        x0 = max(lay(max(y, 0.41)), 0.07) + 0.005 + 0.012 * smooth(0.42, 0.37, y)
        blade.append([(x0 - 0.007, y, -wide_), (x0 + 0.005, y, -0.72 * wide_), (x0 + 0.009, y, 0), (x0 + 0.005, y, 0.72 * wide_), (x0 - 0.007, y, wide_)])
    tip = blade[-1][2][0] - 0.006
    blade.append([(tip, 0.334, -0.03), (tip, 0.306, -0.015), (tip, 0.322, -0.002), (tip, 0.297, 0.012), (tip, 0.33, 0.028)])
    add(blade, scarlet, None, (130, 324))
    add([blade[-3][::4], blade[-2][::4], [blade[-1][1], blade[-1][3]]], scarlet, None, (40, 60), flip=True)

    # A thin chain from under the collar to the breastbone.
    for k in (-1, 1):
        t = linspace(0, 1, 9)
        lat, y = 0.062 * (1 - t) + 0.012 * t, 0.592 - 0.062 * t**0.75
        y = y - 0.008 * np.sin(np.pi * t)
        x0 = chest(y, k * lat) + 0.009
        path = np.stack([x0, y, k * lat], 1)
        add([path + [0, 0.0045, 0], path + [0.005, 0, 0], path + [0, -0.0045, 0]], chain, None, (230, 26), flip=k > 0)

    # Thick blood hanging from the lower lip.
    chin = (points[:, 1] > 0.625) & (points[:, 1] < 0.662) & (np.abs(points[:, 2]) < 0.05) & (points[:, 0] > 0.06)
    lip = points[chin]
    lat = linspace(-0.027, 0.027, 9)
    fore = np.array([lip[np.abs(lip[:, 2] - i) < 0.014, 0].max() for i in lat])
    fore = np.convolve(np.pad(fore, 1, mode="edge"), np.ones(3) / 3, "valid")
    drop = np.array([0.0, 0.016, 0.006, 0.034, 0.016, 0.044, 0.012, 0.024, 0.0])
    row = lambda y, x0: np.stack([x0, y + 0 * lat, lat], 1)
    bulge = 0.006 * np.sin(linspace(0, 6 * np.pi, 9)) ** 2
    add([row(0.660, fore - 0.016), row(0.648, fore - 0.002 + bulge), row(0.632, fore - 0.010 + bulge), row(0.626 - 0.45 * drop, fore - 0.022)], gore, "head", (120, 110), both=True)

    GROWN[0] = count[1] - PIECES[0][1]
    return np.vstack(new_points), np.vstack(new_faces), np.vstack(new_uv), np.vstack([rgb, np.full((count[0] - len(points), 3), 0.2)])


def waist_row(waist, across, height, lift):
    edge = 0.02 * (np.abs(across) > 0.11)
    return np.stack([np.maximum(waist, 0.06) + lift - edge, height + 0 * across, across], 1)


# Painters: chart coordinates (u, v from the top) and the scan position of every texel to a colour.
def turnaround(q):
    return np.stack([-q[:, 2], q[:, 1] - 0.5, q[:, 0]], 1)


def noise(n):
    return np.random.default_rng(7).standard_normal(n)


def throat(u, v, q):
    p = turnaround(q)
    tone = skin_tone(p, np.full(len(p), 0.55), noise(len(p)))
    # Tendons, and the blood that ran down from the mouth.
    tone *= (1 + 0.14 * np.cos(11 * (u - 0.5) * 2 * np.pi / 3))[:, None] * (0.62 + 0.4 * v)[:, None]
    streak = smooth(0.5, 0.75, rough(p * [1, 0.22, 1], 0.013, 6) + 0.75 * smooth(0.12, 0.02, np.abs(u - 0.5)))
    cover(tone, 0.95 * streak, (0.42, 0.018, 0.025))
    # The stump, hidden in the skull until the head is gone.
    cover(tone, smooth(0.74, 0.79, v + 0.02 * np.sin(40 * u)), (0.40, 0.02, 0.028))
    return tone


def shade(u, v, q):
    return np.tile((0.06, 0.048, 0.052), (len(u), 1))


def weave_of(p):
    return 0.05 * np.sin(1500 * p[:, 0]) * np.sin(1500 * p[:, 1])


def linen(u, v, q):
    p = turnaround(q)
    x, h = p[:, 0], p[:, 1] + 0.5
    pull = np.sin(70 * h + 55 * np.abs(x) + 2.6 * wave(p, 0.05, 2)) * 0.5 + 0.5 * np.sin(150 * h - 90 * np.abs(x) + 3 * wave(p, 0.04, 9))
    tone = np.array((0.68, 0.61, 0.59)) * (1 + 0.13 * pull + weave_of(p) + 0.04 * noise(len(p)))[:, None]
    tone *= (0.62 + 0.38 * smooth(1.0, 0.72, np.abs(2 * u - 1)))[:, None]
    cover(tone, 0.5 * smooth(0.1, 0.7, rough(p, 0.05, 63)), (0.44, 0.415, 0.39))
    cover(tone, 0.9 * smooth(0.35, 0.62, rough(p, 0.04, 3) + 0.4 * smooth(0.5, 0.6, h)), (0.42, 0.035, 0.04))
    placket = np.abs(np.abs(x - 0.012) - 0.011) < 0.0016
    tone[placket] *= 0.7
    for button in (0.40, 0.445, 0.49, 0.535, 0.575):
        d = np.hypot(x - 0.05 * 0 - 0.012, h - button)
        tone[d < 0.0062] = (0.28, 0.24, 0.23)
        tone[d < 0.0042] = (0.62, 0.56, 0.52)
    return tone


def shirt_tail(u, v, q):
    p = turnaround(q)
    tone = np.array((0.60, 0.545, 0.53)) * (1 + 0.16 * np.sin(95 * p[:, 0] + 2 * wave(p, 0.04, 2)) + weave_of(p))[:, None]
    cover(tone, 0.5 * smooth(0.0, 0.6, rough(p, 0.04, 63)), (0.42, 0.40, 0.36))
    cover(tone, 0.9 * smooth(0.3, 0.55, rough(p, 0.035, 12) + 0.35 * v), (0.42, 0.04, 0.045))
    return tone * (0.7 + 0.35 * v)[:, None]


def collar_in(u, v, q):
    return np.tile((0.36, 0.35, 0.40), (len(u), 1)) * (0.5 + 0.5 * (1 - v))[:, None]


def collar_out(u, v, q):
    p = turnaround(q)
    tone = np.array((0.60, 0.605, 0.67)) * (1 + weave_of(p) + 0.1 * wave(p, 0.03, 5) + 0.12 * (0.5 - v))[:, None]
    cover(tone, 0.55 * smooth(0.1, 0.7, rough(p, 0.035, 33)), (0.40, 0.42, 0.44))
    cover(tone, 0.85 * smooth(0.55, 0.8, rough(p, 0.035, 8) + 0.45 * smooth(0.8, 1, u)), (0.42, 0.04, 0.045))
    stitch = (np.abs(v - 0.84) < 0.028) & (np.sin(230 * u) > -0.3)
    tone[stitch] *= 0.62
    tone[v > 0.955] *= 0.7
    return tone


def jacket(u, v, q):
    p = turnaround(q)
    tone = suit(p, np.full(len(p), 0.30), noise(len(p)))
    tone *= (1.1 - 0.1 * v)[:, None]
    stitch = (np.abs(v - 0.87) < 0.012) & (np.sin(260 * u) > -0.2)
    cover(tone, 0.5 * stitch, (0.36, 0.30, 0.24))
    cover(tone, 0.5 * ((v > 0.95) & (np.sin(900 * u) > -0.2)), (0.38, 0.31, 0.23))
    return tone


def turned_collar(u, v, q):
    return jacket(u, v, q) * (0.55 + 0.35 * v)[:, None]


def tail(u, v, q):
    tone = jacket(u, 0.5 * v, q)
    p = turnaround(q)
    x, h = np.abs(p[:, 0]), p[:, 1] + 0.5
    # Mould creeps up the torn corner.
    cover(tone, 0.6 * smooth(0.66, 0.84, v + 0.05 * wave(p, 0.012, 5)), (0.30, 0.32, 0.19))
    # Front edge stitching, then one round hole worn through, with pale threads round it.
    cover(tone, 0.6 * ((np.abs(u - 0.42) < 0.018) & (np.sin(260 * v) > -0.2)), (0.42, 0.35, 0.28))
    d = np.hypot(x - 0.160, 0.9 * (h - 0.347)) + 0.003 * wave(p, 0.006, 8)
    cover(tone, 0.9 * ((d < 0.0205) & (np.sin(26 * np.arctan2(h - 0.347, x - 0.160)) > -0.5)), (0.44, 0.37, 0.27))
    tone[d < 0.0145] = (0.03, 0.022, 0.026)
    cover(tone, 0.7 * smooth(0.9, 0.97, v) * (np.sin(210 * u) > -0.2), (0.42, 0.35, 0.26))
    return tone


def lapel_cloth(u, v, q):
    p = turnaround(q)
    tone = suit(p, np.full(len(p), 0.33), noise(len(p)))
    cover(tone, 0.75 * ((np.abs(u - 0.58) < 0.02) & (np.sin(170 * v) > -0.2)), (0.40, 0.33, 0.27))
    tone[(u > 0.66) | (u < 0.025)] *= 0.5
    return tone


def flap(u, v, q):
    tone = suit(turnaround(q), np.full(len(u), 0.27), noise(len(u)))
    edge = np.minimum(np.minimum(u, 1 - u) * 1.8, 1 - v)
    tone[(np.abs(edge - 0.16) < 0.03) & (np.sin(120 * (u + v)) > -0.3)] *= 1.5
    tone[edge < 0.06] *= 0.45
    return tone


def scarlet(u, v, q):
    p = turnaround(q)
    ribs = np.sin(1100 * (p[:, 0] + 0.7 * p[:, 1]))
    side = np.abs(2 * u - 1)
    tone = np.array((0.56, 0.03, 0.04)) * (1 + 0.1 * ribs + 0.22 * wave(p, 0.028, 4))[:, None]
    tone *= (1.12 - 0.5 * side**3)[:, None]
    cover(tone, 0.85 * smooth(0.5, 0.8, rough(p, 0.026, 12)), (0.17, 0.012, 0.022))
    cover(tone, 0.5 * smooth(0.55, 0.9, rough(p, 0.018, 40)), (0.72, 0.11, 0.09))
    return tone


def chain(u, v, q):
    link = np.abs(np.sin(np.pi * u * 17))
    tone = np.tile((0.46, 0.34, 0.17), (len(u), 1)) * (0.25 + 0.95 * link)[:, None]
    cover(tone, 0.7 * (link > 0.85) * (np.abs(v - 0.4) < 0.2), (0.85, 0.72, 0.45))
    return tone


def gore(u, v, q):
    p = turnaround(q)
    tone = np.tile((0.46, 0.012, 0.02), (len(u), 1)) * (1 + 0.3 * wave(p, 0.011, 5))[:, None]
    cover(tone, 0.65 * smooth(0.3, 0.9, np.cos(6 * np.pi * u + 0.6)) * smooth(0.75, 0.3, np.abs(v - 0.5) * 2), (0.86, 0.26, 0.22))
    return tone * (1 - 0.35 * v)[:, None]


def shoulders(nearest, weights, names, points, config):
    """The sleeve's head sits in the jacket and hands over to the arm down the shoulder."""
    (top, near), (low, far) = config["arm"][:2]
    axis = np.array([low - top, far - near])
    for k, side in ((-1, "L"), (1, "R")):
        arm, torso, fore = names.index("arm" + side), names.index("torso"), names.index("foreArm" + side)
        along = np.column_stack([points[:, 1] - top, k * points[:, 2] - near]) @ axis / (axis @ axis)
        share = (weights * (nearest == arm)).sum(1)
        rows = (share > 0.02) & (along < 0.6) & (k * points[:, 2] > 0.05)
        turn = smooth(-0.15, 0.5, along[rows])
        nearest[rows] = [arm, torso, fore]
        weights[rows] = np.column_stack([turn, 1 - turn, 0 * turn])


def reweight(nearest, weights, names, points, faces, rgb, config):
    """The skull is rigid down to the jaw, so a cut takes all of it. Grown pieces follow their joint."""
    nearest, weights = nearest.copy(), weights.copy()
    grown = len(faces) >= 2000 and len(PIECES) > 0
    start = PIECES[0][0] if grown else len(points)
    if grown:
        shoulders(nearest, weights, names, points, config)
    head = points[:, 1] > config["neck"] - 0.008
    # The jacket's shoulders and collar rise behind the jaw.
    head[start:] = False
    nearest[head], weights[head] = names.index("head"), (1, 0, 0)
    for i, (first, _, joint, *_rest) in enumerate(PIECES if grown else ()):
        rows = slice(first, PIECES[i + 1][0] if i + 1 < len(PIECES) else len(points))
        if joint:
            nearest[rows], weights[rows] = names.index(joint), (1, 0, 0)
        else:
            # Trunk cloth bends with the scan under it, but never follows an arm or a leg.
            trunk = [names.index("hip"), names.index("torso")]
            share = np.stack([(weights[:start] * (nearest[:start] == bone)).sum(1) for bone in trunk], 1)
            sound = np.flatnonzero(share.sum(1) > 0.6)
            _, near = cKDTree(points[sound]).query(points[rows], k=6)
            share = share[sound][near].mean(1)
            share /= share.sum(1, keepdims=True)
            nearest[rows] = [*trunk, trunk[0]]
            weights[rows] = np.column_stack([share, 0 * share[:, 0]])
    return nearest, weights


def weld(nearest, weights, names, points, faces, config):
    """True for faces to drop: in front of the neck, one corner on the head and another on the chest."""
    if len(faces) < 2000:
        return np.zeros(len(faces), bool)
    share = (weights * np.array([n == "head" for n in names])[nearest]).sum(1)
    corner = share[faces]
    centre = points[faces].mean(1)
    front = (centre[:, 0] > 0.05) & (centre[:, 1] < config["neck"] + 0.02) & (np.abs(centre[:, 2]) < 0.085)
    return front & (corner.max(1) > 0.6) & (corner.min(1) < 0.4)


def repaint(texture, triangles, uv):
    """Press the scan's atlas together and paint every grown piece into the strip below it."""
    if len(triangles) < 2000 or not PIECES:
        return
    height, width = texture.shape[:2]
    old = round(height * (1 - STRIP))
    texture[:old] = cv2.resize(texture, (width, old), interpolation=cv2.INTER_AREA)
    texture[old:] = 0.1
    first = PIECES[0][1]
    # `weld` drops scan faces ahead of the grown ones: count from the end.
    total = GROWN[0]
    offset = len(uv) - total - first
    uv[: first + offset, :, 1] = STRIP + (1 - STRIP) * uv[: first + offset, :, 1]
    cell = 8
    taken = np.zeros(((height - old) // cell, width // cell), bool)

    def room(w, h):
        """First free block of the strip, with a margin."""
        wide, tall = (w + 15) // cell + 1, (h + 15) // cell + 1
        for row in range(taken.shape[0] - tall + 1):
            for column in range(0, taken.shape[1] - wide + 1, 2):
                if not taken[row : row + tall, column : column + wide].any():
                    taken[row : row + tall, column : column + wide] = True
                    return column * cell + 6, old + row * cell + 6
        raise ValueError("The strip is full")

    order = sorted((i for i, piece in enumerate(PIECES) if piece[4]), key=lambda i: -PIECES[i][4][1])
    spots = {i: room(*PIECES[i][4]) for i in order}
    for i, (_, start, _, painter, size) in enumerate(PIECES):
        end = PIECES[i + 1][1] if i + 1 < len(PIECES) else first + total
        rows = slice(start + offset, end + offset)
        # The reverse of a sheet shares the chart of its face.
        owner = i if size else i - 1
        w, h = PIECES[owner][4]
        x, y = spots[owner]
        corners = uv[rows].copy()
        uv[rows] = (corners * [w - 1, h - 1] + 0.5 + [x, y]) / [width, -height] + [0, 1]
        if not size:
            continue
        screen = np.concatenate([corners * [w - 1, h - 1] + 0.5, np.zeros((*corners.shape[:2], 1))], 2)
        face, _, bary = raster(screen, w, h)
        used = face >= 0
        q = (triangles[rows][face[used]] * bary[used][:, :, None]).sum(1)
        v, u = np.nonzero(used)
        block = np.full((h, w, 3), 0.1)
        block[used] = np.clip(painter((u + 0.5) / w, (v + 0.5) / h, q), 0, 1)
        padded = np.pad(block, ((4, 4), (4, 4), (0, 0)), mode="edge")
        texture[y - 4 : y + h + 4, x - 4 : x + w + 4] = padded


def reshape(points, faces, rgb, config):
    points = points.copy()
    x, h, z = points.T
    # A wider shout: the lower jaw drops further from the upper teeth.
    jaw = np.clip(1 - np.abs(h - 0.668) / 0.028, 0, 1) * np.clip(1 - (np.abs(z) - 0.03) / 0.035, 0, 1) * (x > 0.08)
    points[:, 1] -= 0.016 * jaw
    # The scan's old tie point juts out below the belt and catches the rim light: press it flat.
    rows = (h > 0.27) & (h < 0.38) & (np.abs(z) < 0.075) & (x > 0.075)
    points[rows, 0] = 0.075 + (x[rows] - 0.075) * 0.1
    # Eyes lie deep under a brow that juts out and frowns.
    front = smooth(0.09, 0.13, x)
    for k in (-1, 1):
        u, v = z - k * 0.049, h - 0.752
        slant = v - 0.34 * k * u
        points[:, 0] -= 0.016 * front * smooth(1, 0.2, np.hypot(u / 0.038, slant / 0.026))
        points[:, 0] += 0.012 * front * smooth(1, 0.2, np.hypot(u / 0.045, (slant - 0.031) / 0.014))
    return points
