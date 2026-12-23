"""What the scan lacks: a round neck, shirt collar, knotted tie, chain, belt, ragged hems and a brow. Grown on the reduced
scan, each piece with its own chart in a strip under the atlas.

Points are (depth, height, lateral) in fractions of his height, triangles face outward.
"""

import json
from pathlib import Path
import sys

import cv2
import numpy as np
import trimesh
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).parent))
from paint import OUT, cover, raster, rough, skin_tone, smooth, suit, wave  # noqa: E402

# Share of the atlas height handed to the grown pieces.
STRIP = 0.28
# Grown pieces in order: first point, first face, joint they follow (None: like the scan beside them), painter, chart.
PIECES = []
# Chart size of a piece that shares the latest chart of its painter.
SAME = "same"
# Number of grown faces.
GROWN = [0]
# The raw end of each limb: its name and piece. build.py hides them until the limb is gone.
RAW_ENDS = []
# True for every point of the authored clothes, which never follow the head.
CLOTHES = [None]
# The open mouth on the face: height, half width, half height.
MOUTH = (0.684, 0.043, 0.027)
# Atlas pixels (left, top, side) of the closed lids. build.py lays the eyeballs over them.
LID = (8, 1483, 64)


def clothes_of(points, faces, config):
    """The shells whose points are mostly cloth or leather. Head and hands are shells of their own."""
    piece = np.load(OUT / "lod0.pieces.npz")
    _, row = cKDTree(piece["points"]).query(points + [config["spine"], 0, 0])
    bare = np.isin(piece["part"][row], ("head", "neck", "hand"))
    _, same = np.unique(points.round(5), axis=0, return_inverse=True)
    same = same.ravel()[faces]
    links = coo_matrix((np.ones(faces.size), (same.ravel(), np.roll(same, 1, axis=1).ravel())), shape=(same.max() + 1,) * 2)
    _, shell = connected_components(links, directed=False)
    label = np.zeros(len(points), int)
    label[faces.ravel()] = shell[same.ravel()]
    share = np.bincount(label, bare) / np.maximum(1, np.bincount(label))
    return share[label] < 0.5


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
    RAW_ENDS.clear()
    whole = faces
    CLOTHES[0] = clothes_of(points, faces, config)
    x, h, z = points.T
    wide, tall = np.abs(points[whole][:, :, 2]).max(1), points[whole][:, :, 1].max(1)
    chest = surface(points, whole[(wide < 0.16) & (tall < 0.645)], z, h, x, ((-0.16, 0.16), (0.24, 0.66)))
    # The same from behind and the sides, as a distance from the spine over the angle.
    angle, radius = np.arctan2(z, -(x - 0.01)), np.hypot(x - 0.01, z)
    trunk = (wide < 0.232) & (tall < 0.70) & (points[whole][:, :, 0].mean(1) < 0.09) & (np.ptp(angle[whole], axis=1) < 2)
    girth = surface(points, whole[trunk], angle, h, radius, ((-2.4, 2.4), (0.27, 0.70)), 0.006)

    skull = whole[~CLOTHES[0][whole].any(1)]
    face = surface(points, skull[(points[skull][:, :, 1].min(1) > 0.6) & (points[skull][:, :, 0].min(1) > 0.0)], z, h, x, ((-0.1, 0.1), (0.62, 0.82)))
    tailored = trimesh.Trimesh(points, whole[CLOTHES[0][whole].all(1) & (points[whole][:, :, 1].min(1) > 0.38)], process=False)

    # The scan's mouth and the lid of the jacket's neck give way to grown pieces.
    centre = points[whole].mean(1)
    gone = np.hypot(centre[:, 2] / MOUTH[1], (centre[:, 1] - MOUTH[0]) / MOUTH[2]) < 1.0
    gone &= (centre[:, 0] > 0.09) & ~CLOTHES[0][whole].any(1)
    gone |= CLOTHES[0][whole].all(1) & (centre[:, 1] > 0.645) & (np.hypot((centre[:, 0] - 0.03) / 0.085, centre[:, 2] / 0.08) < 1)
    faces, uv = faces[~gone], uv[~gone]

    new_points, new_faces, new_uv = [points], [faces], [uv]
    count = [len(points), len(faces)]

    def add(grid, painter, joint, size, flip=False, both=False, close=False):
        """A sheet of rows x columns, painted on a chart of `size` pixels, or on the chart of an earlier piece by that painter."""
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

    def solid(grid, *rest, **more):
        """A sheet closed round its own middle: its outside is found, not told."""
        grid = np.asarray(grid, float)
        a, b, c = grid[:-1, :-1], grid[:-1, 1:], grid[1:, 1:]
        middle = grid.reshape(-1, 3).mean(0)
        out = (np.cross(b - a, c - a) * (a - middle)).sum()
        add(grid, *rest, flip=out < 0, **more)

    linspace = np.linspace
    # Neck: one closed tube from the chest into the skull. The bend is shared between both, see `reweight`.
    turn = linspace(-np.pi, np.pi, 15)
    ring = lambda o, y, deep, wide: [(o + deep * np.cos(a), y, wide * np.sin(a)) for a in turn]
    solid([ring(*r) for r in NECK], throat, "neck", (260, 130))
    # Raw flesh across the tube, inside it until the head is gone.
    o, y, deep, wide = NECK[STUMP]
    solid([ring(o, y - 0.001, deep * 0.985, wide * 0.985), ring(o - 0.002, y + 0.004, deep * 0.78, wide * 0.78), ring(o - 0.006, y + 0.001, deep * 0.38, wide * 0.38), ring(o - 0.006, y + 0.010, 0.012, 0.013), ring(o - 0.006, y + 0.011, 0.0005, 0.0005)], raw, "stump", (120, 120))
    # Lining between the neck and both collars.
    high = 0.632 - 0.030 * np.cos(turn)
    add([ring(0.03, 0.585, 0.046, 0.055), np.stack([0.012 + 0.088 * np.cos(turn), high, 0.09 * np.sin(turn)], 1)], shade, None, (32, 16), flip=True, both=True)
    # The skull's own floor behind the jaw, so no angle looks up into it.
    solid([ring(0.045, 0.652, 0.05, 0.05), ring(0.028, 0.664, 0.076, 0.088), ring(0.012, 0.698, 0.098, 0.105)], under_jaw, "head", (120, 60))

    # Raw ends inside sleeves and trousers. A lost limb folds into its joint and lays them bare.
    joint = {name: np.array([0.0, *config[limb][n]]) for name, limb, n in (("arm", "arm", 0), ("foreArm", "arm", 1), ("hand", "arm", 2), ("leg", "leg", 0), ("shin", "leg", 1), ("foot", "leg", 2))}
    for k, side in ((-1, "L"), (1, "R")):
        for name, above in (("arm", "torso"), ("leg", "hip"), ("foreArm", "arm"), ("hand", "foreArm"), ("shin", "leg")):
            if name == "arm":
                # The rig's shoulders are broader than the scan's: this is where they end up.
                at, way, radius, back, tip = np.array([-0.022, 0.600, 0.142]), np.array([0.0, -0.25, 1.0]), 0.038, 0.03, 0.030
            elif name == "leg":
                at, way, radius, back, tip = np.array([0.006, 0.33, 0.108]), np.array([0.0, -1.0, 0.1]), 0.050, 0.03, 0.026
            else:
                at = joint[name]
                way = at - joint[above]
                way = way / np.linalg.norm(way)
                # Middle and narrowest reach of the cloth or skin round the joint.
                near = points[(np.abs((points * [1, 1, k] - at) @ way + 0.03) < 0.022) & (np.linalg.norm(points * [1, 1, k] - at, axis=1) < 0.13)] * [1, 1, k]
                off = near - at - np.outer((near - at) @ way, way)
                # A cut sleeve folds onto the bone, which runs beside the middle of the elbow's cloth.
                at = at + (0.15 if name == "foreArm" else 0.5) * (off.max(0) + off.min(0))
                reach = np.percentile(np.linalg.norm(off - 0.5 * (off.max(0) + off.min(0)), axis=1), 15)
                # A bent elbow or knee opens on its outer side and creases on the inner: the end keeps to the outer side.
                radius, back, tip = dict(foreArm=(0.76, 0.046, 0.002), hand=(0.72, 0.036, -0.006), shin=(0.72, 0.050, 0.006))[name]
                radius *= reach
                at = at + dict(foreArm=np.zeros(3), hand=np.zeros(3), shin=np.array([0.012, 0, 0]))[name]
            at, way = at * [1, 1, k], way / np.linalg.norm(way) * [1, 1, k]
            u = np.cross(way, (1.0, 0, 0))
            u /= np.linalg.norm(u)
            v = np.cross(way, u)
            a = linspace(0, 2 * np.pi, 7)
            disc = lambda along, r: at + way * along + r * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v)
            RAW_ENDS.append((name + side, len(PIECES)))
            solid([disc(-back, radius), disc(tip - 0.016, radius * 0.94), disc(tip - 0.005, radius * 0.5), disc(tip, 0.0003)], raw, above if above in ("torso", "hip") else above + side, SAME)

    # Shirt front, smooth over the scan's torn planes.
    across, down = linspace(-0.1, 0.1, 9), linspace(0.612, 0.372, 8)
    add([[(chest(y, k * w) + 0.004 - 0.012 * (abs(k) > 0.95), y, k * w) for k in across / 0.1] for y, w in zip(down, np.interp(down, [0.37, 0.45, 0.55, 0.602], [0.104, 0.1, 0.092, 0.07]))], linen, None, (270, 290))
    # Its ragged hem hangs out over the belt.
    rag = np.array([0, 0.018, -0.004, 0.02, 0.004, 0.024, -0.002, 0.012, 0.022, 0.0, 0.02, 0.006, 0])
    across = linspace(-0.115, 0.115, 13)
    waist = chest(np.full(13, 0.405), across)
    add([waist_row(waist, across, 0.408, 0.005), waist_row(waist, across, 0.383, 0.022), waist_row(waist, across, 0.345 + 0.95 * rag, 0.034)], shirt_tail, None, (290, 90), both=True)

    # The jacket's open front: both edges stand off the shirt, turn in, and carry a notched lapel.
    for k in (-1, 1):
        down = np.array([0.60, 0.57, 0.53, 0.49, 0.45, 0.41, 0.37, 0.335, 0.30])
        edge = np.interp(down, [0.30, 0.335, 0.37, 0.41, 0.45, 0.49, 0.53, 0.57, 0.61, 0.66], [0.150, 0.130, 0.110, 0.094, 0.082, 0.075, 0.072, 0.073, 0.077, 0.082])
        broad = np.interp(down, [0.30, 0.37, 0.45], [0.062, 0.075, 0.05])
        # Below the waist the front corners fall free, outside the thighs.
        off = np.interp(down, [0.30, 0.335, 0.37, 0.41], [0.052, 0.042, 0.023, 0.0])
        rows = []
        for i, (y, e, w, o) in enumerate(zip(down, edge, broad, off)):
            lat = np.array([e + 0.004, e, e + 0.45 * w, e + w])
            lay = chest(np.full(4, max(y, 0.40)), k * np.minimum(lat, 0.15))
            fringe = np.array([0.032, 0.014, -0.018, -0.046]) if i == len(down) - 1 else 0.0
            rows.append(np.stack([lay + [0.004, 0.017, 0.016, -0.004] + o - [0, 0, 0.2 * o, 0.9 * o], y + fringe + np.zeros(4), k * lat], 1))
        add(rows, tail, None, (120, 360), flip=k < 0)
        add(rows[-4:], shade, None, (32, 16), flip=k > 0)
    # Shirt collar: stands round the neck, folds over and ends in two points.
    for k in (-1, 1):
        t = linspace(0, 1, 8)
        a = np.radians(np.interp(t, [0, 1], [150, 17]))
        fold = np.stack([0.034 + 0.076 * np.cos(a), np.interp(t, [0, 0.45, 1], [0.662, 0.655, 0.617]), k * 0.078 * np.sin(a)], 1)
        base = np.stack([0.032 + 0.066 * np.cos(a), fold[:, 1] - 0.034, k * 0.068 * np.sin(a)], 1)
        length = np.interp(t, [0, 0.55, 0.84, 1], [0.026, 0.034, 0.066, 0.036])
        out = np.stack([np.cos(a), np.zeros(8), k * np.sin(a)], 1)
        spread = np.interp(t, [0, 0.6, 0.84, 1], [0.55, 0.55, 0.75, 0.3])
        fall = fold + length[:, None] * (out * spread[:, None] + [0, -0.86, 0])
        fall[:, 2] += k * np.interp(t, [0.6, 0.84, 1], [0, 0.022, 0.004])
        front = fall[:, 0] > 0.05
        fall[front, 0] = np.maximum(fall[front, 0], chest(fall[front, 1], fall[front, 2]) + 0.012)
        middle = (fold + fall) / 2 + 0.006 * out + [0, 0.004, 0]
        add([base, fold], collar_in, None, (200, 30), flip=k > 0)
        add([fold, middle, fall], collar_out, None, (260, 100), flip=k > 0, both=True)

    # The jacket's own collar: from the nape round the neck, over a notch into the lapels.
    path = np.array([
        # crest: depth, height, side; fall: outward depth, height, side; width
        (-0.074, 0.698, 0.0, -0.75, -0.66, 0.0, 0.052),
        (-0.063, 0.698, 0.042, -0.62, -0.66, 0.42, 0.052),
        (-0.034, 0.693, 0.074, -0.30, -0.62, 0.72, 0.050),
        (0.004, 0.680, 0.090, 0.0, -0.55, 0.83, 0.046),
        (0.040, 0.657, 0.089, 0.15, -0.40, 0.90, 0.046),
        (0.062, 0.634, 0.084, 0.15, -0.20, 0.97, 0.050),
        (0.0, 0.622, 0.081, 0.0, -0.12, 0.99, 0.030),
        (0.0, 0.612, 0.079, 0.0, 0.16, 0.98, 0.056),
        (0.0, 0.575, 0.0745, 0.0, 0.06, 0.99, 0.052),
        (0.0, 0.525, 0.0725, 0.0, 0.02, 1.0, 0.036),
        (0.0, 0.468, 0.0785, 0.0, 0.0, 1.0, 0.008),
    ])

    def settle(q, lift):
        """The nearest place on the jacket, `lift` above it."""
        near, _, on = trimesh.proximity.closest_point(tailored, q)
        return near + tailored.face_normals[on] * np.asarray(lift)[..., None]

    for k in (-1, 1):
        crest, fall, width = path[:, :3].copy(), path[:, 3:6], path[:, 6:]
        crest[6:, 0] = chest(crest[6:, 1], k * crest[6:, 2]) + 0.021
        crest[5, 0] = max(crest[5, 0], 0.5 * (crest[4, 0] + crest[6, 0]))
        ahead = smooth(4, 7, np.arange(len(path)))
        rim = settle((crest + fall * width) * [1, 1, k], 0.007 + 0.004 * ahead)
        tucked = settle((crest + fall * (width + 0.003)) * [1, 1, k], np.full(len(path), -0.006))
        crest = crest * [1, 1, k]
        # Down inside, towards the neck.
        foot = crest + np.stack([np.where(ahead > 0.5, -0.016, -0.35 * (crest[:, 0] - 0.03)), -0.030 * (1 - ahead), -0.12 * crest[:, 2] * (1 - ahead)], 1)
        middle = 0.5 * (crest + rim) + np.stack([0.006 * ahead - 0.006 * (1 - ahead) * (path[:, 0] < -0.02), 0.009 * (1 - ahead), 0.004 * k * (1 - ahead)], 1)
        add([foot, crest, middle, rim, tucked], lapel_cloth, None, (460, 110), flip=k > 0)

    # Loose torn hem of the jacket, bridging the seat.
    a = linspace(-1.9, 1.9, 25)
    hull = lambda y: np.array([girth(np.full(9, y), i + linspace(-0.25, 0.25, 9)).max() for i in a])
    wide = 0.4 * np.maximum(hull(0.40), hull(0.37)) + 0.6 * girth(0.40 + 0 * a, a)
    # Shorter over the seat, where a bent hip would leave it standing.
    short = 0.046 * smooth(1.3, 0.5, np.abs(a))
    loose = smooth(1.95, 1.4, np.abs(a))
    tear = 0.026 * np.abs(np.sin(5.3 * a + 0.6)) + 0.012 * np.sin(17 * a) ** 2
    round_ = lambda r, y: np.stack([0.01 - r * np.cos(a), y + 0 * a, r * np.sin(a)], 1)
    skirt = [round_(girth(0.475 + 0 * a, a) - 0.003, 0.475), round_(girth(0.43 + 0 * a, a) * 0.5 + 0.5 * hull(0.43) + 0.005 * loose, 0.43), round_(wide + 0.005 * loose, 0.378), round_(wide + 0.006 * loose - 0.35 * short, 0.306 + short + tear)]
    add(skirt, jacket, None, (560, 130), flip=True)
    add(skirt[-2:], shade, None, (32, 16))
    # Pocket flaps lie on that skirt, over the hips.
    span = np.array([np.hypot(ring[:, 0] - 0.01, ring[:, 2]) for ring in skirt])
    level = np.array([0.475, 0.43, 0.375, 0.32])
    for k in (-1, 1):
        t = k * 1.5 + linspace(-0.30, 0.30, 5)

        def on(y, lift):
            y = y + 0 * t
            reach = np.array([np.interp(-j, -level, [np.interp(i, a, row) for row in span]) for i, j in zip(t, y)]) + lift
            return np.stack([0.01 - reach * np.cos(t), y, reach * np.sin(t)], 1)

        hang = np.array([0.0, -0.004, -0.007, -0.004, 0.0])
        add([on(0.448, 0.001), on(0.446, 0.007), on(0.418 + 0.5 * hang, 0.013), on(0.396 + hang, 0.017), on(0.396 + hang, 0.002)], flap, None, (150, 90), flip=True)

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
    add(blade, scarlet, None, (110, 270))
    add([blade[-3][::4], blade[-2][::4], [blade[-1][1], blade[-1][3]]], lining, None, (40, 60), flip=True)

    # A thin chain from under the collar to the breastbone.
    for k in (-1, 1):
        t = linspace(0, 1, 9)
        lat, y = 0.062 * (1 - t) + 0.012 * t, 0.592 - 0.062 * t**0.75
        y = y - 0.008 * np.sin(np.pi * t)
        x0 = chest(y, k * lat) + 0.009
        path = np.stack([x0, y, k * lat], 1)
        add([path + [0, 0.0045, 0], path + [0.005, 0, 0], path + [0, -0.0045, 0]], chain, None, (230, 26), flip=k > 0)

    # An open shout: skin into swollen lips, black throat behind.
    centre, broad, tall = MOUTH
    turn = linspace(-np.pi, np.pi, 17)
    side, rise = np.sign(np.sin(turn)) * np.abs(np.sin(turn)) ** 0.8, np.sign(np.cos(turn)) * np.abs(np.cos(turn)) ** 0.8
    # The corners pull down.
    oval = lambda s: (centre + s * tall * rise - 0.004 * side**2, s * broad * side)
    skin = face(*oval(1.22))
    lip = lambda s, out: np.stack([skin + out, *oval(s)], 1)
    add([lip(1.24, -0.004), lip(1.06, 0.005), lip(0.90, 0.006), lip(0.76, -0.002), lip(0.70, -0.03), lip(0.02, -0.062)], lips, "head", (300, 170))
    # Two rows of small separate teeth along the lips.
    for up, many, long, open_ in ((1, 8, 0.0125, 1.05), (-1, 7, 0.0105, 0.95)):
        a = linspace(-open_, open_, 2 * many + 1)
        at = np.arange(2 * many + 1) % 2
        s, r = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.8, up * np.abs(np.cos(a)) ** 0.8
        root = np.stack([np.interp(a if up > 0 else np.pi - np.abs(a), turn, skin) - 0.004, centre + 0.80 * tall * r - 0.004 * s**2, 0.80 * broad * s], 1)
        length = long * (0.62 + 0.38 * at) * (1 - 0.3 * np.abs(a / open_)) * (1 + 0.25 * np.sin(7.3 * np.arange(len(a))) * at)
        tip = root + np.stack([-0.003 + 0.002 * at, -up * length, 0 * a], 1)
        root[:, 0] += 0.0035 * at
        add([root, tip], teeth, "head", (24 * many, 30), flip=up < 0)

    # Thick wet blood over the lower lip and chin, running together into a few heavy drops.
    lat = linspace(-0.036, 0.036, 13)
    edge = np.abs(lat) / 0.036
    drop = np.array([0.0, 0.002, 0.006, 0.020, 0.010, 0.003, 0.012, 0.034, 0.018, 0.004, 0.012, 0.003, 0.0])
    lump = 0.003 * np.sin(1.9 * np.arange(13) + 0.4) + 0.0015 * np.sin(4.1 * np.arange(13))
    fore = lambda y: face(y + 0 * lat, lat)
    chin = fore(0.652)
    row = lambda y, deep: np.stack([deep - 0.012 * smooth(0.75, 1.0, edge), y + 0 * lat, lat * (1 - 0.08 * (0.66 - np.mean(y)) / 0.03)], 1)
    add([row(0.666 - 0.004 * edge, fore(0.661) - 0.001), row(0.659, fore(0.659) + 0.007 + lump), row(0.649, chin + 0.008 + lump), row(0.639 - 0.3 * drop, chin + 0.003 + lump), row(0.634 - 0.75 * drop, chin - 0.003 + 0.5 * lump), row(0.632 - drop, chin - 0.010)], gore, "head", (150, 130))

    # Ears stand off the skull below the hair.
    for k in (-1, 1):
        turn = linspace(-np.pi, np.pi, 11)
        lean = 0.25
        def shell(size, out, flare):
            fore_, up_ = 0.024 * size * np.cos(turn), (0.037 + 0.004 * np.sin(turn)) * size * np.sin(turn)
            deep = fore_ * np.cos(lean) - up_ * np.sin(lean)
            return np.stack([0.022 + deep, 0.733 + fore_ * np.sin(lean) + up_ * np.cos(lean), k * (0.128 + out - flare * deep / 0.024)], 1)
        add([shell(0.7, -0.012, 0.0), shell(1.0, 0.016, 0.010), shell(0.97, 0.023, 0.011), shell(0.78, 0.018, 0.010), shell(0.5, 0.008, 0.004), shell(0.02, 0.006, 0.0)], ear, "head", (120, 120), flip=k < 0)

    # Curled locks with drawn-out tips over the scan's blunt ones.
    hair = trimesh.Trimesh(points, skull, process=False)
    heart = np.array([0.03, 0.86, 0.0])
    for index, (turn_, tilt, long, thick, curl, sway) in enumerate(LOCKS):
        a, b = np.radians(turn_), np.radians(tilt)
        out = np.array([np.cos(a) * np.cos(b), np.sin(b), np.sin(a) * np.cos(b)])
        hit, _, _ = hair.ray.intersects_location([heart], [out])
        root = heart + out * (np.linalg.norm(hit - heart, axis=1).max() if len(hit) else 0.15)
        # The lock runs down the skull, away from the crown, and its tip turns up and out.
        flow = np.array([0, -1.0, 0]) + out * out[1]
        flow = flow / np.linalg.norm(flow) if tilt < 70 else np.array([np.cos(a), 0, np.sin(a)])
        across = np.cross(flow, out)
        flow = flow * np.cos(np.radians(sway)) + across * np.sin(np.radians(sway))
        across = np.cross(flow, out)
        rings = []
        for s, girth_ in ((-0.35, 0.55), (0.05, 1.0), (0.4, 0.9), (0.75, 0.55), (1.0, 0.03)):
            q = root + flow * long * s + out * (curl * long * max(s, 0) ** 2 - 0.4 * thick) + np.array([0, 0.5 * curl * long * max(s, 0) ** 2.5, 0])
            w = thick * girth_
            rings.append([q + across * w, q + out * 0.62 * w, q - across * w, q - out * 0.5 * w, q + across * w])
        solid(rings, lock, "head", (64, 150) if index < 5 else SAME)

    # Laces across the instep.
    leather = whole[CLOTHES[0][whole].all(1) & (points[whole][:, :, 1].max(1) < 0.14)]
    for k in (-1, 1):
        top = surface(points, leather[points[leather][:, :, 2].mean(1) * k > 0], k * z, x, h, ((0.10, 0.30), (-0.12, 0.18)))
        for i, deep in enumerate((0.060, 0.082, 0.102)):
            t = linspace(-1, 1, 6)
            lat = 0.196 + 0.13 * (deep - 0.036) + 0.036 * t
            line = deep + 0.012 * t * (-1) ** i - 0.006 * t**2
            strip = lambda off, lift: np.stack([line + off, top(line + off, lat) + lift - 0.006 * (np.abs(t) > 0.9), k * lat], 1)
            add([strip(-0.0055, -0.002), strip(0.0, 0.006), strip(0.0055, -0.002)], lace, "foot" + ("L" if k < 0 else "R"), (90, 14) if k < 0 and not i else SAME, flip=k < 0)

    GROWN[0] = count[1] - PIECES[0][1]
    return np.vstack(new_points), np.vstack(new_faces), np.vstack(new_uv), np.vstack([rgb, np.full((count[0] - len(points), 3), 0.2)])


