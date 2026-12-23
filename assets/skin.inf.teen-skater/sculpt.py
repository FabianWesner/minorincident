"""Body of the infected teen skater, lofted piece by piece on his rig's rest joints.

Bind space: X ahead, Y up, Z to his right. He rests upright with his chin forward; the rig's forearm joints sit at
the wrists and carry the hands. Hair, arms and fingers are traced in the target picture: `seen` takes a picture point
and a depth back to bind space. paint.py calls sculpt(lod). Loft helpers: the nurse's.
"""

from pathlib import Path
import importlib.util

import numpy as np

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("nurse_sculpt", HERE.parent / "skin.inf.nurse/sculpt.py")
lofts = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(lofts)
smooth, oval, spline, tube, ends = lofts.smooth, lofts.oval, lofts.spline, lofts.tube, lofts.ends

# Texels per metre against the shirt.
DENSITY = {"head": 2.7, "ear": 1.6, "neck": 0.8, "dome": 1.35, "inside": 0.35, "strap": 1.5, "button": 0.9, "bill": 0.8, "mop": 0.7, "lock": 0.95, "shirt": 1.3, "vest": 1.2, "lining": 0.35, "hood": 1.15, "cord": 1.7,
           "torn": 1.1, "pull": 0.8, "arm": 1.1, "roll": 1.15, "hand": 1.5, "finger": 1.45, "seat": 0.6, "leg": 1.15, "shoe": 1.45, "sole": 1.05, "tongue": 0.9, "lace": 0.6, "fray": 0.8, "stub": 0.5}
SIDE = {1: "R", -1: "L"}
MIDDLE = -0.006  # The face looks a touch to his left.

_view = np.load(HERE / "paint/view.npz")
SCREEN, CAMERA = _view["screen"], _view["eye"]
MOVES = dict(zip(_view["names"].tolist(), _view["moves"]))
# The picture's legs stand closer than the game's: fitted turns that only the paint uses.
PICTURE = {**MOVES, **dict(zip(_view["leg_names"].tolist(), _view["leg_moves"]))}


def seen(u, v, part, at, axis=0):
    """The picture's point (u, v) where bind axis `axis` of the joint is `at`."""
    turn = np.linalg.inv(MOVES[part][:, :3])
    o = turn @ (CAMERA - MOVES[part][:, 3])
    d = turn @ np.linalg.inv(SCREEN[:, :3]) @ np.array([u, v, 1.0])
    return o + d * (at - o[axis]) / d[axis]


def settle(grid, weights, part):
    """Bind places of points drawn in one joint's rest space, for the mix of joints that will carry them."""
    p = np.asarray(grid, float)
    posed = p @ MOVES[part][:, :3].T + MOVES[part][:, 3]
    out = np.empty_like(p)
    for i in range(p.shape[0]):
        m = sum(float(w[i]) * MOVES[j] for j, w in weights.items())
        out[i] = np.linalg.solve(m[:, :3], (posed[i] - m[:, 3]).T).T
    return out


def rope(path, size, n, first=False, last=True, flat=1.0, start=None, phase=0.0):
    """A round strand along a path that never twists, closed at its tip."""
    p, r = np.asarray(path, float), np.asarray(size, float)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    side = np.cross(t[0], [0.31, 0.52, 0.80]) if start is None else np.asarray(start, float)
    out, a = [], phase + np.arange(n) * 2 * np.pi / n
    for i in range(len(p)):
        side = side - t[i] * (side @ t[i])
        side /= np.linalg.norm(side)
        out.append(p[i] + r[i] * (np.outer(np.cos(a) * flat, side) + np.outer(np.sin(a), np.cross(t[i], side))))
    return ends(np.array(out), first, last)


def rows_at(table, at):
    """Smooth columns of a table against its first one."""
    from scipy.interpolate import PchipInterpolator

    t = np.array(sorted(table), float)
    return PchipInterpolator(t[:, 0], t[:, 1:])(np.clip(at, t[0, 0], t[-1, 0]))


def flip(p, s):
    return np.asarray(p, float) * [1, 1, s]


# ---------------------------------------------------------------- head

SKULL = np.array([  # height, back, front, half width
    (0.921, -0.045, 0.034, 0.026), (0.928, -0.075, 0.054, 0.041), (0.940, -0.100, 0.064, 0.054), (0.956, -0.120, 0.066, 0.066), (0.990, -0.145, 0.061, 0.084), (1.007, -0.155, 0.060, 0.090),
    (1.024, -0.165, 0.061, 0.095), (1.041, -0.175, 0.063, 0.099), (1.056, -0.180, 0.064, 0.102), (1.070, -0.185, 0.063, 0.104), (1.083, -0.190, 0.060, 0.105), (1.096, -0.190, 0.058, 0.106),
    (1.126, -0.190, 0.060, 0.106), (1.150, -0.190, 0.060, 0.105), (1.214, -0.165, 0.034, 0.086),
])
MOUTH = (0.993, 0.040, 0.043)
EYE = (1.092, 0.050)
BALL = (0.0245, 0.0150)
CORE = [-0.06, 1.05, 0.0]


def mouth(u, v):
    """1 on the edge of the lips: a scream, wider below."""
    u, v = np.asarray(u, float), np.asarray(v, float)
    return (abs(u / (1 - 0.08 * v)) ** 2.4 + abs(v) ** 2.4) ** (1 / 2.4)


