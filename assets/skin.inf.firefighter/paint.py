"""Surface of the infected firefighter: the body of sculpt.py and an atlas in the colours of his target picture.

Cloth, leather and skin are painted all round in each piece's own coordinates. The face, the helmet's plate and
side badge, the pouches and the blood come out of the picture itself (paint/target.webp). LOD1 and LOD2 take over
LOD0's finished surface. Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first.
The paint tools are those of the infected nurse.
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
kit.STAMPS = {
    "chest": (425, 588, 502, 742), "belly": (425, 735, 478, 838), "thigh": (556, 1005, 716, 1125), "shin": (630, 1150, 716, 1236), "sleeve": (218, 575, 266, 745), "knee": (352, 1040, 432, 1190),
    "hem": (222, 1170, 336, 1232), "cuff": (212, 806, 264, 842), "lap": (540, 590, 575, 740),
}
GROUPS = [("coat", "lapel", "collar", "strap", "belt", "metal"), ("skirt", "pouch"), ("sleeve", "cuff", "tear"), ("leg", "roll"), ("hand", "finger"), ("boot", "sole"), ("dome", "ridge", "shield"), ("brim",), ("scalp", "lock"), ("neck",)]
# Face: distance from the middle, height; the same spot in the picture.
FACE = [
    ((0, 0.292), (490, 312)), ((0, 0.266), (498, 335)), ((0, 0.240), (503, 352)), ((0, 0.216), (512, 369)), ((0, 0.196), (509, 386)), ((0, 0.170), (512, 402)), ((0, 0.159), (514, 411)), ((0, 0.108), (509, 446)),
    ((0, 0.057), (512, 483)), ((0, 0.047), (514, 493)), ((0, 0.010), (520, 518)), ((0.049, 0.246), (455, 359)), ((0.069, 0.250), (436, 357)), ((0.028, 0.242), (475, 363)), ((0.049, 0.257), (455, 348)), ((0.049, 0.235), (455, 370)),
    ((0.049, 0.273), (453, 337)), ((0.080, 0.275), (421, 334)), ((0.020, 0.262), (480, 342)), ((0.020, 0.204), (490, 380)), ((0.034, 0.206), (482, 382)), ((0.048, 0.108), (461, 453)), ((0.033, 0.155), (482, 416)), ((0.034, 0.066), (471, 480)),
    ((0.079, 0.206), (425, 391)), ((0.070, 0.160), (437, 425)), ((0.062, 0.070), (453, 480)), ((0.040, 0.022), (484, 507)), ((0.092, 0.245), (408, 362)), ((0.102, 0.205), (394, 391)), ((0.092, 0.150), (410, 436)),
]
# Front plate: across towards his right, height over the brim.
PLATE = [((0, 0.158), (487, 162)), ((0.056, 0.140), (431, 194)), ((0.062, 0.112), (427, 212)), ((0.060, 0.046), (437, 283)), ((0.050, 0.020), (445, 292)), ((0, 0.012), (497, 281)), ((-0.050, 0.020), (549, 269)), ((-0.060, 0.046), (553, 258)), ((-0.062, 0.112), (544, 194)), ((-0.056, 0.140), (538, 178)), ((0, 0.082), (492, 226))]


def warp(pairs, at):
    a, b = (np.array(v, float) for v in zip(*pairs))
    return RBFInterpolator(a, b, kernel="thin_plate_spline", smoothing=1e-7)(at)


def tone(c, gain=1.0):
    """The picture is an evening: lift it to the colours it stands for."""
    return np.clip(c, 0, 1) ** 0.80 * 1.06 * gain


def thread(c, d, along, step=0.0085):
    """A seam in heavy cloth: a groove and light stitches."""
    mix(c, [0.26, 0.15, 0.06], line(d, 0.0032) * 0.55)
    mix(c, [0.88, 0.66, 0.34], line(d, 0.0019) * (((along / step) % 1) < 0.6) * 0.75)


def duck(p, x, y, seed):
    """Worn golden canvas, dirty in patches."""
    c = np.tile([0.88, 0.655, 0.175], (len(p), 1))
    c *= (1 + 0.20 * rough(p, 14, seed) + 0.07 * noise(p, 90, seed))[:, None]
    c *= (1 + 0.025 * np.sin((x + y) * 1500) * np.sin((x - y) * 1500))[:, None]
    mix(c, [0.66, 0.42, 0.11], smooth(0.05, 0.42, rough(p, 8, seed + 3)) * 0.50)
    mix(c, [0.36, 0.22, 0.11], smooth(0.26, 0.5, rough(p, 11, seed + 5)) * 0.5)
    mix(c, [0.42, 0.08, 0.05], smooth(0.35, 0.40, noise(p, 70, seed + 6)) * smooth(-0.05, 0.2, noise(p, 9, seed + 7)) * 0.8)
    return c


def hide(p, tint, seed, wear=0.4):
    """Old leather: mottled, scuffed light where it rubs."""
    c = np.tile(np.asarray(tint, float), (len(p), 1))
    c *= (1 + 0.34 * rough(p, 24, seed) + 0.12 * noise(p, 130, seed))[:, None]
    mix(c, np.asarray(tint) * 1.75 + 0.03, smooth(0.12, 0.45, rough(p, 34, seed + 2)) * wear)
    mix(c, np.asarray(tint) * 0.5, line(rough(p, 40, seed + 4), 0.05) * smooth(0.0, 0.3, noise(p, 9, seed + 5)) * 0.35)
    return c


def stripe(c, h, middle, along, p):
    """Reflective tape: silver between two yellow bands, cracked and dirty."""
    d = abs(h - middle)
    mix(c, [0.93, 0.80, 0.10], smooth(0.0350, 0.0335, d))
    mix(c, [0.74, 0.75, 0.72], smooth(0.0175, 0.016, d))
    mix(c, [0.42, 0.33, 0.12], line(d - 0.0345, 0.003) * 0.7 + line(d - 0.0170, 0.0022) * 0.5)
    mix(c, [0.38, 0.27, 0.13], smooth(0.10, 0.40, rough(p, 17, 201)) * smooth(0.037, 0.034, d) * 0.5)


def splash(c, target, x, y, marks):
    for name, at, high, turn, flip in marks:
        stamp(c, target, name, x, y, at, high * 1.25, turn, flip, 0.95, 0.80)


def paint_coat(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    m = k == "coat"
    q, c = p[m], duck(p[m], x[m], p[m, 1], 1)
    h, z, ahead = q[:, 1], q[:, 2], q[:, 0] > -0.05
    a = np.arctan2(z, q[:, 0] + 0.055)
    arc = a * 0.2
    # Bagging over the belt, pulls from the braces, sweeping folds to the armpits.
    crease(c, np.sin(h * 150 + 2.5 * np.sin(a * 4 + 1) + 5 * noise(q, 9, 2)) * smooth(0.80, 0.70, h), 0.34, 0.12)
    crease(c, np.sin(a * 9 + 16 * h * np.sign(z) + 5 * noise(q, 7, 3)) * smooth(0.74, 0.82, h), 0.26, 0.11)
    c *= (1 - 0.38 * smooth(0.13, 0.22, abs(z)) * smooth(0.78, 0.90, h) - 0.35 * smooth(0.710, 0.690, h))[:, None]
    stripe(c, h + 0.006 * np.sin(a * 5), 0.772, arc, q)
    # Seams: placket, chest yoke, back and flanks.
    for w in (0.020, -0.020, 0.0):
        thread(c, np.where(ahead & (h < 0.92), z - w, 1), h)
    thread(c, np.where(abs(z) > 0.12, q[:, 0] + 0.05, 1), h)
    # Brown shoulder yoke, its edge worn ragged.
    edge = h - (1.005 + 0.012 * np.cos(a * 2)) + 0.006 * noise(q, 40, 9)
    yoke = hide(q, [0.36, 0.22, 0.11], 21, 0.35)
    c += (yoke - c) * smooth(-0.002, 0.002, edge)[:, None]
    mix(c, [0.18, 0.09, 0.04], line(edge, 0.005) * 0.8)
    thread(c, edge - 0.009, arc)
    # What the open coat shows: a dark shirt and a grey-green throat.
    gap = smooth(0.003, -0.003, abs(z) - body.opening(h)) * ahead * smooth(0.900, 0.910, h)
    shirt = np.tile([0.17, 0.12, 0.09], (len(q), 1)) * (1 + 0.6 * rough(q, 30, 11))[:, None]
    throat = kit.skin(q, 12, 0.3) * 0.55
    shirt += (throat - shirt) * (smooth(1.00, 1.04, h + 0.1 * abs(z)))[:, None]
    c += (shirt - c) * gap[:, None]
    # The flaps of the collar throw a shadow.
    under = abs(z) - body.flap(h + 0.022)
    c *= (1 - 0.55 * smooth(0.022, 0.002, under) * (under > -0.05) * ahead * smooth(0.885, 0.915, h) * smooth(1.09, 1.06, h))[:, None]
    # A burnt hole over his right hip.
    hole = np.hypot((np.abs(a - 1.38) * 0.2) / 0.020, (h - 0.835) / 0.036) + 0.5 * noise(q, 40, 13)
    mix(c, [0.34, 0.14, 0.05], smooth(1.35, 1.0, hole) * 0.9)
    mix(c, [0.07, 0.035, 0.03], smooth(1.0, 0.85, hole))
    front, back = np.where(ahead, -z, 9), np.where(ahead, 9, z)
    splash(c, target, front, h, [("chest", (-0.062, 0.90), 0.165, 0, False), ("belly", (-0.055, 0.775), 0.12, 0, False), ("lap", (0.058, 0.885), 0.17, 0, False), ("belly", (0.055, 0.74), 0.09, 0, True), ("sleeve", (-0.165, 0.80), 0.13, 0.2, False), ("chest", (0.175, 0.86), 0.13, 0.1, True)])
    splash(c, target, back, h, [("chest", (0.02, 0.93), 0.17, 0.15, False), ("thigh", (-0.06, 0.82), 0.12, 0, True), ("sleeve", (0.16, 0.86), 0.15, 0, False), ("knee", (-0.17, 0.93), 0.13, 0.2, False), ("shin", (0.06, 0.73), 0.08, 0, False)])
    s.colour[m] = c

    m = k == "skirt"
    q, c = p[m], duck(p[m], x[m], p[m, 1], 31)
    low, h, z = s.grid[m, 1], q[:, 1], q[:, 2]
    a = np.arctan2(z, q[:, 0] + 0.045)
    crease(c, np.sin(6 * a + 0.8 + 3 * noise(q, 8, 32)), 0.32, 0.12)
    crease(c, np.sin(a * 23 + 5 * noise(q, 9, 33)) * smooth(0.6, 0.05, low), 0.30, 0.10)
    c *= (1 - 0.45 * smooth(0.22, 0.0, low))[:, None]
    rim = (1 - low) * 0.165
    d = abs(rim - 0.048)
    mix(c, [0.72, 0.73, 0.68], smooth(0.0125, 0.011, d) * 0.92)
    mix(c, [0.93, 0.78, 0.12], (smooth(0.021, 0.0195, d) - smooth(0.0125, 0.011, d)) * 0.8)
    mix(c, [0.38, 0.25, 0.10], smooth(0.02, 0.40, rough(q, 15, 34)) * smooth(0.022, 0.019, d) * 0.65)
    thread(c, rim - 0.013, x[m])
    mix(c, [0.42, 0.20, 0.07], smooth(0.007, 0.001, rim + 0.012 * noise(q, 110, 35)) * 0.85)
    front, back = np.where(q[:, 0] > -0.045, -z, 9), np.where(q[:, 0] > -0.045, 9, z)
    splash(c, target, front, h, [("thigh", (0.13, 0.55), 0.09, 0, False), ("shin", (-0.09, 0.53), 0.07, 0, False), ("hem", (0.05, 0.52), 0.05, 0.2, False), ("knee", (-0.20, 0.56), 0.10, 0, False)])
    splash(c, target, back, h, [("thigh", (0.05, 0.55), 0.11, 0, False), ("knee", (-0.14, 0.56), 0.12, 0, False)])
    s.colour[m] = c
    m = k == "lining"
    c = np.array([0.24, 0.13, 0.05]) * (1 + 0.5 * rough(p[m], 20, 41))[:, None]
    mix(c, [0.30, 0.03, 0.03], smooth(-0.15, 0.15, rough(p[m], 9, 42)) * 0.8)
    s.colour[m] = c

    m = np.isin(k, ("lapel", "collar"))
    q, (across, along) = p[m], s.grid[m].T
    lap = k[m] == "lapel"
    c = duck(q, x[m], y[m], 52)
    # Golden canvas, rubbed brown towards the nape and along the edges.
    worn = np.where(lap, smooth(0.16, 0.0, across + 0.10 * noise(q, 40, 53)), 0.75) + 0.6 * smooth(0.20, 0.42, rough(q, 16, 55))
    c += (hide(q, [0.42, 0.27, 0.13], 51, 0.4) - c) * np.clip(worn, 0, 0.85)[:, None]
    crease(c, np.sin(across * 14 + along * 5 + 5 * noise(q, 12, 56)), 0.24, 0.10)
    rim = np.where(lap, (0.88 - along) * 0.115, (0.88 - along) * 0.085)
    thread(c, rim - 0.012, across * 0.3)
    mix(c, [0.45, 0.27, 0.12], smooth(0.011, 0.007, rim) * 0.7)
    mix(c, [0.13, 0.07, 0.04], smooth(0.003, 0.0, rim) * 0.8)
    # Broken zip: dark tape with bright teeth along the opening.
    zip_ = np.where(lap, (along - 0.13) * 0.115, 1)
    mix(c, [0.08, 0.06, 0.05], smooth(0.0135, 0.0115, abs(zip_ - 0.006)) * 0.92)
    mix(c, [0.80, 0.76, 0.68], line(zip_ - 0.006, 0.0100) * (((across * 0.24 / 0.0095) % 1) < 0.52))
    snap = np.hypot((across - 0.30) * 0.24, (along - 0.62) * 0.115)
    mix(c, [0.30, 0.17, 0.09], lap * smooth(0.0095, 0.0075, snap))
    mix(c, [0.50, 0.38, 0.26], lap * smooth(0.005, 0.002, snap) * 0.5)
    c *= (1 - 0.5 * ~lap * smooth(0.36, 0.14, along))[:, None]
    mix(c, [0.36, 0.05, 0.035], smooth(0.30, 0.42, rough(q, 22, 54)) * 0.7)
    s.colour[m] = c

    m = k == "strap"
    q, (across, along) = p[m], s.grid[m].T
    c = hide(q, [0.135, 0.13, 0.135], 61, 0.30)
    d = abs(across - 0.5) * 0.095
    thread(c, d - 0.0225, y[m])
    c *= (1 - 0.5 * smooth(0.028, 0.034, d))[:, None]
    # Keepers and doubled webbing near the buckles.
    for spot in (0.135, 0.245):
        mix(c, [0.05, 0.045, 0.05], line(along - spot, 0.010) * 0.8)
        mix(c, [0.32, 0.30, 0.30], line(along - spot - 0.008, 0.005) * 0.6)
    mix(c, [0.33, 0.05, 0.04], smooth(0.30, 0.45, rough(q, 16, 62)) * 0.7)
    s.colour[m] = c

    m = k == "belt"
    q, along = p[m], s.grid[m, 1]
    c = hide(q, [0.235, 0.145, 0.095], 71, 0.35)
    a = np.arctan2(q[:, 2], q[:, 0] + 0.045) * 0.215
    for h in (0.6405, 0.6815):
        thread(c, q[:, 1] - h, a)
    for t in np.arange(0.075, 0.2, 0.026):
        mix(c, [0.05, 0.03, 0.02], smooth(0.0050, 0.0035, np.hypot(a + t, q[:, 1] - 0.661)))
    c *= (1 - 0.45 * np.maximum(smooth(0.637, 0.631, q[:, 1]), smooth(0.686, 0.691, q[:, 1])))[:, None]
    s.colour[m] = c

    m = k == "metal"
    q = p[m]
    c = np.tile([0.40, 0.40, 0.42], (len(q), 1)) * (1 + 0.35 * rough(q, 60, 81))[:, None]
    mix(c, [0.80, 0.82, 0.88], smooth(0.10, 0.7, s.n[m, 1]) * 0.5)
    mix(c, [0.20, 0.16, 0.15], smooth(0.0, -0.8, s.n[m, 1]) * 0.7)
    mix(c, [0.45, 0.22, 0.10], smooth(0.18, 0.42, rough(q, 45, 82)) * 0.6)
    s.colour[m] = c

    # Pouches wear the two bags of the picture.
    m = k == "pouch"
    for number in np.unique(s.number[m]):
        t = s.number == number
        q = p[t]
        middle = (q.min(0) + q.max(0)) / 2
        n = middle * [1, 0, 1] - [-0.045, 0, 0]
        n /= np.linalg.norm(n)
        side = np.array([-n[2], 0, n[0]])
        u, v = (q - middle) @ side, q[:, 1] - middle[1]
        u, v = u / abs(u).max(), v / abs(v).max()
        box = (401, 884, 501, 999) if middle[2] < 0.13 and middle[2] > 0 else (315, 897, 394, 993)
        px = (box[0] + box[2]) / 2 - u * (box[2] - box[0]) * 0.46
        py = (box[1] + box[3]) / 2 - v * (box[3] - box[1]) * 0.47
        c = tone(sample(target, px - 0.5, py - 0.5), 1.12)
        rubbed = hide(q, [0.36, 0.22, 0.14], 91, 0.4)
        flat = smooth(0.35, 0.65, s.n[t] @ n)
        s.colour[t] = rubbed * 0.85 + (c - rubbed * 0.85) * flat[:, None]


def paint_limbs(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    for s_ in (1, -1):
        mine = np.sign(p[:, 2]) == s_
        m = (k == "sleeve") & mine
        q, (across, along) = p[m], s.grid[m].T
        c = duck(q, x[m], y[m], 101 + s_)
        turn = body.turned(s_, across)  # 0 ahead, 0.25 outside
        turn = (turn + 0.5) % 1 - 0.5
        wide, long = x[m].max(), y[m].max()
        way = turn * wide
        d = along * long
        crease(c, np.sin(d * 78 + 3 * np.sin(turn * 9 + 1) + 13 * noise(q, 9, 102)) * smooth(0.40, 0.75, along), 0.30, 0.14)
        crease(c, np.sin(d * 40 + turn * 14 + 5 * noise(q, 7, 103)), 0.20, 0.09)
        c *= (1 - 0.42 * smooth(0.12, 0.42, abs(turn - 0.25 + (turn < -0.25))) - 0.4 * smooth(0.93, 1.0, along))[:, None]
        thread(c, np.where(abs(turn) > 0.02, 1, turn * wide), d)
        # The yoke runs out over the shoulder to a frayed edge.
        edge = along - 0.335 - 0.05 * np.cos((turn - 0.15) * 6.3) + 0.03 * noise(q, 30, 104)
        c += (hide(q, [0.36, 0.22, 0.11], 21, 0.35) - c) * smooth(0.004, -0.004, edge)[:, None]
        mix(c, [0.16, 0.08, 0.04], line(edge, 0.012) * 0.85)
        thread(c, (edge + 0.022) * long, way)
        # Raw flesh in the tear.
        around, row, half, tall = body.TEAR[s_]
        side_, up_ = (turn - around) / half, (row - along * 10) / tall
        angle = np.arctan2(side_ / (0.75 + 0.25 * up_ / np.maximum(np.hypot(side_, up_), 1e-6)), up_)
        r = np.hypot(side_ / (0.75 + 0.25 * np.cos(angle)), up_) / (body.ragged(angle) * 1.02)
        flesh = np.array([0.42, 0.10, 0.075]) * (1 + 0.9 * rough(q * [1, 0.45, 1], 26, 105))[:, None]
        mix(flesh, [0.50, 0.42, 0.33], smooth(0.10, 0.40, rough(q, 15, 106)) * 0.65)
        mix(flesh, [0.13, 0.02, 0.02], smooth(0.35, 0.95, r) * 0.85)
        c += (flesh - c) * smooth(1.0, 0.94, r)[:, None]
        mix(c, [0.40, 0.05, 0.035], smooth(1.55, 1.0, r + 0.6 * noise(q, 26, 107)) * smooth(0.98, 1.02, r) * 0.85)
        splash(c, target, np.where(turn > -0.4, -way * s_, 9), long - d, [("sleeve", (-0.005, long * 0.42), 0.20, 0, s_ < 0), ("knee", (-wide * 0.35, long * 0.30), 0.13, 0.2, False), ("cuff", (-wide * 0.10, long * 0.12), 0.05, 0, False), ("shin", (wide * 0.22, long * 0.34), 0.10, 0.3, False), ("chest", (-wide * 0.2, long * 0.52), 0.12, 0.3, False)])
        s.colour[m] = c

    m = k == "tear"
    q, c = p[m], duck(p[m], x[m], y[m], 111)
    along = s.grid[m, 1]
    mix(c, [0.50, 0.17, 0.06], smooth(0.30, 0.60, along + 0.3 * noise(q, 60, 113)) * 0.8)
    mix(c, [0.93, 0.78, 0.48], smooth(0.10, 0.35, noise(q, 150, 114)) * line(along - 0.52, 0.10) * 0.7)
    mix(c, [0.34, 0.03, 0.03], smooth(0.62, 0.85, along + 0.2 * noise(q, 50, 112)))
    s.colour[m] = c

    m = k == "cuff"
    q, along = p[m], s.grid[m, 1]
    c = np.tile([0.50, 0.475, 0.335], (len(q), 1)) * (1 + 0.24 * rough(q, 20, 121) + 0.10 * noise(q, 160, 122))[:, None]
    crease(c, np.sin(along * 20 + 8 * noise(q, 10, 123)) * smooth(0.15, 0.3, along) * smooth(0.65, 0.5, along), 0.22, 0.08)
    out = (along > 0.17) & (along < 0.72)
    thread(c, np.where(out, (along - 0.25) * 0.24, 1), x[m])
    thread(c, np.where(out, (along - 0.58) * 0.24, 1), x[m])
    mix(c, [0.30, 0.20, 0.12], smooth(0.05, 0.40, rough(q, 12, 124)) * 0.55)
    mix(c, [0.42, 0.05, 0.04], smooth(0.56, 0.70, along + 0.35 * noise(q, 26, 125)) * 0.75)
    c *= (1 - 0.7 * smooth(0.74, 0.84, along) - 0.4 * smooth(0.10, 0.02, along))[:, None]
    s.colour[m] = c

    m = np.isin(k, ("hand", "finger"))
    q, along = p[m], s.grid[m, 1]
    c = np.tile([0.565, 0.575, 0.455], (len(q), 1)) * (1 + 0.20 * rough(q, 20, 131) + 0.08 * noise(q, 150, 136))[:, None]
    mix(c, [0.38, 0.40, 0.31], smooth(0.05, 0.4, rough(q, 12, 137)) * 0.55)
    finger, out = k[m] == "finger", s.n[m, 2] * np.sign(q[:, 2])
    # Swollen veins over the back of the hand, blood up to the knuckles.
    cords = np.sin(q[:, 0] * 210 + 5 * noise(q, 10, 132)) * ~finger * smooth(0.25, 0.5, along)
    mix(c, [0.72, 0.72, 0.58], smooth(0.45, 1.0, cords) * 0.45)
    mix(c, [0.30, 0.27, 0.22], smooth(-0.2, -1.0, cords) * 0.45)
    red = np.where(finger, smooth(0.30, 1.0, along + 0.9 * noise(q, 30, 133)) * 0.8, smooth(0.10, 0.36, rough(q, 17, 134)) * 0.9 + smooth(0.70, 0.95, along) * 0.5)
    mix(c, [0.50, 0.13, 0.11], red * 0.8)
    for at in (0.30, 0.55):
        mix(c, [0.27, 0.07, 0.06], finger * line(along - at + 0.10 * noise(q, 60, 135), 0.030) * smooth(-0.1, 0.25, noise(q, 70, 138)) * 0.45)
        mix(c, [0.70, 0.40, 0.33], finger * smooth(0.12, 0.0, abs(along - at)) * smooth(0.0, 0.8, out) * 0.32)
    c *= (1 - 0.35 * finger * smooth(0.16, 0.0, along) - 0.6 * ~finger * smooth(0.30, 0.05, along))[:, None]
    nail = finger * smooth(0.55, 0.75, out) * smooth(0.66, 0.69, along) * smooth(0.92, 0.88, along)
    mix(c, [0.22, 0.05, 0.05], finger * smooth(0.1, 0.4, out) * smooth(0.62, 0.67, along) * 0.55)
    mix(c, [0.66, 0.56, 0.42], nail * 0.9)
    s.colour[m] = c

    for s_ in (1, -1):
        mine = np.sign(p[:, 2]) == s_
        m = np.isin(k, ("leg",)) & mine
        q, along = p[m], s.grid[m, 1]
        c = duck(q, x[m], y[m], 141 + s_)
        h = q[:, 1]
        mid = np.interp(h, body.LEG[::-1, 1], body.LEG[::-1, 2])
        a = np.arctan2(q[:, 2] * s_ - mid, q[:, 0])  # 0 ahead, a quarter outside
        crease(c, np.sin(h * 70 + 2.6 * np.sin(a * 2 + 1) + 12 * noise(q, 8, 142)) * smooth(0.38, 0.27, h), 0.26, 0.13)
        crease(c, np.sin(h * 38 + a * 3 + 5 * noise(q, 6, 143)), 0.22, 0.10)
        c *= (1 - 0.45 * smooth(0.9, 2.4, abs(a - np.pi / 2 + (a < -np.pi / 2) * 2 * np.pi)) - 0.35 * smooth(0.50, 0.56, h) - 0.2 * smooth(0.255, 0.225, h))[:, None]
        for seam in (0.52, 2.45):
            thread(c, np.where(abs(a - seam) < 0.4, (a - seam) * 0.125, 1), h)
        # Grey patch down the outer thigh.
        patch = np.maximum((abs(a - 1.42) - 0.55) * 0.125, abs(h - 0.375) - 0.105) + 0.004 * noise(q, 30, 144)
        grey = np.tile([0.36, 0.37, 0.285], (len(q), 1)) * (1 + 0.32 * rough(q, 20, 145) + 0.1 * noise(q, 150, 146))[:, None]
        c += (grey - c) * smooth(0.0015, -0.0015, patch)[:, None]
        mix(c, [0.15, 0.10, 0.06], line(patch, 0.004) * 0.7)
        thread(c, patch + 0.008, h + a * 0.12)
        front, outer, behind = (np.where(cond, v, 9) for cond, v in ((abs(a) < 1.0, -s_ * (a * 0.125)), (abs(a - np.pi / 2) < 0.9, (a - np.pi / 2) * 0.125), (abs(a) > 2.2, q[:, 2] - mid * s_)))
        splash(c, target, front, h, [("thigh", (0.02 * s_, 0.415), 0.125, 0, s_ > 0), ("shin", (-0.03 * s_, 0.285), 0.10, 0, False), ("knee", (0.05 * s_, 0.33), 0.12, 0, False)])
        splash(c, target, outer, h, [("shin", (0.03, 0.29), 0.08, 0, False), ("knee", (-0.04, 0.45), 0.10, 0, False)])
        splash(c, target, behind, h, [("thigh", (0.0, 0.40), 0.13, 0, False), ("chest", (0.05, 0.30), 0.12, 0, False)])
        s.colour[m] = c

    m = k == "roll"
    q, along, c = p[m], s.grid[m, 1], duck(p[m], x[m], y[m], 151)
    # Height over the hem: the closing disc below shares the grid.
    lift = q[:, 1] - 0.19 - 0.016 * np.clip(q[:, 0] / 0.14, -1, 1)
    turn = np.arctan2(q[:, 2] - np.sign(q[:, 2]) * 0.26, q[:, 0])
    crease(c, np.sin(turn * 7 + lift * 45 + 8 * noise(q, 11, 152)), 0.26, 0.10)
    c *= (1 - 0.35 * smooth(0.040, 0.060, lift) - 0.25 * smooth(0.0, -0.02, lift))[:, None]
    thread(c, lift + 0.004, x[m])
    mix(c, [0.40, 0.06, 0.035], smooth(0.10, 0.30, rough(q, 21, 153)) * 0.8)
    mix(c, [0.44, 0.08, 0.04], smooth(0.012, 0.0, lift + 0.02 * noise(q, 22, 156)) * 0.6)
    mix(c, [0.14, 0.07, 0.04], smooth(0.12, 0.38, rough(q, 11, 154)) * 0.7)
    c *= (1 - 0.30 * smooth(-0.6, -0.95, s.n[m, 1]))[:, None]
    s.colour[m] = c

    m = np.isin(k, ("boot", "sole"))
    q = p[m]
    side, h, leather = np.sign(q[:, 2]), q[:, 1], k[m] == "boot"
    d = q - np.column_stack([np.full(len(q), -0.004), np.zeros(len(q)), side * 0.272])
    ahead, over = d[:, 0] * 0.99 + d[:, 2] * side * 0.14, -d[:, 0] * 0.14 + d[:, 2] * side * 0.99
    c = hide(q, [0.33, 0.20, 0.13], 161, 0.8)
    # Scuffed round toe cap, dark in every fold and low down.
    toe = smooth(0.075, 0.095, ahead - 0.05 + 0.35 * abs(over))
    mix(c, [0.70, 0.47, 0.32], toe * smooth(0.25, 0.9, s.n[m, 1] + 0.5 * noise(q, 22, 162)) * 0.75)
    thread(c, np.where(leather & (h > 0.05), ahead - 0.135 + 0.35 * abs(over), 1), over)
    mix(c, [0.11, 0.055, 0.035], leather * line(ahead - 0.127 + 0.35 * abs(over), 0.010) * 0.95)
    tongue = leather * (ahead > 0.02) * (ahead < 0.128) * smooth(0.044, 0.041, abs(over)) * (h > 0.09)
    c *= (1 - 0.35 * tongue)[:, None]
    mix(c, [0.10, 0.05, 0.03], leather * (ahead > 0.02) * (ahead < 0.128) * line(abs(over) - 0.043, 0.005) * (h > 0.09) * 0.85)
    # Laces cross the tongue between brass eyes.
    beat = (h * 1.0 - 0.9 * ahead) / 0.030
    lace = np.minimum(abs((beat + abs(over) * 9) % 1 - 0.5), abs((beat - abs(over) * 9) % 1 - 0.5))
    mix(c, [0.66, 0.50, 0.32], tongue * smooth(0.13, 0.07, lace) * 0.9)
    # Deep breaks over the instep and the ankle, fine cracks everywhere.
    bend = np.sin(ahead * 95 - h * 60 + 7 * noise(q, 13, 163)) * smooth(0.16, 0.10, ahead) * smooth(0.02, 0.06, ahead)
    ankle = np.sin(h * 170 + 7 * noise(q, 12, 166)) * smooth(0.12, 0.15, h) * smooth(0.06, 0.0, ahead)
    crease(c, np.where(leather, np.where(ahead > 0.04, bend, ankle), 0), 0.66, 0.30)
    mix(c, [0.10, 0.05, 0.035], leather * line(rough(q, 26, 167), 0.045) * smooth(-0.1, 0.25, noise(q, 10, 168)) * 0.75)
    thread(c, np.where(leather & (h > 0.055) & (h < 0.2), ahead + 0.062 + 0.35 * (0.14 - h), 1), h)
    c *= (1 - 0.5 * leather * smooth(0.075, 0.045, h) - 0.5 * leather * smooth(0.20, 0.23, h))[:, None]
    mix(c, [0.36, 0.05, 0.04], leather * smooth(0.12, 0.34, rough(q, 14, 164)) * 0.75)
    # Lugged sole with a heel.
    sole = np.array([0.30, 0.185, 0.125]) * (1 + 0.5 * rough(q, 26, 165))[:, None]
    lug = (abs(ahead / 0.034 % 1 - 0.5) < 0.20) | ((ahead > -0.055) & (ahead < -0.015))
    mix(sole, [0.045, 0.03, 0.025], lug * smooth(0.034, 0.029, h) * 0.95)
    mix(sole, [0.50, 0.33, 0.22], line(h - 0.040, 0.008) * 0.5)
    mix(sole, [0.08, 0.05, 0.04], line(h - 0.029, 0.003) * 0.8)
    s.colour[m] = np.where(leather[:, None], c, sole)

    m = k == "neck"
    q = p[m]
    c = kit.skin(q, 171, 0.2) * 0.62
    mix(c, [0.36, 0.06, 0.05], smooth(0.0, 0.35, rough(q, 20, 172)) * 0.7)
    s.colour[m] = c
    m = k == "stub"
    c = np.array([0.42, 0.03, 0.04]) * (1 + 0.9 * rough(p[m], 45, 181))[:, None]
    # The thigh bone in the open hip is no wider than the others.
    q, hip = p[m], (abs(p[m, 1] - 0.505) < 0.07) & (abs(p[m, 2]) < 0.24)
    way = np.column_stack([np.full(len(q), 0.05), np.full(len(q), -1.0), np.sign(q[:, 2]) * 0.25]) / np.sqrt(1.065)
    d = q - np.column_stack([np.full(len(q), -0.030), np.full(len(q), 0.505), np.sign(q[:, 2]) * 0.124])
    across = np.linalg.norm(d - (d * way).sum(1)[:, None] * way, axis=1)
    bone = np.where(hip, smooth(0.034, 0.030, across), smooth(0.955, 0.965, s.grid[m, 1]))
    mix(c, [0.78, 0.66, 0.52], bone * 0.85)
    mix(c, [0.20, 0.01, 0.015], np.where(hip, line(across - 0.036, 0.008), 0) * 0.8)
    s.colour[m] = c


def paint_face(u, target, fine):
    """The picture's near half on both sides, for any point of the upright head."""
    z, h = abs(u[:, 2]), u[:, 1]
    at = warp(FACE, np.column_stack([np.minimum(z, 0.1), np.clip(h, 0.008, 0.29)]))
    c = tone(sample(target, at[:, 0] - 0.5, at[:, 1] - 0.5), 1.30)
    # The sunset on his cheek is light, not skin.
    red = smooth(0.10, 0.26, c[:, 0] - c[:, 1])
    c *= 1 + (np.array([0.88, 1.03, 1.02]) - 1) * (1 - red)[:, None]
    plain = kit.skin(u, 191) * [0.84, 0.90, 0.83]
    mix(plain, [0.50, 0.12, 0.10], smooth(0.12, 0.40, rough(u, 15, 192)) * 0.8)
    away = np.maximum(smooth(0.078, 0.096, z + 0.010 * noise(u, 40, 193)), smooth(0.030, 0.0, u[:, 0]))
    away = np.maximum(away, smooth(0.016, 0.006, h))
    c += (plain * 0.88 - c) * away[:, None]
    # His left cheek is cleaner than his right.
    left = smooth(0.0, -0.02, u[:, 2]) * smooth(0.16, 0.18, h) * smooth(0.235, 0.215, h) * smooth(0.02, 0.10, rough(u, 18, 194))
    c += (plain - c) * (left * 0.6)[:, None]
    front = u[:, 0] > 0.0
    # Sockets: the game draws the burning eye over this ground.
    slant = h - EYE[0] - 0.22 * (z - EYE[1])
    mix(c, [0.10, 0.012, 0.015], smooth(1.25, 0.95, np.hypot((z - EYE[1]) / 0.024, slant / 0.0125)) * front * 0.9)
    mix(c, [0.95, 0.07, 0.04], smooth(1.0, 0.8, np.hypot((z - EYE[1]) / 0.0195, slant / 0.0088)) * front)
    ring = body.mouth(u[:, 2] / MOUTH[1], (h - MOUTH[0]) / MOUTH[2])
    if fine:
        # Throat, tongue, gums, torn lips: the teeth are modelled.
        v = (h - MOUTH[0]) / MOUTH[2]
        mix(c, [0.44, 0.13, 0.12], line(ring - 1.05 + 0.25 * noise(u, 45, 195), 0.17) * front * 0.42)
        mix(c, [0.075, 0.010, 0.014], smooth(1.0, 0.90, ring) * front)
        mix(c, [0.36, 0.05, 0.05], smooth(1.0, 0.92, ring) * smooth(0.70, 0.86, ring) * front * 0.9)
        tongue = smooth(1.0, 0.70, np.hypot(u[:, 2] / 0.032, (v + 0.36) / 0.42)) * front
        mix(c, [0.42, 0.10, 0.10], tongue * 0.95)
        mix(c, [0.20, 0.03, 0.04], tongue * line(u[:, 2], 0.004) * 0.6)
    c *= (1 - 0.42 * smooth(0.272, 0.292, h))[:, None]
    return c


