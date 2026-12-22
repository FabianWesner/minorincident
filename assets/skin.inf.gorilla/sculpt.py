"""Authored infected gorilla: a distance-field body sculpted on the rig's rest joints,
authored teeth, eyes, nails and fur locks, and an atlas painted in 3D.

Run by build.py with the 3dpipeline Python: sculpt.py <blueprint.json> <out prefix> <atlas pattern>.
Game metres: x forward, y up, z to the figure's right. Writes <out prefix>.lodN.json and the atlases.
"""

import json
import sys

import fast_simplification
import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

STEP = 0.0078
LOW, HIGH = np.array([-0.85, -0.02, -1.02]), np.array([1.06, 1.92, 1.02])
SIZE = [2048, 512, 256]
# Triangles of the decimated body per LOD.
BODY = [4200, 640, 270]


def v(*a):
    return np.array(a, float)


def side(p, s):
    return v(p[0], p[1], p[2] * s)


# --------------------------------------------------------------------------- distance field


class Prim:
    def __init__(self, bone, mat, k, lo, hi, fn, flow=(0, -1, 0)):
        self.bone, self.mat, self.k, self.lo, self.hi, self.fn = bone, mat, k, lo, hi, fn
        self.flow = v(*flow) / np.linalg.norm(flow)


def cone(bone, mat, a, b, ra, rb, k=0.05, flow=None):
    a, b = v(*a), v(*b)
    axis = b - a
    length = max(axis @ axis, 1e-9)

    def fn(p):
        t = np.clip((p - a) @ axis / length, 0, 1)
        return np.linalg.norm(p - a - t[:, None] * axis, axis=1) - (ra + (rb - ra) * t)

    r = max(ra, rb)
    return Prim(bone, mat, k, np.minimum(a, b) - r, np.maximum(a, b) + r, fn, axis if flow is None else flow)


def ball(bone, mat, c, r, k=0.05, pitch=0.0, flow=(0, -1, 0)):
    """Ellipsoid, optionally pitched about z (positive raises the front)."""
    c, r = v(*c), v(*r)
    cs, sn = np.cos(pitch), np.sin(pitch)
    turn = np.array([[cs, sn, 0], [-sn, cs, 0], [0, 0, 1]])

    def fn(p):
        q = (p - c) @ turn.T
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-9)

    m = r.max()
    return Prim(bone, mat, k, c - m, c + m, fn, flow)


def grow(bone):
    """Head and fists are sculpted at one size and enlarged: (pivot, scale, shift)."""
    if bone == "head":
        return v(0.36, 1.30, 0), 1.18, v(0.02, -0.055, 0)
    if bone.startswith("hand"):
        return v(0.60, 0.0, -0.65 if bone == "handL" else 0.65), 1.42, v(-0.015, 0, -0.03 if bone == "handL" else 0.03)
    return v(0, 0, 0), 1.0, v(0, 0, 0)


def enlarged(points, bone):
    c, s, t = grow(bone)
    return c + (np.asarray(points) - c) * s + t


def reduced(points, bone):
    c, s, t = grow(bone)
    return c + (np.asarray(points) - c - t) / s


def enlarge(pr):
    c, s, t = grow(pr.bone)
    if s == 1:
        return pr
    fn = pr.fn
    return Prim(pr.bone, pr.mat, pr.k * s, enlarged(pr.lo, pr.bone), enlarged(pr.hi, pr.bone),
                lambda q: s * fn(reduced(q, pr.bone)), pr.flow)


