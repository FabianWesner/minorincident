"""The infected barbecue dad on the infected butcher's body: only what differs from him is modelled and painted here.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.bbq-dad/figure.py

The two share one rig, the butcher's being 1.32 times as large. Everything is drawn in the butcher's measures and
scaled at the end. Trunk, sleeves with their tears, collar, straps, arms, hands, wounds, weights and the paint tools
are his (a kept copy, donor/); head, hair, shorts, bare legs, sandals, the torn apron and all colours are new. stage.sh runs every step.
"""

import importlib.util
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE / "donor"))
import sculpt as body  # noqa: E402

_spec = importlib.util.spec_from_file_location("butcher_paint", HERE / "donor/paint.py")
paint = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(paint)
kit, lofts = paint.kit, body.lofts
smooth, tube, ends, spline, oval, SIDE = body.smooth, body.tube, body.ends, body.spline, body.oval, body.SIDE
mix, line, noise, rough, crease, thread, picture = paint.mix, paint.line, paint.noise, paint.rough, paint.crease, paint.thread, paint.picture

ID, SCALE = "inf.bbq-dad", 1.181 / 1.558
WEB = ROOT / "public/assets/models/skinned"

# ---------------------------------------------------------------- shape: tables
body.LARGE = 1.84
# The head stands on its neck, so collar and chest show below the chin. infectedLandmarks.json moves along.
body.JUT = np.array([0.035, -0.030, 0])
# A short, wide head.
WIDE = np.array([1.0, 0.92, 1.09])
_tipped, _upright = body.tipped, body.upright
body.tipped = lambda p: _tipped(np.asarray(p, float) * WIDE)
body.upright = lambda p: _upright(p) / WIDE
body.MOUTH = MOUTH = (0.121, 0.051, 0.037)
EYE = body.EYE
SKULL = np.array([  # height over the chin, back, front, half width
    (0.000, -0.04, 0.070, 0.050), (0.014, -0.080, 0.098, 0.080), (0.034, -0.100, 0.106, 0.103), (0.054, -0.11, 0.107, 0.116), (0.072, -0.118, 0.106, 0.123),
    (0.088, -0.124, 0.104, 0.127), (0.105, -0.128, 0.102, 0.129), (0.122, -0.130, 0.100, 0.130), (0.139, -0.132, 0.099, 0.130), (0.156, -0.134, 0.098, 0.129),
    (0.172, -0.134, 0.096, 0.128), (0.188, -0.134, 0.093, 0.126), (0.206, -0.134, 0.089, 0.123), (0.226, -0.134, 0.087, 0.120), (0.250, -0.124, 0.092, 0.114), (0.310, -0.085, 0.074, 0.084),
])
SKULL[:, 3] *= np.interp(SKULL[:, 0], [0, 0.05, 0.12, 0.22, 0.31], [1.02, 1.10, 1.11, 1.07, 1.05])
# Heavy jowls: this much wider from the cheekbones down. The mouth keeps its width.
JOWL = [0, 0.05, 0.12, 0.20, 0.25], [1.13, 1.13, 1.09, 1.02, 1.0]
LEAN = SKULL[:, [0, 3]].copy()
SKULL[:, 3] *= np.interp(SKULL[:, 0], *JOWL)


def narrowed(z, h):
    """Where a point beside the mouth would lie on the leaner face the picture is fitted to."""
    lean = np.interp(h, LEAN[:, 0], LEAN[:, 1])
    share = (lean - 0.066) / np.maximum(lean * np.interp(h, *JOWL) - 0.066, 0.01)
    return np.sign(z) * np.where(abs(z) > 0.066, 0.066 + (abs(z) - 0.066) * np.clip(share, 0.3, 1), abs(z))


# A barrel belly over a short hem.
body.TRUNK[:, 2] += np.interp(body.TRUNK[:, 0], [0.7, 0.98, 1.2, 1.32, 1.42, 1.52], [0.02, 0.085, 0.085, 0.085, 0.060, 0.010])
body.TRUNK[:, 3] += np.interp(body.TRUNK[:, 0], [0.80, 0.98, 1.20, 1.35, 1.50, 1.60, 1.66, 1.71], [0.095, 0.120, 0.085, 0.045, 0.045, 0.070, 0.080, 0.05])
# It hangs round over the belt, and the back bows a little.
body.TRUNK[:, 2] += np.interp(body.TRUNK[:, 0], [0.80, 0.90, 1.01, 1.15, 1.32, 1.42], [0.0, 0.072, 0.118, 0.092, 0.022, 0])
body.TRUNK[:, 3] += np.interp(body.TRUNK[:, 0], [0.80, 0.91, 1.01, 1.15, 1.35], [-0.030, 0.034, 0.064, 0.042, 0])
body.TRUNK[:, 1] -= np.interp(body.TRUNK[:, 0], [0.80, 0.91, 1.05, 1.21, 1.45], [-0.030, 0.015, 0.035, 0.030, 0])
body.BIB = 1.462
body.HEM = HEM = 0.845
body.EDGE = np.array([(0.35, 0.88), (0.60, 0.92), (0.82, 0.98), (0.94, 1.03), (1.01, 1.04), (1.09, 1.01), (1.15, 0.77), (1.21, 0.65), (1.28, 0.60), (1.34, 0.56), (1.462, 0.55)])
# A plain frayed hem in place of the rolled cuff.
body.CUFF = np.array([(0.139, 1.303, 0.709, 0.214, 0.192), (0.156, 1.280, 0.728, 0.232, 0.210), (0.163, 1.270, 0.737, 0.222, 0.200), (0.130, 1.318, 0.698, 0.165, 0.147)])
body.SLEEVE = np.delete(body.SLEEVE, 1, 0)
body.SLEEVE[:4, 1] -= [0.045, 0.050, 0.030, 0.012]
# Flat over the shoulder, so the straps lie free, and wide at the mouth. It ends well above the elbow.
body.SLEEVE[:, 3:] *= np.array([0.74, 0.88, 0.95, 0.98, 1.0, 1.02, 1.06, 1.10])[:, None]
# Massive shoulders in one slope from the collar to the elbow, over a hunched upper back.
body.SLEEVE[:, 1] += [0.050, 0.006, -0.012, 0.000, 0.004, 0, 0, 0]
body.SLEEVE[:, 2] += [0, 0.020, 0.034, 0.034, 0.022, 0.010, 0, 0]
body.SLEEVE[:, 3:] *= np.array([1.10, 1.13, 1.13, 1.11, 1.07, 1.03, 1.0, 1.0])[:, None]
body.SLEEVE[:3, 4] *= [1.22, 0.96, 0.91]
body.TRUNK[:, 3] += np.interp(body.TRUNK[:, 0], [1.25, 1.42, 1.58, 1.71], [0, 0.030, 0.035, 0.010])
body.TRUNK[:, 1] -= np.interp(body.TRUNK[:, 0], [1.25, 1.45, 1.60, 1.71], [0, 0.030, 0.050, 0.020])
SHORT = np.array([0.070, 1.392, 0.622])
_far = body.SLEEVE[-1, :3].copy()
_run = np.linspace(0, 1, 8)
body.SLEEVE[:, :3] += np.multiply.outer(_run**1.3, SHORT - _far)
body.SLEEVE[0, 2] = 0.250
body.CUFF[:, :3] += SHORT - _far
body.CUFF[:, 3:] *= 1.07
body.SLEEVE[2:, 3:] *= 1.05
UPPER = np.array([(0.100, 1.390, 0.585, 0.172, 0.164), (0.128, 1.342, 0.645, 0.172, 0.164)])
body.FORE = np.vstack([UPPER, body.FORE[1:3], body.FORE[4:]])
body.FORE[2:4, 3:] *= 1.05
_fore = body.fore_weights


def fore_weights(rows):
    """The bare piece over the elbow belongs to the upper arm."""
    up, fore, grip = _fore(rows)
    down = (rows - body.ELBOW) @ ((body.ELBOW - body.SHOULDER) / np.linalg.norm(body.ELBOW - body.SHOULDER))
    more = np.maximum(up, smooth(0.00, -0.10, down))
    left = (1 - more) / np.maximum(1 - up, 1e-6)
    return more, fore * left, grip * left


body.fore_weights = fore_weights
# The larger rip of each sleeve is open: a curled edge round raw flesh.
body.TEAR = {1: (0.125, 2.75, 0.088, 1.05), -1: (0.120, 2.85, 0.075, 0.85)}
body.FLAP = ([0, 0.16, 0.42, 0.68, 0.84, 1], [0.090, 0.165, 0.200, 0.205, 0.140, 0.030])
lofts.DENSITY |= {"apron": 2.1, "short": 1.0, "calf": 1.0, "foot": 1.6, "toe": 1.3, "slab": 0.9, "band": 1.2, "pocket": 1.1, "seat": 0.5, "scalp": 0.7, "lock": 0.85, "sleeve": 1.25, "tear": 1.3, "cuff": 1.3, "beard": 1.5, "hand": 1.6, "finger": 1.7, "lapel": 1.4, "strap": 1.4}


# ---------------------------------------------------------------- head
def mouth(u, v):
    """1 on the edge of the opening, square-cornered."""
    return (abs(np.asarray(u)) ** 2.8 + abs(np.asarray(v)) ** 2.8) ** (1 / 2.8)


def head(g, lod):
    rows, turn = SKULL, np.radians([0, 7, 14, 21, 29, 38, 51, 74, 118])
    if lod:
        rows = rows[[0, 4, 11, 15]] if lod == 1 else rows[[1, 9, 15]]
        turn = np.radians([0, 28, 60, 110] if lod == 1 else [32, 105])
    turn = np.r_[turn, 2 * np.pi - turn[::-1]] if lod == 2 else np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        mid = back + (front - back) * 0.42
        x = mid + np.where(c > 0, abs(c) ** 0.80 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.93
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            # A bulbous nose, a heavy frown, full cheeks and a chin that juts under the roar.
            x = x + 0.033 * bump(0, 0.186, 0.028, 0.018) + 0.020 * bump(0, 0.212, 0.014, 0.018) + 0.024 * bump(0.029, 0.180, 0.014, 0.014)
            x += 0.024 * bump(0.045, 0.250, 0.036, 0.013) + 0.014 * bump(0.080, 0.176, 0.026, 0.024) + 0.008 * bump(0.0, 0.246, 0.012, 0.012)
            x -= 0.017 * bump(EYE[1], EYE[0], 0.026, 0.014)
            x += 0.012 * bump(0, 0.036, 0.050, 0.020)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            # The teeth stand just behind the lips, the throat lies deep.
            x += face * (0.015 * np.exp(-(((ring - 1.24) / 0.20) ** 2)) - 0.013 * smooth(1.05, 0.88, ring) - 0.036 * smooth(0.72, 0.30, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z]))
    grid = np.array(grid)
    g.crown("head", ends(grid, True, False))
    if lod:
        return
    for side in (-1, 1):
        # Grown on to the cheek in front, standing off behind: a rolled rim, a deep bowl, the lobe drawn in below.
        a = np.arange(8) * 2 * np.pi / 8
        c, n = np.cos(a), np.sin(a)
        lobe = 1 - 0.38 * smooth(-0.1, -1.0, n) + 0.10 * smooth(0.2, 0.9, n)
        off = 0.004 + 0.015 * (1 + c)
        ring = lambda k, out, ahead=0.0, up=0.0: np.column_stack([-0.010 + ahead - c * 0.028 * k * lobe - 0.013 * n * k, 0.194 + up + n * 0.047 * k, side * (0.129 + out)])
        g.crown("ear", ends(np.array([ring(0.72, np.full(8, -0.016), 0.004), ring(1.0, off), ring(0.80, off + 0.008), ring(0.50, off * 0.45 + 0.001, 0.006, 0.003)]), False), away=(-0.015, 0.199, 0))


def beard(g):
    """Short bristles thicken the jaw from ear to ear: small tufts, no two alike, that stand off the skin."""
    n = 45
    i = np.arange(n)
    turn = np.radians(np.linspace(-98, 98, n) + 1.0 * np.sin(i * 2.6))
    root = np.interp(abs(np.degrees(turn)), [0, 25, 55, 80, 98], [0.040, 0.044, 0.070, 0.112, 0.158])
    c, s = np.cos(turn), np.sin(turn)
    back, front, wide = (np.interp(root, SKULL[:, 0], SKULL[:, k]) for k in (1, 2, 3))
    mid = back + (front - back) * 0.42
    skin = np.column_stack([mid + np.where(c > 0, abs(c) ** 0.80 * (front - mid), c * (mid - back)) + 0.010 * (abs(turn) < 0.6), root, wide * np.sign(s) * abs(s) ** 0.93])
    out = np.column_stack([c, np.zeros(n), s])
    tuft = np.where(i % 2, 0.35 + 0.65 * np.sin(i * 1.7) ** 2, 0) + 0.30 * np.sin(i * 0.8)
    long = (0.016 + 0.009 * tuft) * (1 - 0.45 * smooth(60, 98, abs(np.degrees(turn))))
    low = skin + out * (0.004 + 0.004 * tuft)[:, None] - np.outer(long, [0, 1.0, 0])
    g.crown("beard", np.array([skin + out * 0.002 + [0, 0.012, 0], low, low - out * 0.024 + [0, 0.011, 0]]), closed=False, away=(-0.02, 0.10, 0))


# ---------------------------------------------------------------- hair
WHORL = np.array([-0.020, 0.208, 0.0])