def scuffed(p, tint, seed):
    """Chipped red lacquer with grey showing through."""
    c = np.tile(np.asarray(tint, float), (len(p), 1)) * (1 + 0.30 * rough(p, 16, seed) + 0.08 * noise(p, 120, seed))[:, None]
    mix(c, [0.30, 0.045, 0.035], smooth(0.05, 0.4, rough(p, 10, seed + 2)) * 0.7)
    chips = smooth(0.13, 0.17, rough(p * [1.6, 1, 1.6], 30, seed + 4)) * smooth(-0.16, 0.08, noise(p, 9, seed + 5))
    mix(c, [0.24, 0.06, 0.05], smooth(0.07, 0.12, rough(p * [1.6, 1, 1.6], 30, seed + 4)) * smooth(-0.16, 0.08, noise(p, 9, seed + 5)) * 0.8)
    mix(c, [0.56, 0.50, 0.49], chips * 0.85)
    # Long scratches down to the metal.
    mix(c, [0.58, 0.46, 0.45], line(noise(p * [0.35, 2.2, 0.35], 34, seed + 9), 0.020) * smooth(0.10, 0.22, noise(p, 11, seed + 10)) * 0.8)
    mix(c, [0.16, 0.05, 0.05], smooth(0.24, 0.34, rough(p, 50, seed + 7)) * 0.6)
    return c


