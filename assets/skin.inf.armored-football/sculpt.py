"""Body of the infected football player, lofted piece by piece on his rig's rest joints.

Bind space: X ahead, Y up, Z to his right. He rests in a turned stance, so every limb has its own centre
line for each side. The head is modelled upright round the neck joint and tipped up by TILT, the angle the
face shader undoes. paint.py calls sculpt(lod) and paints the result. The loft helpers are the nurse's.
"""

from pathlib import Path
import importlib.util

import numpy as np

_spec = importlib.util.spec_from_file_location("nurse_sculpt", Path(__file__).resolve().parents[1] / "skin.inf.nurse/sculpt.py")
lofts = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(lofts)
smooth, oval, spline, tube, ends, stub = lofts.smooth, lofts.oval, lofts.spline, lofts.tube, lofts.ends, lofts.stub

# Texels per metre against the jersey.
DENSITY = {"head": 2.3, "dome": 1.35, "cage": 0.9, "clip": 0.8, "jersey": 1.25, "pad": 1.2, "collar": 0.9, "arm": 1.15, "band": 0.9, "hand": 1.25, "finger": 1.2, "leg": 1.15, "seat": 0.7,
           "sock": 0.9, "boot": 1.25, "sole": 0.8, "lace": 0.6, "tongue": 1.0, "lock": 0.7, "scalp": 0.4, "stub": 0.4, "neck": 0.6}

CROWN = 1.09  # of the head over the size the picture is read at
HEAD, TILT = np.array([-0.077, 1.330, -0.022]), 0.39
SHOULDER = {1: np.array([-0.176, 1.243, 0.319]), -1: np.array([-0.275, 1.243, -0.231])}
ELBOW = {1: np.array([0.000, 1.045, 0.473]), -1: np.array([-0.242, 1.023, -0.451])}
WRIST = {1: np.array([0.198, 0.858, 0.605]), -1: np.array([-0.165, 0.858, -0.594])}
KNEE = {1: np.array([-0.121, 0.462, 0.319]), -1: np.array([-0.297, 0.462, -0.231])}
SIDE = {1: "R", -1: "L"}
MIDDLE = 0.036  # of the trunk


def tipped(p):
    """Upright head space to bind space."""
    p = np.asarray(p, float)
    c, s = np.cos(TILT), np.sin(TILT)
    return HEAD + np.stack([c * p[..., 0] - s * p[..., 1], s * p[..., 0] + c * p[..., 1], p[..., 2]], -1)


def upright(p):
    d = np.asarray(p, float) - HEAD
    c, s = np.cos(TILT), np.sin(TILT)
    return np.stack([c * d[..., 0] + s * d[..., 1], c * d[..., 1] - s * d[..., 0], d[..., 2]], -1)


class Body(lofts.Body):
    def crown(self, name, grid, away=None, **more):
        """A piece of the head, given upright."""
        self.add(name, tipped(grid), {"head": 1}, away=None if away is None else tipped(away), **more)


# ---------------------------------------------------------------- head

SKULL = np.array([  # height, back, front, half width
    (-0.012, -0.03, 0.128, 0.046), (0.000, -0.07, 0.150, 0.066), (0.014, -0.09, 0.158, 0.080), (0.030, -0.10, 0.160, 0.092), (0.048, -0.11, 0.160, 0.102), (0.068, -0.12, 0.158, 0.110),
    (0.088, -0.125, 0.157, 0.116), (0.108, -0.13, 0.157, 0.121), (0.128, -0.13, 0.158, 0.126), (0.145, -0.13, 0.158, 0.130), (0.162, -0.13, 0.156, 0.133), (0.180, -0.13, 0.152, 0.134),
    (0.198, -0.13, 0.147, 0.133), (0.216, -0.13, 0.147, 0.131), (0.240, -0.13, 0.154, 0.130), (0.310, -0.13, 0.150, 0.128),
])
MOUTH = (0.090, 0.067, 0.052)
EYE = (0.199, 0.066)
SNARL = 2.6


def mouth(u, v):
    """1 on the edge of the lips."""
    u, v = np.asarray(u), np.asarray(v)
    v = v * (1 - 0.10 * np.exp(-(((abs(u) - 0.45) / 0.3) ** 2)) * (v > 0)) + 0.08 * u * u
    u = u * (1 + 0.10 * np.clip(v, -1, 1))
    return (abs(u) ** SNARL + abs(v) ** SNARL) ** (1 / SNARL)


def head(g, lod):
    rows = SKULL
    turn = np.radians([0, 7.5, 15, 23, 32, 43, 58, 84, 125])
    if lod:
        rows = rows[[0, 3, 9, 15]] if lod == 1 else rows[[1, 15]]
        turn = np.radians([0, 32, 75] if lod == 1 else [34, 100])
    turn = np.r_[turn, 2 * np.pi - turn[::-1]] if lod == 2 else np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        mid = back + (front - back) * 0.46
        x = mid + np.where(c > 0, abs(c) ** 0.74 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.86
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            # A broken nose, deep folds beside it, a heavy brow, hollow sockets, gaunt cheekbones.
            x = x + 0.032 * bump(0, 0.170, 0.021, 0.015) + 0.018 * bump(0, 0.192, 0.014, 0.018) + 0.016 * bump(0.024, 0.163, 0.012, 0.010)
            x += 0.024 * bump(0.045, 0.227, 0.040, 0.013) + 0.013 * bump(0.085, 0.168, 0.024, 0.016)
            x -= 0.015 * bump(EYE[1], EYE[0], 0.028, 0.014) + 0.012 * bump(0.100, 0.110, 0.020, 0.030)
            x += 0.010 * bump(0, 0.012, 0.040, 0.013)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            x += face * (0.012 * np.exp(-(((ring - 1.12) / 0.16) ** 2)) - 0.030 * smooth(1.0, 0.62, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z]))
    g.crown("head", ends(np.array(grid), True, False))


