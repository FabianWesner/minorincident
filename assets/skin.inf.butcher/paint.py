"""Surface of the infected butcher: the body of sculpt.py and an atlas in the colours of his target picture.

Cloth, leather, hair and skin are painted all round in each piece's own coordinates. The face, the plate and the
peak of the cap and the whole apron come out of the picture itself (paint/target.webp), and so does the blood
elsewhere. LOD1 and LOD2 take over LOD0's finished surface. Called by tools/blender/figures/surface_transfer.py
per LOD, LOD0 first. The paint tools are those of the infected nurse.
"""

from pathlib import Path
import importlib.util
import json
import sys

import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sculpt as body

# The nurse's paint.py asks for its own sculpt.py by the same name.
_spec = importlib.util.spec_from_file_location("nurse_paint", HERE.parent / "skin.inf.nurse/paint.py")
kit = importlib.util.module_from_spec(_spec)
sys.modules["sculpt"] = body.lofts
_spec.loader.exec_module(kit)
sys.modules["sculpt"] = body
smooth, mix, line, noise, rough, stamp, sample, crease = body.smooth, kit.mix, kit.line, kit.noise, kit.rough, kit.stamp, kit.sample, kit.crease

CACHE = HERE.parents[1] / ".cache/assets/figures"
SIZE = [2048, 512, 256]
EYE, MOUTH = body.EYE, body.MOUTH
# Blood in the picture, by corners.
kit.STAMPS = {"splash": (462, 652, 582, 832), "run": (598, 722, 692, 908), "low": (462, 845, 556, 1034), "drip": (620, 578, 668, 692), "fore": (176, 652, 248, 728), "arm": (868, 492, 962, 548)}
GROUPS = [("shirt", "lapel", "collar"), ("apron",), ("sleeve", "cuff", "tear"), ("leg",), ("hand", "finger", "fore"), ("boot", "sole"), ("dome", "button"), ("bill",), ("scalp", "lock"), ("neck",)]
# Face: distance from the middle, height; the same spot in the picture.
FACE = [
    ((0, 0.275), (586, 318)), ((0, 0.250), (592, 333)), ((0, 0.222), (601, 350)), ((0, 0.200), (606, 368)), ((0, 0.182), (606, 384)), ((0, 0.164), (600, 401)), ((0, 0.147), (601, 419)),
    ((0, 0.100), (594, 456)), ((0, 0.055), (590, 493)), ((0, 0.030), (588, 516)), ((0, 0.003), (586, 538)), ((0.050, 0.222), (537, 356)), ((0.073, 0.226), (511, 354)), ((0.027, 0.218), (565, 355)),
    ((0.050, 0.234), (537, 345)), ((0.050, 0.209), (538, 368)), ((0.050, 0.252), (532, 333)), ((0.085, 0.255), (497, 326)), ((0.020, 0.244), (572, 341)), ((0.024, 0.176), (573, 388)), ((0.040, 0.176), (556, 392)),
    ((0.0535, 0.106), (540, 460)), ((0.0465, 0.134), (556, 438)), ((0.051, 0.066), (542, 482)), ((0.086, 0.172), (506, 401)), ((0.082, 0.120), (508, 440)), ((0.078, 0.065), (511, 482)), ((0.055, 0.020), (546, 522)),
    ((0.105, 0.225), (485, 352)), ((0.112, 0.170), (479, 396)), ((0.106, 0.110), (482, 440)),
]
# Cap plate: across (1 on his right), up.
PLATE = [((1, 1), (459, 168)), ((0, 1), (585, 153)), ((-0.86, 1), (644, 138)), ((1, 0), (469, 275)), ((0, 0), (584, 262)), ((-0.86, 0), (660, 240)), ((1, 0.5), (453, 220)), ((-0.86, 0.5), (656, 186)), ((0, 0.5), (585, 208)), ((0.5, 0.5), (518, 217)), ((-0.5, 0.5), (629, 197))]
# Peak: across, out from the cap.
PEAK = [((1, 0), (482, 294)), ((0.5, 0), (522, 282)), ((0, 0), (590, 268)), ((-0.5, 0), (638, 260)), ((-1, 0), (668, 262)), ((1, 1), (494, 318)), ((0.5, 1), (548, 338)), ((0, 1), (618, 324)), ((-0.5, 1), (674, 314)), ((-1, 1), (699, 306))]
# Apron: across (1 on his right), up from the hem to the bib.
APRON = [
    ((1, 1), (474, 607)), ((0.5, 1), (530, 606)), ((0, 1), (592, 595)), ((-0.5, 1), (650, 577)), ((-1, 1), (692, 558)), ((1, 0.8), (447, 648)), ((0, 0.8), (590, 668)), ((-1, 0.8), (695, 628)),
    ((1, 0.6), (374, 741)), ((0.5, 0.6), (474, 765)), ((0, 0.6), (588, 765)), ((-0.5, 0.6), (655, 745)), ((-1, 0.6), (698, 706)), ((1, 0.5), (386, 790)), ((0, 0.5), (582, 815)), ((-1, 0.5), (700, 760)),
    ((1, 0.25), (410, 900)), ((0, 0.25), (572, 920)), ((-1, 0.25), (701, 870)), ((1, 0), (426, 1031)), ((0.5, 0), (492, 1033)), ((0, 0), (570, 1016)), ((-0.2, 0), (597, 1005)), ((-0.32, 0), (612, 971)), ((-1, 0), (700, 963)),
]


def warp(pairs, at):
    a, b = (np.array(v, float) for v in zip(*pairs))
    return RBFInterpolator(a, b, kernel="thin_plate_spline", smoothing=1e-7)(at)


def tone(c, gain=1.0):
    """The picture is an evening: lift it to the colours it stands for."""
    return np.clip(c, 0, 1) ** 0.80 * 1.06 * gain


def picture(target, pairs, at, gain=1.0):
    q = warp(pairs, at)
    return tone(sample(target, q[:, 0] - 0.5, q[:, 1] - 0.5), gain)


def thread(c, d, along, step=0.013, dark=(0.10, 0.06, 0.06), light=(0.60, 0.45, 0.38)):
    """A seam in heavy cloth: a groove and light stitches."""
    mix(c, dark, line(d, 0.0048) * 0.6)
    mix(c, light, line(d, 0.0026) * (((along / step) % 1) < 0.6) * 0.7)


def cloth(p, x, y, tint, seed):
    c = np.tile(np.asarray(tint, float), (len(p), 1))
    c *= (1 + 0.26 * rough(p, 10, seed) + 0.09 * noise(p, 70, seed))[:, None]
    # A coarse twill with slubs in it, wide enough to survive the half-size map.
    c *= (1 + 0.12 * np.sin((x + y) * 330 + 0.8 * noise(p, 30, seed + 9)) * (1 + 1.5 * noise(p, 26, seed + 10)) + 0.045 * np.sin((x - y) * 330) + 0.14 * noise(p, 105, seed + 11))[:, None]
    return c


PLUM, OLIVE = (0.285, 0.215, 0.235), (0.375, 0.362, 0.262)


