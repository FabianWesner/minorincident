"""Unwrap and paint the depot clerk of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.depot-clerk/paint.py

Everything is drawn from its place on the body; the strands of the hair and the weave of the cloth are cut from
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
QUALITY = {"mid": 40, "low": 78}
LUMA = np.array([0.3, 0.59, 0.11])
SKIN = ("face", "ear", "neck", "arm", "finger")
HAIR = ("hair", "knot", "lock", "under")
# Height the face window of the living-face shader is measured in (faceBands.json).
TALL = 1.48
FLESH = np.array([0.880, 0.595, 0.440])
CREAM = np.array([0.760, 0.655, 0.560])
STRIPE = np.array([0.600, 0.150, 0.125])
RED = np.array([0.575, 0.138, 0.108])
DENIM = np.array([0.172, 0.170, 0.194])
LEATHER = np.array([0.780, 0.700, 0.620])
TAN = (0.80, 0.52, 0.36)


GAIN = {"face": 2.2, "ear": 1.2, "neck": 0.6, "hair": 0.6, "knot": 0.7, "lock": 1.35, "under": 0.2, "hoop": 0.5, "pencil": 1.3, "shirt": 1.0, "collar": 1.2, "wound": 0.5, "strap": 1.1, "apron": 1.15, "lining": 0.3, "pouch": 1.6, "bow": 0.7,
        "sleeve": 1.15, "arm": 0.95, "finger": 1.3, "leg": 0.95, "pelvis": 0.4, "sock": 0.7, "sole": 1.0, "upper": 1.6, "tongue": 1.2, "lace": 0.6}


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
    mix(c, [0.88, 0.36, 0.27], front * 0.62 * np.exp(-(((a - 0.074) / 0.028) ** 2) - ((v - 0.098) / 0.020) ** 2))
    mix(c, [0.60, 0.33, 0.22], 0.75 * step(0.050, 0.026, v))
    mix(c, [0.88, 0.36, 0.27], front * 0.70 * np.exp(-((a / 0.018) ** 4) - ((v - 0.106) / 0.014) ** 4))
    mix(c, [1.0, 0.80, 0.66], front * 0.60 * np.exp(-(((w - 0.004) / 0.0055) ** 2) - ((v - 0.113) / 0.0045) ** 2))
    mix(c, [0.46, 0.19, 0.12], front * 0.60 * np.exp(-(((a - 0.0085) / 0.0040) ** 2) - ((v - 0.0965) / 0.0022) ** 2))
    # Shade under the fringe and beside the cheeks.
    mix(c, [0.56, 0.30, 0.19], 0.45 * step(0.190, 0.222, v) + 0.35 * step(0.100, 0.118, a) * step(0.0, 0.1, h[:, 0]))
    if lod == 0:
        rng = np.random.default_rng(5)
        spot = np.zeros(len(h))
        for _ in range(120):
            fw, fv = rng.normal(0, 0.050), rng.normal(0.106, 0.010)
            if 0.013 < abs(fw) < 0.100:
                r = rng.uniform(0.0010, 0.0019)
                spot = np.maximum(spot, step(r * 1.7, r * 0.6, np.hypot(w - fw, v - fv)) * rng.uniform(0.25, 0.60))
        mix(c, [0.66, 0.30, 0.19], spot * front)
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
        r = np.hypot(ix, iy * 0.92) / ((0.0140 if fear else 0.0200) * big)
        iris = white * step(1.04, 0.97, r)
        ray = np.arctan2(iy, ix)
        mix(c, [0.090, 0.045, 0.030], iris)
        inner = np.tile([0.420, 0.190, 0.070], (len(h), 1)) * (1 + 0.24 * np.sin(ray * 23) + 0.14 * np.sin(ray * 41 + 1))[:, None]
        k = iris * step(0.93, 0.80, r)
        c += (np.clip(inner, 0, 1) - c) * k[:, None]
        mix(c, [0.90, 0.62, 0.22], k * step(0.10, 0.75, -iy / (0.018 * big)) * step(0.35, 0.6, r) * (0.70 + 0.30 * np.sin(ray * 23)))
        mix(c, [0.10, 0.065, 0.06], k * 0.70 * step(0.05, 0.8, iy / (0.018 * big)))
        mix(c, [0.020, 0.015, 0.015], iris * step(0.52, 0.44, r))
        glint = np.hypot((ix - 0.0055) / 0.0042, (iy - 0.0080) / 0.0050) / big
        mix(c, [1, 1, 1], front * step(1.15, 0.85, glint))
        mix(c, [0.86, 0.80, 0.74], front * 0.7 * step(1.3, 0.7, np.hypot(ix + 0.0070, iy + 0.0080) / (0.0021 * big)))
        # The upper lid hangs over the top of the eye, lower towards the outer corner; wide open in fright.
        edge = edge_at(x, rw, rv) + 0.24 * rv * fear
        lid = front * step(1.10, 1.03, e) * step(-0.0006, 0.0006, y - edge)
        mix(c, np.array([0.760, 0.460, 0.325]), lid)
        mix(c, [0.52, 0.27, 0.18], lid * 0.6 * step(0.0060, 0.0, y - edge))
        if not fear:
            mix(c, [0.50, 0.46, 0.49], front * step(1.0, 0.95, e) * 0.55 * np.exp(-(((y - edge + 0.0030) / 0.0026) ** 2)))
            mix(c, [0.055, 0.028, 0.022], front * step(1.30, 1.16, np.abs(x) / rw) * line(y, edge, (0.0030 + 0.0010 * np.clip(x / rw, -1, 1)) * big))
        # A heavy upper lash line that runs out in a short wing, and the crease of the lid above it.
        mix(c, [0.060, 0.030, 0.025], front * stroke(x, y, [(-rw * 1.04, -0.003, 0.0011), (-rw * 0.70, rv * 0.70, 0.0027), (0, rv * 1.02, 0.0037), (rw * 0.74, rv * 0.80, 0.0042), (rw * 1.20, rv * 0.30, 0.0016)] if fear else [(rw * 0.55, edge_at(rw * 0.55, rw, rv), 0.0030), (rw * 0.95, edge_at(rw * 0.95, rw, rv) - 0.001, 0.0036), (rw * 1.34, rv * 0.52, 0.0010)]))
        if lod == 0:
            # Single lashes above and below, a second wing.
            for a_, long in ((-0.75, 0.10), (-0.35, 0.13), (0.05, 0.15), (0.45, 0.17), (0.72, 0.22)):
                x0, y0 = rw * a_, edge_at(rw * a_, rw, rv) + 0.003
                mix(c, [0.060, 0.030, 0.025], front * stroke(x, y, [(x0, y0, 0.0013), (x0 + rw * 0.13 * (a_ + 0.35), y0 + rv * long, 0.0009), (x0 + rw * 0.26 * (a_ + 0.35), y0 + rv * long * 1.9, 0.0004)]))
            for a_ in (-0.2, 0.1, 0.4, 0.66, 0.86):
                x0, y0 = rw * a_ * 1.02, -rv * 0.98 * np.sqrt(1 - a_**2 * 0.92) + x0 * 0.0
                mix(c, [0.10, 0.045, 0.035], front * 0.8 * stroke(x, y, [(x0, y0, 0.0009), (x0 + rw * 0.10 * a_, y0 - rv * 0.09, 0.0006), (x0 + rw * 0.22 * a_, y0 - rv * 0.16, 0.0003)]))
            mix(c, [0.060, 0.030, 0.025], front * stroke(x, y, [(rw * 0.98, -rv * 0.02, 0.0024), (rw * 1.18, rv * 0.10, 0.0013), (rw * 1.30, rv * 0.24, 0.0005)]))
        mix(c, [0.48, 0.23, 0.15], front * 0.6 * stroke(x, y, [(-rw * 0.86, rv * 0.92, 0.0008), (0, rv * 1.30, 0.0016), (rw * 0.90, rv * 1.06, 0.0009)]))
        up, tilt = (0.009, 0.012) if fear else (0.0, 0.0)
        # One brow a touch higher than the other.
        up += 0.003 * (side < 0)
        brow = stroke(x, y, [(-0.028, 0.0395 + up + tilt, 0.0036), (-0.012, 0.0440 + up + tilt * 0.5, 0.0056), (0.010, 0.0455 + up, 0.0048), (0.029, 0.0390 + up, 0.0018)])
        mix(c, [0.260, 0.110, 0.065], front * brow * (0.92 + 0.16 * np.sin(x * 2600 + y * 900)))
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


def strands(target):
    """Two combed patches of the picture, turned so the strands run along x."""
    out = []
    for (cx, cy), way, (long, wide) in (((490, 276), (-440, 285), (118, 74)), ((352, 292), (-1.0, -0.07), (104, 66))):
        a = np.array(way, float) / np.hypot(*way)
        b = np.array([-a[1], a[0]])
        m = np.array([[a[0], b[0], cx - a[0] * long / 2 - b[0] * wide / 2], [a[1], b[1], cy - a[1] * long / 2 - b[1] * wide / 2]])
        patch = cv2.warpAffine(target, m, (long, wide), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)
        grey = (patch @ LUMA).astype(np.float32)
        # The light of the picture goes, its strands and their colours stay.
        patch = patch / (cv2.GaussianBlur(grey, (0, 0), 7) / grey.mean())[:, :, None]
        # Its coarse dark gaps are softened: the hairs themselves are drawn by fine().
        patch = patch.mean((0, 1)) + (patch - patch.mean((0, 1))) * 0.62
        out.append(np.clip(patch, 0, 1))
    return out


def comb(patches, along, across, pick):
    """Strands by metres along and across them."""
    out = np.zeros((len(along), 3))
    for i, patch in enumerate(patches):
        rows = pick % 2 == i
        h, w = patch.shape[:2]
        out[rows] = tile(patch, (2, 2, w - 3, h - 3), along[rows] * 560, across[rows] * 820)
    return out


def fine(along, across, seed=0):
    """Single hairs around one: long streaks of three widths."""
    q = np.column_stack([across, along, 0 * across + seed * 0.37])
    return 1 + 0.26 * noise(q * [210, 9, 1], 1, 201) + 0.34 * noise(q * [420, 14, 1], 1, 202) + 0.24 * noise(q * [90, 6, 1], 1, 203)


def hair_paint(target, h, local, kind, normal):
    """Auburn hair: the picture's own strands along each roll, warm light on its back, shadow where it turns under."""
    c = np.zeros((len(h), 3))
    patches = strands(target)
    deep, gold = np.array([0.130, 0.040, 0.026]), np.array([0.780, 0.390, 0.200])
    rows = np.flatnonzero(kind == "lock")
    around, t = local[rows, 0] % 1, local[rows, 1]
    seed = np.floor(local[rows, 0]).astype(int)
    # The back takes the last third or quarter of the way round.
    cols = np.where((seed >= 20) & (seed < 40), 3, np.where(seed >= 60, 2, 4))
    around = around * cols / (cols - 1)
    behind = around > 1.0
    around = np.where(behind, (around - 1) * (cols - 1), around)
    q = comb(patches, t * 0.20 + seed * 0.037, around * 0.082 + 0.004 * np.sin(t * 5) + seed * 0.023, seed)
    q *= fine(t * 0.20, around * 0.082, seed)[:, None]
    rim = np.abs(around - 0.5) * 2
    glow = 0.60 * np.exp(-(((t - 0.36) / 0.17) ** 2)) + 0.25 * np.exp(-(((t - 0.78) / 0.12) ** 2))
    q *= (0.94 + 0.42 * np.exp(-((rim / 0.60) ** 2)) * (0.45 + glow))[:, None]
    mix(q, deep, 0.42 * step(0.60, 1.0, rim) * (seed < 60) + 0.30 * step(0.16, 0.0, t) + 0.12 * step(0.86, 1.0, t) + 0.25 * behind)
    mix(q, gold, 0.34 * glow * np.exp(-(((around - 0.42) / 0.20) ** 2)) * step(0.20, 0.45, q @ LUMA))
    c[rows] = q
    rows = np.flatnonzero(kind == "hair")
    turn, k = local[rows].T
    flow = turn + 0.30 * k
    q = comb(patches, k * 0.24, flow * 0.150, (turn > 0).astype(int))
    q *= fine(k * 0.24, flow * 0.150)[:, None]
    roll = np.sin(turn * 8 + 2.4 * k)
    q *= (0.86 + 0.20 * roll)[:, None]
    mix(q, deep, 0.55 * step(-0.35, -1.0, roll) + 0.65 * step(0.12, -0.02, k))
    c[rows] = q
    rows = np.flatnonzero(kind == "knot")
    turn, k = local[rows].T
    q = comb(patches, turn * 0.09, k * 0.12, 0 * turn.astype(int)) * fine(turn * 0.09, k * 0.12)[:, None] * 0.80
    c[rows] = q
    c[kind == "under"] = [0.120, 0.045, 0.030]
    hairy = np.isin(kind, ("hair", "knot", "lock"))
    # Browner than the sunset of the picture.
    c[hairy] *= np.array([0.98, 1.12, 1.00]) * 1.16
    # The picture's reddest strands are its sunset: pull every lock to one auburn.
    grey = c[hairy] @ LUMA
    c[hairy] += (grey[:, None] * [1.62, 0.80, 0.55] - c[hairy]) * 0.55
    grey = c[hairy] @ LUMA
    c[hairy] *= np.clip(1 + 0.8 * (grey / 0.23 - 1), 0.60, 1.5)[:, None] ** 0.4
    c[hairy] *= (0.86 + 0.26 * step(-0.5, 0.8, normal[hairy, 1]))[:, None]
    return c


