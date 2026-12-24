"""Body of the bloated infected, authored on the rig's rest joints.

Head, arms with hands, and feet are closed distance-field sculpts; trunk, trousers and
sleeves are lofted cloth around them. Every piece carries its own weights, so nothing tears
when an arm or a foot turns. Game metres at rest: x forward, y up, z to the figure's right.
"""

import fast_simplification
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

SHIRT, HEM, TROUSERS, LEG, SLEEVE, ARM, FOOT, HEAD, HAIR, LOCK, TOOTH, GUM, TONGUE, EYE, NECK = range(15)
# The clips hang both arms this much further out than the rig's rest joints (see carriage.ts),
# which puts the shoulder pivot under the sleeve instead of deep inside the trunk.
SPREAD = 0.13


# ------------------------------------------------------------------ distance fields


def cone(a, b, ra, rb, k=0.02):
    a, b = np.array(a, float), np.array(b, float)
    axis = b - a
    length = max(axis @ axis, 1e-9)

    def fn(p):
        t = np.clip((p - a) @ axis / length, 0, 1)
        return np.linalg.norm(p - a - t[:, None] * axis, axis=1) - (ra + (rb - ra) * t)

    return fn, k


def ball(c, r, k=0.03):
    c, r = np.array(c, float), np.array(r, float)

    def fn(p):
        q = p - c
        k0 = np.linalg.norm(q / r, axis=1)
        return k0 * (k0 - 1) / np.maximum(np.linalg.norm(q / (r * r), axis=1), 1e-9)

    return fn, k


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def field(p, add, cut=()):
    d = np.full(len(p), 9.0)
    for fn, k in add:
        d = smin(d, fn(p), k)
    for fn, k in cut:
        d = -smin(-d, fn(p), k)
    return d