def head(g, lod):
    rows = SKULL
    turn = np.radians([0, 8, 16, 24, 32, 45, 68, 110])
    if lod:
        rows = rows[[0, 4, 10, 12]] if lod == 1 else rows[[1, 13]]
        turn = np.radians([0, 40, 90] if lod == 1 else [40, 110])
    turn = np.r_[turn, 2 * np.pi - turn[::-1]] if lod == 2 else np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        wide *= (1, 1.10, 1.22)[lod]
        mid = back + (front - back) * 0.44
        x = mid + np.where(c > 0, abs(c) ** 0.76 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.86
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            # A small snub nose, a knotted brow, sunk sockets with the balls in them, full cheeks, a small chin.
            x = x + 0.022 * bump(0, 1.055, 0.017, 0.012) + 0.012 * bump(0, 1.076, 0.010, 0.018) + 0.009 * bump(0.015, 1.050, 0.009, 0.008)
            x += 0.011 * bump(0.036, 1.120, 0.030, 0.011) + 0.008 * bump(0.066, 1.052, 0.022, 0.024)
            x -= 0.013 * bump(EYE[1], EYE[0], 0.028, 0.016)
            x += 0.010 * bump(EYE[1], EYE[0] - 0.001, 0.017, 0.010)
            x += 0.008 * bump(0, 0.935, 0.024, 0.012)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            x += face * (0.010 * np.exp(-(((ring - 1.14) / 0.17) ** 2)) - 0.034 * smooth(1.0, 0.62, ring))
        else:
            x = x + (0.010 if lod == 1 else 0.012) * (c > 0.5)
        grid.append(np.column_stack([x, np.full(len(turn), y), z + MIDDLE]))
    g.add("head", ends(np.array(grid), True, True), {"head": 1}, away=CORE)
    if lod:
        return
    for side in (-1, 1):
        a = np.arange(6) * 2 * np.pi / 6
        # A big ear that stands off, its rim rolled round the cup.
        wide, tall = 0.030 * (1 + 0.20 * np.sin(a)), 0.046
        ring = lambda k, out: np.column_stack([-0.066 - np.cos(a) * wide * k - 0.7 * out, 1.030 + np.sin(a) * tall * k - 0.010 * np.cos(a) * k, np.full(6, side * (0.112 + out)) + MIDDLE - side * 0.012 * np.cos(a) * k * -1])
        g.add("ear", ends(np.array([ring(0.62, -0.012), ring(1.0, 0.018), ring(0.86, 0.028), ring(0.46, 0.010)]), False), {"head": 1}, away=[-0.05, 1.043, side * 0.07])


# ---------------------------------------------------------------- cap, worn back to front

CAP = np.array([-0.109, 0.0, -0.004])
DOME = np.array([  # share of the height, share of the radius
    (0.0, 1.0), (0.20, 1.005), (0.40, 0.985), (0.58, 0.925), (0.74, 0.815), (0.87, 0.640), (0.955, 0.420), (0.99, 0.20), (1.0, 0.0),
])
TOP = 1.274
ARCH = 0.40  # Half the turn the opening over the brow takes.


def rim(turn):
    """The edge: low over the brow, a little higher over the ears, low behind."""
    return 1.128 + 0.018 * np.cos(turn) - 0.012 * np.sin(turn) ** 2


def dome(turn, k, off=0.0, low=None):
    """k runs 0 at the edge to 1 on the crown."""
    turn = np.asarray(turn, float)
    at = np.linspace(0, 1, len(DOME))
    h, r = np.interp(k, at, DOME[:, 0]), np.interp(k, at, DOME[:, 1])
    y = rim(turn) if low is None else low
    # The round of the shell belongs to its height, wherever the edge is cut.
    h0 = np.clip((y - rim(turn)) / (TOP - rim(turn)), 0, 1)
    h = h0 + (1 - h0) * h
    r = np.interp(h, DOME[:, 0], DOME[:, 1])
    c, s = np.cos(turn), np.sin(turn)
    x = CAP[0] + np.sign(c) * abs(c) ** 0.93 * (np.where(c > 0, 0.178, 0.174) + off) * r - 0.006 * h
    return np.stack([x, rim(turn) + (TOP - rim(turn)) * h + off * h, CAP[2] + np.sign(s) * abs(s) ** 0.93 * (0.155 + off) * r], -1)


def cap(g, lod):
    n = (24, 7, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod == 2 else 0)
    core = [CAP[0], 1.13, 0]
    if lod:
        rows = [dome(turn, k, 0.004) for k in ((0, 0.46, 0.80) if lod == 1 else (0, 0.62))]
        g.add("dome", ends(np.array(rows), False), {"head": 1}, away=core)
        # Closed below, so nobody looks up into it.
        g.add("inside", np.array([rows[0], np.repeat([[CAP[0], 1.13, 0.0]], n, 0)]), {"head": 1}, away=[CAP[0], 1.5, 0])
    else:
        # Columns gather at the opening.
        turn = np.r_[np.array([0, 0.5, 0.86, 1.0]) * ARCH, np.linspace(0.62, np.pi, 8)]
        turn = np.r_[turn, 2 * np.pi - turn[-2:0:-1]]
        n = len(turn)
        a = abs((turn + np.pi) % (2 * np.pi) - np.pi)
        low = rim(turn) + np.where(a < ARCH * 0.99, 0.064 * np.clip(1 - (a / ARCH) ** 2.6, 0, 1) ** 0.6 + 0.004, 0)
        edge = dome(turn, 0, 0.0, low)
        rows = [edge * [1, 1, 1] + (np.array(core) - edge) * [0.07, 0, 0.07], edge + (np.array(core) - edge) * [-0.012, 0.0, -0.012] - [0, 0.003, 0], *(dome(turn, k, 0.0, low) for k in (0.10, 0.27, 0.44, 0.60, 0.75, 0.88))]
        g.add("dome", ends(np.array(rows), False), {"head": 1}, away=core)
        g.add("inside", np.array([rows[0] - [0, 0.0, 0], np.repeat([[CAP[0], 1.17, 0.0]], n, 0)])[:, ::2], {"head": 1}, away=[CAP[0], 1.6, 0])
        # The strap closes the opening, one end over the other.
        t = np.linspace(-1.12, 1.12, 7) * ARCH
        band = lambda y, off: dome(t, 0, off) * [1, 0, 1] + [0, 1, 0] * (rim(t) + y)[:, None]
        g.add("strap", np.array([band(-0.004, -0.010), band(-0.003, 0.004), band(0.021, 0.004), band(0.022, -0.010)]), {"head": 1}, closed=False, away=core)
        a = np.arange(6) * 2 * np.pi / 6
        top = np.array([CAP[0] - 0.006, TOP, 0])
        g.add("button", ends(np.array([top + np.column_stack([np.cos(a) * r, 0 * a + h, np.sin(a) * r]) for r, h in ((0.022, -0.008), (0.024, 0.009), (0.017, 0.016))]), False), {"head": 1})
    # The bill hangs down behind.
    m = (7, 4, 3)[lod]
    s = np.linspace(-1, 1, m)
    t = np.pi + s * 0.95
    root = dome(t, 0.02, 0.0)
    out = np.column_stack([np.cos(np.pi + s * 0.40), 0 * s, np.sin(np.pi + s * 0.40)])
    reach = 0.078 * np.clip(1 - abs(s) ** 3.2, 0, 1) ** 0.5
    edge = lambda k, dv: root + out * (reach * k)[:, None] + np.column_stack([0 * s, dv - k * (0.022 + 0.020 * s**2), 0 * s])
    rows = [edge(-0.1, 0.006), edge(0.5, 0.010), edge(1.0, 0.002), edge(0.94, -0.007), edge(-0.1, -0.006)] if lod == 0 else [edge(0, 0.010), edge(1.0, 0), edge(0, -0.010)][: 3 if lod == 1 else 2]
    g.add("bill", np.array(rows), {"head": 1}, closed=False, away=root.mean(0) + out.mean(0) * 0.03 + [0, -0.02 if lod < 2 else -0.2, 0])


# ---------------------------------------------------------------- hair

# Traced in the picture: points (u, v, depth), root and tip width. The first ones flick up at the back of his right side.
TRACED = [
    ([(352, 268, -0.120), (322, 279, -0.155), (289, 272, -0.185), (264, 249, -0.205), (256, 228, -0.212), (270, 217, -0.215)], 0.024, 0.003),
    ([(392, 318, -0.090), (350, 322, -0.120), (305, 323, -0.150), (262, 309, -0.175), (239, 285, -0.190), (229, 260, -0.195)], 0.029, 0.003),
    ([(330, 300, -0.150), (285, 296, -0.185), (245, 288, -0.210), (222, 284, -0.220), (213, 300, -0.222)], 0.024, 0.003),
    ([(382, 338, -0.085), (336, 346, -0.115), (287, 357, -0.140), (248, 350, -0.160), (233, 329, -0.165)], 0.028, 0.003),
    ([(330, 345, -0.130), (295, 362, -0.150), (270, 382, -0.165), (262, 372, -0.172)], 0.024, 0.004),
    # The great lock over the ear.
    ([(492, 368, 0.030), (445, 370, -0.005), (396, 368, -0.035), (355, 358, -0.058), (333, 341, -0.070), (325, 321, -0.074)], 0.021, 0.003),
    ([(440, 372, 0.000), (408, 382, -0.022), (388, 398, -0.030), (380, 420, -0.032)], 0.017, 0.003),
    ([(470, 378, 0.022), (430, 384, 0.002), (402, 402, -0.006), (392, 432, -0.008)], 0.014, 0.002),
    # Behind the ear and down the nape.
    ([(332, 372, -0.145), (308, 392, -0.150), (292, 415, -0.152), (290, 428, -0.154)], 0.019, 0.002),
    ([(338, 392, -0.145), (328, 424, -0.142), (338, 448, -0.136), (352, 466, -0.130)], 0.018, 0.002),
]
# On the side the picture hides they are these, turned over; what it shows there:
FAR = [
    ([(606, 368, 0.000), (628, 380, -0.020), (648, 386, -0.034), (664, 379, -0.040)], 0.016, 0.003),
    ([(610, 384, -0.005), (630, 398, -0.022), (648, 402, -0.032), (661, 395, -0.036)], 0.016, 0.003),
    ([(608, 372, 0.018), (612, 398, 0.008), (603, 426, 0.002), (588, 450, 0.002)], 0.017, 0.003),
]


def mop(turn, y, off=0.0):
    """The mass under the cap, close to the skull."""
    w = np.interp(y, [0.98, 1.03, 1.09, 1.15], [0.086, 0.110, 0.122, 0.128])
    b = np.interp(y, [0.98, 1.03, 1.09, 1.15], [0.095, 0.112, 0.128, 0.138])
    c, s = np.cos(turn), np.sin(turn)
    return np.stack([-0.090 + c * (b + off), np.broadcast_to(y, np.shape(c)) + 0.0, s * (w + off) + MIDDLE * 0.5], -1)


def hair(g, lod):
    core = np.array([-0.07, 1.07, 0])
    n = (12, 6, 4)[lod]
    half = (1.98, 1.85, 1.85)[lod]
    turn = np.pi + np.linspace(-half, half, n)
    if lod:
        wave = np.where(np.arange(n) % 2, 0.022, -0.012)
        rows = [mop(turn, 1.15, 0.0), mop(turn, 1.075, 0.040)] + ([] if lod == 2 else [mop(turn, 0.99 + wave, 0.020)])
        if lod == 2:
            rows[1] = mop(turn, 0.965 + wave * 0.6, 0.030)
        g.add("mop", np.array(rows), {"head": 1}, closed=False, away=core)
        if lod == 1:
            for k in (0, 1, 3):
                for s in (1, -1):
                    p = np.array([seen(*q[:2], "head", q[2]) for q in TRACED[k][0]])[[1, -1]]
                    g.add("lock", rope(flip(p, s), [0.036, 0.004], 3), {"head": 1})
        return
    hem = 1.000 + 0.014 * np.sin(turn * 7) + 0.070 * smooth(1.2, 1.9, abs(turn - np.pi))
    rows = [mop(turn, 1.155, -0.004), mop(turn, 1.10, 0.008), mop(turn, 1.05, 0.010), mop(turn, hem, -0.004), mop(turn, hem + 0.02, -0.030)]
    g.add("mop", np.array(rows), {"head": 1}, closed=False, away=np.repeat([[-0.07, 1.07, 0]], 1, 0)[0])

    def lock(p, w, tip, s, sides=4, big=False):
        m = 6 if big else 5
        p = spline(p, m)
        t = np.linspace(0, 1, m)
        p[0] += (core - p[0]) * 0.12
        size = np.interp(t, [0, 0.25, 0.6, 0.85, 1], [w * 0.95, w * 1.18, w * 0.95, w * 0.50, tip])
        g.add("lock", rope(flip(p, s), size, sides, flat=0.62, start=flip(p[1] - core, s)), {"head": 1})

    for i, (path, w, tip) in enumerate(TRACED):
        p = np.array([seen(*q[:2], "head", q[2]) for q in path])
        lock(p, w, tip, 1, big=i < 6)
        # Turned over for his left, not quite the same.
        if i not in (2, 4, 5, 7, 9):
            q = p.copy()
            q[1:] += np.outer(np.linspace(0, 1, len(q) - 1), [0.010 * np.sin(i * 2.1), 0.012 * np.cos(i * 1.7), -0.006])
            lock(q, w, tip, -1)
    for path, w, tip in FAR:
        p = np.array([seen(*q[:2], "head", q[2]) for q in path])
        lock(p * [1, 1, -1], w, tip, -1)
    # Across the back: long pointed strands from under the bill, swept to his right like the picture's.
    for i in range(9):
        t = (i - 4) / 4
        low = i % 2
        a = np.pi - t * (1.15 if not low else 1.0)
        out, side = np.array([np.cos(a), 0, np.sin(a)]), np.array([np.sin(a), 0, -np.cos(a)])
        root = mop(np.array(a), 1.10 - 0.035 * low, -0.012)
        far, drop, sweep = 0.055 + 0.012 * np.sin(i * 2.3), 0.085 + 0.022 * low, 0.045 + 0.012 * np.cos(i * 1.7)
        p = np.array([root, root + out * 0.026 + side * sweep * 0.15 - [0, drop * 0.35, 0], root + out * 0.030 + side * sweep * 0.45 - [0, drop * 0.75, 0], root + out * far * 0.8 + side * sweep * 0.9 - [0, drop, 0], root + out * (far + 0.014) + side * sweep * 1.35 - [0, drop * 0.86, 0]])
        lock(p, 0.0215, 0.0015, 1, 4)


# ---------------------------------------------------------------- trunk

TRUNK = [  # y, back, front, half width: the jacket's outside
    (0.478, -0.132, 0.158, 0.172), (0.500, -0.140, 0.172, 0.182), (0.520, -0.142, 0.176, 0.184), (0.560, -0.140, 0.166, 0.182), (0.600, -0.142, 0.150, 0.184), (0.640, -0.150, 0.131, 0.190), (0.680, -0.164, 0.112, 0.194),
    (0.720, -0.182, 0.094, 0.196), (0.760, -0.200, 0.075, 0.196), (0.800, -0.212, 0.053, 0.192), (0.835, -0.214, 0.030, 0.176), (0.862, -0.206, 0.010, 0.146), (0.885, -0.190, -0.012, 0.108),
]


def trunk(turn, y, off=0.0):
    """Turn 0 ahead, positive to his right."""
    turn, y = np.broadcast_arrays(np.asarray(turn, float), np.asarray(y, float))
    back, front, wide = np.moveaxis(rows_at(TRUNK, y), -1, 0)
    c, s = np.cos(turn), np.sin(turn)
    mid, half = (front + back) / 2, (front - back) / 2
    return np.stack([mid + np.sign(c) * abs(c) ** 0.84 * (half + off), y, np.sign(s) * abs(s) ** 0.84 * (wide + off)], -1)


def on_front(z, y, off=0.0):
    wide = rows_at(TRUNK, y)[..., 2] + off
    return trunk(np.arcsin(np.sign(z) * np.clip(abs(np.asarray(z, float)) / wide, 0, 1) ** (1 / 0.84)), y, off)


def torso_weights(p):
    c = smooth(0.47, 0.64, p[..., 1])
    ride = 0.45 * smooth(0.545, 0.485, p[..., 1]) * smooth(-0.10, 0.06, p[..., 0])
    right = smooth(-0.09, 0.09, p[..., 2])
    return {"torso": c * (1 - ride), "hip": (1 - c) * (1 - ride), "legR": ride * right, "legL": ride * (1 - right)}


# Front opening: height, edge on his right, edge on his left.
OPEN = [(0.478, 0.066, -0.098), (0.56, 0.064, -0.086), (0.68, 0.062, -0.068), (0.78, 0.060, -0.060), (0.86, 0.058, -0.058), (0.90, 0.056, -0.056)]


def vest(g, lod):
    n = (22, 7, 6)[lod]
    ys = ((0.500, 0.518, 0.548, 0.600, 0.660, 0.715, 0.770, 0.820, 0.868), (0.500, 0.62, 0.845), (0.500, 0.84))[lod]
    rows = []
    for y in ys:
        r, l = rows_at(OPEN, y)
        turn_at = lambda z: np.arcsin(np.clip(abs(z) / (rows_at(TRUNK, y)[2] + 0.012), 0, 1) ** (1 / 0.84))
        t = np.linspace(turn_at(r), 2 * np.pi - turn_at(l), n)
        off = 0.014 + (0.012 if lod else 0)
        q = np.full(n, float(y))
        if not lod:
            off = off + 0.0055 * np.sin(6 * t + 14 * y) * smooth(0.52, 0.60, y) * smooth(0.86, 0.78, y) + 0.010 * smooth(0.55, 0.50, y)
            q += (0.007 * np.sin(t * 5 + 1) + 0.004 * np.sin(t * 11)) * smooth(0.54, 0.50, y)
        p = trunk(t, np.full(n, float(y)), off)
        p[:, 1] = q
        rows.append(p)
    rows = np.array(rows)
    core = [-0.02, 0.68, 0]
    if lod:
        g.add("vest", rows, torso_weights(rows), closed=False, away=core)
        g.add("hood", ends(rows[-1:], False), {"torso": 1}, closed=False, away=core)
        return
    # The edges turn in: thick cloth.
    middle = np.stack([np.full(rows.shape[:2], -0.02), rows[..., 1], 0 * rows[..., 2]], -1)
    way = middle - rows
    way /= np.maximum(np.linalg.norm(way, axis=-1, keepdims=True), 1e-9)
    left, right = rows[:, :1] + way[:, :1] * 0.016 - [0, 0, 0.004], rows[:, -1:] + way[:, -1:] * 0.016 + [0, 0, 0.004]
    sheet = np.concatenate([left, rows, right], 1)
    g.add("vest", sheet, torso_weights(sheet), closed=False, away=core)
    deep = sheet[0] + (np.array([-0.02, 0.5, 0]) - sheet[0]) * [0.7, 0, 0.7] + [0, 0.035, 0]
    under = np.array([sheet[0], sheet[0] + (np.array([-0.02, 0.48, 0]) - sheet[0]) * [0.10, 0, 0.10] + [0, 0.004, 0], deep])[:, ::2]
    g.add("lining", under, torso_weights(under), closed=False, away=core)


def shirt(g, lod):
    n = (10, 4, 3)[lod]
    ys = ((0.510, 0.518, 0.55, 0.60, 0.67, 0.74, 0.80, 0.85, 0.884), (0.512, 0.64, 0.87), (0.512, 0.86))[lod]
    z = np.linspace(-0.128, 0.112, n)
    rows = []
    for y in ys:
        p = on_front(z, np.full(n, float(y)), -0.004 if not lod else 0.004)
        if not lod:
            p[:, 0] += 0.004 * np.sin(z * 60 + y * 22) * smooth(0.85, 0.75, y) + 0.006 * smooth(0.52, 0.47, y)
            p[:, 1] += 0.004 * np.sin(z * 40) * (y < 0.512)
            # A round neck: skin above it.
            p[:, 0] -= 0.010 * smooth(0.84, 0.88, y)
        rows.append(p)
    rows = np.array(rows)
    if not lod:
        rows = np.concatenate([rows[:1] + [-0.012, 0.006, 0], rows])
    g.add("shirt", rows, torso_weights(rows), closed=False, away=[-0.05, 0.68, 0])


# Round the neck: turn, inner edge, crest, outer roll, foot of the drape; each ahead, up, to the side.
HOOD = [
    (0.30, (0.030, 0.838, 0.048), (0.060, 0.852, 0.054), (0.076, 0.836, 0.076), (0.058, 0.800, 0.094)),
    (0.62, (0.012, 0.880, 0.066), (0.042, 0.900, 0.078), (0.058, 0.876, 0.098), (0.034, 0.830, 0.110)),
    (1.05, (-0.030, 0.926, 0.088), (-0.018, 0.954, 0.108), (0.000, 0.920, 0.132), (-0.008, 0.862, 0.136)),
    (1.60, (-0.100, 0.944, 0.102), (-0.106, 0.976, 0.128), (-0.112, 0.930, 0.154), (-0.106, 0.862, 0.154)),
    (2.30, (-0.162, 0.944, 0.078), (-0.192, 0.974, 0.100), (-0.246, 0.914, 0.146), (-0.238, 0.802, 0.148)),
    (np.pi, (-0.184, 0.944, 0.0), (-0.226, 0.970, 0.0), (-0.300, 0.892, 0.0), (-0.270, 0.734, 0.0)),
]


def hood_at(turn):
    a = abs((np.asarray(turn, float) + np.pi) % (2 * np.pi) - np.pi)
    s = np.where(((np.asarray(turn, float) + np.pi) % (2 * np.pi) - np.pi) < 0, -1, 1)
    out = []
    for k in (1, 2, 3, 4):
        q = rows_at([(h[0], *h[k]) for h in HOOD], a)
        q[:, 2] *= s
        out.append(q)
    return out


def hood(g, lod):
    if lod:
        n = (6, 4)[lod - 1]
        t = np.linspace(0.55, 2 * np.pi - 0.55, n)
        a, b, c, d = hood_at(t)
        rows = [b * 0.6 + c * 0.4 + [0, 0.012, 0], d * 0.8 + c * 0.2] if lod == 2 else [a + [0, -0.02, 0], b * 0.7 + c * 0.3, c * 0.4 + d * 0.6]
        g.add("hood", np.array(rows), {"torso": 1}, closed=False, away=np.array([-0.09, 0.82, 0]))
        return
    t = np.linspace(0.30, 2 * np.pi - 0.30, 16)
    a, b, c, d = hood_at(t)
    fold = 0.004 * np.sin(np.arange(16) * 2.2)[:, None] * [0.3, 1, 0]
    middle = np.array([-0.09, 0.90, 0])
    rows = np.array([a + (np.array([-0.062, 0.90, 0]) - a) * [0.42, 0, 0.42] - [0, 0.055, 0], a, (a + b) / 2 + [0, 0.008, 0], b, b * 0.45 + c * 0.55 + [0, 0.012, 0] + fold, c + fold, c * 0.45 + d * 0.55 + (c - middle) * [0.05, 0, 0.05] - fold, d, d + (np.array([-0.06, 0.8, 0]) - d) * [0.14, 0, 0.14] - [0, 0.012, 0]])
    core = np.tile((b + d) / 2 * 0.65 + a * 0.35 - [0, 0.02, 0], (len(rows), 1, 1)).reshape(-1, 3)
    faces_core = core
    # Rolled cloth: it turns away from its own middle line.
    g.add("hood", rows, {"torso": 1}, closed=False, away=middle - [0, 0.12, 0])
    # Red braided drawstrings hang out of its ends and swing outward a little.
    for side, path in ((1, [(0.060, 0.846), (0.079, 0.832), (0.095, 0.805), (0.101, 0.775), (0.099, 0.748), (0.103, 0.722)]), (-1, [(-0.056, 0.846), (-0.071, 0.828), (-0.083, 0.796), (-0.092, 0.762), (-0.090, 0.730), (-0.096, 0.700)])):
        q = np.array(path)
        p = on_front(q[:, 0], q[:, 1], 0.0)
        cloth = rows[1:-1].reshape(-1, 3)
        gap = np.hypot(cloth[None, :, 1] - p[:, None, 1], cloth[None, :, 2] - p[:, None, 2])
        p[:, 0] = np.maximum(p[:, 0] + 0.026, np.where(gap < 0.026, cloth[None, :, 0], -1).max(1) + 0.007)
        p[1:-1, 0] = np.maximum(p[1:-1, 0], (p[:-2, 0] + p[2:, 0]) / 2)
        g.add("cord", rope(spline(p, 8), [0.0085, 0.0072, 0.0088, 0.0070, 0.0088, 0.0072, 0.0108, 0.0045], 4), {"torso": 1})
    # The zip's pull hangs off its right edge.
    top = np.array([0.0, 0.530, float(rows_at(OPEN, 0.525)[0]) + 0.004])
    top[0] = trunk(np.arcsin((abs(top[2]) / rows_at(TRUNK, 0.525)[2]) ** (1 / 0.84)), 0.525, 0.026)[0]
    ring = lambda y, w, d: top + np.array([[d, y, w], [d, y, -w], [-d, y, -w], [-d, y, w]])
    g.add("pull", ends(np.array([ring(0.006, 0.0045, 0.004), ring(-0.030, 0.0055, 0.004)]), True, True), torso_weights(np.array([[top] * 4] * 4)))


# ---------------------------------------------------------------- arms and hands

ELBOW = 2.8  # Where a lost forearm parts, under the rolled sleeve.
KNEE = 0.310
CAPS = ["head", "armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"]  # crowdParts.ts capNames
RAW = {}  # The last ring that stays at each cut, from the finest body.
# Centre line in the picture: shoulder, upper arm, elbow, forearm, wrist; with depth.
ARM = {
    1: [(-0.045, 0.800, 0.168), *(seen(u, v, "armR", x) for u, v, x in ((222, 655, -0.055), (240, 716, -0.016), (222, 776, 0.026), (197, 820, 0.046)))],
    -1: [(-0.045, 0.800, -0.168), *(seen(u, v, "armL", x) for u, v, x in ((644, 644, -0.030), (668, 668, -0.008), (724, 684, 0.034), (774, 700, 0.054)))],
}
ARM = {s: np.array(p) for s, p in ARM.items()}


def along_arm(s, f):
    """f counts the points of ARM."""
    p, f = ARM[s], np.asarray(f, float)
    slope = np.gradient(p, axis=0)
    i = np.clip(np.floor(f).astype(int), 0, 3)
    t = (f - i)[..., None]
    return (1 + 2 * t) * (1 - t) ** 2 * p[i] + t * (1 - t) ** 2 * slope[i] + t * t * (3 - 2 * t) * p[i + 1] + t * t * (t - 1) * slope[i + 1]


def arm(g, s, lod):
    side = SIDE[s]
    up = np.array([0.35, 0.90, 0.0])
    on = lambda table, n, start=0.0: tube(np.array([(*along_arm(s, f), w, h) for f, w, h in table]), n, up, start)
    # Bare from the torn armhole to the rolls, then the thick forearm. A shell of its own on each side of the elbow's cut.
    table = [(0.0, 0.052, 0.052), (0.35, 0.062, 0.060), (0.9, 0.056, 0.054), (1.5, 0.050, 0.050), (2.2, 0.052, 0.052), (ELBOW, 0.057, 0.055), (ELBOW, 0.057, 0.055), (3.2, 0.055, 0.052), (3.6, 0.047, 0.043), (4.0, 0.041, 0.037)]
    pull = np.array([0.15, 0.75, 1, 1, 1, 1, 1, 1, 1, 1.0])
    hand_ = np.array([0, 0, 0, 0, 0, 0, 0, 0.04, 0.22, 0.49])
    if lod:
        keep = [1, 5, 6, 9]
        table, pull, hand_ = [table[i] for i in keep], np.r_[0.3, pull[keep][1:]], hand_[keep]
        table[0] = (0.2, 0.062, 0.062)
        if lod == 2:
            table[-1] = (3.9, 0.050, 0.044)
    n = (8, 4, 3)[lod]
    grid = on(table, n, np.pi / 4 if lod else 0)
    half = 6 if lod == 0 else 2
    grid[half] = grid[half - 1]
    w = {"torso": 1 - pull, "arm" + side: pull * (1 - hand_), "foreArm" + side: pull * hand_}
    grid = settle(grid, {**w, "torso": 0 * pull, "arm" + side: w["arm" + side] + w["torso"]}, "arm" + side)
    for rows in (slice(0, half), slice(half, None)):
        g.add("arm", grid[rows], {k: v[rows] for k, v in w.items()})
    if lod == 0:
        RAW["foreArm" + side], RAW["hand" + side] = grid[half - 1], grid[-1]
    # Two fat rolls of torn sleeve round the elbow.
    if lod == 2:
        grid = ends(on([(1.0, 0.072, 0.070), (2.4, 0.096, 0.092)], 4, np.pi / 4))
        g.add("roll", grid, {"arm" + side: 1})
    elif lod == 1:
        g.add("roll", ends(on([(1.0, 0.074, 0.072), (2.45, 0.095, 0.092)], 5)), {"arm" + side: 1})
    else:
        rows = [(0.98, 0.050, 0.049), (1.00, 0.070, 0.068), (1.30, 0.084, 0.082), (1.66, 0.073, 0.071), (1.86, 0.090, 0.088), (2.22, 0.095, 0.093), (2.52, 0.083, 0.081), (2.36, 0.052, 0.051)]
        grid = on(rows, 12)
        a = np.arange(12) * 2 * np.pi / 12
        axis = ARM[s][3] - ARM[s][1]
        axis /= np.linalg.norm(axis)
        for i in range(1, 7):
            grid[i] += np.outer(0.008 * np.sin(2 * a + 1 + s) + 0.004 * np.sin(3 * a + i), axis)
            grid[i] += (grid[i] - grid[i].mean(0)) * (0.045 * np.sin(4 * a + 1.3 * i))[:, None]
        # The lips fray.
        for i in (1, 6):
            grid[i] += np.outer((np.arange(12) % 2 - 0.5) * (0.026 if i == 6 else -0.022), axis)
        g.add("roll", grid, {"arm" + side: 1})
        # What is left of the shoulder seam: a jagged funnel round the bare arm.
        m = 12
        # Only over the shoulder: below, the arm comes straight out of the jacket.
        a = np.linspace(-0.35, np.pi + 0.35, m)
        c = np.array([-0.060, 0.775, 0.168 * s])
        way = np.array([0.03, 0.22, 1.0 * s])
        way /= np.linalg.norm(way)
        u = np.array([1.0, 0, 0]) - way * way[0]
        u /= np.linalg.norm(u)
        v = np.cross(way, u) * s
        v *= np.sign(v[1])
        ring = lambda wide, tall, far, jag=0.0: c + np.outer(np.cos(a) * wide, u) + np.outer(np.sin(a) * tall, v) + np.outer(far * np.where(far > 0, 0.45 + 0.55 * smooth(-0.6, 0.5, np.sin(a)), 1) + jag * (np.arange(m) % 2) + 0.045 * np.clip(np.sin(a), 0, 1) ** 2 * (jag > 0) + 0.35 * jag * np.sin(3 * a) - 0.060 * smooth(0.20, -0.35, np.minimum(a, np.pi - a)), way)
        rows = np.array([ring(0.092, 0.092, -0.050), ring(0.094, 0.098, 0.010), ring(0.098, 0.106, 0.030, 0.036), ring(0.050, 0.054, 0.000)])
        w = smooth(0.0, 0.05, (rows - c) @ way) * 0.48
        g.add("torn", rows, {"torso": 1 - w, "arm" + side: w}, closed=False, away=c - way * 0.03 - [0, 0.02, 0])
    hand(g, s, lod)


# Fingers as the picture shows them: knuckle, middle joint, tip; each with its depth. The thumb comes last.
FINGERS = {
    1: [((188, 858, 0.104), (199, 902, 0.128), (240, 917, 0.140), 0.0180), ((164, 876, 0.092), (177, 928, 0.118), (232, 945, 0.132), 0.0180), ((143, 890, 0.076), (155, 944, 0.098), (208, 956, 0.114), 0.0170), ((130, 902, 0.060), (143, 950, 0.076), (180, 957, 0.092), 0.0155), ((214, 832, 0.094), (252, 846, 0.112), (271, 868, 0.122), 0.0185)],
    -1: [((846, 690, 0.100), (850, 718, 0.110), (824, 746, 0.106), 0.0175), ((868, 708, 0.086), (870, 744, 0.095), (832, 770, 0.092), 0.0175), ((868, 730, 0.070), (862, 772, 0.077), (814, 788, 0.076), 0.0165), ((858, 752, 0.054), (846, 790, 0.058), (810, 806, 0.058), 0.0150), ((806, 690, 0.100), (782, 710, 0.112), (773, 733, 0.110), 0.0180)],
}
def reach(s):
    """The fingers' depths count from where the wrist lies for the joint that carries the hand."""
    a, f = MOVES["arm" + SIDE[s]], MOVES["foreArm" + SIDE[s]]
    p = a[:, :3] @ ARM[s][4] + a[:, 3]
    return np.linalg.solve(f[:, :3], p - f[:, 3])[0] - 0.076


PALM = {1: ((198, 822, 0.078), (180, 850, 0.082), (160, 884, 0.082)), -1: ((776, 702, 0.076), (812, 704, 0.080), (854, 718, 0.076))}


def hand(g, s, lod):
    side = SIDE[s]
    spot = lambda q: seen(q[0], q[1], "foreArm" + side, q[2] + reach(s))
    root, middle, top = map(spot, PALM[s])
    index, small = spot(FINGERS[s][0][0]), spot(FINGERS[s][3][0])
    across = index - small
    joint = {"foreArm" + side: 1}
    if lod:
        if lod == 1:
            grid = tube([(*(root - (middle - root) * 0.3), 0.042, 0.036), (*top, 0.054, 0.032)], 4, across, np.pi / 4)
            g.add("hand", ends(grid, False), joint)
        for k in (0, 1, 3, 4) if lod == 1 else (1, 4):
            a, b, c, r = FINGERS[s][k]
            a, b, c = map(spot, (a, b, c))
            foot = a * 1.05 - b * 0.05 if lod == 1 else root * 1.1 - top * 0.1
            ring = tube([(*foot, 1, 1), (*b, 1, 1)], 3, across)[0]
            m = ring.mean(0)
            g.add("finger", np.array([m + (ring - m) * r * (1.5 if lod == 1 else 2.8), np.repeat([b * 0.45 + c * 0.55 + (b - a) * 0.2], 3, 0)]), joint)
        return
    rows = [(*(root - (middle - root) * 0.5), 0.040, 0.036), (*root, 0.041, 0.036), (*(middle * 0.45 + top * 0.55), 0.057, 0.032), (*(top * 1.02 - middle * 0.02), 0.055, 0.027), (*(top * 1.22 - middle * 0.22), 0.044, 0.018)]
    fore = np.array([0.52, 0.80, 1, 1, 1, 1.0])
    w = {"foreArm" + side: fore, "arm" + side: 1 - fore}
    g.add("hand", settle(ends(tube(rows, 8, across, power=2.3), False), w, "foreArm" + side), w)
    for a, b, c, r in FINGERS[s]:
        a, b, c = map(spot, (a, b, c))
        path = spline([a, b * 0.90 + (a + c) * 0.05, c], 5)
        grid = rope(path, r * np.array([1.05, 1.02, 1.06, 0.94, 0.66]), 5, last=False, start=across)
        end = grid[-1].mean(0)
        on = end - grid[-2].mean(0)
        g.add("finger", np.array([*grid, np.repeat([end + on / np.linalg.norm(on) * r * 0.60], 5, 0)]), joint)


# ---------------------------------------------------------------- trousers and shoes

LEG = [  # y, middle to the side, half width, back, front; his right one
    (0.535, 0.082, 0.084, -0.124, 0.142), (0.455, 0.096, 0.090, -0.130, 0.142), (0.390, 0.124, 0.093, -0.110, 0.122), (0.350, 0.144, 0.096, -0.098, 0.116), (0.310, 0.162, 0.096, -0.092, 0.114),
    (0.272, 0.180, 0.098, -0.092, 0.108), (0.236, 0.194, 0.095, -0.088, 0.108), (0.202, 0.204, 0.100, -0.092, 0.114), (0.170, 0.212, 0.108, -0.098, 0.126), (0.112, 0.225, 0.105, -0.092, 0.120),
]
BEHIND = [(0.10, -0.094), (0.22, -0.090), (0.30, -0.080), (0.38, -0.064), (0.46, -0.036), (0.52, -0.012)]  # The left leg stands back.
ANKLE = {1: np.array([-0.015, 0.106, 0.236]), -1: np.array([-0.113, 0.106, -0.232])}
SPLAY = {1: 0.24, -1: -0.20}


def leg_ring(s, y, z, w, back, front, n, start=0.0, wave=0.0):
    a = start + np.arange(n) * 2 * np.pi / n
    c, t = np.cos(a), np.sin(a)
    x0 = 0.0 if s > 0 else float(np.interp(y, [b[0] for b in BEHIND], [b[1] for b in BEHIND]))
    p = np.column_stack([x0 + (back + front) / 2 + np.sign(c) * abs(c) ** 0.9 * (front - back) / 2, np.full(n, y), z + np.sign(t) * abs(t) ** 0.9 * w])
    p[:, 2] = np.maximum(p[:, 2], -0.003 if y > 0.40 else 0.010 if y > 0.33 else -1)
    return flip(p, s)


def leg_weights(y, p, s):
    """Along the limb: hip, thigh, shin. The knee bends over a hand's breadth; the hem stays with the shin."""
    side = SIDE[s]
    y = np.broadcast_to(np.asarray(y, float)[:, None], p.shape[:2])
    hip = 0.95 * smooth(0.40, 0.52, y) + (1 - smooth(0.40, 0.52, y)) * 0.55 * smooth(0.36, 0.44, y) * smooth(0.10, 0.0, p[..., 2] * s)
    low = smooth(0.385, 0.215, y)
    foot = 0.90 * smooth(0.27, 0.15, y)  # The hem stays round the shoe wherever the shin turns.
    return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: (1 - hip) * low * (1 - foot), "foot" + side: (1 - hip) * low * foot}


