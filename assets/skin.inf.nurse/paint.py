"""Surface of the infected nurse: the body of sculpt.py and an atlas in the colours of her target picture.

Every piece is painted all round in its own coordinates, so no side is left plain. The face, the ears and the
blood come out of the picture itself (paint/target.webp): the face through matched spots of its good half, the
blood as stamps set on cloth, skin and shoes. LOD1 and LOD2 take over LOD0's finished surface.

Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first.
"""

from pathlib import Path
import json
import sys

import numpy as np
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sculpt import AHEAD, CAP, EYE, MOUTH, UPWARD, sculpt, smooth

CACHE = HERE.parents[1] / ".cache/assets/figures"
SIZE = [2048, 512, 256]
# Face: distance from the middle, height; the same spot in the picture.
FACE = [
    ((0, 1.215), (594, 280)), ((0, 1.176), (572, 330)), ((0, 1.150), (560, 354)), ((0, 1.122), (554, 370)), ((0, 1.102), (549, 384)), ((0, 1.090), (541, 395)),
    ((0, 1.0845), (534, 400)), ((0, 1.053), (516, 430)), ((0, 1.0225), (503, 457)), ((0, 1.006), (494, 471)), ((0.043, 1.147), (512, 335)), ((0.063, 1.1545), (493, 322)),
    ((0.023, 1.1395), (531, 346)), ((0.040, 1.160), (517, 321)), ((0.046, 1.134), (507, 349)), ((0.013, 1.164), (555, 333)), ((0.034, 1.180), (531, 304)), ((0.058, 1.186), (503, 294)),
    ((0.034, 1.053), (478, 423)), ((0.021, 1.079), (498, 398)), ((0.020, 1.028), (488, 446)), ((0.012, 1.098), (533, 385)), ((0.062, 1.110), (470, 372)), ((0.066, 1.075), (452, 402)),
    ((0.060, 1.045), (450, 430)), ((0.036, 1.016), (468, 456)), ((0.085, 1.150), (460, 325)), ((0.086, 1.110), (442, 370)), ((0.080, 1.190), (468, 292)), ((0.100, 1.147), (446, 330)),
]
# Blood in the picture, by corners.
STAMPS = {
    "splash": (300, 852, 432, 968), "chest": (398, 580, 472, 664), "claw": (536, 838, 604, 952), "hip": (562, 732, 600, 806), "streak": (306, 396, 362, 562),
    "drip": (580, 1246, 642, 1342), "drops": (188, 1258, 294, 1342), "smear": (320, 1000, 364, 1052), "arm": (192, 640, 246, 710), "corner": (504, 114, 538, 176),
}
CLOTH = ("dress", "skirt", "sleeve", "lapel", "collar", "lining", "cap")
SKIN = ("arm", "hand", "finger", "leg", "neck")
GROUPS = [("dress", "lapel", "collar", "skirt", "lining"), ("sleeve",), ("hair", "lock"), ("arm", "hand", "finger"), ("leg", "pelvis"), ("shoe", "sole"), ("cap",), ("head", "ear"), ("neck",), ("eye",)]


@njit
def raster(tri, size):
    face = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3))
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]) - 1)), min(size - 1, int(max(a[1], b[1], c[1]) + 1)) + 1):
            for x in range(max(0, int(min(a[0], b[0], c[0]) - 1)), min(size - 1, int(max(a[0], b[0], c[0]) + 1)) + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) >= -1e-6:
                    face[y, x], bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = i, 1 - s - t, s, t
    return face, bary


def texels(faces, uv, size):
    flat = np.stack([uv[:, :, 0] * size, (1 - uv[:, :, 1]) * size], 2)
    face, bary = raster(flat, size)
    used = face >= 0
    return used, face[used], bary[used]


def sample(image, x, y):
    return np.stack([map_coordinates(image[:, :, i], [y, x], order=1, mode="nearest") for i in range(image.shape[2])], 1)


GRAIN = np.random.default_rng(5).random((32, 32, 32))


def noise(p, freq, seed=0.0):
    """Smooth value noise, -0.5 to 0.5."""
    return map_coordinates(GRAIN, ((p * freq + seed * 7.31) % 32).T, order=1, mode="grid-wrap") - 0.5


def rough(p, freq, seed=0.0):
    return noise(p, freq, seed) + 0.5 * noise(p, freq * 2.3, seed + 1) + 0.25 * noise(p, freq * 5.1, seed + 2)


def mix(c, tint, amount):
    c += (np.asarray(tint, float) - c) * np.clip(amount, 0, 1)[:, None]


def line(d, width):
    """A drawn line: 1 on it, 0 beside it."""
    return smooth(width, width * 0.35, abs(d))


def stitches(c, d, along, step=0.0075):
    """A seam: a groove with thread lying in it."""
    mix(c, [0.36, 0.27, 0.28], line(d, 0.0022) * 0.55)
    mix(c, [0.93, 0.87, 0.85], line(d, 0.0015) * (((along / step) % 1) < 0.62) * 0.8)


class Spot:
    """Texels with everything known about them."""

    def __init__(self, body, uv, size):
        points, self.faces, _, weights, names, grid, number = body
        self.points = points
        self.used, face, bary = texels(self.faces, uv, size)
        at = lambda v: (v[self.faces[face]] * bary[:, :, None]).sum(1)
        self.p, self.n = at(points), at(shading(body))
        self.n /= np.maximum(np.linalg.norm(self.n, axis=1, keepdims=True), 1e-9)
        self.kind, self.number, self.grid = names[self.faces[face, 0]], number[self.faces[face, 0]], at(grid)
        self.metres = at(np.column_stack([grid[:, 0] * lengths(body, 0), grid[:, 1] * lengths(body, 1)]))
        self.colour = np.zeros((len(self.p), 3))


