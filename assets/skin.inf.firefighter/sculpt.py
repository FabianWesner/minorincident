"""Body of the infected firefighter, lofted piece by piece on his rig's rest joints.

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

# Texels per metre against the coat.
lofts.DENSITY = {"head": 2.3, "ear": 1.3, "shield": 2.0, "dome": 1.1, "tooth": 1.0, "hand": 1.3, "finger": 1.2, "metal": 1.2, "pouch": 1.25, "strap": 1.1, "lapel": 1.2,
                 "collar": 1.1, "lock": 0.7, "stub": 0.4, "lining": 0.4, "scalp": 0.4, "neck": 0.6, "loop": 0.6, "sole": 0.9, "boot": 1.05}

HEAD, TILT = np.array([-0.083, 1.137, -0.004]), 0.39
SHOULDER = {1: np.array([0.016, 0.957, 0.307]), -1: np.array([0.042, 0.942, -0.314])}
ELBOW, WRIST = np.array([-0.011, 0.727, 0.472]), np.array([-0.011, 0.588, 0.5565])
# He sticks his big head out in front of the coat, the chin down between the collar points.
LARGE, JUT = 1.17, np.array([0.050, -0.108, 0])
KNEE = {1: 0.261, -1: 0.185}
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

SKULL = np.array([  # height over the neck joint, back, front, half width
    (0.004, -0.05, 0.062, 0.038), (0.016, -0.085, 0.092, 0.057), (0.034, -0.100, 0.1, 0.067), (0.054, -0.11, 0.1015, 0.0745), (0.074, -0.118, 0.1, 0.081),
    (0.096, -0.124, 0.098, 0.087), (0.118, -0.128, 0.097, 0.0915), (0.136, -0.130, 0.096, 0.095), (0.154, -0.132, 0.0955, 0.098), (0.171, -0.134, 0.094, 0.1005),
    (0.188, -0.134, 0.0915, 0.103), (0.206, -0.134, 0.0885, 0.1045), (0.226, -0.134, 0.085, 0.104), (0.245, -0.134, 0.0835, 0.103), (0.266, -0.134, 0.088, 0.102), (0.330, -0.13, 0.088, 0.098),
])
# A heavy square jaw under broad cheekbones.
SKULL[:, 3] *= np.interp(SKULL[:, 0], [0, 0.03, 0.12, 0.20, 0.25], [1.18, 1.29, 1.26, 1.16, 1.04])
MOUTH = (0.108, 0.049, 0.052)
EYE = (0.246, 0.049)
SNARL = 2.7  # a square-cornered howl, no round hole


def mouth(u, v):
    """1 on the edge of the lips. The upper lip is pulled up beside the nose."""
    v = np.asarray(v) * (1 - 0.10 * np.exp(-(((abs(u) - 0.55) / 0.3) ** 2)) * (np.asarray(v) > 0))
    return (abs(u) ** SNARL + abs(v) ** SNARL) ** (1 / SNARL)


def lip(u):
    return (1 - abs(u) ** SNARL) ** (1 / SNARL)


def head(g, lod):
    rows = SKULL
    turn = np.radians([0, 7, 15, 24, 34, 46, 62, 84, 112, 146])
    if lod:
        rows = rows[[0, 5, 12, 15]] if lod == 1 else rows[[1, 15]]
        turn = np.radians([0, 40, 96] if lod == 1 else [54, 122])
    turn = np.r_[turn, 2 * np.pi - turn[::-1]] if lod == 2 else np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        mid = back + (front - back) * 0.42
        x = mid + np.where(c > 0, abs(c) ** 0.8 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.88
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            # A broad flat nose, a heavy scowling brow, gaunt cheeks under high bones.
            x = x + 0.026 * bump(0, 0.212, 0.019, 0.013) + 0.014 * bump(0, 0.232, 0.013, 0.020) + 0.014 * bump(0.020, 0.207, 0.011, 0.011)
            x += 0.013 * bump(0.036, 0.276, 0.030, 0.012) + 0.010 * bump(0.066, 0.200, 0.022, 0.018)
            x -= 0.013 * bump(EYE[1], EYE[0], 0.027, 0.015) + 0.009 * bump(0.078, 0.130, 0.018, 0.034)
            x += 0.010 * bump(0, 0.022, 0.032, 0.014)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            x += face * (0.009 * np.exp(-(((ring - 1.1) / 0.2) ** 2)) - 0.045 * smooth(0.98, 0.55, ring))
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
        ring = lambda k, out: np.column_stack([-0.022 - np.cos(a) * 0.024 * k - 0.5 * out, 0.205 + np.sin(a) * 0.040 * k + 0.2 * out, np.full(6, side * (0.097 + out))])
        g.crown("ear", ends(np.array([ring(0.7, -0.012), ring(1.0, 0.014), ring(0.82, 0.021), ring(0.4, 0.008)]), False), away=(-0.02, 0.205, 0))


# Place across the mouth (-1 to 1), length, half width.
UPPER = [(-0.72, 0.017, 0.0068), (-0.46, 0.030, 0.0088), (-0.2, 0.017, 0.0082), (0.04, 0.016, 0.0082), (0.27, 0.019, 0.0082), (0.52, 0.034, 0.0092), (0.75, 0.017, 0.0068)]
LOWER = [(-0.7, 0.019, 0.0068), (-0.45, 0.027, 0.0088), (-0.2, 0.020, 0.0082), (0.02, 0.018, 0.0080), (0.25, 0.021, 0.0082), (0.48, 0.029, 0.0090), (0.72, 0.018, 0.0066)]


def teeth(g, skin):
    """Single crooked fangs that stand in the gums behind the lips."""
    for way, row in ((1, UPPER), (-1, LOWER)):
        for u, long, half in row:
            root = MOUTH[0] + way * MOUTH[2] * 0.93 * lip(u)
            z = u * MOUTH[1] * 0.94
            deep = on_face(skin, np.array([MOUTH[0] + way * MOUTH[2] * 1.08 * lip(u)]), np.array([z]))[0] - 0.011 - 0.006 * u * u
            a, b = oval(4)
            base = np.column_stack([deep + b * half * 0.75, np.full(4, root + way * 0.006), z + a * half])
            middle = base * [1, 0, 1] + [0.0015, root - way * long * 0.45, 0]
            tip = np.repeat([[deep + 0.001, root - way * long, z * 0.98]], 4, 0)
            g.crown("tooth", np.array([base, middle, tip]))


# ---------------------------------------------------------------- hair and helmet

# Turn from the face, height of the end, how far the end stands off, length of the flick, thickness.
LOCKS = [
    (66, 0.200, 0.012, 0.010, 0.021), (84, 0.165, 0.020, 0.012, 0.026), (108, 0.135, 0.026, 0.022, 0.033), (131, 0.120, 0.030, 0.020, 0.035), (153, 0.110, 0.030, 0.022, 0.036), (176, 0.112, 0.032, 0.018, 0.036),
    (-68, 0.205, 0.012, 0.012, 0.020), (-86, 0.170, 0.022, 0.016, 0.026), (-108, 0.138, 0.028, 0.024, 0.033), (-131, 0.120, 0.030, 0.020, 0.035), (-154, 0.110, 0.030, 0.020, 0.036),
    (119, 0.175, 0.048, 0.030, 0.026), (-119, 0.170, 0.048, 0.030, 0.026), (165, 0.160, 0.050, 0.026, 0.028),
]


def hair(g, lod):
    n = (12, 6, 5)[lod]
    turn = np.radians(np.linspace(80, 280, n) if not lod else np.linspace(62, 298, n))
    c, s = np.cos(turn), np.sin(turn)
    # Follows the skull behind the ears down to the nape.
    ring = lambda k, y: np.column_stack([-0.02 + c * 0.128 * k, np.full(n, y) + 0.05 * smooth(-0.2, 0.5, c) * (y < 0.2), s * 0.118 * k])
    rows = [ring(0.86, 0.09), ring(1.0, 0.14), ring(1.04, 0.2), ring(1.02, 0.305)]
    if lod:
        rows = [ring(1.16, 0.12), ring(1.14, 0.295)]
        for row in rows:
            row[[0, -1], 2] *= 0.72
    g.crown("scalp", np.array(rows), closed=False, away=(-0.02, 0.18, 0))
    if lod:
        return
    for a, low, off, flick, thick in LOCKS:
        a = np.radians(a)
        out = np.array([np.cos(a), 0, np.sin(a)])
        at = lambda r, y: np.array([-0.02, y, 0]) + out * [r + 0.008, 1, r]
        path = spline([at(0.112, 0.305), at(0.122 + off * 0.4, 0.235), at(0.118 + off, low + 0.045), at(0.118 + off + flick, low)], 5)
        path[:, 2] += 0.016 * np.sin(np.linspace(0, 3, 5) + a * 5)
        path[2:, 1] += 0.012 * np.sin(a * 7)
        size = thick * np.array([0.9, 1.15, 1.05, 0.70, 0.12])
        side = np.cross(out, [0, 1.0, 0])
        g.crown("lock", tube(np.column_stack([path, size, size * 0.62]), 4, side, np.pi / 4))


BRIM = (-0.024, 0.293)  # middle ahead, height
DOME = np.array([(0, 1.0), (0.03, 0.985), (0.075, 0.95), (0.115, 0.865), (0.148, 0.71), (0.172, 0.46), (0.183, 0.2)])  # height over the brim, share of the radius


def dome_at(turn, k):
    """Surface of the shell: turn 0 ahead, height over the brim."""
    r = np.interp(k, DOME[:, 0], DOME[:, 1])
    c, s = np.cos(turn), np.sin(turn)
    x = BRIM[0] + 0.158 * r * np.sign(c) * abs(c) ** 0.92
    return np.stack([x, np.broadcast_to(BRIM[1] + k + 0.13 * (x - BRIM[0]) * np.clip(1 - k / 0.2, 0, 1), np.shape(x)), 0.146 * r * np.sign(s) * abs(s) ** 0.92], -1)


def helmet(g, lod):
    n = (18, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    ks = DOME[:, 0] if not lod else [0, 0.115, 0.165] if lod == 1 else [0, 0.125]
    shell = ends(np.array([dome_at(turn, k) for k in ks]), False)
    if lod:
        shell[-1, :, 1] = BRIM[1] + 0.195
    g.crown("dome", shell)

    def disc(k, drop):
        c, s = np.cos(turn), np.sin(turn)
        x = BRIM[0] + c * np.where(c > 0, 0.208, 0.215) * k
        # Turned down in front and behind, up at the sides.
        return np.column_stack([x, BRIM[1] + 0.13 * (x - BRIM[0]) + drop + (0.010 * np.cos(2 * turn + np.pi)) * k**4, s * 0.198 * k])

    rim = [(0.62, -0.006), (0.94, -0.014), (1.02, -0.012), (1.035, 0.006), (0.97, 0.013), (0.72, 0.010)]
    g.crown("brim", np.array([disc(*r) for r in (rim if not lod else rim[::3] + rim[-1:] if lod == 1 else [rim[0], rim[3]])]), away=(BRIM[0], BRIM[1] - 0.6, 0) if lod == 2 else None)
    shield(g, lod)
    if lod:
        return
    # A ridge over the crown and one to each side of it.
    for z, size in ((0, 0.0150), (0.074, 0.0125), (-0.074, 0.0125)):
        a = np.linspace(np.pi, 0.02, 7)
        x = np.cos(a) * np.sqrt(1 - (z / 0.146) ** 2)
        k = np.interp(np.hypot(x, z / 0.146), DOME[::-1, 1], DOME[::-1, 0])
        path = np.column_stack([BRIM[0] + 0.158 * x, BRIM[1] + k + 0.002, np.full(7, z)])
        size = size * np.array([0.25, 0.85, 1, 1, 1, 0.85, 0.25])
        g.crown("ridge", tube(np.column_stack([path, size, size]), 4, (0, 0, 1.0)))
    # The chin strap hangs off the back in a loop.
    a = np.linspace(0, 1, 7)
    loop = np.column_stack([-0.17 - 0.055 * np.sin(np.pi * a), 0.300 - 0.062 * a - 0.012 * np.sin(np.pi * a), 0.085 + 0.035 * np.sin(np.pi * a)])
    g.crown("loop", tube(np.column_stack([loop, np.full(7, 0.0075), np.full(7, 0.0075)]), 4, (0.3, 0, 1.0)))


# Outline of the front plate: across, height over the brim.
SHIELD = np.array([(0, 0.158), (0.030, 0.146), (0.056, 0.140), (0.062, 0.112), (0.060, 0.046), (0.050, 0.020), (0, 0.012), (-0.050, 0.020), (-0.060, 0.046), (-0.062, 0.112), (-0.056, 0.140), (-0.030, 0.146)])


def plate(z, k):
    """Depth of the plate: it follows the shell and stands off it at the top."""
    return np.interp(k, [0, 0.03, 0.08, 0.12, 0.16], [0.134, 0.137, 0.139, 0.137, 0.131]) - 2.6 * np.asarray(z) ** 2


def shield(g, lod):
    line = SHIELD if lod == 0 else SHIELD[[0, 2, 4, 5, 7, 8, 10]] if lod == 1 else SHIELD[[2, 5, 7, 10]]
    middle = np.array([0, 0.082])
    rings = []
    for k, lift in ((1.0, -0.018), (1.0, 0.004), (0.90, 0.010)) if not lod else ((1.0, 0.012 + 0.008 * lod),):
        p = middle + (line - middle) * k
        # The coarsest shell leans back behind a flat plate.
        lean = 0.15 * p[:, 1] if lod == 2 else 0
        rings.append(np.column_stack([plate(p[:, 0], p[:, 1]) + lift - lean, BRIM[1] + p[:, 1], p[:, 0]]))
    top = np.repeat([[plate(0, 0.082) + (0.012 if not lod else 0.03 - 0.014 * (lod == 2)), BRIM[1] + 0.082, 0]], len(line), 0)
    g.crown("shield", np.array([*rings, top]), away=(0, BRIM[1] + 0.08, 0))


# ---------------------------------------------------------------- coat

COAT = np.array([  # y, back, front, half width
    (0.655, -0.205, 0.120, 0.190), (0.700, -0.208, 0.125, 0.196), (0.745, -0.213, 0.132, 0.203), (0.795, -0.224, 0.138, 0.211), (0.850, -0.237, 0.139, 0.219), (0.910, -0.249, 0.133, 0.227),
    (0.970, -0.255, 0.118, 0.231), (1.022, -0.252, 0.094, 0.222), (1.065, -0.243, 0.062, 0.196), (1.098, -0.230, 0.026, 0.160), (1.128, -0.205, -0.012, 0.112),
])


def trunk(turn, y, off=0.0):
    back, front, wide = (np.interp(y, COAT[:, 0], COAT[:, k]) for k in (1, 2, 3))
    c, s = np.cos(turn), np.sin(turn)
    mid, half = (back + front) / 2, (front - back) / 2 + off
    return np.stack([mid + half * np.sign(c) * abs(c) ** 0.84, np.broadcast_to(y, np.shape(c)), (wide + off) * np.sign(s) * abs(s) ** 0.84], -1)


_TURNS = np.linspace(-np.pi / 2, np.pi / 2, 181)


def on_coat(y, z, off=0.0, back=False):
    """The coat's surface at a height and a side."""
    p = trunk(_TURNS + (np.pi if back else 0), y, off)
    order = np.argsort(p[:, 2])
    return np.array([np.interp(z, p[order, 2], p[order, 0]), y, z])


