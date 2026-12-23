"""Unwrap and paint the lab technician of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.lab-tech-a/paint.py

Everything is drawn from its place on the body; the grain of cloth and leather, the badge, the patch and the glass
are cut from the target picture (paint/target.webp). Each map holds the calm and the frightened face side by side; the
tiers the game draws add the turned body below, with region labels in alpha (CivilianMaterial.ts).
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
from authored import line, mix, noise, raster, sample, sky, spread, step, stroke, tile, unit
from resident_panels import infected
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_W, NOSE_V, from_head, smile, to_head

CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [1536, 384, 192]
# One face panel of the drawn tiers: width, height.
MID, LOW = [(768, 540), (384, 192), (192, 96)], [(320, 230), (128, 96), (96, 64)]
QUALITY = {"mid": 36, "low": 78}
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "arm")
HAIR = ("hair", "lock", "under")
# Height the face window of the living-face shader is measured in (faceBands.json).
TALL = 1.48
FLESH = np.array([0.880, 0.590, 0.430])
CLOTH = np.array([0.790, 0.738, 0.716])
BLUE = np.array([0.335, 0.480, 0.640])
NAVY = np.array([0.196, 0.194, 0.262])
RUBBER = np.array([0.440, 0.590, 0.830])
FRAME = np.array([0.460, 0.560, 0.800])
LEATHER = np.array([0.275, 0.222, 0.188])
RIBBON = np.array([0.105, 0.135, 0.440])
TAN = (0.62, 0.52, 0.44)


GAIN = {"face": 2.1, "ear": 1.2, "neck": 0.7, "hair": 0.4, "lock": 0.80, "under": 0.2, "goggle": 1.15, "lens": 1.7, "strap": 1.0, "jacket": 1.05, "lining": 0.3, "lapel": 1.2, "revers": 1.1, "pocket": 1.5, "flap": 1.5, "pocket2": 1.5,
        "phone": 1.2, "pen": 1.3, "cloth": 1.1, "shirt": 1.2, "yoke": 0.4, "collar": 1.2, "ribbon": 1.2, "clip": 1.6, "badge": 2.4, "wound": 0.5, "sleeve": 1.0, "patch": 2.2, "arm": 0.9, "glove": 1.0, "finger": 1.1,
        "leg": 0.95, "pelvis": 0.5, "cargo": 1.3, "cargoflap": 1.3, "sole": 1.0, "upper": 1.3, "lace": 0.6}


def unwrap(b, size):
    own = np.flatnonzero(b.twin < 0)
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
    pack.resolution, pack.padding, pack.bruteForce = size, 8 if size > 1000 else 3, True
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


# ---------------------------------------------------------------- brushes
def flesh(p, warm=0.0):
    c = np.tile(FLESH, (len(p), 1)) * (1 + 0.05 * noise(p, 22, 1) + 0.04 * noise(p, 70, 2))[:, None]
    mix(c, [0.76, 0.34, 0.24], np.broadcast_to(warm, len(p)))
    return c


def sewn(c, away, along, tint=TAN, half=0.0018, pitch=0.0125, groove=0.34):
    """A seam at distance 0: its groove and the dashes of thread in it, in metres."""
    c *= (1 - groove * np.exp(-((away / (half * 2.6)) ** 2)))[:, None]
    mix(c, tint, step(half * 1.3, half * 0.7, np.abs(away)) * ((along % pitch) < pitch * 0.66) * 0.92)


def edge_at(x, rw, rv):
    return rv * 0.86 - x * 0.05 - 0.22 * x * x / rw


def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.10, 1.24][lod]
    c = flesh(h)
    mix(c, [0.88, 0.38, 0.27], front * 0.50 * np.exp(-(((a - 0.076) / 0.028) ** 2) - ((v - 0.044) / 0.022) ** 2))
    # The ball of the nose burns red in the sun.
    mix(c, [0.86, 0.38, 0.27], front * 0.70 * np.exp(-((a / 0.028) ** 4) - ((v - NOSE_V) / 0.022) ** 4))
    mix(c, [0.84, 0.44, 0.30], front * 0.45 * np.exp(-((a / 0.014) ** 4) - ((v - NOSE_V - 0.028) / 0.018) ** 4))
    mix(c, [1.0, 0.76, 0.62], front * 0.60 * np.exp(-(((w - 0.005) / 0.0065) ** 2) - ((v - NOSE_V - 0.009) / 0.0055) ** 2))
    mix(c, [0.40, 0.15, 0.10], front * 0.70 * np.exp(-(((a - 0.0135) / 0.0052) ** 2) - ((v - NOSE_V + 0.0195) / 0.0026) ** 2))
    mix(c, [0.56, 0.26, 0.17], front * 0.45 * np.exp(-(((a - 0.0340) / 0.0032) ** 2) - ((v - NOSE_V + 0.003) / 0.0110) ** 2))
    # Shade under the curls and beside the cheeks.
    mix(c, [0.56, 0.30, 0.19], 0.50 * step(0.142, 0.172, v) + 0.30 * step(0.102, 0.120, a) * step(0.0, 0.1, h[:, 0]))
    if lod == 0:
        rng = np.random.default_rng(5)
        spot = np.zeros(len(h))
        for _ in range(130):
            fw, fv = rng.normal(0, 0.056), rng.normal(0.050, 0.013)
            if 0.022 < abs(fw) < 0.110:
                r = rng.uniform(0.0010, 0.0020)
                spot = np.maximum(spot, step(r * 1.7, r * 0.6, np.hypot(w - fw, v - fv)) * rng.uniform(0.25, 0.60))
        mix(c, [0.64, 0.29, 0.18], spot * front)
    # A few days of beard: along the jaw, on the chin, a thin moustache, up into the sideburns.
    lip = v - smile(w)
    jaw = np.interp(a, [0, 0.022, 0.046, 0.070, 0.095, 0.112, 0.124], [-0.026, -0.027, -0.018, -0.008, 0.012, 0.050, 0.095])
    beard = step(0.016, -0.012, v - jaw)
    beard = np.maximum(beard, step(0.106, 0.118, a) * step(0.110, 0.080, v) * step(0.0, 0.03, h[:, 0]))
    stache = np.exp(-(((lip - 0.0165 + 0.22 * a) / 0.0072) ** 4)) * step(0.047, 0.034, a) * step(0.0022, 0.0075, a + 0.004)
    grow = np.clip(beard * step(-0.03, 0.03, h[:, 0]) + 0.62 * stache * front, 0, 1)
    if lod == 0:
        hairs = 0.5 + 1.5 * noise(np.column_stack([w * 640, v * 150, h[:, 0] * 640]), 1, 81) + 0.9 * noise(np.column_stack([w * 1100, v * 260, h[:, 0] * 1100]), 1, 82)
        mix(c, [0.430, 0.250, 0.170], grow * 0.55)
        mix(c, [0.200, 0.115, 0.080], grow * 0.62 * step(0.45, 1.05, hairs))
    else:
        mix(c, [0.360, 0.210, 0.145], grow * 0.62)
    burn = step(0.112, 0.120, a) * step(0.040, 0.066, v) * step(0.0, 0.03, h[:, 0])
    mix(c, [0.150, 0.080, 0.056], burn * 0.90)
    for side in (-1, 1):
        x = w * side - EYE_W  # away from the nose
        y = v - EYE_V
        rw, rv = EYE_RW * big, EYE_RV * big * (1.10 if fear else 1.0)
        e = np.hypot(x / rw, (y - x * 0.03) / (rv * np.where(y > 0, 1.0, 0.95)))
        mix(c, [0.56, 0.28, 0.18], front * 0.55 * step(1.42, 1.06, e))
        mix(c, [0.100, 0.048, 0.035], front * step(1.10, 1.05, e))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.93, 0.90, 0.87], white)
        mix(c, [0.56, 0.50, 0.52], white * 0.70 * step(0.35, 0.95, y / rv))
        # He looks to his left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0075 - side * (EYE_W - 0.003), y + 0.0005
        r = np.hypot(ix, iy * 0.92) / ((0.0138 if fear else 0.0186) * big)
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.095, 0.045, 0.028], iris)
        inner = np.tile([0.440, 0.215, 0.075], (len(h), 1)) * (1 + 0.24 * np.sin(ray * 23) + 0.14 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.93, 0.80, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.86, 0.55, 0.20], k * step(0.10, 0.75, -iy / (0.018 * big)) * step(0.35, 0.6, r) * (0.70 + 0.30 * np.sin(ray * 23)))
        mix(c, [0.10, 0.060, 0.05], k * 0.70 * step(0.05, 0.8, iy / (0.018 * big)))
        mix(c, [0.020, 0.015, 0.015], iris * step(0.54, 0.46, r))
        glint = np.hypot((ix + 0.0060) / 0.0042, (iy - 0.0075) / 0.0048) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.86, 0.80, 0.74], front * 0.7 * step(1.3, 0.7, np.hypot(ix - 0.0070, iy + 0.0080) / (0.0020 * big)))
        # The upper lid hangs over the top of the eye; wide open in fright.
        edge = edge_at(x, rw, rv) + 0.24 * rv * fear
        lid = front * step(1.10, 1.03, e) * step(-0.0006, 0.0006, y - edge)
        mix(c, np.array([0.800, 0.490, 0.345]), lid)
        mix(c, [0.52, 0.27, 0.18], lid * 0.6 * step(0.0060, 0.0, y - edge))
        if not fear:
            mix(c, [0.50, 0.44, 0.45], front * step(1.0, 0.95, e) * 0.55 * np.exp(-(((y - edge + 0.0030) / 0.0026) ** 2)))
            mix(c, [0.060, 0.030, 0.022], front * step(1.22, 1.08, np.abs(x) / rw) * line(y, edge, (0.0024 + 0.0008 * np.clip(x / rw, -1, 1)) * big))
        else:
            mix(c, [0.060, 0.030, 0.025], front * stroke(x, y, [(-rw * 1.04, -0.003, 0.0010), (-rw * 0.70, rv * 0.70, 0.0022), (0, rv * 1.02, 0.0028), (rw * 0.74, rv * 0.80, 0.0030), (rw * 1.08, rv * 0.18, 0.0012)]))
        mix(c, [0.48, 0.23, 0.15], front * 0.6 * stroke(x, y, [(-rw * 0.86, rv * 0.92, 0.0008), (0, rv * 1.18, 0.0014), (rw * 0.90, rv * 1.00, 0.0009)]))
        mix(c, [0.60, 0.32, 0.22], front * 0.5 * stroke(x, y, [(-rw * 0.80, -rv * 1.02, 0.0008), (0, -rv * 1.30, 0.0015), (rw * 0.85, -rv * 1.00, 0.0008)]))
        up, tilt = (0.008, 0.012) if fear else (0.0, 0.0)
        up += 0.003 * (side < 0)
        # Heavy dark brows, thick at the nose.
        rows = np.array([(-0.0330, 0.0420 + up + tilt, 0.0052), (-0.018, 0.0470 + up + tilt * 0.5, 0.0088), (0.006, 0.0515 + up, 0.0088), (0.026, 0.0485 + up, 0.0062), (0.0400, 0.0400 + up, 0.0016)]) * [1, 1, [1, 1, 1.1][lod]]
        fringe = 0.0020 * noise(np.column_stack([x * 700 - y * 420, y * 60, 0 * x]), 1, 83) * (lod == 0)
        brow = stroke(x + fringe, y + fringe, rows)
        mix(c, [0.105, 0.055, 0.038], front * brow * 0.96)
        if lod == 0:
            mix(c, [0.300, 0.170, 0.110], front * brow * 0.55 * step(0.10, 0.40, noise(np.column_stack([x * 520 - y * 330, y * 70 + x * 30, 0 * x]), 1, 84)))
    if fear:
        m = np.hypot(w / 0.0245, (v - MOUTH_FEAR) / 0.0190)
        mix(c, [0.74, 0.34, 0.26], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.17, 0.035, 0.04], front * step(1.05, 0.95, m))
        mix(c, [0.62, 0.21, 0.20], front * step(1.0, 0.9, m) * step(MOUTH_FEAR - 0.008, MOUTH_FEAR - 0.013, v))
        mix(c, [0.93, 0.89, 0.82], front * step(1.0, 0.9, m) * step(MOUTH_FEAR + 0.009, MOUTH_FEAR + 0.0105, v) * (a < 0.019))
    else:
        inside = step(MOUTH_W * 0.90, MOUTH_W * 0.60, a)
        mix(c, [0.80, 0.36, 0.27], front * inside * line(lip, -0.0068, 0.0056) * 0.75)
        mix(c, [0.64, 0.30, 0.21], front * inside * line(lip, 0.0036, 0.0032) * 0.45)
        mix(c, [0.98, 0.66, 0.52], front * 0.40 * np.exp(-((w / 0.014) ** 2) - ((lip + 0.0072) / 0.0022) ** 2))
        mix(c, [0.24, 0.070, 0.050], front * step(MOUTH_W * 1.08, MOUTH_W * 0.94, a) * line(lip, 0.0, [0.0018, 0.0034, 0.0052][lod]))
        mix(c, [0.48, 0.21, 0.14], front * 0.75 * np.exp(-(((a - MOUTH_W * 1.08) / 0.0034) ** 2) - ((v - smile(np.sign(w) * MOUTH_W) - 0.002) / 0.0060) ** 2))
        mix(c, [0.36, 0.19, 0.13], front * 0.45 * np.exp(-((w / 0.018) ** 2) - ((lip + 0.0175) / 0.0032) ** 2))
    return c


MOUTH_FEAR = 0.004


def hair_paint(h, local, kind, normal):
    """Dark brown locks: strands run along each one, a warm band of light on its back, dark edges and ends."""
    c = np.tile([0.070, 0.040, 0.030], (len(h), 1))
    rows = np.flatnonzero(kind == "lock")
    x, t = local[rows].T
    seed = np.floor((x + 5) / 10)
    x = x - seed * 10
    # Strands run along the lock and gather towards its tip; three or four of them part into deeper grooves.
    q = np.column_stack([x * 0.030, t * 0.10, seed * 0.37])
    hairs = 1 + 0.55 * noise(q * [260, 10, 1], 1, 201) + 0.45 * noise(q * [560, 16, 1], 1, 202)
    tone = np.tile([0.285, 0.180, 0.128], (len(rows), 1)) * (1 + 0.20 * np.sin(seed * 1.7))[:, None] * hairs[:, None]
    groove = np.sin(x * (9.5 + 1.5 * (seed % 3)) + seed * 2.1 + 2.2 * np.sin(2.5 * t))
    mix(tone, [0.090, 0.050, 0.037], 0.85 * step(0.25, 0.95, groove))
    mix(tone, [0.480, 0.315, 0.220], 0.45 * step(0.35, 0.95, -groove))
    # A soft band of light over the back of the roll, broken up by the strands.
    shine = np.exp(-(((t - 0.44 - 0.08 * x) / 0.20) ** 2) - ((x + 0.12) / 0.62) ** 4)
    mix(tone, [0.780, 0.550, 0.380], 0.85 * shine * np.clip(hairs - 0.35, 0, 1))
    mix(tone, [0.066, 0.035, 0.026], 0.80 * step(0.74, 1.0, np.abs(x)))
    mix(tone, [0.075, 0.040, 0.030], 0.70 * np.maximum(step(0.22, 0.0, t), step(0.80, 1.0, t)))
    c[rows] = tone
    rows = np.flatnonzero(kind == "hair")
    # What shows between the locks is more hair, deeper down: waves of strands, not a cap.
    q = h[rows] - [body.HAIR_U, 0, 0]
    around = np.arctan2(q[:, 2], q[:, 0])
    waves = np.sin(around * 34 + 2.6 * np.sin(q[:, 1] * 75 + 3 * around) + 3 * noise(h[rows], 14, 87))
    c[rows] = np.array([0.215, 0.132, 0.094]) * (1 + 0.42 * waves)[:, None] * (1 + 0.7 * noise(h[rows] * [1, 0.35, 1], 150, 85) + 0.6 * noise(h[rows], 34, 86))[:, None]
    hairy = kind != "under"
    c[~hairy] *= 0.45
    c[hairy] *= (0.84 + 0.30 * step(-0.5, 0.8, normal[hairy, 1]))[:, None]
    return np.clip(c, 0.01, 1)


def weave(target, box, a, b, much):
    """Cloth of the picture as a factor round one: thread and wear, without its light."""
    x0, y0, x1, y1 = box
    patch = (target[y0:y1, x0:x1] @ LUMA).astype(np.float32)
    patch = patch / cv2.GaussianBlur(patch, (0, 0), 6)
    grey = tile(np.repeat(patch[:, :, None], 3, 2), (0, 0, x1 - x0 - 1, y1 - y0 - 1), a, b)[:, 0]
    return np.clip(1 + much * (grey - 1), 0.4, 1.9)[:, None]


def linen(target, p, a, b, seed=0):
    """The coarse off-white drill of the jacket."""
    c = np.tile(CLOTH, (len(p), 1)) * (1 + 0.09 * noise(p, 7, 41 + seed) + 0.06 * noise(p, 30, 42 + seed))[:, None]
    c *= weave(target, (345, 640, 432, 735), a * 900, b * 900, 0.55)
    # The twill of a heavy cloth, coarse enough to be seen from the game's camera.
    c *= (1 + 0.055 * np.sin((a * 0.8 + b) * 2 * np.pi / 0.0095) * (1 + noise(p, 40, 46 + seed)))[:, None]
    mix(c, [0.640, 0.520, 0.440], 0.16 * step(0.12, 0.5, noise(p, 9, 44 + seed) + 0.4 * noise(p, 40, 45 + seed)))
    return c


def chambray(target, p, a, b):
    c = np.tile(BLUE, (len(p), 1)) * (1 + 0.14 * noise(p, 9, 31) + 0.10 * noise(p, 60, 32))[:, None]
    return c * weave(target, (345, 640, 432, 735), a * 1100, b * 1100, 1.4)


def denim(target, p, a):
    c = np.tile(NAVY, (len(p), 1)) * (1 + 0.24 * noise(p, 7, 43) + 0.14 * noise(p, 60, 44))[:, None]
    return c * weave(target, (525, 1010, 590, 1100), a * 900, p[:, 1] * 900, 0.35)


def dark(q, half, much, on=1.0):
    return (1 - much * on * np.exp(-((q / half) ** 2)))[:, None]


def stud(c, x, y, r, tint=(0.52, 0.47, 0.43)):
    """A metal press stud with its shadow and its glint."""
    q = np.hypot(x, y)
    mix(c, [0.30, 0.23, 0.20], step(r * 1.65, r * 1.05, np.hypot(x, y + r * 0.35)) * 0.7)
    mix(c, tint, step(r * 1.08, r * 0.92, q))
    mix(c, [0.22, 0.18, 0.16], np.exp(-(((q - r * 0.62) / (r * 0.16)) ** 2)) * 0.6)
    mix(c, [0.95, 0.90, 0.82], step(r * 0.42, r * 0.18, np.hypot(x + r * 0.28, y - r * 0.32)))


def grime(c, p, where, seed=0, tint=(0.430, 0.320, 0.240)):
    rough = noise(p, 16, 201 + seed) + 0.6 * noise(p, 48, 202 + seed) + 0.35 * noise(p, 130, 203 + seed)
    mix(c, tint, np.clip(where, 0, 1) * step(0.02, 0.55, rough + 0.25 * where))


def dress_paint(target, where, normal, kind, local):
    out = np.zeros((len(where), 3))
    rows_of = lambda *parts: np.flatnonzero(np.isin(kind, parts))

    # ---- jacket
    rows = rows_of("jacket", "lining")
    p, k = where[rows], kind[rows]
    a, y = local[rows].T
    a, y = np.where(k == "lining", np.arctan2(p[:, 2], p[:, 0]), a), p[:, 1]
    c = linen(target, p, a * 0.17, y)
    rise = body.jacket_fold(a, y)
    c *= (1 + 20 * np.minimum(rise, 0) + 9 * np.maximum(rise, 0))[:, None]
    # Pulls round the drawn-in waist and up from the armpits, a lit ridge over each shadow.
    ax = np.abs(a) * 0.17
    for path in ([(0.075, 0.690, 0.0010), (0.150, 0.660, 0.0055), (0.250, 0.652, 0.0012)], [(0.060, 0.650, 0.0010), (0.160, 0.628, 0.0065), (0.300, 0.634, 0.0015)], [(0.120, 0.625, 0.0010), (0.220, 0.604, 0.0060), (0.330, 0.612, 0.0012)],
                 [(0.200, 0.715, 0.0012), (0.290, 0.690, 0.0060), (0.420, 0.695, 0.0014)], [(0.210, 0.840, 0.0012), (0.170, 0.790, 0.0055), (0.150, 0.730, 0.0010)], [(0.330, 0.860, 0.0012), (0.400, 0.800, 0.0060), (0.430, 0.730, 0.0010)],
                 [(0.330, 0.610, 0.0012), (0.440, 0.590, 0.0060), (0.530, 0.600, 0.0012)], [(0.160, 0.560, 0.0010), (0.175, 0.500, 0.0050), (0.165, 0.455, 0.0012)], [(0.400, 0.570, 0.0010), (0.420, 0.510, 0.0060), (0.410, 0.450, 0.0014)]):
        q = np.array(path)
        c *= (1 - 0.20 * stroke(ax, y, q))[:, None]
        c *= (1 + 0.09 * stroke(ax, y - 0.0085, q))[:, None]
    gap = np.where(p[:, 0] > 0, np.abs(p[:, 2]) - body.gap_at(y), 1)
    hem = y - body.HEM - 0.004
    sewn(c, gap - 0.0095, y, TAN, half=0.0011, pitch=0.0080, groove=0.40)
    sewn(c, np.where(np.abs(gap) > 0.012, hem - 0.0140, 1), a * 0.2, TAN, half=0.0012, pitch=0.0085, groove=0.42)
    # Side seams, the seam down the back, the yoke.
    for q in ((np.abs(a) - np.radians(97)) * 0.19, np.where(np.abs(a) > 2.5, (np.pi - np.abs(a)) * 0.18, 1), np.where(np.abs(a) > 1.8, y - 0.905 - 0.02 * np.cos(a), 1)):
        c *= dark(q, 0.0014, 0.36)
        sewn(c, q - 0.0060, y + a * 0.17, TAN, half=0.0009, pitch=0.0080, groove=0.12)
    c *= dark(hem, 0.0035, 0.35)
    right = (p[:, 2] > 0) & (p[:, 0] > 0)
    stud(c, np.where(right, gap - 0.0200, 1), y - 0.676, 0.0062, (0.60, 0.50, 0.38))
    wide = np.interp(y, [0.700, 0.755, 0.815, 0.866, 0.892, 0.914], [0.003, 0.032, 0.058, 0.077, 0.077, 0.046])
    out_ = gap - wide
    c *= (1 - 0.40 * step(0.014, 0.0, out_) * step(-0.02, 0.0, out_) * step(0.700, 0.730, y) * step(0.925, 0.905, y))[:, None]
    grime(c, p, 0.95 * step(0.500, 0.440, y) + 0.25 * step(0.02, 0.0, gap), 1)
    # Shade below the lapels and the pockets.
    c *= np.where(k == "lining", 0.45, 1)[:, None]
    out[rows] = c
    # ---- lapel and collar of the jacket
    rows = rows_of("lapel")
    p = where[rows]
    s, y = local[rows].T
    wide = np.interp(y, [0.700, 0.755, 0.815, 0.866, 0.892, 0.914], [0.003, 0.032, 0.058, 0.077, 0.077, 0.046])
    c = linen(target, p, s * wide, y, 2) * 1.05
    edge = np.minimum((1 - s) * wide, 0.917 - y)
    c *= dark(edge, 0.0030, 0.58)
    sewn(c, edge - 0.0075, y + s * wide, TAN, half=0.0011, pitch=0.0080, groove=0.40)
    c *= (1 - 0.12 * step(0.25, 0.0, s))[:, None]
    grime(c, p, 0.20 * step(0.012, 0.0, edge), 2)
    out[rows] = c
    rows = rows_of("revers")
    p = where[rows]
    s, v = local[rows].T
    c = linen(target, p, s * 0.26, v * 0.06, 3) * 1.05
    edge = np.minimum((0.98 - v) * 0.052, (1 - np.abs(s)) * 0.26)
    leaf = v > 0.10
    c *= dark(edge, 0.0030, 0.58, leaf)
    sewn(c, np.where(leaf, edge - 0.0075, 1), s * 0.26 + v * 0.05, TAN, half=0.0011, pitch=0.0080, groove=0.40)
    c *= (1 - 0.45 * step(0.05, -0.2, v))[:, None]
    out[rows] = c
    # ---- pockets
    for part, wide, high in (("pocket", 0.078, 0.058), ("flap", 0.079, 0.026), ("pocket2", 0.062, 0.062), ("cargo", 0.052, 0.056), ("cargoflap", 0.057, 0.025)):
        rows = rows_of(part)
        p = where[rows]
        x, y = local[rows].T
        navy = part.startswith("cargo")
        c = denim(target, p, x * 0.05) * 1.10 if navy else linen(target, p, x * wide, y * high, 5) * (1.06 if "flap" in part else 1.0)
        thread = (0.42, 0.33, 0.30) if navy else TAN
        # The rounded corners of the slab count to its edge.
        edge = np.minimum((1 - np.abs(x)) * wide, (1 - np.abs(y)) * high)
        edge = np.minimum(edge, (1.72 - np.abs(x) - np.abs(y)) / np.hypot(1 / wide, 1 / high))
        c *= dark(edge, 0.0028, 0.58)
        sewn(c, edge - 0.0070, x * wide + y * high, thread, half=0.0011, pitch=0.0075, groove=0.42)
        if part == "pocket2":
            sewn(c, (y - 0.72) * high, x * wide, thread, half=0.0010, pitch=0.0075, groove=0.18)
        if part in ("pocket", "cargo"):
            c *= (1 - 0.42 * step(0.28, 0.52, y))[:, None]
            soft = np.sin(x * 4 + y * 3 + 4 * noise(p, 12, 121))
            c *= (1 - 0.10 * step(0.2, 1, -soft) + 0.05 * step(0.2, 1, soft))[:, None]
        if "flap" in part:
            stud(c, x * wide, (y + 0.30) * high, 0.0060 if navy else 0.0066, (0.40, 0.36, 0.36) if navy else (0.52, 0.45, 0.38))
        if not navy:
            grime(c, p, 0.75 * step(-0.2, -1.0, y) * (part == "pocket") + 0.35 * step(0.010, 0.0, edge), 3)
        out[rows] = c
    # ---- sleeve
    rows = rows_of("sleeve")
    p = where[rows]
    s, v = local[rows].T
    n = len(body.SLEEVE) - 1
    knots = np.array([q[:3] for q in body.SLEEVE])
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(knots, axis=0), axis=1))])
    along = np.interp(v * n, np.arange(n + 1), run)
    c = linen(target, p, s * 0.58, along, 7)
    upper, cuff = v * n < 5.0, (v * n > 5.05) & (v * n < 8.0)
    drape = np.sin(s * 2 * np.pi * 3 + v * 9 + 2.5 * noise(p, 8, 47)) * step(1.2, 2.8, v * n) * upper
    c *= (1 - 0.14 * step(0.1, 1, -drape) + 0.05 * step(0.1, 1, drape))[:, None]
    sewn(c, np.where(upper, along - 0.034, 1), s * 0.58, TAN, half=0.0013, pitch=0.0085, groove=0.58)
    c *= dark(v * n - 5.00, 0.24, 0.42) * dark(v * n - 7.60, 0.26, 0.18)
    # Twisted folds of the roll.
    roll = np.sin(s * 2 * np.pi * 2 + (v * n - 6) * 2.6 + 4 * noise(p, 9, 48)) * cuff
    c *= (1 + 0.07 * step(0.2, 1, roll) - 0.16 * step(0.3, 1, -roll))[:, None]
    sewn(c, np.where(cuff, (v * n - 6.95) * 0.052 + 0.002 * np.sin(s * 12), 1), s * 0.58, TAN, half=0.0010, pitch=0.0085)
    c *= (1 - 0.50 * step(8.0, 8.7, v * n))[:, None]
    grime(c, p, 0.45 * step(6.6, 7.6, v * n) * cuff, 4)
    out[rows] = c

    # ---- shirt
    rows = rows_of("shirt", "yoke")
    p, k = where[rows], kind[rows]
    y, z = p[:, 1], p[:, 2]
    c = chambray(target, p, z, y)
    fold = np.sin(y * 70 + z * 30 + 5 * noise(p, 7, 33))
    c *= (1 - 0.16 * step(0.2, 1, -fold) + 0.08 * step(0.2, 1, fold))[:, None]
    c *= dark(np.abs(z) - 0.0150, 0.0016, 0.34) * dark(z - 0.0150, 0.004, 0.18)
    sewn(c, np.abs(z) - 0.0120, y, (0.50, 0.62, 0.74), half=0.0008, pitch=0.0070, groove=0.10)
    for at in (0.905, 0.862, 0.818, 0.774):
        stud(c, z + 0.001, y - at, 0.0056, (0.66, 0.66, 0.66))
    # The open neck shows his chest.
    chest = step(0.0, 0.004, 0.95 * (y - 0.888) - np.abs(z)) * (k == "shirt")
    c[k == "yoke"] = FLESH * 0.62
    mix(c, FLESH * 0.80, chest)
    c *= (1 - 0.45 * step(-0.012, 0.010, np.abs(z) - body.gap_at(y)) * (k == "shirt"))[:, None]
    out[rows] = c
    rows = rows_of("collar")
    p = where[rows]
    s, v = local[rows].T
    c = chambray(target, p, s * 0.36, v * 0.10) * 1.12
    leaf = v > 0.68
    c *= (1 - 0.42 * step(0.55, 0.30, v))[:, None]
    seam = np.minimum((1 - v) * 0.15, np.minimum(s, 1 - s) * 0.36)
    sewn(c, np.where(leaf, seam - 0.0060, 1), s * 0.36 + v * 0.1, (0.56, 0.68, 0.80), half=0.0010, pitch=0.0070, groove=0.25)
    c *= dark(seam, 0.0020, 0.48, leaf)
    for side in (0.055, 0.945):
        stud(c, np.where(leaf, (s - side) * 0.36, 1), (v - 0.90) * 0.12, 0.0040, (0.60, 0.60, 0.60))
    out[rows] = c

    # ---- trousers
    rows = rows_of("leg", "pelvis")
    p = where[rows]
    leg = kind[rows] == "leg"
    row = np.array(body.LEG[:11])[::-1]
    cx, cz = np.interp(p[:, 1], row[:, 0], row[:, 1]), np.interp(p[:, 1], row[:, 0], row[:, 2])
    turn = np.where(leg, np.arctan2(p[:, 2] - cz, p[:, 0] - cx), np.arctan2(p[:, 2], p[:, 0]))
    y = p[:, 1]
    c = denim(target, p, turn * 0.10)
    n = len(body.LEG) - 1
    v = np.where(leg, local[rows, 1] * n, 0)
    # Rolls of cloth pile up over the boot and swing round the knee.
    swing = np.sin(turn + y * 84 + 2.6 * np.sin(turn * 2 + 0.8) + 7 * noise(p, 7, 58))
    much = np.exp(-(((y - 0.330) / 0.045) ** 2)) + 1.1 * np.exp(-(((y - 0.235) / 0.040) ** 2)) + 0.22
    c *= (1 + leg * much * (0.32 * step(0.1, 1, swing) - 0.29 * step(0.1, 1, -swing)))[:, None]
    mix(c, [0.330, 0.325, 0.410], leg * 0.32 * np.exp(-((turn / 0.6) ** 2) - ((y - 0.39) / 0.07) ** 2) * step(-0.3, 0.3, noise(p, 40, 59)))
    for deg in (88, -92):
        q = np.where(leg, (turn - np.radians(deg)) * 0.10 + 0.0025 * np.sin(y * 40), 1)
        sewn(c, q, y, (0.40, 0.34, 0.33), half=0.0011, groove=0.5)
    sewn(c, np.where(leg & (v < 10.3), y - 0.200, 1), turn * 0.10, (0.40, 0.34, 0.33), half=0.0011, pitch=0.0090)
    seat = ~leg
    c *= dark(p[:, 2], 0.0020, 0.45, seat)
    c *= dark(y - 0.622, 0.0020, 0.40, seat)
    sewn(c, np.where(seat & (p[:, 0] > 0) & (y < 0.62), np.hypot(p[:, 2] + 0.004, np.minimum(y - 0.545, 0)) - 0.022, 1), y, (0.48, 0.37, 0.31), half=0.0010)
    stud(c, np.where(seat & (p[:, 0] > 0), p[:, 2], 1), y - 0.632, 0.0070, (0.50, 0.42, 0.34))
    grime(c, p, 0.50 * step(0.250, 0.185, y) * leg, 5, (0.270, 0.230, 0.215))
    c *= np.where(v > 10.3, 0.35, 1)[:, None]
    out[rows] = c
    small_things(target, out, where, normal, kind, local)
    boot_paint(target, out, where, normal, kind)
    return out


def small_things(target, out, where, normal, kind, local):
    rows_of = lambda part: np.flatnonzero(kind == part)
    # ---- goggles
    rows = rows_of("goggle")
    p = where[rows]
    s, v = local[rows].T
    c = np.tile(FRAME, (len(rows), 1)) * (1 + 0.10 * noise(p, 14, 101) + 0.07 * noise(p, 60, 102))[:, None]
    ring = v * 7
    for at, half, much in ((1.05, 0.20, 0.30), (2.0, 0.26, 0.45), (2.95, 0.16, 0.18), (5.0, 0.16, 0.26), (6.0, 0.22, 0.48)):
        c *= dark(np.where(s < 1.0, ring - at, 9), half, much)
    mix(c, [0.780, 0.830, 0.980], 0.50 * np.exp(-(((ring - 4.2) / 0.55) ** 2)) + 0.35 * np.exp(-(((ring - 5.4) / 0.25) ** 2)))
    c *= np.where(ring > 6.1, 0.72, 1)[:, None]
    rough = noise(p, 24, 103) + 0.7 * noise(p, 90, 104)
    mix(c, [0.470, 0.330, 0.290], 0.55 * step(0.25, 0.60, rough))
    out[rows] = c
    rows = rows_of("lens")
    x, y = local[rows].T
    # Clear glass: the curls and a warm evening behind it, a crisp window light on it.
    c = np.array([0.300, 0.330, 0.520]) + (y * 0.5 + 0.5)[:, None] * np.array([0.10, 0.13, 0.20])
    mix(c, [0.800, 0.430, 0.330], 0.80 * step(1.0, 0.10, np.hypot((x + 0.28) / 0.62, (y + 0.30) / 0.52)))
    mix(c, [0.180, 0.170, 0.300], 0.75 * step(0.72, 1.0, np.hypot(x, y)))
    r = np.hypot(x, y)
    mix(c, [0.96, 0.97, 1.0], 0.90 * step(0.075, 0.045, np.abs(r - 0.74)) * step(0.30, 0.42, y + 0.25 * x))
    mix(c, [0.90, 0.93, 1.0], 0.50 * step(0.17, 0.10, np.hypot((x - 0.30) * 0.7, y - 0.22)))
    mix(c, [0.80, 0.84, 1.0], 0.60 * step(0.05, 0.02, np.abs(r - 0.76)) * step(-0.35, -0.55, y - 0.2 * x))
    out[rows] = c
    rows = rows_of("strap")
    x, y = local[rows].T
    c = np.tile([0.400, 0.360, 0.375], (len(rows), 1)) * (1 + 0.30 * np.sin(y * 2 * np.pi * 26) + 0.3 * noise(where[rows], 80, 105))[:, None]
    mix(c, [0.620, 0.480, 0.360], 0.8 * (np.abs(np.abs(x - 0.5) - 0.36) < 0.045) * ((y * 24) % 1 < 0.6))
    c *= dark(np.abs(x - 0.5) - 0.5, 0.06, 0.6)
    # The slider of the buckle.
    mix(c, [0.560, 0.610, 0.760], (np.abs(y - 0.16) < 0.055) * (1 - 0.8 * ((np.abs(y - 0.16) < 0.022) & (np.abs(x - 0.5) < 0.33))))
    out[rows] = c
    # ---- lanyard
    rows = rows_of("ribbon")
    x, y = local[rows].T
    c = np.tile(RIBBON, (len(rows), 1)) * (1 + 0.16 * np.sin((x * 6 + y * 60) * np.pi) + 0.2 * noise(where[rows], 40, 106))[:, None]
    mix(c, [0.240, 0.300, 0.660], 0.7 * np.exp(-(((np.abs(x - 0.5) - 0.36) / 0.05) ** 2)))
    out[rows] = c
    rows = rows_of("clip")
    x, y = local[rows].T
    c = np.tile([0.600, 0.590, 0.570], (len(rows), 1)) * (1 + 0.30 * np.clip(y, -1, 1) + 0.15 * noise(where[rows], 60, 107))[:, None]
    c *= dark(y + 0.1, 0.12, 0.6) * dark(np.maximum(np.abs(x), np.abs(y)) - 0.98, 0.10, 0.45)
    out[rows] = c
    rows = rows_of("badge")
    x, y = local[rows].T
    # A steel frame round blue enamel with a white gear.
    c = np.tile([0.560, 0.560, 0.580], (len(rows), 1)) * (1 + 0.28 * y + 0.16 * noise(where[rows], 50, 108))[:, None]
    q = np.maximum(np.maximum(np.abs(x), np.abs(y + 0.04)), (np.abs(x) + np.abs(y)) * 0.70)
    c *= dark(q - 0.98, 0.07, 0.55)
    c *= dark(q - 0.76, 0.035, 0.70)
    enamel = step(0.75, 0.72, q)
    mix(c, np.array([0.110, 0.300, 0.620]), enamel)
    mix(c, [0.330, 0.560, 0.860], enamel * 0.5 * step(-0.2, 0.7, y - 0.5 * x))
    r, turn = np.hypot(x * 0.040, (y + 0.03) * 0.043) / 0.0225, np.arctan2(y + 0.03, x)
    gear = step(0.03, -0.03, r - 0.80 - 0.20 * step(-0.25, 0.25, np.cos(turn * 8 + 0.4)))
    c *= (1 - 0.35 * enamel * step(1.25, 0.95, np.hypot(x * 0.040 - 0.001, (y + 0.03) * 0.043 + 0.0015) / 0.0225))[:, None]
    mix(c, [0.900, 0.900, 0.900], gear)
    mix(c, [0.360, 0.420, 0.500], step(0.42, 0.36, r))
    mix(c, [0.780, 0.760, 0.720], step(0.27, 0.21, r))
    out[rows] = c
    rows = rows_of("patch")
    x, y = local[rows].T
    c = np.tile([0.055, 0.055, 0.065], (len(rows), 1)) * (1 + 0.5 * noise(where[rows], 90, 110))[:, None]
    # Five points, each with a lit and a shaded half.
    turn = np.arctan2(x, y) + 0.12
    part = (turn + np.pi / 5) % (2 * np.pi / 5) - np.pi / 5
    long, short, b5 = 0.82, 0.34, np.pi / 5
    edge = long * short * np.sin(b5) / (long * np.sin(np.abs(part)) + short * np.sin(b5 - np.abs(part)))
    star = step(0.03, -0.03, np.hypot(x, y) - edge)
    mix(c, [0.900, 0.900, 0.920], star)
    mix(c, [0.450, 0.450, 0.500], star * (part > 0) * 0.85)
    c[np.maximum(np.abs(x), np.abs(y)) > 0.90] = [0.30, 0.28, 0.28]
    out[rows] = c
    # ---- what the chest pocket holds
    rows = rows_of("phone")
    x, y = local[rows].T
    c = np.tile([0.105, 0.105, 0.125], (len(rows), 1)) * (1 + 0.25 * noise(where[rows], 40, 109))[:, None]
    edge = np.maximum(np.abs(x), np.abs(y))
    mix(c, [0.430, 0.390, 0.350], step(0.86, 0.94, edge) * step(1.04, 0.98, edge))
    mix(c, [0.330, 0.350, 0.420], 0.6 * step(0.12, 0.0, np.abs(x - 0.3 - y * 0.5)) * (edge < 0.85))
    out[rows] = c
    rows = rows_of("pen")
    x, y = local[rows].T
    c = np.tile([0.880, 0.260, 0.080], (len(rows), 1)) * (1.05 - 0.35 * np.abs(x + 0.2))[:, None]
    c *= dark(y - 0.30, 0.05, 0.5)
    mix(c, [1.0, 0.62, 0.38], 0.7 * np.exp(-(((x + 0.35) / 0.18) ** 2)))
    out[rows] = c
    rows = rows_of("cloth")
    x, y = local[rows].T
    c = linen(target, where[rows], x * 0.03, y * 0.06, 9) * 1.08
    c *= dark(x - 0.25 + 0.15 * y, 0.07, 0.25) * dark(np.maximum(np.abs(x), np.abs(y)) - 1.0, 0.08, 0.35)
    out[rows] = c
    # Raw flesh round a bone.
    rows = rows_of("wound")
    p = where[rows]
    r = np.hypot(*local[rows].T)
    c = np.tile([0.50, 0.040, 0.045], (len(p), 1)) * (0.9 + 1.0 * noise(p, 38, 111) + 0.5 * noise(p, 110, 112))[:, None]
    mix(c, [0.80, 0.70, 0.55], step(0.34, 0.27, r))
    mix(c, [0.30, 0.030, 0.030], step(0.15, 0.10, r))
    mix(c, [0.24, 0.012, 0.016], step(0.86, 0.98, r) * 0.8)
    out[rows] = c


def boot_paint(target, out, where, normal, kind):
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole", "lace")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2]
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    c = np.tile(LEATHER, (len(rows), 1)) * (1 + 0.26 * noise(p, 15, 91) + 0.18 * noise(p, 44, 92) + 0.12 * noise(p, 120, 93))[:, None]
    c *= weave(target, (378, 1285, 452, 1340), (a + z) * 700, (y + w) * 700, 0.9)
    up = k == "upper"
    # Worn pale where it creases and on the round of the toe.
    mix(c, [0.560, 0.430, 0.330], up * 0.55 * step(0.05, 0.45, noise(p, 20, 94) + 0.6 * noise(p, 60, 95)) * step(0.2, 0.9, normal[rows, 1]))
    # The toe cap: a double row of thread over the curve of the foot.
    cap = a - 0.092 - 3.0 * w**2 + 0.30 * np.clip(0.11 - y, 0, 1)
    thread = (0.56, 0.45, 0.34)
    c *= dark(cap, 0.0024, 0.55, up & (y < 0.150))
    for d in (0.0065, 0.0125):
        sewn(c, np.where(up & (y < 0.150), cap + d, 1), w + y, thread, half=0.0010, pitch=0.0075, groove=0.18)
    # Quarters, heel counter and the stays for the laces.
    heel = a + 0.045 + 0.45 * (y - 0.10)
    c *= dark(heel, 0.0022, 0.50, up & (y > 0.055))
    sewn(c, np.where(up, heel - 0.0065, 1), y, thread, half=0.0010, pitch=0.0075, groove=0.18)
    stay = up & (y > 0.120) & (a > 0.020) & (cap < 0)
    c *= dark(np.abs(w) - 0.0470, 0.0020, 0.55, stay)
    sewn(c, np.where(stay, np.abs(w) - 0.0420, 1), a + y, thread, half=0.0009, pitch=0.0075, groove=0.12)
    c *= (1 - 0.55 * stay * step(0.0215, 0.0165, np.abs(w)))[:, None]
    for h in (0.141, 0.159, 0.177, 0.195, 0.213):
        q = np.hypot(np.abs(w) - 0.0315, (y - h) * 1.1)
        mix(c, [0.560, 0.480, 0.360], stay * step(0.0052, 0.0042, q))
        mix(c, [0.060, 0.045, 0.040], stay * step(0.0030, 0.0020, q))
    c *= dark(y - 0.058, 0.0050, 0.60, up)
    grime(c, p, up * (0.30 + 0.6 * step(0.095, 0.060, y)), 6, (0.500, 0.390, 0.290))
    c *= (1 - 0.30 * step(0.195, 0.225, y) * up)[:, None]
    sole = k == "sole"
    q = np.tile([0.250, 0.190, 0.155], (len(rows), 1)) * (1 + 0.24 * noise(p, 20, 97))[:, None]
    grime(q, p, 0.85 * sole, 7, (0.430, 0.330, 0.250))
    q *= dark(y - 0.0500, 0.0022, 0.55) * dark(y - 0.0330, 0.0016, 0.45)
    # Lugs: gaps cut up from the ground, all the way round.
    around = np.where(np.abs(normal[rows, 0] * c0 + normal[rows, 2] * s0) > 0.65, w, a)
    slot = np.abs(around % 0.0260 - 0.0130)
    mix(q, [0.030, 0.024, 0.022], step(0.0046, 0.0034, slot) * step(0.0230, 0.0200, y) * 0.96)
    q[normal[rows, 1] < -0.8] *= 0.4
    c[sole] = q[sole]
    lace = k == "lace"
    c[lace] = (np.array([0.560, 0.430, 0.300]) * (1 + 0.22 * noise(p, 150, 90) + 0.22 * np.sin((a + w) * 2 * np.pi / 0.006))[:, None])[lace]
    out[rows] = c


# What the bench's midday light shows for each paint value.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.03, 0.07, 0.14, 0.22, 0.34, 0.43, 0.54, 0.65, 0.81, 1.0]


def grade(c):
    """Paint that comes out as the picture once the game's light is on it."""
    return np.interp(c, SHOWN, PAINT)