def work_shirt(p, x, y, olive, seed):
    """Dark plum twill that has rotted to olive green in ragged patches."""
    c = cloth(p, x, y, PLUM, seed)
    mix(c, [0.40, 0.29, 0.33], smooth(0.10, 0.45, rough(p, 14, seed + 2)) * 0.5)
    edge = olive + 0.9 * rough(p, 7, seed + 3) + 0.5 * noise(p * [1, 0.35, 1], 26, seed + 4)
    green = cloth(p, x, y, OLIVE, seed + 5)
    mix(green, [0.33, 0.33, 0.21], smooth(0.05, 0.4, rough(p, 9, seed + 6)) * 0.6)
    c += (green - c) * (smooth(-0.22, 0.38, edge) * 0.90)[:, None]
    mix(c, [0.45, 0.13, 0.12], smooth(0.24, 0.40, rough(p * [1, 0.5, 1], 13, seed + 7)) * 0.65)
    mix(c, [0.12, 0.08, 0.09], smooth(0.36, 0.40, noise(p, 60, seed + 8)) * 0.6)
    return c


def hide(p, tint, seed, wear=0.4):
    """Old leather: mottled, scuffed light where it rubs."""
    c = np.tile(np.asarray(tint, float), (len(p), 1))
    c *= (1 + 0.34 * rough(p, 16, seed) + 0.12 * noise(p, 90, seed))[:, None]
    mix(c, np.asarray(tint) * 1.6 + 0.03, smooth(0.12, 0.45, rough(p, 22, seed + 2)) * wear)
    mix(c, np.asarray(tint) * 0.5, line(rough(p, 28, seed + 4), 0.05) * smooth(0.0, 0.3, noise(p, 7, seed + 5)) * 0.4)
    return c


def flesh(q, seed):
    c = np.array([0.62, 0.33, 0.30]) * (1 + 0.55 * rough(q * [1, 0.45, 1], 18, seed))[:, None]
    mix(c, [0.76, 0.53, 0.48], smooth(0.05, 0.35, rough(q, 11, seed + 1)) * 0.6)
    mix(c, [0.48, 0.14, 0.13], smooth(0.10, 0.36, rough(q, 20, seed + 2)) * 0.75)
    # Bared fibres run down the arm, wet ridges between dark grooves.
    fibre = np.sin(q[:, 0] * 150 + q[:, 2] * 130 + 5 * noise(q, 14, seed + 3))
    mix(c, [0.34, 0.07, 0.07], smooth(0.45, 0.95, fibre) * smooth(-0.25, 0.2, noise(q, 16, seed + 6)) * 0.28)
    mix(c, [0.86, 0.60, 0.52], smooth(-0.6, -1.0, fibre) * smooth(-0.1, 0.25, noise(q, 22, seed + 4)) * 0.5)
    return c


def green_skin(q, seed):
    """Sallow green, blotched, with fine hair and veins."""
    c = np.tile([0.555, 0.570, 0.415], (len(q), 1)) * (1 + 0.18 * rough(q, 14, seed) + 0.07 * noise(q, 110, seed + 1))[:, None]
    mix(c, [0.40, 0.44, 0.28], smooth(0.05, 0.4, rough(q, 8, seed + 2)) * 0.55)
    mix(c, [0.70, 0.68, 0.50], smooth(0.12, 0.45, rough(q, 11, seed + 3)) * 0.45)
    mix(c, [0.36, 0.36, 0.25], line(rough(q * [1, 0.6, 1], 15, seed + 4), 0.05) * smooth(0, 0.3, noise(q, 6, seed + 5)) * 0.4)
    return c


def splash(c, target, x, y, marks):
    for name, at, high, turn, flip in marks:
        stamp(c, target, name, x, y, at, high, turn, flip, 0.92, 0.85)


