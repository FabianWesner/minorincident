"""Unwrap and paint the bearded man of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.civilian-man-b/paint.py

Everything is drawn from its place on the body; colours and the weave of the cloth are cut from the target
picture (paint/target.webp). Each map holds the calm and the frightened face side by side; the tiers the game draws
add the turned body below, with region labels in alpha (CivilianMaterial.ts).
"""

from pathlib import Path
import sys

import cv2
import numpy as np
import xatlas
from PIL import Image
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(ROOT / "tools/assets"), str(ROOT / "tools/blender/figures")]
import sculpt as body
from authored import line, mix, noise, raster, sky, spread, step, stroke, tile, unit
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_W, from_head, smile, to_head

CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [1536, 384, 192]
# One face panel of the drawn tiers: width, height.
MID, LOW = [(768, 540), (320, 192), (160, 96)], [(320, 230), (128, 96), (96, 64)]
QUALITY = {"mid": 82, "low": 78}
# The drawn map stays below this many bytes.
HEAVIEST = 149_500
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "hand", "finger")
HAIR = ("hair", "lock", "under", "nape")
HEADGEAR = ("cap", "peak", "lining")
# Size the face window of the living-face shader is measured in (faceBands.json), its chin and its height.
TALL, CHIN, WINDOW = 1.418, 0.0118, 0.1645
FLESH = np.array([0.860, 0.550, 0.375])
PURPLE = np.array([0.315, 0.185, 0.435])
TAN = np.array([0.640, 0.440, 0.300])
FLEECE = np.array([0.432, 0.404, 0.368])
CHARCOAL = np.array([0.268, 0.222, 0.232])
ORANGE = np.array([0.830, 0.405, 0.115])
CREAM = np.array([0.790, 0.700, 0.580])
SHIRT = np.array([0.790, 0.755, 0.700])
RUBBER = np.array([0.560, 0.450, 0.350])

GAIN = {"face": 2.7, "ear": 1.3, "neck": 1.1, "hair": 0.4, "lock": 0.62, "under": 0.15, "nape": 0.4, "tee": 1.0, "cap": 1.35, "peak": 1.5, "lining": 0.8, "shirt": 1.2, "hood": 1.25, "string": 1.6, "knot": 1.7, "eyelet": 1.8, "plug": 0.5, "wound": 0.6,
        "pocket": 1.4, "sleeve": 1.2, "hand": 1.15, "finger": 1.2, "leg": 1.1, "seat": 0.7, "lining2": 0.6, "sole": 1.1, "upper": 1.7, "tongue": 1.2, "lace": 0.9}


def unwrap(b, size):
    dark = b.part[b.f[:, 0]] == "under"
    own = np.flatnonzero((b.twin < 0) & ~dark)
    gain = np.array([GAIN[p] * (1.7 if b.lod and p == "face" else 1) for p in b.part])
    move = {k: i * 9.0 for i, k in enumerate(np.unique(b.part))}
    flat = b.v * gain[:, None]
    flat[:, 0] += [move[k] for k in b.part]
    if b.lod == 0:
        # The face unrolls into one chart.
        rows = np.flatnonzero(b.part == "face")
        q = b.local[rows]
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.4, q[:, 0], np.sign(q[:, 0]) * (1.4 + (np.abs(q[:, 0]) - 1.4) * 0.35)) * 0.150 * GAIN["face"], q[:, 1] * GAIN["face"], 0 * q[:, 0]])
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
    """Rest points on the target picture's pixels, by the pose he is drawn in."""
    if not _pose:
        d = np.load(HERE / "paint/pose.npz")
        _pose.update(bones=dict(zip(d["names"].tolist(), d["bones"])), shot=d["shot"], eye=d["eye"])
    v = np.c_[points, np.ones(len(points))]
    posed = np.zeros((len(v), 3))
    for name in {n for row in weights for n, _ in row}:
        k = np.array([dict(row).get(name, 0.0) for row in weights])
        posed += k[:, None] * (v @ _pose["bones"][name].T)[:, :3]
    c = np.c_[posed, np.ones(len(posed))] @ _pose["shot"].T
    return posed, c[:, :2] / c[:, 2:]


def creases(target):
    """Light and shade of the cloth in the picture, without seams and strings: 0 in the middle."""
    grey = target @ LUMA
    out = []
    for shape, holes in ((
        # hoodie
        [[(165, 640), (270, 565), (350, 590), (420, 640), (470, 690), (560, 690), (600, 560), (660, 590), (745, 690), (765, 745), (720, 765), (625, 720), (612, 890), (320, 890), (300, 740), (215, 750), (138, 790), (130, 720)]],
        [[(462, 580), (488, 580), (492, 800), (462, 800)], [(540, 580), (576, 580), (572, 800), (542, 800)], [(370, 900), (415, 795), (470, 795), (455, 850), (420, 900)], [(330, 570), (366, 570), (366, 690), (345, 730)], [(612, 560), (640, 560), (632, 700), (612, 700)]],
    ), (
        # trousers
        [[(318, 960), (606, 945), (614, 1100), (618, 1215), (600, 1262), (462, 1285), (458, 1180), (428, 1285), (276, 1300), (270, 1230), (305, 1130)]],
        [[(430, 930), (500, 930), (482, 1100), (448, 1100)], [(300, 930), (380, 930), (370, 985), (300, 1000)]],
    )):
        m = np.zeros(grey.shape, np.uint8)
        for q in shape:
            cv2.fillPoly(m, [np.array(q)], 1)
        for q in holes:
            cv2.fillPoly(m, [np.array(q)], 0)
        m = m.astype(np.float32)
        smooth = lambda k: cv2.GaussianBlur((grey * m).astype(np.float32), (0, 0), k) / np.maximum(cv2.GaussianBlur(m, (0, 0), k), 1e-3)
        out.append(np.log(np.maximum(smooth(3.5), 0.02) / np.maximum(smooth(42.0), 0.02)) * np.clip(cv2.GaussianBlur(m, (0, 0), 5) * 2 - 0.6, 0, 1))
    return out


def drawn(sheet, p, n, weights):
    """The picture's folds on these places; what faces away from it takes the folds of its mirror image."""
    look = lambda q: map_coordinates(sheet, [q[:, 1] - 0.5, q[:, 0] - 0.5], order=1, mode="constant")
    total, seen = np.zeros(len(p)), np.zeros(len(p))
    swap = lambda rows: [[(m[:-1] + {"L": "R", "R": "L"}[m[-1]] if m[-1] in "LR" else m, w) for m, w in row] for row in rows]
    for flip, most in ((np.array([1, 1, 1]), 1.0), (np.array([1, 1, -1]), 0.8)):
        q, w = p * flip, weights if flip[2] > 0 else swap(weights)
        posed, pixel = picture(q, w)
        k = most * step(0.05, 0.35, (n * flip * unit(_pose["eye"] - posed)).sum(1))
        total, seen = total + look(pixel) * k * (1 - seen), seen + k * (1 - seen)
    # The picture's rim light and black creases would burn in.
    return np.clip(total, -0.30, 0.20)


# ---------------------------------------------------------------- brushes
def flesh(p, warm=0.0):
    c = np.tile(FLESH, (len(p), 1)) * (1 + 0.04 * noise(p, 22, 1) + 0.03 * noise(p, 70, 2))[:, None]
    mix(c, [0.80, 0.36, 0.24], np.broadcast_to(warm, len(p)))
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
    return tone * np.clip(1 + weave * np.clip(grey - 1, -0.30, 0.30) + 0.05 * noise(p, 8, 41 + seed) + 0.03 * noise(p, 36, 42 + seed), 0.5, 1.7)[:, None]


def twill(c, a, b, much=0.15, pitch=0.0088):
    """The slanting ribs of a coarse weave, a and b in metres."""
    wave = np.sin((a + b) * 2 * np.pi / pitch) + 0.5 * np.sin((a - b * 0.6) * 2 * np.pi / (pitch * 0.8))
    c *= (1 + much * wave / 1.5)[:, None]


