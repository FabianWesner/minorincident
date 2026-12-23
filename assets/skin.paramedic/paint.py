"""Unwrap and paint the paramedic of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.paramedic/paint.py

Everything is drawn from its place on the body; the weave of the cloth and the grain of the leather are cut from
the target picture (paint/target.webp). Each map holds the calm and the frightened face side by side; the tiers the game draws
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
from authored import line, mix, noise, normals, raster, sample, sky, spread, step, stroke, tile, unit
from resident_panels import infected
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_W, from_head, smile, to_head

CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [1536, 384, 192]
# One face panel of the drawn tiers: width, height.
MID, LOW = [(768, 540), (384, 192), (192, 96)], [(320, 230), (128, 96), (96, 64)]
QUALITY = {"mid": 46, "low": 78}
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "arm")
HAIR = ("hair", "lock", "under")
# Height the face window of the living-face shader is measured in (faceBands.json).
TALL = 1.48
FLESH = np.array([0.800, 0.520, 0.360])
SHIRT = np.array([0.560, 0.530, 0.505])
NAVY = np.array([0.222, 0.184, 0.205])
RED = np.array([0.430, 0.105, 0.090])
BLACK = np.array([0.125, 0.118, 0.125])
LEATHER = np.array([0.185, 0.138, 0.112])
PURPLE = np.array([0.275, 0.220, 0.365])
ORANGE = (0.86, 0.46, 0.20)
# Two strips of white tape on her right cheek: ends of each.
TAPE = (((0.100, 0.118), (0.062, 0.098)), ((0.103, 0.103), (0.073, 0.0865)))
# Height of the seam over the knees; yellow of the bands.
KNEE, YELLOW = 0.478, [0.830, 0.600, 0.060]
# How strongly the painted creases of the trousers swing round the leg.
CREASE = 1.0
IRIS, GOLD = [0.330, 0.170, 0.075], [0.80, 0.46, 0.13]
# Brow from its inner end: across, up, half width. Frightened, the inner half rises.
BROW = [(-0.030, 0.0385, 0.0050), (-0.014, 0.0435, 0.0072), (0.008, 0.0460, 0.0064), (0.030, 0.0385, 0.0024)]


GAIN = {"face": 2.1, "ear": 1.3, "neck": 0.6, "hair": 0.6, "lock": 0.66, "under": 0.2, "shirt": 1.15, "collar": 1.15, "plug": 0.5, "strap": 1.3, "clip": 1.6, "clasp": 1.7, "web": 1.3, "pack": 0.85, "pocket": 1.0, "belt": 1.1, "buckle": 1.9,
        "sleeve": 1.25, "arm": 0.7, "glove": 1.1, "pad": 1.2, "finger": 0.9, "leg": 1.1, "pelvis": 0.8, "cargo": 1.15, "flap": 1.2, "small": 1.2, "sole": 1.0, "upper": 1.35, "lace": 0.6}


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


# ---------------------------------------------------------------- brushes
def flesh(p, warm=0.0):
    c = np.tile(FLESH, (len(p), 1)) * (1 + 0.05 * noise(p, 22, 1) + 0.04 * noise(p, 70, 2))[:, None]
    mix(c, [0.76, 0.34, 0.24], np.broadcast_to(warm, len(p)))
    return c


def sewn(c, away, along, tint=ORANGE, half=0.0018, pitch=0.0125, groove=0.34):
    """A seam at distance 0: its groove and the dashes of thread in it, in metres."""
    c *= (1 - groove * np.exp(-((away / (half * 2.6)) ** 2)))[:, None]
    mix(c, tint, step(half * 1.3, half * 0.7, np.abs(away)) * ((along % pitch) < pitch * 0.66) * 0.75)


def edge_at(x, rw, rv):
    return rv * 0.86 - x * 0.05 - 0.22 * x * x / rw


def face_paint(h, fear, lod):
    """The living face in head-frame metres."""
    v, w = h[:, 1], h[:, 2]
    a = np.abs(w)
    front = step(0.03, 0.08, h[:, 0])
    big = [1.0, 1.10, 1.24][lod]
    c = flesh(h)
    mix(c, [0.86, 0.32, 0.22], front * 0.60 * np.exp(-(((a - 0.074) / 0.028) ** 2) - ((v - 0.098) / 0.020) ** 2))
    mix(c, [0.60, 0.33, 0.22], 0.45 * step(0.050, 0.026, v))
    mix(c, [0.85, 0.38, 0.27], front * 0.55 * np.exp(-((a / 0.018) ** 4) - ((v - 0.106) / 0.014) ** 4))
    mix(c, [0.98, 0.76, 0.58], front * 0.60 * np.exp(-(((w - 0.004) / 0.0055) ** 2) - ((v - 0.113) / 0.0045) ** 2))
    mix(c, [0.46, 0.19, 0.12], front * 0.60 * np.exp(-(((a - 0.0085) / 0.0040) ** 2) - ((v - 0.0965) / 0.0022) ** 2))
    # Shade under the fringe and beside the cheeks.
    mix(c, [0.56, 0.30, 0.19], 0.45 * step(0.190, 0.222, v) + 0.35 * step(0.100, 0.118, a) * step(0.0, 0.1, h[:, 0]))
    if lod == 0:
        rng = np.random.default_rng(5)
        spot = np.zeros(len(h))
        for _ in range(110):
            fw, fv = rng.normal(0, 0.050), rng.normal(0.106, 0.010)
            if 0.013 < abs(fw) < 0.100:
                r = rng.uniform(0.0010, 0.0019)
                spot = np.maximum(spot, step(r * 1.7, r * 0.6, np.hypot(w - fw, v - fv)) * rng.uniform(0.45, 0.85))
        mix(c, [0.55, 0.24, 0.14], spot * front)
    for p0, p1 in TAPE:
        mix(c, [0.90, 0.86, 0.82], front * stroke(w, v, [(*p0, 0.0020), ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - 0.0008, 0.0042), (*p1, 0.0030)]) * 0.95)
    for side in (-1, 1):
        x = w * side - EYE_W  # away from the nose
        y = v - EYE_V
        rw, rv = EYE_RW * big, EYE_RV * big * (1.12 if fear else 1.0)
        # An almond with its outer corner raised; the upper lid lies flatter.
        e = np.hypot(x / rw, (y - x * 0.07) / (rv * np.where(y > 0, 1.0, 0.92)))
        mix(c, [0.56, 0.28, 0.18], front * 0.50 * step(1.42, 1.06, e))
        mix(c, [0.085, 0.040, 0.030], front * step(1.12, 1.06, e))
        white = front * step(1.03, 0.97, e)
        mix(c, [0.92, 0.90, 0.88], white)
        mix(c, [0.56, 0.52, 0.55], white * 0.70 * step(0.35, 0.95, y / rv))
        # She looks a little to her left, as in the picture; both sides alike so no squint.
        ix, iy = w + 0.0065 - side * (EYE_W - 0.003), y + 0.0005
        r = np.hypot(ix, iy * 0.92) / ((0.0140 if fear else 0.0188) * big)
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.090, 0.045, 0.030], iris)
        inner = np.tile(IRIS, (len(h), 1)) * (1 + 0.24 * np.sin(ray * 23) + 0.14 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.93, 0.80, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, GOLD, k * step(0.10, 0.75, -iy / (0.018 * big)) * step(0.35, 0.6, r) * (0.70 + 0.30 * np.sin(ray * 23)))
        mix(c, [0.10, 0.065, 0.06], k * 0.70 * step(0.05, 0.8, iy / (0.018 * big)))
        mix(c, [0.020, 0.015, 0.015], iris * step(0.52, 0.44, r))
        glint = np.hypot((ix - 0.0055) / 0.0042, (iy - 0.0080) / 0.0050) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.86, 0.80, 0.74], front * 0.7 * step(1.3, 0.7, np.hypot(ix + 0.0070, iy + 0.0080) / (0.0021 * big)))
        # The upper lid hangs over the top of the eye, lower towards the outer corner; wide open in fright.
        edge = edge_at(x, rw, rv) + 0.24 * rv * fear
        lid = front * step(1.10, 1.03, e) * step(-0.0006, 0.0006, y - edge)
        mix(c, np.array([0.700, 0.420, 0.285]), lid)
        mix(c, [0.52, 0.27, 0.18], lid * 0.6 * step(0.0060, 0.0, y - edge))
        if not fear:
            mix(c, [0.50, 0.46, 0.49], front * step(1.0, 0.95, e) * 0.55 * np.exp(-(((y - edge + 0.0030) / 0.0026) ** 2)))
            mix(c, [0.055, 0.028, 0.022], front * step(1.30, 1.16, np.abs(x) / rw) * line(y, edge, (0.0030 + 0.0010 * np.clip(x / rw, -1, 1)) * big))
        # A heavy upper lash line that runs out in a short wing, and the crease of the lid above it.
        mix(c, [0.060, 0.030, 0.025], front * stroke(x, y, [(-rw * 1.04, -0.003, 0.0011), (-rw * 0.70, rv * 0.70, 0.0027), (0, rv * 1.02, 0.0037), (rw * 0.74, rv * 0.80, 0.0042), (rw * 1.20, rv * 0.30, 0.0016)] if fear else [(rw * 0.55, edge_at(rw * 0.55, rw, rv), 0.0030), (rw * 0.95, edge_at(rw * 0.95, rw, rv) - 0.001, 0.0036), (rw * 1.22, rv * 0.40, 0.0012)]))
        mix(c, [0.48, 0.23, 0.15], front * 0.6 * stroke(x, y, [(-rw * 0.86, rv * 0.92, 0.0008), (0, rv * 1.30, 0.0016), (rw * 0.90, rv * 1.06, 0.0009)]))
        up, tilt = (0.009, 0.012) if fear else (0.0, 0.0)
        # One brow a touch higher than the other.
        up += 0.003 * (side < 0)
        brow = stroke(x, y, [(a_, b_ + up + tilt * t_, w_) for (a_, b_, w_), t_ in zip(BROW, (1, 0.5, 0, 0))])
        mix(c, [0.150, 0.080, 0.050], front * brow * (0.92 + 0.16 * np.sin(x * 2600 + y * 900)))
    if fear:
        m = np.hypot(w / 0.0205, (v - 0.071) / 0.0170)
        mix(c, [0.74, 0.34, 0.26], front * step(1.30, 1.10, m) * 0.8)
        mix(c, [0.17, 0.035, 0.04], front * step(1.05, 0.95, m))
        mix(c, [0.62, 0.21, 0.20], front * step(1.0, 0.9, m) * step(0.063, 0.058, v))
        mix(c, [0.93, 0.89, 0.82], front * step(1.0, 0.9, m) * step(0.0800, 0.0815, v) * (a < 0.016))
    else:
        y = v - smile(w)
        inside = step(MOUTH_W * 0.90, MOUTH_W * 0.60, a)
        mix(c, [0.80, 0.33, 0.25], front * inside * line(y, -0.0060, 0.0050) * 0.60)
        mix(c, [0.68, 0.29, 0.21], front * inside * line(y, 0.0035, 0.0032) * 0.40)
        mix(c, [0.97, 0.68, 0.54], front * 0.35 * np.exp(-((w / 0.011) ** 2) - ((y + 0.0066) / 0.002) ** 2))
        mix(c, [0.27, 0.075, 0.055], front * step(MOUTH_W * 1.08, MOUTH_W * 0.94, a) * line(y, 0.0, [0.0017, 0.0032, 0.0050][lod]))
        mix(c, [0.52, 0.23, 0.15], front * 0.7 * np.exp(-(((a - MOUTH_W * 1.08) / 0.0030) ** 2) - ((v - 0.0815) / 0.0050) ** 2))
        mix(c, [0.58, 0.31, 0.21], front * 0.45 * np.exp(-((w / 0.016) ** 2) - ((v - 0.0575) / 0.0030) ** 2))
    return c


def hair_paint(h, local, kind, normal):
    """Dark brown locks: strands run down each roll, warm light on its back, shadow where it turns under."""
    c = np.zeros((len(h), 3))
    base, deep, mid_, light_, shine = np.array([0.235, 0.160, 0.130]), np.array([0.085, 0.056, 0.050]), np.array([0.320, 0.215, 0.165]), np.array([0.455, 0.305, 0.220]), np.array([0.640, 0.440, 0.300])
    for part in ("hair", "lock"):
        rows = np.flatnonzero(kind == part)
        p = h[rows]
        if part == "lock":
            around, t = local[rows, 0] % 1, local[rows, 1]
            seed = np.floor(local[rows, 0]) * 0.137
            lane = np.column_stack([around + 0.03 * np.sin(t * 5), t * 0.05 + seed * 0.37, seed * 0.61])
            strand = 0.9 * noise(lane, 9, 11) + 0.5 * noise(lane, 19, 12) + 0.42 * np.sin(around * 2 * np.pi * 5 + 3 * noise(lane, 4, 14))
            rim = np.abs(around - 0.5) * 2
            belly = 0.9 * np.exp(-((rim / 0.55) ** 2)) - 0.75 * step(0.66, 1.0, rim)
            glow = 0.55 * np.exp(-(((t - 0.34) / 0.15) ** 2)) + 0.50 * np.exp(-(((t - 0.80) / 0.12) ** 2))
            root = step(0.14, 0.0, t)
            tip = step(0.72, 1.0, t)
        else:
            turn = np.arctan2(p[:, 2], p[:, 0] - body.HAIR_U)
            k = local[rows, 1]
            flow = turn + 0.95 * k
            lane = np.column_stack([flow * 0.62, k * 0.10, 0 * k + 0.2])
            strand = noise(lane, 11, 21) * 1.2 + 0.9 * noise(lane, 27, 22) + 0.7 * noise(lane, 64, 23)
            belly, glow, root, tip = 0.6 * noise(lane, 7, 24), 0.10 * step(0.5, 1, k), step(0.06, -0.06, k), 0 * k
            belly = belly - 0.20
        q = np.tile(base, (len(rows), 1))
        mix(q, mid_, step(-0.10, 0.50, strand + belly * 0.5))
        mix(q, deep, step(0.02, -0.75, strand + belly * 0.35) * 0.95)
        mix(q, light_, step(0.25, 1.05, strand * 0.75 + glow + 0.25 * belly) * 0.85)
        mix(q, shine, step(0.62, 1.25, strand * 0.75 + glow * 1.1 + 0.2 * belly + 0.2 * tip) * 0.80)
        mix(q, light_, tip * 0.35)
        mix(q, deep, root * 0.65)
        q *= (0.74 + 0.48 * step(-0.5, 0.8, normal[rows, 1]))[:, None]
        c[rows] = q
    c[kind == "under"] = [0.150, 0.100, 0.082]
    return c


def badge(p):
    """The blue ring on the shoulder: 0 to 1 inside it."""
    o = unit(np.array([0.50, 0.42, 0.76]))
    q = p - np.array([0.030, 0.985, 0.215])
    up = unit(np.array([0, 1.0, 0]) - o * o[1])
    side = np.cross(up, o)
    a, b = q @ side, q @ up
    outer = np.hypot(a, b / 0.94)
    hole = np.hypot(a - 0.004, b - 0.009)
    return step(0.0625, 0.0605, outer) * step(0.0270, 0.0290, hole) * (p[:, 0] > -0.045)


def shirt_cloth(target, p, along, seed=0):
    """Off-white field shirt: the picture's own weave over one even tone."""
    c = tile(target, (436, 655, 490, 775), along * 760 + 12 * noise(p, 7, 3), p[:, 1] * 760)
    grey = (c @ LUMA)[:, None]
    even = SHIRT * (1 + 0.55 * (grey / grey.mean() - 1))
    return even * (1 + 0.10 * noise(p, 7, 41 + seed) + 0.06 * noise(p, 34, 42 + seed))[:, None]


