"""Unwrap and paint the old man of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-elderly/paint.py

The folds of sleeves and trousers are read off the target picture (paint/target.webp) in the figure bench's
idle pose (paint/pose.npz: camera and bones) and mirrored to what it never shows; weave, seams, stitching and
everything else are drawn from their place on the body. Each map holds the calm and the frightened face side by
side; the tiers the game draws add the turned body below, with region labels in alpha (CivilianMaterial.ts).
"""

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
from resident_panels import infected
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_V, MOUTH_W, smile, step, to_head, unit

CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [1536, 384, 192]
# One face panel of the drawn tiers: width, height.
MID, LOW = [(640, 432), (256, 128), (128, 64)], [(384, 192), (128, 64), (64, 32)]
QUALITY = {"mid": 72, "low": 78}
W, H = 929, 1694
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "throat", "arm", "finger", "thumb")
HAIR = ("hair", "lock")
CLOTH = ("shirt", "gusset", "sleeve", "collar", "placket")
# Size of the head for the living-face shader, as in build.py.
TALL = 1.504
# His silver hair is painted, like his skin: no tint of the crowd may turn it brown.
HAIR_LABEL = 126
CLOTH_LABEL = 126
FLESH = np.array([0.885, 0.612, 0.468])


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
    v = np.c_[points, np.ones(len(points))]
    posed = np.zeros((len(v), 3))
    for name in {n for row in weights for n, _ in row}:
        k = np.array([dict(row).get(name, 0.0) for row in weights])
        posed += k[:, None] * (v @ _pose["bones"][name].T)[:, :3]
    c = np.c_[posed, np.ones(len(posed))] @ _pose["m"].T
    c = c[:, :3] / c[:, 3:]
    zoom, left, top = body.PICTURE
    return posed, np.column_stack([((c[:, 0] + 1) / 2 * 784 - left) * zoom, ((1 - c[:, 1]) / 2 * 1069 - top) * zoom, -c[:, 2]])