# The neck from chest to skull: depth, height and both radii. It is severed at ring STUMP.
NECK = [(0.012, 0.545, 0.05, 0.066), (0.026, 0.59, 0.053, 0.058), (0.037, 0.62, 0.054, 0.056), (0.043, 0.637, 0.055, 0.056), (0.048, 0.652, 0.056, 0.057), (0.052, 0.668, 0.057, 0.059), (0.054, 0.69, 0.056, 0.058)]
STUMP = 3
# Hair locks: heading (0 ahead, 180 behind), height on the skull, length, thickness, curl and sway in degrees.
LOCKS = [
    (180, 18, 0.075, 0.024, 0.55, 14), (155, 34, 0.08, 0.026, 0.55, -10), (205, 34, 0.08, 0.026, 0.55, 12), (138, 8, 0.07, 0.023, 0.6, -12), (222, 8, 0.07, 0.023, 0.6, 12),
    (118, 30, 0.085, 0.027, 0.6, -14), (242, 30, 0.085, 0.027, 0.6, 14), (100, 4, 0.065, 0.021, 0.6, -10), (260, 4, 0.065, 0.021, 0.6, 10),
    (150, 66, 0.075, 0.028, 0.45, 0), (215, 62, 0.075, 0.028, 0.45, 0), (62, 52, 0.07, 0.023, 0.45, -30), (298, 52, 0.07, 0.023, 0.45, 30),
]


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
    return tone