def trouser_cloth(target, p, along):
    c = tile(target, (498, 905, 585, 1085), along * 760 + 14 * noise(p, 6, 5), p[:, 1] * 760)
    grey = (c @ LUMA)[:, None]
    return NAVY * (1 + 0.95 * (grey / grey.mean() - 1)) * (1 + 0.22 * noise(p, 7, 43) + 0.10 * noise(p, 60, 44))[:, None]


def dress_paint(target, where, normal, kind, local):
    out = np.zeros((len(where), 3))
    rows_of = lambda *parts: np.flatnonzero(np.isin(kind, parts))

    # ---- shirt
    rows = rows_of("shirt")
    p, n = where[rows], normal[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - 0.015)
    front = p[:, 0] > 0.03
    c = shirt_cloth(target, p, turn * 0.16)
    rise = body.shirt_fold(turn, p[:, 1])
    c *= (1 + 11 * np.minimum(rise, 0) + 5 * np.maximum(rise, 0))[:, None]
    # Long soft creases from the strap's foot to the belt.
    crease = np.sin(turn * 9 + 26 * p[:, 1] + 3 * noise(p, 5, 45)) * step(0.88, 0.77, p[:, 1])
    c *= (1 - 0.10 * step(0.2, 1, -crease) + 0.06 * step(0.2, 1, crease))[:, None]
    z = p[:, 2]
    for e in (-0.0155, 0.0155):
        c *= (1 - 0.26 * front * np.exp(-(((z - e) / 0.0017) ** 2)))[:, None]
        c *= (1 + 0.05 * front * np.exp(-(((z - e * 0.80) / 0.0016) ** 2)))[:, None]
    for y in (0.930, 0.870, 0.808):
        r = np.hypot(z, p[:, 1] - y)
        mix(c, SHIRT * 0.55, front * 0.65 * step(0.0150, 0.0085, np.hypot(z + 0.001, p[:, 1] - y + 0.0025)))
        mix(c, [0.120, 0.110, 0.115], front * step(0.0108, 0.0094, r))
        mix(c, [0.330, 0.310, 0.310], front * np.exp(-(((r - 0.0074) / 0.0013) ** 2)) * step(-0.004, 0.006, p[:, 1] - y))
        mix(c, [0.030, 0.028, 0.030], front * step(0.0021, 0.0013, np.hypot(np.abs(z) - 0.0024, p[:, 1] - y)))
    # Breast pocket on her left.
    a, b = np.abs(z + 0.058) - 0.030, np.abs(p[:, 1] - 0.903) - 0.036
    edge = np.maximum(a, b)
    c *= (1 - 0.24 * front * np.exp(-((edge / 0.0016) ** 2)) - 0.16 * front * (a < 0) * np.exp(-(((p[:, 1] - 0.922) / 0.0016) ** 2)))[:, None]
    # Armhole seam and the shade the straps and the belt throw.
    hole = np.abs(z) - 0.131 - 0.10 * (1.03 - p[:, 1])
    c *= (1 - 0.20 * (p[:, 1] > 0.885) * np.exp(-((hole / 0.0022) ** 2)))[:, None]
    strap = np.abs(np.abs(z) - 0.115) - 0.027
    c *= (1 - 0.30 * step(0.011, 0.0, strap) * (p[:, 1] > 0.785) * (np.abs(p[:, 0]) > 0.02))[:, None]
    c *= (1 - 0.30 * step(0.768, 0.746, p[:, 1]))[:, None]
    skin = front * step(0.0, 0.004, 0.75 * (p[:, 1] - 1.006) - np.abs(z))
    mix(c, FLESH * 0.80, skin)
    out[rows] = c
    # ---- collar
    rows = rows_of("collar")
    p = where[rows]
    s, v = local[rows].T
    c = shirt_cloth(target, p, s * 0.4, 3) * 1.04
    c *= (1 - 0.30 * step(0.55, 0.30, v) * step(0.0, 0.2, v))[:, None]
    leaf = v > 0.68
    seam = np.minimum((1 - v) * 0.14, np.minimum(s, 1 - s) * 0.45)
    c *= (1 - 0.22 * leaf * np.exp(-(((seam - 0.0062) / 0.0012) ** 2)) - 0.18 * leaf * np.exp(-((seam / 0.0016) ** 2)))[:, None]
    out[rows] = c
    # ---- sleeve
    rows = rows_of("sleeve")
    p = where[rows]
    s, v = local[rows].T
    c = shirt_cloth(target, p, s * 0.55, 5)
    drape = np.sin(s * 2 * np.pi * 3 + v * 9 + 2.5 * noise(p, 8, 47)) * step(0.10, 0.3, v) * step(0.60, 0.5, v)
    c *= (1 - 0.13 * step(0.1, 1, -drape) + 0.05 * step(0.1, 1, drape))[:, None]
    ring = badge(p) * (v < 0.60)
    c += (np.array([0.165, 0.145, 0.430]) * (1 + 0.28 * noise(p, 26, 48) + 0.15 * noise(p, 90, 49))[:, None] - c) * ring[:, None]
    at = lambda e, half: np.exp(-(((v - e) / half) ** 2))
    c *= (1 - 0.42 * at(0.625, 0.016) - 0.20 * at(0.86, 0.008) + 0.05 * at(0.80, 0.03))[:, None]
    mix(c, SHIRT * 0.60, step(0.885, 0.93, v) * 0.9)
    out[rows] = c

    # ---- harness
    rows = rows_of("strap")
    p = where[rows]
    u, v = local[rows].T
    e = np.abs(u - 0.5)
    c = np.tile(RED, (len(rows), 1)) * (1 + 0.24 * noise(p, 16, 61) + 0.22 * noise(p, 60, 62))[:, None]
    sewn(c, (e - 0.375) * 0.054, v * 0.45, (0.36, 0.075, 0.065), groove=0.45)
    c *= (1 - 0.40 * step(0.44, 0.50, e))[:, None]
    web = step(0.225, 0.205, e)
    old = step(1.000, 1.012, p[:, 1])
    tone = BLACK * (1.15 + 0.55 * np.sin(v * 0.45 * 2 * np.pi / 0.0052))[:, None]
    tone = tone + (np.array([0.300, 0.190, 0.155]) * (1 + 0.2 * noise(p, 40, 63))[:, None] - tone) * old[:, None]
    c += (tone - c) * web[:, None]
    c *= (1 - 0.35 * np.exp(-(((e - 0.235) / 0.022) ** 2)))[:, None]
    out[rows] = c
    for part in ("clip", "clasp"):
        rows = rows_of(part)
        x, y = local[rows].T
        p = where[rows]
        c = np.tile([0.150, 0.145, 0.150], (len(rows), 1)) * (1 + 0.3 * noise(p, 60, 64))[:, None]
        frame = np.maximum(np.abs(x), np.abs(y) if part == "clip" else 0.6 * np.abs(y))
        c *= (1 + 1.1 * np.exp(-(((frame - 0.80) / 0.07) ** 2)))[:, None]
        if part == "clip":
            inner = step(0.62, 0.56, frame)
            c += (BLACK * (0.75 + 0.45 * np.sin(y * 16))[:, None] - c) * inner[:, None]
            c *= (1 - 0.6 * np.exp(-(((frame - 0.62) / 0.05) ** 2)))[:, None]
        else:
            c *= (1 - 0.65 * np.exp(-(((np.abs(x) - 0.42) / 0.06) ** 2)) - 0.5 * np.exp(-((x / 0.05) ** 2)) * (np.abs(y) < 0.5))[:, None]
            mix(c, [0.34, 0.33, 0.33], 0.8 * np.exp(-(((np.abs(x) - 0.52) / 0.04) ** 2)))
        out[rows] = c
    rows = rows_of("web")
    p = where[rows]
    c = BLACK * (1.15 + 0.40 * np.sin((p[:, 2] + p[:, 0]) * 2 * np.pi / 0.0056))[:, None]
    c *= (1 - 0.35 * step(0.36, 0.5, np.abs(local[rows, 0] - 0.5)))[:, None]
    out[rows] = c

    # ---- pack
    rows = rows_of("pack", "pocket")
    p, n = where[rows], normal[rows]
    c = np.tile(RED * [1.04, 1.04, 1.0], (len(rows), 1)) * (1 + 0.26 * noise(p, 9, 65) + 0.16 * noise(p, 38, 66) + 0.12 * noise(p, 120, 67))[:, None]
    pocket = kind[rows] == "pocket"
    depth = p[:, 0] - 0.018 * (p[:, 1] - 0.945) / 0.196
    dark = lambda q, half, much: 1 - much * np.exp(-((q / half) ** 2))
    # Piping round the main case, the zip behind it and a seam round the back panel.
    c *= np.where(pocket, 1, dark(depth + 0.170, 0.0032, 0.55) * dark(depth + 0.238, 0.0024, 0.50))[:, None]
    c *= np.where(pocket, 1, 1 + 0.35 * np.exp(-(((depth + 0.1765) / 0.0024) ** 2)) + 0.25 * np.exp(-(((depth + 0.2325) / 0.0024) ** 2)))[:, None]
    back = p[:, 0] < -0.262
    arch = np.maximum(np.abs(p[:, 2]) - 0.100, np.abs(p[:, 1] - 1.045) - 0.050)
    c *= np.where(pocket | ~back, 1, dark(arch, 0.0026, 0.5))[:, None]
    mix(c, [0.62, 0.55, 0.45], (~pocket & back) * (np.abs(p[:, 2] - 0.02) < 0.012) * (np.abs(p[:, 1] - 0.996) < 0.0045))
    flat = pocket & (p[:, 0] < -0.302)
    q, r = np.abs(p[:, 2]), np.abs(p[:, 1] - 0.893)
    sewn_ = np.maximum(q / 0.079, r / 0.084)
    c *= np.where(flat, dark(sewn_ - 0.93, 0.024, 0.4), 1)[:, None]
    cross = np.minimum(np.maximum(q - 0.0135, r - 0.043), np.maximum(q - 0.043, r - 0.0135))
    mix(c, np.array([0.800, 0.770, 0.735]), flat * step(0.0012, -0.0008, cross))
    c *= (1 - 0.30 * step(0.80, 0.755, p[:, 1]))[:, None]
    mix(c, [0.42, 0.24, 0.18], 0.35 * step(0.18, 0.45, noise(p, 24, 68) + 0.5 * noise(p, 80, 69)))
    out[rows] = c

    # ---- belt and buckle
    rows = rows_of("belt")
    p = where[rows]
    c = np.tile(LEATHER, (len(rows), 1)) * (0.95 + 0.5 * noise(p, 30, 71) + 0.35 * noise(p, 90, 72))[:, None]
    y = p[:, 1] - 0.725
    for e in (-0.0155, 0.0155):
        sewn(c, y - e, p[:, 2] + p[:, 0], (0.50, 0.32, 0.20))
    for z in (0.052, 0.070, 0.108, -0.052, -0.104):
        mix(c, [0.05, 0.03, 0.03], (p[:, 0] > 0) * step(0.0048, 0.0034, np.hypot(y, p[:, 2] - z)))
        mix(c, [0.50, 0.38, 0.30], (p[:, 0] > 0) * 0.6 * np.exp(-(((np.hypot(y, p[:, 2] - z) - 0.0060) / 0.0012) ** 2)))
    turn = np.degrees(np.arctan2(p[:, 2], p[:, 0] - 0.013))
    for d in (36, 100, 160, -36, -100, -160):
        away = np.abs(turn - d) * np.pi / 180 * 0.155
        c += (NAVY * 1.05 - c) * step(0.0115, 0.0105, away)[:, None]
        c *= (1 - 0.40 * np.exp(-(((away - 0.0115) / 0.0018) ** 2)))[:, None]
    out[rows] = c
    rows = rows_of("buckle")
    x, y = local[rows].T
    p = where[rows]
    c = np.tile([0.560, 0.535, 0.515], (len(rows), 1)) * (1 + 0.45 * noise(p, 50, 73) + 0.10 * y)[:, None]
    inner = step(0.66, 0.60, np.maximum(np.abs(x), np.abs(y) * 1.06))
    hole = LEATHER * (0.85 + 0.6 * noise(p, 60, 74))[:, None]
    c += (hole - c) * inner[:, None]
    c *= (1 - 0.6 * np.exp(-(((np.maximum(np.abs(x), np.abs(y) * 1.06) - 0.64) / 0.045) ** 2)))[:, None]
    mix(c, [0.60, 0.575, 0.55], (np.abs(y) < 0.085) * (np.abs(x) < 0.66) * (np.abs(x) > 0.34))
    mix(c, [0.50, 0.47, 0.44], step(0.24, 0.20, np.hypot(x, y * 0.85)))
    mix(c, [0.15, 0.11, 0.09], np.exp(-(((np.hypot(x, y * 0.85) - 0.14) / 0.03) ** 2)))
    out[rows] = c

    # ---- trousers
    rows = rows_of("leg", "pelvis")
    p, n = where[rows], normal[rows]
    leg = kind[rows] == "leg"
    row = np.array(body.LEG[:13])[::-1]
    cx, cz = np.interp(p[:, 1], row[:, 0], row[:, 1]), np.interp(p[:, 1], row[:, 0], row[:, 2])
    turn = np.where(leg, np.arctan2(p[:, 2] - cz, p[:, 0] - cx), np.arctan2(p[:, 2], p[:, 0]))
    c = trouser_cloth(target, p, turn * 0.09)
    y = p[:, 1]
    # Creases swing round the knee and pile up over the boot.
    swing = np.sin(turn * 1.0 + y * 95 + 2.2 * np.sin(turn * 2 + 0.8) + 3 * noise(p, 6, 51))
    much = 1.15 * np.exp(-(((y - 0.420) / 0.055) ** 2)) + 1.1 * np.exp(-(((y - 0.212) / 0.028) ** 2)) + 0.45 * np.exp(-(((y - 0.60) / 0.07) ** 2)) + 0.08
    c *= (1 + CREASE * leg * much * (0.34 * step(0.1, 1, swing) - 0.36 * step(0.1, 1, -swing)))[:, None]
    out_ = turn - np.radians(78)
    side_seam = np.where(leg, out_ * 0.09 + 0.004 * np.sin(y * 40), 1)
    sewn(c, side_seam, y, groove=0.55)
    sewn(c, np.where(leg & (p[:, 0] > 0), y - KNEE + 0.010 * np.cos(turn), 1), turn * 0.09)
    sewn(c, np.where(~leg & (p[:, 0] > 0), p[:, 2] + 0.024 * step(0.668, 0.640, y), 1), y)
    c *= (1 - 0.40 * np.where(p[:, 0] > 0, np.exp(-(((p[:, 2]) / 0.0030) ** 2)), 0) * (y > 0.62))[:, None]
    c *= (1 - 0.45 * step(0.690, 0.712, y))[:, None]
    # Reflective bands: yellow, grey, yellow, with stitched straight edges.
    lift = 0.006 * np.cos(turn)
    t = (y - lift - 0.254) / 0.096
    band = leg * step(-0.015, 0.010, t) * step(1.015, 0.990, t)
    dirt = step(0.10, 0.48, noise(p, 17, 52) + 0.6 * noise(p, 60, 53))
    strip = np.tile(YELLOW, (len(rows), 1)) * (1 + 0.12 * noise(p, 22, 54))[:, None]
    silver = np.array([0.530, 0.480, 0.460]) * (1 + 0.16 * noise(p, 26, 55))[:, None]
    grey = step(0.335, 0.350, t) * step(0.670, 0.655, t)
    strip += (silver - strip) * grey[:, None]
    mix(strip, [0.380, 0.250, 0.130], dirt * 0.38 * (0.45 + 0.8 * step(0.6, 0.0, t)))
    for e in (0.0, 0.342, 0.663, 1.0):
        strip *= (1 - 0.40 * np.exp(-(((t - e) / 0.020) ** 2)))[:, None]
    for e in (0.075, 0.925):
        strip *= (1 - 0.30 * np.exp(-(((t - e) / 0.012) ** 2)) * ((turn * 0.09 % 0.009) < 0.006))[:, None]
    strip *= (1 - 0.45 * np.exp(-((side_seam / 0.0022) ** 2)))[:, None]
    c += (strip - c) * band[:, None]
    c *= (1 - 0.35 * leg * (np.exp(-(((t + 0.06) / 0.05) ** 2)) + 0.6 * np.exp(-(((t - 1.05) / 0.04) ** 2))))[:, None]
    # Dust on knee and shin.
    mix(c, [0.400, 0.290, 0.270], (1 - band) * 0.30 * step(0.05, 0.5, noise(p, 9, 56) + 0.5 * noise(p, 40, 57)) * step(0.5, 0.40, y))
    out[rows] = c
    rows = rows_of("cargo", "flap", "small")
    p = where[rows]
    x, y = local[rows].T
    k = kind[rows]
    half = np.where(k == "small", 0.046, 0.076)
    high = np.select([k == "small", k == "flap"], [0.064, 0.034], 0.098)
    c = trouser_cloth(target, p, x * half) * 1.10
    edge = np.minimum((1 - np.abs(x)) * half, (1 - np.abs(y)) * high)
    side = np.minimum((1 - np.abs(x)) * half, (1 + y) * high)
    c *= (1 - 0.35 * step(0.006, 0.0, edge) + 0.22 * np.exp(-(((edge - 0.010) / 0.004) ** 2)))[:, None]
    sewn(c, side - 0.0115, x * half + y * high)
    # The small pocket has its own flap line.
    tab = np.where(k == "small", y * high - 0.026 + 0.010 * (1 - np.abs(x)), 1)
    sewn(c, tab, x * half, groove=0.6)
    sag = np.sin(x * 5 + y * 7 + 3 * noise(p, 12, 58))
    c *= (1 + 0.16 * sag * (k != "flap"))[:, None]
    c *= (1 - 0.35 * step(0.45, 0.62, y) * (k == "cargo"))[:, None]
    mix(c, [0.430, 0.300, 0.270], 0.28 * step(0.05, 0.5, noise(p, 18, 59) + 0.5 * noise(p, 60, 60)))
    out[rows] = c
    glove_paint(target, out, where, normal, kind, local)
    boot_paint(target, out, where, normal, kind)
    return out


