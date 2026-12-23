"""Unwrap and paint the Dale of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.dale.aftermath/paint.py

Pockets, colours, weave and the folds of his jeans are read off the target picture (paint/target.webp) in the
figure bench's idle pose (paint/pose.npz: camera and bones); everything else is drawn from its place on the body.
Each map holds the calm and the frightened face side by side; the tiers the game draws add the turned body
below, with region labels in alpha (CivilianMaterial.ts).
"""

from pathlib import Path
import sys

import cv2
import numpy as np
import xatlas
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / "tools/assets"), str(ROOT / "tools/blender/figures")]
import sculpt as body
from authored import line, mix, noise, raster, sample, sky, spread, step, stroke, tile, unit
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_W, smile, to_head

CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [1536, 384, 192]
# One face panel of the drawn tiers: width, height.
MID, LOW = [(768, 540), (320, 192), (160, 96)], [(320, 230), (128, 96), (96, 64)]
QUALITY = {"mid": 80, "low": 78}
# The drawn map stays below this many bytes.
HEAVIEST = 149_500
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "hand", "finger")
HAIR = ("hair", "lock", "under", "nape", "beard")
HEADGEAR = ("cap", "peak", "lining", "button", "band")
BOOT = ("upper", "sole", "lace")
# Size the face window of the turned face is measured in, its chin and its height.
TALL, CHIN, WINDOW = 1.418, 0.0077, 0.1446
FLESH = np.array([0.840, 0.545, 0.405])
RED = np.array([0.505, 0.088, 0.078])
CLOTH = np.array([0.560, 0.122, 0.100])
CREAM = np.array([0.800, 0.720, 0.650])
LINEN = np.array([0.790, 0.735, 0.690])
OLIVE = np.array([0.385, 0.325, 0.205])
LEATHER = np.array([0.285, 0.190, 0.135])
DENIM = np.array([0.190, 0.262, 0.366])
PALE = np.array([0.400, 0.530, 0.620])
TAN = np.array([0.640, 0.400, 0.235])
BRASS = np.array([0.700, 0.530, 0.270])
HIDE = np.array([0.285, 0.190, 0.130])
W, H = 925, 1701
# The picture against the bench frame of 594 x 1093: scale and corner.
PICTURE = (2.0523, 50.12, 133.78)

GAIN = {"face": 2.3, "ear": 1.2, "neck": 0.5, "hair": 0.3, "lock": 0.80, "under": 0.15, "nape": 0.3, "beard": 1.15, "cap": 1.15, "peak": 1.5, "lining": 0.7, "band": 1.0, "button": 0.8, "shirt": 1.30, "vest": 1.05, "binding": 0.9,
        "pouch0": 1.5, "pouch1": 1.5, "flap0": 1.7, "flap1": 1.7, "strap": 1.3, "buckle": 1.7, "zip": 1.8, "placket": 1.5, "stud": 1.6, "pull": 1.4, "collar": 1.3, "sleeve": 1.50, "wound": 0.5, "hand": 1.15, "finger": 1.25,
        "leg": 1.0, "seat": 0.8, "cargo": 1.35, "lid": 1.35, "bandage": 0.95, "tear": 1.7, "sole": 1.15, "upper": 1.25, "lace": 0.7, "padding": 0.80}


def unwrap(b, size):
    dark = b.part[b.f[:, 0]] == "under"
    own = np.flatnonzero((b.twin < 0) & ~dark)
    gain = np.array([GAIN[p] * (1.7 if b.lod and p in ("face", "beard") else 1) for p in b.part])
    move = {k: i * 9.0 for i, k in enumerate(np.unique(b.part))}
    flat = b.v * gain[:, None]
    flat[:, 0] += [move[k] for k in b.part]
    if b.lod == 0:
        # The face unrolls into one chart.
        rows = np.flatnonzero(b.part == "face")
        q = b.local[rows]
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.4, q[:, 0], np.sign(q[:, 0]) * (1.4 + (np.abs(q[:, 0]) - 1.4) * 0.35)) * 0.150 * GAIN["face"], q[:, 1] * GAIN["face"], 0 * q[:, 0]])
        # So does every lock, as a strip: a twisted tip would shrink to a sliver here and smear on the other side.
        rows = np.unique(b.f[own][b.part[b.f[own][:, 0]] == "lock"])
        seed = np.floor(b.local[rows, 0])
        for one in np.unique(seed):
            mine = rows[seed == one]
            t, ring = np.unique(b.local[mine, 1], return_inverse=True)
            points = [b.v[mine[ring == i]] for i in range(len(t))]
            long = np.r_[0, np.cumsum(np.linalg.norm(np.diff([p.mean(0) for p in points], axis=0), axis=1))]
            wide = np.array([np.linalg.norm(np.diff(p, axis=0), axis=1).sum() for p in points])
            wide = np.maximum(wide, 0.35 * wide.max())
            flat[mine] = np.column_stack([move["lock"] + one * 0.3 + (b.local[mine, 0] % 1 - 0.5) * wide[ring] * GAIN["lock"], long[ring] * GAIN["lock"], 0 * mine])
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
    # The inner sides of the hair share one place in the middle of the dark scalp, clear of every seam.
    scalp = np.flatnonzero(b.part[b.f[:, 0]] == "hair")
    a, c = out[scalp, 1] - out[scalp, 0], out[scalp, 2] - out[scalp, 0]
    out[dark] = out[scalp[np.argmax(np.abs(a[:, 0] * c[:, 1] - a[:, 1] * c[:, 0]))]].mean(0)
    return out


def texels(b, uv, size):
    own = np.flatnonzero((b.twin < 0) & (b.part[b.f[:, 0]] != "under"))
    flat = np.concatenate([uv[own] * size, np.zeros((len(own), 3, 1))], 2)
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    return used, own[face[used]], bary[used]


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
    zoom, left, top = PICTURE
    return posed, np.column_stack([((c[:, 0] + 1) / 2 * 594 - left) * zoom, ((1 - c[:, 1]) / 2 * 1093 - top) * zoom, -c[:, 2]])


def denim_folds(target):
    """Light and shade of the jeans in the picture without their pocket, bandage and tear: 0 in the middle."""
    grey = target @ LUMA
    m = np.zeros((H, W), np.uint8)
    for q in ([(300, 1135), (440, 1135), (440, 1010), (478, 1060), (490, 1200), (465, 1290), (455, 1350), (300, 1355), (285, 1270), (300, 1190)], [(500, 980), (600, 960), (625, 1105), (660, 1120), (655, 1205), (495, 1225), (490, 1100)], [(490, 1290), (650, 1285), (645, 1325), (500, 1330)]):
        cv2.fillPoly(m, [np.array(q)], 1)
    cv2.fillPoly(m, [np.array([(525, 1005), (580, 1005), (580, 1050), (525, 1050)])], 0)
    m = m.astype(np.float32)
    smooth = lambda k: cv2.GaussianBlur(grey * m, (0, 0), k) / np.maximum(cv2.GaussianBlur(m, (0, 0), k), 1e-3)
    return np.log(np.maximum(smooth(3.5), 0.02) / np.maximum(smooth(45.0), 0.02)) * np.clip(cv2.GaussianBlur(m, (0, 0), 5) * 2 - 0.6, 0, 1)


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


def warp(target, quad, x, y):
    """The picture inside four corners (top left, top right, bottom right, bottom left), x to the right and y down, 0 to 1."""
    m = cv2.getPerspectiveTransform(np.float32([(0, 0), (1, 0), (1, 1), (0, 1)]), np.float32(quad))
    p = np.column_stack([np.clip(x, 0, 1), np.clip(y, 0, 1), np.ones(len(x))]) @ m.T
    return sample(target, p[:, 0] / p[:, 2], p[:, 1] / p[:, 2])


# ---------------------------------------------------------------- brushes
def flesh(p, warm=0.0):
    c = np.tile(FLESH, (len(p), 1)) * (1 + 0.04 * noise(p, 22, 1) + 0.03 * noise(p, 70, 2))[:, None]
    mix(c, [0.78, 0.36, 0.27], np.broadcast_to(warm, len(p)))
    return c


def groove(c, away, half, much, on=True):
    c *= (1 - much * np.broadcast_to(on, len(c)) * np.exp(-((away / half) ** 2)))[:, None]


def sewn(c, away, along, tint=TAN, half=0.0016, pitch=0.0105, deep=0.30, on=True):
    """A seam at distance 0: its groove and the dashes of thread in it, in metres."""
    on = np.broadcast_to(on, len(c))
    groove(c, away, half * 2.6, deep, on)
    mix(c, tint, on * step(half * 1.3, half * 0.7, np.abs(away)) * ((along % pitch) < pitch * 0.64) * 0.75)


def cloth(target, box, tone, a, b, p, weave=0.7, seed=0, scale=1150):
    """One even tone with the weave of a patch of the picture; its light is divided out."""
    x0, y0, x1, y1 = box
    patch = (target[y0:y1, x0:x1] @ LUMA).astype(np.float32)
    patch = patch / np.maximum(cv2.GaussianBlur(patch, (0, 0), 6), 0.02)
    grey = tile(np.repeat(patch[:, :, None], 3, 2), (0, 0, x1 - x0, y1 - y0), a * scale, b * scale)[:, 0]
    return tone * np.clip(1 + weave * np.clip(grey - 1, -0.30, 0.30) + 0.12 * noise(p, 8, 41 + seed) + 0.08 * noise(p, 36, 42 + seed), 0.5, 1.7)[:, None]


def twill(c, a, b, much=0.15, pitch=0.0088):
    """The slanting ribs of a coarse weave, a and b in metres."""
    wave = np.sin((a + b) * 2 * np.pi / pitch) + 0.5 * np.sin((a - b * 0.6) * 2 * np.pi / (pitch * 0.8))
    c *= (1 + much * wave / 1.5)[:, None]


def folds(c, p, a, b, much=0.20, seed=60):
    """Soft folds: broad lit backs beside narrow dark valleys, wandering over the cloth."""
    wave = np.sin(a + 2.6 * noise(p, 7, seed)) * (0.55 + 0.45 * np.sin(b + 3 * noise(p, 5, seed + 1)))
    c *= (1 + much * 0.55 * step(0.1, 0.9, wave) - much * step(0.35, 0.95, -wave))[:, None]