def carve(add, cut, low, high, step):
    axes = [np.arange(a, b, step) for a, b in zip(low, high)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    d = field(grid.reshape(-1, 3), add, cut).reshape(grid.shape[:3])
    d = np.pad(d, 1, constant_values=1.0)
    v, f, _, _ = marching_cubes(d.astype(np.float32), 0.0, spacing=(step,) * 3)
    v = v + np.array(low) - step
    a, b, c = (v[f[:, k]] for k in range(3))
    if np.einsum("ij,ij->i", a, np.cross(b, c)).sum() < 0:
        f = f[:, ::-1]
    return v, f.astype(np.int64)


def reduce(v, f, count, focus=()):
    """Fewer triangles; focus spots (centre, radius, gain) are magnified, so they keep more."""
    moved = v.copy()
    for c, radius, gain in focus:
        away = v - c
        w = np.clip(1.6 - np.linalg.norm(away, axis=1) / radius, 0, 1)
        moved += away * ((gain - 1) * w)[:, None]
    for agg in range(3, 11):
        _, tris, steps = fast_simplification.simplify(moved.astype(np.float32), f.astype(np.int32), target_count=count, agg=agg, return_collapses=True)
        if len(tris) < count * 1.04:
            break
    points, tris, _ = fast_simplification.replay_simplification(v.astype(np.float32), f.astype(np.int32), steps)
    used, inverse = np.unique(tris, return_inverse=True)
    return np.asarray(points, float)[used], inverse.reshape(-1, 3)


# The head is sculpted level at one size, then enlarged and lifted about the neck: the clips bow it again.
GROWN, PIVOT, LIFT = 1.13, np.array([0.01, 1.235, 0.0]), 0.28
NOD = np.array([[np.cos(LIFT), np.sin(LIFT), 0], [-np.sin(LIFT), np.cos(LIFT), 0], [0, 0, 1]])


def enlarged(p):
    return PIVOT + (np.asarray(p, float) - PIVOT) @ NOD * GROWN


def reduced(p):
    return PIVOT + (np.asarray(p, float) - PIVOT) @ NOD.T / GROWN


def head(lod):
    add = [
        ball((0.015, 1.435, 0), (0.135, 0.125, 0.135)),
        ball((0.035, 1.325, 0), (0.12, 0.11, 0.168), 0.05),
        ball((0.065, 1.245, 0), (0.115, 0.06, 0.135), 0.035),
        ball((0.09, 1.325, 0), (0.075, 0.085, 0.095), 0.04),
        cone((-0.035, 1.20, 0), (-0.01, 1.34, 0), *((0.135, 0.125) if lod else (0.115, 0.12)), 0.04),
    ]
    cut = [ball((0.125, 1.320, 0), (0.095, 0.050, 0.066), 0.008)]
    for s in (-1, 1):
        add += [
            cone((0.133, 1.452, 0.022 * s), (0.101, 1.474, 0.105 * s), 0.026, 0.023, 0.018),
            ball((0.093, 1.383, 0.085 * s), (0.052, 0.04, 0.05), 0.03),
            ball((0.160, 1.394, 0.029 * s), (0.025, 0.019, 0.021), 0.01),
            cone((0.098, 1.40, 0.052 * s), (0.105, 1.30, 0.083 * s), 0.028, 0.026, 0.02),
            ball((-0.008, 1.402, 0.152 * s), (0.032, 0.040, 0.024), 0.012), ball((-0.024, 1.408, 0.167 * s), (0.020, 0.036, 0.013), 0.008), ball((0.004, 1.357, 0.153 * s), (0.014, 0.021, 0.013), 0.012),
        ]
        lip = [(0.153, 1.376, 0), (0.147, 1.371, 0.040 * s), (0.120, 1.325, 0.077 * s), (0.126, 1.274, 0.050 * s), (0.139, 1.260, 0)]
        add += [cone(a, b, 0.0155, 0.0155, 0.012) for a, b in zip(lip, lip[1:])]
        cut += [ball((0.150, 1.426, 0.062 * s), (0.034, 0.027, 0.043), 0.01), ball((0.008, 1.397, 0.175 * s), (0.017, 0.028, 0.015), 0.006)]
    add += [cone((0.132, 1.44, 0), (0.172, 1.402, 0), 0.020, 0.030, 0.016)]
    # The hair is part of the skull's volume; its locks root on it.
    add += [ball((-0.035, 1.475, 0), (0.145, 0.115, 0.15), 0.012), ball((-0.075, 1.36, 0), (0.075, 0.12, 0.135), 0.03)]
    if lod:
        # Ears and sockets do not survive the reduction.
        ears = {id(p) for i in (9, 10, 11, 20, 21, 22) for p in [add[i]]}
        add, cut = [p for p in add if id(p) not in ears], cut[:1]
    return add, cut, (-0.24, 1.17, -0.22), (0.24, 1.62, 0.22), 0.0062


def arm(s, lod):
    at = lambda x, y, z: (x, y, (z - SPREAD) * s)
    elbow, wrist = at(0.04, 0.765, 0.515), at(0.095, 0.605, 0.505)
    add = [
        cone(at(0.01, 0.95, 0.46), elbow, 0.12, 0.146, 0.03),
        cone(elbow, at(0.075, 0.67, 0.512), 0.148, 0.124, 0.04),
        cone(at(0.075, 0.67, 0.512), wrist, 0.124, 0.080, 0.03),
        ball(at(0.112, 0.54, 0.498), (0.096, 0.080, 0.062), 0.025),
    ]
    if lod:
        add += [ball(at(0.115, 0.46, 0.48), (0.08, 0.075, 0.045), 0.03), cone(at(0.17, 0.56, 0.48), at(0.20, 0.48, 0.45), 0.036, 0.03, 0.02)]
    z = sorted((at(0, 0, 0.28)[2], at(0, 0, 0.70)[2]))
    return add, (), (-0.16, 0.34, z[0]), (0.29, 1.06, z[1]), 0.0066


def unit(v):
    return np.asarray(v, float) / np.linalg.norm(v)


def fingers(b, side, s, held):
    """Four fat, half closed fingers and a thumb, round to the tip."""
    at = lambda x, y, z: (x, y, (z - SPREAD) * s)
    jobs = []
    for x, long, r in ((0.036, 0.86, 0.0300), (0.087, 1.0, 0.0325), (0.139, 1.02, 0.0325), (0.187, 0.92, 0.0300)):
        jobs.append(([at(x, 0.530, 0.498), at(x + 0.003, 0.515 - 0.066 * long, 0.508), at(x + 0.005, 0.515 - 0.090 * long, 0.481), at(x + 0.005, 0.515 - 0.092 * long, 0.446)], (r * 0.96, r * 1.08, r * 1.00, r * 0.62)))
    jobs.append(([at(0.128, 0.610, 0.492), at(0.214, 0.546, 0.462), at(0.236, 0.490, 0.424), at(0.232, 0.466, 0.402)], (0.042, 0.044, 0.038, 0.021)))
    for path, radii in jobs:
        rings = tube(path, radii, 6)
        b.loft(ARM, rings, [held(c) for c in path], caps=(False, True))
        b.v[-1] = (np.array(b.v[-1]) + unit(np.subtract(path[-1], path[-2])) * radii[-1] * 0.55).tolist()


def toes(s):
    return [((0.232, 0.058, 0.146 * s), 0.055), ((0.258, 0.044, 0.226 * s), 0.0385), ((0.244, 0.042, 0.288 * s), 0.0365),
            ((0.214, 0.040, 0.343 * s), 0.035), ((0.172, 0.038, 0.390 * s), 0.0335)]


def foot(s, lod):
    top = (0.29, 0.096) if lod == 0 else (0.17, 0.10)
    add = [
        cone((-0.03, top[0], 0.235 * s), (-0.045, 0.10, 0.24 * s), top[1], 0.122 if lod else 0.098, 0.04),
        # The calf runs up into the thigh inside the trouser leg: a bent knee never shows its end.
        cone((-0.02, 0.45, 0.205 * s), (-0.028, 0.24, 0.232 * s), 0.125, 0.112 if lod else 0.100, 0.05),
        ball((-0.135, 0.07, 0.24 * s), (0.085, 0.078, 0.102), 0.05),
        ball((0.015, 0.055, 0.25 * s), (0.165, 0.075, 0.128), 0.05),
        cone((-0.01, 0.13, 0.24 * s), (0.15, 0.055, 0.235 * s), 0.095, 0.06, 0.05),
    ]
    if lod:
        add += [ball((0.14, 0.045, 0.25 * s), (0.12, 0.05, 0.13), 0.03)]
    else:
        # The ball of the foot; the toes are pieces of their own (toe_pieces).
        add += [cone((0.105, 0.062, 0.165 * s), (0.075, 0.048, 0.350 * s), 0.062, 0.046, 0.03), cone((0.165, 0.060, 0.150 * s), (0.118, 0.044, 0.355 * s), 0.056, 0.037, 0.035)]
    z = sorted((0.03 * s, 0.44 * s))
    return add, (), (-0.26, -0.05, z[0]), (0.31, 0.60, z[1]), 0.0068


def toe_pieces(b, side, s):
    for (x, y, z), r in toes(s):
        root = (x - 0.105, y + 0.004, 0.25 * s + (z - 0.25 * s) * (0.86 if z * s < 0.3 else 0.78))
        path = [root, (x - r * 0.10, y, z), (x + r * 0.52, y - 0.002, z), (x + r * 0.92, y - 0.005, z)]
        radii, n = (r * 0.86, r * 1.05, r * 0.92, r * 0.50), 9
        if r < 0.05:
            path, radii, n = [root, (x + r * 0.05, y, z), (x + r * 0.78, y - 0.005, z)], (r * 0.84, r * 1.06, r * 0.66), 7
        rings = np.array(tube(path, radii, n))
        rings[:, :, 1] = np.maximum(rings[:, :, 1], 0.0)
        b.loft(FOOT, rings, [[("foot" + side, 1.0)]] * len(path), caps=(False, True))
        b.v[-1][0] += r * 0.10


# ------------------------------------------------------------------ cloth


class Body:
    def __init__(self, rest):
        self.names = list(rest)
        self.v, self.f, self.part, self.ids, self.w = [], [], [], [], []
        self.normal, self.strand, self.twins, self.ends, self.zone, self.swell = {}, {}, [], {}, [], 0

    def add(self, part, verts, faces, influences):
        """influences: per vertex a list of (bone name, weight)."""
        base = len(self.v)
        self.v += np.asarray(verts, float).tolist()
        for row in influences:
            row = sorted(row, key=lambda r: -r[1])[:3]
            total = sum(w for _, w in row)
            ids = [self.names.index(n) for n, _ in row]
            self.ids.append(ids + [ids[0]] * (3 - len(ids)))
            self.w.append([w / total for _, w in row] + [0.0] * (3 - len(row)))
        self.f += (np.asarray(faces) + base).tolist()
        self.part += [part] * len(faces)
        self.zone += [0] * len(faces)
        return base

    def loft(self, part, rings, influences, caps=(False, False)):
        """Join equal rings; influences is one list per ring. Faces point out of the tube."""
        rings = np.asarray(rings, float)
        m, n = rings.shape[:2]
        faces = []
        for j in range(m - 1):
            for i in range(n):
                a, b = j * n + i, j * n + (i + 1) % n
                faces += [(a, b, b + n), (a, b + n, a + n)]
        verts = rings.reshape(-1, 3).tolist()
        each = lambda j: influences[j] if isinstance(influences[j][0], list) else [influences[j]] * n
        rows = [row for j in range(m) for row in each(j)]
        for on, row in zip(caps, (0, m - 1)):
            if on:
                verts.append(rings[row].mean(0).tolist())
                rows.append(each(row)[0])
                for i in range(n):
                    a, b = row * n + i, row * n + (i + 1) % n
                    faces.append((len(verts) - 1, b, a) if row == 0 else (len(verts) - 1, a, b))
        pts = np.array(verts)
        score = 0.0
        for a, b, c in faces[: (m - 1) * n * 2]:
            j = min(a, b, c) // n
            axis = (rings[j].mean(0) + rings[min(j + 1, m - 1)].mean(0)) / 2
            score += np.cross(pts[b] - pts[a], pts[c] - pts[a]) @ ((pts[a] + pts[b] + pts[c]) / 3 - axis)
        if score < 0:
            faces = [(a, c, b) for a, b, c in faces]
        return self.add(part, verts, faces, rows)


def sliced_through(b, kinds, side, middle, axis, hold=None, snap=0.012):
    """Part the surface where a limb can be cut off. Both sides keep corners of their own, so the lost piece takes
    no triangle of the kept one along. hold: a bone that may not lead any corner on the kept side."""
    middle, axis = np.array(middle, float), np.array(axis, float)
    axis /= np.linalg.norm(axis)
    mine = lambda f, p: p in kinds and sum(b.v[i][2] for i in f) * side > 0
    height = lambda i: float((np.array(b.v[i]) - middle) @ axis)
    faces, part, zone = b.f, b.part, b.zone
    b.f, b.part, b.zone = [], [], []
    for i in {i for f, p in zip(faces, part) if mine(f, p) for i in f}:
        if abs(height(i)) < snap:
            b.v[i] = (np.array(b.v[i]) - axis * height(i)).tolist()
    low, cuts = {}, {}

    def copy(i):
        if i not in low:
            b.v.append(list(b.v[i])), b.ids.append(list(b.ids[i])), b.w.append(list(b.w[i]))
            low[i] = len(b.v) - 1
            b.twins.append((i, low[i]))
        return low[i]

    def between(i, j):
        key = (min(i, j), max(i, j))
        if key not in cuts:
            t = height(i) / (height(i) - height(j))
            b.v.append((np.array(b.v[i]) * (1 - t) + np.array(b.v[j]) * t).tolist())
            row = {}
            for k, share in ((i, 1 - t), (j, t)):
                for bone, w in zip(b.ids[k], b.w[k]):
                    row[bone] = row.get(bone, 0) + w * share
            row = sorted(row.items(), key=lambda r: -r[1])[:3]
            total = sum(w for _, w in row)
            b.ids.append([r[0] for r in row] + [row[0][0]] * (3 - len(row)))
            b.w.append([r[1] / total for r in row] + [0.0] * (3 - len(row)))
            cuts[key] = len(b.v) - 1
        return cuts[key]

    for f, p, near in zip(faces, part, zone):
        h = [height(i) for i in f] if mine(f, p) else [-1]
        if max(h) < 1e-6:
            b.f.append(f), b.part.append(p), b.zone.append(near)
            continue
        for sign in (-1, 1):
            shape = []
            for k in range(3):
                i, j, a, c = f[k], f[(k + 1) % 3], h[k] * sign, h[(k + 1) % 3] * sign
                if a > -1e-6:
                    shape.append(copy(i) if sign > 0 and abs(a) <= 1e-6 else i)
                if a * c < 0 and min(abs(a), abs(c)) > 1e-6:
                    m = between(i, j)
                    shape.append(copy(m) if sign > 0 else m)
            if len(shape) < 3 or max(abs(height(i)) for i in shape) < 1e-6:
                continue
            for k in range(1, len(shape) - 1):
                b.f.append([shape[0], shape[k], shape[k + 1]]), b.part.append(p), b.zone.append(near + (sign > 0))
    if hold:
        bone = b.names.index(hold)
        for i in {i for f, p in zip(b.f, b.part) if mine(f, p) for i in f}:
            if height(i) > 0.003 or bone not in b.ids[i]:
                continue
            share = sum(w for k, w in zip(b.ids[i], b.w[i]) if k == bone)
            if share > 0.32 and share < 1:
                b.w[i] = [w * (0.32 / share if k == bone else 0.68 / (1 - share)) for k, w in zip(b.ids[i], b.w[i])]
                order = np.argsort([-w for w in b.w[i]])
                b.ids[i], b.w[i] = [b.ids[i][k] for k in order], [b.w[i][k] for k in order]


def tube(path, radii, n, rag=0.0, seed=1, folds=0.0):
    """Rings around a polyline; the last ring frays along the axis, folds ripple the radius."""
    path = np.asarray(path, float)
    rng = np.random.default_rng(seed)
    t = np.arange(n) * 2 * np.pi / n
    rings = []
    for i, (centre, r) in enumerate(zip(path, radii)):
        axis = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        axis /= np.linalg.norm(axis)
        side = np.cross(axis, [1.0, 0, 0])
        side /= np.linalg.norm(side)
        front = np.cross(side, axis)
        r = r * (1 + folds * (rng.random(n) - 0.5) * (0 < i < len(path)))
        ring = centre + (np.cos(t) * r)[:, None] * front + (np.sin(t) * r)[:, None] * side
        if rag and i == len(path) - 1:
            ring = ring + axis * ((rng.random(n) * 1.1 + (np.arange(n) % 2) * 0.35 + 0.4 * (rng.random(n) > 0.72)) * rag)[:, None]
        rings.append(ring)
    return rings


# Trunk profile: height, front, back, half width.
TRUNK = np.array([
    (0.48, 0.24, -0.29, 0.31), (0.55, 0.345, -0.385, 0.405), (0.65, 0.40, -0.43, 0.445), (0.75, 0.405, -0.42, 0.455),
    (0.86, 0.375, -0.385, 0.44), (0.96, 0.345, -0.33, 0.42), (1.05, 0.33, -0.29, 0.41), (1.13, 0.315, -0.27, 0.40),
    (1.20, 0.285, -0.255, 0.37), (1.27, 0.23, -0.235, 0.30), (1.33, 0.15, -0.19, 0.19),
])


def oval_ring(y, front, back, half, n, grow=1.0):
    t = np.arange(n) * 2 * np.pi / n
    c, s = np.cos(t), np.sin(t)
    k = 2 / 2.3
    return np.column_stack([np.sign(c) * abs(c) ** k * np.where(c > 0, front, -back) * grow, np.full(n, float(y)), np.sign(s) * abs(s) ** k * half * grow])


def trunk_ring(y, n, grow=1.0):
    front, back, half = (float(PchipInterpolator(TRUNK[:, 0], TRUNK[:, k])(np.clip(y, 0.48, 1.33))) for k in (1, 2, 3))
    return oval_ring(y, front, back, half, n, grow)


def trunk(b, lod):
    n = [28, 8, 6][lod]
    ys = [[0.505, 0.575, 0.65, 0.74, 0.82, 0.90, 0.99, 1.08, 1.17, 1.22, 1.28, 1.33], [0.57, 0.75, 1.0, 1.24], [0.57, 0.85, 1.22]][lod]
    # The belly hangs from the torso and only leans on the hips: a bent back lifts it whole.
    # Its rear stays closer to the seat.
    def lean(ring):
        rows = []
        for x, y, _ in np.vstack([ring]):
            hip = (0.34 + 0.34 * step(0.05, -0.25, x)) * (1 - step(0.56, 0.84, y))
            # The front of the collar gives way to the chin when the head tips back.
            chin = 0.46 * step(1.04, 1.17, y) * step(-0.02, 0.12, x)
            rows.append([("torso", 1 - hip - chin), ("hip", hip), ("head", chin)])
        return rows

    rings = [trunk_ring(y, n) for y in ys]
    if lod == 0:
        # Heavy cloth: shallow folds, a sagging front.
        for ring in rings[:-2]:
            a = np.arctan2(ring[:, 2], ring[:, 0])
            ring[:] = ring * (1 + 0.012 * np.sin(5 * a + ring[:, 1] * 19) + 0.008 * np.sin(9 * a - ring[:, 1] * 31))[:, None] * [1, 0, 1] + ring * [0, 1, 0]
    for ring in rings:
        # The collar dips in front, below the chin.
        ring[:, 1] -= 0.125 * np.clip((ring[:, 1] - 1.12) / 0.2, 0, 1) * np.clip(ring[:, 0] / 0.12, 0, 1)
        ring[:, 1] += 0.02 * np.clip(ring[:, 0] / 0.12, 0, 1) * (ring[:, 1] > 1.10) * np.sin(ring[:, 2] * 38 + 1)
    # Its lid sinks behind the edge: an open jaw never looks onto it.
    rings[-1][:, 1] -= 0.045 * np.clip(rings[-1][:, 0] / 0.10, 0, 1)
    rings[-1][:, 0] = np.minimum(rings[-1][:, 0], 0.095)
    rings[0][:, 1] -= 0.02 * (rings[0][:, 0] > 0.1)
    b.loft(SHIRT, rings, [lean(r) for r in rings], caps=(True, True))
    if lod < 2:
        # The hem follows the belly under its curve: lying on his back he shows no open skirt.
        top, low = trunk_ring(0.62, n, 1.016), trunk_ring(0.515, n, 1.05)
        if lod == 0:
            rng = np.random.default_rng(5)
            # The rags hang below the belly, over the waistband.
            rags = low.copy()
            rags[:, 1] += -0.046 + rng.random(n) * 0.030 - 0.034 * (rng.random(n) > 0.72)
            frayed(b, HEM, [top, low, rags], [lean(top), lean(low), lean], 5)
        else:
            b.loft(HEM, [low, top], [lean(low), lean(top)])
    # The seat and waistband rise inside the belly and close between the thighs.
    rows = [(0.305, 0.09, -0.17, 0.13), (0.40, 0.155, -0.225, 0.27), (0.52, 0.235, -0.325, 0.375), (0.70, 0.24, -0.24, 0.31)]
    far = (0.60, 0.275, -0.34, 0.36)
    rows = [rows, [rows[0], (0.50, 0.225, -0.355, 0.375), (0.70, 0.24, -0.22, 0.30)], [rows[0], far]][lod]
    b.loft(TROUSERS, [oval_ring(*r, n) for r in rows], [[("hip", 1.0)]] * len(rows), caps=(True, False))


def frayed(b, part, rings, weights, seed, caps=(False, False)):
    """A sleeve of cloth whose last ring ends in narrow rags, two to every segment."""
    n = len(rings[0])
    base = b.loft(part, rings[:-1], weights[:-1], caps=caps)
    top, end = base + (len(rings) - 2) * n, np.asarray(rings[-1])
    rng = np.random.default_rng(seed)
    fine = np.empty((2 * n, 3))
    # No two notches sit alike between their rags.
    lean = (0.24 + 0.52 * rng.random(n))[:, None]
    fine[::2], fine[1::2] = end, end * (1 - lean) + np.roll(end, -1, 0) * lean
    # Rags hang in groups of unlike length; every second corner is the notch between two.
    around = np.arange(2 * n) * np.pi / n
    fine[:, 1] += 0.012 + 0.012 * np.sin(3 * around + seed) + 0.007 * np.sin(7 * around + 2 * seed)
    fine[1::2, 1] += 0.024 * rng.random(n) ** 2 - 0.010 * (rng.random(n) > 0.6)
    # Long stretches are only worn; here and there a torn strip hangs far down.
    fine[::2, 1] -= 0.003 + 0.016 * rng.random(n) + 0.020 * (rng.random(n) > 0.74)
    faces, last = [], weights[-1](fine) if callable(weights[-1]) else [weights[-1]] * (2 * n)
    for i in range(n):
        a, c, e, m, g = top + i, top + (i + 1) % n, len(b.v) + 2 * i, len(b.v) + 2 * i + 1, len(b.v) + 2 * ((i + 1) % n)
        faces += [(a, e, m), (a, m, c), (c, m, g)]
    pts = np.vstack([b.v, fine])
    p, q, r = pts[np.array(faces)].transpose(1, 0, 2)
    if (np.cross(q - p, r - p) * ((p + q + r) / 3 - end.mean(0)) * [1, 0, 1]).sum() < 0:
        faces = [f[::-1] for f in faces]
    b.add(part, fine, np.array(faces) - len(b.v), last)


def legs(b, lod):
    n = [23, 5, 4][lod]
    for side, s in (("L", -1), ("R", 1)):
        leg, shin = "leg" + side, "shin" + side
        path = [(-0.02, 0.60, 0.195 * s), (0.0, 0.47, 0.205 * s), (-0.012, 0.362, 0.216 * s), (-0.022, 0.285, 0.226 * s), (-0.028, 0.220, 0.233 * s), (-0.028, 0.162, 0.238 * s)]
        radii = [0.185, 0.216, 0.204, 0.198, 0.199, 0.206]
        weights = [[("hip", 0.7), (leg, 0.3)], [(leg, 0.9), ("hip", 0.1)], [(leg, 0.55), (shin, 0.45)], [(shin, 0.92), (leg, 0.08)], [(shin, 0.97), ("foot" + side, 0.03)], [(shin, 0.82), ("foot" + side, 0.18)]]
        keep = [range(6), (0, 2, 5), (0, 5)][lod]
        rings = tube([path[i] for i in keep], [radii[i] for i in keep], n)
        if not lod:
            for j, ring in enumerate(rings):
                away = ring - path[j]
                a = np.arctan2(away[:, 2] * s, away[:, 0])
                # Straight heavy cloth: shallow hanging pleats, deepest at the hem.
                deep = (0, 0.020, 0.032, 0.046, 0.056, 0.066)[j]
                ring[:] = path[j] + away * (1 + deep * np.sin(6 * a + 0.8 * j + s) + 0.6 * deep * np.sin(11 * a - 1.3 * j))[:, None]
                # The legs stand apart below the crotch.
                gap = (0, 0, 0.022, 0.034, 0.044, 0.050)[j]
                if gap:
                    ring[:, 2] = s * np.maximum(ring[:, 2] * s, gap + 0.006 * np.sin(9 * a))
            # The knee ring lies on the cut.
            rings[2][:, 1] = 0.362
        if lod:
            b.loft(LEG, rings, [weights[i] for i in keep])
        else:
            frayed(b, LEG, rings, [weights[i] for i in keep], 7 + s)


def sleeves(b, lod):
    n = [18, 5, 4][lod]
    for side, s in (("L", -1), ("R", 1)):
        upper, fore = "arm" + side, "foreArm" + side
        path = [(-0.01, 1.06, (0.225 - SPREAD) * s), (-0.006, 1.076, (0.305 - SPREAD) * s), (0.0, 1.052, (0.372 - SPREAD) * s), (0.007, 1.0, (0.42 - SPREAD) * s),
                (0.015, 0.93, (0.462 - SPREAD) * s), (0.03, 0.835, (0.495 - SPREAD) * s)]
        # Four corners look wider than the round sleeve: the farthest tier draws them in.
        radii = [r * (1, 0.93, 0.80)[lod] for r in (0.12, 0.155, 0.176, 0.182, 0.175, 0.172)]
        weights = [[("torso", 0.75), (upper, 0.25)], [(upper, 0.60), ("torso", 0.40)], [(upper, 0.86), ("torso", 0.14)]] + [[(upper, 1.0)]] * 2 + [[(upper, 0.75), (fore, 0.25)]]
        keep = [range(6), (0, 3, 5), (1, 5)][lod]
        rings = tube([path[i] for i in keep], [radii[i] for i in keep], n, 0.0 if lod else 0.030, 17 + s, 0.0 if lod else 0.012)
        if not lod:
            for j, ring in enumerate(rings[1:], 1):
                away = ring - path[j]
                a = np.arctan2(away[:, 1] + away[:, 2] * s, away[:, 0])
                # The torn end stands off the arm, but not into the belly.
                away *= 1 + (0, 0, 0, 0, 0.03, 0.11)[j] * np.clip(0.4 + away[:, 2:] * s / 0.12, 0, 1)
                ring[:] = path[j] + away * (1 + (0.008 + 0.006 * j) * np.sin(5 * a + 1.3 * j) + 0.008 * np.sin(8 * a - j))[:, None]
        if lod:
            b.loft(SLEEVE, rings, [weights[i] for i in keep], caps=(True, False))
        else:
            frayed(b, SLEEVE, rings, [weights[i] for i in keep], 11 + s, caps=(True, False))


# ------------------------------------------------------------------ pieces in the mouth, hair


def mouth(b, lod):
    rigid = [("head", 1.0)]
    if lod:
        return
    for y, up, count, half, front in ((1.372, -1, 8, 0.060, 0.143), (1.268, 1, 8, 0.054, 0.121)):
        for i in range(count):
            u = (i + 0.5) / count * 2 - 1
            z = half * u
            x = front - 0.030 * u * u
            edge = y - up * 0.0 - (0.020 * u * u if up < 0 else -0.016 * u * u)
            w = half / count * 0.88
            # Fangs beside the middle; towards the corners both rows get short, so they never meet.
            long = (0.028 if up < 0 else 0.016) * (1 + 0.20 * ((i * 5) % 3 - 1)) * (1.3 if i in (2, 5) else 1) * (1 - 0.42 * u * u)
            rings = [[(x + d, edge + up * h, z - q), (x + d, edge + up * h, z + q), (x - d, edge + up * h, z + q), (x - d, edge + up * h, z - q)]
                     for h, q, d in ((-0.010, w, 0.010), (long * 0.7, w * 0.95, 0.008), (long, w * 0.6, 0.004))]
            b.loft(TOOTH, rings, [rigid] * 3, caps=(False, True))
        # The gum the row stands in.
        arch = np.linspace(-1, 1, 7)
        rings = []
        for u in arch:
            t = np.arange(4) * np.pi / 2
            rings.append(np.column_stack([front - 0.002 - 0.030 * u * u + np.cos(t) * 0.0145, y - (0.020 if up < 0 else -0.016) * u * u - up * (0.004 if up < 0 else 0.005) + np.sin(t) * (0.017 if up < 0 else 0.014), np.full(4, half * 1.12 * u)]))
        b.loft(GUM, rings, [rigid] * 7, caps=(True, True))
    # A dark throat behind the teeth: a head thrust forward never shows the chest through its open jaw.
    t = np.arange(8) * np.pi / 4
    rim = np.column_stack([np.full(8, 0.098), 1.320 + np.sin(t) * 0.051, np.cos(t) * 0.067])
    b.add(GUM, np.vstack([rim, [[0.080, 1.322, 0]]]), [(8, (i + 1) % 8, i) for i in range(8)], [rigid] * 9)
    rings = []
    for x, half, thick, y in ((0.040, 0.034, 0.012, 1.280), (0.075, 0.040, 0.012, 1.286), (0.102, 0.032, 0.009, 1.284), (0.114, 0.014, 0.005, 1.280)):
        t = np.arange(8) * np.pi / 4
        rings.append(np.column_stack([np.full(8, x), y + np.sin(t) * thick, np.cos(t) * half]))
    b.loft(TONGUE, rings, [rigid] * 4, caps=(False, True))


def eyes(b, lod):
    """Two equal almond eyes, slanting in towards the nose."""
    n, rows = [10, 5, 4][lod], [4, 2, 2][lod]
    grow = [0.74, 1.25, 1.7][lod]
    for s in (-1, 1):
        rings = []
        for k in range(rows):
            a = k / rows * np.pi / 2
            t = np.arange(n) * 2 * np.pi / n
            z, y = np.cos(t) * 0.037 * np.cos(a) * grow, np.sin(t) * (0.0245 - 0.006 * abs(np.cos(t))) * np.cos(a) * grow
            rings.append(np.column_stack([(0.1195 if lod == 0 else 0.130 + 0.004 * lod) + np.sin(a) * 0.014 - 0.25 * z * s, 1.425 + y + 0.2 * z * s, 0.062 * s + z]))
        b.loft(EYE, rings, [[("head", 1.0)]] * rows, caps=(False, True))


def hairline(p):
    """Height above which the skull carries hair: low at the nape, high over the brow."""
    side = np.clip((np.abs(p[..., 2]) - 0.075) / 0.06, 0, 1)
    return np.interp(p[..., 0], [-0.1, -0.05, 0.0, 0.05, 0.09, 0.14], [1.27, 1.33, 1.43, 1.485, 1.513, 1.53]) - side * 0.02


def flow_at(p):
    """Combing direction: from the brow up, back and over to the figure's right."""
    p = np.atleast_2d(p)
    front = np.clip((p[:, 0] + 0.02) / 0.1, 0, 1)
    side = np.clip(p[:, 2] / 0.12, -1, 1)
    d = np.column_stack([-0.9 + 0.4 * front, 0.22 * front - 0.75 * np.clip(-p[:, 0] / 0.1, 0, 1) - 0.55 * np.abs(side), 0.45 * side + 0.95 * front])
    return d / np.linalg.norm(d, axis=1, keepdims=True)


def locks(b, skull, normals, rng):
    """Flat tapered strands lying on the hair and curling off at the tips. They light like the head."""
    out = skull - [0, 1.42, 0]
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    where = np.flatnonzero(((normals * out).sum(1) > 0.6) & (skull[:, 1] > hairline(skull) + 0.004) & (skull[:, 0] < 0.115) & ((np.abs(skull[:, 2]) < 0.142) | (skull[:, 1] > 1.46)))
    chosen = [where[skull[where, 0].argmax()]]
    away = np.linalg.norm(skull[where] - skull[chosen[0]], axis=1)
    while len(chosen) < 55:
        k = away.argmax()
        chosen.append(where[k])
        away = np.minimum(away, np.linalg.norm(skull[where] - skull[where[k]], axis=1))
    # None hangs loose under an ear.
    jobs = [(skull[i], normals[i], None) for i in chosen if not (skull[i, 1] < 1.42 and abs(skull[i, 2]) > 0.115)]
    # A fringe that falls over the brow.
    for z, drop in ((0.112, 0.095), (0.092, 0.060), (0.072, 0.048), (0.050, 0.052), (0.030, 0.060), (0.008, 0.066), (-0.018, 0.048), (-0.045, 0.042), (-0.075, 0.050)):
        i = where[np.linalg.norm(skull[where] - [0.09, 1.53, z], axis=1).argmin()]
        jobs.append((skull[i], normals[i], np.array([0.55, -1.0, 0.45]) * drop / 0.08))
    for root, n, fall in jobs:
        flow = (flow_at(root)[0] + rng.uniform(-0.17, 0.17, 3)) if fall is None else fall
        flow = flow - n * (flow @ n)
        flow /= np.linalg.norm(flow)
        front = root[0] > 0.02
        long = rng.uniform(0.12, 0.19) if fall is None else 0.085 * np.linalg.norm(fall)
        tip = root + flow * long
        if fall is None and tip[1] < 1.38 and abs(tip[2]) > 0.10:
            long *= 0.45
        # Most locks lie in the sweep; some roll up and flick off at the end.
        loose = fall is None and rng.random() < 0.17
        lift = (rng.uniform(0.024, 0.038) if loose else rng.uniform(0.008, 0.021)) * (1.25 if front else 0.8) if fall is None else 0.016
        width = rng.uniform(0.019, 0.033) if fall is None else 0.014
        across = np.cross(n, flow)
        curl = rng.choice([-1, 1]) * rng.uniform(0.012, 0.045)
        rings, rows = [], 4 if loose or fall is not None else 3
        for k in range(rows):
            t = k / rows
            rise = lift * np.sin(np.pi * min(1.0, 0.62 * t + 0.08)) if fall is None else lift * t**0.8
            centre = root - n * (0.012 * (k == 0) if fall is None else 0.0) + flow * long * t * (1 - 0.12 * t) + n * rise + across * curl * np.sin(2.6 * t)
            r = width * (0.70 + 1.15 * t - 1.45 * t * t)
            rings.append([centre + across * r, centre + n * r * 0.60, centre - across * r])
        tip = root + flow * long * 0.98 + n * (lift * (1.25 if loose else 0.25) if fall is None else lift * 0.95 - 0.012) + across * curl * 0.35
        verts = [p for ring in rings for p in ring] + [tip]
        # No strand runs through an ear.
        if (np.linalg.norm((np.array(verts) * [1, 1, np.sign(root[2])] - [-0.008, 1.392, 0.172]) / [0.050, 0.066, 0.046], axis=1) < 1).any():
            continue
        faces = []
        for k in range(rows - 1):
            for i in range(3):
                j = (i + 1) % 3
                a, c = k * 3 + i, k * 3 + j
                faces += [(a, c, c + 3), (a, c + 3, a + 3)]
        last = 3 * (rows - 1)
        faces += [(last + i, last + (i + 1) % 3, len(verts) - 1) for i in range(3)]
        pts = np.array(verts)
        a, c, d = pts[np.array(faces)].transpose(1, 0, 2)
        inside = np.repeat([np.mean(rings[k], axis=0) for k in range(rows)], [6] * (rows - 1) + [3], axis=0)
        outward = (np.cross(c - a, d - a) * ((a + c + d) / 3 - inside)).sum() >= 0
        out = faces if outward else [f[::-1] for f in faces]
        base = b.add(LOCK, verts, out, [[("head", 1.0)]] * len(verts))
        seed = rng.random(2)
        for i in range(len(verts)):
            # Along the strand, across it, and which strand of the picture it copies.
            b.strand[base + i] = (min(i // 3, rows) / rows, (1.0, 0.0, -1.0)[i % 3] if i < 3 * rows else 0.0, *seed)
            b.normal[base + i] = n @ NOD


# ------------------------------------------------------------------ assembly


def vertex_normals(points, faces):
    n = np.zeros_like(points)
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    for k in range(3):
        np.add.at(n, faces[:, k], cross)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def step(a, b, x):
    t = float(np.clip((x - a) / (b - a), 0, 1))
    return t * t * (3 - 2 * t)


def shading_normals(b, drawn=None):
    """Vertex normals with the few authored ones. drawn: the near body standing idle."""
    plain, faces, part = np.array(b.v), np.array(b.f), np.array(b.part)
    points = built(b)
    out = vertex_normals(points, faces)
    if b.twins:
        # No shading line where a limb can part.
        one, two = np.array(b.twins).T
        both = out[one] + out[two]
        out[one] = out[two] = both / np.maximum(np.linalg.norm(both, axis=1, keepdims=True), 1e-9)
    of = lambda *kinds: np.unique(faces[np.isin(part, kinds)])
    # Locks light half like the head they lie on: no pale outline around every strand.
    for i, n in b.normal.items():
        mixed = out[i] * 0.45 + n * 0.75 + [0, 0.25, 0]
        out[i] = mixed / np.linalg.norm(mixed)
    if drawn is not None:
        # The sleeve swells out of the shirt: no shading edge runs round the shoulder.
        for s in (-1, 1):
            shirt, arm = (np.array([i for i in of(kind) if drawn[i, 2] * s > 0.15 and drawn[i, 1] > 0.75]) for kind in (SHIRT, SLEEVE))
            lit = {}
            for mine, other, kind, weight in ((arm, shirt, SHIRT, 0.75), (shirt, arm, SLEEVE, 0.45)):
                far = outside(b, drawn, drawn[mine], kind, s)
                away, pick = cKDTree(drawn[other]).query(drawn[mine], k=4)
                w = 1 / (away + 0.02)
                n = (out[other][pick] * w[:, :, None]).sum(1) / w.sum(1)[:, None]
                share = weight * np.clip(1 - np.maximum(far, 0) / 0.11, 0, 1)[:, None]
                lit[weight] = mine, out[mine] * (1 - share) + n * share
            for mine, n in lit.values():
                out[mine] = n / np.linalg.norm(n, axis=1, keepdims=True)
    # The underside of belly, hem and seat would catch the rim light from every side.
    rows = of(SHIRT, HEM, TROUSERS)
    around = points[rows] * [1, 0, 1]
    around /= np.maximum(np.linalg.norm(around, axis=1, keepdims=True), 1e-6)
    low = np.clip(-out[rows][:, 1:2] * 1.2, 0, 0.6)
    hem = np.isin(rows, of(HEM))[:, None] * 0.6
    n = out[rows] * (1 - np.maximum(low, hem)) + around * np.maximum(low, hem)
    out[rows] = n / np.linalg.norm(n, axis=1, keepdims=True)
    # The jaw's underside is no black slab when the head tips back.
    q = reduced(plain)
    rows = of(HEAD)
    rows = rows[(q[rows, 1] < 1.26) & (q[rows, 0] > 0.0)]
    share = np.clip((1.26 - q[rows, 1:2]) / 0.05, 0, 1) * 0.65
    n = out[rows] * (1 - share) + np.array([0.9, 0.1, 0]) * share
    out[rows] = n / np.linalg.norm(n, axis=1, keepdims=True)
    rows = of(NECK)
    n = out[rows] * 0.6 + np.array([0.4, 0.5, 0])
    out[rows] = n / np.linalg.norm(n, axis=1, keepdims=True)
    # Inside the mouth everything faces its opening.
    rows = of(HEAD)
    rows = rows[(np.abs(ball((0.125, 1.320, 0), (0.095, 0.050, 0.066))[0](q[rows])) < 0.013) & (q[rows, 0] < 0.155) & (q[rows, 0] > 0)]
    out[rows] = NOD[0]
    return out


def sliced(v, levels, n, turn=0.0):
    """Far bodies: rings around a finished limb at the given heights."""
    t = np.arange(n) * 2 * np.pi / n + turn
    way = np.column_stack([np.cos(t), np.sin(t)])
    rings = []
    for y in levels:
        near = v[np.argsort(np.abs(v[:, 1] - y))[:60]][:, [0, 2]]
        centre = (near.min(0) + near.max(0)) / 2
        reach = ((near - centre) @ way.T).max(0)
        flat = centre + way * reach[:, None]
        rings.append(np.column_stack([flat[:, 0], np.full(n, y), flat[:, 1]]))
    return rings


def tufts(b, v, normals, lod):
    """Far hair: a few spikes that keep the tousled outline."""
    for d in ((0.5, 1, 0.1), (0.2, 1, 0.7), (0.2, 1, -0.7), (-0.5, 1, 0), (0.0, 0.4, 1), (0.0, 0.5, -1), (-1, 0.7, 0.6), (-1, 0.7, -0.6), (-1, 0.1, 0))[:: 2 * lod - 1]:
        i = (v @ np.array(d)).argmax()
        flow = flow_at(v[i])[0]
        across = np.cross(normals[i], flow)
        across /= np.linalg.norm(across)
        root = v[i] - normals[i] * 0.02
        verts = [root - flow * 0.045, root + flow * 0.02 + across * 0.05, root + flow * 0.02 - across * 0.05, root + flow * 0.10 + normals[i] * 0.075]
        faces = [(0, 1, 3), (1, 2, 3), (2, 0, 3)]
        a, c, e = (np.array(verts[k]) for k in faces[0])
        if np.cross(c - a, e - a) @ across < 0:
            faces = [f[::-1] for f in faces]
        b.add(LOCK, verts, faces, [[("head", 1.0)]] * 4)


# Where build.py closes a lost forearm, hand and shin with a raw end.
CUTS = {"foreArm": ((ARM,), (0.035, 0.800, 0.380), (0.10, -1, 0)), "hand": ((ARM,), (0.092, 0.612, 0.375), (0.15, -1, 0)), "shin": ((LEG, FOOT), (-0.022, 0.362, 0.215), (0, -1, 0))}


def wounds(lod):
    """Wounds on the trunk: the surface they lie on, their middle, the way they face and their radius."""
    out = {"head": ((SHIRT, NECK), (0.0, 1.240, 0), (0.55, 1, 0), 0.115)}
    for side, k in (("L", -1), ("R", 1)):
        out["arm" + side] = ((SHIRT,), (0.0, 1.042, k * 0.436), (0, 0.22, k), 0.150)
        out["leg" + side] = ((TROUSERS,), (-0.025, 0.352, k * 0.199), (0, -0.80, k * 0.6), 0.150)
    return {} if lod else out


def laid_on(points, faces, middle, axis, radius, n=9, level=False):
    """Three torn rings and a middle, pressed on the outermost surface along the axis. level: the neck's, rising out of the collar."""
    axis = unit(axis)
    u = unit(np.cross(axis, [0, 0, 1] if abs(axis[2]) < 0.9 else [1, 0, 0]))
    v = np.cross(axis, u)
    flat = (points - middle) @ np.column_stack([u, v, axis])
    a, b, c = flat[faces].transpose(1, 0, 2)
    det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)

    def height(x, y):
        # The highest spot nearby, so nothing between the corners pokes through.
        return max(spot(x + dx, y + dy) for dx, dy in ((0, 0), (0.022, 0), (-0.022, 0), (0, 0.022), (0, -0.022)))

    def spot(x, y):
        s = ((x - a[:, 0]) * (c[:, 1] - a[:, 1]) - (y - a[:, 1]) * (c[:, 0] - a[:, 0])) / det
        t = ((b[:, 0] - a[:, 0]) * (y - a[:, 1]) - (b[:, 1] - a[:, 1]) * (x - a[:, 0])) / det
        on = (np.minimum(s, t) > -1e-6) & (s + t < 1 + 1e-6)
        z = a[:, 2] + s * (b[:, 2] - a[:, 2]) + t * (c[:, 2] - a[:, 2])
        return z[on & (z > -0.16) & (z < 0.16)].max(initial=-9)

    out = []
    turn = np.arange(n) * 2 * np.pi / n
    base = height(0, 0)
    base = 0.0 if base < -1 else base
    for share, lift in ((1.0, -0.014), (0.82, 0.010), (0.34, 0.016)):
        for i, w in enumerate(turn):
            r = radius * share * (1 + 0.11 * np.sin(i * 2.4 + 9 * middle[1]) + 0.08 * np.sin(i * 4.1))
            x, y = r * np.cos(w), r * np.sin(w)
            z = height(x, y)
            # Past the edge of the body the rim curls down round it.
            z = base - 0.03 * share if z < -1 else max(z, base - (0.07 if share == 1 else 0.012))
            if level:
                z, lift = 0.0, {1.0: -0.045, 0.82: 0.012, 0.34: 0.020}[share]
            out.append(middle + u * x + v * y + axis * (z + lift))
    out.append(middle + axis * (0.040 if level else base + 0.034))
    return np.array(out)


# Everything above is laid out, and painted, on a leaner figure. The game draws it with this build.
OUTWARD, LIFTED, SMALLER = 0.045, 0.022, 0.92


def stature(p, part, hump=0.060):
    """Heavier build: a wide belly hanging over high trousers, raised shoulders around a broad flat-haired head."""
    p = np.array(p, float)
    x, y, z = p.T.copy()
    side, wide = np.sign(z), np.abs(z)
    s = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    raised = np.where(y < 0.95, 0.95 - (0.95 - y) * 0.85, y)
    if part in (SHIRT, HEM, TROUSERS):
        belly = s(0.45, 0.66, y) * s(1.12, 0.80, y)
        crotch = s(0.38, 0.50, y) if part == TROUSERS else 1
        high = hump * s(1.0, 1.2, y) * s(0.14, 0.30, np.hypot(np.minimum(x, 0) * 0.9, z)) * s(0.22, 0.02, x)
        p[:, 0] = x * np.where(x > 0, 1 + 0.13 * belly, 1)
        p[:, 1] = y + (raised - y) * crotch + high
        p[:, 2] = z * (1 + 0.05 + 0.07 * belly)
    elif part == LEG:
        # The hem rides up over the ankle and closes in on it; the knee pushes the cloth out.
        low, knee = s(0.34, 0.16, y), s(0.22, 0.34, y) * s(0.50, 0.39, y)
        p[:, 0] = -0.028 + (x + 0.028) * (1 - 0.17 * low + 0.12 * knee * (x > 0))
        p[:, 1] = y + (raised - y) * s(0.38, 0.50, y) + 0.056 * low
        p[:, 2] = side * (0.238 + (wide - 0.238) * (1 - 0.13 * low))
    elif part in (SLEEVE, ARM):
        p[:, 1], p[:, 2] = y + LIFTED, z + np.where(side == 0, 1, side) * OUTWARD
    elif part == FOOT:
        # Long high feet under the hem, the big toe above the others; the calf inside the trousers stays.
        low, toe = s(0.30, 0.13, y), s(0.14, 0.20, x)
        big = toe * s(0.206, 0.190, wide)
        p[:, 0] = -0.03 + (x + 0.03) * (1 - 0.10 * low) + big * (x - 0.20) * 0.16
        p[:, 1] = y * (1 + low * (0.33 - 0.20 * (toe - big) - 0.02 * big))
        p[:, 2] = side * (0.24 + (wide - 0.24) * (1 - 0.03 * low) + big * (wide - 0.165) * 0.22)
    else:
        q = reduced(p)
        out = np.abs(q[:, 2])
        jowl = s(1.41, 1.28, q[:, 1])
        q[:, 2] *= 1 + (0.17 * s(0.060, 0.15, out) + 0.05) * s(1.56, 1.42, q[:, 1]) + 0.11 * jowl * s(0.03, 0.12, out)
        # The jaw hangs: a taller roar.
        q[:, 1] -= 0.20 * np.maximum(1.335 - q[:, 1], 0) * s(-0.05, 0.05, q[:, 0]) * s(1.13, 1.20, q[:, 1])
        q[:, 1] = np.where(q[:, 1] > 1.50, 1.50 + (q[:, 1] - 1.50) * 0.74, q[:, 1])
        # Sunk between the shoulders.
        p = PIVOT + (enlarged(q) - PIVOT) * SMALLER + [0.008, -0.016, 0]
    return p


def built(b):
    """The drawn corners of an assembled body."""
    out = np.array(b.v, float)
    faces, part = np.array(b.f), np.array(b.part)
    for kind in np.unique(part):
        # Hair and scalp share corners and the same rule.
        rows = np.unique(faces[part == kind])
        out[rows] = stature(np.array(b.v)[rows], kind, 0.060 if b.strand else 0.030)
    return out + b.swell


def shoulders(b, drawn, turn, k=0.17):
    """Shirt and sleeves swell towards each other where they meet, like one cloth over the shoulder: moves at rest.
    drawn: the body standing idle, turn: how each corner is turned there."""
    faces, part = np.array(b.f), np.array(b.part)
    normal, move = vertex_normals(drawn, faces), np.zeros_like(drawn)
    for s in (-1, 1):
        spots = {kind: np.array([i for i in np.unique(faces[part == kind]) if drawn[i, 2] * s > 0.12 and drawn[i, 1] > 0.80]) for kind in (SHIRT, SLEEVE)}
        for mine, other in ((SHIRT, SLEEVE), (SLEEVE, SHIRT)):
            at = spots[mine]
            far = np.maximum(outside(b, drawn, drawn[at], other, s), 0)
            share = np.clip(1 - far / k, 0, 1)
            theirs = normal[spots[other]][cKDTree(drawn[spots[other]]).query(drawn[at])[1]]
            way = normal[at] + theirs * share[:, None] * 0.8
            way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-6)
            # Lower down the arm hangs free beside the belly.
            high = np.array([step(0.88, 1.04, y) for y in drawn[at, 1]])
            move[at] = np.einsum("vji,vj->vi", turn[at], way * (k / 4 * share**2 * high)[:, None])
    # Corners that part at a cut stay together.
    for one, two in b.twins:
        move[two] = move[one]
    return move


def outside(b, drawn, points, kind, side):
    """How far points lie in front of the surface of a part on one side; negative inside it."""
    faces = np.array(b.f)[np.array(b.part) == kind]
    faces = faces[drawn[faces].mean(1)[:, 2] * side > 0]
    mix = np.array([(i, j, 6 - i - j) for i in range(7) for j in range(7 - i)]) / 6
    spots = np.einsum("km,fmd->fkd", mix, drawn[faces]).reshape(-1, 3)
    a, c, e = drawn[faces].transpose(1, 0, 2)
    n = np.cross(c - a, e - a)
    n = np.repeat(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12), len(mix), 0)
    away, pick = cKDTree(spots).query(points, k=1)
    return away * np.where(((points - spots[pick]) * n[pick]).sum(1) > 0, 1, -1)


