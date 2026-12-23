"""Body of the infected butcher, lofted piece by piece on his rig's rest joints.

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
smooth, oval, spline, tube, ends, stub, on_face = lofts.smooth, lofts.oval, lofts.spline, lofts.tube, lofts.ends, lofts.stub, lofts.on_face

# Texels per metre against the shirt.
lofts.DENSITY = {"head": 2.5, "ear": 1.3, "patch": 2.5, "dome": 1.2, "bill": 1.7, "tooth": 1.0, "hand": 1.35, "finger": 1.25, "fore": 1.25, "metal": 1.2, "apron": 1.55, "strap": 1.2, "lapel": 1.2,
                 "collar": 1.0, "lock": 0.75, "stub": 0.4, "lining": 0.4, "scalp": 0.5, "neck": 0.6, "button": 0.8, "sole": 0.9, "boot": 1.1, "tie": 0.8, "back": 0.4}

HEAD, TILT = np.array([0.106, 1.558, 0.0]), 0.50
SHOULDER, ELBOW, WRIST = np.array([0.046, 1.478, 0.475]), np.array([0.168, 1.277, 0.723]), np.array([0.378, 1.226, 0.791])
KNEE, ANKLE = np.array([0.130, 0.514, 0.371]), np.array([-0.012, 0.184, 0.402])
# The big head hangs out in front of the shoulders, the chin down on the bib.
LARGE, JUT = 1.74, np.array([0.055, -0.125, 0])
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

SKULL = np.array([  # height over the chin, back, front, half width
    (0.002, -0.05, 0.060, 0.048), (0.014, -0.085, 0.092, 0.072), (0.032, -0.100, 0.102, 0.088), (0.050, -0.11, 0.104, 0.098), (0.068, -0.118, 0.103, 0.105),
    (0.086, -0.124, 0.101, 0.110), (0.104, -0.128, 0.099, 0.1135), (0.122, -0.130, 0.098, 0.116), (0.140, -0.132, 0.097, 0.118), (0.157, -0.134, 0.096, 0.1195),
    (0.173, -0.134, 0.0935, 0.120), (0.190, -0.134, 0.0905, 0.120), (0.208, -0.134, 0.087, 0.119), (0.226, -0.134, 0.086, 0.117), (0.246, -0.134, 0.092, 0.115), (0.300, -0.13, 0.090, 0.110),
])
SKULL[:, 3] *= np.interp(SKULL[:, 0], [0, 0.05, 0.17, 0.24], [1.20, 1.18, 1.11, 1.04])
MOUTH = (0.090, 0.060, 0.049)
EYE = (0.222, 0.050)
SNARL = 2.8  # a square-cornered roar


def mouth(u, v):
    """1 on the edge of the lips."""
    v = np.asarray(v) * (1 - 0.10 * np.exp(-(((abs(u) - 0.55) / 0.3) ** 2)) * (np.asarray(v) > 0))
    # A little wider below than above.
    u = np.asarray(u) * (1 + 0.10 * np.clip(v, -1, 1))
    return (abs(u) ** SNARL + abs(v) ** SNARL) ** (1 / SNARL)


def lip(u):
    return (1 - np.minimum(abs(u), 1) ** SNARL) ** (1 / SNARL)


def head(g, lod):
    rows = SKULL
    turn = np.radians([0, 7, 14, 22, 31, 41, 54, 72, 98, 135])
    if lod:
        rows = rows[[0, 3, 6, 11, 15]] if lod == 1 else rows[[1, 9, 15]]
        turn = np.radians([0, 28, 60, 110] if lod == 1 else [32, 105])
    turn = np.r_[turn, 2 * np.pi - turn[::-1]] if lod == 2 else np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        mid = back + (front - back) * 0.42
        x = mid + np.where(c > 0, abs(c) ** 0.72 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.86
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            # A broad fleshy nose with round wings, folds beside it, a brow that weighs on the eyes.
            x = x + 0.036 * bump(0, 0.182, 0.020, 0.014) + 0.020 * bump(0, 0.204, 0.013, 0.020) + 0.018 * bump(0.023, 0.174, 0.012, 0.012)
            x += 0.017 * bump(0.040, 0.250, 0.034, 0.013) + 0.010 * bump(0.072, 0.178, 0.026, 0.018) + 0.006 * bump(0.012, 0.236, 0.016, 0.010)
            x -= 0.015 * bump(EYE[1], EYE[0], 0.027, 0.014) + 0.007 * bump(0.090, 0.110, 0.018, 0.034)
            # The jaw is pushed out under the lower lip.
            x += 0.014 * bump(0, 0.018, 0.040, 0.016) + 0.006 * bump(0.052, 0.024, 0.028, 0.022)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            x += face * (0.011 * np.exp(-(((ring - 1.12) / 0.2) ** 2)) - 0.052 * smooth(1.0, 0.55, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z]))
    grid = np.array(grid)
    g.crown("head", ends(grid, True, False))
    if lod:
        return
    skin = grid.reshape(-1, 3)
    skin = skin[skin[:, 0] > 0]
    teeth(g, skin)
    for side in (-1, 1):
        a = np.arange(6) * 2 * np.pi / 6
        ring = lambda k, out: np.column_stack([-0.018 - np.cos(a) * 0.028 * k - 0.6 * out, 0.180 + np.sin(a) * 0.042 * k + 0.2 * out, np.full(6, side * (0.112 + out))])
        g.crown("ear", ends(np.array([ring(0.7, -0.012), ring(1.0, 0.020), ring(0.82, 0.029), ring(0.45, 0.012)]), False), away=(-0.02, 0.180, 0))


# Place across the mouth (-1 to 1), length, half width: blunt grinders.
UPPER = [(-0.74, 0.013, 0.0075), (-0.46, 0.017, 0.0085), (-0.16, 0.019, 0.0095), (0.17, 0.018, 0.0095), (0.47, 0.018, 0.0085), (0.75, 0.013, 0.0075)]
LOWER = [(-0.82, 0.018, 0.0060), (-0.60, 0.016, 0.0072), (-0.36, 0.013, 0.0076), (-0.11, 0.014, 0.0076), (0.13, 0.013, 0.0076), (0.38, 0.015, 0.0076), (0.62, 0.015, 0.0072), (0.83, 0.019, 0.0060)]


def teeth(g, skin):
    for way, row in ((1, UPPER), (-1, LOWER)):
        for u, long, half in row:
            root = MOUTH[0] + way * MOUTH[2] * 0.95 * lip(u)
            z = u * MOUTH[1] * 0.93
            deep = on_face(skin, np.array([MOUTH[0] + way * MOUTH[2] * 1.10 * lip(u)]), np.array([z]))[0] - 0.010 - 0.007 * u * u
            a, b = oval(4, 3.5, np.pi / 4)
            base = np.column_stack([deep + b * 0.0060, np.full(4, root + way * 0.007), z + a * half])
            tip = np.column_stack([deep + 0.001 + b * 0.0045, np.full(4, root - way * long), z + a * half * 0.86])
            g.crown("tooth", np.array([base, tip, np.repeat([tip.mean(0) - [0, way * 0.0025, 0]], 4, 0)]))


# ---------------------------------------------------------------- hair and cap

# Turn from the face, height of the end, how far the end stands off, length of the flick, thickness.
LOCKS = [
    (66, 0.150, 0.004, 0.010, 0.016), (79, 0.105, 0.014, 0.022, 0.025), (88, 0.150, 0.034, 0.040, 0.027), (100, 0.085, 0.026, 0.044, 0.029), (113, 0.120, 0.040, 0.050, 0.031), (127, 0.080, 0.032, 0.048, 0.033), (142, 0.105, 0.042, 0.050, 0.035), (159, 0.075, 0.034, 0.042, 0.036),
    (-67, 0.145, 0.004, 0.012, 0.016), (-80, 0.100, 0.016, 0.024, 0.025), (-89, 0.145, 0.036, 0.042, 0.027), (-101, 0.085, 0.026, 0.046, 0.029), (-114, 0.120, 0.040, 0.050, 0.031), (-128, 0.080, 0.032, 0.048, 0.033), (-143, 0.105, 0.042, 0.050, 0.035), (-161, 0.075, 0.034, 0.042, 0.036),
    (94, 0.200, 0.060, 0.056, 0.023), (-95, 0.195, 0.060, 0.058, 0.023), (110, 0.180, 0.066, 0.060, 0.024), (-112, 0.175, 0.066, 0.060, 0.024), (131, 0.190, 0.068, 0.052, 0.025), (-133, 0.185, 0.068, 0.052, 0.025), (178, 0.150, 0.056, 0.046, 0.026),
]


def hair(g, lod):
    n = (12, 6, 5)[lod]
    turn = np.radians(np.linspace(76, 284, n) if not lod else np.linspace(66, 294, n))
    c, s = np.cos(turn), np.sin(turn)
    # Follows the skull behind the ears down to the nape.
    ring = lambda k, y: np.column_stack([-0.02 + c * 0.130 * k, np.full(n, y) + 0.05 * smooth(-0.2, 0.5, c) * (y < 0.2), s * 0.130 * k])
    rows = [ring(0.86, 0.05), ring(1.0, 0.10), ring(1.05, 0.18), ring(1.03, 0.275)]
    if lod:
        rows = [ring(1.18, 0.07), ring(1.20, 0.265)]
        for row in rows:
            row[[0, -1], 2] *= 0.80
    g.crown("scalp", np.array(rows), closed=False, away=(-0.02, 0.18, 0))
    # The coarser head keeps a tuft on each side.
    for a, low, off, flick, thick in (LOCKS if not lod else [LOCKS[i] for i in ((3, 11) if lod == 1 else ())]):
        a = np.radians(a)
        out = np.array([np.cos(a), 0, np.sin(a)])
        at = lambda r, y: np.array([-0.02, y, 0]) + out * [r, 1, r + 0.006]
        path = spline([at(0.118, 0.280), at(0.134 + off * 0.4, 0.225), at(0.130 + off, low + 0.045), at(0.128 + off + 0.7 * flick, low + 0.30 * flick)], 5 if not lod else 3)
        bend = np.array([-out[2], 0, out[0]])
        path += np.multiply.outer(0.024 * np.sin(np.linspace(0, 3.6, len(path)) + a * 9), bend)
        path[2:, 1] += 0.014 * np.sin(a * 7)
        size = thick * (np.array([0.9, 1.40, 1.45, 1.05, 0.12]) if not lod else np.array([1.3, 1.5, 0.3]))
        g.crown("lock", tube(np.column_stack([path, size, size * 0.80]), 3, np.cross(out, [0, 1.0, 0]), np.pi / 2))


BRIM = (-0.022, 0.262)  # middle ahead, height
DOME = np.array([(0, 1.0), (0.045, 1.02), (0.095, 1.015), (0.140, 0.955), (0.175, 0.80), (0.200, 0.52), (0.210, 0.16)])  # height over the rim, share of the radius


def dome_at(turn, k):
    """Surface of the cap: turn 0 ahead, height over the rim. The foam front stands up straight."""
    r = np.interp(k, DOME[:, 0], DOME[:, 1])
    c, s = np.cos(turn), np.sin(turn)
    x = BRIM[0] + np.where(c > 0, 0.160, 0.158) * r * np.sign(c) * abs(c) ** 0.86
    lean = 0.16 * (x - BRIM[0]) * np.clip(1 - k / 0.24, 0, 1)
    return np.stack([x, BRIM[1] + k + lean, 0.154 * r * np.sign(s) * abs(s) ** 0.90], -1)


def cap(g, lod):
    n = (18, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    ks = DOME[:, 0] if not lod else [0, 0.130, 0.195] if lod == 1 else [0, 0.150]
    shell = ends(np.array([dome_at(turn, k) for k in ks]), False)
    if lod:
        shell[-1, :, 1] = BRIM[1] + 0.215
    g.crown("dome", shell)
    patch(g, lod)
    bill(g, lod)
    if lod:
        return
    # The covered button on top.
    a = np.arange(7) * 2 * np.pi / 7
    ring = lambda r, y: np.column_stack([BRIM[0] + r * np.cos(a), np.full(7, BRIM[1] + y), r * np.sin(a)])
    g.crown("button", ends(np.array([ring(0.020, 0.203), ring(0.027, 0.216), ring(0.019, 0.231)]), False))


PATCH = (0.018, 0.148, 0.95)  # low edge and high edge over the rim, half turn


def patch(g, lod):
    """The white plate that carries his trade."""
    low, high, half = PATCH
    k = np.linspace(-1, 1, (11, 4, 3)[lod])
    rows = []
    for v, lift in ((0, -0.003), (0.03, 0.007), (0.36, 0.0085), (0.70, 0.0085), (0.97, 0.007), (1.0, -0.003)) if not lod else ((0, 0.010 + 0.006 * lod), (1, 0.010 + 0.004 * lod)):
        # Rounded corners.
        short = 1 - 0.08 * smooth(0.36, 0.5, abs(v - 0.5)) * (not lod)
        p = dome_at(k * half * short, np.full(len(k), low + (high - low) * v))
        q = p - [BRIM[0], 0, 0]
        q[:, 1] = 0
        q /= np.linalg.norm(q, axis=1)[:, None]
        edge = np.ones(len(k))
        if not lod:
            edge[[0, -1]] = -0.4
        rows.append(p + q * np.where(edge < 0, -0.004, lift)[:, None])
    g.crown("patch", np.array(rows), closed=False, away=(BRIM[0], BRIM[1] + 0.08, 0))


def bill(g, lod):
    """A curved peak, its corners pulled down beside the brow."""
    k = np.linspace(-1, 1, (11, 5, 3)[lod])
    inner = dome_at(k * 1.22, np.zeros(len(k)) + 0.004)
    reach = 0.094 * (1 - 0.72 * abs(k) ** 3.2)
    drop = 0.014 - 0.052 * abs(k) ** 2.2
    outer = inner * [1, 1, 1.0] + np.column_stack([reach, drop, 0.012 * k])
    outer[:, 1] = inner[len(k) // 2, 1] + drop - 0.012 * abs(k)
    middle = (inner + outer) / 2 + [0, 0.012, 0]
    if lod:
        g.crown("bill", np.array([inner, outer, inner - [0.01, 0.018, 0]][: 4 - lod]), closed=False, away=(0.12, BRIM[1] - 0.004, 0))
        return
    under = [0, -0.011, 0]
    grid = np.array([inner - [0.01, 0, 0], middle, outer, outer + under, middle + under - [0, 0.002, 0], inner + under - [0.012, 0, 0]])
    g.crown("bill", grid, closed=False, away=tipless(grid))


def tipless(grid):
    return grid.reshape(-1, 3).mean(0) - [0, 0.004, 0]


# ---------------------------------------------------------------- shirt

TRUNK = np.array([  # y, back, front, half width
    (0.360, -0.300, 0.345, 0.560), (0.440, -0.330, 0.350, 0.585), (0.520, -0.360, 0.345, 0.580), (0.610, -0.385, 0.330, 0.555), (0.710, -0.400, 0.315, 0.515), (0.810, -0.405, 0.308, 0.475),
    (0.910, -0.400, 0.310, 0.455), (1.010, -0.395, 0.312, 0.440), (1.110, -0.392, 0.305, 0.435), (1.210, -0.395, 0.290, 0.435), (1.310, -0.400, 0.268, 0.440), (1.410, -0.398, 0.240, 0.440), (1.500, -0.382, 0.205, 0.415),
    (1.580, -0.352, 0.165, 0.360), (1.650, -0.305, 0.115, 0.285), (1.710, -0.235, 0.050, 0.195),
])
MIDDLE = np.array([-0.05, 0, 0])


def trunk(turn, y, off=0.0):
    back, front, wide = (np.interp(y, TRUNK[:, 0], TRUNK[:, k]) for k in (1, 2, 3))
    c, s = np.cos(turn), np.sin(turn)
    mid, half = (back + front) / 2, (front - back) / 2 + off
    return np.stack([mid + half * np.sign(c) * abs(c) ** 0.86, np.broadcast_to(y, np.shape(c)), (wide + off) * np.sign(s) * abs(s) ** 0.86], -1)


_TURNS = np.linspace(-np.pi / 2, np.pi / 2, 181)


def on_coat(y, z, off=0.0, back=False):
    """The shirt's surface at a height and a side."""
    p = trunk(_TURNS + (np.pi if back else 0), y, off)
    order = np.argsort(p[:, 2])
    return np.array([np.interp(z, p[order, 2], p[order, 0]), y, z])