def worn(c, p, tint, much=0.3, seed=70, on=True):
    """Dust and wear in patches with fine grain."""
    mix(c, tint, on * much * step(0.05, 0.50, noise(p, 15, seed) + 0.6 * noise(p, 52, seed + 1) + 0.3 * noise(p, 130, seed + 2)))


def plaid(a, b, p, seed=0):
    """Red flannel with dark bands both ways and thin pale lines between them, in metres."""
    a, b = a + 0.0016 * noise(p, 30, 31 + seed), b + 0.0016 * noise(p, 30, 32 + seed)
    pitch = 0.0330
    c = np.tile(CLOTH * [1.06, 1.0, 1.0], (len(p), 1))
    band = lambda t: step(0.235, 0.205, np.abs((t / pitch) % 1 - 0.5))
    thread = np.sin((a + b) * 2 * np.pi / 0.0050)
    for t, q in ((a, 1), (b, -1)):
        on = band(t) * (0.90 + 0.10 * thread * q)
        c += (c * [0.60, 0.56, 0.60] - c) * on[:, None]
    for t in (a, b):
        x = (t / pitch) % 1
        mix(c, [0.620, 0.340, 0.240], 0.34 * step(0.045, 0.030, np.minimum(x, 1 - x)))
    twill(c, a, b, 0.13, 0.0058)
    c *= (1 + 0.10 * noise(p, 90, 33 + seed) + 0.10 * noise(p, 12, 34 + seed))[:, None]
    return c


# ---------------------------------------------------------------- head
def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(-0.02, 0.03, h[:, 0])
    big = [1.0, 1.12, 1.25][lod]
    c = flesh(h)
    mix(c, [0.800, 0.330, 0.225], front * 0.50 * np.exp(-(((a - 0.066) / 0.028) ** 2) - ((v - 0.094) / 0.020) ** 2))
    mix(c, [0.820, 0.345, 0.240], front * 0.62 * np.exp(-((a / 0.024) ** 4) - ((v - 0.096) / 0.019) ** 4))
    mix(c, [0.97, 0.74, 0.60], front * 0.60 * np.exp(-(((w - 0.004) / 0.0070) ** 2) - ((v - 0.106) / 0.0055) ** 2))
    mix(c, [0.92, 0.64, 0.49], front * 0.45 * np.exp(-((w / 0.0060) ** 2) - ((v - 0.128) / 0.014) ** 2))
    mix(c, [0.40, 0.15, 0.09], front * 0.75 * np.exp(-(((a - 0.0105) / 0.0050) ** 2) - ((v - 0.0805) / 0.0026) ** 2))
    # The wings of the nose and the fold from there to the beard.
    mix(c, [0.50, 0.22, 0.14], front * 0.55 * stroke(a, v, [(0.0215, 0.1040, 0.0006), (0.0270, 0.0960, 0.0014), (0.0255, 0.0860, 0.0012)]))
    mix(c, [0.54, 0.26, 0.17], front * 0.50 * stroke(a, v, [(0.0290, 0.0980, 0.0008), (0.0400, 0.0860, 0.0020), (0.0480, 0.0700, 0.0012)]))
    # Shade under the cap and beside the cheeks; lines of age.
    mix(c, [0.45, 0.22, 0.14], 0.60 * step(0.178, 0.212, v) + 0.35 * step(0.090, 0.110, a) * front)
    for y0, y1 in ((0.1010, 0.0035), (0.0945, 0.0050)):
        mix(c, [0.55, 0.27, 0.18], front * 0.42 * stroke(a, v, [(0.030, y0 + 0.010, 0.0005), (0.050, y0, 0.0012), (0.072, y0 + 0.012, 0.0005)]))
    for i in range(3):
        mix(c, [0.55, 0.27, 0.18], front * 0.45 * stroke(a, v, [(0.080, 0.139 - i * 0.006, 0.0008), (0.094, 0.143 - i * 0.012, 0.0004)]))
    mix(c, [0.52, 0.25, 0.17], front * 0.40 * stroke(a, v, [(0.006, 0.150, 0.0006), (0.008, 0.160, 0.0014), (0.0065, 0.172, 0.0006)]))
    grime = noise(h, 28, 86) + 0.6 * noise(h, 80, 87)
    mix(c, [0.42, 0.24, 0.16], front * 0.30 * step(0.18, 0.55, grime))
    if lod == 0:
        rng = np.random.default_rng(11)
        spot = np.zeros(len(h))
        for _ in range(70):
            fw, fv = rng.normal(0, 0.050), rng.normal(0.106, 0.012)
            if 0.014 < abs(fw) < 0.094:
                r = rng.uniform(0.0006, 0.0012)
                spot = np.maximum(spot, step(r * 1.7, r * 0.6, np.hypot(w - fw, v - fv)) * rng.uniform(0.25, 0.55))
        mix(c, [0.48, 0.20, 0.13], spot * front)
    # Three fresh scratches on his right cheek.
    for x0 in (0.0480, 0.0590, 0.0690):
        cut = stroke(w, v, [(x0 + 0.0060, 0.0790 + (x0 - 0.048) * 0.25, 0.0003), (x0, 0.0880 + (x0 - 0.048) * 0.25, 0.0014 * big), (x0 - 0.0070, 0.0985 + (x0 - 0.048) * 0.25, 0.0004)])
        mix(c, [0.70, 0.22, 0.16], front * 0.4 * stroke(w, v, [(x0 + 0.0065, 0.0790 + (x0 - 0.048) * 0.25, 0.0014), (x0, 0.0880 + (x0 - 0.048) * 0.25, 0.0032), (x0 - 0.0075, 0.0985 + (x0 - 0.048) * 0.25, 0.0014)]))
        mix(c, [0.32, 0.035, 0.030], front * cut)
    for side in (-1, 1):
        x = w * side - EYE_W  # away from the nose
        y = v - EYE_V
        rw, rv = EYE_RW * big, EYE_RV * big * (1.14 if fear else 1.0)
        # A wide almond, heavy lidded and a little sad: the outer corner hangs.
        e = np.hypot(x / rw, (y + 0.10 * x + 0.0010) / (rv * np.where(y > 0, 0.98, 0.92)))
        mix(c, [0.52, 0.25, 0.17], front * 0.45 * step(1.42, 1.05, e))
        mix(c, [0.190, 0.090, 0.065], front * step(1.09, 1.03, e) * (0.50 + 0.50 * step(-0.4, 0.3, y / rv)))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.890, 0.865, 0.840], white)
        mix(c, [0.46, 0.38, 0.36], white * 0.75 * step(0.20, 0.95, y / rv))
        mix(c, [0.60, 0.46, 0.42], white * 0.45 * step(0.70, 1.0, e))
        # He looks a little to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0060 - side * (EYE_W - 0.002), y - 0.0005
        r = np.hypot(ix, iy) / ((0.0125 if fear else 0.0168) * big)
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.070, 0.032, 0.020], iris)
        inner = np.tile([0.330, 0.150, 0.055], (len(h), 1)) * (1 + 0.24 * np.sin(ray * 23) + 0.14 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.95, 0.82, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.760, 0.400, 0.130], k * step(0.05, 0.70, -iy / (0.0155 * big)) * step(0.40, 0.65, r) * (0.72 + 0.28 * np.sin(ray * 23)))
        mix(c, [0.080, 0.040, 0.030], k * 0.75 * step(0.0, 0.8, iy / (0.0155 * big)))
        mix(c, [0.016, 0.010, 0.010], iris * step(0.55, 0.47, r))
        glint = np.hypot((ix + 0.0055) / 0.0032, (iy - 0.0065) / 0.0036) / big
        mix(c, [1, 1, 1], front * white * step(1.15, 0.85, glint))
        mix(c, [0.86, 0.78, 0.70], front * white * 0.6 * step(1.3, 0.7, np.hypot(ix - 0.0065, iy + 0.0050) / (0.0018 * big)))
        # The upper lid rests on the eye; wide open in fright.
        top = rv * (1.10 if fear else 0.70) - 0.30 * x * x / rw - 0.12 * x
        if not fear:
            lid = front * step(1.12, 1.05, e) * step(-0.0006, 0.0006, y - top)
            mix(c, [0.690, 0.390, 0.270], lid)
            mix(c, [0.060, 0.030, 0.024], front * step(1.12, 1.05, e) * line(y, top, (0.0022 + 0.0007 * np.clip(x / rw, -1, 1)) * big))
        else:
            mix(c, [0.060, 0.030, 0.024], front * line(e, 1.03, 0.055) * step(-0.1, 0.4, y / rv))
        mix(c, [0.46, 0.21, 0.14], front * 0.6 * stroke(x, y, [(-rw * 0.84, rv * 0.80, 0.0007), (0, rv * 1.24, 0.0015), (rw * 0.96, rv * 0.66, 0.0009)]))
        # Bushy brows; they rise in the frightened face.
        up, tilt = (0.006, 0.010) if fear else (0.0, 0.003)
        brow = stroke(x, y, [(-0.032, 0.0290 + up + tilt, 0.0050), (-0.014, 0.0360 + up + tilt * 0.5, 0.0072), (0.008, 0.0360 + up, 0.0064), (0.027, 0.0250 + up, 0.0022)])
        mix(c, [0.390, 0.310, 0.255], front * brow * 0.92)
        comb = np.column_stack([x * 0.35 - y * 0.55, 0.12 * (x * 0.55 + y * 0.35), 0 * x + side * 0.3])
        hairs = noise(comb, 520, 91) + 0.6 * noise(comb, 1100, 92)
        mix(c, [0.640, 0.565, 0.490], front * brow * 0.80 * step(0.05, 0.45, hairs))
        mix(c, [0.230, 0.165, 0.130], front * brow * 0.70 * step(-0.05, -0.45, hairs))
    if fear:
        m = np.hypot(w / 0.0205, (v - 0.0580) / 0.0125)
        mix(c, [0.70, 0.32, 0.24], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.17, 0.035, 0.04], front * step(1.05, 0.95, m))
        mix(c, [0.58, 0.20, 0.18], front * step(1.0, 0.9, m) * step(0.053, 0.049, v))
        mix(c, [0.90, 0.85, 0.76], front * step(1.0, 0.9, m) * step(0.0640, 0.0655, v) * (a < 0.016))
    else:
        y = v - smile(w)
        inside = step(MOUTH_W * 0.95, MOUTH_W * 0.45, a)
        mix(c, [0.740, 0.340, 0.260], front * inside * line(y, -0.0060, 0.0050) * 0.70)
        mix(c, [0.95, 0.66, 0.52], front * 0.35 * np.exp(-((w / 0.013) ** 2) - ((y + 0.0065) / 0.002) ** 2))
        mix(c, [0.250, 0.085, 0.060], front * step(MOUTH_W * 1.10, MOUTH_W * 0.95, a) * line(y, 0.0, [0.0017, 0.0032, 0.0048][lod]))
    if lod:
        # The moustache is paint here.
        y = v - 0.0725 + 0.35 * np.maximum(a - 0.012, 0)
        mix(c, [0.430, 0.330, 0.275], front * step(0.0085 * big, 0.0065 * big, np.abs(y)) * step(0.046, 0.040, a))
        mix(c, [0.46, 0.06, 0.05], front * 0.0)
    # Silver stubble where the beard begins.
    edge = v - body.beard_top(np.degrees(np.arctan2(w, h[:, 0] - body.FACE_MID)))
    hairs = noise(np.column_stack([w * 2.2, v * 0.6, 0 * v]), 95, 88) + 0.5 * noise(h, 160, 89)
    mix(c, [0.700, 0.620, 0.580], 0.75 * step(0.0045, -0.0015, edge + 0.010 * hairs) * step(116, 108, np.abs(np.degrees(np.arctan2(w, h[:, 0] - body.FACE_MID)))) * (1 - 0.35 * step(84, 100, np.abs(np.degrees(np.arctan2(w, h[:, 0] - body.FACE_MID))))))
    return c