# ---------------------------------------------------------------- hair and helmet

DOME = dict(x=-0.004, y=0.318, ahead=0.240, behind=0.236, side=0.206, tall=0.202)


def rim(turn):
    """The shell is cut high over the brow, runs down past the ears and covers the nape."""
    c = np.cos(turn)
    return np.where(c > 0, 0.262 + 0.034 * smooth(0.35, 0.80, c), 0.262 - 0.045 * smooth(0.0, 0.8, -c))


def dome_at(turn, k, off=0.0):
    """Helmet shell: turn 0 ahead, k from the rim to the crown."""
    low = rim(turn)
    y = low + (DOME["y"] + DOME["tall"] - low) * k
    up = np.clip((y - DOME["y"]) / DOME["tall"], -1, 1)
    r = np.where(up > 0, np.sqrt(np.maximum(1 - up**2, 0)), 1 - 0.55 * up**2)
    c, s = np.cos(turn), np.sin(turn)
    x = DOME["x"] + c * r * np.where(c > 0, DOME["ahead"] + off, DOME["behind"] + off)
    return np.stack([x, y + off * np.clip(up, 0, 1), (DOME["side"] + off) * r * np.sign(s) * abs(s) ** 0.96], -1)


def helmet(g, lod):
    n = (20, 8, 5)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    ks = [0, 0.10, 0.26, 0.42, 0.57, 0.71, 0.83, 0.93] if not lod else [0, 0.42, 0.82] if lod == 1 else [0, 0.62]
    rows = [dome_at(turn, k, 0.010 * (lod > 0)) for k in ks]
    if not lod:
        # A rolled edge with the dark inside of the shell behind it.
        # The shell's padding closes the gap to the skull: no sky behind his brow when the head goes back.
        rows = [dome_at(turn, 0.10, -0.020), dome_at(turn, 0.0, -0.012), *rows]
        lid = rows[0]
        g.crown("scalp", np.array([np.repeat(lid.mean(0)[None] + [0, 0.02, 0], n, 0), lid]), away=(0, 0.9, 0))
    shell = ends(np.array(rows), False)
    shell[-1, :, 1] = DOME["y"] + DOME["tall"] + 0.004
    g.crown("dome", shell)
    cage(g, lod)


TOP = [(0.090, 0.300, 0.187), (0.150, 0.304, 0.176), (0.205, 0.298, 0.142), (0.247, 0.289, 0.088), (0.264, 0.284, 0.030)]
UNDER = [(0.176, 0.277, 0.166), (0.216, 0.270, 0.132), (0.250, 0.262, 0.084), (0.266, 0.257, 0.028)]
MID = [(0.050, 0.236, 0.186), (0.110, 0.214, 0.182), (0.170, 0.192, 0.162), (0.226, 0.176, 0.118), (0.262, 0.167, 0.062), (0.274, 0.164, 0.0)]
LOOP = [(0.186, 0.300, 0.158), (0.178, 0.240, 0.164), (0.164, 0.180, 0.164), (0.150, 0.115, 0.152), (0.158, 0.070, 0.132), (0.188, 0.044, 0.102), (0.220, 0.031, 0.062), (0.238, 0.026, 0.0)]
POST = [(0.254, 0.168, 0.084), (0.248, 0.100, 0.080), (0.226, 0.034, 0.070)]


def whole(half):
    half = np.array(half, float)
    other = half[::-1] * [1, 1, -1]
    return np.vstack([half, other[1:] if half[-1, 2] == 0 else other])


def cage(g, lod):
    """Rusty bars before the face: two over the brow, one under the eyes, a loop round the jaw, two posts."""
    bars = [(whole(TOP), 0.0115), (whole(MID), 0.0110), (whole(LOOP), 0.0110)]
    if lod == 2:
        for path, high in ((whole(MID)[[0, 5, 10]], 0.160), (whole(LOOP)[[4, 7, 10]], 0.040)):
            path = path * [1, 0, 1] + [0, high, 0]
            g.crown("cage", np.array([path + [0.012, 0.015, 0], path + [0.012, -0.015, 0]]), closed=False, away=(0, 0.17, 0))
        return
    if lod:
        for path, r in bars:
            path = path[:: 2 if len(path) % 2 else 3]
            if len(path) > 7:
                path = path[[0, 2, 3, 4, 5, 7]] if len(path) == 8 else path
            tall = np.array([0, 0.015, 0]) if path[0][1] > 0.29 or len(path) < 7 else np.array([0, 0.015, 0])
            g.crown("cage", np.array([path + tall, path - tall]), closed=False, away=(0, 0.17, 0))
        return
    for path, r in bars + [(whole(UNDER), 0.0100), *((np.array(POST) * [1, 1, s], 0.0100) for s in (-1, 1))]:
        size = np.full(len(path), r)
        across = (1.0, 0.2, 0) if len(path) == 3 else (0, 1.0, 0) if abs(np.ptp(path[:, 1])) < 0.1 else (0.3, 0.3, 0.02)
        rows = np.column_stack([path, size, size])
        g.crown("cage", ends(bar(rows, 5)))
    for s in (-1, 1):
        # Straps that hold the brow bars to the shell, and one at each temple.
        for at, out, w, h in (((0.262, 0.279, 0.052 * s), (1, 0.1, 0.16 * s), 0.015, 0.027), ((0.098, 0.298, 0.190 * s), (0.30, 0, s), 0.017, 0.020)):
            out = np.array(out, float) / np.linalg.norm(out)
            side = np.cross([0, 1.0, 0], out)
            side /= np.linalg.norm(side)
            u, v = oval(4, 6, np.pi / 4)
            ring = lambda k, d: np.array(at) + np.multiply.outer(u * w * k, side) + np.multiply.outer(v * h * k, [0, 1.0, 0]) + out * d
            g.crown("clip", ends(np.array([ring(1, -0.016), ring(1, 0.012), ring(0.7, 0.016)]), False))