def folds():
    """Light and shade of the cloth in the picture, without its seams, pocket and buttons: 0 in the middle."""
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    grey = target @ LUMA
    out = []
    for shape, holes in ((
        # sleeves
        [[(205, 555), (285, 550), (310, 640), (300, 770), (250, 760), (170, 790), (135, 830), (130, 740), (165, 640)], [(600, 520), (690, 630), (740, 700), (690, 730), (640, 805), (608, 760)]],
        [],
    ), (
        [[(250, 985), (590, 985), (590, 1140), (585, 1300), (460, 1350), (425, 1190), (380, 1330), (240, 1375), (225, 1260), (255, 1180), (232, 1090)]],
        [[(243, 930), (425, 930), (425, 985), (330, 1045), (270, 1010)], [(465, 975), (510, 975), (510, 1030), (465, 1030)], [(255, 1000), (300, 1000), (300, 1375), (240, 1375)], [(425, 1120), (465, 1120), (460, 1340), (430, 1340)]],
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
GAIN = {"face": 2.5, "ear": 0.95, "neck": 0.45, "hair": 0.45, "lock": 2.0, "wound": 0.6, "beret": 1.25, "nib": 0.7, "frame": 1.1, "temple": 0.8, "vest": 1.45, "neckrib": 1.35, "armrib": 0.85, "collar": 1.15, "placket": 1.5, "button": 2.0, "plug": 0.4, "gusset": 0.4, "sleeve": 1.05, "arm": 0.66, "finger": 1.6, "thumb": 1.4, "leg": 1.05, "seat": 0.75, "sole": 1.25, "upper": 1.35, "lace": 0.8}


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
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.4, q[:, 0], np.sign(q[:, 0]) * (1.4 + (np.abs(q[:, 0]) - 1.4) * 0.35)) * 0.150 * GAIN["face"], q[:, 1] * GAIN["face"], 0 * q[:, 0]])
        # A shared lock is unrolled from a straight rod.
        rows = np.flatnonzero(b.part == "lock")
        around, t = b.local[rows, 0] % 1 * 2 * np.pi, b.local[rows, 1]
        thick = 0.036 * np.interp(t, [0, 0.2, 0.7, 1], [0.8, 1, 0.8, 0.25])
        flat[rows] = np.column_stack([move["lock"] + b.local[rows, 0] // 1 * 0.25 + np.cos(around) * thick, t * 0.17, np.sin(around) * thick]) * GAIN["lock"]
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
    mix(c, [0.84, 0.40, 0.28], front * 0.42 * np.exp(-(((a - 0.078) / 0.032) ** 2) - ((v - 0.112) / 0.024) ** 2))
    mix(c, [0.70, 0.43, 0.29], 0.35 * step(0.060, 0.030, v))
    mix(c, [0.88, 0.46, 0.33], front * (0.6 if lod < 2 else 0.2) * np.exp(-((a / 0.024) ** 4) - ((v - 0.152) / 0.020) ** 4))
    mix(c, [0.98, 0.76, 0.60], front * 0.6 * np.exp(-(((w - 0.005) / 0.008) ** 2) - ((v - 0.163) / 0.006) ** 2))
    mix(c, [0.58, 0.28, 0.19], front * 0.55 * np.exp(-(((a - 0.009) / 0.0042) ** 2) - ((v - 0.1365) / 0.0024) ** 2))
    # Warmer round the edge of the face; the middle stays as pale as the lids and lips the game draws.
    mix(c, [0.835, 0.480, 0.340], 0.60 * np.clip(step(0.062, 0.125, a) + step(0.225, 0.260, v) + step(0.066, 0.040, v) + step(0.10, 0.02, h[:, 0]), 0, 1))
    # Age: freckles on the cheeks, soft folds under the eyes and beside the mouth.
    spots = noise(h, 95, 81)
    mix(c, [0.66, 0.36, 0.24], front * 0.60 * step(0.20, 0.32, spots) * np.exp(-(((a - 0.075) / 0.040) ** 2) - ((v - 0.120) / 0.026) ** 2))
    mix(c, [0.66, 0.36, 0.25], front * 0.35 * line(np.hypot((a - EYE_W) / 0.045, (v - EYE_V) / 0.053), 1.0, 0.045) * step(-0.010, -0.030, v - EYE_V))
    mix(c, [0.62, 0.33, 0.22], front * 0.18 * line(v - 0.243 - 0.10 * (a - 0.03) ** 2 * 10, 0, 0.0016) * step(0.075, 0.055, a))
    for side in (-1, 1):
        x = (w * side - EYE_W)  # away from the nose
        y = v - EYE_V
        tall = 1.05 if fear else 1.0
        rw, rv = EYE_RW * 0.95 * big, EYE_RV * 1.03 * big * tall
        # An egg standing upright.
        e = np.hypot(x / rw, (y - x * 0.02) / (rv * np.where(y > 0, 1.0, 0.95)))
        mix(c, [0.62, 0.34, 0.22], front * 0.40 * step(1.32, 1.05, e))
        mix(c, [0.20, 0.105, 0.075], front * step(1.085, 1.04, e))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.93, 0.91, 0.88], white)
        mix(c, [0.62, 0.60, 0.62], white * 0.65 * step(0.45, 0.95, y / rv))
        # Eyes look a little to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0055 - side * (EYE_W - 0.004), y + 0.001
        # Tall irises.
        rx, ry = (0.0170, 0.0235) if fear else (0.0225, 0.0295)
        r = np.hypot(ix / (rx * big), iy / (ry * big))
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.075, 0.055, 0.050], iris)
        inner = np.tile([0.36, 0.205, 0.095], (len(h), 1)) * (1 + 0.25 * np.sin(ray * 23) + 0.15 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.95, 0.82, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.80, 0.50, 0.20], k * step(0.10, 0.75, -iy / (ry * big)) * step(0.40, 0.62, r) * (0.65 + 0.35 * np.sin(ray * 23)))
        mix(c, [0.070, 0.052, 0.050], k * 0.85 * step(0.05, 0.75, iy / (ry * big)))
        mix(c, [0.020, 0.018, 0.022], iris * step(0.56, 0.47, np.hypot(ix / (rx * big), (iy + 0.001) / (ry * big * 0.92))))
        mix(c, [0.34, 0.42, 0.52], k * 0.55 * np.exp(-(((ix + 0.001) / (0.011 * big)) ** 2) - ((iy - 0.0195 * big) / (0.0045 * big)) ** 2))
        glint = np.hypot((ix - 0.0070) / 0.0046, (iy - 0.0120) / 0.0066) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.88, 0.86, 0.84], front * 0.85 * step(1.3, 0.7, np.hypot(ix + 0.0080, iy + 0.0110) / (0.0024 * big)))
        # The upper lid.
        lid = stroke(x, y, [(-rw * 1.03, 0.004, 0.0010), (-rw * 0.74, rv * 0.72, 0.0026), (0, rv * 1.04, 0.0036), (rw * 0.74, rv * 0.74, 0.0036), (rw * 1.08, rv * 0.06, 0.0014)])
        mix(c, [0.075, 0.045, 0.045], front * lid)
        # Grey brows over the rims, under the fringe; fear lifts and darkens their inner ends.
        brow = stroke(x, y, [(-0.034, 0.0760, 0.0046), (-0.019, 0.0735, 0.0068), (0.004, 0.0650, 0.0064), (0.032, 0.0520, 0.0032)] if fear else [(-0.030, 0.0590, 0.0040), (-0.012, 0.0640, 0.0058), (0.012, 0.0640, 0.0054), (0.036, 0.0555, 0.0024)])
        mix(c, [0.300, 0.250, 0.235] if fear else [0.520, 0.470, 0.445], front * brow * (0.85 + 0.15 * np.sin(x * 1500 + y * 700)))
        if fear:
            mix(c, [0.58, 0.30, 0.21], front * 0.55 * stroke(x, y, [(-0.050, 0.0800, 0.0012), (-0.046, 0.0660, 0.0018), (-0.045, 0.0560, 0.0010)]))
    if lod:
        # Spectacles that are no longer modelled: rims, bridge and arms.
        rim = np.zeros(len(h))
        for side in (-1, 1):
            r = np.hypot((w * side - body.RING_W) / 0.054, (v - body.RING_V) / 0.055)
            rim = np.maximum(rim, line(r, 1.0, 0.105 if lod == 1 else 0.13))
        rim = np.maximum(rim, line(v, body.RING_V + 0.006, 0.0050 * lod) * (a < 0.012))
        rim = np.maximum(rim, line(v, body.RING_V + 0.010, 0.0075) * (a > 0.112))
        mix(c, [0.26, 0.12, 0.07], np.where(a > 0.10, 1.0, front) * rim * (h[:, 0] > -0.02))
    if fear:
        m = np.hypot(w / 0.0250, (v - MOUTH_V + 0.004) / 0.0205)
        mix(c, [0.80, 0.42, 0.34], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.20, 0.045, 0.05], front * step(1.05, 0.95, m))
        mix(c, [0.68, 0.26, 0.25], front * step(1.0, 0.9, m) * step(MOUTH_V - 0.013, MOUTH_V - 0.018, v))
        mix(c, [0.93, 0.89, 0.82], front * step(1.0, 0.9, m) * step(MOUTH_V + 0.0065, MOUTH_V + 0.0080, v) * (a < 0.019))
    else:
        # Far away the smile keeps clear of the rims.
        y = v - smile(w) + (0.008 if lod == 2 else 0.0)
        inside = step(MOUTH_W * 0.86, MOUTH_W * 0.60, a)
        mix(c, [0.74, 0.36, 0.26], front * inside * line(y, -0.0065, 0.0048) * 0.30)
        mix(c, [0.76, 0.36, 0.28], front * inside * line(y, 0.0035, 0.0032) * 0.25)
        mix(c, [0.95, 0.70, 0.58], front * 0.25 * np.exp(-((w / 0.011) ** 2) - ((y + 0.0062) / 0.002) ** 2))
        mix(c, [0.22, 0.075, 0.060], front * step(MOUTH_W * 1.06, MOUTH_W * 0.94, a) * line(y, 0.0, [0.0035, 0.0050, 0.0072][lod]))
        mix(c, [0.60, 0.29, 0.20], front * 0.6 * np.exp(-(((a - MOUTH_W * 1.07) / 0.0026) ** 2) - ((v - MOUTH_V - 0.0075) / 0.0060) ** 2))
    return c