def lengths(body, axis):
    """Size of each point's piece around and along itself."""
    points, _, _, _, _, grid, number = body
    out = np.zeros(len(points))
    for k in np.unique(number):
        rows = np.flatnonzero(number == k)
        cols = int((grid[rows, 1] == grid[rows[0], 1]).sum())
        q = points[rows].reshape(-1, cols, 3)
        out[rows] = np.linalg.norm(np.diff(q, axis=1), axis=2).sum(1).max() if axis == 0 else np.linalg.norm(np.diff(q, axis=0), axis=2).mean(1).sum()
    return out


def shading(body):
    """Normals that run on over the closing seam of a tube."""
    points, faces, _, _, _, _, number = body
    keys = np.column_stack([number, np.round(points, 5)])
    _, same = np.unique(keys, axis=0, return_inverse=True)
    same = same.ravel()
    n = np.zeros((same.max() + 1, 3))
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    for k in range(3):
        np.add.at(n, same[faces[:, k]], cross)
    n = n[same]
    # The crowd shader draws an iris from the bind normal of an eye. This one lies in its burning ring: a plain glowing almond.
    n[body[4] == "eye"] = [0.94, -0.30, 0.17]
    size = np.linalg.norm(n, axis=1, keepdims=True)
    return np.where(size > 1e-12, n / np.maximum(size, 1e-12), [0, 1, 0])


def stamp(c, target, name, x, y, at, high, turn=0.0, flip=False, share=1.0, deep=1.0):
    """Blood of the picture. x and y are metres on the surface, y up; `high` is the stamp's height."""
    x0, y0, x1, y1 = STAMPS[name]
    k = (y1 - y0) / high
    dx, dy = x - at[0], y - at[1]
    u, v = np.cos(turn) * dx + np.sin(turn) * dy, np.cos(turn) * dy - np.sin(turn) * dx
    u = (-u if flip else u) * k + (x0 + x1) / 2
    v = (y0 + y1) / 2 - v * k
    near = (u > x0) & (u < x1) & (v > y0) & (v < y1)
    s = sample(target, u[near] - 0.5, v[near] - 0.5)
    edge = np.min([u[near] - x0, x1 - u[near], v[near] - y0, y1 - v[near]], axis=0)
    red = smooth(0.17, 0.33, s[:, 0] - np.maximum(s[:, 1], s[:, 2])) * smooth(0, 5, edge) * share
    # Rim light is orange, not blood.
    red *= smooth(0.30, 0.18, s[:, 1] - s[:, 2]) * smooth(0.48, 0.36, s[:, 1])
    tone = np.clip(s[:, :1] / 0.6, 0.62, 1.15) * np.array([0.58, 0.055, 0.06]) * deep
    c[near] += (tone - c[near]) * red[:, None]


def fabric(p, x, y, seed):
    """Worn pinkish white cloth with a woven grain."""
    c = np.tile([0.80, 0.715, 0.715], (len(p), 1))
    c *= (1 + 0.10 * rough(p, 18, seed) + 0.05 * noise(p, 90, seed))[:, None]
    weave = np.sin((x + y) * 2 * np.pi / 0.0036) * np.sin((x - y) * 2 * np.pi / 0.0036)
    c *= (1 + 0.022 * weave)[:, None]
    mix(c, [0.60, 0.43, 0.37], smooth(0.12, 0.42, rough(p, 9, seed + 3)) * 0.42)
    # Flecks of dried blood.
    mix(c, [0.50, 0.10, 0.09], smooth(0.36, 0.40, noise(p, 85, seed + 5)) * smooth(-0.1, 0.2, noise(p, 11, seed + 6)) * 0.8)
    return c


def crease(c, wave, dark=0.30, light=0.14):
    """Folds: shaded on one side, lit on the other."""
    c *= (1 - dark * smooth(0.1, 1, -wave) + light * smooth(0.2, 1, wave))[:, None]


def skin(p, seed, warm=0.0):
    c = np.tile([0.62, 0.60, 0.485], (len(p), 1))
    mix(c, [0.68, 0.53, 0.41], np.full(len(p), warm))
    c *= (1 + 0.16 * rough(p, 22, seed) + 0.06 * noise(p, 160, seed))[:, None]
    mix(c, [0.44, 0.45, 0.33], smooth(0.05, 0.4, rough(p, 13, seed + 4)) * 0.6)
    mix(c, [0.56, 0.30, 0.24], smooth(0.10, 0.45, rough(p, 12, seed + 9)) * 0.55)
    # Faint veins and freckles.
    mix(c, [0.45, 0.36, 0.31], line(rough(p * [1, 0.45, 1], 24, seed + 12), 0.06) * smooth(0, 0.3, noise(p, 8, seed + 13)) * 0.28)
    mix(c, [0.38, 0.17, 0.12], smooth(0.37, 0.41, noise(p, 120, seed + 15)) * 0.6)
    return c


