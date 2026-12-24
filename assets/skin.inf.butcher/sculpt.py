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
lofts.DENSITY = {"head": 2.5, "ear": 1.3, "patch": 2.5, "dome": 1.2, "bill": 1.7, "tooth": 1.0, "gum": 1.4, "hand": 1.35, "finger": 1.25, "fore": 1.25, "metal": 1.2, "apron": 1.55, "strap": 1.2, "lapel": 1.2,
                 "collar": 1.0, "lock": 0.75, "stub": 0.4, "lining": 0.4, "scalp": 0.5, "neck": 0.6, "button": 0.8, "sole": 0.9, "boot": 1.1, "tie": 0.8, "back": 0.4}

HEAD, TILT = np.array([0.106, 1.558, 0.0]), 0.50
SHOULDER, ELBOW, WRIST = np.array([0.046, 1.478, 0.475]), np.array([0.168, 1.277, 0.723]), np.array([0.378, 1.226, 0.791])
KNEE, ANKLE = np.array([0.130, 0.514, 0.371]), np.array([-0.012, 0.184, 0.402])
# The big head hangs out in front of the shoulders, the chin down on the bib.
LARGE, JUT = 1.84, np.array([0.055, -0.125, 0])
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
SKULL[:, 3] *= np.interp(SKULL[:, 0], [0, 0.02, 0.05, 0.11, 0.17, 0.24], [1.36, 1.47, 1.45, 1.30, 1.17, 1.05])
MOUTH = (0.100, 0.064, 0.040)
# Rows follow the lips: crest, inner edge and pocket of each.
_ROWS = [0.002, 0.016, 0.036, 0.0555, 0.0628, 0.074, 0.100, 0.127, 0.1375, 0.1445, 0.158, 0.173, 0.190, 0.208, 0.226, 0.246, 0.300]
SKULL = np.column_stack([_ROWS, *(np.interp(_ROWS, SKULL[:, 0], SKULL[:, k]) for k in (1, 2, 3))])
EYE = (0.222, 0.050)
SNARL = 3.2  # a square-cornered roar


def mouth(u, v):
    """1 on the edge of the lips."""
    v = np.asarray(v) * (1 - 0.10 * np.exp(-(((abs(u) - 0.55) / 0.3) ** 2)) * (np.asarray(v) > 0))
    # A little wider below than above.
    u = np.asarray(u) * (1 + 0.17 * np.clip(v, -1, 1))
    return (abs(u) ** SNARL + abs(v) ** SNARL) ** (1 / SNARL)


def lip(u):
    return (1 - np.minimum(abs(u), 1) ** SNARL) ** (1 / SNARL)


def head(g, lod):
    rows = SKULL
    turn = np.radians([0, 7, 14, 22, 31, 41, 54, 72, 98, 135])
    if lod:
        rows = rows[[0, 3, 6, 12, 16]] if lod == 1 else rows[[1, 10, 16]]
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
            x = x + 0.050 * bump(0, 0.179, 0.034, 0.020) + 0.026 * bump(0, 0.206, 0.022, 0.022) + 0.026 * bump(0.035, 0.172, 0.016, 0.015)
            x += 0.034 * bump(0.042, 0.247, 0.036, 0.014) + 0.024 * bump(0.080, 0.170, 0.028, 0.024) + 0.006 * bump(0.012, 0.236, 0.016, 0.010)
            x -= 0.015 * bump(EYE[1], EYE[0], 0.027, 0.014) + 0.007 * bump(0.090, 0.110, 0.018, 0.034)
            # The jaw is pushed out under the lower lip.
            x += 0.034 * bump(0, 0.024, 0.056, 0.020) + 0.014 * bump(0.070, 0.026, 0.034, 0.026)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            x += face * (0.023 * np.exp(-(((ring - 1.10) / 0.15) ** 2)) - 0.036 * smooth(1.02, 0.80, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z]))
    grid = np.array(grid)
    g.crown("head", ends(grid, True, False))
    if lod:
        return
    teeth(g, grid)
    for side in (-1, 1):
        a = np.arange(6) * 2 * np.pi / 6
        ring = lambda k, out: np.column_stack([-0.018 - np.cos(a) * 0.028 * k - 0.6 * out, 0.180 + np.sin(a) * 0.042 * k + 0.2 * out, np.full(6, side * (0.112 + out))])
        g.crown("ear", ends(np.array([ring(0.7, -0.012), ring(1.0, 0.020), ring(0.82, 0.029), ring(0.45, 0.012)]), False), away=(-0.02, 0.180, 0))