def scalp(turn, rise, lift=0.0):
    """Surface of the hair: bearing (0 ahead, his right positive) and rise over the ears, in degrees."""
    t, r = np.radians(turn), np.radians(rise)
    c, s = np.cos(t), np.sin(t)
    deep, down = np.where(c > 0, 0.122, 0.160), np.where(np.asarray(rise) < 0, 0.170, 0.150)
    return WHORL + np.stack([np.cos(r) * c * (deep + lift), np.sin(r) * (down + lift), np.cos(r) * s * (0.150 + lift)], -1)


def hairline(turn):
    a = abs((np.asarray(turn, float) + 180) % 360 - 180)
    return np.interp(a, [0, 30, 55, 72, 92, 112, 180], [33, 32, 28, 17, 10, -34, -52])


# From: bearing, rise; to: bearing, rise, distance off the head; half width, bow sideways.
LOCKS = [
    # The fringe falls from the parting on his left over the brow to his right.
    ((-34, 60), (62, 19, 0.044), 0.052, 0.16), ((-26, 72), (86, 28, 0.066), 0.054, 0.18), ((-38, 50), (38, 22, 0.026), 0.042, 0.12), ((-40, 44), (10, 24, 0.020), 0.034, 0.05), ((-14, 80), (104, 46, 0.080), 0.052, 0.14),
    ((-46, 56), (-58, 12, 0.026), 0.038, -0.05), ((-40, 68), (-80, 22, 0.044), 0.044, -0.08),
    # The crown is swept to his right and back in curls of uneven length.
    ((20, 58), (58, 58, 0.110), 0.050, 0.45), ((-24, 60), (24, 74, 0.080), 0.052, 0.45), ((44, 60), (84, 46, 0.118), 0.050, 0.40), ((-58, 58), (-30, 80, 0.060), 0.050, 0.40), ((74, 56), (112, 48, 0.084), 0.050, 0.35),
    ((-88, 60), (-104, 66, 0.074), 0.050, 0.35), ((116, 62), (146, 44, 0.112), 0.052, 0.3), ((-20, 74), (120, 74, 0.124), 0.054, 0.4), ((176, 64), (190, 44, 0.082), 0.054, 0.2), ((-134, 60), (-150, 48, 0.106), 0.052, 0.2),
    # Swept back and down over the ears.
    ((58, 46), (92, 27, 0.036), 0.034, 0.06), ((74, 52), (116, 30, 0.062), 0.036, 0.06), ((108, 42), (138, 8, 0.050), 0.036, 0.05), ((112, 50), (146, 24, 0.066), 0.038, 0.05),
    ((-60, 46), (-92, 25, 0.034), 0.034, -0.06), ((-76, 50), (-118, 26, 0.060), 0.036, -0.06), ((-108, 42), (-138, 8, 0.050), 0.036, -0.05), ((-114, 48), (-148, 22, 0.064), 0.038, -0.05),
    ((160, 48), (182, 14, 0.066), 0.056, 0.0),
    # The nape.
    ((118, 16), (130, 0, 0.044), 0.026, 0.10), ((136, 14), (156, -6, 0.050), 0.032, 0.16), ((176, 12), (188, -8, 0.052), 0.033, 0.12),
    ((-118, 16), (-130, 0, 0.044), 0.026, -0.10), ((-136, 14), (-156, -6, 0.050), 0.032, -0.16),
    ((140, -4), (147, -30, 0.026), 0.033, 0.12), ((163, -6), (169, -40, 0.030), 0.033, 0.10), ((184, -4), (187, -36, 0.036), 0.033, -0.08), ((-157, -6), (-164, -42, 0.028), 0.033, -0.10), ((-137, -4), (-143, -28, 0.028), 0.033, -0.12),
    ((122, -2), (128, -26, 0.022), 0.030, 0.10), ((-122, -2), (-128, -26, 0.022), 0.030, -0.10),
    # Wisps before the ears.
    ((56, 30), (66, 0, 0.012), 0.020, 0.0), ((-56, 30), (-66, -2, 0.012), 0.020, 0.0),
]
FAR = (1, 4, 12)
# Far away every lock is one spike of three faces, so the outline stays a shock of hair. Empty: FAR's locks instead.
SPIKES = ((), (0, 1, 4, 5, 7, 8, 9, 10, 12, 13, 14, 16), (7, 11))


def hair(g, lod):
    n, m = ((13, 4), (6, 3), (4, 3))[lod]
    turn = np.arange(n) * 360 / n + (180 / n if lod else 0)
    low = hairline(turn)
    full = (0.0, 0.012 if SPIKES[1] else 0.026, 0.040)[lod]
    rows = [scalp(turn, low + (90 - low) * t, full * (0.5 + t) + 0.006 * np.sin(turn * 0.12) * (1 - t) * (lod == 0)) for t in np.linspace(0, 1, m)]
    if lod == 2:
        # Few locks out here: the hood itself is ragged.
        rows[1] += (rows[1] - WHORL) * np.array([0.10, 0.27, 0.0, 0.14])[:, None]
        rows[2] = rows[2] + [-0.030, 0.035, 0.030]
    # The edge dives into the skin.
    rows = [scalp(turn, low - 3, -0.026 if lod == 0 else 0.004), *rows]
    if lod == 2 and SPIKES[2]:
        rows = [rows[0], *rows[2:]]
    g.crown("scalp", np.array(rows), away=WHORL)
    if lod == 2 and not SPIKES[2]:
        return
    for i, ((a0, r0), (a1, r1, off), width, bow) in enumerate(LOCKS):
        if lod and i not in (SPIKES[lod] or FAR):
            continue
        t = np.linspace(0, 1, 5 if not lod else 3)
        k = t**1.15
        p = scalp(a0 + (a1 - a0) * k, r0 + (r1 - r0) * k + 14 * np.sin(np.pi * t) * (abs(a1 - a0) > 60), -0.010 + 0.022 * np.sin(np.pi * np.minimum(t * 1.2, 1)) + off * t**2.2)
        out = np.gradient(p, axis=0)
        up = p - WHORL
        side = np.cross(out[2 if not lod else 1], up[2 if not lod else 1])
        side /= np.linalg.norm(side)
        p = p + np.multiply.outer(np.sin(np.pi * t) * bow * width + 0.40 * width * t**3 * np.sin(i * 2.4), side)
        if SPIKES[lod]:
            tip = p[-1] + (p[-1] - WHORL) * (0.05 if lod == 1 else 0.34)
            g.crown("lock", np.array([tube([(*(p[1] - (p[1] - WHORL) * 0.22), width * (0.7 + 0.45 * lod), width * 0.5 * (1 + lod)), (*tip, 0.01, 0.01)], 3, side, -np.pi / 2)[0], [tip] * 3]))
            continue
        q = spline(p, 3 if lod else 5 if width < 0.034 else 6)
        s = np.linspace(0, 1, len(q))
        size = width * (np.interp(s, [0, 0.2, 0.45, 0.7, 0.88, 1], [0.72, 1.10, 1.20, 0.94, 0.52, 0.02]) if not lod else np.array([1.3, 1.2, 0.05]))
        g.crown("lock", tube(np.column_stack([q, size, size * 0.62]), 3, side, -np.pi / 2))


