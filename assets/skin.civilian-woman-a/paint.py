"""Unwrap and paint the woman of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-woman-a/paint.py

The target picture (paint/target.webp) is laid onto shirt, sleeve and skirt in the figure bench's idle pose
(paint/pose.npz: camera and bones). What it never shows folds on from the same cloth. Skin, hair, eyes and
shoes are drawn from their place on the body. Each map holds the calm and the frightened face side by side;
the tiers the game draws add the turned body below, with region labels in alpha (CivilianMaterial.ts).
"""

from pathlib import Path
import sys

import cv2
import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, map_coordinates, maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / "tools/assets"), str(ROOT / "tools/blender/figures")]
import sculpt as body
from resident_panels import infected
from authored import tile
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_W, from_head, skirt_at, smile, step, to_head, trunk_at, unit

CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [1536, 384, 192]
# One face panel of the drawn tiers: width, height.
MID, LOW = [(768, 540), (256, 128), (128, 64)], [(384, 192), (128, 64), (64, 32)]
QUALITY = {"mid": 43, "low": 78}
W, H = 869, 1810
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "neck", "arm", "finger", "leg")
HAIR = ("hair", "lock", "bun", "under")
# Height of the head, and where the face window of the living-face shader starts and how tall it is.
TALL, CHIN, BAND = 1.48, 0.0125, 0.135
FLESH = np.array([0.870, 0.630, 0.490])


@njit
def raster(tri, w, h):
    """Nearest face and its weights per pixel. tri: x, y, depth (larger is closer)."""
    face, depth, bary = np.full((h, w), -1, np.int32), np.full((h, w), -1e9), np.zeros((h, w, 3))
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]) - 1)), min(h, int(max(a[1], b[1], c[1])) + 2)):
            for x in range(max(0, int(min(a[0], b[0], c[0]) - 1)), min(w, int(max(a[0], b[0], c[0])) + 2)):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -1e-6:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], c)
    return unit(n)


def sample(image, x, y):
    return np.stack([map_coordinates(image[:, :, i], [y, x], order=1, mode="nearest") for i in range(3)], 1)


def noise(p, freq, seed):
    grid = np.random.default_rng(seed).random((32, 32, 32))
    return map_coordinates(grid, ((p * freq) % 32).T, order=1, mode="grid-wrap") - 0.5


def mix(c, tint, amount):
    c += (np.asarray(tint, float) - c) * np.clip(amount, 0, 1)[:, None]


def line(x, at, half):
    return np.exp(-(((x - at) / half) ** 4))


def stroke(x, y, points):
    """Coverage of a tapering brush line through (x, y, half width)."""
    out = np.zeros(len(x))
    p = body.spline(np.array(points, float), len(points) * 8)
    for a, b in zip(p, p[1:]):
        d = b[:2] - a[:2]
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / max(d @ d, 1e-12), 0, 1)
        away = np.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t)
        out = np.maximum(out, step(1.25, 0.75, away / (a[2] + (b[2] - a[2]) * t)))
    return out


# ---------------------------------------------------------------- the picture
_pose = {}


def picture(points, weights):
    """Rest points on the picture's pixels: posed place, and pixel with nearness."""
    if not _pose:
        d = np.load(HERE / "paint/pose.npz")
        _pose.update(bones=dict(zip(d["names"], d["bones"])), m=d["proj"] @ d["view"], eye=d["eye"])
        # The lap joint of the skirt rides on the hip.
        _pose["bones"]["backpackSocket"] = _pose["bones"]["hip"]
    v = np.c_[points, np.ones(len(points))]
    posed = np.zeros((len(v), 3))
    for name in {n for row in weights for n, _ in row}:
        k = np.array([dict(row).get(name, 0.0) for row in weights])
        posed += k[:, None] * (v @ _pose["bones"][name].T)[:, :3]
    c = np.c_[posed, np.ones(len(posed))] @ _pose["m"].T
    c = c[:, :3] / c[:, 3:]
    zoom = 1.6365 / 0.73
    return posed, np.column_stack([((c[:, 0] + 1) / 2 * 784 - 204) * zoom, ((1 - c[:, 1]) / 2 * 1049 - 126) * zoom, -c[:, 2]])


def spots(points, weights):
    return picture(np.atleast_2d(points), weights(np.atleast_2d(points)))[1][:, :2]


deg = lambda a: np.radians(np.array(float(a)))
trunk = lambda a, y: trunk_at(deg(a), np.array(float(y)))
cloth = lambda a, y: skirt_at(deg(a), np.array(float(y)))
# Spots on the cloth and where the picture shows them.
SHIRT = [
    (trunk(8, 1.050), (478, 600)), (trunk(60, 1.050), (395, 592)), (trunk(-45, 1.050), (506, 590)), (trunk(6, 0.97), (482, 660)), (trunk(6, 0.86), (490, 760)), (trunk(4, 0.77), (494, 850)), (trunk(-3, 0.700), (500, 935)),
    (trunk(38, 0.97), (398, 670)), (trunk(40, 0.86), (398, 770)), (trunk(44, 0.77), (374, 860)), (trunk(40, 0.700), (392, 945)), (trunk(76, 0.77), (300, 880)), (trunk(82, 0.715), (270, 935)),
    (trunk(-34, 0.97), (560, 650)), (trunk(-34, 0.86), (580, 760)), (trunk(-36, 0.77), (612, 850)), (trunk(-34, 0.700), (640, 950)), (trunk(-50, 0.73), (652, 910)), (trunk(-20, 0.690), (585, 938)),
]
SKIRT = [
    (cloth(60, 0.310), (330, 1352)), (cloth(30, 0.310), (430, 1356)), (cloth(5, 0.310), (520, 1345)), (cloth(-20, 0.310), (600, 1338)), (cloth(-44, 0.310), (672, 1324)), (cloth(96, 0.310), (250, 1335)),
    (cloth(60, 0.50), (322, 1150)), (cloth(30, 0.50), (420, 1150)), (cloth(5, 0.50), (512, 1150)), (cloth(-20, 0.50), (585, 1145)), (cloth(-42, 0.50), (645, 1130)), (cloth(100, 0.50), (258, 1130)),
    (cloth(60, 0.66), (320, 980)), (cloth(30, 0.66), (400, 980)), (cloth(5, 0.66), (480, 975)), (cloth(-20, 0.66), (550, 975)),
]


