"""Authored infected lion: a distance-field body and face sculpted on the rig's rest joints, a mane of layered curved
locks, authored teeth, claws and tail, and an atlas painted in 3D from the target picture.

Run by build.py with the 3dpipeline Python: sculpt.py <blueprint.json> <out prefix> <atlas pattern>.
Game metres: x forward, y up, z to the figure's right. Writes <out prefix>.lodN.json and the atlases.
"""

from pathlib import Path
import json
import sys

import fast_simplification
import numpy as np
import xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

from strokes import mix, noise, raster, seen_from, smooth

HERE = Path(__file__).resolve().parent
SIZE = [1024, 512, 256]
# Triangles of the reduced body and jaw per LOD.
BODY, JAW = [2040, 408, 204], [280, 54, 24]
STRIP = 0.2  # share of the atlas height, at its bottom, that holds the hair and small panels
UNDER = 0.45  # texel share of the coat the mane hides
HAIR = 8  # hair panels side by side: six mane tones from deep to sunlit, the white beard, the tail
NECK = (0.468, 0.843)  # the joint of the head
EAR = (0.582, 1.036, 0.252)  # the middle of an ear, set back into the mane
v = lambda *a: np.array(a, float)
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)

# --------------------------------------------------------------------------- distance field


class Prim:
    def __init__(self, bone, k, lo, hi, fn):
        self.bone, self.k, self.lo, self.hi, self.fn = bone, k, lo, hi, fn


def cone(bone, a, b, ra, rb, k=0.05, flat=1.0):
    """Tapered capsule; `flat` widens it along z."""
    s = v(1, 1, flat)
    a, b = v(*a) / s, v(*b) / s
    axis = b - a

    def fn(p):
        q = p / s
        t = np.clip((q - a) @ axis / max(axis @ axis, 1e-9), 0, 1)
        return np.linalg.norm(q - a - t[:, None] * axis, axis=1) - (ra + (rb - ra) * t)

    r = max(ra, rb)
    return Prim(bone, k, (np.minimum(a, b) - r) * s, (np.maximum(a, b) + r) * s, fn)


def ball(bone, c, r, k=0.05, pitch=0.0, yaw=0.0):
    """Ellipsoid, pitched about z (positive raises the front) and turned about x (positive drops the +z end)."""
    c, r = v(*c), v(*r)
    cs, sn, cy, sy = np.cos(pitch), np.sin(pitch), np.cos(yaw), np.sin(yaw)
    turn = np.array([[cs, sn, 0], [-sn, cs, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, cy, -sy], [0, sy, cy]])

    def fn(p):
        q = (p - c) @ turn.T
        k0, k1 = np.linalg.norm(q / r, axis=1), np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-9)

    return Prim(bone, k, c - r.max(), c + r.max(), fn)


PAWS = {"FL": (0.548, -0.268), "FR": (0.592, 0.268), "BL": (-0.565, -0.262), "BR": (-0.565, 0.262)}
TOES = ((-0.077, -0.022, 0.037), (-0.027, 0.008, 0.041), (0.025, 0.008, 0.041), (0.073, -0.020, 0.037))


SPREAD = 1.36  # how far the big toes stand apart


def paw(name, bone):
    x, z = PAWS[name]
    s = np.sign(z)
    parts = [ball(bone, (x - 0.028, 0.074, z), (0.114, 0.084, 0.112), 0.03)]
    for dz, dx, r in TOES:
        parts.append(ball(bone, (x + 0.064 + dx, 0.058, z + dz * SPREAD * s), (0.070, r * 1.42, r * 1.06), 0.005))
    return parts


def body():
    lips = []
    add = [
        cone("hip", (-0.44, 0.735, 0), (-0.08, 0.725, 0), 0.170, 0.188, 0.08),
        cone("torso", (-0.08, 0.725, 0), (0.30, 0.745, 0), 0.188, 0.228, 0.08),
        ball("hip", (-0.47, 0.80, 0), (0.17, 0.115, 0.135), 0.06, -0.15),
        ball("torso", (0.20, 0.66, 0), (0.22, 0.19, 0.17), 0.06),
        cone("tail", (-0.61, 0.80, 0), (-0.76, 0.70, 0), 0.050, 0.036, 0.05),
        cone("tail", (-0.76, 0.70, 0), (-0.89, 0.52, 0), 0.036, 0.029, 0.03),
        cone("tail", (-0.89, 0.52, 0), (-1.00, 0.44, 0), 0.029, 0.027, 0.02),
        cone("tail", (-1.00, 0.44, 0), (-1.09, 0.47, 0), 0.030, 0.045, 0.02),
        # The mane's own mass, hidden under the locks: neck, crest, ruff and chest.
        ball("mane", (0.40, 0.90, 0), (0.29, 0.31, 0.285), 0.08),
        ball("mane", (0.52, 1.072, 0), (0.20, 0.150, 0.185), 0.08, -0.4),
        ball("mane", (0.53, 0.80, 0), (0.17, 0.26, 0.232), 0.07),
        ball("mane", (0.45, 0.60, 0), (0.17, 0.22, 0.175), 0.07),
        # Skull, brow, long muzzle.
        ball("head", (0.665, 0.965, 0), (0.150, 0.135, 0.158), 0.05),
        cone("head", (0.735, 1.000, 0), (0.865, 0.955, 0), 0.066, 0.040, 0.04, 1.25),
        cone("head", (0.76, 0.905, 0), (0.893, 0.902, 0), 0.062, 0.046, 0.035, 1.35),
        ball("head", (0.922, 0.938, 0), (0.032, 0.026, 0.044), 0.010),
    ]
    cut = []
    for s in (-1, 1):
        S = "L" if s < 0 else "R"
        front, back = PAWS["F" + S], PAWS["B" + S]
        add += [
            # One hard frown: heavy and low over the nose, rising to the temple.
            cone("head", (0.862, 0.980, s * 0.020), (0.832, 1.008, s * 0.070), 0.018, 0.022, 0.016),
            cone("head", (0.832, 1.008, s * 0.070), (0.755, 1.020, s * 0.118), 0.022, 0.020, 0.030),
            ball("head", (0.705, 0.905, s * 0.120), (0.080, 0.072, 0.055), 0.04),
            ball("head", (0.893, 0.886, s * 0.042), (0.050, 0.042, 0.040), 0.018),
            ball("head", (0.775, 0.945, s * 0.098), (0.045, 0.03, 0.03), 0.03),
            # The cheek runs down past the corner of the mouth and ends inside the jaw, so no flap hangs beside it.
            cone("head", (0.748, 0.880, s * 0.104), (0.738, 0.762, s * 0.056), 0.050, 0.030, 0.035),
            # The corner of the mouth: one skin from the upper lip down to the jaw.
            cone("head", (0.778, 0.866, s * 0.098), (0.752, 0.772, s * 0.062), 0.036, 0.028, 0.03),
            # Its flesh bulges between lip and mane.
            ball("head", (0.752, 0.830, s * 0.106), (0.036, 0.046, 0.030), 0.03),
            # Ears: thick cups at the edge of the mane.
            ball("head", (EAR[0] - 0.004, EAR[1], s * (EAR[2] - 0.004)), (0.036, 0.070, 0.068), 0.020, 0.25),
            cone("head", (EAR[0] - 0.03, EAR[1] - 0.03, s * 0.150), (EAR[0] - 0.012, EAR[1] - 0.01, s * 0.225), 0.055, 0.040, 0.02),
            ball("legF" + S, (0.315, 0.695, s * 0.170), (0.135, 0.175, 0.098), 0.06),
            cone("legF" + S, (0.336, 0.640, s * 0.205), (0.385, 0.400, s * 0.247), 0.128, 0.106, 0.05),
            ball("legF" + S, (0.35, 0.50, s * 0.252), (0.09, 0.12, 0.07), 0.05),
            # The upper arm bulges over the elbow, and the forearm under it.
            ball("legF" + S, (0.300, 0.545, s * 0.268), (0.075, 0.105, 0.062), 0.026, 0.25),
            ball("foreArm" + S, (0.425, 0.330, s * 0.292), (0.052, 0.095, 0.052), 0.024, 0.3),
            cone("foreArm" + S, (0.388, 0.395, s * 0.248), (front[0] - 0.065, 0.13, front[1]), 0.106, 0.089, 0.04),
            ball("legB" + S, (-0.475, 0.665, s * 0.145), (0.165, 0.205, 0.108), 0.06, 0.35),
            ball("legB" + S, (-0.400, 0.560, s * 0.232), (0.085, 0.135, 0.062), 0.024, 0.35),
            cone("legB" + S, (-0.455, 0.60, s * 0.178), (-0.385, 0.40, s * 0.226), 0.128, 0.082, 0.05),
            cone("shin" + S, (-0.395, 0.385, s * 0.230), (-0.605, 0.215, s * 0.250), 0.090, 0.068, 0.04),
            cone("shin" + S, (-0.612, 0.215, s * 0.250), (back[0] - 0.055, 0.10, back[1]), 0.067, 0.067, 0.03),
            *paw("F" + S, "pawF" + S),
            *paw("B" + S, "pawB" + S),
        ]
        # The lip rolls over the edge of that skin, from the upper lip round the corner to the jaw.
        lips += [
            cone("head", (0.862, 0.866, s * 0.078), (0.806, 0.846, s * 0.092), 0.013, 0.020, 0.012),
            cone("head", (0.806, 0.846, s * 0.092), (0.786, 0.808, s * 0.090), 0.020, 0.022, 0.012),
            cone("head", (0.786, 0.808, s * 0.090), (0.812, 0.776, s * 0.072), 0.022, 0.015, 0.012),
        ]
        cut += [
            ball("head", (0.838, 0.978, s * 0.088), (0.034, 0.020, 0.034), 0.012),
            ball("head", (EAR[0] + 0.039, EAR[1] + 0.002, s * (EAR[2] + 0.006)), (0.034, 0.049, 0.045), 0.010),
            ball("head", (0.945, 0.930, s * 0.024), (0.013, 0.008, 0.010), 0.004),
        ]
    # The open mouth: everything under the lips and ahead of the throat.
    cut.append(ball("head", (0.86, 0.785, 0), (0.195, 0.082, 0.078), 0.012))
    cut.append(ball("head", (0.92, 0.765, 0), (0.148, 0.093, 0.16), 0.012))
    return add, cut, lips


def lower_jaw():
    add = [
        cone("jaw", (0.66, 0.765, 0), (0.80, 0.755, 0), 0.052, 0.044, 0.03, 1.75),
        cone("jaw", (0.80, 0.755, 0), (0.885, 0.768, 0), 0.044, 0.034, 0.03, 1.45),
        ball("jaw", (0.892, 0.752, 0), (0.034, 0.044, 0.044), 0.02),
        # Lower lips run back into the corners of the mouth.
        *(cone("jaw", (0.800, 0.776, s * 0.070), (0.872, 0.780, s * 0.052), 0.016, 0.012, 0.012) for s in (-1, 1)),
        # The beard hangs from the chin.
        cone("jaw", (0.862, 0.735, 0), (0.885, 0.665, 0), 0.036, 0.013, 0.03, 1.3),
    ]
    return add, [ball("jaw", (0.80, 0.812, 0), (0.105, 0.036, 0.050), 0.012)]


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def field(points, prims, start=None, sign=1):
    d = np.full(len(points), 1.0) if start is None else start
    for pr in prims:
        near = np.flatnonzero(np.all((points > pr.lo - pr.k - 0.05) & (points < pr.hi + pr.k + 0.05), axis=1))
        if len(near):
            value = pr.fn(points[near])
            d[near] = smin(d[near], value, pr.k) if sign > 0 else -smin(-d[near], value, pr.k)
    return d