def bar(rows, n):
    """A round bar that keeps its section from twisting through every bend."""
    p, r = rows[:, :3], rows[:, 3]
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    side = np.cross(t[0], [0.31, 0.52, 0.80])
    out, a = [], np.arange(n) * 2 * np.pi / n
    for i in range(len(p)):
        side = side - t[i] * (side @ t[i])
        side /= np.linalg.norm(side)
        out.append(p[i] + r[i] * (np.outer(np.cos(a), side) + np.outer(np.sin(a), np.cross(t[i], side))))
    return np.array(out)


def hair(g, lod):
    n = (9, 6, 3)[lod]
    turn = np.radians(np.linspace(64, 296, n))
    c, s = np.cos(turn), np.sin(turn)
    ring = lambda k, y: np.column_stack([-0.02 + c * 0.196 * k, np.full(n, y) + 0.02 * smooth(-0.2, 0.5, c), s * 0.166 * k])
    rows = [ring(0.66, 0.08), ring(0.98, 0.13), ring(1.14, 0.20), ring(1.03, 0.28)] if not lod else [ring(0.98, 0.10), ring(1.24, 0.17), ring(1.08, 0.27)] if lod == 1 else [ring(1.15, 0.12), ring(1.12, 0.27)]
    g.crown("scalp", np.array(rows), closed=False, away=(-0.03, 0.18, 0))
    if lod:
        return
    # Short frizz that bursts out behind the ears and under the shell.
    rng = np.random.default_rng(5)
    for layer, (count, low) in enumerate(((14, 0.225), (13, 0.165), (11, 0.095))):
        for a in np.linspace(70 + layer * 6, 290 - layer * 6, count):
            a = np.radians(a + rng.uniform(-6, 6))
            out = np.array([np.cos(a) * 1.12, 0, np.sin(a)])
            root = np.array([-0.02, low + rng.uniform(-0.018, 0.018), 0]) + out * 0.150
            swing = np.array([-out[2], 0, out[0]]) * rng.uniform(-0.055, 0.055)
            far = rng.uniform(0.080, 0.125)
            path = np.array([root, root + out * far * 0.6 + swing * 0.4 + [0, rng.uniform(-0.01, 0.02), 0], root + out * far + swing + [0, rng.uniform(-0.075, 0.010), 0]])
            size = rng.uniform(0.040, 0.058) * np.array([1.0, 0.95, 0.05])
            g.crown("lock", tube(np.column_stack([path, size, size * 0.7]), 3, np.cross(out, [0, 1.0, 0]), np.pi / 2))


# ---------------------------------------------------------------- trunk

TRUNK = np.array([  # y, back, front, half width
    (0.700, -0.420, -0.170, 0.100), (0.750, -0.500, -0.105, 0.190), (0.800, -0.545, -0.080, 0.250), (0.850, -0.570, -0.078, 0.278), (0.900, -0.582, -0.082, 0.284), (0.950, -0.582, -0.072, 0.288), (1.000, -0.570, -0.046, 0.298), (1.050, -0.556, -0.016, 0.312),
    (1.100, -0.540, 0.008, 0.326), (1.150, -0.524, 0.026, 0.338), (1.200, -0.502, 0.040, 0.342), (1.250, -0.472, 0.050, 0.336), (1.300, -0.440, 0.052, 0.326), (1.350, -0.400, 0.042, 0.290), (1.395, -0.355, 0.024, 0.234), (1.430, -0.310, 0.004, 0.175),
])


def trunk(turn, y, off=0.0):
    back, front, wide = (np.interp(y, TRUNK[:, 0], TRUNK[:, k]) for k in (1, 2, 3))
    c, s = np.cos(turn), np.sin(turn)
    mid, half = (back + front) / 2, (front - back) / 2 + off
    return np.stack([mid + half * np.sign(c) * abs(c) ** 0.84, np.broadcast_to(y, np.shape(c)), MIDDLE + (wide + off) * np.sign(s) * abs(s) ** 0.84], -1)


def torso_weights(grid):
    chest = smooth(0.86, 1.04, grid[..., 1])
    return {"torso": chest, "hip": 1 - chest}


def neckline(turn):
    """A V ahead, high behind."""
    c = np.cos(turn)
    return 1.430 - 0.112 * np.exp(-((np.arctan2(np.sin(turn), c) / 0.40) ** 2)) + 0.004 * smooth(0.2, 1, -c)