def bend(target, s, own, goal, smoothing=3.0):
    shift = RBFInterpolator(np.array(own), np.array(goal, float) - own, kernel="thin_plate_spline", smoothing=smoothing)
    q = s + shift(s)
    return sample(target, q[:, 0] - 0.5, q[:, 1] - 0.5), q


# ---------------------------------------------------------------- unwrap
GAIN = {"face": 2.9, "neck": 0.6, "hair": 1.0, "lock": 1.7, "bun": 0.9, "under": 0.2, "grip": 1.0, "shirt": 1.35, "collar": 1.0, "plug": 0.6, "wound": 1.0, "skirt": 1.2, "lining": 0.35, "sleeve": 0.95, "cuff": 0.4, "arm": 0.8, "finger": 1.0, "leg": 0.65, "sole": 1.0, "upper": 1.35, "tongue": 1.1, "lace": 0.9}


def unwrap(b, size):
    own = np.flatnonzero(b.twin < 0)
    gain = np.array([GAIN[p] for p in b.part])
    move = {k: i * 9.0 for i, k in enumerate(np.unique(b.part))}
    flat = b.v * gain[:, None]
    flat[:, 0] += [move[k] for k in b.part]
    if b.lod == 0:
        # The face unrolls into one chart.
        rows = np.flatnonzero(b.part == "face")
        q = b.local[rows]
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.15, q[:, 0], np.sign(q[:, 0]) * (1.15 + (np.abs(q[:, 0]) - 1.15) * 0.15)) * 0.150 * GAIN["face"], np.where(q[:, 1] < 0.185, q[:, 1], 0.185 + (q[:, 1] - 0.185) * 0.25) * GAIN["face"], 0 * q[:, 0]])
        # Each shared strand unrolls into one strip.
        rows = np.flatnonzero(b.part == "lock")
        q = b.local[rows]
        flat[rows] = np.column_stack([move["lock"] + (q[:, 0] % 10) * 0.060 + np.floor(q[:, 0] / 10) * 0.12, q[:, 1] * 0.26, 0 * q[:, 0]]) * GAIN["lock"]
    atlas = xatlas.Atlas()
    used, index = np.unique(b.f[own], return_inverse=True)
    atlas.add_mesh(flat[used].astype(np.float32), index.reshape(-1, 3).astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 8 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 6 if size > 1000 else 3, size < 1000
    atlas.generate(charts, pack)
    _, faces, uv = atlas[0]
    out = np.zeros((len(b.f), 3, 2))
    out[own] = uv[faces]
    # The left side borrows the right side's paint, corner by corner.
    for i in np.flatnonzero(b.twin >= 0):
        j = b.twin[i]
        out[i] = out[j] if b.flip[i] == b.flip[j] else out[j][::-1]
    return out


def texels(b, uv, size):
    own = np.flatnonzero(b.twin < 0)
    flat = np.concatenate([uv[own] * size, np.zeros((len(own), 3, 1))], 2)
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    return used, own[face[used]], bary[used]


def sky(v, f, where, facing, views=48, size=520):
    """Share of the sky each texel sees."""
    k = np.arange(views) + 0.5
    up, turn = 1 - 1.5 * k / views, np.pi * (1 + 5**0.5) * k
    seen, total = np.zeros(len(where)), np.zeros(len(where))
    mid, scale = v.mean(0), size * 0.9 / np.ptp(v, axis=0).max()
    for h, a in zip(up, turn):
        d = np.array([np.cos(a) * np.sqrt(1 - h * h), h, np.sin(a) * np.sqrt(1 - h * h)])
        r = unit(np.cross([0, 1, 0], d))
        frame = np.stack([r, np.cross(d, r), d])
        place = lambda p: (p - mid) @ frame.T * scale + [size / 2, size / 2, 0]
        _, depth, _ = raster(place(v)[f], size, size)
        at = place(where + facing * 0.004)
        weight = np.clip(facing @ d, 0, 1)
        seen += weight * (map_coordinates(depth, [at[:, 1] - 0.5, at[:, 0] - 0.5], order=0) - at[:, 2] < 2.0)
        total += weight
    return seen / np.maximum(total, 1e-6)


# ---------------------------------------------------------------- brushes
def flesh(p, warm=0.0):
    c = np.tile(FLESH, (len(p), 1)) * (1 + 0.05 * noise(p, 22, 1) + 0.04 * noise(p, 70, 2))[:, None]
    mix(c, [0.80, 0.42, 0.30], np.broadcast_to(warm, len(p)))
    return c


def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.10, 1.22][lod]
    c = flesh(h)
    mix(c, [0.86, 0.44, 0.33], front * 0.72 * np.exp(-(((a - 0.076) / 0.034) ** 2) - ((v - 0.076) / 0.024) ** 2))
    mix(c, [0.70, 0.43, 0.29], 0.35 * step(0.020, -0.004, v))
    mix(c, [0.88, 0.46, 0.33], front * 0.6 * np.exp(-((a / 0.018) ** 4) - ((v - 0.090) / 0.014) ** 4))
    mix(c, [0.98, 0.78, 0.62], front * 0.6 * np.exp(-(((w - 0.004) / 0.006) ** 2) - ((v - 0.097) / 0.0045) ** 2))
    mix(c, [0.58, 0.28, 0.19], front * 0.55 * np.exp(-(((a - 0.007) / 0.0035) ** 2) - ((v - 0.0815) / 0.002) ** 2))
    if lod == 0:
        rng = np.random.default_rng(5)
        spot = np.zeros(len(h))
        for _ in range(130):
            fw, fv = rng.normal(0, 0.058), rng.normal(0.082, 0.012)
            if 0.017 < abs(fw) < 0.105:
                r = rng.uniform(0.0008, 0.0014)
                spot = np.maximum(spot, step(r * 1.7, r * 0.6, np.hypot(w - fw, v - fv)) * rng.uniform(0.35, 0.65))
        mix(c, [0.62, 0.29, 0.18], spot * front)
        # Smudges of soot under her right eye.
        for fw, fv, rw, rv in ((0.083, 0.076, 0.0055, 0.0036), (0.070, 0.0675, 0.0036, 0.0036), (-0.088, 0.075, 0.0035, 0.003)):
            mix(c, [0.37, 0.36, 0.32], front * 0.85 * step(1.25, 0.8, np.hypot((w - fw) / rw, (v - fv) / rv)))
    for side in (-1, 1):
        x = (w * side - EYE_W)  # away from the nose
        y = v - EYE_V
        tall = 1.05 if fear else 1.0
        rw, rv = EYE_RW * big, EYE_RV * big * tall
        # An egg with its outer corner raised.
        e = np.hypot(x / rw, (y - x * 0.05) / (rv * np.where(y > 0, 1.0, 0.95)))
        mix(c, [0.62, 0.34, 0.24], front * 0.45 * step(1.34, 1.05, e))
        mix(c, [0.10, 0.055, 0.05], front * step(1.13, 1.07, e))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.93, 0.91, 0.88], white)
        mix(c, [0.62, 0.60, 0.62], white * 0.85 * step(0.25, 0.95, y / rv + 0.25 * (x / rw) ** 2))
        # Eyes look a little to her left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0065 - side * (EYE_W - 0.004), y + 0.001
        r = np.hypot(ix, iy * 0.94) / ((0.0150 if fear else 0.0218) * big)
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.10, 0.11, 0.13], iris)
        inner = np.tile([0.30, 0.35, 0.39], (len(h), 1)) * (1 + 0.28 * np.sin(ray * 23) + 0.16 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.93, 0.80, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.66, 0.50, 0.24], k * step(0.15, 0.75, -iy / (0.0205 * big)) * step(0.35, 0.6, r) * (0.65 + 0.35 * np.sin(ray * 23)))
        mix(c, [0.10, 0.10, 0.12], k * 0.55 * step(0.2, 0.9, iy / (0.0205 * big)))
        mix(c, [0.025, 0.025, 0.03], iris * step(0.50, 0.42, r))
        glint = np.hypot((ix + 0.0070) / 0.0046, (iy - 0.0088) / 0.0058) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.80, 0.80, 0.80], front * 0.8 * step(1.3, 0.7, np.hypot(ix - 0.0075, iy + 0.0085) / (0.0022 * big)))
        # Upper lid with lashes, the stitched lower rim.
        lid = stroke(x, y, [(-rw * 1.02, -0.004, 0.0010), (-rw * 0.72, rv * 0.72, 0.0026), (0, rv * 1.03, 0.0034), (rw * 0.72, rv * 0.78, 0.0040), (rw * 1.14, rv * 0.18, 0.0018)])
        mix(c, [0.075, 0.045, 0.045], front * lid)
        if lod == 0:
            for q, long in ((0.15, 0.007), (0.42, 0.009), (0.68, 0.0105), (0.90, 0.011), (1.08, 0.009), (-0.25, 0.005)):
                sx, sy = np.sin(q), np.cos(q)
                mix(c, [0.075, 0.045, 0.045], front * stroke(x, y, [(rw * 1.0 * sx, rv * 1.02 * sy, 0.0017), (rw * 1.0 * sx + long * (sx + 0.35), rv * 1.02 * sy + long * sy * 0.9, 0.0004)]))
            low = np.arctan2(-y / rv, x / rw)
            mix(c, [0.12, 0.07, 0.06], front * line(e, 1.10, 0.045) * (y < -0.006) * (np.sin(low * 34) > -0.2))
        up = 0.010 if fear else 0.0
        tilt = 0.012 if fear else 0.0
        brow = stroke(x, y, [(-0.034, 0.049 + up + tilt, 0.0074), (-0.018, 0.0535 + up + tilt * 0.5, 0.0092), (0.006, 0.0555 + up, 0.0084), (0.028, 0.048 + up, 0.0032)])
        mix(c, [0.13, 0.085, 0.075], front * brow * (0.92 + 0.16 * np.sin(x * 2600 + y * 900)))
    if fear:
        m = np.hypot(w / 0.0215, (v - 0.049) / 0.0180)
        mix(c, [0.80, 0.42, 0.34], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.20, 0.045, 0.05], front * step(1.05, 0.95, m))
        mix(c, [0.68, 0.26, 0.25], front * step(1.0, 0.9, m) * step(0.041, 0.036, v))
        mix(c, [0.93, 0.89, 0.82], front * step(1.0, 0.9, m) * step(0.0585, 0.0600, v) * (a < 0.016))
    else:
        y = v - smile(w)
        inside = step(MOUTH_W * 0.86, MOUTH_W * 0.60, a)
        mix(c, [0.80, 0.37, 0.30], front * inside * line(y, -0.0055, 0.0048) * 0.42)
        mix(c, [0.76, 0.36, 0.28], front * inside * line(y, 0.0035, 0.0032) * 0.25)
        mix(c, [0.95, 0.70, 0.58], front * 0.25 * np.exp(-((w / 0.011) ** 2) - ((y + 0.0062) / 0.002) ** 2))
        mix(c, [0.36, 0.12, 0.09], front * step(MOUTH_W * 1.06, MOUTH_W * 0.94, a) * line(y, 0.0, [0.0014, 0.0030, 0.0050][lod]))
        mix(c, [0.60, 0.29, 0.20], front * 0.6 * np.exp(-(((a - MOUTH_W * 1.07) / 0.0026) ** 2) - ((v - 0.0605) / 0.0045) ** 2))
    return c