def body():
    """Additive pieces, then carved ones, then pieces laid back over the carving."""
    add, cut, over = [], [], []
    a = add.append
    # trunk: a deep chest, a humped back, a small high-waisted pelvis
    a(ball("torso", "fur", (-0.04, 1.10, 0), (0.40, 0.34, 0.37), 0.08, 0.55, (-1, -0.5, 0)))
    a(ball("torso", "fur", (-0.16, 1.33, 0), (0.33, 0.29, 0.36), 0.11, 0.3, (-1, -0.7, 0)))
    a(ball("torso", "skin", (0.17, 0.97, 0), (0.18, 0.19, 0.27), 0.08, 0.5))
    a(cone("torso", "fur", (-0.10, 1.07, 0), (-0.37, 0.80, 0), 0.34, 0.27, 0.10, (-1, -0.8, 0)))
    a(ball("hip", "fur", (-0.42, 0.76, 0), (0.26, 0.25, 0.32), 0.09, 0.4, (-0.5, -1, 0)))
    # neck and trapezius rise behind the head
    a(cone("torso", "fur", (-0.08, 1.33, 0), (0.30, 1.37, 0), 0.27, 0.21, 0.09, (-1, -0.45, 0)))
    for s in (-1, 1):
        S = "L" if s < 0 else "R"
        shoulder, elbow, wrist = v(-0.01, 1.21, 0.43), v(0.16, 0.70, 0.62), v(0.50, 0.28, 0.65)
        sh, el, wr = side(shoulder, s), side(elbow, s), side(wrist, s)
        a(cone("torso", "fur", (-0.14, 1.34, s * 0.16), (-0.03, 1.28, s * 0.38), 0.21, 0.18, 0.09, (-0.5, -1, s)))
        a(ball("arm" + S, "fur", side(v(0.0, 1.21, 0.45), s), (0.23, 0.25, 0.22), 0.06, 0.3, el - sh))
        a(cone("arm" + S, "fur", sh, el + (sh - el) * 0.08, 0.215, 0.165, 0.055))
        a(ball("arm" + S, "fur", sh + (el - sh) * 0.46 + v(0.045, 0, 0), (0.16, 0.19, 0.15), 0.05, -0.3, el - sh))
        a(cone("foreArm" + S, "fur", el, el + (wr - el) * 0.55, 0.19, 0.27, 0.045))
        a(cone("foreArm" + S, "fur", el + (wr - el) * 0.55, wr, 0.27, 0.195, 0.05))
        a(ball("foreArm" + S, "fur", el + v(-0.07, -0.01, s * 0.01), (0.12, 0.13, 0.11), 0.05, 0.7, wr - el))
        # hand: a broad back, four curled fingers resting on their middle joints, a thumb
        a(cone("hand" + S, "fur", wr, v(0.63, 0.23, s * 0.65), 0.165, 0.14, 0.045, (1, -0.7, 0)))
        a(ball("hand" + S, "skin", (0.62, 0.19, s * 0.65), (0.13, 0.10, 0.185), 0.04, -0.35, (1, -0.6, 0)))
        for i, (dz, reach, size) in enumerate(((-0.128, -0.012, 0.92), (-0.044, 0.022, 1.04), (0.044, 0.016, 1.02), (0.126, -0.028, 0.9))):
            z = s * (0.65 + dz)
            root = (0.645 + reach, 0.230, z)
            knee = (0.765 + reach, 0.160, z + s * dz * 0.10)
            tip = (0.790 + reach, 0.052, z + s * dz * 0.20)
            a(cone("hand" + S, "skin", root, knee, 0.054 * size, 0.060 * size, 0.008, (1, -0.7, 0)))
            a(cone("hand" + S, "skin", knee, tip, 0.059 * size, 0.049 * size, 0.006))
        a(cone("hand" + S, "skin", (0.55, 0.20, s * 0.49), (0.66, 0.085, s * 0.47), 0.082, 0.062, 0.02))
        # legs: short, bowed, with long-toed feet
        hip, knee, ankle = v(-0.39, 0.76, s * 0.22), v(-0.29, 0.43, s * 0.39), v(-0.44, 0.14, s * 0.37)
        a(cone("leg" + S, "fur", hip, knee, 0.22, 0.155, 0.07))
        a(cone("shin" + S, "fur", knee, ankle, 0.15, 0.115, 0.045))
        a(cone("foot" + S, "skin", ankle, (-0.30, 0.085, s * 0.395), 0.115, 0.095, 0.05, (1, -0.3, 0)))
        a(ball("foot" + S, "skin", (-0.31, 0.078, s * 0.39), (0.17, 0.082, 0.15), 0.045, 0, (1, 0, 0)))
        for dz, x, r in ((-0.078, -0.17, 0.034), (-0.030, -0.15, 0.033), (0.015, -0.155, 0.032), (0.057, -0.17, 0.030), (0.096, -0.20, 0.027)):
            z = s * (0.385 + dz * 1.12)
            a(cone("foot" + S, "skin", (-0.25, 0.075, s * (0.385 + dz * 0.8)), (x + 0.02, 0.052, z + s * dz * 0.25), r * 1.45, r * 1.32, 0.005, (1, -0.2, 0)))
    # head: a high crested skull, a heavy brow, a short broad muzzle and a dropped jaw
    a(ball("head", "fur", (0.36, 1.43, 0), (0.23, 0.25, 0.245), 0.06, 0.15, (-1, 0.1, 0)))
    a(cone("head", "fur", (0.45, 1.56, 0), (0.24, 1.62, 0), 0.115, 0.095, 0.08, (-1, 0.35, 0)))
    a(ball("head", "face", (0.52, 1.36, 0), (0.135, 0.165, 0.200), 0.035))
    for s in (-1, 1):
        a(cone("head", "face", (0.660, 1.408, s * 0.012), (0.632, 1.448, s * 0.118), 0.066, 0.064, 0.022))
        a(cone("head", "face", (0.632, 1.448, s * 0.118), (0.525, 1.415, s * 0.200), 0.064, 0.036, 0.025))
        a(ball("head", "face", (0.575, 1.295, s * 0.120), (0.080, 0.070, 0.085), 0.030))
        # jaw hinge and cheek
        a(cone("head", "fur", (0.43, 1.30, s * 0.180), (0.55, 0.99, s * 0.130), 0.068, 0.062, 0.035, (0, -1, 0)))
    for s in (-1, 1):
        a(ball("head", "face", (0.716, 1.296, s * 0.060), (0.042, 0.032, 0.048), 0.014))
    a(cone("head", "face", (0.66, 1.405, 0), (0.735, 1.315, 0), 0.030, 0.036, 0.012))
    a(ball("head", "face", (0.62, 1.262, 0), (0.115, 0.090, 0.150), 0.028))
    a(ball("head", "face", (0.685, 1.305, 0), (0.060, 0.050, 0.090), 0.022))
    a(cone("head", "face", (0.645, 1.39, 0), (0.718, 1.318, 0), 0.028, 0.038, 0.018))
    a(ball("head", "face", (0.66, 1.215, 0), (0.095, 0.042, 0.158), 0.022))
    a(ball("head", "fur", (0.565, 0.960, 0), (0.135, 0.072, 0.155), 0.038, 0.12))
    a(ball("head", "fur", (0.52, 0.915, 0), (0.12, 0.085, 0.140), 0.055, 0.2, (0.15, -1, 0)))
    a(ball("head", "fur", (0.40, 1.11, 0), (0.11, 0.19, 0.165), 0.05))
    for z, root, tip, r in ((0.0, (0.50, 1.60), (0.27, 1.79), 0.068), (0.0, (0.38, 1.64), (0.10, 1.76), 0.075),
                            (0.095, (0.46, 1.58), (0.20, 1.72), 0.060), (0.170, (0.40, 1.53), (0.13, 1.63), 0.058),
                            
                            (0.0, (0.55, 0.95), (0.57, 0.80), 0.058), (0.085, (0.52, 0.96), (0.50, 0.83), 0.050)):
        for s in (-1, 1) if z else (1,):
            a(cone("head", "fur", (*root, s * z), (*tip, s * z * 1.15), r, 0.022, 0.03))
    # carve sockets, nostrils and the roar
    for s in (-1, 1):
        cut.append(ball("head", "socket", (0.668, 1.368, s * 0.092), (0.046, 0.028, 0.050), 0.016))
        cut.append(ball("head", "nostril", (0.752, 1.302, s * 0.046), (0.032, 0.020, 0.032), 0.008, -0.3))
    cut.append(ball("head", "mouth", (0.690, 1.102, 0), (0.175, 0.112, 0.120), 0.014, 0.05))
    cut.append(ball("head", "mouth", (0.575, 1.100, 0), (0.115, 0.130, 0.108), 0.02))
    # lips and tongue over the opening
    o = over.append
    arc = [(0.722, 1.182, 0.0), (0.712, 1.181, 0.062), (0.678, 1.168, 0.115), (0.630, 1.125, 0.138)]
    low = [(0.700, 0.992, 0.0), (0.690, 0.996, 0.062), (0.662, 1.014, 0.116), (0.626, 1.080, 0.142)]
    for row in (arc, low):
        for p, q in zip(row, row[1:]):
            for s in (-1, 1):
                r = 0.038 if row is low else 0.026
                o(cone("head", "lip", side(v(*p), s), side(v(*q), s), r, r, 0.012))
    for s in (-1, 1):
        o(ball("head", "fur", (0.525, 1.11, s * 0.140), (0.125, 0.155, 0.046), 0.03))
    for s in (-1, 1):
        for p, q, r in (((0.660, 1.378, 0.042), (0.674, 1.390, 0.094), 0.022), ((0.674, 1.390, 0.094), (0.645, 1.384, 0.142), 0.020),
                        ((0.662, 1.340, 0.052), (0.668, 1.331, 0.096), 0.012), ((0.668, 1.331, 0.096), (0.644, 1.342, 0.134), 0.012)):
            o(cone("head", "face", side(v(*p), s), side(v(*q), s), r, r, 0.008))
    o(ball("head", "tongue", (0.622, 1.028, 0), (0.108, 0.044, 0.092), 0.012, 0.16))
    for s in (-1, 1):
        S = "L" if s < 0 else "R"
        # ear: a rim around a shallow cup
        c = v(0.375, 1.385, s * 0.245)
        ring = [c + v(0.048 * np.cos(t), 0.060 * np.sin(t), s * 0.012 * np.cos(t)) for t in np.linspace(0, 2 * np.pi, 11)]
        for p, q in zip(ring, ring[1:]):
            o(cone("head", "ear", p, q, 0.019, 0.019, 0.012))
        o(ball("head", "ear", c - v(0.005, 0, s * 0.018), (0.040, 0.052, 0.020), 0.012))
    return tuple([enlarge(pr) for pr in group] for group in (add, cut, over))


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def field(points, prims, start=None, sign=1):
    """Blend prims into a distance field, visiting only the points each one can reach."""
    d = np.full(len(points), 1.0) if start is None else start
    for pr in prims:
        pad = pr.k + 0.05
        near = np.flatnonzero(np.all((points > pr.lo - pad) & (points < pr.hi + pad), axis=1))
        if not len(near):
            continue
        value = pr.fn(points[near])
        d[near] = smin(d[near], value, pr.k) if sign > 0 else -smin(-d[near], value, pr.k)
    return d


def distance(points, parts):
    add, cut, over = parts
    return field(points, over, field(points, cut, field(points, add), -1))


def coarse(parts):
    """The same figure without what a few hundred triangles cannot carry: fingers, toes, mane points, lids and lips."""
    add, cut, _ = parts
    small = lambda pr: pr.bone.startswith(("hand", "foot")) and pr.mat == "skin" and (pr.hi - pr.lo).max() < 0.2
    add = [pr for pr in add if not small(pr) and (pr.hi - pr.lo).min() > 0.09]
    for s in (-1, 1):
        S = "L" if s < 0 else "R"
        add.append(enlarge(ball("hand" + S, "skin", (0.71, 0.12, s * 0.65), (0.14, 0.10, 0.17), 0.05)))
        add.append(ball("foot" + S, "skin", (-0.27, 0.080, s * 0.39), (0.19, 0.092, 0.16), 0.04))
    return add, [pr for pr in cut if pr.mat == "mouth"], []


def surface(parts, step=STEP):
    axes = [np.arange(lo, hi, step) for lo, hi in zip(LOW, HIGH)]
    shape = tuple(len(a) for a in axes)
    grid = np.empty(shape, np.float32)
    yz = np.stack(np.meshgrid(axes[1], axes[2], indexing="ij"), -1).reshape(-1, 2)
    for i in range(0, shape[0], 24):
        xs = axes[0][i : i + 24]
        points = np.column_stack([np.repeat(xs, len(yz)), np.tile(yz, (len(xs), 1))])
        grid[i : i + len(xs)] = distance(points, parts).reshape(len(xs), shape[1], shape[2])
    verts, faces, _, _ = marching_cubes(grid, 0.0, spacing=(step,) * 3)
    return verts + LOW, faces.astype(np.int64)