def paint_head(s, target):
    p, k = s.p, s.kind
    u = body.upright(p)
    m = k == "head"
    s.colour[m] = paint_face(u[m], target, True)
    m = k == "ear"
    q = u[m]
    c = kit.skin(q, 201) * [0.86, 0.90, 0.84]
    inner = np.hypot((q[:, 0] + 0.022) / 0.014, (q[:, 1] - 0.205) / 0.026)
    mix(c, [0.30, 0.13, 0.11], smooth(1.0, 0.5, inner) * 0.8)
    mix(c, [0.50, 0.12, 0.10], smooth(0.1, 0.4, rough(q, 25, 202)) * 0.7)
    s.colour[m] = c
    m = k == "tooth"
    c = np.array([0.88, 0.78, 0.56]) * (1 + 0.3 * noise(p[m], 90, 211))[:, None]
    mix(c, [0.46, 0.20, 0.10], smooth(0.45, 0.0, s.grid[m, 1]) * 0.85)
    s.colour[m] = c

    m = np.isin(k, ("lock", "scalp"))
    q, (across, along) = p[m], s.metres[m].T
    lock = k[m] == "lock"
    strand = np.where(lock, np.sin(s.grid[m, 0] * 2 * np.pi * 9 + along * 30 + 9 * noise(q, 40, 221)), np.sin(across * 320 + 6 * noise(q, 14, 222)))
    c = np.tile([0.205, 0.125, 0.085], (m.sum(), 1))
    mix(c, [0.36, 0.23, 0.15], smooth(0.1, 1, strand) * 0.55)
    mix(c, [0.09, 0.055, 0.04], smooth(0.0, -0.9, strand) * 0.55)
    c *= np.where(lock, 0.62 + 0.38 * ((s.number[m] * 0.618) % 1), 0.5)[:, None]
    c *= (0.55 + 0.45 * smooth(0.29, 0.22, u[m, 1]))[:, None]
    s.colour[m] = c

    m = k == "dome"
    q = u[m]
    c = scuffed(q, [0.52, 0.085, 0.07], 231)
    up = q[:, 1] - body.BRIM[1]
    turn = np.arctan2(q[:, 2] / 0.146, (q[:, 0] - body.BRIM[0]) / 0.158)
    c *= (1 - 0.55 * smooth(0.022, 0.0, up))[:, None]
    # Grooves beside the ridges.
    for z in (0, 0.074, -0.074):
        c *= (1 - 0.5 * smooth(0.024, 0.012, abs(q[:, 2] - z)))[:, None]
    # The yellow badge of the picture on both flanks, turned round to the back a little.
    way = (abs(turn) - 1.62) * 0.15
    near = (abs(way) < 0.050) & (up > 0.012) & (up < 0.135)
    px = np.interp(way[near], [-0.046, 0.046], [355, 299])
    py = np.interp(up[near], [0.014, 0.133], [289, 183])
    badge = tone(sample(target, px - 0.5, py - 0.5), 1.10)
    shape = np.maximum(abs(way[near]) / 0.044, np.maximum((up[near] - 0.128 + 0.5 * np.maximum(0, abs(way[near]) - 0.018)) / 0.03 + 1, (0.02 - up[near]) / 0.03 + 1))
    c[near] += (badge - c[near]) * smooth(1.02, 0.97, shape)[:, None]
    s.colour[m] = c

    m = np.isin(k, ("ridge", "brim"))
    q = u[m]
    c = scuffed(q, [0.52, 0.075, 0.06], 241)
    ridge = k[m] == "ridge"
    crown = np.where(ridge, smooth(0.35, 0.95, s.n[m, 1]), line(s.grid[m, 1] - 0.55, 0.22))
    mix(c, [0.70, 0.24, 0.17], crown * 0.30)
    # Rubbed through to grey metal along the edges.
    mix(c, [0.60, 0.54, 0.52], smooth(0.35, 0.95, crown) * smooth(0.02, 0.16, rough(q, 34, 247)) * 0.75)
    under = ~ridge & (s.grid[m, 1] < 0.40)
    c *= (1 - 0.62 * under)[:, None]
    inner = np.hypot((q[:, 0] - body.BRIM[0]) / 0.21, q[:, 2] / 0.198)
    c *= (1 - 0.40 * ~ridge * ~under * smooth(0.86, 0.74, inner))[:, None]
    s.colour[m] = c

    m = k == "shield"
    q = u[m]
    at = warp(PLATE, np.column_stack([q[:, 2], q[:, 1] - body.BRIM[1]]))
    c = tone(sample(target, at[:, 0] - 0.5, at[:, 1] - 0.5), 1.15)
    mix(c, [0.95, 0.93, 0.86], smooth(0.36, 0.50, c[:, 1]))
    flat = (s.grid[m, 1] > 0.22).astype(float)
    s.colour[m] = np.array([0.30, 0.05, 0.04]) * (1 - flat[:, None]) + c * flat[:, None]
    m = k == "loop"
    s.colour[m] = hide(u[m], [0.44, 0.17, 0.09], 251, 0.5)