def strands(target):
    """Combed patches of the picture's hair, turned so the strands run along x: its light goes, its hairs stay."""
    out = []
    for (cx, cy), way, (long, wide) in (((502, 287), (110, -50), (104, 44)), ((425, 262), (110, -36), (120, 36)), ((418, 188), (85, 44), (86, 34))):
        a = np.array(way, float) / np.hypot(*way)
        b = np.array([-a[1], a[0]])
        m = np.array([[a[0], b[0], cx - a[0] * long / 2 - b[0] * wide / 2], [a[1], b[1], cy - a[1] * long / 2 - b[1] * wide / 2]])
        patch = cv2.warpAffine(target, m, (long, wide), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)
        grey = (patch @ LUMA).astype(np.float32)
        patch = patch / (cv2.GaussianBlur(grey, (0, 0), 9) / grey.mean())[:, :, None]
        out.append(np.clip(patch, 0, 1))
    return out


def comb(patches, along, across, pick):
    """Strands by metres along and across them, with single hairs drawn between."""
    out = np.zeros((len(along), 3))
    for i, patch in enumerate(patches):
        rows = pick % len(patches) == i
        h, w = patch.shape[:2]
        out[rows] = tile(patch, (2, 2, w - 3, h - 3), along[rows] * 480, across[rows] * 640)
    return out * 0.45 + 0.55 * np.array([0.640, 0.410, 0.205])