FOCUS = [((0.66, 1.24, 0), 0.34, 2.6), ((0.71, 0.14, 0.65), 0.24, 1.7), ((0.71, 0.14, -0.65), 0.24, 1.7),
         ((-0.25, 0.06, 0.39), 0.18, 1.25), ((-0.25, 0.06, -0.39), 0.18, 1.25)]


def warp(points):
    """Magnify face and hands so that the reducer spends its triangles there."""
    out = points.copy()
    for c, radius, gain in FOCUS:
        delta = points - c
        w = np.clip(1 - np.linalg.norm(delta, axis=1) / (radius * 1.6), 0, 1)
        out += delta * ((gain - 1) * np.minimum(1, w * 2.2))[:, None]
    return out


def reduce(verts, faces, count, focus=True):
    moved = warp(verts) if focus else verts
    points, tris, collapses = fast_simplification.simplify(
        moved.astype(np.float32), faces.astype(np.int32), target_count=count, agg=4 if count > 2000 else 8, return_collapses=True)
    # Replay the collapses on the unwarped surface.
    points, tris, mapping = fast_simplification.replay_simplification(verts.astype(np.float32), faces.astype(np.int32), collapses)
    used, inverse = np.unique(tris, return_inverse=True)
    points = np.asarray(points, float)[used]
    # The replay can throw a vertex far off the surface (a spike below a fist): bring it back to the sculpt.
    gap, near = cKDTree(verts).query(points)
    points[gap > 0.02] = verts[near[gap > 0.02]]
    return points, inverse.reshape(-1, 3)


# --------------------------------------------------------------------------- authored pieces


class Mesh:
    def __init__(self, parts):
        self.parts = parts
        self.v, self.f, self.mat, self.bone, self.flow, self.tone = [], [], [], [], [], []
        self.shade = {}  # authored normals of fur cards, by vertex

    def add(self, verts, faces, mat, bone, flow, tone=0.5):
        base = len(self.v)
        n = len(verts)
        self.v.extend(np.asarray(verts, float))
        self.f.extend((np.asarray(faces) + base).tolist())
        self.mat.extend([mat] * n)
        self.bone.extend(bone if isinstance(bone, list) else [bone] * n)
        self.flow.extend([np.asarray(flow, float)] * n)
        self.tone.extend(np.broadcast_to(tone, n).tolist())