def under_jaw(u, v, q):
    p = turnaround(q)
    tone = skin_tone(p, np.full(len(p), 0.42), noise(len(p)))
    cover(tone, 0.9 * smooth(0.0, 0.35, rough(p, 0.02, 6) + 0.9 * smooth(0.05, 0.0, np.abs(p[:, 0])) * smooth(0.0, 0.1, p[:, 2])), (0.40, 0.018, 0.025))
    return tone


def raw(u, v, q):
    """A torn end: skin rim, fat, wet muscle and the bone in the middle."""
    p = turnaround(q)
    tone = np.tile((0.43, 0.022, 0.03), (len(u), 1)) * (1 + 0.42 * wave(p, 0.008, 3) + 0.25 * np.sin(2 * np.pi * 9 * u + 3 * wave(p, 0.02, 5)))[:, None]
    cover(tone, 0.6 * smooth(0.45, 0.85, rough(p, 0.009, 14)), (0.80, 0.24, 0.20))
    cover(tone, 0.75 * (np.abs(v - 0.44) < 0.035 + 0.02 * np.sin(31 * u)), (0.62, 0.36, 0.22))
    cover(tone, smooth(0.68, 0.72, v), (0.72, 0.60, 0.44))
    cover(tone, smooth(0.86, 0.9, v), (0.36, 0.05, 0.045))
    return tone * (0.75 + 0.25 * smooth(0.1, 0.4, v))[:, None]