def torso_weights(grid):
    """Shirt and apron: chest above the belt, hip below it, the hem carried along by the thighs."""
    y, z = grid[..., 1], grid[..., 2]
    chest = smooth(0.92, 1.26, y)
    # The middle hangs between both thighs, so it never drops to the road when he kneels.
    # In front it gives way less, or drawn-up knees would throw it over the belt inside out.
    leg, right = (0.80 - 0.30 * smooth(-0.05, 0.20, grid[..., 0])) * smooth(0.86, 0.50, y), smooth(-0.24, 0.24, z)
    return {"torso": chest, "hip": (1 - chest) * (1 - leg), "legR": (1 - chest) * leg * right, "legL": (1 - chest) * leg * (1 - right)}


HEM = 0.475


def shirt(g, lod):
    n = (24, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    rows = np.r_[HEM, 0.560, 0.660, 0.780, 0.900, 1.020, 1.140, TRUNK[9:, 0]] if not lod else np.array([HEM, 1.0, 1.41, 1.71] if lod == 1 else [HEM, 1.45, 1.71])
    grid = np.array([trunk(turn, y) for y in rows])
    if lod:
        # The top ring stands up as the collar.
        grid[-1] = np.column_stack([-0.09 + 0.17 * np.cos(turn), np.full(n, 1.71) - 0.06 * np.cos(turn), 0.18 * np.sin(turn)])
    else:
        out = np.column_stack([np.cos(turn), np.zeros(n), np.sin(turn)])
        for i, y in enumerate(rows):
            low = smooth(0.95, 0.5, y)
            fold = 0.007 * np.sin(5 * turn + 7 * y + 0.7) + 0.006 * np.sin(8 * turn - 14 * y) + low * (0.014 * np.sin(7 * turn + 0.8) + 0.010 * np.sin(11 * turn + 2))
            grid[i] += out * (fold * smooth(1.66, 1.5, y))[:, None]
        grid[0, :, 1] += 0.018 * np.sin(turn * 7 + 1) + 0.012 * np.sin(turn * 12)
    g.add("shirt", grid, torso_weights(grid))
    if not lod:
        inner = np.array([(grid[0] - MIDDLE) * [1.01, 1, 1.01] + MIDDLE + [0, -0.004, 0], (grid[2] - MIDDLE) * [0.84, 1, 0.84] + MIDDLE])
        # Closed by the seat of his trousers.
        inner = np.array([*inner, np.repeat([[-0.06, 0.76, 0]], n, 0)])
        g.add("lining", inner, torso_weights(inner), inside=True)


# Edge of the apron: height, turn from the middle.
EDGE = np.array([(0.35, 0.80), (0.60, 0.80), (0.82, 0.88), (0.96, 1.10), (1.03, 1.25), (1.09, 1.18), (1.18, 0.86), (1.28, 0.60), (1.36, 0.49), (1.43, 0.45)])
BIB = 1.425


def apron_hem(k):
    """Longer on his right, cut short on his left where it is torn; k runs from -1 on his left to 1."""
    return 0.375 + 0.055 * smooth(-0.22, -0.30, k) + 0.012 * np.sin(k * 9 + 1) + 0.006 * np.sin(k * 23)


def apron(g, lod):
    k = np.linspace(-1, 1, (15, 5, 4)[lod])
    ys = np.r_[0.0, 0.10, 0.22, 0.34, 0.46, 0.57, 0.66, 0.74, 0.83, 0.92, 1.0] if not lod else np.array([0, 0.6, 1.0]) if lod == 1 else np.array([0, 1.0])
    rows = []
    for v in ys:
        low = apron_hem(k) if not lod else 0.39
        y = low + (BIB - low) * v
        half = np.interp(y, EDGE[:, 0], EDGE[:, 1])
        p = trunk(k * half, y, 0.020 if not lod else 0.030 + 0.01 * lod)
        if not lod:
            soft = smooth(0.9, 0.5, v)
            wave = 0.012 * np.sin(k * 6.5 + 0.6) * smooth(0.55, 0.0, v) + 0.009 * np.sin(k * 11 + 1.4 + 3 * v) * smooth(0.6, 0.1, v) + 0.007 * np.sin(v * 26 + 4 * k) * soft * smooth(0.25, 0.5, v)
            p[:, 0] += wave + 0.010 * smooth(0.3, 0.0, v)
            p[:, 2] *= 1 + 0.25 * wave
        rows.append(p)
    if not lod:
        # Turned under all round, so it has a thickness.
        back = [-0.016, 0, 0]
        rows = [rows[0] + back, *rows, rows[-1] + [-0.020, -0.002, 0]]
    rows = np.array(rows)
    if not lod:
        rim = rows[:, [0, -1]] * [1, 1, 1] + (MIDDLE - rows[:, [0, -1]]) * [0.07, 0, 0.07]
        rows = np.concatenate([rim[:, :1], rows, rim[:, 1:]], 1)
    g.add("apron", rows, torso_weights(rows), closed=False, away=(-0.05, 0.95, 0))
    if lod:
        return
    # Strings round the back, tied in a bow.
    a = np.linspace(1.17, 2 * np.pi - 1.17, 13)
    tie = np.array([trunk(a, 1.035 + d + 0.012 * np.sin(a * 3), o) for d, o in ((-0.026, 0.0), (-0.020, 0.014), (0.020, 0.014), (0.026, 0.0))])
    g.add("tie", tie, torso_weights(tie), closed=False, away=(-0.05, 1.03, 0))
    root = trunk(np.pi, 1.035, 0.028)
    for z, y in ((0.10, -0.03), (-0.10, -0.02), (0.02, -0.23)):
        end = root + [0.0 if y > -0.1 else -0.012, y, z]
        path = np.array([root + [0.004, 0, 0], (root + end) / 2 + [-0.024, 0.018 if y > -0.1 else 0, 0.01], end])
        side = (0, 1.0, 0) if y > -0.1 else (0, 0, 1.0)
        grid = tube(np.column_stack([path, [0.014, 0.034, 0.028], [0.012, 0.010, 0.006]]), 4, side, np.pi / 4)
        g.add("tie", ends(grid, False), torso_weights(ends(grid, False)))


def strap_side(y):
    return np.interp(y, [1.00, 1.38, 1.55, 1.70], [0.10, 0.215, 0.272, 0.265])


def strap_at(s, y, back=False):
    y = min(y, 1.655)
    return on_coat(y, s * (strap_side(y) if not back else np.interp(y, [1.03, 1.655], [0.09, 0.225])), 0.016, back)


def strap(g, s):
    """Apron straps from the bib over the shoulders and down to the strings."""
    path = [strap_at(s, y) for y in (1.385, 1.44, 1.50, 1.56, 1.61, 1.65)]
    top, rear = strap_at(s, 1.655), strap_at(s, 1.655, True)
    path += [top * 0.68 + rear * 0.32 + [0, 0.034, 0], top * 0.32 + rear * 0.68 + [0, 0.036, 0]]
    path += [strap_at(s, y, True) for y in (1.64, 1.56, 1.42, 1.26, 1.12, 1.035)]
    path = np.array(path)
    grid = []
    for i, p in enumerate(path):
        t = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        lean = 0 if p[1] > 1.645 else on_coat(p[1], p[2] + 0.02, 0, i > 7)[0] - on_coat(p[1], p[2] - 0.02, 0, i > 7)[0]
        drop = 0 if p[1] <= 1.645 else -0.022 * s
        side = np.array([lean, drop, 0.04])
        side -= t * (side @ t)
        side /= np.linalg.norm(side)
        out = np.cross(t, side)
        out *= np.sign(out @ (p - [-0.10, 1.35, p[2]])) or 1
        grid.append([p - side * 0.041 - out * 0.020, p - side * 0.036 + out * 0.005, p + side * 0.036 + out * 0.005, p + side * 0.041 - out * 0.020])
    grid = np.array(grid)
    g.add("strap", grid, torso_weights(grid), closed=False, away=(-0.10, 1.35, 0))
    p = strap_at(s, 1.405) + [0.012, 0, 0]
    a = 0.42 * s
    out, side = np.array([np.cos(a), 0.25, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
    u, v = oval(8, 4, np.pi / 8)
    ring = lambda k, lift: p + np.multiply.outer(u * 0.047 * k, side) + np.multiply.outer(v * 0.034 * k, [0, 1.0, 0]) + out * lift
    g.add("metal", np.array([ring(1.04, -0.012), ring(1.0, 0.014), ring(0.74, 0.013), ring(0.70, -0.004)]), {"torso": 1}, away=p - out * 0.1)


# The shirt stands open to here, half width against height.
def opening(y):
    return np.interp(y, [1.39, 1.46, 1.55, 1.63, 1.70], [0.0, 0.030, 0.062, 0.095, 0.115])


FLAP = ([0, 0.16, 0.42, 0.68, 0.84, 1], [0.060, 0.108, 0.140, 0.150, 0.080, 0.016])
FOLD = (1.655, 0.245)  # top of the turned-down flap, its height


def flap(y):
    """Outer edge of the turned-down collar."""
    return opening(y) + np.interp((FOLD[0] - np.asarray(y)) / FOLD[1], *FLAP)


def collar(g):
    """A broad soft collar: a wide point on each side of the chin, a stand round the nape."""
    for s in (-1, 1):
        t = np.linspace(0, 1, 7)
        y = FOLD[0] - FOLD[1] * t
        rise = np.interp(t, [0, 0.35], [0.55, 1])
        inner, outer = opening(y), flap(y)
        drop = np.interp(t, [0, 0.45, 0.72, 1], [0.0, 0.055, 0.062, 0.0])
        rows = []
        for k, lift in ((0.0, -0.006), (0.04, 0.036), (0.5, 0.056), (1.0, 0.044), (1.03, 0.004)):
            rows.append([on_coat(min(max(a - b * k, 1.30), 1.70), s * (i + (o - i) * k)) + [lift * u, 0.4 * lift * u, 0] for a, b, i, o, u in zip(y, drop, inner, outer, rise)])
        g.add("lapel", np.array(rows), {"torso": 1}, closed=False, away=(-0.35, 1.5, 0))
    a = np.radians(np.linspace(-124, 124, 14))
    c, s = -np.cos(a), np.sin(a)
    tip = smooth(66, 120, abs(np.degrees(a)))
    ring = lambda r, y, ahead: np.column_stack([-0.085 + c * r + ahead * tip, y, s * (r + 0.012)])
    rows = [ring(0.145, 1.665 - 0.02 * tip, 0.0), ring(0.168, 1.745 - 0.085 * tip, 0.010), ring(0.184, 1.748 - 0.088 * tip, 0.014), ring(0.226, 1.675 - 0.050 * tip, 0.020), ring(0.200, 1.660 - 0.040 * tip, 0.010)]
    g.add("collar", np.array(rows), {"torso": 1}, closed=False, away=(-0.085, 1.70, 0))


# ---------------------------------------------------------------- arms

SLEEVE = np.array([  # x, y, z, half depth, half thickness
    (-0.085, 1.505, 0.200, 0.150, 0.130), (-0.075, 1.540, 0.290, 0.195, 0.165), (-0.050, 1.540, 0.380, 0.212, 0.185), (-0.012, 1.508, 0.468, 0.212, 0.190), (0.030, 1.460, 0.545, 0.206, 0.186), (0.068, 1.408, 0.605, 0.202, 0.182),
    (0.100, 1.362, 0.652, 0.204, 0.182), (0.125, 1.325, 0.688, 0.200, 0.178), (0.142, 1.300, 0.712, 0.190, 0.170),
])
CUFF = np.array([(0.118, 1.336, 0.678, 0.196, 0.176), (0.120, 1.333, 0.681, 0.224, 0.202), (0.152, 1.287, 0.722, 0.230, 0.206), (0.171, 1.258, 0.748, 0.212, 0.188), (0.148, 1.292, 0.716, 0.168, 0.150)])
FORE = np.array([(0.118, 1.335, 0.680, 0.120, 0.120), (0.168, 1.283, 0.728, 0.142, 0.136), (0.232, 1.262, 0.752, 0.148, 0.138), (0.300, 1.247, 0.770, 0.138, 0.126), (0.360, 1.232, 0.785, 0.116, 0.104), (0.410, 1.219, 0.800, 0.102, 0.086)])


def limb(p, s):
    """Weights of a sleeve: chest, upper arm, forearm."""
    flat = p * [1, 1, s]
    pull = smooth(0.27, 0.54, flat[..., 2] + 0.45 * (1.50 - flat[..., 1]))
    way = (ELBOW - SHOULDER) / np.linalg.norm(ELBOW - SHOULDER)
    fore = 0.55 * smooth(-0.10, 0.09, (flat - ELBOW) @ way)
    return {"torso": 1 - pull, "arm" + SIDE[s]: pull * (1 - fore), "foreArm" + SIDE[s]: pull * fore}


def sleeve(g, s, lod):
    n = (12, 6, 4)[lod]
    rows = SLEEVE if not lod else np.array([SLEEVE[0], SLEEVE[2], CUFF[1], CUFF[2]] if lod == 1 else [SLEEVE[0], SLEEVE[3], CUFF[2]])
    flip = [1, 1, s, 1, 1]
    grid = tube(rows * flip, n, (1, 0, 0), np.pi / n if lod else 0)
    if lod:
        g.add("sleeve", ends(grid, False), {k: np.vstack([v, v[-1:]]) for k, v in limb(grid, s).items()})
        return
    t = np.arange(n) * 2 * np.pi / n
    for i in range(2, len(grid)):
        # Folds crowd at the rolled hem.
        k = 0.035 * np.sin(2 * t + 1.9 * i + s) + 0.035 * np.sin(1.9 * i) * smooth(3, 7, i)
        grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
    g.add("sleeve", grid, limb(grid, s))
    tear(g, grid, s)
    cuff = tube(CUFF * flip, n, (1, 0, 0))
    for i in range(1, 4):
        cuff[i] += (cuff[i] - cuff[i].mean(0)) * (0.05 * np.sin(3 * t + i + s))[:, None]
    g.add("cuff", cuff, limb(cuff, s))


# Middle of the tear round the sleeve (share of a turn from the front) and along it (row), and its half sizes.
TEAR = {1: (0.105, 4.3, 0.105, 1.65), -1: (0.115, 4.1, 0.095, 1.5)}


def ragged(a):
    """Outline of the tear: rips run out of it, tongues of cloth hang into it."""
    return 1 + 0.15 * np.sin(3 * a + 1) + 0.12 * np.cos(5 * a) + 0.10 * np.sin(8 * a + 0.4)


def turned(s, share):
    """The ring's own count: from the front over the top on his left, over the bottom on his right."""
    return share % 1 if s > 0 else -share % 1


def on_sleeve(grid, around, along):
    n = grid.shape[1]
    a, b = (around % 1) * n, np.clip(along, 0, len(grid) - 1.001)
    i, j = int(a), int(b)
    row = lambda r: grid[r, i % n] * (1 - a + i) + grid[r, (i + 1) % n] * (a - i)
    return row(j) * (1 - b + j) + row(j + 1) * (b - j)


def tear(g, grid, s):
    """The torn edge of the sleeve curls up round the open flesh."""
    around, along, wide, tall = TEAR[s]
    loop = np.arange(15) * 2 * np.pi / 15
    rows = [[], [], []]
    for a in loop:
        r = ragged(a)
        edge = lambda k: on_sleeve(grid, turned(s, around) + np.sin(a) * wide * r * k * (0.75 + 0.25 * np.cos(a)), along - np.cos(a) * tall * r * k)
        j = int(np.clip(along - np.cos(a) * tall * r, 0, len(grid) - 1))
        out = edge(1) - grid[j].mean(0)
        out /= np.linalg.norm(out)
        for row, k, lift in zip(rows, (1.20, 1.02, 0.80 + 0.10 * np.sin(8 * a)), (-0.005, 0.022 + 0.012 * np.sin(8 * a + 2), 0.003)):
            row.append(edge(k) + out * lift)
    rows = np.array(rows)
    middle = on_sleeve(grid, turned(s, around), along)
    g.add("tear", rows, limb(rows, s), away=middle + (grid[int(along)].mean(0) - middle) * 0.8)


def tipped_off(grid, by):
    """Close a finger in a round tip past its last ring."""
    end = grid[-1].mean(0)
    way = end - grid[-2].mean(0)
    return np.array([*grid, np.repeat([end + way / np.linalg.norm(way) * by], grid.shape[1], 0)])


FORWARD = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)
PALM = -(np.array([0, 1.0, 0]) - FORWARD * FORWARD[1])
PALM /= np.linalg.norm(PALM)
THUMB = np.cross(PALM, FORWARD)
THUMB *= -np.sign(THUMB[2])  # towards the belly
SIZE = 2.85


def fore_weights(rows):
    """Forearm to hand, row by row."""
    along = (rows - ELBOW) @ FORWARD
    grip = smooth(0.13, 0.25, along)
    up = 0.5 * smooth(0.02, -0.08, along)
    return up, (1 - up) * (1 - grip), (1 - up) * grip


def hand(g, s, lod):
    """A thick bare forearm, a broad palm, four crooked fat fingers and a thumb."""
    side, flip = SIDE[s], np.array([1, 1, s])
    at = lambda along, beside, out: (WRIST + SIZE * (FORWARD * along + THUMB * beside + PALM * out)) * flip
    joint, across = {"hand" + side: 1}, THUMB * flip
    names = ("arm" + side, "foreArm" + side, "hand" + side)
    if lod:
        rows = np.array([FORE[1] * [1, 1, s, 1, 1], (*at(-0.02, 0, 0), 0.112, 0.10), (*at(0.05, 0.002, 0), 0.125, 0.070), (*at(0.105, 0, 0.030), 0.085, 0.045)][:: 1 if lod == 1 else 2] if lod == 1 else [FORE[1] * [1, 1, s, 1, 1], (*at(0.035, 0, 0), 0.125, 0.085), (*at(0.105, 0, 0.030), 0.085, 0.045)])
        grid = ends(tube(rows, 4 if lod == 1 else 3, across, np.pi / 4), False)
        w = fore_weights(np.vstack([rows[:, :3], rows[-1:, :3]]) * flip)
        g.add("hand", grid, dict(zip(names, w)))
        return
    arm = np.array(FORE) * [1, 1, s, 1, 1]
    grid = tube(arm, 10, across)
    g.add("fore", grid, dict(zip(names, fore_weights(FORE[:, :3]))))
    rows = np.array([(*at(-0.012, 0, 0), 0.0330 * SIZE, 0.0285 * SIZE), (*at(0.012, 0.001, -0.001), 0.0385 * SIZE, 0.0255 * SIZE), (*at(0.034, 0.001, -0.002), 0.0425 * SIZE, 0.0235 * SIZE), (*at(0.055, 0, 0.000), 0.0390 * SIZE, 0.0180 * SIZE)])
    g.add("hand", ends(tube(rows, 9, across, power=2.4), False), {"foreArm" + side: np.array([0.25, 0, 0, 0, 0]), "hand" + side: np.array([0.75, 1, 1, 1, 1])})
    # Beside, length, spread, curl, thickness: the first two reach out, the others hook in.
    for beside, long, spread, curl, r in ((0.0310, 0.060, 0.26, 0.9, 0.0142), (0.0105, 0.066, 0.06, 1.05, 0.0145), (-0.0105, 0.062, -0.12, 1.2, 0.0140), (-0.0300, 0.050, -0.34, 1.35, 0.0128)):
        path = [at(0.036, beside, -0.003), at(0.044 + long * 0.40, beside + spread * long * 0.40, -0.012), at(0.044 + long * 0.78, beside + spread * long * 0.8, -0.002 + 0.012 * curl), at(0.044 + long * 0.92, beside + spread * long * 0.92, 0.012 + 0.022 * curl)]
        rows = np.column_stack([np.array(path), np.array([r, r * 1.10, r * 1.02, r * 0.86]) * SIZE, np.array([r, r * 1.04, r * 0.98, r * 0.80]) * SIZE])
        g.add("finger", tipped_off(tube(rows, 6, across), r * SIZE * 0.7), joint)
    path = [at(0.004, 0.024, 0.006), at(0.022, 0.050, 0.014), at(0.046, 0.062, 0.024), at(0.066, 0.058, 0.036)]
    rows = np.column_stack([np.array(path), np.array([0.0175, 0.0170, 0.0155, 0.0125]) * SIZE, np.array([0.0165, 0.0155, 0.0140, 0.0110]) * SIZE])
    g.add("finger", tipped_off(tube(rows, 6, PALM * flip), 0.030), joint)


# ---------------------------------------------------------------- legs

LEG = np.array([  # x, y, z, half depth, half width
    (-0.020, 0.840, 0.180, 0.180, 0.160), (0.000, 0.700, 0.245, 0.190, 0.172), (0.030, 0.580, 0.308, 0.190, 0.178), (0.056, 0.505, 0.350, 0.192, 0.180), (0.052, 0.445, 0.368, 0.202, 0.190), (0.044, 0.405, 0.378, 0.184, 0.174),
    (0.034, 0.360, 0.386, 0.200, 0.190), (0.022, 0.318, 0.393, 0.178, 0.170), (0.012, 0.272, 0.398, 0.194, 0.184), (0.002, 0.226, 0.402, 0.186, 0.174), (-0.002, 0.236, 0.402, 0.140, 0.130),
])


def leg(g, s, lod):
    side = SIDE[s]
    n = (12, 6, 4)[lod]
    rows = LEG if not lod else LEG[[1, 4, 9]] if lod == 1 else LEG[[1, 9]]

    def weights(p):
        y = p[:, :, 1]
        hip = 0.75 * smooth(0.62, 0.84, y)
        low = smooth(KNEE[1] + 0.12, KNEE[1] - 0.12, y)
        foot = 0.35 * smooth(0.33, 0.23, y)
        return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: (1 - hip) * low * (1 - foot), "foot" + side: (1 - hip) * low * foot}

    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if not lod:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, len(grid)):
            k = 0.035 * np.sin(2 * t + 1.7 * i + 2 * s) + 0.03 * np.sin(3 * t - 2.1 * i)
            grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
            # The heaped folds run aslant.
            grid[i, :, 1] += (0.014 * np.sin(t + 2.4 * i + s) + 0.006 * np.sin(3 * t + i)) * smooth(2, 5, i)
        grid = ends(grid, False)
    else:
        grid = np.array([*grid, grid[-1] * 0.5 + grid[-1].mean(0) * 0.5])
    g.add("leg", grid, weights(grid))
    boot(g, s, side, lod)


