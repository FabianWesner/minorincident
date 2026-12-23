"""Body of the infected riot cop, lofted piece by piece on his rig's rest joints.

Bind space: X ahead, Y up, Z to his right. The head is modelled upright round the neck joint and tipped
up by TILT, the angle the face shader undoes. paint.py calls sculpt(lod) and paints the result.
The loft helpers are those of the infected nurse.
"""

from pathlib import Path
import importlib.util

import numpy as np

_spec = importlib.util.spec_from_file_location("nurse_sculpt", Path(__file__).resolve().parents[1] / "skin.inf.nurse/sculpt.py")
lofts = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(lofts)
smooth, oval, spline, tube, ends, stub = lofts.smooth, lofts.oval, lofts.spline, lofts.tube, lofts.ends, lofts.stub

# Texels per metre against the vest.
DENSITY = {"head": 2.5, "ear": 1.2, "dome": 1.25, "peak": 1.5, "band": 1.2, "ridge": 1.0, "plate": 1.4, "hand": 1.45, "finger": 1.4, "metal": 1.2, "pouch": 1.35, "strap": 1.2, "pad": 1.35,
           "tab": 1.2, "knee": 1.35, "lock": 0.75, "stub": 0.4, "lining": 0.4, "scalp": 0.4, "neck": 0.8, "sole": 0.9, "boot": 1.25, "vest": 1.25, "sleeve": 1.15, "torn": 1.2, "leg": 1.1, "belt": 1.0, "lace": 0.8, "tear": 0.9, "shirt": 0.9}

HEAD, TILT = np.array([0.117, 1.181, 0.0]), 0.47
SHOULDER = np.array([0.052, 1.143, 0.291])
ELBOW = {1: np.array([0.103, 0.972, 0.413]), -1: np.array([0.091, 0.930, 0.413])}
WRIST = {1: np.array([0.261, 0.986, 0.449]), -1: np.array([0.246, 0.844, 0.449])}
KNEE, ANKLE = np.array([0.090, 0.426, 0.242]), np.array([-0.036, 0.162, 0.266])
LARGE, JUT = 1.25, np.array([0.050, -0.048, 0])
SIDE = {1: "R", -1: "L"}


def tipped(p):
    """Upright head space to bind space."""
    p = np.asarray(p, float) * LARGE + JUT
    c, s = np.cos(TILT), np.sin(TILT)
    return HEAD + np.stack([c * p[..., 0] - s * p[..., 1], s * p[..., 0] + c * p[..., 1], p[..., 2]], -1)


def upright(p):
    d = np.asarray(p, float) - HEAD
    c, s = np.cos(TILT), np.sin(TILT)
    return (np.stack([c * d[..., 0] + s * d[..., 1], c * d[..., 1] - s * d[..., 0], d[..., 2]], -1) - JUT) / LARGE


class Body(lofts.Body):
    def crown(self, name, grid, away=None, **more):
        """A piece of the head, given upright."""
        self.add(name, tipped(grid), {"head": 1}, away=None if away is None else tipped(away), **more)


# ---------------------------------------------------------------- head

SKULL = np.array([  # height, back, front, half width
    (0.026, -0.06, 0.066, 0.050), (0.036, -0.10, 0.092, 0.078), (0.050, -0.12, 0.101, 0.096), (0.066, -0.135, 0.104, 0.108), (0.082, -0.145, 0.104, 0.116),
    (0.098, -0.152, 0.103, 0.122), (0.114, -0.156, 0.101, 0.1265), (0.130, -0.160, 0.099, 0.130), (0.146, -0.162, 0.098, 0.1325), (0.161, -0.164, 0.097, 0.134),
    (0.176, -0.165, 0.0945, 0.134), (0.191, -0.165, 0.0915, 0.133), (0.207, -0.165, 0.088, 0.131), (0.224, -0.165, 0.086, 0.129), (0.246, -0.165, 0.091, 0.127), (0.340, -0.16, 0.086, 0.116),
])
# The face is short and wide: what lies under the eyes is squeezed.
SKULL[:, 0] = np.interp(SKULL[:, 0], [0.026, 0.119, 0.180, 0.222, 0.4], [0.058, 0.138, 0.190, 0.222, 0.4])
MOUTH = (0.140, 0.051, 0.031)
# The jaw narrows to a small chin.
SKULL[:, 3] *= np.interp(SKULL[:, 0], [0.058, 0.10, 0.15, 0.19], [0.72, 0.87, 0.97, 1.0])
EYE = (0.222, 0.054)
SNARL = 2.6


def mouth(u, v):
    """1 on the edge of the lips. The upper lip is pulled up beside the nose, the corners hang."""
    u, v = np.asarray(u), np.asarray(v)
    v = v * (1 - 0.12 * np.exp(-(((abs(u) - 0.45) / 0.3) ** 2)) * (v > 0)) + 0.10 * u * u
    u = u * (1 + 0.10 * np.clip(v, -1, 1))
    return (abs(u) ** SNARL + abs(v) ** SNARL) ** (1 / SNARL)


def lip(u):
    return (1 - np.minimum(abs(u), 1) ** SNARL) ** (1 / SNARL)


def head(g, lod):
    rows = SKULL
    turn = np.radians([0, 7, 14, 22, 31, 41, 54, 72, 98, 135])
    if lod:
        rows = rows[[0, 3, 7, 11, 15]] if lod == 1 else rows[[1, 9, 15]]
        turn = np.radians([0, 28, 60, 110] if lod == 1 else [32, 105])
    turn = np.r_[turn, 2 * np.pi - turn[::-1]] if lod == 2 else np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        mid = back + (front - back) * 0.42
        x = mid + np.where(c > 0, abs(c) ** 0.74 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.86
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            # A short broad nose, folds beside it, a brow that weighs on the eyes, full cheeks.
            x = x + 0.030 * bump(0, 0.190, 0.020, 0.012) + 0.017 * bump(0, 0.206, 0.014, 0.016) + 0.016 * bump(0.022, 0.185, 0.011, 0.009)
            x += 0.024 * bump(0.042, 0.247, 0.036, 0.013) + 0.015 * bump(0.078, 0.186, 0.026, 0.018) + 0.006 * bump(0.012, 0.234, 0.014, 0.010)
            x -= 0.014 * bump(EYE[1], EYE[0], 0.028, 0.014) + 0.006 * bump(0.092, 0.138, 0.018, 0.024)
            x += 0.012 * bump(0, 0.074, 0.036, 0.012)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            x += face * (0.014 * np.exp(-(((ring - 1.13) / 0.17) ** 2)) - 0.014 * smooth(1.0, 0.55, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z]))
    grid = np.array(grid)
    g.crown("head", ends(grid, True, False))
    if lod:
        return