def spike(mesh, base, tip, radius, mat, bone, n=4, flat=1.0, across=None, curve=None, tone=None):
    """Closed-sided tapered cone. `flat` widens it along `across`; `curve` bows it in two segments."""
    base, tip = v(*base), v(*tip)
    w = tip - base
    w /= max(np.linalg.norm(w), 1e-9)
    u = np.cross(w, across if across is not None else v(0.3, 0.2, 0.9))
    u /= max(np.linalg.norm(u), 1e-9)
    side_axis = np.cross(u, w)
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda c, r: [c + u * np.cos(a) * r + side_axis * np.sin(a) * r * flat for a in t]
    rows = [ring(base, radius)]
    if curve is not None:
        rows.append(ring((base + tip) / 2 + v(*curve), radius * 0.62))
    verts = [p for row in rows for p in row] + [tip]
    faces = []
    for k in range(len(rows) - 1):
        for i in range(n):
            a, b = k * n + i, k * n + (i + 1) % n
            faces += [(a, b, b + n), (a, b + n, a + n)]
    last = (len(rows) - 1) * n
    faces += [(last + i, last + (i + 1) % n, len(verts) - 1) for i in range(n)]
    # Point every face away from the spine of the cone, which bends with the curve: judged against the straight axis, a
    # bowed lock came out inside out and lit as a pale card.
    pts = np.array(verts)
    spine = [pts[k * n : (k + 1) * n].mean(0) for k in range(len(rows))] + [tip]
    out = []
    for number, f in enumerate(faces):
        a, b, c = pts[list(f)]
        k = min(number // (2 * n), len(rows) - 1)
        start, along_ = spine[k], spine[k + 1] - spine[k]
        centre = (a + b + c) / 3
        axis_at = start + along_ * np.clip((centre - start) @ along_ / max(along_ @ along_, 1e-12), 0, 1)
        out.append(f if np.cross(b - a, c - a) @ (centre - axis_at) >= 0 else f[::-1])
    if tone is None:
        tone = [0.0] * (len(rows) * n) + [1.0]
        if curve is not None:
            tone = [0.0] * n + [0.55] * n + [1.0]
    mesh.add(verts, out, mat, bone, tip - base, np.array(tone, float) if np.ndim(tone) else tone)


def dome(mesh, centre, radii, mat, bone, n=8, rows=4):
    c, r = v(*centre), v(*radii)
    verts = [c - v(0, r[1], 0)]
    for k in range(1, rows):
        lat = -np.pi / 2 + np.pi * k / rows
        for i in range(n):
            a = 2 * np.pi * i / n
            verts.append(c + r * v(np.cos(lat) * np.cos(a), np.sin(lat), np.cos(lat) * np.sin(a)))
    verts.append(c + v(0, r[1], 0))
    faces = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    for k in range(rows - 2):
        for i in range(n):
            a, b = 1 + k * n + i, 1 + k * n + (i + 1) % n
            faces += [(a, a + n, b + n), (a, b + n, b)]
    top, last = len(verts) - 1, 1 + (rows - 2) * n
    faces += [(last + i, top, last + (i + 1) % n) for i in range(n)]
    pts = np.array(verts)
    faces = [f if np.cross(pts[f[1]] - pts[f[0]], pts[f[2]] - pts[f[0]]) @ (pts[list(f)].mean(0) - c) >= 0 else f[::-1] for f in faces]
    mesh.add(verts, faces, mat, bone, (0, 1, 0))


EYES = [(0.632, 1.366, 0.092)]


def mouth_and_eyes(mesh, lod):
    start = len(mesh.v)
    for s in (-1, 1):
        x, y, z = EYES[0]
        dome(mesh, (x, y, z * s), [(0.022, 0.016, 0.026), (0.026, 0.020, 0.030), (0.032, 0.024, 0.036)][lod], "eye", "head", [8, 5, 4][lod], [5, 3, 2][lod])
    n = [6, 3, 3][lod]
    teeth(mesh, lod, n)
    if lod == 0:
        # the pointed goatee, standing clear under the chin
        for z, drop in ((0.0, 0.17), (0.035, 0.14), (-0.035, 0.14), (0.068, 0.11), (-0.068, 0.11), (0.098, 0.08), (-0.098, 0.08)):
            x = 0.668 - abs(z) * 0.45
            spike(mesh, (x - 0.02, 0.962, z), (x + 0.012, 0.93 - drop, z * 0.7), 0.028, "lock", "head", 3, 0.55,
                  across=v(0, 0, 1), curve=(0.022, 0, 0))
    mesh.v[start:] = list(enlarged(mesh.v[start:], "head"))


def teeth(mesh, lod, n):
    """Moderate canines between full rows of blunt teeth; the far LODs keep each row as one ivory bar."""
    if lod == 2:
        block(mesh, (0.712, 1.155, 0), (0.008, 0.022, 0.070))
        block(mesh, (0.700, 1.036, 0), (0.008, 0.022, 0.070))
        return
    for s in (-1, 1):
        spike(mesh, (0.712, 1.184, s * 0.068), (0.730, 1.100, s * 0.072), 0.026, "tooth", "head", n, curve=(0.010, 0, 0))
        spike(mesh, (0.694, 0.992, s * 0.084), (0.722, 1.070, s * 0.090), 0.025, "tooth", "head", n, curve=(0.010, 0, 0))
    if lod:
        block(mesh, (0.716, 1.154, 0), (0.008, 0.022, 0.056))
        block(mesh, (0.706, 1.038, 0), (0.008, 0.021, 0.058))
        return
    for z in (-0.040, -0.0135, 0.0135, 0.040):
        block(mesh, (0.724, 1.152, z), (0.008, 0.023, 0.0122))
        block(mesh, (0.712, 1.042, z), (0.008, 0.022, 0.0122))
    for s in (-1, 1):
        for x, z in ((0.692, 0.102), (0.664, 0.118), (0.636, 0.126)):
            block(mesh, (x, 1.150, s * z), (0.012, 0.020, 0.009))
            block(mesh, (x - 0.012, 1.050, s * z), (0.012, 0.019, 0.009))


def block(mesh, centre, half):
    """A flat-ended tooth."""
    c, h = v(*centre), v(*half)
    corners = [c + h * v(x, y, z) for y in (-1, 1) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    faces = [(0, 1, 2), (0, 2, 3), (4, 6, 5), (4, 7, 6)]
    for i in range(4):
        j = (i + 1) % 4
        faces += [(i, i + 4, j + 4), (i, j + 4, j)]
    pts = np.array(corners)
    faces = [f if np.cross(pts[f[1]] - pts[f[0]], pts[f[2]] - pts[f[0]]) @ (pts[list(f)].mean(0) - c) >= 0 else f[::-1] for f in faces]
    mesh.add(corners, faces, "tooth", "head", (0, 1, 0))


def nails(mesh, lod):
    """Short flat nails laid on the ends of the fingers and toes."""
    if lod:
        return
    for s in (-1, 1):
        S = "L" if s < 0 else "R"
        for dz, reach, size in ((-0.128, -0.012, 0.92), (-0.044, 0.022, 1.04), (0.044, 0.016, 1.02), (0.126, -0.028, 0.9)):
            z = s * (0.65 + dz * 1.2)
            start = len(mesh.v)
            dome(mesh, (0.790 + reach + 0.041 * size, 0.064, z), (0.012, 0.028 * size, 0.029 * size), "nail", "hand" + S, 6, 3)
            mesh.v[start:] = list(enlarged(mesh.v[start:], "hand" + S))
        for dz, x, r in ((-0.078, -0.17, 0.034), (-0.030, -0.15, 0.033), (0.015, -0.155, 0.032), (0.057, -0.17, 0.030), (0.096, -0.20, 0.027)):
            z = s * (0.385 + dz * 1.12 + dz * 0.25)
            dome(mesh, (x + 0.02 + r * 1.22, 0.066, z), (0.012, r * 0.62, r * 0.72), "nail", "foot" + S, 5, 3)


def project(parts, p):
    """Pull a point onto the body surface and return it with its normal."""
    p = np.array(p, float)
    e = 0.004
    for _ in range(14):
        probes = np.vstack([p, p + np.eye(3) * e, p - np.eye(3) * e])
        d = distance(probes, parts)
        grad = (d[1:4] - d[4:7]) / (2 * e)
        norm = grad / max(np.linalg.norm(grad), 1e-9)
        p = p - norm * np.clip(d[0], -0.05, 0.05) * 0.9
    return p, norm


def lock(mesh, parts, at, flow, length, width, lift=0.35, bone=None, n=3, bow=0.22):
    """A thick lock of fur rooted on the surface, arched along `flow` so that its tip falls back onto the coat."""
    root, normal = project(parts, at)
    flow = v(*flow)
    along = flow - normal * (flow @ normal)
    along /= max(np.linalg.norm(along), 1e-9)
    # The tip comes back to the coat: a lock hugs the body instead of standing off it as a shard.
    laid, out = project(parts, root + along * length)
    if np.linalg.norm(laid - root - along * length) > length * 0.6:  # the projection ran off a thin part
        laid, out = root + along * length, normal
    tip = laid + out * (0.010 + length * lift * 0.5)
    tip[1] = max(tip[1], 0.06)
    across = np.cross(normal, along)
    spike(mesh, root - normal * 0.018 - along * 0.01, tip, width, "lock", bone or nearest_bone(parts, root), n,
          flat=0.55, across=across, curve=normal * (0.016 + length * bow * 0.45) if bow else None)


def nearest_bone(parts, p):
    q = p[None]
    best = min((pr for pr in parts[0]), key=lambda pr: pr.fn(q)[0])
    return best.bone


def locks(mesh, parts, lod):
    rng = np.random.default_rng(7)
    step = [1, 7, 0][lod]
    if not step:
        return
    jit = lambda s: rng.uniform(-s, s, 3)
    groups = []

    def row(points, flow, length, width, lift, count, spread, mirror=True):
        pts = [v(*p) for p in points]
        count = count * 9 // 10
        for i in range(count):
            t = i / max(count - 1, 1) * (len(pts) - 1)
            k = min(int(t), len(pts) - 2)
            p = pts[k] + (pts[k + 1] - pts[k]) * (t - k)
            for s in (-1, 1) if mirror else (1,):
                groups.append((side(p + jit(spread), s), side(v(*flow) + jit(0.12), s),
                               length * rng.uniform(1.25, 1.6), width * rng.uniform(0.85, 1.1), lift * rng.uniform(0.0, 0.12) + (0.22 if points[0][1] > 1.55 else 0)))

    # the swept crest
    row([(0.58, 1.60, 0.0), (0.42, 1.70, 0.0), (0.18, 1.66, 0.0)], (-0.55, 0.75, 0), 0.17, 0.050, 0.55, 9, 0.02, False)
    row([(0.55, 1.60, 0.065), (0.40, 1.68, 0.075), (0.18, 1.62, 0.08)], (-0.8, 0.45, 0.2), 0.15, 0.044, 0.40, 8, 0.02)
    row([(0.53, 1.54, 0.13), (0.36, 1.62, 0.16), (0.16, 1.54, 0.16)], (-0.9, 0.1, 0.45), 0.14, 0.040, 0.28, 7, 0.02)
    # temples, cheek ruff and beard
    row([(0.47, 1.50, 0.22), (0.30, 1.42, 0.28), (0.24, 1.24, 0.27)], (-0.8, -0.35, 0.5), 0.13, 0.038, 0.30, 7, 0.02)
    row([(0.47, 1.28, 0.22), (0.47, 1.12, 0.20), (0.52, 1.00, 0.17)], (-0.35, -0.8, 0.55), 0.14, 0.040, 0.32, 8, 0.018)
    row([(0.64, 0.95, 0.02), (0.60, 0.96, 0.08), (0.56, 1.00, 0.14)], (0.15, -1.0, 0.1), 0.13, 0.032, 0.18, 6, 0.012)
    row([(0.55, 0.91, 0.035), (0.50, 0.93, 0.11)], (0.05, -1.0, 0.1), 0.15, 0.038, 0.14, 4, 0.015)
    row([(0.56, 1.20, 0.185), (0.56, 1.06, 0.155), (0.62, 0.96, 0.09)], (-0.15, -1.0, 0.25), 0.11, 0.032, 0.22, 6, 0.012)
    row([(0.63, 0.93, 0.0), (0.62, 0.94, 0.07)], (0.16, -1.0, 0.05), 0.20, 0.042, 0.14, 7, 0.012)
    # mane over the hump, shoulders and back
    row([(0.15, 1.58, 0.05), (-0.20, 1.62, 0.08), (-0.45, 1.35, 0.08)], (-1, -0.35, 0.05), 0.20, 0.050, 0.40, 10, 0.04)
    row([(0.08, 1.52, 0.26), (-0.15, 1.52, 0.30), (-0.40, 1.22, 0.24)], (-0.9, -0.5, 0.2), 0.19, 0.048, 0.34, 10, 0.04)
    row([(0.05, 1.45, 0.50), (-0.08, 1.35, 0.60), (-0.05, 1.12, 0.64)], (-0.55, -0.85, 0.3), 0.18, 0.046, 0.34, 9, 0.04)
    row([(0.20, 1.36, 0.52), (0.18, 1.18, 0.64), (0.20, 0.98, 0.64)], (-0.1, -1.0, 0.3), 0.15, 0.040, 0.26, 7, 0.035)
    row([(-0.36, 1.10, 0.20), (-0.55, 0.88, 0.18), (-0.62, 0.70, 0.10)], (-0.6, -0.9, 0.1), 0.15, 0.040, 0.30, 7, 0.04)
    row([(-0.20, 1.02, 0.34), (-0.32, 0.86, 0.32)], (-0.5, -0.9, 0.3), 0.13, 0.036, 0.28, 4, 0.04)
    # shaggy upper arms
    row([(0.0, 1.34, 0.60), (0.02, 1.14, 0.70), (0.06, 0.94, 0.74)], (-0.6, -0.9, 0.1), 0.17, 0.050, 0.2, 6, 0.04)
    # elbows, forearm cuffs and thighs
    row([(0.04, 0.82, 0.68), (0.02, 0.68, 0.68), (0.10, 0.58, 0.70)], (-0.9, -0.55, 0.2), 0.17, 0.040, 0.38, 8, 0.03)
    row([(0.22, 0.66, 0.78), (0.32, 0.52, 0.83), (0.40, 0.42, 0.80)], (0.2, -0.95, 0.3), 0.14, 0.036, 0.30, 7, 0.03)
    row([(0.38, 0.62, 0.66), (0.48, 0.50, 0.64), (0.56, 0.40, 0.66)], (0.55, -0.8, 0.0), 0.14, 0.036, 0.26, 6, 0.04)
    row([(0.24, 0.56, 0.52), (0.36, 0.44, 0.50)], (0.1, -1.0, -0.2), 0.13, 0.034, 0.22, 4, 0.03)
    for i, (at, flow, length, width, lift) in enumerate(groups[::step]):
        if lod:
            length, width = length * 1.2, width * 1.7
        lock(mesh, parts, at, flow, length, width, lift, n=3, bow=0 if lod else 0.22)


def build(parts, lod):
    if lod:
        parts = coarse(parts)
        verts, faces = surface(parts, 0.028)
    else:
        verts, faces = SURFACE
    add, cut, over = parts
    verts, faces = reduce(verts, faces, BODY[lod], focus=lod == 0)
    mesh = Mesh(parts)
    # Material, bone and fur flow come from the nearest sculpting piece.
    prims = add + cut + over
    d = np.full((len(prims), len(verts)), 9.0)
    for i, pr in enumerate(prims):
        near = np.all((verts > pr.lo - 0.12) & (verts < pr.hi + 0.12), axis=1)
        if near.any():
            d[i, near] = np.abs(pr.fn(verts[near])) if pr in cut else pr.fn(verts[near])
    best = d.argmin(0)
    base = len(mesh.v)
    mesh.add(verts, faces, "", "", (0, 0, 0))
    for j, i in enumerate(best):
        mesh.mat[base + j] = prims[i].mat
        mesh.bone[base + j] = prims[i].bone
        mesh.flow[base + j] = prims[i].flow
    mesh.body = len(verts)
    count = [len(mesh.f)]
    for piece in (lambda: mouth_and_eyes(mesh, lod), lambda: nails(mesh, lod), lambda: locks(mesh, parts, lod)):
        piece()
        count.append(len(mesh.f))
    print("body, mouth, nails, locks:", np.diff([0, *count]))
    return mesh


# --------------------------------------------------------------------------- weights


def weights(mesh, bones):
    """Body vertices blend the bones of nearby pieces; authored pieces follow their own bone."""
    add = mesh.parts[0]
    names = [b["name"] for b in bones]
    pts = np.array(mesh.v)
    used = sorted({pr.bone for pr in add})
    d = np.full((len(used), len(pts)), 9.0)
    for pr in add:
        row = used.index(pr.bone)
        d[row] = np.minimum(d[row], pr.fn(pts))
    soft = np.full(len(used), 0.028)
    for i, name in enumerate(used):
        if name.startswith(("hand", "foot")):
            soft[i] = 0.018
    w = np.exp(-(d - d.min(0)) / soft[:, None]).T
    rigid = np.arange(len(pts)) >= mesh.body
    face = np.isin(np.array(mesh.mat), ["face", "lip", "mouth", "tongue", "ear", "socket", "nostril"])
    for i in np.flatnonzero(rigid | face):
        bone = mesh.bone[i] if not face[i] else "head"
        if mesh.mat[i] == "lock":
            bone = mesh.bone[i]  # rigid with its root: blended, it stretched into a stick between arm and chest
        w[i] = 0
        w[i, used.index(bone)] = 1
    # Smooth the blend along the surface so joints bend without creases.
    f = np.array(mesh.f)
    edges = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    edges = edges[(edges < mesh.body).all(1)]
    free = ~face[: mesh.body]
    for _ in range(4):
        total = w[: mesh.body].copy()
        count = np.ones(mesh.body)
        for a, b in ((0, 1), (1, 0)):
            np.add.at(total, edges[:, a], w[edges[:, b]])
            np.add.at(count, edges[:, a], 1)
        w[: mesh.body][free] = (total / count[:, None])[free]
    order = np.argsort(-w, axis=1)[:, :3]
    value = np.take_along_axis(w, order, 1)
    value /= value.sum(1, keepdims=True)
    value[value < 0.04] = 0
    value /= value.sum(1, keepdims=True)
    index = np.array([names.index(n) for n in used])[order]
    return index, value


# --------------------------------------------------------------------------- paint


@njit(cache=True)
def raster(tri, size):
    face = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), np.float64)
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-12:
            continue
        x0, x1 = max(0, int(min(a[0], b[0], c[0]) - 1)), min(size - 1, int(max(a[0], b[0], c[0]) + 1))
        y0, y1 = max(0, int(min(a[1], b[1], c[1]) - 1)), min(size - 1, int(max(a[1], b[1], c[1]) + 1))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -0.02:
                    continue
                face[y, x] = i
                bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, bary