def jersey(g, lod):
    n = (22, 8, 5)[lod]
    turn = np.arange(n) * 2 * np.pi / n + np.pi * (lod == 2)
    if lod:
        rows = [0.86, 1.14, 1.40] if lod == 1 else [0.86, 1.16, 1.38]
        grid = np.array([trunk(turn, y, 0.014) for y in rows])
        g.add("jersey", ends(grid, False, True), torso_weights(ends(grid, False, True)))
        low = np.array([trunk(turn, y, 0.0) for y in (0.88, 0.76)])
        g.add("seat", ends(low, False, True), {"hip": 1})
        return
    top = neckline(turn)
    rows = []
    low = 0.880 - 0.012 * np.cos(turn) + 0.006 * np.sin(5 * turn)
    for v in (0, 0.06, 0.20, 0.35, 0.50, 0.65, 0.80, 0.92, 1.0):
        y = low + (top - low) * v
        fold = 0.009 * np.sin(4 * turn + 11 * y + 0.7) + 0.006 * np.sin(7 * turn - 22 * y)
        rows.append(trunk(turn, y, 0.016 + 0.010 * smooth(0.3, 0.0, v) + fold * smooth(1.0, 0.8, v) - 0.004 * (v == 0)))
    inner = trunk(turn, low + 0.03, -0.004)
    lip = rows[-1] + (rows[-1] - rows[-1].mean(0)) * [-0.10, 0, -0.10] + [0, -0.006, 0]
    grid = np.array([inner, *rows, lip])
    g.add("jersey", grid, torso_weights(grid))
    # The bound edge of the neck.
    edge = rows[-1] + [0, 0.002, 0]
    away = edge - edge.mean(0)
    away[:, 1] = 0
    away /= np.linalg.norm(away, axis=1)[:, None]
    grid = np.array([edge + away * 0.016 - [0, 0.020, 0], edge + away * 0.013 + [0, 0.006, 0], edge - away * 0.012 - [0, 0.016, 0]])
    g.add("collar", grid, {"torso": 1}, away=None)
    seat(g)


def seat(g):
    n = 10
    a = np.arange(n) * 2 * np.pi / n
    grid = np.array([trunk(a, y) for y in (0.700, 0.750, 0.810, 0.93)])
    g.add("seat", ends(grid, True, False), {"hip": 1})


# ---------------------------------------------------------------- arms

# x, y, z, half depth, half thickness, place along the arm: 0 shoulder, 1 elbow, 2 wrist.
PAD = np.array([
    (-0.225, 1.290, 0.130, 0.140, 0.090, 0), (-0.204, 1.404, 0.168, 0.206, 0.150, 0), (-0.192, 1.424, 0.225, 0.240, 0.184, 0), (-0.182, 1.400, 0.310, 0.243, 0.198, 0.05), (-0.163, 1.348, 0.378, 0.230, 0.190, 0.15), (-0.142, 1.290, 0.420, 0.206, 0.172, 0.28),
    (-0.122, 1.246, 0.443, 0.184, 0.154, 0.38), (-0.106, 1.220, 0.458, 0.178, 0.148, 0.47), (-0.092, 1.196, 0.470, 0.166, 0.138, 0.55), (-0.092, 1.182, 0.454, 0.120, 0.106, 0.54),
])
ARM = np.array([
    (-0.112, 1.206, 0.430, 0.118, 0.104, 0.35), (-0.075, 1.150, 0.462, 0.126, 0.112, 0.62), (-0.030, 1.100, 0.488, 0.124, 0.112, 0.90), (0.010, 1.062, 0.500, 0.116, 0.106, 1.10), (0.066, 1.012, 0.494, 0.093, 0.087, 1.40),
])


def placed(rows, s):
    """Rows of an arm on his own side: the left one hangs further back."""
    rows = np.array(rows, float)
    if s < 0:
        near = lambda k: np.array([[0.0, -0.030, 0.012], [-0.242, -0.022, -0.022], [-0.363, 0.0, -0.011]])[:, k]
        for k in range(3):
            rows[:, k] += np.interp(rows[:, 5], [0, 1, 2], near(k)) * (1 if k < 2 else -1)
    return rows[:, :5] * [1, 1, s, 1, 1]


def limb(p, s, pull=None):
    """Weights of an arm: chest, upper arm, forearm."""
    e, up, on = ELBOW[s], SHOULDER[s], WRIST[s]
    pull = np.broadcast_to(np.asarray(pull, float)[:, None], p.shape[:2])
    a, b = (on - e) / np.linalg.norm(on - e), (e - up) / np.linalg.norm(e - up)
    bend = (a + b) / np.linalg.norm(a + b)
    low = smooth(-0.090, 0.090, (p - e) @ bend)
    return {"torso": 1 - pull, "arm" + SIDE[s]: pull * (1 - low), "foreArm" + SIDE[s]: pull * low}