def finish(c, kind):
    """The game's flat midday light eats contrast."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    return np.clip((grey + (c - grey) * 1.04 - 0.40) * 1.08 + 0.40, 0, 1)


def take_over(s, source, target, lod):
    """Coarse surfaces sit off LOD0's: hand them its finished colour. Face and plate are painted again on their flat planes."""
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(source["k"], names)
        if not rows.any():
            continue
        _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.03]).query(np.c_[s.p[rows], s.n[rows] * 0.03], k=6 if lod == 1 else 16)
        s.colour[rows] = source["c"][pool][pick].mean(1)
    s.colour[s.kind == "scalp"] *= 0.6
    s.colour[s.kind == "stub"] = [0.42, 0.05, 0.04]
    u = body.upright(s.p)
    m = s.kind == "head"
    s.colour[m] = finish(paint_face(u[m], target, False), s.kind[m])
    m = s.kind == "shield"
    at = warp(PLATE, np.column_stack([u[m, 2], u[m, 1] - body.BRIM[1]]))
    s.colour[m] = finish(tone(sample(target, at[:, 0] - 0.5, at[:, 1] - 0.5), 1.2), s.kind[m])
    mix(s.colour, [0.95, 0.93, 0.86], smooth(0.36, 0.50, s.colour[:, 1]) * m)