def lips(u, v, q):
    p = turnaround(q)
    tone = skin_tone(p, np.full(len(p), 0.56), noise(len(p)))
    low = smooth(0.35, 0.8, np.abs(2 * u - 1))
    cover(tone, np.maximum(0.95 * smooth(0.1, 0.5, low + 0.4 * rough(p, 0.014, 4)), 0.55 * smooth(0.55, 0.8, rough(p, 0.016, 23))), (0.45, 0.02, 0.028))
    cover(tone, 0.85 * smooth(0.2, 0.36, v), np.array((0.36, 0.05, 0.055)))
    cover(tone, 0.5 * (np.abs(v - 0.30) < 0.03) * smooth(-0.2, 0.6, wave(p, 0.008, 6)), (0.72, 0.26, 0.24))
    cover(tone, smooth(0.42, 0.56, v), (0.10, 0.008, 0.012))
    cover(tone, smooth(0.6, 0.75, v), (0.022, 0.003, 0.006))
    # The tongue shows at the bottom of the throat.
    cover(tone, 0.8 * smooth(0.78, 0.9, np.abs(2 * u - 1)) * smooth(0.64, 0.7, v) * smooth(0.96, 0.8, v), (0.34, 0.05, 0.06))
    return tone


def teeth(u, v, q):
    p = turnaround(q)
    count = round(len(np.unique(u)) / 24)
    gap = np.abs(np.sin(np.pi * u * count))
    tone = np.tile((0.80, 0.72, 0.53), (len(u), 1)) * (0.78 + 0.22 * smooth(0.0, 0.7, gap) + 0.06 * wave(p, 0.006, 3))[:, None]
    cover(tone, smooth(0.34, 0.12, gap), (0.15, 0.02, 0.02))
    cover(tone, 0.95 * smooth(0.34, 0.14, v + 0.1 * (1 - gap)), (0.42, 0.05, 0.055))
    cover(tone, 0.6 * smooth(0.5, 0.8, rough(p, 0.012, 9)), (0.46, 0.05, 0.04))
    return tone


