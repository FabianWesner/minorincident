"""The infected elephant's fitted scan with a friendly face (x forward, y up, z to its right).

Uses ../skin.inf.elephant/shape.py. New here: the jaw is lifted to a smile with a tongue in it, thick blunt tusks, soft
lids without the heavy brow, an open trunk tip with two nostrils, and combed hair on the crown.
"""

import numpy as np
from scipy.spatial import cKDTree
from shape import (
    BALL, BODY, EYE, GAZE, GUM, HAIR, IVORY, JAW, LID, TUSK, along, ease, hang_trunk, hinge, normals, rounded, surface, thin, tube,
)

NOSE, TONGUE, PALATE = 7, 8, 9
# Shorter and blunter than the infected one's.
TUSKS = np.array([
    [1.74, 1.99, 0.35, 0.05], [1.79, 1.88, 0.37, 0.096], [1.865, 1.73, 0.392, 0.112], [1.99, 1.59, 0.392, 0.106],
    [2.18, 1.54, 0.365, 0.088], [2.35, 1.555, 0.325, 0.075], [2.48, 1.625, 0.285, 0.06], [2.53, 1.69, 0.265, 0.036], [2.542, 1.71, 0.26, 0.0],
])
JAW_JOINT, LIFT = np.array([1.5, 1.95]), 0.42
# Middle of the trunk's open end and the way it faces.
TIP, FACING = np.array([2.34, 3.11, 0.0]), np.array([0.96, 0.28, 0.0])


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
                a, b = 0.076 * c, s * (0.037 if s > 0 else 0.039)
                height = np.sqrt(max(BALL**2 - a * a - b * b, 0)) + 0.002
                at = eye + front * a + up * b + gaze * height
            else:
                reach, rise = ((0.092, 0.012 + 0.018 * fold), (0.135, 0.006 + 0.012 * fold), (0.21, -0.012))[ring - 1]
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


def nose(sides=12):
    """A soft round disc on the end of the trunk, hollowed towards the nostrils."""
    way = FACING / np.linalg.norm(FACING)
    rows = [(-0.17, 0.11), (-0.06, 0.138), (0.01, 0.153), (0.05, 0.137), (0.058, 0.106), (0.036, 0.055), (0.03, 0)]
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
    tuft = (x < -1.55) & (y < 0.95) & (side < 0.25)
    out, row = [], 0
    for where, count, long, broad, dark in ((crown, 104, (0.24, 0.42), 0.01, 0), (tuft, 42, (0.14, 0.26), 0.014, 1)):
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
            lift = rng.uniform(0.08, 0.36, (count, 1))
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
        ear = dense[:, names.index("earL")] + dense[:, names.index("earR")]
        # Front and back of an ear open out together.
        points = spread(points, ear[cKDTree(points).query(points, k=14)[1]].mean(1))
    extra = []
    for side in (-1, 1):
        rows = TUSKS.copy()
        rows[:, 2] *= side
        if lod:
            rows = rows[[0, 2, 4, 6, 8]] if lod == 1 else rows[[1, 4, 8]]
            rows[:, 3] *= (1, 1.15, 1.3)[lod]
        extra.append((*tube(rows, (10, 4, 3)[lod]), "head", IVORY))
        if lod == 0:
            # A fold of skin grips the tusk where it leaves the cheek.
            rows = np.array([[1.72, 1.98, 0.27, 0.07], [*(TUSKS[1, :3] - [0, 0, 0.025]), 0.112], [*(TUSKS[1, :3] * 0.6 + TUSKS[2, :3] * 0.4), 0.118], [*(TUSKS[1, :3] * 0.36 + TUSKS[2, :3] * 0.64), 0.112], [*(TUSKS[1, :3] * 0.28 + TUSKS[2, :3] * 0.72), 0.085]])
            extra.append((*tube(rows * [1, 1, side, 1], 10), "head", GUM))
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
        points, faces, uv = thin(points, faces, uv, budget - sum(len(e[1]) for e in extra) - grown)
    kinds = np.zeros(len(faces), int)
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
    # The open end of the trunk is one soft disc.
    disc = np.unique(faces[kinds == NOSE])
    if len(disc):
        way = FACING / np.linalg.norm(FACING)
        off = points[used][disc] - TIP
        level = np.clip((0.15 - np.linalg.norm(np.cross(off, way), axis=1)) / 0.05, 0, 1) * (off @ way > 0.02)
        shade[disc] += (way - shade[disc]) * level[:, None]
    if custom is not None:
        shade[-len(custom):] = custom
    print("elephant lod", lod, np.bincount(kinds).tolist(), len(faces))
    return points[used], faces, uv, indices[used], weights[used], kinds, shade, tint