def paint_cloth(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    turn = np.arctan2(p[:, 2], p[:, 0])
    front = p[:, 0] > 0.02

    m = k == "dress"
    q, c = p[m], fabric(p[m], x[m], p[m, 1], 1)
    h, z, ahead, a = q[:, 1], q[:, 2], q[:, 0] > -0.03, turn[m]
    round_ = a * 0.105
    # The waist gathers above the belt, the bust strains towards the buttons, the back has two darts.
    crease(c, np.sin(h * 330 + 3 * np.sin(a * 3) + 6 * noise(q, 14, 2)) * smooth(0.80, 0.735, h), 0.22, 0.10)
    crease(c, np.sin(a * 11 + 9 * h + 3 * noise(q, 9, 3)) * smooth(0.72, 0.76, h) * smooth(0.86, 0.80, h), 0.18, 0.08)
    c *= (1 - 0.30 * np.exp(-(((h - 0.797) / 0.012) ** 2)) * ahead * smooth(0.012, 0.04, abs(z)) * smooth(0.10, 0.07, abs(z)))[:, None]
    for side in (-1, 1):
        stitches(c, np.where(ahead, 1, z - side * (0.045 + 0.25 * (h - 0.75))), h)
    stitches(c, np.where(ahead, 1, z), h)
    # Skin in the open neck.
    edge = np.interp(h, [0.852, 0.897, 0.942], [0.004, 0.036, 0.054])
    bare = (q[:, 0] > -0.11) * smooth(edge + 0.003, edge - 0.003, abs(z)) * smooth(0.850, 0.856, h)
    bare = np.maximum(bare, smooth(0.940, 0.944, h))
    chest = skin(q, 31, 0.5)
    mix(chest, [0.36, 0.17, 0.13], line(z, 0.007) * smooth(0.90, 0.86, h) * 0.8)
    mix(chest, [0.50, 0.14, 0.12], smooth(0.0, 0.3, rough(q, 26, 33)) * 0.5)
    c += (chest * (0.72 + 0.2 * smooth(0.95, 0.88, h))[:, None] - c) * bare[:, None]
    # Button edge with its blue piping.
    placket = ahead * (h < 0.852) * (h > 0.722)
    mix(c, [0.33, 0.43, 0.68], line(z + 0.0135, 0.0042) * placket)
    mix(c, [0.38, 0.29, 0.30], line(z + 0.0185, 0.004) * placket * 0.55)
    stitches(c, np.where(placket, z - 0.014, 1), h)
    # Belt: rows below 0.72.
    belt = smooth(0.7225, 0.7205, h)
    strap = fabric(q, round_, h, 7) * 1.03
    strap *= (1 - 0.35 * line(h - 0.7195, 0.006) - 0.45 * smooth(0.684, 0.676, h))[:, None]
    stitches(strap, h - 0.7125, round_)
    stitches(strap, h - 0.688, round_)
    c += (strap - c) * belt[:, None]
    c *= (1 - 0.35 * line(h - 0.7255, 0.006))[:, None]
    stamp(c, target, "chest", np.where(ahead, -z, 9), h, (-0.054, 0.822), 0.082)
    stamp(c, target, "claw", np.where(ahead, -z, 9), h, (0.078, 0.835), 0.075)
    stamp(c, target, "arm", np.where(ahead, -z, 9), h, (-0.06, 0.757), 0.045, 0.6)
    stamp(c, target, "splash", np.where(ahead, 9, z), h, (0.04, 0.845), 0.105, -0.5)
    stamp(c, target, "claw", np.where(ahead, 9, z), h, (-0.062, 0.79), 0.085, 0.2, True)
    stamp(c, target, "smear", np.where(ahead, 9, z), h, (-0.02, 0.905), 0.05)
    s.colour[m] = c

    m = k == "skirt"
    q, c, a = p[m], fabric(p[m], turn[m] * 0.15, p[m, 1], 11), turn[m]
    h, z = q[:, 1], q[:, 2]
    low = s.grid[m, 1]
    fold = np.sin(9 * a + 0.8) + 0.7 * np.sin(5 * a + 2)
    crease(c, fold * 0.7 * smooth(0.02, 0.5, low), 0.30, 0.10)
    crease(c, np.sin(a * 31 + 5 * noise(q, 8, 12)) * smooth(0.65, 0.05, low), 0.26, 0.12)
    crease(c, np.sin(a * 17 + 14 * low + 6 * noise(q, 7, 13)) * smooth(0.2, 0.7, low), 0.16, 0.07)
    c *= (1 - 0.35 * smooth(0.05, 0, low))[:, None]
    mix(c, [0.50, 0.36, 0.31], smooth(0.70, 1.0, low + 0.3 * rough(q, 16, 14)) * 0.5)
    rim = (1 - low) * 0.26
    stitches(c, rim - 0.015, a * 0.19)
    # Frayed edge.
    mix(c, [0.36, 0.17, 0.14], smooth(0.0075, 0.001, rim + 0.012 * noise(q, 120, 15)) * 0.8)
    ahead = q[:, 0] > 0.02
    panel = ahead * smooth(0.026, 0.024, abs(z))
    c *= (1 + 0.05 * panel)[:, None]
    for side in (-1, 1):
        mix(c, [0.35, 0.26, 0.28], line(z - side * 0.026, 0.004) * ahead * 0.75)
        stitches(c, np.where(ahead, z - side * 0.0205, 1), h)
    for side in (-1, 1):
        stitches(c, np.where(q[:, 0] < -0.02, z - side * (0.045 + 0.16 * low), 1), h)
    stitches(c, np.where(q[:, 0] < -0.02, z, 1), h)
    arc = a * (0.10 + 0.08 * low)
    for name, at, high, tilt, flip in (
        ("splash", (-0.105, 0.505), 0.115, -0.05, False), ("claw", (0.105, 0.50), 0.115, 0.0, False), ("hip", (0.115, 0.615), 0.07, 0.1, False), ("smear", (-0.035, 0.455), 0.05, 0.0, False),
        ("streak", (-0.235, 0.545), 0.15, 0.15, True), ("claw", (0.27, 0.53), 0.13, -0.2, True), ("splash", (0.40, 0.50), 0.115, 0.2, True), ("hip", (-0.36, 0.60), 0.08, 0.3, True), ("drops", (0.33, 0.61), 0.06, 0.4, False),
        ("chest", (-0.42, 0.485), 0.075, 0.5, False), ("arm", (0.0, 0.41), 0.05, 0.3, False),
    ):
        # The picture's right is her left: x runs against the angle.
        stamp(c, target, name, -arc if abs(at[0]) < 0.3 else np.where(a > 0, -arc, 2 * np.pi * (0.10 + 0.08 * low) - arc) - (2 * np.pi * (0.10 + 0.08 * low) if at[0] < 0 else 0), h, at, high, tilt, flip)
    s.colour[m] = c

    m = k == "lining"
    s.colour[m] = fabric(p[m], x[m], y[m], 21) * [0.36, 0.27, 0.27]
    m = k == "pelvis"
    s.colour[m] = [0.24, 0.13, 0.12]

    m = k == "sleeve"
    q, c = p[m], fabric(p[m], x[m], y[m], 41)
    around, along = s.grid[m].T
    bend = around * 2 * np.pi
    crease(c, np.sin(bend * 9 + 5 * noise(q, 12, 42)) * smooth(0.36, 0.06, along), 0.34, 0.14)
    crease(c, np.sin(bend * 6 + 4 * along + 5 * noise(q, 12, 43)) * smooth(0.1, 0.3, along) * smooth(0.60, 0.36, along), 0.20, 0.08)
    out = np.linalg.norm(q - [-0.045, 0.90, 0] - np.sign(q[:, 2:3]) * [0, 0, 0.12], axis=1)
    # Cuff.
    band = along - 0.525
    mix(c, [0.36, 0.27, 0.28], line(band, 0.022) * 0.8)
    stitches(c, (along - 0.555) * 0.26, x[m])
    stitches(c, (along - 0.665) * 0.26, x[m])
    c *= (1 - 0.62 * smooth(0.72, 0.78, along))[:, None]
    mix(c, [0.42, 0.16, 0.12], smooth(0.05, 0.4, rough(q, 15, 44)) * smooth(0.45, 0.7, along) * 0.45)
    right = q[:, 2] > 0
    up = q[:, 1]
    for at, high, name, tilt, flip, side in (
        ((0.0, 0.085), 0.125, "streak", 0, False, True), ((0.095, 0.06), 0.085, "claw", 0.3, True, True), ((-0.12, 0.075), 0.075, "chest", 0, False, True),
        ((0.02, 0.075), 0.095, "claw", 0, True, False), ((-0.10, 0.07), 0.12, "streak", 0.2, True, False), ((0.12, 0.09), 0.07, "smear", 0, False, False),
    ):
        # Measured from the top of the sleeve down.
        wide = x[m].max()
        crown = 0.14 if side else 0.86
        shift = ((around - crown + 0.5) % 1 - 0.5) * wide * (1 if side else -1)
        stamp(c, target, name, np.where(right == side, shift, 9), 0.165 - along * 0.25, at, high, tilt, flip)
    s.colour[m] = c

    m = np.isin(k, ("lapel", "collar"))
    q, c = p[m], fabric(p[m], x[m], y[m], 51) * 1.05
    across, along = s.grid[m].T
    lap = k[m] == "lapel"
    # Lapels end in a point at the notch: their piped edge is the outer one and the short top one.
    rim = np.where(lap, np.minimum((0.80 - along) * 0.045, across * 0.10 + 0.002), (0.86 - along) * 0.085)
    rim = np.where(lap, rim, np.minimum(rim, np.minimum(across, 1 - across) * 0.36))
    mix(c, [0.31, 0.42, 0.70], smooth(0.0070, 0.0054, rim))
    mix(c, [0.52, 0.62, 0.82], line(rim - 0.003, 0.0022) * 0.6)
    mix(c, [0.36, 0.28, 0.33], line(rim - 0.0085, 0.002) * 0.7)
    stitches(c, rim - 0.0125, np.where(lap, across * 0.11, across * 0.36))
    c *= (1 - 0.45 * (~lap) * smooth(0.40, 0.18, along))[:, None]
    mix(c, [0.50, 0.12, 0.10], smooth(0.34, 0.42, rough(q, 30, 52)) * 0.7)
    s.colour[m] = c

    m = k == "cap"
    q, c = p[m], fabric(p[m], x[m], y[m], 61) * 1.08
    d = q - CAP
    a, rise = np.arctan2(d[:, 2] / 0.124, d @ AHEAD / 0.115), d @ UPWARD
    top = 0.07 + 0.05 * smooth(-0.7, 1, np.cos(a)) + 0.004 * np.cos(2 * a)
    level, arc = rise / top, a * 0.124
    wall = s.grid[m, 1] < 0.62
    stitches(c, np.where(wall, rise - 0.009, 1), arc)
    stitches(c, np.where(wall, rise - top * 0.97 + 0.009, 1), arc)
    c *= (1 - 0.35 * smooth(0.012, 0, rise) * wall - 0.10 * ~wall)[:, None]
    mix(c, [0.55, 0.38, 0.32], smooth(0.35, 0.0, level) * (0.35 + rough(q, 18, 62)) * wall * 0.6)
    stitches(c, np.where(wall & (abs(a) > 2.5), (abs(a) - np.pi) * 0.12, 1), rise)
    cx, cy = abs(arc), abs(rise - 0.056)
    cross = np.minimum(np.maximum(cx - 0.0145, cy - 0.041), np.maximum(cx - 0.041, cy - 0.0145)) + 0.0025 * noise(q, 150, 63)
    red = np.array([0.66, 0.045, 0.05]) * (1 + 0.35 * rough(q, 30, 64) + 0.10 * noise(q, 260, 65))[:, None]
    c += (red - c) * (smooth(0.0012, -0.0012, cross) * wall)[:, None]
    mix(c, [0.32, 0.02, 0.03], line(cross, 0.0025) * wall * 0.8)
    for name, at, high, tilt, flip in (("corner", (-0.125, 0.074), 0.062, 0, False), ("corner", (0.15, 0.06), 0.06, 0.1, True), ("drops", (-0.23, 0.045), 0.05, 0.3, False), ("smear", (0.27, 0.045), 0.05, 0, False), ("claw", (0.075, 0.085), 0.05, 0.5, False)):
        stamp(c, target, name, np.where(wall, -arc, 9), rise, at, high, tilt, flip)
    stamp(c, target, "splash", np.where(wall, 9, d[:, 2]), d @ AHEAD, (0.03, 0.0), 0.09, 0.4)
    s.colour[m] = c


def paint_skin(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    side = np.where(p[:, 2] > 0, 1, -1)

    m = k == "arm"
    q, along = p[m], s.grid[m, 1]
    c = skin(q, 71)
    elbow = np.exp(-(((along - 0.62) / 0.06) ** 2))
    mix(c, [0.52, 0.20, 0.16], elbow * (0.45 + rough(q, 26, 72)) * 0.9)
    mix(c, [0.50, 0.13, 0.11], smooth(0.90, 0.97, along + 0.08 * noise(q, 40, 73)) * 0.65)
    c *= (1 - 0.55 * smooth(0.34, 0.20, along))[:, None]
    wide = x[m].max()
    for at, high, name, tilt, flip, one in (
        ((0.02, 0.26), 0.075, "arm", 0, False, 1), ((0.12, 0.30), 0.07, "chest", 0, False, 1), ((0.07, 0.17), 0.10, "streak", 0.2, False, 1), ((0.17, 0.17), 0.06, "smear", 0, True, 1),
        ((0.05, 0.27), 0.07, "chest", 0.4, True, -1), ((0.13, 0.18), 0.09, "claw", 0, False, -1), ((0.19, 0.28), 0.075, "arm", 0, True, -1), ((0.09, 0.13), 0.05, "smear", 0.5, False, -1),
    ):
        for wrap in (0, wide):
            stamp(c, target, name, np.where(side[m] == one, x[m] - wrap, 9), y[m].max() - y[m], (at[0], at[1] - 0.05), high, tilt, flip, 0.9)
    s.colour[m] = c

    m = np.isin(k, ("hand", "finger"))
    q, along = p[m], s.grid[m, 1]
    c = skin(q, 81)
    finger = k[m] == "finger"
    back = s.n[m, 1] > 0.1
    mix(c, [0.55, 0.20, 0.17], np.where(finger, smooth(0.35, 0.85, along + 0.3 * noise(q, 60, 82)), smooth(0.02, 0.35, rough(q, 30, 83)) * 0.6) * 0.75)
    # Creased joints and dark gaps.
    for at in (0.33, 0.60):
        mix(c, [0.30, 0.15, 0.12], finger * line(along - at + 0.03 * noise(q, 90, 84), 0.03) * 0.34)
    mix(c, [0.28, 0.13, 0.11], finger * smooth(0.16, 0.0, along) * 0.3)
    # Nails.
    around = s.grid[m, 0]
    nail = finger * back * smooth(0.66, 0.70, along) * smooth(0.97, 0.93, along) * smooth(0.35, 0.6, s.n[m, 1])
    mix(c, [0.24, 0.08, 0.08], finger * back * smooth(0.60, 0.66, along) * 0.8)
    mix(c, [0.74, 0.56, 0.48], nail)
    mix(c, [0.50, 0.13, 0.11], ~finger * smooth(0.22, 0.02, along + 0.2 * noise(q, 40, 86)) * 0.6)
    palm = ~finger & ~back
    mix(c, [0.46, 0.16, 0.14], palm * (0.4 + rough(q, 22, 85)) * 0.8)
    s.colour[m] = c

    m = k == "leg"
    q = p[m]
    h = q[:, 1]
    c = skin(q, 91, 0.35)
    c *= (1 - 0.55 * smooth(0.42, 0.50, h) - 0.4 * smooth(0.215, 0.18, h))[:, None]
    knee = np.exp(-(((h - 0.33) / 0.03) ** 2)) * smooth(-0.02, 0.03, q[:, 0])
    mix(c, [0.55, 0.17, 0.14], knee * (0.6 + rough(q, 22, 92)) * 0.9)
    mix(c, [0.50, 0.10, 0.09], smooth(0.26, 0.20, h + 0.05 * noise(q, 30, 93)) * smooth(-0.1, 0.25, rough(q, 20, 94)) * 0.8)
    wide = x[m].max()
    for at, high, name, tilt, flip, one in (
        ((0.03, 0.40), 0.09, "smear", 0, False, 1), ((0.16, 0.37), 0.12, "streak", 0, False, 1), ((0.25, 0.33), 0.09, "claw", 0, True, 1), ((0.10, 0.27), 0.07, "arm", 0, False, 1),
        ((0.02, 0.36), 0.10, "claw", 0, True, -1), ((0.13, 0.40), 0.08, "chest", 0, False, -1), ((0.22, 0.38), 0.12, "streak", 0, True, -1), ((0.29, 0.28), 0.07, "smear", 0, True, -1),
    ):
        for wrap in (0, wide):
            stamp(c, target, name, np.where(side[m] == one, x[m] - wrap, 9), h, at, high, tilt, flip, 0.9)
    s.colour[m] = c

    m = k == "neck"
    q = p[m]
    c = skin(q, 101, 0.35) * 0.86
    # The sewn gash runs round the front, lower on her right.
    a = np.arctan2(q[:, 2], q[:, 0] + 0.096)
    gash = q[:, 1] - 0.972 + 0.004 * np.sin(a * 2) + 0.004 * noise(q, 60, 102)
    open_ = smooth(2.5, 1.9, abs(a))
    mix(c, [0.45, 0.12, 0.10], smooth(0.017, 0.008, abs(gash)) * open_ * 0.8)
    mix(c, [0.24, 0.02, 0.03], smooth(0.0065, 0.0035, abs(gash)) * open_)
    beat = a * 0.045 / 0.0165 + 0.5 * noise(q, 30, 103) + gash * 22 * np.sign(np.sin(a * 5))
    step = beat % 1
    mix(c, [0.80, 0.70, 0.62], smooth(0.11, 0.06, abs(step - 0.5)) * smooth(0.0095, 0.008, abs(gash)) * open_ * 0.85)
    c *= (1 - 0.35 * smooth(0.985, 1.005, q[:, 1]))[:, None]
    s.colour[m] = c

    m = k == "stub"
    q = p[m]
    s.colour[m] = np.array([0.42, 0.03, 0.04]) * (1 + 0.8 * rough(q, 60, 111))[:, None]
    bone = s.grid[m, 1] > 0.93
    mix(s.colour, [0.72, 0.58, 0.46], np.where(m, s.grid[:, 1] > 0.955, 0) * 0.8)


def tone(c):
    """The picture is an evening: lift it to the colours it stands for."""
    return np.clip(c, 0, 1) ** 0.78 * 1.05


def paint_face(q, target, fine):
    """The picture's good half on both sides. Works for any point of the head, so coarse faces keep the likeness."""
    z, h = abs(q[:, 2]), q[:, 1]
    spots, pixels = np.array([a for a, _ in FACE]), np.array([b for _, b in FACE], float)
    at = RBFInterpolator(spots, pixels, kernel="thin_plate_spline", smoothing=1e-7)(np.column_stack([np.minimum(z, 0.1), np.clip(h, 1.006, 1.21)]))
    c = tone(sample(target, at[:, 0] - 0.5, at[:, 1] - 0.5))
    plain = skin(q, 121)
    # Unseen skin takes the tone of the seen cheek.
    cheek = (z > 0.05) & (z < 0.07) & (h > 1.06) & (h < 1.12) & (q[:, 0] > -0.08)
    if fine and cheek.any():
        plain *= 0.65 + 0.35 * np.median(c[cheek], axis=0) / np.median(plain, axis=0)
    red = smooth(0.12, 0.25, c[:, 0] - np.maximum(c[:, 1], c[:, 2]))
    # Her left cheek has no gash; hair of the picture is no skin.
    left = q[:, 2] < 0
    c += (plain - c) * (red * left * smooth(0.058, 0.066, z) * smooth(1.10, 1.12, h))[:, None]
    dark = smooth(0.36, 0.26, c.max(1)) * smooth(1.182, 1.196, h)
    c += (plain * 0.8 - c) * dark[:, None]
    away = np.maximum(smooth(0.068, 0.094, z + 0.012 * noise(q, 40, 122)), smooth(-0.05, -0.08, q[:, 0]))
    away = np.maximum(away, smooth(1.012, 1.004, h))
    away = np.maximum(away, smooth(1.195, 1.205, h))
    c += (plain * 0.96 - c) * away[:, None]
    # Sockets: the picture's own glow is replaced by the modelled eye.
    d = np.hypot((z - EYE[1]) / 0.026, (h - EYE[0] - 0.35 * (z - EYE[1])) / 0.0165)
    front = q[:, 0] > -0.1
    mix(c, [0.17, 0.035, 0.04], smooth(1.12, 0.85, d) * front)
    # Open mouth: throat, tongue, thin lips.
    u, v = q[:, 2] / MOUTH[1], (h - MOUTH[0]) / MOUTH[2]
    ring = np.hypot(u, v)
    mix(c, [0.47, 0.12, 0.12], line(ring - 1.05, 0.17) * front * 0.75)
    mix(c, [0.10, 0.012, 0.018], smooth(1.0, 0.92, ring) * front)
    mix(c, [0.44, 0.10, 0.12], smooth(1.0, 0.7, np.hypot(u / 0.58, (v + 0.42) / 0.36)) * front * 0.9)
    if not fine:
        for row, tall in ((0.60, 0.30), (-0.62, 0.24)):
            mix(c, [0.86, 0.78, 0.66], smooth(tall / 2 + 0.05, tall / 2 - 0.05, abs(v - row + np.sign(row) * 0.35 * u**2)) * (abs(u) < 0.72) * front)
    c *= (1 - 0.35 * smooth(1.02, 1.004, h) * smooth(0.0, -0.05, q[:, 0]))[:, None]
    # Behind the ears the scalp is hair.
    mix(c, [0.20, 0.115, 0.08], smooth(-0.135, -0.155, q[:, 0] + 0.02 * noise(q, 50, 123)))
    return c


def paint_head(s, target):
    p, k = s.p, s.kind
    m = k == "head"
    s.colour[m] = paint_face(p[m], target, True)

    m = k == "ear"
    q = p[m]
    px = np.interp(q[:, 0], [-0.15, -0.106], [404, 437])
    py = np.interp(q[:, 1], [1.082, 1.154], [341, 281])
    c = tone(sample(target, px - 0.5, py - 0.5)) * [0.95, 1.08, 1.05]
    # The picture's ear lies in brown shade: keep its relief, give it the face's skin.
    relief = c.mean(1) / c.mean()
    s.colour[m] = skin(q, 121) * np.clip(0.45 + 0.45 * relief, 0.4, 1)[:, None]

    m = k == "eye"
    c = np.tile([0.90, 0.03, 0.02], (m.sum(), 1))
    mix(c, [1.0, 0.13, 0.08], smooth(0.2, 0.8, s.grid[m, 1]))
    s.colour[m] = c

    m = k == "teeth"
    q, (across, along) = p[m], s.grid[m].T
    c = np.array([0.88, 0.79, 0.66]) * (1 + 0.25 * noise(q, 90, 131))[:, None]
    mix(c, [0.48, 0.20, 0.16], smooth(0.30, 0.10, along))
    mix(c, [0.20, 0.06, 0.05], smooth(0.40, 0.47, abs((across * 8) % 1 - 0.5)) * 0.95)
    mix(c, [0.62, 0.42, 0.28], smooth(0.75, 1.0, along) * 0.35)
    s.colour[m] = c

    m = np.isin(k, ("hair", "lock"))
    q, (across, along) = p[m], s.metres[m].T
    lock = k[m] == "lock"
    # Ropes twist; the scalp's strands run back from the brow.
    a, b = np.arctan2(q[:, 2], q[:, 0] + 0.165), np.arcsin(np.clip((q[:, 1] - 1.13) / 0.2, -1, 1))
    turn = s.grid[m, 0]
    twist = np.sin(2 * np.pi * (turn * 3 + along / 0.085) + 4 * noise(q, 22, 141))
    fibre = np.sin(2 * np.pi * (turn * 10 + along / 0.060) + 6 * noise(q, 40, 142))
    flat = np.sin(a * 34 + 12 * noise(q, 11, 143)) * 0.6 + noise(q, 60, 146)
    streak = np.where(lock, twist * 0.55 + fibre * 0.40 + 0.12, flat * 0.8 - 0.1)
    own = (s.number[m] * 0.6180) % 1
    c = np.tile([0.355, 0.215, 0.150], (m.sum(), 1))
    mix(c, [0.56, 0.375, 0.265], smooth(0.05, 0.95, streak) * 0.8)
    mix(c, [0.13, 0.060, 0.042], smooth(0.05, -0.75, streak) * 0.75)
    c *= np.where(lock, 0.80 + 0.42 * own, 0.72)[:, None]
    mix(c, [0.46, 0.22, 0.15], lock * smooth(0.6, 1.0, s.grid[m, 1]) * 0.45)
    mix(c, [0.36, 0.36, 0.22], lock * (own > 0.72) * smooth(0, 0.3, rough(q, 16, 144)) * 0.5)
    c *= (1 + 0.25 * noise(q, 130, 145))[:, None]
    # Deeper ropes lie in the shade of the outer ones.
    deep = np.linalg.norm((q - [-0.165, 1.13, 0]) / [0.17, 0.15, 0.15], axis=1)
    shade = 0.55 + 0.45 * smooth(0.82, 1.12, deep)
    # Where the hair meets the skin it is seen in full: combed strands, no shadow.
    edge = ~lock * smooth(0.45, 0.25, s.grid[m, 1])
    strand = np.clip(0.5 + 0.3 * np.sin(2 * np.pi * turn * 17 + 7 * noise(q, 14, 147)) + 0.25 * np.sin(2 * np.pi * turn * 41 + 6 * noise(q, 25, 149)), 0, 1)
    comb = np.array([0.27, 0.145, 0.095]) + np.multiply.outer(strand, [0.23, 0.17, 0.13])
    c *= shade[:, None]
    c += (comb * (1 + 0.2 * noise(q, 90, 148))[:, None] - c) * edge[:, None]
    s.colour[m] = c


def paint_shoes(s, target):
    p, k = s.p, s.kind
    side = np.where(p[:, 2] > 0, 1, -1)
    m = np.isin(k, ("shoe", "sole"))
    q, sign = p[m], side[m]
    c = fabric(q, q[:, 0] + q[:, 1], q[:, 2], 151) * [1.04, 1.04, 1.03]
    d = q - np.column_stack([np.full(len(q), -0.006), np.zeros(len(q)), sign * 0.3])
    along = d[:, 0] * 0.985 + d[:, 2] * sign * 0.17
    across = -d[:, 0] * 0.17 + d[:, 2] * sign * 0.985
    h = q[:, 1]
    leather = k[m] == "shoe"
    # Tongue and strap over the instep, toe cap, back seam.
    strap = 0.112 + 0.9 * (0.05 - along) * (along > -0.06)
    mix(c, [0.33, 0.24, 0.24], leather * line(along - 0.032 + 0.55 * abs(across) + (h - 0.13) * 0.4, 0.0055) * (h > 0.055) * 0.85)
    c *= (1 + 0.10 * leather * smooth(0.032, 0.0, along + 0.55 * abs(across) + (h - 0.13) * 0.4) * (along > -0.06))[:, None]
    stitches(c, np.where(leather & (h > 0.055), along - 0.018 + 0.55 * abs(across) + (h - 0.13) * 0.4, 1), across)
    mix(c, [0.33, 0.24, 0.24], leather * line(h - 0.166 - 0.02 * smooth(0, 0.03, along), 0.0045) * 0.65)
    stitches(c, np.where(leather, h - 0.184, 1), along + across)
    stitches(c, np.where(leather & (h < 0.166), along + 0.083 + 0.3 * (0.12 - h), 1), h)
    stitches(c, np.where(leather & (along < -0.10), across, 1), h)
    mix(c, [0.48, 0.34, 0.27], leather * smooth(0.085, 0.036, h + 0.05 * rough(q, 22, 152)) * 0.65)
    inside = leather & (s.grid[m, 1] > 0.84)
    mix(c, [0.30, 0.13, 0.11], inside * 0.8)
    # Sole.
    sole = np.array([0.50, 0.37, 0.29]) * (1 + 0.35 * rough(q, 24, 153))[:, None]
    mix(sole, [0.24, 0.16, 0.13], smooth(0.014, 0.002, h) * 0.7 + line(h - 0.029, 0.003) * 0.7)
    c = np.where((~leather)[:, None], sole, c)
    mix(c, [0.24, 0.16, 0.14], leather * smooth(0.043, 0.037, h) * 0.8)
    right = sign > 0
    # Seen from the front the picture's x runs to her left.
    width = -d[:, 2]
    toe = leather & (along > 0.0)
    slope = h + 0.0 * along
    stamp(c, target, "drops", np.where(toe & right, width, 9), slope, (0.0, 0.086), 0.075)
    stamp(c, target, "drip", np.where(toe & ~right, width, 9), slope, (0.02, 0.09), 0.080)
    for one, at, high, name, flip in ((True, (0.02, 0.10), 0.07, "claw", False), (False, (0.03, 0.09), 0.07, "splash", True), (True, (-0.09, 0.11), 0.06, "smear", False), (False, (-0.08, 0.12), 0.07, "arm", False)):
        outer = leather & (across > 0.03) & (right == one)
        stamp(c, target, name, np.where(outer, along, 9), h, at, high, 0, flip, 0.8)
    for one, name in ((True, "arm"), (False, "claw")):
        stamp(c, target, name, np.where(leather & (along < -0.09) & (right == one), across, 9), h, (0.01, 0.12), 0.07, 0, one, 0.85)
    s.colour[m] = c


def buttons(s):
    """Red buttons down the front, a pale one on the belt."""
    m = np.isin(s.kind, ("dress", "skirt")) & (s.p[:, 0] > 0.02)
    q, c = s.p[m], s.colour[m]
    for h, z, r, tint in [(0.815, 0.0, 0.0088, 1), (0.767, 0.0, 0.0088, 1), (0.7, 0.0, 0.0098, 0), *((0.652 - 0.048 * i, 0.0, 0.0088, 1) for i in range(5))]:
        d = np.hypot(q[:, 2] - z, (q[:, 1] - h) * (1 if h > 0.67 else 1.05))
        body = [0.62, 0.17, 0.15] if tint else [0.80, 0.78, 0.80]
        mix(c, [0.28, 0.17, 0.17], smooth(r * 1.5, r * 1.05, d) * 0.7)
        mix(c, body, smooth(r * 1.05, r * 0.92, d))
        mix(c, np.multiply(body, 0.5), line(d - r * 0.68, r * 0.22) * 0.8)
        mix(c, np.minimum(np.multiply(body, 1.45), 1), smooth(r * 0.45, r * 0.2, np.hypot(q[:, 2] + r * 0.4, q[:, 1] - h - r * 0.45)) * 0.7)
        mix(c, np.multiply(body, 0.35), smooth(r * 0.2, r * 0.1, np.minimum(np.hypot(q[:, 2] - r * 0.22, q[:, 1] - h), np.hypot(q[:, 2] + r * 0.22, q[:, 1] - h))))
    s.colour[m] = c


def take_over(s, source, target, lod):
    """Coarse surfaces sit off LOD0's: hand them its finished colour. The face is painted again on its own flat planes."""
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(source["k"], names)
        if not rows.any():
            continue
        if names[0] in ("dress", "hair"):
            pool &= ~np.isin(source["k"], ("lining", "hair"))
        _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.03]).query(np.c_[s.p[rows], s.n[rows] * 0.03], k=6 if lod == 1 else 16)
        s.colour[rows] = source["c"][pool][pick].mean(1)
    m = s.kind == "head"
    s.colour[m] = finish(paint_face(s.p[m], target, False), s.kind[m])
    m = (s.kind == "eye")
    s.colour[m] = [1.0, 0.08, 0.05]