def distance(points, parts):
    """Masses, what is cut out of them, and what lies on the cut edge."""
    d = field(points, parts[1], field(points, parts[0]), -1)
    return field(points, parts[2], d) if len(parts) > 2 else d


def surface(parts, step):
    low = np.min([p.lo for p in parts[0]], 0) - 0.04
    high = np.max([p.hi for p in parts[0]], 0) + 0.04
    axes = [np.arange(a, b, step) for a, b in zip(low, high)]
    grid = distance(np.stack(np.meshgrid(*axes, indexing="ij"), -1).reshape(-1, 3), parts).reshape([len(a) for a in axes])
    points, faces, _, _ = marching_cubes(grid, 0.0, spacing=(step,) * 3)
    return outward(points + low, faces.astype(np.int64))


def outward(points, faces):
    a, b, c = points[faces].transpose(1, 0, 2)
    return points, faces if (a * np.cross(b, c)).sum() > 0 else faces[:, ::-1]


# Magnified for the reducer, which then spends its triangles there; the hidden mane core shrinks.
FOCUS = [((0.86, 0.94, 0), 0.20, 2.4), (EAR, 0.09, 1.3), ((*EAR[:2], -EAR[2]), 0.09, 1.3)] + [((x + 0.05, 0.05, z), 0.14, 1.65) for x, z in PAWS.values()] + [((0.80, 0.82, s * 0.085), 0.075, 1.9) for s in (-1, 1)]


def reduce(points, faces, count, focus):
    fine = points
    for strength in (3, 5, 7, 9, 11):
        moved = points.copy()
        for centre, radius, gain in focus:
            away = points - centre
            moved += away * ((gain - 1) * np.clip(2.2 - 2.2 * np.linalg.norm(away, axis=1) / (radius * 1.6), 0, 1))[:, None]
        _, _, collapses = fast_simplification.simplify(moved.astype(np.float32), faces.astype(np.int32), target_count=count, agg=strength, return_collapses=True)
        out, tris, _ = fast_simplification.replay_simplification(points.astype(np.float32), faces.astype(np.int32), collapses)
        used, tris = np.unique(tris, return_inverse=True)
        points, faces = np.asarray(out, float)[used], tris.reshape(-1, 3)
        # The replay can throw a point off the surface: bring it back to the sculpt.
        gap, near = cKDTree(fine).query(points)
        points[gap > 0.012] = fine[near[gap > 0.012]]
        if len(faces) <= count:
            break
    return points, faces


# --------------------------------------------------------------------------- authored pieces


class Mesh:
    def __init__(self):
        self.v, self.f, self.mat, self.bone, self.n, self.uv = [], [], [], [], [], []
        self.reach = {}  # how far out on its mane lock a vertex sits

    def add(self, points, faces, mat, bone, normals, uv=None):
        """`uv` per corner in atlas space; without it the piece is unwrapped."""
        base = len(self.v)
        self.v.extend(np.asarray(points, float))
        self.n.extend(np.asarray(normals, float))
        self.f.extend((np.asarray(faces) + base).tolist())
        self.mat.extend([mat] * len(points))
        self.bone.extend([bone] * len(points))
        self.uv.extend([None] * len(faces) if uv is None else list(uv))


def panel(i, u, t):
    """Atlas place on hair panel i: u across (0..1), t from root to tip."""
    return ((i + 0.06 + 0.88 * u) / HAIR, (0.03 + 0.94 * t) * STRIP * 0.8)


def swatch(i):
    """A flat place in the thin row above the hair panels: gum, tongue, tooth, claw."""
    return ((i + 0.5) / 8, STRIP * 0.9)


def lock(mesh, root, out, flow, length, width, tone, bone="mane", rows=4, bend=0.0, sweep=0.12, hook=0.0, skip=0.0):
    """One curved tapered lock with a raised ridge. `bend` waves it sideways, `sweep` lifts its middle off the
    coat, `hook` curls its tip outward, `skip` leaves out the first part of its panel."""
    side = unit(np.cross(out, flow))
    shape = lambda t: root + flow * length * t + out * length * (sweep * np.sin(np.pi * t * 0.9) + hook * t * t) + side * length * bend * np.sin(2.3 * np.pi * t)
    points, normals, tris, uvs = [], [], [], []
    for k in range(rows):
        t = k / rows
        w = width * (0.62 + 1.5 * t - 1.05 * t * t) * (1 - t ** 3.5) / 2
        c = shape(t) - out * (0.03 * (1 - t) if k == 0 else 0)
        points += [c + side * w, c + out * w * 0.30, c - side * w]
        normals += [unit(out * 0.85 + side * 0.53), out, unit(out * 0.85 - side * 0.53)]
    points.append(shape(1.0))
    normals.append(unit(out + flow * 0.4))
    us = (0.0, 0.5, 1.0)
    for k in range(rows):
        a, t0, t1 = 3 * k, skip + (1 - skip) * k / rows, skip + (1 - skip) * (k + 1) / rows
        for i, j in ((0, 1), (1, 2), (2, 0)):
            ui, uj = (us[i], us[j]) if j else (1.0, 0.0)
            if k == rows - 1:
                tris.append((a + i, a + j, len(points) - 1))
                uvs.append([panel(tone, ui, t0), panel(tone, uj, t0), panel(tone, 0.5, 1)])
            else:
                tris += [(a + i, a + j, a + 3 + j), (a + i, a + 3 + j, a + 3 + i)]
                uvs += [[panel(tone, ui, t0), panel(tone, uj, t0), panel(tone, uj, t1)], [panel(tone, ui, t0), panel(tone, uj, t1), panel(tone, ui, t1)]]
    p = np.array(points)
    first = np.cross(p[1] - p[0], p[4] - p[0]) @ (out + side)
    if first < 0:
        tris = [t[::-1] for t in tris]
        uvs = [u[::-1] for u in uvs]
    mesh.add(points, tris, "lock", bone, normals, uvs)