def leg(g, s, lod):
    side = SIDE[s]
    rows = np.array(LEG)
    n = (12, 5, 4)[lod]
    if lod:
        rows = rows[[0, 4, 4, 9]] * [1, 1, 1.05, 1.05, 1.05]
        if lod == 1:
            rows[3, 2:] *= 1.05
    grid = np.array([leg_ring(s, *r, n, np.pi / n if lod else 0) for r in rows])
    a = np.arange(n) * 2 * np.pi / n
    if not lod:
        for i in range(2, len(rows)):
            y = rows[i, 0]
            k = 0.050 * np.sin(2 * a + 1.9 * i + s) + 0.045 * np.sin(3 * a - 2.1 * i) + 0.020 * np.sin(5 * a + 2.6 * i) + (0.075 if i in (7, 8) else -0.055 if i == 6 else 0.05 if i == 3 else 0.02 if i == 5 else 0)
            grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None] * [1, 0, 1]
            # Baggy cloth that sags and stacks up on the shoe.
            grid[i, :, 1] += (0.015 * np.sin(2 * a + 0.8 * i + s) + 0.004 * np.sin(5 * a + i)) * smooth(0.305, 0.22, y) + 0.020 * np.clip(np.cos(a), 0, 1) ** 1.5 * smooth(0.20, 0.12, y)
        grid[-1, :, 1] += (np.arange(n) % 2) * 0.010 - 0.004
        ys = rows[:, 0]
        # The hem turns in and up.
        c = grid[-1].mean(0)
        inner = np.array([grid[-1] + (c - grid[-1]) * [0.10, 0, 0.10] + [0, 0.010, 0], grid[-1] + (c - grid[-1]) * [0.42, 0, 0.42] + [0, 0.045, 0]])
        core = np.repeat(np.concatenate([grid, inner]).mean(1), n, 0)
        # A shell of its own on each side of the knee's cut.
        for part, y in ((grid[:5], ys[:5]), (np.concatenate([grid[4:], inner[:1]]), np.r_[ys[4:], ys[-1]])):
            g.add("leg", part, leg_weights(y, part, s))
        RAW["shin" + side] = grid[4]
        low = np.array([inner[0], inner[1]])
        g.add("lining", low, leg_weights(np.r_[ys[-1], ys[-1]], low, s), inside=True)
    else:
        for part in (slice(0, 2), slice(2, 4)):
            g.add("leg", grid[part], leg_weights(rows[part, 0], grid[part], s))
    shoe(g, s, lod)