def ear(u, v, q):
    p = turnaround(q)
    tone = skin_tone(p, np.full(len(p), 0.58), noise(len(p)))
    cover(tone, 0.8 * smooth(0.5, 0.68, v), (0.44, 0.17, 0.15))
    cover(tone, 0.85 * smooth(0.78, 0.92, v), (0.16, 0.03, 0.03))
    cover(tone, 0.5 * (np.abs(v - 0.42) < 0.05), (0.66, 0.50, 0.40))
    cover(tone, 0.8 * smooth(0.5, 0.75, rough(p, 0.02, 71)), (0.45, 0.04, 0.045))
    return tone


def lock(u, v, q):
    """Fine lines from root to tip, the ridge lit, the root in the shade."""
    lines = 0.5 * np.sin(2 * np.pi * (13 * u + 0.7 * np.sin(5 * v + 40 * q[0, 2]))) + 0.3 * np.sin(2 * np.pi * (29 * u + 0.4 * v)) + 0.25 * np.sin(2 * np.pi * (5 * u + 0.3))
    ridge = smooth(0.24, 0.02, np.abs(u - 0.25))
    tone = np.array((0.150, 0.104, 0.090)) * (0.55 + 0.6 * smooth(0.05, 0.5, v))[:, None]
    tone = tone + (ridge * smooth(0.1, 0.6, v))[:, None] * np.array((0.10, 0.063, 0.045))
    return tone * np.clip(1 + 0.42 * lines, 0.3, 2)[:, None]