def hairs(along, across, seed):
    """Single hairs: long streaks of three widths, about -1 to 1."""
    q = np.column_stack([across, along, 0 * across + seed * 0.37])
    return 1.1 * noise(q * [170, 3, 1], 1, 201) + 0.9 * noise(q * [420, 5, 1], 1, 202) + 0.8 * noise(q * [80, 2, 1], 1, 203)


def hair_paint(target, h, local, kind, normal):
    """Honey curls: the picture's own strands along each roll, warm light on its back, shadow where it turns under."""
    c = np.zeros((len(h), 3))
    patches = strands(target)
    deep, gold = np.array([0.330, 0.155, 0.060]), np.array([1.0, 0.76, 0.42])
    rows = np.flatnonzero(kind == "lock")
    around, t, seed = local[rows, 0] % 10, local[rows, 1], np.floor(local[rows, 0] / 10).astype(int)
    behind = around > 1
    around = np.where(behind, (around - 1) / 0.4, around)
    width = around * 0.066 + 0.004 * np.sin(t * 6 + seed) + seed * 0.021
    q = comb(patches, t * 0.24 + seed * 0.05, width, seed)
    thin = hairs(t * 0.24, width, seed)
    rim = np.abs(around - 0.5) * 2
    # A roll parts softly into two or three strands.
    part = np.abs(np.sin(np.pi * (around * 3.4 + 0.22 * np.sin(t * 5 + seed * 1.7) + seed * 0.37)))
    glow = 0.55 * np.exp(-(((t - 0.30 - 0.04 * thin) / 0.17) ** 2)) + 0.45 * np.exp(-(((t - 0.74 - 0.04 * thin) / 0.13) ** 2))
    q *= (0.98 + 0.52 * thin + 0.16 * np.exp(-((rim / 0.60) ** 2)))[:, None]
    mix(q, deep, 0.20 * step(0.62, 1.0, rim) + 0.32 * step(0.36, 0.05, part) + 0.30 * step(0.14, 0.0, t) + 0.16 * behind + 0.25 * step(-0.2, -0.8, thin))
    mix(q, gold, 0.75 * glow * step(-0.25, 0.7, thin) * step(1.0, 0.5, rim))
    c[rows] = q
    rows = np.flatnonzero(kind == "hair")
    turn, k = local[rows].T
    flow = turn + 0.55 * k
    q = comb(patches, k * 0.26, flow * 0.150, (turn > np.pi).astype(int))
    thin = hairs(k * 0.26, flow * 0.150, 3)
    roll = np.sin(turn * 7 + 3.4 * k)
    q *= (0.84 + 0.10 * roll + 0.32 * thin)[:, None]
    mix(q, deep, 0.30 * step(-0.35, -1.0, roll) + 0.25 * step(0.10, -0.04, k))
    c[rows] = q
    rows = np.flatnonzero(kind == "bun")
    turn = np.arctan2(h[rows, 2], h[rows, 0])
    c[rows] = comb(patches, turn * 0.10 + h[rows, 1] * 0.7, h[rows, 1] * 0.8 - turn * 0.02, 0 * rows) * (0.82 + 0.32 * hairs(turn * 0.1, h[rows, 1] * 0.8 - turn * 0.02, 5))[:, None]
    hairy = np.isin(kind, ("hair", "bun", "lock"))
    # The strands of the picture were lit by its sunset: draw all towards one honey tone.
    grey = c[hairy] @ LUMA
    c[hairy] += (grey[:, None] * [1.38, 0.95, 0.52] - c[hairy]) * 0.6
    c[hairy] *= (0.86 + 0.24 * step(-0.5, 0.8, normal[hairy, 1]))[:, None]
    # The game keeps only the lightness and lays her hair tone over it: draw the strands stronger.
    grey = (c @ LUMA)[:, None]
    c *= np.clip(grey / 0.42, 0.05, 3) ** 0.85
    c[kind == "under"] = [0.42, 0.23, 0.11]
    return c


def stitches(c, away, along, tint=(0.80, 0.68, 0.48), half=0.0011, pitch=0.0085):
    c *= (1 - 0.30 * np.exp(-((away / (half * 2.8)) ** 2)))[:, None]
    mix(c, tint, step(half * 1.3, half * 0.7, np.abs(away)) * ((along % pitch) < pitch * 0.68) * 0.9)