# ---------------------------------------------------------------- shirt and apron
def shirt(g, lod):
    n = (18, 7, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    rows = np.r_[HEM, 0.900, 0.980, 1.080, 1.200, 1.310, 1.410, 1.500, 1.600, 1.710] if not lod else np.array([HEM, 1.0, 1.41, 1.71] if lod == 1 else [HEM, 1.45, 1.71])
    grid = np.array([body.trunk(turn, y) for y in rows])
    if lod:
        grid[-1] = np.column_stack([-0.09 + 0.17 * np.cos(turn), np.full(n, 1.71) - 0.06 * np.cos(turn), 0.18 * np.sin(turn)])
        if lod == 2:
            # Flat behind the apron, which its few rows would else cut.
            grid[0, :, 0] -= 0.17 * (np.cos(turn) > 0.5)
    else:
        out = np.column_stack([np.cos(turn), np.zeros(n), np.sin(turn)])
        for i, y in enumerate(rows):
            low = smooth(1.05, 0.85, y)
            fold = 0.007 * np.sin(5 * turn + 7 * y + 0.7) + 0.006 * np.sin(8 * turn - 14 * y) + low * (0.012 * np.sin(6 * turn + 9 * y) + 0.008 * np.sin(11 * turn + 2))
            grid[i] += out * (fold * smooth(1.66, 1.5, y))[:, None]
        grid[0, :, 1] += 0.012 * np.sin(turn * 7 + 1) + 0.010 * np.sin(turn * 12)
        # Under the apron the belly keeps clear of it: the cloth sways back with the hind leg.
        ahead = np.angle(np.exp(1j * turn))
        for i, y in enumerate(rows):
            half = np.interp(y, body.EDGE[:, 0], body.EDGE[:, 1])
            grid[i, :, 0] -= 0.085 * smooth(half + 0.02, half - 0.25, abs(ahead)) * smooth(1.28, 0.94, y)
    g.add("shirt", grid, body.torso_weights(grid))
    if not lod:
        inner = np.array([(grid[0] - body.MIDDLE) * [1.0, 1, 1.0] + body.MIDDLE + [0, -0.004, 0], (grid[1] - body.MIDDLE) * [0.90, 1, 0.90] + body.MIDDLE])
        g.add("lining", inner, body.torso_weights(inner), inside=True)


BELLY = [1.0]  # 0 on the coarse bodies: their few rows would be drawn out too long, and nobody reads the letters there


def chest_share(p):
    """He bends below the letters on his bib, so no fold ever runs through them: his belly tips forward in one piece."""
    front = smooth(-0.32, 0.34, p[..., 0]) * BELLY[0]
    return smooth(0.92 - 0.24 * front, 1.26 - 0.28 * front, p[..., 1])


def torso_weights(grid, base=body.torso_weights):
    """The butcher's, with the bend moved down to the belt."""
    was, now = smooth(0.92, 1.26, grid[..., 1]), chest_share(grid)
    rest = (1 - now) / np.maximum(1 - was, 1e-6)
    return {k: now if k == "torso" else v * rest for k, v in base(grid).items()}


# Across (1 on his right) and the height of the hem there: torn up in two slits.
HEMLINE = np.array([(-1, 0.395), (-0.88, 0.365), (-0.79, 0.390), (-0.72, 0.560), (-0.62, 0.375), (-0.50, 0.385), (-0.38, 0.358), (-0.24, 0.392), (-0.08, 0.370), (0.14, 0.365), (0.35, 0.345), (0.475, 0.570), (0.60, 0.372), (0.71, 0.350), (0.83, 0.390), (1, 0.368)])


def apron_hem(k):
    return np.interp(k, HEMLINE[:, 0], HEMLINE[:, 1])


# How far the skirt goes along with a lifted thigh, and the heights where that fades: any more and it rides up over the letters.
# Beside the letters the corners go with it wholly.
RIDE, CORNER = (0.76, 0.92, 0.54, 0.82), (1.0, 0.86, 0.58, 0.86)


def apron_weights(grid, base=body.torso_weights):
    """In front of the shorts the cloth goes with the thigh behind it, as far as the shorts do there, and hangs down from the knee."""
    y, z = grid[..., 1], grid[..., 2]
    chest = chest_share(grid)
    inner, outer = (share * (1 - less * smooth(a, b, y)) for share, less, a, b in (RIDE, CORNER))
    leg = (inner + (outer - inner) * smooth(0.26, 0.46, abs(z))) * smooth(1.04, 0.88, y)
    # In the middle it hangs down between the knees when he squats.
    leg = leg * (1 - 0.14 * smooth(0.10, 0.24, grid[..., 0]) * smooth(0.20, 0.06, abs(z)))
    # The hem spans softly from one shin to the other.
    right, low = smooth(-0.24, 0.24, z), (0.485 - 0.20 * smooth(0.22, 0.05, abs(z))) * smooth(body.KNEE[1] + 0.14, body.KNEE[1] - 0.08, y)
    # Always less with the shin than with the thigh: the crawl sets his shins down by their own points.
    leg = (1 - chest) * leg
    return {"torso": chest, "hip": 1 - chest - leg, "legR": leg * right * (1 - low), "legL": leg * (1 - right) * (1 - low), "shinR": leg * right * low, "shinL": leg * (1 - right) * low}


def apron(g, lod, base=body.apron):
    if lod == 2:
        # A row at the belt goes with the hip as the shirt does, so the thighs only swing the skirt below it.
        k, rows = np.array([-1.0, 0, 1]), []
        for y, off in ((0.47, 0.05), (0.90, 0.055), (1.50, 0.030)):
            rows.append(body.trunk(k * np.interp(y, body.EDGE[:, 0], body.EDGE[:, 1]), np.full(3, y), off))
        rows = np.array(rows)
        g.add("apron", rows, apron_weights(rows), closed=False, away=(-0.05, 0.95, 0))
        return
    if lod:
        keep, body.torso_weights = body.torso_weights, apron_weights
        base(g, lod)
        body.torso_weights = keep
        return
    k = HEMLINE[:, 0]
    rows = []
    for v in (0.0, 0.14, 0.30, 0.44, 0.56, 0.70, 0.85, 1.0):
        low = apron_hem(k)
        # Rows even out above the slits.
        y = low + (body.BIB - low) * v
        y = y + (0.52 + (body.BIB - 0.52) * v - y) * smooth(0.15, 0.6, v)
        half = np.interp(y, body.EDGE[:, 0], body.EDGE[:, 1])
        p = body.trunk(k * half, y, 0.022)
        # Below the belly the cloth hangs down from its widest place.
        hang = smooth(0.95, 0.80, y)
        full = body.trunk(k * half, np.full(len(k), 0.93), 0.022)
        p[:, 0] += (full[:, 0] - p[:, 0]) * hang * 0.75 - 0.045 * smooth(0.64, 0.40, y) * smooth(1.0, 0.7, abs(k))
        wave = 0.012 * np.sin(k * 6.5 + 0.6) * smooth(0.55, 0.0, v) + 0.010 * np.sin(k * 11 + 1.4 + 3 * v) * smooth(0.6, 0.1, v)
        p[:, 0] += 0.044 * smooth(1.0, 0.78, y) * smooth(0.25, 0.75, abs(k)) * (1 - 0.8 * smooth(0.86, 1, abs(k)) * smooth(0.70, 0.90, y))
        p[:, 2] *= 1 + 0.06 * hang
        # Its sides fall back against the thighs, so no hollow opens behind them.
        p[:, 0] -= (0.055 + 0.020 * smooth(0.78, 0.60, y) - 0.050 * smooth(0.54, 0.40, y)) * hang * smooth(0.74, 1, abs(k))
        p[:, 0] += wave - 0.020 * np.exp(-(((y - 0.955) / 0.022) ** 2))
        rows.append(p)
    back = [-0.014, 0, 0]
    rows = np.array([rows[0] + back, *rows, rows[-1] + [-0.020, -0.002, 0]])
    rim = rows[:, [0, -1]] + (body.MIDDLE - rows[:, [0, -1]]) * [0.07, 0, 0.07]
    rows = np.concatenate([rim[:, :1], rows, rim[:, 1:]], 1)
    g.add("apron", rows, apron_weights(rows), closed=False, away=(-0.05, 0.95, 0))
    # The band lies on the shirt's own columns and moves with them, so no fold swallows it. Its ends run in under the apron.
    cloth = next(p["grid"] for p in g.pieces if p["name"] == "shirt")[:, 2:-2]
    out = cloth[2] - body.MIDDLE
    out[:, 1] = 0
    out /= np.linalg.norm(out, axis=1)[:, None]
    row = lambda y: np.array([[np.interp(y, cloth[1:5, i, 1], cloth[1:5, i, k]) for k in range(3)] for i in range(cloth.shape[1])])
    bare = np.r_[0.4, np.ones(cloth.shape[1] - 2), 0.4]
    # Higher towards the front, which sinks when he hunches: so it runs straight from his back into the apron's corners.
    sag = 0.080 * smooth(1.95, 1.0, abs(np.arctan2(out[:, 2], out[:, 0]))) + 0.004 * np.sin(np.arctan2(out[:, 2], out[:, 0]) * 3)
    tie = np.array([[q + n * (o * k) for q, n, k in zip(np.diagonal(np.array([row(1.012 + d + s) for s in sag]), axis1=0, axis2=1).T, out, bare)] for d, o in ((-0.026, -0.004), (-0.020, 0.020), (0.020, 0.020), (0.026, -0.004))])
    g.add("tie", tie, body.torso_weights(tie), closed=False, away=(-0.05, 1.03, 0))
    root = tie[1:3, tie.shape[1] // 2].mean(0) + [-0.010, 0, 0]
    for z, y in ((0.10, -0.05), (-0.09, -0.16)):
        end = root + [0.0 if y > -0.1 else -0.012, y, z]
        path = np.array([root + [0.004, 0, 0], (root + end) / 2 + [-0.024, 0.018 if y > -0.1 else 0, 0.01], end])
        grid = ends(tube(np.column_stack([path, [0.014, 0.034, 0.028], [0.012, 0.010, 0.006]]), 4, (0, 1.0, 0) if y > -0.1 else (0, 0, 1.0), np.pi / 4), False)
        g.add("tie", grid, body.torso_weights(grid))


def strap(g, s):
    """A broad strap from the bib over the shoulder to the strings, laid on whatever cloth lies outermost."""
    cloth = [p["grid"] for p in g.pieces if p["name"] == "shirt"] + [p["grid"][:4] for p in g.pieces if p["name"] == "sleeve"][-1 if s > 0 else 0:][:1]
    cloth = np.vstack([spread(c, 20) for c in cloth])
    # Seen from inside the chest: bearing from ahead (0) over the top to the back (180 degrees).
    heart, a = np.array([-0.08, 1.30]), np.radians([8, 26, 42, 57, 72, 88, 103, 118, 133, 151, 171, 190, 204, 218])
    z = s * np.interp(np.degrees(a), [0, 36, 80, 110, 218], [0.284, 0.291, 0.282, 0.252, 0.095])
    d = cloth[:, :2] - heart
    far, way = np.hypot(*d.T), np.arctan2(d[:, 1], d[:, 0]) % (2 * np.pi)

    def out(at, beside):
        near = (abs(np.angle(np.exp(1j * (way - at)))) < 0.025) & (abs(cloth[:, 2] - beside) < 0.012)
        return far[near].max() if near.any() else np.nan

    half, rows = 0.046, []
    for at, beside in zip(a, z):
        r = np.array([out(at, beside + k * half) for k in (-1, 0, 1)])
        r = np.where(np.isnan(r), np.nanmax(r), r)
        rows.append(np.maximum(r, r.mean()))
    rows = np.array(rows)
    # Taut over the dip between chest and sleeve; down the back it lies on the shirt.
    rows[1:8] = np.maximum(rows[1:8], (rows[:7] + rows[2:9]) / 2)
    grid = []
    for at, beside, r in zip(a, z, rows):
        # Bent double, the back stretches more than the strap's few rows.
        up = 0.016 + 0.012 * smooth(np.radians(140), np.radians(175), at) + 0.010 * np.exp(-((np.degrees(at) - 95) / 25) ** 2)
        p = lambda k, lift: np.array([*(heart + np.array([np.cos(at), np.sin(at)]) * (np.interp(k, [-1, 0, 1], r) + lift)), beside + k * half])
        grid.append([p(-1.04, -0.012), p(-1, up), p(1, up), p(1.04, -0.012)])
    grid = np.array(grid)
    g.add("strap", grid, body.torso_weights(grid), closed=False, away=(-0.10, 1.35, 0))


def spread(grid, n=6):
    """Points all over a grid."""
    t = np.linspace(0, 1, n, endpoint=False)
    a, b = grid[:-1], grid[1:]
    rows = np.concatenate([a + (b - a) * k for k in t])
    turned = np.roll(rows, -1, 1)
    return np.concatenate([rows + (turned - rows) * k for k in t]).reshape(-1, 3)


def sleeve(g, s, lod, base=body.sleeve):
    base(g, s, lod)
    if lod:
        return
    # The worn hem grows out of the sleeve's own last ring, soft and uneven, torn up here and there, then goes back up inside to the arm, so no daylight shows between.
    g.pieces = [p for p in g.pieces if p["name"] != "cuff" or np.sign(p["grid"][..., 2].mean()) != s]
    end = next(p for p in reversed(g.pieces) if p["name"] == "sleeve")["grid"][-1, :12]
    end = np.stack([end, (end + np.roll(end, -1, 0)) / 2], 1).reshape(-1, 3)
    middle, down = end.mean(0), (body.CUFF[2] - body.CUFF[0])[:3] * [1, 1, s]
    down /= np.linalg.norm(down)
    out = end - middle
    i = np.arange(24)
    torn = 0.042 + 0.010 * np.sin(i * 0.9 + s) + 0.008 * np.sin(i * 2.4 + 1) + 0.030 * np.isin(i, (4, 5, 13, 19)) - 0.026 * np.isin(i, (2, 9, 16, 22))
    rows = np.array([end, end + out * (0.020 - 0.05 * (torn > 0.06))[:, None] + np.outer(torn, down), middle + out * 0.42 - down * 0.02])
    g.add("cuff", rows[:2], body.limb(rows[:2], s))
    g.add("lining", rows[1:], body.limb(rows[1:], s), inside=True)
    # Loose threads hang from it.
    for j, long in ((1, 0.075), (7, 0.055), (11, 0.085), (17, 0.060)):
        root = rows[1, j] - down * 0.012
        tip = root + down * long + [0.010 * np.sin(j), 0, 0.010 * np.cos(j)]
        path = np.array([(*root, 0.0070, 0.0070), (*((root + tip) / 2 + down * 0.012), 0.0050, 0.0050)])
        grid = ends(tube(path, 3, (1, 0, 0)), False)
        grid[-1] = tip
        g.add("cuff", grid, {k: np.full(3, v.mean()) for k, v in body.limb(np.array([[root]]), s).items()})


# ---------------------------------------------------------------- shorts, calves, sandals
SHORTS = np.array([  # x, y, z, half depth, half width
    (-0.020, 0.880, 0.190, 0.215, 0.185), (-0.004, 0.770, 0.236, 0.244, 0.212), (0.022, 0.640, 0.284, 0.254, 0.228), (0.037, 0.530, 0.318, 0.246, 0.222), (0.040, 0.474, 0.334, 0.216, 0.196),
    (0.040, 0.484, 0.334, 0.244, 0.222), (0.036, 0.408, 0.352, 0.242, 0.220), (0.036, 0.420, 0.350, 0.150, 0.138),
])
SHORTS[:, 2] += [0.02, 0.035, 0.050, 0.055, 0.050, 0.050, 0.045, 0.045]
SHORTS[:, 3:] *= np.array([1.05, 1.12, 1.19, 1.20, 1.14, 1.13, 1.13, 1.10])[:, None]
SHORTS[:, 2] += 0.018
SHORTS[:, 4] *= 1.09
# They balloon over the thigh and are gathered by the turn-up.
SHORTS[:, 2] += [0.0, 0.018, 0.030, 0.022, 0.0, 0.0, 0.0, 0.0]
SHORTS[:, 3] += [0.010, 0.035, 0.048, 0.034, -0.010, -0.012, -0.012, -0.012]
SHORTS[:, 4] += [0.005, 0.026, 0.040, 0.028, -0.010, -0.012, -0.012, -0.012]


def longer(y):
    """Below the seat the legs of the shorts are a fifth longer than drawn above."""
    return y - 0.20 * np.maximum(0.77 - y, 0)


def drawn(y):
    return y + np.maximum(0.77 - y, 0) * (1 - 1 / 1.20)


SHORTS[:, 1] = longer(SHORTS[:, 1])
CALF = np.array([(0.030, 0.490, 0.355, 0.134, 0.125), (0.000, 0.330, 0.382, 0.130, 0.120), (-0.020, 0.200, 0.400, 0.103, 0.095), (-0.020, 0.140, 0.404, 0.112, 0.092)])
# A broad stance: the bare legs stand further out than the rig's.
CALF[:, 2] += 0.034
CALF[:, 3:] *= 1.18
body.FOOT = body.FOOT + [0, 0, 0.034]


def leg_weights(side):
    def weights(p):
        y = p[:, :, 1]
        hip = 0.75 * smooth(0.66, 0.88, y)
        low = smooth(body.KNEE[1] + 0.12, body.KNEE[1] - 0.12, y)
        foot = smooth(0.29, 0.17, y)
        return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: (1 - hip) * low * (1 - foot), "foot" + side: (1 - hip) * low * foot}
    return weights


def covered(p, s):
    """1 on the front of the shorts that the apron hides. The turn-up goes with the shin."""
    return smooth(0.05, 0.16, p[..., 0]) * smooth(0.62, 0.48, p[..., 2] * s) * smooth(0.40, 0.54, p[..., 1])


def leg(g, s, lod):
    side, n = SIDE[s], (12, 5, 4)[lod]
    weights = leg_weights(side)
    rows = SHORTS if not lod else SHORTS[[0, 2, 6]] if lod == 1 else SHORTS[[1, 6]]
    if lod:
        # The stuffed pockets are part of the outline: the leg itself swells out here.
        rows = rows + [[0, 0, 0.030, 0.030, 0.055], [0, 0, 0.030, 0.012, 0.050], [0, 0, 0, 0, 0]] if lod == 1 else rows + [[-0.050, 0.090, 0, -0.030, 0.045], [0, 0, 0, 0, 0]]  # Widest at the hip, clear of the flat skirt.
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if not lod:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, 5):
            k = 0.030 * np.sin(2 * t + 1.7 * i + 2 * s) + 0.026 * np.sin(3 * t - 2.1 * i)
            grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
            grid[i, :, 1] += 0.014 * np.sin(t + 2.4 * i + s) * smooth(1, 4, i)
        # What the apron covers stays well behind it, so no thigh comes through in a long step.
        # Beside the apron the thigh keeps its full round, up under the shirt.
        y, over = grid[..., 1], grid[..., 2] * s
        front = smooth(0.0, 0.75, np.cos(t)) * smooth(0.70, 0.48, over)
        middle = smooth(0.3, 0.8, np.cos(t)) * smooth(0.60, 0.40, over)
        grid[..., 0] -= (0.105 * front + 0.17 * middle * smooth(0.50, 0.65, y)) * smooth(0.40, 0.56, y)
        for i in range(5, 8):
            grid[i, :, 1] += 0.007 * np.sin(2 * t + s)
        grid = ends(grid, False)
        # Cloth under cloth: there the shorts move as the apron over them does, so neither comes through the other.
        own, over, share = weights(grid), apron_weights(grid), covered(grid, s)
        g.add("short", grid, {k: own.get(k, 0) * (1 - share) + over.get(k, 0) * share for k in {**own, **over}})
        pocket(g, s, weights)
    else:
        if lod == 1:
            grid = ends(grid, False)
        g.add("short", grid, weights(grid))
    rows = CALF if not lod else CALF[[0, 2]]
    grid = tube(rows * [1, 1, s, 1, 1], (8, 4, 3)[lod], (1, 0, 0))
    g.add("calf", grid, weights(grid))
    sandal(g, s, side, lod)