def lace(u, v, q):
    tone = np.tile((0.36, 0.27, 0.21), (len(u), 1)) * (1 + 0.3 * np.sin(2 * np.pi * (11 * u + v)))[:, None]
    cover(tone, 0.6 * smooth(0.3, 0.7, rough(turnaround(q), 0.02, 77)), (0.30, 0.04, 0.04))
    return tone


def lid(u, v):
    """A dead eye: bruised skin over the ball, creased, with a dark lash line low across it."""
    slit = v - 0.60 - 0.12 * (1 - (2 * u - 1) ** 2)
    tone = np.tile((0.30, 0.27, 0.19), (len(u), 1)) * (1 + 0.14 * np.sin(24 * v + 3 * np.sin(5 * u)))[:, None] * (0.72 + 0.4 * smooth(0.9, 0.2, v))[:, None]
    cover(tone, 0.55 * smooth(0.6, 1.0, np.abs(2 * u - 1)), (0.17, 0.05, 0.045))
    cover(tone, smooth(0.055, 0.02, np.abs(slit)), (0.035, 0.012, 0.014))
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
    tone = suit(p, np.full(len(p), 0.33), noise(len(p))) * (1 - 0.18 * smooth(0.55, 0.3, u))[:, None]
    # Stitched along the outer edge; the inside of the stand lies in the dark.
    cover(tone, 0.7 * ((np.abs(v - 0.655) < 0.016) & (np.sin(420 * u) > -0.2)), (0.40, 0.33, 0.27))
    tone *= (0.35 + 0.65 * smooth(0.12, 0.27, v))[:, None]
    tone[v > 0.75] *= 0.45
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


