"""Body of the infected suburban mother, lofted piece by piece on her rig's rest joints.

Bind space: X ahead, Y up, Z to her right. She rests stooped, knees bent and claws up: her elbows are part of the
shape, and the rig's forearm joints sit at the wrists and carry the hands. Hair and fingers are traced in the target
picture: `seen` takes a picture point and a depth back to bind space. The head is modelled upright round the neck
joint and tipped by TILT, the angle the face shader undoes. paint.py calls sculpt(lod). Loft helpers: the nurse's.
"""

from pathlib import Path
import importlib.util

import numpy as np

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("nurse_sculpt", HERE.parent / "skin.inf.nurse/sculpt.py")
lofts = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(lofts)
smooth, oval, spline, tube, ends, stub = lofts.smooth, lofts.oval, lofts.spline, lofts.tube, lofts.ends, lofts.stub

# Texels per metre against the shirt.
DENSITY = {"head": 2.4, "ear": 1.5, "neck": 0.9, "shell": 1.0, "liner": 0.3, "lock": 0.85, "shirt": 1.25, "lining": 0.4, "collar": 1.3, "sleeve": 1.1, "arm": 1.1, "hand": 1.4, "finger": 1.35,
           "seat": 0.8, "leg": 1.15, "cuff": 1.0, "ankle": 0.6, "shoe": 1.35, "sole": 0.9, "tongue": 1.0, "lace": 0.6, "fray": 1.2, "bag": 0.9, "strap": 0.6, "stub": 0.4}

HEAD, TILT = np.array([0.163, 1.136, 0.0]), 0.10
SIDE = {1: "R", -1: "L"}
KNEE = {1: np.array([0.259, 0.453, 0.27]), -1: np.array([0.135, 0.435, -0.27])}
ANKLE = {1: np.array([0.159, 0.171, 0.353]), -1: np.array([-0.094, 0.171, -0.353])}

_view = np.load(HERE / "paint/view.npz")
SCREEN, CAMERA = _view["screen"], _view["eye"]
MOVES = dict(zip(_view["names"].tolist(), _view["moves"]))
# The picture's legs stand elsewhere than the game's: fitted turns that only the paint uses.
PICTURE = {**MOVES, **(dict(zip(_view["leg_names"].tolist(), _view["leg_moves"])) if "leg_names" in _view else {})}


def seen(u, v, part, x):
    """The picture's point (u, v) at depth x, in bind space of a joint."""
    lens = np.linalg.inv(SCREEN[:, :3])
    turn = np.linalg.inv(MOVES[part][:, :3])
    o = turn @ (CAMERA - MOVES[part][:, 3])
    d = turn @ lens @ np.array([u, v, 1.0])
    return o + d * (x - o[0]) / d[0]


def tipped(p):
    """Upright head space to bind space."""
    p = np.asarray(p, float)
    c, s = np.cos(TILT), np.sin(TILT)
    return HEAD + np.stack([c * p[..., 0] - s * p[..., 1], s * p[..., 0] + c * p[..., 1], p[..., 2]], -1)


def upright(p):
    d = np.asarray(p, float) - HEAD
    c, s = np.cos(TILT), np.sin(TILT)
    return np.stack([c * d[..., 0] + s * d[..., 1], c * d[..., 1] - s * d[..., 0], d[..., 2]], -1)


def rope(path, size, n, first=False, last=True, flat=1.0, start=None):
    """A round strand along a path that never twists, closed at its tip."""
    p, r = np.asarray(path, float), np.asarray(size, float)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    side = np.cross(t[0], [0.31, 0.52, 0.80]) if start is None else np.asarray(start, float)
    out, a = [], np.arange(n) * 2 * np.pi / n
    for i in range(len(p)):
        side = side - t[i] * (side @ t[i])
        side /= np.linalg.norm(side)
        out.append(p[i] + r[i] * (np.outer(np.cos(a) * flat, side) + np.outer(np.sin(a), np.cross(t[i], side))))
    return ends(np.array(out), first, last)


# ---------------------------------------------------------------- head

SKULL = np.array([  # height, back, front, half width
    (0.040, 0.00, 0.120, 0.036), (0.050, -0.03, 0.152, 0.058), (0.064, -0.05, 0.170, 0.074), (0.082, -0.07, 0.174, 0.087), (0.102, -0.09, 0.170, 0.098), (0.124, -0.10, 0.167, 0.107),
    (0.146, -0.11, 0.166, 0.114), (0.168, -0.115, 0.167, 0.120), (0.190, -0.12, 0.170, 0.125), (0.210, -0.12, 0.172, 0.129), (0.230, -0.12, 0.170, 0.131), (0.250, -0.12, 0.165, 0.132),
    (0.268, -0.12, 0.161, 0.132), (0.288, -0.12, 0.160, 0.131), (0.312, -0.12, 0.166, 0.129), (0.355, -0.12, 0.164, 0.122), (0.420, -0.11, 0.120, 0.090),
])
MOUTH = (0.150, 0.059, 0.057)
EYE = (0.286, 0.064)


def mouth(u, v):
    """1 on the edge of the lips: a wide square scream."""
    u, v = np.asarray(u, float), np.asarray(v, float)
    return (abs(u) ** 2.5 + abs(v) ** 2.5) ** 0.4