def shoe_paint(p, local, kind, normal):
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.004
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    cream = np.array([0.800, 0.715, 0.600])
    c = np.tile(cream, (len(p), 1)) * (1 + 0.16 * noise(p, 26, 31) + 0.12 * noise(p, 80, 32))[:, None]
    canvas = np.array([0.66, 0.245, 0.225]) * (1 + 0.30 * noise(p, 24, 33) + 0.16 * noise(p, 90, 34) + 0.10 * np.sin((a + y) * 2600) * np.sin((a - y) * 2600))[:, None]
    up = kind == "upper"
    # Toe cap behind a curved seam, padded collar, everything between is red canvas.
    cap = a - (0.138 + 0.9 * w**2 * 10) + 0.25 * (y - 0.07)
    collar = y - (0.119 + 0.08 * np.clip(0.02 - a, 0, 1) * 0.6)
    red = up & (cap < 0) & (collar < 0)
    c[red] = canvas[red]
    rows = np.flatnonzero(up)
    q = c[rows]
    q *= (1 - 0.45 * np.exp(-((cap[rows] / 0.0022) ** 2)) - 0.45 * np.exp(-((collar[rows] / 0.0022) ** 2)))[:, None]
    stitches(q, np.where(cap[rows] < 0, cap[rows] + 0.0055, 1), w[rows])
    stay = np.abs(w[rows]) - (0.036 + 0.05 * np.clip(a[rows] - 0.07, 0, 1))
    zone = (cap[rows] < -0.004) & (a[rows] > 0.052)
    stitches(q, np.where(zone, stay, 1), a[rows])
    mix(q, [0.50, 0.10, 0.10], zone * step(-0.010, -0.018, stay) * 0.45)
    # A worn cream crescent on the flank and the heel tab.
    moon = np.hypot((a[rows] - 0.030) / 0.030, (y[rows] - 0.083) / 0.030)
    hole = np.hypot((a[rows] - 0.043) / 0.030, (y[rows] - 0.090) / 0.030)
    mix(q, cream * 0.95, step(1.05, 0.95, moon) * step(0.95, 1.05, hole) * (np.abs(w[rows]) > 0.03) * 0.45)
    mix(q, [0.52, 0.11, 0.11], line(a[rows], -0.050, 0.0015) * (collar[rows] < 0) * 0.8)
    mix(q, [0.47, 0.36, 0.26], step(0.18, 0.42, noise(p[rows], 34, 35) + 0.5 * noise(p[rows], 90, 36)) * (cap[rows] > 0) * 0.55)
    c[rows] = q
    sole = kind == "sole"
    rows = np.flatnonzero(sole)
    q = c[rows]
    mix(q, [0.50, 0.38, 0.27], np.exp(-(((y[rows] - 0.034) / 0.0014) ** 2)) * 0.75)
    mix(q, [0.46, 0.34, 0.24], step(0.012, 0.002, y[rows]) * 0.7 + 0.5 * step(0.15, 0.45, noise(p[rows], 30, 37) + 0.5 * noise(p[rows], 80, 38)))
    c[rows] = q
    t = kind == "tongue"
    c[t] = canvas[t] * 0.96
    lace = kind == "lace"
    c[lace] = np.array([0.82, 0.755, 0.66]) * (1 + 0.22 * noise(p[lace], 120, 39))[:, None]
    return c


def knit(p, u, v, seed=0):
    """Worn cream jersey: fine ribs, pilling and wear."""
    c = np.array([0.645, 0.578, 0.492]) * (1 + 0.10 * noise(p, 7, 43 + seed) + 0.16 * noise(p, 40, 44 + seed) + 0.26 * noise(p, 130, 45 + seed))[:, None]
    return c * (1 + 0.075 * np.sin(u * 2 * np.pi / 0.0105))[:, None]


def twill(along, y):
    """Herringbone: columns of slanted lines, mirrored from one to the next."""
    column = (along / 0.022) % 2
    return np.sin((y + np.abs(column - 1) * 0.022) * 2 * np.pi / 0.0125)


def tweed(turn, y):
    """Skirt cloth folded on from the range the picture shows best."""
    lo, wide = np.radians(-30.0), np.radians(80.0)
    return skirt_at(lo + np.abs((turn - lo + wide) % (2 * wide) - wide), y)