# ---------------------------------------------------------------- hair and helmet

# Turn from the face, height of the end, how far the end stands off, length of the flick, thickness.
LOCKS = [
    *((s * a, low, off, flick, thick) for s in (-1, 1) for a, low, off, flick, thick in (
        (74, 0.186, 0.004, 0.006, 0.024), (85, 0.160, 0.010, 0.022, 0.034), (99, 0.146, 0.016, 0.034, 0.040), (116, 0.152, 0.020, 0.038, 0.042),
        (134, 0.146, 0.018, 0.038, 0.043), (153, 0.154, 0.018, 0.036, 0.042), (92, 0.184, 0.028, 0.028, 0.032))),
    (171, 0.148, 0.018, 0.034, 0.044), (-171, 0.156, 0.018, 0.034, 0.044),
    *((s * a, low, 0.032, 0.036, 0.034) for s in (-1, 1) for a, low in ((108, 0.182), (143, 0.178), (125, 0.190))),
]


def hair(g, lod):
    n = (10, 6, 5)[lod]
    turn = np.radians(np.linspace(78, 282, n) if not lod else np.linspace(70, 290, n))
    c, s = np.cos(turn), np.sin(turn)
    ring = lambda k, y: np.column_stack([-0.035 + c * 0.150 * k, np.full(n, y) + 0.03 * smooth(-0.2, 0.5, c) * (y < 0.2), s * 0.138 * k])
    rows = [ring(0.90, 0.120), ring(1.02, 0.145), ring(1.03, 0.19), ring(0.98, 0.27)] if not lod else [ring(0.92, 0.120), ring(1.14, 0.175), ring(1.05, 0.27)] if lod == 1 else [ring(1.04, 0.125), ring(1.06, 0.27)]
    g.crown("scalp", np.array(rows), closed=False, away=(-0.035, 0.18, 0))
    if lod:
        return
    for a, low, off, flick, thick in LOCKS:
        a = np.radians(a)
        out = np.array([np.cos(a), 0, np.sin(a)])
        at = lambda r, y: np.array([-0.035, y, 0]) + out * [r * 1.10, 1, r]
        path = spline([at(0.122, 0.275), at(0.132 + off * 0.4, 0.215), at(0.134 + off + 0.35 * flick, low + 0.026), at(0.126 + off + 0.9 * flick, low - 0.004)], 4)
        path += np.multiply.outer(0.010 * np.sin(np.linspace(0, 4.4, 4) + a * 9) * np.array([0.3, 1, 1.4, 2.4]), [-out[2], 0, out[0]])
        path[2:, 1] += 0.012 * np.sin(a * 7)
        size = thick * np.array([0.9, 1.15, 1.0, 0.10])
        g.crown("lock", tube(np.column_stack([path, size, size * 0.62]), 3, np.cross(out, [0, 1.0, 0]), np.pi / 2))


RIM = (-0.056, 0.312)  # middle ahead, height
DOME = np.array([(0, 1.0), (0.027, 1.0), (0.055, 0.965), (0.082, 0.885), (0.105, 0.755), (0.123, 0.57), (0.134, 0.33), (0.138, 0.12)])
ROUND = (0.158, 0.146)


def dome_at(turn, k, off=0.0):
    """Shell of the helmet: turn 0 ahead, height over the rim."""
    r = np.interp(k, DOME[:, 0], DOME[:, 1])
    c, s = np.cos(turn), np.sin(turn)
    x = RIM[0] + (ROUND[0] + off) * r * np.sign(c) * abs(c) ** 0.94
    return np.stack([x, np.broadcast_to(RIM[1] + k + off * np.clip(k / 0.138, 0, 1), np.shape(x)), (ROUND[1] + off) * r * np.sign(s) * abs(s) ** 0.94], -1)