def pocket(g, s, weights):
    """A cargo pocket with a flap on the outside of the thigh."""
    def at(a, y, off):
        x, z, deep, wide = (np.interp(-y, -SHORTS[:5, 1], SHORTS[:5, k]) for k in (0, 2, 3, 4))
        return np.array([x + (deep + off) * np.sin(a), y, s * (z + (wide + off) * np.cos(a))])
    # Stuffed full: it swells out of its seams, and the flap lies over it with its lower corners curling off.
    turn = np.array([-1.04, -0.86, -0.35, 0.35, 0.86, 1.04])
    round_ = np.array([0, 0.45, 1, 1, 0.45, 0])
    for name, half, heights, lifts in (
        ("bag", 0.50, (0.520, 0.556, 0.630, 0.720), (-0.010, 0.036, 0.056, 0.040)),
        ("flap", 0.54, (0.680, 0.686, 0.745, 0.768), (0.030, 0.080, 0.048, -0.010)),
    ):
        rows = []
        for h, lift in zip(heights, lifts):
            swell = np.maximum(round_, 0.62 * (name == "flap") * (round_ > 0))
            sag = 0.012 * np.cos(turn * 1.4) * (name == "flap") * (h < 0.69)
            rows.append([at(0.12 + a * half, longer(h) - d, -0.012 + (lift + 0.012) * k) for a, k, d in zip(turn, swell, np.broadcast_to(sag, 6))])
        rows = np.array(rows)
        g.add("pocket", rows, weights(rows), closed=False, away=(0, 0.60, s * 0.27))


FOOT = np.array([  # ahead, half width, top
    (-0.195, 0.066, 0.140), (-0.080, 0.104, 0.226), (0.040, 0.114, 0.218), (0.130, 0.130, 0.178), (0.215, 0.140, 0.138), (0.285, 0.118, 0.102),
])
FLOOR = 0.058
# Across (from the big toe out), root and tip ahead, radius.
TOES = [(-0.086, 0.225, 0.345, 0.045), (-0.025, 0.235, 0.345, 0.032), (0.024, 0.230, 0.328, 0.030), (0.068, 0.215, 0.302, 0.028), (0.107, 0.190, 0.268, 0.026)]


def frame(s):
    a = body.SPLAY
    return body.FOOT * [1, 1, s], np.array([np.cos(a), 0, s * np.sin(a)]), np.array([-np.sin(a), 0, s * np.cos(a)])


def slab(n, y, back, toe, half, s, start=0.0):
    """Outline of the sandal: round, broad at the ball, a little cut in on the inside."""
    centre, ahead, over = frame(s)
    c, z = oval(n, 2.5, start)
    along = (toe + back) / 2 + c * (toe - back) / 2
    width = half * (0.84 + 0.20 * smooth(-0.06, 0.20, along) - 0.05 * (z < 0) * np.exp(-(((along - 0.02) / 0.08) ** 2)))
    return centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width, over) + [0, y, 0]


BIG = np.array([1.25, 1.13, 1.27])


def sandal(g, s, side, lod):
    """Drawn at the size of the tables, then grown round the ankle: his feet are huge."""
    first = len(g.pieces)
    small_sandal(g, s, side, lod)
    for piece in g.pieces[first:]:
        piece["grid"] = frame(s)[0] + (piece["grid"] - frame(s)[0]) * BIG


def ungrown(q):
    middle = frame(1)[0] * np.column_stack([np.ones((len(q), 2)), np.sign(q[:, 2])])
    return middle + (q - middle) / BIG


def small_sandal(g, s, side, lod):
    joint = {"foot" + side: 1}
    centre, ahead, over = frame(s)
    if lod:
        n = 4
        k = np.pi / n
        rows = [slab(n, 0, -0.225, 0.370, 0.172, s, k), slab(n, 0.10, -0.215, 0.350, 0.160, s, k), slab(n, 0.215, -0.17, 0.06, 0.11, s, k)]
        g.add("foot", ends(np.array(rows if lod == 1 else rows[::2]), True, lod == 1), joint)
        return
    n = 10
    rows = [slab(n, 0.0, -0.225, 0.365, 0.166, s), slab(n, 0.050, -0.232, 0.376, 0.173, s), slab(n, FLOOR + 0.004, -0.222, 0.364, 0.164, s)]
    g.add("slab", ends(np.array(rows)), joint)
    t = np.arange(8) * 2 * np.pi / 8
    ring = lambda a, w, top, lift=0.0: centre + ahead * a + np.multiply.outer(np.cos(t) * (w + lift), over) + np.multiply.outer((FLOOR + top) / 2 - 0.006 + np.sin(t) * ((top - FLOOR) / 2 + 0.006 + lift), [0, 1.0, 0])
    g.add("foot", ends(np.array([ring(a, w, h) for a, w, h in FOOT])), joint)
    for z, a, b, r in TOES:
        path = np.array([(a, 0.0), (a + (b - a) * 0.45, 0.010), (a + (b - a) * 0.80, 0.002)])
        rows = np.array([(*(centre + ahead * u + over * z + [0, FLOOR + r * 0.86 + lift, 0]), r * k, r * k * 0.92) for (u, lift), k in zip(path, (0.86, 1.0, 0.98))])
        g.add("toe", body.tipped_off(tube(rows, 5, over), (b - a) * 0.20), joint)
    # Three straps over the instep.
    arc = np.linspace(-0.10, np.pi + 0.10, 6)
    for a, half, lean in ((0.015, 0.031, -0.02), (0.100, 0.031, 0.0), (0.182, 0.031, 0.015)):
        rows = []
        for d, lift in ((-1.0, 0.000), (-0.9, 0.018), (0.9, 0.018), (1.0, 0.000)):
            u = a + d * half + lean * np.cos(arc)
            w, top = np.interp(u, FOOT[:, 0], FOOT[:, 1]), np.interp(u, FOOT[:, 0], FOOT[:, 2])
            rows.append(centre + np.multiply.outer(u, ahead) + np.multiply.outer(np.cos(arc) * (w + lift + 0.004), over) + np.multiply.outer((FLOOR + top) / 2 - 0.006 + np.sin(arc) * ((top - FLOOR) / 2 + 0.006 + lift), [0, 1.0, 0]))
        g.add("band", np.array(rows), joint, closed=False, away=centre + ahead * a + [0, 0.08, 0])


def seat(g, lod):
    n = (10, 6, 4)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    c, s = np.cos(turn), np.sin(turn)
    rows = [(0.590, 0.09, 0.10), (0.650, 0.150, 0.17), (0.740, 0.205, 0.320), (0.835, 0.255, 0.490), (0.950, 0.340, 0.545)]
    if lod:
        rows = [rows[1], rows[3]] if lod == 1 else rows[2:4]
    grid = ends(np.array([np.column_stack([-0.035 + c * np.where(c > 0, a * 0.86, a), np.full(n, y), s * b]) for y, a, b in rows]), True, False)
    if not lod:
        # The belly behind the apron, up to the chest: bent backwards, his waist stays closed.
        a = np.radians(np.linspace(-144, 144, 9))
        # It follows the shirt's own square shape close behind, and its top meets it again.
        belly = np.array([np.column_stack([-0.035 + np.cos(a) * np.where(np.cos(a) > 0, 0.288, 0.335), np.full(9, 0.920), np.sin(a) * 0.548]), *(body.trunk(a, np.full(9, y), off) for y, off in ((1.050, -0.075), (1.220, -0.050), (1.400, -0.012)))])
        g.add("seat", belly, body.torso_weights(belly), closed=False, away=(-0.05, 1.1, 0))
    y, z = grid[..., 1], grid[..., 2]
    leg, right = 0.80 * smooth(0.90, 0.62, y) * smooth(0.0, 0.16, abs(z)), z > 0
    g.add("seat", grid, {"hip": 1 - leg, "legR": leg * right, "legL": leg * ~right})


def hand(g, s, lod, base=body.hand):
    # Fat sausage fingers on a thick palm.
    thick = {6: 1.13, 9: 1.06}
    body.tube = lambda rows, n, *a, **k: tube(np.asarray(rows) * [1, 1, 1, thick.get(n, 1), thick.get(n, 1)] if not lod else rows, {10: 8, 9: 8, 6: 5}.get(n, n), *a, **k)
    base(g, s, lod)
    body.tube = tube
    if lod:
        return
    # The butcher's fists: here the fingers are spread and only hooked, so a hand reads as one from every side.
    g.pieces = g.pieces[:-5]
    flip, joint, across = np.array([1, 1, s]), {"hand" + SIDE[s]: 1}, body.THUMB * [1, 1, s]
    at = lambda along, beside, out: (body.WRIST + body.SIZE * (body.FORWARD * along + body.THUMB * beside + body.PALM * out)) * flip
    for beside, long, spread, curl, r in ((0.0370, 0.080, 0.44, (-16, 16, 50), 0.0162), (0.0125, 0.090, 0.13, (-2, 28, 66), 0.0168), (-0.0125, 0.086, -0.17, (8, 42, 82), 0.0163), (-0.0360, 0.070, -0.50, (-8, 24, 60), 0.0150)):
        p = np.array([0.032, beside, -0.002])
        path = [p]
        for share, a in zip((0.42, 0.33, 0.20), np.radians(curl)):
            p = p + long * share * np.array([np.cos(a), spread * abs(np.cos(a)), np.sin(a)])
            path.append(p)
        rows = np.array([(*at(*q), r * k * body.SIZE, r * k * 0.95 * body.SIZE) for q, k in zip(path, (1.0, 1.10, 1.06, 0.92))])
        g.add("finger", body.tipped_off(tube(rows, 6, across), r * body.SIZE * 0.70), joint)
    path = [at(-0.004, 0.022, 0.004), at(0.014, 0.056, 0.010), at(0.036, 0.078, 0.022), at(0.054, 0.082, 0.040)]
    rows = np.column_stack([np.array(path), np.array([0.0205, 0.0215, 0.0200, 0.0165]) * body.SIZE, np.array([0.0195, 0.0195, 0.0180, 0.0150]) * body.SIZE])
    g.add("finger", body.tipped_off(tube(rows, 6, body.PALM * flip), 0.038), joint)


def limb(p, s, base=body.limb):
    """The wide shoulder is drawn along over more of its cloth."""
    w, flat = base(p, s), p * [1, 1, s]
    pull = smooth(0.23, 0.62, flat[..., 2] + 0.45 * (1.50 - flat[..., 1]))
    fore = w["foreArm" + SIDE[s]] / np.maximum(1 - w["torso"], 1e-6)
    return {"torso": 1 - pull, "arm" + SIDE[s]: pull * (1 - fore), "foreArm" + SIDE[s]: pull * fore}


def shoulder(s):
    """The ring where a lost arm leaves the sleeve, its middle and the way out."""
    grid = tube(body.SLEEVE * [1, 1, s, 1, 1], 9, (1, 0, 0))
    kept = np.broadcast_to(body.limb(grid, s)["torso"], grid.shape[:2])
    # Cloth that follows the arm folds into the joint: the flesh bulges out from the last row that stays, over that point.
    ring = np.array([grid[np.argmax(kept[:, i] < 0.5) - 1, i] for i in range(grid.shape[1])])
    return ring, ring.mean(0), body.SHOULDER * [1, 1, s]


def bulge(g, s, ring, middle, joint):
    way = joint - middle
    way /= np.linalg.norm(way)
    out = ring - middle
    if len(ring) > 5:
        # One shallow dome: the game knows it for a raw end (src/render/assets/rawEnds.ts) and shows it only once the arm is gone.
        out *= (np.clip(np.linalg.norm(out, axis=1), 0.148, 0.162) / np.linalg.norm(out, axis=1))[:, None]
        rows = np.array([joint + out + way * 0.095, joint + out * 0.55 + way * 0.150, np.repeat([joint + way * 0.168], len(ring), 0)])
    else:
        rows = np.array([joint + out * 0.76 + way * 0.085, np.repeat([joint + way * 0.115], len(ring), 0)])
    g.add("stub", rows, {"torso": 0.52, "arm" + SIDE[s]: 0.48}, away=middle - way * 0.1)


def elbow(g, s):
    """The raw end of the bare upper arm, which shows out of the sleeve when the forearm is gone."""
    way = body.ELBOW - body.SHOULDER
    way = way / np.linalg.norm(way)
    at = [(*(body.ELBOW + way * d), r, r * 0.96) for d, r in ((-0.112, 0.146), (-0.028, 0.120))]
    grid = tube(np.array(at) * [1, 1, s, 1, 1], 7, (1, 0, 0))
    grid = np.array([*grid, np.repeat([(body.ELBOW + way * 0.006) * [1, 1, s]], 7, 0)])
    # It goes with the sleeve round it: with the arm alone its rim came through the cloth in the collapse.
    chest = body.limb(grid, s)["torso"]
    g.add("stub", grid, {"torso": chest, "arm" + SIDE[s]: 1 - chest}, away=(body.ELBOW - way * 0.2) * [1, 1, s])