@njit(cache=True)
def hash3(x, y, z):
    h = (x * 374761393 + y * 668265263 + z * 2147483647) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


@njit(cache=True)
def noise(p, freq):
    out = np.empty(len(p))
    for i in range(len(p)):
        x, y, z = p[i, 0] * freq + 100, p[i, 1] * freq + 100, p[i, 2] * freq + 100
        ix, iy, iz = int(x), int(y), int(z)
        fx, fy, fz = x - ix, y - iy, z - iz
        fx, fy, fz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
        total = 0.0
        for dx in range(2):
            for dy in range(2):
                for dz in range(2):
                    w = (fx if dx else 1 - fx) * (fy if dy else 1 - fy) * (fz if dz else 1 - fz)
                    total += w * hash3(ix + dx, iy + dy, iz + dz)
        out[i] = total
    return out


@njit(cache=True)
def cells(p, freq):
    """Distance to the nearest and second nearest cell point: creases run where they meet."""
    out = np.empty((len(p), 2))
    for i in range(len(p)):
        x, y, z = p[i, 0] * freq + 100, p[i, 1] * freq + 100, p[i, 2] * freq + 100
        ix, iy, iz = int(x), int(y), int(z)
        a = b = 9.0
        for dx in range(-1, 2):
            for dy in range(-1, 2):
                for dz in range(-1, 2):
                    cx, cy, cz = ix + dx, iy + dy, iz + dz
                    d = np.sqrt((cx + hash3(cx, cy, cz) - x) ** 2 + (cy + hash3(cy, cz, cx) - y) ** 2 + (cz + hash3(cz, cx, cy) - z) ** 2)
                    if d < a:
                        a, b = d, a
                    elif d < b:
                        b = d
        out[i, 0], out[i, 1] = a, b
    return out


@njit(cache=True)
def stroke(colour, weight_mask, ids, starts, points, centre, axis, length, width, tint, alpha):
    """Blend one tapered strand into the texels near it. `ids` are candidate texels per strand."""
    for s in range(len(centre)):
        for k in range(starts[s], starts[s + 1]):
            i = ids[k]
            if not weight_mask[i]:
                continue
            dx, dy, dz = points[i, 0] - centre[s, 0], points[i, 1] - centre[s, 1], points[i, 2] - centre[s, 2]
            t = dx * axis[s, 0] + dy * axis[s, 1] + dz * axis[s, 2]
            u = t / length[s]
            if abs(u) > 0.5:
                continue
            off = np.sqrt(max(dx * dx + dy * dy + dz * dz - t * t, 0.0))
            w = width[s] * (1 - abs(u) * 1.6)
            if off >= w:
                continue
            m = alpha[s] * min(1.0, 2.2 * (1 - off / w))
            lift = 1.0 + u * 0.55
            for c in range(3):
                colour[i, c] += (tint[s, c] * lift - colour[i, c]) * m


def mix(colour, target, amount):
    amount = np.clip(amount, 0, 1)[:, None]
    colour += (np.asarray(target, float) - colour) * amount


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blob(p, centre, radius, ragged, amount=0.45):
    d = np.linalg.norm((p - centre) / radius, axis=1) + (ragged - 0.5) * amount * 2
    return smooth(1.3, 0.45, d)