def head(g, lod):
    rows = SKULL
    turn = np.radians([0, 7, 14, 22, 31, 43, 62, 105])
    if lod:
        rows = rows[[0, 3, 10, 15]] if lod == 1 else rows[[1, 15]]
        turn = np.radians([0, 36, 80] if lod == 1 else [38, 105])
    turn = np.r_[turn, 2 * np.pi - turn[::-1]] if lod == 2 else np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        mid = back + (front - back) * 0.44
        x = mid + np.where(c > 0, abs(c) ** 0.80 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.88
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            # A small turned-up nose, furrowed brow, sunk sockets, round cheeks, a small chin.
            x = x + 0.031 * bump(0, 0.236, 0.018, 0.015) + 0.012 * bump(0, 0.262, 0.012, 0.022) + 0.011 * bump(0.019, 0.230, 0.012, 0.010)
            x += 0.012 * bump(0.045, 0.322, 0.040, 0.014) + 0.010 * bump(0.082, 0.225, 0.026, 0.026)
            x -= 0.014 * bump(EYE[1], EYE[0], 0.030, 0.016)
            x += 0.010 * bump(0, 0.062, 0.030, 0.014)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            x += face * (0.012 * np.exp(-(((ring - 1.12) / 0.17) ** 2)) - 0.036 * smooth(1.0, 0.62, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z]))
    g.add("head", tipped(ends(np.array(grid), True, True)), {"head": 1})
    if lod:
        return
    for side in (-1, 1):
        a = np.arange(6) * 2 * np.pi / 6
        ring = lambda k, out, lean=0.0: tipped(np.column_stack([-0.018 - np.cos(a) * 0.026 * k - 0.6 * out, 0.205 + np.sin(a) * 0.042 * k + lean, np.full(6, side * (0.124 + out))]))
        g.add("ear", ends(np.array([ring(0.6, -0.012), ring(1.0, 0.022), ring(0.40, 0.008)]), False), {"head": 1}, away=tipped([0.0, 0.205, 0]))


# ---------------------------------------------------------------- hair

MANE = np.array([  # height, half width, depth back, depth ahead, all from (0.045, 0)
    (1.000, 0.120, 0.150, 0.06), (1.040, 0.180, 0.205, 0.10), (1.110, 0.222, 0.240, 0.13), (1.200, 0.238, 0.258, 0.15), (1.300, 0.236, 0.262, 0.17), (1.400, 0.220, 0.254, 0.22),
    (1.480, 0.196, 0.236, 0.262), (1.545, 0.166, 0.206, 0.268), (1.600, 0.132, 0.162, 0.240), (1.640, 0.092, 0.110, 0.180), (1.662, 0.040, 0.050, 0.080),
])
MID = 0.045