def helmet(g, lod):
    n = (18, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    ks = DOME[:, 0] if not lod else [0, 0.077, 0.124] if lod == 1 else [0, 0.096]
    shell = ends(np.array([dome_at(turn, k) for k in ks]), False)
    if lod:
        shell[-1, :, 1] = RIM[1] + 0.145
    g.crown("dome", shell)
    peak(g, lod)
    band(g, lod)
    if lod:
        return
    # Two raised ribs over the crown and a shorter one at each side.
    for z, low, high, size in ((0.036, 0.10, 2.75, 0.0105), (-0.036, 0.10, 2.75, 0.0105), (0.094, 0.75, 2.35, 0.0100), (-0.094, 0.75, 2.35, 0.0100)):
        a = np.linspace(low, high, 7 if abs(z) < 0.05 else 5)
        x = np.cos(a) * np.sqrt(1 - (z / ROUND[1]) ** 2)
        k = np.interp(np.hypot(x, z / ROUND[1]), DOME[::-1, 1], DOME[::-1, 0])
        path = np.column_stack([RIM[0] + ROUND[0] * x, RIM[1] + k - 0.003 - 0.010 * (np.arange(len(a)) % (len(a) - 1) == 0), np.full(len(a), z)])
        size = size * np.r_[0.5, np.ones(len(a) - 2), 0.5]
        g.crown("ridge", tube(np.column_stack([path, size * 1.7, size * 0.95]), 3, (0, 0, 1.0), np.pi / 2))
    # The badge holder over the peak.
    k = np.array([-1, -0.92, 0, 0.92, 1])
    rows = [dome_at(k * 0.150 * w, np.full(5, h), o) for h, o, w in ((0.012, -0.004, 1), (0.014, 0.009, 1), (0.052, 0.010, 0.96), (0.054, -0.004, 0.96))]
    for r in rows[1:3]:
        r[[0, -1]] = dome_at(k * 0.150, np.full(5, r[0, 1] - RIM[1]), -0.004)[[0, -1]]
    g.crown("plate", np.array(rows), closed=False, away=(RIM[0], RIM[1] + 0.03, 0))


def peak(g, lod):
    """A short stiff peak, widest ahead, that runs out beside the temples."""
    k = np.linspace(-1, 1, (13, 5, 3)[lod])
    inner = dome_at(k * 1.42, np.zeros(len(k)) + 0.012)
    reach = 0.050 * (1 - abs(k) ** 3.0)
    drop = -0.020 + 0.002 * abs(k) ** 2
    way = np.column_stack([np.cos(k * 1.30), np.zeros(len(k)), np.sin(k * 1.30)])
    outer = inner + way * (reach + 0.004)[:, None] + np.outer(drop, [0, 1, 0])
    middle = (inner + outer) / 2 + [0, 0.006, 0]
    if lod:
        g.crown("peak", np.array([inner, outer, inner - [0.01, 0.026, 0]][: 4 - lod]), closed=False, away=(0.10, RIM[1] - 0.05 * (lod == 2), 0))
        return
    under = np.array([0, -0.013, 0])
    grid = np.array([inner + [0, 0.006, 0], middle, outer, outer + under, middle + under, inner + under - [0.012, 0.006, 0]])
    g.crown("peak", grid, closed=False, away=grid.reshape(-1, 3).mean(0) - [0.01, 0.004, 0])


def band(g, lod):
    """The heavy pad that wraps the helmet behind the temples: a blue band over a dark leather cushion."""
    n = (11, 5, 4)[lod]
    turn = np.radians(np.linspace(70, 290, n))
    end = np.abs(np.linspace(-1, 1, n)) ** 8 if not lod else np.zeros(n)
    rows = []
    for y, off in ((0.052, -0.004), (0.048, 0.020), (-0.014, 0.027), (-0.024, 0.023), (-0.078, 0.022), (-0.090, 0.010), (-0.088, -0.012)) if not lod else ((0.050, 0.030), (-0.084, 0.026)):
        p = dome_at(turn, np.zeros(n), off - (off + 0.004) * end)
        p[:, 1] = RIM[1] + y + 0.022 * smooth(-0.55, 0.15, np.cos(turn)) * (y < 0)
        rows.append(p)
    g.crown("band", np.array(rows), closed=False, away=(RIM[0], RIM[1], 0))


# ---------------------------------------------------------------- vest

TRUNK = np.array([  # y, back, front, half width
    (0.590, -0.215, -0.040, 0.085), (0.640, -0.262, -0.010, 0.150), (0.680, -0.288, 0.012, 0.190), (0.720, -0.308, 0.028, 0.215), (0.760, -0.325, 0.040, 0.236), (0.800, -0.345, 0.050, 0.245), (0.850, -0.360, 0.066, 0.250),
    (0.900, -0.358, 0.092, 0.252), (0.950, -0.348, 0.122, 0.254), (1.000, -0.330, 0.150, 0.258), (1.050, -0.306, 0.174, 0.264), (1.100, -0.280, 0.188, 0.270), (1.150, -0.250, 0.190, 0.268),
    (1.200, -0.214, 0.180, 0.240), (1.245, -0.166, 0.160, 0.185), (1.280, -0.110, 0.140, 0.130),
])


def trunk(turn, y, off=0.0):
    back, front, wide = (np.interp(y, TRUNK[:, 0], TRUNK[:, k]) for k in (1, 2, 3))
    c, s = np.cos(turn), np.sin(turn)
    mid, half = (back + front) / 2, (front - back) / 2 + off
    return np.stack([mid + half * np.sign(c) * abs(c) ** 0.80, np.broadcast_to(y, np.shape(c)), (wide + off) * np.sign(s) * abs(s) ** 0.80], -1)


_TURNS = np.linspace(-np.pi / 2, np.pi / 2, 181)


def on_coat(y, z, off=0.0, back=False):
    """The vest's surface at a height and a side."""
    p = trunk(_TURNS + (np.pi if back else 0), y, off)
    order = np.argsort(p[:, 2])
    return np.array([np.interp(z, p[order, 2], p[order, 0]), y, z])


def torso_weights(grid):
    chest = smooth(0.74, 0.90, grid[..., 1])
    return {"torso": chest, "hip": 1 - chest}


def neckline(turn):
    """Top edge of the vest: a straight bib ahead, high behind."""
    c, s = np.cos(turn), abs(np.sin(turn))
    return np.where(c > 0, 1.196 + 0.004 * smooth(0.45, 0.75, s) - 0.055 * smooth(0.75, 1.0, s), 1.145 + 0.085 * smooth(0.1, 0.8, -c))


def vest(g, lod):
    n = (22, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    if lod:
        rows = [0.655, 1.02, 1.255] if lod == 1 else [0.655, 1.10, 1.255]
        grid = np.array([trunk(turn, y, 0.018 * (0.8 < y < 1.2)) for y in rows])
        g.add("vest", ends(grid, True, True), torso_weights(ends(grid, True, True)))
        if lod == 1:
            for a, w in ((15, 0.070), (-27, 0.064)):
                box(g, "pouch", trunk(np.radians(a), 1.0, 0.020), a * 0.8, w, 0.070, 0.050, 0.28, n=4)
        return
    # His green pullover fills the vest and stands up round the neck.
    m = 14
    a = np.arange(m) * 2 * np.pi / m
    shirt = np.array([trunk(a, y) for y in (1.16, 1.215, 1.25, 1.28)])
    roll = [np.column_stack([0.028 + r * np.cos(a), np.full(m, y) + 0.018 * np.cos(a) * -1, r * 1.02 * np.sin(a)]) for r, y in ((0.112, 1.305), (0.100, 1.322), (0.088, 1.300))]
    g.add("shirt", np.array([*shirt, *roll]), {"torso": 1})
    rows = []
    low, top = 0.782, neckline(turn)
    for v in (0, 0.12, 0.27, 0.42, 0.57, 0.72, 0.87, 0.975, 1.0):
        y = low + (top - low) * v
        fold = 0.006 * np.sin(5 * turn + 9 * y + 0.7) + 0.005 * np.sin(8 * turn - 30 * y)
        rows.append(trunk(turn, y, 0.024 + fold * smooth(1.0, 0.7, v) - 0.004 * (v == 1)))
    inner = trunk(turn, top - 0.010, -0.006)
    grid = np.array([trunk(turn, low + 0.012, 0.0), *rows, inner])
    g.add("vest", grid, torso_weights(grid))
    seat(g)
    belt(g)
    # Chest pouches, belt pouches: turn round the body from the front, height, half width, half height, depth.
    for a, y, w, h, d in ((15, 1.000, 0.068, 0.068, 0.042), (-27, 1.000, 0.062, 0.070, 0.042)):
        box(g, "pouch", trunk(np.radians(a), y, 0.020), a * 0.8, w, h, d, 0.28)
    for a, y, w, h, d in ((74, 0.796, 0.050, 0.046, 0.044), (43, 0.800, 0.064, 0.050, 0.048), (9, 0.798, 0.068, 0.054, 0.046), (-24, 0.792, 0.064, 0.056, 0.046), (-57, 0.796, 0.058, 0.052, 0.046), (146, 0.806, 0.070, 0.054, 0.034), (-146, 0.806, 0.070, 0.054, 0.034)):
        box(g, "case", trunk(np.radians(a), 0.785, 0.020) * [1, 0, 1] + [0, y, 0], a * 0.9, w, h, d, 0.10)
    for s in (-1, 1):
        shoulder(g, s)


def seat(g):
    """The seat of the trousers under the belt."""
    n = 12
    a = np.arange(n) * 2 * np.pi / n
    grid = np.array([trunk(a, y) for y in (0.590, 0.640, 0.710, 0.80)])
    g.add("seat", ends(grid, True, False), {"hip": 1})


def belt(g):
    n = 16
    a = np.arange(n) * 2 * np.pi / n
    grid = np.array([trunk(a, 0.78, o) + [0, y - 0.78, 0] for y, o in ((0.752, 0.000), (0.756, 0.028), (0.816, 0.030), (0.820, 0.000))])
    g.add("belt", grid, torso_weights(grid * [1, 0, 1] + [0, 0.79, 0]))


def box(g, name, at, turn, w, h, d, lean=0.0, weights=None, n=8):
    """A bag with rounded corners and a flap, standing off the body; `lean` tips its face up."""
    a = np.radians(turn)
    out, side = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
    up = np.array([0, 1.0, 0]) + out * lean
    up /= np.linalg.norm(up)
    face = np.cross(side, up)
    face *= np.sign(face @ out)
    u, v = oval(n, 5, np.pi / n)
    rings = [at + np.multiply.outer(u * w * k, side) + np.multiply.outer(v * h * k, up) + face * deep for deep, k in (((-0.02, 0.96), (d * 0.74, 1.0), (d, 0.82)) if n > 4 else ((-0.02, 1.3), (d, 1.2)))]
    for r in rings[2:]:
        # The flap overhangs the lower half.
        r += np.multiply.outer(0.007 * (v > 0.0), face)
    grid = ends(np.array(rings), False)
    g.add(name, grid, weights or torso_weights(np.broadcast_to(at, grid.shape)))


def pad_side(s, y, back):
    return s * np.interp(y, [0.95, 1.10, 1.20, 1.25], [0.140, 0.160, 0.172, 0.182] if not back else [0.120, 0.135, 0.150, 0.170])


def pad_weights(p, s):
    """Its outer half rides on the arm."""
    arm = 0.24 * smooth(0.15, 0.30, p[..., 2] * s) * smooth(1.12, 1.22, p[..., 1])
    return {"torso": 1 - arm, "arm" + SIDE[s]: arm}


def shoulder(g, s):
    """The vest hangs from a thick strap that broadens into a pad over each shoulder."""
    path = [np.array(on_coat(y, pad_side(s, y, False), 0.030)) for y in (1.150, 1.175, 1.200, 1.228)]
    path += [np.array([x, y, s * z]) for x, y, z in ((0.092, 1.268, 0.206), (0.030, 1.290, 0.224), (-0.045, 1.292, 0.228), (-0.115, 1.272, 0.220), (-0.182, 1.222, 0.198))]
    path += [np.array(on_coat(y, pad_side(s, y, True), 0.032, True)) for y in (1.15, 1.09)]
    path = np.array(path)
    half = np.array([0.038, 0.040, 0.046, 0.058, 0.074, 0.081, 0.083, 0.081, 0.076, 0.064, 0.050])
    tall = np.array([0.010, 0.013, 0.017, 0.025, 0.033, 0.037, 0.038, 0.036, 0.031, 0.021, 0.012])
    grid = []
    for i, p in enumerate(path):
        t = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        top = smooth(1.16, 1.26, p[1])
        # Over the shoulder it slopes down to the arm.
        side = np.array([-0.35 * s * s * (1 - top) * (1 if i < 5 else -1), -0.72 * top, s])
        side -= t * (side @ t)
        side /= np.linalg.norm(side)
        out = np.cross(t, side)
        out *= np.sign(out @ (p - [-0.06, 1.05, p[2]])) or 1
        w, h = half[i], tall[i]
        grid.append([p - side * w - out * 0.034, p - side * w + out * h * 0.5, p + out * h * 1.4, p + side * w + out * h * 0.5, p + side * w - out * 0.034])
    grid = np.array(grid)
    first, last = grid[0] - np.array([0, 0.004, 0]) + (grid[0] - grid[0].mean(0)) * 0 - [0.02, 0, 0], grid[-1] + [0.02, -0.004, 0]
    g.add("pad", np.array([first, *grid, last]), pad_weights(np.array([first, *grid, last]), s), closed=False, away=(-0.06, 1.05, s * 0.16))
    # The green fold of cloth at its lower end.
    at = on_coat(1.212, s * 0.112, 0.036)
    box(g, "tab", at, 14 * s, 0.030, 0.050, 0.012, 0.25, n=6)


# ---------------------------------------------------------------- arms

# x, y, z, half depth, half thickness, place along the arm: 0 shoulder, 1 elbow, 2 wrist.
TORN = np.array([
    (-0.040, 1.170, 0.120, 0.090, 0.078, 0), (-0.028, 1.180, 0.190, 0.116, 0.094, 0), (-0.008, 1.174, 0.248, 0.134, 0.114, 0), (0.014, 1.156, 0.296, 0.145, 0.127, 0.1), (0.034, 1.120, 0.334, 0.144, 0.130, 0.25),
    (0.050, 1.078, 0.366, 0.146, 0.133, 0.45), (0.040, 1.104, 0.346, 0.112, 0.100, 0.3),
])
SLEEVE = np.array([
    (0.030, 1.125, 0.332, 0.105, 0.095, 0.3), (0.066, 1.052, 0.384, 0.124, 0.112, 0.65), (0.092, 1.014, 0.406, 0.128, 0.117, 0.9), (0.116, 0.992, 0.420, 0.123, 0.114, 1.05), (0.146, 0.988, 0.430, 0.112, 0.105, 1.25),
    (0.176, 0.988, 0.438, 0.101, 0.095, 1.5), (0.206, 0.988, 0.444, 0.088, 0.082, 1.70), (0.232, 0.988, 0.448, 0.074, 0.069, 1.88), (0.222, 0.988, 0.447, 0.054, 0.050, 1.85),
])


def placed(rows, s):
    """Rows of an arm on his own side; the left forearm hangs lower."""
    rows = np.array(rows, float)
    if s < 0:
        d0, d1 = ELBOW[-1] - ELBOW[1], WRIST[-1] - WRIST[1]
        rows[:, :3] += np.column_stack([np.interp(rows[:, 5], [0, 1, 2], [0, a, b]) for a, b in zip(d0, d1)])
        rows[:, 2] -= np.interp(rows[:, 5], [0, 1, 2], [0.018, 0.034, 0.026])
    else:
        rows[:, 1] += np.interp(rows[:, 5], [0, 0.8, 2], [0, 0.022, 0.0])
    return rows[:, :5] * [1, 1, s, 1, 1]


def limb(p, s, pull=None):
    """Weights of a sleeve: chest, upper arm, forearm, by the way along the bones, or ring by ring for a loose one."""
    flat = p * [1, 1, s]
    ringed = pull is not None
    pull = np.broadcast_to(np.asarray(pull, float)[:, None], flat.shape[:2]) if ringed else smooth(0.175, 0.310, flat[..., 2] + 0.35 * (1.143 - flat[..., 1]))
    fore = (WRIST[s] - ELBOW[s]) / np.linalg.norm(WRIST[s] - ELBOW[s])
    bend = fore + (ELBOW[s] - SHOULDER) / np.linalg.norm(ELBOW[s] - SHOULDER)
    bend /= np.linalg.norm(bend)
    low = smooth(-0.075, 0.075, (flat - ELBOW[s]) @ bend) * (0.25 if ringed and len(pull) == 7 else 1)
    return {"torso": 1 - pull, "arm" + SIDE[s]: pull * (1 - low), "foreArm" + SIDE[s]: pull * low}


def sleeve(g, s, lod):
    n = (12, 6, 4)[lod]
    torn, under = placed(TORN, s), placed(SLEEVE, s)
    if lod:
        rows = np.array([torn[1], torn[3], under[2], under[7]] if lod == 1 else [torn[1], under[2], under[7]])
        grid = ends(tube(rows, n, (0.3, 1, 0) if lod == 2 else (1, 0.2, 0), np.pi / n), False)
        g.add("sleeve", grid, limb(grid, s, [0.2, 0.88, 1, 1, 1] if lod == 1 else [0.2, 1, 1, 1]))
        return
    t = np.arange(n) * 2 * np.pi / n
    across = (0.75, 0.65, 0)
    grid = tube(under, n, across)
    for i in range(1, 8):
        # Knitted cloth pushed up in rings round the elbow.
        k = 0.030 * np.sin(2 * t + 1.9 * i + s) + 0.040 * np.sin(2.3 * i) * smooth(0, 3, i) * smooth(8, 5, i)
        grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
    g.add("sleeve", grid, limb(grid, s, [0.95, *np.ones(8)]))
    n = 14
    t = np.arange(n) * 2 * np.pi / n
    grid = tube(torn, n, across)
    for i in range(1, 6):
        k = 0.030 * np.sin(2 * t + 1.7 * i + s) + 0.022 * np.sin(3 * t - 2 * i)
        grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
    # The hem hangs in rags.
    way = (torn[5, :3] - torn[3, :3]) / np.linalg.norm(torn[5, :3] - torn[3, :3])
    rags = 0.014 * np.sin(3 * t + 0.6 * s) + 0.017 * np.where(np.arange(n) % 2, 1, -1)
    grid[5] += np.multiply.outer(rags, way) + (grid[5] - grid[5].mean(0)) * (0.05 * np.where(np.arange(n) % 2, 1, -1))[:, None]
    g.add("torn", grid, limb(grid, s, [0.0, 0.25, 0.60, 0.88, 1, 1, 1]))


def tipped_off(grid, by):
    """Close a finger in a round tip past its last ring."""
    end = grid[-1].mean(0)
    way = end - grid[-2].mean(0)
    return np.array([*grid, np.repeat([end + way / np.linalg.norm(way) * by], grid.shape[1], 0)])


def frame(s):
    """Ahead along the forearm, palm side, thumb side, on the right-hand copy of that arm."""
    ahead = (WRIST[s] - ELBOW[s]) / np.linalg.norm(WRIST[s] - ELBOW[s])
    palm = -(np.array([0, 1.0, 0]) - ahead * ahead[1])
    palm /= np.linalg.norm(palm)
    thumb = np.cross(palm, ahead)
    return ahead, palm, thumb * -np.sign(thumb[2])


SIZE = 1.38


def hand(g, s, lod):
    """A broad palm, four crooked fat fingers and a thumb: a claw held out palm down."""
    side, flip = SIDE[s], np.array([1, 1, s])
    ahead, palm, thumb = frame(s)
    at = lambda along, beside, out: (WRIST[s] + SIZE * (ahead * along + thumb * beside + palm * out)) * flip
    joint, across = {"hand" + side: 1}, thumb * flip
    if lod:
        rows = [(*at(-0.02, 0, 0), 0.062, 0.055), (*at(0.040, 0.002, 0), 0.078, 0.046), (*at(0.092, 0, 0.026), 0.060, 0.034)]
        far = [(*at(-0.045, 0, 0), 0.056, 0.050), (*at(0.080, 0, 0.018), 0.066, 0.036)]
        g.add("hand", ends(tube(np.array(rows if lod == 1 else far), 4 if lod == 1 else 3, across, np.pi / 4), lod == 2), joint)
        if lod == 1:
            cone = tube([(*at(0.0, 0.026, 0.004), 0.030, 0.030), (*at(0.050, 0.074, 0.036), 0.026, 0.026)], 3, palm * flip)
            g.add("finger", np.array([cone[0], np.repeat([cone[1].mean(0)], 3, 0)]), joint)
        return
    rows = np.array([(*at(-0.036, 0, 0), 0.0315 * SIZE, 0.0290 * SIZE), (*at(-0.008, 0, 0), 0.0335 * SIZE, 0.0280 * SIZE), (*at(0.014, 0.001, -0.001), 0.0400 * SIZE, 0.0255 * SIZE), (*at(0.034, 0.001, -0.002), 0.0465 * SIZE, 0.0235 * SIZE), (*at(0.054, 0, 0.000), 0.0435 * SIZE, 0.0185 * SIZE)])
    g.add("hand", ends(tube(rows, 10, across, power=2.4), False), {"foreArm" + side: np.array([0.7, 0.3, 0, 0, 0, 0]), "hand" + side: np.array([0.3, 0.7, 1, 1, 1, 1])})
    # Beside, length, spread, and how far each joint has turned in: every finger hooks by itself.
    for beside, long, spread, curl, r in ((0.0350, 0.082, 0.30, (-30, 22, 78), 0.0138), (0.0118, 0.090, 0.08, (-24, 30, 92), 0.0143), (-0.0118, 0.086, -0.14, (-16, 40, 104), 0.0138), (-0.0345, 0.070, -0.38, (-26, 28, 88), 0.0126)):
        p, path = np.array([0.036, beside, -0.004]), []
        path.append(p)
        for share, a in zip((0.40, 0.33, 0.22), np.radians(curl)):
            p = p + long * share * np.array([np.cos(a), spread * abs(np.cos(a)), np.sin(a)])
            path.append(p)
        rows = np.array([(*at(*q), r * k * SIZE, r * k * 0.95 * SIZE) for q, k in zip(path, (1.0, 1.12, 1.04, 0.92))])
        g.add("finger", tipped_off(tube(rows, 7, across), r * SIZE * 0.72), joint)
    path = [at(-0.004, 0.022, 0.004), at(0.014, 0.052, 0.012), at(0.038, 0.070, 0.026), at(0.056, 0.068, 0.044)]
    rows = np.column_stack([np.array(path), np.array([0.0190, 0.0190, 0.0172, 0.0140]) * SIZE, np.array([0.0180, 0.0172, 0.0155, 0.0126]) * SIZE])
    g.add("finger", tipped_off(tube(rows, 6, palm * flip), 0.020), joint)


# ---------------------------------------------------------------- legs

LEG = np.array([  # x, y, z, half depth, half width
    (-0.130, 0.770, 0.118, 0.150, 0.110), (-0.118, 0.700, 0.138, 0.154, 0.134), (-0.098, 0.630, 0.158, 0.148, 0.143), (-0.070, 0.565, 0.182, 0.138, 0.130), (-0.028, 0.505, 0.206, 0.132, 0.117), (-0.010, 0.450, 0.215, 0.126, 0.114),
    (-0.020, 0.415, 0.222, 0.132, 0.119), (-0.040, 0.385, 0.229, 0.142, 0.123), (-0.080, 0.345, 0.240, 0.140, 0.122), (-0.096, 0.310, 0.243, 0.116, 0.100),
])


def shaft(y):
    """How much of a boot's height follows the foot; the rest leans with the shin."""
    return smooth(0.276, 0.160, y)


def below_knee(p):
    """How far a point follows the shin. The joint lies at the kneecap: what is behind it gives way later, or it would
    swing through the thigh when he folds up."""
    x, y = 0.095 - p[..., 0], p[..., 1] - 0.430
    back = smooth(125, 38, np.degrees(np.arctan2(np.maximum(x, 0), -y)))
    front = smooth(0.535, 0.375, p[..., 1])
    return front + (back - front) * smooth(0.0, 0.09, x)


def leg_weights(p, s):
    y = p[..., 1]
    side = SIDE[s]
    hip = 0.85 * smooth(0.62, 0.77, y)
    low = below_knee(p)
    foot = shaft(y) * smooth(0.40, 0.32, y)
    return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: (1 - hip) * low * (1 - foot), "foot" + side: (1 - hip) * low * foot}


def leg(g, s, lod):
    side = SIDE[s]
    n = (12, 5, 4)[lod]
    rows = LEG if not lod else LEG[[0, 4, 8]]
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if not lod:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, len(grid)):
            k = 0.030 * np.sin(2 * t + 1.7 * i + 2 * s) + 0.026 * np.sin(3 * t - 2.1 * i)
            grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
            grid[i, :, 1] += (0.012 * np.sin(t + 2.4 * i + s) + 0.005 * np.sin(3 * t + i)) * smooth(3, 7, i)
        grid = ends(grid)
    else:
        grid = np.array([*grid, (grid[-1] - grid[-1].mean(0)) * 0.6 + [-0.110, 0.260, 0.247 * s]])
    g.add("leg", grid, leg_weights(grid, s))
    if lod < 2:
        knee(g, s, lod)
    if not lod:
        thigh(g, s)
    elif lod == 1:
        box_far(g, s)
    boot(g, s, side, lod)