def dress_paint(target, where, normal, kind, local):
    """Shirt, sleeves and skirt from the picture and from their own cloth."""
    out = np.zeros((len(where), 3))
    eye = _pose["eye"]
    r, g, bl = target.transpose(2, 0, 1)
    wall = ((bl > r * 1.10) & (g > r)).astype(np.uint8)
    wall = cv2.dilate(cv2.morphologyEx(wall, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), np.ones((9, 9), np.uint8)).astype(float)
    gilt = ((r > 0.78) & (r - bl > 0.32)).astype(np.uint8)
    gilt = cv2.dilate(gilt, np.ones((9, 9), np.uint8)).astype(float)
    other = np.zeros((H, W), np.uint8)
    # Her hands and sleeves in front of the cloth.
    cv2.fillPoly(other, [np.array([(130, 880), (240, 880), (296, 975), (280, 1000), (262, 1000), (225, 1060), (130, 1060)])], 1)
    hand = other.astype(float)
    sleeves = np.zeros((H, W), np.uint8)
    cv2.fillPoly(sleeves, [np.array([(120, 760), (250, 630), (330, 640), (356, 720), (352, 790), (318, 840), (300, 868), (200, 870)]), np.array([(598, 600), (680, 660), (625, 830), (598, 800), (585, 700)])], 1)
    sleeves = sleeves.astype(float)
    look = lambda m, q: map_coordinates(m, [q[:, 1] - 0.5, q[:, 0] - 0.5], order=1, mode="nearest")

    def project(rows, weights, marks, points=None):
        p = where[rows] if points is None else points
        own = np.array([spots(m, weights)[0] for m, _ in marks])
        s = picture(p, weights(p))[1][:, :2]
        return bend(target, s, own, [m for _, m in marks])

    # ---- shirt
    rows = np.flatnonzero(kind == "shirt")
    p, n = where[rows], normal[rows]
    colour, q = project(rows, body.trunk_weights, SHIRT)
    toward = unit(eye - p)
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.02)
    c = knit(p, turn * 0.19, p[:, 1])
    # Only the cat and her patches come from the picture; the folds belong to the cloth itself.
    printed = np.zeros((H, W), np.uint8)
    cv2.fillPoly(printed, [np.array([(418, 632), (440, 660), (510, 655), (532, 622), (548, 690), (585, 720), (600, 850), (604, 925), (540, 930), (410, 922), (440, 850), (446, 740)])], 1)
    seen = step(0.36, 0.56, (n * toward).sum(1)) * look(cv2.GaussianBlur(printed.astype(np.float32), (0, 0), 2), q) * (look(wall, q) < 0.2)
    ink = step(0.575, 0.495, colour @ LUMA) * seen * step(0.748, 0.766, p[:, 1] - body.droop(turn) + 0.02 * noise(p, 40, 58))
    mix(c, np.array([0.350, 0.335, 0.325]), ink * 0.92)
    c *= (1 + 0.10 * noise(p, 130, 48) * ink)[:, None]
    # Shade of the folds sculpted in the hem.
    rise = body.shirt_fold(turn, p[:, 1])
    c *= (1 + 10 * np.minimum(rise, 0) + 7 * np.maximum(rise, 0))[:, None]
    roll, deep = body.swag(turn, p[:, 1])
    c *= (1 - 0.42 * deep * np.exp(-((roll / 0.13) ** 2)) - 0.20 * deep * step(0.55, 0.0, roll) + 0.09 * deep * step(0.55, 0.95, roll))[:, None]
    stitches(c, p[:, 1] - 0.666 - body.droop(turn), turn * 0.2, tint=(0.76, 0.65, 0.47), half=0.0014, pitch=0.012)
    drop = p[:, 1] - body.droop(turn)
    c *= (1 - 0.34 * step(0.650, 0.636, drop) + 0.08 * step(0.652, 0.678, drop) * step(0.735, 0.700, drop))[:, None]
    # Armhole seam.
    armhole = np.abs(p[:, 2]) - 0.128 - 0.10 * (1.03 - p[:, 1])
    c *= (1 - 0.34 * np.where((p[:, 1] > 0.885) & (np.abs(n[:, 2]) < 0.93), np.exp(-((armhole / 0.0022) ** 2)), 0))[:, None]
    out[rows] = c
    rows = np.flatnonzero(kind == "collar")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0])
    c = np.array([0.625, 0.550, 0.455]) * (1 + 0.13 * np.sign(np.sin(turn * 60)) * step(0.1, 0.25, local[rows, 1]) + 0.10 * noise(p, 14, 46))[:, None]
    stitches(c, (local[rows, 1] - 0.10) * 0.03, turn * 0.09)
    mix(c, [0.30, 0.22, 0.17], step(0.75, 1.0, local[rows, 1]) * 0.7)
    out[rows] = c
    # ---- sleeve
    rows = np.flatnonzero(kind == "sleeve")
    p = where[rows]
    along, round_ = local[rows, 1], local[rows, 0]
    c = knit(p, round_ * 0.55, along * 0.26, 5)
    stitches(c, (along - 0.750) * 0.26, round_ * 0.55)
    stitches(c, (along - 0.13) * 0.26, round_ * 0.4)
    drape = np.sin(round_ * 2 * np.pi * 2 + along * 9 + 2 * noise(p, 9, 47))
    c *= (1 + 0.13 * drape * step(0.15, 0.4, along))[:, None]
    out[rows] = c
    rows = np.flatnonzero(kind == "cuff")
    out[rows] = np.array([0.400, 0.345, 0.285]) * (1.15 - 0.45 * step(0.1, 0.9, local[rows, 1]))[:, None]
    # ---- skirt
    rows = np.flatnonzero(kind == "skirt")
    p, n = where[rows], normal[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.024)
    front, q = project(rows, body.skirt_weights, SKIRT)
    lit = lambda pp, nn, qq: step(0.25, 0.5, (nn * unit(eye - pp)).sum(1)) * (look(wall, qq) < 0.2) * (look(hand, qq) < 0.2) * (look(gilt, qq) < 0.2) * step(0.690, 0.672, pp[:, 1]) * (qq[:, 1] < 1346) * (qq[:, 1] > 958)
    a = lit(p, n, q)
    y = np.clip(p[:, 1], 0.318, 0.655)
    folded, q2 = project(rows, body.skirt_weights, SKIRT, tweed(turn, y))
    arc = turn * 0.20
    weave = twill(arc, p[:, 1])
    c = np.array([0.335, 0.306, 0.272]) * (1 + 0.24 * weave + 0.22 * noise(p, 60, 51) + 0.16 * noise(p, 14, 55))[:, None]
    ok = (look(wall, q2) < 0.2) * (look(hand, q2) < 0.2) * (look(gilt, q2) < 0.2) * (q2[:, 1] > 958)
    # Bleached patches and the red gores, cut out of the picture with a clean edge.
    shape = folded * (1 - a[:, None]) + front * a[:, None]
    there = np.maximum(ok, a)
    grey = shape @ LUMA
    ruddy = shape[:, 0] - shape[:, 1]
    patch = step(0.385, 0.455, grey + 0.05 * noise(p, 120, 56)) * (ruddy < 0.16) * there * step(0.318, 0.326, p[:, 1])
    mix(c, np.array([0.600, 0.520, 0.440]), patch * 0.95)
    c *= (1 + 0.08 * weave * patch)[:, None]
    gore = step(0.16, 0.22, ruddy) * there * step(0.46, 0.44, p[:, 1]) * step(0.02, -0.10, turn - np.radians(40))
    c += (np.array([0.520, 0.150, 0.140]) * (1 + 0.12 * weave)[:, None] - c) * gore[:, None]
    # The red gusset at her right.
    edge = np.radians(54) + (p[:, 1] - 0.306) * 1.75
    red = step(-0.012, 0.012, turn - edge) * step(0.012, -0.012, turn - np.radians(136) + (p[:, 1] - 0.306) * 1.1)
    mix(c, [0, 0, 0], 0.18 * np.exp(-(((turn - edge) / 0.018) ** 2)))
    canvas = np.array([0.470, 0.152, 0.150]) * (1 + 0.30 * noise(p, 26, 53) + 0.25 * noise(p, 80, 54) + 0.18 * weave)[:, None]
    c += (canvas - c) * red[:, None]
    c *= (1 + 0.30 * np.sin(turn * 8 + 0.5 + 0.5 * np.sin(turn * 3)) * step(0.70, 0.40, p[:, 1]))[:, None]
    # Gathered into the waistband.
    c *= (1 + 0.24 * np.sin(turn * 27 + 2 * np.sin(turn * 5)) * step(0.52, 0.66, p[:, 1]))[:, None]
    hem = p[:, 1] - 0.306
    stitches(c, hem - 0.016, turn * 0.2, tint=(0.78, 0.63, 0.40), half=0.0018, pitch=0.014)
    # A frayed edge.
    fray = step(0.3, 0.0, hem / 0.011 + 1.1 * np.sin(turn * 140 + 3 * np.sin(turn * 17)) + 1.4 * noise(p, 60, 52))
    mix(c, [0.62, 0.52, 0.40], fray * 0.8)
    out[rows] = c
    # Its own weave from behind, in her shadow.
    rows = np.flatnonzero(kind == "lining")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.024)
    out[rows] = np.array([0.310, 0.276, 0.246]) * ((1 + 0.22 * twill(turn * 0.2, p[:, 1])) * (0.55 + 0.45 * step(0.62, 0.32, p[:, 1])))[:, None]
    return out


# What the bench's midday light shows for each paint value.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.03, 0.07, 0.14, 0.22, 0.34, 0.43, 0.54, 0.65, 0.81, 1.0]