def weave(target, box, a, b, much):
    """Cloth of the picture as a factor round one: thread and wear, without its light."""
    x0, y0, x1, y1 = box
    patch = (target[y0:y1, x0:x1] @ LUMA).astype(np.float32)
    patch = patch / cv2.GaussianBlur(patch, (0, 0), 6)
    grey = tile(np.repeat(patch[:, :, None], 3, 2), (0, 0, x1 - x0 - 1, y1 - y0 - 1), a, b)[:, 0]
    return np.clip(1 + much * (grey - 1), 0.4, 1.9)[:, None]


def linen(target, p, a, b, seed=0):
    c = np.tile(CREAM, (len(p), 1)) * (1 + 0.14 * noise(p, 7, 41 + seed) + 0.10 * noise(p, 30, 42 + seed))[:, None]
    c *= weave(target, (160, 758, 225, 786), a * 900, b * 900, 0.55)
    mix(c, [0.640, 0.480, 0.400], 0.14 * step(0.12, 0.5, noise(p, 9, 44 + seed) + 0.4 * noise(p, 40, 45 + seed)))
    return c


def stripes(c, p, x, pitch=0.0440, wide=0.0085):
    """Printed by hand: the edges wander and the colour is worn thin in places."""
    x = x + 0.0028 * noise(p, 14, 51) + 0.0016 * noise(p, 50, 52)
    away = np.abs((x + pitch / 2) % pitch - pitch / 2)
    worn = 0.94 - 0.55 * step(0.12, 0.48, noise(p, 24, 53) + 0.8 * noise(p, 90, 54))
    much = step(wide * 1.18, wide * 0.88, away) * worn
    mix(c, STRIPE * (1 + 0.25 * noise(p, 40, 55).mean()), much)