def thigh_at(s, a, y, off):
    row = np.array([np.interp(y, LEG[::-1, 1], LEG[::-1, k]) for k in range(5)])
    return np.array([row[0] + np.cos(a) * (row[3] + off), y, s * (row[2] + np.sin(a) * (row[4] + off))])


def box_far(g, s):
    p = np.array([[-0.18, 0.665, 0.335], [-0.06, 0.665, 0.335], [-0.06, 0.53, 0.335], [-0.18, 0.53, 0.335]])
    back = p * [1, 1, 0] + [0, 0, 0.27]
    g.add("bag", np.array([back, p, np.repeat([p.mean(0)], 4, 0)]) * [1, 1, s], {"leg" + SIDE[s]: 1})


def thigh(g, s):
    """The drop bag on the outside of the thigh and the buckled strap that holds it."""
    weights = {"leg" + SIDE[s]: 1}
    a = np.arange(10) * 2 * np.pi / 10
    # The strap climbs to the crotch.
    y = 0.662 - 0.008 * np.cos(a)
    rows = np.array([[thigh_at(s, t, h + dy, o) for t, h in zip(a, y)] for dy, o in ((-0.023, 0.013), (0.022, 0.014), (0.024, 0.000))])
    g.add("strap", rows, leg_weights(rows, s))
    p = thigh_at(s, 0.22, 0.654, 0.016)
    out, side = np.array([np.cos(0.22), 0, s * np.sin(0.22)]), np.array([-np.sin(0.22), 0, s * np.cos(0.22)])
    u, v = oval(8, 5, np.pi / 8)
    ring = lambda k, lift: p + np.multiply.outer(u * 0.036 * k, side) + np.multiply.outer(v * 0.034 * k, [0, 1.0, 0]) + out * lift
    g.add("metal", ends(np.array([ring(1.04, -0.010), ring(1.0, 0.010), ring(0.70, 0.004)]), False), leg_weights(np.broadcast_to(p, (4, 8, 3)), s), away=p - out * 0.1)
    at = np.array([-0.092, 0.634, s * 0.246])
    box(g, "bag", at, 84 * s, 0.086, 0.096, 0.072, -0.04, weights)