def folds(c, p, a, b, much=0.20, seed=60):
    """Soft folds: broad lit backs beside narrow dark valleys, wandering over the cloth."""
    wave = np.sin(a + 2.6 * noise(p, 7, seed)) * (0.55 + 0.45 * np.sin(b + 3 * noise(p, 5, seed + 1)))
    c *= (1 + much * 0.55 * step(0.1, 0.9, wave) - much * step(0.35, 0.95, -wave))[:, None]


# ---------------------------------------------------------------- head
def bristles(c, h, on, lod):
    """Short dark hair combed down and out over the jaw."""
    v, w = h[:, 1], np.arctan2(h[:, 2], h[:, 0] + 0.02) * 0.135
    lean = w * (0.6 + 0.8 * step(0.09, 0.02, v))
    lane = np.column_stack([w * 1.0 + lean * (0.1 - v) * 2, v * 0.16, 0 * v])
    # Tufts of single hairs, wandering and split, with dark gaps between them.
    near = np.column_stack([w, v, 0 * v])
    strand = 0.40 * np.sin(lane[:, 0] * 2 * np.pi / 0.0056 + 8 * noise(near, 42, 31) + 6 * noise(near, 90, 36)) + 1.0 * noise(np.column_stack([w + lean * (0.1 - v) * 2, v * 0.38, 0 * v]), 190, 32) + 0.7 * noise(near, 75, 33)
    q = np.tile([0.215, 0.120, 0.080], (len(c), 1))
    if lod == 0:
        mix(q, [0.360, 0.215, 0.138], step(0.05, 0.60, strand) * 0.9)
        mix(q, [0.540, 0.345, 0.225], step(0.55, 1.0, strand) * 0.8)
        mix(q, [0.085, 0.044, 0.032], step(-0.10, -0.65, strand) * 0.95)
    q *= [0.94, 1.0, 1.0]
    q *= (0.82 + 0.40 * np.exp(-(((v - 0.050) / 0.030) ** 2)))[:, None]
    c += (q - c) * np.clip(on, 0, 1)[:, None]


def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.06, 1.18][lod]
    c = flesh(h)
    mix(c, [0.850, 0.340, 0.230], front * 0.50 * np.exp(-(((a - 0.082) / 0.026) ** 2) - ((v - 0.105) / 0.018) ** 2))
    mix(c, [0.840, 0.370, 0.250], front * 0.62 * np.exp(-((a / 0.025) ** 4) - ((v - 0.119) / 0.019) ** 4))
    mix(c, [0.98, 0.76, 0.60], front * 0.60 * np.exp(-(((w - 0.005) / 0.0070) ** 2) - ((v - 0.128) / 0.0050) ** 2))
    mix(c, [0.42, 0.16, 0.10], front * 0.70 * np.exp(-(((a - 0.0100) / 0.0042) ** 2) - ((v - 0.1055) / 0.0024) ** 2))
    mix(c, [0.60, 0.29, 0.19], front * 0.45 * np.exp(-(((a - 0.0270) / 0.0030) ** 2) - ((v - 0.1130) / 0.0080) ** 2))
    # The dark smear on the tip of his nose, a little to his left.
    smear = np.abs((w + 0.0095) + 0.25 * (v - 0.130)) / 0.0085 + np.abs(v - 0.1310) / 0.0105
    mix(c, [0.190, 0.135, 0.115], front * step(1.05, 0.90, smear) * 0.92)
    mix(c, [0.330, 0.250, 0.220], front * step(0.75, 0.45, smear) * 0.35 * (v > 0.130))
    # Shade under the peak and the curls.
    mix(c, [0.52, 0.27, 0.17], 0.60 * step(0.205, 0.243, v) + 0.30 * step(0.108, 0.126, a) * step(0.0, 0.1, h[:, 0]))
    # Beard: a ragged edge of single hairs, moustache over the open smile.
    rag = 0.0095 * noise(np.column_stack([w * 1.0 + 0.4 * v, v * 0.25, 0 * v]), 170, 34) + 0.0030 * noise(np.column_stack([w, v * 0.3, 0 * v]), 320, 35) if lod == 0 else 0
    edge = body.beard_edge(a)
    full = step(0.0030, -0.0030, v - edge + rag)
    mid, half = body.moustache(a)
    lip = step(1.20, 0.85, np.abs(v - mid + rag * 0.6) / np.maximum(half, 1e-4))
    behind = step(-0.03, 0.0, h[:, 0])
    # Stubble where it thins out on the cheek.
    mix(c, [0.44, 0.24, 0.16], 0.45 * step(0.012, 0.0, v - edge) * (a > 0.045) * behind)
    lift_ = 0.0 if not fear else 0.003
    y = v - smile(w)
    if fear:
        open_ = np.hypot(w / 0.0235, (v - 0.0640) / 0.0175)
    else:
        # A friendly open smile: flat on top, round below.
        up = np.where(y > 0, 0.0070, 0.0145)
        open_ = (np.abs((w + 0.001) / 0.0262) ** 2.3 + np.abs(y / up) ** 2.0) ** 0.5
    bristles(c, h, np.maximum(full * behind, front * lip), lod)
    # Lips.
    mix(c, FLESH * [0.97, 0.88, 0.84], (lod < 2) * front * step(1.95, 1.70, np.hypot(w / 0.0230, (y + 0.004) / 0.0150)) * step(0.000, -0.007, y))
    mix(c, [0.760, 0.350, 0.265], (lod < 2) * front * step(1.45, 1.28, open_) * step(0.012, -0.006, y))
    mix(c, [0.940, 0.560, 0.450], front * 0.6 * np.exp(-((w / 0.012) ** 2) - ((y + 0.0172 + lift_) / 0.0020) ** 2))
    mix(c, [0.560, 0.230, 0.170], front * step(1.26, 1.12, open_) * step(-0.006, 0.006, y))
    mix(c, [0.200, 0.045, 0.040], front * step(1.10, 1.00, open_))
    inside = front * step(1.0, 0.90, open_)
    mix(c, [0.680, 0.240, 0.210], inside * step(1.05, 0.80, np.hypot((w + 0.002) / 0.0175, (y + 0.0125) / 0.0078)))
    mix(c, [0.930, 0.900, 0.830], inside * step(0.0012, 0.0024, y) * step(0.0225, 0.0200, a))
    if lod == 0:
        mix(c, [0.70, 0.62, 0.55], inside * 0.25 * step(0.0012, 0.0024, y) * step(0.0225, 0.0200, a) * np.exp(-((((w + 0.0035) % 0.0070 - 0.0035) / 0.0006) ** 2)))
        rng = np.random.default_rng(8)
        spot = np.zeros(len(h))
        for _ in range(60):
            fw, fv = rng.normal(0, 0.055), rng.normal(0.108, 0.007)
            if 0.026 < abs(fw) < 0.100:
                r = rng.uniform(0.0007, 0.0013)
                spot = np.maximum(spot, step(r * 1.7, r * 0.6, np.hypot(w - fw, v - fv)) * rng.uniform(0.25, 0.60))
        mix(c, [0.55, 0.24, 0.15], spot * front * (1 - full))
        # A small scrape under his right eye.
        for x, q, r in ((0.052, 0.1000, 0.0024), (0.057, 0.0985, 0.0018), (0.047, 0.0990, 0.0014)):
            mix(c, [0.42, 0.10, 0.07], front * 0.7 * step(r * 1.4, r * 0.6, np.hypot((w - x) * 0.7, v - q)))
    for side in (-1, 1):
        x = w * side - EYE_W  # away from the nose
        y = v - EYE_V
        rw, rv = EYE_RW * big, EYE_RV * big * (1.04 if fear else 0.98)
        e = np.hypot(x / rw, (y - x * 0.05) / rv)
        mix(c, [0.62, 0.32, 0.21], front * 0.35 * step(1.32, 1.05, e))
        mix(c, [0.200, 0.095, 0.065], front * step(1.08, 1.03, e) * (0.45 + 0.55 * step(-0.4, 0.3, y / rv)))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.930, 0.910, 0.880], white)
        mix(c, [0.52, 0.45, 0.43], white * 0.70 * step(0.35, 1.0, y / rv))
        mix(c, [0.66, 0.56, 0.52], white * 0.45 * step(0.72, 1.0, e))
        # He looks ahead of him, a little to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0075 - side * (EYE_W - 0.004), y + 0.0010
        r = np.hypot(ix, iy * 0.88) / ((0.0155 if fear else 0.0220) * big)
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.075, 0.032, 0.018], iris)
        inner = np.tile([0.330, 0.145, 0.045], (len(h), 1)) * (1 + 0.24 * np.sin(ray * 23) + 0.14 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.95, 0.82, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.760, 0.400, 0.110], k * step(0.05, 0.70, -iy / (0.0190 * big)) * step(0.40, 0.65, r) * (0.70 + 0.30 * np.sin(ray * 23)))
        mix(c, [0.080, 0.038, 0.026], k * 0.75 * step(0.0, 0.8, iy / (0.0190 * big)))
        mix(c, [0.014, 0.008, 0.008], iris * step(0.60, 0.53, r))
        glint = np.hypot((ix - 0.0060) / 0.0042, (iy - 0.0088) / 0.0052) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.86, 0.78, 0.70], front * 0.7 * step(1.3, 0.7, np.hypot(ix + 0.0085, iy - 0.0050) / (0.0020 * big)))
        # The upper lid rests on the top of the eye; wide open in fright.
        edge = rv * (1.10 if fear else 0.90) - 0.25 * x * x / rw
        if not fear:
            mix(c, [0.700, 0.400, 0.280], front * step(1.12, 1.05, e) * step(-0.0006, 0.0006, y - edge))
            mix(c, [0.060, 0.028, 0.020], front * step(1.12, 1.05, e) * line(y, edge, (0.0028 + 0.0010 * np.clip(x / rw, -1, 1)) * big))
        else:
            mix(c, [0.060, 0.028, 0.020], front * stroke(x, y, [(-rw * 0.98, rv * 0.25, 0.0010), (-rw * 0.70, rv * 0.74, 0.0022), (0, rv * 1.03, 0.0030), (rw * 0.74, rv * 0.76, 0.0030), (rw * 1.03, rv * 0.25, 0.0012)]))
        mix(c, [0.50, 0.24, 0.16], front * 0.6 * stroke(x, y, [(-rw * 0.80, rv * 0.90, 0.0007), (0, rv * 1.20, 0.0014), (rw * 0.86, rv * 0.96, 0.0008)]))
        # Thick straight brows.
        up, tilt = (0.007, 0.012) if fear else (0.0, 0.0)
        brow = stroke(x, y, [(-0.034, 0.0560 + up + tilt, 0.0062), (-0.012, 0.0615 + up + tilt * 0.5, 0.0088), (0.016, 0.0610 + up, 0.0078), (0.042, 0.0500 + up, 0.0024)])
        hairs = 0.75 + 0.35 * np.sin(x * 2100 + y * 1500) if lod == 0 else 1.0
        c += (np.array([0.140, 0.072, 0.046]) * np.reshape(hairs, (-1, 1)) - c) * (front * brow * 0.96)[:, None]
    return c