def grain(target, box, a, b, much):
    """Leather of the picture as a factor round one."""
    # Scuffs and pores only: the light of the picture is divided out.
    x0, y0, x1, y1 = box
    patch = (target[y0:y1, x0:x1] @ LUMA).astype(np.float32)
    patch = patch / cv2.GaussianBlur(patch, (0, 0), 7)
    grey = tile(np.repeat(patch[:, :, None], 3, 2), (0, 0, x1 - x0, y1 - y0), a, b)[:, 0]
    return np.clip(1 + much * (grey - 1), 0.5, 1.8)[:, None]


def glove_paint(target, out, where, normal, kind, local):
    rows = np.flatnonzero(np.isin(kind, ("glove", "pad", "finger")))
    p, k = where[rows], kind[rows]
    u, v = local[rows].T
    elbow, wrist, d, thumb, back = body.hand_frame(1)
    q = (p - wrist) / 1.08
    t, a, o = q @ d, q @ thumb, normal[rows] @ back
    c = np.tile(PURPLE, (len(rows), 1)) * (1 + 0.24 * noise(p, 14, 81) + 0.18 * noise(p, 50, 82) + 0.10 * noise(p, 140, 83))[:, None]
    glove = k == "glove"
    c *= grain(target, (136, 850, 188, 922), a * 620, t * 620, 0.35)
    line_ = lambda x, e, half, much: 1 - much * np.exp(-(((x - e) / half) ** 2))
    fold = np.where(glove, line_(v, 0.255, 0.012, 0.45) * line_(v, 0.40, 0.020, 0.40) * line_(v, 0.52, 0.030, 0.45), 1)
    c *= fold[:, None]
    c *= np.where(glove, 1 + 0.25 * np.exp(-(((v - 0.30) / 0.025) ** 2)) + 0.22 * np.exp(-(((v - 0.455) / 0.03) ** 2)), 1)[:, None]
    sewn(c, np.where(glove, (v - 0.225) * 0.16, 1), u * 0.27, (0.56, 0.34, 0.26))
    # Panels sewn down the back of the hand, and the thumb's own.
    seam = np.where(glove & (o > 0.1) & (t > 0.004), np.abs(a) - 0.0385, 1)
    sewn(c, seam, t, (0.47, 0.33, 0.44))
    for e in (-0.0230, 0.0, 0.0230):
        c *= (1 - 0.40 * (glove & (t > 0.050)) * np.exp(-(((a - e) / 0.0022) ** 2)))[:, None]
    palm = glove & (o < -0.2) & (t > 0)
    c *= (1 - 0.30 * palm * np.exp(-(((np.hypot((t - 0.020) / 0.036, (a - 0.034) / 0.032) - 1) / 0.07) ** 2)))[:, None]
    finger = k == "finger"
    is_thumb = finger & (u >= 1.99)
    for e in np.where(True, (0.36, 0.63), 0):
        c *= (1 - 0.38 * finger * np.exp(-(((v - e) / 0.022) ** 2)))[:, None]
        c *= (1 + 0.24 * finger * np.exp(-(((v - e - 0.055) / 0.030) ** 2)))[:, None]
    ridge = np.where(finger & ~is_thumb, np.abs((u % 1) - 0.5), 1)
    c *= (1 + 0.12 * finger * step(0.5, 0.9, o) - 0.14 * (ridge < 0.05))[:, None]
    x, y = u, v
    pad = k == "pad"
    edge = 1 - np.maximum(np.abs(x), np.abs(y))
    c[pad] *= 1.12
    c *= np.where(pad, 1 - 0.40 * step(0.06, 0.0, edge), 1)[:, None]
    sewn(c, np.where(pad, (edge - 0.20) * 0.030, 1), (x + y) * 0.03, (0.50, 0.36, 0.44))
    mix(c, [0.46, 0.34, 0.46], 0.28 * step(0.10, 0.5, noise(p, 26, 84) + 0.5 * noise(p, 90, 85)))
    out[rows] = c