FOOT, SPLAY = np.array([-0.030, 0, 0.406]), 0.12


def boot(g, s, side, lod):
    centre = FOOT * [1, 1, s]
    ahead, across = np.array([np.cos(SPLAY), 0, s * np.sin(SPLAY)]), np.array([-s * np.sin(SPLAY), 0, np.cos(SPLAY)])

    def ring(n, y, back, toe, half, lift=0.0, start=0.0):
        c, z = oval(n, 2.4, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        width = half * (0.88 + 0.18 * smooth(-0.03, 0.18, along))
        q = centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width, across)
        q[:, 1] = y + lift * smooth(-0.1, 1, c)
        return q

    joint = {"foot" + side: 1}
    if lod:
        n = 6 if lod == 1 else 4
        k = np.pi / n
        rows = [ring(n, 0, -0.200, 0.345, 0.158, start=k), ring(n, 0.14, -0.195, 0.335, 0.156, start=k), ring(n, 0.275, -0.17, 0.12, 0.125, start=k)]
        g.add("boot", ends(np.array(rows if lod == 1 else rows[::2]), True, False), joint)
        return
    n = 18
    sole = [ring(n, 0.0, -0.205, 0.345, 0.156), ring(n, 0.062, -0.212, 0.356, 0.166), ring(n, 0.074, -0.198, 0.338, 0.150)]
    # Deep lugs: every other corner of the tread is cut away.
    sole[0][1::2] = centre + (sole[0][1::2] - centre) * [0.97, 1, 0.97] + [0, 0.015, 0]
    g.add("sole", ends(np.array(sole), True, False), joint)
    n = 14
    upper = [
        ring(n, 0.062, -0.198, 0.336, 0.150), ring(n, 0.110, -0.204, 0.348, 0.159, 0.006), ring(n, 0.160, -0.200, 0.332, 0.155, 0.018), ring(n, 0.198, -0.192, 0.282, 0.142, 0.026),
        ring(n, 0.216, -0.182, 0.200, 0.128, 0.030), ring(n, 0.262, -0.166, 0.128, 0.126, 0.018), ring(n, 0.300, -0.150, 0.095, 0.118, 0.0),
    ]
    # The leather breaks over the instep and behind the heel.
    for i, k in ((4, -0.05), (5, 0.05)):
        upper[i] += (upper[i] - upper[i].mean(0)) * (1.4 * k * np.cos(np.arange(n) * 2 * np.pi / n * 3))[:, None]
    g.add("boot", ends(np.array(upper), False), joint)