def hair_paint(h, local, kind, normal):
    """Brown curls: strands run down each roll, warm light on its back, shadow where it turns under."""
    c = np.zeros((len(h), 3))
    base, deep, mid_, light_, shine = np.array([0.245, 0.140, 0.088]), np.array([0.115, 0.062, 0.042]), np.array([0.345, 0.208, 0.130]), np.array([0.500, 0.318, 0.198]), np.array([0.720, 0.490, 0.315])
    rows = np.flatnonzero(kind == "lock")
    around, t = local[rows, 0] % 1, local[rows, 1]
    seed = np.floor(local[rows, 0]) * 0.137
    lane = np.column_stack([around + 0.04 * np.sin(t * 5), t * 0.05 + seed * 0.37, seed * 0.61])
    strand = 0.5 * noise(lane, 9, 11) + 0.6 * noise(lane, 26, 12) + 0.60 * np.sin(around * 2 * np.pi * 5 + 1.5 * np.sin(t * 7 + seed * 9) + 3 * noise(lane, 4, 14))
    rim = np.abs(around - 0.5) * 2
    belly = 0.8 * np.exp(-((rim / 0.55) ** 2)) - 0.80 * step(0.62, 1.0, rim)
    glow = 0.60 * np.exp(-(((t - 0.42) / 0.15) ** 2)) + 0.45 * np.exp(-(((t - 0.82) / 0.12) ** 2))
    root, tip = step(0.22, 0.0, t), step(0.72, 1.0, t)
    q = np.tile(base, (len(rows), 1))
    mix(q, mid_, step(-0.10, 0.50, strand + belly * 0.5))
    mix(q, deep, step(0.02, -0.75, strand + belly * 0.35) * 0.95)
    mix(q, light_, step(0.25, 1.05, strand * 0.75 + glow + 0.25 * belly) * 0.80)
    mix(q, shine, step(0.62, 1.25, strand * 0.75 + glow * 1.1 + 0.2 * belly + 0.2 * tip) * 0.70)
    mix(q, light_, tip * 0.30)
    mix(q, deep, root * 0.75)
    q *= (0.76 + 0.42 * step(-0.5, 0.8, normal[rows, 1]))[:, None]
    c[rows] = q
    rows = np.flatnonzero(np.isin(kind, ("hair", "nape")))
    lane = np.column_stack([local[rows, 0] * 0.8, local[rows, 1] * 0.1, 0 * rows])
    c[rows] = np.array([0.250, 0.142, 0.094]) * (1 + 0.45 * np.sin(local[rows, 0] * 34 + 5 * noise(lane, 5, 23)) + 0.6 * noise(lane, 27, 22) + 0.4 * noise(lane, 11, 21))[:, None]
    c[kind == "under"] = [0.270, 0.142, 0.096]
    return c