def arm(g, s, lod):
    pad, skin = placed(PAD, s), placed(ARM, s)
    ahead = (WRIST[s] - ELBOW[s]) / np.linalg.norm(WRIST[s] - ELBOW[s])
    # The forearm runs into the glove wherever that hand hangs.
    skin[4, :3] = base(s) - ahead * 0.050
    skin[3, :3] = (skin[2, :3] + skin[4, :3]) / 2
    across = (1.0, 0.25, 0)
    if lod:
        n = (6, 5)[lod - 1]
        grid = tube(pad[[0, 3, 8]] if lod == 1 else pad[[0, 3, 8]] + [0, 0, 0, 0.03, 0.03], n, across, np.pi / n)
        w = limb(grid, s, [0, 0.65, 1])
        grid = np.array([*grid, np.repeat(grid[-1].mean(0)[None], n, 0)]) if lod == 1 else grid
        g.add("pad", grid, limb(grid, s, [0, 0.65, 1, 1][: len(grid)]))
        n = (5, 3)[lod - 1]
        reach = skin[[1, 4]]
        reach[1, :3] += ahead * 0.075
        grid = tube(reach, n, across, np.pi / n)
        g.add("arm", grid, limb(grid, s, [1, 1]))
        return
    n = 16
    t = np.arange(n) * 2 * np.pi / n
    grid = tube(pad, n, across, power=2.15)
    for i in range(1, 9):
        k = 0.018 * np.sin(2 * t + 1.7 * i + s) * smooth(1, 4, i) + 0.016 * np.sin(3 * t - 2 * i) * smooth(2, 5, i) + 0.050 * np.array([0, 0, 0, 0, 0, 0, -1, 1, 0.4, 0])[i]
        grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
    # The hem hangs in short rags.
    way = (pad[8, :3] - pad[6, :3]) / np.linalg.norm(pad[8, :3] - pad[6, :3])
    grid[8] += np.multiply.outer(0.010 * np.sin(3 * t + s) + 0.010 * np.where(np.arange(n) % 2, 1, -1), way)
    # The top of the pad stays on the shoulder however high the arm goes.
    weights = limb(grid, s, [0, 0, 0.06, 0.22, 0.52, 0.82, 0.96, 1, 1, 1])
    # A loose sleeve only half follows the elbow.
    fore = weights["foreArm" + SIDE[s]] * 0.35
    weights["arm" + SIDE[s]] = weights["arm" + SIDE[s]] + weights["foreArm" + SIDE[s]] - fore
    weights["foreArm" + SIDE[s]] = fore
    g.add("pad", grid, weights)
    n = 10
    t = np.arange(n) * 2 * np.pi / n
    grid = tube(skin, n, across)
    for i in range(1, 4):
        grid[i] += (grid[i] - grid[i].mean(0)) * (0.035 * np.sin(2 * t + 1.3 * i) + 0.02 * np.sin(3 * t + 2.1 * i))[:, None]
    g.add("arm", grid, limb(grid, s, np.ones(len(skin))))
    # A sweat band, then the cuff of the glove.
    at = lambda k, r: (*(base(s) + ahead * k), r, r * 0.93)
    grid = tube([at(-0.062, 0.080), at(-0.056, 0.095), at(-0.034, 0.096), at(-0.028, 0.080)], 8, ahead_across(s))
    g.add("band", grid, {"foreArm" + SIDE[s]: 1})


def ahead_across(s):
    return frame(s)[2]


def base(s):
    """Where the hand begins; its joint lies in the palm."""
    return ELBOW[s] + (WRIST[s] - ELBOW[s]) * 0.42 + np.array([0, 0.040 if s > 0 else 0.044, (-0.034 if s > 0 else -0.018)])


def frame(s):
    """Ahead along the forearm, palm side, thumb side."""
    ahead = (WRIST[s] - ELBOW[s]) / np.linalg.norm(WRIST[s] - ELBOW[s])
    ahead = ahead + (np.array([0.35, 0.05, 0.12]) if s < 0 else np.array([-0.30, -0.75, -0.50]))
    ahead /= np.linalg.norm(ahead)
    palm = -(np.array([0, 1.0, 0]) - ahead * ahead[1])
    palm /= np.linalg.norm(palm)
    thumb = np.cross(palm, ahead)
    return ahead, palm, thumb * (-np.sign(thumb[2]) * s)


BIG = 1.90


def hand(g, s, lod):
    """A padded glove: broad palm, four fat crooked fingers and a thumb, held out palm down."""
    side = SIDE[s]
    ahead, palm, thumb = frame(s)
    at = lambda along, beside, out: base(s) + BIG * (ahead * along + thumb * beside + palm * out)
    joint = {"hand" + side: 1}
    if lod:
        near, far = [(*at(-0.02, 0, 0), 0.098, 0.088), (*at(0.044, 0.002, 0), 0.098, 0.064), (*at(0.098, 0, 0.030), 0.076, 0.044)], [(*at(-0.03, 0, 0), 0.096, 0.080), (*at(0.088, 0, 0.022), 0.090, 0.056)]
        g.add("hand", ends(tube(np.array(near if lod == 1 else far), 5 if lod == 1 else 4, thumb, np.pi / 4), False), joint)
        if lod == 1:
            cone = tube([(*at(0.0, 0.026, 0.004), 0.040, 0.040), (*at(0.058, 0.074, 0.036), 0.036, 0.036)], 3, palm)
            g.add("finger", np.array([cone[0], np.repeat([cone[1].mean(0)], 3, 0)]), joint)
        return
    fore = (WRIST[s] - ELBOW[s]) / np.linalg.norm(WRIST[s] - ELBOW[s])
    rows = np.array([(*(base(s) - fore * 0.034), 0.0480 * BIG, 0.0440 * BIG), (*at(-0.002, 0, 0), 0.0475 * BIG, 0.0415 * BIG), (*at(0.014, 0.001, -0.001), 0.0465 * BIG, 0.0330 * BIG), (*at(0.034, 0.001, -0.002), 0.0500 * BIG, 0.0290 * BIG), (*at(0.054, 0, 0.000), 0.0470 * BIG, 0.0230 * BIG)])
    g.add("hand", ends(tube(rows, 12, thumb, power=2.4), False), {"foreArm" + side: np.array([0.85, 0.5, 0.15, 0, 0, 0]), "hand" + side: np.array([0.15, 0.5, 0.85, 1, 1, 1])})
    for beside, long, spread, curl, r in ((0.0370, 0.094, 0.46, (-16, 14, 46), 0.0170), (0.0124, 0.106, 0.15, (-10, 18, 52), 0.0178), (-0.0124, 0.100, -0.16, (-5, 22, 58), 0.0170), (-0.0365, 0.084, -0.50, (-12, 16, 50), 0.0156)):
        p, path = np.array([0.036, beside, -0.004]), []
        path.append(p)
        for share, a in zip((0.40, 0.33, 0.22), np.radians(curl)):
            p = p + long * share * np.array([np.cos(a), spread * abs(np.cos(a)), np.sin(a)])
            path.append(p)
        path = np.array(path)
        # A bulge at every joint, a waist between.
        way = np.array([path[0], path[1], path[1] * 0.5 + path[2] * 0.5, path[2], path[3]])
        rows = np.array([(*at(*q), r * k * BIG, r * k * 0.95 * BIG) for q, k in zip(way, (1.02, 1.10, 1.02, 1.06, 0.88))])
        grid = tube(rows, 7, thumb)
        end = grid[-1].mean(0)
        on = end - grid[-2].mean(0)
        g.add("finger", np.array([*grid, np.repeat([end + on / np.linalg.norm(on) * r * BIG * 0.6], 7, 0)]), joint)
    path = np.array([at(-0.004, 0.022, 0.004), at(0.018, 0.056, 0.010), at(0.046, 0.080, 0.022), at(0.072, 0.086, 0.036)])
    grid = tube(np.column_stack([path, np.array([0.0215, 0.0215, 0.0200, 0.0155]) * BIG, np.array([0.0205, 0.0205, 0.0185, 0.0145]) * BIG]), 7, palm)
    end = grid[-1].mean(0)
    on = end - grid[-2].mean(0)
    g.add("finger", np.array([*grid, np.repeat([end + on / np.linalg.norm(on) * 0.018], 7, 0)]), joint)