def torso_weights(grid):
    chest = smooth(0.63, 0.80, grid[:, :, 1])
    return {"torso": chest, "hip": 1 - chest}


def coat(g, lod):
    n = (24, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    rows = COAT[:, 0] if not lod else COAT[[0, 5, 8, 10], 0] if lod == 1 else COAT[[0, 7, 10], 0]
    grid = np.array([trunk(turn, y) for y in rows])
    if lod:
        # The top ring stands up as the collar.
        grid[-1] = np.column_stack([-0.085 + 0.095 * np.cos(turn), np.full(n, 1.135) - 0.03 * np.cos(turn), 0.098 * np.sin(turn)])
    else:
        # Big soft folds hang from the shoulders and bag over the belt.
        for i, y in enumerate(rows):
            fold = 0.006 * np.sin(5 * turn + 9 * y + 0.7) + 0.005 * np.sin(8 * turn - 22 * y)
            grid[i] += (np.column_stack([np.cos(turn), np.zeros(n), np.sin(turn)]) * fold[:, None]) * smooth(1.08, 0.95, y)
    g.add("coat", grid, torso_weights(grid))
    skirt(g, lod)
    if lod:
        return
    belt = np.array([trunk(turn, 0.66, o) + [0, y - 0.66, 0] for y, o in ((0.632, 0.004), (0.634, 0.020), (0.688, 0.019), (0.690, 0.004))])
    g.add("belt", belt, {"hip": 1})
    collar(g)
    for s in (-1, 1):
        strap(g, s)
    # Turn round the waist from the front, half width, half height, depth.
    for a, y, w, h, d in ((25, 0.600, 0.066, 0.070, 0.052), (60, 0.598, 0.054, 0.060, 0.046), (98, 0.612, 0.042, 0.056, 0.044), (-84, 0.618, 0.042, 0.052, 0.044)):
        box(g, "pouch", trunk(np.radians(a), 0.66, 0.014) * [1, 0, 1] + [0, y, 0], a, w, h, d)
    p = trunk(np.radians(-10), 0.66, 0.022)
    frame(g, p, np.radians(-7), 0.032, 0.036, {"hip": 1})
    for s, y in ((1, 0.862), (-1, 0.915)):
        frame(g, strap_at(s, y), 0.32 * s, 0.031, 0.024, {"torso": 1})


def box(g, name, at, turn, w, h, d):
    """A rounded bag that stands off the belt."""
    a = np.radians(turn)
    out, side = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
    u, v = oval(8, 5, np.pi / 8)
    grid = [at + np.multiply.outer(u * w * k, side) + np.multiply.outer(v * h * k + drop, [0, 1.0, 0]) + out * deep for deep, k, drop in ((-0.02, 0.96, 0), (d * 0.72, 1.0, -0.002), (d, 0.80, -0.003))]
    g.add(name, ends(np.array(grid), False), {"hip": 1})


def frame(g, at, turn, w, h, weights):
    """A metal buckle: a rounded square ring."""
    out, side = np.array([np.cos(turn), 0, np.sin(turn)]), np.array([-np.sin(turn), 0, np.cos(turn)])
    u, v = oval(8, 4, np.pi / 8)
    ring = lambda k, lift: at + np.multiply.outer(u * w * k, side) + np.multiply.outer(v * h * k, [0, 1.0, 0]) + out * lift
    g.add("metal", np.array([ring(1.06, -0.004), ring(1.0, 0.012), ring(0.74, 0.012), ring(0.70, -0.002)]), weights, away=at - out * 0.1)


def strap_side(s, y):
    return s * np.interp(y, [0.66, 0.90, 1.12], [0.104, 0.124, 0.152])


def strap_at(s, y, back=False):
    return on_coat(min(y, 1.105), strap_side(s, y), 0.009, back) * [1, 0, 1] + [0, y, 0]


def strap(g, s):
    """Braces from the belt over the shoulder and down the back."""
    path = [strap_at(s, y) for y in (0.668, 0.75, 0.83, 0.91, 0.98, 1.035, 1.08)]
    path += [strap_at(s, 1.105) * [0.5, 1, 1] + strap_at(s, 1.105, True) * [0.5, 0, 0] + [0.036, 0.008, 0], strap_at(s, 1.105, True) * [0.5, 1, 1] + strap_at(s, 1.105) * [0.5, 0, 0] + [-0.046, 0.006, 0]]
    path += [strap_at(s, y, True) for y in (1.06, 0.98, 0.86, 0.76, 0.668)]
    path = np.array(path)
    grid = []
    for i, p in enumerate(path):
        t = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        # Lean with the coat towards the flank.
        lean = 0 if p[1] > 1.09 else on_coat(p[1], p[2] + 0.02, 0, i > 8)[0] - on_coat(p[1], p[2] - 0.02, 0, i > 8)[0]
        side = np.array([lean, 0, 0.04])
        side -= t * (side @ t)
        side /= np.linalg.norm(side)
        out = np.cross(t, side)
        out *= np.sign(out @ (p - [-0.055, 0.88, p[2]])) or 1
        grid.append([p - side * 0.034 - out * 0.018, p - side * 0.027 + out * 0.004, p + side * 0.027 + out * 0.004, p + side * 0.034 - out * 0.018])
    grid = np.array(grid)
    g.add("strap", grid, torso_weights(grid), closed=False, away=(-0.055, 0.88, 0))


# The coat stands open to here, half width against height.
def opening(y):
    return np.interp(y, [0.905, 0.97, 1.04, 1.10, 1.13], [0.0, 0.016, 0.036, 0.056, 0.066])


def flap(y):
    """Outer edge of the turned-down collar."""
    t = (1.078 - np.asarray(y)) / 0.172
    return opening(y) + np.interp(t, *FLAP)


FLAP = ([0, 0.16, 0.42, 0.66, 0.8, 1], [0.060, 0.092, 0.106, 0.086, 0.034, 0.014])


def collar(g):
    """A big turned-down collar: two wide points in front, a stand round the nape."""
    for s in (-1, 1):
        t = np.linspace(0, 1, 7)
        y = 1.078 - 0.172 * t
        # It lies flat beside the neck, where the chin comes down.
        rise = np.interp(t, [0, 0.4], [0.3, 1])
        inner = opening(y)
        outer = flap(y)
        drop = np.interp(t, [0, 0.42, 0.7, 1], [0.0, 0.034, 0.030, 0.0])
        rows = []
        for k, lift in ((0.0, -0.004), (0.03, 0.022), (0.5, 0.040), (1.0, 0.036), (1.03, 0.004)):
            rows.append([on_coat(min(max(a - b * k, 0.88), 1.125), s * (i + (o - i) * k)) + [lift * u, 0.4 * lift * u, 0] for a, b, i, o, u in zip(y, drop, inner, outer, rise)])
        g.add("lapel", np.array(rows), {"torso": 1}, closed=False, away=(-0.3, 1.0, 0))
    a = np.radians(np.linspace(-122, 122, 14))
    c, s = -np.cos(a), np.sin(a)
    tip = smooth(68, 118, abs(np.degrees(a)))
    ring = lambda r, y, ahead: np.column_stack([-0.098 + c * r + ahead * tip, y, s * (r + 0.006)])
    rows = [ring(0.090, 1.095 - 0.01 * tip, 0.0), ring(0.104, 1.166 - 0.056 * tip, 0.012), ring(0.115, 1.168 - 0.058 * tip, 0.016), ring(0.148, 1.104 - 0.030 * tip, 0.024), ring(0.130, 1.096 - 0.024 * tip, 0.014)]
    g.add("collar", np.array(rows), {"torso": 1}, closed=False, away=(-0.098, 1.12, 0))


SKIRT = np.array([(0.668, -0.206, 0.121, 0.191), (0.620, -0.232, 0.156, 0.222), (0.565, -0.258, 0.184, 0.252), (0.508, -0.276, 0.203, 0.276)])


def skirt(g, lod):
    n = (28, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    c, s = np.cos(turn), np.sin(turn)
    signed = (np.degrees(turn) + 180) % 360 - 180
    near = lambda at, wide: np.exp(-(((signed - at) / wide) ** 2))
    # Two front corners with a gap between them, rucked up on his left hip, ragged behind.
    hem = 0.075 * near(-2, 7) - 0.030 * near(16, 13) - 0.036 * near(-22, 11) + 0.042 * near(-58, 17) + 0.010 * np.sin(turn * 7 + 1) + 0.03 * near(150, 9)
    grid = []
    rows = SKIRT if not lod else SKIRT[[0, 3]]
    for y, back, ahead, wide in rows:
        t = (0.668 - y) / 0.160
        fold = 1 + (0.030 * np.sin(6 * turn + 0.8) + 0.022 * np.sin(9 * turn + 2)) * t * (lod == 0)
        grid.append(np.column_stack([(back + ahead) / 2 + np.sign(c) * abs(c) ** 0.88 * (ahead - back) / 2 * fold, y + hem * t * t * (1 if not lod else 0.3), np.sign(s) * abs(s) ** 0.88 * wide * fold]))
    grid = np.array(grid)

    def weights(p):
        leg = 0.55 * smooth(0.60, 0.46, p[:, :, 1]) * smooth(0.02, 0.12, abs(p[:, :, 2]))
        return {"hip": 1 - leg, "legR": leg * (p[:, :, 2] > 0), "legL": leg * (p[:, :, 2] <= 0)}

    g.add("skirt", grid, weights(grid))
    if not lod:
        middle = np.array([-0.045, 0, 0])
        inner = np.array([(grid[-1] - middle) * [1.02, 1, 1.02] + middle + [0, -0.006, 0], (grid[-1] - middle) * [0.965, 1, 0.965] + middle, (grid[1] - middle) * [0.86, 1, 0.86] + middle])
        g.add("lining", inner, weights(inner), inside=True)


# ---------------------------------------------------------------- arms

SLEEVE = np.array([  # x, y, z, half depth, half thickness
    (-0.060, 1.010, 0.110, 0.075, 0.060), (-0.052, 1.030, 0.165, 0.110, 0.088), (-0.040, 1.022, 0.225, 0.124, 0.103), (-0.026, 0.985, 0.287, 0.122, 0.104), (-0.014, 0.935, 0.335, 0.116, 0.100), (-0.008, 0.882, 0.374, 0.111, 0.096),
    (-0.006, 0.832, 0.407, 0.107, 0.094), (-0.006, 0.785, 0.437, 0.106, 0.094), (-0.008, 0.742, 0.463, 0.103, 0.092), (-0.010, 0.700, 0.489, 0.097, 0.088), (-0.011, 0.664, 0.511, 0.090, 0.082),
])
CUFF = np.array([(-0.010, 0.692, 0.4935, 0.094, 0.086), (-0.011, 0.690, 0.495, 0.110, 0.101), (-0.011, 0.622, 0.536, 0.114, 0.104), (-0.011, 0.606, 0.5455, 0.106, 0.097), (-0.011, 0.640, 0.525, 0.080, 0.073)])


def limb(p, s):
    """Weights of a sleeve: chest, upper arm, forearm."""
    flat = p * [1, 1, s]
    pull = smooth(0.205, 0.365, flat[:, :, 2] + 0.35 * (1.0 - flat[:, :, 1]))
    axis = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)
    fore = smooth(-0.062, 0.055, (flat - ELBOW) @ axis)
    return {"torso": 1 - pull, "arm" + SIDE[s]: pull * (1 - fore), "foreArm" + SIDE[s]: pull * fore}


def sleeve(g, s, lod):
    n = (12, 6, 5)[lod]
    rows = SLEEVE if not lod else np.array([SLEEVE[1], SLEEVE[4], CUFF[1], CUFF[2]] if lod == 1 else [SLEEVE[0], SLEEVE[3], CUFF[2]])
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if lod:
        # Its upper end is open inside the coat.
        g.add("sleeve", ends(grid, False), {k: np.vstack([v, v[-1:]]) for k, v in limb(grid, s).items()})
        return
    t = np.arange(n) * 2 * np.pi / n
    for i in range(2, len(grid)):
        # Folds crowd at the elbow and over the cuff.
        k = 0.05 * np.sin(2 * t + 1.9 * i + s) + 0.045 * np.sin(1.9 * i) * smooth(5, 8, i)
        grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
    g.add("sleeve", grid, limb(grid, s))
    tear(g, grid, s)
    cuff = tube(CUFF * [1, 1, s, 1, 1], n, (1, 0, 0))
    g.add("cuff", cuff, {"foreArm" + SIDE[s]: 1})


# Middle of the tear round the sleeve (share of a turn from the front) and along it (row), and its half sizes.
TEAR = {1: (0.155, 5.75, 0.110, 2.05), -1: (0.135, 5.6, 0.100, 1.9)}


def ragged(a):
    """Outline of the tear against the angle round it: rips run out of it, tongues of cloth hang into it."""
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
    loop = np.arange(16) * 2 * np.pi / 16
    rows = [[], [], []]
    for a in loop:
        r = ragged(a)
        edge = lambda k: on_sleeve(grid, turned(s, around) + np.sin(a) * wide * r * k * (0.75 + 0.25 * np.cos(a)), along - np.cos(a) * tall * r * k)
        j = int(np.clip(along - np.cos(a) * tall * r, 0, len(grid) - 1))
        out = edge(1) - grid[j].mean(0)
        out /= np.linalg.norm(out)
        for row, k, lift in zip(rows, (1.20, 1.02, 0.80 + 0.10 * np.sin(8 * a)), (-0.004, 0.021 + 0.013 * np.sin(8 * a + 2), 0.002)):
            row.append(edge(k) + out * lift)
    rows = np.array(rows)
    middle = on_sleeve(grid, turned(s, around), along)
    g.add("tear", rows, limb(rows, s), away=middle + (grid[int(along)].mean(0) - middle) * 0.8)


def tipped_off(grid, by):
    """Close a finger in a round tip past its last ring."""
    end = grid[-1].mean(0)
    way = end - grid[-2].mean(0)
    return np.array([*grid, np.repeat([end + way / np.linalg.norm(way) * by], grid.shape[1], 0)])


def hand(g, s, lod):
    """A big hooked claw: a palm, four spread crooked fingers and a thumb."""
    side, flip = SIDE[s], np.array([1, 1, s])
    d = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW)
    a = np.array([1.0, 0, 0])
    b = np.cross(a, d)
    b *= -np.sign(b[2])  # towards the thigh
    size = 2.0
    at = lambda along, beside, out: (WRIST + size * (d * along + a * beside + b * out)) * flip
    joint, across = {"hand" + side: 1}, a * flip
    if lod:
        # A loose fist with the knuckles broad and the fingers hooked in.
        rows = np.array([(*at(-0.045, 0, 0), 0.054, 0.044), (*at(0.022, 0.002, 0), 0.080, 0.046), (*at(0.066, 0, 0.012), 0.078, 0.042), (*at(0.098, 0, 0.030), 0.052, 0.030)][:: 1 if lod == 1 else 2])
        g.add("hand", ends(tube(rows, 5 if lod == 1 else 4, across, np.pi / 4), False), joint)
        return
    rows = np.array([(*at(-0.045, 0, 0), 0.0270 * size, 0.0235 * size), (*at(-0.012, 0, 0), 0.0275 * size, 0.0225 * size), (*at(0.012, 0.001, 0), 0.0340 * size, 0.0215 * size), (*at(0.034, 0.001, -0.001), 0.0400 * size, 0.0200 * size), (*at(0.053, 0, 0.001), 0.0375 * size, 0.0165 * size)])
    fore = np.array([1, 0.7, 0.2, 0, 0, 0])
    g.add("hand", ends(tube(rows, 9, across, power=2.4), False), {"foreArm" + side: fore, "hand" + side: 1 - fore})
    for beside, long, spread, curl, r in ((0.0285, 0.056, 0.24, 0.8, 0.0125), (0.0095, 0.062, 0.05, 0.95, 0.0128), (-0.0105, 0.058, -0.12, 0.8, 0.0124), (-0.0285, 0.047, -0.34, 1.1, 0.0112)):
        path = [at(0.038, beside, -0.002), at(0.043 + long * 0.42, beside + spread * long * 0.42, -0.010), at(0.043 + long * 0.80, beside + spread * long * 0.8, 0.000 + 0.012 * curl), at(0.043 + long * 1.0, beside + spread * long * 0.92, 0.013 + 0.022 * curl)]
        rows = np.column_stack([np.array(path), np.array([r, r * 1.10, r * 0.98, r * 0.80]) * size, np.array([r, r * 1.02, r * 0.92, r * 0.72]) * size])
        g.add("finger", tipped_off(tube(rows, 6, across), r * size * 0.75), joint)
    path = [at(0.006, 0.022, 0.004), at(0.026, 0.047, 0.010), at(0.048, 0.058, 0.018), at(0.066, 0.056, 0.030)]
    rows = np.column_stack([np.array(path), np.array([0.0155, 0.0150, 0.0135, 0.0105]) * size, np.array([0.0145, 0.0135, 0.0120, 0.0090]) * size])
    g.add("finger", tipped_off(tube(rows, 6, b * flip), 0.020), joint)