def denim(target, p, a):
    c = np.tile(DENIM, (len(p), 1)) * (1 + 0.24 * noise(p, 7, 43) + 0.14 * noise(p, 60, 44))[:, None]
    return c * weave(target, (322, 1200, 412, 1296), a * 900, p[:, 1] * 900, 1.5)


def apron_cloth(target, p, a, b):
    c = np.tile(RED, (len(p), 1)) * (1 + 0.16 * noise(p, 8, 61) + 0.12 * noise(p, 34, 62))[:, None]
    # Herringbone: the twill turns every finger's breadth.
    turn = np.abs((a / 0.030) % 2 - 1) * 0.030
    c *= (1 + 0.10 * np.sin((b + turn) * 2 * np.pi / 0.0072))[:, None]
    return c * weave(target, (440, 690, 540, 780), a * 900, b * 900, 1.7)


def dark(q, half, much, on=1.0):
    return (1 - much * on * np.exp(-((q / half) ** 2)))[:, None]


def dress_paint(target, where, normal, kind, local):
    out = np.zeros((len(where), 3))
    rows_of = lambda *parts: np.flatnonzero(np.isin(kind, parts))

    # ---- blouse
    rows = rows_of("shirt")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0])
    y, z = p[:, 1], p[:, 2]
    c = linen(target, p, turn * 0.15, y)
    stripes(c, p, turn * 0.140 + 0.020)
    rise = body.blouse_fold(turn, y)
    c *= (1 + 22 * np.minimum(rise, 0) + 9 * np.maximum(rise, 0))[:, None]
    crease = np.sin(turn * 8 + 24 * y + 3 * noise(p, 5, 46)) * step(0.90, 0.74, y)
    c *= (1 - 0.13 * step(0.2, 1, -crease) + 0.06 * step(0.2, 1, crease))[:, None]
    front = p[:, 0] > 0.02
    c *= dark(np.abs(z) - 0.0140, 0.0018, 0.32, front) * dark(z, 0.0010, 0.12, front)
    for h in (0.958,):
        r = np.hypot(z, y - h)
        mix(c, [0.40, 0.17, 0.12], front * step(0.0072, 0.0058, r))
        mix(c, [0.16, 0.05, 0.04], front * step(0.0020, 0.0012, np.hypot(np.abs(z) - 0.0021, y - h)))
    mix(c, FLESH * 0.80, front * step(0.0, 0.004, 0.72 * (y - 0.978) - np.abs(z)))
    # What the lifted apron may show of the waist below it; the seat under that is trousers.
    lap = (y > 0.600) & (y < 0.70) & (np.abs(turn) < body.apron_reach(y) - 0.10)
    c[lap] = apron_cloth(target, p, turn * 0.15, y)[lap] * 0.8
    c[(y < 0.615) & ~lap] = denim(target, p, turn * 0.09)[(y < 0.615) & ~lap]
    out[rows] = c
    # ---- collar
    rows = rows_of("collar")
    p = where[rows]
    s, v = local[rows].T
    c = linen(target, p, s * 0.42, v * 0.12, 3) * 1.05
    leaf = v > 0.68
    streak = np.where(leaf, (s * 0.42 + v * 0.05) % 0.060 - 0.030, 1)
    mix(c, STRIPE, 0.75 * step(0.0050, 0.0030, np.abs(streak + 0.006 * noise(p, 30, 56))) * step(0.97, 0.90, v))
    c *= (1 - 0.34 * step(0.55, 0.30, v))[:, None]
    seam = np.minimum((1 - v) * 0.17, np.minimum(s, 1 - s) * 0.42)
    sewn(c, np.where(leaf, seam - 0.0070, 1), s * 0.42 + v * 0.1, (0.62, 0.40, 0.28), half=0.0010, pitch=0.0080)
    c *= dark(seam, 0.0016, 0.30, leaf)
    out[rows] = c
    # ---- sleeve
    rows = rows_of("sleeve")
    p = where[rows]
    s, v = local[rows].T
    knots = np.array([q[:3] for q in body.SLEEVE])
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(knots, axis=0), axis=1))])
    n = len(knots) - 1
    along = np.interp(v * n, np.arange(n + 1), run)
    c = linen(target, p, s * 0.55, along, 5)
    fold = v * n < 6.0
    d = body.unit(knots[5] - knots[2])
    along = (p - knots[2]) @ d
    stripes(c, p, np.where(fold | (v * n > 9.4), along + 0.012 + 0.010 * np.sin(s * 2 * np.pi + 1.0), 0.02))
    drape = np.sin(s * 2 * np.pi * 3 + v * 9 + 2.5 * noise(p, 8, 47)) * step(1.5, 3.0, v * n) * fold
    c *= (1 - 0.17 * step(0.1, 1, -drape) + 0.06 * step(0.1, 1, drape))[:, None]
    cuff = ~fold & (v * n < 9.0)
    c[cuff] *= 1.06
    c *= dark(v * n - 5.95, 0.20, 0.30) * dark(v * n - 8.55, 0.30, 0.22)
    c *= (1 + 0.07 * np.sin(s * 2 * np.pi * 4 + 5 * noise(p, 9, 48)) * cuff)[:, None]
    sewn(c, np.where(cuff, (v * n - 6.45) * 0.022, 1), s * 0.55, (0.60, 0.40, 0.28), half=0.0010, pitch=0.0090)
    sewn(c, np.where(cuff, (v * n - 7.75) * 0.040, 1), s * 0.55, (0.60, 0.40, 0.28), half=0.0010, pitch=0.0090)
    mix(c, STRIPE, 0.45 * cuff * step(0.22, 0.42, noise(p, 22, 57)) * step(7.2, 7.9, v * n))
    c *= (1 - 0.55 * step(8.9, 9.6, v * n))[:, None]
    out[rows] = c

    # ---- apron
    rows = rows_of("apron", "strap", "bow", "lining")
    p, k = where[rows], kind[rows]
    a, y = local[rows].T
    bib = k == "apron"
    c = apron_cloth(target, p, np.where(bib, a * 0.15, p[:, 2]), np.where(bib, y, p[:, 1] + p[:, 0]))
    rise = np.where(bib, body.apron_fold(a, y), 0)
    c *= (1 + 24 * np.minimum(rise, 0) + 18 * np.maximum(rise, 0))[:, None]
    # The hem is rolled: a lit edge over its own shadow.
    c *= (1 + bib * (0.16 * np.exp(-(((y - body.HEM - 0.006) / 0.005) ** 2)) - 0.26 * np.exp(-(((y - body.HEM - 0.0185) / 0.004) ** 2))))[:, None]
    # Pulled creases fan out from the waist.
    pull = np.sin(34 * y - 2.6 * a + 1.1 * np.sin(a * 3) + 2.5 * noise(p, 5, 63)) * step(0.52, 0.62, y) * step(0.84, 0.74, y) * bib
    c *= (1 + 0.13 * step(0.3, 1, pull) - 0.18 * step(0.2, 1, -pull))[:, None]
    # The cloth drags from her left waist across to the right hip: a lit ridge over each shadow.
    ax = np.where(bib, a * 0.150, 9.0)
    for path in ([(-0.125, 0.745, 0.0010), (-0.040, 0.712, 0.0060), (0.080, 0.690, 0.0012)], [(-0.135, 0.690, 0.0014), (-0.030, 0.655, 0.0075), (0.105, 0.592, 0.0015)], [(0.135, 0.735, 0.0010), (0.060, 0.700, 0.0055), (-0.015, 0.652, 0.0010)],
                 [(-0.180, 0.640, 0.0012), (-0.085, 0.612, 0.0065), (0.030, 0.545, 0.0012)], [(0.190, 0.640, 0.0012), (0.110, 0.622, 0.0060), (0.030, 0.612, 0.0010)], [(-0.200, 0.560, 0.0010), (-0.120, 0.530, 0.0060), (-0.060, 0.470, 0.0010)], [(0.060, 0.870, 0.0008), (0.020, 0.800, 0.0035), (0.030, 0.752, 0.0008)]):
        q = np.array(path)
        c *= (1 - 0.34 * stroke(ax, y, q))[:, None]
        c *= (1 + 0.24 * stroke(ax, y - 0.0085, q))[:, None]
    side = np.where(bib, (body.apron_reach(y) - np.abs(a)) * 0.15, 1)
    hem, top = np.where(bib, y - body.HEM, 1), np.where(bib, 0.953 - y, 1)
    edge = np.minimum(np.minimum(side, hem), top)
    sewn(c, edge - 0.0110, np.where(side < np.minimum(hem, top), y, a * 0.17), TAN, half=0.0012, pitch=0.0100)
    mix(c, [0.700, 0.260, 0.190], bib * 0.40 * np.exp(-((edge / 0.0030) ** 2)) * step(-0.2, 0.3, noise(p, 60, 64)))
    mix(c, [0.330, 0.110, 0.085], bib * 0.35 * step(0.06, 0.0, hem) * step(0.0, 0.5, noise(p, 22, 65) + 0.5 * noise(p, 70, 66)))
    # The pale print: a cloud of three round leaves on a foot.
    lx, ly = (a - 0.44) * 0.158, y - 0.560
    leaf = np.minimum.reduce([np.hypot(lx, ly - 0.0170) - 0.0170, np.hypot(np.abs(lx) - 0.0200, ly + 0.0060) - 0.0135, np.hypot(lx, ly + 0.0020) - 0.0140, np.maximum(np.abs(lx) - 0.0300, np.abs(ly + 0.0130) - 0.0070)])
    mix(c, [0.800, 0.745, 0.700], bib * step(0.0012, -0.0008, leaf + 0.0012 * noise(p, 90, 67)) * (0.92 - 0.45 * step(0.25, 0.5, noise(p, 60, 68))))
    strap = k == "strap"
    u, v = a, y
    sewn(c, np.where(strap, np.abs(u - 0.5) * 0.041 - 0.0150, 1), v * 0.40, TAN, half=0.0010, pitch=0.0090)
    # The box with a cross that holds the strap.
    sx, sy = (u - 0.5) * 0.041, v * 0.40 - 0.020
    box = np.maximum(np.abs(sx) - 0.0140, np.abs(sy) - 0.0150)
    for q in (box, np.where(box < 0, (sx - sy * 0.93) * 0.7, 1), np.where(box < 0, (sx + sy * 0.93) * 0.7, 1)):
        sewn(c, np.where(strap & (sy < 0.017), q, 1), sx + sy, TAN, half=0.0010, pitch=0.0070, groove=0.2)
    c *= np.where(k == "lining", 0.42, 1)[:, None]
    c *= (1 - 0.35 * (k == "bow") * step(0.32, 0.5, np.abs(u - 0.5)))[:, None]
    out[rows] = c
    # ---- pen pocket
    rows = rows_of("pouch")
    p = where[rows]
    x, y = local[rows].T
    c = linen(target, p, x * 0.034, y * 0.074, 7) * 1.24
    edge = np.minimum((1 - np.abs(x)) * 0.034, (1 - np.abs(y)) * 0.074)
    sewn(c, edge - 0.0065, x * 0.034 + y * 0.074, (0.50, 0.32, 0.22), half=0.0010, pitch=0.0080)
    c *= dark(edge, 0.0018, 0.32) * dark(y - 0.60, 0.022, 0.30)
    pen = np.abs(x + 0.05 * y) * 0.034
    mix(c, STRIPE * 0.85, step(0.0052, 0.0040, pen) * (y > -0.45) * (y < 0.40))
    mix(c, [0.250, 0.180, 0.150], step(0.0040, 0.0030, pen) * (y >= 0.40) * (y < 0.60))
    out[rows] = c

    # ---- jeans
    rows = rows_of("leg", "pelvis")
    p = where[rows]
    leg = kind[rows] == "leg"
    row = np.array(body.LEG[:11])[::-1]
    cx, cz = np.interp(p[:, 1], row[:, 0], row[:, 1]), np.interp(p[:, 1], row[:, 0], row[:, 2])
    turn = np.where(leg, np.arctan2(p[:, 2] - cz, p[:, 0] - cx), np.arctan2(p[:, 2], p[:, 0]))
    y = p[:, 1]
    c = denim(target, p, turn * 0.09)
    n = len(body.LEG) - 1
    v = np.where(leg, local[rows, 1] * n, 0)
    cuff = leg & (v > body.CUFF - 0.5)
    swing = np.sin(turn + y * 105 + 2.2 * np.sin(turn * 2 + 0.8) + 3 * noise(p, 6, 58))
    much = (1.0 * np.exp(-(((y - 0.330) / 0.050) ** 2)) + 0.35 * np.exp(-(((y - 0.440) / 0.05) ** 2)) + 0.06) * ~cuff
    c *= (1 + leg * much * (0.28 * step(0.1, 1, swing) - 0.28 * step(0.1, 1, -swing)))[:, None]
    mix(c, [0.330, 0.330, 0.385], leg * 0.30 * np.exp(-((turn / 0.6) ** 2) - ((y - 0.37) / 0.07) ** 2) * step(-0.3, 0.3, noise(p, 40, 59)))
    seam = np.where(leg, (turn - np.radians(84)) * 0.09 + 0.0025 * np.sin(y * 40), 1)
    sewn(c, seam, y, (0.52, 0.36, 0.26), half=0.0012, groove=0.5)
    c[cuff] = c[cuff] * 1.22 + [0.018, 0.018, 0.022]
    c *= dark(v - (body.CUFF - 0.55), 0.35, 0.62, leg)
    sewn(c, np.where(cuff, (v - body.CUFF - 1.55) * 0.030, 1), turn * 0.10, (0.46, 0.34, 0.28), half=0.0010, pitch=0.0090)
    c *= np.where(v > body.CUFF + 3.4, 0.35, 1)[:, None]
    out[rows] = c
    rows = rows_of("sock")
    p = where[rows]
    c = np.tile([0.330, 0.085, 0.070], (len(rows), 1)) * (1 + 0.22 * np.sin(local[rows, 0] * 26) + 0.2 * noise(p, 40, 69))[:, None]
    c *= (0.55 + 0.45 * step(0.225, 0.180, p[:, 1]))[:, None]
    out[rows] = c
    small_things(out, where, kind, local)
    shoe_paint(target, out, where, normal, kind)
    return out