# ---------------------------------------------------------------- legs

LEG = {  # y, x, half depth, z, half width
    1: np.array([(0.870, -0.250, 0.190, 0.165, 0.110), (0.800, -0.244, 0.206, 0.205, 0.148), (0.740, -0.228, 0.204, 0.228, 0.155), (0.680, -0.214, 0.196, 0.242, 0.152), (0.620, -0.206, 0.182, 0.248, 0.142), (0.575, -0.200, 0.172, 0.253, 0.140), (0.525, -0.194, 0.178, 0.258, 0.148),
                 (0.470, -0.194, 0.176, 0.262, 0.150), (0.425, -0.204, 0.156, 0.270, 0.142), (0.390, -0.214, 0.132, 0.284, 0.126), (0.365, -0.212, 0.118, 0.300, 0.114), (0.345, -0.206, 0.098, 0.312, 0.098)]),
    -1: np.array([(0.870, -0.322, 0.185, -0.110, 0.108), (0.800, -0.316, 0.200, -0.146, 0.146), (0.740, -0.314, 0.198, -0.172, 0.152), (0.680, -0.318, 0.186, -0.184, 0.146), (0.620, -0.328, 0.180, -0.178, 0.140), (0.575, -0.342, 0.174, -0.170, 0.142), (0.525, -0.354, 0.178, -0.168, 0.148),
                  (0.470, -0.366, 0.174, -0.172, 0.146), (0.425, -0.382, 0.152, -0.182, 0.136), (0.390, -0.390, 0.130, -0.198, 0.120), (0.365, -0.388, 0.116, -0.212, 0.110), (0.345, -0.382, 0.096, -0.222, 0.094)]),
}
SOCK = {  # y, x, z
    1: np.array([(0.430, -0.208, 0.280), (0.310, -0.196, 0.342), (0.205, -0.168, 0.394)]),
    -1: np.array([(0.430, -0.382, -0.186), (0.310, -0.390, -0.250), (0.205, -0.396, -0.300)]),
}
FOOT = {1: (np.array([-0.120, 0, 0.424]), 0.10), -1: (np.array([-0.362, 0, -0.318]), -0.14)}


def shaft(y):
    """How much of a boot's height follows the foot; the rest leans with the shin."""
    return smooth(0.290, 0.170, y)


def below_knee(p, s):
    """How far a point follows the shin. What is behind the joint gives way later, or it would swing through the
    thigh when he folds up."""
    x, y = KNEE[s][0] + 0.060 - p[..., 0], p[..., 1] - 0.470
    back = smooth(96, 58, np.degrees(np.arctan2(np.maximum(x, 0), -y)))
    front = smooth(0.535, 0.415, p[..., 1])
    return front + (back - front) * smooth(0.0, 0.12, x)


def leg_weights(p, s):
    y, side = p[..., 1], SIDE[s]
    hip = 0.85 * smooth(0.70, 0.88, y)
    low = below_knee(p, s)
    foot = shaft(y)
    return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: (1 - hip) * low * (1 - foot), "foot" + side: (1 - hip) * low * foot}


def leg(g, s, lod):
    rows = LEG[s][:, [1, 0, 3, 2, 4]] - [0, 0, 0.008 * s, 0.004, 0.009]
    n = (14, 6, 4)[lod]
    if lod:
        keep = [0, 4, 7, 11] if lod == 1 else [0, 6, 11]
        grid = tube(rows[keep], n, (1, 0, 0), np.pi / n)
        g.add("leg", grid, leg_weights(grid, s))
        sock = SOCK[s][[0, 2]]
        grid = tube(np.column_stack([sock[:, 1], sock[:, 0], sock[:, 2], np.full((2, 2), 0.100 if lod == 1 else 0.082)]), 5 - lod, (1, 0, 0), np.pi / 4)
        g.add("sock", grid, leg_weights(grid, s))
        boot(g, s, lod)
        return
    grid = tube(rows, n, (1, 0, 0), power=2.15)
    t = np.arange(n) * 2 * np.pi / n
    for i in range(1, len(grid)):
        k = 0.020 * np.sin(2 * t + 1.7 * i + 2 * s) + 0.018 * np.sin(3 * t - 2.1 * i) - 0.035 * (i in (5, 10)) + 0.03 * (i == 9)
        # The knee pad pushes the cloth out ahead.
        k = k + 0.08 * smooth(0.3, 1, np.cos(t)) * np.interp(rows[i, 1], [0.42, 0.46, 0.54, 0.60], [0, 1, 1, 0])
        grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
        grid[i, :, 1] += 0.008 * np.sin(2 * t + 2.4 * i + s) * smooth(2, 5, i)
    inner = grid[-1] + (grid[-1] - grid[-1].mean(0)) * -0.18 + [0, 0.02, 0]
    grid = np.array([grid[0] * 0 + grid[0].mean(0), *grid, inner])
    g.add("leg", grid, leg_weights(grid, s))
    sock = SOCK[s]
    r = np.array([0.104, 0.114, 0.124])
    grid = tube(np.column_stack([sock[:, 1], sock[:, 0], sock[:, 2], r * 1.06, r]), 8, (1, 0, 0))
    g.add("sock", ends(grid, True, False), leg_weights(ends(grid, True, False), s))
    boot(g, s, lod)