def boot_paint(target, out, where, normal, kind):
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole", "lace")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2] + 0.004
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    c = np.tile(LEATHER, (len(rows), 1)) * (1 + 0.70 * noise(p, 15, 91) + 0.35 * noise(p, 44, 92) + 0.20 * noise(p, 120, 93))[:, None]
    up = k == "upper"
    c *= np.where(up[:, None], grain(target, (375, 1478, 462, 1552), a * 620, (w + y) * 620, 0.55), 1)
    # The cap over the toes sits behind a curved seam; its top is scuffed pale.
    cap = a - 0.104 - 3.2 * w**2 + 0.35 * np.clip(0.09 - y, 0, 1)
    dark = lambda q, half, much, on: (1 - much * on * np.exp(-((q / half) ** 2)))[:, None]
    c *= dark(cap, 0.0028, 0.60, up)
    c *= (1 + 0.55 * up * np.exp(-(((cap - 0.006) / 0.0035) ** 2)))[:, None]
    scuff = step(-0.18, 0.30, noise(p, 20, 94) + 0.6 * noise(p, 60, 95)) * step(0.0, 0.8, normal[rows, 1])
    mix(c, [0.620, 0.480, 0.390], up * (cap > 0) * scuff * (0.55 + 0.9 * np.abs(noise(p, 55, 99))))
    mix(c, [0.480, 0.350, 0.270], up * (cap <= 0) * step(0.02, 0.4, noise(p, 24, 96) + 0.5 * noise(p, 70, 97)) * 0.45)
    # Lace stays: a stitched edge, eyelets and the darker tongue between them.
    ahead = np.interp(y, [0.117, 0.148, 0.215], [0.050, 0.020, 0.010])
    zone = up & (cap < -0.004) & (a > ahead) & (y > 0.100)
    gap = np.abs(w) - 0.022
    c *= (1 - 0.50 * zone * step(0.002, -0.002, gap))[:, None]
    c *= dark(gap, 0.0020, 0.55, zone)
    sewn(c, np.where(zone, np.abs(w) - 0.041, 1), y + a, (0.58, 0.38, 0.24))
    for h in (0.128, 0.148, 0.168, 0.188):
        r = np.hypot(np.abs(w) - 0.0315, y - h)
        mix(c, [0.62, 0.58, 0.54], zone * np.exp(-(((r - 0.0046) / 0.0016) ** 2)))
        mix(c, [0.05, 0.04, 0.035], zone * step(0.0034, 0.0022, r))
    # Heel counter and side panel.
    heel = up & (a < 0.0)
    sewn(c, np.where(heel, a + 0.036 - 0.35 * (y - 0.10), 1), y, (0.54, 0.35, 0.22))
    side = up & (a > -0.04) & (cap < -0.004) & (np.abs(w) > 0.030)
    sewn(c, np.where(side, y - 0.092 - 0.25 * np.clip(a, 0, 1), 1), a, (0.54, 0.35, 0.22))
    c *= dark(y - 0.049, 0.0034, 0.55, up)
    # Lugs are cut into the sole; its upper edge is rubbed pale.
    sole = k == "sole"
    turn = np.arctan2(w / 0.068, (a - 0.043) / 0.133)
    arc = np.where(np.abs(turn) < 0.9, w, a)
    lug = step(0.35, 0.60, np.sin(arc * 2 * np.pi / 0.036)) * step(0.030, 0.026, y)
    c[sole] = (np.array([0.250, 0.185, 0.150]) * (1 + 0.45 * noise(p, 26, 98) + 0.3 * noise(p, 80, 99))[:, None])[sole]
    c *= (1 - 0.78 * sole * lug)[:, None]
    # The arch behind the ball of the foot.
    c *= (1 - 0.55 * sole * step(0.021, 0.016, y) * step(0.030, 0.022, np.abs(a - 0.006)))[:, None]
    c *= (1 + 0.60 * sole * np.exp(-(((y - 0.0405) / 0.0030) ** 2)))[:, None]
    lace = k == "lace"
    c[lace] = (np.array([0.420, 0.330, 0.270]) * (1 + 0.5 * noise(p, 150, 90))[:, None])[lace]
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
    lift = tri + (tri < tri.max(1, keepdims=True) - 0.5)
    seam = np.isin(kind, ("lock", "sleeve", "glove", "finger")) & (np.ptp(tri, axis=1) > 0.5)
    local[seam, 0] = (lift[seam] * bary[seam]).sum(1)
    out = dress_paint(target, where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(h[hairy], local[hairy], kind[hairy], normal[hairy])
    p = where[kind == "plug"]
    c = np.tile([0.50, 0.05, 0.055], (len(p), 1)) * (0.9 + 1.0 * noise(p, 38, 111))[:, None]
    far = np.hypot(p[:, 0], p[:, 2])
    mix(c, [0.80, 0.70, 0.55], step(0.020, 0.015, far))
    mix(c, [0.16, 0.012, 0.016], step(0.009, 0.006, far))
    mix(c, [0.45, 0.24, 0.17], step(0.040, 0.046, far))
    out[kind == "plug"] = c
    rows = np.flatnonzero(kind == "neck")
    out[rows] = flesh(where[rows], 0.10) * (0.86 + 0.14 * step(1.10, 1.03, where[rows][:, 1]))[:, None]
    rows = np.flatnonzero(kind == "arm")
    elbow = np.linalg.norm(where[rows] - J["foreArmR"], axis=1)
    out[rows] = flesh(where[rows], 0.22 * np.exp(-((elbow / 0.045) ** 2)) * (normal[rows][:, 0] < 0.2) + 0.06)
    rows = np.flatnonzero(kind == "ear")
    q = h[rows]
    c = flesh(q, 0.22)
    cup = np.hypot((q[:, 0] + 0.002) / 0.015, (q[:, 1] - 0.147) / 0.029)
    mix(c, [0.52, 0.23, 0.15], step(1.10, 0.50, cup) * 0.70)
    mix(c, [0.50, 0.23, 0.15], np.exp(-(((cup - 1.22) / 0.14) ** 2)) * 0.55)
    mix(c, [0.74, 0.40, 0.27], np.exp(-(((cup - 0.62) / 0.12) ** 2)) * (q[:, 0] < 0.004) * 0.7)
    mix(c, [0.90, 0.56, 0.40], np.exp(-(((cup - 1.55) / 0.22) ** 2)) * 0.5)
    out[rows] = c
    rows = np.flatnonzero(kind == "face")
    fear = out.copy()
    out[rows], fear[rows] = face_paint(h[rows], False, 0), face_paint(h[rows], True, 0)
    light = 0.46 + 0.62 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    light = np.minimum(light, 1.05)
    soft = np.where(np.isin(kind, SKIN), 0.60, np.where(np.isin(kind, HAIR), 0.75, np.where(np.isin(kind, ("shirt", "cargo", "flap", "small")), 0.50, 0.80)))
    light = 1 - (1 - light) * soft
    light[kind == "plug"] = 1.0
    light[kind == "shirt"] = np.maximum(light[kind == "shirt"], 0.86)
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings and inner edges stay out of the far tiers, which would smear them over the outside.
    hidden = (kind == "sleeve") & ((local[:, 1] > 0.86) | (local[:, 1] < 0.10)) | np.isin(kind, ("web",)) & (where[:, 0] < 0.12)
    return used, where, normal, kind, tone(out), tone(fear), np.where(hidden, "none", kind)


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "arm", "glove", "pad", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


FAMILY = {"finger": "glove", "pad": "glove", "lock": "hair", "clip": "strap", "clasp": "shirt", "web": "strap", "pocket": "pack", "buckle": "belt", "pelvis": "leg", "sole": "upper", "lace": "none", "under": "none", "plug": "none", "ear": "none", "flap": "cargo", "small": "cargo"}
SHARED = ("sleeve", "arm", "glove", "pad", "finger", "leg", "cargo", "flap", "small", "sole", "upper", "strap", "clip", "web")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(b.n))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    names = FAMILY | ({"strap": "none", "clip": "none", "belt": "leg", "buckle": "leg", "collar": "shirt"} if b.lod == 2 else {})
    family = lambda a: np.array([names.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        his = his[:: max(1, len(his) // 150000)]
        turn = 0.03 if part in ("shirt", "leg") else 0.08
        _, i = cKDTree(np.c_[p[his], n[his] * turn]).query(np.c_[where[mine], normal[mine] * turn], k=(60 if part == "hair" else 8) if b.lod == 1 else 20)
        out[mine] = colour[his][i].mean(1)
        if part == "hair":
            # The locks as they are seen from outside: of the points in one direction the outermost show, gaps stay dark.
            mid = np.array([body.HAIR_U, 0.215, 0.0])
            a, d = to_head(where[mine]) - mid, to_head(p[his]) - mid
            far = np.linalg.norm(d, axis=1)
            _, i = cKDTree(d / far[:, None]).query(unit(a), k=24)
            _, wide = cKDTree(d / far[:, None]).query(unit(a), k=600)
            top = far[wide].max(1, keepdims=True)
            w = np.exp((far[i] - far[i].max(1, keepdims=True)) / 0.004)
            seen = (colour[his][i] * w[:, :, None]).sum(1) / w.sum(1, keepdims=True)
            sunk = np.clip((top[:, 0] - far[i].max(1)) / 0.030, 0, 1)
            out[mine] = np.clip(seen * (1.22 - 0.62 * sunk)[:, None], 0, 1)
    if b.lod == 2:
        # The harness is paint only here.
        strap = (kind == "shirt") & (np.abs(np.abs(where[:, 2]) - 0.104) < 0.021) & (where[:, 0] > 0.0)
        out[strap] = grade(RED * 0.9)
        out[(kind == "shirt") & (np.abs(where[:, 1] - 0.970) < 0.014) & (np.abs(where[:, 2]) < 0.075) & (where[:, 0] > 0.0)] = grade(BLACK)
    out[kind == "web"], out[kind == "under"] = grade(BLACK), grade(np.array([0.110, 0.074, 0.062]))
    if b.lod:
        # Clean reflective bands: averaging would wash them into the cloth.
        t = (where[:, 1] - 0.254) / 0.096
        leg = kind == "leg"
        out[leg & (np.abs(t - 0.5) < 0.52)] = grade(np.array([0.800, 0.570, 0.060]))
        out[leg & (np.abs(t - 0.5) < 0.17)] = grade(np.array([0.520, 0.470, 0.450]))
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind


# ---------------------------------------------------------------- maps
def turned(colour, where, kind, near):
    """The infected panel of the residents, in their scan space: skin rots, hair and cloth stay hers."""
    xyz = where / TALL
    head = np.isin(kind, ("face", "ear", *HAIR))
    neck = J["head"][1] / TALL
    h = to_head(where[head]) / TALL
    xyz[head] = np.column_stack([h[:, 0], h[:, 1] + neck, h[:, 2]])
    # The same landmarks as in infectedLandmarks.json: eyes in her own sockets, the snarl under her nose.
    config = {"face_band": (neck + 0.0198, neck + 0.0198 + 0.126), "snarl": 0.15}
    bare = np.isin(kind, SKIN)
    sick, eyes = infected(colour[None] * 255.0, xyz.T[:, None], config, 23, bare[None])
    sick, eyes = sick[0] / 255.0, eyes[0]
    # The game draws the lit slit itself: outside it the painted glow would show as a second eye.
    outer = eyes & (near | (np.abs(to_head(where)[:, 1] - EYE_V) > 0.011))
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    over = head & (kind != "face") & (kind != "ear")
    sick[over] = colour[over] * [0.88, 0.84, 0.79]
    return sick, eyes & (kind == "face")


def tiers(path, lod, used, where, kind, calm, fear):
    size = used.shape[0]
    bare = np.isin(kind, SKIN)
    # 122 is her own skin, 126 cloth and hair that keep their paint.
    label = np.where(bare, 122, 126)
    sick, eyes = turned(calm, where, kind, lod == 0)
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
        path = WEB / f"skin.paramedic.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        np.savez(CACHE / f"paramedic.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