def cap_paint(target, out, where, normal, kind, local):
    patch = (385, 205, 430, 265)
    rows = np.flatnonzero(kind == "cap")
    h = to_head(where[rows])
    turn = np.arctan2(h[:, 2], h[:, 0] - body.CAP_U)
    low = body.rim_v(turn)
    k = np.clip((h[:, 1] - low) / (body.CAP_TOP - low), 0, 1)
    c = cloth(target, patch, PURPLE, turn * 0.15, h[:, 1], where[rows], 0.25, 1)
    twill(c, turn * 0.16, h[:, 1], 0.15, 0.0080)
    r = 0.160 * np.sqrt(np.clip(1 - k**2.6, 0.0, 1))
    thread = TAN * 0.85
    # Six panels: a raised welt with a row of stitches on both sides.
    for d in (0, 60, 120, 180):
        s = (np.abs(turn) - np.radians(d)) * r
        on = k < 0.97
        groove(c, s, 0.0020, 0.55, on)
        mix(c, PURPLE * 1.35, on * 0.5 * np.exp(-(((np.abs(s) - 0.0042) / 0.0020) ** 2)))
        for q in (-0.0085, 0.0085):
            sewn(c, s - q, h[:, 1], thread, deep=0.12, on=k < 0.94)
    sewn(c, h[:, 1] - low - 0.012, turn * 0.15, thread, deep=0.15)
    groove(c, h[:, 1] - low - 0.003, 0.0022, 0.35)
    for d in (30, 90, 150):
        q = np.hypot((np.abs(turn) - np.radians(d)) * r, (k - 0.72) * 0.15)
        mix(c, PURPLE * 0.30, step(0.0036, 0.0026, q))
        mix(c, TAN * 0.9, 0.8 * np.exp(-(((q - 0.0052) / 0.0013) ** 2)))
    # The worn emblem in front, its print flaked off.
    x, y = -h[:, 2] - 0.030, h[:, 1] - 0.318
    ahead, flake = h[:, 0] > 0.03, 0.34 * noise(h, 55, 71) + 0.20 * noise(h, 110, 72)
    for a_, b_, wide, tall, lean, tone in ((-0.018, 0.012, 0.0115, 0.0155, 0.35, [0.325, 0.250, 0.225]), (0.009, 0.019, 0.0125, 0.0185, -0.30, [0.345, 0.270, 0.205]), (0.013, -0.015, 0.0130, 0.0165, -0.45, [0.315, 0.255, 0.265]), (-0.010, -0.013, 0.0065, 0.0085, 0.6, [0.320, 0.245, 0.225])):
        dx, dy = (x - 0.004) / 1.25 - a_, y / 1.25 - b_
        leaf = np.hypot((dx * np.cos(lean) + dy * np.sin(lean)) / wide, (dy * np.cos(lean) - dx * np.sin(lean)) / tall) + flake
        mix(c, PURPLE * 0.40, ahead * 0.85 * step(1.30, 1.08, leaf))
        mix(c, tone, ahead * step(1.06, 0.96, leaf) * 0.96)
        mix(c, np.array(tone) * 1.35, ahead * step(0.7, 0.2, leaf) * 0.45)
    c *= (1 - 0.35 * step(0.022, 0.0, h[:, 1] - low))[:, None]
    # Rubbed and dusty in places.
    mix(c, [0.460, 0.330, 0.500], 0.30 * step(0.10, 0.45, noise(h, 16, 7) + 0.5 * noise(h, 60, 8)))
    mix(c, [0.500, 0.360, 0.300], 0.35 * step(0.30, 0.55, noise(h, 12, 74) + 0.5 * noise(h, 48, 75)))
    c[k < 0.004] *= 0.5
    out[rows] = c
    for part in ("peak", "lining"):
        rows = np.flatnonzero(kind == part)
        a, d = local[rows].T
        p = where[rows]
        c = cloth(target, (500, 240, 560, 262), PURPLE * (np.array([1.02, 1.02, 1.02]) if part == "peak" else np.array([0.46, 0.50, 0.72])), p[:, 2], p[:, 0], p, 0.5, 3)
        twill(c, p[:, 2], p[:, 0], 0.12, 0.0070)
        for e in (0.28, 0.50, 0.72):
            sewn(c, (d - e) * 0.125, a * 0.17, thread, half=0.0013, deep=0.12, on=np.abs(a) < 0.93)
        if part == "peak":
            groove(c, (d - 0.93) * 0.125, 0.0020, 0.35)
            c *= (1 - 0.40 * step(0.10, 0.0, d))[:, None]
            c *= (1 - 0.28 * step(1.02, 1.06, d))[:, None]
            mix(c, [0.600, 0.420, 0.420], 0.55 * step(0.95, 0.99, d) * step(1.06, 1.01, d) * step(0.0, 0.3, noise(p, 60, 9)))
        else:
            c *= (1 - 0.35 * step(0.6, 0.0, d))[:, None]
        out[rows] = c


# ---------------------------------------------------------------- clothes
def ribs(c, along, pitch=0.0100, much=0.50):
    wave = np.sin(along * 2 * np.pi / pitch)
    c *= (1 + much * 0.60 * wave - much * 0.30)[:, None]


def worn(c, p, tone, much=0.30, seed=0):
    """Pilled, faded patches and dull stains."""
    mix(c, tone * 1.30, 0.6 * much * step(0.05, 0.50, noise(p, 15, 81 + seed) + 0.5 * noise(p, 55, 82 + seed)))
    mix(c, tone * [0.76, 0.68, 0.62], 0.5 * much * step(0.15, 0.55, noise(p, 9, 83 + seed) + 0.5 * noise(p, 38, 84 + seed)))


def pile(c, p, much=0.34):
    """The short nap of brushed cotton over an even fine weave; the back lies as dark as the front."""
    c *= (1 + much * (0.8 * noise(p, 260, 89) + 0.35 * np.sin((p[:, 1] + 0.6 * p[:, 2]) * 2 * np.pi / 0.0068) * np.sin((p[:, 1] * 0.8 - p[:, 2] - p[:, 0]) * 2 * np.pi / 0.0074)))[:, None]


def braid(c, along, across, pitch=0.0095):
    """Two strands laid over each other."""
    wave = np.maximum(np.sin((along / pitch + across) * 2 * np.pi), np.sin((along / pitch - across + 0.5) * 2 * np.pi))
    c *= (0.72 + 0.34 * step(-0.2, 0.8, wave))[:, None]


