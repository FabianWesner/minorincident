"""Unwrap and paint the resting survivor of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.shelter-survivor.lying/paint.py

The broad folds of polo, sleeves and jeans are read off the target picture (paint/target.webp) in the figure bench's
idle pose (paint/pose.npz: camera and bones) and mirrored to what it never shows; weave, creases, seams, stitching and
everything else are drawn from their place on the body. Each map holds the calm and the frightened face side by
side; the tiers the game draws add the turned body below, with region labels in alpha (CivilianMaterial.ts).
"""

import copy
from pathlib import Path
import sys

import cv2
import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / "tools/assets"), str(ROOT / "tools/blender/figures")]
import sculpt as body
from stumps import lay
from resident_panels import infected
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_W, smile, step, to_head, unit

CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [1536, 384, 192]
# One face panel of the drawn tiers: width, height.
MID, LOW = [(640, 432), (256, 128), (128, 64)], [(384, 192), (128, 64), (64, 32)]
QUALITY = {"mid": 80, "low": 78}
NAME = "shelter-survivor.lying"
PICTURE = HERE / "paint/target.webp"
W, H = 929, 1693
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "arm", "finger")
HAIR = ("hair", "lock")
# Size of the head for the living-face shader, as in build.py.
TALL = 1.40
# His brown is painted, like his skin: the tint of label 39 turned it orange and drowned the dark strands.
HAIR_LABEL = 126
# How strongly broad, middle and fine strands stand out in a lock.
STRANDS = (0.45, 0.50, 0.66)
FLESH = np.array([0.845, 0.565, 0.425])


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


def stroke(x, y, points, soft=0.25):
    """Coverage of a tapering brush line through (x, y, half width)."""
    out = np.zeros(len(x))
    p = body.spline(np.array(points, float), len(points) * 8)
    for a, b in zip(p, p[1:]):
        d = b[:2] - a[:2]
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / max(d @ d, 1e-12), 0, 1)
        away = np.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t)
        out = np.maximum(out, step(1 + soft, 1 - soft, away / (a[2] + (b[2] - a[2]) * t)))
    return out


# ---------------------------------------------------------------- the picture
_pose = {}


def picture(points, weights):
    """Rest points on the picture's pixels: posed place, and pixel with nearness."""
    if not _pose:
        d = np.load(HERE / "paint/pose.npz")
        _pose.update(bones=dict(zip(d["names"], d["bones"])), m=d["proj"] @ d["view"], eye=d["eye"])
    v = np.c_[points, np.ones(len(points))]
    posed = np.zeros((len(v), 3))
    for name in {n for row in weights for n, _ in row}:
        k = np.array([dict(row).get(name, 0.0) for row in weights])
        posed += k[:, None] * (v @ _pose["bones"][name].T)[:, :3]
    c = np.c_[posed, np.ones(len(posed))] @ _pose["m"].T
    c = c[:, :3] / c[:, 3:]
    zoom, left, top = body.BODY
    return posed, np.column_stack([((c[:, 0] + 1) / 2 * 784 - left) * zoom, ((1 - c[:, 1]) / 2 * 1049 - top) * zoom, -c[:, 2]])


def folds():
    """Light and shade of the cloth in the picture, without its seams, pocket and buttons: 0 in the middle."""
    target = np.asarray(Image.open(PICTURE).convert("RGB")).astype(np.float32) / 255
    grey = target @ LUMA
    out = []
    for shape, holes in ((
        # polo and sleeves
        [[(335, 560), (375, 520), (445, 640), (492, 605), (500, 778), (540, 778), (536, 610), (572, 632), (570, 540), (600, 560), (622, 700), (598, 800), (612, 880), (628, 975), (312, 990), (318, 880), (262, 750), (322, 690)],
         [(180, 590), (250, 535), (300, 560), (320, 640), (290, 735), (172, 640)], [(632, 560), (655, 580), (700, 650), (625, 700)]],
        [[(556, 684), (616, 678), (616, 760), (560, 768)]],
    ), (
        [[(332, 1000), (480, 1005), (490, 1100), (488, 1340), (338, 1350), (345, 1200)], [(505, 1040), (620, 995), (618, 1300), (488, 1325)]],
        [],
    )):
        m = np.zeros((H, W), np.uint8)
        for q in shape:
            cv2.fillPoly(m, [np.array(q)], 1)
        for q in holes:
            cv2.fillPoly(m, [np.array(q)], 0)
        m = m.astype(np.float32)
        smooth = lambda k: cv2.GaussianBlur(grey * m, (0, 0), k) / np.maximum(cv2.GaussianBlur(m, (0, 0), k), 1e-3)
        out.append((np.log(np.maximum(smooth(4.0), 0.02) / np.maximum(smooth(45.0), 0.02)) * np.clip(cv2.GaussianBlur(m, (0, 0), 5) * 2 - 0.6, 0, 1), m))
    return out


def shade(sheet, p, n, weights, shift=0.0):
    """The picture's folds on these places; what faces away from it takes the folds of its mirror image."""
    look = lambda q: map_coordinates(sheet, [q[:, 1] - 0.5, q[:, 0] - 0.5 + shift], order=1, mode="constant")
    total, sum_ = np.zeros(len(p)), np.zeros(len(p))
    for flip, most in (([1, 1, 1], 1.0), ([1, 1, -1], 0.75)):
        q = p * flip
        s = picture(q, weights(q))[1]
        w = most * step(0.05, 0.35, (n * flip * unit(_pose["eye"] - q)).sum(1))
        total, sum_ = total + look(s) * w * (1 - sum_ * 0.9), sum_ + w * (1 - sum_)
    # Its rim light and black creases would burn in.
    return np.clip(total, -0.38, 0.16)


# ---------------------------------------------------------------- unwrap
GAIN = {"face": 2.4, "ear": 1.1, "neck": 0.5, "hair": 0.55, "lock": 2.2, "wound": 0.45, "shirt": 1.20, "collar": 1.25, "placket": 1.5, "pocket": 1.4, "button": 2.2, "tee": 0.45, "sleeve": 1.0, "arm": 1.0, "finger": 1.7, "leg": 1.05, "seat": 0.9, "cuff": 0.95, "sock": 0.3, "sole": 0.85, "upper": 2.3, "tongue": 1.1, "lace": 0.75}


SWATCH = (0.092, 0.150)


def swatched(b):
    """The near body with one flat swatch for each strand paint: it is what the locks are painted on."""
    out = copy.copy(b)
    corner = np.array([(-1, 0), (1, 0), (1, 1), (-1, 1)])
    n = len(b.v)
    v, local = [], []
    for k in range(3):
        v.append(np.column_stack([corner[:, 0] * SWATCH[0] / 2, corner[:, 1] * SWATCH[1] + 0.5 * k, np.zeros(4)]))
        local.append(np.column_stack([corner[:, 0] * body.LOCK_HALF + 2 * k, corner[:, 1]]))
    out.v, out.local = np.vstack([b.v, *v]), np.vstack([b.local, *local])
    out.f = np.vstack([b.f, [t for k in range(3) for t in ((n + 4 * k, n + 4 * k + 1, n + 4 * k + 2), (n + 4 * k, n + 4 * k + 2, n + 4 * k + 3))]])
    out.part = np.concatenate([b.part, ["lock"] * 12])
    out.w = b.w + [[("head", 1.0)]] * 12
    twin = np.where(b.part[b.f[:, 0]] == "lock", -2, b.twin)
    out.twin, out.flip = np.concatenate([twin, [-1] * 6]), np.concatenate([b.flip, [False] * 6])
    return out