def neck(g, lod):
    n = (10, 4, 3)[lod]
    c, s = oval(n)
    rows = [(1.50, 0.000, 0.150, 0.150), (1.58, 0.010, 0.140, 0.140), (1.65, 0.010, 0.135, 0.140), (1.72, 0.005, 0.135, 0.140), (1.79, -0.01, 0.130, 0.140)]
    up = np.array([0, 0.05, 0.25, 0.95, 1])
    if lod:
        rows, up = [rows[0], rows[-1]], up[[0, -1]]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y), s * b]) for y, x, a, b in rows]), {"torso": 1 - up, "head": up})


def far_stubs(g, lod):
    """The coarse bodies only show a lost arm: one red disc at each shoulder."""
    for s in (-1, 1):
        middle, way = np.array([0.0, 1.49, s * 0.475]), np.array([0.30, -0.45, s])
        way /= np.linalg.norm(way)
        ring = tube([(*middle, 0.12, 0.12), (*(middle + way), 0.12, 0.12)], (5, 3)[lod - 1], np.cross(way, [0.3, 0.2, 1.0]))[0]
        g.add("stub", np.array([ring, np.repeat([middle + way * 0.02], len(ring), 0)]), {"torso": 1}, away=middle - way)


def stubs(g):
    """Bloody ends inside the clothes, shown when what follows them is gone."""
    stub(g, HEAD + [-0.085, 0.170, 0], (0.10, 1, 0), 0.128, "torso", 8)
    for s in (-1, 1):
        flip, side = np.array([1, 1, s]), SIDE[s]
        down, way = ELBOW - SHOULDER, np.array([0.30, -0.45, 1.0])
        stub(g, (SHOULDER + 0.05 * way / np.linalg.norm(way) + [-0.03, 0.02, 0]) * flip, way * flip, 0.145, {"torso": 0.75, "arm" + side: 0.25}, 7)
        stub(g, (ELBOW + down * 0.10) * flip, down * flip, 0.112, {"arm" + side: 0.75, "foreArm" + side: 0.25})
        stub(g, (WRIST + FORWARD * 0.030) * flip, FORWARD * flip, 0.076, "foreArm" + side)
        stub(g, np.array([-0.030, 0.745, 0.225]) * flip, np.array([0.05, -1.0, 0.1]) * flip, 0.130, "hip", 7)
        stub(g, np.array([0.050, 0.470, 0.360]) * flip, np.array([0, -1.0, 0.15]) * flip, 0.120, "leg" + side, 7)


def sculpt(lod):
    g = Body()
    head(g, lod)
    hair(g, lod)
    cap(g, lod)
    neck(g, lod)
    shirt(g, lod)
    apron(g, lod)
    for s in (-1, 1):
        sleeve(g, s, lod)
        hand(g, s, lod)
        leg(g, s, lod)
    if lod:
        far_stubs(g, lod)
    else:
        for s in (-1, 1):
            strap(g, s)
        collar(g)
        stubs(g)
    return lofts.assemble(g)