# Raw red where the coat has torn away: (centre, radii, strength).
WOUNDS = [
    ((0.62, 1.555, 0.0), (0.11, 0.10, 0.11), 0.9),
    ((0.06, 1.46, -0.44), (0.20, 0.14, 0.17), 0.9),
    ((-0.20, 1.54, -0.12), (0.22, 0.12, 0.16), 0.7),
    ((0.52, 0.40, 0.62), (0.16, 0.14, 0.18), 1.0),
    ((0.64, 0.30, 0.66), (0.11, 0.07, 0.17), 0.9),
    ((0.46, 0.48, -0.68), (0.17, 0.14, 0.15), 1.0),
    ((0.62, 0.28, -0.62), (0.09, 0.07, 0.12), 0.75),
    ((0.05, 1.20, 0.66), (0.10, 0.12, 0.08), 0.8),
    ((-0.34, 0.60, -0.46), (0.10, 0.13, 0.08), 0.7),
    ((0.02, 1.42, 0.46), (0.19, 0.14, 0.18), 0.85),
    ((0.30, 0.52, 0.72), (0.14, 0.18, 0.12), 0.7),
]
# Long gashes: ends and half width.
SLASH = [
    ((0.40, 0.52, 0.51), (0.63, 0.31, 0.72), 0.014),
    ((0.52, 0.46, -0.77), (0.66, 0.29, -0.70), 0.012),
    ((0.700, 1.36, -0.185), (0.690, 1.23, -0.150), 0.006),
]