def small_things(out, where, kind, local):
    rows = np.flatnonzero(kind == "pencil")
    s, t = local[rows].T
    p = where[rows]
    side = np.floor(s * 6 + 1e-6)
    c = np.tile([0.840, 0.520, 0.080], (len(rows), 1)) * (0.84 + 0.12 * (side % 3))[:, None] * (1 + 0.15 * noise(p, 60, 70))[:, None]
    wood = t < 0.10
    c[wood] = [0.70, 0.46, 0.28]
    metal = (t > 0.70) & (t < 0.83)
    c[metal] = (np.array([0.640, 0.590, 0.540]) * (1 + 0.38 * np.sin((t - 0.70) * 2 * np.pi / 0.034))[:, None])[metal]
    c[t >= 0.83] = [0.800, 0.280, 0.310]
    c[t > 0.985] = [0.880, 0.400, 0.420]
    out[rows] = c
    rows = np.flatnonzero(kind == "hoop")
    out[rows] = np.array([0.820, 0.520, 0.200]) * (1 + 0.5 * noise(where[rows], 90, 71))[:, None]
    # Raw flesh round a bone.
    rows = np.flatnonzero(kind == "wound")
    p = where[rows]
    r = np.hypot(*local[rows].T)
    c = np.tile([0.50, 0.040, 0.045], (len(p), 1)) * (0.9 + 1.0 * noise(p, 38, 111) + 0.5 * noise(p, 110, 112))[:, None]
    mix(c, [0.80, 0.70, 0.55], step(0.34, 0.27, r))
    mix(c, [0.30, 0.030, 0.030], step(0.15, 0.10, r))
    mix(c, [0.24, 0.012, 0.016], step(0.86, 0.98, r) * 0.8)
    out[rows] = c