def unwrap(b, size):
    own = np.flatnonzero(b.twin == -1)
    gain = np.array([GAIN[p] for p in b.part])
    move = {k: i * 9.0 for i, k in enumerate(np.unique(b.part))}
    flat = b.v * gain[:, None]
    flat[:, 0] += [move[k] for k in b.part]
    if b.lod == 0:
        # The face unrolls into one chart.
        rows = np.flatnonzero(b.part == "face")
        q = b.local[rows]
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.4, q[:, 0], np.sign(q[:, 0]) * (1.4 + (np.abs(q[:, 0]) - 1.4) * 0.35)) * 0.150 * GAIN["face"], q[:, 1] * GAIN["face"], 0 * q[:, 0]])
    else:
        # So does the far one, by bearing and height.
        rows = np.flatnonzero(b.part == "face")
        q = to_head(b.v[rows])
        flat[rows] = np.column_stack([move["face"] + np.arctan2(q[:, 2], q[:, 0]) * 0.150 * (2.9, 3.9)[b.lod - 1], q[:, 1] * (2.9, 3.9)[b.lod - 1], 0 * q[:, 0]])
        if b.lod == 2:
            flat[b.part == "arm"] *= 1.5
    atlas = xatlas.Atlas()
    used, index = np.unique(b.f[own], return_inverse=True)
    atlas.add_mesh(flat[used].astype(np.float32), index.reshape(-1, 3).astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 8 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 8 if size > 1000 else 3, size < 1000
    atlas.generate(charts, pack)
    _, faces, uv = atlas[0]
    out = np.zeros((len(b.f), 3, 2))
    out[own] = uv[faces]
    # The left side borrows the right side's paint, corner by corner.
    for i in np.flatnonzero(b.twin >= 0):
        j = b.twin[i]
        out[i] = out[j] if b.flip[i] == b.flip[j] else out[j][::-1]
    rows = np.flatnonzero(b.twin == -2)
    if len(rows):
        first = len(b.f) - 6
        q = b.local[b.f[rows]]
        kind = np.rint(q[:, :, 0] / 2).astype(int)
        x, t = (q[:, :, 0] - 2 * kind) / body.LOCK_HALF / 2 + 0.5, q[:, :, 1]
        a, one, two = out[first + 2 * kind, 0], out[first + 2 * kind, 1], out[first + 2 * kind + 1, 2]
        out[rows] = a + (one - a) * x[:, :, None] + (two - a) * t[:, :, None]
    return out


def texels(b, uv, size):
    own = np.flatnonzero(b.twin == -1)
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


FRECKLES = ((0.038, -0.030, 0.0022), (0.029, -0.036, 0.0026), (0.024, -0.047, 0.0018), (0.0135, -0.038, 0.0024), (0.0115, -0.047, 0.0028), (0.034, -0.043, 0.0016), (-0.004, -0.040, 0.0018), (0.020, -0.040, 0.0016), (0.043, -0.038, 0.0018))


def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.10, 1.22][lod]
    c = flesh(h)
    mix(c, [0.84, 0.40, 0.28], front * 0.36 * np.exp(-(((a - 0.072) / 0.028) ** 2) - ((v - 0.070) / 0.022) ** 2))
    mix(c, [0.70, 0.43, 0.29], 0.35 * step(0.020, -0.004, v))
    mix(c, [0.88, 0.46, 0.33], front * (0.6 if lod < 2 else 0.2) * np.exp(-((a / 0.018) ** 4) - ((v - 0.090) / 0.014) ** 4))
    mix(c, [0.97, 0.74, 0.57], front * 0.6 * np.exp(-(((w - 0.004) / 0.006) ** 2) - ((v - 0.097) / 0.0045) ** 2))
    mix(c, [0.58, 0.28, 0.19], front * 0.55 * np.exp(-(((a - 0.007) / 0.0035) ** 2) - ((v - 0.0785) / 0.002) ** 2))
    for side in (-1, 1):
        x = (w * side - EYE_W)  # away from the nose
        y = v - EYE_V
        tall = 1.05 if fear else 1.0
        rw, rv = EYE_RW * 0.95 * big, EYE_RV * 1.03 * big * tall
        # An egg standing upright.
        e = np.hypot(x / rw, (y - x * 0.02) / (rv * np.where(y > 0, 1.0, 0.95)))
        mix(c, [0.62, 0.34, 0.22], front * 0.40 * step(1.32, 1.05, e))
        # Dark under the lashes only: a full ring would still show round a closed eye.
        rim = front * step(1.085, 1.04, e)
        mix(c, [0.46, 0.235, 0.160], rim)
        mix(c, [0.20, 0.105, 0.075], rim * step(-0.55, 0.35, y / rv))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.93, 0.91, 0.88], white)
        mix(c, [0.62, 0.60, 0.62], white * 0.65 * step(0.45, 0.95, y / rv))
        # Eyes look a little to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0015 - side * (EYE_W - 0.0070), y + 0.001
        # Tall irises.
        rx, ry = (0.0160, 0.0225) if fear else (0.0200, 0.0262)
        r = np.hypot(ix / (rx * big), iy / (ry * big))
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.075, 0.055, 0.050], iris)
        inner = np.tile([0.36, 0.215, 0.105], (len(h), 1)) * (1 + 0.25 * np.sin(ray * 23) + 0.15 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.95, 0.82, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.78, 0.52, 0.24], k * step(0.10, 0.75, -iy / (ry * big)) * step(0.40, 0.62, r) * (0.65 + 0.35 * np.sin(ray * 23)))
        mix(c, [0.055, 0.060, 0.080], k * 0.92 * step(-0.05, 0.55, iy / (ry * big)))
        mix(c, [0.020, 0.018, 0.022], iris * step(0.56, 0.47, np.hypot(ix / (rx * big), (iy + 0.001) / (ry * big * 0.92))))
        mix(c, [0.34, 0.42, 0.52], k * 0.55 * np.exp(-(((ix + 0.001) / (0.011 * big)) ** 2) - ((iy - 0.0195 * big) / (0.0045 * big)) ** 2))
        glint = np.hypot((ix - 0.0070) / 0.0046, (iy - 0.0120) / 0.0066) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.88, 0.86, 0.84], front * 0.85 * step(1.3, 0.7, np.hypot(ix + 0.0080, iy + 0.0110) / (0.0024 * big)))
        # The upper lid.
        lid = stroke(x, y, [(-rw * 1.03, 0.004, 0.0010), (-rw * 0.74, rv * 0.72, 0.0026), (0, rv * 1.04, 0.0036), (rw * 0.74, rv * 0.74, 0.0036), (rw * 1.08, rv * 0.06, 0.0014)])
        mix(c, [0.075, 0.045, 0.045], front * lid)
        up = 0.010 if fear else 0.0
        tilt = 0.012 if fear else 0.0
        brow = stroke(x, y, [(-0.030, 0.0475 + up + tilt, 0.0056), (-0.017, 0.0508 + up + tilt * 0.6, 0.0074), (0.004, 0.0520 + up, 0.0068), (0.024, 0.0455 + up, 0.0044), (0.038, 0.0360 + up, 0.0014)])
        mix(c, [0.150, 0.085, 0.058], front * brow * (0.92 + 0.16 * np.sin(x * 2600 + y * 900)))
        # Freckles under the eye, and the one mole on his right cheek.
        mix(c, [0.24, 0.13, 0.10], front * (side > 0) * (lod == 0) * MOLE * step(1.25, 0.7, np.hypot(x - 0.006, y + 0.052) / 0.0036))
        for fx, fy, fr in FRECKLES[: [9, 0, 0][lod]]:
            mix(c, [0.46, 0.20, 0.12], front * 0.80 * step(1.4, 0.5, np.hypot(x - fx, (y - fy) * 1.15) / fr))
    if fear:
        # Small and high enough for the living mouth to cover it, lip and all.
        m = np.hypot(w / 0.0190, (v - 0.0570) / 0.0125)
        mix(c, [0.80, 0.42, 0.34], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.20, 0.045, 0.05], front * step(1.05, 0.95, m))
        mix(c, [0.68, 0.26, 0.25], front * step(1.0, 0.9, m) * step(0.0525, 0.0490, v))
        mix(c, [0.93, 0.89, 0.82], front * step(1.0, 0.9, m) * step(0.0635, 0.0650, v) * (a < 0.016))
    else:
        y = v - smile(w)
        inside = step(MOUTH_W * 0.86, MOUTH_W * 0.60, a)
        mix(c, [0.74, 0.36, 0.26], front * inside * line(y, -0.0065, 0.0048) * 0.30)
        mix(c, [0.76, 0.36, 0.28], front * inside * line(y, 0.0035, 0.0032) * 0.25)
        mix(c, [0.95, 0.70, 0.58], front * 0.25 * np.exp(-((w / 0.011) ** 2) - ((y + 0.0062) / 0.002) ** 2))
        mix(c, [0.22, 0.06, 0.05], front * step(MOUTH_W * 1.06, MOUTH_W * 0.94, a) * line(y, 0.0, [0.0028, 0.0034, 0.0050][lod]))
        mix(c, [0.60, 0.29, 0.20], front * 0.6 * np.exp(-(((a - MOUTH_W * 1.07) / 0.0026) ** 2) - ((v - 0.0625) / 0.0050) ** 2))
    return c