def dress_paint(target, where, normal, kind, local, light):
    out = np.zeros((len(where), 3))
    rows_of = lambda *parts: np.flatnonzero(np.isin(kind, parts))
    fleece = (400, 690, 455, 780)
    seam = TAN * 1.05

    # ---- hoodie
    rows = rows_of("shirt")
    p = where[rows]
    turn, y0 = local[rows].T
    y = p[:, 1]
    c = cloth(target, fleece, FLEECE, turn * 0.15, y, p, 0.7, 4)
    worn(c, p, FLEECE, 0.03)
    pile(c, p)
    c *= np.exp(light[rows] * 0.20)[:, None]
    hem = y0 < 0.654
    band = np.tile(FLEECE * 1.02, (len(rows), 1))
    ribs(band, turn * 0.158, 0.0105, 0.62)
    c[hem] = band[hem]
    groove(c, y0 - 0.6550, 0.0034, 0.60)
    sewn(c, y0 - 0.6640, turn * 0.16, seam, on=~hem)
    # A yoke seam and soft drag lines across the back, sagging folds over the hem all round.
    behind = step(0.02, -0.06, p[:, 0])
    c *= (1 - 0.13 * behind)[:, None]
    groove(c, y - 0.900 + 0.010 * np.cos(turn * 2), 0.0022, 0.45, behind)
    sewn(c, y - 0.8935 + 0.010 * np.cos(turn * 2), turn * 0.16, seam, deep=0.08, on=behind)
    sag = np.sin(y * 105 + 1.6 * np.sin(turn * 2 + 0.6) + 3.0 * noise(p, 6, 58))
    much = step(0.79, 0.70, y) * step(0.664, 0.680, y) * (0.45 + 0.55 * np.sin(turn * 3 + 1) ** 2) + 0.35 * behind * step(0.76, 0.80, y) * step(0.88, 0.84, y)
    c *= (1 - 0.20 * much * step(0.2, 1.0, -sag) + 0.07 * much * step(0.2, 1.0, sag))[:, None]
    # The shoulder seam and shade under the hood.
    side = np.abs(np.sin(turn)) > 0.75
    groove(c, np.cos(turn) * 0.13 + 0.004, 0.0022, 0.45, side & (y < 0.86) & ~hem)
    c *= (1 - 0.25 * step(0.905, 0.945, y) * (p[:, 0] > 0))[:, None]
    out[rows] = c

    rows = rows_of("pocket")
    p = where[rows]
    x, y = local[rows].T
    z = p[:, 2]
    half = body.POCKET(y)
    edge = np.minimum((1 - np.abs(x)) * half, 0.762 - y)
    c = cloth(target, fleece, FLEECE * 1.05, z, y, p, 0.7, 5)
    worn(c, p, FLEECE, 0.03, 5)
    pile(c, p)
    c *= np.exp(light[rows] * 0.20)[:, None]
    welt = (np.abs(x) * half > half - 0.0150) | (y > 0.7505)
    mix(c, FLEECE * 1.22, welt * 0.45)
    groove(c, (1 - np.abs(x)) * half - 0.0155, 0.0018, 0.42)
    groove(c, 0.7500 - y, 0.0018, 0.42)
    for d in (0.0075, 0.0195):
        sewn(c, (1 - np.abs(x)) * half - d, y, seam, deep=0.18)
        sewn(c, 0.7620 - y - d, z, seam, deep=0.18, on=np.abs(x) < 0.88)
    c *= (1 - 0.45 * step(0.004, 0.0, edge) - 0.35 * step(0.674, 0.667, y))[:, None]
    out[rows] = c

    rows = rows_of("hood")
    p = where[rows]
    s, k = local[rows].T
    run = s * 0.36
    c = cloth(target, fleece, FLEECE * 1.10, run, k * 0.20, p, 0.7, 6)
    worn(c, p, FLEECE, 0.03, 9)
    pile(c, p)
    folds(c, p, s * 9 + k * 5, k * 7, 0.09, 63)
    c *= (1 - 0.12 * step(0.02, -0.06, p[:, 0]))[:, None]
    # Orange lining inside.
    lining = cloth(target, fleece, ORANGE * 0.80, run, k * 0.20, p, 0.8, 7)
    folds(lining, p, s * 14, k * 9, 0.30, 66)
    lining *= (1 - 0.55 * step(0.20, 0.0, k))[:, None]
    c += (lining - c) * step(0.300, 0.285, k)[:, None]
    groove(c, (k - 0.292) * 0.2, 0.0022, 0.45)
    sewn(c, (k - 0.475) * 0.16, run, seam, deep=0.25)
    sewn(c, (k - 0.535) * 0.16, run, seam, deep=0.10)
    # A bright patch sewn on the edge at his right shoulder.
    zone = (np.abs((s - 0.36) / 0.105) ** 5 + np.abs((k - 0.40) / 0.105) ** 5) ** 0.2
    tag = cloth(target, fleece, ORANGE * 1.02, run, k * 0.2, p, 0.9, 8)
    mix(tag, ORANGE * 0.55, 0.5 * step(0.1, 0.5, noise(p, 40, 85)))
    twill(tag, run, k * 0.2, 0.12, 0.0075)
    groove(tag, zone - 0.80, 0.045, 0.45)
    c += (tag - c) * step(1.02, 0.97, zone + 0.06 * noise(p, 70, 86))[:, None]
    groove(c, zone - 1.03, 0.05, 0.40)
    # The seam in the middle of the back, and where it is set into the body.
    groove(c, s * 0.3, 0.0020, 0.45, (k > 0.45) & (k < 0.95))
    c *= (1 - 0.40 * step(0.90, 1.0, k))[:, None]
    sewn(c, (k - 0.86) * 0.12, run, seam, deep=0.18)
    out[rows] = c

    rows = rows_of("tee")
    t, v = local[rows].T
    p = where[rows]
    c = cloth(target, (490, 590, 520, 612), SHIRT, p[:, 2], p[:, 1], p, 0.3, 9)
    c *= (1 + 0.07 * np.sin(p[:, 1] * 300 + 30 * np.abs(p[:, 2])) * (v < 0.5))[:, None]
    band = np.tile(SHIRT * [0.94, 0.88, 0.80], (len(rows), 1))
    ribs(band, t * 0.065, 0.0070, 0.34)
    c[v > 0.56] = band[v > 0.56]
    groove(c, (v - 0.56) * 0.08, 0.0022, 0.45)
    c *= (1 - 0.45 * step(0.84, 1.0, v) - 0.30 * step(0.20, 0.0, v))[:, None]
    out[rows] = c

    rows = rows_of("string", "knot")
    p = where[rows]
    c = np.tile([0.690, 0.590, 0.480], (len(rows), 1)) * (1 + 0.15 * noise(p, 90, 13))[:, None]
    around = np.arctan2(p[:, 0] - np.interp(p[:, 1], [0.80, 0.87, 0.90, 0.95], [0.139, 0.137, 0.142, 0.143]), p[:, 2] - 0.0415) / (2 * np.pi)
    braid(c, p[:, 1], around)
    frayed = p[:, 1] < 0.787
    c[frayed] = (np.array([0.690, 0.590, 0.480]) * (1 + 0.40 * np.sin(around * 2 * np.pi * 7))[:, None])[frayed]
    groove(c, p[:, 1] - 0.7885, 0.0024, 0.5)
    out[rows] = c
    rows = rows_of("eyelet")
    p = where[rows]
    n = normal[rows]
    far = np.linalg.norm(p - np.array([0.1400, 0.947, 0.0425]), axis=1)
    c = np.tile([0.420, 0.360, 0.310], (len(rows), 1)) * (0.75 + 0.6 * np.clip(n[:, 1], 0, 1))[:, None]
    c[far < 0.0098] = [0.06, 0.05, 0.045]
    out[rows] = c

    # ---- sleeve
    rows = rows_of("sleeve")
    p = where[rows]
    s, v = local[rows].T
    m = len(body.SLEEVE) - 1
    c = cloth(target, fleece, FLEECE, s * 0.46, v * 0.36, p, 0.7, 8)
    worn(c, p, FLEECE, 0.03, 13)
    pile(c, p)
    ring = np.ones((len(rows), 3))
    lap = v * m + 0.45 * np.sin(s * 2 * np.pi + 0.7) + 1.2 * noise(p, 7, 47)
    for x, deep in ((3.2, 0.12), (5.0, 0.26), (6.4, 0.24), (7.8, 0.26)):
        wide = deep * (0.55 + 0.45 * np.sin(s * 2 * np.pi * 2 + x * 2))
        ring *= (1 - wide * np.exp(-(((lap - x) / 0.26) ** 2)) + 0.35 * wide * np.exp(-(((lap - x - 0.55) / 0.35) ** 2)))[:, None]
    ring *= (1 - 0.10 * step(0.03, -0.05, p[:, 0]))[:, None]
    c *= ring * np.exp(light[rows] * 0.24)[:, None]
    # The seam round the shoulder and along the underside.
    groove(c, v * m - 0.75, 0.10, 0.45)
    sewn(c, (v * m - 1.05) * 0.036, s * 0.42, seam, deep=0.10)
    cuff = v > 8.55 / m
    band = np.tile(FLEECE * 1.02, (len(rows), 1))
    ribs(band, s * 0.40, 0.40 / 34, 0.62)
    c[cuff] = band[cuff]
    groove(c, (v * m - 8.5), 0.18, 0.55)
    c *= (1 - 0.70 * step(11.1 / m, 11.7 / m, v))[:, None]
    out[rows] = c

    # ---- trousers
    denim = (345, 1010, 420, 1090)
    rows = rows_of("leg", "seat")
    p = where[rows]
    leg = kind[rows] == "leg"
    row = np.array(body.LEG[:16])[::-1]
    cx, cz = np.interp(p[:, 1], row[:, 0], row[:, 1]), np.interp(p[:, 1], row[:, 0], row[:, 2])
    turn = np.where(leg, np.arctan2(p[:, 2] - cz, p[:, 0] - cx), np.arctan2(p[:, 2], p[:, 0]))
    y = p[:, 1]
    c = cloth(target, denim, CHARCOAL, turn * 0.09, y, p, 1.2, 14)
    worn(c, p, CHARCOAL, 0.14, 17)
    pile(c, p)
    c *= np.exp(light[rows] * 0.45)[:, None]
    # Each roll of cloth is lit on its back and dark where it dives under the one above.
    y0 = np.where(leg, local[rows][:, 1], 1.0)
    for i, x in enumerate(body.VALLEYS[:3]):
        much = 0.62 + 0.38 * np.sin(turn + 1.3 + i * 2.1)
        c *= (1 - 0.46 * much * np.exp(-(((y0 - x) / 0.0085) ** 2)) + 0.16 * much * np.exp(-(((y0 - x + 0.026) / 0.013) ** 2)))[:, None]
    # Drag lines from the knee.
    drag = np.sin(y * 62 + 2.0 * np.sin(turn + 0.4) + 3 * noise(p, 6, 52))
    c *= (1 - 0.17 * leg * step(0.3, 1.0, -drag) * step(0.41, 0.44, y) * step(0.56, 0.50, y))[:, None]
    c *= (1 - 0.10 * step(0.02, -0.06, p[:, 0]))[:, None]
    stitch = np.array([0.46, 0.35, 0.28])
    groove(c, (turn - np.radians(82)) * 0.09, 0.0024, 0.55, leg)
    sewn(c, (turn - np.radians(75)) * 0.09, y, stitch, deep=0.10, on=leg)
    # Slanted front pocket.
    slant = p[:, 2] - 0.098 - 0.62 * (0.610 - y)
    on = leg & (p[:, 0] > 0.03) & (y > 0.540)
    groove(c, slant, 0.0022, 0.50, on)
    sewn(c, slant - 0.0075, y, stitch, deep=0.10, on=on)
    hem_ = leg & (y < 0.192)
    band = np.tile(CHARCOAL * 0.98, (len(rows), 1))
    ribs(band, turn * 0.085, 0.0110, 0.45)
    c[hem_] = band[hem_]
    groove(c, y - 0.193, 0.0034, 0.5, leg)
    groove(c, p[:, 2], 0.0040, 0.5, y > 0.50)
    c *= (1 - 0.40 * step(0.592, 0.616, y))[:, None]
    lining = leg & (local[rows][:, 1] < 0.145)
    c[lining] *= 0.35
    out[rows] = c
    shoe_paint(target, out, where, normal, kind, local)
    return out