def low(turn):
    """The hair's edge: over the brow, up past the temples, down behind the ears to the shoulder blades."""
    a = np.degrees(abs((np.asarray(turn) + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 24, 42, 58, 72, 84, 100, 130, 180], [1.560, 1.545, 1.500, 1.420, 1.350, 1.200, 1.075, 1.030, 1.020])


def mane(turn, y, off=0.0):
    wide, back, ahead = (np.interp(y, MANE[:, 0], MANE[:, k]) + off for k in (1, 2, 3))
    c, s = np.cos(turn), np.sin(turn)
    return np.stack([MID + c * np.where(c > 0, ahead, back), np.broadcast_to(y, np.shape(c)) + 0.0, wide * s], -1)


# Traced in the picture: points (u, v, depth), root width and tip width in metres.
TRACED = [
    # The great sweep from the parting over her right side, its end curled up.
    ([(655, 205, 0.300), (600, 190, 0.325), (525, 212, 0.315), (445, 252, 0.255), (365, 288, 0.180), (300, 312, 0.120), (255, 303, 0.095), (241, 282, 0.090), (256, 268, 0.090)], 0.034, 0.005),
    ([(660, 195, 0.290), (615, 165, 0.290), (545, 178, 0.280), (470, 222, 0.225), (395, 262, 0.150), (330, 292, 0.085)], 0.036, 0.018),
    # The fringe before her right eye.
    ([(658, 212, 0.315), (622, 232, 0.352), (585, 275, 0.352), (530, 302, 0.335), (460, 318, 0.280), (390, 338, 0.200), (320, 362, 0.130), (255, 372, 0.090), (218, 352, 0.080), (212, 338, 0.080)], 0.028, 0.004),
    ([(655, 215, 0.325), (640, 240, 0.350), (612, 285, 0.352), (575, 312, 0.350)], 0.021, 0.005),
    # The loose loop above.
    ([(545, 170, 0.180), (480, 188, 0.150), (420, 198, 0.110), (370, 182, 0.070), (328, 197, 0.045), (304, 230, 0.035), (312, 262, 0.035)], 0.026, 0.005),
    # Over the crown.
    ([(655, 215, 0.285), (672, 178, 0.250), (645, 138, 0.180), (590, 122, 0.110), (520, 142, 0.055), (450, 188, 0.005), (395, 240, -0.030)], 0.038, 0.020),
    # Full waves down her right side and the curls they end in.
    ([(410, 300, 0.130), (350, 350, 0.080), (290, 382, 0.040), (225, 388, 0.005), (168, 402, -0.030), (138, 440, -0.050), (146, 470, -0.050)], 0.036, 0.006),
    ([(420, 340, 0.110), (350, 390, 0.060), (280, 402, 0.010), (215, 410, -0.030), (182, 442, -0.050), (200, 476, -0.050), (226, 478, -0.045)], 0.034, 0.006),
    ([(390, 380, 0.080), (330, 440, 0.020), (270, 478, -0.030), (215, 500, -0.060), (172, 488, -0.075), (156, 458, -0.075)], 0.034, 0.006),
    ([(380, 420, 0.060), (330, 480, 0.000), (270, 515, -0.050), (212, 528, -0.080), (170, 518, -0.090)], 0.032, 0.006),
    # Her left side: out over the temple and down in front of the shoulder.
    ([(660, 218, 0.285), (700, 238, 0.240), (722, 290, 0.175), (722, 340, 0.130), (748, 382, 0.095), (770, 420, 0.075), (752, 452, 0.070), (728, 440, 0.070)], 0.030, 0.005),
    ([(668, 228, 0.290), (694, 280, 0.240), (690, 345, 0.180), (700, 400, 0.135), (735, 428, 0.110), (752, 408, 0.105)], 0.028, 0.005),
    # Close behind her cheek.
    ([(690, 300, 0.190), (688, 380, 0.130), (690, 450, 0.085), (672, 520, 0.060), (642, 566, 0.060), (650, 598, 0.060)], 0.032, 0.006),
    ([(722, 340, 0.090), (738, 430, 0.030), (742, 520, -0.020), (728, 580, -0.040), (700, 602, -0.035)], 0.032, 0.006),
]


def waves(turn, y):
    """The mass falls in nine broad waves that wander sideways on their way down."""
    return 9 * turn + 1.7 * np.sin(8.5 * y + 2 * turn) + 0.5 * np.sin(3 * turn + 1)


def hair(g, lod):
    n = (36, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n
    under, top = low(turn), 1.662
    behind = smooth(0.45, -0.25, np.cos(turn))
    if lod:
        # The hem hangs in points, the crown stays round.
        hem = under + np.where(np.arange(n) % 2, 0.035, -0.035) * behind
        rows = [mane(turn, hem + (top - hem) * t, 0.022 + (0.020 * behind if t == 0 else 0)) for t in ((0, 0.34, 0.80) if lod == 1 else (0, 0.66))]
        liner = np.repeat([[0.06, 1.18, 0.0]], n, 0)
        g.add("shell", ends(np.array([liner, *rows]), False), {"head": 1}, away=[0.04, 1.38, 0])
        for k in (0, 6) if lod == 1 else ():
            path, w, _ = TRACED[k]
            p = np.array([seen(*q[:2], "head", q[2]) for q in path])[[0, len(path) // 2, -1]]
            g.add("lock", rope(p, [w * 0.7, w * 1.3, w * 0.4], 3), {"head": 1})
        return
    # The hem curls up and out behind, and lies close round the face.
    rows = []
    for t, out, drop in ((0, 0.052, 0.018), (0.015, 0.040, -0.022), (0.09, 0.012, -0.012), (0.20, 0, 0), (0.33, 0, 0), (0.47, 0, 0), (0.62, 0, 0), (0.78, 0, 0), (0.93, 0, 0)):
        y = under + (top - under) * t
        wave = np.cos(waves(turn, y))
        deep = np.interp(t, [0, 0.3, 0.75, 1], [0.026, 0.024, 0.014, 0.004]) * (0.45 + 0.55 * behind)
        rows.append(mane(turn, y + behind * (drop + 0.024 * wave * (t < 0.1)), wave * deep + out * behind + 0.010 * np.sin(13 * y + 3 * turn)))
    rows = np.array(rows)
    # The dark inside, drawn in to the skull.
    inner = rows[0] * [0.72, 1, 0.72] + [0.012, 0.03, 0]
    front = np.cos(turn) > 0.55
    inner[front] = (rows[0] * [0.93, 1, 0.9] + [0.0, 0.02, 0])[front]
    g.add("liner", np.array([np.repeat([[0.05, 1.36, 0.0]], n, 0), inner, rows[0]])[:, ::2], {"head": 1}, away=[0.05, 1.5, 0])
    g.add("shell", ends(rows, False), {"head": 1}, away=[0.04, 1.38, 0])
    centre = np.array([0.05, 1.32, 0])
    for i, (path, w, tip) in enumerate(TRACED):
        p = np.array([seen(*q[:2], "head", q[2]) for q in path])
        m = min(len(p) + 1, 8 if i in (0, 4) else 7)
        p = spline(p, m)
        t = np.linspace(0, 1, m)
        # The face shader draws the eyes on all that hangs before them: keep the fringe above.
        u = upright(p)
        before = (u[:, 0] > 0.03) & (u[:, 2] > -0.12) & (u[:, 2] < 0.175) & (u[:, 1] > 0.20)
        u[before, 1] = np.maximum(u[before, 1], EYE[0] + 0.048 + w)
        p = tipped(u)
        # Broad and flat, sunk into the mass at the root: they flow together instead of hanging side by side.
        w *= 1.25 if 5 < i < 10 else 1.0  # The waves at her side close up behind the sweep.
        size = np.interp(t, [0, 0.12, 0.35, 0.7, 1], [w * 0.95, w * 1.30, w * 1.30, w * 0.88, tip])
        p[0] += (centre - p[0]) * 0.06
        g.add("lock", rope(p, size, 5 if i in (0, 1, 2, 5, 10) else 4, flat=0.58, start=p[1] - centre), {"head": 1})
    # Loose curls that leave the mass behind.
    for a, y0, flick in ((128, 1.18, 1), (172, 1.15, -1), (222, 1.17, 1)):
        b = np.radians(a)
        way = np.array([np.cos(b), 0, np.sin(b)])
        side = np.array([-way[2], 0, way[0]]) * flick
        root = mane(np.array(b), y0 + 0.10, -0.055)
        out = np.array([root, root + way * 0.050 + side * 0.012 - [0, 0.080, 0], root + way * 0.078 + side * 0.030 - [0, 0.155, 0], root + way * 0.115 + side * 0.034 - [0, 0.195, 0], root + way * 0.143 + side * 0.012 - [0, 0.172, 0], root + way * 0.131 - side * 0.004 - [0, 0.142, 0]])
        g.add("lock", rope(out, [0.020, 0.036, 0.036, 0.027, 0.017, 0.004], 4, flat=0.7, start=way), {"head": 1})


# ---------------------------------------------------------------- shirt

AXIS = np.array([  # x, y, z, half width, half depth: from the hem up the stooped back to the neck
    (-0.160, 0.752, 0, 0.232, 0.196), (-0.145, 0.798, 0, 0.226, 0.188), (-0.116, 0.862, 0, 0.206, 0.166), (-0.082, 0.925, 0, 0.196, 0.152), (-0.040, 0.988, 0, 0.198, 0.147), (0.005, 1.046, 0, 0.200, 0.136),
    (0.045, 1.092, 0, 0.180, 0.113), (0.078, 1.126, 0, 0.138, 0.090), (0.104, 1.152, 0, 0.092, 0.076),
])
_fine = spline(AXIS, 65)
_round = 72
_trunk = tube(_fine, _round, (0, 0, -1.0), power=2.25)
# A soft belly and bust.
_c = np.cos(np.arange(_round) * 2 * np.pi / _round - np.pi / 2)


def _ahead():
    """Column of the trunk that faces ahead."""
    return int(np.argmax(_trunk[20, :, 0]))


AHEAD = _ahead()


def trunk(turn, t, off=0.0):
    """Shirt surface: turn 0 ahead, positive to her right; t along AXIS rows (0 hem, 8 neck)."""
    turn, t = np.broadcast_arrays(np.asarray(turn, float), np.asarray(t, float))
    way = 1 if _trunk[20, (AHEAD + 9) % _round, 2] > 0 else -1
    k = (AHEAD + way * turn / (2 * np.pi) * _round) % _round
    i = np.clip(t * 8, 0, 63.999)
    a, b, u, v = k.astype(int) % _round, i.astype(int), k - np.floor(k), i - np.floor(i)
    q = lambda p: ((p[b, a] * (1 - u[..., None]) + p[b, (a + 1) % _round] * u[..., None]) * (1 - v[..., None]) + (p[b + 1, a] * (1 - u[..., None]) + p[b + 1, (a + 1) % _round] * u[..., None]) * v[..., None])
    p = q(_trunk)
    middle = np.stack([np.interp(i, np.arange(65), _fine[:, m]) for m in range(3)], -1)
    out = p - middle
    out /= np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-9)
    bust = 0.020 * np.exp(-(((abs(turn) - 0.50) / 0.34) ** 2) - ((t - 4.4) / 1.0) ** 2) + 0.012 * np.exp(-((turn / 0.9) ** 2) - ((t - 1.6) / 1.1) ** 2)
    return p + out * (np.asarray(off) + bust)[..., None]


def chest_share(p):
    d = (p[..., 0] + 0.118) * 0.50 + (p[..., 1] - 0.752) * 0.87
    return smooth(0.030, 0.170, d)


def torso_weights(p):
    c = chest_share(p)
    return {"torso": c, "hip": 1 - c}


def skirted(p):
    """The loose hem rides on the thighs in front."""
    w = torso_weights(p)
    ride = 0.55 * smooth(0.86, 0.76, p[..., 1]) * smooth(-0.17, -0.02, p[..., 0])
    right = smooth(-0.09, 0.09, p[..., 2])
    return {"torso": w["torso"] * (1 - ride), "hip": w["hip"] * (1 - ride), "legR": ride * right, "legL": ride * (1 - right)}


def shirt(g, lod):
    n = (22, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod == 2 else 0)
    if lod:
        rows = [trunk(turn, t, 0.010) for t in ((0.0, 4.4, 8.0) if lod == 1 else (0.0, 5.4, 8.0))]
        if lod == 2:
            rows[-1] = rows[-1] + [0.03, 0.05, 0]
        grid = ends(np.array(rows), False, True)
        g.add("shirt", grid, torso_weights(grid))
        seat(g, lod)
        return
    hem = 0.10 * np.sin(4 * turn + 0.6) + 0.07 * np.sin(7 * turn + 2)
    rows = []
    for t in (0, 0.5, 1.6, 2.8, 4.0, 5.1, 6.2, 7.2, 8.0):
        fold = 0.007 * np.sin(5 * turn + 1.9 * t) + 0.006 * np.sin(8 * turn - 2.7 * t + 1)
        rows.append(trunk(turn, t + hem * smooth(1.0, 0.0, t), 0.012 + 0.014 * smooth(1.2, 0.0, t) + fold * smooth(7.6, 6.0, t)))
    g.add("shirt", np.array(rows), skirted(np.array(rows)))
    inner = np.array([rows[0], trunk(turn, 0.9, -0.012)])
    g.add("lining", inner, skirted(inner), inside=True)
    seat(g)
    collar(g)


def collar(g):
    """A broad pointed collar lying open on the chest, standing behind the neck."""
    for s in (-1, 1):
        a = np.radians(np.array([12, 24, 40, 62, 90, 125, 160, 181])) * s
        k = np.degrees(abs(a))
        fall = np.interp(k, [12, 24, 40, 62, 90, 180], [0.7, 1.35, 1.75, 1.35, 1.30, 1.35])
        stand = np.interp(k, [12, 40, 90, 180], [0.0, 0.006, 0.020, 0.030])
        up = np.array([0.55, 0.83, 0])
        neck = trunk(a, np.full(len(a), 8.0), -0.004)
        start = np.interp(k, [12, 40], [6.6, 8.0])
        neck = np.where((k < 40)[:, None], trunk(a, start, 0.012), neck)
        inward = np.array([0.112, 1.170, 0]) - neck
        rows = [neck - up * 0.018, neck + up * stand[:, None] + inward * 0.16 * smooth(30, 70, k)[:, None], *(trunk(a, start - fall * f, 0.020 + o) + up * stand[:, None] * (1 - f) * 0.6 for f, o in ((0.14, 0.004), (0.55, 0.008), (1.0, 0.006))), trunk(a, start - fall * 1.0, 0.008)]
        g.add("collar", np.array(rows), {"torso": 1}, closed=False, away=[0.0, 1.03, 0])


# ---------------------------------------------------------------- sleeves, arms, hands

SHOULDER = {1: np.array([0.008, 1.082, 0.172]), -1: np.array([0.008, 1.082, -0.172])}
ELBOW = {1: np.array([-0.085, 0.948, 0.315]), -1: np.array([-0.095, 0.925, -0.268])}
WRIST = {1: seen(286, 618, "foreArmR", 0.232), -1: seen(694, 560, "foreArmL", 0.232)}
CUFF = {1: np.array([-0.058, 0.985, 0.268]), -1: np.array([-0.062, 0.972, -0.236])}


def forearm(s, f, w=0.0):
    """Bind place of the point a share f down the forearm that lies straight in the picture's pose, w of it on the hand's joint."""
    move = lambda name: np.asarray(MOVES[name + SIDE[s]], float)[:3]
    at = lambda m, p: m[:, :3] @ p + m[:, 3]
    upper, lower = move("arm"), move("foreArm")
    goal = at(upper, ELBOW[s]) * (1 - f) + at(lower, WRIST[s]) * f
    m = upper * (1 - w) + lower * w
    return np.linalg.solve(m[:, :3], goal - m[:, 3])


def arm(g, s, lod):
    side, S, E, W, C = SIDE[s], SHOULDER[s], ELBOW[s], WRIST[s], CUFF[s]
    down, on = E - S, W - E
    across = np.cross(down, on)
    across /= np.linalg.norm(across)
    way = C - S
    rows = np.array([(*(S - way * 0.55), 0.040, 0.050), (*(S - way * 0.22), 0.068, 0.072), (*(S + way * 0.10), 0.086, 0.086), (*(S + way * 0.40), 0.092, 0.090), (*(S + way * 0.72), 0.094, 0.090), (*(S + way * 0.98), 0.100, 0.094), (*(S + way * 1.10), 0.102, 0.096), (*(S + way * 1.10), 0.090, 0.084), (*(S + way * 0.75), 0.058, 0.056)])
    pull = np.array([0.0, 0.12, 0.42, 0.75, 0.95, 1, 1, 1, 1])
    n = (10, 4, 4)[lod]
    if lod:
        keep = [1, 3, 6] if lod == 1 else [1, 6]
        rows, pull = rows[keep], pull[keep]
    grid = tube(rows, n, across, np.pi / n if lod else 0)
    if not lod:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, 7):
            grid[i] += (grid[i] - grid[i].mean(0)) * (0.040 * np.sin(3 * t + 1.6 * i + s) + 0.025 * np.sin(5 * t - i))[:, None]
    else:
        grid, pull = ends(grid, False), np.r_[pull, 1]
    g.add("sleeve", grid, {"torso": 1 - pull, "arm" + side: pull})
    path = [(S + down * 0.70, 0.050), (S + down * 0.95 - on * 0.02, 0.054), (E + on * 0.10, 0.055), (forearm(s, 0.28), 0.054), (forearm(s, 0.50), 0.047), (forearm(s, 0.75, 0.75), 0.039), (forearm(s, 0.95, 1), 0.036), (forearm(s, 1.22, 1), 0.034)]
    fore = np.array([0, 0, 0.0, 0.0, 0.0, 0.75, 1.0, 1.0])
    rows = np.array([(*p, r, r * 0.94) for p, r in path])
    if lod:
        keep = [0, 2, 7] if lod == 1 else [1, 7]
        rows, fore = rows[keep], fore[keep]
        if lod == 2:
            # The far arm runs out into the palm.
            _, middle, top = (seen(*q[:2], "foreArm" + side, q[2]) for q in PALM[s])
            rows[-1] = (*(top * 1.25 - middle * 0.25), 0.058, 0.042)
    n = (8, 4, 3)[lod]
    grid = tube(rows, n, across, np.pi / 4)
    g.add("arm", ends(grid, True, False) if not lod else grid, {"arm" + side: np.r_[1, 1 - fore] if not lod else 1 - fore, "foreArm" + side: np.r_[0, fore] if not lod else fore})
    hand(g, s, lod)


# Fingers as the picture shows them: knuckle, middle joint, tip, each with its depth.
FINGERS = {
    1: [((330, 545, 0.250), (322, 484, 0.275), (346, 490, 0.335), 0.0165), ((304, 556, 0.250), (286, 512, 0.285), (322, 536, 0.345), 0.0170), ((286, 580, 0.250), (260, 544, 0.285), (286, 563, 0.340), 0.0165),
        ((278, 606, 0.245), (248, 588, 0.270), (266, 608, 0.320), 0.0150), ((318, 604, 0.245), (358, 580, 0.285), (386, 566, 0.325), 0.0180)],
    -1: [((700, 500, 0.250), (691, 452, 0.275), (698, 442, 0.330), 0.0165), ((728, 492, 0.250), (746, 448, 0.280), (758, 442, 0.335), 0.0170), ((746, 504, 0.250), (776, 472, 0.275), (768, 474, 0.335), 0.0160),
         ((752, 528, 0.245), (786, 512, 0.270), (796, 530, 0.315), 0.0155), ((700, 545, 0.245), (664, 522, 0.275), (668, 514, 0.325), 0.0185)],
}
PALM = {1: ((290, 612, 0.235), (300, 582, 0.250), (306, 556, 0.255)), -1: ((694, 556, 0.235), (714, 530, 0.250), (722, 504, 0.255))}
FLESH = 1.40  # Her claws are big for her arms.
HOOK = 0.74  # The picture hides how far they reach: short and thick.


def hand(g, s, lod):
    side = SIDE[s]
    joint = {"foreArm" + side: 1}
    spot = lambda q: seen(q[0], q[1], "foreArm" + side, 0.25 + (q[2] - 0.25) * HOOK)
    root, middle, top = map(spot, PALM[s])
    index, small = spot(FINGERS[s][0][0]), spot(FINGERS[s][3][0])
    across = index - small
    if lod:
        if lod == 1:
            grid = tube([(*root, 0.040, 0.034), (*(top * 1.1 - middle * 0.1), 0.062, 0.032)], 4, across, np.pi / 4)
            g.add("hand", ends(grid, False), joint)
        # Fingers are plain spikes: enough to read as a claw with red tips.
        for k in range(5) if lod == 1 else (1, 4):
            a, b, c, r = FINGERS[s][k]
            a, b, c = map(spot, (a, b, c))
            # Rooted inside the palm, so no gap opens at the knuckles.
            foot = a * 1.1 - b * 0.1 if lod == 1 else a * 0.35 + (top * 1.05 - middle * 0.05) * 0.65
            ring = tube([(*foot, 1, 1), (*b, 1, 1)], 3, across)[0]
            middle_ = ring.mean(0)
            g.add("finger", np.array([middle_ + (ring - middle_) * r * (1.6 if lod == 1 else 2.8), np.repeat([b * 0.35 + c * 0.65 + (b - a) * 0.25], 3, 0)]), joint)
        return
    rows = [(*(root - (middle - root) * 0.55), 0.034, 0.032), (*root, 0.039, 0.033), (*(root * 0.45 + middle * 0.55), 0.050, 0.030), (*(middle * 0.4 + top * 0.6), 0.057, 0.026), (*(top * 1.18 - middle * 0.18), 0.052, 0.019)]
    fore = np.ones(6)
    g.add("hand", ends(tube(rows, 8, across, power=2.3), False), {"foreArm" + side: fore, "arm" + side: 1 - fore})
    for i, (a, b, c, r) in enumerate(FINGERS[s]):
        a, b, c = map(spot, (a, b, c))
        # One soft hook from the knuckle over the middle joint to the tip.
        path = spline([a, b * 0.86 + (a + c) * 0.07, c], 5)
        r *= FLESH
        grid = rope(path, r * np.array([1.05, 1.0, 1.04, 1.0, 0.90]), 6, last=False, start=across)
        end = grid[-1].mean(0)
        on = end - grid[-2].mean(0)
        g.add("finger", np.array([*grid, np.repeat([end + on / np.linalg.norm(on) * r * 0.62], 6, 0)]), joint)


# ---------------------------------------------------------------- jeans and shoes

LEG = {  # x, y, z, half width, half depth
    1: np.array([(-0.180, 0.800, 0.085, 0.100, 0.105), (-0.130, 0.735, 0.118, 0.122, 0.132), (-0.058, 0.684, 0.145, 0.123, 0.138), (0.020, 0.632, 0.176, 0.114, 0.128), (0.090, 0.572, 0.208, 0.104, 0.112), (0.150, 0.520, 0.236, 0.101, 0.104), (0.195, 0.473, 0.258, 0.102, 0.104),
                 (0.214, 0.425, 0.278, 0.100, 0.100), (0.208, 0.380, 0.297, 0.096, 0.095), (0.196, 0.340, 0.312, 0.095, 0.094), (0.186, 0.305, 0.325, 0.097, 0.097), (0.180, 0.282, 0.332, 0.098, 0.099)]),
    -1: np.array([(-0.180, 0.800, -0.085, 0.100, 0.105), (-0.134, 0.735, -0.118, 0.122, 0.132), (-0.074, 0.680, -0.143, 0.123, 0.137), (-0.012, 0.622, -0.172, 0.114, 0.128), (0.036, 0.562, -0.204, 0.104, 0.114), (0.072, 0.508, -0.234, 0.101, 0.106), (0.082, 0.460, -0.258, 0.102, 0.106),
                  (0.060, 0.412, -0.281, 0.100, 0.102), (0.024, 0.372, -0.301, 0.096, 0.096), (-0.010, 0.338, -0.316, 0.095, 0.094), (-0.040, 0.306, -0.329, 0.097, 0.097), (-0.060, 0.284, -0.336, 0.098, 0.099)]),
}
SPLAY = {1: 0.16, -1: -0.20}


def leg_weights(p, s, row):
    """Along the limb: hip, thigh, shin. The bend is spread over a hand's breadth."""
    side = SIDE[s]
    row = np.broadcast_to(np.asarray(row, float)[:, None], p.shape[:2])
    hip = 0.9 * smooth(1.9, 0.2, row)
    low = smooth(4.7, 7.9, row)
    return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: (1 - hip) * low}


HOLE = (0.052, 0.074)


def hole():
    """The torn left knee: its middle on the cloth, the way across it and the way up."""
    r = LEG[-1]
    along = r[5, :3] - r[7, :3]
    along /= np.linalg.norm(along)
    out = np.array([1.0, 0.15, -0.22])
    across = np.cross(along, out)
    across /= np.linalg.norm(across)
    out = np.cross(across, along)
    return r[6, :3] + out * np.sign(out[0]) * 0.104, across, along


def knee_skin(grid, c, across, along, u, v, out, lift):
    """Points laid on the trouser round the knee, `lift` above the cloth."""
    from scipy.interpolate import RBFInterpolator

    q = grid[3:10].reshape(-1, 3) - c
    q = q[q @ out > -0.09]
    depth = RBFInterpolator(np.column_stack([q @ across, q @ along]), q @ out, smoothing=1e-6)(np.column_stack([u, v]))
    return c + np.outer(u, across) + np.outer(v, along) + np.outer(depth + lift, out)


def leg(g, s, lod):
    side, rows = SIDE[s], LEG[s]
    n = (12, 5, 4)[lod]
    if lod:
        keep = [0, 6, 10, 11] if lod == 1 else [0, 6, 11]
        rows = rows + np.outer(np.arange(len(rows)) == 0, [0.012, 0.035, 0, -0.015, -0.020])  # No seat here: up under the shirt.
        wide = rows[keep] * ([1, 1, 1, 1.06, 1.06] if lod == 1 else [1, 1, 1, 1.12, 1.12])
        # The rolled hem is a step in the outline.
        wide[-1, 3:] *= 1.18
        if lod == 1:
            wide[-1, :3] += (rows[-1, :3] - rows[-2, :3]) * 1.2
        grid = tube(wide, n, (0.1, 0, 1.0), np.pi / n)
        g.add("leg", grid, leg_weights(grid, s, keep))
        if lod == 1:
            a = ANKLE[s]
            grid = tube([(*(rows[-1, :3] + [0, 0.02, 0]), 0.058, 0.058), (*(a + [0, -0.01, 0]), 0.056, 0.056)], 4, (0, 0, 1.0), np.pi / 4)
            g.add("ankle", grid, {"shin" + side: np.array([1.0, 0.2]), "foot" + side: np.array([0.0, 0.8])})
        shoe(g, s, lod)
        return
    grid = tube(rows, n, (0.1, 0, 1.0), power=2.1)
    t = np.arange(n) * 2 * np.pi / n
    for i in range(2, len(grid)):
        k = 0.020 * np.sin(2 * t + 1.7 * i + s) + 0.022 * np.sin(3 * t - 2.3 * i) + (-0.040 if i in (5, 8) else 0.025 if i in (7, 9) else 0)
        grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
    grid0 = grid
    g.add("leg", grid, leg_weights(grid, s, np.arange(len(rows))))
    if s < 0:
        # The torn knee: threads stand up all round the hole.
        c, across, along = hole()
        a = np.arange(12) * 2 * np.pi / 14
        out = np.cross(across, along)
        out *= np.sign(out[0])
        spot = lambda k, lift: knee_skin(grid0, c, across, along, np.cos(a) * HOLE[0] * k, np.sin(a) * HOLE[1] * k, out, lift)
        jag = 1.0 - 0.20 * (np.arange(12) % 2)
        g.add("fray", np.array([spot(1.34, -0.002), spot(1.12, 0.010), spot(jag * 0.98, 0.007)]), {"leg" + side: np.full((3, 12), 0.5), "shin" + side: np.full((3, 12), 0.5)}, away=c - out)
    # The hem rolled up twice.
    c, d = rows[-1, :3], rows[-1, :3] - rows[-2, :3]
    d /= np.linalg.norm(d)
    roll = [(*(c - d * 0.030), 0.094, 0.095), (*(c - d * 0.026), 0.112, 0.113), (*(c + d * 0.004), 0.120, 0.121), (*(c + d * 0.036), 0.110, 0.111), (*(c + d * 0.012), 0.078, 0.079)]
    grid = tube(roll, n, (0.1, 0, 1.0), power=2.1)
    for i in range(1, 4):
        grid[i] += np.multiply.outer(0.005 * np.sin(2 * t + s) + 0.003 * np.sin(5 * t), d)
    g.add("cuff", grid, {"shin" + side: 1})
    a = ANKLE[s]
    grid = tube([(*(c - d * 0.02), 0.058, 0.060), (*(c * 0.45 + a * 0.55), 0.054, 0.056), (*(a + [0, 0.0, 0]), 0.055, 0.058)], 8, (0, 0, 1.0))
    g.add("ankle", ends(grid, True, False), {"shin" + side: np.array([1, 1, 0.55, 0.05]), "foot" + side: np.array([0, 0, 0.45, 0.95])})
    shoe(g, s, lod)


def shoe(g, s, lod):
    side, a = SIDE[s], SPLAY[s]
    ahead, across = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
    centre = ANKLE[s] * [1, 0, 1] + ahead * 0.02

    def ring(n, y, back, toe, half, lift=0.0, start=0.0, heel=0.0):
        c, z = oval(n, 2.5, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        width = half * (0.86 + 0.20 * smooth(-0.04, 0.12, along))
        q = centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width, across)
        q[:, 1] = y + lift * smooth(-0.1, 1, c) + heel * smooth(-0.3, -1, c)
        return q

    joint = {"foot" + side: 1}
    if lod:
        n = 5 if lod == 1 else 4
        k = np.pi / n
        rows = [ring(n, 0, -0.150, 0.205, 0.096, start=k), ring(n, 0.095, -0.148, 0.198, 0.092, start=k), ring(n, 0.205, -0.130, 0.045, 0.066, start=k)]
        grid = ends(np.array(rows if lod == 1 else [rows[0], ring(n, 0.175, -0.140, 0.110, 0.080, -0.04, start=k)]), True, True)
        if lod == 2:
            grid[-1] = LEG[s][-1, :3] * 0.8 + ANKLE[s] * 0.2 + [0, 0.05, 0]  # The ankle: up into the trouser leg.
        g.add("shoe", grid, joint)
        return
    n = 12
    sole = [ring(n, 0.0, -0.140, 0.186, 0.082, 0.010), ring(n, 0.014, -0.150, 0.204, 0.093, 0.006), ring(n, 0.052, -0.152, 0.206, 0.096, 0.002), ring(n, 0.058, -0.142, 0.194, 0.087, 0.002)]
    g.add("sole", ends(np.array(sole), True, False), joint)
    n = 16
    upper = [
        ring(n, 0.050, -0.142, 0.192, 0.087), ring(n, 0.082, -0.146, 0.196, 0.091, 0.006), ring(n, 0.112, -0.144, 0.182, 0.088, 0.012), ring(n, 0.136, -0.140, 0.146, 0.081, 0.020), ring(n, 0.158, -0.137, 0.104, 0.074, 0.026),
        ring(n, 0.182, -0.133, 0.066, 0.069, 0.026, heel=0.012), ring(n, 0.200, -0.129, 0.044, 0.068, 0.020, heel=0.018), ring(n, 0.200, -0.114, 0.030, 0.056, 0.020, heel=0.004) - [0, 0.030, 0],
    ]
    g.add("shoe", np.array(upper), joint)
    top = lambda y, z, off=0.0: centre + ahead * (np.interp(y, [0.12, 0.150, 0.175, 0.200, 0.25], [0.180, 0.128, 0.092, 0.064, 0.060]) + off) + across * z + np.array([0, y, 0])
    u, v = oval(6, 2.6)
    rings = [top(y, 0, off) + np.multiply.outer(u * w, across) + np.multiply.outer(v * d, ahead * 0.8 + [0, 0.6, 0]) for y, w, d, off in ((0.172, 0.040, 0.018, 0.000), (0.218, 0.048, 0.020, -0.008), (0.242, 0.040, 0.014, -0.012))]
    g.add("tongue", ends(np.array(rings)), joint)
    # The laces are painted; their bow stands up.
    c = top(0.226, 0.0, 0.026)
    for k in (-1, 1):
        at = lambda z, y, x: c + across * z * k + [0, y, 0] + ahead * x
        g.add("lace", rope([at(0, 0, 0), at(0.022, 0.013, 0.008), at(0.050, 0.008, 0.012), at(0.040, -0.014, 0.016), at(0.004, -0.004, 0.006)], [0.007, 0.0065, 0.0065, 0.0065, 0.006], 3), joint)
        g.add("lace", rope([at(0.002, -0.002, 0.006), at(0.018, -0.024, 0.026), at(0.030, -0.050, 0.044)], [0.0065, 0.006, 0.005], 3), joint)


def seat(g, lod=0):
    if lod:
        # Closes the hips when a leg is gone: a wedge.
        ring = lambda y, x, d, w: np.array([[x + d, y, w], [x - d, y, w], [x - d, y, -w], [x + d, y, -w]])
        g.add("seat", np.array([ring(0.640, -0.105, 0, 0), ring(0.810, -0.150, 0.140, 0.175)]), {"hip": 1})
        return
    n = 8
    a = np.arange(n) * 2 * np.pi / n
    c, s = np.cos(a), np.sin(a)
    rows = [(-0.110, 0.640, 0.060, 0.035), (-0.120, 0.668, 0.120, 0.120), (-0.140, 0.720, 0.158, 0.185), (-0.155, 0.785, 0.168, 0.205), (-0.150, 0.850, 0.158, 0.198)]
    grid = np.array([np.column_stack([x + c * d, np.full(n, y) - 0.05 * c * smooth(0.70, 0.80, y), s * w]) for x, y, d, w in rows])
    g.add("seat", ends(grid, True, False), {"hip": 1})


# ---------------------------------------------------------------- bag

BAG = np.array([-0.070, 0.675, -0.335])


def bag(g, lod):
    """A round-topped leather shoulder bag behind her left hip."""
    n = (10, 4, 3)[lod]
    u, v = oval(n, 2.6, np.pi / n)
    rows = [(-0.118, 0.060, 0.050), (-0.094, 0.108, 0.084), (-0.020, 0.126, 0.096), (0.056, 0.110, 0.084), (0.104, 0.074, 0.054)] if not lod else [(-0.105, 0.085, 0.07), (0.0, 0.112, 0.085), (0.092, 0.07, 0.05)] if lod == 1 else [(-0.10, 0.10, 0.085), (0.085, 0.085, 0.06)]
    lean = np.array([0.10, 1.0, 0.28])
    lean /= np.linalg.norm(lean)
    grid = np.array([BAG + lean * y + np.outer(u * a, [0.985, -0.10, 0.10]) + np.outer(v * b, [-0.10, -0.27, 0.95]) for y, a, b in rows])
    g.add("bag", ends(grid), {"hip": 1})
    a = np.linspace(0, 1, (7, 3, 2)[lod])
    # From the bag up over the left shoulder, before and behind.
    for front in (1, -1):
        turn = -np.radians(np.interp(a, [0, 0.30, 1], [84, 46, 35]) if front > 0 else np.interp(a, [0, 0.35, 1], [100, 124, 122]))
        t = np.interp(a, [0, 1], [2.2, 7.6 if front > 0 else 7.2])
        w = (0.015, 0.018, 0.022)[lod]
        mid = trunk(turn, t, 0.046 + 0.016 * a if front > 0 else 0.036)
        if lod == 0:
            mid[0] = BAG + lean * 0.085 + [0.05 * front, 0, 0.01]
        else:
            mid[0] = BAG + lean * 0.085
        along = np.gradient(mid, axis=0)
        out = mid - [-0.05, 1.0, 0]
        side = np.cross(along, out)
        side /= np.linalg.norm(side, axis=1)[:, None]
        p = np.array([mid - side * w, mid + side * w])
        c = chest_share(p) * np.r_[0, np.ones(len(a) - 1)]
        g.add("strap", p, {"torso": c, "hip": 1 - c}, closed=False, away=[-0.05, 0.95, 0])


# ---------------------------------------------------------------- inside


def neck(g, lod):
    n = (8, 4)[lod]
    c, s = oval(n)
    rows = [(0.060, 1.075, 0.084, 0.092), (0.094, 1.125, 0.076, 0.080), (0.128, 1.172, 0.066, 0.064), (0.150, 1.215, 0.064, 0.061), (0.166, 1.255, 0.070, 0.066)]
    up = np.array([0, 0.05, 0.40, 0.85, 1])
    if lod:
        rows, up = [rows[1], rows[-1]], up[[1, -1]]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y) - 0.45 * c * a * (y < 1.2), s * b]) for x, y, a, b in rows]), {"torso": 1 - up, "head": up})