def hair_paint(h, local, kind, normal):
    c = np.zeros((len(h), 3))
    base, deep, mid_, gold = np.array([0.325, 0.214, 0.155]), np.array([0.150, 0.094, 0.070]), np.array([0.450, 0.302, 0.216]), np.array([0.600, 0.425, 0.298])
    for part in HAIR:
        rows = np.flatnonzero(kind == part)
        p = h[rows]
        if part == "lock":
            layer = np.rint(local[rows, 0] / 2)
            x, t = (local[rows, 0] - 2 * layer) / body.LOCK_HALF, local[rows, 1]
            # Strands run down the lock; a few cross over their neighbours.
            dice = np.random.default_rng(5)
            comb = lambda count, sway, k: np.interp(((x + sway * np.sin(t * 5.0 + k)) * 0.5 + 0.55) * count + 40 * layer, np.arange(400), dice.random(400)) - 0.5
            # They melt together where the lock runs out.
            strand = (STRANDS[0] * comb(9, 0.05, 0.3) + STRANDS[1] * comb(21, 0.03, 1.7) + STRANDS[2] * comb(42, 0.02, 2.9)) * step(1.10, 0.72, t)
            rag = 0.10 * comb(16, 0.0, 0.0)
            light = 0.85 * np.exp(-(((t - 0.36 + rag) / 0.15) ** 2)) + 0.60 * np.exp(-(((t - 0.74 + rag) / 0.13) ** 2)) + 0.35 * step(0.80, 1.0, t)
            light = light * (1 - 0.55 * x**2) - 0.42 * (layer == 1) + 0.24 * (layer == 2)
            dark = 0.70 * step(0.74, 1.0, np.abs(x)) * step(1.0, 0.75, t) + 0.70 * step(0.14, 0.0, t) + 0.22 * (layer == 1)
        else:
            turn, k = np.arctan2(p[:, 2], p[:, 0] - body.HAIR_U), local[rows, 1]
            lane = np.column_stack([np.cos(turn), np.sin(turn), k * 0.3])
            strand, light, dark = 0.6 * np.sin(turn * 44 + 3 * noise(lane, 4, 21)) + 0.8 * noise(lane, 8, 22), 0 * k, 0.25 + 0 * k
        q = np.tile(base, (len(rows), 1))
        mix(q, mid_, step(-0.10, 0.55, strand + 0.9 * light))
        mix(q, deep, step(-0.05, -0.75, strand) * 0.50)
        mix(q, gold, step(0.55, 1.25, strand + 0.9 * light) * 0.65)
        mix(q, deep, np.clip(dark, 0, 0.92))
        # Lit from behind, the back would turn ginger and the fringe black: both keep one brown.
        c[rows] = q * (np.array([0.86, 0.89, 0.93]) + step(-0.6, 0.7, normal[rows, :1]) * np.array([0.30, 0.25, 0.19]))
    return np.clip(c, 0, 1)


def stitches(c, away, along, tint, half=0.0016, pitch=0.010):
    half = half * 0.80
    c *= (1 - 0.28 * np.exp(-((away / (half * 2.6)) ** 2)))[:, None]
    mix(c, tint, step(half * 1.3, half * 0.7, np.abs(away)) * ((along % pitch) < pitch * 0.66) * 0.9)


def seam(c, away, half=0.0020, depth=0.55):
    """A groove with the light caught on its lower lip."""
    c *= (1 - depth * np.exp(-((away / half) ** 2)) + 0.22 * np.exp(-(((away - half * 2.2) / half) ** 2)))[:, None]