def paint_shirt(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    m = k == "shirt"
    q = p[m]
    h, z, ahead = q[:, 1], q[:, 2], q[:, 0] > -0.05
    a = np.arctan2(z, q[:, 0] + 0.05)
    arc = a * 0.4
    c = work_shirt(q, arc, h, np.interp(h, [0.5, 1.05, 1.30, 1.50, 1.7], [1.0, 0.55, -0.10, -0.50, -0.8]), 1)
    # The belly strains the cloth, the shoulders pull it, the hem hangs in pleats.
    crease(c, np.sin(h * 60 + 2.5 * np.sin(a * 3 + 1) + 4 * noise(q, 5, 2)) * smooth(1.25, 1.10, h) * smooth(0.85, 1.0, h), 0.26, 0.10)
    crease(c, np.sin(a * 9 + 9 * h * np.sign(z) + 5 * noise(q, 4, 3)) * smooth(1.15, 1.3, h), 0.28, 0.11)
    crease(c, np.sin(a * 15 + 0.8 + 4 * noise(q, 4, 4)) * smooth(0.95, 0.65, h), 0.32, 0.12)
    c *= (1 - 0.22 * smooth(0.30, 0.46, abs(z)) * smooth(1.20, 1.38, h))[:, None]
    # Back yoke, side seams, hem.
    for d in (np.where(ahead, 1, h - 1.47 - 0.03 * np.cos(z * 6)), np.where(abs(z) > 0.3, q[:, 0] + 0.05, 1), np.where(ahead, 1, np.where(h < 1.47, z, 1))):
        thread(c, d, h + arc)
    rim = h - body.HEM - 0.018 * np.sin(a * 7 + 1) - 0.012 * np.sin(a * 12)
    thread(c, rim - 0.030, arc)
    mix(c, [0.20, 0.12, 0.09], smooth(0.012, 0.0, rim + 0.016 * noise(q, 60, 6)) * 0.8)
    # The open neck shows a sallow chest.
    gap = smooth(0.005, -0.005, abs(z) - body.opening(h)) * ahead * smooth(1.385, 1.40, h)
    chest = green_skin(q, 12) * [1.10, 0.84, 0.88] * (0.86 + 0.14 * smooth(1.55, 1.42, h))[:, None]
    mix(chest, [0.40, 0.10, 0.10], smooth(0.12, 0.4, rough(q, 15, 13)) * 0.6)
    c += (chest - c) * gap[:, None]
    under = abs(z) - body.flap(h + 0.04)
    c *= (1 - 0.30 * smooth(0.030, 0.002, under) * (under > -0.08) * ahead * smooth(1.36, 1.40, h) * smooth(1.68, 1.62, h))[:, None]
    # Between the collar and the bib the shirt lies open to the light.
    c *= (1 + 0.55 * ahead * smooth(0.26, 0.20, abs(z)) * smooth(1.30, 1.36, h) * smooth(1.50, 1.44, h) * (1 - gap))[:, None]
    back = np.where(ahead, 9, z)
    splash(c, target, back, h, [("splash", (0.12, 1.36), 0.30, 0.2, False), ("run", (-0.20, 1.10), 0.34, 0, True), ("low", (0.10, 0.80), 0.30, 0, False), ("splash", (-0.18, 0.72), 0.24, 0, True), ("drip", (0.26, 1.10), 0.20, 0, False)])
    side = np.where(abs(abs(a) - 1.45) < 0.5, (abs(a) - 1.45) * 0.45, 9)
    splash(c, target, side, h, [("low", (0.02, 0.76), 0.24, 0, False), ("drip", (-0.10, 0.62), 0.14, 0, False)])
    s.colour[m] = c

    m = k == "lining"
    s.colour[m] = np.array([0.27, 0.25, 0.18]) * (1 + 0.5 * rough(p[m], 14, 41))[:, None]
    seat = smooth(0.45, 0.60, s.grid[m, 1])[:, None]
    s.colour[m] += (cloth(p[m], x[m], y[m], (0.36, 0.25, 0.225), 42) - s.colour[m]) * seat
    # The second lining is the back of the apron: the same linen in the shade.
    m &= s.number == s.number[m].max()
    s.colour[m] = cloth(p[m], x[m], y[m], (0.27, 0.22, 0.18), 61)

    m = np.isin(k, ("lapel", "collar"))
    q, (across, along) = p[m], s.grid[m].T
    lap = k[m] == "lapel"
    c = work_shirt(q, x[m], y[m], np.full(m.sum(), -0.50), 51) * [1.38, 1.24, 1.26]
    crease(c, np.sin(across * 11 + along * 5 + 5 * noise(q, 8, 56)), 0.22, 0.10)
    rim = np.where(lap, (0.88 - along) * 0.19, (0.86 - along) * 0.14)
    thread(c, rim - 0.018, across * 0.4)
    mix(c, [0.68, 0.49, 0.46], smooth(0.016, 0.006, rim) * 0.65)
    mix(c, [0.52, 0.17, 0.15], smooth(0.010, 0.002, rim + 0.010 * noise(q, 60, 57)) * smooth(-0.1, 0.2, noise(q, 12, 58)) * 0.85)
    c *= (1 - 0.45 * ~lap * smooth(0.36, 0.14, along) - 0.35 * lap * smooth(0.16, 0.05, along))[:, None]
    s.colour[m] = c

    # The apron is the picture's own, its hidden rim plain linen.
    m = k == "apron"
    q = p[m]
    back, front, wide = (np.interp(q[:, 1], body.TRUNK[:, 0], body.TRUNK[:, i]) for i in (1, 2, 3))
    turn = np.arctan2(np.sign(q[:, 2]) * (abs(q[:, 2]) / (wide + 0.02)) ** (1 / 0.86), np.clip((q[:, 0] - (back + front) / 2) / ((front - back) / 2 + 0.02), 0, 2) ** (1 / 0.86))
    u = np.clip(turn / np.interp(q[:, 1], body.EDGE[:, 0], body.EDGE[:, 1]), -1, 1)
    low = body.apron_hem(u)
    v = np.clip((q[:, 1] - low) / (body.BIB - low), 0, 1)
    # Off the picture's outline: evening light burns orange there.
    c = picture(target, APRON, np.column_stack([np.clip(u, -0.93, 0.95), np.clip(v, 0.045, 0.98)]), 1.10)
    # Daylight on it: off-white linen in a herringbone, fresh red on top.
    blood = (smooth(0.14, 0.30, c[:, 0] - c[:, 1]) * smooth(0.30, 0.18, c[:, 1] - c[:, 2]))[:, None]
    lum = (c @ [0.3, 0.59, 0.11])[:, None]
    c = (lum * [1.13, 1.0, 0.82] * 1.10 * 0.65 + c * [1.02, 1.05, 0.94] * 0.35) * (1 - blood) + c * [1.0, 0.66, 0.64] * blood
    arc = turn * 0.4
    c *= (1 + 0.09 * np.sin((q[:, 1] + abs((arc / 0.05) % 1 - 0.5) * 0.05) * 560) * (1 - 0.6 * blood[:, 0]))[:, None]
    across, along = s.grid[m].T
    edge = np.minimum((1 - abs(u)) * np.interp(q[:, 1], body.EDGE[:, 0], body.EDGE[:, 1]) * 0.40, np.minimum(v, 1 - v) * (body.BIB - low))
    # The hem is the same cloth doubled and stitched down, a little soiled at the fold.
    c *= (1 - 0.10 * line(edge - 0.034, 0.005) - 0.22 * smooth(0.010, 0.0, edge + 0.004 * noise(q, 60, 63)))[:, None]
    thread(c, edge - 0.026, np.where(v * (body.BIB - low) < 0.035, arc, q[:, 1]) + arc * (v > 0.96), 0.022, dark=(0.42, 0.31, 0.25), light=(0.80, 0.71, 0.58))
    s.colour[m] = c

    m = np.isin(k, ("strap", "tie"))
    q, (across, along) = p[m], s.grid[m].T
    c = cloth(q, x[m], y[m], (0.57, 0.485, 0.41), 71)
    mix(c, [0.44, 0.27, 0.22], smooth(0.05, 0.35, rough(q, 13, 72)) * 0.7)
    mix(c, [0.48, 0.10, 0.09], smooth(0.24, 0.36, rough(q, 20, 73)) * 0.8)
    d = np.where(k[m] == "strap", abs(across - 0.5) * 0.125, 1)
    thread(c, d - 0.027, y[m], dark=(0.30, 0.20, 0.16), light=(0.76, 0.66, 0.54))
    c *= (1 - 0.5 * smooth(0.036, 0.044, np.where(d < 1, d, 0)))[:, None]
    s.colour[m] = c

    m = k == "metal"
    q = p[m]
    c = np.tile([0.56, 0.46, 0.40], (len(q), 1)) * (1 + 0.35 * rough(q, 40, 81))[:, None]
    mix(c, [0.82, 0.76, 0.68], smooth(0.10, 0.7, s.n[m, 1]) * 0.5)
    mix(c, [0.36, 0.15, 0.10], smooth(0.10, 0.36, rough(q, 30, 82)) * 0.7)
    s.colour[m] = c


def paint_arms(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    for s_ in (1, -1):
        mine = np.sign(p[:, 2]) == s_
        m = (k == "sleeve") & mine
        q, (across, along) = p[m], s.grid[m].T
        turn = (body.turned(s_, across) + 0.5) % 1 - 0.5  # 0 ahead, 0.25 outside and above
        wide, long = x[m].max(), y[m].max()
        way, d = turn * wide, along * long
        c = work_shirt(q, way, d, np.interp(along, [0, 0.4, 0.75, 1], [-0.9, -0.55, 0.12, 0.60]), 101 + s_) * 1.08
        crease(c, np.sin(d * 52 + 3 * np.sin(turn * 9 + 1) + 9 * noise(q, 6, 102)) * smooth(0.50, 0.80, along), 0.30, 0.13)
        crease(c, np.sin(d * 24 + turn * 14 + 5 * noise(q, 5, 103)), 0.22, 0.10)
        c *= (1 - 0.24 * smooth(0.12, 0.42, abs(turn - 0.22 + (turn < -0.28))) - 0.4 * smooth(0.95, 1.0, along))[:, None]
        # Shoulder seam.
        thread(c, (along - 0.40 - 0.03 * np.cos(turn * 6.3)) * long, way)
        around, row, half, tall = body.TEAR[s_]
        # Rings and columns of the sculpt do not lie evenly along the piece.
        tube = body.tube(body.SLEEVE * [1, 1, s_, 1, 1], 12, (1, 0, 0))
        steps = np.r_[0, np.cumsum(np.linalg.norm(np.diff(tube, axis=0), axis=2).mean(1))]
        columns = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.concatenate([tube, tube[:, :1]], 1), axis=1), axis=2).max(0))]
        bend = (body.turned(s_, np.interp(across, columns / columns[-1], np.arange(13) / 12)) + 0.5) % 1 - 0.5
        side_, up_ = (bend - around) / half, (row - np.interp(along, steps / steps[-1], np.arange(len(tube)))) / tall
        angle = np.arctan2(side_ / (0.75 + 0.25 * up_ / np.maximum(np.hypot(side_, up_), 1e-6)), up_)
        r = np.hypot(side_ / (0.75 + 0.25 * np.cos(angle)), up_) / (body.ragged(angle) * 1.02)
        raw = flesh(q, 105)
        mix(raw, [0.42, 0.10, 0.10], smooth(0.62, 1.0, r) * 0.7)
        # Threads of the weave still span the hole.
        span = np.minimum(abs(np.sin(way * 95 + 3 * noise(q, 12, 115))), abs(np.sin(d * 80 + 3 * noise(q, 12, 116))))
        mix(raw, [0.20, 0.12, 0.14], smooth(0.10, 0.03, span) * smooth(0.45, 0.85, r + 0.4 * noise(q, 14, 117)) * 0.75)
        frayed = r + 0.22 * noise(q, 26, 118) + 0.10 * noise(q, 70, 119)
        # The cloth throws a shade on the flesh; pale threads stand round the hole.
        raw *= (1 - 0.55 * smooth(0.55, 0.95, frayed + 0.25 * up_))[:, None]
        c += (raw - c) * smooth(1.0, 0.93, frayed)[:, None]
        mix(c, [0.60, 0.42, 0.42], line(frayed - 1.05, 0.05) * smooth(-0.2, 0.2, noise(q, 120, 120)) * 0.75)
        mix(c, [0.44, 0.15, 0.15], smooth(1.5, 1.0, r + 0.7 * noise(q, 18, 107)) * smooth(0.98, 1.02, r) * 0.40)
        splash(c, target, np.where(turn > -0.4, -way * s_, 9), long - d, [("splash", (-0.30, long * 0.45), 0.20, 0, s_ < 0), ("run", (0.12, long * 0.36), 0.22, 0.3, False), ("low", (-0.05, long * 0.18), 0.16, 0, False)])
        s.colour[m] = c

    m = k == "tear"
    q, along = p[m], s.grid[m, 1]
    c = work_shirt(q, x[m], y[m], np.full(m.sum(), -0.45), 111)
    mix(c, [0.46, 0.25, 0.25], smooth(0.05, 0.45, along + 0.3 * noise(q, 40, 113)) * 0.8)
    mix(c, [0.74, 0.50, 0.42], smooth(0.10, 0.35, noise(q, 100, 114)) * line(along - 0.52, 0.10) * 0.6)
    mix(c, [0.48, 0.13, 0.12], smooth(0.62, 0.85, along + 0.2 * noise(q, 34, 112)))
    s.colour[m] = c

    m = k == "cuff"
    q, along = p[m], s.grid[m, 1]
    c = work_shirt(q, x[m], y[m], np.full(m.sum(), 0.65), 121) * 1.06
    crease(c, np.sin(along * 20 + 8 * noise(q, 7, 123)) * smooth(0.15, 0.3, along) * smooth(0.65, 0.5, along), 0.24, 0.08)
    out = (along > 0.17) & (along < 0.72)
    thread(c, np.where(out, (along - 0.27) * 0.3, 1), x[m], light=(0.70, 0.64, 0.45))
    mix(c, [0.44, 0.09, 0.08], smooth(0.52, 0.68, along + 0.4 * noise(q, 17, 125)) * smooth(-0.1, 0.2, noise(q, 7, 126)) * 0.4)
    c *= (1 - 0.5 * smooth(0.76, 0.90, along) - 0.35 * smooth(0.10, 0.02, along))[:, None]
    s.colour[m] = c

    m = np.isin(k, ("fore", "hand", "finger"))
    q, along = p[m], s.grid[m, 1]
    c = green_skin(q, 131)
    kind = k[m]
    finger, palm, fore = kind == "finger", kind == "hand", kind == "fore"
    up = -(s.n[m] * [1, 1, 1] @ body.PALM)
    # Tendons on the back of the hand, long hair and scratches along the forearm.
    way = (q * np.column_stack([np.ones(len(q)), np.ones(len(q)), np.sign(q[:, 2])]) - body.WRIST) @ body.THUMB
    cords = np.sin(way * 130 + 4 * noise(q, 7, 132)) * palm * smooth(0.0, 0.5, up)
    mix(c, [0.71, 0.72, 0.52], smooth(0.4, 1.0, cords) * 0.4)
    mix(c, [0.33, 0.33, 0.23], smooth(-0.2, -1.0, cords) * 0.4)
    ahead = (q * np.column_stack([np.ones(len(q)), np.ones(len(q)), np.sign(q[:, 2])]) - body.ELBOW) @ body.FORWARD
    mix(c, [0.38, 0.36, 0.25], fore * smooth(0.10, 0.34, noise(np.column_stack([ahead * 0.22, way, q[:, 1] * 0.8]), 190, 140)) * 0.40)
    vein = np.maximum(line(way - 0.030 - 0.035 * np.sin(ahead * 15), 0.0060), line(way + 0.045 - 0.030 * np.sin(ahead * 19 + 2), 0.0050)) * fore * smooth(-0.1, 0.3, up)
    mix(c, [0.36, 0.42, 0.30], vein * 0.65)
    mix(c, [0.72, 0.73, 0.54], np.maximum(line(way - 0.040 - 0.035 * np.sin(ahead * 15), 0.0045), line(way + 0.036 - 0.030 * np.sin(ahead * 19 + 2), 0.0040)) * fore * smooth(-0.1, 0.3, up) * 0.45)
    gash = smooth(0.12, 0.26, rough(np.column_stack([ahead * 0.35, way, q[:, 1]]), 19, 134)) * smooth(-0.3, 0.3, up)
    mix(c, [0.58, 0.14, 0.12], np.where(finger, 0, gash * 0.85))
    mix(c, [0.30, 0.04, 0.04], np.where(finger, 0, smooth(0.30, 0.42, rough(np.column_stack([ahead * 0.35, way, q[:, 1]]), 19, 134)) * 0.7))
    red = np.where(finger, smooth(0.10, 0.75, along + 0.9 * noise(q, 20, 133)) * 0.95, palm * smooth(0.60, 0.95, along) * 0.45 + palm * smooth(0.2, -0.6, up) * 0.3)
    mix(c, [0.60, 0.19, 0.165], red * smooth(-0.45, 0.10, noise(q, 34, 136)) * 0.80)
    mix(c, [0.36, 0.06, 0.06], np.where(finger, smooth(0.16, 0.34, rough(q, 26, 137)) * smooth(0.1, 0.5, along), 0) * 0.7)
    for at in (0.36, 0.60):
        mix(c, [0.27, 0.09, 0.07], finger * line(along - at + 0.06 * noise(q, 40, 135), 0.022) * smooth(0.0, 0.5, up) * smooth(-0.15, 0.2, noise(q, 50, 138)) * 0.5)
        mix(c, [0.76, 0.50, 0.40], finger * smooth(0.10, 0.0, abs(along - at - 0.05)) * smooth(0.0, 0.8, up) * 0.30)
    c *= (1 - 0.35 * finger * smooth(0.16, 0.0, along) - 0.35 * fore * smooth(0.24, 0.05, along))[:, None]
    # Nails: rounded, dark at the root, on the back of each last joint.
    across = s.grid[m, 0]
    crown = np.zeros(len(q))
    flip = np.column_stack([np.ones(len(q)), np.ones(len(q)), np.sign(q[:, 2])])
    nail = (s.n[m] * flip) @ (body.FORWARD - 0.25 * body.PALM)
    for number in np.unique(s.number[m][finger]):
        t = s.number[m] == number
        tip = t & (along > 0.6) & (along < 0.9)
        best = across[tip][np.argsort(-nail[tip])[: max(20, tip.sum() // 12)]]
        middle = np.angle(np.exp(2j * np.pi * best).mean()) / (2 * np.pi)
        d = abs((across[t] - middle + 0.5) % 1 - 0.5) / 0.115
        crown[t] = np.hypot(d, (along[t] - 0.79) / 0.085)
    crown = np.where(finger, crown, 9)
    mix(c, [0.36, 0.09, 0.08], smooth(1.25, 1.05, crown) * 0.6)
    mix(c, [0.66, 0.40, 0.33], smooth(1.0, 0.85, crown) * 0.85)
    s.colour[m] = c


def paint_legs(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    for s_ in (1, -1):
        m = (k == "leg") & (np.sign(p[:, 2]) == s_)
        q, along = p[m], s.grid[m, 1]
        h = q[:, 1]
        mid = np.interp(h, body.LEG[::-1, 1][1:], body.LEG[::-1, 2][1:])
        a = np.arctan2(q[:, 2] * s_ - mid, q[:, 0] - 0.03)
        c = cloth(q, a * 0.18, h, (0.345, 0.235, 0.215), 141 + s_)
        mix(c, [0.50, 0.36, 0.31], smooth(0.05, 0.42, rough(q, 9, 147)) * 0.6)
        mix(c, [0.23, 0.15, 0.16], smooth(0.05, 0.40, rough(q, 7, 148)) * 0.6)
        # Heaped folds: dark in the valleys of the sculpt, worn on the ridges.
        r = np.hypot(q[:, 0] - np.interp(h, body.LEG[::-1, 1][1:], body.LEG[::-1, 0][1:]), q[:, 2] * s_ - mid)
        c *= (1 + 1.6 * np.clip(r - 0.187, -0.03, 0.02) / 0.1)[:, None]
        crease(c, np.sin(h * 88 + 2.6 * np.sin(a * 2 + 1) + 8 * noise(q, 6, 142)) * smooth(0.62, 0.46, h), 0.28, 0.14)
        crease(c, np.sin(h * 30 + a * 3 + 5 * noise(q, 5, 143)), 0.22, 0.10)
        c *= (1 - 0.35 * smooth(0.55, 0.66, h) - 0.25 * smooth(0.27, 0.235, h))[:, None]
        thread(c, np.where(abs(a - 1.5) < 0.4, (a - 1.5) * 0.18, 1), h)
        mix(c, [0.46, 0.10, 0.09], smooth(0.20, 0.36, rough(q, 12, 144)) * 0.65)
        front = np.where(abs(a) < 1.2, -s_ * a * 0.18, 9)
        splash(c, target, front, h, [("splash", (0.02 * s_, 0.42), 0.16, 0, s_ > 0), ("low", (-0.09 * s_, 0.33), 0.14, 0, False)])
        c *= (1 - 0.75 * smooth(-0.7, -0.95, s.n[m, 1]) * (h < 0.27))[:, None]
        s.colour[m] = c

    m = np.isin(k, ("boot", "sole"))
    q = p[m]
    side, h, leather = np.sign(q[:, 2]), q[:, 1], k[m] == "boot"
    d = q - body.FOOT * np.column_stack([np.ones(len(q)), np.ones(len(q)), side])
    cs, sn = np.cos(body.SPLAY), np.sin(body.SPLAY)
    ahead, over = d[:, 0] * cs + d[:, 2] * side * sn, -d[:, 0] * sn + d[:, 2] * side * cs
    ahead, over = ahead / body.BOOT, over / body.BOOT
    c = hide(q, [0.395, 0.270, 0.205], 161, 0.6)
    c *= (1 + 0.22 * noise(q, 230, 169) + 0.24 * noise(q, 95, 170))[:, None]
    # Pebbled grain, rubbed pale on top and dark in its cracks.
    grain = noise(q, 62, 171)
    mix(c, [0.62, 0.43, 0.32], smooth(0.16, 0.40, grain) * 0.45)
    mix(c, [0.17, 0.10, 0.08], line(rough(q, 34, 172), 0.035) * 0.55)
    toe = ahead - 0.170 + 0.5 * abs(over)
    mix(c, [0.58, 0.36, 0.27], smooth(0.0, 0.05, toe) * smooth(0.15, 0.9, s.n[m, 1] + 0.5 * noise(q, 14, 162)) * 0.55)
    # Seams of the quarters and the toe cap, fine cracks, deep breaks at the ankle.
    thread(c, np.where(leather & (h > 0.08), toe, 1), over, light=(0.62, 0.42, 0.30))
    thread(c, np.where(leather & (h > 0.08), ahead + 0.075 + 0.35 * (0.2 - h), 1), h, light=(0.62, 0.42, 0.30))
    bend = np.sin(ahead * 62 - h * 40 + 6 * noise(q, 9, 163)) * smooth(0.22, 0.12, ahead) * smooth(0.02, 0.08, ahead)
    ankle = np.sin(h * 110 + 6 * noise(q, 8, 166)) * smooth(0.17, 0.21, h) * smooth(0.08, 0.0, ahead)
    crease(c, np.where(leather, np.where(ahead > 0.05, bend, ankle), 0), 0.55, 0.26)
    mix(c, [0.13, 0.065, 0.05], leather * line(rough(q, 18, 167), 0.045) * smooth(-0.1, 0.25, noise(q, 7, 168)) * 0.25)
    mix(c, [0.48, 0.13, 0.11], leather * smooth(0.05, 0.30, rough(q, 10, 164) + 0.22 * smooth(0.05, 0.20, ahead) * smooth(0.2, 0.9, s.n[m, 1]) - 0.14) * 0.55)
    c *= (1 - 0.5 * leather * smooth(0.100, 0.066, h) - 0.4 * leather * smooth(0.25, 0.30, h))[:, None]
    # Lugged sole with a welt and a heel.
    sole = hide(q, [0.360, 0.250, 0.200], 165, 0.5)
    lug = (abs(ahead / 0.050 % 1 - 0.5) < 0.20) | ((ahead > -0.080) & (ahead < -0.045))
    mix(sole, [0.07, 0.04, 0.035], lug * smooth(0.043, 0.038, h) * 0.97)
    mix(sole, [0.12, 0.07, 0.05], line(h - 0.046, 0.0040) * 0.8)
    thread(sole, np.where(h > 0.050, h - 0.058, 1), ahead + over, light=(0.66, 0.48, 0.36))
    mix(sole, [0.10, 0.06, 0.05], smooth(0.003, 0.0, h) * 0.6)
    s.colour[m] = np.where(leather[:, None], c, sole)


def paint_inside(s):
    p, k = s.p, s.kind
    m = k == "neck"
    c = green_skin(p[m], 171) * 0.62
    mix(c, [0.40, 0.08, 0.07], smooth(0.0, 0.35, rough(p[m], 14, 172)) * 0.7)
    s.colour[m] = c
    m = k == "stub"
    c = np.array([0.50, 0.045, 0.05]) * (1 + 0.8 * rough(p[m], 30, 181))[:, None]
    q = p[m]
    # Bone in the middle of each cut, a rim of skin and fat round it.
    out = np.zeros(m.sum())
    for number in np.unique(s.number[m]):
        t = s.number[m] == number
        cut = s.grid[m][t, 1]
        out[t] = cut
    mix(c, [0.80, 0.68, 0.54], smooth(0.875, 0.895, out) * 0.9)
    mix(c, [0.22, 0.01, 0.015], line(out - 0.865, 0.02) * 0.8)
    s.colour[m] = c


def paint_face(u, target, fine):
    """The picture's near half on both sides, for any point of the upright head."""
    z, h = abs(u[:, 2]), u[:, 1]
    c = picture(target, FACE, np.column_stack([np.minimum(z, 0.112), np.clip(h, 0.004, 0.240)]), 1.34)
    red = smooth(0.10, 0.26, c[:, 0] - c[:, 1])
    c *= 1 + (np.array([0.92, 1.04, 0.98]) - 1) * (1 - red)[:, None]
    plain = green_skin(u * 1.7, 191) * 0.95
    mix(plain, [0.55, 0.16, 0.13], smooth(0.12, 0.40, rough(u, 15, 192)) * 0.75)
    # Stubble down the jaws and under the ears.
    beard = smooth(0.074, 0.098, z + 0.012 * noise(u, 40, 196)) * smooth(0.17, 0.12, h)
    mix(plain, [0.24, 0.17, 0.12], beard * (0.16 + 0.36 * smooth(0.0, 0.3, noise(u * [1, 0.6, 1], 300, 197))))
    away = np.maximum(smooth(0.092, 0.112, z + 0.010 * noise(u, 40, 193)), smooth(0.030, 0.0, u[:, 0]))
    away = np.maximum(away, smooth(0.010, 0.002, h))
    c += (plain * 0.95 - c) * away[:, None]
    # The hole in his right cheek is not on his left.
    left = smooth(0.0, -0.02, u[:, 2]) * np.exp(-(((z - 0.086) / 0.022) ** 2) - ((h - 0.166) / 0.030) ** 2)
    c += (plain - c) * np.clip(left * 1.3, 0, 0.95)[:, None]
    front = u[:, 0] > 0.0
    # Bare forehead in the shade of the peak, the brows drawn down to the nose.
    top = smooth(0.238, 0.252, h)
    c += (green_skin(u * 1.7, 199) * [0.76, 0.72, 0.76] - c) * top[:, None]
    brow = (h - 0.246 - 0.30 * (z - 0.045)) / 0.0085
    mix(c, [0.16, 0.10, 0.07], np.exp(-(brow**2)) * smooth(0.012, 0.024, z) * smooth(0.090, 0.070, z) * (0.6 + noise(u * [1, 0.3, 1], 150, 198)) * front)
    # Furrows between and over the brows, folds from the nose round the mouth, bags under the eyes.
    furrow = line(z - 0.011 - 0.25 * (h - 0.235), 0.0028) * smooth(0.222, 0.232, h) * smooth(0.262, 0.250, h)
    fold = line(z - 0.044 - 0.62 * (0.176 - h), 0.0042) * smooth(0.108, 0.130, h) * smooth(0.186, 0.172, h)
    bag = line(np.hypot((z - EYE[1]) / 0.034, (h - EYE[0]) / 0.024) - 1.22, 0.10) * smooth(EYE[0], EYE[0] - 0.012, h)
    cleft = line(h - 0.052 + 1.6 * z * z, 0.003) * smooth(0.055, 0.035, z)
    mix(c, [0.17, 0.17, 0.11], np.maximum(np.maximum(furrow, fold), np.maximum(bag * 0.7, cleft * 0.8)) * front * 0.55)
    mix(c, [0.64, 0.66, 0.46], np.maximum(line(z - 0.054 - 0.62 * (0.176 - h), 0.007) * smooth(0.120, 0.140, h) * smooth(0.190, 0.176, h), np.exp(-((z / 0.013) ** 2) - ((h - 0.186) / 0.016) ** 2)) * front * 0.45)
    # Days of stubble over the jaw, the chin and the upper lip.
    jaw = np.maximum(smooth(0.115, 0.070, h), smooth(0.055, 0.085, z) * smooth(0.165, 0.125, h)) * smooth(1.18, 1.40, body.mouth(u[:, 2] / MOUTH[1], (h - MOUTH[0]) / MOUTH[2]))
    hairs = smooth(0.02, 0.26, noise(u * [1, 0.6, 1], 330, 194))
    mix(c, [0.22, 0.16, 0.11], jaw * (0.10 + 0.36 * hairs) * front)
    # Light on the brow ridge, the cheekbones and the ball of the chin; shade under the lower lip.
    lit = np.maximum(line(h - 0.236 - 0.30 * (z - 0.045), 0.006) * smooth(0.020, 0.030, z) * smooth(0.090, 0.070, z), np.maximum(np.exp(-(((z - 0.080) / 0.016) ** 2) - ((h - 0.186) / 0.012) ** 2), np.exp(-((z / 0.030) ** 2) - ((h - 0.030) / 0.013) ** 2)))
    mix(c, [0.72, 0.74, 0.54], lit * front * 0.45)
    c *= (1 - 0.30 * line(h - 0.050, 0.007) * smooth(0.060, 0.035, z) * front)[:, None]
    # Sockets: the game draws the burning eye over this ground.
    slant = h - EYE[0] - 0.12 * (z - EYE[1])
    mix(c, [0.13, 0.03, 0.03], smooth(1.25, 0.95, np.hypot((z - EYE[1]) / 0.033, slant / 0.0185)) * front * 0.85)
    mix(c, [0.98, 0.08, 0.04], smooth(1.0, 0.8, np.hypot((z - EYE[1]) / 0.0215, slant / 0.0098)) * front)
    ring = body.mouth(u[:, 2] / MOUTH[1], (h - MOUTH[0]) / MOUTH[2])
    if fine:
        # Throat, tongue, gums, bruised lips: the teeth are modelled.
        v = (h - MOUTH[0]) / MOUTH[2]
        crack = 1 - 0.35 * smooth(0.1, 0.5, noise(u * [1, 0.3, 1], 120, 189))
        mix(c, np.array([0.52, 0.27, 0.22]) * crack[:, None], line(ring - 1.07 + 0.10 * noise(u, 45, 195), 0.085) * front * 0.80)
        mix(c, [0.60, 0.36, 0.30], line(ring - 1.09, 0.035) * front * smooth(0.0, 0.3, noise(u, 60, 188)) * 0.45)
        mix(c, [0.20, 0.05, 0.05], line(ring - 1.00, 0.035) * front * 0.7)
        mix(c, [0.09, 0.015, 0.018], smooth(1.0, 0.90, ring) * front)
        mix(c, [0.24, 0.06, 0.06], smooth(1.00, 0.93, ring) * smooth(0.70, 0.88, ring) * front * 0.9)
        tongue = smooth(1.0, 0.72, np.hypot(u[:, 2] / 0.050, (v + 0.34) / 0.50)) * front
        mix(c, [0.60, 0.22, 0.22], tongue * 0.95)
        mix(c, [0.36, 0.11, 0.11], tongue * line(u[:, 2], 0.005) * 0.6)
    c *= (1 - 0.40 * smooth(0.245, 0.268, h))[:, None]
    return c


def red_cloth(u, seed):
    """Faded red felt of the cap, dirty, with specks where it is rubbed through."""
    c = np.tile([0.500, 0.125, 0.150], (len(u), 1)) * (1 + 0.22 * rough(u, 16, seed) + 0.10 * noise(u, 150, seed))[:, None]
    mix(c, [0.68, 0.36, 0.35], smooth(0.02, 0.36, rough(u, 13, seed + 1)) * 0.75)
    mix(c, [0.40, 0.27, 0.22], smooth(0.12, 0.34, rough(u, 7, seed + 5)) * 0.45)
    mix(c, [0.36, 0.055, 0.055], smooth(0.05, 0.42, rough(u, 9, seed + 2)) * 0.65)
    mix(c, [0.24, 0.05, 0.05], smooth(0.33, 0.38, noise(u, 95, seed + 3)) * 0.7)
    mix(c, [0.78, 0.55, 0.47], smooth(0.36, 0.41, noise(u, 80, seed + 4)) * 0.6)
    return c


def paint_head(s, target):
    p, k = s.p, s.kind
    u = body.upright(p)
    m = k == "head"
    s.colour[m] = paint_face(u[m], target, True)
    m = k == "ear"
    q = u[m]
    c = green_skin(q * 1.7, 201) * [1.0, 0.88, 0.86]
    mix(c, [0.34, 0.13, 0.11], smooth(1.0, 0.5, np.hypot((q[:, 0] + 0.035) / 0.016, (q[:, 1] - 0.182) / 0.026)) * 0.8)
    mix(c, [0.55, 0.15, 0.12], smooth(0.1, 0.4, rough(q, 25, 202)) * 0.6)
    s.colour[m] = c
    m = k == "gum"
    along = s.grid[m, 1]
    c = np.array([0.56, 0.235, 0.215]) * (1 + 0.5 * noise(p[m], 40, 212))[:, None]
    mix(c, [0.62, 0.32, 0.29], line(along - 0.45, 0.16) * 0.55)
    mix(c, [0.20, 0.05, 0.05], smooth(0.22, 0.0, along) * 0.6 + smooth(0.75, 1.0, along) * 0.6)
    s.colour[m] = c
    m = k == "tooth"
    c = np.array([0.80, 0.72, 0.55]) * (1 + 0.2 * noise(p[m], 60, 211))[:, None]
    mix(c, [0.40, 0.20, 0.12], smooth(0.62, 0.05, s.grid[m, 1] + 0.3 * noise(p[m], 50, 213)) * 0.85)
    mix(c, [0.46, 0.33, 0.20], smooth(0.1, 0.4, noise(p[m], 90, 214)) * 0.4)
    # Gum creeps up between them, their flanks lie in shade.
    mix(c, [0.42, 0.16, 0.13], smooth(0.34, 0.12, s.grid[m, 1]) * 0.8)
    c *= (1 - 0.55 * smooth(0.35, 0.85, abs(s.n[m, 2])))[:, None]
    s.colour[m] = c

    m = np.isin(k, ("lock", "scalp"))
    q, (across, along) = p[m], s.metres[m].T
    lock, t = k[m] == "lock", s.grid[m, 1]
    around = np.where(lock, s.grid[m, 0] * 11, across * 30)
    strand = np.clip(2.6 * rough(np.column_stack([around + 0.8 * np.sin(t * 5), t * 1.3, s.number[m] * 3.7]), 1.0, 221), -1, 1)
    c = np.tile([0.500, 0.340, 0.230], (m.sum(), 1))
    mix(c, [0.68, 0.48, 0.33], smooth(0.1, 0.9, strand) * 0.85)
    mix(c, [0.27, 0.165, 0.11], smooth(0.0, -0.8, strand) * 0.95)
    fine = np.sin(around * 9 + 3 * np.sin(t * 4 + s.number[m]) + 5 * strand)
    mix(c, [0.20, 0.12, 0.08], smooth(0.35, 0.95, fine) * 0.62)
    mix(c, [0.76, 0.56, 0.39], smooth(-0.6, -1.0, fine) * 0.5)
    mix(c, [0.74, 0.54, 0.38], lock * smooth(0.50, 0.95, t) * 0.55)
    mix(c, [0.22, 0.13, 0.09], lock * smooth(0.45, 0.10, t) * 0.45)
    c *= np.where(lock, 0.72 + 0.46 * ((s.number[m] * 0.618) % 1), 0.62)[:, None]
    c *= (0.5 + 0.5 * smooth(0.27, 0.21, u[m, 1]))[:, None]
    s.colour[m] = c

    m = np.isin(k, ("dome", "button"))
    q = u[m]
    c = red_cloth(q, 231)
    top = k[m] == "dome"
    up = q[:, 1] - body.BRIM[1] - 0.16 * (q[:, 0] - body.BRIM[0]) * np.clip(1 - (q[:, 1] - body.BRIM[1]) / 0.24, 0, 1)
    turn = np.arctan2(q[:, 2] / body.ROUND[1], (q[:, 0] - body.BRIM[0]) / body.ROUND[0])
    # Six panels meet under the button; a band runs round the rim.
    for seam in (0.50, 1.62, 2.65):
        d = np.where(top & (up > 0.028), (abs(turn) - seam) * np.maximum(0.15 * np.interp(up, body.DOME[:, 0], body.DOME[:, 1]), 0.01), 1)
        c *= (1 - 0.50 * smooth(0.005, 0.0, abs(d)))[:, None]
        for o in (-0.0055, 0.0055):
            mix(c, [0.86, 0.52, 0.46], line(d + o, 0.0014) * ((up / 0.006 % 1) < 0.6) * 0.6)
    c *= (1 - 0.35 * top * line(up - 0.028, 0.004) - 0.45 * top * smooth(0.012, 0.0, up))[:, None]
    # The band inside lies in the dark.
    c *= (1 - 0.72 * top * smooth(0.97, 0.90, np.hypot(q[:, 2] / body.ROUND[1], (q[:, 0] - body.BRIM[0]) / body.ROUND[0])) * smooth(0.03, 0.02, up))[:, None]
    mix(c, [0.86, 0.52, 0.46], top * line(up - 0.022, 0.0014) * ((turn * 0.15 / 0.006 % 1) < 0.6) * 0.6)
    s.colour[m] = c

    m = k == "patch"
    along = s.grid[m, 1]
    s.colour[m] = plate(u[m], target)
    rim = np.maximum(smooth(0.045, 0.02, along), smooth(0.955, 0.98, along))
    c = s.colour[m]
    mix(c, [0.45, 0.33, 0.29], rim * 0.7)
    s.colour[m] = c

    m = k == "bill"
    q, along = u[m], s.grid[m, 1]
    s.colour[m] = peak(q, s.grid[m, 0], along, target)


def plate(q, target):
    turn = np.arctan2(np.sign(q[:, 2]) * (abs(q[:, 2]) / (body.ROUND[1] + 0.004)) ** (1 / 0.90), np.clip((q[:, 0] - body.BRIM[0]) / (body.ROUND[0] + 0.006), 0.01, 2) ** (1 / 0.86))
    low, high, half = body.PATCH
    up = q[:, 1] - body.BRIM[1] - 0.16 * (q[:, 0] - body.BRIM[0]) * np.clip(1 - (q[:, 1] - body.BRIM[1]) / 0.24, 0, 1)
    c = picture(target, PLATE, np.column_stack([np.clip(turn / half, -0.845, 1), np.clip((up - low) / (high - low), 0.0, 1)]), 1.14)
    # Letters stay red, the ground stays pale.
    pale = smooth(0.30, 0.44, c[:, 1])
    c *= 1 + pale[:, None] * 0.10
    return c


def peak(q, across, along, target):
    """Felt like the cap, rows of stitches that follow its edge, worn green on his left."""
    v = np.clip(along / 0.455, 0, 1)
    way = 1 - 2 * across if q[across < 0.3][:, 2].mean() > 0 else 2 * across - 1
    c = red_cloth(q, 242) * 1.08
    worn = smooth(0.0, 0.16, rough(q, 17, 243) + 0.30 * smooth(-0.10, -0.55, way) * smooth(0.25, 0.8, v) - 0.10)
    mix(c, [0.58, 0.55, 0.38], worn * 0.85)
    for row in (0.30, 0.48, 0.66, 0.84):
        c *= (1 - 0.32 * line(v - row, 0.030))[:, None]
        mix(c, [0.90, 0.60, 0.52], line(v - row, 0.014) * ((way * 13 % 1) < 0.62) * 0.75)
    mix(c, [0.40, 0.08, 0.07], smooth(0.95, 1.0, v) * 0.6)
    c *= (0.70 + 0.30 * smooth(0.0, 0.22, v))[:, None]
    under = red_cloth(q, 241) * 0.30
    c += (under - c) * smooth(0.49, 0.53, along)[:, None]
    return c


def finish(c, kind):
    """The game's flat midday light eats contrast."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    deep = np.select([np.isin(kind, ("lock", "scalp")), np.isin(kind, ("shirt", "sleeve", "cuff", "lapel", "collar", "tear")), np.isin(kind, ("fore", "hand", "finger", "head", "ear")), np.isin(kind, ("dome", "bill", "button")), np.isin(kind, ("tooth", "gum", "stub"))], [0.86, 0.98, 0.86, 0.86, 1.0], 0.90)[:, None]
    return np.clip(((grey + (c - grey) * 1.02) * deep - 0.36) * 1.12 + 0.36, 0, 1)


def take_over(s, source, target, lod):
    """Coarse surfaces sit off LOD0's: hand them its finished colour. Face and plate are painted again on their flat planes."""
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(source["k"], names)
        if not rows.any():
            continue
        _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.04]).query(np.c_[s.p[rows], s.n[rows] * 0.04], k=6 if lod == 1 else 12)
        s.colour[rows] = source["c"][pool][pick].mean(1)
    s.colour[s.kind == "stub"] = [0.45, 0.05, 0.05]
    # A coarse shirt carries the apron's straps and strings in its paint.
    m = s.kind == "shirt"
    q = s.p[m]
    ahead, z, h = q[:, 0] > -0.10, abs(q[:, 2]), q[:, 1]
    side = np.where(ahead, np.where(h > 1.36, body.strap_side(h), 9), np.where(h > 1.0, np.interp(h, [1.03, 1.655], [0.09, 0.225]), 9))
    belt = np.where(q[:, 0] < 0.12, h - 1.035, 9)
    band = np.maximum(smooth(0.062, 0.040, abs(z - side)), smooth(0.048, 0.030, abs(belt)))
    linen = finish(cloth(q, z, h, (0.62, 0.50, 0.43), 71), s.kind[m])
    c = s.colour[m]
    c += (linen - c) * band[:, None]
    s.colour[m] = c
    u = body.upright(s.p)
    m = s.kind == "head"
    s.colour[m] = finish(paint_face(u[m], target, False), s.kind[m])
    m = s.kind == "patch"
    across, along = s.grid[m].T
    way = 1 - 2 * across if u[m][across < 0.3][:, 2].mean() > 0 else 2 * across - 1
    s.colour[m] = finish(picture(target, PLATE, np.column_stack([way, along]), 1.2), s.kind[m])


def surface(lod):
    size = SIZE[lod]
    sculpted = body.sculpt(lod)
    points, faces, uv, weights, names, _, _ = sculpted
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
    s = kit.Spot(sculpted, uv, size)
    saved = CACHE / "inf.butcher.paint.npz"
    if lod == 0:
        paint_shirt(s, target)
        paint_arms(s, target)
        paint_legs(s, target)
        paint_inside(s)
        paint_head(s, target)
        s.colour = finish(s.colour, s.kind)
        # What only shows inside a cuff or under the peak is no outside to a coarser body.
        kind = np.where((s.kind == "cuff") & (s.grid[:, 1] > 0.75), "lining", s.kind)
        kind = np.where((s.kind == "bill") & (s.grid[:, 1] > 0.5), "lining", kind)
        np.savez(saved, p=s.p[::2], n=s.n[::2], c=s.colour[::2], k=kind[::2])
    else:
        take_over(s, np.load(saved), target, lod)
    texture = np.zeros((size, size, 3))
    texture[s.used] = s.colour
    texture = texture[tuple(distance_transform_edt(~s.used, return_distances=False, return_indices=True))]
    if lod == 0:
        texture = np.clip(texture + 0.4 * (texture - gaussian_filter(texture, (1.6, 1.6, 0))), 0, 1)
    return sculpted, uv, texture


def paint(state):
    """Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first."""
    lod = int(str(state["atlas"]).split(".lod")[-1][0])
    (points, faces, _, weights, names, _, _), uv, texture = sculpted = surface(lod)
    size = len(texture)
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * size - 0.5, (1 - uv[:, :, 1].ravel()) * size - 0.5)
    (CACHE / f"inf.butcher.finish.lod{lod}.json").write_text(json.dumps(dict(normals=kit.shading(sculpted[0]).tolist())))
    order = np.argsort(-weights, axis=1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    state.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=order, weights=top / top.sum(1, keepdims=True))
    return state