def hair_paint(h, local, kind, normal):
    c = np.zeros((len(h), 3))
    base, deep, mid_, gold = np.array([0.665, 0.622, 0.585]), np.array([0.455, 0.410, 0.385]), np.array([0.790, 0.750, 0.720]), np.array([0.930, 0.905, 0.890])
    for part in HAIR:
        rows = np.flatnonzero(kind == part)
        p = h[rows]
        if part == "lock":
            around, t, under = local[rows, 0] % 1, local[rows, 1], local[rows, 0] >= 2
            own = np.floor(local[rows, 0]) * 7.3
            # Strands run down the lock and gather in its point.
            bend = around + 0.030 * np.sin(t * 3.4 + 0.6)
            lane = np.column_stack([np.cos(bend * 2 * np.pi), np.sin(bend * 2 * np.pi), t * 0.22 + own])
            strand = 0.26 * np.sin(bend * 2 * np.pi * 17 + 7.0 * noise(lane, 3, 14)) + 0.24 * np.sin(bend * 2 * np.pi * 29 + 7 * noise(lane, 4, 15)) + 0.45 * noise(lane, 4, 12) + 0.60 * noise(lane, 12, 13)
            ridge = 0.5 - 0.5 * np.cos(around * 2 * np.pi)
            light = 0.85 * ridge**1.5 * (np.exp(-(((t - 0.36) / 0.17) ** 2)) + 0.60 * np.exp(-(((t - 0.78) / 0.11) ** 2))) - 0.35 * under
            dark = 0.34 * step(0.55, 0.22, ridge) * step(0.85, 0.50, t) + 0.55 * step(0.22, 0.02, t) + 0.16 * under
        else:
            turn, k = np.arctan2(p[:, 2], p[:, 0] - body.HAIR_U), local[rows, 1]
            lane = np.column_stack([np.cos(turn), np.sin(turn), k * 0.3])
            strand, light, dark = 0.5 * np.sin(turn * 70 + 3 * noise(lane, 4, 21)) + 0.6 * noise(lane, 8, 22), 0 * k, 0.18 + 0.30 * step(0.07, 0.0, k) * (np.cos(turn) > 0.6)
        q = np.tile(base, (len(rows), 1))
        mix(q, mid_, step(-0.10, 0.55, strand + 0.9 * light))
        mix(q, deep, step(-0.05, -0.65, strand) * 0.62)
        mix(q, gold, step(0.50, 1.25, strand + 0.9 * light) * 0.90)
        mix(q, deep, np.clip(dark, 0, 0.92) * (0.85 if part == "lock" else 1.0))
        c[rows] = q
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
    x, z = p[:, 0] - J["footR"][0] + 0.012, p[:, 2] - J["footR"][2] + 0.012
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    grain = 0.28 * noise(p, 34, 31) + 0.24 * noise(p, 90, 32) + 0.18 * noise(p, 160, 33)
    c = np.array([0.370, 0.205, 0.150]) * (1 + 1.2 * grain)[:, None]
    thread = [0.760, 0.480, 0.190]
    rows = np.flatnonzero(kind == "upper")
    q, a_, y_, w_ = c[rows], a[rows], y[rows], w[rows]
    # Worn light over the toe, dark where the leather folds.
    toe = np.hypot((a_ - 0.120) / 0.085, w_ / 0.075)
    mix(q, [0.640, 0.405, 0.310], 0.90 * step(1.1, 0.2, toe) * step(0.085, 0.130, y_) * (0.8 + 1.2 * noise(p[rows], 26, 34)))
    scuff = noise(p[rows], 55, 35) + 0.8 * noise(p[rows], 140, 36)
    mix(q, [0.660, 0.450, 0.340], step(0.20, 0.70, scuff) * 0.40)
    # A soft shine across the crown of the toe cap.
    mix(q, [0.860, 0.650, 0.530], 0.40 * np.exp(-(((a_ - 0.150) / 0.026) ** 2) - ((w_ - 0.010) / 0.040) ** 2) * step(0.090, 0.120, y_))
    mix(q, [0.215, 0.105, 0.070], 0.60 * step(0.080, 0.058, y_))
    # The vamp ends in a curved, double stitched edge before the laces.
    edge = a_ - (0.052 + 7.0 * w_**2) - 0.30 * (y_ - 0.14)
    on = (y_ > 0.072) & (y_ < 0.205)
    seam(q, np.where(on, edge, 1), 0.0030, 0.70)
    stitches(q, np.where(on, edge - 0.0070, 1), w_ + y_, thread, 0.0020)
    # Lace stay down the instep, seam at the heel.
    stay = np.abs(w_) - 0.047
    zone = (edge < -0.004) & (a_ > 0.020)
    seam(q, np.where(zone, stay, 1), 0.0026, 0.55)
    stitches(q, np.where(zone, stay - 0.0065, 1), a_ + y_, thread, 0.0017)
    mix(q, [0.170, 0.080, 0.055], zone * step(-0.004, -0.012, stay) * 0.60)
    seam(q, np.where(y_ > 0.06, a_ + 0.085, 1), 0.0028, 0.55)
    stitches(q, np.where(y_ > 0.06, a_ + 0.0915, 1), y_, thread, 0.0017)
    c[rows] = q
    rows = np.flatnonzero(kind == "sole")
    q, y_, a_, turn = np.array([0.310, 0.205, 0.158]) * (1 + 1.1 * grain[rows])[:, None], y[rows], a[rows], local[rows, 0]
    round_ = turn * 0.135
    lug = step(0.15, 0.45, np.sin(round_ / 0.040 * 2 * np.pi)) * step(0.0215, 0.0175, y_)
    q *= (1.12 - 0.92 * lug)[:, None]
    q *= (1 - 0.35 * np.exp(-(((y_ - 0.0235) / 0.0022) ** 2)))[:, None]
    seam(q, y_ - 0.0400, 0.0024, 0.6)
    mix(q, [0.360, 0.225, 0.155], step(0.0405, 0.0425, y_) * 0.75)
    top = local[rows, 1]
    stitches(q, np.where(top > 0.84, (top - 0.935) * 0.08, 1), round_, [0.860, 0.560, 0.210], 0.0030, 0.0165)
    # Raised heel block.
    q *= (1 - 0.40 * step(0.012, 0.006, np.abs(a_ + 0.055)) * step(0.022, 0.018, y_))[:, None]
    c[rows] = q
    rows = np.flatnonzero(kind == "lace")
    twist = np.sin(local[rows, 1] * 60 + local[rows, 0] * 2 * np.pi)
    c[rows] = np.array([0.430, 0.255, 0.165]) * (1 + 0.30 * twist + 0.3 * noise(p[rows], 120, 39))[:, None]
    return c