def stub(g, middle, way, radius, joints, n=6, base=body.stub):
    # The butcher's round plates stood out of the sleeve: this one closes its very edge.
    if n == 7 and "torso" in joints:
        s = np.sign(middle[2])
        bulge(g, s, *shoulder(s))
    elif "foreArm" in str(joints) and "arm" in str(joints).replace("foreArm", ""):
        elbow(g, np.sign(middle[2]))
    else:
        if str(joints).startswith("foreArm"):
            # The end of the forearm goes with the lost hand: close it where it still stands.
            middle = middle - np.asarray(way) / np.linalg.norm(way) * 0.035
        wider = {"foreArm": 1.10, "hip": 1.42, "leg": 1.12}
        base(g, middle, way, radius * next((k for name, k in wider.items() if name in str(joints)), 1), joints, n)


def far_stubs(g, lod):
    for s in (-1, 1):
        ring, middle, joint = shoulder(s)
        bulge(g, s, ring[::2] if lod == 1 else ring[::3], middle, joint)


def cap(g, lod):
    """No cap. His shorts need a seat, which the butcher's long shirt hid."""
    if lod < 2:
        seat(g, lod)


def collar(g):
    """A shirt collar inside the neckline: two soft points that end above the bib, a stand round the nape."""
    for s in (-1, 1):
        t = np.array([0, 0.22, 0.50, 0.76, 0.90, 1])
        y = 1.668 - 0.130 * t
        inner = body.opening(y)
        outer = inner + np.array([0.080, 0.135, 0.176, 0.196, 0.100, 0.014])
        drop, rise = np.array([0, 0.012, 0.030, 0.058, 0.040, 0]), np.interp(t, [0, 0.35], [0.55, 1])
        rows = []
        for k, lift in ((0.0, -0.006), (0.05, 0.030), (0.5, 0.055), (1.0, 0.060), (1.03, 0.030)):
            rows.append([body.on_coat(a - b * k, s * (i + (o - i) * k)) + [lift * u, 0.4 * lift * u, 0] for a, b, i, o, u in zip(y, drop, inner, outer, rise)])
        g.add("lapel", np.array(rows), {"torso": 1}, closed=False, away=(-0.35, 1.5, 0))
    a = np.radians(np.linspace(-124, 124, 9))
    c, s = -np.cos(a), np.sin(a)
    tip = smooth(66, 120, abs(np.degrees(a)))
    ring = lambda r, y, ahead: np.column_stack([-0.085 + c * r + ahead * tip, y, s * (r + 0.012)])
    rows = [ring(0.145, 1.665 - 0.02 * tip, 0.0), ring(0.168, 1.745 - 0.085 * tip, 0.010), ring(0.184, 1.748 - 0.088 * tip, 0.014), ring(0.226, 1.675 - 0.050 * tip, 0.020), ring(0.200, 1.660 - 0.040 * tip, 0.010)]
    g.add("collar", np.array(rows), {"torso": 1}, closed=False, away=(-0.085, 1.70, 0))
    beard(g)


def strap_side(y):
    return np.interp(y, [1.00, 1.38, 1.55, 1.70], [0.10, 0.275, 0.290, 0.282])


def neck(g, lod, base=body.neck):
    if lod == 1:
        base(g, lod)
    if not lod:
        c, z = oval(8)
        grid = np.array([np.column_stack([x + c * r, np.full(8, y), z * r]) for y, x, r in ((1.50, 0.0, 0.150), (1.63, 0.010, 0.138), (1.79, -0.01, 0.135))])
        up = np.array([0, 0.18, 1])
        g.add("neck", grid, {"torso": 1 - up, "head": up})


for name in ("neck", "head", "hair", "cap", "torso_weights", "limb", "shirt", "apron", "apron_hem", "sleeve", "stub", "far_stubs", "hand", "leg", "strap_side", "strap", "collar"):
    setattr(body, name, globals()[name])

# ---------------------------------------------------------------- paint
CREAM, MOSS, DENIM, KHAKI, HIDE = (0.690, 0.605, 0.545), (0.470, 0.460, 0.320), (0.170, 0.150, 0.175), (0.415, 0.385, 0.270), (0.185, 0.120, 0.092)
kit.STAMPS = {"splash": (342, 535, 442, 700), "run": (225, 895, 290, 1015), "low": (520, 930, 610, 1010), "drip": (725, 460, 768, 560), "fore": (165, 570, 235, 640), "arm": (560, 800, 740, 900)}
# Signed: his right is positive.
FACE = [
    ((0, 0.285), (606, 238)), ((0, 0.250), (603, 280)), ((0, 0.222), (603, 309)), ((0, 0.203), (607, 325)), ((0, 0.188), (610, 341)), ((0, 0.173), (606, 356)), ((0, 0.166), (604, 363)), ((0, 0.156), (604, 373)),
    ((0, 0.121), (602, 402)), ((0, 0.086), (598, 433)), ((0, 0.073), (598, 449)), ((0, 0.040), (598, 481)), ((0, 0.004), (597, 512)),
    ((0.050, 0.222), (547, 316)), ((0.076, 0.224), (521, 313)), ((0.024, 0.220), (573, 317)), ((0.050, 0.235), (547, 306)), ((0.050, 0.209), (547, 326)), ((0.050, 0.254), (538, 284)), ((0.088, 0.260), (498, 288)), ((0.050, 0.275), (545, 266)),
    ((0.027, 0.180), (581, 344)), ((0.051, 0.121), (559, 406)), ((0.066, 0.121), (546, 407)), ((0.040, 0.149), (568, 384)), ((0.040, 0.092), (567, 428)),
    ((0.088, 0.172), (503, 358)), ((0.090, 0.120), (498, 406)), ((0.086, 0.065), (500, 455)), ((0.050, 0.018), (548, 497)), ((0.112, 0.225), (471, 325)), ((0.118, 0.170), (463, 368)), ((0.116, 0.110), (462, 420)), ((0.102, 0.055), (478, 465)), ((0.104, 0.262), (480, 284)),
    ((-0.050, 0.222), (634, 304)), ((-0.074, 0.227), (648, 297)), ((-0.026, 0.219), (619, 309)), ((-0.050, 0.235), (634, 294)), ((-0.050, 0.209), (633, 315)), ((-0.050, 0.254), (638, 276)), ((-0.085, 0.262), (659, 268)), ((-0.050, 0.285), (642, 238)),
    ((-0.027, 0.180), (630, 337)), ((-0.051, 0.121), (642, 396)), ((-0.066, 0.121), (653, 393)), ((-0.040, 0.149), (637, 372)), ((-0.040, 0.092), (633, 424)),
    ((-0.088, 0.172), (662, 347)), ((-0.090, 0.120), (663, 395)), ((-0.086, 0.065), (654, 447)), ((-0.050, 0.018), (632, 496)), ((-0.110, 0.225), (672, 318)), ((-0.112, 0.120), (674, 405)), ((-0.102, 0.262), (665, 285)),
]
# Apron: across (1 on his right), height.
APRON = [
    ((1, body.BIB), (452, 560)), ((0.5, body.BIB), (512, 578)), ((0, body.BIB), (592, 580)), ((-0.5, body.BIB), (674, 556)), ((-1, body.BIB), (737, 524)),
    ((1, 1.335), (447, 654)), ((0.5, 1.335), (508, 653)), ((0, 1.335), (594, 642)), ((-0.5, 1.335), (677, 622)), ((-1, 1.335), (746, 592)),
    ((1, 1.185), (442, 735)), ((0.5, 1.185), (506, 742)), ((0, 1.185), (602, 730)), ((-0.5, 1.185), (690, 708)), ((-1, 1.185), (752, 680)),
    ((1, 1.000), (385, 797)), ((0.5, 1.000), (472, 806)), ((0, 1.000), (598, 797)), ((-0.5, 1.000), (690, 770)), ((-1, 1.000), (757, 738)),
    ((1, 0.85), (362, 872)), ((0.5, 0.85), (457, 876)), ((0, 0.85), (590, 866)), ((-0.5, 0.85), (692, 846)), ((-1, 0.85), (764, 818)),
    ((1, 0.68), (364, 955)), ((0.485, 0.715), (455, 934)), ((0, 0.68), (582, 950)), ((-0.5, 0.68), (694, 930)), ((-0.755, 0.735), (727, 898)), ((-1, 0.68), (764, 905)),
    ((1, 0.505), (368, 1026)), ((0.565, 0.500), (428, 1032)), ((0.40, 0.490), (486, 1034)), ((0, 0.545), (580, 1004)), ((-0.26, 0.605), (640, 963)), ((-0.50, 0.560), (694, 988)), ((-0.68, 0.565), (716, 984)), ((-0.85, 0.545), (750, 984)), ((-1, 0.55), (764, 974)),
]

# He leans in the picture: level the letters. They stand above the crest of the belly, where he does not hide them himself.
APRON = [((k, {1.335: 1.402, 1.185: 1.252, 1.000: 1.098, 0.85: 0.87}.get(h, h)), (x, y + 16 * k * (0.9 < h < 1.36))) for (k, h), (x, y) in APRON]


def cloth(p, x, y, tint, seed, base=paint.cloth):
    """The butcher's linen strings are denim here, and his coarse weave is finer: it would only swell these maps."""
    coarse = 1 + 0.10 * np.sin((x + y) * 620) + 0.05 * np.sin((x - y) * 900)
    fine = 1 + 0.035 * np.sin((x + y) * 1000) * np.sin((x - y) * 1000)
    return base(p, x, y, DENIM if seed == 71 else tint, seed) * (fine / coarse)[:, None]


def work_shirt(p, x, y, olive, seed):
    """Off-white shirting gone mossy from the hem up, soaked with old blood."""
    c = paint.cloth(p, x, y, CREAM, seed)
    mix(c, [0.60, 0.50, 0.45], smooth(0.08, 0.42, rough(p, 9, seed + 2)) * 0.55)
    mix(c, [0.56, 0.57, 0.66], smooth(0.16, 0.42, rough(p, 11, seed + 9)) * 0.35)
    edge = olive + 0.8 * rough(p, 7, seed + 3) + 0.4 * noise(p * [1, 0.35, 1], 26, seed + 4)
    green = paint.cloth(p, x, y, MOSS, seed + 5)
    mix(green, [0.40, 0.38, 0.26], smooth(0.05, 0.4, rough(p, 9, seed + 6)) * 0.55)
    c += (green - c) * (smooth(0.0, 0.40, edge) * 0.92)[:, None]
    mix(c, [0.52, 0.10, 0.085], smooth(0.22, 0.36, rough(p * [1, 0.6, 1], 12, seed + 7)) * 0.80)
    mix(c, [0.45, 0.15, 0.12], smooth(0.33, 0.37, noise(p, 60, seed + 8)) * 0.6)
    return c


def green_skin(q, seed, base=paint.green_skin):
    c = base(q, seed)
    if seed in (131, 201):
        # Arms turn from green to raw pink towards the hands.
        ahead = smooth(-0.02, 0.24, (q * np.column_stack([np.ones(len(q)), np.ones(len(q)), np.sign(q[:, 2])]) - body.ELBOW) @ body.FORWARD) if seed == 131 else np.full(len(q), 0.8)
        pink = np.array([0.640, 0.450, 0.370]) * (1 + 0.35 * rough(q, 14, seed + 6))[:, None]
        c += (pink - c) * ((0.0 if seed == 131 else 0.25) + (0.52 if seed == 131 else 0.62) * ahead)[:, None]
    return c


paint.cloth, paint.work_shirt, paint.green_skin = cloth, work_shirt, green_skin
base_shirt = paint.paint_shirt


def denim(q, x, y, seed):
    c = np.tile(DENIM, (len(q), 1)) * (1 + 0.30 * rough(q, 10, seed) + 0.10 * noise(q, 80, seed))[:, None]
    c *= (1 + 0.10 * np.sin((x * 0.8 + y) * 900))[:, None]
    mix(c, [0.30, 0.27, 0.30], smooth(0.08, 0.40, rough(q, 16, seed + 1)) * 0.45)
    mix(c, [0.40, 0.060, 0.050], smooth(0.14, 0.32, rough(q, 9, seed + 2)) * 0.85)
    return c


def drape(q, a, h, amount):
    """Light and shade of slack cloth: long folds that sag across the bulge."""
    phase = (h * 1.0 + 0.10 * np.cos(a * 2 + 0.6) + 0.035 * np.sin(a * 5 + 1) + 0.05 * noise(q, 3, 301)) * 46
    deep = smooth(-0.25, 0.35, noise(np.column_stack([np.sin(a), h * 3, np.cos(a)]), 1.6, 302))
    # A soft crest above a narrow groove.
    groove = smooth(0.72, 1.0, np.sin(phase))
    crest = smooth(0.2, 1.0, np.sin(phase - 1.25))
    return 1 + amount * (0.35 + 0.65 * deep) * (0.17 * crest - 0.36 * groove)