def near_tier(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    picture(np.zeros((1, 3)), [[("hip", 1.0)]])
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(normals(b.v, b.f))), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    # Angles wrap once round a sleeve: finish the seam face on its own side.
    tri = b.local[b.f[face]][:, :, 0]
    lift = tri + (tri < tri.max(1, keepdims=True) - 0.5)
    sl = np.isin(kind, ("sleeve", "collar"))
    seam = sl & (np.ptp(tri, axis=1) > 0.5)
    local[seam, 0] = (lift[seam] * bary[seam]).sum(1)
    out = dress_paint(target, where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(target, h[hairy], local[hairy], kind[hairy], normal[hairy])
    shoe = np.isin(kind, ("sole", "upper", "tongue", "lace"))
    out[shoe] = shoe_paint(where[shoe], local[shoe], kind[shoe], normal[shoe])
    out[kind == "grip"] = [0.36, 0.13, 0.12]
    p = where[kind == "plug"]
    c = np.tile([0.50, 0.05, 0.055], (len(p), 1)) * (0.9 + 1.0 * noise(p, 38, 111))[:, None]
    far = np.hypot(p[:, 0], p[:, 2])
    mix(c, [0.80, 0.70, 0.55], step(0.022, 0.017, far))
    mix(c, [0.16, 0.012, 0.016], step(0.009, 0.006, far))
    mix(c, [0.22, 0.17, 0.14], step(0.043, 0.047, far))
    out[kind == "plug"] = c
    # Raw flesh round a bone.
    rows = np.flatnonzero(kind == "wound")
    p, r = where[rows], np.hypot(*local[rows].T)
    c = np.tile([0.50, 0.040, 0.045], (len(p), 1)) * (0.9 + 1.0 * noise(p, 38, 111) + 0.5 * noise(p, 110, 112))[:, None]
    mix(c, [0.80, 0.70, 0.55], step(0.34, 0.27, r))
    mix(c, [0.30, 0.030, 0.030], step(0.15, 0.10, r))
    mix(c, [0.24, 0.012, 0.016], step(0.86, 0.98, r) * 0.8)
    out[rows] = c
    # Bare skin.
    for part in ("neck", "arm", "finger", "leg"):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        warm = 0.0
        if part == "leg":
            warm = 0.32 * np.exp(-(((p[:, 1] - 0.325) / 0.035) ** 2)) * step(0, 0.03, p[:, 0]) + 0.12
        if part == "arm":
            elbow = np.linalg.norm(p - J["foreArmR"], axis=1)
            warm = 0.30 * np.exp(-((elbow / 0.045) ** 2)) + 0.18 * step(0.72, 0.64, p[:, 1])
        c = flesh(p, warm)
        if part == "arm":
            # The palm: cushions and the two lines across it.
            d = body.ARMS[1][2]
            thumb = unit(body.ARMS[1][3] - d * (d @ body.ARMS[1][3]))
            q = (p - J["handR"]) / 1.1
            t, a = q @ d, q @ thumb
            palm = (normal[rows] @ np.cross(d, thumb) < -0.2) * step(0.0, 0.01, t)
            mix(c, [0.84, 0.44, 0.33], palm * 0.45 * np.maximum(np.exp(-(((t - 0.024) / 0.018) ** 2) - ((a - 0.022) / 0.014) ** 2), np.exp(-(((t - 0.066) / 0.010) ** 2))))
            mix(c, [0.55, 0.28, 0.20], palm * 0.75 * np.maximum(line(np.hypot((t - 0.016) / 0.036, (a - 0.030) / 0.030), 1.0, 0.055) * (t > 0.012), line(t - 0.054 - 0.25 * a, 0, 0.0017) * (a < 0.020)))
        if part == "finger":
            t = local[rows, 1]
            d, thumb = body.ARMS[1][2], body.ARMS[1][3]
            back = np.cross(d, unit(thumb - d * (d @ thumb)))
            up = normal[rows] @ back
            mix(c, [0.82, 0.42, 0.31], 0.55 * step(0.55, 0.95, t) + 0.25 * np.exp(-(((t - 0.5) / 0.08) ** 2)))
            mix(c, [0.60, 0.33, 0.23], 0.5 * line(t, 0.50, 0.015) * (up > 0.1) + 0.4 * line(t, 0.27, 0.015) * (up > 0.1))
            nail = step(0.35, 0.6, up) * step(0.78, 0.82, t)
            mix(c, [0.93, 0.70, 0.58], nail)
            mix(c, [0.62, 0.34, 0.25], 0.6 * line(t, 0.785, 0.018) * (up > 0.35))
        out[rows] = c
    face_rows = np.flatnonzero(kind == "face")
    fear = out.copy()
    out[face_rows] = face_paint(h[face_rows], False, 0)
    fear[face_rows] = face_paint(h[face_rows], True, 0)
    # Under the hair the skull is hair coloured.
    light = 0.46 + 0.62 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    light = np.minimum(light, 1.05)
    light[kind == "lining"] = np.maximum(light[kind == "lining"], 0.92)
    soft = np.where(np.isin(kind, SKIN), 0.60, np.where(np.isin(kind, ("shirt", "skirt")), 0.34, 0.9))
    light = 1 - (1 - light) * soft
    light[np.isin(kind, ("plug", "wound"))] = 1.0
    # One strand's paint serves many places.
    light[kind == "lock"] = 0.94
    # Her shirt is drawn as its colour times this lightness.
    top = np.isin(kind, ("shirt", "sleeve", "collar"))
    for c in (out, fear):
        grey = (c[top] @ LUMA)[:, None]
        c[top] *= np.interp(grey, [0.10, 0.26, 0.42, 0.58, 0.8], [0.17, 0.33, 0.64, 0.87, 0.98]) / np.maximum(grey, 0.02)
        c[kind == "skirt"] *= [1.10, 1.08, 1.04]
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Sleeve linings and roots stay out of the far tiers, which would smear them over the outside.
    plain = np.where((kind == "sleeve") & ((local[:, 1] > 0.95) | (local[:, 1] < 0.12)), "none", kind)
    return used, where, normal, kind, tone(out), tone(fear), plain


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "cuff", "arm", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


def grade(c):
    """Paint that comes out as the picture once the game's light is on it."""
    return np.interp(c, SHOWN, PAINT)


FAMILY = {"finger": "arm", "lock": "hair", "bun": "hair", "grip": "hair", "collar": "shirt", "tongue": "upper", "sole": "upper", "lace": "upper", "under": "none", "cuff": "none", "plug": "none", "wound": "none"}
SHARED = ("sleeve", "arm", "finger", "leg", "sole", "upper", "tongue", "lace", "lock")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(normals(b.v, b.f)))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    family = lambda a: np.array([FAMILY.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.08]).query(np.c_[where[mine], normal[mine] * 0.08], k=(80 if part == "hair" else 8) if b.lod == 1 else 24)
        out[mine] = colour[his][i].mean(1)
        if part == "hair":
            # Curls that are no longer modelled: waves with dark partings, combed up to the bun above.
            q = to_head(where[mine])
            t = np.arctan2(q[:, 2], q[:, 0] - body.HAIR_U)
            low = step(0.30, 0.20, q[:, 1]) * step(0.16, 0.10, q[:, 0])
            lane = t * 2.2 + 0.45 * low * np.sin(q[:, 1] * 42 + 2 * np.sin(t * 3)) + (1 - low) * q[:, 1] * 3
            ridge = np.abs(np.sin(np.pi * lane))
            tone = np.median(colour[his], 0) * 0.75 + out[mine] * 0.25
            out[mine] = tone * (1.12 + 0.22 * step(0.45, 1.0, ridge) - (0.22 + 0.26 * low) * step(0.45, 0.05, ridge) - 0.22 * step(0.06, -0.03, q[:, 1]))[:, None]
    out[kind == "lining"] = [0.170, 0.150, 0.135]
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind


# ---------------------------------------------------------------- maps
def spread(values, used):
    out = np.zeros((*used.shape, values.shape[1]))
    out[used] = values
    near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return out[tuple(near)]


def turned(colour, where, kind):
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay hers."""
    xyz = where / TALL
    head = np.isin(kind, ("face", *HAIR, "grip"))
    neck = J["head"][1] / TALL
    h = to_head(where[head]) / TALL
    xyz[head] = np.column_stack([h[:, 0], h[:, 1] + neck, h[:, 2]])
    # The same landmarks as in infectedLandmarks.json: eyes in her own sockets, the snarl under her nose.
    config = {"face_band": (neck + 0.0069, neck + 0.0069 + 0.126), "snarl": 0.15}
    bare = np.isin(kind, SKIN)
    sick, eyes = infected(colour[None] * 255.0, xyz.T[:, None], config, 23, bare[None])
    sick, eyes = sick[0] / 255.0, eyes[0]
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    outer = eyes & (np.abs(to_head(where)[:, 1] - EYE_V) > 0.011)
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    # Only her skin carries the turned face; the fringe hangs in front of it.
    over = head & (kind != "face")
    # Matted: the turned shader deepens every strand once more.
    dull = colour[over].mean(0)
    sick[over] = (dull + (colour[over] - dull) * 0.75) * [0.66, 0.60, 0.60]
    raw = np.isin(kind, ("plug", "wound"))
    sick[raw] = colour[raw]
    # Grime and old blood on her clothes.
    inner = kind == "lining"
    sick[inner] = colour[inner]
    gear = ~bare & ~np.isin(kind, HAIR) & ~raw & ~inner
    rough = noise(where, 11, 126) + 0.55 * noise(where, 31, 127) + 0.30 * noise(where, 88, 128)
    sick[np.isin(kind, ("shirt", "sleeve", "collar"))] *= [0.80, 0.80, 0.76]
    mix(sick, [0.190, 0.200, 0.130], gear * 0.60 * step(0.18, 0.46, rough))
    mix(sick, [0.260, 0.020, 0.024], gear * 0.80 * step(0.16, 0.34, 0.14 * (kind == "sleeve") - 0.08 + noise(where, 15, 129) + 0.5 * noise(where, 47, 130)))
    return sick, eyes & (kind == "face")


def tiers(path, lod, used, where, kind, calm, fear):
    size = used.shape[0]
    bare, hairy, knitted = np.isin(kind, SKIN), np.isin(kind, HAIR), np.isin(kind, ("shirt", "sleeve", "collar"))
    label = np.where(bare, 122, np.where(hairy, 39, np.where(knitted, 60, 126)))
    sick, eyes = turned(calm, where, kind)
    rot = np.where(eyes, 255, np.where(bare, 82, 126))
    maps = [spread(np.column_stack([c, a / 255.0]), used) for c, a in ((calm, label), (fear, label), (sick, rot))]
    full = np.concatenate([maps[0][:, :, :3], maps[1][:, :, :3]], 1)
    Image.fromarray(np.rint(np.clip(full, 0, 1) * 255).astype(np.uint8)).save(path, quality=86, method=6)

    def small(m, w, h):
        # Average in linear light; labels are names and never blend.
        rgb = cv2.resize((np.clip(m[:, :, :3], 0, 1) ** 2.2).astype(np.float32), (w, h), interpolation=cv2.INTER_AREA) ** (1 / 2.2)
        a = m[:, :, 3][(np.arange(h) * size // h + size // h // 2)][:, (np.arange(w) * size // w + size // w // 2)]
        return np.dstack([rgb, a])

    for tier, (w, h) in (("mid", MID[lod]), ("low", LOW[lod])):
        a, b, c = (small(m, w, h) for m in maps)
        sheet = np.vstack([np.hstack([a, b]), np.hstack([c, c])])
        Image.fromarray(np.rint(sheet * 255).astype(np.uint8), "RGBA").save(path.with_suffix(f".{tier}.webp"), quality=QUALITY[tier], method=6)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = near_tier(b, uv) if lod == 0 else far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _ = done
        path = WEB / f"skin.civilian-woman-a.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        # The shins carry the skirt's hem, but a cut shin leaves the cloth with the thigh, and a cut leg the upper cloth with the hip.
        def owner_of(row, part):
            w = {n: k for n, k in row if part not in ("skirt", "lining") or not n.startswith(("shin", "backpack"))}
            return "hip" if part in ("skirt", "lining") and w.get("hip", 0) > 0.05 else max(w, key=w.get)

        owner = [body.NAMES.index(owner_of(row, part)) for row, part in zip(b.w, b.part)]
        np.savez(CACHE / f"civilian-woman-a.lod{lod}.npz", owner=owner, v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