def atlas(mesh, size):
    pts = np.array(mesh.v)
    faces = np.array(mesh.f)
    mats = np.array(mesh.mat)
    gain = np.select([np.isin(mats, ["face", "lip", "tongue", "mouth", "socket", "nostril"]), np.isin(mats, ["tooth", "eye"]),
                      mats == "skin", mats == "lock"], [1.9, 1.3, 1.25, 0.75], 1.0)
    # One vertex per (vertex, face material), so that each material can be scaled without stretching borders.
    kinds, code = np.unique(mats, return_inverse=True)
    code = code.ravel()
    key = faces * len(kinds) + code[faces[:, :1]]
    used, split = np.unique(key, return_inverse=True)
    split = split.reshape(faces.shape)
    original, kind = used // len(kinds), used % len(kinds)
    at = xatlas.Atlas()
    spread = pts[original] * gain[original][:, None] + kind[:, None] * [20.0, 0, 0]
    at.add_mesh(spread.astype(np.float32), split.astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 2, 8 if size > 1000 else 20
    pack.resolution, pack.padding, pack.bruteForce = size, 4 if size > 1000 else 2, size < 1000
    at.generate(charts, pack)
    print("atlas", at.width, at.height, at.atlas_count, at.chart_count)
    mapping, indices, uv = at[0]
    return original[mapping.astype(int)], indices.astype(int), uv


def vertex_normals(pts, faces):
    n = np.zeros_like(pts)
    cross = np.cross(pts[faces[:, 1]] - pts[faces[:, 0]], pts[faces[:, 2]] - pts[faces[:, 0]])
    for k in range(3):
        np.add.at(n, faces[:, k], cross)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def paint(mesh, mapping, indices, uv, size):
    pts = np.array(mesh.v)
    faces = np.array(mesh.f)
    normal = vertex_normals(pts, faces)
    face, bary = raster(np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[indices], size)
    used = face >= 0
    corner = mapping[indices[face[used]]]
    w = bary[used][:, :, None]
    p = (pts[corner] * w).sum(1)
    n = (normal[corner] * w).sum(1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    flow = (np.array(mesh.flow)[corner] * w).sum(1)
    tone = (np.array(mesh.tone)[corner] * w[:, :, 0]).sum(1)
    names = np.array(mesh.mat)
    mat = names[corner[:, 0]]
    is_body = corner[:, 0] < mesh.body

    # Soft transitions between materials, sampled from the sculpting pieces.
    add, cut, over = mesh.parts
    reach = {}
    for pr in add + cut + over:
        near = np.flatnonzero(is_body & np.all((p > pr.lo - 0.07) & (p < pr.hi + 0.07), axis=1))
        if not len(near):
            continue
        d = reach.setdefault(pr.mat, np.full(len(p), 9.0))
        value = pr.fn(p[near])
        d[near] = np.minimum(d[near], np.abs(value) if pr in cut else value)
    def within(name):
        return reach.get(name, np.full(len(p), 9.0))

    n1, n2, n3 = noise(p, 7.0), noise(p, 23.0), noise(p, 71.0)
    colour = np.zeros((len(p), 3))
    colour[:] = (60, 36, 40)
    mix(colour, (80, 46, 42), smooth(0.45, 0.75, n1))
    mix(colour, (48, 36, 46), smooth(0.5, 0.8, noise(p + 3.1, 5.0)))
    skin = np.zeros(len(p))
    fur_d = within("fur")
    for name in ("skin", "face", "ear", "lip"):
        skin = np.maximum(skin, smooth(0.028, -0.004, within(name) - fur_d + (n2 - 0.5) * 0.045))
    skin[~is_body] = 0
    hide = np.zeros((len(p), 3))
    hide[:] = (112, 76, 76)
    mix(hide, (136, 92, 86), smooth(0.4, 0.75, n1))
    mix(hide, (84, 58, 66), smooth(0.45, 0.8, noise(p + 9.0, 11.0)))
    # creased, pored hide
    warped = p + (np.column_stack([noise(p + 1, 30), noise(p + 2, 30), noise(p + 3, 30)]) - 0.5) * 0.02
    fine = cells(warped * [1.0, 1.9, 1.0], 34.0)
    mix(hide, (58, 34, 38), smooth(0.11, 0.0, fine[:, 1] - fine[:, 0]) * 0.38)
    hide *= (0.90 + 0.20 * n3)[:, None]
    colour += (hide - colour) * skin[:, None]

    # face: a bare mask with heavy folds
    local = p.copy()
    owner = np.array(mesh.bone)[corner[:, 0]]
    for bone in ("head", "handL", "handR"):
        rows = owner == bone
        local[rows] = reduced(p[rows], bone)
    x, y, z = local.T
    az = np.abs(z)
    front = smooth(0.50, 0.58, x) * smooth(0.965, 1.01, y) * smooth(1.60, 1.50, y) * smooth(0.215, 0.185, az) * (mat != "lock")
    mask = hide.copy()
    mix(mask, (116, 72, 74), front * 0.4)
    colour += (mask - colour) * (front * is_body)[:, None]
    face_area = front * is_body

    def crease(points, half, amount=1.0, colour_=(30, 14, 20), mirror=True):
        nonlocal colour
        half *= 1.3
        # Lay the line on the sculpt as it is now: a fold drawn a centimetre off the surface paints nothing.
        dense = [v(*a) + (v(*b) - v(*a)) * t for a, b in zip(points, points[1:]) for t in (0, 1 / 3, 2 / 3)] + [v(*points[-1])]
        points = [reduced(project(mesh.parts, enlarged(q, "head"))[0], "head") for q in dense]
        q = np.column_stack([x, y, az if mirror else z]) + (noise(p + 5, 45)[:, None] - 0.5) * 0.010
        d = np.full(len(p), 9.0)
        for a, b in zip(points, points[1:]):
            a, b = v(*a), v(*b)
            t = np.clip((q - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
            d = np.minimum(d, np.linalg.norm(q - a - t[:, None] * (b - a), axis=1))
        mix(colour, colour_, smooth(half * 2.6, half * 0.4, d) * np.minimum(1, amount * 1.25) * is_body)
        mix(colour, (164, 96, 90), smooth(half * 2.6, half * 0.5, np.abs(d - half * 3.0)) * amount * 0.45 * is_body)

    crease([(0.705, 1.415, 0.0), (0.69, 1.455, 0.035), (0.66, 1.50, 0.05)], 0.006)
    crease([(0.70, 1.455, 0.0), (0.69, 1.525, 0.012)], 0.007, 1.0)
    crease([(0.70, 1.44, 0.03), (0.68, 1.50, 0.07), (0.65, 1.525, 0.09)], 0.006, 0.95)
    crease([(0.69, 1.45, 0.11), (0.65, 1.49, 0.15), (0.59, 1.48, 0.19)], 0.006, 0.9)
    crease([(0.655, 1.50, 0.02), (0.625, 1.515, 0.09), (0.57, 1.50, 0.15)], 0.005, 0.7)
    crease([(0.66, 1.405, 0.035), (0.665, 1.415, 0.095), (0.625, 1.41, 0.150)], 0.008, 0.95)
    crease([(0.66, 1.350, 0.035), (0.655, 1.320, 0.095), (0.61, 1.325, 0.155)], 0.006, 0.9)
    crease([(0.645, 1.322, 0.055), (0.625, 1.29, 0.115), (0.585, 1.30, 0.165)], 0.004, 0.6)
    crease([(0.715, 1.325, 0.075), (0.700, 1.255, 0.125), (0.655, 1.195, 0.160), (0.62, 1.13, 0.168)], 0.006, 0.9)
    crease([(0.725, 1.355, 0.028), (0.72, 1.375, 0.0)], 0.004, 0.7)
    crease([(0.72, 1.245, 0.0), (0.715, 1.215, 0.0)], 0.004, 0.55)
    crease([(0.645, 0.99, 0.10), (0.59, 0.94, 0.135), (0.54, 0.98, 0.17)], 0.005, 0.6)
    crease([(0.675, 1.385, 0.140), (0.645, 1.375, 0.175), (0.60, 1.39, 0.200)], 0.004, 0.8)
    crease([(0.675, 1.355, 0.142), (0.64, 1.33, 0.180)], 0.004, 0.7)
    crease([(0.70, 1.285, 0.105), (0.675, 1.255, 0.150), (0.63, 1.255, 0.185)], 0.004, 0.7)
    crease([(0.66, 1.475, 0.03), (0.625, 1.49, 0.11)], 0.004, 0.8)
    mix(colour, (168, 108, 100), blob(local, v(0.69, 1.245, 0), v(0.07, 0.05, 0.12), n2) * 0.35 * is_body)
    for centre, radius, amount in (((0.70, 1.455, 0.085), (0.06, 0.028, 0.075), 0.55), ((0.73, 1.325, 0.0), (0.05, 0.022, 0.06), 0.45),
                                   ((0.62, 1.315, 0.15), (0.07, 0.035, 0.055), 0.4), ((0.72, 1.235, 0.06), (0.06, 0.022, 0.09), 0.45)):
        lit = blob(np.column_stack([x, y, az]), v(*centre), v(*radius), n3, 0.3) * is_body
        mix(colour, (188, 124, 110), lit * amount)
    # the nose pad is darker and rimmed
    nose = blob(p, v(0.74, 1.305, 0), v(0.05, 0.045, 0.092), n3, 0.1) * is_body
    mix(colour, (72, 44, 50), nose * 0.7)
    # deep sockets with a red bloom around each eye
    for s in (-1, 1):
        eye = np.linalg.norm((local - side(v(*EYES[0]), s)) / [0.062, 0.042, 0.066], axis=1)
        mix(colour, (150, 30, 30), smooth(1.45, 0.8, eye) * 0.55 * face_area)
        mix(colour, (30, 10, 14), smooth(0.95, 0.55, eye) * is_body)

    # torn hide
    raw = np.zeros(len(p))
    for centre, radius, strength in WOUNDS:
        raw = np.maximum(raw, blob(p, v(*centre), v(*radius), noise(p + 11, 17.0), 0.55) * strength)
    red = np.zeros((len(p), 3))
    red[:] = (142, 30, 36)
    mix(red, (108, 22, 32), smooth(0.45, 0.75, n2))
    mix(red, (160, 62, 58), smooth(0.62, 0.85, n3))
    raw *= np.where((mat == "tooth") | (mat == "eye") | (mat == "nail"), 0, 1)
    colour += (red - colour) * (raw * 0.92)[:, None]

    # the top of the coat and of the brow catches the sun: paint it deeper so it stays brown-purple in game light
    colour *= (1 - 0.38 * smooth(0.1, 0.85, n[:, 1]) * ~np.isin(mat, ["tooth", "eye", "nail"]))[:, None]

    # fur strands, laid in 3D along each piece's flow
    furry = ((1 - skin) * (1 - face_area) > 0.5) & np.isin(mat, ["fur", "lock", "skin", "face"])
    fur_colour = colour.copy()
    fur_colour[mat == "lock"] *= (0.60 + 0.40 * tone[mat == "lock"])[:, None]
    colour[mat == "lock"] = fur_colour[mat == "lock"]
    strands(colour, furry, p, n, flow, raw, mat == "lock", size)

    # mouth interior, lips, tongue
    inside = ((mat == "mouth") | (within("mouth") < 0.012)) & is_body & (mat != "lip") & (mat != "tongue")
    cavity = smooth(0.56, 0.70, x)
    mix(colour, (78, 14, 22), inside * 1.0)
    mix(colour, (164, 44, 48), inside * cavity * 0.8)
    gum = inside & ((np.abs(y - 1.175) < 0.018) | (np.abs(y - 1.000) < 0.018)) & (x > 0.62)
    mix(colour, (150, 52, 58), gum * 0.9)
    lip = smooth(0.012, -0.006, within("lip")) * is_body
    mix(colour, (120, 62, 68), lip * 0.9)
    mix(colour, (66, 28, 36), lip * smooth(0.55, 0.8, noise(p * [1, 0.3, 1], 90)) * 0.7)
    tongue = (mat == "tongue") | ((within("tongue") < 0.004) & is_body)
    mix(colour, (176, 62, 66), tongue * 1.0)
    mix(colour, (112, 30, 42), tongue * smooth(0.012, 0.0, az))
    mix(colour, (80, 20, 30), tongue * smooth(0.64, 0.55, x))
    for name, tint in (("nostril", (22, 8, 10)),):
        mix(colour, tint, smooth(0.008, -0.004, within(name)) * is_body)
    # ears: pale cup, darker rim
    ear = (mat == "ear") & is_body
    for s in (-1, 1):
        r = np.linalg.norm((local[:, :2] - [0.375, 1.385]) / [0.072, 0.085], axis=1)
        cup = ear & (z * s > 0.22)
        mix(colour, (150, 92, 88), cup * 0.6)
        mix(colour, (74, 40, 46), cup * smooth(0.65, 0.25, r))
    # teeth
    tooth = mat == "tooth"
    ivory = np.zeros((len(p), 3))
    ivory[:] = (226, 208, 172)
    mix(ivory, (160, 116, 80), smooth(0.55, 0.05, tone) * 0.85)
    mix(ivory, (190, 150, 110), smooth(0.6, 0.85, n3) * 0.5)
    colour[tooth] = ivory[tooth]
    nail = mat == "nail"
    colour[nail] = (np.array([58, 38, 40]) + (tone[nail] * 46)[:, None]) * (0.85 + 0.3 * n3[nail])[:, None]

    # finger and toe joints: ringed creases and dusty knuckles
    for s in (-1, 1):
        hand = is_body & (skin > 0.4) & (z * s > 0.45) & (y < 0.34) & (x > 0.6)
        for level in (0.215, 0.195, 0.172, 0.085, 0.068):
            wob = (noise(p + 2, 60) - 0.5) * 0.007
            mix(colour, (52, 30, 34), hand * smooth(0.007, 0.001, np.abs(y + wob - level)) * 0.6)
        mix(colour, (164, 112, 104), hand * smooth(0.05, 0.0, np.linalg.norm(np.column_stack([x - 0.805, y - 0.160]), axis=1)) * 0.5)
        toes = is_body & (z * s > 0.25) & (y < 0.12) & (x < -0.1) & (x > -0.3)
        for level in (-0.215, -0.195):
            mix(colour, (52, 30, 34), toes * smooth(0.006, 0.001, np.abs(x - level)) * 0.7)

    # gashes: dark core, red lips
    for a, b, half in SLASH:
        a, b = v(*a), v(*b)
        t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
        d = np.linalg.norm(p - a - t[:, None] * (b - a), axis=1) + (n2 - 0.5) * half * 1.2
        taper = half * (0.35 + 1.3 * np.sqrt(np.clip(t * (1 - t), 0, 1)))
        on = ~np.isin(mat, ["tooth", "eye", "nail"])
        mix(colour, (170, 56, 58), smooth(taper * 2.4, taper * 1.2, d) * on)
        mix(colour, (58, 4, 12), smooth(taper * 1.2, taper * 0.5, d) * on)
        mix(colour, (214, 122, 106), smooth(taper * 0.45, taper * 0.1, np.abs(d - taper * 1.3)) * on * 0.6)

    # a torn flap of pale skin on the left upper arm, as on the target
    on = is_body | (mat == "lock")
    q = (p - v(0.09, 1.04, 0.68)) / v(0.085, 0.125, 0.12)
    torn = np.linalg.norm(q * [1.25, 0.95, 1.0], axis=1) + (noise(p + 4, 45.0) - 0.5) * 0.9
    mix(colour, (112, 26, 34), smooth(1.35, 1.0, torn) * on)
    mix(colour, (146, 100, 100), smooth(0.92, 0.84, torn) * on)
    mix(colour, (86, 20, 28), smooth(0.14, 0.04, np.abs(q[:, 0] + 0.6 * q[:, 1] + (n3 - 0.5) * 0.3)) * smooth(0.9, 0.7, torn) * on)
    mix(colour, (104, 56, 66), smooth(0.92, 0.84, torn) * smooth(0.0, -0.7, q[:, 1]) * on)

    # locks: a dark brown-purple coat, warm only at the very ends; a red goatee under the chin
    lk = mat == "lock"
    streak = noise(p * [1.0, 0.5, 1.0], 80.0)[lk]
    coat = colour[lk] * (0.46 + 0.30 * smooth(0.0, 0.9, tone[lk]))[:, None]
    mix(coat, (70, 30, 32), smooth(0.82, 1.0, tone[lk]) * 0.4)
    coat *= (0.82 + 0.36 * streak)[:, None]
    chin = blob(p, v(0.69, 0.80, 0.0), v(0.14, 0.20, 0.19), n3, 0.2)[lk]
    mix(coat, (216, 62, 44), np.minimum(1, chin * 1.8))
    colour[lk] = coat

    # baked occlusion from the sculpt, and a soft painted top light
    shade = np.ones(len(p))
    for reach_, amount in ((0.025, 0.30), (0.07, 0.30), (0.17, 0.22)):
        free = distance(p + n * reach_, mesh.parts) / reach_
        shade *= 1 - amount * (1 - np.clip(free, 0, 1))
    shade[~is_body & (mat != "lock")] = np.maximum(shade[~is_body & (mat != "lock")], 0.82)
    shade[mat == "lock"] = np.maximum(shade[mat == "lock"], 0.7)
    colour *= (shade * (0.90 + 0.20 * np.clip(n[:, 1], -0.5, 1)) * (0.86 + 0.14 * smooth(0.0, 0.9, y)))[:, None]

    # the eyes burn: unshaded, with a hot centre
    eye = mat == "eye"
    for s in (-1, 1):
        d = np.linalg.norm((reduced(p[eye], "head") - side(v(*EYES[0]) + [0.028, 0, 0], s)) / 0.030, axis=1)
        sel = np.flatnonzero(eye)[p[eye][:, 2] * s > 0]
        dd = d[p[eye][:, 2] * s > 0]
        glow = np.tile([232.0, 20, 12], (len(sel), 1))
        mix(glow, (255, 130, 60), smooth(0.85, 0.35, dd))
        mix(glow, (255, 150, 90), smooth(0.25, 0.08, dd))
        colour[sel] = glow

    image = np.zeros((size, size, 3))
    image[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    image = image[tuple(nearest)].clip(0, 255).round().astype(np.uint8)
    return image, (p, n, mat, colour)


def strands(colour, furry, p, n, flow, raw, locked, size):
    rng = np.random.default_rng(11)
    ids = np.flatnonzero(furry)
    if size < 1000 or not len(ids):
        return
    tree = cKDTree(p[ids])
    base = colour.copy()
    mask = np.zeros(len(p), np.bool_)
    mask[ids] = True
    for count, long_, wide, strength in ((9000, 0.11, 0.0090, 0.55), (26000, 0.075, 0.0045, 0.75), (16000, 0.050, 0.0028, 0.8)):
        pick = ids[rng.choice(len(ids), count, replace=False)]
        axis = flow[pick] - n[pick] * (flow[pick] * n[pick]).sum(1)[:, None]
        axis += (rng.uniform(-1, 1, (count, 3))) * 0.22
        axis -= n[pick] * (axis * n[pick]).sum(1)[:, None]
        axis /= np.maximum(np.linalg.norm(axis, axis=1, keepdims=True), 1e-9)
        tint = base[pick].copy()
        kind = rng.random(count)
        tint[kind < 0.40] *= 0.55
        light = (kind > 0.66) & (kind <= 0.94)
        tint[light] = tint[light] * 1.30 + [8, 2, 2]
        tips = (kind > 0.94) & (n[pick, 1] > 0.0) & ~locked[pick]
        tint[tips] = tint[tips] * 0.55 + np.array([136, 80, 66]) * 0.45
        hot = tips & (raw[pick] > 0.3)
        tint[hot] = (182, 74, 68)
        length = rng.uniform(0.7, 1.3, count) * long_
        centre = p[pick]
        near = tree.query_ball_point(centre, long_ * 0.62)
        starts = np.concatenate([[0], np.cumsum([len(a) for a in near])])
        flat = ids[np.concatenate([np.asarray(a, np.int64) for a in near])]
        stroke(colour, mask, flat, starts, p, centre, axis, length, np.full(count, wide), tint, np.full(count, strength))


# --------------------------------------------------------------------------- output


def linear(rgb):
    c = rgb / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def transfer(source, p, n, mat):
    """Coarse LODs sit off the LOD0 surface: hand them its finished colour."""
    sp, sn, smat, sc = source
    out = np.zeros((len(p), 3))
    for k in np.unique(mat):
        rows = mat == k
        known = smat == k
        if not known.any():
            known = smat == "fur"
        _, at = cKDTree(np.hstack([sp[known], sn[known] * 0.05])).query(np.hstack([p[rows], n[rows] * 0.05]), k=12)
        out[rows] = sc[known][at].mean(1)
    return out


def main(blueprint, prefix, atlas_pattern):
    global SURFACE
    data = json.loads(open(blueprint).read())
    parts = body()
    SURFACE = surface(parts)
    print("high", len(SURFACE[1]))
    source = None
    for lod in range(3):
        mesh = build(parts, lod)
        size = SIZE[lod]
        mapping, indices, uv = atlas(mesh, size)
        if lod == 0:
            image, source = paint(mesh, mapping, indices, uv, size)
        else:
            pts, faces = np.array(mesh.v), np.array(mesh.f)
            normal = vertex_normals(pts, faces)
            face, bary = raster(np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[indices], size)
            used = face >= 0
            corner = mapping[indices[face[used]]]
            w = bary[used][:, :, None]
            colour = transfer(source, (pts[corner] * w).sum(1), (normal[corner] * w).sum(1), np.array(mesh.mat)[corner[:, 0]])
            colour *= np.where(np.array(mesh.mat)[corner[:, 0]] == "fur", 0.70, 1.0)[:, None]
            image = np.zeros((size, size, 3))
            image[used] = colour
            nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
            image = image[tuple(nearest)].clip(0, 255).round().astype(np.uint8)
        Image.fromarray(image).save(atlas_pattern.format(lod=lod), quality=93, method=6)
        index, value = weights(mesh, data["bones"])
        pts = np.array(mesh.v)
        pts[:, 1] -= pts[:, 1].min()
        # Vertex colour: what the atlas shows at each corner.
        vc = np.zeros((len(pts), 3))
        texel = np.clip((uv * size).astype(int), 0, size - 1)
        vc[mapping] = image[texel[:, 1], texel[:, 0]]
        corners = np.zeros((len(indices) * 3, 2))
        corners[:] = uv[indices].reshape(-1, 2)
        corners[:, 1] = 1 - corners[:, 1]  # Blender counts rows from the bottom
        faces = mapping[indices]
        normal = vertex_normals(np.array(mesh.v), np.array(mesh.f))
        for i, n in mesh.shade.items():
            normal[i] = n
        out = dict(
            normals=normal.tolist(), points=pts.tolist(), faces=faces.tolist(), uv=corners.tolist(), colors=linear(vc).ravel().tolist(),
            indices=index.tolist(), weights=value.tolist(), roles=[2 if m == "eye" else -7 for m in mesh.mat],
        )
        open(f"{prefix}.lod{lod}.json", "w").write(json.dumps(out))
        print("lod", lod, "triangles", len(faces), "verts", len(pts), "size", size,
              "bounds", pts.min(0).round(2), pts.max(0).round(2))


if __name__ == "__main__":
    main(*sys.argv[1:])