def shoe_paint(target, out, where, normal, kind, local):
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole", "lace", "tongue")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.006
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    up = k == "upper"
    suede = lambda tone, seed: cloth(target, (345, 1365, 375, 1395), tone, a + w * 0.5, y + w * 0.4, p, 0.18, seed)
    # Rings of the upper: 5 is the edge of the collar, above it comes the sock.
    rise_ = np.where(up, local[rows][:, 1], 0.0)
    c = suede(PURPLE * [0.80, 0.82, 0.72], 17)
    stitch = np.array([0.86, 0.70, 0.52])
    ahead = np.interp(y, [f[0] for f in body.FRONT], [f[1] for f in body.FRONT])
    # Orange overlays on purple mesh: heel counter, a wave along the side, lace stay, round the toe.
    wave = y - (0.094 + 0.012 * np.sin((a + 0.030) * 30))
    sheet = np.max([
        -(a + 0.052 - 0.35 * (y - 0.10)),
        0.0110 - np.abs(wave + 0.016 * noise(p, 17, 98)) + 0.010 * step(0.10, 0.45, noise(p, 24, 99)),
        a - (ahead - 0.052) - 0.35 * np.maximum(np.abs(w) - 0.035, 0),
        a - 0.080,
        0.066 - y,
        rise_ - 4.45,
    ], 0)
    orange = suede(ORANGE, 18)
    mix(orange, ORANGE * 0.62, 0.55 * step(0.05, 0.5, noise(p, 26, 87) + 0.5 * noise(p, 70, 88)))
    # Scuffed tan suede on the heel and a grey patch beside the laces.
    mix(orange, TAN * [0.92, 0.84, 0.72], 0.70 * step(-0.056, -0.066, a + 0.10 * (y - 0.10)) * step(4.35, 4.15, rise_))
    mix(orange, [0.50, 0.43, 0.36], 0.85 * step(0.9, 0.7, np.hypot((a - 0.045) / 0.020, (y - 0.135) / 0.013)))
    c += (orange - c) * (up * step(-0.0006, 0.0006, sheet))[:, None]
    groove(c, sheet, 0.0022, 0.55, up)
    sewn(c, sheet - 0.0050, a + y + w, stitch, deep=0.05, on=up)
    # The cream leather cap over the toes behind a curved double seam.
    cream = suede(CREAM * [1.02, 1.0, 0.98], 19)
    mix(cream, [0.520, 0.390, 0.280], 0.45 * step(0.0, 0.5, noise(p, 22, 94) + 0.6 * noise(p, 60, 95)))
    cap = a - 0.124 - 4.0 * w**2 + 0.55 * np.clip(0.100 - y, 0, 1)
    c += (cream - c) * (up * step(-0.0008, 0.0008, cap))[:, None]
    groove(c, cap, 0.0026, 0.55, up)
    for q in (0.0060, 0.0115):
        sewn(c, cap - q, w + y, np.array([0.45, 0.30, 0.20]), deep=0.10, on=up)
    cloth_ = up & (cap < 0)
    # Eyelets in the stay, the tongue between them.
    zone = cloth_ & (a > ahead - 0.050) & (y > 0.108)
    gap = np.abs(w) - 0.024
    c += (cream * 0.72 - c) * (zone * step(0.001, -0.001, gap))[:, None]
    groove(c, gap, 0.0022, 0.60, zone)
    for h in (0.124, 0.143, 0.162):
        r = np.hypot(np.abs(w) - 0.0405, (y - h) * 1.1)
        mix(c, [0.62, 0.52, 0.44], zone * np.exp(-(((r - 0.0064) / 0.0018) ** 2)))
        mix(c, [0.06, 0.04, 0.04], zone * step(0.0046, 0.0032, r))
    groove(c, y - 0.0585, 0.0045, 0.55, up)
    # The back of the heel: a pull strip with a seam on both sides, a curved seam round the counter.
    back = up & (a < -0.070)
    for q in (-0.0095, 0.0095):
        groove(c, w - q, 0.0018, 0.45, back)
        sewn(c, w - q * 1.55, y, stitch, deep=0.05, on=back)
    c[back & (np.abs(w) < 0.0085)] *= [0.80, 0.70, 0.62]
    groove(c, y - 0.088 - 5.0 * w * w, 0.0022, 0.45, back & (np.abs(w) > 0.0095))
    groove(c, (rise_ - 4.42) * 0.014, 0.0020, 0.50, up & (a < 0.05))
    sock = np.array([0.215, 0.180, 0.190]) * (1 + 0.22 * np.sin(np.arctan2(w, a + 0.02) * 26))[:, None]
    c += (sock - c) * (up * step(5.02, 5.10, rise_))[:, None]
    c *= (1 - 0.55 * up * np.exp(-(((rise_ - 5.10) / 0.10) ** 2)))[:, None]
    # Sole: a chunky band, a dark line, blocks cut into its foot, dust.
    sole = k == "sole"
    q = cloth(target, (290, 1505, 420, 1530), RUBBER * 1.12, a + w, y, p, 0.2, 21)
    rise = 0.010 * step(0.02, 0.17, a)
    groove(q, y - 0.030 - rise, 0.0026, 0.55)
    mix(q, CREAM, 0.45 * step(0.034, 0.038, y - rise))
    sewn(q, y - 0.0445 - rise, a + w, np.array([0.42, 0.31, 0.23]), deep=0.08)
    dist = np.arctan2(w / 0.082, (a - 0.047) / 0.160) * 0.125
    q *= (1 - 0.72 * step(0.45, 0.75, np.sin(dist * 2 * np.pi / 0.032)) * step(0.0240, 0.0200, y))[:, None]
    mix(q, [0.330, 0.240, 0.180], 0.30 * step(0.026, 0.0, y) + 0.45 * step(0.05, 0.4, noise(p, 24, 96) + 0.5 * noise(p, 70, 97)))
    q[normal[rows][:, 1] < -0.6] = [0.26, 0.20, 0.16]
    c[sole] = q[sole]
    tongue = k == "tongue"
    u, v = local[rows].T
    t = suede(CREAM * 0.88, 20)
    sewn(t, (0.84 - np.abs(u)) * 0.036, y, np.array([0.45, 0.30, 0.20]))
    sewn(t, (v - 0.66) * 0.10, w, np.array([0.45, 0.30, 0.20]), on=np.abs(u) < 0.84)
    t *= (1 - 0.35 * step(0.45, 0.1, v))[:, None]
    c[tongue] = t[tongue]
    lace = k == "lace"
    c[lace] = (np.array([0.860, 0.775, 0.660]) * (1 + 0.25 * noise(p, 150, 90) + 0.16 * np.sin((w * 1.4 + a) * 2 * np.pi / 0.0052))[:, None])[lace]
    out[rows] = c