def shoe(g, s, lod):
    side, a = SIDE[s], SPLAY[s]
    ahead, across = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])
    centre = ANKLE[s] * [1, 0, 1]

    def ring(n, y, back, toe, half, lift=0.0, start=0.0, power=2.6):
        c, z = oval(n, power, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        width = half * (0.84 + 0.20 * smooth(-0.04, 0.13, along))
        q = centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width, across)
        q[:, 1] = y + lift * smooth(0.2, 1, c)
        return q

    joint = {"foot" + side: 1}
    shaft = lambda y: {"foot" + side: 1 - 0.5 * smooth(0.12, 0.19, y), "shin" + side: 0.5 * smooth(0.12, 0.19, y)}
    if lod:
        n = 5 if lod == 1 else 4
        k = np.pi / n
        rows = [ring(n, 0, -0.098, 0.236, 0.108, start=k), ring(n, 0.090, -0.096, 0.226, 0.104, start=k), ring(n, 0.160, -0.076, 0.072, 0.066, start=k)] if lod == 1 else [ring(n, 0, -0.112, 0.240, 0.116, start=k), ring(n, 0.150, -0.09, 0.110, 0.085, start=k)]
        g.add("shoe", ends(np.array(rows), True, True), joint)
        return
    n = 12
    # A thick rubber cup sole, its toe turned up a little.
    sole = [ring(n, 0.0, -0.092, 0.214, 0.090, 0.012), ring(n, 0.010, -0.102, 0.232, 0.102, 0.010), ring(n, 0.044, -0.103, 0.236, 0.105, 0.007), ring(n, 0.052, -0.096, 0.226, 0.098, 0.007)]
    g.add("sole", ends(np.array(sole), True, False), joint)
    n = 12
    upper = [ring(n, 0.044, -0.096, 0.225, 0.098, 0.004), ring(n, 0.072, -0.098, 0.224, 0.100, 0.006), ring(n, 0.098, -0.096, 0.204, 0.094, 0.004), ring(n, 0.118, -0.092, 0.166, 0.084), ring(n, 0.166, -0.084, 0.086, 0.067), ring(n, 0.196, -0.080, 0.066, 0.063), ring(n, 0.190, -0.064, 0.048, 0.048)]
    ys = np.array([0.044, 0.072, 0.098, 0.118, 0.166, 0.196, 0.190])
    g.add("shoe", np.array(upper), shaft(ys), away=centre + ahead * 0.05 + [0, 0.09, 0])
    # Fat laces across the instep, and the tongue above them.
    top = lambda y: np.interp(y, [0.098, 0.118, 0.140, 0.166, 0.196], [0.204, 0.166, 0.122, 0.086, 0.066])
    for i, y in enumerate((0.120, 0.140, 0.159)):
        x, half = top(y), 0.040 - 0.002 * i
        tilt = 0.010 * (1 if i % 2 else -1)
        pts = [(x - 0.030, y - 0.006, -half), (x + 0.002 + tilt * 0.3, y + 0.012, -half * 0.5), (x + 0.004, y + 0.014, half * 0.5), (x - 0.028, y - 0.004, half)]
        path = np.array([centre + ahead * u + across * w + [0, h, 0] for u, h, w in pts])
        g.add("lace", rope(path, [0.0090] * 4, 3, last=False, start=[0, 1, 0]), joint)
    u, v = oval(6, 2.6)
    rings = [centre + ahead * (top(y) - 0.012) + [0, y, 0] + np.multiply.outer(u * w, across) + np.multiply.outer(v * d, ahead * 0.85 + [0, 0.5, 0]) for y, w, d in ((0.150, 0.034, 0.012), (0.186, 0.040, 0.014), (0.198, 0.032, 0.009))]
    g.add("tongue", ends(np.array(rings), False), joint)