def finish(c, kind):
    """The game's flat midday light eats contrast: keep a deep red, a green skin and a clear white."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    c = np.clip((grey + (c - grey) * 1.12 - 0.42) * 1.10 + 0.42, 0, 1)
    flesh = np.isin(kind, SKIN + ("head", "ear"))[:, None] & (c[:, :1] < c[:, 1:2] * 1.25)
    return np.where(flesh, c * [0.99, 1.02, 0.98], c).clip(0, 1)


def paint(state):
    """Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first."""
    lod = int(str(state["atlas"]).split(".lod")[-1][0])
    size = SIZE[lod]
    body = sculpt(lod)
    points, faces, uv, weights, names, _, _ = body
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
    s = Spot(body, uv, size)
    saved = CACHE / "inf.nurse.paint.npz"
    if lod == 0:
        paint_cloth(s, target)
        paint_skin(s, target)
        paint_head(s, target)
        paint_shoes(s, target)
        buttons(s)
        s.colour = finish(s.colour, s.kind)
        # The dark inside of a sleeve is no sleeve to a coarser body.
        kind = np.where((s.kind == "sleeve") & (s.grid[:, 1] > 0.68), "lining", s.kind)
        np.savez(saved, p=s.p[::2], n=s.n[::2], c=s.colour[::2], k=kind[::2])
    else:
        take_over(s, np.load(saved), target, lod)
    texture = np.zeros((size, size, 3))
    texture[s.used] = s.colour
    texture = texture[tuple(distance_transform_edt(~s.used, return_distances=False, return_indices=True))]
    if lod == 0:
        texture = np.clip(texture + 0.4 * (texture - gaussian_filter(texture, (1.6, 1.6, 0))), 0, 1)
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * size - 0.5, (1 - uv[:, :, 1].ravel()) * size - 0.5)
    roles = np.where(names == "eye", 2, -7)
    (CACHE / f"inf.nurse.finish.lod{lod}.json").write_text(json.dumps(dict(normals=shading(body).tolist(), roles=roles.tolist())))
    order = np.argsort(-weights, axis=1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    state.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=order, weights=top / top.sum(1, keepdims=True))
    return state