def boot(g, s, lod):
    side = SIDE[s]
    centre, splay = FOOT[s]
    ahead, across = np.array([np.cos(splay), 0, np.sin(splay)]), np.array([-np.sin(splay), 0, np.cos(splay)])

    def ring(n, y, back, toe, half, lift=0.0, start=0.0):
        c, z = oval(n, 2.5, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        width = half * (0.84 + 0.22 * smooth(-0.03, 0.20, along))
        q = centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width, across)
        q[:, 1] = y + lift * smooth(-0.1, 1, c)
        return q

    spread = lambda q: {"foot" + side: shaft(q[..., 1]), "shin" + side: 1 - shaft(q[..., 1])}
    if lod:
        n = 6 if lod == 1 else 4
        k = np.pi / n
        far = 0.36 if lod == 1 else 0.40
        rows = [ring(n, 0, -0.200, far, 0.144, start=k), ring(n, 0.125, -0.200, far - 0.005, 0.136, start=k), ring(n, 0.215, -0.185, 0.130, 0.120, start=k), ring(n, 0.300, -0.175, 0.150, 0.124, start=k)]
        grid = ends(np.array(rows if lod == 1 else [rows[0], rows[1], rows[3]]), lod == 1, True)
        g.add("boot", grid, spread(grid))
        return
    joint = {"foot" + side: 1}
    n = 18
    sole = [ring(n, 0.0, -0.196, 0.332, 0.126), ring(n, 0.034, -0.206, 0.346, 0.137), ring(n, 0.062, -0.196, 0.334, 0.130)]
    sole[0][:, 1] = 0.022
    g.add("sole", ends(np.array(sole), True, False), joint)
    # Square studs under the rim.
    for along, beside in ((0.285, 0.055), (0.285, -0.055), (0.175, 0.118), (0.175, -0.118), (0.055, 0.112), (0.055, -0.112), (-0.160, 0.0)):
        at = centre + ahead * along + across * beside
        u, v = np.array([1, 1, -1, -1]) * 0.026, np.array([1, -1, -1, 1]) * 0.022
        block = lambda k, y: at + np.multiply.outer(u * k, ahead) + np.multiply.outer(v * k, across) + np.array([0, y, 0])
        g.add("sole", ends(np.array([block(1.15, 0.030), block(0.9, 0.0)]), False), joint)
    n = 16
    upper = [
        ring(n, 0.054, -0.190, 0.326, 0.123), ring(n, 0.104, -0.196, 0.336, 0.131, 0.004), ring(n, 0.146, -0.194, 0.320, 0.127, 0.014), ring(n, 0.176, -0.188, 0.262, 0.116, 0.026),
        ring(n, 0.200, -0.180, 0.180, 0.107, 0.040), ring(n, 0.224, -0.160, 0.105, 0.100, 0.050), ring(n, 0.242, -0.154, 0.074, 0.103, 0.054), ring(n, 0.250, -0.136, 0.058, 0.086, 0.050), ring(n, 0.205, -0.120, 0.048, 0.076, 0.040),
    ]
    upper = np.array(upper)
    upper[4:7] += (upper[4:7] - upper[4:7].mean(1)[:, None]) * (0.05 * np.cos(np.arange(n) * 2 * np.pi / n * 3) * np.array([1, -1, 1])[:, None])[:, :, None]
    g.add("boot", upper, spread(upper))
    front = lambda y, z, off=0.0: centre + ahead * (np.interp(y, [0.176, 0.215, 0.250, 0.285, 0.33], [0.290, 0.205, 0.150, 0.125, 0.140]) + off) + across * z + np.array([0, y, 0])
    # The padded tongue stands up before the shin.
    u, v = oval(6, 2.6)
    rings = []
    for y, w, d, off in ((0.215, 0.052, 0.024, -0.014), (0.268, 0.072, 0.044, -0.046), (0.312, 0.060, 0.036, -0.086)):
        rings.append(front(y, 0, off) + np.multiply.outer(u * w, across) + np.multiply.outer(v * d, ahead + [0, 0.4, 0]))
    g.add("tongue", ends(np.array(rings)), spread(ends(np.array(rings))))
    for i, y in enumerate((0.200, 0.236)):
        for k in (-1, 1):
            w = 0.056 - 0.006 * i
            a, b, c = front(y, -w * k, 0.000), front(y + 0.016, 0, 0.034), front(y + 0.030, w * k, 0.000)
            g.add("lace", ends(bar(np.array([(*a, 0.0085, 0), (*b, 0.0095, 0), (*c, 0.0085, 0)]), 3)), joint)


# ---------------------------------------------------------------- inside