def knit(arc, y, p, seed=0):
    """Stockinette: columns of little Vs."""
    column = arc / 0.0151
    side = np.abs(column % 1 - 0.5) * 2
    stitch = np.sin((y / 0.0135 + 0.55 * side) * 2 * np.pi)
    return 1 + 0.17 * stitch - 0.46 * step(0.66, 1.0, side) - 0.22 * step(0.25, 0.0, side) + 0.30 * noise(p, 120, 44 + seed) + 0.14 * noise(p, 18, 43 + seed)


def ribs(across, pitch, p):
    """Raised ribs with deep grooves."""
    k = np.cos(across / pitch * 2 * np.pi)
    return 1 + 0.42 * k + 0.12 * np.sin(across / pitch * 4 * np.pi) + 0.28 * noise(p, 130, 47)


WOOL = np.array([0.238, 0.205, 0.180])
LINEN = np.array([0.735, 0.670, 0.580])
THREAD = np.array([0.560, 0.480, 0.390])
TWEED = np.array([0.330, 0.240, 0.182])


def linen(p, seed=0):
    weave = np.sin(p[:, 1] * 2 * np.pi / 0.0115 + 1.2 * noise(p, 60, 42)) * np.sin((p[:, 2] + 0.7 * p[:, 0]) * 2 * np.pi / 0.0115 + 1.2 * noise(p, 60, 41))
    return LINEN * (1 + 0.05 * noise(p, 9, 43 + seed) + 0.09 * noise(p, 95, 44 + seed) + 0.10 * noise(p, 170, 45 + seed) + 0.085 * weave)[:, None]