def seat(g, lod):
    """The trousers' closed bottom stays with the hips."""
    n = (9, 4, 4)[lod]
    a = np.arange(n) * 2 * np.pi / n
    rows = [(0.412, 0.004, 0.050, 0.022), (0.420, 0.004, 0.096, 0.060), (0.440, 0.002, 0.118, 0.120), (0.480, 0.004, 0.128, 0.160), (0.520, 0.008, 0.130, 0.164)]
    rows = rows if lod == 0 else [rows[1], rows[4]]
    grid = np.array([np.column_stack([x - 0.006 + np.cos(a) * d, np.full(n, y), np.sin(a) * w]) for y, x, d, w in rows])
    g.add("seat", ends(grid, True, lod < 2), {"hip": 1})


# ---------------------------------------------------------------- inside


def neck(g, lod):
    n = (6, 4)[lod]
    a = np.arange(n) * 2 * np.pi / n
    rows = [(-0.095, 0.800, 0.085, 0.110), (-0.072, 0.868, 0.074, 0.078), (-0.060, 0.905, 0.068, 0.066), (-0.050, 0.950, 0.070, 0.066)]
    up = np.array([0, 0.10, 0.60, 1.0])
    if lod:
        rows, up = [rows[1], rows[3]], up[[1, 3]]
    grid = np.array([np.column_stack([x + np.cos(a) * d, np.full(n, y) - 0.35 * np.cos(a) * d * (y < 0.93), np.sin(a) * w + MIDDLE * 0.5]) for x, y, d, w in rows])
    g.add("neck", ends(grid, True, False), {"torso": np.r_[1, 1 - up], "head": np.r_[0, up]})