def lining(u, v, q):
    """The back of the tie, dark: from behind it must not read as flesh between the thighs of a crawling body."""
    return scarlet(u, v, q) * 0.2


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
    if grown:
        head &= ~np.append(CLOTHES[0], np.zeros(len(points) - start, bool))
    nearest[head], weights[head] = names.index("head"), (1, 0, 0)
    for i, (first, _, joint, *_rest) in enumerate(PIECES if grown else ()):
        rows = slice(first, PIECES[i + 1][0] if i + 1 < len(PIECES) else len(points))
        if joint in ("neck", "stump"):
            # The neck hands over from chest to skull, a little earlier at the back. Its raw end stays with the chest.
            level = np.full(len(points[rows]), NECK[STUMP][1]) if joint == "stump" else points[rows, 1]
            share = np.interp(level, [0.60, 0.62, 0.637, 0.652, 0.668], [0.0, 0.2, 0.45, 0.72, 1.0])
            order = np.where(share > 0.5, 1, 0)
            pair = np.array([names.index("torso"), names.index("head")])
            nearest[rows] = np.column_stack([pair[order], pair[1 - order], np.full(len(share), names.index("hip"))])
            weights[rows] = np.column_stack([np.where(order, share, 1 - share), np.where(order, 1 - share, share), 0 * share])
        elif joint:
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
    ends = {name: (PIECES[i][0], PIECES[i][1] + offset, PIECES[i + 1][1] + offset) for name, i in RAW_ENDS}
    (Path(__file__).resolve().parents[2] / ".cache/assets/figures/inf.alpha-suit.raw.json").write_text(json.dumps(ends))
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

    left, upper, side = LID
    taken[: (upper + side - old) // cell + 2, : (left + side) // cell + 2] = True
    v, u = np.mgrid[0:side, 0:side]
    texture[upper : upper + side, left : left + side] = lid((u.ravel() + 0.5) / side, (v.ravel() + 0.5) / side).reshape(side, side, 3)

    order = sorted((i for i, piece in enumerate(PIECES) if type(piece[4]) is tuple), key=lambda i: -PIECES[i][4][1])
    spots = {i: room(*PIECES[i][4]) for i in order}
    for i, (_, start, _, painter, size) in enumerate(PIECES):
        end = PIECES[i + 1][1] if i + 1 < len(PIECES) else first + total
        rows = slice(start + offset, end + offset)
        # The reverse of a sheet shares the chart of its face.
        owner = i if type(size) is tuple else i - 1 if size is None else max(j for j in spots if j < i and PIECES[j][3] is painter)
        w, h = PIECES[owner][4]
        x, y = spots[owner]
        corners = uv[rows].copy()
        uv[rows] = (corners * [w - 1, h - 1] + 0.5 + [x, y]) / [width, -height] + [0, 1]
        if owner != i:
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
