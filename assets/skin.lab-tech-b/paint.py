"""Unwrap and paint the lab technician of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.lab-tech-b/paint.py

Everything is drawn from its place on the body; the grain of cloth and leather, the photo on the badge
are taken from the target picture (paint/target.webp). Each map holds the calm and the frightened face side by side; the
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
SKIN = ("face", "ear", "neck", "arm", "ankle")
HAIR = ("hair", "lock", "under", "net")
# Height the face window of the living-face shader is measured in (faceBands.json).
TALL = 1.48
FLESH = np.array([0.800, 0.530, 0.390])
CLOTH = np.array([0.735, 0.685, 0.655])
PLUM = np.array([0.335, 0.150, 0.235])
RUBBER = np.array([0.370, 0.505, 0.740])
PAPER = np.array([0.420, 0.580, 0.810])
CLOG = np.array([0.800, 0.750, 0.710])
TAN = (0.52, 0.38, 0.30)


GAIN = {"face": 2.1, "ear": 1.2, "neck": 0.7, "hair": 0.55, "lock": 0.95, "under": 0.4, "net": 1.0, "mask": 1.7, "loop": 0.5, "stud": 1.6, "strap": 1.3, "button": 1.6, "ankle": 0.5, "jacket": 1.05, "lining": 0.45, "lapel": 1.2, "revers": 1.1, "pocket": 1.5, "flap": 1.5, "pocket2": 1.5,
        "pen": 1.6, "shirt": 1.2, "yoke": 0.4, "ribbon": 0.6, "reel": 1.6, "clip": 1.6, "badge": 2.8, "wound": 0.5, "sleeve": 1.0, "arm": 0.9, "glove": 1.0, "finger": 1.1,
        "leg": 0.95, "pelvis": 0.5, "cargo": 1.3, "cargoflap": 1.3, "sole": 0.9, "upper": 1.1}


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
    # Every raw end is a flat disc of its own; left in place, xatlas gives some of them no room at all.
    rows = np.flatnonzero(b.part == "wound")
    last = np.hypot(*b.local[rows].T) < 1e-6
    disc = np.cumsum(last) - last
    flat[rows] = np.column_stack([move.get("wound", 0) + disc * 0.4 + b.local[rows, 0] * 0.05, b.local[rows, 1] * 0.05, 0 * disc])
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
    mix(c, [0.70, 0.30, 0.21], np.broadcast_to(warm, len(p)))
    return c


def sewn(c, away, along, tint=TAN, half=0.0018, pitch=0.0125, groove=0.34):
    """A seam at distance 0: its groove and the dashes of thread in it, in metres."""
    # Drawn half as large again, or the map the game loads has no room for them.
    half, pitch = half * 1.4, pitch * 1.4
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
    mix(c, [0.86, 0.33, 0.25], front * 0.62 * np.exp(-(((a - 0.074) / 0.029) ** 2) - ((v - 0.045) / 0.021) ** 2))
    # The ball of the nose is flushed.
    mix(c, [0.86, 0.35, 0.26], front * 0.72 * np.exp(-((a / 0.022) ** 4) - ((v - NOSE_V) / 0.018) ** 4))
    mix(c, [0.84, 0.44, 0.30], front * 0.45 * np.exp(-((a / 0.014) ** 4) - ((v - NOSE_V - 0.028) / 0.018) ** 4))
    mix(c, [1.0, 0.76, 0.62], front * 0.60 * np.exp(-(((w - 0.005) / 0.0065) ** 2) - ((v - NOSE_V - 0.009) / 0.0055) ** 2))
    mix(c, [0.40, 0.15, 0.10], front * 0.70 * np.exp(-(((a - 0.0110) / 0.0042) ** 2) - ((v - NOSE_V + 0.0165) / 0.0022) ** 2))
    mix(c, [0.56, 0.26, 0.17], front * 0.45 * np.exp(-(((a - 0.0285) / 0.0030) ** 2) - ((v - NOSE_V + 0.003) / 0.0095) ** 2))
    # Shade under the curls and beside the cheeks.
    mix(c, [0.56, 0.30, 0.19], 0.42 * step(0.160, 0.192, v) + 0.30 * step(0.102, 0.120, a) * step(0.0, 0.1, h[:, 0]))
    if lod == 0:
        rng = np.random.default_rng(5)
        spot = np.zeros(len(h))
        for _ in range(130):
            fw, fv = rng.normal(0, 0.056), rng.normal(0.050, 0.013)
            if 0.022 < abs(fw) < 0.110:
                r = rng.uniform(0.0010, 0.0020)
                spot = np.maximum(spot, step(r * 1.7, r * 0.6, np.hypot(w - fw, v - fv)) * rng.uniform(0.25, 0.60))
        mix(c, [0.52, 0.23, 0.15], spot * front)
    lip = v - smile(w)
    # Soft hair at the temple.
    mix(c, [0.140, 0.080, 0.058], 0.75 * step(0.108, 0.120, a) * step(0.062, 0.090, v) * step(0.0, 0.03, h[:, 0]))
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
        # She looks a little to her left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0050 - side * (EYE_W - 0.003), y + 0.0005
        r = np.hypot(ix, iy * 0.92) / ((0.0145 if fear else 0.0212) * big)
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.095, 0.045, 0.028], iris)
        inner = np.tile([0.360, 0.175, 0.065], (len(h), 1)) * (1 + 0.24 * np.sin(ray * 23) + 0.14 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.93, 0.80, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.70, 0.40, 0.15], k * step(0.10, 0.75, -iy / (0.018 * big)) * step(0.35, 0.6, r) * (0.70 + 0.30 * np.sin(ray * 23)))
        mix(c, [0.10, 0.060, 0.05], k * 0.70 * step(0.05, 0.8, iy / (0.018 * big)))
        mix(c, [0.020, 0.015, 0.015], iris * step(0.54, 0.46, r))
        glint = np.hypot((ix + 0.0060) / 0.0042, (iy - 0.0075) / 0.0048) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.86, 0.80, 0.74], front * 0.7 * step(1.3, 0.7, np.hypot(ix - 0.0070, iy + 0.0080) / (0.0020 * big)))
        # The upper lid hangs over the top of the eye; wide open in fright.
        edge = edge_at(x, rw, rv) + 0.24 * rv * fear
        lid = front * step(1.10, 1.03, e) * step(-0.0006, 0.0006, y - edge)
        mix(c, np.array([0.700, 0.400, 0.280]), lid)
        mix(c, [0.52, 0.27, 0.18], lid * 0.6 * step(0.0060, 0.0, y - edge))
        if not fear:
            mix(c, [0.50, 0.44, 0.45], front * step(1.0, 0.95, e) * 0.55 * np.exp(-(((y - edge + 0.0030) / 0.0026) ** 2)))
            mix(c, [0.060, 0.030, 0.022], front * step(1.22, 1.08, np.abs(x) / rw) * line(y, edge, (0.0030 + 0.0014 * np.clip(x / rw, -1, 1)) * big))
            for q, tall in ((0.30, 0.007), (0.58, 0.010), (0.84, 0.012), (1.04, 0.0125)):
                x0 = q * rw
                y0 = float(edge_at(min(x0, rw), rw, rv))
                mix(c, [0.060, 0.030, 0.022], front * stroke(x, y, [(x0, y0 - 0.001, 0.0018 * big), (x0 + tall * 0.42, y0 + tall * 0.50, 0.0013 * big), (x0 + tall * 0.95, y0 + tall * 0.88, 0.0005)]))
        else:
            mix(c, [0.060, 0.030, 0.025], front * stroke(x, y, [(-rw * 1.04, -0.003, 0.0010), (-rw * 0.70, rv * 0.70, 0.0022), (0, rv * 1.02, 0.0028), (rw * 0.74, rv * 0.80, 0.0030), (rw * 1.08, rv * 0.18, 0.0012)]))
        mix(c, [0.48, 0.23, 0.15], front * 0.6 * stroke(x, y, [(-rw * 0.86, rv * 0.92, 0.0008), (0, rv * 1.18, 0.0014), (rw * 0.90, rv * 1.00, 0.0009)]))
        mix(c, [0.60, 0.32, 0.22], front * 0.5 * stroke(x, y, [(-rw * 0.80, -rv * 1.02, 0.0008), (0, -rv * 1.30, 0.0015), (rw * 0.85, -rv * 1.00, 0.0008)]))
        up, tilt = (0.008, 0.012) if fear else (0.0, 0.0)
        up += 0.002 * (side < 0)
        # Full dark brows, thick at the nose.
        rows = np.array([(-0.0290, 0.0445 + up + tilt, 0.0046), (-0.016, 0.0485 + up + tilt * 0.5, 0.0070), (0.006, 0.0520 + up, 0.0074), (0.026, 0.0500 + up, 0.0052), (0.0420, 0.0410 + up, 0.0013)]) * [1, 1, [1, 1, 1.1][lod]]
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
        mix(c, [0.760, 0.300, 0.240], front * inside * line(lip, -0.0066, 0.0058) * 0.85)
        mix(c, [0.640, 0.250, 0.200], front * inside * line(lip, 0.0038, 0.0036) * 0.75)
        mix(c, [0.98, 0.66, 0.52], front * 0.40 * np.exp(-((w / 0.014) ** 2) - ((lip + 0.0072) / 0.0022) ** 2))
        mix(c, [0.24, 0.070, 0.050], front * step(MOUTH_W * 1.08, MOUTH_W * 0.94, a) * line(lip, 0.0, [0.0016, 0.0034, 0.0052][lod]))
        mix(c, [0.48, 0.21, 0.14], front * 0.75 * np.exp(-(((a - MOUTH_W * 1.08) / 0.0034) ** 2) - ((v - smile(np.sign(w) * MOUTH_W) - 0.002) / 0.0060) ** 2))
        mix(c, [0.36, 0.19, 0.13], front * 0.45 * np.exp(-((w / 0.018) ** 2) - ((lip + 0.0175) / 0.0032) ** 2))
    if lod:
        # From afar the mask, its loops and the fringe are paint.
        k = np.clip(a / 0.110, 0, 1) ** 1.8
        top = -0.026 + 0.030 * k
        side = step(-0.02, 0.02, h[:, 0])
        cover = side * step(0.003, -0.003, v - top) * step(0.118, 0.108, a)
        mix(c, PAPER * 0.96, cover)
        mix(c, PAPER * 0.55, cover * line(v, top - 0.022, 0.0030))
        mix(c, [0.62, 0.74, 0.92], cover * line(v, top - 0.004, 0.0040))
        mix(c, [0.62, 0.70, 0.84], side * 0.9 * line(a, 0.112 + 0.10 * (v - 0.03), 0.0040) * step(-0.01, 0.01, v) * step(0.085, 0.070, v))
        mix(c, [0.135, 0.085, 0.062], step(0.012, -0.012, 0.194 - 0.75 * np.maximum(w + 0.02, 0) - 1.1 * np.maximum(-w - 0.02, 0) - v + 0.020) * step(0.108, 0.122, v))
    return c


MOUTH_FEAR = 0.004


def hair_paint(h, local, kind, normal):
    """Dark brown ringlets: strands run along each one, a warm band of light on every bend, dark edges and roots."""
    c = np.tile([0.070, 0.042, 0.032], (len(h), 1))
    rows = np.flatnonzero(kind == "lock")
    x, t = local[rows].T
    seed = np.floor((x + 5) / 10)
    x = x - seed * 10
    # Strands run along the lock and gather towards its tip.
    q = np.column_stack([x * 0.030, t * 0.10, seed * 0.37])
    hairs = 1 + 0.34 * noise(q * [240, 9, 1], 1, 201) + 0.14 * noise(q * [560, 14, 1], 1, 202)
    tone = np.tile([0.185, 0.130, 0.110], (len(rows), 1)) * (1 + 0.16 * np.sin(seed * 1.7))[:, None] * hairs[:, None]
    groove = np.sin(x * (11.0 + 2.0 * (seed % 3)) + seed * 2.1 + 1.6 * np.sin(4.5 * t + seed))
    mix(tone, [0.080, 0.046, 0.035], 0.40 * step(0.10, 0.95, groove))
    mix(tone, [0.300, 0.212, 0.172], 0.50 * step(0.10, 0.95, -groove) * step(0.95, 0.45, np.abs(x)))
    # Light lies across the bends of the wave, broken up by the strands.
    for at, wide, much in ((0.28, 0.095, 1.00), (0.63, 0.090, 1.00)):
        at = at + 0.06 * np.sin(seed * 2.3)
        shine = np.exp(-(((t - at - 0.05 * x) / wide) ** 2) - ((x + 0.08) / 0.46) ** 2)
        mix(tone, [0.700, 0.530, 0.430], much * shine * np.clip(1.25 * hairs - 0.45, 0, 1))
    # Each lock turns away to the dark at both sides, so it reads round.
    mix(tone, [0.060, 0.034, 0.027], 0.80 * step(0.48, 1.0, np.abs(x)))
    mix(tone, [0.075, 0.044, 0.034], 0.65 * step(0.16, 0.0, t))
    c[rows] = tone
    rows = np.flatnonzero(kind == "hair")
    # What shows between the locks is more hair, deeper down: waves of strands, not a cap.
    q = h[rows] - [body.HAIR_U, 0, 0]
    around = np.arctan2(q[:, 2], q[:, 0])
    waves = np.sin(around * 34 + 2.6 * np.sin(q[:, 1] * 75 + 3 * around) + 3 * noise(h[rows], 14, 87))
    c[rows] = np.array([0.150, 0.098, 0.076]) * (1 + 0.60 * waves)[:, None] * (1 + 0.7 * noise(h[rows] * [1, 0.35, 1], 150, 85) + 0.6 * noise(h[rows], 34, 86))[:, None]
    rows = np.flatnonzero(kind == "net")
    c[rows] = net_paint(local[rows, 0], local[rows, 1], h[rows], 0)
    hairy = kind != "under"
    c[~hairy] *= 0.45
    c[hairy] *= (0.84 + 0.30 * step(-0.5, 0.8, normal[hairy, 1]))[:, None]
    return np.clip(c, 0.01, 1)


def net_paint(turn, rise, p, lod):
    """The wound bun under a net of pale cord: diamonds that narrow towards the crown."""
    curl = np.sin(turn * 7 + rise * 9 + 4 * noise(p, 12, 88)) + 0.6 * np.sin(turn * 19 - rise * 14 + 3 * noise(p, 20, 89))
    strand = noise(np.column_stack([turn * 40 + rise * 26, rise * 5 - turn * 2, 0 * turn]), 1, 90)
    c = np.array([0.165, 0.104, 0.078]) * (1 + 0.38 * curl + 0.9 * strand)[:, None]
    mix(c, [0.480, 0.315, 0.220], 0.45 * step(0.6, 1.5, curl) * step(-0.1, 0.4, strand))
    # Mercator height keeps the meshes square; they halve in number near the top.
    up = np.log(np.tan(np.pi / 4 + np.clip(rise, -0.2, 1.50) / 2))
    wob = 0.10 * np.sin(turn * 5 + 1) + 0.10 * np.sin(up * 6 + turn * 3)
    n = np.where(rise < 1.05, 12.0, 7.0)
    cord = np.full(len(turn), 9.0)
    for way in (1, -1):
        k = (turn + way * up * 0.95 + 0.06 * wob * way) * n / (2 * np.pi) * [1.0, 0.7, 0.5][lod]
        away = np.abs(k - np.round(k)) * 2 * np.pi / n * np.cos(np.clip(rise, 0, 1.5)) * body.BUN_R[0]
        cord = np.minimum(cord, away * 0.70)
    half = [0.0026, 0.0048, 0.0085][lod]
    c *= (1 - 0.60 * step(half * 2.6, half, cord) * [1, 0.4, 0.2][lod])[:, None]
    rope = 1 + 0.16 * np.sin((turn * 60 + up * 60))
    mix(c, [0.740, 0.590, 0.490], step(half * 1.15, half * 0.75, cord) * 0.96)
    c *= np.where(cord < half, rope, 1)[:, None]
    # The net ends in scallops from knot to knot; below them the wound hair runs on into the curls.
    edge = rise - 0.13 - 0.10 * np.abs(np.sin(turn * 6))
    bare = np.array([0.150, 0.096, 0.072]) * (1 + 0.38 * curl + 0.9 * strand)[:, None]
    c += (bare - c) * step(0.0, -0.012, edge)[:, None]
    mix(c, [0.700, 0.550, 0.450], step(0.024, 0.014, np.abs(edge)) * 0.9)
    return c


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
    c *= weave(target, (285, 965, 395, 1055), a * 900, b * 900, 0.75)
    # The twill of a heavy cloth, coarse enough to be seen from the game's camera.
    c *= (1 + 0.055 * np.sin((a * 0.8 + b) * 2 * np.pi / 0.0105) * (1 + noise(p, 40, 46 + seed)))[:, None]
    mix(c, [0.640, 0.520, 0.440], 0.16 * step(0.12, 0.5, noise(p, 9, 44 + seed) + 0.4 * noise(p, 40, 45 + seed)))
    return c


def scrubs(target, p, a, b, seed=0):
    """Plum cotton of the scrub suit."""
    c = np.tile(PLUM, (len(p), 1)) * (1 + 0.20 * noise(p, 7, 43 + seed) + 0.13 * noise(p, 60, 44 + seed))[:, None]
    c *= weave(target, (490, 1130, 560, 1230), a * 900, b * 900, 0.55)
    return c * (1 + 0.05 * np.sin((a - b) * 2 * np.pi / 0.0080))[:, None]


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
    sewn(c, gap - 0.0095, y, TAN, half=0.0016, pitch=0.0120, groove=0.40)
    sewn(c, np.where(np.abs(gap) > 0.012, hem - 0.0140, 1), a * 0.2, TAN, half=0.0016, pitch=0.0120, groove=0.42)
    # Side seams, the seam down the back, the yoke.
    for q in ((np.abs(a) - np.radians(97)) * 0.19, np.where(np.abs(a) > 2.5, (np.pi - np.abs(a)) * 0.18, 1)):
        c *= dark(q, 0.0014, 0.36)
        sewn(c, q - 0.0060, y + a * 0.17, TAN, half=0.0009, pitch=0.0080, groove=0.12)
    c *= dark(hem, 0.0035, 0.35)
    # Behind, a yoke across the shoulders and a half belt that gathers the waist.
    rear = np.abs(a) > 1.95
    sewn(c, np.where(rear, y - 0.905 + 0.012 * (np.pi - np.abs(a)) ** 2, 1), a * 0.17, TAN, half=0.0016, pitch=0.0120, groove=0.40)
    belt = np.where(rear, np.maximum(np.abs(y - 0.672) - 0.021, (1.98 - np.abs(a)) * 0.17), 1)
    c *= (1 + 0.05 * (belt < 0))[:, None]
    c *= dark(belt, 0.0028, 0.48)
    sewn(c, belt + 0.0065, a * 0.17 + y, TAN, half=0.0014, pitch=0.0110, groove=0.20)
    pull = np.sin(a * 21 + 1.4 * np.sin(y * 26)) * rear * np.exp(-((belt / 0.050) ** 2)) * (belt > 0)
    c *= (1 - 0.13 * step(0.1, 1, pull) + 0.05 * step(0.1, 1, -pull))[:, None]
    wide = np.interp(y, *body.LAPEL[:, :2].T)
    out_ = gap - wide
    c *= (1 - 0.40 * step(0.014, 0.0, out_) * step(-0.02, 0.0, out_) * step(0.752, 0.782, y) * step(0.940, 0.920, y))[:, None]
    grime(c, p, 0.50 * step(0.490, 0.430, y) + 0.25 * step(0.02, 0.0, gap), 1)
    # Shade below the lapels and the pockets.
    c *= np.where(k == "lining", 0.80 + 0.10 * np.sin(a * 9 + y * 20), 1)[:, None]
    out[rows] = c
    # ---- lapel and collar of the jacket
    rows = rows_of("lapel")
    p = where[rows]
    s, y = local[rows].T
    wide = np.interp(y, *body.LAPEL[:, :2].T)
    c = linen(target, p, s * wide, y, 2) * 1.05
    edge = np.minimum((1 - s) * wide, 0.933 - y)
    c *= dark(edge, 0.0030, 0.58)
    sewn(c, edge - 0.0075, y + s * wide, TAN, half=0.0016, pitch=0.0120, groove=0.40)
    c *= (1 - 0.12 * step(0.25, 0.0, s))[:, None]
    grime(c, p, 0.20 * step(0.012, 0.0, edge), 2)
    out[rows] = c
    rows = rows_of("revers")
    p = where[rows]
    s, v = local[rows].T
    c = linen(target, p, s * 0.26, v * 0.06, 3) * 1.05
    edge = np.minimum((0.98 - v) * 0.052, (1 - np.abs(s)) * 0.26)
    leaf = v > 0.10
    c *= dark(edge, 0.0030, 0.42, leaf)
    sewn(c, np.where(leaf, edge - 0.0075, 1), s * 0.26 + v * 0.05, TAN, half=0.0016, pitch=0.0120, groove=0.40)
    c *= (1 - 0.45 * step(0.05, -0.2, v))[:, None]
    out[rows] = c
    # ---- pockets
    for part, wide, high in (("pocket", 0.078, 0.064), ("flap", 0.043, 0.019), ("pocket2", 0.038, 0.052), ("cargo", 0.053, 0.060), ("cargoflap", 0.056, 0.022)):
        rows = rows_of(part)
        p = where[rows]
        x, y = local[rows].T
        plum = part.startswith("cargo")
        c = scrubs(target, p, x * wide, y * high) * 1.12 if plum else linen(target, p, x * wide, y * high, 5) * (1.06 if "flap" in part else 1.0)
        thread = (0.46, 0.24, 0.32) if plum else TAN
        # The rounded corners of the slab count to its edge.
        edge = np.minimum((1 - np.abs(x)) * wide, (1 - np.abs(y)) * high)
        edge = np.minimum(edge, (1.72 - np.abs(x) - np.abs(y)) / np.hypot(1 / wide, 1 / high))
        c *= dark(edge, 0.0024, 0.58 if plum else 0.42)
        sewn(c, edge - 0.0070, x * wide + y * high, thread, half=0.0016, pitch=0.0115, groove=0.42)
        if part == "pocket2":
            sewn(c, (y - 0.70) * high, x * wide, thread, half=0.0010, pitch=0.0075, groove=0.18)
        if part == "pocket":
            sewn(c, (y - 0.74) * high, x * wide, thread, half=0.0011, pitch=0.0080, groove=0.25)
        if part in ("pocket", "cargo"):
            c *= (1 - 0.42 * step(0.28, 0.52, y) * plum)[:, None]
            soft = np.sin(x * 4 + y * 3 + 4 * noise(p, 12, 121))
            c *= (1 - 0.10 * step(0.2, 1, -soft) + 0.05 * step(0.2, 1, soft))[:, None]
        if not plum:
            grime(c, p, 0.50 * step(-0.2, -1.0, y) * (part == "pocket") + 0.12 * step(0.010, 0.0, edge), 3)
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
    sewn(c, np.where(upper, along - 0.034, 1), s * 0.58, TAN, half=0.0016, pitch=0.0120, groove=0.58)
    c *= dark(v * n - 5.00, 0.24, 0.42) * dark(v * n - 7.60, 0.26, 0.18)
    # Twisted folds of the roll.
    roll = np.sin(s * 2 * np.pi * 2 + (v * n - 6) * 2.6 + 4 * noise(p, 9, 48)) * cuff
    c *= (1 + 0.07 * step(0.2, 1, roll) - 0.16 * step(0.3, 1, -roll))[:, None]
    sewn(c, np.where(cuff, (v * n - 6.95) * 0.052 + 0.002 * np.sin(s * 12), 1), s * 0.58, TAN, half=0.0016, pitch=0.0120)
    c *= (1 - 0.50 * step(8.0, 8.7, v * n))[:, None]
    grime(c, p, 0.45 * step(6.6, 7.6, v * n) * cuff, 4)
    # The slit in the crook of the elbow, dark inside, with a turned and stitched edge.
    q = np.column_stack([p[:, 2] - 0.268, p[:, 1] - 0.819]) @ np.array([[0.72, 0.69], [0.69, -0.72]])
    # It stops short of the armpit, whose crease would draw it out into a black line.
    long = np.where(q[:, 1] > 0, 0.044, 0.030)
    slit = np.hypot(q[:, 0] / 0.0265, q[:, 1] / long) + 9 * (p[:, 0] < 0)
    c *= (1 - 0.35 * step(1.75, 1.2, slit))[:, None]
    mix(c, CLOTH * 1.02, step(1.55, 1.42, slit))
    mix(c, [0.150, 0.108, 0.102], step(1.10, 0.96, slit))
    # Deep under the upper lip, the lining of the far side lit below it.
    mix(c, [0.430, 0.335, 0.295], 0.90 * step(0.94, 0.70, slit) * step(-0.0040, 0.0150, -q[:, 0]) * (0.72 + 0.28 * np.sin(q[:, 1] * 190 + 2)))
    # Light on the rolled lower lip, shade under the upper one.
    mix(c, [0.93, 0.89, 0.85], 0.55 * np.exp(-(((slit - 1.26) / 0.14) ** 2)) * step(0.0, 0.012, -q[:, 0]))
    c *= (1 - 0.35 * np.exp(-(((slit - 1.66) / 0.20) ** 2)) * step(0.0, 0.012, q[:, 0]))[:, None]
    sewn(c, np.where(p[:, 0] > 0, (slit - 1.80) * 0.024, 1), np.arctan2(q[:, 0] / 0.0225, q[:, 1] / 0.052) * 0.065, TAN, half=0.0013, pitch=0.0120, groove=0.06)
    out[rows] = c

    # ---- shirt
    rows = rows_of("shirt", "yoke")
    p, k = where[rows], kind[rows]
    y, z = p[:, 1], p[:, 2]
    c = scrubs(target, p, z, y, 5) * 1.05
    fold = np.sin(y * 70 + z * 30 + 5 * noise(p, 7, 33))
    c *= (1 - 0.16 * step(0.2, 1, -fold) + 0.08 * step(0.2, 1, fold))[:, None]
    # The V of the neck with its sewn band, her skin above it.
    vee = (0.62 * np.abs(z) - (y - 0.884)) * 0.85
    front = k == "shirt"
    band = front & (vee > 0)
    c[band & (vee < 0.0165)] *= 1.18
    c *= dark(vee - 0.0165, 0.0018, 0.50, front)
    sewn(c, np.where(front, vee - 0.0205, 1), y, (0.46, 0.24, 0.34), half=0.0009, pitch=0.0075, groove=0.12)
    bare = flesh(p, 0.08) * (0.90 - 0.04 * np.exp(-((z / 0.006) ** 2)) * step(0.93, 0.89, y))[:, None]
    skin = step(0.0008, -0.0008, vee) * front
    c += (bare - c) * skin[:, None]
    c *= dark(vee, 0.0030, 0.45, front)
    c *= (1 - 0.10 * step(0.965, 1.004, y) * front)[:, None]
    c[k == "yoke"] = FLESH * 0.80
    c *= (1 - 0.45 * step(-0.012, 0.010, np.abs(z) - body.gap_at(y)) * front * (y < 0.965))[:, None]
    out[rows] = c
    # ---- trousers
    rows = rows_of("leg", "pelvis")
    p = where[rows]
    leg = kind[rows] == "leg"
    row = np.array(body.LEG[:11])[::-1]
    cx, cz = np.interp(p[:, 1], row[:, 0], row[:, 1]), np.interp(p[:, 1], row[:, 0], row[:, 2])
    turn = np.where(leg, np.arctan2(p[:, 2] - cz, p[:, 0] - cx), np.arctan2(p[:, 2], p[:, 0]))
    y = p[:, 1]
    c = scrubs(target, p, turn * 0.10, y)
    n = len(body.LEG) - 1
    v = np.where(leg, local[rows, 1] * n, 0)
    # Rolls of cloth pile up over the boot and swing round the knee.
    swing = np.sin(turn + y * 78 + 3.2 * np.sin(turn * 2 + 0.8) + 11 * noise(p, 7, 58)) * (0.6 + 0.8 * step(-0.2, 0.3, noise(p, 11, 60)))
    much = np.exp(-(((y - 0.330) / 0.045) ** 2)) + 1.1 * np.exp(-(((y - 0.235) / 0.040) ** 2)) + 0.22
    c *= (1 + leg * much * (0.20 * step(0.1, 1, swing) - 0.33 * step(0.1, 1, -swing)))[:, None]
    mix(c, [0.480, 0.240, 0.360], leg * 0.30 * np.exp(-((turn / 0.6) ** 2) - ((y - 0.39) / 0.07) ** 2) * step(-0.3, 0.3, noise(p, 40, 59)))
    for deg in (88, -92):
        q = np.where(leg, (turn - np.radians(deg)) * 0.10 + 0.0025 * np.sin(y * 40), 1)
        sewn(c, q, y, (0.46, 0.25, 0.33), half=0.0011, groove=0.5)
    sewn(c, np.where(leg & (v < 10.3), y - 0.184, 1), turn * 0.10, (0.46, 0.25, 0.33), half=0.0011, pitch=0.0090)
    seat = ~leg
    c *= dark(p[:, 2], 0.0020, 0.45, seat)
    c *= dark(y - 0.622, 0.0020, 0.40, seat)
    sewn(c, np.where(seat & (p[:, 0] > 0) & (y < 0.62), np.hypot(p[:, 2] + 0.004, np.minimum(y - 0.545, 0)) - 0.022, 1), y, (0.46, 0.25, 0.33), half=0.0010)
    grime(c, p, 0.35 * step(0.200, 0.165, y) * leg, 5, (0.220, 0.120, 0.170))
    c *= np.where(v > 10.3, 0.35, 1)[:, None]
    # What lies deep in the coat's folds when she sits is coat, should an edge of it show.
    mix(c, CLOTH * 0.72, leg * step(0.488, 0.500, y) * step(0.085, 0.100, np.abs(p[:, 2])))
    out[rows] = c
    small_things(target, out, where, normal, kind, local)
    clog_paint(target, out, where, normal, kind, local)
    return out


def small_things(target, out, where, normal, kind, local):
    rows_of = lambda part: np.flatnonzero(kind == part)
    # ---- mask
    rows = rows_of("mask")
    x, y = local[rows].T
    p = where[rows]
    c = np.tile(PAPER, (len(rows), 1)) * (1 + 0.10 * noise(p, 18, 101) + 0.10 * noise(p, 140, 102))[:, None]
    # Three pleats, each with a lit edge above its shadow, and the welded hems.
    for at in (0.36, 0.52, 0.68):
        c *= dark(y - at - 0.02 * np.sin(x * 5), 0.022, 0.42)
        mix(c, [0.60, 0.73, 0.92], 0.55 * np.exp(-(((y - at + 0.050) / 0.022) ** 2)))
    hem = step(0.30, 0.27, y) * (y > 0.12)
    mix(c, [0.560, 0.690, 0.880], 0.75 * hem)
    c *= dark(y - 0.285, 0.012, 0.35)
    sewn(c, (y - 0.245) * 0.05, x * 0.13, (0.36, 0.48, 0.68), half=0.0008, pitch=0.0050, groove=0.05)
    mix(c, [0.560, 0.690, 0.880], 0.75 * step(0.93, 0.95, np.abs(x)))
    c *= dark(np.abs(x) - 0.925, 0.012, 0.35)
    c *= np.where(y < 0.10, 0.60, 1.0)[:, None] * (1 - 0.35 * step(0.80, 1.0, y))[:, None]
    out[rows] = c
    out[rows_of("loop")] = [0.690, 0.740, 0.830]
    rows = rows_of("stud")
    out[rows] = np.array([0.560, 0.550, 0.570]) * (1 + 0.5 * noise(where[rows], 120, 103))[:, None] * (0.8 + 0.4 * step(-0.5, 0.8, normal[rows, 1]))[:, None]
    # ---- lanyard
    rows = rows_of("ribbon")
    out[rows] = np.array([0.090, 0.080, 0.100]) * (1 + 0.5 * np.sin(where[rows, 1] * 900))[:, None]
    rows = rows_of("reel")
    x, y = local[rows].T
    r = np.hypot(x, y)
    c = np.tile([0.520, 0.470, 0.460], (len(rows), 1)) * (1 + 0.22 * y + 0.12 * noise(where[rows], 60, 107))[:, None]
    c *= dark(r - 0.70, 0.08, 0.45)
    mix(c, [0.250, 0.220, 0.230], step(0.42, 0.32, r))
    mix(c, [0.560, 0.520, 0.510], 0.8 * step(0.24, 0.16, np.hypot(x + 0.05, y - 0.08)))
    out[rows] = c
    rows = rows_of("clip")
    x, y = local[rows].T
    out[rows] = np.array([0.260, 0.250, 0.270]) * (1 + 0.5 * np.exp(-(((x + 0.3) / 0.3) ** 2)) - 0.5 * np.exp(-((y / 0.12) ** 2)))[:, None]
    rows = rows_of("badge")
    x, y = local[rows].T
    # A black frame round a card whose photo and print come from the picture.
    c = np.tile([0.085, 0.080, 0.095], (len(rows), 1)) * (1 + 0.5 * noise(where[rows], 60, 108))[:, None]
    q = np.maximum(np.abs(x) * 0.0345 - 0.0345, np.abs(y) * 0.0560 - 0.0560)
    mix(c, [0.330, 0.310, 0.330], np.exp(-(((q + 0.0025) / 0.0014) ** 2)))
    card = (np.abs(x) < 0.76) & (np.abs(y + 0.02) < 0.82)
    u, w = (x / 0.76 + 1) / 2, (1 - (y + 0.02) / 0.82) / 2
    # Corners of the card in the picture: top left, top right, bottom left, bottom right.
    a, b, d, e = (np.array(q, float) for q in ((489, 809), (531, 807), (491, 896), (531, 893)))
    at = (a + (b - a) * u[:, None]) * (1 - w)[:, None] + (d + (e - d) * u[:, None]) * w[:, None]
    seen = np.clip(sample(target, at[:, 0], at[:, 1]) * 1.12, 0, 1)
    c[card] = seen[card]
    slot = (np.abs(x) < 0.34) & (np.abs(y - 0.90) < 0.035)
    c[slot] = [0.40, 0.37, 0.38]
    out[rows] = c
    rows = rows_of("pen")
    p = where[rows]
    c = np.tile([0.330, 0.170, 0.560], (len(rows), 1)) * (0.75 + 0.45 * step(-0.3, 0.9, normal[rows, 1] + normal[rows, 0]))[:, None]
    c *= dark(p[:, 1] - 0.852, 0.0022, 0.6)
    mix(c, [0.640, 0.480, 0.860], 0.6 * step(0.86, 0.98, normal[rows] @ unit(np.array([0.9, 0.3, 0.35]))))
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


def clog_paint(target, out, where, normal, kind, local):
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole", "strap", "button")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2]
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    c = np.tile(CLOG, (len(rows), 1)) * (1 + 0.10 * noise(p, 13, 91) + 0.07 * noise(p, 44, 92) + 0.05 * noise(p, 120, 93))[:, None]
    c *= weave(target, (330, 1425, 400, 1470), (a + z) * 700, (y + w) * 700, 0.8)
    up = k == "upper"
    # Fine cracks and scuffs of a worn shoe.
    crack = noise(p, 26, 94) + 0.5 * noise(p, 60, 95)
    c *= (1 - 0.14 * np.exp(-((crack / 0.030) ** 2)) * step(-0.05, 0.25, noise(p, 9, 96)))[:, None]
    # The seam round the toe, the rim of the mouth, and the dark inside.
    c *= dark(y - 0.050, 0.0055, 0.50, up)
    v = local[rows, 1] * 8
    c *= dark(v - 6.45, 0.16, 0.30, up)
    c *= dark(v - 5.55, 0.10, 0.30, up)
    c *= np.where(up & (v > 7.2), 0.38, 1)[:, None]
    grime(c, p, up * (0.10 + 0.55 * step(0.085, 0.050, y)), 6, (0.590, 0.450, 0.350))
    sole = k == "sole"
    q = np.tile(CLOG * [0.97, 0.94, 0.91], (len(rows), 1)) * (1 + 0.12 * noise(p, 20, 97))[:, None]
    q *= dark(y - 0.0400, 0.0020, 0.40) * dark(y - 0.0150, 0.0016, 0.35)
    around = np.where(np.abs(normal[rows, 0] * c0 + normal[rows, 2] * s0) > 0.65, w, a)
    slot = np.abs(around % 0.0300 - 0.0150)
    mix(q, [0.330, 0.250, 0.200], step(0.0040, 0.0028, slot) * step(0.0140, 0.0120, y) * 0.85)
    grime(q, p, 0.80 * step(0.030, 0.0, y), 7, (0.470, 0.320, 0.220))
    q[normal[rows, 1] < -0.8] *= 0.5
    c[sole] = q[sole]
    band = np.flatnonzero(k == "strap")
    s, t = local[rows[band]].T
    b = c[band] * 1.05
    b *= dark(np.abs(t) - 0.98, 0.10, 0.50)
    sewn(b, (np.abs(t) - 0.68) * 0.015, s * 0.16, TAN, half=0.0009, pitch=0.0070, groove=0.25)
    c[band] = b
    stud_ = np.flatnonzero(k == "button")
    x, y = local[rows[stud_]].T
    r = np.hypot(x, y)
    b = np.tile([0.200, 0.185, 0.185], (len(stud_), 1))
    mix(b, [0.560, 0.520, 0.490], step(0.10, 0.05, np.abs(r - 0.52)) * (np.abs(np.arctan2(y, x) - 0.6) > 0.5))
    mix(b, [0.480, 0.440, 0.420], step(0.86, 0.96, r) * 0.7)
    c[stud_] = b
    # What the strap shades.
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
    wrap = np.where(np.isin(kind, ("hair", "net", "jacket")), 2 * np.pi, 1.0)[:, None]
    lift = tri + wrap * (tri < tri.max(1, keepdims=True) - wrap / 2)
    seam = np.isin(kind, ("hair", "net", "sleeve", "arm", "glove", "finger", "leg", "jacket")) & (np.ptp(tri, axis=1) > wrap[:, 0] / 2)
    local[seam, 0] = (lift[seam] * bary[seam]).sum(1)
    past = (kind == "jacket") & (local[:, 0] > np.pi)
    local[past, 0] -= 2 * np.pi
    out = dress_paint(target, where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(h[hairy], local[hairy], kind[hairy], normal[hairy])
    rows = np.flatnonzero(kind == "neck")
    out[rows] = flesh(where[rows], 0.08) * (0.86 - 0.24 * step(1.020, 1.085, where[rows][:, 1]))[:, None]
    rows = np.flatnonzero(np.isin(kind, ("arm", "glove", "finger")))
    p, n = where[rows], normal[rows]
    elbow, wrist, d, thumb, back = body.hand_frame(1)
    q = (p - wrist) / body.HAND
    along, a, o = q @ d, q @ thumb, n @ back
    u, v = local[rows].T
    skin, finger = kind[rows] == "arm", kind[rows] == "finger"
    c = np.tile(RUBBER, (len(rows), 1)) * (1 + 0.10 * noise(p, 16, 113) + 0.07 * noise(p, 60, 114))[:, None]
    bare = flesh(p, 0.10)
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
    mix(c, [0.520, 0.640, 0.930], (finger | glove) * 0.38 * step(0.35, 0.95, o) * step(-0.1, 0.35, noise(p, 34, 118) + 0.3))
    mix(c, [0.200, 0.290, 0.600], (finger | glove) * 0.30 * step(-0.2, -0.9, o))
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
    mix(c, [0.520, 0.640, 0.930], glove * 0.60 * np.exp(-(((rim - 1.2) / 0.22) ** 2)))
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
    rows = np.flatnonzero(kind == "ankle")
    out[rows] = flesh(where[rows], 0.15) * (1 - 0.45 * step(0.150, 0.175, where[rows][:, 1]))[:, None]
    rows = np.flatnonzero(kind == "face")
    fear = out.copy()
    out[rows], fear[rows] = face_paint(h[rows], False, 0), face_paint(h[rows], True, 0)
    light = 0.46 + 0.62 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    light = np.minimum(light, 1.05)
    soft = np.where(np.isin(kind, SKIN), 0.60, np.where(np.isin(kind, HAIR), 0.60, np.where(np.isin(kind, ("badge", "mask", "loop", "stud", "glove", "finger")), 0.40, 0.80)))
    light = 1 - (1 - light) * soft
    light[kind == "wound"] = 1.0
    light[kind == "strap"] = np.maximum(light[kind == "strap"], 0.92)
    light[kind == "lining"] = np.maximum(light[kind == "lining"], 0.72)
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings and inner edges stay out of the far tiers, which would smear them over the outside.
    hidden = (kind == "sleeve") & ((local[:, 1] > 0.86) | (local[:, 1] < 0.05)) | (kind == "leg") & (local[:, 1] > 0.92)
    return used, where, normal, kind, tone(out), tone(fear), np.where(hidden, "none", kind), claw


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "arm", "glove", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


FAMILY = {"finger": "glove", "lock": "hair", "under": "none", "mask": "none", "loop": "none", "stud": "none", "lining": "none", "lapel": "jacket", "revers": "jacket", "pocket": "jacket", "flap": "jacket", "pocket2": "jacket", "pen": "jacket",
          "shirt": "jacket", "yoke": "none", "ribbon": "jacket", "reel": "jacket", "clip": "jacket", "pelvis": "leg", "cargo": "leg", "cargoflap": "leg", "sole": "upper", "strap": "upper", "button": "none", "ankle": "none", "wound": "none"}
SHARED = ("ear", "sleeve", "arm", "glove", "finger", "leg", "cargo", "cargoflap", "sole", "upper", "strap", "lapel", "pocket", "flap")


def far_coat(p, lod):
    """The coat as a few crisp shapes: averaged down from the near map it turned into smears."""
    x, y, z = p.T
    a, front = np.abs(z), x > 0.02
    soft = [0, 0.0030, 0.0050][lod]
    inside = lambda q: step(-soft, soft, q)
    c = np.tile(CLOTH, (len(p), 1)) * (1 + 0.05 * noise(p, 7, 41))[:, None]
    c *= (1 - 0.20 * step(0.10, 0.0, np.abs(y - 0.655)) * step(0.06, 0.15, a))[:, None]
    c *= (1 - 0.16 * step(0.470, 0.425, y))[:, None]
    c *= dark(np.where(x < 0, z, 1), 0.0060, 0.22)
    gap = body.gap_at(y)
    wide = np.interp(y, *body.LAPEL[:, :2].T) * (y < 0.93)
    # Sewn-on pieces: a shaded rim round a lit face.
    for side, at, high, w, h in ((0, 0.150, 0.516, 0.070, 0.062), (0, 0.118, 0.655, 0.041, 0.018), (-1, 0.118, 0.782, 0.036, 0.050)):
        q = np.minimum(w - np.abs(a - at), h - np.abs(y - high))
        on = front & (z * side >= 0)
        c *= (1 - 0.34 * on * np.exp(-((q / (soft * 1.7)) ** 2)))[:, None]
    lapel = front & (y > 0.752)
    c *= (1 - 0.40 * lapel * np.exp(-(((a - gap - wide) / (soft * 1.8)) ** 2)))[:, None]
    c *= (1 - 0.30 * (front & (y > 0.89)) * np.exp(-(((y - 0.925 + 0.3 * (a - 0.1)) / (soft * 1.8)) ** 2)) * step(0.075, 0.09, a) * step(0.16, 0.14, a))[:, None]
    open_ = front * inside(gap - a)
    plum = PLUM * np.where(y < 0.60, 0.70, 0.95)[:, None]
    c += (plum - c) * open_[:, None]
    skin = open_ * inside(y - 0.884 - 0.62 * a)
    c += (FLESH * 0.90 - c) * skin[:, None]
    mix(c, [0.090, 0.080, 0.100], front * step(soft * 2.0, soft, np.abs(a - np.interp(y, [0.79, 0.965], [0.004, 0.056]))) * (y > 0.785) * (y < 0.98))
    if lod == 2:
        mix(c, [0.085, 0.080, 0.095], front * inside(0.034 - a) * inside(0.056 - np.abs(y - 0.672)))
        mix(c, [0.560, 0.430, 0.400], front * inside(0.022 - a) * inside(0.040 - np.abs(y - 0.672)))
    mix(c, [0.330, 0.190, 0.560], front * inside(0.021 - np.abs(z + 0.116)) * inside(0.036 - np.abs(y - 0.850)))
    return c


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(b.n))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k, _ = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    names = FAMILY | ({"badge": "jacket"} if b.lod == 2 else {})
    family = lambda a: np.array([names.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, donor = fk == part, np.flatnonzero(fn == part)
        if not len(donor):
            continue
        donor = donor[:: max(1, len(donor) // 150000)]
        turn = 0.03 if part in ("jacket", "leg") else 0.08
        # The trunk is asked a little outside itself, so lapels and pockets win over the cloth they shade.
        off = 0.016 if part == "jacket" else 0.0
        _, i = cKDTree(np.c_[p[donor], n[donor] * turn]).query(np.c_[where[mine] + normal[mine] * off, normal[mine] * turn], k=60 if part == "glove" else (40 if b.lod == 1 else 160) if part == "jacket" else 8 if b.lod == 1 else 20)
        out[mine] = colour[donor][i].mean(1)
        if part == "hair":
            # The curls as they are seen from outside: of the points in one direction the outermost show.
            mid = np.array([body.HAIR_U, 0.130, 0.0])
            a, d = to_head(where[mine]) - mid, to_head(p[donor]) - mid
            far = np.linalg.norm(d, axis=1)
            _, i = cKDTree(d / far[:, None]).query(unit(a), k=10)
            w = np.exp((far[i] - far[i].max(1, keepdims=True)) / 0.004)
            seen = (colour[donor][i] * w[:, :, None]).sum(1) / w.sum(1, keepdims=True)
            out[mine] = np.clip(seen * (1.10 if b.lod == 1 else 1.15), 0, 1)
    coat = kind == "jacket"
    out[coat] = grade(far_coat(where[coat], b.lod))
    out[kind == "under"] = grade(np.array([0.120, 0.070, 0.050]))
    rows = kind == "net"
    q = to_head(where[rows]) - body.BUN
    out[rows] = grade(net_paint(np.arctan2(q[:, 2], q[:, 0]), np.arctan2(q[:, 1] / body.BUN_R[1], np.hypot(q[:, 0], q[:, 2]) / body.BUN_R[0]), where[rows], b.lod))
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind, np.zeros((len(kind), 2))


# ---------------------------------------------------------------- maps
# Heights on her face and where the shared turned face has them.
OWN = [-0.104, -0.066, 0.010, NOSE_V, EYE_V, EYE_V + 0.047, 0.210]
SHARE = [0.000, 0.028, 0.075, 0.106, 0.144, 0.188, 0.250]


def soften(sick, used, kind):
    """The shared wounds have cut-out edges: on her face blood soaks into the skin and the sockets sink into it. Teeth stay crisp."""
    face = kind == "face"
    picture, room, tooth = np.zeros((*used.shape, 3), np.float32), np.zeros(used.shape, np.float32), np.zeros(used.shape, np.uint8)
    rows, cols = np.nonzero(used)
    rows, cols = rows[face], cols[face]
    picture[rows, cols], room[rows, cols], tooth[rows, cols] = sick[face], 1, sick[face].min(1) > 0.55
    blur = lambda m, by: cv2.GaussianBlur(m, (0, 0), by)
    soft = blur(picture, 8) / np.maximum(blur(room, 8), 1e-3)[:, :, None]
    # A pale speck is no tooth, and the gap between the jaws belongs to the mouth.
    mouth = cv2.morphologyEx(cv2.morphologyEx(tooth, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (121, 121)))
    crisp = np.clip(blur(cv2.dilate(mouth, np.ones((13, 13), np.uint8)).astype(np.float32), 5), 0, 1)[rows, cols, None]
    out = sick.copy()
    out[face] = sick[face] * crisp + soft[rows, cols] * (1 - crisp)
    return out


def turned(colour, fear, where, kind, near, claw, used):
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay his."""
    xyz = where / TALL
    head = np.isin(kind, ("face", "ear", "mask", "loop", "stud", *HAIR))
    neck = J["head"][1] / TALL
    h = to_head(where[head])
    xyz[head] = np.column_stack([h[:, 0], np.interp(h[:, 1], OWN, SHARE) * 0.97, h[:, 2]]) / TALL + [0, neck, 0]
    # The same landmarks as in infectedLandmarks.json: eyes in her own sockets, the snarl under her nose.
    config = {"face_band": (neck + 0.0198, neck + 0.0198 + 0.126), "snarl": 0.15}
    bare = np.isin(kind, SKIN)
    sick, eyes = infected(colour[None] * 255.0, xyz.T[:, None], config, 23, bare[None])
    sick, eyes = sick[0] / 255.0, eyes[0]
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    if near:
        sick = soften(sick, used, kind)
    rot(sick, where, kind, xyz, config, claw)
    outer = eyes & (near | (np.abs(to_head(where)[:, 1] - EYE_V) > 0.011))
    sick[outer & (kind == "face")] = np.array([62, 40, 46]) / 255.0
    eyes &= ~outer
    over = head & (kind != "face") & (kind != "ear")
    sick[over] = colour[over] * [0.88, 0.84, 0.79]
    sick[kind == "wound"] = colour[kind == "wound"]
    # The living woman never loses a limb: her raw ends wear the cloth round them, should a wide swing bare an edge.
    raw = (kind == "wound") & (np.abs(where[:, 2]) > 0.056)
    arm = np.abs(where[:, 2]) > 0.24
    for face in (colour, fear):
        face[raw & (arm | (where[:, 1] > 0.70))] = grade(CLOTH * 0.92)
        face[raw & ~arm & (where[:, 1] <= 0.70)] = grade(PLUM * 0.70)
    # Her throat is torn open: what a lost head leaves behind.
    rows = np.flatnonzero(kind == "neck")
    p = where[rows]
    raw = np.tile([0.46, 0.035, 0.040], (len(rows), 1)) * (0.9 + 1.0 * noise(p, 38, 151) + 0.6 * noise(p, 110, 152))[:, None]
    much = step(1.000, 1.016, p[:, 1] + 0.012 * noise(p, 40, 153))[:, None]
    sick[rows] += (raw - sick[rows]) * much
    # Old blood and dirt on her clothes: down the shirt, on gloves, cuffs, hem and boots.
    gear = ~bare & ~np.isin(kind, HAIR) & ~np.isin(kind, ("wound", "stud"))
    rough = noise(where, 11, 126) + 0.55 * noise(where, 31, 127) + 0.30 * noise(where, 88, 128)
    bib = step(0.13, 0.03, np.abs(where[:, 2])) * step(0.0, 0.05, where[:, 0]) * step(0.62, 0.95, where[:, 1]) * (where[:, 1] < 1.1)
    mix(sick, [0.230, 0.225, 0.150], gear * 0.60 * step(0.18, 0.46, rough))
    hands = np.isin(kind, ("glove", "finger"))
    mix(sick, [0.300, 0.020, 0.024], gear * 0.85 * step(0.12, 0.30, 0.34 * bib + 0.12 * (kind == "sleeve") + 0.02 * hands - 0.10 + noise(where, 15, 129) + 0.5 * noise(where, 47, 130)))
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
    "sleeve": [((1, 0.915, 0.200), (0.010, 0.022), 0.0060), ((-1, 0.880, 0.260), (-0.018, 0.024), 0.0070)],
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
    blood = step(1.08, 0.45, reach + 0.75 * rough) * ~teeth * (q.max(1) > 0.20)
    mix(q, np.array([0.430, 0.050, 0.048]), blood * 0.78)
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
    sick, eyes = turned(calm, fear, where, kind, lod == 0, claw, used)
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
        path = WEB / f"skin.lab-tech-b.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear, claw)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        np.savez(CACHE / f"lab-tech-b.lod{lod}.npz", v=b.v * body.SCALE, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