def hand_paint(out, where, normal, kind, local):
    rows = np.flatnonzero(np.isin(kind, ("hand", "finger")))
    p, k = where[rows], kind[rows]
    u, v = local[rows].T
    wrist, d, thumb, back = body.WRIST, body.HAND_D, body.HAND_T, body.HAND_B
    q = (p - wrist) / body.HAND
    t, a, o = q @ d, q @ thumb, normal[rows] @ back
    c = flesh(p, 0.06)
    rose = np.array([0.80, 0.37, 0.29])
    palm = k == "hand"
    # Knuckles and finger tips are rosy; the palm has its three lines.
    for x in (0.0375, 0.0130, -0.0125, -0.0365):
        mix(c, rose, palm * step(0.0, 0.5, o) * 0.45 * np.exp(-(((a - x) / 0.008) ** 2) - ((t - 0.062) / 0.010) ** 2))
    inner = palm * step(0.1, -0.4, o)
    mix(c, rose, inner * 0.22)
    for r0, half in ((0.034, 0.0016), (0.047, 0.0013)):
        r = np.hypot(t - 0.012, a - 0.040)
        groove(c, r - r0, half, 0.22, inner > 0.5)
    finger = k == "finger"
    is_thumb = finger & (u > 1.5)
    mix(c, rose, finger * 0.40 * step(0.72, 1.0, v))
    for e in (0.38, 0.66):
        groove(c, v - e, 0.016, 0.10, finger & ~is_thumb)
        groove(c, v - e - 0.045, 0.012, 0.08, finger & ~is_thumb & (o > 0))
    groove(c, v - 0.55, 0.018, 0.10, is_thumb)
    # Nails: on the back of the fingers, on the outside of the thumb.
    turn = (u % 2) * 2 * np.pi
    turn = (turn + np.pi) % (2 * np.pi) - np.pi
    far = np.hypot(turn / 0.80, (v - 0.86) / 0.13)
    mix(c, [0.60, 0.29, 0.22], finger * step(1.25, 1.02, far) * 0.75)
    mix(c, [0.90, 0.62, 0.52], finger * step(1.02, 0.86, far))
    mix(c, [0.98, 0.80, 0.70], finger * step(1.0, 0.8, far) * 0.6 * np.exp(-(((turn + 0.15) / 0.22) ** 2)))
    out[rows] = c


# What the bench's midday light shows for each paint value.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.03, 0.07, 0.14, 0.22, 0.34, 0.43, 0.54, 0.65, 0.81, 1.0]


def grade(c):
    """Paint that comes out as the picture once the game's light is on it."""
    return np.interp(c, SHOWN, PAINT)


SOFT = {"shirt": 0.6, "hood": 0.65, "sleeve": 0.6, "pocket": 0.55, "cap": 0.5, "peak": 0.5, "string": 0.4, "knot": 0.4, "eyelet": 0.4, "tee": 0.6}


def near_tier(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(b.n)), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    # Coordinates that wrap once round a tube: finish the seam face on its own side.
    tri = b.local[b.f[face]][:, :, 0]
    lift = tri + (tri < tri.max(1, keepdims=True) - 0.5)
    seam = np.isin(kind, ("lock", "sleeve", "finger")) & (np.ptp(tri, axis=1) > 0.5)
    local[seam, 0] = (lift[seam] * bary[seam]).sum(1)
    light = np.zeros(len(where))
    for sheet, parts in zip(creases(target), (("shirt", "pocket", "sleeve"), ("leg", "seat"))):
        rows = np.flatnonzero(np.isin(kind, parts))
        # Nearest corner's bones: the folds are broad.
        near = b.f[face[rows], bary[rows].argmax(1)]
        light[rows] = drawn(sheet, where[rows], normal[rows], [b.w[i] for i in near])
    out = dress_paint(target, where, normal, kind, local, light)
    cap_paint(target, out, where, normal, kind, local)
    hand_paint(out, where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(h[hairy], local[hairy], kind[hairy], normal[hairy])
    p = where[kind == "plug"]
    c = np.tile([0.50, 0.05, 0.055], (len(p), 1)) * (0.9 + 1.0 * noise(p, 38, 111))[:, None]
    far = np.hypot(p[:, 0], p[:, 2])
    mix(c, [0.80, 0.70, 0.55], step(0.017, 0.013, far))
    mix(c, [0.16, 0.012, 0.016], step(0.008, 0.005, far))
    mix(c, [0.45, 0.24, 0.17], step(0.034, 0.039, far))
    out[kind == "plug"] = c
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
    p = where[rows]
    c = flesh(p, 0.05)
    # Stubble runs down from the beard; the hood shades the foot.
    mix(c, [0.36, 0.20, 0.13], 0.60 * step(1.075, 1.115, p[:, 1]) * (p[:, 0] > -0.02))
    mix(c, [0.52, 0.27, 0.17], 0.45 * step(1.045, 1.005, p[:, 1]))
    # A grey band sits round the neck, torn along its orange lining.
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.004)
    high = p[:, 1] - 1.046 - 0.10 * p[:, 0]
    tooth = np.abs((turn / (2 * np.pi) * 12) % 1 - 0.5) * 2 * 0.017
    band = np.tile(FLEECE * 0.95, (len(rows), 1))
    ribs(band, turn * 0.055, 0.0080, 0.35)
    mix(band, ORANGE * 0.95, step(-0.0008, 0.0008, high + 0.011 - tooth))
    c += (band - c) * step(0.0008, -0.0008, high - tooth)[:, None]
    out[rows] = c
    rows = np.flatnonzero(kind == "ear")
    q = h[rows]
    c = flesh(q, 0.20)
    cup = np.hypot((q[:, 0] - body.EAR_U + 0.002) / 0.020, (q[:, 1] - body.EAR_V) / 0.030)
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
    soft = np.array([SOFT.get(x, 0.60 if x in SKIN else 0.75 if x in HAIR else 0.80) for x in np.unique(kind)])[np.unique(kind, return_inverse=True)[1]]
    light = 1 - (1 - light) * soft
    light[np.isin(kind, ("plug", "wound", "under"))] = 1.0
    # All fingers share the paint of the first: what shades its root would mark the edge of the hand.
    light[kind == "finger"] = np.maximum(light[kind == "finger"], 0.95)
    # The collar hides the throat from the sky, not from the eye.
    light[kind == "neck"] = 0.5 + 0.5 * light[kind == "neck"]
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings and inner edges stay out of the far tiers, which would smear them over the outside.
    hidden = (kind == "sleeve") & (local[:, 1] > 10.8 / (len(body.SLEEVE) - 1)) | (kind == "leg") & (local[:, 1] < 0.145) | (kind == "upper") & (local[:, 1] > 5.0)
    return used, where, normal, kind, tone(out), tone(fear), np.where(hidden, "none", kind)


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "hand", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