# ---------------------------------------------------------------- legs

WIDE = np.array([1, 1, 0.98, 1.17, 1.22])
LEG = WIDE * np.array([  # x, y, z, half depth, half width
    (-0.020, 0.610, 0.090, 0.135, 0.098), (-0.010, 0.530, 0.118, 0.143, 0.113), (0.000, 0.465, 0.148, 0.140, 0.117), (0.006, 0.410, 0.174, 0.134, 0.114), (0.006, 0.355, 0.200, 0.129, 0.112),
    (0.003, 0.305, 0.222, 0.132, 0.118), (0.000, 0.262, 0.240, 0.135, 0.121), (-0.002, 0.225, 0.255, 0.130, 0.117), (-0.002, 0.208, 0.262, 0.122, 0.110),
])
ROLL = np.array([0, 0.026, 0, 0, 0]) + WIDE * np.array([(-0.002, 0.242, 0.250, 0.124, 0.111), (-0.002, 0.224, 0.255, 0.145, 0.131), (-0.002, 0.193, 0.265, 0.152, 0.137), (-0.002, 0.164, 0.274, 0.141, 0.127), (-0.002, 0.176, 0.272, 0.112, 0.102)])


def leg(g, s, lod):
    side = SIDE[s]
    n = (12, 6, 5)[lod]
    hem = ROLL - [0, 0.036, 0, 0, 0]
    rows = LEG if not lod else np.array([LEG[1], LEG[4], hem[2], hem[3]] if lod == 1 else [LEG[1], hem[2]])

    def weights(p):
        y = p[:, :, 1]
        hip = 0.7 * smooth(0.45, 0.60, y)
        low = smooth(KNEE[s] + 0.065, KNEE[s] - 0.055, y)
        # His shins are so short that they whip round in a sprint: the cloth hangs between thigh and boot instead.
        return {"hip": hip, "leg" + side: (1 - hip) * (1 - 0.65 * low), "shin" + side: 0.25 * low, "foot" + side: 0.40 * low}

    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if not lod:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, len(grid)):
            k = 0.035 * np.sin(2 * t + 1.7 * i + 2 * s) + 0.05 * np.sin(2.2 * i) * smooth(3, 7, i)
            grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
    else:
        # The far leg closes over the boot.
        low = grid[-1] * 0.5 + grid[-1].mean(0) * 0.5
        grid = np.array([*grid, low])
    g.add("leg", grid, weights(grid))
    if not lod:
        roll = tube(ROLL * [1, 1, s, 1, 1], n, (1, 0, 0))
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, 4):
            roll[i, :, 1] += 0.016 * np.cos(t) + 0.010 * np.sin(2 * t + s) + 0.006 * np.sin(5 * t)
        # Closed over the boot, so a raised shin never shows an empty trouser leg.
        roll = ends(roll, False)
        g.add("roll", roll, weights(roll))
    boot(g, s, side, lod)