def stumps(lod):
    """Raw ends of what is cut, for the exporter: skin's edge, flesh, and a splintered bone standing out of it."""
    if not RAW:
        sculpt(0)
    out = {}
    n = (6, 4, 3)[lod]

    def raw(name, ring, way, joints, bone=0.30, rim=(0.20, 0.008, 0.012), hang=0.0):
        ring, way = np.asarray(ring, float), np.asarray(way, float) / np.linalg.norm(way)
        middle = ring.mean(0)
        at = np.linspace(0, len(ring), n, endpoint=False)
        i = at.astype(int)
        edge = ring[i] + (ring[(i + 1) % len(ring)] - ring[i]) * (at - i)[:, None]
        edge = middle + (edge - middle) * 1.03
        if np.cross(edge[1] - edge[0], edge[2] - edge[0]) @ way < 0:
            edge = edge[::-1]
        inner = lambda k, up, jag=0.0: middle + (edge - middle) * k + np.outer(up + jag * (np.arange(n) % 2), way)
        rings, colors = [edge, inner(bone * 1.25, 0.006 + hang), inner(bone, 0.020 + hang, 0.010)], [[rim], [(0.50, 0.035, 0.035), (0.24, 0.010, 0.014)], [(0.62, 0.40, 0.22), (0.40, 0.14, 0.09)]]
        if lod:
            rings, colors = [edge, middle[None] + way * (0.012 + hang)], [[rim], [(0.60, 0.10, 0.07)]]
        # The exporter knows seven meshes: a hand's end lies in the forearm's, a shin's in the thigh's.
        home = name.replace("hand", "foreArm").replace("shin", "leg")
        out.setdefault(home, []).append(dict(code=CAPS.index(name), rings=[np.asarray(r).tolist() for r in rings], colors=colors, joints=joints))

    ring = lambda at, way, wide, tall: tube([(*at, wide, tall), (*(np.array(at) + np.array(way)), wide, tall)], 6, np.cross(way, [0.3, 0.2, 1.0]))[0]
    raw("head", ring((-0.064, 0.888, MIDDLE * 0.5), (0.35, 1, 0), 0.076, 0.076), (0.35, 1, 0), {"torso": 1}, 0.30)
    for s in (-1, 1):
        k = SIDE[s]
        way = np.array([0.03, 0.10, 1.0 * s])
        raw("arm" + k, ring((-0.058, 0.782, 0.200 * s), way, 0.076, 0.076), way, {"torso": 1})
        raw("foreArm" + k, RAW["foreArm" + k], along_arm(s, ELBOW + 0.1) - along_arm(s, ELBOW - 0.1), {"arm" + k: 1})
        raw("hand" + k, RAW["hand" + k], along_arm(s, 4.0) - along_arm(s, 3.7), {"arm" + k: 0.51, "foreArm" + k: 0.49})
        way = np.array([0.05, -0.85, 0.42 * s])
        raw("leg" + k, ring((-0.005 if s > 0 else -0.030, 0.438, 0.094 * s), way, 0.094, 0.094), way, {"hip": 1})
        hem = (0.055, 0.020, 0.022)
        raw("shin" + k, RAW["shin" + k], (0, -1, 0), {"leg" + k: 0.92, "shin" + k: 0.08}, 0.34, hem, 0.040)
    return out


def sculpt(lod, raw=False):
    lofts.DENSITY = dict(DENSITY)
    if lod:
        lofts.DENSITY.update(head=3.0 if lod == 1 else 3.6, inside=0.3)
    g = lofts.Body()
    head(g, lod)
    cap(g, lod)
    hair(g, lod)
    if lod < 2:
        neck(g, lod)
    shirt(g, lod)
    vest(g, lod)
    hood(g, lod)
    seat(g, lod)
    for s in (-1, 1):
        arm(g, s, lod)
        leg(g, s, lod)
    return g if raw else lofts.assemble(g)


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b[4][b[1][:, 0]], return_counts=True)
        print(lod, len(b[1]), dict(zip(names.tolist(), count.tolist())), b[0].min(0).round(3), b[0].max(0).round(3))
    for s in (1, -1):
        print("arm", s, ARM[s].round(3).tolist())
        for f in FINGERS[s]:
            print("  finger", [seen(*q[:2], "foreArm" + SIDE[s], q[2]).round(3).tolist() for q in f[:3]])