def dress_paint(where, normal, kind, local):
    out = np.zeros((len(where), 3))
    (cloth, _), (denim, _) = folds()
    # ---- the slipover: right half, front and back alike but for the V
    rows = np.flatnonzero(kind == "vest")
    p, turn, y = where[rows], local[rows, 0], local[rows, 1]
    arc = turn * 0.192
    back = p[:, 0] < -0.02
    arc = np.where(back, np.pi * 0.192 - arc, arc)
    c = WOOL * knit(arc, y, p)[:, None]
    # Argyle: one row of diamonds, dashed lines crossing between them.
    pitch = 0.1206
    near = np.round(arc / pitch)
    dx, dy = arc - near * pitch, y - 0.782
    gem = np.abs(dx) / 0.051 + np.abs(dy) / 0.069
    pale = np.where(near % 2 == 0, 1.0, 0.72)[:, None]
    body_ = knit(arc, y, p, 5)
    inside = step(1.03, 0.97, gem + 0.05 * np.sin(y / 0.0105 * 2 * np.pi))
    c += (np.array([0.690, 0.580, 0.455]) * pale * body_[:, None] - c) * inside[:, None]
    for s in (-1, 1):
        for centre in (-0.5, 0.5, 1.5, 2.5):
            off = arc - centre * pitch - s * dy * 0.72
            on = step(0.0042, 0.0028, np.abs(off)) * step(0.128, 0.120, np.abs(dy)) * step(-0.066, -0.062, dy) * ((y % 0.0125) < 0.0085)
            mix(c, [0.520, 0.455, 0.400], on * (1 - inside))
    c *= (1 + 14 * body.shirt_fold(turn, y))[:, None]
    # Ribbed hem under a deep fold.
    hem = step(0.7125, 0.7085, y)
    c += (WOOL * 1.10 * ribs(arc, 0.0150, p)[:, None] - c) * hem[:, None]
    c *= (1 - 0.50 * np.exp(-(((y - 0.711) / 0.0045) ** 2)))[:, None]
    # The shirt in the neck opening.
    gap = np.abs(p[:, 2]) - body.vee(y) - 0.06 * step(1.058, 1.080, y)
    open_ = step(0.003, -0.003, gap) * (p[:, 0] > 0) * (y > body.VEE_LOW - 0.004)
    shirt = 1.12 * linen(p) * (1 - 0.50 * step(-0.016, 0.004, gap))[:, None] * (1 - 0.35 * np.exp(-(((np.abs(p[:, 2] - 0.003) - 0.0215) / 0.0045) ** 2)))[:, None]
    c += (shirt - c) * open_[:, None]
    c *= (1 - 0.40 * (1 - open_) * step(0.030, 0.012, gap - 0.004) * (p[:, 0] > 0) * (y > 0.92) - 0.35 * step(1.075, 1.095, y) * (1 - open_))[:, None]
    # Unbuttoned at the top: his throat between the two edges of the front.
    throat = np.abs(p[:, 2] + 0.002) - 0.62 * (y - 1.036)
    bare = step(0.0015, -0.0015, throat) * open_
    c *= (1 - 0.45 * np.exp(-(((throat + 0.001) / 0.0035) ** 2)) * open_ * (y > 1.03) + 0.14 * np.exp(-(((throat - 0.0065) / 0.004) ** 2)) * open_ * (y > 1.036))[:, None]
    c += (flesh(p, 0.30) * (1 - 0.30 * step(-0.012, 0.0, throat))[:, None] - c) * bare[:, None]
    out[rows] = c
    kind[rows[open_ > 0.5]] = "shirt"
    kind[rows[bare > 0.5]] = "throat"
    rows = np.flatnonzero(kind == "neckrib")
    p, y, v = where[rows], local[rows, 0], local[rows, 1]
    c = WOOL * 1.18 * ribs(y, 0.0115, p)[:, None]
    c *= (1 - 0.45 * step(0.30, 0.0, v) - 0.45 * step(0.72, 1.0, v))[:, None]
    seam(c, np.where(y < 0.95, p[:, 2], 1), 0.0022, 0.6)
    out[rows] = c
    rows = np.flatnonzero(kind == "armrib")
    p, a, v = where[rows], local[rows, 0], local[rows, 1]
    c = WOOL * 1.16 * ribs(a * 0.108, 0.0140, p)[:, None]
    c *= (1 - 0.50 * step(0.24, 0.0, v) - 0.55 * step(0.68, 0.95, v))[:, None]
    out[rows] = c
    # ---- collar, button band, buttons
    rows = np.flatnonzero(kind == "collar")
    p, s, v = where[rows], local[rows, 0], local[rows, 1]
    c = linen(np.column_stack([0 * v, v * 0.13, s * 0.36]), 3) * 1.04
    stitches(c, np.where(v > 0.34, (v - 0.680) * 0.12, 1), np.abs(s) * 0.36, THREAD, 0.0017)
    stitches(c, np.where((v > 0.30) & (v < 0.70), (0.955 - np.abs(s)) * 0.36, 1), v * 0.25, THREAD, 0.0017)
    c *= (1 - 0.30 * np.exp(-(((v - 0.745) / 0.02) ** 2)) - 0.18 * step(0.27, 0.10, v))[:, None]
    c[v > 0.80] *= 0.55
    out[rows] = c
    rows = np.flatnonzero(kind == "gusset")
    out[rows] = linen(where[rows], 5) * 0.80
    rows = np.flatnonzero(kind == "placket")
    p, q, y = where[rows], local[rows, 0], local[rows, 1]
    c = linen(p, 6) * (1.05 - 0.42 * step(0.82, 1.0, np.abs(q)))[:, None]
    stitches(c, (np.abs(q) - 0.70) * 0.019, y, THREAD, 0.0013)
    out[rows] = c
    rows = np.flatnonzero(kind == "button")
    p, v = where[rows], local[rows, 1]
    away = np.hypot(p[:, 1] - 1.022, p[:, 2] - 0.003) / 0.0118
    c = np.tile([0.800, 0.740, 0.660], (len(p), 1))
    c *= (1 - 0.40 * line(away, 0.66, 0.13) - 0.30 * step(0.90, 1.0, away))[:, None]
    mix(c, [0.95, 0.92, 0.88], np.exp(-(((p[:, 1] - 1.0265) / 0.0030) ** 2) - ((p[:, 2] - 0.0010) / 0.0035) ** 2) * 0.9)
    for dz in (-1, 1):
        mix(c, [0.24, 0.18, 0.14], step(0.0020, 0.0011, np.hypot(p[:, 1] - 1.0215, p[:, 2] - 0.003 - dz * 0.0028)))
    out[rows] = c
    # ---- sleeves with two hand-laid rolls
    rows = np.flatnonzero(kind == "sleeve")
    p, n, around, t = where[rows], normal[rows], local[rows, 0], local[rows, 1]
    c = linen(np.column_stack([0 * t, t * 0.42, around * 0.56]), 5)
    c *= np.exp(0.55 * shade(cloth, p, n, body.arm_weights("R")))[:, None]
    ring = t * 11
    # Deep shade where a roll meets the cloth above it, light on its back.
    for low, depth in ((2.95, 0.42), (5.98, 0.50)):
        c *= (1 - depth * np.exp(-(((ring - low) / 0.30) ** 2)))[:, None]
    for top in (4.0, 7.0):
        c *= (1 + 0.10 * np.exp(-(((ring - top) / 0.45) ** 2)))[:, None]
    c *= (1 + 0.07 * np.sin(around * 2 * np.pi * 3 + t * 16) * (ring < 3))[:, None]
    stitches(c, (ring - 7.95) * 0.022, around * 0.56, THREAD, 0.0016)
    c[ring > 8.7] *= [0.84, 0.79, 0.74]
    out[rows] = c
    # ---- tweed trousers
    for part in ("leg", "seat"):
        rows = np.flatnonzero(kind == part)
        p, n, turn, y = where[rows], normal[rows], (local[rows, 0] + np.pi) % (2 * np.pi) - np.pi, local[rows, 1]
        # Herringbone: the slant turns over from one stripe to the next.
        arc = turn * 0.105
        flip = np.where((arc / 0.022) % 2 < 1, 1.0, -1.0)
        weave = np.sin((y * 1.0 + flip * ((arc % 0.022) - 0.0110) * 1.0) * 2 * np.pi / 0.0125)
        c = TWEED * (1 + 0.30 * weave + 0.30 * noise(p, 110, 51) + 0.18 * noise(p, 16, 52))[:, None]
        front = np.cos(turn - 0.15)
        mix(c, [0.410, 0.312, 0.255], step(0.35, 1.0, front) * (np.exp(-(((y - 0.50) / 0.07) ** 2)) * 0.45 + np.exp(-(((y - 0.38) / 0.035) ** 2)) * 0.45) * (0.8 + 0.8 * noise(p, 30, 53)))
        tan = [0.560, 0.350, 0.200]
        if part == "leg":
            hold = lambda q: [body.leg_weights(z, "R" if z[2] > 0 else "L") for z in q]
            c *= np.exp(0.70 * shade(denim, p, n, hold))[:, None]
            # Folds run slantwise, break off and start again; the cloth itself is bunched below the knee.
            fold = np.sin(y * 78 + 3.2 * np.sin(turn + 0.6) + 9 * noise(p, 7, 55)) * step(-0.25, 0.25, noise(p, 9, 56))
            c *= (1 + 0.17 * fold * step(0.46, 0.36, y) + 0.09 * fold * step(0.36, 0.46, y))[:, None]
            c *= np.clip(1 + 9 * body.crease(turn, y), 0.8, 1.2)[:, None]
            # A raised double seam down the outside.
            out_ = (turn - np.radians(84)) * 0.105
            seam(c, out_, 0.0050, 0.45)
            stitches(c, out_ - 0.0050, y, tan, 0.0022)
            stitches(c, out_ + 0.0050, y, tan, 0.0022)
            seam(c, (turn + np.radians(92)) * 0.105, 0.0024, 0.5)
            near = (np.cos(turn) > 0) & (y > 0.560)
            stitches(c, np.where(near, np.abs(p[:, 2]) - 0.032 + 0.9 * np.clip(0.590 - y, 0, 1), 1), y, tan, 0.0020)
            mouth = np.abs(turn) - np.radians(62) - 1.6 * (0.650 - y)
            seam(c, np.where((turn > 0) & (y > 0.575), mouth * 0.105, 1), 0.0022, 0.55)
            stitches(c, y - 0.1880, arc, tan, 0.0018)
            c *= (1 - 0.32 * step(0.178, 0.166, y))[:, None]
            c[y < 0.150] = [0.085, 0.062, 0.050]
        else:
            seam(c, np.where(p[:, 0] > 0, p[:, 2], 1), 0.0024, 0.6)
            stitches(c, np.where((p[:, 0] > 0) & (p[:, 1] > 0.566), p[:, 2] + 0.032 - 0.9 * np.clip(0.595 - p[:, 1], 0, 1), 1), p[:, 1], tan, 0.0020)
            seam(c, np.where(p[:, 0] < 0, p[:, 2], 1), 0.0024, 0.5)
        out[rows] = c
    # ---- beret of boiled wool
    rows = np.flatnonzero(np.isin(kind, ("beret", "nib")))
    h, turn, v = to_head(where[rows]), local[rows, 0], local[rows, 1]
    # Felt: short fibres lying every way.
    q = where[rows]
    fuzz = 0
    for k, (one, two) in enumerate(((1.0, 0.2), (0.3, 1.0), (-0.7, 0.8))):
        lie = np.column_stack([q @ unit(np.array([one, 0.1, two])) * 52, q @ unit(np.array([-two, 0.1, one])) * 210, q[:, 1] * 90])
        fuzz = fuzz + 0.75 * noise(lie, 1, 61 + k)
    c = np.array([0.405, 0.245, 0.490]) * (1 + 0.32 * fuzz + 0.05 * noise(q, 9, 64))[:, None]
    mix(c, [0.500, 0.335, 0.575], 0.40 * step(0.52, 0.95, v) * (0.8 + 0.9 * fuzz))
    mix(c, [0.215, 0.115, 0.290], 0.75 * step(0.62, 0.40, v) * step(0.22, 0.34, v))
    mix(c, [0.500, 0.330, 0.570], (kind[rows] == "nib") * 1.0)
    band = step(0.245, 0.215, v) * (kind[rows] == "beret")
    c += (np.array([0.400, 0.205, 0.530]) * (1 + 0.25 * fuzz)[:, None] - c) * band[:, None]
    c *= (1 - 0.55 * np.exp(-(((v - 0.265) / 0.032) ** 2)))[:, None]
    out[rows] = c
    # ---- horn-rimmed spectacles, a little lighter below
    rows = np.flatnonzero(kind == "frame")
    a, v = local[rows, 0], local[rows, 1]
    c = np.array([0.300, 0.150, 0.090]) * (1 + 0.50 * noise(where[rows], 45, 71) + 0.3 * noise(where[rows], 110, 72))[:, None]
    mix(c, [0.400, 0.215, 0.135], 0.80 * step(-0.35, -0.85, np.sin(a)))
    mix(c, [0.640, 0.420, 0.300], 0.25 * line(v % 1, 0.02, 0.07) * step(0.1, 0.9, np.sin(a)))
    out[rows] = c
    rows = np.flatnonzero(kind == "temple")
    out[rows] = np.array([0.300, 0.150, 0.090]) * (1 + 0.50 * noise(where[rows], 45, 71) + 0.3 * noise(where[rows], 110, 72))[:, None]
    return out