def shoe_paint(p, local, kind, normal):
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.014
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    white = np.array([0.775, 0.705, 0.645])
    c = np.tile(white, (len(p), 1)) * (1 + 0.10 * noise(p, 26, 31) + 0.08 * noise(p, 80, 32))[:, None]
    coal = np.array([0.335, 0.322, 0.315]) * (1 + 0.35 * noise(p, 90, 34) + 0.12 * np.sin((a + y) * 1300) * np.sin((a - y) * 1300))[:, None]
    grey = np.array([0.470, 0.455, 0.435])
    flank = np.abs(w)
    rows = np.flatnonzero(kind == "upper")
    q, a_, y_, w_, f_ = c[rows], a[rows], y[rows], w[rows], flank[rows]
    side_ = step(0.028, 0.036, f_)
    # Leather overlays on a greyer mesh: heel counter, foxing, the stay beside the laces, a strap between them.
    counter = -0.066 + 0.42 * (y_ - 0.056) - a_
    foxing = 0.066 + 0.016 * np.sin(np.clip((a_ + 0.12) * 14, 0, np.pi)) - y_
    ladder = 0.020 - np.abs((y_ - 0.146) + 0.62 * (a_ - 0.095)) * 0.85
    strap = 0.0125 - np.abs((a_ - 0.052) - 0.62 * (y_ - 0.105))
    sheet = np.max([counter, foxing, np.where(a_ > 0.030, ladder, -1), strap], axis=0)
    mesh = side_ * (a_ < 0.150) * (local[rows, 1] < 0.62)
    q *= (1 - 0.30 * mesh * step(0.001, -0.001, sheet))[:, None]
    q *= (1 - 0.48 * mesh * np.exp(-(((sheet + 0.0022) / 0.0024) ** 2)))[:, None]
    stitches(q, np.where(mesh > 0.5, sheet - 0.0050, 1), a_ + y_, [0.58, 0.49, 0.38], 0.0013, 0.007)
    # The toe cap behind its curved seam, and the foxing above the sole.
    cap = a_ - (0.166 - 5.0 * w_**2) + 0.25 * (y_ - 0.08)
    seam(q, np.where(y_ > 0.056, cap, 1), 0.0034, 0.75)
    stitches(q, np.where(y_ > 0.056, cap - 0.0075, 1), w_ + y_, [0.60, 0.50, 0.38])
    # The padded collar: a dark quilted roll above a stitched edge.
    ring = local[rows, 1]
    roll = step(0.625, 0.640, ring)
    mix(q, [0.300, 0.290, 0.280], roll * 0.94)
    q *= (1 + 0.30 * roll * np.exp(-(((ring - 0.72) / 0.05) ** 2)) - 0.35 * step(0.86, 0.95, ring))[:, None]
    seam(q, (ring - 0.622) * 0.10, 0.0024, 0.6)
    # Laces run through a stay with eyelets.
    stay = f_ - (0.031 + 0.06 * np.clip(0.15 - a_, 0, 1))
    zone = (a_ > 0.066) & (cap < -0.004)
    seam(q, np.where(zone, stay, 1), 0.0020, 0.45)
    mix(q, [0.200, 0.198, 0.200], zone * step(-0.008, -0.014, stay) * 0.80)
    # Quilted charcoal let in under a stitched edge: a slanted window at the side with a light tab across it, and a low one
    # behind the toe cap that runs up to the laces.
    window = np.maximum(-np.minimum(-counter - 0.004, np.minimum(-foxing - 0.004, np.minimum(-strap - 0.004, 0.137 - y_))) / 0.02 + 1, (a_ > 0.055) * 2.0)
    front = (np.abs((a_ - 0.104 - 0.80 * (y_ - 0.090)) / 0.0250) ** 2.6 + np.abs((y_ - 0.090) / 0.0165) ** 2.6) ** (1 / 2.6)
    tab = lambda more: stroke(a_, y_, [(0.050, 0.112, 0.0080 + more), (0.026, 0.112, 0.0080 + more), (0.010, 0.106, 0.0070 + more)], 0.08)
    inlay = np.maximum(step(1.03, 0.97, window) * (1 - tab(0)), step(1.04, 0.96, front))
    edge = np.maximum(step(1.13, 1.07, window) * (1 - tab(-0.0030)), step(1.17, 1.10, front))
    q *= (1 + side_ * 0.10 * np.maximum(step(1.30, 1.22, window), step(1.42, 1.32, front)))[:, None]
    q *= (1 - side_ * 0.50 * edge)[:, None]
    q += (coal[rows] - q) * (side_ * inlay)[:, None]
    # The heel: a pull tab between two seams.
    heel = (a_ < -0.085) & (y_ > 0.060) & (ring < 0.62)
    mix(q, [0.330, 0.318, 0.305], heel * step(0.0150, 0.0135, f_) * step(0.088, 0.091, y_) * 0.9)
    seam(q, np.where(heel, f_ - 0.0185, 1), 0.0022, 0.45)
    q *= (1 - 0.10 * step(-0.080, -0.110, a_))[:, None]
    # Air holes over the toes.
    u_, h_ = (cap - 0.014) / 0.0115, w_ / 0.0115
    hole = np.hypot(u_ - np.rint(u_), h_ - np.rint(h_) + 0 * u_)
    mix(q, [0.20, 0.15, 0.12], step(0.30, 0.16, hole) * (np.abs(w_) < 0.036) * (cap > -0.030) * (cap < -0.006) * 0.55)
    mix(q, [0.430, 0.380, 0.330], 0.95 * step(0.172, 0.177, a_) * step(0.079, 0.075, y_ + 7 * w_**2))
    dirt = noise(p[rows], 34, 35) + 0.6 * noise(p[rows], 90, 36)
    mix(q, [0.44, 0.35, 0.26], step(0.26, 0.60, dirt + 0.18 * step(0.10, 0.05, y_)) * 0.32)
    c[rows] = q
    rows = np.flatnonzero(kind == "sole")
    q, y_, a_ = c[rows] * [0.90, 0.86, 0.80], y[rows], a[rows]
    bumper = step(0.172, 0.177, a_ + 0.45 * (y_ - 0.02)) * step(0.062, 0.058, y_)
    q += (BUMPER - q) * (bumper * 0.95)[:, None]
    seam(q, y_ - 0.026 - 0.008 * step(0.02, 0.10, a_), 0.0024, 0.5)
    # The tread: deep notches round the lower edge, ribs on the toe bumper, a raised wave along the flank.
    q *= (1 - 0.55 * step(0.30, 0.75, np.sin((a_ + 0.5 * np.abs(w[rows])) * 300)) * step(0.017, 0.012, y_))[:, None]
    q *= (1 - 0.35 * step(0.2, 0.8, np.sin(y_ * 700)) * bumper)[:, None]
    seam(q, np.where(bumper < 0.5, y_ - 0.016 - 0.003 * np.sin(a_ * 45), 1), 0.0022, 0.4)
    mix(q, [0.42, 0.34, 0.26], step(0.012, 0.002, y_) * 0.5 + 0.45 * step(0.18, 0.5, noise(p[rows], 30, 37) + 0.5 * noise(p[rows], 80, 38)))
    c[rows] = q
    rows = np.flatnonzero(kind == "tongue")
    u, v = local[rows, 0], local[rows, 1]
    q = c[rows]
    pad = np.maximum(np.abs(u - 0.5) / 0.34, np.abs(v - 0.36) / 0.13)
    q += (coal[rows] - q) * step(1.08, 0.95, pad)[:, None]
    q *= (1 - 0.45 * step(0.55, 0.62, v))[:, None]
    c[rows] = q
    lace = kind == "lace"
    c[lace] = np.array([0.800, 0.745, 0.690]) * (1 + 0.16 * noise(p[lace], 120, 39))[:, None]
    return c


MOLE = 0.9
BUMPER = np.array([0.470, 0.420, 0.375])
CLOTH = np.array([0.448, 0.408, 0.368])


def knit(p, seed=0):
    """Heathered cloth with a fine slanting weave."""
    slant = p[:, 2] + 0.6 * p[:, 0]
    weave = np.sin((p[:, 1] + 0.8 * slant) * 2 * np.pi / 0.0100 + 0.5 * noise(p, 60, 42)) + 0.5 * np.sin((p[:, 1] - 0.8 * slant) * 2 * np.pi / 0.0100)
    return CLOTH * (1 + 0.04 * noise(p, 9, 43 + seed) + 0.05 * noise(p, 95, 44 + seed) + 0.10 * noise(p, 170, 45 + seed) + 0.050 * weave)[:, None]


def creases(c, x, y, rows, much=1.0, soft=0.0058):
    """Stacked folds: each a crescent round the limb, dark in the groove, lit on the roll above it.
    A row holds bearing, half reach, height, bow and depth."""
    for x0, reach, y0, bow, deep in rows:
        k = (x - x0 + np.pi) % (2 * np.pi) - np.pi
        far = step(1.0, 0.25, np.abs(k) / reach)
        d = y - y0 - bow * (k / reach) ** 2
        c *= (1 + much * deep * far * (0.62 * np.exp(-(((d - 1.9 * soft) / (1.7 * soft)) ** 2)) - 0.85 * np.exp(-((d / soft) ** 2)) + 0.16 * np.exp(-(((d + 2.4 * soft) / (1.6 * soft)) ** 2))))[:, None]


# Cloth sagging over the hem, and jeans bunched at the knee and over the cuff.
SAG = ((0.5, 1.5, 0.722, 0.012, 0.36), (-0.7, 1.3, 0.744, 0.014, 0.34), (0.9, 0.9, 0.772, 0.018, 0.26), (-1.3, 0.8, 0.790, 0.020, 0.22), (2.6, 1.5, 0.728, 0.012, 0.32), (-2.5, 1.3, 0.752, 0.014, 0.28), (3.1, 0.9, 0.782, 0.018, 0.20))
BUNCH = ((0.4, 1.7, 0.284, 0.012, 0.50), (-1.2, 1.4, 0.306, 0.014, 0.44), (1.3, 1.3, 0.326, 0.016, 0.42), (-0.2, 1.2, 0.350, 0.016, 0.40), (2.7, 1.5, 0.300, 0.012, 0.44), (-2.3, 1.2, 0.334, 0.014, 0.38), (1.9, 0.9, 0.368, 0.018, 0.30), (-1.0, 0.9, 0.386, -0.014, 0.28), (0.6, 0.8, 0.412, -0.016, 0.24), (2.9, 1.1, 0.424, 0.012, 0.34), (-2.6, 0.9, 0.446, 0.012, 0.28), (1.2, 0.7, 0.470, -0.012, 0.18), (-1.3, 0.7, 0.560, 0.020, 0.20), (1.0, 0.7, 0.585, 0.022, 0.20))


def lit_front(c, n, warm, much):
    """The bench and the game light him from behind: his front carries a little of the picture's warm key itself."""
    c *= 1 + step(-0.55, 0.75, n[:, :1]) * (np.array(warm) * much - 1)


WARM = [1.10, 1.055, 0.985]
THREAD = np.array([0.600, 0.560, 0.500])