def boot(g, s, side, lod):
    centre, turn = np.array([-0.004, 0, s * 0.272]), 0.14
    ahead, across = np.array([np.cos(turn), 0, s * np.sin(turn)]), np.array([-s * np.sin(turn), 0, np.cos(turn)])

    def ring(n, y, back, toe, half, lift=0.0, start=0.0):
        c, z = oval(n, 2.5, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        width = half * (0.88 + 0.16 * smooth(-0.03, 0.11, along))
        q = centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width, across)
        q[:, 1] = y + lift * smooth(-0.1, 1, c)
        return q

    joint = {"foot" + side: 1}
    if lod:
        n = 6 if lod == 1 else 4
        k = np.pi / n
        rows = [ring(n, 0, -0.142, 0.222, 0.108, start=k), ring(n, 0.10, -0.138, 0.216, 0.106, start=k), ring(n, 0.2, -0.12, 0.06, 0.082, start=k)]
        g.add("boot", ends(np.array(rows if lod == 1 else rows[::2]), True, False), joint)
        return
    n = 22
    sole = [ring(n, 0.0, -0.144, 0.225, 0.108), ring(n, 0.046, -0.149, 0.232, 0.113), ring(n, 0.052, -0.138, 0.218, 0.101)]
    # Deep lugs: every other corner of the tread is cut away.
    sole[0][1::2] = centre + (sole[0][1::2] - centre) * [0.97, 1, 0.97] + [0, 0.011, 0]
    g.add("sole", ends(np.array(sole), True, False), joint)
    n = 14
    upper = [
        ring(n, 0.044, -0.139, 0.217, 0.101), ring(n, 0.078, -0.142, 0.224, 0.106, 0.004), ring(n, 0.112, -0.140, 0.213, 0.102, 0.014), ring(n, 0.136, -0.134, 0.176, 0.092, 0.020),
        ring(n, 0.150, -0.128, 0.112, 0.080, 0.018), ring(n, 0.186, -0.108, 0.078, 0.084, 0.014), ring(n, 0.216, -0.098, 0.052, 0.078, 0.0),
    ]
    # The leather breaks in folds over the instep and behind the heel.
    for i, k in ((4, -0.05), (5, 0.05)):
        upper[i] += (upper[i] - upper[i].mean(0)) * (1.4 * k * np.cos(np.arange(n) * 2 * np.pi / n * 3))[:, None]
    g.add("boot", np.array(upper), joint)