# Place across the mouth (-1 to 1), length under the gum, half width: blunt grinders, none like the next.
UPPER = [(-0.76, 0.0135, 0.0112), (-0.48, 0.0165, 0.0114), (-0.16, 0.0155, 0.0128), (0.17, 0.0165, 0.0126), (0.49, 0.0145, 0.0112), (0.77, 0.0145, 0.0106)]
LOWER = [(-0.79, 0.0125, 0.0100), (-0.53, 0.0115, 0.0096), (-0.26, 0.0125, 0.0096), (0.01, 0.0110, 0.0098), (0.28, 0.0125, 0.0096), (0.54, 0.0115, 0.0096), (0.79, 0.0130, 0.0100)]


def depth(skin, y, z):
    """Depth of the modelled face at a height and a side."""
    front = skin[:, np.r_[-7:0, 0:8]]
    rows = [[np.interp(b, row[:, 2], row[:, 0]) for row in front] for b in z]
    return np.array([np.interp(a, front[:, 0, 1], row) for a, row in zip(y, rows)])


def teeth(g, skin):
    """Teeth stand in a band of gum that comes out from behind the lips."""
    inside = lambda way, u, sunk: depth(skin, MOUTH[0] + way * MOUTH[2] * 1.10 * np.maximum(rim(way, u), 0.8), u * MOUTH[1] * 0.93) - sunk - 0.004 * u * u
    # The mouth is wider below than above.
    rim = lambda way, u: lip(np.asarray(u) * (1 + (0.10 if way > 0 else 0.19) * way))
    for way, row in ((1, UPPER), (-1, LOWER)):
        u = np.linspace(-0.90, 0.90, 8)
        gum = lambda k, sunk: np.column_stack([inside(way, u, sunk), MOUTH[0] + way * (MOUTH[2] * k * rim(way, u) - (k < 1) * 0.002 * np.cos(u * 23)), u * MOUTH[1] * 0.95])
        g.crown("gum", np.array([gum(1.10, 0.010), gum(0.90, 0.0075), gum(0.74, 0.020)]), closed=False, away=(-0.05, MOUTH[0], 0))
        for u, long, half in row:
            root = MOUTH[0] + way * MOUTH[2] * 0.95 * rim(way, u)
            z, half = u * MOUTH[1] * 0.93, half * 0.89
            deep = inside(way, np.array([u]), 0.0115)[0]
            a, b = oval(4, 3.5, np.pi / 4)
            base = np.column_stack([deep + b * 0.0060, np.full(4, root + way * 0.007), z + a * half])
            tip = np.column_stack([deep + 0.002 + b * 0.0040, root - way * (long + 0.0012 * a * np.sin(u * 40)), z * 0.99 + a * half * 0.86])
            g.crown("tooth", np.array([base, tip, np.repeat([tip.mean(0) - [0, way * 0.0025, 0]], 4, 0)]))


# ---------------------------------------------------------------- hair and cap

# Turn from the face, height of the end, how far the end stands off, length of the flick, thickness.
LOCKS = [
    (64, 0.135, 0.006, 0.012, 0.021), (80, 0.095, 0.026, 0.034, 0.043), (97, 0.080, 0.040, 0.052, 0.049), (115, 0.090, 0.038, 0.050, 0.043), (134, 0.075, 0.038, 0.050, 0.045), (156, 0.070, 0.036, 0.044, 0.047),
    (-65, 0.130, 0.006, 0.014, 0.021), (-81, 0.090, 0.026, 0.036, 0.043), (-98, 0.080, 0.040, 0.054, 0.049), (-116, 0.090, 0.038, 0.050, 0.043), (-135, 0.075, 0.038, 0.050, 0.045), (-158, 0.070, 0.036, 0.044, 0.047),
    (88, 0.175, 0.058, 0.068, 0.034), (-89, 0.170, 0.058, 0.070, 0.034), (107, 0.155, 0.069, 0.078, 0.036), (-109, 0.150, 0.069, 0.078, 0.036), (128, 0.165, 0.072, 0.073, 0.037), (-130, 0.160, 0.072, 0.073, 0.037), (152, 0.145, 0.065, 0.068, 0.038), (-154, 0.140, 0.065, 0.068, 0.038), (179, 0.110, 0.058, 0.062, 0.044),
    (99, 0.205, 0.074, 0.056, 0.030), (-100, 0.200, 0.074, 0.058, 0.030), (142, 0.200, 0.078, 0.054, 0.030), (-143, 0.195, 0.078, 0.054, 0.030),
]