def tress(mesh, root, out, flow, length, width, tone, bone="mane", rows=6, bend=0.0, sweep=0.10, hook=0.0, hull=None, closed=False, lift=None, curl=0.0, free=0.0, loft=0.075):
    """A lock of the mane: one soft S that turns with its own curve, fullest near the root and drawn out to a fine
    point. It is lit mostly like the mass it lies on (`hull`), so neighbours melt together. `lift(points)`, the distance from that mass, keeps it from
    standing off by more than `free`; `curl` turns the tip aside. Only a lifted one gets a back."""
    side = unit(np.cross(out, flow))
    curve = lambda t: root + flow * length * t + out * length * (sweep * np.sin(np.pi * t * 0.9) + hook * t * t) + side * length * (bend * np.sin(1.75 * np.pi * t) + curl * t ** 3)

    def shape(t):
        c = curve(t)
        if not lift:
            return c
        d = lift(c[None])[0]
        # A crown lock (`free`) also keeps clear of the mass it arches over, the lighter ones on top.
        low = min(0, d - 0.028 * np.sin(np.pi * max(t, 0) ** 0.8) - 0.010 - 0.006 * tone - free * t ** 3) if free and t else 0
        return c - hull(c) * (max(0, d - 0.6 * loft - (loft + free) * t) + low)

    # Where the mass falls away under a lock, the lock ends; drawn after it, its tip would hang as a string.
    while lift and not free and length > 0.1 and np.linalg.norm(np.diff([shape(k / rows) for k in range(rows + 1)], axis=0), axis=1).max() > 1.45 * length / rows:
        length *= 0.9
    # Nor may the tip leap off its lock where the mass turns away under it.
    before, last, end = shape((rows - 2) / rows), shape((rows - 1) / rows), shape(1.0)
    if np.linalg.norm(end - last) > 1.3 * length / rows or unit(end - last) @ unit(last - before) < 0.55:
        end = last + unit(unit(last - before) + 0.3 * unit(end - last)) * length / rows
    points, normals, tris, uvs = [], [], [], []
    for k in range(rows + 1):
        t = k / rows
        c = end if k == rows else shape(t) - out * (0.03 if k == 0 else 0)
        along = unit(shape(t + 0.02) - shape(t - 0.02))
        s = unit(np.cross(out, along))
        o = unit(np.cross(along, s))
        # A lock is domed along its length too. Lit like a flat sheet it stood edge-on to the view and took the pale rim light.
        lit = unit(o + (hull(c) if hull else o) + along * [1, 0.35, 1] * (1.0 * t - 1.1 * (1 - t) * smooth(0.50, 0.68, root[0])) * (bone == "mane"))
        if k == rows:
            points.append(c)
            normals.append(lit)
            break
        w = width * 0.70 * (t + 0.14) ** 0.45 * (1 - t) ** 1.05
        points += [c + s * w - o * w * 0.18, c + o * w * 0.26, c - s * w - o * w * 0.18]
        normals += [unit(lit + s * 0.34), lit, unit(lit - s * 0.34)]
    us, end, back = (0.0, 0.5, 1.0), 3 * rows, {}

    def rear(i):
        """The back of a lock is lit like the mass behind it; with the front's light it glowed pale from behind."""
        if i not in back:
            back[i] = len(points)
            points.append(points[i])
            normals.append(unit(1.4 * hull(points[i]) - normals[i]))
        return back[i]

    for k in range(rows):
        a, t0, t1 = 3 * k, k / rows, (k + 1) / rows
        # On the mass only the outer half can be seen from behind.
        for i, j in ((0, 1), (1, 2), (2, 0))[: 3 if closed and (not lift or k >= rows // 2 - (2 if free > 0.01 else 1)) else 2]:
            ui, uj = (us[i], us[j]) if j else (1.0, 0.0)
            if k == rows - 1:
                tris.append((a + i, a + j, end))
                uvs.append([panel(tone, ui, t0), panel(tone, uj, t0), panel(tone, 0.5, 1)])
            else:
                tris += [(a + i, a + j, a + 3 + j), (a + i, a + 3 + j, a + 3 + i)]
                uvs += [[panel(tone, ui, t0), panel(tone, uj, t0), panel(tone, uj, t1)], [panel(tone, ui, t0), panel(tone, uj, t1), panel(tone, ui, t1)]]
            if j == 0 and bone == "mane":
                last = 1 if k == rows - 1 else 2
                tris[-last:] = [tuple(rear(q) for q in tri) for tri in tris[-last:]]
    p = np.array(points)
    if np.cross(p[1] - p[0], p[4] - p[0]) @ (out + side) < 0:
        tris = [t[::-1] for t in tris]
        uvs = [u[::-1] for u in uvs]
    mesh.reach.update({len(mesh.v) + i: (i // 3) / rows for i in range(end + 1)} | {len(mesh.v) + new: (old // 3) / rows for old, new in back.items()} if bone == "mane" else {})
    mesh.add(points, tris, "lock", bone, normals, uvs)


def peg(mesh, base, tip, radius, where, bone, sides=5, lean=(0, 0, 0)):
    """A tooth or claw: a curved cone without a base."""
    base, tip = v(*base), v(*tip)
    axis = tip - base
    a = unit(np.cross(axis, v(0.2, 0.1, 1)))
    b = unit(np.cross(axis, a))
    points, normals = [], []
    for t, r in ((0, radius), (0.55, radius * 0.68)) if any(lean) else ((0, radius),):
        for q in np.arange(sides) * 2 * np.pi / sides:
            d = a * np.cos(q) + b * np.sin(q)
            points.append(base + axis * t + v(*lean) * np.sin(np.pi * t) + d * r)
            normals.append(d)
    points.append(tip)
    normals.append(unit(axis))
    tris = []
    for ring in range(len(points) // sides - 1 if any(lean) else 0):
        for i in range(sides):
            j = (i + 1) % sides
            tris += [(i, j, sides + j), (i, sides + j, sides + i)]
    start = len(points) - 1 - sides
    tris += [(start + i, start + (i + 1) % sides, len(points) - 1) for i in range(sides)]
    p = np.array(points)
    if np.cross(p[tris[0][1]] - p[tris[0][0]], p[tris[0][2]] - p[tris[0][0]]) @ normals[0] < 0:
        tris = [t[::-1] for t in tris]
    mesh.add(points, tris, "peg", bone, normals, [[swatch(where)] * 3] * len(tris))


def fangs(mesh):
    """The four canines of the middle tier, stout enough to survive its distance."""
    for s in (-1, 1):
        peg(mesh, (0.900, 0.880, s * 0.046), (0.912, 0.788, s * 0.044), 0.021, 2, "head", 4)
        peg(mesh, (0.880, 0.765, s * 0.036), (0.892, 0.846, s * 0.038), 0.018, 2, "jaw", 4)


def graded(i, t):
    """A place on a swatch that runs from its deep tone (0) to its light one (1)."""
    return ((i + 0.08 + 0.84 * t) / 8, STRIP * 0.9)


def tooth(mesh, base, tip, radius, bone, sides=4, lean=(0, 0, 0)):
    """A tooth, stained where it leaves the gum."""
    first = len(mesh.f)
    peg(mesh, base, tip, radius, 2, bone, sides, lean)
    base, axis = v(*base), v(*tip) - v(*base)
    for k in range(first, len(mesh.f)):
        mesh.uv[k] = [graded(2, float(np.clip((mesh.v[i] - base) @ axis / (axis @ axis), 0, 1)) ** 0.6) for i in mesh.f[k]]


def mouth(mesh):
    """Closed rows of teeth in wet gums, four heavy canines, a red tongue."""
    for s in (-1, 1):
        tooth(mesh, (0.908, 0.866, s * 0.047), (0.914, 0.811, s * 0.045), 0.0185, "head", 6, (0.010, 0, 0))
        tooth(mesh, (0.893, 0.782, s * 0.037), (0.896, 0.828, s * 0.039), 0.0155, "jaw", 6, (0.008, 0, 0))
        for x, z, r in ((0.932, 0.008, 0.0110), (0.930, 0.024, 0.0115), (0.886, 0.060, 0.0140), (0.864, 0.066, 0.0150), (0.840, 0.073, 0.0150)):
            tooth(mesh, (x, 0.858, s * z), (x + 0.001, 0.827 + 0.004 * (x > 0.9), s * z), r, "head")
        for x, z, r in ((0.907, 0.007, 0.0095), (0.905, 0.020, 0.0095), (0.870, 0.050, 0.0135), (0.848, 0.055, 0.0135), (0.825, 0.061, 0.0135)):
            tooth(mesh, (x, 0.782, s * z), (x + 0.001, 0.809, s * z), r, "jaw")
    for bone, arc, roots, edge in (("head", ((0.815, 0.079), (0.850, 0.074), (0.888, 0.066), (0.922, 0.050), (0.940, 0.020)), 0.872, 0.846), ("jaw", ((0.800, 0.070), (0.838, 0.064), (0.872, 0.058), (0.902, 0.044), (0.915, 0.016)), 0.768, 0.792)):
        row = [(x, -z) for x, z in arc] + [(x, z) for x, z in arc[::-1]]
        p = np.array([(x - 0.004 * k, y, z * (1 - 0.05 * k)) for k, y in enumerate((roots, edge)) for x, z in row])
        out = unit(np.array([(x - 0.84, 0.0, z * 1.6) for x, z in row] * 2))
        n = len(row)
        tris = [t for i in range(n - 1) for t in ((i, i + 1, n + i + 1), (i, n + i + 1, n + i))]
        tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ out[t[0]] > 0 else t[::-1] for t in tris]
        mesh.add(p, tris, "peg", bone, unit(out + v(0, 0.5 if bone == "jaw" else -0.2, 0)), [[graded(0, float(i >= n)) for i in t] for t in tris])
        # Behind the points the row is closed.
        root, end = (0.862, 0.841) if bone == "head" else (0.778, 0.796)
        q = np.array([(x - 0.006, y, z * 0.95) for y in (root, end) for x, z in row])
        face_ = unit(np.array([(x - 0.84, 0.0, z * 1.6) for x, z in row] * 2))
        rows = [t for i in range(n - 1) for t in ((i, i + 1, n + i + 1), (i, n + i + 1, n + i))]
        rows = [t if np.cross(q[t[1]] - q[t[0]], q[t[2]] - q[t[0]]) @ face_[t[0]] > 0 else t[::-1] for t in rows]
        mesh.add(q, rows, "peg", bone, face_, [[graded(2, 0.15 + 0.55 * float(i >= n)) for i in t] for t in rows])
    # Tongue: thick and round with a groove, filling the trough of the jaw up to the front teeth.
    rings = [(0.655, 0.768, 0.052, 0.022), (0.71, 0.784, 0.050, 0.020), (0.78, 0.787, 0.045, 0.023), (0.835, 0.797, 0.043, 0.030), (0.872, 0.799, 0.034, 0.024), (0.890, 0.787, 0.017, 0.010)]
    around = np.linspace(-np.pi / 2, np.pi / 2, 7)
    p = np.array([(x, y + h * np.cos(a) * (1 - 0.45 * np.exp(-(a / 0.3) ** 2)), w * np.sin(a)) for x, y, w, h in rings for a in around])
    light = [(0.15, 0.55, 0.9, 0.25, 0.9, 0.55, 0.15)[i] * (0.15, 0.4, 0.8, 1, 1, 0.8)[k] for k in range(6) for i in range(7)]
    tris = [t for k in range(5) for i in range(6) for t in ((7 * k + i, 7 * k + i + 8, 7 * k + i + 1), (7 * k + i, 7 * k + i + 7, 7 * k + i + 8))]
    tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ (p[list(t)].mean(0) - v(0.80, 0.74, 0)) > 0 else t[::-1] for t in tris]
    # Turned to the front: seen edge-on, flesh takes the pale rim light and reads dry.
    mesh.add(p, tris, "peg", "jaw", unit(unit((p - v(0.80, 0.74, 0)) * [0.3, 1.0, 1]) + v(0.95, 0, 0)), [[graded(1, light[i]) for i in t] for t in tris])


def neck_flesh(mesh):
    """Raw flesh round a pale bone inside the skull: only a lost head, which folds the mane to its joint, uncovers it."""
    turns = np.arange(8) * np.pi / 4
    x, y = NECK
    rings = [(x + 0.000, 0.190), (x + 0.050, 0.150), (x + 0.058, 0.045)]
    p = np.array([(at, y + size * np.sin(a), size * np.cos(a)) for at, size in rings for a in turns] + [(x + 0.085, y, 0)])
    tris = []
    for i in range(8):
        j = (i + 1) % 8
        for k in (0, 8):
            tris += [(k + i, k + j, k + 8 + j), (k + i, k + 8 + j, k + 8 + i)]
        tris.append((16 + i, 16 + j, 24))
    centre = v(x - 0.08, y, 0)
    tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ (p[list(t)].mean(0) - centre) > 0 else t[::-1] for t in tris]
    mesh.add(p, tris, "peg", "body", unit(p - centre), [[graded(2, 0.9)] * 3 if max(t) == 24 else [graded(1, (0.1, 0.75, 0.35)[i // 8] + 0.2 * (i % 3 == 0)) for i in t] for t in tris])


def claws(mesh):
    for name, (x, z) in PAWS.items():
        for dz, dx, _ in TOES:
            at = z + dz * SPREAD * np.sign(z)
            peg(mesh, (x + 0.100 + dx, 0.068, at), (x + 0.138 + dx, 0.018, at), 0.0195, 3, "paw" + name, 6, (0.014, 0.010, 0))


def whiskers(mesh):
    """Thin free hairs on the muzzle, each one flat blade seen from both sides."""
    for s in (-1, 1):
        for y, x, up, back in ((0.905, 0.872, 0.030, 0.075), (0.895, 0.862, 0.000, 0.085), (0.884, 0.868, -0.030, 0.070)):
            a, tip = v(x, y, s * 0.078), v(x - back, y + up, s * 0.235)
            wide = v(0.0008, 0.0020, 0)
            n = unit(v(0.5, 0.3, s * 0.4))
            for turn in ((0, 1, 2), (0, 2, 1)):
                mesh.add([a - wide, a + wide, tip], [turn], "peg", "head", [n] * 3, [[swatch(5)] * 3])


def stumps(mesh):
    """Raw flesh round a bone at the top of each limb and at elbow and knee, buried in the limb until that part is lost."""
    for s in (-1, 1):
        S = "L" if s < 0 else "R"
        for bone, at, out, size in (("torso", (0.334, 0.632, 0.188), (0.05, -0.75, 0.65), 0.092), ("hip", (-0.480, 0.592, 0.165), (0.0, -0.70, 0.70), 0.088),
                                    ("legF" + S, (0.387, 0.394, 0.249), (0.15, -1, 0.05), 0.057), ("legB" + S, (-0.392, 0.380, 0.232), (-0.45, -1, 0.05), 0.050)):
            c, axis = v(*at) * [1, 1, s], unit(v(*out) * [1, 1, s])
            a = unit(np.cross(axis, v(1, 0.2, 0)))
            b = np.cross(axis, a)
            ring = lambda r, up: [c + axis * size * up + (a * np.cos(q) + b * np.sin(q)) * size * r for q in np.arange(6) * np.pi / 3]
            p = np.array(ring(1.0, -0.15) + ring(0.42, 0.42) + ring(0.34, 0.44) + [c + axis * size * 0.62])
            tris = []
            for i in range(6):
                j = (i + 1) % 6
                tris += [(i, j, 6 + j), (i, 6 + j, 6 + i), (12 + i, 12 + j, 18)]
            tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ axis > 0 else t[::-1] for t in tris]
            mesh.add(p, tris, "peg", bone, unit(p - c + axis * size * 0.6), [[graded(2, 0.9)] * 3 if max(t) == 18 else [graded(1, 0.15 if i < 6 else 0.8) for i in t] for t in tris])


def mane(mesh, parts):
    """Rings of locks from the face's edge back over the shoulders and a bib down the chest, each layer over the next."""
    rng = np.random.default_rng(11)
    skull = [p for p in parts[0] if p.bone in ("mane", "head", "body", "torso") and (p.hi - p.lo).max() > 0.15]
    core = lambda q: field(q, skull)
    # `field` knows no distance beyond a piece's box.
    gap = lambda q: np.minimum(core(q), np.min([p.fn(q) for p in skull], 0))
    shoulders = [p for p in parts[0] if p.bone.startswith(("legF", "foreArm"))]
    slope = lambda f, q: unit(np.array([(f((q + e)[None]) - f((q - e)[None]))[0] for e in np.eye(3) * 0.012]))
    normal = lambda q: slope(core if core(q[None])[0] < 0.03 else gap, q)

    def grow(start, ray, flow, rise, length, width, tone, hook, hug=0.0, rows=6, crown=0.0, loft=0.075, behind=False):
        reach = np.linspace(0.0, 0.6, 151)
        root = start + ray * reach[np.flatnonzero(core(start + ray * reach[:, None]) > 0)[0]]
        # Near the face the core still widens behind the root: lean on its axis, not on the slope of the cheek.
        out = unit(normal(root) * (1 - hug) + ray * hug)
        flow = unit(flow + rng.uniform(-0.12, 0.12, 3))
        flow = unit(unit(flow - out * (flow @ out)) + out * rise)
        out = unit(out - flow * (out @ flow))
        # Neighbours wave the same way, with a stray now and then.
        way = np.sign(root[2] + 0.02) * (1 if rng.random() < 0.8 else -1)
        if crown:
            way = np.clip(root[2] / 0.20 + rng.uniform(-0.4, 0.4), -1, 1)  # fanned out evenly, or a parting opens in the middle
            flow = unit(flow - v(0, 0, 0.5 * flow[2]) + v(0, 0, rng.uniform(-0.24, 0.24)) * (crown > 0.6))
        length *= rng.uniform(0.86, 1.16)
        # Part round the ear: turn the lock until it passes above or below the cup, else end it before.
        ear = v(*EAR[:2], EAR[2] * np.sign(root[2] + 1e-6))
        clear = lambda way: np.linalg.norm(root + way * length * np.linspace(0.2, 1, 9)[:, None] - ear, axis=1).min()
        if clear(flow) < 0.098 and not behind:
            across, best = np.cross(out, flow), flow
            for turn in (0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.8, -0.8, 1.0, -1.0):
                other = flow * np.cos(turn) + across * np.sin(turn)
                if clear(other) > clear(best):
                    best = other
                if clear(best) > 0.098:
                    break
            flow = best
            while clear(flow) < 0.084 and length > 0.14:
                length *= 0.85
            if length <= 0.14:
                return
        if flow[1] > 0.5 and not behind:
            return  # turned up on end beside the ear
        # A point that would dive into the foreleg shows as a splinter there: end the lock before it.
        for _ in range(4):
            if field(root + flow * length * np.linspace(0.6, 1, 5)[:, None], shoulders).min() > 0.012:
                break
            length *= 0.84
        # Nor may one hang behind the shoulder: a raised foreleg would leave it standing over the ribs.
        for _ in range(5):
            tip = root + flow * length
            if tip[1] > 0.58 or tip[0] > 0.36 or abs(root[2]) < 0.10:
                break
            length *= 0.80
        else:
            return
        # Some crown locks end in a tip that springs up.
        free = (crown > 0) * (0.004 if rng.random() < 0.5 else rng.uniform(0.030, 0.048))
        width *= rng.uniform(1.20, 1.60)
        tone = int(np.clip(round(tone + rng.uniform(-1.2, 1.2) * (0.5 if crown else 1)), 0, 5))
        bend, curl, count, faces = way * rng.uniform(0.09, 0.15), way * rng.uniform(0.10, 0.30), len(mesh.v), len(mesh.f)
        # None may poke through the cup of an ear: it ends before.
        for part in (1, 0.8, 0.64, 0.5):
            tress(mesh, root, out, flow, length * part, width * part ** 0.5, tone, "mane", rows, bend, 0.075 + 0.03 * crown, hook, normal, free > 0.01 or crown > 0.8, gap, curl, free, loft)
            if all(np.linalg.norm((p * [1, 1, np.sign(p[2])] - v(EAR[0] + 0.03, EAR[1], EAR[2])) / [0.050, 0.062, 0.058]) > 1 for p in mesh.v[count:]):
                break
            for column in (mesh.v, mesh.n, mesh.mat, mesh.bone):
                del column[count:]
            del mesh.f[faces:], mesh.uv[faces:]
            mesh.reach = {i: t for i, t in mesh.reach.items() if i < count}

    # x and height of the ring's centre, locks, length, width; the first frames the face.
    rings = [(0.718, 0.93, 34, 0.33, 0.074), (0.625, 0.95, 26, 0.36, 0.094), (0.490, 0.93, 26, 0.35, 0.104), (0.35, 0.88, 25, 0.32, 0.124), (0.20, 0.82, 24, 0.25, 0.118)]
    for layer, (x, y, count, length, width) in enumerate(rings):
        for i in range(count):
            a = 2 * np.pi * (i + 0.5 * (layer % 2) + rng.uniform(-0.15, 0.15)) / count
            up, across = np.cos(a), np.sin(a)
            top, low, flank = max(0, up), max(0, -up), abs(across)
            if low > (0.80 if layer else 0.72):
                continue  # the bib covers the throat and chest
            ray = unit(v(0.0, up, across))
            if layer == 1 and 0.20 < up < 0.60:
                continue  # the ears stand here
            if up > 0.62:
                continue  # the crown has its own rows
            flow = v(-(1.0 * top + 0.50 * flank + 0.1 * low), -1.0 * flank - 0.9 * low, across * 0.10)
            if layer == 0 and up > 0.30:
                flow = v(-1.0, 0.45 * (up - 0.30) / 0.3, across * 0.25)  # over the ear
            rise = (0.22, 0.13, 0.10, 0.10, 0.08)[layer] * top + 0.03 * flank + 0.07
            tone = (1.1, 2.0, 2.5, 2.8, 3.0)[layer] + 1.4 * top - 1.2 * low
            grow(v(x - 0.05 * low, y, 0), ray, flow, rise, length * (1 - 0.18 * low * (layer > 1)), width * (1 - 0.16 * top), tone, 0.08 * flank - 0.26 * top, (0.62, 0.45, 0.2, 0, 0)[layer] * (1 - 0.6 * top), 6 if layer < 3 else 5, 0.0, (0.045, 0.055, 0.075, 0.045, 0.045)[layer])
    # The crown: rows laid like tiles from the withers to the hairline, each arched back over the roots of the one behind.
    for row, (x, spread, count, length, lifted) in enumerate(((0.21, 58, 8, 0.24, 0.1), (0.32, 56, 7, 0.29, 0.1), (0.42, 55, 7, 0.32, 0.3), (0.52, 53, 7, 0.32, 0.5), (0.61, 50, 9, 0.34, 0.7), (0.685, 47, 11, 0.30, 0.9), (0.742, 42, 12, 0.29, 1.0))):
        for i in range(count):
            a = np.radians(spread) * (2 * (i + 0.5 + rng.uniform(-0.12, 0.12)) / count - 1)
            grow(v(x + rng.uniform(-0.015, 0.015), 0.90, 0), unit(v(0, np.cos(a), np.sin(a))), v(-1, 0, 0.30 * np.sin(a)), 0.06 + 0.10 * lifted, length * (1 + 0.10 * (i % 3 == row % 3) * (lifted > 0.6)), 0.112 if lifted < 0.6 else 0.078,
                 ((0.8, 2.8, 1.6, 3.7) if lifted < 0.6 else (1.7, 2.8, 2.2, 3.7))[(i + 2 * row) % 4], 0.06, 0.45 * lifted, 6 if lifted < 0.6 else 5, lifted, 0.075 if row > 1 else 0.045)
    # Behind the cheek and under the ear, where the rings leave the neck bare.
    for across in (-1, 1):
        for x, y, length, tone in ((0.560, 1.02, 0.27, 2.6), (0.625, 0.965, 0.25, 2.2), (0.565, 0.93, 0.27, 1.6), (0.635, 0.885, 0.24, 1.8), (0.675, 0.965, 0.22, 2.4), (0.590, 0.985, 0.26, 2.8)):
            grow(v(x, y, 0), v(0, 0, across), v(-0.65, -0.9, across * 0.1), 0.12, length, 0.115, tone, 0.05, 0.3)
        # Between cheek and ear, laid over the front of the ear.
        for x, y, back, length, tone in ((0.700, 0.985, -0.30, 0.30, 1.4), (0.690, 1.010, -0.62, 0.27, 2.2), (0.705, 1.030, -0.95, 0.24, 1.0)):
            grow(v(x, y, 0), v(0, 0, across), v(back, -1 if back > -0.9 else -0.45, across * 0.3), 0.20, length, 0.092, tone, 0.05, 0.4, loft=0.105, behind=True)
        # Close behind the ear, where the bare neck would show past it.
        for x, y, length, tone in ((0.568, 1.095, 0.23, 1.6), (0.556, 1.045, 0.24, 0.8), (0.545, 0.995, 0.25, 2.2)):
            grow(v(x, y, 0), v(0, 0, across), v(-0.8, -0.6, 0), 0.10, length, 0.110, tone, 0.05, 0.2, 5, behind=True)
        # Thin strands that fall from the temple over the edge of the cheek.
        for x, y, back, length, tone in ((0.742, 1.030, -0.75, 0.24, 3.0), (0.748, 0.995, -0.55, 0.26, 1.6), (0.750, 0.960, -0.42, 0.25, 3.2), (0.748, 0.925, -0.36, 0.24, 1.4), (0.752, 0.892, -0.32, 0.23, 2.4)):
            grow(v(x, y, 0), v(0, 0, across), v(back, -1, 0), 0.10, length, 0.050, tone, 0.02, 0.3, 5, loft=0.030, behind=True)
        # The back edge of the flank, above the shoulder.
        for x, y, length, tone in ((0.300, 1.000, 0.26, 2.4), (0.325, 0.915, 0.23, 1.4), (0.250, 0.930, 0.21, 2.8)):
            grow(v(x, y, 0), v(0, 0, across), v(-0.35, -1, 0), 0.08, length, 0.124, tone, 0.05, 0.2, 4)
        # Over the point of the shoulder, between the flank and the bib.
        for x, y, length in ((0.470, 0.80, 0.25), (0.520, 0.735, 0.23)):
            grow(v(x, y, 0), unit(v(0.35, 0, across)), v(0.05, -1, -across * 0.15), 0.12, length, 0.105, 1.0, 0.05, 0.3)
    # The bib: rows from under the jaw down to the pointed end between the forelegs.
    for k, (y, half, count, length) in enumerate(((0.745, 0.215, 9, 0.30), (0.66, 0.225, 10, 0.31), (0.57, 0.200, 9, 0.26), (0.480, 0.130, 6, 0.18))):
        for i in range(count):
            z = half * (2 * (i + 0.5 * rng.uniform(0.6, 1.4)) / count - 1)
            grow(v(0.42, y, z * 0.55), unit(v(1, 0, z * 2.4)), v(-0.10, -1, z * (0.9 - 0.8 * k / 3)), 0.10, length, 0.100, 1.6 - 0.3 * k, 0.05, rows=5, loft=0.045 if k == 0 else 0.075)
    # More locks between the front rows of the crown, so no scalp shows between them.
    for x, length, turns in ((0.720, 0.25, (-0.52, -0.36, -0.22, -0.10, 0.06, 0.20, 0.36, 0.52)), (0.655, 0.27, (-0.30, -0.08, 0.14, 0.34)), (0.600, 0.28, (-0.40, -0.14, 0.26))):
        for i, a in enumerate(turns):
            grow(v(x, 0.90, 0), unit(v(0, np.cos(a), np.sin(a))), v(-1, 0, 0.30 * np.sin(a)), 0.14, length, 0.084, (2.6, 3.6, 1.8)[i % 3], 0.05, 0.40, 5, 0.9, behind=True)
    # Where the flank showed the mass between its rows.
    for across in (-1, 1):
        for x, y, length, tone in ((0.370, 1.075, 0.25, 2.2), (0.300, 1.080, 0.24, 3.0), (0.245, 1.050, 0.23, 1.6), (0.265, 0.985, 0.20, 2.4)):
            grow(v(x, y, 0), v(0, 0, across), v(-0.45, -1, 0), 0.10, length, 0.120, tone, 0.05, 0.2, 4)
    # Under and behind the left ear the mass still lay bare below one straight edge.
    for x, y, back, length, tone in ((0.575, 0.985, -0.75, 0.25, 2.4), (0.545, 1.015, -0.95, 0.24, 1.4), (0.600, 0.945, -0.60, 0.25, 1.8), (0.555, 0.940, -0.70, 0.24, 3.0)):
        grow(v(x, y, 0), v(0, 0, -1), v(back, -0.8, 0), 0.14, length, 0.100, tone, 0.06, 0.3, 5, behind=True)
    # Tail tuft: overlapping locks round the end of the tail.
    for i in range(7):
        a = 2 * np.pi * i / 7
        out = v(0.25 * np.cos(a), np.cos(a), np.sin(a))
        tress(mesh, v(-1.055, 0.462, 0) + out * 0.022, unit(out), unit(v(-1, 0.22 + 0.16 * np.cos(a), 0.16 * np.sin(a))), 0.17 + 0.03 * (i % 2), 0.085, 7, "tail", 4, 0.08, 0.20, -0.24, None, True)
    # White beard on the chin.
    for x, z, turn, n, skip in ((0.912, 0.006, 0.05, 0.100, 0.0), (0.902, 0.028, 0.45, 0.090, 0.15), (0.902, -0.026, -0.45, 0.095, 0.45), (0.872, 0.044, 0.8, 0.085, 0.5), (0.872, -0.044, -0.8, 0.088, 0.3), (0.886, 0.008, 0.2, 0.128, 0.1), (0.880, -0.012, -0.2, 0.115, 0.4)):
        lock(mesh, v(x, 0.742, z), unit(v(0.8, -0.1, turn)), unit(v(-0.20, -1, -turn * 0.22)), n, 0.052, 6, "jaw", 4, 0.07 if turn > 0 else -0.07, 0.07, 0.02, skip)


def trim_hidden(mesh, first, start):
    """Drops the triangles of the mane (from face `first`, vertex `start`) that no direction shows: the roots under other locks."""
    points, faces = np.array(mesh.v), np.array(mesh.f)
    turn = np.arange(110) * np.pi * (3 - 5 ** 0.5)
    up = 1 - 2 * (np.arange(110) + 0.5) / 110
    shown = np.zeros(len(faces), int)
    for way in np.column_stack([np.cos(turn) * np.sqrt(1 - up ** 2), up, np.sin(turn) * np.sqrt(1 - up ** 2)]):
        a = unit(np.cross(way, v(0.3, 0.1, 0.9)))
        seen = np.column_stack([points @ a, points @ np.cross(way, a), points @ way])
        seen[:, :2] = (seen[:, :2] - (seen[:, :2].max(0) + seen[:, :2].min(0)) / 2) * 300 + 400
        seen_from(seen[faces], 800, shown)
    keep = [i for i in range(len(faces)) if i < first or mesh.mat[faces[i][0]] != "lock" or mesh.bone[faces[i][0]] != "mane" or shown[i] > 11]
    used = np.union1d(np.arange(start), faces[keep])
    place = {old: new for new, old in enumerate(used.tolist())}
    mesh.f = [[place[i] for i in faces[k].tolist()] for k in keep]
    mesh.uv = [mesh.uv[k] for k in keep]
    mesh.v, mesh.n, mesh.mat, mesh.bone = ([column[i] for i in used] for column in (mesh.v, mesh.n, mesh.mat, mesh.bone))
    mesh.reach = {place[i]: t for i, t in mesh.reach.items() if i in place}


def eyes(mesh, lod):
    """Domed glowing eyes in the sockets; the far tiers carry them proud of the coarser face. The normals fan out over
    the part the lids leave open, so the glow falls off to its rim instead of filling a flat disc."""
    sides, bows = ((12, (30, 62, 98)), (7, (50, 98)), (6, (90,)))[lod]
    r = (0.0262, 0.025, 0.028)[lod]
    for s in (-1, 1):
        c = v((0.819, 0.820, 0.820)[lod], 0.979, s * (0.082, 0.089, 0.092)[lod])
        axis = unit(v(0.80, 0.02, s * 0.60))
        a = unit(np.cross(axis, v(0, 1, 0)))
        b = np.cross(a, axis)
        spot = lambda bow, q: axis * np.cos(bow) + (a * np.cos(q) + b * np.sin(q)) * np.sin(bow)
        turns = np.arange(sides) * 2 * np.pi / sides
        points = np.array([c + axis * r] + [c + spot(np.radians(bow), q) * r for bow in bows for q in turns])
        normals = [axis] + [spot(np.radians(min(1.25 * bow, 74)), q) for bow in bows for q in turns]
        tris = [(0, 1 + i, 1 + (i + 1) % sides) for i in range(sides)]
        for k in range(len(bows) - 1):
            for i in range(sides):
                at, on = 1 + k * sides + i, 1 + k * sides + (i + 1) % sides
                tris += [(at, on, on + sides), (at, on + sides, at + sides)]
        tris = [t if np.cross(points[t[1]] - points[t[0]], points[t[2]] - points[t[0]]) @ (points[list(t)].mean(0) - c) > 0 else t[::-1] for t in tris]
        mesh.add(points, tris, "eye", "head", normals, [[swatch(4)] * 3] * len(tris))


# --------------------------------------------------------------------------- weights


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def mane_share(p):
    """How far the head carries a point of the mane; the chest carries the rest, so a raised head tears no hair."""
    x, y, _ = p.T
    share = ease((x - 0.20) / 0.42) * (0.10 + 0.90 * ease((y - 0.50) / 0.45))
    return np.maximum(share, ease((x - 0.52) / 0.12) * ease((y - 0.62) / 0.16))


def weights(mesh, names, body_count):
    """Body points blend the bones of the nearby pieces, evened out along the surface; hair hangs from its root."""
    points, bones, mats = np.array(mesh.v), np.array(mesh.bone), np.array(mesh.mat)
    prims = body()[0]
    used = sorted({p.bone for p in prims})
    d = np.full((len(used), len(points)), 9.0)
    for pr in prims:
        row = used.index(pr.bone)
        d[row] = np.minimum(d[row], pr.fn(points))
    w = np.exp(-(d - d.min(0)) / np.where([u.startswith("paw") for u in used], 0.012, 0.03)[:, None]).T
    w /= w.sum(1, keepdims=True)
    f = np.array(mesh.f)
    f = f[(f < body_count).all(1)]
    _, weld = np.unique(points[:body_count].round(5), axis=0, return_inverse=True)
    weld = weld.ravel()
    edges = weld[np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])]
    edges = np.concatenate([edges, edges[:, ::-1]])
    t = np.zeros((weld.max() + 1, len(used)))
    t[weld] = w[:body_count]
    degree = np.maximum(np.bincount(edges[:, 0], minlength=len(t)), 1)[:, None]
    for _ in range(5 if len(f) > 1000 else 1):
        mean = np.zeros_like(t)
        np.add.at(mean, edges[:, 0], t[edges[:, 1]])
        t = 0.5 * t + 0.5 * mean / degree
    w[:body_count] = t[weld]
    # Mane and head: one share for skin and hair alike.
    table = np.zeros((len(points), len(names)))
    for k, bone in enumerate(used):
        if bone != "mane":
            table[:, names.index(bone)] += w[:, k]
    share = mane_share(points)
    own = w[:, used.index("mane")]
    table[:, names.index("head")] += own * share
    table[:, names.index("body")] += own * (1 - share)
    for i in np.flatnonzero((np.arange(len(points)) >= body_count) & (mats != "lock") | (bones == "jaw") | (bones == "tail") & (mats == "lock")):
        table[i] = 0
        table[i, names.index(bones[i])] = 1
    i = np.flatnonzero((mats == "lock") & (bones == "mane"))
    table[i] = 0
    table[i, names.index("head")], table[i, names.index("body")] = share[i], 1 - share[i]
    face = (points[:, 0] > 0.70) & (points[:, 1] > 0.80) & (np.arange(len(points)) < body_count) & (bones != "jaw")
    table[face] = 0
    table[face, names.index("head")] = 1
    order = np.argsort(-table, axis=1)[:, :2]
    value = np.take_along_axis(table, order, 1)
    value[value < 0.03 * value.max(1, keepdims=True)] = 0
    return order, value / value.sum(1, keepdims=True)


HEAD, HINGE = v(1.08, 1.08, 1.13), v(0.52, 0.80, 0)


def fit(mesh, names, index, value, body_count):
    """The haunches keep their round top while the thighs swing, and the head grows about its hinge once it is painted."""
    points = np.array(mesh.v)
    x, y, _ = points[:body_count].T
    hip = names.index("hip")
    for side in "LR":
        leg = names.index("legB" + side)
        on = np.flatnonzero(np.isin(index[:body_count], (hip, leg)).any(1) & (x < -0.15) & (y > 0.52))
        for i in on:
            share = dict(zip(index[i], value[i]))
            if leg not in share or set(share) - {hip, leg} and max(share.get(hip, 0), share[leg]) < 0.9:
                continue
            thigh = share[leg] * (1 - 0.92 * smooth(0.60, 0.82, y[i]))
            index[i], value[i] = (leg, hip), (thigh, 1 - thigh)
    held = (value * np.isin(index, [names.index("head"), names.index("jaw")])).sum(1, keepdims=True)
    mesh.v = list(points + (points - HINGE) * (HEAD - 1) * held)
    # The corners of the mouth stretch with the jaw.
    pull = smooth(0.865, 0.785, y) * smooth(0.660, 0.720, x) * smooth(0.890, 0.850, x) * (y > 0.62)
    on = np.flatnonzero(pull > 0.02)
    index[on], value[on] = (names.index("jaw"), names.index("head")), np.column_stack([pull, 1 - pull])[on]
    # The mane drags: towards its tip a lock follows the head less.
    for i, t in mesh.reach.items():
        head = index[i] == names.index("head")
        if points[i, 0] < 0.72 and head.any():
            index[i] = np.where(head, index[i], names.index("body"))
            share = value[i][head][0] * (1 - 0.50 * t ** 1.5)
            value[i] = np.where(head, share, 1 - share)
    return index, value


# --------------------------------------------------------------------------- paint

PICTURE = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
# yaw, pitch, roll, position and focal length of the target picture, fitted on this rig.
CAMERA = (0.5004, 0.1666, -0.00584, 3.41782, 1.19551, 1.80471, 2951.8)
# (point on the face, pixel of the target picture); both halves read the near side.
FACE = [
    ((0.838, 0.984, 0.088), (832, 368)), ((0.945, 0.944, 0.0), (975, 415)), ((0.915, 0.955, 0.0), (945, 402)), ((0.922, 0.935, 0.030), (938, 415)),
    ((0.835, 1.002, 0.0), (912, 345)), ((0.800, 1.040, 0.0), (898, 316)), ((0.760, 1.075, 0.0), (890, 288)), ((0.800, 1.035, 0.09), (800, 330)),
    ((0.760, 1.050, 0.13), (762, 312)), ((0.935, 0.870, 0.0), (972, 498)), ((0.915, 0.862, 0.062), (885, 492)), ((0.925, 0.890, 0.055), (890, 450)),
    ((0.860, 0.868, 0.085), (850, 490)), ((0.780, 0.920, 0.135), (788, 440)), ((0.740, 0.880, 0.165), (775, 500)), ((0.790, 0.850, 0.11), (825, 540)),
    ((0.720, 0.970, 0.155), (762, 390)), ((0.765, 0.800, 0.125), (822, 575)), ((0.750, 0.720, 0.110), (838, 640)),
]
CHIN = [
    ((0.920, 0.790, 0.0), (962, 628)), ((0.905, 0.785, 0.045), (905, 640)), ((0.922, 0.745, 0.0), (955, 660)), ((0.900, 0.690, 0.0), (942, 710)),
    ((0.870, 0.760, 0.062), (868, 645)), ((0.780, 0.780, 0.085), (835, 600)), ((0.740, 0.740, 0.085), (822, 610)), ((0.850, 0.715, 0.035), (900, 690)),
]


def warp(p, marks):
    """Picture pixels of face points: an affine fit of the landmarks bent through each of them."""
    at, to = np.array([a for a, _ in marks]), np.array([b for _, b in marks], float)
    n = len(at)
    kernel = lambda q: np.linalg.norm(q[:, None] - at[None], axis=2)
    plane = np.column_stack([np.ones(n), at])
    system = np.block([[kernel(at) - np.eye(n) * 0.02, plane], [plane.T, np.zeros((4, 4))]])
    w = np.linalg.lstsq(system, np.concatenate([to, np.zeros((4, 2))]), rcond=None)[0]
    q = np.column_stack([p[:, 0], p[:, 1], np.abs(p[:, 2])])
    return np.concatenate([kernel(q), np.ones((len(q), 1)), q], 1) @ w


def picture(xy):
    return np.stack([map_coordinates(PICTURE[..., i], [xy[:, 1], xy[:, 0]], order=1, mode="nearest") for i in range(3)], -1)


def grade(c):
    """The game's lamps are dimmer and cooler than the picture's."""
    c = np.clip(c, 0, 1) ** 0.80 * 1.08 * [1.0, 1.03, 0.96]
    grey = (c @ [0.3, 0.55, 0.15])[:, None]
    return (grey + (c - grey) * 1.12).clip(0, 1)


def fur(p, n, scale=1.0):
    """Short hair running back and down over the body: fine streaks around 0."""
    x, y, z = p.T
    along, over = (y + 0.5 * x) * 26, (x - 0.5 * y)
    q = np.column_stack([over * 150, along, z * 150]) * scale
    q += 1.6 * noise(p * 14, 1)[:, None]
    return 0.6 * noise(q, 1.0) + 0.4 * noise(q * [2.1, 1.7, 2.1], 1.0) - 0.5


TAN, CREAM, RUST = v(0.64, 0.405, 0.235), v(0.80, 0.685, 0.60), v(0.46, 0.25, 0.14)
DARK, BLOOD, WET = v(0.07, 0.03, 0.025), v(0.34, 0.02, 0.018), v(0.52, 0.045, 0.035)


def wound(c, p, a, b, radius, seed):
    """A torn patch along a line: ragged dark rim, wet red flesh with darker strands."""
    a, b = v(*a), v(*b)
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None]
    d = np.linalg.norm(p - a - t * (b - a), axis=1) / radius + 1.7 * (noise(p + seed, 24) - 0.5) + 1.0 * (noise(p * [1, 0.35, 1] + seed, 120) - 0.5)
    # Blood soaks out along the hairs around it.
    mix(c, BLOOD * 1.2, smooth(2.1, 1.0, d) * smooth(0.45, 0.70, noise(p * [1, 0.18, 1] + seed, 150)) * 0.85)
    mix(c, BLOOD * 0.55, smooth(1.08, 0.98, d))
    mix(c, WET, smooth(0.90, 0.72, d) * (0.15 + 1.3 * smooth(0.3, 0.75, noise(p * [1, 0.30, 1], 190))))


def coat(p, n):
    """Body, legs, paws and the mane's hidden mass."""
    x, y, z = p.T
    w = np.abs(z)
    hair = fur(p, n)
    broad = noise(p, 5.5) - 0.5
    c = np.tile(TAN, (len(p), 1)) * (1 + 0.65 * hair + 0.34 * broad)[:, None]
    mix(c, TAN * 1.28, smooth(0.25, 0.9, n[:, 1]) * 0.45 * (y > 0.5))
    mix(c, RUST, smooth(0.55, 0.75, noise(p * [1, 0.7, 1], 11)) * 0.30)
    # Muscle lines on haunch and shoulder.
    mix(c, RUST, smooth(0.030, 0.0, np.abs(np.hypot(x + 0.47, y - 0.66) - 0.205)) * (y < 0.66) * (w > 0.12) * 0.45)
    for s in (-1, 1):
        side = z * s > 0.08
        for a, b, wide in (((-0.33, 0.80), (-0.27, 0.60), 0.035), ((-0.27, 0.60), (-0.36, 0.44), 0.03), ((-0.50, 0.50), (-0.44, 0.36), 0.025), ((0.33, 0.47), (0.36, 0.25), 0.022), ((0.45, 0.42), (0.50, 0.22), 0.018), ((0.225, 0.62), (0.265, 0.455), 0.026), ((0.265, 0.455), (0.360, 0.440), 0.024), ((-0.33, 0.66), (-0.325, 0.47), 0.024), ((-0.47, 0.44), (-0.36, 0.42), 0.020), ((0.150, 0.80), (0.170, 0.62), 0.030)):
            a, b, q = np.array(a), np.array(b), p[:, :2]
            t = np.clip((q - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None]
            mix(c, RUST * 0.9, smooth(wide, 0, np.linalg.norm(q - a - t * (b - a), axis=1) + 0.012 * (noise(p, 30) - 0.5)) * side * 0.62)
        # Light on the swell of each muscle.
        for mx, my, rx, ry in ((0.31, 0.55, 0.06, 0.09), (0.425, 0.33, 0.035, 0.08), (-0.40, 0.57, 0.06, 0.11), (-0.49, 0.72, 0.09, 0.08)):
            mix(c, TAN * 1.30, smooth(1.3, 0.2, np.hypot((x - mx) / rx, (y - my) / ry)) * side * (0.35 + 0.4 * hair))
    # Pale belly and inner legs, then the paws.
    mix(c, CREAM * (0.94 + 0.35 * hair)[:, None], smooth(0.25, 0.85, -n[:, 1]) * smooth(0.30, 0.45, y) * 0.75)
    mix(c, CREAM * 0.9, smooth(0.2, 0.9, -n[:, 2] * np.sign(z)) * smooth(0.65, 0.35, y) * 0.35)
    white = smooth(0.185, 0.115, y + 0.05 * (noise(p, 38) - 0.5) * 2)
    mix(c, CREAM * (1.0 + 0.5 * hair)[:, None], white)
    for px, pz in PAWS.values():
        s = np.sign(pz)
        near = (np.abs(x - px) < 0.19) & (np.abs(z - pz) < 0.17) & (y < 0.12)
        for a, b in zip(TOES[:-1], TOES[1:]):
            gap = np.abs(z - pz - SPREAD * s * (a[0] + b[0]) / 2)
            mix(c, v(0.27, 0.15, 0.10), smooth(0.014, 0.003, gap) * near * smooth(px - 0.01, px + 0.04, x) * smooth(0.128, 0.095, y) * 0.95)
        mix(c, v(0.22, 0.13, 0.10), near * smooth(0.016, 0.004, y) * 0.8)
        for dz, dx, _ in TOES:
            claw = np.linalg.norm((p - v(px + 0.118 + dx, 0.056, pz + dz * SPREAD * s)) / [0.03, 0.022, 0.015], axis=1)
            mix(c, v(0.35, 0.2, 0.15), smooth(1.25, 0.7, claw) * 0.8)
    for s in (-1, 1):
        wound(c, p, (-0.50, 0.80, s * 0.23), (-0.435, 0.57, s * 0.27), 0.040, 1 + s)
        wound(c, p, (0.42, 0.40, s * 0.33), (0.50, 0.27, s * 0.34), 0.028, 4 + s)
    # Under the locks the mane is one dark mass of strands.
    strands = noise(p * [40, 9, 60] + 1.2 * noise(p, 16)[:, None], 1.6)
    deep = (v(0.195, 0.044, 0.034) + v(0.06, 0.022, 0.008) * smooth(0.70, 0.95, y)[:, None]) * (0.30 + 1.5 * smooth(0.25, 0.8, strands))[:, None]
    mix(deep, v(0.34, 0.085, 0.052) * (0.45 + 1.1 * smooth(0.25, 0.8, strands))[:, None], smooth(1.02, 1.12, y) * smooth(0.36, 0.50, x) * 0.8)
    edge = 0.055 * (noise(p, 22) - 0.5) * 2
    ruff = smooth(0.13, 0.20, x + edge + 0.25 * np.maximum(y - 0.8, 0) - 1.1 * np.maximum(0.70 - y, 0) * (0.6 + 0.4 * smooth(0.06, 0.12, w))) * smooth(0.45, 0.52, y + edge)
    leg = smooth(0.14, 0.19, w) * smooth(0.76, 0.69, y) * smooth(0.58, 0.50, x)
    mix(c, deep, ruff * (1 - leg))
    mix(c, deep * 0.9, smooth(-1.03, -1.07, x))
    return grade(c)


def face(p, n):
    """The head: the picture's own face, bent onto the sculpt; mouth, ears and hairline are painted."""
    x, y, z = p.T
    w = np.abs(z)
    hair = fur(p, n, 1.4)
    c = np.tile(TAN, (len(p), 1)) * (1 + 0.5 * hair)[:, None]
    mix(c, CREAM, smooth(0.83, 0.87, x) * smooth(0.925, 0.90, y))
    seen = picture(warp(p, FACE)) * (1 + 0.18 * smooth(0.80, 0.88, x))[:, None]
    c += (seen - c) * (smooth(0.70, 0.745, x + 0.02 * noise(p, 40)) * smooth(-0.55, -0.2, n[:, 1]))[:, None]
    # Deep furrows between the brows and a dark rim around the glowing eye.
    m = np.column_stack([x, y, w])
    line = lambda a, b, r: smooth(r, r * 0.3, np.linalg.norm(m - v(*a) - np.clip((m - v(*a)) @ (v(*b) - v(*a)) / ((v(*b) - v(*a)) @ (v(*b) - v(*a))), 0, 1)[:, None] * (v(*b) - v(*a)), axis=1))
    for a, b in (((0.858, 0.992, 0.006), (0.812, 1.048, 0.018)), ((0.822, 1.034, 0.040), (0.792, 1.058, 0.075)), ((0.875, 0.968, 0.012), (0.868, 0.955, 0.052)), ((0.895, 0.955, 0.02), (0.885, 0.935, 0.055))):
        mix(c, v(0.28, 0.12, 0.06), line(a, b, 0.011) * 0.85)
    eye = np.linalg.norm((m - v(0.832, 0.984, 0.086)) / [0.05, 0.030, 0.036], axis=1)
    mix(c, v(0.62, 0.06, 0.03), smooth(1.35, 1.0, eye) * 0.55)
    mix(c, v(0.20, 0.015, 0.010), smooth(0.98, 0.80, eye))
    # Blood from the eye down the cheek.
    trail = np.interp(-y, (-0.965, -0.93, -0.895, -0.850), (0.838, 0.846, 0.838, 0.822))
    run = np.abs(x - trail + 0.008 * (noise(p, 70) - 0.5)) + 0.004 * noise(p * [1, 0.3, 1], 160)
    down = smooth(0.975, 0.960, y) * smooth(0.845, 0.860, y) * (w > 0.055)
    mix(c, BLOOD * 0.8, smooth(0.017, 0.009, run) * down * 0.85)
    mix(c, WET, smooth(0.008, 0.003, run) * down * 0.8)
    nose = np.linalg.norm((m - v(0.930, 0.937, 0.0)) / [0.036, 0.026, 0.041], axis=1)
    mix(c, v(0.25, 0.075, 0.065), smooth(1.12, 0.9, nose))
    mix(c, DARK * 0.6, smooth(1.3, 0.7, np.linalg.norm((m - v(0.945, 0.930, 0.020)) / [0.014, 0.008, 0.010], axis=1)))
    mix(c, DARK, line((0.946, 0.918, 0), (0.940, 0.868, 0), 0.006))
    # Inside the mouth: dark gum line, ridged red palate, black throat.
    inside = smooth(-0.25, -0.55, n[:, 1]) * (x > 0.70) * (y < 0.875)
    throat = smooth(0.79, 0.72, x) * (y < 0.86) * (w < 0.10) * (y > 0.70) * smooth(0.45, 0.10, n[:, 2] * np.sign(z))
    flesh = v(0.46, 0.05, 0.05) * (0.8 + 0.5 * noise(p * [1, 1, 0.3], 110))[:, None]
    mix(c, flesh, np.maximum(inside, throat))
    mix(c, v(0.09, 0.008, 0.012), throat * smooth(0.79, 0.735, x))
    mix(c, v(0.30, 0.02, 0.02), smooth(0.012, 0.003, np.abs(y - 0.862)) * (x > 0.80) * (n[:, 1] < 0.2) * 0.7)
    # Outside, the skin that joins the lips stays pale, with blood running back from the mouth.
    skin = smooth(0.10, 0.40, n[:, 2] * np.sign(z)) * smooth(0.885, 0.860, y) * (x > 0.66) * smooth(0.850, 0.825, x)
    streak = noise(p * [170, 34, 170], 1.0) - 0.5
    mix(c, CREAM * v(0.82, 0.70, 0.62) * (1 + 0.45 * hair + 0.5 * streak)[:, None], skin * smooth(0.690, 0.745, x))
    mix(c, TAN * v(0.80, 0.70, 0.66) * (1 + 0.6 * hair + 0.4 * streak)[:, None], skin * smooth(0.760, 0.700, x) * 0.85)
    mix(c, BLOOD, skin * smooth(0.50, 0.70, noise(p * [1, 0.30, 1], 60)) * smooth(0.750, 0.785, x) * 0.80)
    # Folds where the corner gathers.
    for a, b in (((0.800, 0.878, 0.108), (0.768, 0.800, 0.112)), ((0.772, 0.875, 0.118), (0.748, 0.790, 0.105))):
        mix(c, v(0.27, 0.10, 0.085), line(a, b, 0.013) * 0.75)
    rim = np.maximum(np.maximum(line((0.866, 0.862, 0.086), (0.812, 0.844, 0.102), 0.022), line((0.812, 0.844, 0.102), (0.794, 0.808, 0.100), 0.027)), line((0.794, 0.808, 0.100), (0.816, 0.772, 0.080), 0.024))
    mix(c, v(0.30, 0.040, 0.045) * (0.75 + 0.6 * noise(p, 90))[:, None], rim * 0.95)
    # Ears: rust rim, dark hollow.
    ear = (np.linalg.norm((m - v(*EAR)) / [0.055, 0.088, 0.085], axis=1) < 1) & (w > 0.195)
    c[ear] = (v(0.50, 0.25, 0.13) * (1 + 0.9 * hair)[:, None])[ear]
    hollow = np.linalg.norm((m - v(EAR[0] + 0.027, EAR[1] + 0.002, EAR[2] + 0.012)) / [0.05, 0.052, 0.045], axis=1)
    mix(c, v(0.15, 0.050, 0.040) * (0.6 + 1.3 * noise(p * [1, 0.3, 1], 120))[:, None], ear * smooth(1.25, 0.85, hollow))
    # The skin darkens into the roots of the mane.
    root = 0.95 * smooth(0.745, 0.700, x + 0.05 * hair - 0.10 * np.maximum(w - 0.1, 0) + 0.12 * np.maximum(0.93 - y, 0)) * ~ear
    mix(c, v(0.25, 0.075, 0.045) * (1 + 1.3 * hair)[:, None], root)
    # Under the cheek the neck belongs to the mane.
    mix(c, v(0.21, 0.050, 0.036) * (1 + 1.3 * hair)[:, None], smooth(0.752, 0.724, x + 0.07 * hair) * smooth(0.875, 0.835, y) * ~ear)
    mix(c, v(0.21, 0.058, 0.036) * (1 + 1.3 * hair)[:, None], smooth(0.775, 0.750, x + 0.05 * hair) * smooth(1.030, 1.060, y) * ~ear)
    return grade(c)


def chin(p, n):
    x, y, z = p.T
    w = np.abs(z)
    c = np.tile(CREAM, (len(p), 1)) * (0.95 + 0.4 * fur(p, n, 1.4))[:, None]
    seen = picture(warp(p, CHIN))
    c += (seen - c) * (0.25 * smooth(0.76, 0.80, x) * smooth(0.5, 0.2, n[:, 1]))[:, None]
    mix(c, BLOOD, smooth(0.45, 0.75, noise(p * [1, 0.45, 1], 42)) * smooth(0.70, 0.75, y) * 0.30)
    mix(c, BLOOD * 1.3, smooth(0.030, 0.012, np.abs(z - 0.014) + 0.03 * noise(p * [1, 0.3, 1], 70)) * smooth(0.86, 0.89, x) * 0.8)
    lip = np.maximum(smooth(0.775, 0.787, y), (np.linalg.norm((p - v(0.80, 0.80, 0)) / [0.112, 0.06, 0.056], axis=1) < 1) * 1.0)
    mix(c, BLOOD, smooth(0.42, 0.62, noise(p * [1, 0.28, 1], 75)) * smooth(0.715, 0.765, y) * 0.75)
    mix(c, v(0.24, 0.030, 0.032) * (0.75 + 0.6 * noise(p, 90))[:, None], smooth(0.756, 0.768, y + 0.010 * (noise(p, 60) - 0.5)) * smooth(0.77, 0.80, x))
    # The hinge sinks into the shadow of the throat.
    mix(c, v(0.22, 0.05, 0.035), smooth(0.775, 0.725, x))
    mix(c, v(0.33, 0.03, 0.035) * (0.8 + 0.5 * noise(p, 90))[:, None], lip * smooth(-0.1, 0.4, n[:, 1]))
    return grade(c)


def panels(size):
    """Hair panels: painted strands along the lock, dark root and edges, lit ridge and tip. Above them flat swatches."""
    rows = round(size * STRIP)
    v_, u_ = np.mgrid[0:rows, 0:size]
    t = 1 - (v_ + 0.5) / rows  # 1 at the top of the strip in the image, which is the high end in uv
    t = np.clip((t / 0.8 - 0.03) / 0.94, 0, 1)
    across = (u_ + 0.5) / size * HAIR
    index = np.minimum(across.astype(int), HAIR - 1)
    a = np.clip((across - index - 0.06) / 0.88, 0, 1)
    tones = np.array([(0.185, 0.036, 0.034), (0.245, 0.050, 0.040), (0.32, 0.080, 0.050), (0.43, 0.135, 0.068), (0.54, 0.215, 0.098), (0.64, 0.300, 0.140), (0.80, 0.70, 0.61), (0.40, 0.15, 0.08)])
    # Strands converge at the tip and wave together.
    spread = (a - 0.5) * (1 + 1.1 * t ** 3) + 0.05 * np.sin(5.5 * t + index)
    q = np.column_stack([(spread * 15 + index * 40).ravel(), (t * 2.2).ravel(), np.full(t.size, 3.0)])
    coarse, fine = noise(q, 1.0).reshape(t.shape), noise(q * [3.4, 1.3, 1], 1.0).reshape(t.shape)
    light = 0.68 + 0.22 * smooth(0.2, 0.85, coarse) + 0.44 * smooth(0.25, 0.85, fine)
    # The light lies in a band over the fullest part of the lock.
    light *= 0.90 + 0.42 * np.exp(-(((t - 0.42 - 0.06 * coarse) / 0.17) ** 2))
    ridge = np.exp(-(((a - 0.5) / 0.27) ** 2))
    light *= (0.70 + 0.42 * ridge) * (0.62 + 0.46 * smooth(0.0, 0.35, t))
    # The picture's own strands, evened to each panel's tone.
    crops = [(600, 640, 220), (706, 660, 220), (655, 480, 230), (560, 440, 230), (470, 470, 220), (600, 440, 200), (706, 660, 220), (470, 470, 220)]
    left, upper, tall = np.array(crops, float)[index].transpose(2, 0, 1)
    pull = 0.5 + (a - 0.5) * (0.8 + 0.5 * t)
    real = picture(np.column_stack([(left + 74 * pull).ravel(), (upper + tall * t).ravel()])).reshape(*t.shape, 3) @ [0.3, 0.55, 0.15]
    level = np.array([real[index == i].mean() for i in range(HAIR)])[index]
    light *= 0.80 + 0.20 * np.clip(real / level, 0.25, 2.2)
    # Each lock runs from a dark red root to its own tone and out to gold.
    run = tones[index]
    hair = (index < 6)[..., None]
    run = run + (np.array([0.22, 0.036, 0.034]) - run) * hair * (0.80 * smooth(0.50, 0.0, t + 0.10 * (coarse - 0.5)))[..., None]
    warm = np.array([0.42, 0.52, 0.64, 0.76, 0.82, 0.84, 0, 0])[index]
    run = run + (np.array([0.80, 0.43, 0.17]) - run) * hair * (warm * smooth(0.60, 0.98, t + 0.18 * (fine - 0.5)))[..., None]
    c = run * light[..., None]
    glow = np.clip(smooth(0.62, 0.95, coarse) * ridge * smooth(0.15, 0.5, t) + 0.35 * smooth(0.75, 1, t), 0, 1)
    glow *= np.array([0.15, 0.25, 0.45, 0.65, 0.8, 0.8, 0.3, 0.6])[index]
    c += (np.array([0.86, 0.43, 0.20]) - c) * (glow * (index != 6) * 0.30)[..., None]
    # Blood soaks from the chin into the beard and runs out unevenly along the hairs.
    red = (index == 6) * smooth(0.86, 0.36, t + 0.55 * (noise(q * [0.22, 0.9, 1], 1.0).reshape(t.shape) - 0.5) + 0.12 * (fine - 0.5)) * (0.65 + 0.35 * fine)
    c += (BLOOD * 1.2 - c) * (red * 0.85)[..., None]
    c = grade(c.reshape(-1, 3)).reshape(c.shape)
    flat = np.array([(0.56, 0.085, 0.095), (0.86, 0.115, 0.120), (0.96, 0.89, 0.72), (0.10, 0.07, 0.07), (1.0, 0.14, 0.09), (0.93, 0.88, 0.82), (0, 0, 0), (0, 0, 0)])
    top = (v_ + 0.5) / rows < 0.2
    deep = np.array([(0.30, 0.016, 0.026), (0.30, 0.014, 0.024), (0.60, 0.40, 0.22)])
    place = u_ / size * 8
    at = np.minimum(place.astype(int), 7)
    tint = flat[at]
    graded_ = at < 3
    tint[graded_] = (deep[np.minimum(at, 2)] + (tint - deep[np.minimum(at, 2)]) * np.clip((place - at - 0.08) / 0.84, 0, 1)[..., None])[graded_]
    c[top] = tint[top]
    return c


def unwrap(mesh, size):
    """Charts for the sculpted surfaces above the panels; the face gets more texels than the coat."""
    points, faces, mats = np.array(mesh.v), np.array(mesh.f), np.array(mesh.mat)
    free = np.array([u is None for u in mesh.uv])
    kind = mats[faces[:, 0]]
    centre = points[faces].mean(1)
    under = (centre[:, 0] > 0.18) & (centre[:, 0] < 0.66) & (centre[:, 1] > 0.55) & (kind == "coat") & (size > 1000)
    uv = np.zeros((len(faces), 3, 2))
    for i in np.flatnonzero(~free):
        uv[i] = mesh.uv[i]
    at = xatlas.Atlas()
    groups = [free & (kind == "coat") & ~under, free & under, free & (kind == "face"), free & (kind == "chin")]
    groups = [g for g in groups if g.any()] if size > 1000 else [groups[0], *groups[2:]]
    for rows, gain in zip(groups, (1.0, UNDER, 2.1, 1.7) if size > 1000 else (1.0, 1.7, 1.3)):
        used, tris = np.unique(faces[rows], return_inverse=True)
        at.add_mesh((points[used] * gain).astype(np.float32), tris.reshape(-1, 3).astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 2, 6 if size > 1000 else 30
    pack.resolution, pack.padding, pack.bruteForce = size, 4, True
    at.generate(charts, pack)
    assert at.atlas_count == 1, at.atlas_count
    for k, rows in enumerate(groups):
        _, tris, place = at[k]
        uv[rows] = place[tris] * [1, 1 - STRIP] + [0, STRIP]
    return uv


def far_ears(c, p):
    """The middle tier's ears, painted on its fuller mane, which swallows the near tier's cups: a thick furry rim round a hollow
    that opens down into the mane. Measured as balls round a point on the mane, so its slope does not flatten them."""
    for s in (-1, 1):
        q = p - v(0.605, 1.085, s * 0.372)
        far, w = np.linalg.norm(q, axis=1), q[:, 1]
        hairs = noise(unit(q) * 5 + 14 * far[:, None] + s, 1.0)
        ragged = 0.30 * (hairs - 0.5) + 0.12 * (noise(p, 60) - 0.5)
        edge = far / 0.092 + ragged
        mix(c, c * [0.45, 0.36, 0.36], smooth(1.60, 1.0, edge) * smooth(0.04, -0.03, w) * 0.75)
        rim = grade(v(0.60, 0.31, 0.145) * (0.60 + 0.80 * hairs + 2.0 * np.clip(w, -0.08, 0.08))[:, None])
        mix(c, rim, smooth(1.05, 0.90, edge) * (0.35 + 0.65 * smooth(-0.060, -0.020, w)))
        hollow = np.linalg.norm(q - v(0.016, -0.014, 0), axis=1) / 0.066 + ragged
        mix(c, grade(v(0.13, 0.040, 0.030) * (0.5 + 1.0 * hairs)[:, None]), smooth(1.10, 0.72, hollow) * 0.95)


def painted(mesh, uv, size, source):
    points, faces, normals, mats = np.array(mesh.v), np.array(mesh.f), unit(np.array(mesh.n)), np.array(mesh.mat)
    rows = np.isin(mats[faces[:, 0]], ("coat", "face", "chin"))
    f = faces[rows]
    at, bary = raster(np.stack([uv[rows][..., 0] * size, (1 - uv[rows][..., 1]) * size], -1), size)
    used = at >= 0
    corner, b = f[at[used]], bary[used][..., None]
    p, n = (points[corner] * b).sum(1), unit((normals[corner] * b).sum(1))
    kind = mats[corner[:, 0]]
    c = np.zeros((len(p), 3))
    if source is None:
        for name, brush in (("coat", coat), ("face", face), ("chin", chin)):
            c[kind == name] = brush(p[kind == name], n[kind == name])
    else:
        # The far tiers sit off the near surface: hand them its finished colours, hair included.
        for name in ("coat", "face", "chin"):
            pick = kind == name
            known = source["m"] == name if name == "chin" else source["m"] != "chin"
            tree = cKDTree(np.column_stack([source["p"][known], source["n"][known] * 0.04]))
            _, near = tree.query(np.column_stack([p[pick], n[pick] * 0.04]), k=(12, 16)[size < 500])
            c[pick] = source["c"][known][near].mean(1)
            if name != "chin":
                # The fuller mane takes only hair colours, never the chest behind it; on the face, only where hair lies.
                covered = (name == "coat") | (p[pick][:, 1] > 1.07) | ((source["m"][known][near] == "lock").mean(1) > 0.5)
                hairy = np.flatnonzero(pick)[in_mane(p[pick]) & covered]
                hair = np.flatnonzero(source["m"] == "lock")[::29]
                _, near = cKDTree(source["p"][hair]).query(p[hairy], k=48)
                # Evened out over a few locks, with broad strands of its own along their fall instead of blotches.
                strands = np.clip(0.5 + 2.6 * fur(p[hairy], n[hairy], (0.34, 0.24)[size < 500]), 0, 1)[:, None]
                c[hairy] = source["c"][hair][near].mean(1) * (0.74 + 0.66 * strands)
                if size == SIZE[1] and len(hairy):
                    worn = c[hairy]
                    far_ears(worn, p[hairy])
                    c[hairy] = worn
    image = np.zeros((size, size, 3))
    image[used] = c
    image = image[tuple(distance_transform_edt(~used, return_distances=False, return_indices=True))]
    strip = panels(size)
    image[size - len(strip) :] = strip
    if source is None:
        # Everything a far tier may show, as coloured points: skin outside the hair, and the locks.
        lf = faces[mats[faces[:, 0]] == "lock"]
        luv = uv[mats[faces[:, 0]] == "lock"]
        share = np.random.default_rng(3).dirichlet((1, 1, 1), (len(lf), 40))
        spots = (luv[:, None] * share[..., None]).sum(2).reshape(-1, 2)
        lp = (points[lf][:, None] * share[..., None]).sum(2).reshape(-1, 3)
        ln = unit((normals[lf][:, None] * share[..., None]).sum(2)).reshape(-1, 3)
        lc = image[np.clip(((1 - spots[:, 1]) * size).astype(int), 0, size - 1), np.clip((spots[:, 0] * size).astype(int), 0, size - 1)]
        beard = np.repeat(np.array(mesh.bone)[lf[:, 0]] == "jaw", 40)
        gap = cKDTree(lp).query(p)[0]
        bare = (gap > 0.03) | (kind != "coat")
        source = dict(p=np.concatenate([p[bare], lp]), n=np.concatenate([n[bare], ln]), c=np.concatenate([c[bare], lc]), m=np.concatenate([kind[bare], np.where(beard, "chin", "lock")]))
    return image.clip(0, 1), source


# --------------------------------------------------------------------------- assembly


def gradient(points, parts):
    e = 0.005
    return unit(np.stack([distance(points + s, parts) - distance(points - s, parts) for s in np.eye(3) * e], 1))


def facets(points, faces):
    a, b, c = points[faces].transpose(1, 0, 2)
    out = np.zeros_like(points)
    for k in range(3):
        np.add.at(out, faces[:, k], np.cross(b - a, c - a))
    return unit(out)


def in_mane(p):
    """Points of a far tier that belong to its mane rather than to a limb, the back or the face."""
    near = np.full((2, len(p)), 9.0)
    for pr in full_mane(body())[0]:
        row = int(pr.bone == "mane")
        near[row] = np.minimum(near[row], pr.fn(p))
    return near[1] < near[0] + 0.012


def full_mane(parts):
    """For the far tiers the locks become part of the mass: a fuller mane with a few broad lobes."""
    add = list(parts[0])
    rng = np.random.default_rng(5)
    for i in range(9):
        a = 2 * np.pi * (i + 0.5) / 9
        up, across = np.cos(a), np.sin(a)
        add.append(ball("mane", (0.48 - 0.05 * max(0, -up), 0.90 + 0.35 * up - 0.10 * max(0, -up), 0.300 * across), (0.17, 0.14, 0.135), 0.11))
    add.append(ball("mane", (0.27, 0.92, 0), (0.25, 0.32, 0.36), 0.06))
    add.append(cone("mane", (0.52, 0.52, 0), (0.49, 0.36, 0), 0.12, 0.03, 0.06))
    add.append(ball("tail", (-1.12, 0.49, 0), (0.13, 0.075, 0.07), 0.02, -0.25))
    # Thick enough to stay round when the reducer leaves it a handful of triangles.
    add += [cone("tail", (-0.61, 0.78, 0), (-0.89, 0.53, 0), 0.058, 0.050, 0.03), cone("tail", (-0.89, 0.53, 0), (-1.08, 0.47, 0), 0.050, 0.050, 0.03)]
    small = lambda p: p.bone.startswith("paw") and (p.hi - p.lo).max() < 0.13
    add = [p for p in add if not small(p)]
    for name, (x, z) in PAWS.items():
        add.append(ball("paw" + name, (x + 0.02, 0.055, z), (0.135, 0.075, 0.105), 0.03))
    return add, [p for p in parts[1] if (p.hi - p.lo).max() > 0.15]


def build(lod):
    mesh = Mesh()
    near = body()
    # The locks grow on the bare mass; the crown's is then filled out, so nothing shows through under their arches.
    parts = full_mane(near) if lod else (near[0] + [ball("mane", (0.40, 0.925, 0), (0.29, 0.345, 0.280), 0.05), ball("mane", (0.515, 1.086, 0), (0.197, 0.177, 0.196), 0.05, -0.4)], *near[1:])
    step = 0.022 if lod else 0.0075
    for part, count, bone, shape in ((parts, BODY[lod], "body", "coat"), (lower_jaw(), JAW[lod], "jaw", "chin")):
        fine = surface(part, step if bone == "body" else 0.006)
        points, faces = reduce(*fine, count, FOCUS if not lod else [((0.84, 0.93, 0), 0.2, (1.7, 2.4)[lod - 1])] + FOCUS[3:])
        faces = outward(points, faces)[1]
        # Coarse triangles cut across the sculpt's creases: a far tier is lit by its own facets.
        normals = facets(points, faces) if lod else gradient(points, part)
        if bone == "body" and not lod:
            # The scalp at the hairline is lit like the locks over it.
            x, y, _ = points.T
            normals = unit(normals + v(1.1, 0, 0) * (smooth(1.02, 1.06, y) * smooth(0.80, 0.765, x) * smooth(0.50, 0.62, x))[:, None])
        if bone == "body":
            # The face is its own material: it splits off along the mane.
            c = points[faces].mean(1)
            skin = (c[:, 0] > 0.655) & (c[:, 1] > 0.70) | (not lod) & (np.linalg.norm((np.abs(c) - v(*EAR)) / [0.06, 0.095, 0.085], axis=1) < 1)
            for rows, name in ((~skin, "coat"), (skin, "face")):
                used, tris = np.unique(faces[rows], return_inverse=True)
                mesh.add(points[used], tris.reshape(-1, 3), name, "body", normals[used])
            skinned = len(mesh.v)
        else:
            inner = (points[:, 1] > 0.772) & (normals[:, 1] > 0.3)
            mesh.add(points, faces, shape, bone, unit(normals + inner[:, None] * v(1.3, 0, 0)))
    eyes(mesh, lod)
    if lod == 1:
        fangs(mesh)
    if not lod:
        mouth(mesh)
        claws(mesh)
        neck_flesh(mesh)
        stumps(mesh)
        whiskers(mesh)
        before, start = len(mesh.f), len(mesh.v)
        mane(mesh, near)
        trim_hidden(mesh, before, start)
        print("locks", len(mesh.f) - before)
    print("lod", lod, "triangles", len(mesh.f))
    return mesh, skinned


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def main(blueprint, prefix, atlas, finish=None):
    names = [b["name"] for b in json.loads(Path(blueprint).read_text())["bones"]]
    source = None
    for lod in range(3):
        size = SIZE[lod]
        mesh, skinned = build(lod)
        uv = unwrap(mesh, size)
        image, source = painted(mesh, uv, size, source)
        Image.fromarray(np.rint(image * 255).astype(np.uint8)).save(atlas.format(lod=lod), quality=92, method=6)
        index, value = weights(mesh, names, skinned)
        if finish:
            index, value = finish(mesh, names, index, value, skinned)
        points, faces = np.array(mesh.v), np.array(mesh.f)
        points[:, 1] -= points[:, 1].min()
        colours = np.zeros((len(points), 3))
        texel = np.clip((uv * [1, -1] + [0, 1]) * size, 0, size - 1).astype(int)
        colours[faces] = image[texel[..., 1], texel[..., 0]]
        Path(f"{prefix}.lod{lod}.json").write_text(json.dumps(dict(
            points=points.tolist(), faces=faces.tolist(), uv=uv.reshape(-1, 2).tolist(), normals=unit(np.array(mesh.n)).tolist(), colors=linear(colours).ravel().tolist(),
            indices=index.tolist(), weights=value.tolist(), roles=[2 if m == "eye" else -7 for m in mesh.mat])))
        print("bounds", points.min(0).round(2), points.max(0).round(2))


if __name__ == "__main__":
    main(*sys.argv[1:], finish=fit)