def knee(g, s, lod):
    """A riveted steel cup over the knee."""
    middle = np.array([0.100, 0.464, s * 0.202])
    turn = 0.10 * s
    out, side = np.array([np.cos(turn), 0, np.sin(turn)]), np.array([-np.sin(turn), 0, np.cos(turn)])
    u, v = oval((12, 5, 4)[lod], 2.6, 0 if not lod else np.pi / 4)
    rings = []
    for k, deep in ((1.0, -0.050), (1.0, 0.000), (0.88, 0.020), (0.52, 0.042)) if not lod else ((1.02, -0.03), (0.72, 0.040)) if lod == 1 else ((0.95, 0.036),):
        # It bends round the leg.
        rings.append(middle + np.multiply.outer(u * 0.087 * k, side) + np.multiply.outer(v * 0.105 * k, [0.06, 1.0, 0]) + np.multiply.outer(deep - 0.030 * (abs(u) * k) ** 2.4, out))
    tip = np.repeat([middle + out * (0.048 if lod < 2 else 0.05)], len(u), 0)
    grid = np.array([*rings, tip])
    g.add("knee", grid, {"leg" + SIDE[s]: 0.48, "shin" + SIDE[s]: 0.52}, away=middle - out * 0.12)


FOOT, SPLAY = np.array([-0.168, 0, 0.252]), 0.16