def neck(g, lod):
    n = (8, 4, 3)[lod]
    c, s = oval(n)
    # It spreads into his chest, which closes the open collar.
    rows = [(1.285, -0.185, 0.262, 0.290), (1.352, -0.130, 0.172, 0.180), (1.405, -0.095, 0.124, 0.116), (1.46, -0.090, 0.118, 0.110)]
    up = np.array([0, 0.10, 0.8, 1])
    if lod:
        rows, up = [rows[0], rows[-1]], up[[0, -1]]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y), -0.015 + s * b]) for y, x, a, b in rows]), {"torso": 1 - up, "head": up})


# Raw ends of what is cut: middle, direction, radius, points round it.
def cuts():
    out = {"head": ((-0.120, 1.392, -0.008), (0.16, 1, 0), 0.128)}
    for s in (-1, 1):
        k, up, el = SIDE[s], SHOULDER[s], ELBOW[s]
        ahead, _, _ = frame(s)
        out["arm" + k] = (up + [0.015, 0.070, 0.140 if s > 0 else -0.150], (0.25, -0.35, s), 0.138)
        out["foreArm" + k] = (placed(ARM, s)[1, :3] * 0.15 + placed(ARM, s)[2, :3] * 0.85, el - up, 0.110)
        out["hand" + k] = (base(s) - ahead * 0.012, ahead, 0.080)
        x, z = LEG[s][3, 1], LEG[s][3, 3]
        out["leg" + k] = ((x, 0.725, z - (0.004 if s > 0 else -0.018)), (0.10, -1.0, 0.08 * s), 0.112)
        x, z = LEG[s][8, 1], LEG[s][8, 3]
        out["shin" + k] = ((x + 0.010, 0.508, z), (0.10, -1.0, 0.05 * s), 0.092)
    return out


def stubs(g, lod):
    """Bloody ends inside the clothes, shown when what follows them is gone."""
    joints = {"head": {"torso": 1}}
    for s in (-1, 1):
        k = SIDE[s]
        joints.update({"arm" + k: {"torso": 0.80, "arm" + k: 0.20}, "foreArm" + k: {"arm" + k: 1}, "hand" + k: {"foreArm" + k: 1}, "leg" + k: {"hip": 0.6, "leg" + k: 0.4}, "shin" + k: {"leg" + k: 1}})
    for name, (at, way, r) in cuts().items():
        way = np.array(way, float) / np.linalg.norm(way)
        if lod:
            if not name.startswith("arm") and not (lod == 1 and (name == "head" or name.startswith("leg"))):
                continue
            ring = tube([(*at, r * 0.9, r * 0.9), (*(np.array(at) + way), r, r)], (4, 3)[lod - 1], np.cross(way, [0.3, 0.2, 1.0]))[0]
            g.add("stub", np.array([ring, np.repeat([at + way * 0.012], len(ring), 0)]), joints[name], away=at - way)
            continue
        stub(g, at, way, r, joints[name], 8)
        if name.startswith(("arm", "foreArm")):
            # Torn, not sawn: a ragged edge and meat that bulges out.
            grid = g.pieces[-1]["grid"]
            k = 0.16 * np.sin(np.arange(8) * 2.3 + 1) + 0.07 * np.sin(np.arange(8) * 3.9)
            grid[1] += (grid[1] - grid[1].mean(0)) * np.append(k, k[0])[:, None]
            grid[-1] += way * 0.026


def swell(sculpted):
    """The brute's bulk, laid on after the picture has been read off the plainer body: bigger shell, shoulders and thighs.
    Every vertex keeps its place in the atlas and its weights."""
    points, _, _, _, names, grid, number = sculpted
    p = points.copy()
    side = np.sign((np.bincount(number, p[:, 2]) / np.bincount(number))[number] - MIDDLE)
    head = np.isin(names, ("head", "dome", "cage", "clip", "lock", "scalp"))
    p[head] = HEAD + (points[head] - HEAD) * CROWN
    m = names == "pad"
    top = np.column_stack([np.full(len(p), -0.215), np.full(len(p), 1.275), MIDDLE + 0.10 * side])
    p[m] += ((points - top) * [0.10, 0.09, 0.15] * smooth(1.0, 0.86, grid[:, 1:2]))[m]
    m = np.isin(names, ("jersey", "collar"))
    chest = smooth(0.98, 1.20, points[:, 1])[:, None]
    p[m] += ((points - [-0.24, 1.2, MIDDLE]) * [0.05, 0, 0.07] * chest)[m]
    m = names == "leg"
    for s in (-1, 1):
        rows = LEG[s][::-1]
        middle = np.column_stack([np.interp(points[:, 1], rows[:, 0], rows[:, k]) for k in (1, 3)])
        u = m & (side == s)
        out = points[u][:, [0, 2]] - middle[u]
        grown = out * [0.05, 0.13]
        # Most of it goes inwards, where the picture's thighs almost touch.
        grown[:, 1] *= np.where(out[:, 1] * s < 0, 1.6, 0.8)
        p[np.ix_(u, [0, 2])] += grown * smooth(0.36, 0.44, points[u, 1])[:, None]
    return (p, *sculpted[1:])


def sculpt(lod):
    lofts.DENSITY = dict(DENSITY)
    if lod:
        lofts.DENSITY.update(head=3.0 if lod == 1 else 3.6, dome=1.6, boot=1.4)
    g = Body()
    head(g, lod)
    hair(g, lod)
    helmet(g, lod)
    if lod < 2:
        neck(g, lod)
    jersey(g, lod)
    for s in (-1, 1):
        arm(g, s, lod)
        hand(g, s, lod)
        leg(g, s, lod)
    stubs(g, lod)
    return lofts.assemble(g)