def hair_paint(h, local, kind, normal):
    """Silver locks: fine strands run down each roll, light on its back, brown-grey shade where it turns under."""
    c = np.zeros((len(h), 3))
    base, deep, mid_, light_, shine = np.array([0.610, 0.565, 0.520]), np.array([0.250, 0.210, 0.195]), np.array([0.740, 0.700, 0.650]), np.array([0.860, 0.830, 0.785]), np.array([0.950, 0.925, 0.900])
    rows = np.flatnonzero(kind == "lock")
    around, t = local[rows, 0] % 1, local[rows, 1]
    seed = np.floor(local[rows, 0])
    # Strands of every width that close up towards the tip, no even comb.
    lane = np.column_stack([around + 0.05 * np.sin(t * 5 + seed) + 0.10 * (around - 0.5) * t, t * 0.07 + seed * 0.037, seed * 0.061])
    strand = 0.70 * noise(lane, 7, 11) + 1.25 * noise(lane, 19, 12) + 0.95 * noise(lane, 43, 14) + 0.10 * np.sin(around * 2 * np.pi * 9 + 9 * noise(lane, 5, 14))
    rim = np.abs(around - 0.5) * 2
    belly = 0.8 * np.exp(-((rim / 0.55) ** 2)) - 0.62 * step(0.62, 1.0, rim)
    glow = 0.60 * np.exp(-(((t - 0.42) / 0.15) ** 2)) + 0.45 * np.exp(-(((t - 0.82) / 0.12) ** 2))
    root, tip = step(0.22, 0.0, t), step(0.72, 1.0, t)
    q = np.tile(base, (len(rows), 1))
    mix(q, mid_, step(-0.10, 0.50, strand + belly * 0.5))
    mix(q, deep, step(-0.05, -0.80, strand + belly * 0.35) * 0.48)
    mix(q, light_, step(0.15, 0.95, strand * 0.75 + glow + 0.25 * belly) * 0.85)
    mix(q, shine, step(0.55, 1.20, strand * 0.75 + glow * 1.1 + 0.2 * belly + 0.2 * tip) * 0.75)
    mix(q, light_, tip * 0.35)
    mix(q, deep, root * 0.50 * (seed < 29))
    chin = (seed >= 30) & (seed < 40)
    fine = 0.75 * noise(np.column_stack([around * 0.034, t * 0.006, seed * 0.061]), 210, 15) + 0.65 * noise(np.column_stack([around * 0.034, t * 0.006, seed * 0.061]), 90, 16) + 0.15 * np.sin(around * 60)
    beard = np.tile([0.755, 0.715, 0.655], (len(rows), 1))
    mix(beard, [0.950, 0.925, 0.870], step(-0.05, 0.45, fine))
    mix(beard, [0.470, 0.405, 0.370], step(-0.10, -0.55, fine) * 0.7)
    q[chin] = beard[chin]
    # Moustache and brows keep some of their old brown; the moustache pales towards its ends.
    grey = np.tile([0.430, 0.335, 0.275], (len(rows), 1))
    mix(grey, [0.700, 0.615, 0.530], step(-0.1, 0.40, fine))
    mix(grey, [0.250, 0.180, 0.140], step(-0.05, -0.55, fine) * 0.7)
    mix(grey, [0.800, 0.750, 0.690], 0.90 * step(0.45, 0.90, t) * (seed == 40))
    q[seed >= 40] = grey[seed >= 40]
    q *= (0.80 + 0.32 * step(-0.5, 0.8, normal[rows, 1]))[:, None]
    c[rows] = q
    rows = np.flatnonzero(np.isin(kind, ("hair", "nape")))
    lane = np.column_stack([local[rows, 0] * 0.8, local[rows, 1] * 0.1, 0 * rows])
    c[rows] = np.array([0.625, 0.580, 0.545]) * (1 + 0.24 * np.sin(local[rows, 0] * 50 + 5 * noise(lane, 5, 23)) + 0.40 * noise(lane, 27, 22) + 0.15 * noise(lane, 11, 21))[:, None]
    c[kind == "under"] = [0.600, 0.550, 0.510]
    # Beard: short silver strands combed down and back.
    rows = np.flatnonzero(kind == "beard")
    p = h[rows]
    turn, v = local[rows, 0] / 57.3 * 0.12, p[:, 1]
    lean = turn + 0.35 * np.sign(turn) * np.abs(v - 0.05) * step(0.02, 0.08, np.abs(turn))
    lane = np.column_stack([lean, v * 0.10, 0 * v])
    fine = 0.75 * noise(lane, 210, 25) + 0.65 * noise(lane, 90, 26) + 0.35 * noise(lane, 30, 27) + 0.12 * np.sin(lean * 2 * np.pi / 0.0032)
    q = np.tile([0.745, 0.705, 0.645], (len(rows), 1))
    mix(q, [0.940, 0.915, 0.860], step(-0.05, 0.40, fine))
    mix(q, [0.440, 0.380, 0.350], step(-0.12, -0.55, fine) * 0.50)
    # Tufts: each is light along its back and shaded where the next one starts.
    tuft = np.sin(lean * 2 * np.pi / 0.0165 + 2.2 * np.sin(v * 105 + np.sign(turn)) + 5 * noise(lane, 22, 28))
    q *= (1.05 + 0.13 * tuft)[:, None]
    mix(q, [0.350, 0.280, 0.250], 0.5 * step(0.10, -0.02, local[rows, 1]))
    # The sideburn lies in the shade of the ear.
    mix(q, [0.600, 0.545, 0.500], 0.40 * step(60, 78, np.abs(local[rows, 0])))
    c[rows] = q
    return c


def cap_paint(target, out, where, normal, kind, local):
    rows = np.flatnonzero(kind == "cap")
    h = to_head(where[rows])
    turn = np.arctan2(h[:, 2], h[:, 0] - body.CAP_U)
    low = body.rim_v(turn)
    k = np.clip((h[:, 1] - low) / (body.CAP_TOP - low), 0, 1)
    c = cloth(target, (285, 215, 345, 300), RED, turn * 0.15, h[:, 1], where[rows], 0.8, 1)
    twill(c, turn * 0.16, h[:, 1], 0.12)
    panel_ = cloth(target, (470, 175, 530, 235), CREAM * 0.98, h[:, 2], h[:, 1], where[rows], 0.25, 2)
    twill(panel_, turn * 0.16, h[:, 1], 0.05)
    worn(panel_, where[rows], [0.52, 0.38, 0.27], 0.85, 71)
    # The pale front panel: wide at the peak, closing in an arch below the button.
    r = 0.152 * np.sqrt(np.clip(1 - k**body.DOME, 0.0, 1))
    half = 0.108 * np.clip(1 - (k / 0.80) ** 2.4, 0, 1) ** 0.55
    ahead = np.abs(turn) < np.pi / 2
    away = np.where(k < 0.80, (np.abs(turn) * r - half) * 0.75, 0.02)
    c += (panel_ - c) * (ahead * step(0.0008, -0.0008, away))[:, None]
    groove(c, away, 0.0020, 0.50, ahead)
    mix(c, RED * 1.35, ahead * 0.55 * np.exp(-(((away - 0.0034) / 0.0018) ** 2)))
    sewn(c, away - 0.0072, h[:, 1] + np.abs(turn) * 0.05, TAN, deep=0.22, on=ahead)
    sewn(c, away + 0.0060, h[:, 1] + np.abs(turn) * 0.05, TAN * 0.9, half=0.0012, deep=0.10, on=ahead & (k < 0.77))
    s = np.abs(turn) * r
    groove(c, s, 0.0020, 0.24, ahead & (k < 0.79))
    sewn(c, s - 0.0055, h[:, 1], TAN * 1.15, half=0.0013, deep=0.08, on=ahead & (k < 0.77))
    for d in (92, 138, 180):
        s = np.abs(np.abs(turn) - np.radians(d)) * r
        groove(c, s, 0.0024, 0.60, k < 0.96)
        mix(c, RED * 1.35, 0.35 * (k < 0.96) * np.exp(-(((s - 0.0040) / 0.0018) ** 2)))
        sewn(c, s - 0.0072, h[:, 1], TAN, deep=0.15, on=k < 0.94)
    sewn(c, h[:, 1] - low - 0.012, turn * 0.15, TAN, deep=0.15, on=np.abs(turn) > np.radians(44))
    for d in (72, 115, 160):
        q = np.hypot((np.abs(turn) - np.radians(d)) * r, (k - 0.70) * 0.16)
        mix(c, RED * 0.30, step(0.0040, 0.0028, q))
        mix(c, TAN * 0.8, 0.6 * np.exp(-(((q - 0.0056) / 0.0014) ** 2)))
    c *= (1 - 0.30 * step(0.016, 0.0, h[:, 1] - low))[:, None]
    worn(c, where[rows], [0.250, 0.070, 0.050], 0.45, 74, away > 0.004)
    worn(c, where[rows] + 0.3, [0.720, 0.330, 0.250], 0.16, 77, away > 0.004)
    out[rows] = c
    rows = np.flatnonzero(kind == "peak")
    a, d = local[rows].T
    p = where[rows]
    c = cloth(target, (480, 262, 560, 282), CREAM * [1.0, 0.985, 0.97], p[:, 2], p[:, 0], p, 0.5, 3)
    twill(c, p[:, 2], p[:, 0], 0.05)
    worn(c, p, [0.50, 0.36, 0.26], 0.75, 80)
    rim = (1 - d) * body.reach_at(a) + 0.0005
    edge = step(0.0085, 0.0070, rim)
    c += (RED * (1.05 + 0.3 * noise(p, 60, 9))[:, None] - c) * edge[:, None]
    groove(c, rim - 0.0085, 0.0018, 0.45)
    sewn(c, rim - 0.0140, a * 0.15, TAN * 0.9, deep=0.15)
    c *= (1 - 0.40 * step(0.10, 0.0, d))[:, None]
    out[rows] = c
    for part in ("lining", "band"):
        rows = np.flatnonzero(kind == part)
        a, d = local[rows].T
        p = where[rows]
        c = cloth(target, (420, 325, 480, 340), OLIVE * (0.72 if part == "lining" else 1.0), p[:, 2], p[:, 0], p, 0.5, 4)
        twill(c, p[:, 2], p[:, 0] + p[:, 1], 0.10)
        worn(c, p, OLIVE * 0.5, 0.5, 83)
        if part == "lining":
            for e in (0.30, 0.55, 0.80):
                sewn(c, (d - e) * 0.112, a * 0.17, OLIVE * 1.6, deep=0.20, on=np.abs(a) < 0.93)
            c *= (1 - 0.45 * step(0.5, 0.0, d))[:, None]
            c[d > 0.95] = RED * 0.8
        else:
            c *= (1 - 0.65 * step(0.30, 0.02, d))[:, None]
            sewn(c, (d - 0.80) * 0.03, a * 0.15, OLIVE * 1.7, deep=0.2)
        out[rows] = c
    rows = np.flatnonzero(kind == "button")
    out[rows] = RED * (1.35 + 0.3 * noise(where[rows], 60, 10))[:, None]


