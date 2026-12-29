"""The infected neighbour in his bathrobe, on the infected butcher's body: only what differs is modelled and painted here.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.bathrobe-neighbor/figure.py

He has the butcher's proportions at five eighths of his size (tools/assets/fit-butcher-rig.ts), and takes arms, hands,
wounds, weights and paint tools from him, the skull, ears, strands and far tiers from the barbecue dad. New are the robe
with its shoulder cape, the sash, wide sleeves, slippers, the roar, the swept hair and all colours. stage.sh runs all.
"""

import importlib.util
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("bbq_figure", HERE.parent / "skin.inf.bbq-dad/figure.py")
dad = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(dad)
body, paint, kit, lofts = dad.body, dad.paint, dad.kit, dad.lofts
smooth, tube, ends, spline, SIDE = body.smooth, body.tube, body.ends, body.spline, body.SIDE
mix, line, noise, rough, crease, picture = paint.mix, paint.line, paint.noise, paint.rough, paint.crease, paint.picture
original = lambda f: f.__defaults__[0]

dad.ID, dad.SCALE = "inf.bathrobe-neighbor", 1.181 / 1.558 * 1.439 / 1.745
dad.WIDE = np.ones(3)

# ---------------------------------------------------------------- shape: tables
body.LARGE = 1.98
body.JUT = np.array([0.060, -0.090, 0])
MOUTH = dad.MOUTH = body.MOUTH = (0.100, 0.060, 0.049)
EYE = body.EYE
SKULL = dad.SKULL = np.array([  # height over the chin, back, front, half width
    (0.000, 0.010, 0.090, 0.046), (0.014, -0.030, 0.120, 0.076), (0.032, -0.062, 0.125, 0.097), (0.050, -0.088, 0.117, 0.112), (0.066, -0.106, 0.110, 0.121),
    (0.083, -0.124, 0.105, 0.128), (0.100, -0.128, 0.103, 0.132), (0.117, -0.130, 0.101, 0.135), (0.134, -0.132, 0.100, 0.136), (0.151, -0.134, 0.099, 0.136),
    (0.170, -0.134, 0.097, 0.135), (0.188, -0.134, 0.094, 0.133), (0.206, -0.134, 0.090, 0.131), (0.226, -0.134, 0.088, 0.129), (0.252, -0.130, 0.092, 0.126), (0.292, -0.105, 0.086, 0.106), (0.340, -0.055, 0.045, 0.050),
])
body.KNEE, body.ANKLE = body.KNEE * [1, 1, 1.06], body.ANKLE * [1, 1, 1.09]
body.FOOT = FOOT = np.array([-0.030, 0, 0.440])
TRUNK = body.TRUNK = np.array([  # y, back, front, half width: a flared skirt, tied at the waist, a broad back
    (0.200, -0.350, 0.424, 0.800), (0.360, -0.355, 0.416, 0.785), (0.460, -0.360, 0.406, 0.760), (0.600, -0.366, 0.388, 0.710), (0.740, -0.368, 0.356, 0.630), (0.860, -0.352, 0.328, 0.520),
    (0.940, -0.350, 0.300, 0.420), (0.990, -0.340, 0.288, 0.400), (1.040, -0.350, 0.294, 0.415), (1.110, -0.378, 0.312, 0.450), (1.210, -0.410, 0.318, 0.490), (1.310, -0.432, 0.300, 0.515),
    (1.410, -0.438, 0.268, 0.525), (1.500, -0.428, 0.225, 0.515), (1.580, -0.400, 0.180, 0.480), (1.650, -0.350, 0.125, 0.400), (1.710, -0.270, 0.055, 0.260),
])
body.SLEEVE = np.array([  # x, y, z, half depth, half thickness
    (-0.085, 1.450, 0.250, 0.090, 0.070), (-0.075, 1.490, 0.310, 0.145, 0.105), (-0.050, 1.520, 0.390, 0.195, 0.150), (-0.012, 1.520, 0.475, 0.228, 0.196), (0.030, 1.466, 0.550, 0.224, 0.196), (0.068, 1.410, 0.608, 0.222, 0.196),
    (0.105, 1.358, 0.660, 0.226, 0.202), (0.140, 1.312, 0.702, 0.228, 0.206), (0.165, 1.280, 0.730, 0.222, 0.200),
])
# The cape is laid over this; the sleeve itself keeps a little below, so no fold of it breaks through.
COVER = body.SLEEVE.copy()
body.SLEEVE[:4, 3:] *= [[0.60], [0.62], [0.68], [0.82]]
# The mouth hangs round the forearm; its last rows turn in and close on the flesh.
body.CUFF = np.array([(0.140, 1.312, 0.702, 0.214, 0.192), (0.188, 1.272, 0.739, 0.224, 0.203), (0.258, 1.233, 0.772, 0.212, 0.196), (0.348, 1.190, 0.804, 0.212, 0.200), (0.322, 1.206, 0.794, 0.180, 0.168), (0.215, 1.257, 0.756, 0.128, 0.120)])
# The butcher's and the dad's own arms are thicker; in these sleeves they come through at the elbow.
body.FORE[:4, 3:] = [(0.122, 0.118), (0.128, 0.122), (0.140, 0.134), (0.182, 0.170)]
for _s in (1, -1):
    dad.STUMPS["foreArm" + SIDE[_s]] = ((0.18, 1.257, 0.748 * _s), (0.36, -0.59, 0.73 * _s), 0.135)
body.TEAR = {1: (0.21, 4.5, 0.085, 0.85), -1: (0.24, 4.5, 0.055, 0.45)}
lofts.DENSITY |= {"robe": 1.35, "mantle": 1.45, "sash": 1.3, "knot": 1.3, "tail": 1.6, "fringe": 0.7, "frill": 0.7, "lining": 0.5, "calf": 1.0, "slipper": 1.35, "sole": 0.8, "head": 2.7, "scalp": 0.9, "lock": 1.15, "sleeve": 1.15, "cuff": 1.0, "fore": 0.9}


# ---------------------------------------------------------------- hair: swept back from a high forehead
def scalp(turn, rise, lift=0.0):
    t, r = np.radians(turn), np.radians(rise)
    c, s = np.cos(t), np.sin(t)
    deep, down = np.where(c > 0, 0.124, 0.165), np.where(np.asarray(rise) < 0, 0.175, 0.160)
    return dad.WHORL + np.stack([np.cos(r) * c * (deep + lift), np.sin(r) * (down + lift), np.cos(r) * s * (0.150 + lift)], -1)


def hairline(turn):
    a = abs((np.asarray(turn, float) + 180) % 360 - 180)
    return np.interp(a, [0, 14, 34, 55, 72, 92, 112, 180], [50, 54, 54, 44, 25, 12, -34, -52])


# Root: bearing, rise; tip: bearing, rise, distance off the head; half width. His right; the left differs a little.
ROOTS = [
    # Thick single locks from the brow and the temples, laid back over the head and out to the sides.
    ((22, 54), (92, 54, 0.066), 0.040), ((42, 50), (112, 38, 0.082), 0.041), ((62, 38), (126, 24, 0.094), 0.038), ((80, 27), (138, 10, 0.080), 0.031),
    # A second row stands in the gaps of the first.
    ((14, 70), (104, 74, 0.040), 0.048), ((60, 68), (138, 50, 0.062), 0.052), ((94, 46), (152, 24, 0.088), 0.048),
    # Down the back of the head in rows.
    ((120, 66), (160, 36, 0.078), 0.062), ((122, 24), (152, -4, 0.080), 0.054), ((156, 40), (170, 0, 0.076), 0.060),
    ((118, 4), (138, -27, 0.052), 0.042), ((146, -2), (158, -34, 0.050), 0.054),
]


def locks():
    out = [((4, 55), (78, 70, 0.036), 0.044), ((-6, 80), (-110, 70, 0.038), 0.054), ((180, 84), (184, 22, 0.074), 0.070), ((180, -4), (180, -37, 0.036), 0.054)]
    for i, ((a, r), (b, q, off), wide) in enumerate(ROOTS):
        out.append(((a, r), (b, q, off), wide))
        out.append(((-a - 3 * np.sin(i), r + 2 * np.cos(i * 1.7)), (-b + 9 * np.sin(i * 1.7), q + 7 * np.cos(i * 2.3), off * (1 + 0.16 * np.sin(i * 2.1 + 1))), wide * (1 + 0.10 * np.sin(i * 1.3))))
    return out