def paint_shirt(s, target):
    base_shirt(s, target)
    p, k, (x, y) = s.p, s.kind, s.metres.T
    m = k == "shirt"
    s.colour[m] *= drape(p[m], np.arctan2(p[m][:, 2], p[m][:, 0] + 0.05), p[m][:, 1], smooth(1.45, 1.15, p[m][:, 1]))[:, None]
    m = k == "apron"
    q = p[m]
    back, front, wide = (np.interp(q[:, 1], body.TRUNK[:, 0], body.TRUNK[:, i]) for i in (1, 2, 3))
    turn = np.arctan2(np.sign(q[:, 2]) * (abs(q[:, 2]) / (wide + 0.022)) ** (1 / 0.86), np.clip((q[:, 0] - (back + front) / 2) / ((front - back) / 2 + 0.022), 0, 2) ** (1 / 0.86))
    # Across by the grid's own columns, which the hang and the folds do not shift.
    across, along = s.grid[m].T
    knots, turns = s.apron
    flip = turns if abs(np.interp(across, knots, turns) * np.sign(q[:, 2]) >= -0.03).mean() > 0.5 else -turns
    u = np.interp(across, knots, flip)
    c = picture(target, APRON, np.column_stack([u, np.where(q[:, 1] < 0.80, 0.80 - (0.80 - q[:, 1]) * 0.27 / 0.45, q[:, 1])]), 1.06)
    plain = denim(q, turn * 0.4, q[:, 1], 61)
    low = apron_hem(u)
    # Chalk-white letters, read from the height of the game's camera.
    letter = smooth(0.24, 0.42, c.min(1)) * smooth(1.085, 1.115, q[:, 1]) * smooth(1.372, 1.360, q[:, 1]) * smooth(0.93, 0.88, abs(u))
    mix(c, [0.80, 0.74, 0.68], letter * 0.75)
    # Sewn on: lit along their upper edge, a shadow under the lower one.
    zone = smooth(1.075, 1.10, q[:, 1]) * smooth(1.374, 1.362, q[:, 1]) * smooth(0.95, 0.90, abs(u))
    mask = lambda du, dy: smooth(0.24, 0.42, picture(target, APRON, np.column_stack([u + du, q[:, 1] + dy]), 1.06).min(1)) * zone
    above, below = mask(0.012, 0.010), mask(-0.012, -0.010)
    c *= (1 - 0.62 * np.clip(above - letter, 0, 1))[:, None]
    mix(c, [0.96, 0.90, 0.82], np.clip(letter - above, 0, 1) * 0.5)
    c *= (1 - 0.30 * np.clip(letter - below, 0, 1))[:, None]
    # One bold torn zip across the bib.
    d = q[:, 1] - (1.416 + 0.009 * np.sin(u * 5.5 + 0.6) + 0.005 * np.sin(u * 13))
    c += (plain - c) * (smooth(1.360, 1.374, q[:, 1]) * smooth(1.0, 0.94, abs(u)))[:, None]
    run = q[:, 2] / 0.0180
    mix(c, [0.045, 0.030, 0.035], smooth(0.0175, 0.0135, abs(d)) * smooth(1.0, 0.95, abs(u)))
    tooth = smooth(0.0125, 0.0095, abs(d)) * smooth(0.10, 0.30, np.sin(run * 2 * np.pi + np.pi * (d > 0)))
    mix(c, [0.66, 0.46, 0.33], tooth * smooth(0.98, 0.93, abs(u)) * 0.9)
    thread(c, abs(d) - 0.0240, q[:, 2])
    out = np.maximum(smooth(0.975, 0.995, abs(u)), np.maximum(smooth(0.006, 0.0, q[:, 1] - low), smooth(0.985, 0.995, along)))
    # The sky beside the picture's apron is no cloth.
    out = np.maximum(out, smooth(0.0, 0.06, c[:, 2] - c[:, 0]) * smooth(0.22, 0.30, c[:, 2]) * (q[:, 1] < 0.9))
    c += (plain - c) * out[:, None]
    mix(c, [0.42, 0.30, 0.24], smooth(0.014, 0.004, q[:, 1] - low + 0.010 * noise(q, 60, 63)) * 0.6)
    s.colour[m] = c

    m = np.isin(k, ("strap", "tie"))
    q, across = p[m], s.grid[m, 0]
    c = denim(q, x[m], y[m], 72)
    d = np.where(k[m] == "strap", abs(across - 0.5) * 0.125, 1)
    thread(c, d - 0.027, y[m], dark=(0.07, 0.06, 0.07), light=(0.60, 0.38, 0.26))
    c *= (1 - 0.4 * smooth(0.036, 0.044, np.where(d < 1, d, 0)))[:, None]
    s.colour[m] = c
    # Between the straps shows the cooler inner shirt, open over a hairy chest.
    m = (k == "shirt") & (p[:, 0] > 0) & (p[:, 1] > 1.38)
    q = p[m]
    h, z = q[:, 1], abs(q[:, 2])
    c = paint.cloth(q, z, h, (0.455, 0.475, 0.560), 76)
    mix(c, [0.58, 0.36, 0.28], smooth(0.10, 0.34, rough(q, 14, 77)) * 0.7)
    gap = body.opening(h) * 0.9
    mix(c, [0.330, 0.185, 0.130], smooth(0.006, -0.006, z - gap))
    c *= (1 - 0.6 * line(z - gap, 0.012))[:, None]
    thread(c, z - gap - 0.030, h)
    for at in (1.515, 1.560, 1.605):
        mix(c, [0.80, 0.70, 0.58], smooth(0.012, 0.008, np.hypot(z - gap - 0.018, h - at)) * (q[:, 2] > 0))
    s.colour[m] += (c - s.colour[m]) * smooth(strap_side(h) + 0.01, strap_side(h) - 0.01, z)[:, None]
    m = np.isin(k, ("lapel", "collar"))
    q, (across, along) = p[m], s.grid[m].T
    c = paint.cloth(q, x[m], y[m], (0.610, 0.605, 0.625), 51)
    mix(c, [0.46, 0.48, 0.54], smooth(0.02, 0.36, rough(q, 9, 52)) * 0.7)
    mix(c, [0.62, 0.61, 0.62], smooth(0.05, 0.40, rough(q, 13, 55)) * 0.5)
    mix(c, [0.46, 0.45, 0.34], smooth(0.08, 0.40, rough(q, 8, 53)) * 0.5)
    mix(c, [0.55, 0.14, 0.11], smooth(0.24, 0.38, rough(q, 15, 54)) * 0.75)
    rim = np.where(k[m] == "lapel", (0.88 - along) * 0.17, (0.86 - along) * 0.14)
    thread(c, rim - 0.018, across * 0.4, light=(0.70, 0.46, 0.32))
    c *= (1 - 0.45 * smooth(0.008, 0.0, rim) - 0.35 * smooth(0.16, 0.05, along))[:, None]
    s.colour[m] = c
    m = k == "lining"
    s.colour[m] = np.array([0.30, 0.25, 0.20]) * (1 + 0.5 * rough(p[m], 14, 41))[:, None]