# What the bench's midday light shows for each paint value.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.03, 0.07, 0.14, 0.22, 0.34, 0.43, 0.54, 0.65, 0.81, 1.0]


def near_tier(b, uv):
    picture(np.zeros((1, 3)), [[("hip", 1.0)]])
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(normals(b.v, b.f))), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    # Strand angles wrap once round a lock: finish the seam face on its own side.
    lock = kind == "lock"
    tri = b.local[b.f[face]][:, :, 0]
    wrap = lock & (np.ptp(tri, axis=1) > 0.5)
    lift = tri + (tri < tri.max(1, keepdims=True) - 0.5)
    local[wrap, 0] = (lift[wrap] * bary[wrap]).sum(1)
    for parts, whole in ((("sleeve", "lace", "finger", "thumb"), 1.0), (("leg", "seat", "hair", "ear", "armrib", "sole", "upper", "frame"), 2 * np.pi)):
        wrap = np.isin(kind, parts) & (np.ptp(tri, axis=1) > whole / 2)
        lift = tri + whole * (tri < tri.max(1, keepdims=True) - whole / 2)
        local[wrap, 0] = (lift[wrap] * bary[wrap]).sum(1)
    out = dress_paint(where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(h[hairy], local[hairy], kind[hairy], normal[hairy])
    shoe = np.isin(kind, ("sole", "upper", "lace"))
    out[shoe] = shoe_paint(where[shoe], local[shoe], kind[shoe], normal[shoe])
    p = where[kind == "plug"]
    c = np.tile([0.50, 0.05, 0.055], (len(p), 1)) * (0.9 + 1.0 * noise(p, 38, 111))[:, None]
    far = np.hypot(p[:, 0] + 0.014, p[:, 2])
    mix(c, [0.80, 0.70, 0.55], step(0.022, 0.017, far))
    mix(c, [0.16, 0.012, 0.016], step(0.009, 0.006, far))
    mix(c, [0.34, 0.29, 0.25], step(0.047, 0.051, far))
    out[kind == "plug"] = c
    rows = np.flatnonzero(kind == "wound")
    far = np.hypot(local[rows, 0], local[rows, 1])
    c = np.tile([0.50, 0.05, 0.055], (len(rows), 1)) * (0.9 + 1.0 * noise(where[rows], 38, 111))[:, None]
    mix(c, [0.80, 0.70, 0.55], step(0.42, 0.34, far))
    mix(c, [0.16, 0.012, 0.016], step(0.17, 0.12, far))
    mix(c, [0.30, 0.025, 0.030], step(0.80, 0.95, far))
    out[rows] = c
    # Bare skin.
    for part in ("neck", "ear", "arm", "finger", "thumb"):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        warm = 0.28
        if part == "ear":
            warm = 0.40 * step(0.50, 0.80, local[rows, 1]) + 0.10
        if part in ("finger", "thumb"):
            warm = 0.34
        if part == "arm":
            elbow = np.linalg.norm(p - J["foreArmR"], axis=1)
            warm = 0.24 + 0.20 * np.exp(-((elbow / 0.045) ** 2)) + 0.12 * step(0.72, 0.64, p[:, 1])
        c = flesh(p, warm)
        if part == "arm":
            # The palm: cushions and the two lines across it.
            q = p - body.WRIST
            t, a = q @ body.HAND_D, q @ body.HAND_T
            palm = (normal[rows] @ body.HAND_B < -0.2) * step(0.0, 0.01, t)
            mix(c, [0.80, 0.40, 0.29], palm * 0.45 * np.maximum(np.exp(-(((t - 0.034) / 0.024) ** 2) - ((a - 0.030) / 0.018) ** 2), np.exp(-(((t - 0.088) / 0.012) ** 2))))
            mix(c, [0.52, 0.26, 0.18], palm * 0.7 * np.maximum(line(np.hypot((t - 0.020) / 0.050, (a - 0.040) / 0.040), 1.0, 0.055) * (t > 0.015), line(t - 0.074 - 0.25 * a, 0, 0.0020) * (a < 0.028)))
            knuckle = (normal[rows] @ body.HAND_B > 0.2) * np.exp(-(((t - 0.082) / 0.009) ** 2))
            mix(c, [0.80, 0.40, 0.28], knuckle * 0.30 * (0.5 + 0.5 * np.cos((a - 0.013) * 2 * np.pi / 0.0245)))
        if part == "ear":
            # The bowl of the ear, the fold above it and the shade under the rim.
            q, v = h[rows] - body.EAR, local[rows, 1]
            mix(c, [0.46, 0.20, 0.13], 0.80 * step(0.62, 0.84, v) * np.exp(-((q[:, 1] + 0.006) / 0.032) ** 2 - ((q[:, 0] - 0.006) / 0.024) ** 2))
            mix(c, [0.60, 0.29, 0.20], 0.60 * line(v, 0.70, 0.07))
            mix(c, [0.97, 0.72, 0.56], 0.45 * line(v, 0.36, 0.13))
        if part in ("finger", "thumb"):
            t = local[rows, 1]
            up = normal[rows] @ body.HAND_B
            mix(c, [0.82, 0.42, 0.31], 0.40 * step(0.55, 0.95, t) + 0.25 * np.exp(-(((t - 0.5) / 0.08) ** 2)))
            mix(c, [0.60, 0.33, 0.23], 0.22 * line(t, 0.50, 0.015) * (up > 0.1) + 0.16 * line(t, 0.27, 0.015) * (up > 0.1))
            tip = np.hypot((t - 0.83) / 0.17, np.arccos(np.clip(up, -1, 1)) / 0.85)
            nail = step(1.05, 0.92, tip)
            mix(c, [0.60, 0.31, 0.22], (0.75 if part == "finger" else 0.45) * line(tip, 1.13, 0.15))
            mix(c, [0.99, 0.82, 0.73], nail)
            mix(c, [0.99, 0.88, 0.80], nail * 0.6 * step(0.90, 0.96, t))
        out[rows] = c
    face_rows = np.flatnonzero(kind == "face")
    fear = out.copy()
    out[face_rows] = face_paint(h[face_rows], False, 0)
    fear[face_rows] = face_paint(h[face_rows], True, 0)
    light = 0.46 + 0.62 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    light = np.minimum(light, 1.05)
    soft = np.where(np.isin(kind, SKIN), 0.60, np.where(np.isin(kind, ("vest", "leg", "seat", "sleeve")), 0.70, 0.9))
    light = 1 - (1 - light) * soft
    light[np.isin(kind, ("plug", "wound", "lock", "button"))] = 1.0
    for part, least in (("finger", 0.90), ("thumb", 0.90), ("frame", 0.88), ("temple", 0.88), ("face", 0.72), ("hair", 0.80), ("throat", 0.78)):
        light[kind == part] = np.maximum(light[kind == part], least)
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings stay out of the far tiers, which would smear them over the outside.
    inner = ((kind == "sleeve") & ((local[:, 1] > 0.76) | (local[:, 1] < 0.08))) | ((kind == "collar") & ((local[:, 1] > 0.72) | (local[:, 1] < 0.30))) | ((kind == "leg") & (local[:, 1] < 0.160))
    plain = np.where(inner, "none", kind)
    return used, where, normal, kind, tone(out), tone(fear), plain, local


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "arm", "finger", "thumb"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


def grade(c):
    """Paint that comes out as the picture once the game's light is on it."""
    return np.interp(c, SHOWN, PAINT)


FAMILY = {"finger": "arm", "thumb": "arm", "lock": "hair", "sole": "upper", "lace": "upper", "placket": "vest", "shirt": "vest", "throat": "vest", "button": "none", "neckrib": "vest", "armrib": "vest", "seat": "leg", "nib": "beret", "temple": "frame", "plug": "none", "gusset": "none", "wound": "none"}
SHARED = ("ear", "sleeve", "arm", "finger", "thumb", "leg", "sole", "upper", "lace", "vest", "shirt", "throat", "neckrib", "armrib", "beret", "frame", "temple")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(normals(b.v, b.f)))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k, _ = near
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
    # Locks that are no longer modelled: silver bands swept back, with dark points.
    mine = np.isin(kind, HAIR)
    q = to_head(where[mine])
    t, y = np.arctan2(q[:, 2], q[:, 0] - body.HAIR_U), q[:, 1]
    row = y / 0.075 + 0.35 * np.sin(t * 7)
    lock = t * 9 + np.floor(row) * 2.1 + 1.1 * np.sin(y * 30)
    tone_ = 0.42 + 0.30 * np.cos(lock) + 0.34 * (row % 1) - 0.12
    c = np.tile([0.600, 0.560, 0.545], (len(q), 1))
    mix(c, [0.360, 0.315, 0.300], step(0.42, 0.10, tone_))
    mix(c, [0.820, 0.790, 0.770], step(0.45, 0.95, tone_))
    out[mine] = grade(c)
    band = (kind == "collar") | ((b.lod == 2) & (kind == "vest") & (where[:, 1] > 1.045))
    out[band] = grade(linen(where[band], 3) * 0.98)
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind, np.zeros((len(where), 2))