def boot(g, s, side, lod):
    centre = FOOT * [1, 1, s]
    ahead, across = np.array([np.cos(SPLAY), 0, s * np.sin(SPLAY)]), np.array([-s * np.sin(SPLAY), 0, np.cos(SPLAY)])

    def ring(n, y, back, toe, half, lift=0.0, start=0.0, bias=0.0):
        c, z = oval(n, 2.5, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        width = half * (0.86 + 0.20 * smooth(-0.02, 0.15, along))
        q = centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width + bias, across)
        q[:, 1] = y + lift * smooth(-0.1, 1, c)
        return q

    if lod:
        n = 5 if lod == 1 else 4
        k = np.pi / n
        rows = [ring(n, 0, -0.130, 0.258, 0.104, start=k), ring(n, 0.10, -0.125, 0.252, 0.102, start=k), ring(n, 0.19, -0.110, 0.112, 0.092, start=k), ring(n, 0.335, -0.055, 0.166, 0.110, start=k)]
        grid = ends(np.array(rows if lod == 1 else [rows[0], rows[1], rows[3]]), True, False)
        g.add("boot", grid, {"foot" + side: shaft(grid[..., 1]), "shin" + side: 1 - shaft(grid[..., 1])})
        return
    joint = {"foot" + side: 1}
    n = 18
    sole = [ring(n, 0.0, -0.128, 0.252, 0.099), ring(n, 0.044, -0.134, 0.260, 0.106), ring(n, 0.052, -0.124, 0.247, 0.096)]
    # Deep lugs: every other corner of the tread is cut away.
    sole[0][1::2] = centre + (sole[0][1::2] - centre) * [0.97, 1, 0.97] + [0, 0.006, 0]
    g.add("sole", ends(np.array(sole), True, False), joint)
    n = 14
    upper = [
        ring(n, 0.044, -0.122, 0.245, 0.096), ring(n, 0.088, -0.126, 0.255, 0.102, 0.006), ring(n, 0.132, -0.124, 0.244, 0.098, 0.018), ring(n, 0.162, -0.118, 0.196, 0.090, 0.028),
        ring(n, 0.184, -0.112, 0.142, 0.084, 0.036), ring(n, 0.220, -0.094, 0.112, 0.086, 0.020), ring(n, 0.276, -0.064, 0.132, 0.090), ring(n, 0.286, -0.072, 0.146, 0.104), ring(n, 0.328, -0.046, 0.164, 0.106), ring(n, 0.328, -0.030, 0.146, 0.090),
    ]
    for i, k in ((4, -0.05), (5, 0.05), (6, -0.03)):
        upper[i] += (upper[i] - upper[i].mean(0)) * (1.2 * k * np.cos(np.arange(n) * 2 * np.pi / n * 3))[:, None]
    upper = np.array(upper)
    up = shaft(upper[..., 1])
    # Folded up, the top of the shaft stays under the thigh.
    held = (1 - below_knee(upper)) * (upper[..., 1] > 0.28)
    g.add("boot", upper, {"foot" + side: up * (1 - held), "shin" + side: (1 - up) * (1 - held), "leg" + side: held})
    # Laces cross over the instep.
    front = lambda y, z: centre + ahead * np.interp(y, [0.165, 0.195, 0.225, 0.262, 0.30], [0.206, 0.158, 0.126, 0.120, 0.122]) + across * z + np.array([0, y, 0])
    for y in (0.196, 0.240):
        for k in (-1, 1):
            a, b, c = front(y, -0.044 * k), front(y + 0.013, 0) + ahead * 0.006, front(y + 0.026, 0.044 * k)
            g.add("lace", tube([(*a, 0.0095, 0.0095), (*b, 0.0110, 0.0110), (*c, 0.0095, 0.0095)], 3, (0, 1.0, 0)), joint)