# ---------------------------------------------------------------- clothes
def dress_paint(target, where, normal, kind, local, padding):
    out = np.zeros((len(where), 3))
    rows_of = lambda *parts: np.flatnonzero(np.isin(kind, parts))

    # ---- shirt
    rows = rows_of("shirt")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0])
    y, z = p[:, 1], np.abs(p[:, 2])
    side = np.where(p[:, 0] > 0.03, z, np.abs(turn) * 0.155)
    c = plaid(side + 0.012, y + 0.010, p)
    drape = np.ones((len(rows), 3))
    folds(drape, p, turn * 5 + 26 * y, y * 30 - turn, 0.24, 45)
    c *= drape
    front = p[:, 0] > 0.02
    sewn(c, y - 0.614, side, TAN, deep=0.35, on=y < 0.68)
    c *= (1 - 0.35 * step(0.608, 0.602, y))[:, None]
    # Shade under the edges of the vest.
    c *= (1 - 0.55 * step(0.014, 0.0, body.open_at(y) - z) * front * (y > 0.68) - 0.55 * step(0.660, 0.684, y) * (~front | (z > 0.034)))[:, None]
    groove(c, z - 0.0185, 0.0035, 0.35, front & (y < 0.80))
    # Unbuttoned at the top: his throat between two dark edges.
    throat = z - 0.95 * (y - 0.914)
    bare = front & (y > 0.915)
    groove(c, throat, 0.0036, 0.40, bare)
    skin = flesh(p, 0.30) * (1 - 0.30 * step(-0.012, 0.0, throat))[:, None]
    c += (skin - c) * (bare * step(0.0012, -0.0012, throat))[:, None]
    out[rows] = c
    kind[rows[bare & (throat < 0)]] = "neck"

    rows = rows_of("sleeve")
    p = where[rows]
    s, v = local[rows].T
    m = len(body.SLEEVE) - 1
    # Straight across the round ends that lie inside.
    end = padding[rows] | (v * m < 1.0)
    c = plaid(np.where(end, p[:, 0], s * 0.480), np.where(end, p[:, 1], v * 0.400), p, 3)
    drape = np.ones((len(rows), 3))
    folds(drape, p, s * 2 * np.pi * 2 + v * 26, v * 9, 0.30, 47)
    c *= drape
    at = v * m
    at = np.where(padding[rows], 1.5, at)
    c *= (1 - 0.30 * np.exp(-(((at - 3.6) / 0.30) ** 2)) - 0.55 * np.exp(-(((at - 7.0) / 0.22) ** 2)) + 0.12 * np.exp(-(((at - 5.2) / 0.5) ** 2)))[:, None]
    cuff = at > body.CUFF
    sewn(c, (at - body.CUFF - 0.22) * 0.044, s * 0.4, TAN, deep=0.25)
    sewn(c, (at - body.CUFF - 0.88) * 0.044, s * 0.4, TAN, deep=0.25)
    # The cuff's slit and its brass stud on the outside.
    groove(c, (s - 0.22) * 0.40, 0.0022, 0.5, cuff)
    stud = np.hypot((s - 0.26) * 0.40, (at - body.CUFF - 0.55) * 0.044)
    mix(c, [0.10, 0.03, 0.02], cuff * 0.7 * step(0.0090, 0.0070, stud))
    mix(c, BRASS * 0.9, cuff * step(0.0066, 0.0056, stud))
    mix(c, [0.93, 0.84, 0.68], cuff * step(0.0030, 0.0012, np.hypot((s - 0.255) * 0.40, (at - body.CUFF - 0.50) * 0.044)))
    c *= (1 - 0.60 * step(9.05, 9.8, at))[:, None]
    worn(c, p, [0.300, 0.150, 0.110], 0.35, 90)
    out[rows] = c

    # ---- the vest: waxed brown cloth, greener on the shoulders
    rows = rows_of("vest", "binding", "strap")
    p, k = where[rows], kind[rows]
    y, z = p[:, 1], np.abs(p[:, 2])
    turn = np.arctan2(p[:, 2], p[:, 0] + 0.01)
    c = cloth(target, (330, 760, 375, 825), LEATHER * 1.0, turn * 0.15, y, p, 0.45, 6)
    mix(c, OLIVE * 0.80, 0.75 * step(0.900, 0.975, y + 0.03 * noise(p, 14, 91)) * (k != "strap"))
    mix(c, OLIVE * 0.62, 0.30 * step(-0.1, 0.4, noise(p, 9, 92)))
    twill(c, turn * 0.15, y, 0.08)
    worn(c, p, LEATHER * 2.0, 0.55, 93)
    worn(c, p + 0.5, LEATHER * 0.45, 0.45, 96)
    crack = np.abs(noise(p, 30, 161) + 0.5 * noise(p, 75, 162))
    c *= (1 - 0.14 * step(0.030, 0.008, crack) * step(-0.10, 0.20, noise(p, 11, 163)))[:, None]
    scrape = noise(np.column_stack([turn * 0.15 * 0.5 + y * 0.35, y * 1.6 - turn * 0.10, 0 * y]), 70, 164)
    mix(c, LEATHER * 1.9, 0.40 * step(0.30, 0.50, scrape))
    vest = k == "vest"
    front = p[:, 0] > 0.0
    fold = np.ones((len(rows), 3))
    folds(fold, p, turn * 4 - 22 * y, y * 26 + turn, 0.24, 57)
    c *= np.where(vest[:, None], fold, 1)
    edge = z - body.open_at(y)
    sewn(c, edge - 0.0085, y, TAN * 0.85, deep=0.25, on=vest & front)
    c *= (1 + 0.35 * np.exp(-(((edge - 0.0020) / 0.0025) ** 2)) * (vest & front))[:, None]
    sewn(c, y - 0.6930, turn * 0.15, TAN * 0.85, deep=0.35, on=vest)
    # Back: a yoke and a middle seam.
    sewn(c, y - 0.880 - 0.08 * z, turn * 0.15, TAN * 0.75, deep=0.45, on=vest & ~front)
    groove(c, z, 0.0026, 0.55, vest & ~front & (y < 0.88))
    sewn(c, z - 0.0065, y, TAN * 0.75, deep=0.1, on=vest & ~front & (y < 0.88))
    # Shade round the pockets.
    for mid, half in body.POCKETS:
        box = np.maximum(np.abs(z - mid) - half, np.abs(y - body.POCKET_Y) - body.POCKET_H)
        c *= (1 - 0.45 * step(0.012, 0.0, box) * (vest & front))[:, None]
    v = local[rows, 1]
    bind = k == "binding"
    sewn(c, (v - 0.40) * 0.05, local[rows, 0] * 0.09, TAN * 0.85, deep=0.35, on=bind)
    c *= (1 - bind * (0.55 * step(0.70, 1.0, v) - 0.12 * np.exp(-(((v - 0.62) / 0.09) ** 2))))[:, None]
    strap = k == "strap"
    x = np.abs(local[rows, 0])
    sewn(c, (x - 0.76) * 0.0205, y, TAN * 0.9, deep=0.3, on=strap)
    c *= np.where(strap, 1.12 - 0.40 * step(0.90, 1.0, x), 1)[:, None]
    out[rows] = c

    quads = {"0": [(385, 717), (444, 718), (444, 872), (388, 868)], "1": [(448, 714), (500, 714), (503, 868), (450, 873)]}
    flaps = {"0": [(385, 715), (444, 716), (443, 778), (387, 776)], "1": [(448, 712), (500, 712), (500, 775), (450, 777)]}
    for i in "01":
        for part, quad in (("pouch" + i, quads[i]), ("flap" + i, flaps[i])):
            rows = rows_of(part)
            x, y = local[rows].T
            # The right side's outer edge lies left in the picture.
            c = warp(target, quad, 0.5 - 0.47 * np.clip(x, -1, 1), 0.5 - 0.47 * np.clip(y, -1, 1)) * 1.12
            rim = np.maximum(np.abs(x), np.abs(y))
            c *= (1 - 0.45 * step(1.01, 1.08, rim))[:, None]
            if part.startswith("pouch"):
                c = c * 0.45 + (c @ LUMA)[:, None] / 0.22 * OLIVE * 0.80 * 0.55
                c *= (1 - 0.40 * step(-0.02, 0.18, y))[:, None]
            out[rows] = c

    rows = rows_of("buckle")
    x, y = local[rows].T
    p = where[rows]
    k = np.maximum(np.abs(x), np.abs(y))
    c = BRASS * (1.0 + 0.35 * noise(p, 40, 98) + 0.30 * noise(p, 120, 99))[:, None]
    mix(c, [0.960, 0.830, 0.560], 0.80 * np.exp(-(((k - 0.92) / 0.05) ** 2)) * step(-0.6, 0.6, y - 0.3 * x))
    mix(c, [0.300, 0.190, 0.090], 0.70 * step(0.80, 0.72, k) + 0.75 * step(1.0, 1.04, k))
    out[rows] = c

    rows = rows_of("zip")
    x, y = local[rows].T
    p = where[rows]
    tooth = np.sin(y * 2 * np.pi / 0.0088 + np.where(x > 0, np.pi, 0))
    c = BRASS * (0.92 + 0.45 * step(-0.3, 0.5, tooth) - 0.55 * step(-0.2, -0.7, tooth))[:, None] * (1 + 0.3 * noise(p, 70, 101))[:, None]
    c[np.abs(x) > 0.80] = CLOTH * 0.45
    c *= (1 - 0.75 * step(0.10, 0.04, np.abs(x)))[:, None]
    c *= (1 - 0.35 * step(0.55, 0.80, np.abs(x)))[:, None]
    out[rows] = c
    rows = rows_of("pull")
    x, y = local[rows].T
    c = BRASS * (1.05 + 0.25 * y + 0.2 * noise(where[rows], 80, 102))[:, None]
    mix(c, [0.16, 0.08, 0.04], step(1.1, 0.9, np.maximum(np.abs(x) / 0.40, np.abs(y + 0.30) / 0.36)))
    groove(c, np.maximum(np.abs(x), np.abs(y)) - 0.95, 0.08, 0.4)
    out[rows] = c
    rows = rows_of("placket")
    x, y = local[rows].T
    p = where[rows]
    c = plaid(x * 0.0145 + 0.030, y + 0.018, p, 5) * 1.06
    sewn(c, (np.abs(x) - 0.68) * 0.0145, y, TAN * 0.9, half=0.0012, deep=0.25)
    c *= (1 - 0.45 * step(0.88, 1.0, np.abs(x)))[:, None]
    out[rows] = c
    rows = rows_of("stud")
    x, y = local[rows].T
    k = np.hypot(x, y)
    c = np.tile([0.660, 0.560, 0.460], (len(rows), 1)) * (1 - 0.35 * line(k, 0.62, 0.12) - 0.5 * step(0.90, 1.0, k))[:, None]
    mix(c, [0.98, 0.93, 0.84], np.exp(-(((x + 0.25) / 0.28) ** 2) - ((y - 0.35) / 0.25) ** 2))
    out[rows] = c

    rows = rows_of("collar")
    p = where[rows]
    s, v = local[rows].T
    a = np.abs(s)
    c = cloth(target, (405, 560, 455, 600), LINEN, s * 0.36, v * 0.14, p, 0.8, 7)
    twill(c, s * 0.36, v * 0.14, 0.07, 0.0060)
    sewn(c, np.where(v > 0.34, (v - 0.690) * 0.12, 1), a * 0.36, np.array([0.50, 0.38, 0.31]), deep=0.15)
    sewn(c, np.where((v > 0.28) & (v < 0.70), (0.955 - a) * 0.36, 1), v * 0.25, np.array([0.50, 0.38, 0.31]), deep=0.15)
    c *= (1 - 0.22 * step(0.27, 0.05, v))[:, None]
    worn(c, p, [0.500, 0.390, 0.310], 0.42, 104)
    mix(c, [0.480, 0.360, 0.280], 0.45 * step(0.66, 0.75, v + 0.04 * noise(p, 40, 107)))
    c[v > 0.80] *= 0.50
    out[rows] = c

    # ---- jeans
    sheet = denim_folds(target)
    rows = rows_of("leg", "seat", "tear", "cargo", "lid")
    p, n, k = where[rows], normal[rows], kind[rows]
    # The left thigh borrows the right one's paint; the tear on it carries on from there.
    flip = np.where((k == "tear")[:, None], [1, 1, -1], 1)
    p, n = p * flip, n * flip
    y = p[:, 1]
    row = np.array(body.LEG[:-1])[::-1]
    cx, cz = np.interp(y, row[:, 0], row[:, 1]), np.interp(y, row[:, 0], row[:, 2])
    z = np.abs(p[:, 2])
    seat = k == "seat"
    turn = np.where(seat, np.arctan2(p[:, 2], p[:, 0]), np.arctan2(z - cz, p[:, 0] - cx))
    c = cloth(target, (330, 1160, 430, 1240), DENIM, turn * 0.10, y, p, 0.7, 14)
    hold = lambda q: [body.leg_weights(r, "R" if r[2] > 0 else "L") for r in q]
    leg = np.isin(k, ("leg", "tear"))
    lit = np.flatnonzero(leg)
    c[lit] *= np.exp(0.95 * shade(sheet, p[lit], n[lit], hold) * step(0.33, 0.42, y[lit]) * (0.35 + 0.65 * step(-0.3, 0.3, np.cos(turn[lit]))))[:, None]
    drape = np.ones((len(rows), 3))
    folds(drape, p, turn * 1.2 + y * 70, turn * 2 - y * 14, 0.26, 51)
    c *= np.where((leg & (y < 0.42))[:, None], drape, 1)
    # Slack creases drawn across the thigh from the hip and the crotch.
    drape = np.ones((len(rows), 3))
    folds(drape, p, turn * 1.7 - y * 46, turn * 1.3 + y * 20, 0.24, 54)
    c *= np.where((leg & (y >= 0.42))[:, None], drape, 1)
    back = body.roll(y - body.sag(turn, y))
    c *= np.where(leg, np.clip(1 + 0.24 * np.maximum(back, 0) - 0.55 * np.maximum(-back, 0) ** 1.4 + 12 * body.crease(turn, y), 0.50, 1.28), 1)[:, None]
    # Worn pale on the thighs and knees, brown dust low down.
    mix(c, [0.350, 0.415, 0.500], leg * 0.62 * step(0.2, 1.0, np.cos(turn)) * (np.exp(-(((y - 0.46) / 0.08) ** 2)) + np.exp(-(((y - 0.31) / 0.05) ** 2))) * np.clip(0.8 + 1.2 * noise(p, 30, 53), 0, 1))
    worn(c, p, [0.400, 0.310, 0.245], 0.55, 108, step(0.66, 0.22, y))
    worn(c, p + 0.4, DENIM * 0.60, 0.18, 111)
    warp_ = noise(np.column_stack([turn * 0.10, y * 0.10, 0 * y]), 210, 165) + 0.6 * noise(np.column_stack([turn * 0.10, y * 0.16, 0 * y + 3]), 420, 166)
    c *= (1 + 0.14 * np.clip(warp_, -0.35, 0.45))[:, None]
    scar = noise(np.column_stack([turn * 0.10 * 0.6 + y * 0.2, y * 1.5, 0 * y]), 62, 167)
    mix(c, [0.560, 0.600, 0.680], 0.30 * step(0.30, 0.44, scar))
    worn(c, p + 0.9, [0.330, 0.390, 0.500], 0.22, 119, leg)
    twill(c, turn * 0.10, y, 0.22, 0.0125)
    out_ = (turn - np.radians(97)) * 0.10
    sewn(c, out_, y, TAN, half=0.0014, deep=0.55, on=leg)
    sewn(c, out_ - 0.0070, y, TAN, half=0.0012, deep=0.10, on=leg)
    groove(c, (turn + np.radians(92)) * 0.10, 0.0026, 0.5, leg)
    near = (np.cos(turn) > 0) & (y > 0.545) & (k != "cargo") & (k != "lid")
    sewn(c, z - 0.030 + 0.9 * np.clip(0.575 - y, 0, 1), y, TAN, deep=0.12, on=near & (p[:, 2] > 0))
    groove(c, p[:, 2], 0.0030, 0.6, y > 0.50)
    sewn(c, y - 0.2010, turn * 0.10, TAN, deep=0.25, on=leg)
    c *= (1 - 0.35 * step(0.193, 0.183, y) * leg - 0.45 * step(0.590, 0.612, y))[:, None]
    c[(k == "leg") & (local[rows, 1] < 0.170)] = [0.050, 0.055, 0.080]
    # A tear with frayed white threads on the left thigh.
    x, h_ = (local[rows, 0] + 0.30) * 0.11, y - 0.514
    # Torn straight along the weave above, hanging in ragged tongues below.
    u_ = x / 0.027
    over = 0.0035 + 0.0020 * np.sin(u_ * 5 + 0.6) - 0.10 * x
    under_ = -0.0125 * np.clip(1 - np.abs(u_ + 0.25) / 1.15, 0, 1) + 0.0042 * np.abs((u_ * 2.6 + 0.3) % 1 - 0.5) * 2
    inside = np.minimum(over - h_, h_ - under_) + 0.0025 * noise(p, 150, 114)
    inside = np.where(np.abs(u_) < 1, inside, -0.02)
    on = k == "tear"
    mix(c, [0.640, 0.610, 0.600], on * 0.85 * step(-0.0045, -0.0010, inside) * np.clip(0.75 + 1.3 * noise(np.column_stack([x * 3, h_ * 0.4, 0 * x]), 260, 120), 0, 1))
    mix(c, [0.400, 0.190, 0.130], on * step(-0.0002, 0.0012, inside))
    mix(c, [0.075, 0.045, 0.045], on * step(0.0, 0.0012, inside) * step(0.0065, 0.0025, over - h_))
    # White weft threads still span it.
    mix(c, [0.700, 0.670, 0.640], on * step(0.0, 0.0010, inside) * 0.8 * step(0.0011, 0.0006, np.abs((h_ + 0.12 * x + 0.0006 * np.sin(u_ * 9)) % 0.0056 - 0.0028)))
    # The cargo pocket: double stitched, its flap casting a shade.
    for part in ("cargo", "lid"):
        on = k == part
        x, w_ = local[rows].T
        half, high = 0.066, 0.061 if part == "cargo" else 0.029
        rim = np.minimum((1 - np.abs(x)) * half, (1 + w_) * high if part == "cargo" else (1 - np.abs(w_)) * high)
        c *= np.where(on, 1.10 - 0.45 * step(0.0045, 0.0, rim) + 0.20 * np.exp(-(((rim - 0.0065) / 0.0025) ** 2)), 1)[:, None]
        sewn(c, rim - 0.0085, x * half + w_ * high, TAN, deep=0.30, on=on)
        sewn(c, rim - 0.0150, x * half + w_ * high, TAN, deep=0.10, on=on & (part == "cargo"))
        if part == "cargo":
            c *= (1 - 0.50 * on * step(0.45, 0.75, w_))[:, None]
            for q in (-0.33, 0.33):
                groove(c, (x - q) * half, 0.0024, 0.35, on)
                mix(c, DENIM * 1.7, on * 0.35 * np.exp(-((((x - q) * half - 0.004) / 0.002) ** 2)))
        mix(c, [0.400, 0.450, 0.600], on * 0.35 * step(0.10, 0.45, noise(p, 24, 116) + 0.5 * noise(p, 70, 117)))
    out[rows] = c

    rows = rows_of("bandage")
    p = where[rows]
    a, y = local[rows].T
    c = cloth(target, (520, 1235, 620, 1262), PALE, a * 0.105, y, p, 0.9, 21)
    twill(c, a * 0.105, y, 0.08, 0.0060)
    drape = np.ones((len(rows), 3))
    folds(drape, p, a * 1.0 + y * 130, a * 3 - y * 40, 0.20, 63)
    c *= drape
    sewn(c, y - 0.2300, a * 0.105, np.array([0.30, 0.34, 0.40]), deep=0.2)
    sewn(c, y - 0.2850, a * 0.105, np.array([0.30, 0.34, 0.40]), deep=0.2)
    worn(c, p, [0.470, 0.370, 0.290], 0.45, 118)
    out[rows] = c
    boot_paint(target, out, where, normal, kind, local)
    return out