# ---------------------------------------------------------------- maps
def spread(values, used):
    out = np.zeros((*used.shape, values.shape[1]))
    out[used] = values
    near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return out[tuple(near)]


def turned(colour, where, kind, local):
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay his."""
    xyz = where / TALL
    head = np.isin(kind, ("face", "ear", *HAIR))
    neck = J["head"][1] / TALL
    h = to_head(where[head]) / TALL
    xyz[head] = np.column_stack([h[:, 0], h[:, 1] + neck, h[:, 2]])
    # The same landmarks as in infectedLandmarks.json: eyes in his own sockets, the snarl under his nose.
    config = {"face_band": (neck + 0.0288, neck + 0.0288 + 0.1652), "snarl": 0.17}
    bare = np.isin(kind, SKIN)
    sick, eyes = infected(colour[None] * 255.0, xyz.T[:, None], config, 23, bare[None])
    sick, eyes = sick[0] / 255.0, eyes[0]
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    outer = eyes & (np.abs(to_head(where)[:, 1] - EYE_V) > 0.011)
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    # Only his skin carries the turned face; the fringe hangs in front of it.
    over = np.isin(kind, (*HAIR, "beret", "nib", "frame", "temple", "plug", "wound"))
    sick[over] = colour[over] * [0.88, 0.84, 0.79]
    # Bitten through at the shoulder: what closes over the socket once the arm is gone is soaked through.
    ring = np.where(kind == "sleeve", local[:, 1] * 11, 0)
    soak = step(1.55, 1.85, ring + 0.9 * noise(where, 30, 91)) * step(3.0, 2.7, ring + 0.9 * noise(where, 30, 91))
    mix(sick, np.array([0.36, 0.035, 0.045]), 0.88 * soak)
    return sick, eyes & (kind == "face")


def tiers(path, lod, used, where, kind, calm, fear, local):

    size = used.shape[0]
    bare, hairy, knitted = np.isin(kind, SKIN), np.isin(kind, HAIR), np.isin(kind, CLOTH)
    label = np.where(bare, 122, np.where(hairy, HAIR_LABEL, np.where(knitted, CLOTH_LABEL, 126)))
    # A figure built on this one may name raw places as a third value: they keep their paint instead of the game's green.
    sick, eyes, *raw = turned(calm, where, kind, local)
    rot = np.where(eyes, 255, np.where(bare & ~raw[0] if raw else bare, 82, 126))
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
    """Texture scale of the slipover."""
    f = np.flatnonzero(b.part[b.f[:, 0]] == "vest")
    one = np.linalg.norm(b.v[b.f[f, 1]] - b.v[b.f[f, 0]], axis=1)
    two = np.linalg.norm(uv[f, 1] - uv[f, 0], axis=1)
    return np.median(two / one) * MID[b.lod][0]


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = near_tier(b, uv) if lod == 0 else far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _, local = done
        path = WEB / f"skin.civilian-elderly.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear, local)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        np.savez(CACHE / f"civilian-elderly.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used, {scale_of(b, uv):.0f} drawn pixels per metre of wool", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