# ---------------------------------------------------------------- inside


def neck(g, lod):
    n = (8, 4, 3)[lod]
    c, s = oval(n)
    # The part round the severed end stays with the chest and hides it.
    rows = [(1.22, 0.030, 0.090, 0.092), (1.302, 0.046, 0.090, 0.094), (1.335, 0.050, 0.090, 0.098), (1.38, 0.045, 0.092, 0.100)]
    up = np.array([0, 0.0, 0.8, 1])
    if lod:
        rows, up = [rows[0], rows[-1]], up[[0, -1]]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y), s * b]) for y, x, a, b in rows]), {"torso": 1 - up, "head": up})


def far_stubs(g, lod):
    """The coarse bodies only show a lost arm: one red disc at each shoulder."""
    for s in (-1, 1):
        middle, way = np.array([0.012, 1.150, s * 0.296]), np.array([0.25, -0.55, s])
        way /= np.linalg.norm(way)
        ring = tube([(*middle, 0.062, 0.062), (*(middle + way), 0.062, 0.062)], (4, 3)[lod - 1], np.cross(way, [0.3, 0.2, 1.0]))[0]
        g.add("stub", np.array([ring, np.repeat([middle + way * 0.012], len(ring), 0)]), {"torso": 0.72, "arm" + SIDE[s]: 0.28}, away=middle - way)


