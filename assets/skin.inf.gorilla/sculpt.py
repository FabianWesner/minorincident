"""Authored infected gorilla: a distance-field body sculpted on the rig's rest joints,
authored teeth, eyes, nails and fur locks, and an atlas painted in 3D.

Run by build.py with the 3dpipeline Python: sculpt.py <blueprint.json> <out prefix> <atlas pattern> [healthy].
`healthy` builds the zoo's own gorilla on the same body: a closed, calm face, a silver saddle and no wounds.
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

from target import TILE_SCALE, TILE_WIDE, Target

# Fingers from the thumb side outward: (offset, reach, thickness); toes: (offset, tip, thickness).
FINGERS = ((-0.144, -0.018, 0.95), (-0.049, 0.024, 1.06), (0.049, 0.014, 1.04), (0.144, -0.036, 0.92))
TOES = ((-0.092, -0.150, 0.042), (-0.038, -0.105, 0.037), (0.009, -0.108, 0.036), (0.054, -0.128, 0.034), (0.095, -0.165, 0.031))
toe_z = lambda dz: 0.385 + dz * 2.0
STEP = 0.0078
LOW, HIGH = np.array([-0.85, -0.02, -1.02]), np.array([1.06, 2.08, 1.02])
SIZE = [2048, 512, 256]
# Triangles of the decimated body per LOD.
# The healthy gorilla of the zoo instead of the infected one.
HEALTHY = False
BODY = [4650, 860, 245]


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


def jaw(y, angle, reach):
    """A point of the tooth arch."""
    return v(0.595 + (reach + 0.012) * np.cos(angle), y, (reach + 0.024) * np.sin(angle))


def maw(o):
    """Lips, gums and tongue laid over the carved roar."""
    arc = [(0.722, 1.182, 0.0), (0.712, 1.181, 0.062), (0.678, 1.168, 0.115), (0.630, 1.125, 0.138)]
    low = [(0.694, 0.938, 0.0), (0.684, 0.942, 0.062), (0.656, 0.962, 0.116), (0.622, 1.046, 0.144)]
    for row in (arc, low):
        for p, q in zip(row, row[1:]):
            for s in (-1, 1):
                r = 0.040 if row is low else 0.032
                o(cone("head", "lip", side(v(*p), s), side(v(*q), s), r, r, 0.012))
    for y, reach in ((1.166, 0.086), (0.972, 0.080)):  # gums behind the lips carry the teeth
        ring = [jaw(y, t, reach) for t in np.linspace(-1.45, 1.45, 9)]
        for p, q in zip(ring, ring[1:]):
            o(cone("head", "gum", p, q, 0.020, 0.020, 0.008))
    for s in (-1, 1):
        o(ball("head", "fur", (0.525, 1.085, s * 0.146), (0.125, 0.180, 0.046), 0.03))
    o(ball("head", "tongue", (0.575, 0.985, 0), (0.090, 0.040, 0.076), 0.012, 0.10))


def body():
    """Additive pieces, then carved ones, then pieces laid back over the carving."""
    add, cut, over = [], [], []
    a = add.append
    # trunk: a deep chest, a humped back, a small high-waisted pelvis
    a(ball("torso", "fur", (-0.04, 1.10, 0), (0.40, 0.34, 0.37), 0.08, 0.55, (-1, -0.5, 0)))
    a(ball("torso", "fur", (-0.16, 1.33, 0), (0.33, 0.29, 0.36), 0.11, 0.3, (-1, -0.7, 0)))
    a(ball("torso", "fur", (0.17, 0.97, 0), (0.18, 0.19, 0.27), 0.08, 0.5, (-0.3, -1, 0)))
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
        a(cone("foreArm" + S, "fur", el, el + (wr - el) * 0.60, 0.185, 0.275, 0.045))
        a(cone("foreArm" + S, "fur", el + (wr - el) * 0.60, wr, 0.275, 0.228, 0.05))
        a(ball("foreArm" + S, "fur", el + v(-0.07, -0.01, s * 0.01), (0.12, 0.13, 0.11), 0.05, 0.7, wr - el))
        # hand: a broad padded back, four thick fingers curled onto their knuckles, a folded thumb
        a(cone("hand" + S, "fur", wr, v(0.62, 0.225, s * 0.65), 0.178, 0.128, 0.040, (1, -0.7, 0)))
        a(ball("hand" + S, "skin", (0.62, 0.175, s * 0.65), (0.125, 0.115, 0.180), 0.04, -0.35, (1, -0.6, 0)))
        for dz, reach, size in FINGERS:
            z, out = s * (0.65 + dz), s * dz
            bone, k = "hand" + S, 0.004
            a(cone(bone, "skin", (0.635 + reach, 0.205, z), (0.735 + reach, 0.172, z + out * 0.10), 0.054 * size, 0.058 * size, 0.010, (1, -0.7, 0)))
            a(cone(bone, "skin", (0.735 + reach, 0.172, z + out * 0.10), (0.788 + reach, 0.112, z + out * 0.16), 0.058 * size, 0.056 * size, k))
            a(cone(bone, "skin", (0.788 + reach, 0.112, z + out * 0.16), (0.775 + reach, 0.058, z + out * 0.18), 0.056 * size, 0.051 * size, k))
        a(cone("hand" + S, "skin", (0.57, 0.17, s * 0.52), (0.655, 0.095, s * 0.475), 0.080, 0.062, 0.03))
        a(cone("hand" + S, "skin", (0.655, 0.095, s * 0.475), (0.690, 0.058, s * 0.485), 0.062, 0.050, 0.008))
        # legs: short, bowed, with long-toed feet
        hip, knee, ankle = v(-0.39, 0.76, s * 0.22), v(-0.29, 0.43, s * 0.39), v(-0.44, 0.14, s * 0.37)
        a(cone("leg" + S, "fur", hip, knee, 0.22, 0.155, 0.07))
        a(cone("shin" + S, "fur", knee, ankle, 0.15, 0.115, 0.045))
        a(cone("foot" + S, "skin", ankle, (-0.30, 0.085, s * 0.395), 0.115, 0.095, 0.05, (1, -0.3, 0)))
        a(ball("foot" + S, "skin", (-0.31, 0.078, s * 0.39), (0.17, 0.082, 0.165), 0.045, 0, (1, 0, 0)))
        for dz, x, r in TOES:
            z = s * toe_z(dz)
            a(cone("foot" + S, "skin", (-0.27, 0.080, s * (0.385 + dz * 0.85)), (x - 0.02, 0.066, z), r * 1.35, r * 1.16, 0.006, (1, -0.2, 0)))
            a(cone("foot" + S, "skin", (x - 0.02, 0.066, z), (x + 0.035, r * 1.22, z + s * dz * 0.12), r * 1.16, r * 1.20, 0.003, (1, -0.2, 0)))
    # head: a high crested skull, a heavy brow, a short broad muzzle and a dropped jaw
    a(ball("head", "fur", (0.36, 1.43, 0), (0.23, 0.25, 0.245), 0.06, 0.15, (-1, 0.1, 0)))
    a(cone("head", "fur", (0.45, 1.56, 0), (0.24, 1.62, 0), 0.115, 0.095, 0.08, (-1, 0.35, 0)))
    a(ball("head", "face", (0.52, 1.36, 0), (0.135, 0.165, 0.200), 0.035))
    if HEALTHY:
        # a full round muzzle over a small chin, cheeks and throat in fur
        a(ball("head", "face", (0.600, 1.232, 0), (0.158, 0.120, 0.168), 0.030))
        a(ball("head", "face", (0.585, 1.130, 0), (0.135, 0.085, 0.138), 0.040))
        a(ball("head", "fur", (0.42, 1.16, 0), (0.17, 0.19, 0.215), 0.06, 0, (-0.35, -1, 0)))
        for s in (-1, 1):
            a(ball("head", "fur", (0.45, 1.26, s * 0.135), (0.12, 0.15, 0.090), 0.05, 0, (-0.35, -1, 0)))
    for s in (-1, 1):
        a(cone("head", "face", (0.660, 1.408, s * 0.012), (0.632, 1.448, s * 0.118), 0.066, 0.064, 0.022))
        a(cone("head", "face", (0.632, 1.448, s * 0.118), (0.525, 1.415, s * 0.200), 0.064, 0.036, 0.025))
        a(ball("head", "face", (0.575, 1.295, s * 0.120), (0.080, 0.070, 0.085), 0.030))
        if HEALTHY:
            continue
        # jaw hinge and cheek
        a(cone("head", "fur", (0.43, 1.30, s * 0.180), (0.55, 0.94, s * 0.130), 0.068, 0.062, 0.035, (0, -1, 0)))
    for s in (-1, 1):
        a(ball("head", "face", (0.716, 1.296, s * 0.060), (0.042, 0.032, 0.048), 0.014))
    a(cone("head", "face", (0.66, 1.405, 0), (0.735, 1.315, 0), 0.024, 0.036, 0.012))
    if not HEALTHY:
        a(ball("head", "face", (0.62, 1.262, 0), (0.115, 0.090, 0.150), 0.028))
    a(ball("head", "face", (0.685, 1.305, 0), (0.060, 0.050, 0.090), 0.022))
    a(cone("head", "face", (0.645, 1.39, 0), (0.718, 1.318, 0), 0.022, 0.038, 0.018))
    if not HEALTHY:
        a(ball("head", "face", (0.66, 1.215, 0), (0.095, 0.042, 0.158), 0.022))
    if not HEALTHY:
        a(ball("head", "fur", (0.565, 0.908, 0), (0.135, 0.072, 0.155), 0.038, 0.12))
        a(ball("head", "fur", (0.52, 0.868, 0), (0.12, 0.085, 0.140), 0.055, 0.2, (0.15, -1, 0)))
        a(ball("head", "fur", (0.40, 1.09, 0), (0.13, 0.23, 0.205), 0.05))
    for z, root, tip, r, end in ((0.0, (0.52, 1.57), (0.41, 1.77), 0.095, 0.040), (0.0, (0.42, 1.62), (0.25, 1.81), 0.115, 0.045), (0.0, (0.30, 1.62), (0.07, 1.74), 0.115, 0.045),
                                 (0.090, (0.47, 1.56), (0.32, 1.73), 0.090, 0.040), (0.10, (0.36, 1.58), (0.13, 1.70), 0.100, 0.040), (0.165, (0.40, 1.48), (0.17, 1.58), 0.090, 0.040),
                                 (0.19, (0.36, 1.36), (0.16, 1.34), 0.095, 0.050), (0.185, (0.38, 1.18), (0.20, 1.12), 0.100, 0.050),
                                 (0.0, (0.60, 0.90), (0.62, 0.80), 0.052, 0.022), (0.070, (0.585, 0.90), (0.59, 0.81), 0.046, 0.022), (0.125, (0.53, 0.93), (0.51, 0.83), 0.050, 0.025)):
        if HEALTHY and root[1] < 1.0:
            continue
        for s in (-1, 1) if z else (1,):
            a(cone("head", "fur", (*root, s * z), (*tip, s * z * 1.15), r, end, 0.035))
    # carve sockets, nostrils and the roar
    for s in (-1, 1):
        cut.append(ball("head", "socket", (0.668, 1.368, s * 0.092), (0.046, 0.028, 0.050), 0.016))
        cut.append(ball("head", "nostril", (0.752, 1.302, s * 0.046), (0.032, 0.020, 0.032), 0.008, -0.3))
    if not HEALTHY:
        cut.append(ball("head", "mouth", (0.695, 1.076, 0), (0.175, 0.142, 0.138), 0.014, 0.05))
    if not HEALTHY:
        cut.append(ball("head", "mouth", (0.575, 1.075, 0), (0.115, 0.152, 0.120), 0.02))
    # lips and tongue over the opening
    o = over.append
    if not HEALTHY:
        maw(o)
    for s in (-1, 1):
        for p, q, r in (((0.660, 1.378, 0.042), (0.674, 1.390, 0.094), 0.022), ((0.674, 1.390, 0.094), (0.645, 1.384, 0.142), 0.020),
                        ((0.662, 1.340, 0.052), (0.668, 1.331, 0.096), 0.012), ((0.668, 1.331, 0.096), (0.644, 1.342, 0.134), 0.012)):
            o(cone("head", "face", side(v(*p), s), side(v(*q), s), r, r, 0.008))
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


def coarse(parts, lod):
    """The same figure without what few triangles cannot carry: toes, and at the far tier fingers, mane points, lids and lips."""
    add, cut, over = parts
    bare = ("foot",) if lod == 1 else ("hand", "foot")
    small = lambda pr: pr.bone.startswith(bare) and pr.mat == "skin" and (pr.hi - pr.lo).max() < 0.27
    add = [pr for pr in add if not small(pr) and (lod == 1 or (pr.hi - pr.lo).min() > 0.09)]
    for s in (-1, 1):
        S = "L" if s < 0 else "R"
        if lod == 2:
            add.append(enlarge(ball("hand" + S, "skin", (0.71, 0.12, s * 0.65), (0.14, 0.10, 0.17), 0.05)))
        add.append(ball("foot" + S, "skin", (-0.27, 0.080, s * 0.39), (0.19, 0.092, 0.16), 0.04))
    return (add, cut, over) if lod == 1 else (add, [pr for pr in cut if pr.mat == "mouth"], [])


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


FOCUS = [((0.66, 1.24, 0), 0.34, 2.5), ((0.80, 0.10, 0.68), 0.26, 2.9), ((0.80, 0.10, -0.68), 0.26, 2.9),
         ((-0.25, 0.06, 0.39), 0.18, 1.25), ((-0.25, 0.06, -0.39), 0.18, 1.25)]


def warp(points, focus):
    """Magnify face and hands so that the reducer spends its triangles there."""
    out = points.copy()
    for c, radius, gain in focus:
        delta = points - c
        w = np.clip(1 - np.linalg.norm(delta, axis=1) / (radius * 1.6), 0, 1)
        out += delta * ((gain - 1) * np.minimum(1, w * 2.2))[:, None]
    return out


def reduce(verts, faces, count, focus):
    moved = warp(verts, focus)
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
        self.rooted = []  # first vertex, vertices and root of every fur lock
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
        x += (0.007, 0.018, 0.034 if HEALTHY else 0.020)[lod]  # the coarse faces bulge over the sockets
        dome(mesh, (x, y, z * s), [(0.028, 0.022, 0.034), (0.038, 0.026, 0.036), (0.036, 0.024, 0.030)][lod], "eye", "head", [8, 5, 4][lod], [5, 3, 2][lod])
    if not HEALTHY:
        teeth(mesh, lod)
    mesh.v[start:] = list(enlarged(mesh.v[start:], "head"))


def teeth(mesh, lod):
    """Four canines between rows of blunt teeth, all rooted in the gums; the far LODs keep each row as one ivory bar."""
    if lod == 2:
        block(mesh, (0.606, 1.186, 0), (0.030, 0.026, 0.080))
        block(mesh, (0.596, 0.955, 0), (0.034, 0.032, 0.080))
        return
    back = -0.022 if lod else 0.0
    for s in (-1, 1):
        for y, reach, lean, up in ((1.176, 0.090, 0.80, -1), (0.956, 0.082, 0.92, 1)):
            root, tip = jaw(y, lean * s, reach + back), jaw(y + up * 0.092, lean * s, reach + back + 0.012)
            spike(mesh, root, tip, 0.024, "tooth", "head", [6, 3][lod > 0], curve=(0.006, 0, 0))
    if lod:
        block(mesh, (0.662, 1.162, 0), (0.020, 0.026, 0.068))
        block(mesh, (0.644, 0.974, 0), (0.020, 0.028, 0.070))
        return
    for y, reach, inner, side_ in ((1.146, 0.088, 0.54, (1.10,)), (1.002, 0.083, 0.62, (1.20, 1.40))):
        for i, angle in enumerate((*np.linspace(-inner, inner, 5), *side_, *(-t for t in side_))):
            # Shoulder to shoulder in the gum, each worn a little differently.
            worn, wide = (0.0, 0.002, -0.002, 0.001, -0.001, 0.003, 0.002)[i % 7], (1.0, 0.95, 1.06, 0.97, 1.02)[i % 5]
            up = 1 if y > 1.07 else -1
            block(mesh, jaw(y + up * (0.004 + worn / 2), angle, reach), (0.010, (0.022 if up > 0 else 0.024) - worn / 2, (0.0142 if up > 0 else 0.0158) * wide),
                  angle + (0.04, -0.05, 0.02, -0.03)[i % 4], neck=up)
        gum(mesh, y + 0.020 * up, reach - 0.005 * (up < 0), up)
    tongue(mesh)


def gum(mesh, y, reach, up):
    """A wet ridge the teeth grow out of, scalloped along its lower edge."""
    rows = []
    for k, angle in enumerate(np.linspace(-1.30, 1.30, 13) * (1.0 if up > 0 else 0.82)):
        scallop = 0.004 * (k % 2)
        rows.append([jaw(y + up * 0.016, angle, reach + 0.006), jaw(y, angle, reach + 0.017), jaw(y - up * (0.013 + scallop), angle, reach + 0.0115)])
    sheet(mesh, rows, "gum", lambda c: c - v(0.54, c[1], 0))


def tongue(mesh):
    """Arched, grooved along the middle and rounded at the tip, lying behind the lower teeth."""
    rows = []
    for t in np.linspace(0, 1, 6):
        half = 0.066 * (1 - 0.25 * t) * np.sqrt(max(1 - t**5, 0.03))
        rows.append([v(0.520 + 0.150 * t, 1.026 + 0.034 * np.sin(np.pi * (0.15 + 0.8 * t)) - 0.022 * u * u - 0.008 * (u == 0) * (t < 0.9), half * u) for u in (-1, -0.5, 0, 0.5, 1)])
    sheet(mesh, rows, "tongue", lambda c: v(0, 1, 0))


def sheet(mesh, rows, mat, out):
    """A quad grid whose faces look along `out` of their middle."""
    n, pts = len(rows[0]), [p for row in rows for p in row]
    faces = []
    for i in range(len(rows) - 1):
        for j in range(n - 1):
            a, b = i * n + j, (i + 1) * n + j
            for f in ((a, a + 1, b + 1), (a, b + 1, b)):
                p, q, w = (pts[k] for k in f)
                faces.append(f if np.cross(q - p, w - p) @ out((p + q + w) / 3) >= 0 else f[::-1])
    mesh.add(pts, faces, mat, "head", (1, 0, 0))


def block(mesh, centre, half, angle=0.0, neck=0):
    """A blunt tooth facing `angle` along the arch, narrower at its `neck` end (1 above, -1 below)."""
    c, h = v(*centre), v(*half)
    turn = np.array([[np.cos(angle), 0, -np.sin(angle)], [0, 1, 0], [np.sin(angle), 0, np.cos(angle)]])
    # From the gum down: full width, a soft shoulder, then the worn edge.
    rings = [(neck, 1.0, 1.0), (-neck * 0.35, 0.98, 0.98), (-neck, 0.70, 0.60)] if neck else [(-1, 1.0, 1.0), (1, 1.0, 1.0)]
    corners = [c + turn @ (h * v(x * deep, y, z * wide)) for y, wide, deep in rings for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    last = 4 * (len(rings) - 1)
    faces = [(last, last + 2, last + 1), (last, last + 3, last + 2)] + ([] if neck else [(0, 1, 2), (0, 2, 3)])
    for k in range(0, last, 4):
        for i in range(4):
            j = (i + 1) % 4
            faces += [(k + i, k + i + 4, k + j + 4), (k + i, k + j + 4, k + j)]
    pts = np.array(corners)
    faces = [f if np.cross(pts[f[1]] - pts[f[0]], pts[f[2]] - pts[f[0]]) @ (pts[list(f)].mean(0) - c) >= 0 else f[::-1] for f in faces]
    mesh.add(corners, faces, "tooth", "head", (0, 1, 0))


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


def lock(mesh, parts, at, flow, length, width, lift, bone, rows=2, free=False):
    """A broad, flat lock of fur: rooted under the coat, laid along `flow` and closed below. It borrows the normal of the
    coat it lies on, so both light as one surface and only its outline breaks the silhouette. `free` lets it hang."""
    root, normal = project(parts, at)
    flow = v(*flow)
    along = flow if free else flow - normal * (flow @ normal)
    along = along / max(np.linalg.norm(along), 1e-9)
    points, outs = [root - normal * 0.040], [normal]
    for k in range(1, rows + 1):
        t = k / rows
        p = root + along * length * t
        n = normal
        if not free:
            q, m = project(parts, p)
            if np.linalg.norm(q - p) < length * 0.6:
                p, n = q, m
        points.append(p + n * (0.004 + 0.75 * lift * t * t + 0.10 * width * (k < rows)))
        outs.append(n)
    points = [v(p[0], max(p[1], 0.05), p[2]) for p in points]
    if free:
        outs = [np.cross(np.cross(along, v(1, 0, 0.6 * np.sign(root[2]))), along)] * len(points)
    elif bone == "head" and abs(root[2]) < 0.05 and along[1] > 0.75:
        return  # a lone horn on the parting
    elif distance(points[-1][None], parts)[0] > 0.012 + lift * 1.1 or distance((np.array(points[1:-1]) + points[2:]) / 2, parts).max() > 0.012 + 0.6 * lift:
        return  # it would stand off a tip of the sculpt as a lone shard
    if bone == "head" and not free and any(pr.fn(np.array(points)).min() < 0.030 for pr in parts[2] if pr.mat == "ear"):
        return  # the ear stays clear
    if not free and any(pr.fn(np.array(points[1:])).min() < 0.015 for pr in parts[1] if pr.mat == "mouth"):
        return  # it would hang into the open jaws
    profile = [0.75, 1.0] if rows == 2 else [0.7, 1.0, 0.68]
    verts, shade, tone = [], [], []
    ends = []
    for k in range(rows):
        n = outs[k]
        ahead = points[k + 1] - points[k]
        across = np.cross(n, ahead)
        across /= max(np.linalg.norm(across), 1e-9)
        w = width * 0.80 * profile[k]
        # Half the light of the coat below, half of the lock's own slope: borrowed alone, a lifted end glowed as an edge.
        own = np.cross(ahead, across)
        own = own / max(np.linalg.norm(own), 1e-9)
        n_ = n + own * (0.7 if own @ n > 0 else -0.7)
        left, right = points[k] - across * w, points[k] + across * w
        verts += [left, points[k] + n * w * 0.55, right]
        shade += [n_ - across * 0.6, n_, n_ + across * 0.6]
        ends.append((left, right, -n_))
    tip = len(verts)
    verts.append(points[-1])
    shade.append(shade[-2])
    tone = [0.0] * 3 + [0.55] * 3 * (rows - 1) + [1.0]
    faces = []
    for k in range(rows - 1):
        for i in range(2):
            a, b = 3 * k + i, 3 * k + i + 1
            faces += [(a, b, b + 3), (a, b + 3, a + 3)]
    faces += [(tip - 3, tip - 2, tip), (tip - 2, tip - 1, tip)]
    # The underside has its own dark, downward-lit skin.
    under = len(verts)
    for left, right, n in ends:
        verts += [left, right]
        shade += [n, n]
    verts.append(points[-1])
    shade.append(shade[-1])
    tone += [-1.0] * (2 * rows + 1)
    for k in range(rows - 1):
        a = under + 2 * k
        faces += [(a + 1, a, a + 2), (a + 1, a + 2, a + 3)]
    faces.append((under + 2 * rows - 1, under + 2 * rows - 2, under + 2 * rows))
    pts, light = np.array(verts), np.array(shade)
    out = [f if np.cross(pts[f[1]] - pts[f[0]], pts[f[2]] - pts[f[0]]) @ light[list(f)].sum(0) >= 0 else f[::-1] for f in faces]
    base = len(mesh.v)
    mesh.add(verts, out, "lock", bone, along, np.array(tone, float))
    mesh.rooted.append((base, len(verts), root))
    for i, n in enumerate(shade):
        mesh.shade[base + i] = n / max(np.linalg.norm(n), 1e-9)


def nearest_prim(parts, p):
    q = p[None]
    return min((pr for pr in parts[0]), key=lambda pr: pr.fn(q)[0])


def coat(bone, p):
    """How the fur grows at a point: spacing, length, half width, lift, or None on bare skin."""
    x, y, z = p
    if bone == "head":
        q = reduced(p, "head")
        if q[1] > 1.56:
            # The crest stands up in front and lies down behind, where a lifted end reads as a black thorn from above.
            front = smooth(0.16, 0.36, q[0])
            return 0.084, 0.17 + 0.15 * front, 0.040, (0.042 if HEALTHY else 0.052) * (0.15 + 0.85 * front)
        return 0.094, 0.24, 0.044, 0.020
    if bone == "torso":
        return (0.126, 0.27, 0.056, 0.030) if y > 1.15 else (0.146, 0.21, 0.054, 0.016)
    if bone.startswith("arm"):
        return 0.120, 0.25, 0.054, 0.024
    if bone.startswith("foreArm"):
        return 0.106, 0.23, 0.049, 0.034
    if bone.startswith("hand"):
        return None
    if bone.startswith("foot"):
        return None
    return 0.140, 0.18, 0.048, 0.014


def locks(mesh, parts, lod):
    """Overlapping locks sown evenly over the furred surface, then a dark tuft under the chin. The far tiers have none."""
    if lod:
        return
    rng = np.random.default_rng(7)
    verts, faces = SURFACE
    order = rng.permutation(len(verts))[:26000]
    taken = []
    grown = [[], []]
    bare = [pr for pr in parts[0] + parts[1] + parts[2] if pr.mat not in ("fur",)]
    fur = [pr for pr in parts[0] + parts[2] if pr.mat == "fur"]
    pts = verts[order]
    skin = np.min([pr.fn(pts) for pr in bare], axis=0) - np.min([pr.fn(pts) for pr in fur], axis=0)
    for i, p in enumerate(pts):
        if skin[i] < 0.012 or p[1] < 0.16 or p[2] < -0.001:
            continue
        pr = nearest_prim(parts, p)
        style = coat(pr.bone, p)
        if style is None:
            continue
        gap, length, width, lift = style
        # Fur hidden under the belly, inside the thighs and behind the head stays painted.
        if (pr.bone in ("torso", "hip") and p[1] < 0.95 and p[0] > -0.35) or (pr.bone == "head" and reduced(p, "head")[0] < 0.22):
            continue
        # Behind the jaw a lock hangs loose under the throat as soon as the head goes up.
        if pr.bone == "head":
            at = reduced(p, "head")
            if at[1] < 1.02 or (at[1] < 1.10 and at[0] < 0.50) or (at[1] < 1.24 and at[0] < 0.43) or min((abs(c.fn(p[None])[0]) for c in parts[1] if c.mat == "mouth"), default=1) < 0.007:
                continue
            length *= 0.70 + 0.30 * smooth(1.15, 1.40, at[1])
        # Between arm and chest a lock only shows as a black splinter when the arm swings out.
        if (pr.bone == "armR" and p[2] < 0.42) or (pr.bone == "foreArmR" and p[2] < (0.60 if p[1] < 0.44 else 0.52)):
            continue
        if pr.bone == "torso" and ((p[0] > 0.04 and p[1] < 1.42) or (p[0] > -0.04 and p[2] < 0.28)):  # the same at throat and nape
            continue
        if pr.bone.startswith("foreArm") and p[1] < 0.50:  # the shaggy cuff over the hand
            length, width, lift = length * 1.35, width * 1.25, lift * 1.1
        # Over the elbow a long lock stands off as a thorn when the arm folds.
        if (pr.bone == "foreArmR" and p[1] > 0.58) or (pr.bone == "armR" and p[1] < 0.88):
            length, lift = length * 0.66, lift * 0.35
        if HEALTHY:  # a smaller budget
            gap *= 1.16
        if any(np.linalg.norm(p - q) < gap * 1.13 for q in taken):
            continue
        taken.append(p)
        flow = pr.flow.copy()
        if pr.bone == "head":
            q = reduced(p, "head")
            # Swept up and back over the skull, down along the cheeks.
            up = smooth(1.40, 1.62, q[1])
            flow = v(-0.75, 0.75 * up - 0.75 * (1 - up), 0.25)
        if pr.bone.startswith("foreArm"):
            flow = flow / np.linalg.norm(flow) + v(-0.10, -0.55, 0)
        flow = flow / np.linalg.norm(flow) + rng.uniform(-0.28, 0.28, 3)
        scale = rng.uniform(0.85, 1.25)
        for s in (1, -1):
            bone = pr.bone if s > 0 or pr.bone[-1] not in "LR" else pr.bone[:-1] + "L"
            lock(mesh, parts, side(p, s), side(flow, s), length * 1.1 * scale, width * scale, lift * rng.uniform(0.7, 1.4), bone, 2)
    if HEALTHY:
        return
    # The beard: pointed strands of their own thickness, two deep, rooted inside the chin and hanging apart.
    # x and z of the root inside the chin, length, thickness, how far the tip swings inward: clumps, not a comb.
    for x, z, drop, thick, swing in ((0.660, 0.004, 0.205, 0.050, 0.010), (0.648, 0.044, 0.150, 0.046, -0.016), (0.628, 0.080, 0.190, 0.044, 0.022), (0.598, 0.112, 0.135, 0.040, 0.010),
                                     (0.615, 0.024, 0.165, 0.046, -0.010), (0.590, 0.066, 0.180, 0.046, 0.014), (0.560, 0.100, 0.130, 0.040, 0.012)):
        for s in (-1, 1):
            far = drop * (1.0 if s > 0 else 0.80)
            root = v(x, 0.915, s * z)
            tip = root + v(0.018 if s > 0 else -0.010, -far, -s * swing)
            spike(mesh, enlarged(root, "head"), enlarged(tip, "head"), thick, "lock", "head", 4, 0.60, across=v(1, 0, 0), curve=(0.016, -0.012, s * 0.010))


def build(parts, lod):
    if lod:
        parts = coarse(parts, lod)
    verts, faces = surface(parts, (STEP, 0.012, 0.028)[lod]) if lod else SURFACE
    add, cut, over = parts
    verts, faces = reduce(verts, faces, BODY[lod], FOCUS if lod == 0 else [(FOCUS[0][0], FOCUS[0][1], 1.9)] if lod == 1 else [])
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
    for piece in (lambda: mouth_and_eyes(mesh, lod), lambda: locks(mesh, parts, lod)):
        piece()
        count.append(len(mesh.f))
    print("body, mouth, locks:", np.diff([0, *count]))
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
    soft = np.full(len(used), 0.045)
    for i, name in enumerate(used):
        if name.startswith(("hand", "foot")):
            soft[i] = 0.018
    w = np.exp(-(d - d.min(0)) / soft[:, None]).T
    rigid = np.arange(len(pts)) >= mesh.body
    face = np.isin(np.array(mesh.mat), ["face", "lip", "mouth", "tongue", "ear", "socket", "nostril", "gum"])
    for i in np.flatnonzero(rigid | face):
        bone = mesh.bone[i] if not face[i] else "head"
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
    # A lock rides on the skin it grows from, in one piece: blended point by point it stretched into a stick between arm and chest.
    if mesh.rooted:
        skin = cKDTree(pts[: mesh.body]).query([root for _, _, root in mesh.rooted])[1]
        for (first, count_, _), at in zip(mesh.rooted, skin):
            w[first : first + count_] = w[at]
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


def mix(colour, target, amount):
    amount = np.clip(amount, 0, 1)[:, None]
    colour += (np.asarray(target, float) - colour) * amount


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blob(p, centre, radius, ragged, amount=0.45):
    d = np.linalg.norm((p - centre) / radius, axis=1) + (ragged - 0.5) * amount * 2
    return smooth(1.3, 0.45, d)


def atlas(mesh, size):
    pts = np.array(mesh.v)
    faces = np.array(mesh.f)
    mats = np.array(mesh.mat)
    gain_of = lambda mats: np.select([np.isin(mats, ["face", "lip", "tongue", "mouth", "socket", "nostril", "gum"]), np.isin(mats, ["tooth", "eye"]),
                      mats == "skin", mats == "lock"], [2.0, 1.2, 1.3, 0.85], 1.0)
    # One vertex per (vertex, face material), so that each material can be scaled without stretching borders.
    kinds, code = np.unique(mats, return_inverse=True)
    code = code.ravel()
    key = faces * len(kinds) + code[faces[:, :1]]
    used, split = np.unique(key, return_inverse=True)
    split = split.reshape(faces.shape)
    original, kind = used // len(kinds), used % len(kinds)
    at = xatlas.Atlas()
    # The scale goes with the face: taken per vertex it would stretch every border triangle across the map.
    gain = gain_of(kinds)[kind]
    spread = pts[original] * gain[:, None] + kind[:, None] * [20.0, 0, 0]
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


def coat_normals(mesh, near=True):
    """Normals of the sculpt itself, so the reduced body lights smoothly, and the borrowed ones of the locks."""
    normal = vertex_normals(np.array(mesh.v), np.array(mesh.f))
    p, e = np.array(mesh.v)[: mesh.body], 0.006
    grad = np.stack([distance(p + step, mesh.parts) - distance(p - step, mesh.parts) for step in np.eye(3) * e], 1)
    grad /= np.maximum(np.linalg.norm(grad, axis=1, keepdims=True), 1e-9)
    agree = (grad * normal[: mesh.body]).sum(1) > 0.2
    # Coarse faces cut through the sculpt: with its normals alone half of them would glow as grazing edges.
    normal[: mesh.body][agree] = grad[agree] if near else (0.3 * grad + 0.7 * normal[: mesh.body])[agree]
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
    for i, n in mesh.shade.items():
        normal[i] = n
    return normal


def paint(mesh, mapping, indices, uv, size):
    pts, normal = np.array(mesh.v), coat_normals(mesh)
    face, bary = raster(np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[indices], size)
    used = face >= 0
    corner = mapping[indices[face[used]]]
    w = bary[used][:, :, None]
    p = (pts[corner] * w).sum(1)
    n = (normal[corner] * w).sum(1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    tone = (np.array(mesh.tone)[corner] * w[:, :, 0]).sum(1)
    mat = np.array(mesh.mat)[corner[:, 0]]
    is_body = corner[:, 0] < mesh.body
    add, cut, over = mesh.parts
    within = {}
    for pr in add + cut + over:
        near = np.flatnonzero(is_body & np.all((p > pr.lo - 0.07) & (p < pr.hi + 0.07), axis=1))
        d = within.setdefault(pr.mat, np.full(len(p), 9.0))
        value = pr.fn(p[near])
        d[near] = np.minimum(d[near], np.abs(value) if pr in cut else value)

    for name in ("mouth", "lip", "gum", "tongue"):  # a closed face has none
        within.setdefault(name, np.full(len(p), 9.0))
    colour, hair = pictured(mesh, p, n)
    lk = mat == "lock"
    head = np.array(mesh.bone)[corner[:, 0]] == "head"
    local = p.copy()
    local[head] = reduced(p[head], "head")
    x, y, z = local.T
    face_ = is_body & (within["face"] < 0.004) & (within["face"] < within["fur"])
    colour[face_] *= [1.26, 1.18, 1.17] if HEALTHY else [1.27, 1.40, 1.36]
    colour *= [1.24, 1.22, 1.13]
    coat_ = ~head & (mat != "tooth")
    colour[coat_] *= 1.52
    # Both halves of the picture meet over the brow: no bright spot may be doubled there.
    seam = head & ~lk & (x > 0.42) & (not HEALTHY)
    matted = hair * [1.25, 0.62, 0.62]
    parting = seam * smooth(0.10, 0.03, np.abs(z) + 0.03 * (noise(p, 30.0) - 0.5)) * smooth(1.47, 1.50, y)
    colour += (matted - colour) * (parting * smooth(1.72, 1.62, y) * 0.92)[:, None]
    # The sun is warm and stands high: a coat that faces it is painted deeper and cooler, so it stays brown-purple.
    up = smooth(-0.15, 0.85, n[:, 1]) * np.where(face_, 1.5 * smooth(1.40, 1.46, y), 1.0)
    colour *= 1 - up[:, None] * [0.16, 0.20, 0.14]
    body_lock = lk & ~head
    colour[body_lock] += (hair[body_lock] * [1.96, 1.82, 1.64] * (1 - up[body_lock, None] * 0.17) - colour[body_lock]) * 0.6
    under = lk & (tone < -0.5)
    colour[lk] *= (0.92 - 0.16 * smooth(0.0, 0.35, tone[lk]) + 0.42 * smooth(0.3, 0.9, tone[lk]))[:, None]
    # Only the ends of the hair keep a warm rim.
    mix(colour, (198, 116, 74), lk * smooth(0.74, 1.0, tone) * (0.18 if HEALTHY else 0.32))
    colour[under] *= 0.92  # the shaded underside
    # the tuft on the chin is matted dark red
    chin = (not HEALTHY) & lk & head & (y < 0.90) & (x > 0.56)
    tuft = np.array([128.0, 62, 52]) * (0.55 + 0.9 * noise(p * [1, 0.25, 1], 120.0))[:, None]
    mix(tuft, (186, 112, 84), smooth(0.60, 1.0, tone) * 0.7)
    colour[chin] = colour[chin] * 0.2 + tuft[chin] * (0.55 + 0.30 * tone[chin, None])
    mix(colour, (84, 32, 32), (not HEALTHY) * is_body * head * smooth(0.46, 0.56, x) * smooth(0.915, 0.86, y) * (0.35 + 0.5 * noise(p * [1, 0.3, 1], 90.0)))

    if HEALTHY:
        # The eyes are modelled: the painted pair would show again on lids and bridge.
        near_eye = (is_body & head & (x > 0.55)) * smooth(1.322, 1.336, y) * smooth(1.412, 1.398, y)
        tone_ = colour @ [0.30, 0.59, 0.11]
        mix(colour, np.array([72.0, 46, 48]) * (0.7 + 0.6 * noise(p, 70.0))[:, None], near_eye * smooth(48, 74, tone_))
        saddle(colour, hair, p, n, np.array(mesh.bone)[corner[:, 0]])
    else:
        gashes(colour, p, ~head)
    low_lip = is_body & head & (within["lip"] < 0.030) & (y < 1.03)
    bright = colour @ [0.30, 0.59, 0.11]
    lip_tone = np.array([112.0, 60, 62]) * (0.62 + 0.5 * noise(p, 60.0) + 0.2 * noise(p, 150.0))[:, None]
    mix(colour, lip_tone, low_lip * smooth(56, 84, bright))

    az = np.abs(z)
    knuckles(mesh, colour, is_body, p, n)
    # toes: dark clefts between them, folds across them and a flat nail on each
    foot = is_body & np.char.startswith(np.array(mesh.bone)[corner[:, 0]].astype(str), "foot") & (p[:, 0] > -0.30)
    offs = np.array([np.abs(p[:, 2]) - toe_z(dz) for dz, _, _ in TOES])
    own = np.abs(offs).argmin(0)
    across, tip_ = np.take_along_axis(offs, own[None], 0)[0], np.array([t[1] for t in TOES])[own] + 0.035
    r_ = np.array([t[2] for t in TOES])[own]
    front = smooth(-0.29, -0.23, p[:, 0])
    mix(colour, (30, 16, 20), foot * front * smooth(0.024, 0.038, np.abs(across)) * 0.85)
    mix(colour, (46, 26, 30), foot * front * smooth(0.55, 0.95, np.sin((p[:, 0] - tip_) * 230)) * (n[:, 1] > 0.2) * 0.45)
    nail = foot * smooth(1.0, 0.82, np.hypot(across / 0.020, (p[:, 1] - r_ * 1.75) / 0.019)) * (p[:, 0] > tip_ + 0.008) * (n[:, 0] > 0.15)
    mix(colour, (40, 28, 30), nail * 0.9)
    n2, n3 = noise(p, 23.0), noise(p, 71.0)
    # the inside of the mouth is modelled, so it is painted from the model
    inside = is_body & ((mat == "mouth") | (within["mouth"] < 0.006)) & ~np.isin(mat, ["lip", "tongue", "gum"]) & (within["lip"] > 0.004)
    # Under the thin floor of the mouth the chin is coat again.
    inside &= ((v(0.64, 1.076, 0) - local) * n).sum(1) > 0
    mix(colour, (70, 12, 18), inside * 1.0)
    mix(colour, (124, 30, 34), inside * smooth(0.56, 0.70, x) * 0.7)
    mix(colour, (26, 5, 9), inside * smooth(0.60, 0.50, x))
    gum = (is_body & (within["gum"] < 0.003) & (mat != "lip")) | (mat == "gum")
    mix(colour, (168, 72, 76), gum * 1.0)
    mix(colour, (112, 34, 42), gum * smooth(0.45, 0.8, n3) * 0.5)
    tongue = ((mat == "tongue") | (is_body & (within["tongue"] < 0.003))) & ~gum & (mat != "lip")
    mix(colour, (168, 54, 58), tongue * 1.0)
    mix(colour, (206, 110, 104), tongue * smooth(0.55, 0.85, n2) * 0.4)
    mix(colour, (104, 26, 34), tongue * smooth(0.014, 0.0, az))
    mix(colour, (72, 16, 24), tongue * smooth(0.58, 0.52, x))
    tooth = mat == "tooth"
    ivory = np.tile([246.0, 230, 196], (len(p), 1))
    edge = np.where(y > 1.07, y, 2.130 - y)  # high next to either gum
    mix(ivory, (150, 98, 66), smooth(1.150, 1.174, edge) * 0.7)
    mix(ivory, (176, 138, 98), smooth(0.55, 0.85, n3) * 0.5)
    colour[tooth] = ivory[tooth]

    # baked occlusion from the sculpt; the picture brings its own where it is used
    shade = np.ones(len(p))
    for reach_, amount in ((0.03, 0.22), (0.09, 0.24)):
        free = distance(p + n * reach_, mesh.parts) / reach_
        shade *= 1 - amount * (1 - np.clip(free, 0, 1))
    shade[~is_body] = np.maximum(shade[~is_body], 0.8)
    colour *= shade[:, None]

    # the eyes burn: unshaded, with a hot centre
    eye = np.flatnonzero(mat == "eye")
    d = np.linalg.norm((np.column_stack([x, y, az])[eye] - (v(*EYES[0]) + [0.026, 0, 0])) / 0.032, axis=1)
    glow = np.tile([236.0, 14, 10], (len(eye), 1))
    mix(glow, (255, 120, 66), smooth(0.75, 0.2, d))
    if HEALTHY:
        # amber eyes: iris and pupil look straight ahead, shaded by the lid
        glow = np.tile([176.0, 156, 146], (len(eye), 1))
        d = np.hypot(y[eye] - EYES[0][1] + 0.003, az[eye] - EYES[0][2] + 0.003)
        mix(glow, (158, 78, 22), smooth(0.0150, 0.0132, d))
        mix(glow, (14, 8, 8), smooth(0.0078, 0.0060, d) + 0.8 * smooth(0.0022, 0.0, np.abs(d - 0.0142)))
        mix(glow, (255, 246, 232), smooth(0.0040, 0.0026, np.hypot(y[eye] - EYES[0][1] - 0.002, az[eye] - EYES[0][2] - 0.003)))
        glow *= (1 - 0.45 * smooth(EYES[0][1] + 0.004, EYES[0][1] + 0.018, y[eye]))[:, None]
    colour[eye] = glow

    image = np.zeros((size, size, 3))
    image[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    image = image[tuple(nearest)].clip(0, 255).round().astype(np.uint8)
    return image, (p, n, mat, colour)


# Which part of the picture paints which bones.
REGION = {"head": ("head",), "arm": ("torso", "arm"), "fore": ("foreArm", "hand"), "leg": ("hip", "leg", "shin", "foot")}


def pictured(mesh, p, n):
    """The target picture laid onto the body from its own camera, on both sides, over a coat made of its fur."""
    target = Target(enlarged, HEALTHY)
    left = p[:, 2] < 0
    flip = np.array([1.0, 1.0, -1.0])
    q, m = np.where(left[:, None], p * flip, p), np.where(left[:, None], n * flip, n)
    # Bodies block the view: tested once per small cell.
    cell, back = np.unique((q / 0.014).round().astype(np.int64), axis=0, return_inverse=True)
    back = back.ravel()
    centre, facing = np.zeros((len(cell), 3)), np.zeros((len(cell), 3))
    count = np.bincount(back)[:, None]
    for k in range(3):
        centre[:, k], facing[:, k] = np.bincount(back, q[:, k]), np.bincount(back, m[:, k])
    centre, facing = centre / count, facing / np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)

    def seen(mirror):
        at, away = centre * mirror, target.away(centre * mirror)
        clear = np.ones(len(at))
        for t in (0.05, 0.09, 0.15, 0.24, 0.36, 0.5, 0.7):
            clear = np.minimum(clear, smooth(-0.012, 0.012, distance(at + facing * mirror * 0.02 + away * t, mesh.parts)))
        return clear[back] * np.clip(((m * mirror) * target.away(q * mirror)).sum(1), 0, 1)

    # Soft borders between the parts.
    near = {}
    for name, bones in REGION.items():
        d = np.full(len(q), 9.0)
        for pr in mesh.parts[0]:
            if pr.bone.rstrip("LR") in bones:
                rows = np.all((q > pr.lo - 0.12) & (q < pr.hi + 0.12), axis=1)
                d[rows] = np.minimum(d[rows], pr.fn(q[rows]))
        near[name] = d
    least = np.min(list(near.values()), axis=0)
    share = {name: np.exp(-(d - least) / 0.018) for name, d in near.items()}
    total = sum(share.values())
    colour, weight = np.zeros((len(q), 3)), np.zeros(len(q))
    coat, hair = hide(mesh, target, q, m, left)
    direct, mirrored = seen(np.ones(3)), seen(flip)
    for name in ("head",) if HEALTHY else (*REGION, "far"):
        view, at = (mirrored, q * flip) if name == "far" else (direct, q)
        amount = np.clip((view - 0.12) / 0.6, 0, 1) ** 2 * share["fore" if name == "far" else name] / total
        rows = np.flatnonzero(amount > 1e-3)
        if not len(rows):
            continue
        rgb, broad, off = target.sample(name, at[rows])
        a = amount[rows] * smooth(14, 3, off)
        if name != "head":
            pixel = target.pixel(name, at[rows])
            flap = (name == "arm") * smooth(44, 30, np.abs(pixel[:, 0] - 262)) * smooth(76, 60, np.abs(pixel[:, 1] - 556))
            depth = broad @ [0.30, 0.59, 0.11]
            drawn = hair[rows] * (0.72 + 0.28 * np.clip(depth / 58, 0.4, 1.7))[:, None]
            grey = (rgb @ [0.30, 0.59, 0.11])[:, None] * hair.mean(0) / (hair.mean(0) @ [0.30, 0.59, 0.11])
            light = rgb @ [0.30, 0.59, 0.11]
            drawn = drawn * 0.72 + np.minimum(grey, 95) * 0.28
            rgb = drawn + (rgb - drawn) * flap[:, None]
            lamp = 0.0
            a *= smooth(5, 17, light) * (1 - 0.75 * lamp)
        if name == "head":  # the shadow under the chin belongs to the picture
            a *= 1 - smooth(-0.05, -0.35, m[rows, 1]) * smooth(0.98, 0.93, reduced(q[rows], "head")[:, 1])
        if name == "head":  # behind the ear it shows the ear again, and shoulder
            ear = np.min([pr.fn(q[rows]) for pr in mesh.parts[2] if pr.mat == "ear" and pr.lo[2] > 0], axis=0)
            a *= np.maximum(smooth(0.37, 0.46, reduced(q[rows], "head")[:, 0]), smooth(0.030, 0.012, ear))
        if name == "leg":
            a *= smooth(0.45, 0.75, view[rows])  # seen at a slant, the far leg would only smear
        if name == "arm":
            # The torn flap of skin belongs to the right arm alone.
            a *= ~(left[rows] & (np.abs(pixel[:, 0] - 262) < 42) & (np.abs(pixel[:, 1] - 556) < 72))
        colour[rows] += rgb * a[:, None]
        weight[rows] += a
    base = 0.14
    return (colour + coat * base) / (weight + base)[:, None], hair


# Placed wounds: middle, reach along each axis, depth. z to the right.
GASHES = (((-0.06, 1.46, 0.46), (0.17, 0.12, 0.16), 0.9), ((-0.10, 1.50, -0.40), (0.13, 0.10, 0.13), 0.6),
          ((0.45, 0.60, 0.68), (0.17, 0.14, 0.13), 1.0), ((0.43, 0.62, -0.66), (0.15, 0.12, 0.14), 1.0),
          ((-0.16, 0.55, 0.40), (0.08, 0.13, 0.12), 0.45))


def gashes(colour, p, where):
    """Blood soaked into the coat, strongest in the middle, with three torn lines through it."""
    for centre, reach, depth in GASHES:
        at = (p - v(*centre)) / v(*reach)
        d = np.linalg.norm(at, axis=1) + (noise(p * [1, 0.45, 1], 38.0) - 0.5) * 0.55
        soak = where * smooth(1.25, 0.45, d) * depth
        shade = colour @ [0.30, 0.59, 0.11]
        colour += (np.outer(shade, [2.05, 0.52, 0.50]) + [14, 0, 0] - colour) * (soak * 0.72)[:, None]
        line = at[:, 0] * 0.55 - at[:, 1] * 0.8 + (noise(p, 14.0) - 0.5) * 0.35
        for off in (-0.42, 0.0, 0.40):
            # Raw flesh in a torn slit: swollen pale lips, wet red walls, a dark bottom.
            gap, reach_ = np.abs(line - off), smooth(1.0, 0.6, d + abs(off) * 0.4) * where * depth
            mix(colour, (190, 112, 100), smooth(0.19, 0.12, gap) * reach_ * 0.65)
            mix(colour, (164, 22, 26), smooth(0.125, 0.09, gap) * reach_ * 0.95)
            mix(colour, (52, 5, 10), smooth(0.055, 0.02, gap) * reach_ * 0.95)


def saddle(colour, hair, p, n, bone):
    """The silver back: from the shoulders over the rump, running out in ragged locks on the thighs."""
    ragged = (noise(p * [1, 0.5, 1], 16.0) - 0.5) * 0.20 + (noise(p * [1, 0.35, 1], 48.0) - 0.5) * 0.12
    x, y, z = p.T
    trunk = np.isin(bone, ["torso"]) * smooth(0.02, -0.10, x + ragged - 0.25 * (y - 1.3)) * smooth(0.44, 0.34, np.abs(z) + ragged * 0.5)
    rump = np.isin(bone, ["hip", "legL", "legR"]) * smooth(0.52, 0.64, y + ragged - 0.35 * (x + 0.42)) * smooth(-0.20, -0.30, x + ragged * 0.6)
    amount = np.maximum(trunk, rump)
    light = (hair @ [0.30, 0.59, 0.11]) / (hair @ [0.30, 0.59, 0.11]).mean()
    silver = np.array([176.0, 160, 152]) * (0.62 + 0.38 * np.clip(light, 0, 1.6))[:, None]
    colour += (silver - colour) * (amount * 0.95)[:, None]


def knuckles(mesh, colour, is_body, p, n):
    """Bare hands painted from the model: folds ringing each finger, thickest over its joints, and dark clefts between."""
    prims = [pr for pr in mesh.parts[0] if pr.bone == "handR" and pr.mat == "skin"]
    furred = [pr for pr in mesh.parts[0] if pr.bone in ("handR", "foreArmR") and pr.mat == "fur"]
    q = p * [1, 1, 0] + np.abs(p[:, 2:]) * [0, 0, 1]
    rows = np.flatnonzero(is_body & (q[:, 1] < 0.45) & (q[:, 0] > 0.45) & (q[:, 2] > 0.3))
    q = q[rows]
    skin, coat = (np.min([pr.fn(q) for pr in some], axis=0) for some in (prims, furred))
    ragged = (noise(q, 40.0) - 0.5) * 0.05
    amount = smooth(-0.012, 0.030, coat - skin + ragged)
    local = reduced(q, "handR")
    fingers = []
    for dz, reach, size in FINGERS:
        z = 0.65 + dz
        fingers.append([(0.635 + reach, 0.205, z), (0.735 + reach, 0.172, z + dz * 0.10), (0.788 + reach, 0.112, z + dz * 0.16), (0.775 + reach, 0.058, z + dz * 0.18)])
    fingers.append([(0.57, 0.17, 0.52), (0.655, 0.095, 0.475), (0.690, 0.058, 0.485)])
    far, run = np.full((len(fingers), len(q)), 9.0), np.zeros((len(fingers), len(q)))
    joints = []
    for i, chain in enumerate(fingers):
        done, ends = 0.0, []
        for a, b in zip(chain, chain[1:]):
            a, axis = v(*a), v(*b) - v(*a)
            length = np.linalg.norm(axis)
            t = np.clip((local - a) @ axis / length**2, 0, 1)
            d = np.linalg.norm(local - a - t[:, None] * axis, axis=1)
            near = d < far[i]
            far[i][near], run[i][near] = d[near], done + t[near] * length
            done += length
            ends.append(done)
        joints.append(ends)
    order = np.argsort(far, axis=0)
    own, next_ = order[0], order[1]
    here = np.arange(len(q))
    s = run[own, here]
    gap = far[next_, here] - far[own, here]
    over = np.zeros(len(q))
    for i, ends in enumerate(joints):
        mine = own == i
        for e in ends[:-1]:
            over[mine] = np.maximum(over[mine], np.exp(-(((s[mine] - e) / 0.026) ** 2)))
    grain, fine = noise(q, 26.0), noise(q, 95.0)
    skin_tone = np.array([112.0, 78, 77]) * (0.55 + 0.42 * grain + 0.30 * fine + 0.14 * noise(q, 180.0))[:, None]
    fold = np.sin(s * 2 * np.pi / 0.0135 + (grain - 0.5) * 4.0 + (noise(q, 55.0) - 0.5) * 1.8)
    mix(skin_tone, (36, 20, 25), smooth(0.20, 0.95, fold) * (0.08 + 0.72 * over))
    mix(skin_tone, (134, 92, 90), smooth(-0.25, -0.95, fold) * (0.03 + 0.42 * over))
    mix(skin_tone, (26, 13, 18), smooth(0.020, 0.0, gap) * smooth(0.03, 0.07, s) * 0.85)
    mix(skin_tone, (112, 32, 34), (not HEALTHY) * smooth(0.60, 0.82, noise(q + 3.0, 11.0)) * 0.6 * smooth(0.02, 0.10, q[:, 1]))
    # A flat dark nail with a pale root on the last joint of every finger.
    for i, (dz, reach, size) in enumerate(FINGERS):
        at = (local - v(0.775 + reach + 0.050 * size, 0.052, 0.65 + dz * 1.18)) / v(0.040, 0.030, 0.027 * size)
        d = np.maximum(np.abs(at[:, 2]) ** 2.5 + np.abs(at[:, 1]) ** 2.5, np.abs(at[:, 0]) ** 6) * (own == i) + 9.0 * (own != i)
        mix(skin_tone, (30, 17, 20), smooth(1.55, 1.10, d) * 0.85)
        mix(skin_tone, (92, 74, 70), smooth(1.02, 0.80, d))
        mix(skin_tone, (134, 112, 102), smooth(0.95, 0.75, d) * smooth(0.2, 0.75, at[:, 1]) * 0.7)
    thumb = own == 4
    nail = thumb * smooth(1.0, 0.8, np.linalg.norm((local - v(0.725, 0.058, 0.470)) / v(0.034, 0.030, 0.030), axis=1))
    mix(skin_tone, (44, 32, 34), nail * 0.9)
    skin_tone *= (1.0 - 0.35 * smooth(0.06, 0.0, q[:, 1]))[:, None]
    colour[rows] += (skin_tone - colour[rows]) * amount[:, None]


def hide(mesh, target, q, m, left):
    """Coat for the sides the picture hides: its own fur, running along each limb or back over the trunk; bare soles and palms."""
    best = np.full(len(q), 9.0)
    owner = np.zeros(len(q), int)
    prims = [pr for pr in mesh.parts[0] if pr.bone[-1] != "L"]
    for i, pr in enumerate(prims):
        rows = np.flatnonzero(np.all((q > pr.lo - 0.1) & (q < pr.hi + 0.1), axis=1))
        d = pr.fn(q[rows])
        better = d < best[rows]
        best[rows[better]], owner[rows[better]] = d[better], i
    limb = {"armR": ((-0.01, 1.21, 0.43), (0.16, 0.70, 0.62)), "foreArmR": ((0.16, 0.70, 0.62), (0.50, 0.28, 0.65)),
            "handR": ((0.16, 0.70, 0.62), (0.50, 0.28, 0.65)), "legR": ((-0.39, 0.76, 0.22), (-0.29, 0.43, 0.39)),
            "shinR": ((-0.29, 0.43, 0.39), (-0.44, 0.14, 0.37)), "footR": ((-0.29, 0.43, 0.39), (-0.44, 0.14, 0.37))}
    bones = np.array([pr.bone for pr in prims])[owner]
    out = np.zeros((len(q), 3))
    wob = (noise(q, 5.0) - 0.5) * 0.07
    shift = left * 0.37  # the halves must not mirror each other
    around = TILE_WIDE / TILE_SCALE / (2 * np.pi)
    for bone in np.unique(bones):
        rows = bones == bone
        if bone in limb:
            a, b = v(*limb[bone][0]), v(*limb[bone][1])
            axis = (b - a) / np.linalg.norm(b - a)
            r = q[rows] - a
            e1 = np.cross(axis, v(0, 0, 1))
            e1 /= np.linalg.norm(e1)
            turn = np.arctan2(r @ np.cross(axis, e1), r @ e1)
            out[rows] = target.coat(turn * around + wob[rows] + shift[rows], r @ axis + shift[rows])
            continue
        x, y, z = q[rows].T
        z = np.where(left[rows], -z, z)
        if bone == "head":
            # Up and back over the skull, down and back along the cheeks.
            crown = smooth(1.42, 1.50, y + wob[rows])[:, None]
            swept, hung = target.coat(z + wob[rows], (y * 0.6 - x) * 0.9), target.coat(x + wob[rows] + shift[rows], -y * 0.95 - x * 0.3)
            out[rows] = hung + (swept - hung) * crown
            continue
        along = -(x + y) * 0.75
        top, flank = target.coat(z + wob[rows], along), target.coat((x - y) * 0.7 + wob[rows] + shift[rows], along + 0.4)
        amount = smooth(0.60, 0.70, np.abs(m[rows, 2]) + wob[rows] * 2)[:, None]
        out[rows] = top + (flank - top) * amount
    hair = out.copy()
    skin = np.array([pr.mat for pr in prims])[owner] != "fur"
    n1, n3 = noise(q, 9.0), noise(q, 71.0)
    bare = np.tile([60.0, 46, 47] if HEALTHY else [66.0, 42, 47], (len(q), 1)) * (0.65 + 0.35 * n1 + 0.35 * n3)[:, None]
    soft = smooth(0.35, 0.65, n1 * 0.5 + skin * 0.75)
    out += (bare - out) * (soft * skin)[:, None]
    mix(out, (112, 34, 34), (not HEALTHY) * smooth(0.72, 0.90, noise(q + 5.0, 3.2) + 0.25 * (n3 - 0.5)) * 0.18)
    return out, hair


# --------------------------------------------------------------------------- output


def linear(rgb):
    c = rgb / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def transfer(source, p, n, mat):
    """Coarse LODs sit off the LOD0 surface: hand them its finished colour."""
    sp, sn, smat, sc = source
    out = np.zeros((len(p), 3))
    # A coarse triangle spans several materials: only teeth, eyes and the maw keep to their own.
    kinds = (("eye",), ("tooth",), ("mouth", "gum", "tongue"), ("fur", "skin", "face", "lip", "ear", "socket", "nostril"))
    for kind in kinds:
        rows, known = np.isin(mat, kind), np.isin(smat, kind)
        if not rows.any():
            continue
        _, at = cKDTree(np.hstack([sp[known], sn[known] * 0.05])).query(np.hstack([p[rows], n[rows] * 0.05]), k=12)
        out[rows] = sc[known][at].mean(1)
    return out


def main(blueprint, prefix, atlas_pattern, mood=""):
    global SURFACE, HEALTHY, BODY, SIZE
    if mood == "healthy":
        HEALTHY, BODY, SIZE = True, [3500, 540, 190], [1024, 512, 256]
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
            normal = coat_normals(mesh, near=False)
            face, bary = raster(np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[indices], size)
            used = face >= 0
            corner = mapping[indices[face[used]]]
            w = bary[used][:, :, None]
            colour = transfer(source, (pts[corner] * w).sum(1), (normal[corner] * w).sum(1), np.array(mesh.mat)[corner[:, 0]])
            if HEALTHY:  # too few pixels for an iris in its white
                colour[np.array(mesh.mat)[corner[:, 0]] == "eye"] = (112, 58, 24)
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
        normal = coat_normals(mesh, near=lod == 0)
        out = dict(
            normals=normal.tolist(), points=pts.tolist(), faces=faces.tolist(), uv=corners.tolist(), colors=linear(vc).ravel().tolist(),
            indices=index.tolist(), weights=value.tolist(), roles=[2 if m == "eye" and not HEALTHY else -7 for m in mesh.mat],
        )
        open(f"{prefix}.lod{lod}.json", "w").write(json.dumps(out))
        print("lod", lod, "triangles", len(faces), "verts", len(pts), "size", size,
              "bounds", pts.min(0).round(2), pts.max(0).round(2))


if __name__ == "__main__":
    main(*sys.argv[1:])