def paint_legs(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    ones = np.ones(len(p))
    for s_ in (1, -1):
        m = np.isin(k, ("short", "pocket")) & (np.sign(p[:, 2]) == s_)
        q, along, bag = p[m], s.grid[m, 1], k[m] == "pocket"
        h = drawn(q[:, 1])
        a = np.arctan2(q[:, 2] * s_ - np.interp(-h, -drawn(SHORTS[:5, 1]), SHORTS[:5, 2]), q[:, 0] - 0.02)
        c = paint.cloth(q, a * 0.22, h, KHAKI, 141 + s_)
        mix(c, [0.56, 0.50, 0.37], smooth(0.05, 0.42, rough(q, 9, 147)) * 0.6)
        mix(c, [0.29, 0.27, 0.19], smooth(0.05, 0.40, rough(q, 7, 148)) * 0.6)
        c *= drape(q, a, h, np.where(bag, 0.5, 1.0))[:, None]
        # Gathered over the turn-up.
        c *= (1 - 0.32 * smooth(0.1, 0.8, np.sin(a * 13 + 4 * noise(q, 5, 143))) * smooth(0.60, 0.51, h) * ~bag)[:, None]
        c *= (1 - 0.12 * smooth(0.80, 0.88, h))[:, None]
        thread(c, np.where(~bag & (abs(a - 1.55) < 0.3), (a - 1.55) * 0.22, 1), h, dark=(0.17, 0.15, 0.10), light=(0.66, 0.56, 0.38))
        mix(c, [0.48, 0.10, 0.08], smooth(0.20, 0.34, rough(q, 11, 144)) * 0.8)
        front = np.where(abs(a) < 1.6, -s_ * a * 0.22, 9)
        paint.splash(c, target, front, h, [("run", (-0.06 * s_, 0.62), 0.24, 0, s_ > 0), ("run", (-0.20 * s_, 0.60), 0.20, 0, False), ("splash", (0.16 * s_, 0.70), 0.18, 0, False)])
        behind = np.where(abs(a) > 1.7, (np.pi - abs(a)) * np.sign(a) * 0.22, 9)
        paint.splash(c, target, behind, h, [("splash", (0.04, 0.66), 0.22, 0, s_ > 0), ("run", (-0.12, 0.62), 0.20, 0, False)])
        # The rolled cuff shows the brown inner side.
        row = along * 0 + np.where(bag, 0, 1)
        cuff = smooth(0.492, 0.482, h) * row
        turned = paint.cloth(q, a * 0.22, h, (0.400, 0.265, 0.170), 151)
        mix(turned, [0.25, 0.15, 0.10], smooth(0.05, 0.4, rough(q, 12, 152)) * 0.6)
        c += (turned - c) * cuff[:, None]
        thread(c, np.where(cuff > 0.5, h - 0.428, 1), a * 0.22, light=(0.66, 0.46, 0.30))
        c *= (1 - 0.5 * line(h - 0.488, 0.010) * row - 0.6 * smooth(-0.6, -0.95, s.n[m, 1]) * (h < 0.45))[:, None]
        # The flap throws its shadow on the bag.
        c *= (1 - 0.55 * bag * smooth(0.625, 0.668, h) * (h < 0.669))[:, None]
        # Sewn edges of pocket and flap.
        across = s.grid[m, 0]
        edge = np.where(bag, np.minimum(np.minimum(across, 1 - across) * 0.25, np.minimum(along, 1 - along) * 0.20), 1)
        thread(c, edge - 0.034, h + a * 0.2, dark=(0.17, 0.15, 0.10), light=(0.68, 0.58, 0.40))
        c *= (1 - 0.45 * smooth(0.022, 0.008, edge))[:, None]
        s.colour[m] = c
    m = k == "seat"
    q = p[m]
    a = np.arctan2(q[:, 2], q[:, 0])
    c = paint.cloth(q, a * 0.4, q[:, 1], KHAKI, 146) * 1.2
    c *= drape(q, a, q[:, 1], 0.8)[:, None]
    mix(c, [0.56, 0.50, 0.37], smooth(0.05, 0.42, rough(q, 9, 149)) * 0.6)
    crease(c, np.sin(a * 13 + 5 * noise(q, 4, 143)), 0.22, 0.08)
    thread(c, np.where(q[:, 0] < 0, q[:, 2], 1), q[:, 1], dark=(0.17, 0.15, 0.10), light=(0.66, 0.56, 0.38))
    up = q[:, 1] > 0.955
    c[up] = paint.work_shirt(q[up], a[up] * 0.4, q[up, 1], 0.9 - 1.6 * (q[up, 1] - 0.95), 150) * 0.8
    s.colour[m] = c

    # ---- bare calves and feet
    m = np.isin(k, ("calf", "foot", "toe"))
    kind = k[m]
    q = np.where((kind == "calf")[:, None], p[m], ungrown(p[m]))
    side = np.sign(q[:, 2])
    h = q[:, 1]
    c = np.array([0.650, 0.420, 0.330]) * (1 + 0.24 * rough(q, 12, 161) + 0.08 * noise(q, 90, 162))[:, None]
    mix(c, [0.58, 0.52, 0.36], smooth(0.02, 0.36, rough(q, 7, 163)) * 0.45)
    mix(c, [0.55, 0.22, 0.17], smooth(0.05, 0.36, rough(q, 15, 164)) * 0.60)
    mix(c, [0.42, 0.26, 0.24], line(rough(q * [1, 0.5, 1], 13, 165), 0.045) * 0.45)
    c *= (1 - 0.50 * smooth(0.29, 0.35, h))[:, None]
    # Ankle bones and tendons.
    centre, ahead_, over_ = frame(1)
    d = (q * np.column_stack([np.ones(len(q)), np.ones(len(q)), side])) - centre
    a, w = d @ ahead_, d @ over_
    knob = np.hypot(a + 0.01, h - 0.225) / 0.034
    c *= (1 + 0.16 * smooth(1.0, 0.2, knob) - 0.20 * line(knob - 1.25, 0.3) * (s.n[m, 1] < 0.6))[:, None]
    cords = np.sin((w + 0.10 * a) * 150) * smooth(0.02, 0.10, a) * smooth(0.4, 0.9, s.n[m, 1])
    c *= (1 + 0.10 * cords * (kind == "foot"))[:, None]
    along = s.grid[m, 1]
    toe = kind == "toe"
    mix(c, [0.60, 0.20, 0.16], toe * smooth(0.30, 0.95, along + 0.5 * noise(q, 22, 166)) * 0.55)
    c *= (1 - 0.45 * toe * smooth(0.30, 0.10, along) - 0.50 * smooth(FLOOR + 0.018, FLOOR, h))[:, None]
    for number in np.unique(s.number[m][toe]):
        t = s.number[m] == number
        z, a0, b, r = min(TOES, key=lambda v: abs(v[0] - w[t].mean()))
        mark = np.hypot((w[t] - z) / (0.72 * r), (a[t] - (a0 + (b - a0) * 0.80)) / (0.155 * (b - a0) + 0.006))
        up = s.n[m][t, 1] > 0.15
        v = c[t]
        mix(v, [0.30, 0.10, 0.08], smooth(1.35, 1.05, mark) * up * 0.7)
        mix(v, [0.78, 0.58, 0.44], smooth(1.02, 0.86, mark) * up * 0.9)
        mix(v, [0.42, 0.13, 0.10], smooth(0.1, 0.35, rough(q[t], 40, 167)) * up * smooth(1.02, 0.86, mark) * 0.6)
        c[t] = v
    s.colour[m] = c

    m = np.isin(k, ("slab", "band"))
    q, band = ungrown(p[m]), k[m] == "band"
    c = paint.hide(q, HIDE, 171, 0.5)
    across, along = s.grid[m].T
    edge = np.where(band, np.minimum(along, 1 - along) * 0.10, 1)
    thread(c, edge - 0.028, x[m], step=0.016, dark=(0.10, 0.06, 0.045), light=(0.50, 0.34, 0.23))
    mix(c, [0.44, 0.31, 0.22], band * smooth(0.5, 1.0, s.n[m, 1]) * smooth(-0.1, 0.3, noise(q, 24, 172)) * 0.35)
    h = q[:, 1]
    mix(c, [0.28, 0.175, 0.125], ~band * smooth(0.040, 0.050, h) * 0.6)
    mix(c, [0.09, 0.055, 0.045], ~band * line(h - 0.030, 0.0050) * 0.8)
    c *= (1 - 0.4 * ~band * smooth(0.014, 0.002, h))[:, None]
    mix(c, [0.42, 0.10, 0.08], smooth(0.22, 0.36, rough(q, 14, 173)) * 0.6)
    s.colour[m] = c


def combed(u):
    """The face unrolled, drawn out along the hairs, which grow down and a little back."""
    arc = np.arctan2(u[:, 2], u[:, 0] + 0.02) * 0.12
    return np.column_stack([arc + 0.10 * np.sign(arc) * u[:, 1], u[:, 1] * 0.34, np.zeros(len(u))])


def bristle(u, seed):
    """Short beard over green skin: brown at the roots, straw at the tips, hair by hair."""
    c = np.tile([0.395, 0.385, 0.255], (len(u), 1)) * (1 + 0.24 * rough(u, 16, seed))[:, None]
    q = combed(u)
    hairs, clump = noise(q, 400, seed + 1), noise(q, 150, seed + 5)
    mix(c, [0.350, 0.225, 0.130], 0.52 + 0.6 * clump)
    mix(c, [0.130, 0.080, 0.050], smooth(0.05, 0.30, hairs) * 0.55)
    mix(c, [0.680, 0.480, 0.290], smooth(-0.08, -0.30, hairs) * 0.60)
    mix(c, [0.46, 0.13, 0.10], smooth(0.20, 0.40, rough(u, 13, seed + 4)) * 0.50)
    return c


def paint_face(u, target, fine):
    """The picture itself on both halves, bristles round the jaw where it cannot see."""
    z, h = u[:, 2], u[:, 1]
    lean = narrowed(z, h)
    c = picture(target, FACE, np.column_stack([np.clip(lean / 1.08, -0.104, 0.114), np.clip(h, 0.006, 0.272)]), 1.12)
    plain = green_skin(u * 1.7, 191) * 0.95
    mix(plain, [0.56, 0.16, 0.12], smooth(0.10, 0.36, rough(u, 15, 192)) * 0.75)
    beard = smooth(0.200, 0.125, h + 0.014 * noise(u, 40, 196) + 0.050 * noise(combed(u), 330, 197) - 0.10 * smooth(0.06, 0.02, u[:, 0]) * (h > 0.15))
    plain += (bristle(u, 193) - plain) * beard[:, None]
    # More of the beard over the jaw than the lit picture shows.
    jaw = np.maximum(smooth(0.082, 0.045, h), smooth(0.066, 0.104, abs(lean)) * smooth(0.165, 0.095, h)) * smooth(1.45, 1.75, mouth(z / MOUTH[1], (h - MOUTH[0]) / MOUTH[2]))
    # It thins out into single hairs.
    jaw = smooth(0.10, 0.95, jaw + 0.8 * noise(combed(u), 330, 195))
    c += (bristle(u, 193) - c) * (jaw * 0.80)[:, None]
    away = np.maximum(smooth(0.100, 0.122, abs(lean) + 0.010 * noise(u, 40, 194)), smooth(0.030, 0.0, u[:, 0]))
    away = np.maximum(away, np.maximum(smooth(0.012, 0.004, h), smooth(0.262, 0.274, h)))
    c += (plain - c) * away[:, None]
    front = u[:, 0] > 0.0
    ring = mouth(z / MOUTH[1], (h - MOUTH[0]) / MOUTH[2])
    # Deepen the throat: the game's light reaches further in than the picture's.
    dark = smooth(0.42, 0.20, c.max(1)) * smooth(1.0, 0.9, ring) * front
    mix(c, [0.055, 0.012, 0.014], dark * 0.65)
    # Sockets: the game draws the burning eye over this ground.
    for side in (-1, 1):
        across, up = side * z - EYE[1], h - EYE[0] - 0.10 * (side * z - EYE[1])
        mix(c, [0.12, 0.03, 0.03], smooth(1.35, 1.0, np.hypot(across / 0.026, up / 0.0140)) * front * 0.75)
        mix(c, [0.98, 0.08, 0.04], smooth(1.0, 0.8, np.hypot(across / 0.0225, up / 0.0100)) * front)
    return c


def paint_head(s, target):
    p, k = s.p, s.kind
    u = body.upright(p)
    m = k == "head"
    c = paint_face(u[m], target, True)
    # Behind the ears the skull shows between scalp and collar: cropped hair there.
    mix(c, [0.205, 0.088, 0.067], smooth(-0.040, -0.055, u[m][:, 0]) * smooth(0.085, 0.115, u[m][:, 1]))
    s.colour[m] = c
    m = k == "ear"
    q = u[m]
    c = green_skin(q * 1.7, 201) * [0.86, 0.86, 0.80]
    c += (green_skin(q * 1.7, 191) * 0.95 - c) * 0.6
    # A pale rolled rim, the groove inside it, an arch of gristle, the dark way in.
    e, f = -(q[:, 0] + 0.010 + 0.013 * (q[:, 1] - 0.194) / 0.047) / 0.028, (q[:, 1] - 0.194) / 0.047
    r = np.hypot(e, f)
    mix(c, [0.55, 0.27, 0.20], np.full(len(q), 0.35))
    mix(c, [0.62, 0.20, 0.15], smooth(0.08, 0.35, rough(q, 25, 202)) * 0.4)
    mix(c, [0.66, 0.42, 0.31], smooth(0.84, 0.94, r) * 0.55)
    mix(c, [0.25, 0.095, 0.07], line(r - 0.74, 0.11) * (e > -0.35) * 0.75)
    mix(c, [0.62, 0.37, 0.27], line(np.hypot(e + 0.12, f - 0.02) - 0.50, 0.12) * (e > -0.3) * 0.7)
    mix(c, [0.16, 0.045, 0.035], smooth(0.42, 0.18, np.hypot((e + 0.22) * 1.15, (f + 0.10) * 0.85)) * 0.9)
    s.colour[m] = c
    m = k == "beard"
    q, along = u[m], s.grid[m, 1]
    c = bristle(q, 193) * 0.95
    mix(c, [0.66, 0.46, 0.27], smooth(0.30, 0.70, along + 0.8 * noise(combed(q), 380, 198)) * 0.45)
    s.colour[m] = c
    m = np.isin(k, ("lock", "scalp"))
    (across, along) = s.metres[m].T
    lock, t = k[m] == "lock", s.grid[m, 1]
    around = np.where(lock, s.grid[m, 0] * 12, across * 30)
    strand = np.clip(2.6 * rough(np.column_stack([around + 0.8 * np.sin(t * 4), t * 0.9, s.number[m] * 3.7]), 1.0, 221), -1, 1)
    c = np.tile([0.430, 0.205, 0.150], (m.sum(), 1))
    mix(c, [0.700, 0.390, 0.285], smooth(0.05, 0.9, strand) * 0.75)
    mix(c, [0.215, 0.090, 0.070], smooth(0.0, -0.8, strand) * 0.7)
    fine = np.sin(around * 8 + 3 * np.sin(t * 3 + s.number[m]) + 5 * strand)
    mix(c, [0.165, 0.070, 0.055], smooth(0.45, 0.95, fine) * 0.55)
    mix(c, [0.770, 0.460, 0.330], smooth(-0.6, -1.0, fine) * 0.35)
    # Lit along the top, dark at the root, warm at the tip.
    c *= np.where(lock, 0.62 + 0.46 * smooth(-0.6, 0.8, s.n[m, 1]), 0.60)[:, None]
    c *= np.where(lock, 0.58 + 0.42 * smooth(0.02, 0.28, t), 1)[:, None]
    mix(c, [0.740, 0.400, 0.260], lock * smooth(0.62, 1.0, t) * 0.45)
    c *= np.where(lock, 0.88 + 0.24 * ((s.number[m] * 0.618) % 1), 1)[:, None]
    s.colour[m] = c


# Rips and their flesh, painted from the picture: middle and half size in pixels, place round the sleeve (share of a turn) and along it.
RIPS = {1: [((302, 408), (62, 62), 0.125, 0.40, 1.0), ((316, 492), (36, 30), 0.080, 0.66, 1.0)], -1: [((739, 347), (32, 32), 0.120, 0.41, 1.5)]}


def paint_arms(s, target, base=paint.paint_arms):
    # The rips are placed by the rows of the sleeve, which here lie closer towards its mouth.
    rows = tube(body.SLEEVE, 12, (1, 0, 0))
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(rows, axis=0), axis=2).mean(1))]
    m = s.kind == "sleeve"
    s.grid[m, 1] = np.interp(s.grid[m, 1], arc / arc[-1], np.linspace(0, 1, len(arc)))
    base(s, target)
    for s_, rips in RIPS.items():
        m = (s.kind == "sleeve") & (np.sign(s.p[:, 2]) == s_)
        across, along = s.grid[m].T
        turn = (body.turned(s_, across) + 0.5) % 1 - 0.5
        wide, long = s.metres[m].max(0)
        c = s.colour[m]
        for (x0, y0), (rx, ry), round_, row, grow in rips:
            u, v = -(turn - round_) * wide * s_ * 560 / grow, (along - row) * long * 560 / grow
            r = np.maximum(abs(u) / rx, abs(v) / ry) * 0.5 + np.hypot(u / rx, v / ry) * 0.5
            near = r < 1.15
            q = paint.tone(kit.sample(target, x0 + u[near] - 0.5, y0 + v[near] - 0.5), 0.98)
            c[near] += (q - c[near]) * smooth(1.12, 0.86, r[near] + 0.25 * noise(s.p[m][near], 40, 108))[:, None]
        s.colour[m] = c
    # The torn hem is the pale shirt itself, frayed, and so is the edge of the rips.
    m = s.kind == "cuff"
    q, (across, along) = s.p[m], s.grid[m].T
    c = paint.work_shirt(q, *s.metres[m].T, np.full(m.sum(), -0.55), 121) * 1.06
    strands = noise(np.column_stack([across * 9, along * 0.35, np.full(m.sum(), s.p[m][:, 2])]), 9, 127)
    mix(c, [0.40, 0.33, 0.25], smooth(0.02, 0.16, strands) * smooth(0.30, 0.75, along) * 0.85)
    mix(c, [0.86, 0.77, 0.68], smooth(-0.04, -0.24, strands) * smooth(0.05, 0.3, along) * 0.6)
    mix(c, [0.46, 0.10, 0.085], smooth(0.12, 0.30, rough(q, 12, 128)) * 0.75)
    c *= (1 - 0.15 * smooth(0.10, 0.0, along))[:, None]
    s.colour[m] = c
    m = (s.kind == "lining") & (abs(s.p[:, 2]) > 0.45) & (s.p[:, 1] > 1.1)
    s.colour[m] = paint.work_shirt(s.p[m], *s.metres[m].T, np.full(m.sum(), -0.55), 121) * 0.55
    m = s.kind == "tear"
    q, along = s.p[m], s.grid[m, 1]
    c = paint.work_shirt(q, *s.metres[m].T, np.full(m.sum(), -0.55), 111) * 1.04
    mix(c, [0.50, 0.16, 0.14], smooth(0.42, 0.75, along + 0.5 * noise(q, 40, 112)) * 0.95)
    mix(c, [0.50, 0.20, 0.17], smooth(0.05, 0.30, noise(q, 30, 129)) * 0.5)
    s.colour[m] = c
    m = s.kind == "fore"
    c = s.colour[m]
    c *= [0.94, 0.83, 0.80]
    mix(c, [0.58, 0.13, 0.10], smooth(0.02, 0.30, rough(s.p[m], 11, 109)) * 0.75)
    s.colour[m] = c
    # The tendons of a fat hand hardly show.
    m = s.kind == "hand"
    c = s.colour[m]
    mix(c, [0.60, 0.40, 0.30], 0.45 + 0.4 * rough(s.p[m], 16, 114))
    mix(c, [0.58, 0.12, 0.09], smooth(0.02, 0.24, rough(s.p[m], 13, 115)) * 0.8)
    s.colour[m] = c
    # Fingers dipped in blood, the nails still showing.
    m = s.kind == "finger"
    c, along = s.colour[m], s.grid[m, 1]
    # Their roots run into the palm without a dark notch.
    c /= (1 - 0.32 * smooth(0.16, 0.0, along))[:, None]
    wet = smooth(0.22, 0.70, along + 0.7 * noise(s.p[m], 26, 110))
    wet *= 1 - 0.85 * smooth(0.27, 0.32, c[:, 2])
    mix(c, [0.60, 0.105, 0.080], wet * 0.60)
    mix(c, [0.80, 0.30, 0.22], wet * smooth(0.12, 0.34, rough(s.p[m], 30, 113)) * 0.5)
    s.colour[m] = c