def assemble(rest, lod):
    b = Body(rest)
    trunk(b, lod)
    legs(b, lod)
    sleeves(b, lod)
    v, f = carve(*head(lod))
    face = [((0.13, 1.37, 0), 0.13, 1.9)] + ([((0.0, 1.397, 0.172 * s), 0.05, 1.7) for s in (-1, 1)] if lod == 0 else [])
    v, f = reduce(v, f, [960, 114, 45][lod], face)
    rows = []
    for p in v:
        t = step(1.19, 1.27, p[1])
        if lod == 0:
            # Jaw and chin are bone: only the nape bends.
            t = max(t, step(0.02, 0.07, p[0]) * step(1.165, 1.195, p[1]))
        rows.append([("head", t), ("torso", 1 - t)])
    centre = v[f].mean(1)
    hair = (centre[:, 1] > hairline(centre) - (0.035 if lod == 2 else 0)) & ((np.abs(centre[:, 2]) < 0.152) | (centre[:, 1] > 1.446) | (centre[:, 0] < -0.05))
    start = b.add(HEAD, v, f, rows)
    first = len(b.part) - len(f)
    for i in np.flatnonzero(hair):
        b.part[first + i] = HAIR
    if lod == 0:
        locks(b, v, vertex_normals(v, f), np.random.default_rng(4))
    else:
        tufts(b, v, vertex_normals(v, f), lod)
    mouth(b, lod)
    eyes(b, lod)
    if lod == 0:
        # A neck under the rigid jaw, from inside the collar up into the skull.
        path = [(0.004, 1.09, 0), (0.030, 1.165, 0), (0.010, 1.215, 0), (-0.02, 1.250, 0)]
        b.loft(NECK, tube(path, (0.168, 0.160, 0.130, 0.09), 10), [[("torso", 1.0)], [("torso", 0.8), ("head", 0.2)], [("torso", 0.35), ("head", 0.65)], [("head", 1.0)]])
    b.v[start:] = enlarged(b.v[start:]).tolist()
    for side, s in (("L", -1), ("R", 1)):
        v, f = carve(*arm(s, lod))
        fist = (0.13, 0.48, (0.48 - SPREAD) * s)

        def held(p):
            e, w = step(0.80, 0.67, p[1]), step(0.665, 0.565, p[1])
            return [("arm" + side, 1 - e), ("foreArm" + side, e * (1 - w)), ("hand" + side, e * w)]

        def parted(name, snap=0.012):
            kinds, middle, axis = CUTS[name]
            first = len(b.twins)
            sliced_through(b, kinds, s, middle * np.array([1, 1, s]), axis, name + side if name == "hand" else None, snap)
            shown = {i for f, p in zip(b.f, b.part) if p == kinds[0] for i in f}
            b.ends[name + side] = [b.v[i] for i, _ in b.twins[first:] if i in shown]

        def stood(p):
            t, k = step(0.09, 0.225, p[1]), step(0.27, 0.43, p[1])
            return [("foot" + side, 1 - t), ("shin" + side, t * (1 - k)), ("leg" + side, t * k)]

        if lod:
            rings = sliced(v, [(0.90, 0.74, 0.612, 0.42), (0.90, 0.612, 0.42)][lod - 1], 6 - lod)
            b.loft(ARM, rings, [held(r[0]) for r in rings], caps=(False, True))
            parted("hand", 0.03)
            v, f = carve(*foot(s, lod))
            rings = sliced(v, [(0.34, 0.12, 0.055, 0.0), (0.34, 0.06, 0.0)][lod - 1], 6 - lod)
            b.loft(FOOT, rings, [stood(r[0]) for r in rings], caps=(False, True))
            continue
        v, f = reduce(v, f, 170, [(fist, 0.11, 1.3)])
        b.add(ARM, v, f, [held(p) for p in v])
        fingers(b, side, s, held)
        v, f = carve(*foot(s, lod))
        v, f = reduce(v, f, 170)
        v[:, 1] = np.maximum(v[:, 1], 0)
        b.add(FOOT, v, f, [stood(p) for p in v])
        toe_pieces(b, side, s)
        for name in CUTS:
            parted(name)
    return b