def surface(lod):
    size = SIZE[lod]
    sculpted = body.sculpt(lod)
    points, faces, uv, weights, names, _, _ = sculpted
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
    s = kit.Spot(sculpted, uv, size)
    saved = CACHE / "inf.firefighter.paint.npz"
    if lod == 0:
        paint_coat(s, target)
        paint_limbs(s, target)
        paint_head(s, target)
        s.colour = finish(s.colour, s.kind)
        # What only shows inside a cuff is no outside to a coarser body.
        kind = np.where(np.isin(s.kind, ("cuff", "roll")) & (s.grid[:, 1] > 0.75), "lining", s.kind)
        kind = np.where((s.kind == "brim") & (s.grid[:, 1] < 0.40), "lining", kind)
        # Nor is the coat under the braces, the belt and the bags.
        gear = np.isin(s.kind, ("strap", "belt", "pouch", "metal", "lapel", "collar"))
        near, _ = cKDTree(s.p[gear][::3]).query(s.p, distance_upper_bound=0.03)
        kind = np.where(np.isin(s.kind, ("coat", "skirt")) & np.isfinite(near), "lining", kind)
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
    (CACHE / f"inf.firefighter.finish.lod{lod}.json").write_text(json.dumps(dict(normals=kit.shading(sculpted[0]).tolist())))
    order = np.argsort(-weights, axis=1)[:, :4]
    top = np.take_along_axis(weights, order, 1)
    state.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=order, weights=top / top.sum(1, keepdims=True))
    return state