paint.paint_shirt, paint.paint_legs, paint.paint_head, paint.paint_face = paint_shirt, paint_legs, paint_head, paint_face
GROUPS = [("shirt", "lapel", "collar"), ("apron",), ("sleeve", "cuff", "tear"), ("short", "pocket"), ("seat",), ("hand", "finger", "fore"), ("calf",), ("foot", "toe", "band", "slab"), ("scalp", "lock"), ("neck",)]


def take_over(s, source, target, lod):
    """Coarse surfaces take LOD0's finished colour; the face is painted again on its flat planes."""
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(source["k"], names) & ~np.isin(source["k"], ("slab",))
        if rows.any():
            _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.04]).query(np.c_[s.p[rows], s.n[rows] * 0.04], k=6 if lod == 1 else 12)
            s.colour[rows] = source["c"][pool][pick].mean(1)
    s.colour[s.kind == "stub"] = [0.45, 0.05, 0.05]
    # The far sandals are one shape with the feet: sole and straps are paint.
    m = s.kind == "foot"
    q = ungrown(s.p[m])
    at = ((q * np.column_stack([np.ones((len(q), 2)), np.sign(q[:, 2])])) - frame(1)[0]) @ frame(1)[1]
    strap = np.max([smooth(0.040, 0.030, abs(at - a)) for a in (0.015, 0.105, 0.190)], 0) * smooth(0.30, 0.25, q[:, 1])
    c = s.colour[m]
    mix(c, np.array(HIDE) * 0.85, np.maximum(strap, smooth(FLOOR + 0.030, FLOOR + 0.010, q[:, 1])))
    s.colour[m] = c
    m = s.kind == "scalp"
    # Of the locks alone: the shaded edge under them would draw a band round the brow.
    pool = source["k"] == "lock"
    _, pick = cKDTree(source["p"][pool]).query(s.p[m], k=40)
    s.colour[m] = source["c"][pool][pick].mean(1) * (1.08 + 0.30 * smooth(-0.02, 0.06, body.upright(s.p[m])[:, 0]))[:, None]
    m = s.kind == "shirt"
    q = s.p[m]
    ahead, z, h = q[:, 0] > -0.10, abs(q[:, 2]), q[:, 1]
    side = np.where(ahead, np.where(h > 1.36, strap_side(h), 9), np.where(h > 1.0, np.interp(h, [1.03, 1.655], [0.09, 0.225]), 9))
    band = np.maximum(smooth(0.062, 0.040, abs(z - side)), smooth(0.048, 0.030, abs(np.where(q[:, 0] < 0.12, h - 1.005, 9))))
    c = s.colour[m]
    c += (paint.finish(denim(q, z, h, 72), s.kind[m]) - c) * band[:, None]
    s.colour[m] = c
    m = s.kind == "head"
    u = body.upright(s.p[m])
    c = paint.finish(paint_face(u, target, False), s.kind[m])
    # The skull shows between the few flat locks at the temples: hair there.
    hair = np.isin(s.kind, ("scalp", "lock"))
    mix(c, s.colour[hair].mean(0), smooth(0.248, 0.258, u[:, 1]))
    mix(c, s.colour[hair].mean(0), smooth(0.110, 0.140, u[:, 1]) * smooth(0.086, 0.100, abs(u[:, 2])))
    s.colour[m] = c


def unseen(q, flat, views=90):
    """Triangles of the rigid head that others of it hide from every side."""
    i = np.arange(views) + 0.5
    up, a = 1 - 1.75 * i / views, i * np.pi * (1 + 5**0.5)
    ways = np.column_stack([np.sqrt(1 - up**2) * np.cos(a), up, np.sqrt(1 - up**2) * np.sin(a)])
    spots = np.einsum("sk,tkx->tsx", np.array([(1, 1, 1), (8, 1, 1), (1, 8, 1), (1, 1, 8)]) / np.array([[3], [10], [10], [10]]), q)
    e1, e2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
    hidden = np.ones(len(q), bool)
    for way in ways:
        p = np.cross(way, e2)
        det = np.einsum("ij,ij->i", e1, p)
        safe = np.where(abs(det) < 1e-12, 1e-12, det)
        for t in np.flatnonzero(hidden & (flat @ way > 0.02)):
            for spot in spots[t]:
                d = spot - q[:, 0]
                u = np.einsum("ij,ij->i", d, p) / safe
                s = np.cross(d, e1)
                v = s @ way / safe
                if not ((u >= 0) & (v >= 0) & (u + v <= 1) & (np.einsum("ij,ij->i", e2, s) / safe > 1e-4)).any():
                    hidden[t] = False
                    break
    return hidden


def surface(lod, near):
    # On the smallest maps GRILL still has to be read.
    lofts.DENSITY["apron"] = (2.1, 2.6, 4.2)[lod]
    BELLY[0] = float(lod == 0)
    sculpted = body.sculpt(lod)
    points, faces, uv, weights, names, grid, number = sculpted
    keep = names[faces[:, 0]] != "metal"  # No buckles on this apron.
    if lod == 0:
        # Never seen: the shirt right under the bib.
        q = points[faces]
        turn = abs(np.arctan2(q[..., 2], q[..., 0] + 0.05)).max(1)
        keep &= ~((names[faces[:, 0]] == "shirt") & (q[..., 0].min(1) > 0.0) & (q[..., 1].max(1) < 1.42) & (turn < np.interp(q[..., 1].max(1), [1.10, 1.42], [0.95, 0.56])))
        # Nor what lies under the hair, nor the foot where it stands on the sandal.
        flat = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        flat /= np.maximum(np.linalg.norm(flat, axis=1), 1e-12)[:, None]
        kind = names[faces[:, 0]]
        hairy = np.flatnonzero(np.isin(kind, ("lock", "scalp", "head")))
        keep[hairy[unseen(q[hairy], flat[hairy])]] = False
        keep &= ~((kind == "toe") & (flat[:, 1] < -0.70))
        keep &= ~((kind == "foot") & (flat[:, 1] < -0.8) & (q[..., 1].max(1) < 0.115))
    if lod == 1:
        # Out here nobody sees the seat's underside between the thighs, nor the hair's edge turn in to the skin.
        q = points[faces]
        keep &= ~((names[faces[:, 0]] == "seat") & (q[..., 1].max(1) < 0.70))
        keep &= ~((names[faces[:, 0]] == "scalp") & (grid[faces][..., 1].min(1) < 1e-6))
    if lod == 2:
        # The apron alone closes the belly: with the shirt behind it, one of the two would cut the other in a stride.
        q = points[faces]
        keep &= ~((names[faces[:, 0]] == "shirt") & (q[..., 0].min(1) > 0.0) & (q[..., 1].max(1) < 1.5) & (abs(q[..., 2]).max(1) < 0.40))
    sculpted = (points, faces[keep], *sculpted[2:])
    faces = sculpted[1]
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    size = paint.SIZE[lod]
    s = kit.Spot(sculpted, uv, size)
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
    if lod == 0:
        rows = np.flatnonzero(names == "apron")
        mine = grid[rows]
        first = mine[mine[:, 1] == mine[0, 1]][:, 0]
        s.apron = first, np.r_[-1.0, HEMLINE[:, 0], 1.0]
        for job in (paint_shirt, paint_arms, paint_legs):
            job(s, target)
        paint.paint_inside(s)
        paint_head(s, target)
        s.colour = paint.finish(s.colour, s.kind)
        near.update(p=s.p[::2], n=s.n[::2], c=s.colour[::2], k=s.kind[::2])
    else:
        take_over(s, near, target, lod)
    texture = np.zeros((size, size, 3))
    texture[s.used] = s.colour
    texture = texture[tuple(distance_transform_edt(~s.used, return_distances=False, return_indices=True))]
    if lod == 0:
        texture = np.clip(texture + 0.55 * (texture - gaussian_filter(texture, (2.4, 2.4, 0))), 0, 1)
    return sculpted, uv, texture


def pack(sizes, pad=0.004):
    """In place of the nurse's shelves, which left a third of the map empty: each rectangle (width, height) goes where it leaves the least room beside it."""

    def fill(k):
        free, spots = [(pad, pad, 1.0, 1.0)], [None] * len(sizes)
        for i in sorted(range(len(sizes)), key=lambda i: -max(sizes[i])):
            w, h = sizes[i][0] * k + pad, sizes[i][1] * k + pad
            fits = [(min(c - a - w, d - b - h), max(c - a - w, d - b - h), a, b) for a, b, c, d in free if c - a >= w and d - b >= h]
            if not fits:
                return None
            x, y = spots[i] = min(fits)[2:]
            rest = []
            for a, b, c, d in free:
                if x >= c or x + w <= a or y >= d or y + h <= b:
                    rest.append((a, b, c, d))
                else:
                    rest += [q for q in ((a, b, x, d), (x + w, b, c, d), (a, b, c, y), (a, y + h, c, d)) if q[2] - q[0] > 2 * pad and q[3] - q[1] > 2 * pad]
            rest = list(dict.fromkeys(rest))
            free = [q for q in rest if not any(o != q and o[0] <= q[0] and o[1] <= q[1] and o[2] >= q[2] and o[3] >= q[3] for o in rest)]
        return spots

    lo, hi, best = 0.05, 5.0, None
    for _ in range(16):
        k = (lo + hi) / 2
        spots = fill(k)
        if spots:
            best, lo = (k, spots), k
        else:
            hi = k
    print("texels per metre", round(best[0], 4), "were", round(shelves(sizes)[0], 4), flush=True)
    return best


shelves, lofts.pack = lofts.pack, pack

STUMPS = {
    "head": ((0.080, 1.625, 0), (0.1, 1, 0), 0.130),
    **{"arm" + s: ((0.030, 1.490, k * 0.455), (0.0, -0.44, k * 0.90), 0.130) for s, k in (("L", -1), ("R", 1))},
    **{"foreArm" + s: ((0.138, 1.326, k * 0.662), (0.36, -0.59, k * 0.73), 0.100) for s, k in (("L", -1), ("R", 1))},
    **{"leg" + s: ((-0.010, 0.700, k * 0.245), (0.05, -0.95, k * 0.10), 0.170) for s, k in (("L", -1), ("R", 1))},
}


def write(ID, SCALE, STUMPS, surface):
    """Maps and meshes of a figure on this body, one per LOD, for its build.py."""
    near = {}
    sys.path.insert(0, str(ROOT / "tools/assets"))
    low = importlib.import_module("albedo-low")
    bones = [b["name"] for b in json.loads((paint.CACHE / f"{ID}.lod0.json").read_text())["bones"]]
    order_of = np.array([bones.index(name) for name in lofts.JOINTS])
    for lod in range(3):
        sculpted, uv, texture = surface(lod, near)
        points, faces, _, weights, names, _, _ = sculpted
        kinds, count = np.unique(names[faces[:, 0]], return_counts=True)
        print(lod, len(faces), dict(zip(kinds.tolist(), count.tolist())), flush=True)
        size = len(texture)
        image = Image.fromarray(np.rint(texture * 255).astype(np.uint8))
        image.save(WEB / f"skin.{ID}.lod{lod}.webp", quality=78 if lod == 0 else 95)
        for suffix, share in (("mid", 2), ("low", 4)):
            low.downscale(str(WEB / f"skin.{ID}.lod{lod}.webp"), str(WEB / f"skin.{ID}.lod{lod}.{suffix}.webp"), share)
        rgb = np.zeros((len(points), 3))
        rgb[faces.ravel()] = kit.sample(texture, uv[:, :, 0].ravel() * size - 0.5, (1 - uv[:, :, 1].ravel()) * size - 0.5)
        rgb = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
        order = np.argsort(-weights, axis=1)[:, :4]
        top = np.take_along_axis(weights, order, 1)
        used, again = np.unique(faces, return_inverse=True)
        stumps = {k: [(np.array(a) * SCALE).tolist(), b, r * SCALE] for k, (a, b, r) in STUMPS.items()}
        np.savez(paint.CACHE / f"{ID}.lod{lod}.npz", v=points[used] * SCALE, f=again.reshape(-1, 3), uv=uv.reshape(-1, 2), rgb=rgb[used], n=kit.shading(sculpted)[used], joint=order_of[order][used], w=(top / top.sum(1, keepdims=True))[used], stumps=json.dumps(stumps))


if __name__ == "__main__":
    write(ID, SCALE, STUMPS, surface)