def hair(g, lod):
    n = (12, 6, 5)[lod]
    turn = np.radians(np.linspace(76, 284, n) if not lod else np.linspace(66, 294, n))
    c, s = np.cos(turn), np.sin(turn)
    # Follows the skull behind the ears down to the nape.
    ring = lambda k, y: np.column_stack([-0.02 + c * 0.130 * k, y + (0.262 - y) * 0.85 * smooth(-0.15, 0.24, c) * (y < 0.26), s * 0.130 * k])
    rows = [ring(0.90, 0.045), ring(1.08, 0.10), ring(1.12, 0.18), ring(1.06, 0.275)]
    if lod:
        rows = [ring(1.18, 0.07), ring(1.20, 0.265)]
        for row in rows:
            row[[0, -1], 2] *= 0.80
    g.crown("scalp", np.array(rows), closed=False, away=(-0.02, 0.18, 0))
    # The coarser head keeps a tuft on each side.
    for a, low, off, flick, thick in (LOCKS if not lod else [LOCKS[i] for i in ((14, 15) if lod == 1 else ())]):
        a = np.radians(a)
        out = np.array([np.cos(a), 0, np.sin(a)])
        at = lambda r, y: np.array([-0.02, y, 0]) + out * [r, 1, r + 0.006]
        path = spline([at(0.086, 0.292), at(0.132 + off * 0.4, 0.222), at(0.134 + off * 1.1, low + 0.035), at(0.130 + off + 0.62 * flick, low + 0.70 * flick)], 3 if lod else 6 if off > 0.05 else 5)
        bend = np.array([-out[2], 0, out[0]])
        path += np.multiply.outer((0.017 if off < 0.05 else 0.034) * np.sin(np.linspace(0, 3.6, len(path)) + a * 9), bend)
        path[2:, 1] += 0.014 * np.sin(a * 7)
        size = thick * np.array({3: [1.3, 1.4, 0.2], 5: [0.8, 1.30, 1.12, 0.52, 0.03], 6: [0.8, 1.25, 1.18, 0.80, 0.44, 0.02]}[len(path)])
        g.crown("lock", tube(np.column_stack([path, size, size * 0.90]), 3, np.cross(out, [0, 1.0, 0]), np.pi / 2))


BRIM = (-0.022, 0.270)  # middle ahead, height
DOME = np.array([(0, 1.0), (0.044, 1.03), (0.094, 1.035), (0.136, 0.995), (0.161, 0.880), (0.176, 0.62), (0.184, 0.18)])
ROUND = (0.148, 0.141)  # its radius ahead and beside  # height over the rim, share of the radius


def dome_at(turn, k):
    """Surface of the cap: turn 0 ahead, height over the rim. The foam front stands up straight."""
    r = np.interp(k, DOME[:, 0], DOME[:, 1])
    c, s = np.cos(turn), np.sin(turn)
    x = BRIM[0] + ROUND[0] * r * np.sign(c) * abs(c) ** 0.86
    lean = 0.16 * (x - BRIM[0]) * np.clip(1 - k / 0.24, 0, 1)
    return np.stack([x, BRIM[1] + k + lean, ROUND[1] * r * np.sign(s) * abs(s) ** 0.90], -1)