def shoe_paint(target, out, where, normal, kind):
    rows = np.flatnonzero(np.isin(kind, ("upper", "sole", "lace", "tongue")))
    p, k = where[rows], kind[rows]
    c0, s0 = np.cos(body.YAW), np.sin(body.YAW)
    x, z = p[:, 0] - J["footR"][0], p[:, 2] - J["footR"][2]
    a, w, y = x * c0 + z * s0, -x * s0 + z * c0, p[:, 1]
    c = np.tile(LEATHER, (len(rows), 1)) * (1 + 0.12 * noise(p, 15, 91) + 0.08 * noise(p, 44, 92) + 0.05 * noise(p, 120, 93))[:, None]
    up = k == "upper"
    # Three stripes lean back on each side.
    lean = a + 0.55 * (y - 0.09)
    side = up & (np.abs(w) > 0.022) & (y < 0.142) & (y > 0.040)
    for at, tint in ((-0.012, (0.300, 0.090, 0.075)), (0.018, (0.300, 0.090, 0.075)), (0.048, (0.130, 0.125, 0.150))):
        q = np.abs(lean - at)
        c *= dark(q - 0.0108, 0.0016, 0.45, side)
        mix(c, np.array(tint), side * step(0.0104, 0.0092, q) * (0.97 - 0.22 * step(0.2, 0.5, noise(p, 60, 94))))
    # Heel counter and collar in dark leather.
    heel = up & (lean < -0.050) & (y > 0.082)
    mix(c, [0.165, 0.150, 0.165], heel * 0.95)
    sewn(c, np.where(up, lean + 0.044, 1), y, (0.55, 0.42, 0.34), half=0.0010, pitch=0.0080)
    # The toe: a curved seam, punched holes on its top.
    cap = a - 0.090 - 3.6 * w**2 + 0.35 * np.clip(0.09 - y, 0, 1)
    c *= dark(cap, 0.0024, 0.50, up & (y < 0.115))
    sewn(c, np.where(up & (y < 0.115), cap + 0.006, 1), w + y, (0.56, 0.45, 0.36), half=0.0009, pitch=0.0070, groove=0.15)
    ga, gw = (a - 0.100) % 0.0120 - 0.006, (w + 0.006) % 0.0120 - 0.006
    mix(c, [0.330, 0.250, 0.210], up * (np.abs(w) < 0.020) * (a > 0.110) * (a < 0.142) * step(0.0032, 0.0020, np.hypot(ga, gw)) * step(0.2, 0.5, normal[rows, 1]))
    # The eyelet stays either side of the tongue.
    stay = up & (y > 0.094) & (a > 0.030) & (cap < 0)
    c *= dark(np.abs(w) - 0.0400, 0.0018, 0.45, stay)
    c *= (1 - 0.35 * stay * step(0.017, 0.013, np.abs(w)))[:, None]
    for h in (0.103, 0.121, 0.139):
        mix(c, [0.22, 0.17, 0.15], stay * step(0.0034, 0.0022, np.hypot(np.abs(w) - 0.030, (y - h))))
    c *= dark(y - 0.043, 0.0040, 0.50, up)
    dirt = step(0.02, 0.48, noise(p, 18, 95) + 0.6 * noise(p, 60, 96))
    mix(c, [0.440, 0.310, 0.220], up * dirt * (0.30 + 0.45 * step(0.075, 0.045, y)))
    c[up & (y > 0.156)] *= 0.90
    sole = k == "sole"
    q = np.tile([0.700, 0.590, 0.490], (len(rows), 1)) * (1 + 0.16 * noise(p, 20, 97))[:, None]
    mix(q, [0.330, 0.200, 0.130], step(-0.10, 0.40, noise(p, 24, 98) + 0.7 * noise(p, 80, 99) + 0.35 * step(0.020, 0.004, y)) * 0.50)
    q *= dark(y - 0.0290, 0.0016, 0.45) * dark(y - 0.0375, 0.0016, 0.25)
    q[(y < 0.004)] *= 0.45
    c[sole] = q[sole]
    lace = k == "lace"
    c[lace] = (np.array([0.840, 0.775, 0.700]) * (1 + 0.22 * noise(p, 150, 90) + 0.10 * np.sin((a + w) * 2 * np.pi / 0.006))[:, None])[lace]
    tongue = k == "tongue"
    c[tongue] *= 0.93
    mix(c, [0.420, 0.120, 0.095], tongue * (np.abs(w) < 0.0165) * (y > 0.166) * (y < 0.184) * 0.8)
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
    wrap = np.where(np.isin(kind, ("hair", "knot")), 2 * np.pi, 1.0)[:, None]
    lift = tri + wrap * (tri < tri.max(1, keepdims=True) - wrap / 2)
    seam = np.isin(kind, ("lock", "hair", "knot", "sleeve", "arm", "finger", "pencil", "leg")) & (np.ptp(tri, axis=1) > wrap[:, 0] / 2)
    local[seam, 0] = (lift[seam] * bary[seam]).sum(1)
    out = dress_paint(target, where, normal, kind, local)
    h = to_head(where)
    hairy = np.isin(kind, HAIR)
    out[hairy] = hair_paint(target, h[hairy], local[hairy], kind[hairy], normal[hairy])
    rows = np.flatnonzero(kind == "neck")
    out[rows] = flesh(where[rows], 0.10 + 0.35 * step(1.050, 0.990, where[rows][:, 1])) * (1 - 0.42 * step(1.055, 0.985, where[rows][:, 1]) - 0.26 * step(1.055, 1.110, where[rows][:, 1]))[:, None]
    rows = np.flatnonzero(np.isin(kind, ("arm", "finger")))
    p, n = where[rows], normal[rows]
    elbow, wrist, d, thumb, back = body.hand_frame(1)
    q = (p - wrist) / body.HAND
    along, a, o = q @ d, q @ thumb, n @ back
    c = flesh(p, 0.05 + 0.20 * step(-0.2, -0.8, o) * step(0.0, 0.03, along))
    u, v = local[rows].T
    finger = kind[rows] == "finger"
    hinge = np.where(u >= 7.9, 0.55, 0.50)
    for e in (hinge, np.where(u >= 7.9, 2, 0.76)):
        mix(c, [0.680, 0.340, 0.230], finger * 0.42 * np.exp(-(((v - e) / 0.030) ** 2)))
    mix(c, [0.900, 0.440, 0.340], finger * 0.40 * step(0.55, 1.0, v))
    # Nails on the backs of the tips.
    face = np.where(u >= 7.9, n @ unit(thumb * 0.75 + back * 0.65), n @ unit(back + d * 0.35))
    nail = np.maximum(np.abs(v - 0.90) / 0.105, (1 - face) / 0.30)
    mix(c, [0.640, 0.320, 0.230], finger * 0.80 * np.exp(-(((nail - 1.0) / 0.16) ** 2)) * (face > 0.3))
    mix(c, [0.970, 0.740, 0.640], finger * step(0.98, 0.84, nail))
    # Lines of the palm, knuckles on its back.
    palm = ~finger & (o < -0.3)
    for pts in ([(0.010, 0.030, 0.0012), (0.034, 0.012, 0.0016), (0.060, 0.010, 0.0010)], [(0.048, -0.034, 0.0010), (0.052, 0.000, 0.0015), (0.064, 0.026, 0.0009)]):
        mix(c, [0.660, 0.310, 0.215], palm * 0.65 * stroke(along, a, pts))
    for e in (0.0330, 0.0115, -0.0110, -0.0315):
        mix(c, [0.880, 0.440, 0.330], ~finger * (o > 0.3) * 0.40 * np.exp(-(((a - e) / 0.006) ** 2) - ((along - 0.064) / 0.008) ** 2))
    out[rows] = c
    # What the turned hands keep: black nails, sunk knuckles and lines.
    claw = np.zeros((len(kind), 2))
    crease = np.maximum(finger * np.exp(-((np.minimum(np.abs(v - hinge), np.abs(v - np.where(u >= 7.9, 2, 0.76))) / 0.045) ** 2)), 0)
    for e in (0.0220, 0.0, -0.0215):
        crease = np.maximum(crease, ~finger * (o > 0.2) * np.exp(-(((a - e) / 0.0045) ** 2)) * step(0.015, 0.05, along))
    claw[rows] = np.column_stack([finger * step(1.12, 0.92, nail), crease * 0.8])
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
    soft = np.where(np.isin(kind, SKIN), 0.60, np.where(np.isin(kind, HAIR), 0.50, np.where(kind == "shirt", 0.55, 0.80)))
    light = 1 - (1 - light) * soft
    light[kind == "wound"] = 1.0
    tone = lambda c: grade(np.clip(c * light[:, None] ** np.array([0.85, 1.05, 1.15]), 0, 1))
    # Linings and inner edges stay out of the far tiers, which would smear them over the outside.
    hidden = (kind == "sleeve") & ((local[:, 1] > 0.82) | (local[:, 1] < 0.05)) | (kind == "leg") & (local[:, 1] > 0.86)
    return used, where, normal, kind, tone(out), tone(fear), np.where(hidden, "none", kind), claw


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "arm", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.12])