def boot_paint(target, out, where, normal, kind, local):
    rows = np.flatnonzero(np.isin(kind, BOOT))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.004
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    grain = 0.30 * noise(p, 34, 31) + 0.24 * noise(p, 90, 32) + 0.18 * noise(p, 160, 33)
    c = HIDE * (1 + 1.0 * grain)[:, None]
    up = k == "upper"
    # Scuffed bare over the toe.
    toe = np.hypot((a - 0.110) / 0.085, w / 0.082)
    mix(c, [0.640, 0.480, 0.345], up * 0.62 * step(1.15, 0.30, toe) * step(0.070, 0.115, y) * np.clip(0.85 + 1.1 * noise(p, 26, 34), 0, 1))
    scuff = noise(p, 45, 35) + 0.8 * noise(p, 130, 36)
    mix(c, [0.700, 0.500, 0.350], up * step(0.20, 0.70, scuff) * 0.45)
    mix(c, [0.180, 0.100, 0.060], up * step(-0.20, -0.65, scuff) * 0.55)
    mix(c, [0.130, 0.075, 0.045], up * 0.60 * step(1.2, 0.5, toe) * step(0.28, 0.46, noise(np.column_stack([a * 0.5 + w * 0.3, w * 1.6 - a * 0.4, y]), 60, 38)))
    mix(c, [0.800, 0.610, 0.440], up * 0.20 * np.exp(-(((a - 0.128) / 0.024) ** 2) - (w / 0.040) ** 2) * step(0.090, 0.115, y))
    c *= (1 - 0.50 * up * step(0.078, 0.056, y))[:, None]
    thread = np.array([0.660, 0.480, 0.290])
    # The toe cap ends in a curved double seam, the vamp in the lace stays.
    ahead = np.interp(y, [f[0] for f in body.FRONT], [f[1] for f in body.FRONT])
    cap = a - 0.062 - 5.5 * w**2
    low = up & (y < 0.142) & (y > 0.064)
    groove(c, cap, 0.0030, 0.60, low)
    sewn(c, cap - 0.0070, w + y, thread, deep=0.12, on=low)
    zone = up & (a > ahead - 0.060) & (y > 0.1305)
    gap = np.abs(w) - 0.0185
    c *= (1 - 0.45 * zone * step(0.002, -0.002, gap))[:, None]
    groove(c, gap, 0.0024, 0.60, zone)
    stay = np.abs(w) - 0.0440
    sewn(c, stay, y, thread, on=up & (y > 0.122) & (a > 0.0))
    for h in (0.136, 0.152, 0.168, 0.184):
        r = np.hypot(np.abs(w) - 0.0320, (y - h - 0.004) * 1.1)
        mix(c, BRASS * 1.05, zone * np.exp(-(((r - 0.0056) / 0.0019) ** 2)))
        mix(c, [0.05, 0.03, 0.02], zone * step(0.0040, 0.0028, r))
    back = up & (a < 0.02)
    sewn(c, a + 0.062 - 0.35 * (y - 0.10), y, thread, deep=0.5, on=up & (np.abs(w) > 0.02) & (y > 0.064))
    sewn(c, y - 0.176, a + w, thread, deep=0.45, on=back)
    crease = np.sin((y + 0.5 * a) * 2 * np.pi / 0.019 + 5 * noise(p, 14, 37))
    c *= (1 + 0.13 * crease * (up & (a > 0.0) & (a < 0.095) & (y > 0.100)))[:, None]
    # Lugged sole: a welt with thick stitches, grooves over dusty blocks.
    sole = k == "sole"
    turn, v = local[rows].T
    q = np.array([0.330, 0.240, 0.180]) * (1 + 1.0 * grain)[:, None]
    arc = turn * 0.13
    groove(q, y - 0.0405, 0.0026, 0.65)
    mix(q, [0.520, 0.390, 0.290], 0.55 * np.exp(-(((y - 0.0355) / 0.0028) ** 2)) + 0.45 * np.exp(-(((y - 0.0520) / 0.0022) ** 2)))
    sewn(q, y - 0.0475, arc, thread * 1.1, half=0.0019, pitch=0.0125, deep=0.25)
    mix(q, [0.500, 0.370, 0.270], 0.35 * step(0.0, 0.5, noise(p, 26, 96) + 0.5 * noise(p, 80, 97)))
    q *= (1 - 0.45 * step(0.0, 0.0155, y) * step(0.0175, 0.0155, y) * step(0.5, 0.2, np.abs(normal[rows][:, 1])) * 0)[:, None]
    q[normal[rows][:, 1] < -0.5] *= 0.40
    c[sole] = q[sole]
    lace = k == "lace"
    c[lace] = (np.array([0.500, 0.390, 0.280]) * (1 + 0.45 * noise(p, 150, 90) + 0.22 * np.sin((a + w + y) * 2 * np.pi / 0.0045))[:, None])[lace]
    out[rows] = c