FAMILY = {"finger": "hand", "lock": "hair", "pocket": "shirt", "string": "none", "knot": "none", "eyelet": "none", "seat": "leg", "sole": "upper", "tongue": "none", "under": "none", "plug": "none", "nape": "none", "tee": "none", "wound": "none", "lace": "upper", "lining2": "hood"}
SHARED = ("sleeve", "hand", "finger", "leg", "sole", "upper", "tongue", "lace", "ear", "string", "knot")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(b.n))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    names = FAMILY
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
            mid = np.array([body.HAIR_U, 0.160, 0.0])
            a, d = to_head(where[mine]) - mid, to_head(p[his]) - mid
            far = np.linalg.norm(d, axis=1)
            _, i = cKDTree(d / far[:, None]).query(unit(a), k=24)
            w = np.exp((far[i] - far[i].max(1, keepdims=True)) / 0.004)
            seen = (colour[his][i] * w[:, :, None]).sum(1) / w.sum(1, keepdims=True)
            out[mine] = np.clip(seen * 1.15, 0, 1)
    # The white shirt in the opening and the two strings are paint only here.
    y, z, x = where[:, 1], np.abs(where[:, 2]), where[:, 0]
    if b.lod == 1:
        out[(kind == "shirt") & (np.abs(z - 0.041) < 0.0065) & (x > 0.08) & (y > 0.770) & (y < 0.93)] = grade(np.array([0.66, 0.57, 0.46]))
    out[(kind == "shirt") & (z < (y - 0.925) * 0.75) & (x > 0.0)] = grade(SHIRT * 0.92)
    rows = kind == "lining2"
    out[rows] = grade(ORANGE * 0.62)
    out[kind == "under"] = grade(np.array([0.110, 0.055, 0.038]))
    raw = kind == "wound"
    out[raw] = grade(np.array([0.560, 0.060, 0.060]))
    out[raw & (np.hypot(*at(b.local).T) < (0.30 if near else 0.0))] = grade(np.array([0.860, 0.740, 0.600]))
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind


# ---------------------------------------------------------------- maps
def rotten(colour, xyz, where, kind, bare):
    """Grey-green skin with a torn red mask from his eyes to his chin, worn cloth with grime and old blood."""
    p = where
    sick = colour * [0.86, 0.82, 0.77]
    ground = np.array([0.585, 0.665, 0.535])
    mottle = 1 + 0.16 * noise(p, 13, 121) + 0.14 * noise(p, 41, 122) + 0.08 * noise(p, 120, 123)
    for part in np.unique(kind[bare]):
        rows = np.flatnonzero(kind == part)
        shade = 1.0 if part == "face" else np.clip((colour[rows] @ LUMA) / np.median(colour[rows] @ LUMA), 0.5, 1.2) * (0.86 if part in ("hand", "finger") else 0.94)
        sick[rows] = ground * (mottle[rows] * shade)[:, None]
    beard = whiskers(p, kind)
    sick[beard] = colour[beard] * [0.80, 0.80, 0.74]
    mix(sick, [0.43, 0.40, 0.36], bare * 0.30 * step(0.05, 0.50, noise(p, 17, 124) + 0.5 * noise(p, 52, 125)))

    # Old blood and dirt on what he wears: heavy on cuffs, hems and shoes, spattered from the mouth down.
    gear = ~bare & (kind != "face") & ~np.isin(kind, HAIR) & ~np.isin(kind, ("plug", "wound"))
    y = p[:, 1]
    rough = noise(p, 11, 126) + 0.55 * noise(p, 31, 127) + 0.30 * noise(p, 88, 128)
    cuff = np.isin(kind, ("sleeve",)) * step(0.80, 0.68, y)
    shoe = np.isin(kind, ("upper", "sole", "lace", "tongue"))
    low = 0.30 * cuff + 0.12 * np.isin(kind, ("shirt", "pocket")) * step(0.76, 0.63, y) + shoe * (0.10 + 0.12 * step(0.09, 0.0, y)) + 0.10 * np.isin(kind, ("leg", "seat"))
    mix(sick, [0.200, 0.205, 0.140], gear * 0.74 * step(0.20, 0.46, rough + low))
    fresh = np.array([0.300, 0.030, 0.035])
    chest = np.isin(kind, ("shirt", "pocket", "tee", "hood", "string", "knot")) & (p[:, 0] > 0.0)
    drip = chest * 0.27 * np.exp(-((p[:, 2] / 0.052) ** 2)) * step(0.70, 0.95, y)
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
    face = (kind == "face") & (x > 0.035)
    ragged = 0.022 * noise(p, 38, 136) + 0.012 * noise(p, 95, 137) + 0.004 * np.sin(head[:, 2] * 420 + 9 * noise(p, 30, 138))
    wide = np.interp(v, [0.006, 0.024, 0.044, 0.068, 0.088, 0.104, 0.120, 0.138, 0.158, 0.174, 0.186, 0.194], [0.030, 0.040, 0.054, 0.060, 0.060, 0.064, 0.076, 0.092, 0.088, 0.066, 0.022, -0.030])
    mask = face * step(0.007, -0.005, a - wide - ragged)
    nose = np.exp(-((a / 0.024) ** 4) - ((v - 0.121) / 0.018) ** 4)
    mask *= (1 - 0.92 * nose)
    red = np.array([0.560, 0.062, 0.062]) * (1 + 0.7 * noise(p, 44, 139) + 0.4 * noise(p, 130, 140))[:, None]
    sick += (red - sick) * (mask * (0.88 - 0.30 * step(-0.1, 0.4, noise(p, 26, 141))))[:, None]
    mix(sick, [0.40, 0.05, 0.055], bare * ((kind == "neck") | (kind == "face")) * 0.8 * step(0.36, 0.46, blot + 0.30 * np.exp(-((p[:, 2] / 0.035) ** 2)) * (p[:, 0] > 0)))
    mix(sick, [0.40, 0.05, 0.055], bare * 0.65 * step(0.45, 0.50, drop + 0.2 * np.isin(kind, ("hand", "finger")) * step(0.0, 0.3, blot)))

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


def whiskers(where, kind):
    """Where his face is hair: it keeps its paint when the skin pales or rots."""
    h = to_head(where)
    a, v = np.abs(h[:, 2]), h[:, 1]
    lips = np.hypot(a / 0.036, (v - 0.063) / 0.024) < 1
    return (kind == "face") & (h[:, 0] > -0.02) & (body.beard(a, v) > 0.5) & ~lips


def turned(colour, where, kind, near):
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay his."""
    xyz = where / TALL
    head = np.isin(kind, ("face", "ear", *HAIR, *HEADGEAR))
    neck = J["head"][1] / TALL
    h = to_head(where[head]) / TALL
    xyz[head] = np.column_stack([h[:, 0], h[:, 1] + neck, h[:, 2]])
    bare = np.isin(kind, SKIN) & ~whiskers(where, kind)
    sick, eyes, red = rotten(colour, xyz, where, kind, bare)
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    outer = eyes & (near | (np.abs(to_head(where)[:, 1] - EYE_V) > 0.014))
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    locks = np.isin(kind, HAIR)
    sick[locks] += ((colour[locks] @ LUMA)[:, None] * [1.05, 1.02, 0.74] - sick[locks]) * 0.45
    raw = np.isin(kind, ("plug", "wound"))
    sick[raw] = colour[raw]
    # Nails and creases stay visible on the grey hands.
    hand = np.isin(kind, ("hand", "finger"))
    if near and hand.any():
        tone = colour[hand] @ LUMA
        sick[hand] = np.clip(sick[hand] * np.clip(1 + 1.6 * (tone / np.median(tone) - 1), 0.45, 1.3)[:, None], 0, 1)
    return sick, eyes & (kind == "face"), red


def tiers(path, lod, used, where, kind, calm, fear):
    size = used.shape[0]
    bare = np.isin(kind, SKIN) & ~whiskers(where, kind)
    # 122 is his own skin, 126 cloth and hair that keep their paint.
    label = np.where(bare, 122, 126)
    sick, eyes, red = turned(calm, where, kind, lod == 0)
    rot = np.where(eyes, 255, np.where(bare & ~red, 82, 126))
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
        path = WEB / f"skin.civilian-man-b.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        np.savez(CACHE / f"civilian-man-b.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