FAMILY = {"knot": "hair", "finger": "arm", "lock": "hair", "strap": "shirt", "pouch": "apron", "bow": "none", "pelvis": "leg", "sock": "none", "sole": "upper", "lace": "none", "tongue": "upper", "under": "none", "wound": "none", "ear": "none", "hoop": "none"}
SHARED = ("sleeve", "arm", "finger", "leg", "sole", "upper", "tongue")


def far_tier(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(b.n))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, _, colour, _, k, _ = near
    twin = np.isin(k, SHARED)
    p, n, k, colour = np.vstack([p, p[twin] * [1, 1, -1]]), np.vstack([n, n[twin] * [1, 1, -1]]), np.concatenate([k, k[twin]]), np.vstack([colour, colour[twin]])
    names = FAMILY | ({"collar": "shirt"} if b.lod == 2 else {})
    family = lambda a: np.array([names.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero(fn == part)
        his = his[:: max(1, len(his) // 150000)]
        turn = 0.03 if part in ("shirt", "leg", "apron") else 0.08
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
            out[mine] = np.clip(seen * (1.22 - (0.62 if b.lod == 1 else 0.25) * sunk)[:, None], 0, 1)
    # The straps are paint out here, and the waist behind the lifted front is apron.
    if b.lod == 1:
        rows = np.flatnonzero(np.isin(kind, ("shirt", "sleeve")) & (where[:, 1] > 0.90))
        q = out[rows]
        mix(q, grade(RED), step(0.022, 0.017, np.abs(np.abs(where[rows, 2]) - 0.080)))
        out[rows] = q
    out[np.isin(kind, ("shirt", "pelvis")) & (where[:, 1] < 0.74) & (where[:, 1] > 0.52) & (where[:, 0] > 0)] = grade(RED * 0.85)
    out[kind == "under"] = grade(np.array([0.240, 0.095, 0.060]))
    rows = kind == "face"
    h = to_head(where[rows])
    fear = out.copy()
    out[rows], fear[rows] = grade(face_paint(h, False, b.lod)), grade(face_paint(h, True, b.lod))
    return used, where, normal, kind, out, fear, kind, np.zeros((len(kind), 2))


# ---------------------------------------------------------------- maps
def turned(colour, where, kind, near, claw):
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
    rot(sick, where, kind, xyz, config, claw)
    outer = eyes & (near | (np.abs(to_head(where)[:, 1] - EYE_V) > 0.011))
    sick[outer & (kind == "face")] = np.array([29, 12, 23]) / 255.0
    eyes &= ~outer
    over = head & (kind != "face") & (kind != "ear")
    sick[over] = colour[over] * [0.88, 0.84, 0.79]
    sick[kind == "wound"] = colour[kind == "wound"]
    # Old blood and dirt on her clothes: the bib below the mouth, cuffs, hem and shoes.
    gear = ~bare & ~np.isin(kind, HAIR) & (kind != "wound")
    rough = noise(where, 11, 126) + 0.55 * noise(where, 31, 127) + 0.30 * noise(where, 88, 128)
    bib = step(0.10, 0.02, np.abs(where[:, 2])) * step(0.0, 0.05, where[:, 0]) * step(0.72, 0.95, where[:, 1])
    mix(sick, [0.190, 0.200, 0.130], gear * 0.60 * step(0.18, 0.46, rough))
    mix(sick, [0.260, 0.020, 0.024], gear * 0.85 * step(0.12, 0.30, 0.34 * bib + 0.16 * (kind == "sleeve") - 0.10 + noise(where, 15, 129) + 0.5 * noise(where, 47, 130)))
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
            mix(q, [0.62, 0.40, 0.33], on * 0.75 * stroke(p[:, 2] + fray, p[:, 1] + fray, wide))
            mix(q, [0.085, 0.030, 0.034], on * stroke(p[:, 2] + fray, p[:, 1], path))
            sick[rows] = q
    return sick, eyes & (kind == "face")


# Place, reach of the slit (up, across) and half width, by garment.
TORN = {
    "apron": [((1, 0.500, -0.085), (0.034, 0.020), 0.0075), ((1, 0.660, 0.060), (-0.012, 0.030), 0.0060), ((1, 0.462, 0.120), (0.030, -0.010), 0.0080), ((-1, 0.520, 0.110), (0.030, 0.014), 0.0070)],
    "shirt": [((-1, 0.850, 0.050), (0.030, 0.022), 0.0075), ((-1, 0.760, -0.060), (-0.020, 0.026), 0.0065)],
    "sleeve": [((1, 0.890, 0.225), (0.020, 0.022), 0.0065), ((-1, 0.900, 0.200), (-0.018, 0.024), 0.0065)],
    "leg": [((1, 0.360, 0.150), (0.006, 0.030), 0.0085), ((1, 0.300, 0.165), (-0.008, 0.022), 0.0060)],
}


def rot(sick, where, kind, xyz, config, claw):
    """Her own turned face over the shared one: no edge round its window, a mask of blood from chin to eyes, a deep furrow."""
    rows = np.flatnonzero(kind == "face")
    x, y, z = xyz[rows].T
    chin, brow = config["face_band"]
    q, u, k = sick[rows], np.abs(z) / 0.075, (y - chin) / (brow - chin)
    h = to_head(where[rows])
    v, w = h[:, 1], h[:, 2]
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
        path = WEB / f"skin.depot-clerk.lod{lod}.webp"
        tiers(path, lod, used, where, kind, calm, fear, claw)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left; the calm face takes the left half.
        up = uv * [0.5, -1] + [0, 1]
        # The shin carries the apron's hem, but a cut shin leaves the cloth with the thigh.
        owner = [body.NAMES.index(max(row, key=lambda q: q[1] * (part not in ("apron", "lining") or not q[0].startswith("shin")))[0]) for row, part in zip(b.w, b.part)]
        np.savez(CACHE / f"depot-clerk.lod{lod}.npz", owner=owner, v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, n=b.n)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