def cap(g, lod):
    n = (18, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    ks = DOME[:, 0] if not lod else [0, 0.126, 0.184] if lod == 1 else [0, 0.154]
    shell = ends(np.array([dome_at(turn, k) for k in ks]), False)
    if lod:
        shell[-1, :, 1] = BRIM[1] + (0.190 if lod == 1 else 0.176)
    # The band inside closes on the skull, so nobody looks through between brim and temple.
    band = np.repeat([[BRIM[0], BRIM[1] + 0.006, 0]], n, 0)
    g.crown("dome", np.array([band, *shell]) if lod < 2 else shell)
    patch(g, lod)
    bill(g, lod)
    if lod:
        return
    # The covered button on top.
    a = np.arange(5) * 2 * np.pi / 5
    ring = lambda r, y: np.column_stack([BRIM[0] + r * np.cos(a), np.full(5, BRIM[1] + y), r * np.sin(a)])
    g.crown("button", ends(np.array([ring(0.020, 0.178), ring(0.026, 0.189), ring(0.018, 0.202)]), False))


PATCH = (0.014, 0.142, 0.95)  # low edge and high edge over the rim, half turn


def patch(g, lod):
    """The white plate that carries his trade."""
    low, high, half = PATCH
    k = np.linspace(-1, 1, 11)
    if lod:
        # Flat on the facets of the coarse dome: a column at each of its front edges.
        n = (8, 6)[lod - 1]
        edge = np.pi / n
        share = (half - edge) / (2 * edge)
        rows = []
        for v in (0, 1):
            corner = dome_at(np.array([-3, -1, 1, 3]) * edge, np.full(4, low + (high - low) * v))
            corner[0], corner[3] = corner[1] + (corner[0] - corner[1]) * share, corner[2] + (corner[3] - corner[2]) * share
            out = (corner - [BRIM[0], 0, 0]) * [1, 0, 1]
            rows.append(corner + out / np.linalg.norm(out, axis=1)[:, None] * 0.010)
        g.crown("patch", np.array(rows), closed=False, away=(BRIM[0], BRIM[1] + 0.08, 0))
        return
    rows = []
    for v, lift in ((0, 0.0005), (0.04, 0.008), (0.36, 0.0095), (0.70, 0.0095), (0.96, 0.008), (1.0, 0.0005)):
        # Rounded corners.
        short = 1 - 0.09 * smooth(0.40, 0.5, abs(v - 0.5))
        p = dome_at(k * half * short, np.full(len(k), low + (high - low) * v))
        q = p - [BRIM[0], 0, 0]
        q[:, 1] = 0
        q /= np.linalg.norm(q, axis=1)[:, None]
        rise = np.full(len(k), lift)
        rise[[0, -1]] = 0.0005
        rows.append(p + q * rise[:, None])
    g.crown("patch", np.array(rows), closed=False, away=(BRIM[0], BRIM[1] + 0.08, 0))


def bill(g, lod):
    """A curved peak, its corners pulled down beside the brow."""
    k = np.linspace(-1, 1, (11, 5, 3)[lod])
    inner = dome_at(k * 1.22, np.zeros(len(k)) + 0.004)
    reach = 0.086 * (1 - 0.72 * abs(k) ** 3.2)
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
    (0.360, -0.235, 0.285, 0.510), (0.440, -0.255, 0.295, 0.530), (0.520, -0.280, 0.302, 0.545), (0.610, -0.325, 0.308, 0.545), (0.710, -0.368, 0.310, 0.520), (0.810, -0.395, 0.310, 0.490),
    (0.910, -0.402, 0.314, 0.470), (1.010, -0.405, 0.316, 0.460), (1.110, -0.410, 0.310, 0.460), (1.210, -0.420, 0.295, 0.465), (1.310, -0.432, 0.272, 0.475), (1.410, -0.438, 0.242, 0.480), (1.500, -0.428, 0.205, 0.465),
    (1.580, -0.400, 0.165, 0.420), (1.650, -0.350, 0.115, 0.340), (1.710, -0.270, 0.050, 0.225),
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


# Where the cloth passes from the belly to the thighs, behind and in front. High up in front: a bent hip tucks the spare
# cloth into the belly, over the thighs.
SEAT, LAP = (0.90, 0.56), (1.14, 0.82)


def torso_weights(grid, lag=0.42):
    """Shirt and apron: chest above the belt, hip below it, the hem carried along by the thighs."""
    y, z = grid[..., 1], grid[..., 2]
    chest = smooth(0.92, 1.26, y)
    # The hem ends at the knees and goes wherever the thighs go, so no leg leaves it but at its end.
    lap = smooth(-0.02, 0.16, grid[..., 0])
    on_thigh = smooth(*SEAT, y) * (1 - lap) + smooth(*LAP, y) * lap
    leg, right = (0.96 - 0.02 * smooth(-0.05, 0.20, grid[..., 0])) * on_thigh, smooth(-0.20, 0.20, z)
    # Behind, the tail lags after them: he sits on it instead of in it.
    leg = leg * (1 - lag * smooth(-0.06, -0.26, grid[..., 0]))
    # In front the middle hangs down between the knees when he squats.
    leg = leg * (1 - 0.14 * smooth(0.10, 0.24, grid[..., 0]) * smooth(0.20, 0.06, abs(z)))
    return {"torso": chest, "hip": (1 - chest) * (1 - leg), "legR": (1 - chest) * leg * right, "legL": (1 - chest) * leg * (1 - right)}


HEM = 0.530


def shirt(g, lod):
    n = (24, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    rows = np.r_[HEM, 0.620, 0.760, 0.900, 1.050, TRUNK[9:, 0]] if not lod else np.array([HEM, 1.0, 1.41, 1.71] if lod == 1 else [HEM, 1.45, 1.71])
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
        # What the apron covers stays well behind it, so no fold comes through when he squats.
        ahead = np.angle(np.exp(1j * turn))
        for i, y in enumerate(rows):
            half = np.interp(y, EDGE[:, 0], EDGE[:, 1])
            grid[i, :, 0] -= 0.085 * smooth(half + 0.02, half - 0.22, abs(ahead)) * smooth(1.16, 0.86, y)
    # A coarse tail has too few corners to lag.
    g.add("shirt", grid, torso_weights(grid, 0 if lod else 0.42))
    if not lod:
        inner = np.array([(grid[0] - MIDDLE) * [1.01, 1, 1.01] + MIDDLE + [0, -0.004, 0], (grid[1] - MIDDLE) * [0.84, 1, 0.84] + MIDDLE])
        # Raw shoulders fill the collar round the neck, also when the head is gone.
        a = turn[::2]
        ring = np.column_stack([0.010 + 0.125 * np.cos(a), np.full(n // 2, 1.655), 0.130 * np.sin(a)])
        g.add("neck", np.array([grid[-1, ::2] - [0, 0.004, 0], ring]), {"torso": np.array([1, 0.75]), "head": np.array([0, 0.25])}, away=(0, 1.2, 0))
        # Closed by the seat of his trousers.
        inner = np.array([*inner, np.repeat([[-0.06, 0.69, 0]], n, 0)])
        g.add("lining", inner, torso_weights(inner), inside=True)


# Edge of the apron: height, turn from the middle.
EDGE = np.array([(0.30, 0.90), (0.60, 0.92), (0.82, 0.99), (0.96, 1.04), (1.03, 1.04), (1.09, 0.98), (1.18, 0.82), (1.26, 0.64), (1.33, 0.51), (1.43, 0.45)])
BIB = 1.375


def apron_hem(k):
    """Longer on his right, cut short on his left where it is torn; k runs from -1 on his left to 1."""
    return 0.350 + 0.055 * smooth(-0.22, -0.30, k) + 0.006 * np.sin(k * 7 + 1)


def apron(g, lod):
    k = np.linspace(-1, 1, (15, 5, 4)[lod])
    ys = np.r_[0.0, 0.10, 0.22, 0.34, 0.46, 0.57, 0.66, 0.74, 0.83, 0.92, 1.0] if not lod else np.array([0, 0.6, 1.0]) if lod == 1 else np.array([0, 1.0])
    rows = []
    for v in ys:
        low = apron_hem(k) if not lod else 0.37
        y = low + (BIB - low) * v
        half = np.interp(y, EDGE[:, 0], EDGE[:, 1])
        p = trunk(k * half, y, 0.020 if not lod else 0.034 + 0.004 * lod + (0.045, 0.022)[lod - 1] * (1 - v))
        if not lod:
            soft = smooth(0.9, 0.5, v)
            wave = 0.012 * np.sin(k * 6.5 + 0.6) * smooth(0.55, 0.0, v) + 0.009 * np.sin(k * 11 + 1.4 + 3 * v) * smooth(0.6, 0.1, v) + 0.007 * np.sin(v * 26 + 4 * k) * soft * smooth(0.25, 0.5, v)
            # The lower corners clear the bulging knees of the trousers.
            p[:, 0] += wave + 0.010 * smooth(0.3, 0.0, v) + 0.045 * smooth(0.30, 0.05, v) * smooth(0.45, 0.85, abs(k))
            p[:, 2] *= 1 + 0.25 * wave
        rows.append(p)
    if not lod:
        rows.append(rows[-1] + [-0.020, -0.002, 0])
    rows = np.array(rows)
    held = torso_weights(rows)
    # Below the knee the cloth hangs on both halves of the leg, so a bent knee does not hold it out like a board.
    low = 0.45 * smooth(0.54, 0.36, rows[..., 1])
    for s in SIDE.values():
        held["shin" + s] = held["leg" + s] * low
        held["leg" + s] = held["leg" + s] * (1 - low)
    if not lod:
        rim = rows[:, [0, -1]] * [1, 1, 1] + (MIDDLE - rows[:, [0, -1]]) * [0.07, 0, 0.07]
        rows = np.concatenate([rim[:, :1], rows, rim[:, 1:]], 1)
        # Its back reaches up under the shirt, well inside the front's outline. A piece of its own: were it lit in one with
        # the front, the hem would catch the light from below. It goes with the hem, or its corners curl out.
        hem = rows[0, 1:-1]
        behind = np.array([hem, hem * [1, 1, 0.84] + [-0.060, 0.290, 0]])
        g.add("lining", behind, {k: v[[0, 0]] for k, v in held.items()}, closed=False, away=(-0.05, 0.95, 0), inside=True)
        held = {k: np.pad(v, ((0, 0), (1, 1)), "edge") for k, v in held.items()}
    g.add("apron", rows, held, closed=False, away=(-0.05, 0.95, 0))
    if lod:
        return
    # Strings round the back, tied in a bow.
    a = np.linspace(1.00, 2 * np.pi - 1.00, 12)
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
    path = [strap_at(s, y) for y in (1.340, 1.41, 1.49, 1.56, 1.61, 1.65)]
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
    p = strap_at(s, 1.355) + [0.012, 0, 0]
    a = 0.42 * s
    out, side = np.array([np.cos(a), 0.25, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
    u, v = oval(8, 4, np.pi / 8)
    ring = lambda k, lift: p + np.multiply.outer(u * 0.047 * k, side) + np.multiply.outer(v * 0.034 * k, [0, 1.0, 0]) + out * lift
    g.add("metal", np.array([ring(1.04, -0.012), ring(1.0, 0.014), ring(0.74, 0.013), ring(0.70, -0.004)]), {"torso": 1}, away=p - out * 0.1)


# The shirt stands open to here, half width against height.
def opening(y):
    return np.interp(y, [1.39, 1.46, 1.55, 1.63, 1.70], [0.012, 0.042, 0.075, 0.100, 0.115])


FLAP = ([0, 0.16, 0.42, 0.67, 0.84, 1], [0.070, 0.140, 0.182, 0.212, 0.100, 0.014])
FOLD = (1.655, 0.247)  # top of the turned-down flap, its height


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
        drop = np.interp(t, [0, 0.45, 0.72, 1], [0.0, 0.050, 0.085, 0.0])
        rows = []
        for k, lift in ((0.0, -0.006), (0.04, 0.046), (0.5, 0.078), (1.0, 0.066), (1.03, 0.012)):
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
SLEEVE[:, 3:] *= np.linspace(1.22, 1.10, len(SLEEVE))[:, None]
SLEEVE[:5, 1] += [0.050, 0.052, 0.045, 0.030, 0.012]
CUFF = np.array([(0.118, 1.336, 0.678, 0.196, 0.176), (0.120, 1.333, 0.681, 0.224, 0.202), (0.152, 1.287, 0.722, 0.222, 0.200), (0.166, 1.266, 0.741, 0.146, 0.134), (0.146, 1.296, 0.712, 0.142, 0.132)])
CUFF[:, 3:] *= [[1.10], [1.13], [1.15], [1.15], [1.08]]
FORE = np.array([(0.108, 1.350, 0.666, 0.124, 0.120), (0.168, 1.283, 0.728, 0.142, 0.136), (0.232, 1.262, 0.752, 0.148, 0.138), (0.300, 1.247, 0.770, 0.138, 0.126), (0.360, 1.232, 0.785, 0.116, 0.104), (0.410, 1.219, 0.800, 0.102, 0.086)])
FORE[:, 3:] *= [[1.06], [1.22], [1.33], [1.33], [1.20], [1.02]]


def limb(p, s):
    """Weights of a sleeve: chest, upper arm, forearm."""
    flat = p * [1, 1, s]
    pull = smooth(0.27, 0.54, flat[..., 2] + 0.45 * (1.50 - flat[..., 1]))
    way = (ELBOW - SHOULDER) / np.linalg.norm(ELBOW - SHOULDER)
    fore = 0.60 * smooth(-0.10, 0.09, (flat - ELBOW) @ way)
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
    # The roll turns as a whole, so a bent elbow does not crumple it.
    g.add("cuff", cuff, {k: v + (v.mean(1, keepdims=True) - v) * np.array([0, 0.6, 0.9, 1, 1])[:, None] for k, v in limb(cuff, s).items()})


# Middle of the tear round the sleeve (share of a turn from the front) and along it (row), and its half sizes.
TEAR = {1: (0.105, 4.35, 0.082, 1.20), -1: (0.115, 4.1, 0.074, 1.10)}


def ragged(a):
    """Outline of the tear: rips run out of it, tongues of cloth hang into it."""
    return 1 + 0.17 * np.sin(3 * a + 1) + 0.14 * np.cos(5 * a) + 0.07 * np.sin(7 * a + 0.4)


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
    loop = np.arange(13) * 2 * np.pi / 13
    rows = [[], [], []]
    for a in loop:
        r = ragged(a)
        edge = lambda k: on_sleeve(grid, turned(s, around) + np.sin(a) * wide * r * k * (0.75 + 0.25 * np.cos(a)), along - np.cos(a) * tall * r * k)
        j = int(np.clip(along - np.cos(a) * tall * r, 0, len(grid) - 1))
        out = edge(1) - grid[j].mean(0)
        out /= np.linalg.norm(out)
        for row, k, lift in zip(rows, (1.11, 1.00, 0.80 + 0.15 * np.sin(5 * a + 1)), (-0.004, 0.007 + 0.005 * np.sin(8 * a + 2), 0.001)):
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
SIZE = 2.98


def fore_weights(rows):
    """Forearm to hand, row by row."""
    along = (rows - ELBOW) @ FORWARD
    grip = smooth(0.13, 0.25, along)
    up = 0.62 * smooth(0.15, -0.05, along)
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
        if lod == 1:
            thumb = [(*at(0.0, 0.020, 0.004), 0.05, 0.05), (*at(0.046, 0.074, 0.036), 0.045, 0.045)]
            cone = tube(thumb, 3, PALM * flip)
            g.add("finger", np.array([cone[0], np.repeat([cone[1].mean(0)], 3, 0)]), joint)
        return
    arm = np.array(FORE) * [1, 1, s, 1, 1]
    grid = tube(arm, 11, across)
    # Muscle under the hide: a bulge outside, a flat inside.
    t = np.arange(11) * 2 * np.pi / 11
    for i, k in ((2, 0.8), (3, 0.9), (4, 0.5)):
        grid[i] += (grid[i] - grid[i].mean(0)) * (k * (0.06 * np.cos(2 * t + 0.6) + 0.045 * np.sin(3 * t + 1.1 * i)))[:, None]
    g.add("fore", grid, dict(zip(names, fore_weights(FORE[:, :3]))))
    rows = np.array([(*at(-0.012, 0, 0), 0.0330 * SIZE, 0.0285 * SIZE), (*at(0.012, 0.001, -0.001), 0.0385 * SIZE, 0.0255 * SIZE), (*at(0.034, 0.001, -0.002), 0.0470 * SIZE, 0.0235 * SIZE), (*at(0.055, 0, 0.000), 0.0440 * SIZE, 0.0180 * SIZE)])
    g.add("hand", ends(tube(rows, 9, across, power=2.4), False), {"foreArm" + side: np.array([0.25, 0, 0, 0, 0]), "hand" + side: np.array([0.75, 1, 1, 1, 1])})
    # Beside, length, spread, and how far each joint has turned in: every finger hooks by itself.
    for beside, long, spread, curl, r in ((0.0365, 0.078, 0.36, (-14, 26, 66), 0.0146), (0.0122, 0.086, 0.10, (4, 50, 96), 0.0150), (-0.0122, 0.082, -0.14, (26, 74, 122), 0.0146), (-0.0355, 0.066, -0.42, (0, 40, 86), 0.0134)):
        p, path = np.array([0.034, beside, -0.004]), []
        path.append(p)
        for share, a in zip((0.40, 0.32, 0.20), np.radians(curl)):
            p = p + long * share * np.array([np.cos(a), spread * abs(np.cos(a)), np.sin(a)])
            path.append(p)
        rows = np.array([(*at(*q), r * k * SIZE, r * k * 0.95 * SIZE) for q, k in zip(path, (1.0, 1.10, 1.06, 0.82))])
        g.add("finger", tipped_off(tube(rows, 6, across), r * SIZE * 0.52), joint)
    path = [at(-0.004, 0.022, 0.004), at(0.014, 0.054, 0.012), at(0.036, 0.070, 0.028), at(0.050, 0.066, 0.047)]
    rows = np.column_stack([np.array(path), np.array([0.0190, 0.0195, 0.0185, 0.0138]) * SIZE, np.array([0.0180, 0.0175, 0.0165, 0.0122]) * SIZE])
    g.add("finger", tipped_off(tube(rows, 6, PALM * flip), 0.024), joint)


# ---------------------------------------------------------------- legs

# Slim where shirt and apron cover them, so they stay below the cloth when he sits.
LEG = np.array([  # x, y, z, half depth, half width
    (-0.030, 0.840, 0.180, 0.150, 0.150), (0.008, 0.590, 0.300, 0.146, 0.152), (0.046, 0.505, 0.350, 0.180, 0.176), (0.052, 0.445, 0.368, 0.202, 0.190), (0.044, 0.405, 0.378, 0.184, 0.174),
    (0.034, 0.360, 0.386, 0.200, 0.190), (0.022, 0.318, 0.393, 0.178, 0.170), (0.012, 0.272, 0.398, 0.194, 0.184), (0.002, 0.226, 0.402, 0.186, 0.174), (-0.002, 0.236, 0.402, 0.140, 0.130),
])


def leg(g, s, lod):
    side = SIDE[s]
    n = (12, 6, 4)[lod]
    rows = LEG
    if lod:
        rows = np.array([(0.030, 0.580, 0.308, 0.190, 0.178), *LEG[[3, 8] if lod == 1 else [8]]])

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


BOOT = 1.12  # everything about these boots is big
FOOT, SPLAY = np.array([-0.030, 0, 0.406]), 0.12


def boot(g, s, side, lod):
    centre = FOOT * [1, 1, s]
    ahead, across = np.array([np.cos(SPLAY), 0, s * np.sin(SPLAY)]), np.array([-s * np.sin(SPLAY), 0, np.cos(SPLAY)])

    def ring(n, y, back, toe, half, lift=0.0, start=0.0):
        c, z = oval(n, 2.4, start)
        along = ((toe + back) / 2 + c * (toe - back) / 2) * BOOT
        width = BOOT * half * (0.88 + 0.18 * smooth(-0.03, 0.20, along))
        q = centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width, across)
        q[:, 1] = y + lift * smooth(-0.1, 1, c)
        return q

    joint = {"foot" + side: 1}
    if lod:
        n = 5 if lod == 1 else 4
        k = np.pi / n
        rows = [ring(n, 0, -0.200, 0.345, 0.158, start=k), ring(n, 0.14, -0.195, 0.335, 0.156, start=k), ring(n, 0.275, -0.17, 0.12, 0.125, start=k)]
        g.add("boot", ends(np.array(rows if lod == 1 else rows[::2]), True, False), joint)
        return
    n = 18
    sole = [ring(n, 0.0, -0.205, 0.345, 0.156), ring(n, 0.062, -0.212, 0.356, 0.166), ring(n, 0.074, -0.198, 0.338, 0.150)]
    g.add("sole", ends(np.array(sole), True, False), joint)
    n = 14
    upper = [
        ring(n, 0.062, -0.198, 0.336, 0.150), ring(n, 0.116, -0.204, 0.348, 0.159, 0.006), ring(n, 0.176, -0.200, 0.332, 0.155, 0.018), ring(n, 0.220, -0.192, 0.282, 0.142, 0.026),
        ring(n, 0.236, -0.182, 0.200, 0.128, 0.030), ring(n, 0.272, -0.166, 0.128, 0.126, 0.018), ring(n, 0.300, -0.150, 0.095, 0.118, 0.0),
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
        middle, way = np.array([0.03, 1.480, s * 0.485]), np.array([0.30, -0.45, s])
        way /= np.linalg.norm(way)
        middle = middle - way * 0.022
        ring = tube([(*middle, 0.110, 0.110), (*(middle + way), 0.110, 0.110)], (5, 3)[lod - 1], np.cross(way, [0.3, 0.2, 1.0]))[0]
        g.add("stub", np.array([ring, np.repeat([middle + way * 0.02], len(ring), 0)]), {"torso": 1}, away=middle - way)


def stubs(g):
    """Bloody ends inside the clothes, shown when what follows them is gone."""
    stub(g, HEAD + [-0.085, 0.170, 0], (0.10, 1, 0), 0.128, "torso", 8)
    for s in (-1, 1):
        flip, side = np.array([1, 1, s]), SIDE[s]
        down, way = ELBOW - SHOULDER, np.array([0.30, -0.45, 1.0])
        stub(g, (SHOULDER + 0.042 * way / np.linalg.norm(way) + [-0.03, 0.02, 0]) * flip, way * flip, 0.185, {"torso": 0.75, "arm" + side: 0.25}, 7)
        stub(g, (ELBOW + down * 0.10) * flip, down * flip, 0.128, {"arm" + side: 0.75, "foreArm" + side: 0.25})
        stub(g, (WRIST + FORWARD * 0.030) * flip, FORWARD * flip, 0.104, "foreArm" + side)
        stub(g, np.array([-0.030, 0.745, 0.225]) * flip, np.array([0.05, -1.0, 0.1]) * flip, 0.118, "hip", 7)
        stub(g, np.array([0.050, 0.470, 0.360]) * flip, np.array([0, -1.0, 0.15]) * flip, 0.120, "leg" + side, 7)


def sculpt(lod):
    # On the smallest maps the plate still has to be read.
    lofts.DENSITY.update({"patch": (2.5, 3.2, 5.0)[lod], "head": (2.5, 2.8, 3.4)[lod]})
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