def dress_paint(where, normal, kind, local):
    out = np.zeros((len(where), 3))
    (cloth, _), (denim, _) = folds()
    # ---- polo
    rows = np.flatnonzero(kind == "shirt")
    p, n, turn, y = where[rows], normal[rows], local[rows, 0], local[rows, 1]
    c = knit(p)
    c *= np.exp(0.26 * step(0.660, 0.700, y) * shade(cloth, p, n, body.trunk_weights))[:, None]
    creases(c, turn, y, SAG, 0.9, 0.0066)
    lit_front(c, n, WARM, 1.0)
    away = np.abs((turn + np.pi) % (2 * np.pi) - np.pi)
    seam(c, y - 0.681, 0.0026, 0.5)
    stitches(c, y - 0.6715, away * 0.17, THREAD, 0.0018)
    # The hem is a little worn.
    mix(c, [0.66, 0.61, 0.54], 0.22 * step(0.662, 0.645, y + 0.018 * noise(p, 90, 58) + 0.012 * noise(p, 200, 59)))
    c[y < 0.632] *= 0.35
    # Side seams, and the armholes.
    seam(c, np.where(y < 0.90, (away - np.radians(96)) * 0.16, 1), 0.0024, 0.45)
    hole = np.abs(p[:, 2]) - 0.146 - 0.10 * (1.04 - p[:, 1])
    seam(c, np.where((p[:, 1] > 0.90) & (np.abs(n[:, 2]) < 0.95), hole, 1), 0.0024, 0.32)
    # The white shirt between the points of the collar.
    s = np.linspace(-1, 1, 60)
    edge = body.collar_row(1, s)
    front = np.interp(p[:, 1], edge[s > 0.45][::-1][:, 1][np.argsort(edge[s > 0.45][::-1][:, 1])], edge[s > 0.45][::-1][:, 2][np.argsort(edge[s > 0.45][::-1][:, 1])])
    tee = step(0.004, -0.004, np.abs(p[:, 2]) - front) * (p[:, 0] > 0) * step(1.030, 1.036, p[:, 1])
    c += (np.array([0.735, 0.715, 0.680]) - c) * tee[:, None]
    out[rows] = c
    # The far tiers look the white up by name.
    kind[rows[tee > 0.5]] = "tee"
    # ---- collar: teal round the back of the neck, stitched round the edge
    rows = np.flatnonzero(kind == "collar")
    p, s, v = where[rows], local[rows, 0], local[rows, 1]
    c = knit(np.column_stack([0 * v, v * 0.11, s * 0.36]), 3) * 1.06
    lit_front(c, normal[rows], WARM, 1.0)
    stitches(c, (v - 0.655) * 0.11, np.abs(s) * 0.36, THREAD, 0.0014, 0.008)
    stitches(c, np.where((v > 0.28) & (v < 0.68), (0.955 - np.abs(s)) * 0.36, 1), v * 0.25, THREAD, 0.0014, 0.008)
    mix(c, [0.5, 0.47, 0.40], 0.35 * line(v, 0.745, 0.018))
    back = step(0.56, 0.50, np.abs(s) + 0.25 * (v - 0.3))
    fibre = (1 + 0.2 * noise(p, 60, 46) + 0.2 * noise(p, 150, 49))[:, None]
    for tint, share in (([0.215, 0.440, 0.470], np.maximum(step(0.500, 0.470, v) * back, step(0.30, 0.26, v) * step(0.90, 0.84, np.abs(s)))),):
        c += (np.array(tint) * fibre - c) * share[:, None]
    c[v > 0.80] *= 0.55
    out[rows] = c
    kind[rows[(back > 0.5) & (v < 0.51) | (v < 0.2)]] = "lining"
    rows = np.flatnonzero(kind == "placket")
    p, z, y = where[rows], local[rows, 0], local[rows, 1]
    c = knit(p, 6) * 1.05
    lit_front(c, normal[rows], WARM, 1.0)
    c *= (1 - 0.50 * step(0.90, 1.0, np.abs(z) / 0.0195))[:, None]
    stitches(c, np.abs(z) - 0.0148, y, THREAD, 0.0016)
    stitches(c, y - body.PLACKET[0] - 0.0075, z, THREAD, 0.0016)
    out[rows] = c
    rows = np.flatnonzero(kind == "button")
    p, v = where[rows], local[rows, 1]
    c = np.tile([0.800, 0.735, 0.640], (len(p), 1))
    marks = np.array(body.BUTTONS or [0.0])
    low = marks[np.abs(p[:, 1:2] - marks).argmin(1)]
    away = np.hypot(p[:, 1] - low, p[:, 2] - 0.001)
    c *= (1 - 0.22 * line(away, 0.0066, 0.0013) - 0.35 * step(0.0092, 0.0106, away))[:, None]
    for dy, dz in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        mix(c, [0.22, 0.18, 0.14], step(0.0021, 0.0012, np.hypot(p[:, 1] - low - dy * 0.0022, p[:, 2] - 0.001 - dz * 0.0022)))
    out[rows] = c
    # ---- white shirt under it
    rows = np.flatnonzero((kind == "tee") & ~out.any(1))
    p = where[rows]
    c = np.tile([0.735, 0.690, 0.640], (len(p), 1)) * (1 + 0.07 * noise(p, 20, 47) + 0.06 * noise(p, 90, 48))[:, None]
    stitches(c, (local[rows, 1] - 0.30) * 0.04, np.arctan2(p[:, 2], p[:, 0]) * 0.07, [0.55, 0.51, 0.47], 0.0014)
    c *= (1 - step(0.66, 1.0, local[rows, 1]) * 0.45)[:, None]
    out[rows] = c
    # ---- the pocket: undyed cloth
    rows = np.flatnonzero(kind == "pocket")
    p, z, y = where[rows], local[rows, 0], local[rows, 1]
    c = np.array([0.770, 0.710, 0.645]) * (knit(p, 7) / [0.455, 0.418, 0.372]) * (1 + 0.14 * noise(p, 26, 65))[:, None]
    half_, low_, top_ = body.POCKET[1:]
    edge = np.minimum(half_ - np.abs(z), np.minimum(y - low_, top_ - y))
    c *= (1 - 0.45 * step(0.0022, 0.0, edge))[:, None]
    stitches(c, edge - 0.0046, y + z, [0.40, 0.37, 0.33], 0.0014)
    stitches(c, np.where(y > low_ + 0.02, top_ - 0.0125 - y, 1), z, [0.40, 0.37, 0.33], 0.0014)
    out[rows] = c
    # ---- the dressing: gauze wound aslant, every turn lying on the one before
    rows = np.flatnonzero(kind == "wrap")
    p, around, t = where[rows], local[rows, 0], local[rows, 1]
    # `t` counts the turns; the last sixth of each is the step down to the next.
    turn_, lap = np.floor(t), np.interp(t % 1, [0, 0.84, 1], [0, 1, 2])
    on = np.clip(lap, 0, 1)
    c = np.array([0.790, 0.722, 0.635]) * (1 + 0.10 * noise(p, 24, 61) + 0.13 * noise(np.column_stack([around * 0.4, t * 0.05, 0 * t]), 120, 62) + 0.12 * noise(np.column_stack([around * 0.02, t * 0.22, 0 * t]), 150, 63))[:, None]
    c *= (1 + 0.05 * np.sin(turn_ * 2.4))[:, None]
    # The gauze gathers into fine lines along each turn; its edge is lit, the turn below lies in its shadow.
    pull = on * (3.2 + np.sin(turn_ * 1.7)) + 0.5 * np.sin(around * 2 * np.pi * (1 + turn_ % 2) + turn_) + 0.5 * noise(p, 16, 60)
    c *= (1 - 0.15 * np.exp(-(((pull % 1) - 0.5) / 0.13) ** 2) * step(0.02, 0.2, on))[:, None]
    c *= (1 + 0.09 * np.exp(-(((on - 0.93) / 0.07) ** 2)) - 0.42 * np.exp(-(((lap - 1.45) / 0.42) ** 2)) - 0.26 * np.exp(-((on / 0.16) ** 2)))[:, None]
    mix(c, [0.62, 0.47, 0.34], 0.30 * step(0.10, 0.40, noise(p, 20, 64)))
    out[rows] = c
    # ---- sleeves
    rows = np.flatnonzero(kind == "sleeve")
    p, n, around, t = where[rows], normal[rows], local[rows, 0], local[rows, 1]
    c = knit(np.column_stack([0 * t, t * 0.20, around * 0.52]), 5)
    c *= np.exp(0.12 * shade(cloth, p, n, lambda q: [[("armR" if z[2] > 0 else "armL", 1.0)] for z in q]))[:, None]
    c *= (1 + 0.06 * np.sin(around * 2 * np.pi * 3 + t * 8) * step(0.1, 0.3, t) * step(0.72, 0.55, t))[:, None]
    lit_front(c, n, [1.06, 1.03, 0.99], 1.0)
    c *= (1 - 0.42 * np.exp(-(((t - 0.60) / 0.045) ** 2)))[:, None]
    stitches(c, (t - 0.735) * 0.2, around * 0.52, THREAD, 0.0016)
    c[t > 0.60] *= 1.12
    c[t > 0.86] *= 0.72
    out[rows] = c
    # ---- jeans
    for part in ("leg", "seat"):
        rows = np.flatnonzero(kind == part)
        p, n, turn, y = where[rows], normal[rows], (local[rows, 0] + np.pi) % (2 * np.pi) - np.pi, local[rows, 1]
        weave = np.sin((p[:, 1] * 1.0 + turn * 0.075) * 2 * np.pi / 0.0120 + 2 * noise(p, 40, 50))
        c = np.array([0.262, 0.234, 0.224]) * (1 + 0.16 * weave + 0.42 * noise(p, 110, 51) + 0.22 * noise(p, 16, 52))[:, None]
        # Worn over the thigh and the knee, brown dust in the folds.
        front = np.cos(turn - 0.15)
        mix(c, [0.300, 0.258, 0.235], step(0.35, 1.0, front) * (np.exp(-(((y - 0.50) / 0.07) ** 2)) * 0.55 + np.exp(-(((y - 0.355) / 0.035) ** 2)) * 0.45) * (0.8 + 0.8 * noise(p, 30, 53)))
        mix(c, [0.280, 0.190, 0.140], 0.25 * step(0.05, 0.35, noise(p, 12, 54)))
        tan = [0.600, 0.410, 0.245]
        if part == "leg":
            hold = lambda q: [body.leg_weights(z, "R" if z[2] > 0 else "L") for z in q]
            c *= np.exp(0.34 * shade(denim, p, n, hold))[:, None]
            creases(c, turn, y, BUNCH)
            lit_front(c, n, [1.12, 1.08, 1.06], 1.05)
            seam(c, (turn - np.radians(92)) * 0.078, 0.0024, 0.6)
            stitches(c, (turn - np.radians(98)) * 0.078, y, tan, 0.0023)
            seam(c, (turn + np.radians(88)) * 0.078, 0.0024, 0.5)
            # The fly runs down beside the middle; the other thigh carries the seam.
            near = (np.cos(turn) > 0) & (y > 0.545)
            stitches(c, np.where(near, np.abs(p[:, 2]) - 0.030 + 0.9 * np.clip(0.570 - y, 0, 1), 1), y, tan, 0.0023)
            seam(c, np.where(near, np.abs(p[:, 2]) - 0.006, 1), 0.0022, 0.5)
            # The curved mouth of the front pocket.
            mouth = np.hypot((turn - np.radians(88)) * 0.085, (y - 0.640)) - 0.062
            on = (turn > 0) & (turn < np.radians(92)) & (y > 0.56)
            seam(c, np.where(on, mouth, 1), 0.0022, 0.6)
            stitches(c, np.where(on, mouth - 0.007, 1), turn * 0.09 + y, tan, 0.0023)
            # Back pocket.
            bz, by = (np.abs(turn) - np.radians(150)) * 0.09, y - 0.545
            box = np.maximum(np.abs(bz) / 0.036, np.abs(by) / 0.045)
            on = np.abs(turn) > np.radians(110)
            stitches(c, np.where(on, (box - 0.94) * 0.036, 1), bz + by, tan, 0.0023)
            seam(c, np.where(on, (box - 1.05) * 0.036, 1), 0.0020, 0.5)
        else:
            lit_front(c, n, [1.12, 1.08, 1.06], 1.05)
            seam(c, np.where(p[:, 0] > 0, p[:, 2], 1), 0.0024, 0.6)
            fly = np.where((p[:, 0] > 0) & (p[:, 1] > 0.548), p[:, 2] + 0.030 - 0.9 * np.clip(0.575 - p[:, 1], 0, 1), 1)
            stitches(c, fly, p[:, 1], tan, 0.0023)
            seam(c, np.where(p[:, 0] < 0, p[:, 2], 1), 0.0024, 0.5)
        out[rows] = c
    rows = np.flatnonzero(kind == "cuff")
    p, turn, y = where[rows], local[rows, 0], local[rows, 1]
    weave = np.sin((p[:, 1] - turn * 0.085) * 2 * np.pi / 0.0085)
    c = np.array([0.545, 0.400, 0.262]) * (1 + 0.20 * weave + 0.36 * noise(p, 100, 55) + 0.20 * noise(p, 18, 56))[:, None]
    stitches(c, y - 0.1945, turn * 0.09, [0.76, 0.64, 0.46], 0.0017)
    seam(c, y - 0.2020, 0.0022, 0.40)
    c *= (1 - 0.30 * step(0.240, 0.251, y))[:, None]
    seam(c, np.where(y > 0.19, np.abs((turn + np.pi) % (2 * np.pi) - np.pi) * 0.09 - 0.14, 1), 0.0022, 0.4)
    c[y < 0.150] = [0.220, 0.165, 0.115]
    out[rows] = c
    out[kind == "sock"] = [0.470, 0.440, 0.405]
    return out


