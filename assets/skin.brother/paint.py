"""Unwrap and paint the little brother of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.brother/paint.py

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
QUALITY = {"mid": 80, "low": 78}
# The drawn map stays below this many bytes.
HEAVIEST = 149_500
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "hand", "finger", "shin")
HAIR = ("hair", "lock", "under", "nape")
HEADGEAR = ("cap", "peak", "lining", "button", "star")
# Size the face window of the living-face shader is measured in (faceBands.json), its chin and its height.
TALL, CHIN, WINDOW = 1.545, 0.0129, 0.1377
FLESH = np.array([0.850, 0.590, 0.470])
RED = np.array([0.585, 0.150, 0.130])
WHITE = np.array([0.750, 0.695, 0.645])
GOLD = np.array([0.860, 0.560, 0.085])
NAVY = np.array([0.150, 0.180, 0.290])
CHARCOAL = np.array([0.262, 0.228, 0.236])
CREAM = np.array([0.710, 0.630, 0.545])
SHIRT = np.array([0.630, 0.590, 0.580])
THREAD = np.array([0.700, 0.360, 0.300])

GAIN = {"face": 2.1, "ear": 1.3, "neck": 0.6, "hair": 0.4, "lock": 0.60, "under": 0.15, "nape": 0.5, "tee": 1.6, "cap": 1.15, "peak": 1.4, "lining": 0.9, "button": 1.0, "star": 2.2, "badge": 2.4, "jacket": 1.35, "zip": 1.7, "pull": 1.8, "inner": 0.8, "collar": 1.2, "plug": 0.5, "wound": 0.7,
        "strap": 1.3, "buckle": 1.3, "web": 0.8, "bag": 0.85, "pocket": 1.0, "loop": 0.6, "sleeve": 1.25, "hand": 1.15, "finger": 1.15, "leg": 1.1, "pelvis": 0.5, "cargo": 1.35, "flap": 1.35, "shin": 0.9, "sock": 1.2, "sole": 1.15, "upper": 1.55, "tongue": 1.2, "lace": 0.8}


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


# ---------------------------------------------------------------- brushes
def flesh(p, warm=0.0):
    c = np.tile(FLESH, (len(p), 1)) * (1 + 0.04 * noise(p, 22, 1) + 0.03 * noise(p, 70, 2))[:, None]
    mix(c, [0.78, 0.36, 0.27], np.broadcast_to(warm, len(p)))
    return c


def groove(c, away, half, much, on=True):
    c *= (1 - much * np.broadcast_to(on, len(c)) * np.exp(-((away / half) ** 2)))[:, None]


def sewn(c, away, along, tint=THREAD, half=0.0016, pitch=0.0105, deep=0.30, on=True):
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


def star_r(x, y):
    """1 on the outline of a five-pointed star of radius one."""
    a = (np.arctan2(x, y) + np.pi / 5) % (2 * np.pi / 5) - np.pi / 5
    r, a = np.hypot(x, y), np.abs(a)
    # Edge from the point (1, 0) to the notch (0.5 at 36 degrees).
    p, q = np.array([1.0, 0.0]), 0.5 * np.array([np.cos(np.pi / 5), np.sin(np.pi / 5)])
    n = np.array([q[1] - p[1], p[0] - q[0]])
    return (r * np.cos(a) * n[0] + r * np.sin(a) * n[1]) / (p @ n)


def star_paint(c, x, y, on=True):
    """A quilted gold star: bright and dark facets, a stitched rim."""
    k = star_r(x, y)
    a = (np.arctan2(x, y) + np.pi / 5) % (2 * np.pi / 5) - np.pi / 5
    gold = GOLD * (1 + 0.16 * np.sign(a) * step(0.0, 0.05, np.abs(a)) * -1 - 0.30 * np.exp(-(((k - 0.86) / 0.05) ** 2)) + 0.12 * np.exp(-(((k - 0.95) / 0.04) ** 2)) + 0.10 * np.cos(np.arctan2(x, y) - 0.6))[:, None]
    c += (gold - c) * (np.broadcast_to(on, len(c)) * step(1.02, 0.98, k))[:, None]
    c *= (1 - 0.45 * np.broadcast_to(on, len(c)) * np.exp(-(((k - 1.06) / 0.05) ** 2)))[:, None]


# ---------------------------------------------------------------- head
def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.08, 1.20][lod]
    c = flesh(h)
    mix(c, [0.850, 0.330, 0.265], front * 0.62 * np.exp(-(((a - 0.076) / 0.030) ** 2) - ((v - 0.088) / 0.020) ** 2))
    mix(c, [0.66, 0.38, 0.28], 0.40 * step(0.038, 0.012, v))
    mix(c, [0.840, 0.375, 0.290], front * 0.70 * np.exp(-((a / 0.020) ** 4) - ((v - 0.096) / 0.0165) ** 4))
    mix(c, [0.97, 0.76, 0.62], front * 0.60 * np.exp(-(((w - 0.004) / 0.0060) ** 2) - ((v - 0.104) / 0.0045) ** 2))
    mix(c, [0.47, 0.19, 0.13], front * 0.60 * np.exp(-(((a - 0.0085) / 0.0036) ** 2) - ((v - 0.0835) / 0.0020) ** 2))
    # Shade under the peak and the curls, and beside the cheeks.
    mix(c, [0.52, 0.28, 0.20], 0.55 * step(0.182, 0.226, v) + 0.30 * step(0.104, 0.124, a) * step(0.0, 0.1, h[:, 0]))
    if lod == 0:
        rng = np.random.default_rng(8)
        spot = np.zeros(len(h))
        for _ in range(80):
            fw, fv = rng.normal(0, 0.052), rng.normal(0.103, 0.008)
            if 0.014 < abs(fw) < 0.098:
                r = rng.uniform(0.0007, 0.0013)
                spot = np.maximum(spot, step(r * 1.7, r * 0.6, np.hypot(w - fw, v - fv)) * rng.uniform(0.30, 0.65))
        mix(c, [0.55, 0.24, 0.16], spot * front)
    for side in (-1, 1):
        x = w * side - EYE_W  # away from the nose
        y = v - EYE_V
        rw, rv = EYE_RW * big, EYE_RV * big * (1.10 if fear else 1.0)
        # Big and round, a little fuller above the outer corner.
        e = np.hypot(x / rw, (y - x * 0.05) / rv)
        mix(c, [0.60, 0.31, 0.22], front * 0.30 * step(1.34, 1.05, e))
        mix(c, [0.230, 0.115, 0.085], front * step(1.08, 1.03, e) * (0.45 + 0.55 * step(-0.4, 0.3, y / rv)))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.900, 0.880, 0.870], white)
        mix(c, [0.50, 0.44, 0.45], white * 0.75 * step(0.30, 1.0, y / rv))
        mix(c, [0.62, 0.52, 0.50], white * 0.45 * step(0.70, 1.0, e))
        # He looks a little to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0050 - side * (EYE_W - 0.004), y - 0.0005
        r = np.hypot(ix, iy * 0.90) / ((0.0145 if fear else 0.0212) * big)
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.085, 0.036, 0.022], iris)
        inner = np.tile([0.360, 0.150, 0.045], (len(h), 1)) * (1 + 0.24 * np.sin(ray * 23) + 0.14 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.95, 0.82, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.840, 0.420, 0.080], k * step(0.05, 0.70, -iy / (0.0192 * big)) * step(0.40, 0.65, r) * (0.72 + 0.28 * np.sin(ray * 23)))
        mix(c, [0.090, 0.045, 0.035], k * 0.75 * step(0.0, 0.8, iy / (0.0192 * big)))
        mix(c, [0.016, 0.010, 0.010], iris * step(0.56, 0.49, r))
        glint = np.hypot((ix + 0.0070) / 0.0040, (iy - 0.0088) / 0.0050) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.86, 0.78, 0.70], front * 0.7 * step(1.3, 0.7, np.hypot(ix - 0.0085, iy - 0.0060) / (0.0022 * big)))
        # The upper lid rests on the top of the eye; wide open in fright.
        edge = rv * (1.10 if fear else 0.90) - 0.25 * x * x / rw
        if not fear:
            lid = front * step(1.12, 1.05, e) * step(-0.0006, 0.0006, y - edge)
            mix(c, [0.700, 0.420, 0.310], lid)
            mix(c, [0.075, 0.036, 0.028], front * step(1.12, 1.05, e) * line(y, edge, (0.0024 + 0.0008 * np.clip(x / rw, -1, 1)) * big))
        else:
            mix(c, [0.075, 0.036, 0.028], front * stroke(x, y, [(-rw * 0.98, rv * 0.25, 0.0010), (-rw * 0.70, rv * 0.74, 0.0020), (0, rv * 1.03, 0.0028), (rw * 0.74, rv * 0.76, 0.0028), (rw * 1.03, rv * 0.25, 0.0012)]))
        # Short lashes at the outer corner and the crease of the lid.
        for q in (0.62, 0.86):
            mix(c, [0.10, 0.05, 0.035], front * stroke(x, y, [(rw * q, rv * (1.02 - q * 0.50), 0.0014), (rw * (q + 0.22), rv * (1.16 - q * 0.50), 0.0006)]))
        mix(c, [0.50, 0.24, 0.17], front * 0.6 * stroke(x, y, [(-rw * 0.80, rv * 0.88, 0.0007), (0, rv * 1.22, 0.0014), (rw * 0.86, rv * 0.94, 0.0008)]))
        up, tilt = (0.007, 0.010) if fear else (0.0, 0.0)
        brow = stroke(x, y, [(-0.031, 0.0560 + up + tilt, 0.0050), (-0.014, 0.0600 + up + tilt * 0.5, 0.0074), (0.012, 0.0590 + up, 0.0064), (0.037, 0.0475 + up, 0.0020)])
        mix(c, [0.165, 0.080, 0.050], front * brow * (0.92 + 0.16 * np.sin(x * 2400 + y * 900)))
    if fear:
        m = np.hypot(w / 0.0205, (v - 0.0630) / 0.0165)
        mix(c, [0.76, 0.36, 0.29], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.17, 0.035, 0.04], front * step(1.05, 0.95, m))
        mix(c, [0.62, 0.21, 0.20], front * step(1.0, 0.9, m) * step(0.055, 0.050, v))
        mix(c, [0.93, 0.89, 0.82], front * step(1.0, 0.9, m) * step(0.0715, 0.0730, v) * (a < 0.016))
    else:
        y = v - smile(w)
        inside = step(MOUTH_W * 0.86, MOUTH_W * 0.45, a)
        mix(c, [0.820, 0.370, 0.310], front * inside * line(y, -0.0055, 0.0045) * 0.55)
        mix(c, [0.720, 0.340, 0.270], front * inside * line(y, 0.0030, 0.0028) * 0.30)
        mix(c, [0.96, 0.70, 0.58], front * 0.35 * np.exp(-((w / 0.012) ** 2) - ((y + 0.0060) / 0.002) ** 2))
        mix(c, [0.480, 0.185, 0.140], front * step(MOUTH_W * 1.06, MOUTH_W * 0.92, a) * line(y, 0.0, [0.0016, 0.0032, 0.0048][lod]))
        mix(c, [0.56, 0.26, 0.18], front * 0.4 * np.exp(-(((a - MOUTH_W * 1.06) / 0.0032) ** 2) - ((v - 0.0725) / 0.0050) ** 2))
        mix(c, [0.62, 0.34, 0.25], front * 0.45 * np.exp(-((w / 0.016) ** 2) - ((v - 0.0520) / 0.0030) ** 2))
    return c


def hair_paint(h, local, kind, normal):
    """Chestnut curls: strands run down each roll, warm light on its back, shadow where it turns under."""
    c = np.zeros((len(h), 3))
    base, deep, mid_, light_, shine = np.array([0.225, 0.124, 0.080]), np.array([0.110, 0.058, 0.040]), np.array([0.315, 0.180, 0.116]), np.array([0.470, 0.285, 0.185]), np.array([0.720, 0.470, 0.310])
    rows = np.flatnonzero(kind == "lock")
    around, t = local[rows, 0] % 1, local[rows, 1]
    seed = np.floor(local[rows, 0]) * 0.137
    lane = np.column_stack([around + 0.04 * np.sin(t * 5), t * 0.05 + seed * 0.37, seed * 0.61])
    strand = 0.8 * noise(lane, 9, 11) + 0.7 * noise(lane, 23, 12) + 0.50 * np.sin(around * 2 * np.pi * 7 + 4 * noise(lane, 4, 14))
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
    c[rows] = np.array([0.225, 0.124, 0.082]) * (1 + 0.55 * np.sin(local[rows, 0] * 34 + 5 * noise(lane, 5, 23)) + 0.6 * noise(lane, 27, 22) + 0.4 * noise(lane, 11, 21))[:, None]
    c[kind == "under"] = [0.270, 0.142, 0.096]
    return c


def cap_paint(target, out, where, normal, kind, local):
    red = (295, 215, 380, 300)
    rows = np.flatnonzero(kind == "cap")
    h = to_head(where[rows])
    turn = np.arctan2(h[:, 2], h[:, 0] - body.CAP_U)
    low = body.rim_v(turn)
    k = np.clip((h[:, 1] - low) / (body.CAP_TOP - low), 0, 1)
    c = cloth(target, red, RED * 0.92, turn * 0.15, h[:, 1], where[rows], 0.9, 1)
    twill(c, turn * 0.16, h[:, 1])
    fade = cloth(target, (430, 188, 476, 242), WHITE, h[:, 2], h[:, 1], where[rows], 0.9, 2)
    twill(fade, turn * 0.16, h[:, 1], 0.06)
    r = 0.165 * np.sqrt(np.clip(1 - k**2.6, 0.0, 1))
    away = (np.abs(turn) - np.radians(42)) * r
    panel = (np.abs(turn) < np.pi / 2) & (k < 0.985)
    c += (fade - c) * (panel * step(0.001, -0.001, away))[:, None]
    # Piping between the panels, stitches on the white side.
    groove(c, away + 0.0010, 0.0016, 0.45, panel)
    groove(c, away - 0.0060, 0.0018, 0.40, panel)
    mix(c, RED * 1.25, panel * np.exp(-(((away - 0.0026) / 0.0020) ** 2)) * 0.8)
    sewn(c, away + 0.0085, h[:, 1], np.array([0.60, 0.42, 0.38]), deep=0.12, on=panel)
    sewn(c, h[:, 1] - low - 0.013, turn * 0.15, np.array([0.60, 0.42, 0.38]), deep=0.12, on=panel & (away < 0))
    for d in (108, 180):
        s = (np.abs(np.abs(turn) - np.radians(d))) * r
        s = np.where(np.cos(turn - np.radians(d)) > 0, s, s)
        groove(c, s, 0.0022, 0.50, k < 0.97)
        for q in (0.0065,):
            sewn(c, s - q, h[:, 1], THREAD * 0.9, deep=0.10, on=k < 0.95)
    sewn(c, h[:, 1] - low - 0.012, turn * 0.15, THREAD * 0.9, deep=0.15, on=np.abs(turn) > np.radians(44))
    for d in (78, 144):
        q = np.hypot((np.abs(turn) - np.radians(d)) * r, (k - 0.66) * 0.16)
        mix(c, RED * 0.35, step(0.0042, 0.0030, q))
        mix(c, RED * 1.3, 0.6 * np.exp(-(((q - 0.0058) / 0.0014) ** 2)))
    c *= (1 - 0.30 * step(0.020, 0.0, h[:, 1] - low))[:, None]
    # Worn pale in places.
    mix(c, [0.72, 0.34, 0.28], 0.26 * step(0.10, 0.45, noise(h, 16, 7) + 0.5 * noise(h, 60, 8)) * (away > 0))
    out[rows] = c
    for part in ("peak", "lining"):
        rows = np.flatnonzero(kind == part)
        a, d = local[rows].T
        p = where[rows]
        c = cloth(target, (480, 235, 580, 275), RED * (0.88 if part == "peak" else 0.62), p[:, 2], p[:, 0], p, 0.3, 3)
        twill(c, p[:, 2], p[:, 0])
        for e in (0.30, 0.52, 0.74):
            sewn(c, (d - e) * 0.112, a * 0.17, THREAD * 0.85, deep=0.20, on=np.abs(a) < 0.93)
        if part == "peak":
            groove(c, (d - 0.93) * 0.112, 0.0020, 0.35)
            c *= (1 - 0.35 * step(0.10, 0.0, d))[:, None]
            mix(c, [0.76, 0.40, 0.33], 0.25 * step(0.93, 0.99, d) * step(-0.1, 0.3, noise(p, 60, 9)))
        else:
            c *= (1 - 0.35 * step(0.6, 0.0, d))[:, None]
        out[rows] = c
    rows = np.flatnonzero(kind == "button")
    out[rows] = RED * (1 + 0.3 * noise(where[rows], 60, 10))[:, None]
    for part in ("star", "badge"):
        rows = np.flatnonzero(kind == part)
        x, y = local[rows].T
        c = np.tile(GOLD * 0.72, (len(rows), 1))
        star_paint(c, x / 0.93, y / 0.93)
        out[rows] = c * (1 + 0.10 * noise(where[rows], 90, 12))[:, None]


# ---------------------------------------------------------------- clothes
def ribs(c, along, pitch=0.0110, much=0.58):
    wave = np.sin(along * 2 * np.pi / pitch)
    c *= (1 + much * 0.60 * wave - much * 0.40)[:, None]


def dress_paint(target, where, normal, kind, local):
    out = np.zeros((len(where), 3))
    rows_of = lambda *parts: np.flatnonzero(np.isin(kind, parts))
    red = (380, 800, 470, 895)
    tee = (478, 610, 505, 720)

    # ---- jacket and the shirt under it
    rows = rows_of("jacket")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.015)
    y, z = p[:, 1], p[:, 2]
    front = p[:, 0] > 0.02
    away = np.abs(z) - body.gap(y)
    c = cloth(target, red, RED * [1.05, 1.0, 1.0], turn * 0.14, y, p, 0.8, 4)
    twill(c, turn * 0.14, y)
    folds(c, p, turn * 5 + 26 * y, y * 30 - turn, 0.42, 45)
    hem = step(0.5545, 0.5525, y)
    band = c.copy()
    ribs(band, turn * 0.145)
    c += (band - c) * (hem * (away > 0.012))[:, None]
    groove(c, y - 0.554, 0.0026, 0.55, away > 0)
    sewn(c, y - 0.560, turn * 0.14, on=away > 0.010)
    # Slanted welt pockets.
    t = np.clip((0.640 - y) / 0.066, 0, 1)
    slant = np.abs(z) - (0.066 + 0.034 * t)
    on = front & (y < 0.640) & (y > 0.574)
    for e in (-0.0065, 0.0065):
        groove(c, slant - e, 0.0018, 0.45, on)
    mix(c, RED * 1.18, on * 0.7 * step(0.0055, 0.0040, np.abs(slant)))
    sewn(c, slant - 0.0105, y, on=on)
    # Shade under the straps' edge and up at the collar.
    strap = np.abs(np.abs(z) - np.interp(y, [0.592, 0.666, 0.742], [0.138, 0.118, 0.101])) - 0.031
    c *= (1 - 0.30 * step(0.010, 0.0, strap) * front * (y > 0.58))[:, None]
    sewn(c, away - 0.0145, y, on=front & (y > 0.556))
    # The shirt: soft grey cloth, dark beside the zip, a ribbed neckline.
    s = cloth(target, tee, SHIRT * 1.05, z, y, p, 0.3, 5)
    s *= (1 - 0.45 * step(-0.010, 0.002, away) - 0.10 * step(0.60, 0.53, y))[:, None]
    fold = np.sin(y * 60 + z * 40 + 3 * noise(p, 14, 6))
    s *= (1 + 0.05 * fold)[:, None]
    neck = y - 1.5 * z**2
    groove(s, neck - 0.774, 0.0018, 0.35)
    s *= (1 - 0.35 * step(0.790, 0.803, y))[:, None]
    c += (s - c) * (front * step(0.001, -0.001, away))[:, None]
    back = ~front & (y > 0.775)
    c *= (1 - 0.3 * back)[:, None]
    out[rows] = c

    rows = rows_of("tee")
    t, v = local[rows].T
    c = SHIRT * 1.16 * np.ones((len(rows), 1))
    ribs(c, t * 0.055, 0.0075, 0.30)
    c *= (1 - 0.45 * step(0.80, 1.0, v) - 0.25 * step(0.12, 0.0, v))[:, None]
    out[rows] = c

    rows = rows_of("zip")
    u, y = local[rows].T
    tooth = step(-0.15, 0.25, np.sin(y * 2 * np.pi / 0.0060))
    c = np.array([0.690, 0.640, 0.620]) * (0.58 + 0.46 * tooth)[:, None]
    c[u > 0.75] = RED * 0.80
    c *= (1 - 0.30 * step(0.18, 0.0, u))[:, None]
    out[rows] = c
    rows = rows_of("pull")
    x, y = local[rows].T
    c = np.tile([0.640, 0.590, 0.575], (len(rows), 1)) * (1 + 0.15 * noise(where[rows], 90, 13) + 0.10 * y)[:, None]
    slot = np.maximum(np.abs(x) / 0.42, np.abs(y + 0.45) / 0.30)
    mix(c, [0.20, 0.16, 0.16], step(1.08, 0.92, slot))
    groove(c, y - 0.20, 0.06, 0.55)
    groove(c, np.maximum(np.abs(x), np.abs(y)) - 0.92, 0.06, 0.35)
    out[rows] = c

    for part in ("collar", "inner"):
        rows = rows_of(part)
        p = where[rows]
        s, v = local[rows].T
        c = cloth(target, red, RED * (1.0 if part == "collar" else 0.80), s * 0.42, p[:, 1], p, 0.8, 7)
        end = np.minimum(s, 1 - s) * 0.42
        sewn(c, (v - (0.60 if part == "collar" else 0.42)) * 0.15, s * 0.42, deep=0.15)
        groove(c, v - 0.985, 0.02, 0.5, part == "collar")
        # The zip runs on up the open edge.
        tooth = step(-0.15, 0.25, np.sin(p[:, 1] * 2 * np.pi / 0.0060))
        teeth = np.array([0.690, 0.640, 0.620]) * (0.46 + 0.62 * tooth)[:, None]
        c += (teeth - c) * step(0.0068, 0.0050, end)[:, None]
        groove(c, end - 0.0085, 0.0018, 0.4)
        if part == "inner":
            c *= (1 - 0.45 * step(0.40, 0.0, v))[:, None]
        out[rows] = c

    # ---- sleeve
    rows = rows_of("sleeve")
    p = where[rows]
    s, v = local[rows].T
    m = len(body.SLEEVE) - 1
    c = cloth(target, red, RED, s * 0.38, v * 0.28, p, 0.8, 8)
    twill(c, s * 0.38, v * 0.28)
    drape = np.ones((len(rows), 3))
    folds(drape, p, s * 2 * np.pi * 2 + v * 24, v * 9, 0.44, 47)
    c *= drape
    body_ = v < 6.6 / m
    weave = cloth(target, (430, 188, 476, 242), WHITE * 0.98, s * 0.38, v * 0.28, p, 0.8, 9) * drape
    for e in (0.175, 0.265):
        stripe = body_ * step(0.0205, 0.0180, np.abs(s - e))
        c += (weave - c) * stripe[:, None]
        groove(c, np.abs(s - e) - 0.0215, 0.004, 0.30, body_)
    cuff = (v > 6.9 / m) & (v < 9.2 / m)
    band = np.tile(RED * 1.04, (len(rows), 1))
    ribs(band, s * 0.30, 0.30 / 26)
    c[cuff] = band[cuff]
    groove(c, v - 6.8 / m, 0.018, 0.55)
    c *= (1 - 0.70 * step(8.6 / m, 9.4 / m, v))[:, None]
    out[rows] = c

    # ---- bag, straps
    blue = (375, 610, 415, 700)
    rows = rows_of("strap")
    p = where[rows]
    u, v = local[rows].T
    e = np.abs(u - 0.5)
    c = cloth(target, blue, NAVY * 1.12, u * 0.06, v * 0.42, p, 0.8, 10)
    sewn(c, (e - 0.36) * 0.062, v * 0.42, NAVY * 1.9, deep=0.30)
    groove(c, (e - 0.42) * 0.062, 0.0018, 0.40)
    mix(c, NAVY * 1.6, 0.35 * np.exp(-(((e - 0.45) / 0.02) ** 2)))
    c *= (1 - 0.35 * step(0.46, 0.50, e))[:, None]
    out[rows] = c
    rows = rows_of("buckle")
    x, y = local[rows].T
    c = np.tile([0.130, 0.125, 0.140], (len(rows), 1))
    frame = np.maximum(np.abs(x), np.abs(y))
    c *= (1 + 1.0 * np.exp(-(((frame - 0.80) / 0.07) ** 2)))[:, None]
    c *= (1 - 0.6 * np.exp(-(((np.abs(y) - 0.25) / 0.10) ** 2)) * (np.abs(x) < 0.6))[:, None]
    out[rows] = c
    rows = rows_of("web", "loop")
    p = where[rows]
    out[rows] = NAVY * 1.05 * (1 + 0.30 * np.sin((p[:, 2] + p[:, 0]) * 2 * np.pi / 0.006))[:, None]
    rows = rows_of("bag", "pocket")
    p = where[rows]
    pocket = kind[rows] == "pocket"
    q = p - body.BAG
    turn = np.arctan2(q[:, 1], q[:, 2])
    depth = q[:, 0] - 0.004 * q[:, 1] / 0.176
    c = cloth(target, blue, NAVY, p[:, 2] + p[:, 0], p[:, 1], p, 0.8, 11)
    for e in (0.046, -0.050):
        groove(c, depth - e, 0.0034, 0.50, ~pocket)
        mix(c, NAVY * 1.55, ~pocket * 0.7 * np.exp(-(((depth - e - 0.0058) / 0.0026) ** 2)))
        sewn(c, depth - e + 0.0085, turn * 0.17, NAVY * 1.9, deep=0.1, on=~pocket)
    # The zip over the top.
    top = ~pocket & (q[:, 1] > -0.06)
    c[top & (np.abs(depth - 0.006) < 0.0062)] *= 0.55
    tooth = np.sin(turn * 0.17 * 2 * np.pi / 0.0085) > 0
    c[top & (np.abs(depth - 0.006) < 0.0020) & tooth] = [0.52, 0.48, 0.46]
    side = ~pocket & (q[:, 1] < -0.02) & (np.abs(q[:, 2]) > 0.10)
    groove(c, q[:, 1] + 0.024, 0.0030, 0.5, ~pocket & (np.abs(q[:, 2]) > 0.10))
    flat = pocket & (p[:, 0] < -0.262)
    a, b = np.abs(p[:, 2]) / 0.112, (p[:, 1] - 0.544) / 0.086
    rim = np.maximum(a, np.abs(b))
    sewn(c, (rim - 0.80) * 0.10, p[:, 2] + p[:, 1], NAVY * 1.9, deep=0.3, on=flat)
    line_ = p[:, 1] - 0.594
    c[pocket & (np.abs(line_) < 0.0055)] *= 0.5
    c[pocket & (np.abs(line_) < 0.0018) & (np.sin(p[:, 2] * 2 * np.pi / 0.0085) > 0)] = [0.52, 0.48, 0.46]
    tag = pocket & (np.abs(p[:, 2] - 0.070) < 0.0050) & (np.abs(p[:, 1] - 0.578) < 0.014)
    c[tag] = GOLD * 0.95
    mix(c, NAVY * 1.7, 0.16 * step(0.10, 0.45, noise(p, 12, 68) + 0.5 * noise(p, 60, 69)))
    out[rows] = c

    # ---- shorts
    denim = (400, 990, 480, 1090)
    rows = rows_of("leg", "pelvis")
    p = where[rows]
    leg = kind[rows] == "leg"
    row = np.array(body.SHORTS[:7])[::-1]
    cx, cz = np.interp(p[:, 1], row[:, 0], row[:, 1]), np.interp(p[:, 1], row[:, 0], row[:, 2])
    turn = np.where(leg, np.arctan2(p[:, 2] - cz, p[:, 0] - cx), np.arctan2(p[:, 2], p[:, 0]))
    y = p[:, 1]
    c = cloth(target, denim, CHARCOAL, turn * 0.09, y, p, 1.0, 14)
    twill(c, turn * 0.09, y, 0.13)
    crease = np.ones((len(rows), 3))
    folds(crease, p, turn * 2 + y * 50, turn * 2 - y * 20, 0.46, 51)
    c *= np.where((leg & (y > 0.345))[:, None], crease, 1)
    grey = np.array([0.40, 0.35, 0.35])
    sewn(c, (turn - np.radians(80)) * 0.09, y, grey, deep=0.45, on=leg)
    groove(c, y - 0.3435, 0.0026, 0.60, leg)
    sewn(c, y - 0.3335, turn * 0.09, grey, deep=0.18, on=leg)
    sewn(c, y - 0.3155, turn * 0.09, grey, deep=0.18, on=leg)
    mix(c, CHARCOAL * 1.7, leg * 0.30 * np.exp(-(((y - 0.339) / 0.0030) ** 2)))
    groove(c, p[:, 2] - 0.0, 0.0040, 0.5, y > 0.41)
    c *= (1 - 0.35 * step(0.495, 0.515, y))[:, None]
    lining = leg & (y < 0.326) & (np.hypot((p[:, 0] - cx) / 0.101, (p[:, 2] - cz) / 0.081) < 0.86)
    c[lining] *= 0.35
    out[rows] = c
    rows = rows_of("cargo", "flap")
    p = where[rows]
    x, y = local[rows].T
    k = kind[rows]
    half, high = np.where(k == "flap", 0.056, 0.052), np.where(k == "flap", 0.019, 0.052)
    c = cloth(target, denim, CHARCOAL * 1.10, x * half, y * high, p, 1.0, 15)
    twill(c, x * half, y * high, 0.13)
    edge = np.minimum((1 - np.abs(x)) * half, (1 - np.abs(y)) * high)
    c *= (1 - 0.35 * step(0.004, 0.0, edge) + 0.25 * np.exp(-(((edge - 0.0075) / 0.0028) ** 2)))[:, None]
    sewn(c, np.where(k == "flap", edge, np.minimum((1 - np.abs(x)) * half, (1 + y) * high)) - 0.0090, x * half + y * high, grey, deep=0.25)
    c *= (1 - 0.45 * step(0.42, 0.72, y) * (k == "cargo"))[:, None]
    mix(c, CHARCOAL * 1.8, 0.16 * step(0.05, 0.5, noise(p, 18, 59) + 0.5 * noise(p, 60, 60)))
    out[rows] = c

    rows = rows_of("sock")
    p = where[rows]
    cz = np.interp(p[:, 1], [0.132, 0.224], [0.099, 0.0925])
    turn = np.arctan2(p[:, 2] - cz, p[:, 0] - 0.008)
    c = np.tile(WHITE * 1.02, (len(rows), 1)) * (1 + 0.10 * noise(p, 60, 16))[:, None]
    y = p[:, 1]
    band = step(0.0115, 0.0100, np.abs(y - 0.1950))
    c += (RED * 1.02 - c) * band[:, None]
    ribs(c, turn * 0.050, 0.0078, 0.26)
    groove(c, y - 0.2115, 0.0016, 0.18)
    c *= (1 - 0.35 * step(0.160, 0.146, y))[:, None]
    out[rows] = c
    shoe_paint(target, out, where, normal, kind, local)
    return out


def shoe_paint(target, out, where, normal, kind, local):
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole", "lace", "tongue")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.002
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    red = RED * [0.92, 0.88, 0.80]
    c = cloth(target, (380, 800, 470, 895), red, a + w * 0.5, y + w * 0.4, p, 0.8, 17)
    up = k == "upper"
    cream = cloth(target, (640, 1410, 715, 1455), CREAM * [1.0, 1.02, 1.05], a, w, p, 0.8, 18)
    # The rubber cap over the toes behind a curved, stitched seam.
    cap = a - 0.118 - 3.4 * w**2 + 0.55 * np.clip(0.088 - y, 0, 1)
    c += (cream - c) * (up * step(-0.0008, 0.0008, cap))[:, None]
    groove(c, cap, 0.0024, 0.50, up)
    sewn(c, cap - 0.0062, w + y, np.array([0.42, 0.32, 0.28]), deep=0.10, on=up)
    cloth_ = up & (cap < 0)
    # Lace stays, eyelets, the tongue between them.
    ahead = np.interp(y, [f[0] for f in body.FRONT], [f[1] for f in body.FRONT])
    zone = cloth_ & (a > ahead - 0.050) & (y > 0.086)
    gap = np.abs(w) - 0.018
    c *= (1 - 0.30 * zone * step(0.002, -0.002, gap))[:, None]
    groove(c, gap, 0.0020, 0.55, zone)
    stay = np.abs(w) - 0.0415
    sewn(c, a - (ahead - 0.040) - 0.25 * (np.abs(w) - 0.03), y, THREAD * 0.9, on=cloth_ & (y > 0.060) & (y < 0.146) & (np.abs(w) > 0.030))
    for h in (0.101, 0.115, 0.129, 0.142):
        r = np.hypot(np.abs(w) - 0.0330, (y - h) * 1.1)
        mix(c, [0.60, 0.55, 0.53], zone * np.exp(-(((r - 0.0052) / 0.0018) ** 2)))
        mix(c, [0.06, 0.04, 0.04], zone * step(0.0038, 0.0026, r))
    # Heel counter, padded edge, side seam.
    side = cloth_ & (np.abs(w) > 0.018) | cloth_ & (a < 0)
    sewn(c, a + 0.030 - 0.45 * (y - 0.10), y, THREAD * 0.9, on=side & (y < 0.130))
    groove(c, y - 0.1315, 0.0024, 0.40, side & (a < 0.045))
    sewn(c, y - 0.1265, a + w, THREAD * 0.9, deep=0.1, on=side & (a < 0.040))
    sewn(c, a - 0.080 + 0.2 * (y - 0.06), y, THREAD * 0.9, on=side & (y < 0.086) & (cap < -0.004))
    groove(c, y - 0.050, 0.0040, 0.50, up)
    # A gold star on both sides.
    where_ = cloth_ & (np.abs(w) > 0.030) & (np.abs(a - 0.004) < 0.035) & (y < 0.127)
    sx, sy = (a - 0.004) / 0.0290, (y - 0.0910) / 0.0290
    near = np.flatnonzero(where_)
    q = c[near]
    star_paint(q, sx[near], sy[near])
    c[near] = q
    inside = up & (y > 0.122) & (np.hypot((a + 0.002) / 0.055, w / 0.0412) < 0.88)
    c[inside] *= 0.35
    c *= np.where(up & (cap > 0), 1 - 0.22 * step(0.0, 0.30, noise(p, 20, 94) + 0.6 * noise(p, 60, 95)), 1)[:, None]
    # Sole: a grooved band, small notches at the ground, dust.
    sole = k == "sole"
    q = cloth(target, (520, 1450, 600, 1480), CREAM, a + w, y, p, 0.8, 19)
    groove(q, y - 0.0335, 0.0018, 0.35)
    sewn(q, y - 0.0385, a + w, np.array([0.40, 0.31, 0.27]), deep=0.08)
    arc = np.arctan2(w / 0.064, (a - 0.065) / 0.131)
    dist = np.where(np.abs(np.sin(arc)) > 0.8, a, w)
    q *= (1 - 0.70 * step(0.55, 0.80, np.sin(dist * 2 * np.pi / 0.024)) * step(0.0125, 0.0095, y))[:, None]
    mix(q, [0.40, 0.28, 0.21], 0.55 * step(0.022, 0.0, y) + 0.35 * step(0.05, 0.4, noise(p, 24, 96) + 0.5 * noise(p, 70, 97)))
    q[normal[rows][:, 1] < -0.6] = [0.30, 0.22, 0.18]
    c[sole] = q[sole]
    tongue = k == "tongue"
    u, v = local[rows].T
    t = cloth(target, (380, 800, 470, 895), red * 0.95, w, y, p, 0.8, 20)
    sewn(t, (np.maximum(np.abs(u), np.abs(v)) - 0.74) * 0.026, w + y, THREAD * 0.9)
    c[tongue] = t[tongue]
    lace = k == "lace"
    c[lace] = (np.array([0.690, 0.625, 0.580]) * (1 + 0.35 * noise(p, 150, 90) + 0.10 * np.sin((a + w + y) * 2 * np.pi / 0.004))[:, None])[lace]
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
        groove(c, v - e, 0.020, 0.20, finger & ~is_thumb)
    groove(c, v - 0.55, 0.020, 0.18, is_thumb)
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


SOFT = {"jacket": 0.45, "collar": 0.6, "sleeve": 0.6, "cargo": 0.55, "flap": 0.55, "cap": 0.55, "peak": 0.55, "star": 0.4, "badge": 0.4, "zip": 0.5, "pull": 0.3, "button": 0.5}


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
    out = dress_paint(target, where, normal, kind, local)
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
    # The tone of his chin runs down into the collar without a step.
    p = where[rows]
    c = flesh(p, 0.0)
    mix(c, [0.66, 0.38, 0.28], 0.12 - 0.05 * step(0.900, 0.800, p[:, 1]))
    out[rows] = c
    rows = np.flatnonzero(kind == "shin")
    p, n = where[rows], normal[rows]
    knee = np.hypot((p[:, 1] - 0.318) / 0.024, (p[:, 2] - 0.085) / 0.030)
    out[rows] = flesh(p, 0.42 * step(1.3, 0.3, knee) * (n[:, 0] > 0) + 0.10 * step(0.0, -0.7, n[:, 0]))
    groove(out, np.where(kind == "shin", knee_line(where), 1), 0.10, 0.12)
    rows = np.flatnonzero(kind == "ear")
    q = h[rows]
    c = flesh(q, 0.20)
    cup = np.hypot((q[:, 0] - body.EAR_U + 0.002) / 0.017, (q[:, 1] - body.EAR_V) / 0.025)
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
    # The collar hides the throat from the sky, not from the eye.
    light[kind == "neck"] = 0.5 + 0.5 * light[kind == "neck"]
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings and inner edges stay out of the far tiers, which would smear them over the outside.
    hidden = (kind == "sleeve") & (local[:, 1] > 8.4 / (len(body.SLEEVE) - 1)) | (kind == "leg") & (where[:, 1] < 0.308) | (kind == "upper") & (where[:, 1] > 0.144) & (np.abs(normal[:, 1]) > 0.5)
    return used, where, normal, kind, tone(out), tone(fear), np.where(hidden, "none", kind)


def knee_line(p):
    return np.where(p[:, 0] > 0.03, np.abs(np.hypot((p[:, 1] - 0.322) / 0.020, (p[:, 2] - 0.085) / 0.026) - 1), 1)


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "hand", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


FAMILY = {"finger": "hand", "lock": "hair", "star": "cap", "button": "cap", "badge": "none", "zip": "jacket", "pull": "none", "inner": "none", "buckle": "none", "web": "none", "loop": "none", "pocket": "bag", "pelvis": "leg", "sole": "upper", "tongue": "none", "under": "none", "plug": "none", "nape": "none", "tee": "none", "wound": "none", "flap": "cargo"}
SHARED = ("sleeve", "hand", "finger", "leg", "cargo", "flap", "shin", "sock", "sole", "upper", "tongue", "lace", "strap", "buckle", "web", "zip", "ear")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(b.n))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    names = FAMILY | ({"strap": "none", "collar": "jacket", "sock": "shin", "lace": "upper"} if b.lod == 2 else {})
    family = lambda a: np.array([names.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        if not len(his):
            continue
        his = his[:: max(1, len(his) // 150000)]
        turn = 0.03 if part in ("jacket", "leg") else 0.06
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
    if b.lod == 2:
        # The straps are paint only here.
        y, z = where[:, 1], np.abs(where[:, 2])
        at_ = np.interp(y, [0.588, 0.665, 0.742, 0.79], [0.130, 0.114, 0.098, 0.090])
        out[(kind == "jacket") & (np.abs(z - at_) < 0.026) & (where[:, 0] > 0.0) & (y > 0.58)] = grade(NAVY * 1.1)
    out[kind == "under"] = grade(np.array([0.110, 0.055, 0.038]))
    # The star on the cap, which has no geometry of its own here.
    rows = np.flatnonzero(kind == "cap")
    h = to_head(where[rows])
    mid = body.cap_at(np.array([0.0]), np.array([0.58]))[0]
    q = out[rows]
    star_paint(q, h[:, 2] / 0.050, (h[:, 1] - mid[1]) / 0.043, h[:, 0] > 0.03)
    out[rows] = np.where((star_r(h[:, 2] / 0.050, (h[:, 1] - mid[1]) / 0.043) < 1.2)[:, None] & (h[:, 0:1] > 0.03), grade(q), out[rows])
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
    mix(sick, [0.43, 0.40, 0.36], bare * 0.30 * step(0.05, 0.50, noise(p, 17, 124) + 0.5 * noise(p, 52, 125)))

    # Old blood and dirt on what he wears: heavy on cuffs, hems and shoes, spattered from the mouth down.
    gear = ~bare & ~np.isin(kind, HAIR) & ~np.isin(kind, ("plug", "wound"))
    y = p[:, 1]
    rough = noise(p, 11, 126) + 0.55 * noise(p, 31, 127) + 0.30 * noise(p, 88, 128)
    cuff = np.isin(kind, ("sleeve",)) * step(0.665, 0.585, y)
    shoe = np.isin(kind, ("upper", "sole", "lace", "tongue", "sock"))
    low = 0.30 * cuff + 0.12 * (kind == "jacket") * step(0.62, 0.52, y) + shoe * (0.10 + 0.12 * step(0.09, 0.0, y)) + 0.10 * np.isin(kind, ("leg", "cargo", "flap")) + 0.02 * np.isin(kind, ("bag", "pocket"))
    mix(sick, [0.200, 0.205, 0.140], gear * 0.74 * step(0.20, 0.46, rough + low))
    fresh = np.array([0.300, 0.030, 0.035])
    chest = np.isin(kind, ("jacket", "zip", "pull", "tee", "inner", "collar")) & (p[:, 0] > 0.0)
    drip = chest * 0.27 * np.exp(-((p[:, 2] / 0.052) ** 2)) * step(0.60, 0.79, y)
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
    wide = np.interp(v, [0.018, 0.030, 0.050, 0.068, 0.085, 0.100, 0.115, 0.130, 0.148, 0.160, 0.170, 0.176], [0.030, 0.040, 0.054, 0.060, 0.060, 0.064, 0.076, 0.092, 0.088, 0.066, 0.022, -0.030])
    mask = face * step(0.007, -0.005, a - wide - ragged)
    nose = np.exp(-((a / 0.019) ** 4) - ((v - 0.101) / 0.015) ** 4)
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
    bare = np.isin(kind, SKIN)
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
        path = WEB / f"skin.brother.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        np.savez(CACHE / f"brother.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