def stubs(g):
    """Bloody ends inside the clothes, shown when what follows them is gone."""
    stub(g, (0.046, 1.297, 0), (0.1, 1, 0), 0.087, "torso", 8)
    for s in (-1, 1):
        flip, side = np.array([1, 1, s]), SIDE[s]
        ahead, _, _ = frame(s)
        down, way = ELBOW[s] - SHOULDER, np.array([0.30, -0.55, 1.0])
        stub(g, (np.array([0.016, 1.158, 0.292])) * flip, way * flip, 0.078, {"torso": 0.72, "arm" + side: 0.28}, 8)
        stub(g, (ELBOW[s] - down * 0.22) * flip, down * flip, 0.074, {"arm" + side: 0.75, "foreArm" + side: 0.25}, 7)
        stub(g, (WRIST[s] - ahead * 0.030) * flip, ahead * flip, 0.040, "foreArm" + side, 6)
        stub(g, np.array([-0.098, 0.640, 0.170]) * flip, np.array([0.12, -1.0, 0.35]) * flip, 0.108, {"hip": 0.75, "leg" + side: 0.25}, 8)
        # High enough in the thigh that no fold of the knee bares it.
        stub(g, np.array([-0.030, 0.538, 0.198]) * flip, np.array([0.30, -1.0, 0.05]) * flip, 0.084, "leg" + side, 7)
        # The share of the foot lets it out below the cloth when the shin goes (shinDrop).
        g.pieces[-1]["weights"][:, lofts.P["leg" + side]], g.pieces[-1]["weights"][:, lofts.P["foot" + side]] = 0.93, 0.07
        g.pieces[-1]["grid"][-1] += [0, -0.014, 0]


def sculpt(lod):
    lofts.DENSITY = dict(DENSITY, bag=1.3, case=1.35, seat=0.8)
    if lod:
        lofts.DENSITY.update(head=3.4 if lod == 1 else 4.2, peak=1.8, dome=1.4, knee=1.5)
    g = Body()
    head(g, lod)
    hair(g, lod)
    helmet(g, lod)
    if lod < 2:
        neck(g, lod)
    vest(g, lod)
    for s in (-1, 1):
        sleeve(g, s, lod)
        hand(g, s, lod)
        leg(g, s, lod)
    if lod:
        far_stubs(g, lod)
    else:
        stubs(g)
    return lofts.assemble(g)