def neck(g, lod):
    n = (10, 5, 3)[lod]
    c, s = oval(n)
    rows = [(1.04, -0.090, 0.085, 0.080), (1.10, -0.092, 0.070, 0.066), (1.15, -0.098, 0.064, 0.062), (1.185, -0.105, 0.066, 0.066), (1.215, -0.115, 0.068, 0.070)]
    up = np.array([0, 0.1, 0.55, 0.95, 1])
    if lod:
        rows, up = [rows[0], rows[-1]], up[[0, -1]]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y), s * b]) for y, x, a, b in rows]), {"torso": 1 - up, "head": up})


def far_stubs(g, lod):
    """The coarse bodies only show a lost arm: one red disc at each shoulder."""
    for s in (-1, 1):
        middle, way = np.array([0.0 if s > 0 else -0.012, 0.944, s * 0.318]), np.array([0.05, -0.45, s])
        way /= np.linalg.norm(way)
        ring = tube([(*middle, 0.058, 0.058), (*(middle + way), 0.058, 0.058)], (5, 3)[lod - 1], np.cross(way, [0.3, 0.2, 1.0]))[0]
        g.add("stub", np.array([ring, np.repeat([middle + way * 0.012], len(ring), 0)]), {"torso": 1}, away=middle - way)


def stubs(g):
    """Bloody ends inside the clothes, shown when what follows them is gone.

    A cut folds the lost limb into its joint, so each end sits just past that joint and covers the fold."""
    on = WRIST - ELBOW
    stub(g, (-0.090, 1.152, 0), (0.1, 1, 0), 0.060, "torso", 7)
    for s in (-1, 1):
        flip = np.array([1, 1, s])
        down = ELBOW - SHOULDER[s] * flip
        out = np.array([0.05, -0.45, 1.0])
        stub(g, SHOULDER[s] + 0.036 * out / np.linalg.norm(out) * flip, out * flip, 0.074 if s > 0 else 0.070, {"torso": 0.75, "arm" + SIDE[s]: 0.25}, 7)
        # It turns half with the forearm: a hard bend keeps it in the sleeve.
        stub(g, (ELBOW + down * 0.16) * flip, down * flip, 0.050, {"arm" + SIDE[s]: 0.6, "foreArm" + SIDE[s]: 0.4})
        stub(g, (WRIST + on * 0.12) * flip, on * flip, 0.041, "foreArm" + SIDE[s])
        # The open hip under the skirt, once the trouser leg is gone.
        stub(g, np.array([-0.030, 0.505, 0.124]) * flip, np.array([0.05, -1.0, 0.25]) * flip, 0.104, "hip", 8)
        stub(g, np.array([-0.006, KNEE[s] - 0.010, 0.252 if s > 0 else 0.278]) * flip, np.array([0, -1.0, 0.2]) * flip, 0.066 if s > 0 else 0.052, "leg" + SIDE[s])


def sculpt(lod):
    g = Body()
    head(g, lod)
    hair(g, lod)
    helmet(g, lod)
    neck(g, lod)
    coat(g, lod)
    for s in (-1, 1):
        sleeve(g, s, lod)
        hand(g, s, lod)
        leg(g, s, lod)
    if lod:
        far_stubs(g, lod)
    else:
        stubs(g)
    return lofts.assemble(g)