def hair(g, lod):
    """Thick curling locks in overlapping rows: each rises off the head, swings to one side and hooks back at its tip."""
    n, m = ((14, 3), (6, 3), (4, 3))[lod]
    turn = np.arange(n) * 360 / n + (180 / n if lod else 0)
    low = dad.hairline(turn)
    # Near the crown it fills the gaps between the locks.
    full = np.interp(np.linspace(0, 1, m), [0, 0.5, 1], ((0.003, 0.018, 0.026), (0.013, 0.020, 0.026), (0.020, 0.031, 0.041))[lod])
    rows = [scalp(turn, low + (90 - low) * t, lift) for t, lift in zip(np.linspace(0, 1, m), full)]
    g.crown("scalp", np.array([scalp(turn, low - 3, -0.026 if lod == 0 else 0.004), *rows]), away=dad.WHORL)
    for i, ((a0, r0), (a1, r1, off), width) in enumerate(locks()):
        # Far away each of the upper locks is a plain spike, so the outline stays.
        if lod and i not in FAR[lod]:
            continue
        front = r1 > 30
        off = off * (1, 0.8, 0.35)[lod]
        # The front row is seen from close by and bends the most.
        t = np.array([0.30, 1.0]) if lod else np.array([0, 0.18, 0.39, 0.62, 0.82, 0.94, 1] if 4 <= i < 10 else [0, 0.30, 0.60, 0.82, 0.94, 1])
        # At the sides they lie close; over the brow they rise.
        belly = np.interp(abs((a0 + 180) % 360 - 180), [20, 60, 100], [0.012, 0.018, 0.028]) * (1 + 0.25 * np.sin(i * 2.9))
        lift = -0.014 + belly * np.sin(np.pi * np.minimum(t * 1.2, 1)) + off * (1.45 * t**3.6 if front else 1.3 * t**2.8)
        p = scalp(a0 + (a1 - a0) * t, r0 + (r1 - r0) * t, lift)
        out, up = np.gradient(p, axis=0), p - dad.WHORL
        across = np.cross(out[len(t) // 2], up[len(t) // 2])
        across /= np.linalg.norm(across)
        # The belly hangs, the tip curls up. In the middle and down the back they turn by turns.
        way = np.sign(across[1]) if front and abs(across[1]) > 0.15 else 1 if np.sin(i * 2.4 + 0.5) > 0 else -1
        # Above the brow they lie side by side instead of curling into a knot.
        way = way * np.interp(abs(a0), [10, 30, 50], [0.15, 0.60, 1]) if front else way
        # Over the ears they lie straight and leave them bare.
        sway = 0.45 if 70 < abs(a0) < 90 else 1.0
        if lod:
            p = p + np.multiply.outer(way * width * (-0.45 * np.sin(np.pi * t) + 1.75 * t**3), across)
            size = width * np.array([(1.35, 2.0)[lod - 1], 0.01])
            grid = tube(np.column_stack([p, size, size * 0.74]), 3, across, -np.pi / 2)
        else:
            p = p + np.multiply.outer(way * width * sway * (-0.58 * np.sin(np.pi * t**0.9) + 2.4 * t**3.8), across)
            size = width * np.interp(t, [0, 0.30, 0.60, 0.82, 0.94, 1], [0.66, 1.04, 1.00, 0.70, 0.37, 0.02])
            grid = tube(np.column_stack([p, size, size * 0.80]), 4, across, -np.pi / 2)
        grid[-1] = p[-1]
        g.crown("lock", grid)


FAR = {1: (0, 1, *range(4, 18)), 2: (6, 7)}


dad.scalp, dad.hairline, body.hair = scalp, hairline, hair
body.neck = lambda g, lod, base=original(dad.neck): base(g, lod) if lod < 2 else None


# ---------------------------------------------------------------- robe
# Columns by bearing: 0 ahead, his right positive, from the edge of the right panel round the back to the left one.
TURNS = np.array([0, 9, 21, 35, 51, 69, 89, 112, 138, 165, 195, 222, 248, 270, 290, 308, 324, 338, 348.0])
FLOOR_HEM = 0.325
# The skirt falls in deep folds: every other column stands out, by uneven amounts.
FOLDS = np.where(np.arange(len(TURNS)) % 2, 0.062, -0.050) * (1 + 0.35 * np.sin(np.arange(len(TURNS)) * 2.3)) * np.interp(TURNS, [0, 12, 30, 320, 338, 348], [0.2, 0.5, 1, 1, 0.5, 0.2])


def hem(turn):
    """Ragged; the left panel ends higher."""
    a = np.asarray(turn, float)
    return FLOOR_HEM + 0.014 * np.sin(np.radians(a) * 5 + 1) + 0.012 * np.sin(np.radians(a) * 11) + 0.055 * smooth(270, 340, a) - 0.03 * smooth(30, 0, a)


def robe_at(turn, y, off=0.0):
    """Surface of the robe by its columns: below the sash the two panels part in front."""
    a, y = np.asarray(turn, float), np.asarray(y, float)
    shut, low = smooth(0.80, 0.93, y), smooth(0.85, 0.35, y)
    a = a - 9 * shut * np.exp(-a / 22) + (5 * shut - 9 * low) * np.exp(-(348 - a) / 22)
    return body.trunk(np.radians(a), y, off)


def robe_weights(p):
    y, z = p[..., 1], p[..., 2]
    chest = smooth(0.92, 1.22, y)
    leg, right = (0.95 - 0.10 * smooth(-0.05, 0.20, p[..., 0])) * smooth(0.92, 0.56, y), smooth(-1, 1, z / (0.20 + 0.14 * smooth(0.05, -0.25, p[..., 0])))
    leg = leg * (1 - 0.35 * smooth(0.10, 0.24, p[..., 0]) * smooth(0.20, 0.06, abs(z)))
    # The hem follows the calves, more so behind them.
    shin = leg * smooth(0.54, 0.26, y) * (0.44 - 0.20 * smooth(-0.15, 0.20, p[..., 0]))
    leg = leg - shin
    keep = 1 - chest
    return {"torso": chest, "hip": keep * (1 - leg - shin), "legR": keep * leg * right, "legL": keep * leg * (1 - right), "shinR": keep * shin * right, "shinL": keep * shin * (1 - right)}


def robe(g, lod):
    if lod:
        n = (0, 8, 6)[lod]
        turn = np.arange(n) * 2 * np.pi / n + np.pi / n
        rows = [0.30, 0.62, 0.97, 1.36, 1.71] if lod == 1 else [0.30, 0.97, 1.45, 1.71]
        grid = np.array([body.trunk(turn, y, 0.015 * lod) for y in rows])
        grid[-1] = np.column_stack([-0.07 + 0.14 * np.cos(turn), np.full(n, 1.69) - 0.02 * np.cos(turn), 0.17 * np.sin(turn)])
        # Closed at the top, for when the head is gone: raw flesh, or on the smallest body the cloth itself.
        if lod == 2:
            grid[-1] = [-0.05, 1.70, 0]
        g.add("robe", grid, robe_weights(grid))
        if lod == 1:
            g.add("stub", np.array([grid[-1] - [0, 0.012, 0], np.repeat([[-0.03, 1.60, 0]], n, 0)]), {"torso": 1}, away=(-0.05, 1.2, 0))
        return
    grid, a = [], np.radians(TURNS)
    out = np.column_stack([np.cos(a), np.zeros(len(a)), np.sin(a)])
    for v in (0.0, 0.42, 0.60, 0.74, 0.86, 0.945, 1.10, 1.22, 1.36, 1.54, 1.71):
        y = np.maximum(v, hem(TURNS)) if v == 0 else np.full(len(TURNS), v)
        low, waist = smooth(0.92, 0.40, y), np.exp(-(((y - 0.985) / 0.10) ** 2))
        fold = low * FOLDS * (1 + 0.15 * np.sin(9 * y + a))  + 0.010 * waist * np.sin(14 * a) + 0.008 * np.sin(5 * a + 7 * y) * smooth(1.66, 1.5, y)
        grid.append(robe_at(TURNS, y) + out * fold[:, None])
    grid = np.array(grid)
    # Both front edges are turned in, so the cloth has a thickness.
    rim = grid[:, [0, -1]] + (body.MIDDLE - grid[:, [0, -1]]) * [0.10, 0, 0.10]
    grid = np.concatenate([rim[:, :1], grid, rim[:, 1:]], 1)
    g.add("robe", grid, robe_weights(grid), closed=False, away=(-0.05, 0.95, 0))
    shrink = lambda p, k: (p - body.MIDDLE) * [k, 1, k] + body.MIDDLE
    # Up to the front edges, not round them. Its first strip is the thickness of the hem.
    cloth = grid[:, 1:-1]
    inner = np.array([cloth[0], shrink(cloth[0], 0.945) + [0, 0.012, 0], shrink(cloth[4], 0.86), np.repeat([[-0.05, 0.90, 0]], cloth.shape[1], 0)])
    g.add("lining", inner, robe_weights(inner), closed=False, away=(-0.05, 0.60, 0), inside=True)
    collar = grid[-1, 1:-1:2]
    a = a[::2]
    ring = np.column_stack([0.005 + 0.110 * np.cos(a), np.full(len(a), 1.620), 0.112 * np.sin(a)])
    g.add("neck", np.array([collar - [0, 0.006, 0], ring]), {"torso": 1}, away=(-0.05, 1.2, 0))
    fringe(g, grid[0, 1:-1], 99, robe_weights, 0.056, 3)


def fringe(g, edge, n, weights, long, seed, down=(0, -1.0, 0), name="fringe"):
    """A torn edge as a row of threads."""
    way = np.r_[0, np.cumsum(np.linalg.norm(np.diff(edge, axis=0), axis=1))]
    t = np.linspace(0, way[-1], n)
    top = np.column_stack([np.interp(t, way, edge[:, k]) for k in range(3)])
    i = np.arange(n)
    # Tongues of cloth, frayed into threads of uneven length.
    reach = np.where(i % 2, 0.004 + 0.4 * long * (0.5 + 0.5 * np.sin(i * 0.37 + seed)), long * (0.75 + 0.35 * np.sin(i * 2.7 + seed) + 0.35 * np.sin(i * 0.61 + 2 * seed)) + 0.010)
    middle = edge.mean(0)
    out = (top - middle) * [1, 0, 1]
    out /= np.linalg.norm(out, axis=1)[:, None]
    side = np.gradient(top, axis=0)
    tip = top + np.asarray(down) * reach[:, None] + side * (0.55 * np.sin(i * 4.1 + seed))[:, None] + out * 0.006
    top = top - np.asarray(down) * 0.010 + out * 0.003
    grid = np.array([top, tip])
    g.add(name, grid, {k: np.repeat(v[:1], 2, 0) for k, v in weights(grid).items()}, closed=False, away=middle - np.asarray(down) * 0.05)


# ---------------------------------------------------------------- sash
DROOP = 0.055  # The belt hangs lower in front, clear of the collar when he bends.


def sash(g, lod):
    if lod:
        return
    a = np.linspace(0, 2 * np.pi, 17)[:-1]
    rows = []
    for d, o in ((-0.086, -0.012), (-0.066, 0.044), (-0.012, 0.036), (0.020, 0.058), (0.054, 0.044), (0.070, -0.010)):
        rows.append(body.trunk(a, 0.985 + d - DROOP * smooth(-0.2, 1.0, np.cos(a)) + 0.007 * np.sin(a * 3 + d * 30), o))
    rows = np.array(rows)
    g.add("sash", rows, robe_weights(rows), away=(-0.05, 0.985, 0))
    tail(g, [(0.915, 13), (0.86, 15), (0.74, 16), (0.62, 16), (0.52, 17)], (0.036, 0.052, 0.060, 0.065, 0.068), 0.034, 0)
    tail(g, [(0.920, 0), (0.84, 3), (0.73, 4), (0.59, 5), (0.44, 6)], (0.040, 0.072, 0.084, 0.092, 0.098), 0.058, 1)
    tail(g, [(0.935, -6), (0.945, -17), (0.90, -28), (0.79, -35), (0.640, -37)], (0.040, 0.078, 0.112, 0.138, 0.150), 0.070, 2)
    # The knot: the belt is gathered from both sides, and one turn of it is wrapped over the middle, a little askew.
    p = knot_place()
    gather = [(*(p + np.array([x, y, z])), a, b) for x, y, z, a, b in ((-0.022, 0.012, 0.128, 0.040, 0.026), (0.000, 0.006, 0.070, 0.062, 0.044), (0.004, -0.004, -0.070, 0.060, 0.044), (-0.022, -0.004, -0.128, 0.038, 0.026))]
    gather = tube(gather, 6, (0, 1.0, 0))
    g.add("knot", gather, robe_weights(np.tile(p, (*gather.shape[:2], 1))))
    wrap = [(*(p + np.array([x, y, z])), a, b) for x, y, z, a, b in ((-0.030, 0.070, 0.030, 0.044, 0.020), (0.026, 0.064, 0.022, 0.058, 0.026), (0.060, 0.016, 0.006, 0.068, 0.030), (0.054, -0.040, -0.012, 0.062, 0.028), (0.000, -0.082, -0.024, 0.044, 0.020))]
    wrap = tube(wrap, 6, (0, 0.25, 1.0))
    g.add("knot", wrap, robe_weights(np.tile(p, (*wrap.shape[:2], 1))))


def knot_place():
    return body.trunk(np.radians(-1.0), 0.975 - DROOP, 0.056)


def tail(g, path, half, off, kind):
    """An end of the sash, laid over the skirt."""
    grid = []
    for i, ((y, turn), wide) in enumerate(zip(path, half)):
        t = i / (len(path) - 1)
        middle = robe_at(turn % 360, y, off)
        a = np.radians(turn)
        ahead, across = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
        if kind == 2:
            # The bow stands off and turns its broad end down.
            middle = middle + ahead * 0.055 * np.sin(np.pi * min(t * 1.3, 1))
            across = across * smooth(0.0, 0.7, t) + np.array([0, 1.0, 0]) * (1 - smooth(0.0, 0.7, t))
            across /= np.linalg.norm(across)
        k = np.array([-1.0, -0.92, -0.35, 0.30, 0.92, 1.0])
        lift = np.array([-0.026, 0.0, 0.016, 0.004, 0.012, -0.026]) + 0.007 * np.sin(k * 5 + i * 1.3 + kind)
        row = middle + np.multiply.outer(k * wide, across) + np.multiply.outer(lift, ahead)
        if i == len(path) - 1:
            row[:, 1] += 0.018 * np.sin(k * 7 + kind) + 0.010 * k
        grid.append(row)
    grid = np.array(grid)
    grid = np.array([*grid, grid[-1] - np.array([0.030, -0.006, 0])])
    g.add("tail", grid, robe_weights(grid), closed=False, away=(-0.05, 0.80, 0))
    # Its end is frayed: loose threads of uneven length.
    k, i = np.linspace(0, 5, 7), np.arange(7)
    top = np.column_stack([np.interp(k, np.arange(6), grid[-2][:, c]) for c in range(3)])
    tip = top + np.outer(np.where(i % 2 == 0, 0.010, 0.050 + 0.016 * np.sin(i * 2.7 + kind)), [0.05, -1, 0])
    threads = np.array([top + [0.002, 0.008, 0], tip])
    g.add("fringe", threads, {j: np.repeat(w[:1], 2, 0) for j, w in robe_weights(threads).items()}, closed=False, away=(-0.05, 0.80, 0))


# ---------------------------------------------------------------- cape
HEART = np.array([-0.08, 1.32, 0.0])
CAPE = np.array([13, 20, 27, 34, 46, 60, 76, 92, 108, 126, 146, 180])
CAPE_HEM = np.array([14, 1, 11, -1, 11, 20, 20, 29, 21, 17, 4, 1.0])
CAPE_ROWS = np.array([0, 0.20, 0.42, 0.63, 0.82, 0.93, 1.0])


def cape(g, lod):
    """A broad torn collar over chest, shoulders and back, laid on whatever cloth lies outermost."""
    if lod == 1:
        turn = np.arange(8) * np.pi / 4 + np.pi / 8
        grid = np.array([body.trunk(turn, 1.60, 0.012), body.trunk(turn, 1.40 - 0.08 * np.cos(turn), 0.045)])
        g.add("mantle", grid, {"torso": 1}, away=(-0.08, 1.45, 0))
    if lod:
        return
    turn = np.linspace(0, 2 * np.pi, 97)
    cloth = [np.array([body.trunk(turn, y) for y in np.linspace(1.0, 1.71, 40)])] + [tube(COVER[:7] * [1, 1, s, 1, 1], 24, (1, 0, 0)) for s in (-1, 1)]
    cloth = np.vstack([dad.spread(c, 4) for c in cloth]) - HEART
    far = np.linalg.norm(cloth, axis=1)
    tree = cKDTree(cloth / far[:, None])
    bearing = np.r_[CAPE, 360 - CAPE[-2::-1]].astype(float)
    ragged = np.r_[CAPE_HEM, CAPE_HEM[-2::-1] + 3 * np.sin(np.arange(len(CAPE) - 1) * 2.0)]
    side = np.minimum(bearing, 360 - bearing)
    reach, way = np.zeros((len(CAPE_ROWS), len(bearing))), np.zeros((len(CAPE_ROWS), len(bearing), 3))
    for i, t in enumerate(CAPE_ROWS):
        high = 71 + (ragged - 71) * t
        a = side + np.maximum(58 - side, 0) * (1 - t) ** 1.5
        a, high = np.radians(np.where(bearing > 180, -a, a)), np.radians(high)
        way[i] = np.column_stack([np.cos(high) * np.cos(a), np.sin(high), np.cos(high) * np.sin(a)])
        for j, near in enumerate(tree.query_ball_point(way[i], 0.055)):
            reach[i, j] = far[near].max() if near else far[tree.query(way[i, j])[1]]
    blur = reach.copy()
    blur[1:-1, 1:-1] = np.maximum(reach[1:-1, 1:-1], (reach[:-2, 1:-1] + reach[2:, 1:-1] + reach[1:-1, :-2] + reach[1:-1, 2:]) / 4)
    lift = np.interp(CAPE_ROWS, [0, 0.2, 1], [0.030, 0.026, 0.016])[:, None] + 0.006 * np.sin(np.radians(bearing) * 9 + CAPE_ROWS[:, None] * 4)
    grid = HEART + way * (blur + lift)[..., None]
    grid = np.array([grid[0] + (HEART + [0, 0.30, 0] - grid[0]) * [0.12, 0.10, 0.12], *grid, HEART + way[-1] * (blur[-1] - 0.012)[:, None]])
    rim = grid[:, [0, -1]] + (HEART - grid[:, [0, -1]]) * 0.09
    grid = np.concatenate([rim[:, :1], grid, rim[:, 1:]], 1)
    g.add("mantle", grid, cape_weights(grid), closed=False, away=HEART)
    # Its lining goes down to the neck, so nothing is seen through it when the head is gone.
    edge = grid[0, 1:-1:2]
    a = np.radians(bearing[::2])
    ring = np.column_stack([0.005 + 0.118 * np.cos(a), np.full(len(a), 1.655), 0.120 * np.sin(a)])
    g.add("lining", np.array([edge, ring]), {"torso": 1}, closed=False, away=(-0.05, 1.2, 0))
    fringe(g, grid[-2, 8:-8], 34, cape_weights, 0.034, 5, name="frill")


def cape_weights(p):
    out = {}
    pull = smooth(0.27, 0.54, abs(p[..., 2]) + 0.45 * (1.50 - p[..., 1])) * smooth(1.26, 1.44, p[..., 1]) * 0.92
    out["armR"], out["armL"] = pull * (p[..., 2] > 0), pull * (p[..., 2] < 0)
    out["torso"] = 1 - pull
    return out


# ---------------------------------------------------------------- sleeves, legs, slippers
def sleeve(g, s, lod, base=original(dad.sleeve)):
    base(g, s, lod)
    if lod:
        return
    cuff = g.pieces.pop()["grid"][:, :-1]
    # The heavy cloth hangs from the wrist: the lower side of the mouth sags.
    under = smooth(0.2, -1.0, (cuff[..., 1] - cuff[..., 1].mean(1, keepdims=True)) / 0.20)
    cuff[..., 1] -= under * np.array([0, 0.012, 0.040, 0.078, 0.045, 0])[:, None]
    # Soft cloth: the mouth falls in folds.
    a = np.arange(cuff.shape[1]) * 2 * np.pi / cuff.shape[1]
    middle = cuff.mean(1, keepdims=True)
    cuff += (cuff - middle) * (np.array([0, 0.02, 0.05, 0.08, 0.06, 0])[:, None] * np.sin(3 * a + 0.9 + s))[..., None]
    # The mouth goes with the forearm alone: it rolls far against the upper arm, and shared weights would wring the cloth.
    fore = np.array([0.55, 0.82, 1, 1, 1, 1])
    g.add("cuff", cuff, {"arm" + SIDE[s]: 1 - fore, "foreArm" + SIDE[s]: fore})
    fringe(g, cuff[3], 24, lambda p: {"foreArm" + SIDE[s]: np.ones(p.shape[:2])}, 0.055, s, down=(0.50, -0.80, 0.20 * s))


CALF = np.array([(0.030, 0.650, 0.300, 0.146, 0.140), (0.080, 0.515, 0.385, 0.128, 0.124), (0.045, 0.390, 0.402, 0.134, 0.126), (0.000, 0.265, 0.422, 0.116, 0.108), (-0.050, 0.095, 0.440, 0.140, 0.112)])


def leg(g, s, lod):
    side = SIDE[s]
    weights = dad.leg_weights(side)
    rows = CALF if not lod else CALF[[0, 4]] if lod == 1 else CALF[[1, 4]]
    grid = tube(rows * [1, 1, s, 1, 1], (7, 4, 3)[lod], (1, 0, 0))
    g.add("calf", grid, weights(grid))
    slipper(g, s, side, lod)


def slipper(g, s, side, lod):
    joint = {"foot" + side: 1}
    n = (14, 5, 4)[lod]
    k = np.pi / n if lod else 0
    ring = lambda y, back, toe, half: dad.slab(n, y, back, toe, half, s, k)
    if lod:
        rows = [ring(0, -0.245, 0.400, 0.200), ring(0.13, -0.245, 0.395, 0.200), ring(0.255, -0.180, 0.150, 0.135)]
        g.add("slipper", ends(np.array(rows if lod == 1 else rows[::2]), True, True), joint)
        return
    g.add("sole", ends(np.array([ring(0.0, -0.254, 0.411, 0.202), ring(0.058, -0.252, 0.408, 0.200)]), True, False), joint)
    rows = [ring(0.050, -0.246, 0.402, 0.194), ring(0.096, -0.258, 0.414, 0.206), ring(0.150, -0.254, 0.396, 0.202), ring(0.198, -0.240, 0.345, 0.184), ring(0.232, -0.222, 0.270, 0.160), ring(0.266, -0.192, 0.158, 0.136), ring(0.215, -0.160, 0.095, 0.108)]
    rows = np.array(rows)
    rows[1:, :, 1] = 0.05 + (rows[1:, :, 1] - 0.05) * 0.86
    centre, ahead, over = dad.frame(s)
    along = (rows - centre) @ ahead
    # A fat roll of quilting over the instep.
    rows[..., 1] += 0.030 * np.exp(-(((along - 0.115) / 0.045) ** 2)) * smooth(0.12, 0.20, rows[..., 1]) - 0.020 * np.exp(-(((along - 0.185) / 0.030) ** 2)) * smooth(0.12, 0.20, rows[..., 1])
    # Low behind: the bare heel stands in it.
    rows[..., 1] -= (rows[..., 1] - 0.05) * 0.50 * smooth(0.02, -0.09, along)
    g.add("slipper", ends(rows, False), joint)


def stub(g, middle, way, radius, joints, n=6, base=dad.stub.__defaults__[1]):
    """Raw ends large enough to look out from under the cape and out of the wide sleeves."""
    s = np.sign(middle[2])
    if n == 7 and "torso" in joints:
        # The dad's shallow dome: the game knows it for a raw end and shows it only once the arm is gone.
        dad.bulge(g, s, *dad.shoulder(s))
    elif "foreArm" in str(joints) and "arm" in str(joints)[:6]:
        down = (body.ELBOW - body.SHOULDER) * [1, 1, s]
        base(g, body.ELBOW * [1, 1, s] + down * 0.19, down, 0.122, joints, 8)
    elif joints == "hip":
        base(g, np.array([0.010, 0.735, 0.255 * s]), way, 0.138, joints, 8)
    elif joints[:3] == "leg":
        # Within the bare calf, which shows when the robe falls open.
        base(g, np.array([0.058, 0.494, 0.387 * s]), way, 0.082, joints, 8)
    else:
        base(g, middle, way, radius, joints, 8)


# Beside, length, spread and how far each joint has turned in; every claw stands by itself.
CLAWS = ((0.0385, 0.082, 0.62, (-22, 22, 62), 0.0136), (0.0132, 0.092, 0.20, (-6, 36, 80), 0.0140), (-0.0128, 0.088, -0.24, (10, 52, 96), 0.0136), (-0.0375, 0.072, -0.70, (-14, 26, 70), 0.0124))


def hand(g, s, lod, base=dad.hand):
    """The butcher's arm and palm with spread, round claws."""
    first = len(g.pieces)
    base(g, s, lod)
    if lod:
        return
    g.pieces[first:] = [p for p in g.pieces[first:] if p["name"] != "finger"]
    size, across = body.SIZE, body.THUMB * [1, 1, s]
    at = lambda along, beside, out: (body.WRIST + size * (body.FORWARD * along + body.THUMB * beside + body.PALM * out)) * [1, 1, s]
    joint = {"hand" + SIDE[s]: 1}
    for beside, long, spread, curl, r in CLAWS:
        path = [np.array([0.032, beside, -0.004])]
        for share, a in zip((0.40, 0.33, 0.24), np.radians(curl)):
            path.append(path[-1] + long * share * np.array([np.cos(a), spread * abs(np.cos(a)), np.sin(a)]))
        rows = [(*at(*q), r * k * size, r * k * 0.98 * size) for q, k in zip(path, (1.02, 1.20, 1.08, 0.96))]
        g.add("finger", rounded(rows, across, r * size), joint)
    path = [at(-0.004, 0.022, 0.004), at(0.012, 0.062, 0.008), at(0.034, 0.088, 0.022), at(0.052, 0.090, 0.042)]
    rows = np.column_stack([np.array(path), np.array([0.0195, 0.0200, 0.0185, 0.0142]) * size, np.array([0.0185, 0.0185, 0.0170, 0.0135]) * size])
    g.add("finger", rounded(rows, body.PALM * [1, 1, s], 0.0142 * size), joint)


def rounded(rows, across, r):
    """A finger closed by a blunt dome."""
    rows = np.array(rows, float)
    way = rows[-1, :3] - rows[-2, :3]
    end = rows[-1] * [1, 1, 1, 0.66, 0.66]
    end[:3] += way / np.linalg.norm(way) * r * 0.52
    return body.tipped_off(tube(np.vstack([rows, end]), 6, across), r * 0.24)


def nothing(*_, **__):
    pass


def ragged_rows(g, lod):
    robe(g, lod)
    cape(g, lod)


for name, part in dict(shirt=ragged_rows, apron=sash, cap=nothing, strap=nothing, collar=nothing, tear=nothing, sleeve=sleeve, leg=leg, stub=stub, hand=hand).items():
    setattr(body, name, part)

# ---------------------------------------------------------------- paint
GREEN, PURPLE, NAVY, LILAC, CREAM = np.array([(0.380, 0.388, 0.275), (0.305, 0.235, 0.340), (0.230, 0.235, 0.395), (0.590, 0.505, 0.570), (0.590, 0.520, 0.480)])
SKY = np.array([0.420, 0.420, 0.610])
BRAID, BLOOD = np.array([0.470, 0.265, 0.160]), np.array([0.52, 0.085, 0.075])
kit.STAMPS = {"splash": (300, 392, 392, 502), "run": (628, 832, 684, 932), "low": (736, 780, 806, 884), "drip": (562, 580, 600, 652), "fore": (340, 325, 402, 402), "arm": (836, 1020, 940, 1080), "toe": (430, 1160, 540, 1215)}
FACE = [
    ((0, 0.325), (757, 232)), ((0, 0.285), (766, 270)), ((0, 0.250), (772, 306)), ((0, 0.222), (770, 336)), ((0, 0.205), (768, 354)), ((0, 0.188), (764, 380)), ((0, 0.176), (757, 399)), ((0, 0.167), (750, 409)),
    ((0, 0.158), (742, 419)), ((0, 0.149), (735, 429)), ((0, 0.121), (729, 449)), ((0.030, 0.123), (698, 441)), ((-0.030, 0.123), (752, 449)), ((0, 0.100), (722, 468)), ((0, 0.051), (704, 506)), ((0, 0.039), (700, 521)), ((0, 0.020), (694, 546)), ((0, 0.003), (690, 569)),
    ((0.060, 0.100), (651, 462)), ((0.052, 0.143), (674, 428)), ((0.052, 0.058), (655, 492)), ((0.072, 0.100), (640, 465)), ((-0.060, 0.100), (757, 470)), ((-0.052, 0.143), (767, 438)), ((-0.052, 0.058), (737, 507)), ((-0.072, 0.100), (765, 474)),
    ((0.050, 0.222), (703, 333)), ((0.027, 0.216), (728, 346)), ((0.074, 0.231), (680, 321)), ((0.050, 0.236), (709, 316)), ((0.050, 0.208), (699, 353)), ((0.050, 0.254), (720, 299)), ((0.085, 0.266), (676, 286)), ((0.050, 0.288), (706, 262)), ((0.055, 0.325), (684, 232)), ((0.085, 0.305), (660, 262)),
    ((-0.050, 0.222), (802, 370)), ((-0.027, 0.216), (783, 370)), ((-0.073, 0.231), (817, 362)), ((-0.050, 0.236), (803, 357)), ((-0.050, 0.208), (801, 386)), ((-0.050, 0.254), (816, 346)), ((-0.085, 0.266), (842, 326)), ((-0.050, 0.288), (820, 300)), ((-0.055, 0.325), (812, 262)), ((-0.085, 0.305), (836, 284)),
    ((0.027, 0.181), (733, 386)), ((-0.027, 0.181), (778, 392)), ((0.088, 0.172), (662, 380)), ((0.092, 0.120), (625, 430)), ((0.088, 0.060), (630, 495)), ((0.050, 0.018), (652, 548)), ((0.112, 0.225), (640, 320)), ((0.120, 0.170), (608, 370)), ((0.120, 0.110), (602, 425)), ((0.106, 0.050), (622, 490)), ((0.106, 0.270), (642, 282)),
    ((-0.088, 0.172), (808, 402)), ((-0.092, 0.120), (786, 440)), ((-0.088, 0.060), (756, 495)), ((-0.050, 0.018), (724, 546)), ((-0.112, 0.225), (838, 345)), ((-0.112, 0.120), (796, 432)), ((-0.106, 0.270), (846, 305)),
]
# Skirt by bearing (his right positive) and height; the panels meet at the knot.
RIGHT = [(0.90, [(115, 397, 762), (80, 430, 770), (50, 488, 777), (30, 535, 792), (14, 578, 802), (0, 594, 810)]), (0.62, [(115, 384, 900), (80, 420, 905), (50, 520, 910), (30, 580, 918), (14, 612, 936), (0, 624, 950)]),
         (0.45, [(115, 387, 985), (80, 430, 992), (50, 530, 998), (30, 590, 1005), (14, 644, 1024), (0, 672, 1030)]), (0.30, [(115, 390, 1066), (80, 430, 1052), (50, 530, 1042), (30, 600, 1064), (14, 660, 1082), (0, 702, 1086)])]
LEFT = [(0.90, [(-12, 706, 850), (-30, 716, 880), (-45, 846, 770), (-62, 868, 770)]), (0.70, [(-12, 722, 905), (-30, 786, 905), (-45, 850, 890), (-62, 896, 885)]), (0.42, [(-12, 742, 990), (-30, 800, 985), (-45, 862, 962), (-62, 908, 940)]), (0.32, [(-12, 748, 1022), (-30, 800, 1006), (-45, 862, 978), (-62, 912, 956)])]
CHEST = [(1.04, [(100, 418, 688), (60, 470, 696), (30, 560, 708), (0, 645, 712), (-30, 722, 706), (-60, 752, 688)]), (1.14, [(100, 382, 640), (60, 470, 648), (30, 560, 655), (0, 646, 660), (-30, 720, 652), (-60, 750, 640)]),
         (1.25, [(100, 372, 612), (60, 470, 600), (30, 562, 606), (0, 646, 610), (-30, 720, 604), (-60, 757, 600)]), (1.36, [(100, 372, 612), (60, 480, 560), (30, 575, 590), (0, 648, 588), (-30, 700, 590), (-60, 757, 590)])]
# Cape by bearing and elevation seen from the chest.
CAPE_MAP = [
    ((13, 8), (588, 508)), ((20, -7), (560, 578)), ((27, 2), (543, 548)), ((34, -9), (520, 586)), ((46, 5), (478, 490)), ((60, 12), (438, 420)), ((76, 15), (380, 393)), ((92, 17), (318, 396)), ((108, 15), (304, 392)),
    ((22, 18), (578, 486)), ((30, 26), (568, 462)), ((40, 18), (540, 465)), ((42, 36), (556, 420)), ((60, 30), (500, 390)), ((76, 38), (440, 322)), ((92, 38), (392, 316)), ((108, 38), (336, 326)), ((86, 27), (366, 352)), ((102, 27), (330, 358)), ((58, 68), (556, 372)), ((80, 66), (520, 330)), ((108, 62), (440, 305)), ((60, 50), (540, 390)),
]
TAILS = [  # across (1 on his right) and down
    [((1, 0), (586, 775)), ((-1, 0), (618, 765)), ((1, 1), (596, 932)), ((-1, 1), (630, 922)), ((1, 0.5), (586, 850)), ((-1, 0.5), (616, 850))],
    [((1, 0), (614, 765)), ((-1, 0), (664, 775)), ((1, 1), (640, 996)), ((-1, 1), (690, 988)), ((1, 0.5), (616, 880)), ((-1, 0.5), (690, 880))],
    [((1, 0), (700, 762)), ((-1, 0), (706, 738)), ((1, 0.5), (712, 806)), ((-1, 0.5), (800, 752)), ((1, 1), (748, 878)), ((-1, 1), (834, 842))],
]
flatten = lambda table: [((np.radians(a), h), (x, y)) for h, row in table for a, x, y in row]


def seen_in(target, pairs, at, plain, gain=1.10):
    """The picture's cloth without its golden rim light and its blue background."""
    c = picture(target, pairs, at, gain)
    gold = smooth(0.09, 0.20, c[:, 1] - c[:, 2]) * smooth(0.50, 0.68, c[:, 0])
    sky = smooth(0.0, 0.05, c[:, 2] - c[:, 0]) * smooth(0.04, 0.0, c[:, 0] - c[:, 1]) * smooth(0.24, 0.30, c[:, 2])
    return c + (plain * 1.15 - c) * np.maximum(gold * 0.85, sky)[:, None]


def terry(p, x, y, tint, seed):
    """Thick towelling: loops as separate light and dark dots, worn through in places. The butcher's weave is finer than
    this map holds and would beat into ribs."""
    c = np.tile(np.asarray(tint, float), (len(p), 1)) * (1 + 0.16 * rough(p, 10, seed) + 0.09 * noise(p, 45, seed + 2))[:, None]
    loops = noise(p, 105, seed) + 0.6 * noise(p, 170, seed + 1)
    c *= (1 + 0.31 * np.clip(loops, -0.8, 0.8))[:, None]
    mix(c, np.asarray(tint) * 0.50, smooth(0.16, 0.36, rough(p, 9, seed + 3)) * 0.40)
    mix(c, np.asarray(tint) * 1.40 + 0.03, smooth(0.10, 0.60, loops) * smooth(-0.05, 0.25, rough(p, 13, seed + 4)) * 0.55)
    return c


def moss(p, x, y, purple, seed):
    """Robe cloth: green where `purple` is low, dyed purple where it is high, with a ragged edge."""
    c = terry(p, x, y, GREEN, seed)
    dyed = terry(p, x, y, PURPLE, seed + 20)
    edge = purple + 0.8 * rough(p, 7, seed + 11) + 0.4 * noise(p * [1, 0.4, 1], 26, seed + 12)
    c += (dyed - c) * smooth(0.0, 0.20, edge)[:, None]
    mix(c, BLOOD, smooth(0.34, 0.46, rough(p * [1, 0.6, 1], 15, seed + 13)) * 0.6)
    return c


def work_shirt(p, x, y, olive, seed):
    """What the butcher's sleeves ask for."""
    return moss(p, x, y, np.full(len(p), -0.75), seed)


def knots(s, part, index=0):
    """Place of each grid column across a piece."""
    points, _, _, _, names, grid, number = s.body
    mine = np.flatnonzero(names == part)
    rows = mine[number[mine] == np.unique(number[mine])[index]]
    row = grid[rows]
    return row[row[:, 1] == row[0, 1]][:, 0]


def paint_back(q, c, x, h, deg):
    """The back of the skirt and of the coat: a sewn patch, a long rip, old dirt towards the hem."""
    behind = smooth(100, 112, deg)
    dirt = smooth(0.75, 0.35, h) * smooth(-0.15, 0.35, rough(q, 6, 141))
    mix(c, [0.17, 0.13, 0.12], behind * dirt * smooth(-0.25, 0.25, noise(q, 28, 146)) * 0.55)
    u, v = (x + 0.20) / 0.125 + 0.10 * noise(q, 14, 142), (h - 0.70) / 0.115 + 0.10 * noise(q, 14, 143)
    box = np.maximum(abs(u + 0.12 * v), abs(v - 0.10 * u))
    mix(c, terry(q, x, h, PURPLE * 0.62, 144), behind * smooth(1.03, 0.97, box))
    stitch = line(box - 0.90, 0.05) * (((np.where(abs(u) > abs(v), h, x)) / 0.030) % 1 < 0.6)
    mix(c, [0.60, 0.50, 0.46], behind * stitch * 0.8)
    rip = abs(x - 0.10 - 0.05 * np.sin(h * 9) - 0.012 * noise(q, 30, 145)) / (0.030 * smooth(1.24, 1.12, h) * smooth(1.02, 1.10, h) + 1e-4)
    mix(c, [0.10, 0.07, 0.08], behind * smooth(1.0, 0.7, rip) * smooth(1.02, 1.06, h) * smooth(1.26, 1.22, h))


def paint_robe(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    m = k == "robe"
    q, across = p[m], s.grid[m, 0]
    turn = np.interp(across, knots(s, "robe"), np.r_[0, TURNS, TURNS[-1]])
    a, h = np.radians(np.where(turn > 180, turn - 360, turn)), q[:, 1]
    deg = np.degrees(a)
    band = smooth(0.40, 0.34, h) * 1.6
    back = smooth(38, 20, 180 - abs(deg)) * 1.2 + smooth(1.02, 1.10, h) * 1.4
    c = moss(q, a * 0.5, h, -0.70 + np.maximum(band, back), 1)
    crease(c, np.sin(a * 9 + 0.8 + 7 * h + 8 * noise(q, 4, 4)) * smooth(0.98, 0.75, h), 0.12, 0.06)
    stand = np.interp(turn, TURNS, FOLDS) / 0.055
    crease(c, np.sin(h * 46 + 3 * np.sin(a * 3) + 4 * noise(q, 5, 5)) * smooth(1.0, 1.08, h), 0.13, 0.07)
    paint.splash(c, target, np.where(abs(deg) > 95, (np.pi - abs(a)) * np.sign(a) * 0.5, 9), h, [("low", (0.24, 0.62), 0.30, 0.4, False)])
    paint_back(q, c, (np.pi - abs(a)) * np.sign(a) * 0.42, h, abs(deg))
    for table, on, edge in ((RIGHT, (h < 0.94) & (deg >= 0), smooth(98, 70, deg)), (LEFT, (h < 0.94) & (deg < 0), smooth(-62, -50, deg)), (CHEST, h >= 0.94, smooth(100, 86, deg) * smooth(-62, -48, deg))):
        low, high = min(r[0] for r in table), max(r[0] for r in table)
        seen = seen_in(target, flatten(table), np.column_stack([a[on], np.clip(h[on], low, high)]), c[on])
        c[on] += (seen - c[on]) * edge[on][:, None]
    # Broad blue panels over the chest, a pale one next to the lapels.
    chest = smooth(0.94, 0.97, h)
    wave = 6 * rough(q, 8, 45)
    mix(c, terry(q, a, h, NAVY, 46), chest * smooth(14, 32, deg + wave) * smooth(84, 62, deg + wave) * 0.62)
    mix(c, terry(q, a, h, SKY, 47), chest * smooth(-8, -22, deg + wave) * smooth(-56, -36, deg + wave) * 0.75)
    mix(c, terry(q, a, h, SKY, 48), chest * smooth(6, 18, deg + wave) * smooth(38, 24, deg + wave) * 0.65)
    mix(c, terry(q, a, h, LILAC, 52), chest * smooth(30, 8, abs(deg - 4) + wave) * 0.60)
    # Worn patches, and blood from the mouth.
    patch = noise(np.column_stack([a * 2.3, h * 5.5, a * 0]), 1.0, 49)
    mix(c, terry(q, a, h, SKY * 1.05, 50), chest * smooth(0.10, 0.20, patch) * smooth(75, 60, abs(deg)) * 0.35)
    mix(c, BLOOD, chest * smooth(0.10, 0.24, rough(q * [1, 0.55, 1], 13, 51)) * smooth(60, 40, abs(deg)) * 0.75)
    # Under the chin: lilac lapels over a dark red shirt, open in a V.
    z, open_ = abs(q[:, 2] - 0.01), np.interp(h, [1.12, 1.30, 1.50, 1.71], [0.0, 0.045, 0.080, 0.110])
    vest = terry(q, q[:, 2], h, (0.360, 0.120, 0.105), 31)
    crease(vest, np.sin(q[:, 2] * 90 + h * 30 + 4 * noise(q, 6, 33)), 0.12, 0.06)
    lapel = terry(q, q[:, 2], h, LILAC * 1.08, 35)
    mix(lapel, BLOOD, smooth(0.12, 0.28, rough(q, 12, 36)) * 0.8)
    inner = np.where((z < open_)[:, None], vest, lapel) * (1 - 0.55 * line(z - open_, 0.012))[:, None]
    c += (inner - c) * (smooth(1.31, 1.38, h) * smooth(48, 36, abs(deg)) * (q[:, 0] > 0))[:, None]
    # The hollows of the folds lie in shade, their crests catch light.
    hang = smooth(0.90, 0.70, h) * (0.85 + 0.5 * rough(q, 6, 55))
    c *= (1 - 0.44 * hang * smooth(0.0, -0.95, stand) + 0.32 * hang * smooth(0.45, 1.1, stand))[:, None]
    # Below the belt the sash throws its shade, the split is dark inside.
    c *= (1 - 0.40 * smooth(0.055, 0.0, abs(h - 0.900)) * (h > 0.86))[:, None]
    # Above its edge the cloth is unravelled into threads.
    along = np.column_stack([a * 30, h * 5, a * 0])
    loose = smooth(0.085, 0.0, h - hem(turn) + 0.10 * noise(np.column_stack([a * 13, a * 0, a * 0]), 1.0, 9))
    thread = 1.8 * noise(along, 1.0, 10)
    mix(c, [0.14, 0.10, 0.11], loose * smooth(0.1, 0.8, thread) * 0.75)
    mix(c, [0.58, 0.45, 0.39], loose * smooth(-0.1, -0.8, thread) * 0.60)
    s.colour[m] = c
    m = k == "lining"
    # The inside of the skirt: the same cloth in the shade, with its folds.
    ring = np.interp(s.grid[m, 0], knots(s, "lining"), TURNS)
    c = terry(p[m], x[m], y[m], PURPLE * 0.80, 41)
    c *= (1 - 0.55 * smooth(0.2, 1.0, np.interp(ring, TURNS, FOLDS) / 0.055) + 0.25 * smooth(-0.2, -1.0, np.interp(ring, TURNS, FOLDS) / 0.055))[:, None]
    mix(c, [0.075, 0.055, 0.065], smooth(0.56, 0.90, p[m][:, 1]) * 0.75)
    s.colour[m] = c
    # Raw flesh round the neck, seen when the head is gone.
    m &= p[:, 1] > 1.4
    s.colour[m] = np.array([0.400, 0.075, 0.070]) * (1 + 0.9 * rough(p[m], 22, 42))[:, None]


def paint_cape(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    m = k == "mantle"
    q, along = p[m], s.grid[m, 1]
    d = q - HEART
    a, high = np.degrees(np.arctan2(d[:, 2], d[:, 0])), np.degrees(np.arctan2(d[:, 1], np.hypot(d[:, 0], d[:, 2])))
    c = moss(q, np.radians(a) * 0.4, q[:, 1], np.full(len(q), 0.8), 61)
    mix(c, NAVY * (1 + 0.3 * rough(q, 9, 71))[:, None], smooth(80, 45, abs(a)) * smooth(0.5, 0.2, along) * 0.5)
    crease(c, np.sin(np.radians(a) * 11 + high * 0.05 + 4 * noise(q, 4, 66)), 0.24, 0.10)
    # The picture shows his right side; the left mirrors its cloth, not its wound.
    seen = seen_in(target, [((u / 57, v / 57), xy) for (u, v), xy in CAPE_MAP], np.column_stack([np.clip(abs(a), 12, 110) / 57, np.clip(high, -24, 68) / 57]), c)
    on = smooth(112, 96, abs(a)) * smooth(74, 62, high) * np.where(a > 0, 1, smooth(74, 58, abs(a)))
    # The evening light on his shoulder is no colour of the cloth.
    seen *= np.minimum(1, 0.46 / np.maximum(seen @ [0.3, 0.59, 0.11], 0.01))[:, None]
    # Above the wound the dyed cloth is whole.
    on *= 1 - smooth(56, 70, abs(a)) * smooth(27, 35, high + 14 * rough(q, 9, 68))
    # Raw flesh in the torn shoulder.
    warm = smooth(0.08, 0.20, seen[:, 0] - seen[:, 2]) * smooth(66, 78, a) * smooth(-0.22, 0.12, rough(q, 10, 72))
    mix(seen, BLOOD * [0.85, 1.0, 1.0], warm * 0.75)
    c += (seen - c) * on[:, None]
    wave = 5 * rough(q, 9, 62)
    mix(c, terry(q, x[m], y[m], NAVY, 64), smooth(68, 54, abs(a) + wave) * smooth(54, 40, high + wave) * 0.66)
    inner = np.minimum(s.grid[m, 0], 1 - s.grid[m, 0]) + 0.02 * rough(q, 12, 65)
    mix(c, terry(q, x[m], y[m], SKY, 63), smooth(0.24, 0.08, inner) * smooth(0.26, 0.46, along) * 0.70)
    # Soft patches in front run into each other: violet, blue and, towards the opening, a washed-out pale one.
    ahead = smooth(80, 58, abs(a)) * smooth(0.20, 0.44, along)
    patch = 0.16 * np.sin(abs(a) * 0.145 + high * 0.052 + 0.9 * np.sign(a)) + 0.16 * rough(q, 7, 93)
    mix(c, terry(q, x[m], y[m], SKY * 1.06, 94), ahead * smooth(-0.01, 0.13, patch) * 0.75)
    mix(c, terry(q, x[m], y[m], PURPLE * 1.15, 95), ahead * smooth(-0.03, -0.17, patch) * 0.60)
    pale = smooth(0.30, 0.10, inner) * smooth(0.25, 0.55, along) * smooth(-0.30, 0.10, rough(q, 8, 97))
    mix(c, terry(q, x[m], y[m], LILAC * 0.96, 98), pale * 0.55)
    mix(c, BLOOD, ahead * smooth(0.13, 0.24, rough(q * [1, 0.5, 1], 12, 96)) * smooth(58, 36, abs(a)) * 0.8)
    paint.splash(c, target, np.where(abs(a) > 100, (180 - abs(a)) * np.sign(a) / 57 * 0.45, 9), q[:, 1], [("splash", (0.20, 1.50), 0.24, 0.5, True)])
    left = np.where(a < -60, (abs(a) - 90) / 57 * 0.5, 9)
    paint.splash(c, target, left, q[:, 1], [("fore", (0.0, 1.62), 0.17, 0, True)])
    # His right shoulder is torn open down to the raw flesh, pale threads round the hole.
    ray = np.arctan2((high - 38) / 12.5, (a - 80) / 23)
    jag = 0.20 * abs((ray * 1.75 / np.pi * 2 + 0.6 * np.sin(ray * 2 + 1)) % 1 - 0.5) * 2 + 0.16 * np.sin(ray * 3 + 0.7)
    r = np.hypot((a - 80 - 0.5 * (high - 38)) / 21, (high - 38) / 13) + jag - 0.10 + 0.62 * noise(q, 13, 74) + 0.30 * noise(q, 36, 75)
    raw = paint.flesh(q, 76) * [0.80, 0.98, 0.94]
    # Skin is left at the rim; within it the flesh lies open, wet, darker in its depth, and has bled down the arm.
    gash = np.hypot((a - 79 - 0.35 * (high - 37)) / 14.0, (high - 36) / 7.2) + 1.1 * noise(q, 14, 77) + 0.55 * noise(q, 38, 80)
    strands = noise(np.column_stack([a * 0.55, high * 0.14, a * 0]), 1.0, 81)
    muscle = np.array([0.50, 0.075, 0.068]) * (1 + 0.55 * strands + 0.35 * noise(q, 55, 82))[:, None]
    mix(muscle, [0.20, 0.022, 0.026], smooth(0.70, 0.25, gash + 0.5 * noise(q, 22, 84)) * 0.65)
    mix(muscle, [0.74, 0.30, 0.25], smooth(0.18, 0.40, strands) * smooth(0.35, 0.7, gash) * 0.5)
    mix(raw, BLOOD, smooth(0.08, 0.24, rough(q * [1, 0.5, 1], 16, 83)) * 0.70)
    # Wet: light runs along the fibres, small glints stand in it.
    glint = smooth(0.16, 0.34, noise(np.column_stack([a * 0.42, high * 0.17, a * 0]), 1.0, 85)) * smooth(-0.05, 0.25, noise(q, 34, 86))
    mix(muscle, [1.0, 0.60, 0.54], glint * smooth(0.10, 0.45, gash) * 0.75)
    raw += (muscle - raw) * smooth(1.04, 0.90, gash)[:, None]
    mix(raw, [0.24, 0.025, 0.030], line(gash - 1.0, 0.10) * 0.55)
    raw *= (1 - 0.6 * smooth(0.66, 0.98, r + 0.012 * (high - 40)))[:, None]
    c += (raw - c) * smooth(1.0, 0.94, r)[:, None]
    mix(c, [0.62, 0.48, 0.50], line(r - 1.05, 0.045) * smooth(-0.1, 0.3, noise(q, 60, 78)) * 0.6)
    mix(c, BLOOD * 0.8, smooth(1.5, 1.08, r) * smooth(1.05, 1.10, r) * smooth(0.0, 0.3, rough(q, 14, 79)) * 0.7)
    # Braided trim along the torn edge.
    long = y[m].max()
    rim = (np.interp(along, [0, 1], [long, 0])) - 0.012
    # A zigzag of pale thread on it, a dark hole at each turn.
    saw = abs((x[m] / 0.036) % 1 - 0.5) * 2
    thread = line(rim - 0.008 - 0.026 * saw, 0.0050)
    braid = BRAID * (0.80 + 0.25 * noise(q, 60, 67))[:, None]
    mix(braid, [0.16, 0.075, 0.050], smooth(0.016, 0.006, abs(rim - 0.021)) * (1 - thread) * 0.55)
    mix(braid, [0.82, 0.56, 0.34], thread * 0.9)
    c += (braid - c) * (smooth(0.047, 0.043, rim))[:, None]
    c *= (1 - 0.60 * line(rim - 0.050, 0.007) - 0.45 * smooth(0.006, 0.0, rim))[:, None]
    # The last row is tucked under: cloth in the shade, not the trim once more.
    rows = np.unique(np.round(s.body[5][s.body[4] == "mantle"][:, 1], 4))
    under = smooth(rows[-2] + 0.001, rows[-2] + 0.004, along)[:, None]
    c += (terry(q, x[m], y[m], PURPLE * 0.80, 74) - c) * under
    s.colour[m] = c
    # What hangs below the trim is the torn cloth itself.
    m = k == "frill"
    s.colour[m] = terry(p[m], x[m], y[m], PURPLE * 0.95, 73)


def paint_sash(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    m = np.isin(k, ("sash", "knot"))
    q, along = p[m], s.grid[m, 1]
    c = terry(q, x[m], y[m], LILAC, 81)
    turn = np.arctan2(q[:, 2], q[:, 0] + 0.05)
    mix(c, PURPLE * 1.15, smooth(-0.05, 0.35, rough(q, 6, 84)) * 0.65)
    crease(c, np.sin(q[:, 1] * 130 + 9 * np.sin(turn * 1.5 + 1) + 6 * noise(q, 7, 85)), 0.30, 0.10)
    mix(c, BLOOD, smooth(0.22, 0.34, rough(q, 12, 86)) * 0.7)
    c *= (1 - 0.5 * smooth(0.90, 1.0, along) - 0.45 * smooth(0.12, 0.0, along))[:, None]
    s.colour[m] = c
    # Its folds follow the cloth: gathered towards the middle, and lengthwise over the turn wrapped round it.
    first, last = np.unique(s.number[k == "knot"])
    for number, seed in ((first, 87), (last, 88)):
        m = s.number == number
        q, (across, along) = p[m], s.grid[m].T
        c = terry(q, x[m], y[m], LILAC * (0.86 if number == first else 1.04), seed)
        mix(c, PURPLE * 1.3, smooth(0.0, 0.35, rough(q, 9, seed + 2)) * 0.45)
        fold = np.sin(across * 2 * np.pi * 5 + 1.4 * np.sin(along * 4 + 1) + 2.2 * noise(q, 9, seed + 4))
        crease(c, fold, 0.42, 0.16)
        mix(c, BLOOD, smooth(0.20, 0.34, rough(q, 13, seed + 6)) * 0.6)
        if number == first:
            c *= (1 - 0.55 * smooth(0.30, 0.05, abs(along - 0.5)))[:, None]
        else:
            c *= (1 - 0.55 * smooth(0.30, 0.04, np.minimum(along, 1 - along)))[:, None]
        s.colour[m] = c
    for i, number in enumerate(np.unique(s.number[k == "tail"])):
        m = s.number == number
        q, (across, along) = p[m], s.grid[m].T
        # Rows run across from his right or left: the point's own side tells.
        right = np.corrcoef(across, q[:, 2] - (q[:, 1] if i == 2 else 0))[0, 1] > 0
        u = np.clip((2 * across - 1) * (1 if right else -1) * 1.12, -1, 1)
        v = np.clip(along * 1.06, 0, 1)
        c = picture(target, TAILS[i], np.column_stack([u, v]), 1.12)
        c *= (1 - 0.35 * smooth(0.90, 1.0, abs(u)) - 0.35 * smooth(0.10, 0.0, along))[:, None]
        s.colour[m] = c


def paint_sleeves(s, target):
    """The butcher's arms, with softer folds for the thick towelling."""
    paint.crease = lambda c, wave, dark, light: crease(c, wave, dark * 0.5, light * 0.7)
    paint.paint_arms(s, target)
    paint.crease = crease
    # The picture's pink flesh is soaked with blood here.
    m = s.kind == "sleeve"
    c = s.colour[m]
    mix(c, BLOOD * 1.05, smooth(0.12, 0.24, c[:, 0] - c[:, 1]) * smooth(0.26, 0.36, c[:, 1]) * 0.75)
    s.colour[m] = c


def paint_cuff(s):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    m = k == "cuff"
    q, along = p[m], s.grid[m, 1]
    # Everything past the lip of the mouth lies in the sleeve.
    rows = np.unique(np.round(s.body[5][s.body[4] == "cuff"][:, 1], 3))
    lip = rows[np.diff(rows, prepend=-1) > 0.005][3]
    c = moss(q, x[m], y[m], np.full(m.sum(), -0.8), 121)
    crease(c, np.sin(along * 34 + 5 * noise(q, 7, 123)) * smooth(0.40, 0.2, along), 0.16, 0.07)
    c *= (1 - 0.35 * line(along - 0.03, 0.05))[:, None]
    dark = smooth(lip - 0.01, lip + 0.05, along)
    deep = smooth(lip, 1.0, along)[:, None]
    c += ((np.array([0.225, 0.205, 0.145]) * (1 - deep) + np.array([0.105, 0.088, 0.066]) * deep) * (1 + 0.4 * rough(q, 14, 124))[:, None] - c) * dark[:, None]
    s.colour[m] = c
    m = k == "fore"
    # Where the forearm goes up into the sleeve it is lost in the dark.
    q = p[m] * np.column_stack([np.ones((m.sum(), 2)), np.sign(p[m][:, 2])])
    axis = body.WRIST - body.ELBOW
    up = (q - body.ELBOW) @ axis / (axis @ axis)
    s.colour[m] *= 1.12
    s.colour[m] += (np.array([0.085, 0.072, 0.055]) - s.colour[m]) * 0.85 * smooth(0.92, 0.55, up)[:, None]
    # Every thread has the colour of the cloth it hangs from.
    m, cloth = k == "fringe", np.isin(k, ("robe", "mantle", "tail")) | ((k == "cuff") & (s.grid[:, 1] < 0.5))
    _, near = cKDTree(p[cloth]).query(p[m], k=3)
    c = s.colour[cloth][near].mean(1) * 0.92
    mix(c, [0.46, 0.35, 0.31], smooth(0.2, 1.0, s.grid[m, 1]) * 0.45)
    s.colour[m] = c


def paint_feet(s, target):
    p, k, (x, y) = s.p, s.kind, s.metres.T
    m = k == "calf"
    q = p[m]
    c = paint.green_skin(q, 161) * [0.92, 0.82, 0.80]
    mix(c, [0.48, 0.20, 0.16], smooth(0.10, 0.38, rough(q, 12, 162)) * 0.6)
    # Shin bone, calf muscle, folds at the ankle and dirt; under the robe it is dark.
    ahead = (q - np.array([0.03, 0, 0]) - np.outer(np.sign(q[:, 2]), [0, 0, 0.405])) @ [1.0, 0, 0] / 0.13
    beside = (abs(q[:, 2]) - 0.41) / 0.12
    mix(c, [0.52, 0.51, 0.35], line(beside + 0.10 * noise(q, 9, 163), 0.28) * smooth(0.2, 0.8, ahead) * 0.45)
    c *= (1 - 0.38 * smooth(0.35, 0.9, abs(beside)) * smooth(0.45, 0.20, q[:, 1]))[:, None]
    crease(c, np.sin(q[:, 1] * 150 + 3 * beside + 5 * noise(q, 12, 164)) * smooth(0.27, 0.21, q[:, 1]), 0.14, 0.08)
    mix(c, [0.20, 0.23, 0.17], line(noise(q * [1, 0.45, 1], 14, 165), 0.035) * 0.45)
    mix(c, [0.21, 0.15, 0.11], smooth(0.05, 0.30, rough(q, 9, 166)) * 0.5)
    s.colour[m] = c * (1 - 0.45 * smooth(0.34, 0.50, q[:, 1]))[:, None]
    m = np.isin(k, ("slipper", "sole"))
    q, top = p[m], k[m] == "slipper"
    side = np.sign(q[:, 2])
    centre, ahead_, over_ = dad.frame(1)
    d = q * np.column_stack([np.ones((len(q), 2)), side]) - centre
    a, w, h = d @ ahead_, d @ over_, q[:, 1]
    c = terry(q, a, w, CREAM, 171)
    mix(c, [0.47, 0.37, 0.33], smooth(0.02, 0.36, rough(q, 7, 173)) * 0.6)
    # Quilted folds bow across the foot.
    bow = a - 0.9 * w * w
    for at, wide in ((0.245, 0.016), (0.165, 0.026), (0.070, 0.016), (0.010, 0.012)):
        c *= (1 - 0.30 * line(bow - at + 0.012 * noise(q, 9, 178), wide) * smooth(0.09, 0.15, h))[:, None]
        mix(c, [0.80, 0.72, 0.67], line(bow - at - 1.6 * wide, wide) * smooth(0.10, 0.16, h) * 0.50)
    mix(c, [0.50, 0.09, 0.075], smooth(0.24, 0.36, rough(q, 11, 175) + 0.10 * smooth(0.12, 0.26, a) * (s.n[m, 1] > 0.4)) * 0.8)
    paint.splash(c, target, np.where(s.n[m, 1] > 0.2, w, 9), a, [("toe", (0.0, 0.25), 0.15, 0, False)])
    c *= (1 - 0.65 * smooth(0.02, 0.0, h - 0.052) - 0.55 * smooth(0.84, 1.0, s.grid[m, 1]))[:, None]
    sole = paint.hide(q, [0.330, 0.215, 0.160], 176, 0.5)
    mix(sole, [0.66, 0.50, 0.36], line(h - 0.046, 0.0040) * ((a + w) / 0.022 % 1 < 0.55) * 0.8)
    c[~top] = sole[~top]
    s.colour[m] = c


def paint_face(u, target, fine):
    """The picture itself on both halves, plain green skin where it cannot see."""
    z, h = u[:, 2], u[:, 1]
    c = picture(target, FACE, np.column_stack([np.clip(z / 1.05, -0.104, 0.116), np.clip(h, 0.006, 0.318)]), 1.16)
    # The far cheek is squeezed into a few lit pixels: the near one stands in.
    twin = picture(target, FACE, np.column_stack([np.clip(abs(z) / 1.05, 0, 0.116), np.clip(h, 0.006, 0.318)]), 1.16)
    ring = dad.mouth(z / MOUTH[1], (h - MOUTH[0]) / MOUTH[2])
    far = np.maximum(smooth(-0.058, -0.078, z), smooth(1.18, 1.36, ring) * smooth(-0.015, -0.045, z) * smooth(0.185, 0.165, h))
    c += (twin - c) * far[:, None]
    plain = paint.green_skin(u * 1.7, 191) * [0.93, 0.92, 0.97]
    mix(plain, [0.56, 0.16, 0.12], smooth(0.12, 0.38, rough(u, 15, 192)) * 0.75)
    away = np.maximum(smooth(0.100, 0.124, abs(z) + 0.010 * noise(u, 40, 194)), smooth(0.030, 0.0, u[:, 0]))
    away = np.maximum(away, np.maximum(smooth(0.030, 0.012, h), smooth(0.305, 0.325, h)))
    c += (plain - c) * away[:, None]
    pale = smooth(0.12, 0.04, c[:, 0] - c[:, 1]) * smooth(0.12, 0.25, c[:, 1])
    c *= 1 + (np.array([0.985, 1.00, 0.95]) - 1) * pale[:, None]
    for k in (-1, 1):
        w = k * z
        for (z0, h0), (z1, h1), bow, deep in (((0.030, 0.192), (0.078, 0.070), 0.016, 0.50), ((0.052, 0.182), (0.100, 0.080), 0.014, 0.42), ((0.040, 0.030), (0.100, 0.062), -0.008, 0.40), ((0.030, 0.014), (0.088, 0.034), -0.006, 0.30)):
            along = np.array([z1 - z0, h1 - h0])
            long = np.hypot(*along)
            t = ((w - z0) * along[0] + (h - h0) * along[1]) / long**2
            d = ((w - z0) * along[1] - (h - h0) * along[0]) / long + bow * np.sin(np.pi * np.clip(t, 0, 1)) + 0.003 * noise(u, 60, 197)
            on = smooth(0.0, 0.25, t) * smooth(1.0, 0.7, t) * smooth(1.10, 1.25, dad.mouth(z / MOUTH[1], (h - MOUTH[0]) / MOUTH[2]))
            mix(c, [0.20, 0.20, 0.125], line(d, 0.0038) * on * deep * 1.05)
            mix(c, [0.74, 0.74, 0.54], line(d - 0.0085, 0.0050) * on * deep * 0.8)
    front = u[:, 0] > 0.0
    ring = dad.mouth(z / MOUTH[1], (h - MOUTH[0]) / MOUTH[2])
    dark = smooth(0.36, 0.18, c.max(1)) * smooth(1.0, 0.9, ring) * front
    mix(c, [0.055, 0.012, 0.014], dark * 0.6)
    # Sockets: the game draws the burning eye over this ground.
    for side in (-1, 1):
        across, up = side * z - EYE[1], h - EYE[0] - 0.22 * (side * z - EYE[1])
        mix(c, [0.12, 0.03, 0.03], smooth(1.30, 1.0, np.hypot(across / 0.0255, up / 0.0135)) * front * 0.75)
        mix(c, [0.98, 0.08, 0.04], smooth(1.0, 0.8, np.hypot(across / 0.0225, up / 0.0100)) * front)
    return c


def paint_head(s, target):
    dad.paint_head(s, target)
    m = s.kind == "ear"
    c = s.colour[m]
    q = body.upright(s.p[m])
    mix(c, paint.green_skin(q * 1.7, 205), 0.85 * smooth(0.7, 1.3, np.hypot((q[:, 0] + 0.020) / 0.019, (q[:, 1] - 0.206) / 0.029)))
    # The rolled rim stands out over a dark groove; the lobe hangs in shade.
    r = np.hypot((q[:, 0] + 0.018) / 0.024, (q[:, 1] - 0.205) / 0.036) + 0.10 * noise(q, 60, 206)
    mix(c, [0.25, 0.17, 0.11], line(r - 0.92, 0.13) * 0.75)
    mix(c, [0.68, 0.66, 0.47], line(r - 1.20, 0.10) * smooth(0.18, 0.21, q[:, 1]) * 0.55)
    mix(c, [0.30, 0.28, 0.18], smooth(0.185, 0.165, q[:, 1]) * 0.5)
    mix(c, [0.36, 0.085, 0.060], smooth(0.74, 0.50, r) * 0.85)
    mix(c, [0.13, 0.035, 0.030], smooth(0.42, 0.18, r) * 0.8)
    mix(c, BLOOD * 0.9, smooth(0.20, 0.32, rough(q, 24, 207)) * smooth(0.95, 1.1, r) * 0.6)
    s.colour[m] = c
    # Ash brown locks: fine strands that run together at a warm tip, a sheen over the belly, shade where one lies under another.
    m = np.isin(s.kind, ("lock", "scalp"))
    lock, number, across = s.kind[m] == "lock", s.number[m], s.grid[m, 0]
    t = np.where(lock, s.grid[m, 1], 0.35)
    out = s.p[m] - s.p[s.kind == "scalp"].mean(0)
    top = np.einsum("ij,ij->i", s.n[m], out / np.linalg.norm(out, axis=1)[:, None])
    # Strands of uneven width: noise across the lock, drawn out along it.
    side = np.column_stack([np.cos(across * 2 * np.pi), np.sin(across * 2 * np.pi)]) * np.where(lock, 1.0, 5.0)[:, None]
    comb = lambda many, long, seed: noise(np.column_stack([side * many, t * long + number * 3.7]), 1.0, seed)
    broad, fine = comb(2.2, 0.6, 231), comb(10.0, 0.7, 232)
    c = np.tile([0.300, 0.274, 0.292], (m.sum(), 1)) * (0.88 + 0.26 * ((number * 0.618) % 1))[:, None]
    mix(c, [0.150, 0.125, 0.138], smooth(0.0, -0.30, broad) * 0.40)
    mix(c, [0.440, 0.402, 0.418], smooth(0.02, 0.30, broad) * 0.28)
    mix(c, [0.120, 0.100, 0.112], smooth(0.0, -0.24, fine) * 0.54)
    mix(c, [0.600, 0.540, 0.530], smooth(0.03, 0.26, fine) * 0.46)
    mix(c, [0.600, 0.530, 0.510], lock * np.exp(-(((t - 0.46 + 0.06 * broad) / 0.15) ** 2)) * smooth(0.35, 0.95, top) * 0.32)
    mix(c, [0.580, 0.455, 0.380], lock * smooth(0.76, 1.0, t) * 0.42)
    c *= (0.62 + 0.38 * smooth(-0.35, 0.55, top))[:, None] * np.where(lock, 0.72 + 0.28 * smooth(0.0, 0.30, t), 0.80)[:, None]
    # Between the locks one sees a quiet ground.
    c += (c.mean(0) * 0.85 - c) * (0.6 * ~lock)[:, None]
    # Down the back it is a darker, colder grey.
    behind = smooth(0.0, -0.10, body.upright(s.p[m])[:, 0])[:, None]
    c *= 1 + (np.array([0.74, 0.76, 0.81]) - 1) * behind
    s.colour[m] = c


paint.work_shirt, paint.cloth, paint.green_skin, dad.paint_face = work_shirt, original(dad.cloth), original(dad.green_skin), paint_face
CLOTH = ("robe", "mantle", "sash", "knot", "tail")
# Wounds of the sleeves, cut from the picture: middle and half size there, place round the sleeve and along it, size.
dad.RIPS = {1: [((344, 432), (50, 66), 0.17, 0.60, 1.7), ((418, 478), (27, 27), 0.08, 0.66, 1.3)], -1: [((418, 478), (27, 27), 0.24, 0.56, 1.6)]}
GROUPS = [CLOTH, ("sleeve", "cuff"), ("hand", "finger", "fore"), ("calf",), ("slipper", "sole"), ("neck",)]


def take_over(s, source, target, lod):
    """Coarse surfaces take LOD0's finished colour; the face is painted again on its flat planes."""
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(source["k"], names)
        if rows.any():
            _, pick = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.04]).query(np.c_[s.p[rows], s.n[rows] * 0.04], k=6 if lod == 1 else 12)
            s.colour[rows] = source["c"][pool][pick].mean(1)
    # Sash and its long end are paint on the coarse robe.
    m = s.kind == "robe"
    q = s.p[m]
    band = smooth(0.075, 0.050, abs(q[:, 1] - 0.985))
    end = smooth(0.085, 0.065, abs(q[:, 2] - 0.045)) * (q[:, 0] > 0) * (q[:, 1] < 0.98) * smooth(0.42, 0.46, q[:, 1])
    lilac = terry(q, q[:, 2], q[:, 1], LILAC * 1.05, 81)
    mix(lilac, BLOOD, smooth(0.10, 0.24, rough(q, 9, 86)) * 0.8)
    c = s.colour[m]
    c += (paint.finish(lilac, s.kind[m]) - c) * np.maximum(band, end)[:, None]
    s.colour[m] = c
    s.colour[s.kind == "stub"] = [0.45, 0.05, 0.05]
    # The open neck is dark at its rim, or it draws a red line under the hair.
    m = (s.kind == "stub") & (s.p[:, 1] > 1.58) & (abs(s.p[:, 2]) < 0.20)
    s.colour[m] = np.array([0.45, 0.05, 0.05]) + np.outer(smooth(1.63, 1.68, s.p[m, 1]), [-0.25, 0.01, 0.03])
    hair = np.isin(s.kind, ("scalp", "lock"))
    pool = source["k"] == "lock"
    _, pick = cKDTree(source["p"][pool]).query(s.p[hair], k=30)
    # Its dark roots would draw a band across the brow.
    s.colour[hair] = source["c"][pool][pick].mean(1) * 0.45 + source["c"][pool].mean(0) * 0.75
    m = s.kind == "head"
    u = body.upright(s.p[m])
    c = paint.finish(paint_face(u, target, False), s.kind[m])
    tint = s.colour[hair].mean(0)
    mix(c, tint, np.maximum(smooth(0.284, 0.300, u[:, 1]), smooth(0.130, 0.170, u[:, 1]) * smooth(0.092, 0.104, abs(u[:, 2]))))
    s.colour[m] = c


def surface(lod, near):
    # Chords of a coarse scalp cut deep: its front edge sits lower on the brow.
    dad.hairline = lambda turn: hairline(turn) - (0, 12, 6)[lod] * (hairline(turn) > 15)
    sculpted = body.sculpt(lod)
    BUILT.append(sculpted)
    points, faces, uv, weights, names, grid, number = sculpted
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    size = paint.SIZE[lod]
    s = kit.Spot(sculpted, uv, size)
    s.body = sculpted
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
    if lod == 0:
        for job in (paint_robe, paint_cape, paint_sash, paint_sleeves, paint_feet):
            job(s, target)
        paint_cuff(s)
        paint.paint_inside(s)
        paint_head(s, target)
        s.colour = paint.finish(s.colour, s.kind)
        # What the cape and the sash cover, and the inside of a sleeve, is no outside to a coarser body.
        kind = np.where((s.kind == "cuff") & (s.grid[:, 1] > 0.33), "lining", s.kind)
        kind = np.where((s.kind == "robe") & ((s.p[:, 1] > 1.40) | (abs(s.p[:, 1] - 0.985) < 0.05)), "lining", kind)
        near.update(p=s.p[::2], n=s.n[::2], c=s.colour[::2], k=kind[::2])
    else:
        take_over(s, near, target, lod)
    texture = np.zeros((size, size, 3))
    texture[s.used] = s.colour
    texture = texture[tuple(distance_transform_edt(~s.used, return_distances=False, return_indices=True))]
    if lod == 0:
        texture = np.clip(texture + 0.4 * (texture - gaussian_filter(texture, (1.6, 1.6, 0))), 0, 1)
    return sculpted, uv, texture


BUILT = []
dad.surface = surface


def main():
    dad.write(dad.ID, dad.SCALE, dad.STUMPS, surface)
    # The joint each point leaves with in a cut: the cape stays when an arm goes.
    for lod, (points, faces, _, _, names, _, _) in enumerate(BUILT):
        path = paint.CACHE / f"{dad.ID}.lod{lod}.npz"
        data = dict(np.load(path))
        mine = names[np.unique(faces)]
        bones = [b["name"] for b in json.loads((paint.CACHE / f"{dad.ID}.lod0.json").read_text())["bones"]]
        owner = np.where(np.isin(mine, ("mantle", "frill")), bones.index("torso"), data["joint"][:, 0])
        # Nothing of the sleeve stays behind under it. The joint it leaves with needs a share in the point.
        arm = np.where(points[np.unique(faces), 2] > 0, bones.index("armR"), bones.index("armL"))
        joint, share = data["joint"], data["w"]
        for i in np.flatnonzero((mine == "sleeve") & (owner == bones.index("torso"))):
            if not np.any((joint[i] == arm[i]) & (share[i] > 0.01)):
                slot = np.argmin(share[i])
                joint[i, slot], share[i, slot] = arm[i], 0.03
                share[i] /= share[i].sum()
            owner[i] = arm[i]
        np.savez(path, **data, cut=owner)


if __name__ == "__main__":
    main()