def hand_paint(out, where, normal, kind, local):
    rows = np.flatnonzero(np.isin(kind, ("hand", "finger")))
    p, k = where[rows], kind[rows]
    u, v = local[rows].T
    _, wrist, d, thumb, back = body.hand_frame(1)
    q = (p - wrist) / body.HAND
    t, a, o = q @ d, q @ thumb, normal[rows] @ back
    c = flesh(p, 0.06)
    rose = np.array([0.80, 0.37, 0.29])
    palm = k == "hand"
    # Knuckles and finger tips are rosy; the palm has its three lines.
    for x in (0.0330, 0.0112, -0.0112, -0.0322):
        mix(c, rose, palm * step(0.0, 0.5, o) * 0.45 * np.exp(-(((a - x) / 0.008) ** 2) - ((t - 0.066) / 0.010) ** 2))
    inner = palm * step(0.1, -0.4, o)
    mix(c, rose, inner * 0.22)
    for r0, half in ((0.034, 0.0016), (0.047, 0.0013)):
        r = np.hypot(t - 0.012, a - 0.040)
        groove(c, r - r0, half, 0.22, inner > 0.5)
    finger = k == "finger"
    is_thumb = finger & (u > 7.5)
    mix(c, rose, finger * 0.40 * step(0.72, 1.0, v))
    for e in (0.30, 0.58):
        groove(c, v - e, 0.030, 0.17, finger & ~is_thumb)
    groove(c, v - 0.55, 0.020, 0.18, is_thumb)
    # Nails: on the back of the fingers, on the outside of the thumb.
    turn = (u % 2) * 2 * np.pi
    turn = (turn + np.pi) % (2 * np.pi) - np.pi
    far = np.hypot(turn / 0.80, (v - 0.86) / 0.13)
    mix(c, [0.60, 0.29, 0.22], finger * step(1.25, 1.02, far) * 0.75)
    mix(c, [0.90, 0.62, 0.52], finger * step(1.02, 0.86, far))
    mix(c, [0.98, 0.80, 0.70], finger * step(1.0, 0.8, far) * 0.6 * np.exp(-(((turn + 0.15) / 0.22) ** 2)))
    # Dark between the fingers, and between the knuckles they grow from.
    mix(c, [0.47, 0.21, 0.14], finger * ~is_thumb * 0.42 * step(0.62, 1.0, np.abs(np.sin(turn))) * step(1.0, 0.75, v))
    for x in (0.0222, 0.0, -0.0220):
        mix(c, [0.52, 0.25, 0.17], palm * 0.35 * np.exp(-(((a - x) / 0.0032) ** 2)) * step(0.046, 0.070, t))
    # Hard-working hands: creased, dusty.
    grime = noise(p, 26, 141) + 0.6 * noise(p, 80, 142)
    mix(c, [0.50, 0.28, 0.19], 0.32 * step(0.10, 0.55, grime))
    out[rows] = c


# What the bench's midday light shows for each paint value.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.03, 0.07, 0.14, 0.22, 0.34, 0.43, 0.54, 0.65, 0.81, 1.0]


def grade(c):
    """Paint that comes out as the picture once the game's light is on it."""
    return np.interp(c, SHOWN, PAINT)


SOFT = {"shirt": 0.70, "vest": 0.65, "binding": 0.6, "sleeve": 0.65, "collar": 0.6, "cap": 0.55, "peak": 0.55, "leg": 0.70, "seat": 0.8, "cargo": 0.55, "lid": 0.55, "zip": 0.5, "buckle": 0.3, "strap": 0.5, "stud": 0.3, "pull": 0.3, "button": 0.5, "beard": 0.30, "lock": 0.50,
        "pouch0": 0.35, "pouch1": 0.35, "flap0": 0.25, "flap1": 0.25, "bandage": 0.6, "tear": 0.6, "band": 0.7}