# What the bench's midday light shows for each paint value.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.03, 0.07, 0.14, 0.22, 0.34, 0.43, 0.54, 0.65, 0.81, 1.0]


def bandaged(where, kind):
    """The linen on his left forearm."""
    return (kind == "arm") & (where[:, 2] < 0) & (where[:, 1] < body.LINEN[0] + 0.0015) & (where[:, 1] > body.LINEN[1] - 0.0015)


def near_tier(b, uv):
    picture(np.zeros((1, 3)), [[("hip", 1.0)]])
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(normals(b.v, b.f))), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    linen = bandaged(where, kind)
    if linen.any():
        # Round the arm from its normal, along it aslant.
        turn = np.arctan2(normal[linen, 2], normal[linen, 0]) / (2 * np.pi)
        local[linen] = np.column_stack([turn, (body.LINEN[0] - where[linen, 1]) / 0.0245 + 0.32 * np.sin(2 * np.pi * turn + 0.5) + 1])
        kind = np.where(linen, "wrap", kind)
    lock = kind == "lock"
    tri = b.local[b.f[face]][:, :, 0]
    for parts, whole in ((("sleeve",), 1.0), (("shirt", "leg", "seat", "cuff", "hair", "ear"), 2 * np.pi)):
        wrap = np.isin(kind, parts) & (np.ptp(tri, axis=1) > whole / 2)
        lift = tri + whole * (tri < tri.max(1, keepdims=True) - whole / 2)
        local[wrap, 0] = (lift[wrap] * bary[wrap]).sum(1)
    out = dress_paint(where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    h[lock] = [0.0, 0.25, 0.10]
    out[hairy] = hair_paint(h[hairy], local[hairy], kind[hairy], normal[hairy])
    shoe = np.isin(kind, ("sole", "upper", "tongue", "lace"))
    out[shoe] = shoe_paint(where[shoe], local[shoe], kind[shoe], normal[shoe])
    rows = np.flatnonzero(kind == "wound")
    far = np.hypot(local[rows, 0], local[rows, 1])
    c = np.tile([0.50, 0.05, 0.055], (len(rows), 1)) * (0.9 + 1.0 * noise(where[rows], 38, 111))[:, None]
    mix(c, [0.74, 0.60, 0.46], step(0.34, 0.28, far))
    mix(c, [0.20, 0.02, 0.022], step(0.19, 0.13, far))
    mix(c, [0.24, 0.02, 0.025], step(0.72, 0.86, far))
    out[rows] = c
    # Bare skin.
    for part in ("neck", "ear", "arm", "finger"):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        warm = 0.0
        if part == "ear":
            u, v = local[rows, 0], local[rows, 1]
            # From the rolled rim inwards: the groove behind it, the fold, the notch above and the hollow by the cheek.
            q = h[rows] - body.EAR
            x_, y_ = (q @ [0.91, 0, -0.42]) / 0.0415, q[:, 1] / 0.056
            round_ = np.hypot(x_, y_)
            groove = line(round_, 0.72, 0.10) * step(0.75, 0.40, x_) * step(-0.62, -0.30, y_)
            hollow = step(1.05, 0.45, np.hypot((x_ - 0.16) / 0.42, (y_ + 0.14) / 0.42))
            notch = step(1.1, 0.6, np.hypot((x_ - 0.05) / 0.26, (y_ - 0.42) / 0.12))
            warm = 0.10 + (v > 0.32) * (0.06 + 0.58 * groove + 0.50 * hollow + 0.25 * notch)
        if part == "finger":
            warm = 0.12
        if part == "arm":
            elbow = np.linalg.norm(p - J["foreArmR"], axis=1)
            warm = 0.30 * np.exp(-((elbow / 0.045) ** 2)) + 0.12 * step(0.72, 0.64, p[:, 1])
        c = flesh(p, warm)
        if part == "ear":
            c *= (1 - (v > 0.28) * (0.24 * groove + 0.20 * hollow + 0.08 * notch))[:, None]
        if part == "arm":
            # The palm: cushions and the two lines across it.
            q = p - body.WRIST
            t, a = q @ body.HAND_D / body.BIG, q @ body.HAND_T / body.BIG
            palm = (normal[rows] @ body.HAND_B < -0.2) * step(0.0, 0.01, t)
            mix(c, [0.80, 0.40, 0.29], palm * 0.45 * np.maximum(np.exp(-(((t - 0.034) / 0.024) ** 2) - ((a - 0.030) / 0.018) ** 2), np.exp(-(((t - 0.088) / 0.012) ** 2))))
            mix(c, [0.52, 0.26, 0.18], palm * 0.7 * np.maximum(line(np.hypot((t - 0.020) / 0.050, (a - 0.040) / 0.040), 1.0, 0.055) * (t > 0.015), line(t - 0.074 - 0.25 * a, 0, 0.0020) * (a < 0.028)))
            knuckle = (normal[rows] @ body.HAND_B > 0.2) * np.exp(-(((t - 0.082) / 0.009) ** 2))
            mix(c, [0.80, 0.40, 0.28], knuckle * 0.30 * (0.5 + 0.5 * np.cos((a - 0.013) * 2 * np.pi / 0.0245)))
        if part == "finger":
            t = local[rows, 1]
            up = normal[rows] @ body.HAND_B
            mix(c, [0.82, 0.42, 0.31], 0.40 * step(0.55, 0.95, t) + 0.25 * np.exp(-(((t - 0.5) / 0.08) ** 2)))
            mix(c, [0.60, 0.33, 0.23], 0.22 * line(t, 0.50, 0.015) * (up > 0.1) + 0.16 * line(t, 0.27, 0.015) * (up > 0.1))
            tip = np.hypot((t - 0.84) / 0.19, np.arccos(np.clip(up, -1, 1)) / 0.75)
            nail = step(1.05, 0.92, tip)
            mix(c, [0.58, 0.30, 0.22], 0.35 * line(tip, 1.12, 0.14))
            mix(c, [0.93, 0.70, 0.58], nail * 0.85)
        out[rows] = c
    face_rows = np.flatnonzero(kind == "face")
    fear = out.copy()
    out[face_rows] = face_paint(h[face_rows], False, 0)
    fear[face_rows] = face_paint(h[face_rows], True, 0)
    seen = sky(apart(b.v, b.part), b.f, apart(where, kind), normal)
    light = 0.46 + 0.62 * seen ** 0.8
    light = np.minimum(light, 1.05)
    soft = np.where(np.isin(kind, SKIN), 0.60, np.where(np.isin(kind, ("shirt", "leg", "seat", "sleeve", "wrap")), 0.70, 0.9))
    light = 1 - (1 - light) * soft
    light[np.isin(kind, ("wound", "lock"))] = 1.0
    # What a hanging sleeve covers comes to light when the arm goes up.
    pit = (kind == "shirt") * step(0.10, 0.13, np.abs(where[:, 2])) * step(0.80, 0.88, where[:, 1])
    light = np.maximum(light, 0.90 * pit)
    light[kind == "ear"] = np.maximum(light[kind == "ear"], 0.90)
    light[kind == "finger"] = np.maximum(light[kind == "finger"], 0.88)
    light[kind == "hair"] = np.maximum(light[kind == "hair"], 0.80)
    # The back of the hand runs on into the fingers.
    back = (kind == "arm") * step(-0.01, 0.04, (where - body.WRIST) @ body.HAND_D)
    light = np.maximum(light, 0.88 * back)
    light[kind == "tee"] = np.maximum(light[kind == "tee"], 0.86)
    light[kind == "sock"] = np.maximum(light[kind == "sock"], 0.80)
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings stay out of the far tiers, which would smear them over the outside.
    inner = ((kind == "sleeve") & ((local[:, 1] > 0.86) | (local[:, 1] < 0.05))) | ((kind == "collar") & ((local[:, 1] > 0.72) | (local[:, 1] < 0.30))) | ((kind == "cuff") & (local[:, 1] < 0.15))
    plain = np.where(inner, "none", kind)
    return used, where, normal, kind, tone(out), tone(fear), plain


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "arm", "finger", "wrap"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


def grade(c):
    """Paint that comes out as the picture once the game's light is on it."""
    return np.interp(c, SHOWN, PAINT)


FAMILY = {"finger": "arm", "lock": "hair", "tongue": "upper", "sole": "upper", "lace": "upper", "placket": "shirt", "pocket": "pocket", "button": "shirt", "tee": "shirt", "seat": "leg", "cuff": "cuff", "sock": "none", "wound": "none"}
SHARED = ("ear", "sleeve", "finger", "leg", "cuff", "sole", "upper", "tongue", "lace")


def locks_seen(q, lod, b, uv, image, count=400000):
    """The near locks as they show from outside, on places of a far mass (head frame): of all that lies in one
    direction the outermost counts, and what lies deeper is in its shade."""
    f = np.flatnonzero(np.isin(b.part[b.f[:, 0]], HAIR))
    tri = to_head(b.v)[b.f[f]]
    area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
    dice = np.random.default_rng(3)
    pick = dice.choice(len(f), count, p=area / area.sum())
    k = np.sort(dice.random((count, 2)), axis=1)
    k = np.column_stack([k[:, 0], k[:, 1] - k[:, 0], 1 - k[:, 1]])
    p, at = (tri[pick] * k[:, :, None]).sum(1), (uv[f[pick]] * k[:, :, None]).sum(1) * len(image)
    colour = image[np.clip(at[:, 1].astype(int), 0, len(image) - 1), np.clip(at[:, 0].astype(int), 0, len(image) - 1)]
    mid = np.array([body.HAIR_U, body.HAIR_V, 0.0])
    r = np.linalg.norm(p - mid, axis=1)
    _, i = cKDTree((p - mid) / r[:, None]).query(unit(q - mid), k=48)
    order = np.argsort(-r[i], axis=1)[:, :2]
    top = np.take_along_axis(i, order, 1)
    hull = np.linalg.norm(q - mid, axis=1)
    c = colour[top].mean(1)
    # The far maps blur: stronger lights and shadows survive it.
    c = np.clip(c.mean(0) * (c / c.mean(0)) ** (1.5 if lod == 1 else 0.8), 0, 1)
    return c * np.clip(1.12 - (11.0 if lod == 1 else 2.0) * np.clip(hull - r[top].mean(1), 0, 0.08), 0.62, 1.15)[:, None]


def far_tier(b, uv, near, source):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(normals(b.v, b.f)))
    kind = b.part[b.f[face][:, 0]]
    kind = kind.astype("U8")
    # Bandage and pocket are only paint here.
    kind[bandaged(where, kind)] = "wrap"
    z_, half_, low_, top_ = body.POCKET
    kind[(kind == "shirt") & (where[:, 0] > 0) & (np.abs(where[:, 2] - z_) < half_) & (where[:, 1] > low_) & (where[:, 1] < top_)] = "pocket"
    _, p, n, _, colour, _, k = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    family = lambda a: np.array([FAMILY.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        if part == "hair":
            continue
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.08]).query(np.c_[where[mine], normal[mine] * 0.08], k=(30 if part == "upper" else 8) if b.lod == 1 else 24)
        out[mine] = colour[his][i].mean(1)
    mine = np.isin(kind, HAIR)
    out[mine] = locks_seen(to_head(where[mine]), b.lod, *source)
    # Fingers are only lines here.
    rows = np.flatnonzero(kind == "arm")
    q = where[rows] * [1, 1, 1] - body.WRIST * np.where(where[rows][:, 2:] > 0, 1, [1, 1, -1])
    q[:, 2] *= np.sign(where[rows][:, 2])
    t, a = q @ body.HAND_D / body.BIG, q @ body.HAND_T / body.BIG
    gap = np.max([line(a, k * (0.8 + 1.5 * t), 0.0042) for k in (0.0245, 0.0005, -0.0235)], axis=0)
    out[rows] *= (1 - 0.34 * gap * step(0.066, 0.085, t))[:, None]
    if b.lod == 2:
        high = (kind == "shirt") & (where[:, 1] > 1.045 - 0.05 * (where[:, 0] > 0.02))
        out[high] *= 0.90
        out[(kind == "shirt") & (where[:, 1] > 1.055) & (where[:, 0] < -0.05)] = grade(np.array([0.215, 0.440, 0.470]))
    band = kind == "collar"
    out[band] = grade(knit(where[band], 3) * 0.98)
    if band.any():
        # Teal round the back of the neck.
        out[band & (where[:, 0] < 0.040) & (at(b.local)[:, 1] < 0.30)] = grade(np.array([0.215, 0.440, 0.470]))
    if b.lod == 2:
        out[kind == "wrap"] = grade(np.array([0.82, 0.77, 0.69]))
    raw = kind == "wound"
    out[raw] = grade(np.array([0.46, 0.060, 0.058]))
    # Tan seams would smear into stripes down the leg.
    mine = (kind == "leg") & (where[:, 1] > 0.250)
    out[mine] = np.minimum(out[mine], np.median(out[mine], axis=0) * 1.18)
    # The rolled cuff where it is no longer modelled.
    if b.lod == 2:
        out[(kind == "leg") & (where[:, 1] < 0.250)] = grade(np.array([0.50, 0.37, 0.245]))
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
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay his."""
    xyz = where / TALL
    head = np.isin(kind, ("face", "ear", *HAIR))
    neck = J["head"][1] / TALL
    h = to_head(where[head]) / TALL
    xyz[head] = np.column_stack([h[:, 0], h[:, 1] + neck, h[:, 2]])
    # The same landmarks as in infectedLandmarks.json: eyes in his own sockets, the snarl under his nose.
    config = {"face_band": (neck + 0.0132, neck + 0.0132 + 0.1427), "snarl": 0.15}
    bare = np.isin(kind, SKIN)
    sick, eyes = infected(colour[None] * 255.0, xyz.T[:, None], config, 23, bare[None])
    sick, eyes = sick[0] / 255.0, eyes[0]
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    outer = eyes & (np.abs(to_head(where)[:, 1] - EYE_V) > 0.011)
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    wear(sick, colour, where, kind)
    # Only his skin carries the turned face; the fringe hangs in front of it.
    over = head & (kind != "face") & (kind != "ear")
    sick[over] = colour[over] * [0.88, 0.84, 0.79]
    return sick, eyes & (kind == "face")


GRIME = [0.68, 0.61, 0.57]


def wear(sick, colour, where, kind):
    """What the turned boy has been through: dark filthy cloth, blood that has soaked in, a hem in rags, muddy shoes."""
    cloth = np.flatnonzero(np.isin(kind, ("shirt", "collar", "placket", "pocket", "button", "sleeve", "tee", "lining")))
    trousers = np.flatnonzero(np.isin(kind, ("leg", "seat", "cuff")))
    dirt = noise(where, 14, 121) + 0.6 * noise(where, 45, 122) + 0.35 * noise(where, 120, 123)
    for rows, tint in ((cloth, GRIME), (trousers, [0.86, 0.80, 0.76])):
        p, plain = where[rows], colour[rows]
        blood = step(0.03, 0.10, np.abs(sick[rows] - plain * [0.88, 0.84, 0.79]).sum(1))
        c = plain * tint
        # His collar has lost its colour.
        blue = step(0.02, 0.10, plain[:, 2] - plain[:, 0])
        mix(c, [0.215, 0.190, 0.180], 0.80 * blue)
        c *= (1 - 0.30 * step(0.10, 0.55, dirt[rows]))[:, None]
        # The weave stays in the stain, which dries darker towards its rim.
        weave = np.clip((plain @ LUMA) / 0.42, 0.35, 1.25)
        soaked = np.array([0.335, 0.045, 0.050]) * (0.62 + 0.45 * weave + 0.55 * noise(p, 55, 124))[:, None]
        mix(soaked, [0.170, 0.030, 0.035], step(0.05, 0.35, noise(p, 26, 125)) * 0.8)
        c += (soaked - c) * (blood * 0.90)[:, None]
        sick[rows] = c
    rows = cloth[(kind[cloth] == "shirt") & (where[cloth, 1] < 0.72)]
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0])
    rag = 0.614 + 0.020 * np.abs(np.sin(turn * 9 + 1.3 * np.sin(turn * 4))) ** 1.5 + 0.024 * np.clip(noise(p * [1, 0.3, 1], 60, 126), 0, 1)
    mix_rows = step(0.0025, -0.0025, p[:, 1] - rag)[:, None]
    edge = np.exp(-(((p[:, 1] - rag - 0.005) / 0.003) ** 2))[:, None]
    sick[rows] += (np.array([0.47, 0.41, 0.35]) - sick[rows]) * edge * 0.55
    sick[rows] += (np.array([0.205, 0.178, 0.168]) - sick[rows]) * mix_rows
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole", "tongue", "lace")))
    p, c = where[rows], colour[rows] * [0.86, 0.80, 0.74]
    mix(c, [0.250, 0.180, 0.120], step(-0.10, 0.36, dirt[rows] + 0.30 * step(0.09, 0.02, p[:, 1])) * 0.72)
    mix(c, [0.270, 0.290, 0.170], step(0.16, 0.40, noise(p, 20, 127)) * 0.40)
    sick[rows] = c


def raw(where, kind):
    """Turned skin that keeps its painted colour; the game greens the rest."""
    return np.zeros(len(kind), bool)


def tiers(path, lod, used, where, kind, calm, fear):

    size = used.shape[0]
    bare, hairy = np.isin(kind, SKIN), np.isin(kind, HAIR)
    label = np.where(bare, 122, np.where(hairy, HAIR_LABEL, 126))
    sick, eyes = turned(calm, where, kind)
    rot = np.where(eyes, 255, np.where(bare & ~raw(where, kind), 82, 126))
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


def scale_of(b, uv):
    """Texture scale of the shirt."""
    f = np.flatnonzero(b.part[b.f[:, 0]] == "shirt")
    one = np.linalg.norm(b.v[b.f[f, 1]] - b.v[b.f[f, 0]], axis=1)
    two = np.linalg.norm(uv[f, 1] - uv[f, 0], axis=1)
    return np.median(two / one) * MID[b.lod][0]


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        whole = swatched(b) if lod == 0 else b
        uv = unwrap(whole, SIZE[lod])
        if lod == 0:
            near = done = near_tier(whole, uv)
            source = (b, uv[: len(b.f)], spread(done[4], done[0]))
        else:
            done = far_tier(b, uv, near, source)
        uv = uv[: len(b.f)]
        used, where, _, kind, calm, fear, _ = done
        path = WEB / f"skin.{NAME}.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear)
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        done = lay(b, up, lod, body.raw_ends(), body.NAMES)
        np.savez(CACHE / f"{NAME}.lod{lod}.npz", **done)
        print(lod, len(done["f"]), "triangles", f"{used.mean():.2f} of the map used, {scale_of(b, uv):.0f} drawn pixels per metre of shirt", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