def near_tier(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(b.n)), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    # Coordinates that wrap once round a tube: finish the seam face on its own side.
    tri = b.local[b.f[face]][:, :, 0]
    wrap = np.where(np.isin(kind, ("hair", "jacket")), 2 * np.pi, 1.0)[:, None]
    lift = tri + wrap * (tri < tri.max(1, keepdims=True) - wrap / 2)
    seam = np.isin(kind, ("hair", "sleeve", "arm", "glove", "finger", "goggle", "leg", "jacket")) & (np.ptp(tri, axis=1) > wrap[:, 0] / 2)
    local[seam, 0] = (lift[seam] * bary[seam]).sum(1)
    past = (kind == "jacket") & (local[:, 0] > np.pi)
    local[past, 0] -= 2 * np.pi
    out = dress_paint(target, where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(h[hairy], local[hairy], kind[hairy], normal[hairy])
    rows = np.flatnonzero(kind == "neck")
    out[rows] = flesh(where[rows], 0.10 + 0.25 * step(1.050, 0.970, where[rows][:, 1])) * (1 - 0.30 * step(1.010, 0.950, where[rows][:, 1]) - 0.34 * step(1.020, 1.085, where[rows][:, 1]))[:, None]
    rows = np.flatnonzero(np.isin(kind, ("arm", "glove", "finger")))
    p, n = where[rows], normal[rows]
    elbow, wrist, d, thumb, back = body.hand_frame(1)
    q = (p - wrist) / body.HAND
    along, a, o = q @ d, q @ thumb, n @ back
    u, v = local[rows].T
    skin, finger = kind[rows] == "arm", kind[rows] == "finger"
    c = np.tile(RUBBER, (len(rows), 1)) * (1 + 0.10 * noise(p, 16, 113) + 0.07 * noise(p, 60, 114))[:, None]
    bare = flesh(p, 0.10)
    # Fine dark hairs and freckles on the forearm.
    mix(bare, [0.500, 0.250, 0.160], 0.45 * step(0.22, 0.42, noise(p * [1, 0.30, 1], 190, 115)) * step(-0.4, 0.4, o))
    mix(bare, [0.560, 0.260, 0.180], 0.60 * step(0.72, 0.66, p[:, 1]) * 0 + 0.55 * step(0.36, 0.44, noise(p, 110, 116)))
    c[skin] = bare[skin]
    hinge = np.where(u >= 7.9, 0.55, 0.50)
    # Rubber wrinkles across the joints and round the wrist; a lit strip along each finger's back.
    wrinkle = np.zeros(len(rows))
    for e in (hinge, np.where(u >= 7.9, 2, 0.76)):
        for k in (-0.040, 0.0, 0.040):
            wrinkle = np.maximum(wrinkle, finger * np.exp(-(((v - e - k) / 0.011) ** 2)))
    glove = kind[rows] == "glove"
    pull = np.sin(v * 58 + 1.6 * np.sin(u * 2 * np.pi * 2) + 3 * noise(p, 14, 117))
    wrinkle = np.maximum(wrinkle, glove * step(0.35, 0.95, pull) * np.exp(-(((v - 0.42) / 0.16) ** 2)))
    c *= (1 - 0.30 * wrinkle)[:, None]
    mix(c, [0.700, 0.800, 0.970], (finger | glove) * 0.38 * step(0.35, 0.95, o) * step(-0.1, 0.35, noise(p, 34, 118) + 0.3))
    mix(c, [0.250, 0.350, 0.610], finger * 0.16 * step(0.30, 0.0, v) + (finger | glove) * 0.30 * step(-0.2, -0.9, o))
    # The nail shows through at each tip.
    face = np.where(u >= 7.9, n @ unit(thumb * 0.75 + back * 0.65), n @ unit(back + d * 0.35))
    nail = np.maximum(np.abs(v - 0.90) / 0.105, (1 - face) / 0.30)
    c *= (1 - finger * 0.32 * np.exp(-(((nail - 1.0) / 0.16) ** 2)) * (face > 0.3))[:, None]
    # Palm lines, tendons on its back, and the rolled rim.
    palm = glove & (o < -0.3)
    for pts in ([(0.010, 0.030, 0.0014), (0.034, 0.012, 0.0018), (0.060, 0.010, 0.0012)], [(0.048, -0.034, 0.0012), (0.052, 0.000, 0.0017), (0.064, 0.026, 0.0011)]):
        c *= (1 - palm * 0.38 * stroke(along, a, pts))[:, None]
    for e in (0.0220, 0.0, -0.0215):
        c *= (1 - glove * (o > 0.3) * 0.22 * np.exp(-(((a - e) / 0.0040) ** 2)) * step(0.020, 0.055, along))[:, None]
    rim = v * 7
    c *= (1 - glove * (0.62 * np.exp(-(((rim - 1.85) / 0.20) ** 2)) + 0.55 * step(0.75, 0.2, rim)))[:, None]
    mix(c, [0.700, 0.800, 0.970], glove * 0.60 * np.exp(-(((rim - 1.2) / 0.22) ** 2)))
    out[rows] = c
    # What the turned hands keep: black nails and creases.
    claw = np.zeros((len(kind), 2))
    claw[rows] = np.column_stack([finger * step(1.12, 0.92, nail), wrinkle * 0.8])
    rows = np.flatnonzero(kind == "ear")
    q = h[rows]
    c = flesh(q, 0.26)
    cup = np.hypot((q[:, 0] - body.EAR[0] - 0.002) / 0.016, (q[:, 1] - body.EAR[1] - 0.001) / 0.029)
    mix(c, [0.52, 0.22, 0.14], step(1.10, 0.50, cup) * 0.70)
    mix(c, [0.50, 0.22, 0.14], np.exp(-(((cup - 1.22) / 0.14) ** 2)) * 0.55)
    mix(c, [0.78, 0.40, 0.27], np.exp(-(((cup - 0.62) / 0.12) ** 2)) * (q[:, 0] < body.EAR[0] + 0.006) * 0.7)
    mix(c, [0.92, 0.54, 0.39], np.exp(-(((cup - 1.55) / 0.22) ** 2)) * 0.5)
    out[rows] = c
    rows = np.flatnonzero(kind == "face")
    fear = out.copy()
    out[rows], fear[rows] = face_paint(h[rows], False, 0), face_paint(h[rows], True, 0)
    # The sewn badge throws no shade: the left sleeve shares this paint and has none.
    light = 0.46 + 0.62 * sky(apart(b.v, b.part), b.f[b.part[b.f[:, 0]] != "patch"], apart(where, kind), normal) ** 0.8
    light = np.minimum(light, 1.05)
    soft = np.where(np.isin(kind, SKIN), 0.60, np.where(np.isin(kind, HAIR), 0.60, np.where(np.isin(kind, ("badge", "patch", "goggle")), 0.35, np.where(kind == "lens", 0.10, 0.80))))
    light = 1 - (1 - light) * soft
    light[kind == "wound"] = 1.0
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings and inner edges stay out of the far tiers, which would smear them over the outside.
    hidden = (kind == "sleeve") & ((local[:, 1] > 0.86) | (local[:, 1] < 0.05)) | (kind == "leg") & (local[:, 1] > 0.92)
    return used, where, normal, kind, tone(out), tone(fear), np.where(hidden, "none", kind), claw


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "arm", "glove", "finger", "patch"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


FAMILY = {"finger": "glove", "lock": "hair", "under": "none", "lens": "goggle", "strap": "none", "lining": "none", "lapel": "jacket", "revers": "jacket", "pocket": "jacket", "flap": "jacket", "pocket2": "jacket", "phone": "jacket", "pen": "jacket",
          "cloth": "jacket", "shirt": "jacket", "yoke": "none", "ribbon": "jacket", "clip": "jacket", "pelvis": "leg", "cargo": "leg", "cargoflap": "leg", "patch": "sleeve", "sole": "upper", "lace": "none", "wound": "none"}
SHARED = ("ear", "sleeve", "arm", "glove", "finger", "leg", "cargo", "cargoflap", "sole", "upper", "goggle", "lens", "lapel", "pocket", "flap")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(b.n))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k, _ = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    names = FAMILY | ({"collar": "jacket", "badge": "jacket"} if b.lod == 2 else {})
    family = lambda a: np.array([names.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        if not len(his):
            continue
        his = his[:: max(1, len(his) // 150000)]
        turn = 0.03 if part in ("jacket", "leg") else 0.08
        # The trunk is asked a little outside itself, so lapels and pockets win over the cloth they shade.
        off = 0.016 if part == "jacket" else 0.0
        _, i = cKDTree(np.c_[p[his], n[his] * turn]).query(np.c_[where[mine] + normal[mine] * off, normal[mine] * turn], k=60 if part == "glove" else 8 if b.lod == 1 else 20)
        out[mine] = colour[his][i].mean(1)
        if part == "hair":
            # The curls as they are seen from outside: of the points in one direction the outermost show.
            mid = np.array([body.HAIR_U, 0.130, 0.0])
            a, d = to_head(where[mine]) - mid, to_head(p[his]) - mid
            far = np.linalg.norm(d, axis=1)
            _, i = cKDTree(d / far[:, None]).query(unit(a), k=10)
            w = np.exp((far[i] - far[i].max(1, keepdims=True)) / 0.004)
            seen = (colour[his][i] * w[:, :, None]).sum(1) / w.sum(1, keepdims=True)
            out[mine] = np.clip(seen * (1.10 if b.lod == 1 else 1.15), 0, 1)
    # The closed trunk of the far tiers shows trousers through the opening of the skirt.
    front = (kind == "jacket") & (where[:, 0] > 0.03) & (np.abs(where[:, 2]) < body.gap_at(where[:, 1])) & (where[:, 1] < 0.625)
    out[front] = grade(NAVY * 0.8)
    # Pen and phone are too small for the search above to find them.
    x, y, z = where.T
    chest = (kind == "jacket") & (x > 0.03)
    out[chest & (np.abs(z + 0.140 + 0.4 * (y - 0.83)) < 0.026) & (np.abs(y - 0.835) < 0.050)] = grade(np.array([0.115, 0.115, 0.140]))
    out[chest & (np.abs(z + 0.099) < 0.015) & (np.abs(y - 0.818) < 0.034)] = grade(np.array([0.860, 0.270, 0.090]))
    out[kind == "under"] = grade(np.array([0.120, 0.070, 0.050]))
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind, np.zeros((len(kind), 2))


# ---------------------------------------------------------------- maps
# Heights on his face and where the shared turned face has them.
OWN = [-0.110, -0.072, 0.010, NOSE_V, EYE_V, EYE_V + 0.047, 0.210]
SHARE = [0.000, 0.028, 0.075, 0.106, 0.144, 0.188, 0.250]


def turned(colour, where, kind, near, claw):
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay his."""
    xyz = where / TALL
    head = np.isin(kind, ("face", "ear", "goggle", "lens", "strap", *HAIR))
    neck = J["head"][1] / TALL
    h = to_head(where[head])
    xyz[head] = np.column_stack([h[:, 0], np.interp(h[:, 1], OWN, SHARE) * 0.97, h[:, 2]]) / TALL + [0, neck, 0]
    # The same landmarks as in infectedLandmarks.json: eyes in his own sockets, the snarl under his nose.
    config = {"face_band": (neck + 0.0198, neck + 0.0198 + 0.126), "snarl": 0.15}
    bare = np.isin(kind, SKIN)
    sick, eyes = infected(colour[None] * 255.0, xyz.T[:, None], config, 23, bare[None])
    sick, eyes = sick[0] / 255.0, eyes[0]
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    rot(sick, where, kind, xyz, config, claw)
    outer = eyes & (near | (np.abs(to_head(where)[:, 1] - EYE_V) > 0.011))
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    over = head & (kind != "face") & (kind != "ear")
    sick[over] = colour[over] * [0.88, 0.84, 0.79]
    sick[kind == "wound"] = colour[kind == "wound"]
    # The living man never loses a limb: his raw ends wear the cloth round them, should a wide swing bare an edge.
    raw = (kind == "wound") & (np.abs(where[:, 2]) > 0.056)
    colour[raw & (where[:, 1] > 0.70)] = grade(CLOTH * 0.62)
    colour[raw & (where[:, 1] <= 0.70)] = grade(NAVY * 0.70)
    # His throat is torn open: what a lost head leaves behind.
    rows = np.flatnonzero(kind == "neck")
    p = where[rows]
    raw = np.tile([0.46, 0.035, 0.040], (len(rows), 1)) * (0.9 + 1.0 * noise(p, 38, 151) + 0.6 * noise(p, 110, 152))[:, None]
    much = step(1.000, 1.016, p[:, 1] + 0.012 * noise(p, 40, 153))[:, None]
    sick[rows] += (raw - sick[rows]) * much
    # Old blood and dirt on his clothes: down the shirt, on gloves, cuffs, hem and boots.
    gear = ~bare & ~np.isin(kind, HAIR) & ~np.isin(kind, ("wound", "goggle", "lens", "strap"))
    rough = noise(where, 11, 126) + 0.55 * noise(where, 31, 127) + 0.30 * noise(where, 88, 128)
    bib = step(0.13, 0.03, np.abs(where[:, 2])) * step(0.0, 0.05, where[:, 0]) * step(0.62, 0.95, where[:, 1]) * (where[:, 1] < 1.1)
    mix(sick, [0.230, 0.225, 0.150], gear * 0.60 * step(0.18, 0.46, rough))
    hands = np.isin(kind, ("glove", "finger"))
    mix(sick, [0.300, 0.020, 0.024], gear * 0.85 * step(0.12, 0.30, 0.34 * bib + 0.12 * (kind == "sleeve") + 0.22 * hands - 0.10 + noise(where, 15, 129) + 0.5 * noise(where, 47, 130)))
    mix(sick, [0.090, 0.060, 0.070], claw[:, 1] * 0.6)
    mix(sick, [0.075, 0.050, 0.045], claw[:, 0] * 0.8)
    # Rents in the cloth: a dark slit with frayed pale lips.
    for part, spots in TORN.items():
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        for (x, y, z), (dy, dz), half in spots:
            on = p[:, 0] * x > 0 if x else np.ones(len(p), bool)
            path = [(z - dz, y - dy, 0.0008), (z, y + 0.004, half), (z + dz, y + dy, 0.0008)]
            q = sick[rows]
            fray = 0.0035 * noise(p, 160, 131)
            wide = [(a, b, c + 0.0045) for a, b, c in path]
            mix(q, [0.62, 0.50, 0.45], on * 0.75 * stroke(p[:, 2] + fray, p[:, 1] + fray, wide))
            mix(q, [0.085, 0.030, 0.034], on * stroke(p[:, 2] + fray, p[:, 1], path))
            sick[rows] = q
    return sick, eyes & (kind == "face")


# Place, reach of the slit (up, across) and half width, by garment.
TORN = {
    "jacket": [((1, 0.800, 0.150), (0.034, 0.020), 0.0075), ((1, 0.600, -0.120), (-0.012, 0.030), 0.0060), ((-1, 0.840, 0.060), (0.034, 0.024), 0.0080), ((-1, 0.700, -0.070), (-0.022, 0.028), 0.0070), ((-1, 0.510, 0.110), (0.030, 0.014), 0.0070)],
    "sleeve": [((1, 0.860, 0.290), (0.020, 0.022), 0.0070), ((-1, 0.880, 0.260), (-0.018, 0.024), 0.0070)],
    "leg": [((1, 0.360, 0.120), (0.006, 0.030), 0.0090), ((1, 0.290, 0.150), (-0.008, 0.022), 0.0060)],
}


def rot(sick, where, kind, xyz, config, claw):
    """Her own turned face over the shared one: no edge round its window, a mask of blood from chin to eyes, a deep furrow."""
    rows = np.flatnonzero(kind == "face")
    x, y, z = xyz[rows].T
    chin, brow = config["face_band"]
    q, u, k = sick[rows], np.abs(z) / 0.075, (y - chin) / (brow - chin)
    h = to_head(where[rows])
    # The wounds are laid out on the shared face's heights.
    v, w = np.interp(h[:, 1], OWN, SHARE), h[:, 2]
    pale = (q[:, 1] > q[:, 0] * 0.98) & (q[:, 1] > 0.30)
    inside = step(1.02, 0.45, u) * step(-0.03, 0.18, k) * step(1.03, 0.85, k) * (x > 0.043)
    grain = 1 + 0.10 * noise(where[rows], 40, 141) + 0.12 * noise(where[rows], 14, 142)
    tone = np.array([0.475, 0.560, 0.462]) * (1 + 0.14 * inside - 0.16 * step(0.105, 0.125, np.abs(w)))[:, None] * grain[:, None]
    q[pale] = tone[pale]
    # Hollow cheeks and temples, soft.
    mix(q, [0.250, 0.250, 0.235], pale * (0.55 * np.exp(-(((np.abs(w) - 0.078) / 0.020) ** 2) - ((v - 0.082) / 0.024) ** 2) + 0.35 * np.exp(-((np.abs(w) - 0.100) / 0.018) ** 2 - ((v - 0.165) / 0.030) ** 2)))
    rough = noise(where[rows], 24, 143) + 0.6 * noise(where[rows], 70, 144)
    reach = np.hypot(w / 0.080, (v - 0.078) / np.where(v > 0.078, 0.074, 0.055))
    teeth = q.min(1) > 0.55
    blood = step(1.12, 0.72, reach + 0.55 * rough) * ~teeth * (q.max(1) > 0.20)
    mix(q, np.array([0.500, 0.030, 0.034]), blood * 0.90)
    mix(q, [0.250, 0.012, 0.020], blood * 0.6 * step(0.05, 0.35, noise(where[rows], 46, 145)))
    for a in (-0.052, -0.030, 0.012, 0.044, 0.060):
        # It ran down from the eyes and off the chin.
        mix(q, [0.400, 0.020, 0.028], ~teeth * 0.8 * stroke(w, v, [(a, 0.132 - abs(a) * 0.15, 0.0016), (a * 1.04, 0.105, 0.0026), (a * 1.02, 0.078, 0.0012)]))
    for side in (-1, 1):
        mix(q, [0.110, 0.065, 0.070], 0.85 * stroke(w * side, v, [(0.0045, 0.158, 0.0016), (0.0085, 0.176, 0.0034), (0.0060, 0.196, 0.0010)]))
        mix(q, [0.100, 0.055, 0.060], 0.90 * stroke(w * side, v, [(0.0100, 0.1580, 0.0040), (0.034, 0.1720, 0.0064), (0.068, 0.1880, 0.0022)]))
        mix(q, [0.170, 0.100, 0.105], 0.60 * stroke(w * side, v, [(0.014, 0.193, 0.0010), (0.036, 0.201, 0.0024), (0.060, 0.199, 0.0008)]))
    mix(q, [0.120, 0.070, 0.075], 0.7 * stroke(w, v, [(-0.020, 0.150, 0.0010), (0.0, 0.1465, 0.0022), (0.020, 0.150, 0.0010)]))
    sick[rows] = q
    rows = np.flatnonzero(np.isin(kind, ("arm", "finger")))
    q = sick[rows]
    q *= (1 + 0.22 * noise(where[rows], 26, 146) + 0.12 * noise(where[rows], 80, 147))[:, None]
    mix(q, [0.200, 0.175, 0.170], claw[rows, 1] * 0.75)
    mix(q, [0.340, 0.030, 0.034], 0.80 * step(0.10, 0.30, noise(where[rows], 20, 148) + 0.5 * noise(where[rows], 60, 149) + 0.30 * step(0.62, 0.50, where[rows, 1]) - 0.12))
    mix(q, [0.075, 0.050, 0.045], claw[rows, 0] * 0.9)
    sick[rows] = q


def tiers(path, lod, used, where, kind, calm, fear, claw):
    size = used.shape[0]
    bare = np.isin(kind, SKIN)
    # 122 is her own skin, 126 cloth and hair that keep their paint.
    label = np.where(bare, 122, 126)
    sick, eyes = turned(calm, where, kind, lod == 0, claw)
    # The game tints skin (82) by its light alone: blood, nails and furrows stay paint like the cloth (126).
    kept = (sick[:, 0] > sick[:, 1] * 1.30) | (sick @ LUMA < 0.24)
    region = np.where(eyes, 255, np.where(bare & ~kept, 82, 126))
    maps = [spread(np.column_stack([c, a / 255.0]), used) for c, a in ((calm, label), (fear, label), (sick, region))]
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
        used, where, _, kind, calm, fear, _, claw = done
        path = WEB / f"skin.lab-tech-a.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear, claw)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        np.savez(CACHE / f"lab-tech-a.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