def cuts():
    """Raw ends of what is cut: middle, direction, radius."""
    out = {"head": ((0.118, 1.158, 0.0), (0.45, 1, 0), 0.050)}
    for s in (-1, 1):
        k = SIDE[s]
        S, E, W = SHOULDER[s], ELBOW[s], WRIST[s]
        out["arm" + k] = (np.array([0.000, 1.050, 0.212 * s]), np.array([-0.10, -0.12, 1.0 * s]), 0.066)
        out["foreArm" + k] = (forearm(s, 0.55), forearm(s, 0.6) - forearm(s, 0.4), 0.035)
        r = LEG[s]
        out["leg" + k] = (np.array([-0.105, 0.690, 0.152 * s]), np.array([0.30, -0.62, 0.72 * s]), 0.084)
        out["shin" + k] = (r[5, :3] * 0.15 + r[6, :3] * 0.85, r[8, :3] - r[6, :3], 0.072)
    return out


def stubs(g, lod):
    joints = {"head": {"torso": 1}}
    for s in (-1, 1):
        k = SIDE[s]
        joints.update({"arm" + k: {"torso": 1}, "foreArm" + k: {"arm" + k: 1}, "leg" + k: {"hip": 1}, "shin" + k: {"leg" + k: 1}})
    for name, (at, way, r) in cuts().items():
        if name.startswith(("arm", "leg")):
            continue  # build.py caps whole limbs.
        way = np.array(way, float) / np.linalg.norm(way)
        if lod:
            if name.startswith("foreArm") or name == "head" and lod == 2:
                continue
            r *= 0.55 if name == "head" else 0.9  # Inside a four-sided neck.
            n = 4 if lod == 1 else 3
            ring = tube([(*at, r, r), (*(np.array(at) + way), r, r)], n, np.cross(way, [0.3, 0.2, 1.0]))[0]
            g.add("stub", np.array([ring, np.repeat([at + way * 0.012], n, 0)]), joints[name], away=at - way)
            continue
        n = 6
        ring = tube([(*at, r, r), (*(np.array(at) + way), r, r)], n, np.cross(way, [0.3, 0.2, 1.0]))[0]
        k = 0.12 * np.sin(np.arange(n) * 2.3 + 1)
        ring += (ring - ring.mean(0)) * k[:, None]
        g.add("stub", np.array([ring, np.repeat([at + way * 0.024], n, 0)]), joints[name], away=np.array(at) - way)


def sculpt(lod, raw=False):
    lofts.DENSITY = dict(DENSITY)
    if lod:
        lofts.DENSITY.update(head=3.0 if lod == 1 else 3.6, shoe=1.4)
    g = lofts.Body()
    head(g, lod)
    hair(g, lod)
    if lod < 2:
        neck(g, lod)
    shirt(g, lod)
    bag(g, lod)
    for s in (-1, 1):
        arm(g, s, lod)
        leg(g, s, lod)
    stubs(g, lod)
    return g if raw else lofts.assemble(g)