def near_tier(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(b.n)), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    padding = kind == "padding"
    kind[padding] = "sleeve"
    # Coordinates that wrap once round a tube: finish the seam face on its own side.
    tri = b.local[b.f[face]][:, :, 0]
    lift = tri + (tri < tri.max(1, keepdims=True) - 0.5)
    seam = np.isin(kind, ("lock", "sleeve", "finger")) & (np.ptp(tri, axis=1) > 0.5)
    local[seam, 0] = (lift[seam] * bary[seam]).sum(1)
    # Bearings are measured in turns of 2 pi.
    lift = tri + 2 * np.pi * (tri < tri.max(1, keepdims=True) - np.pi)
    seam = np.isin(kind, ("binding", "leg", "seat", "bandage", "sole", "upper")) & (np.ptp(tri, axis=1) > np.pi)
    local[seam, 0] = (lift[seam] * bary[seam]).sum(1)
    out = dress_paint(target, where, normal, kind, local, padding)
    cap_paint(target, out, where, normal, kind, local)
    hand_paint(out, where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(h[hairy], local[hairy], kind[hairy], normal[hairy])
    rows = np.flatnonzero(kind == "wound")
    p, far = where[rows], np.hypot(*local[rows].T)
    wild = far + 0.30 * noise(p, 60, 113)
    c = np.tile([0.56, 0.060, 0.060], (len(p), 1)) * (0.9 + 1.0 * noise(p, 70, 112))[:, None]
    mix(c, [0.25, 0.015, 0.020], 0.85 * step(0.62, 0.95, wild))
    mix(c, [0.30, 0.020, 0.025], 0.7 * np.exp(-(((wild - 0.38) / 0.09) ** 2)))
    mix(c, [0.86, 0.77, 0.62], step(0.33, 0.27, far))
    mix(c, [0.34, 0.07, 0.06], step(0.16, 0.10, far))
    out[rows] = c
    rows = np.flatnonzero(kind == "neck")
    # The tone of his chin runs down into the collar without a step.
    p = where[rows]
    c = flesh(p, 0.0)
    mix(c, [0.60, 0.30, 0.19], 0.35 + 0.25 * step(1.02, 1.07, p[:, 1]))
    # On the shirt's sheet the game adds none of the warmth it gives his skin.
    c[b.part[b.f[face]][rows, 0] == "shirt"] *= [1.29, 1.22, 1.13]
    out[rows] = c
    rows = np.flatnonzero(kind == "ear")
    q = h[rows]
    c = flesh(q, 0.20)
    cup = np.hypot((q[:, 0] - body.EAR_U + 0.002) / 0.019, (q[:, 1] - body.EAR_V) / 0.029)
    mix(c, [0.58, 0.25, 0.18], step(1.10, 0.40, cup) * 0.65)
    mix(c, [0.55, 0.25, 0.18], np.exp(-(((cup - 1.18) / 0.14) ** 2)) * 0.50)
    mix(c, [0.76, 0.42, 0.31], np.exp(-(((cup - 0.62) / 0.13) ** 2)) * (q[:, 0] < body.EAR_U + 0.008) * 0.6)
    mix(c, [0.90, 0.58, 0.44], np.exp(-(((cup - 1.55) / 0.22) ** 2)) * 0.5)
    out[rows] = c
    rows = np.flatnonzero(kind == "face")
    fear = out.copy()
    out[rows], fear[rows] = face_paint(h[rows], False, 0), face_paint(h[rows], True, 0)
    light = 0.46 + 0.62 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    light = np.minimum(light, 1.05)
    # The round head of the sleeve and the shirt behind it lie covered only while the arm hangs.
    light[padding | (kind == "sleeve") & (local[:, 1] < 1.9 / (len(body.SLEEVE) - 1))] = 0.90
    soft = np.array([SOFT.get(x, 0.60 if x in SKIN else 0.75 if x in HAIR else 0.80) for x in np.unique(kind)])[np.unique(kind, return_inverse=True)[1]]
    light = 1 - (1 - light) * soft
    light[np.isin(kind, ("wound", "under"))] = 1.0
    # The collar hides the throat from the sky, not from the eye.
    light[kind == "neck"] = 0.75 + 0.25 * light[kind == "neck"]
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings and inner edges stay out of the far tiers, which would smear them over the outside.
    hidden = padding | (kind == "sleeve") & (local[:, 1] > 9.1 / (len(body.SLEEVE) - 1)) | (kind == "leg") & (local[:, 1] < 0.178) | (kind == "collar") & ((local[:, 1] > 0.78) | (local[:, 1] < 0.28))
    # So do the sides of the pockets and what lies below them.
    hidden |= np.isin(kind, ("pouch0", "pouch1", "flap0", "flap1")) & (np.abs(local).max(1) > 1.0)
    for mid, half in body.POCKETS:
        hidden |= (kind == "vest") & (where[:, 0] > 0) & (np.abs(np.abs(where[:, 2]) - mid) < half + 0.008) & (np.abs(where[:, 1] - body.POCKET_Y) < body.POCKET_H + 0.006)
    return used, where, normal, kind, tone(out), tone(fear), np.where(hidden, "none", kind)


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "hand", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


FAMILY = {"finger": "hand", "lock": "hair", "button": "cap", "band": "none", "vest": "shirt", "binding": "none", "strap": "shirt", "buckle": "shirt", "pouch0": "shirt", "pouch1": "shirt", "flap0": "shirt", "flap1": "shirt", "placket": "shirt", "zip": "shirt", "stud": "none", "pull": "none", "seat": "leg", "cargo": "leg", "lid": "leg", "tear": "none", "sole": "upper", "lace": "upper", "under": "none", "plug": "none", "nape": "none", "wound": "none"}
SHARED = ("wound", "sleeve", "hand", "finger", "leg", "cargo", "lid", "sole", "upper", "lace", "ear", "lock", "shirt", "vest", "strap", "buckle", "pouch0", "pouch1", "flap0", "flap1")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(b.n))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k = near
    # The beard is no part of the hair here, its tufts are.
    lower = (k == "lock") & (to_head(p)[:, 0] > 0.0) & (to_head(p)[:, 1] < 0.085)
    k = np.where(lower | ((k == "lock") & (to_head(p)[:, 0] > 0.06)), "none", k)
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    names = FAMILY | ({"collar": "none"} if b.lod == 2 else {})
    family = lambda a: np.array([names.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        if not len(his):
            continue
        his = his[:: max(1, len(his) // 150000)]
        turn = 0.03 if part in ("shirt", "leg") else 0.06
        _, i = cKDTree(np.c_[p[his], n[his] * turn]).query(np.c_[where[mine], normal[mine] * turn], k=(60 if part == "hair" else 8) if b.lod == 1 else 20)
        out[mine] = colour[his][i].mean(1)
        if part == "hair":
            # The locks as they are seen from outside: of the points in one direction the outermost show, gaps stay dark.
            mid = np.array([body.HAIR_U, 0.120, 0.0])
            a, d = to_head(where[mine]) - mid, to_head(p[his]) - mid
            far = np.linalg.norm(d, axis=1)
            _, i = cKDTree(d / far[:, None]).query(unit(a), k=24)
            w = np.exp((far[i] - far[i].max(1, keepdims=True)) / 0.004)
            seen = (colour[his][i] * w[:, :, None]).sum(1) / w.sum(1, keepdims=True)
            # Silver, not skin: on one plain facet the warm light would tint it.
            seen += ((seen @ LUMA)[:, None] * [1.0, 1.0, 1.02] - seen) * 0.7
            out[mine] = np.clip(seen * 1.10, 0, 1)
    out[kind == "under"] = grade(np.array([0.330, 0.285, 0.265]))
    # The open throat between the collar's points; the farthest body wears its collar as a pale rim.
    y, z = where[:, 1], np.abs(where[:, 2])
    trunk_ = (kind == "shirt") & (y > 0.914)
    out[trunk_ & (where[:, 0] > -0.06) & (z < 0.95 * (y - 0.914))] = grade(np.array([0.640, 0.370, 0.260]))
    kind[trunk_ & (where[:, 0] > -0.06) & (z < 0.95 * (y - 0.914))] = "neck"
    if b.lod == 2:
        out[trunk_ & (y > 0.982) & (z > 0.95 * (y - 0.914))] = grade(LINEN)
        out[trunk_ & (y > 0.982) & (where[:, 0] < 0)] = grade(LINEN * 0.95)
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind


def rotten(colour, xyz, where, kind, bare):
    """Grey-green skin with a torn red mask from his eyes to his chin, worn cloth with grime and old blood."""
    p = where
    sick = colour * [0.86, 0.82, 0.77]
    ground = np.array([0.440, 0.565, 0.420])
    mottle = 1 + 0.34 * noise(p, 13, 121) + 0.26 * noise(p, 41, 122) + 0.08 * noise(p, 120, 123)
    for part in np.unique(kind[bare]):
        rows = np.flatnonzero(kind == part)
        shade = 1.0 if part == "face" else np.clip((colour[rows] @ LUMA) / np.median(colour[rows] @ LUMA), 0.5, 1.2) * (0.86 if part in ("hand", "finger") else 0.94)
        sick[rows] = ground * (mottle[rows] * shade)[:, None]
    # Dark veins and bruises under the skin.
    vein = np.abs(noise(p, 19, 151) + 0.35 * noise(p, 47, 152))
    mix(sick, [0.235, 0.245, 0.270], bare * 0.80 * step(0.045, 0.010, vein) * step(-0.05, 0.25, noise(p, 9, 153)))
    mix(sick, [0.36, 0.25, 0.27], bare * (0.75 - 0.35 * np.isin(kind, ("hand", "finger"))) * step(0.16, 0.50, noise(p, 8, 154) + 0.3 * noise(p, 40, 157)))
    # Open sores.
    sore = noise(p, 24, 171) + 0.55 * noise(p, 66, 172)
    mix(sick, [0.400, 0.170, 0.150], bare * 0.60 * step(0.30, 0.42, sore))
    mix(sick, [0.230, 0.050, 0.050], bare * 0.75 * step(0.42, 0.50, sore))
    mix(sick, [0.43, 0.40, 0.36], bare * 0.45 * step(0.05, 0.50, noise(p, 17, 124) + 0.5 * noise(p, 52, 125)))

    # Old blood and dirt on what he wears: heavy on cuffs, hems and shoes, spattered from the mouth down.
    gear = ~bare & ~np.isin(kind, HAIR) & (kind != "wound")
    y = p[:, 1]
    rough = noise(p, 11, 126) + 0.55 * noise(p, 31, 127) + 0.30 * noise(p, 88, 128)
    cuff = np.isin(kind, ("sleeve",)) * step(0.760, 0.650, y)
    shoe = np.isin(kind, BOOT)
    low = 0.30 * cuff + 0.12 * (kind == "shirt") * step(0.70, 0.60, y) + shoe * (0.10 + 0.12 * step(0.09, 0.0, y)) + 0.10 * np.isin(kind, ("leg", "seat", "cargo", "lid", "bandage"))
    mix(sick, [0.200, 0.205, 0.140], gear * 0.74 * step(0.15, 0.44, rough + low))
    fresh = np.array([0.300, 0.030, 0.035])
    # Torn hems: dark bites out of the edges with frayed threads round them.
    hem = np.where(kind == "sleeve", 0.052 * step(0.700, 0.640, y), np.where(kind == "shirt", 0.040 * step(0.650, 0.604, y), np.where(np.isin(kind, ("leg",)), 0.050 * step(0.250, 0.182, y), -1.0)))
    tear = noise(p, 26, 155) + 0.45 * noise(p, 70, 156) + hem * 8 - 0.42
    mix(sick, [0.520, 0.470, 0.380], (hem > 0) * 0.55 * step(-0.075, -0.02, tear))
    mix(sick, [0.055, 0.035, 0.035], (hem > 0) * 0.92 * step(-0.01, 0.025, tear))
    chest = np.isin(kind, ("shirt", "vest", "zip", "placket", "stud", "strap", "collar")) & (p[:, 0] > -0.03)
    drip = chest * 0.27 * np.exp(-((p[:, 2] / 0.075) ** 2)) * step(0.72, 0.96, y)
    blot = noise(p, 14, 131) + 0.55 * noise(p, 37, 132) + 0.30 * noise(p, 95, 133)
    mix(sick, [0.215, 0.028, 0.034], gear * 0.86 * step(0.36, 0.47, blot + drip + 0.05 * shoe))
    # Droplets, thick near the large stains.
    drop = noise(p, 105, 134) + 0.35 * noise(p, 210, 135)
    mix(sick, fresh, gear * 0.85 * step(0.40, 0.46, drop + 0.30 * np.clip(blot + drip, -0.2, 0.4)))

    # The same landmarks as in infectedLandmarks.json: eyes in his own sockets, the snarl under his nose.
    x, high, side = xyz.T
    h, u = (high - J["head"][1] / TALL - CHIN) / WINDOW, np.abs(side) / 0.075
    head = to_head(where)
    v, a = head[:, 1], np.abs(head[:, 2])
    face = (kind == "face") & (x > 0.0)
    ragged = 0.022 * noise(p, 38, 136) + 0.012 * noise(p, 95, 137) + 0.004 * np.sin(head[:, 2] * 420 + 9 * noise(p, 30, 138))
    wide = np.interp(v, [0.000, 0.030, 0.050, 0.068, 0.085, 0.100, 0.115, 0.130, 0.148, 0.160, 0.170, 0.176], [0.040, 0.050, 0.056, 0.058, 0.056, 0.060, 0.072, 0.086, 0.080, 0.058, 0.018, -0.030])
    mask = face * step(0.026, -0.022, a - wide - 1.5 * ragged)
    nose = np.exp(-((a / 0.019) ** 4) - ((v - 0.101) / 0.015) ** 4)
    mask *= (1 - 0.92 * nose)
    red = np.array([0.560, 0.062, 0.062]) * (1 + 0.7 * noise(p, 44, 139) + 0.4 * noise(p, 130, 140))[:, None]
    sick += (red - sick) * (mask * (0.66 - 0.45 * step(-0.15, 0.35, noise(p, 26, 141))))[:, None]
    mix(sick, [0.40, 0.05, 0.055], bare * ((kind == "neck") | (kind == "face")) * 0.8 * step(0.36, 0.46, blot + 0.30 * np.exp(-((p[:, 2] / 0.035) ** 2)) * (p[:, 0] > 0)))
    mix(sick, [0.40, 0.05, 0.055], bare * 0.65 * step(0.45, 0.50, drop + 0.2 * np.isin(kind, ("hand", "finger")) * step(0.0, 0.3, blot)))

    # His beard is clotted below the mouth.
    wet = (kind == "beard") | ((kind == "lock") & (head[:, 0] > 0.02) & (v < 0.09))
    mix(sick, [0.62, 0.60, 0.50], wet * 0.35)
    mix(sick, [0.330, 0.035, 0.035], wet * 0.90 * step(0.25, 0.60, 1.15 * np.exp(-((a / 0.040) ** 2)) * step(-0.03, 0.05, v) + 0.45 * noise(p, 22, 143) + 0.12 * noise(p, 90, 144)))

    eye = np.hypot((u - 0.46) / 0.32, (h - 0.615 - 0.22 * (u - 0.46)) / 0.18)
    mix(sick, [0.240, 0.050, 0.070], face * 0.60 * (1 - nose) * step(1.50, 1.12, eye))
    mix(sick, [0.114, 0.047, 0.090], face * (1 - nose) * step(1.12, 0.96, eye))
    brow = h - 0.80 - 0.40 * (u - 0.46)
    mix(sick, [0.130, 0.085, 0.080], face * line(brow, 0.0, 0.052) * step(0.90, 0.78, u) * step(0.07, 0.13, u))
    # Furrows between the brows.
    mix(sick, [0.27, 0.27, 0.22], face * 0.7 * line(u, 0.075 + 0.05 * np.abs(h - 0.84), 0.018) * step(0.70, 0.76, h) * step(1.0, 0.92, h))
    bite = (h - 0.24 + 0.12 * u * u) * 0.24 / 0.15
    mouth = np.hypot(u / 0.56, bite / 0.24)
    mix(sick, [0.125, 0.020, 0.067], face * (1 - nose) * step(0.90, 0.72, mouth))
    # The game draws teeth and gums into it (infectedSurface.ts).
    sick[face & (eye < 0.74)] = [1.0, 0.047, 0.024]
    sick[face & (eye < 0.34)] = [1.0, 0.557, 0.263]
    # Red skin keeps its own paint; the rest takes the tone of the infected.
    red = bare & (sick[:, 0] > sick[:, 1] * 1.25)
    return np.clip(sick, 0, 1), face & (eye < 0.8), red


def turned(colour, where, kind, near):
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay his."""
    xyz = where / TALL
    head = np.isin(kind, ("face", "ear", *HAIR, *HEADGEAR))
    neck = J["head"][1] / TALL
    h = to_head(where[head]) / TALL
    xyz[head] = np.column_stack([h[:, 0], h[:, 1] + neck, h[:, 2]])
    bare = np.isin(kind, SKIN)
    sick, eyes, red = rotten(colour, xyz, where, kind, bare)
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    outer = eyes & (near | (np.abs(to_head(where)[:, 1] - EYE_V) > 0.013))
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    locks = np.isin(kind, HAIR)
    clean = locks & (to_head(where)[:, 0] < 0.02)
    sick[clean] += ((colour[clean] @ LUMA)[:, None] * [1.05, 1.02, 0.84] - sick[clean]) * 0.45
    raw = kind == "wound"
    sick[raw] = colour[raw]
    # Nails and creases stay visible on the grey hands.
    hand = np.isin(kind, ("hand", "finger"))
    if near and hand.any():
        tone = colour[hand] @ LUMA
        sick[hand] = np.clip(sick[hand] * np.clip(1 + 1.6 * (tone / np.median(tone) - 1), 0.45, 1.3)[:, None], 0, 1)
    return sick, eyes & (kind == "face"), red


def tiers(path, lod, used, where, kind, calm, fear):
    size = used.shape[0]
    bare = np.isin(kind, SKIN)
    # 122 is his own skin, 126 cloth and hair that keep their paint.
    label = np.where(bare, 122, 126)
    sick, eyes, red = turned(calm, where, kind, lod == 0)
    rot = np.where(eyes, 255, np.where(bare & ~red, 82, 126))
    maps = [spread(np.column_stack([c, a / 255.0]), used) for c, a in ((calm, label), (fear, label), (sick, rot))]
    if lod == 0:
        # Between the charts the map is plain, so its bytes go to what is seen; rot needs less of them than the living man.
        far = step(5, 9, distance_transform_edt(~used))[:, :, None]
        wide = lambda a: cv2.GaussianBlur(a.astype(np.float32), (0, 0), 24)
        for i, m in enumerate(maps):
            plain = wide(m[:, :, :3] * used[:, :, None]) / np.maximum(wide(used * 1.0), 1e-3)[:, :, None]
            m[:, :, :3] += (plain - m[:, :, :3]) * far
            if i == 2:
                m[:, :, :3] = cv2.GaussianBlur(m[:, :, :3].astype(np.float32), (0, 0), 1.3)
    full = np.concatenate([maps[0][:, :, :3], maps[1][:, :, :3]], 1)
    Image.fromarray(np.rint(np.clip(full, 0, 1) * 255).astype(np.uint8)).save(path, quality=86, method=6)

    def small(m, w, h):
        # Average in linear light; labels are names and never blend.
        rgb = cv2.resize((np.clip(m[:, :, :3], 0, 1) ** 2.2).astype(np.float32), (w, h), interpolation=cv2.INTER_AREA) ** (1 / 2.2)
        rgb = np.clip(rgb + 0.42 * (rgb - cv2.GaussianBlur(rgb, (0, 0), 1.1)), 0, 1)
        a = m[:, :, 3][(np.arange(h) * size // h + size // h // 2)][:, (np.arange(w) * size // w + size // w // 2)]
        return np.dstack([rgb, a])

    for tier, (w, h) in (("mid", MID[lod]), ("low", LOW[lod])):
        a, b, c = (small(m, w, h) for m in maps)
        sheet = np.vstack([np.hstack([a, b]), np.hstack([c, c])])
        sheet, name = Image.fromarray(np.rint(sheet * 255).astype(np.uint8), "RGBA"), path.with_suffix(f".{tier}.webp")
        for quality in range(QUALITY[tier], 20, -2):
            sheet.save(name, quality=quality, method=6)
            if name.stat().st_size <= HEAVIEST:
                break
        print(name.name, "quality", quality)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = near_tier(b, uv) if lod == 0 else far_tier(b, uv, near)
        near = near or done
        used, where, _, kind, calm, fear, _ = done
        path = WEB / f"skin.dale.aftermath.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        np.savez(CACHE / f"dale.aftermath.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
