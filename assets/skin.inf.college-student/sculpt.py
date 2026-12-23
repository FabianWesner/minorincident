"""Body of the infected college student, lofted piece by piece on the rest joints of the cashier's rig, which she borrows.

Bind space: X ahead, Y up, Z to her right. Locks of hair the target picture shows are traced from it: their paths are
picture pixels, brought onto the head through the bench pose (paint/pose.npz). paint.py calls sculpt(lod) and paints the
result; it lays the same strips of the picture on the locks. The loft helpers are those of the infected nurse.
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
DENSITY = {"head": 2.5, "teeth": 2.0, "tongue": 0.8, "neck": 0.8, "hand": 1.3, "finger": 1.3, "collar": 1.3, "bow": 1.5, "knot": 1.3, "lock": 0.85, "pony": 0.85, "mane": 0.7, "nape": 0.7, "scalp": 0.9,
           "tie": 0.9, "horn": 0.8, "lining": 0.35, "seat": 0.3, "stub": 0.3, "sock": 1.1, "shoe": 1.25, "strap": 1.2, "sole": 0.9, "skirt": 1.1, "sleeve": 1.1, "leg": 1.0, "arm": 1.0}

MID = 0.016  # her face's middle
SHOULDER = {1: np.array([0.041, 0.818, 0.169]), -1: np.array([0.064, 0.789, -0.166])}
ELBOW = {1: np.array([0.026, 0.627, 0.361]), -1: np.array([0.062, 0.617, -0.340])}
WRIST = {1: np.array([0.078, 0.560, 0.365]), -1: np.array([0.075, 0.561, -0.368])}
# Her drawn elbow and wrist reach higher and further ahead than the pivots, as in the picture.
BEND = {s: ELBOW[s] + [0.010, 0.035, -0.030 * s] for s in (1, -1)}
FIST = {s: WRIST[s] + [0.045, 0.075, 0.0] for s in (1, -1)}
SIDE = {1: "R", -1: "L"}
MOUTH = (1.050, 0.042, 0.037)
EYE = (1.153, 0.055)


# ---------------------------------------------------------------- the picture

_view = np.load(HERE / "paint/pose.npz")
BONES = dict(zip(_view["names"], _view["bones"]))
SCREEN, CAMERA = _view["screen"], _view["eye"]
# The painter turned her head and her chest a little against the pose.
SHIFT = {"torso": np.array([-28.0, -14.0]), "hip": np.array([-5.0, -14.0])}
HEAD_SHIFT = np.array([[0.95627, 0.05818, 11.24], [-0.05818, 0.95627, 58.98]])


def picture(points, joint):
    """Rest points of one joint on the picture's pixels."""
    q = np.c_[np.atleast_2d(points), np.ones(len(np.atleast_2d(points)))] @ BONES[joint].T
    c = np.c_[q, np.ones(len(q))] @ SCREEN.T
    c = c[:, :2] / c[:, 3:]
    return np.c_[c, np.ones(len(c))] @ HEAD_SHIFT.T if joint == "head" else c + SHIFT.get(joint, 0)


def ray(pixel, joint):
    """Eye and direction of a pixel in a joint's rest space."""
    pixel = np.asarray(pixel, float)
    if joint == "head":
        pixel = np.linalg.solve(HEAD_SHIFT[:, :2], pixel - HEAD_SHIFT[:, 2])
    far = np.linalg.solve(SCREEN, np.r_[pixel * 0.9, 0.9, 0.9] / 0.9)
    far = far[:3] / far[3]
    turn, move = BONES[joint][:, :3], BONES[joint][:, 3]
    eye, far = np.linalg.solve(turn, CAMERA - move), np.linalg.solve(turn, far - move)
    way = far - eye
    return eye, way / np.linalg.norm(way)


def at_depth(pixel, joint, x):
    eye, way = ray(pixel, joint)
    return eye + way * (x - eye[0]) / way[0]


CRANIUM, ROUND = np.array([0.080, 1.160, MID]), np.array([0.196, 0.152, 0.150])


def on_head(pixel, lift):
    """Where a pixel meets the hair; a spot beside the head takes the nearest one."""
    eye, way = ray(pixel, "head")
    r = ROUND + lift
    o, w = (eye - CRANIUM) / r, way / r
    a, b, c = w @ w, o @ w, o @ o - 1
    root = b * b - a * c
    return eye + way * ((-b - np.sqrt(max(root, 0))) / a)


# Seen locks: pixels along the middle, half width in pixels, how far they stand off the head from root to tip.
FRONT = [
    ([(694, 398), (650, 408), (597, 430), (541, 465), (503, 495), (472, 530)], 23, (0.004, 0.030)),
    ([(640, 372), (575, 365), (520, 382), (457, 419), (400, 436), (370, 462), (380, 499)], 21, (0.010, 0.046)),
    ([(665, 392), (600, 402), (530, 432), (476, 456), (419, 495), (390, 541), (398, 595)], 22, (0.006, 0.044)),
    ([(560, 440), (505, 474), (453, 514), (423, 552), (423, 594), (444, 626)], 20, (0.012, 0.034)),
    ([(680, 412), (640, 432), (608, 462), (587, 488), (562, 510)], 13, (0.004, 0.022)),
    ([(686, 412), (672, 453), (650, 492), (634, 515)], 11, (0.004, 0.022)),
    ([(690, 408), (702, 438), (709, 476), (696, 508)], 11, (0.004, 0.022)),
    ([(692, 398), (722, 420), (735, 480), (715, 533), (672, 582)], 18, (0.006, 0.040)),
    ([(700, 380), (745, 420), (764, 480), (752, 545), (708, 595), (646, 657)], 19, (0.010, 0.056)),
    ([(716, 372), (764, 440), (778, 505), (757, 560), (724, 610), (703, 644)], 15, (0.014, 0.060)),
]
# The tied hair: pixels, half width, depth (x) from root to tip.
PONY = [
    ([(522, 240), (530, 185), (495, 134), (435, 124), (382, 150), (350, 200), (330, 240)], 30, (-0.03, -0.13)),
    ([(505, 235), (508, 185), (460, 152), (408, 166), (372, 208), (330, 238)], 25, (-0.00, -0.08)),
    ([(400, 190), (340, 208), (290, 208), (258, 188), (238, 154)], 13, (-0.10, -0.19)),
    ([(420, 205), (345, 212), (260, 213), (203, 250), (196, 325)], 17, (-0.06, -0.12)),
    ([(420, 228), (345, 245), (270, 262), (216, 315), (199, 385), (214, 455)], 19, (-0.07, -0.20)),
    ([(420, 240), (330, 285), (258, 345), (228, 415), (250, 478), (290, 482), (243, 505)], 21, (-0.05, -0.15)),
    ([(420, 255), (345, 325), (292, 385), (292, 432), (328, 455)], 17, (-0.08, -0.22)),
    ([(440, 262), (385, 330), (350, 385), (362, 430)], 17, (-0.06, -0.14)),
    ([(432, 232), (385, 285), (335, 350), (298, 398)], 20, (-0.02, -0.05)),
    ([(560, 252), (620, 200), (668, 182), (698, 206)], 14, (-0.06, -0.15)),
    ([(560, 256), (640, 222), (690, 236), (703, 286)], 15, (-0.05, -0.10)),
    ([(560, 262), (640, 250), (684, 285)], 13, (-0.08, -0.17)),
]
# What hangs behind them, in the paint of a seen one: row of PONY, shift.
BEHIND = [(0, (-0.085, -0.03, -0.02)), (4, (-0.10, 0.02, -0.05)), (5, (-0.12, -0.02, -0.07)), (7, (-0.12, 0.02, -0.06)), (10, (-0.09, -0.05, 0.02))]


def width_at(t, n=0.45):
    return np.interp(t, [0, 0.18, 0.6, 1], [n, 1, 0.86, 0.14])


def lock(g, name, path, half, pixels=None, steps=7, sides=4, flat=0.62, joint="head", across=(0.3, 0.2, 1.0), root=0.45):
    rows = spline(path, steps)
    t = np.linspace(0, 1, len(rows))
    size = half * width_at(t, root)
    g.add(name, ends(tube(np.column_stack([rows, size, size * flat]), sides, across, np.pi / 4 if sides == 4 else 0), False), {joint: 1} if isinstance(joint, str) else joint(rows))
    g.pieces[-1]["strip"] = pixels


METRE = 985.0  # pixels


def traced(pixels, lifts):
    return [on_head(p, np.interp(t, [0, 0.35, 1], [lifts[0] - 0.018, lifts[1] * 0.8, lifts[1]])) for p, t in zip(pixels, np.linspace(0, 1, len(pixels)))]


def crown(turn, rise, lift=0.0):
    turn, rise = np.asarray(turn, float), np.asarray(rise, float)
    r = ROUND + np.multiply.outer(np.asarray(lift, float), np.ones(3))
    return CRANIUM + np.stack([np.cos(rise) * np.cos(turn), np.sin(rise), np.cos(rise) * np.sin(turn)], -1) * r


def hairline(turn):
    a = np.degrees(abs((np.asarray(turn) + np.pi) % (2 * np.pi) - np.pi))
    return np.radians(np.interp(a, [0, 25, 48, 66, 85, 110, 180], [38, 35, 15, -14, -38, -58, -72]))


def hair(g, lod):
    n, m = ((16, 5), (8, 3), (6, 2))[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    low = hairline(turn)
    if lod:
        # Without its locks the shell carries their bulk.
        low = np.minimum(low, np.radians(26)) - np.radians(14) * (np.cos(turn) < 0.5)
    bulk = (0, 0.026, 0.030)[lod]
    rows = [crown(turn, low + (np.pi / 2 - low) * t, bulk * (1 - 0.5 * t) + (0.004 * np.sin(turn * 7) * (1 - t) if not lod else 0)) for t in np.linspace(0, 1, m + 1)[:-1]]
    rows.append(crown(turn, np.full(n, np.pi / 2), bulk * 0.5))
    inner = crown(turn, low + 0.06, -0.05)
    g.add("scalp", np.array(rows) if lod else np.array([inner, *rows]), {"head": 1}, away=CRANIUM - [0, 0.05, 0])
    if lod:
        # Tied hair as thick bundles, and the long sides.
        for i, half in ((0, 0.088), (5, 0.066), (10, 0.044)) if lod == 1 else ((0, 0.098), (5, 0.072)):
            pixels, _, (a, b) = PONY[i]
            b -= (0.02, 0.08)[lod - 1]
            path = [at_depth(p, "head", a + (b - a) * t) for p, t in zip(pixels, np.linspace(0, 1, len(pixels)))]
            path.insert(0, CRANIUM + (path[0] - CRANIUM) * 0.55)
            lock(g, "pony", path, half, steps=4 if lod == 1 else 3, sides=3, flat=0.9, root=0.7)
        if lod == 1:
            for i in (2, 8):
                pixels, half, lifts = FRONT[i]
                lock(g, "lock", traced(pixels, lifts), 0.036, steps=4, sides=3, flat=0.7, root=0.6)
        return
    for pixels, half, lifts in FRONT:
        lock(g, "lock", traced(pixels, lifts), half / METRE * 1.05, pixels, steps=min(len(pixels) + 1, 7))
    for i, (pixels, half, (a, b)) in enumerate(PONY):
        path = [at_depth(p, "head", a + (b - a) * t) for p, t in zip(pixels, np.linspace(0, 1, len(pixels)))]
        lock(g, "pony", path, half / METRE * 1.1, pixels, steps=min(len(pixels) + 1, 7), flat=0.8, root=0.7)
        for j, shift in BEHIND:
            if i == j:
                lock(g, "pony", np.array(path) + shift, half / METRE * 1.3, pixels, steps=5, flat=0.9, root=0.7)
    # Sides and back: from the crown down to the nape and the shoulders.
    for i, (a0, a1, low, lift, out) in enumerate([
        (62, 88, -52, 0.030, (0.01, -0.050, 0.012)), (80, 108, -44, 0.034, (0.004, -0.062, 0.020)), (100, 128, -52, 0.030, (-0.02, -0.050, 0.016)), (122, 150, -46, 0.034, (-0.026, -0.060, 0.004)),
        (146, 172, -56, 0.030, (-0.024, -0.055, 0.0)), (168, 190, -48, 0.034, (-0.026, -0.060, 0.0)), (192, 212, -56, 0.030, (-0.024, -0.050, 0.0)), (216, 232, -46, 0.034, (-0.024, -0.060, -0.006)),
        (240, 254, -52, 0.030, (-0.012, -0.055, -0.016)), (262, 276, -44, 0.032, (0.006, -0.062, -0.018)),
    ]):
        path = [crown(np.radians(a0 + (a1 - a0) * t), np.radians(64 + (low - 64) * t), lift * np.sin(np.pi * min(0.15 + 0.65 * t, 1)) - 0.034 * (1 - t) ** 4) for t in np.linspace(0, 1, 4)]
        path.append(path[-1] + np.array(out))
        lock(g, "mane", path, 0.041, FRONT[(1, 2, 8)[i % 3]][0], steps=5, flat=0.34, across=(-np.sin(np.radians(a1)), 0, np.cos(np.radians(a1))), root=0.6)
    # Two red ties and the stiff red strand on the crown.
    for pixels, x, r in (([(470, 222), (420, 246)], -0.03, 0.036), ([(498, 262), (548, 242)], -0.03, 0.034)):
        a, b = (at_depth(p, "head", x) for p in pixels)
        way = (b - a) / np.linalg.norm(b - a)
        middle = (a + b) / 2
        side = np.cross(way, [1.0, 0, 0])
        rows = [(*(middle + side * k), r * w, r * w) for k, w in ((-0.017, 0.92), (-0.006, 1.08), (0.008, 1.08), (0.018, 0.92))]
        g.add("tie", ends(tube(rows, 6, way)), {"head": 1})
    base = on_head((580, 272), -0.014)
    lock(g, "horn", [base, *(at_depth(p, "head", base[0] - x) for p, x in (((594, 246), 0.004), ((592, 222), 0.010), ((580, 206), 0.002)))], 0.011, steps=5, flat=0.9, root=1.2)


def tail(g, lod):
    """The long hair down her back, bound once at the shoulder blades."""
    if lod:
        rows = [(-0.03, 0.985, 0, 0.075, 0.05), (-0.150, 0.80, 0, 0.125, 0.065), (-0.165, 0.62, 0, 0.11, 0.055), (-0.10, 0.50, 0, 0.03, 0.02)]
        rows = rows if lod == 1 else [rows[0], rows[1], rows[3]]
        g.add("nape", ends(tube(rows, 4 if lod == 1 else 3, (0, 0, 1)), False), {"torso": 1})
        return
    down = lambda rows: {"torso": smooth(0.44, 0.62, rows[:, 1]), "hip": 1 - smooth(0.44, 0.62, rows[:, 1])}
    joint = lambda rows: {k: np.r_[v, v[-1:]] for k, v in down(rows).items()}
    for i, (z0, z1, z2, back, low, half) in enumerate([(-0.055, -0.095, -0.070, 0.0, 0.53, 0.052), (0.0, -0.035, -0.045, -0.034, 0.49, 0.056), (0.03, 0.035, 0.020, -0.040, 0.51, 0.056), (0.06, 0.105, 0.085, -0.004, 0.52, 0.052), (0.075, 0.150, 0.125, 0.026, 0.56, 0.034), (-0.075, -0.145, -0.115, 0.026, 0.58, 0.034)]):
        path = [(-0.015, 1.02, z0), (-0.075 + back * 0.6, 0.945, z0 * 1.2), (-0.135 + back, 0.82, z1), (-0.155 + back, 0.70, z1 * 0.94), (-0.15 + back, 0.60, (z1 + z2) / 2), (-0.125 + back * 0.6, low, z2)]
        lock(g, "nape", path, half, FRONT[(1, 2, 8)[i % 3]][0], steps=7, flat=0.7, joint=joint, across=(0, 0, 1), root=0.7)


# ---------------------------------------------------------------- head

SKULL = [  # y, back, front, half width
    (0.982, 0.06, 0.232, 0.030), (0.993, 0.02, 0.258, 0.046), (1.008, -0.01, 0.268, 0.058), (1.022, -0.02, 0.268, 0.067), (1.037, -0.03, 0.264, 0.075), (1.052, -0.04, 0.262, 0.082), (1.067, -0.05, 0.262, 0.088),
    (1.082, -0.05, 0.264, 0.093), (1.098, -0.06, 0.264, 0.098), (1.115, -0.06, 0.260, 0.103), (1.133, -0.06, 0.255, 0.107), (1.153, -0.06, 0.252, 0.110), (1.175, -0.06, 0.254, 0.112), (1.205, -0.06, 0.250, 0.112), (1.250, -0.04, 0.222, 0.100),
]


def head(g, lod):
    rows = np.array(SKULL)
    if lod:
        rows = rows[[0, 3, 10, 14]] if lod == 1 else rows[[0, 9, 14]]
        turn = np.radians([0, 42, 100, 180, 260, 318] if lod == 1 else [40, 130, 230, 320])
    else:
        turn = np.radians([0, 6, 12, 19, 27, 36, 46, 58, 76, 110])
        turn = np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        mid = back + (front - back) * 0.45
        x = mid + np.where(c > 0, abs(c) ** 0.84 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.88
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            x = x + 0.022 * bump(0, 1.122, 0.0135, 0.0125) + 0.010 * bump(0, 1.146, 0.010, 0.020) + 0.007 * bump(0.013, 1.116, 0.008, 0.009)
            x += 0.010 * bump(0.036, 1.181, 0.032, 0.012) + 0.008 * bump(0.072, 1.108, 0.026, 0.024)
            x -= 0.011 * bump(EYE[1], EYE[0], 0.028, 0.0145)
            ring = np.hypot(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            x += face * (0.008 * np.exp(-(((ring - 1.08) / 0.2) ** 2)) - 0.045 * smooth(0.98, 0.5, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z + MID]))
    grid = np.array(grid)
    g.add("head", ends(grid, True, lod == 0), {"head": 1})
    if lod:
        return
    skin = grid.reshape(-1, 3)
    skin = (skin - [0, 0, MID])[skin[:, 0] > 0.12]
    # Bare teeth behind the lips.
    u = np.linspace(-0.82, 0.82, 9)
    bow = np.sqrt(1 - u**2)
    for way in (1, -1):
        root = MOUTH[0] + way * MOUTH[2] * 0.93 * bow
        lip = lofts.on_face(skin, np.full(9, MOUTH[0] + way * MOUTH[2] * 1.05), u * MOUTH[1] * 0.9)
        long = (0.0165 if way > 0 else 0.0135) * (0.72 + 0.28 * bow)
        rows = [np.column_stack([lip - 0.006 - 0.012 * u**2 - k, root - way * long * t, u * MOUTH[1] * 0.95 + MID]) for t, k in ((-0.15, 0.002), (1, 0.005))]
        g.add("teeth", np.array(rows), {"head": 1}, closed=False, away=(-0.2, MOUTH[0], 0))
    a = np.linspace(-1, 1, 5)
    rows = [np.column_stack([np.full(5, x), y + 0.004 * (1 - a**2), a * w + MID]) for x, y, w in ((0.205, 1.030, 0.024), (0.228, 1.034, 0.025), (0.244, 1.028, 0.018), (0.247, 1.020, 0.010))]
    g.add("tongue", np.array(rows), {"head": 1}, closed=False, away=(0.2, 0.9, MID))


# ---------------------------------------------------------------- blouse and skirt

SHIRT = np.array([  # y, back, front, half width
    (0.592, -0.050, 0.150, 0.146), (0.606, -0.062, 0.164, 0.160), (0.632, -0.062, 0.160, 0.155), (0.690, -0.066, 0.172, 0.152), (0.750, -0.068, 0.186, 0.154), (0.810, -0.068, 0.194, 0.157), (0.860, -0.064, 0.192, 0.158),
    (0.905, -0.054, 0.180, 0.150), (0.940, -0.040, 0.158, 0.128), (0.966, -0.024, 0.128, 0.098), (0.986, -0.008, 0.106, 0.072),
])


def trunk(turn, y, off=0.0):
    back, front, wide = (np.interp(y, SHIRT[:, 0], SHIRT[:, k]) for k in (1, 2, 3))
    c, s = np.cos(turn), np.sin(turn)
    x = (back + front) / 2 + ((front - back) / 2 + off) * np.sign(c) * abs(c) ** 0.9
    return np.stack([x, np.broadcast_to(y, np.shape(x)), (wide + off) * np.sign(s) * abs(s) ** 0.9], -1)


def on_shirt(y, z, off=0.0):
    a = np.linspace(-1.5, 1.5, 121)
    out = []
    for yy, zz in zip(np.atleast_1d(y), np.atleast_1d(z)):
        p = trunk(a, float(yy), off)
        out.append([np.interp(zz, p[:, 2], p[:, 0]), yy, zz])
    return np.array(out)


def shirt_weights(grid):
    t = smooth(0.58, 0.74, grid[:, :, 1])
    return {"torso": t, "hip": 1 - t}


def shirt(g, lod):
    n = (18, 7, 5)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    ys = SHIRT[:, 0] if not lod else SHIRT[[1, 6, 10], 0]
    grid = np.array([trunk(turn, float(y)) for y in ys])
    if not lod:
        k = smooth(0.70, 0.60, grid[:, :, 1])
        grid[:, :, 0] += 0.006 * np.sin(turn * 7 + 1)[None] * k
        grid[0, :, 1] += 0.006 * np.sin(turn * 5) + 0.004 * np.sin(turn * 11)
        # The blouse turns in under its hem.
        grid = np.array([grid[0] * [0.86, 1, 0.86] + [0.007, 0.012, 0], *grid])
    g.add("shirt", grid, shirt_weights(grid))
    if lod:
        return
    # A wide flat collar with two points.
    for s in (-1, 1):
        t = np.linspace(0, 1, 7)
        inner_y, inner_z = 0.978 - 0.082 * t**1.2, np.interp(t, [0, 0.5, 1], [0.076, 0.052, 0.004])
        outer_y, outer_z = np.interp(t, [0, 0.35, 0.72, 1], [0.936, 0.890, 0.836, 0.880]), np.interp(t, [0, 0.35, 0.72, 1], [0.128, 0.112, 0.060, 0.008])
        rows = []
        for k, lift in ((0.0, 0.002), (0.06, 0.012), (0.55, 0.012), (1.0, 0.008), (1.02, -0.003)):
            rows.append(on_shirt(inner_y + (outer_y - inner_y) * k, s * (inner_z + (outer_z - inner_z) * k), lift))
        g.add("collar", np.array(rows), {"torso": 1}, closed=False, away=(-0.3, 0.86, 0))
    a = np.radians(np.linspace(-100, 100, 9))
    ring = lambda r, y, w: np.column_stack([0.049 - np.cos(a) * r, np.full(9, y), np.sin(a) * w])
    g.add("collar", np.array([ring(0.052, 0.965, 0.066), ring(0.060, 1.000, 0.074), ring(0.076, 0.996, 0.088), ring(0.106, 0.945, 0.126), ring(0.100, 0.938, 0.124)]), {"torso": 1}, closed=False, away=(0.05, 0.93, 0))
    bow(g)


def bow(g):
    """Silk ribbon: two loops, two tails, a knot."""
    knot = on_shirt(0.826, 0.0, 0.026)[0]
    for s, y1, reach in ((1, -0.030, 0.100), (-1, -0.034, 0.096)):
        rows = []
        for t, wide, deep in ((0, 0.012, 0.010), (0.3, 0.034, 0.017), (0.72, 0.049, 0.019), (1.0, 0.044, 0.009)):
            y, z = knot[1] + y1 * t, s * reach * t
            rows.append((*(on_shirt(y, z, 0.021)[0]), wide, deep))
        g.add("bow", ends(tube(rows, 6, (0, 1, 0), 0), False), {"torso": 1})
        g.pieces[-1]["strip"] = f"loop{SIDE[s]}"
    for s, z1, y1, half in ((1, 0.044, 0.622, 0.034), (-1, -0.036, 0.640, 0.030)):
        t = np.linspace(0, 1, 5)
        path = np.array([on_shirt(knot[1] + (y1 - knot[1]) * k, z1 * k, 0.012 + 0.006 * np.sin(3 * k))[0] for k in t])
        w = half * np.interp(t, [0, 0.25, 1], [0.35, 0.75, 1.15])
        left, right = path - np.column_stack([0 * w, 0 * w, w]), path + np.column_stack([0 * w, 0 * w, w])
        middle = path + [0.007, 0, 0]
        right[-1, 1] -= 0.012 * s
        left[-1, 1] += 0.012 * s
        middle[-1, 1] += 0.022
        grid = np.stack([left, middle, right], 1)
        g.add("bow", grid, {"torso": np.ones(len(grid))}, closed=False, away=(-0.3, 0.74, 0))
        g.pieces[-1]["strip"] = f"tail{SIDE[s]}"
    rows = [(*(knot + [0, k, 0]), w, w * 0.75) for k, w in ((-0.020, 0.012), (-0.010, 0.0195), (0.010, 0.0195), (0.020, 0.012))]
    g.add("knot", ends(tube(rows, 7, (0, 0, 1))), {"torso": 1})


SKIRT = np.array([  # y, back, front, half width
    (0.630, -0.045, 0.138, 0.134), (0.598, -0.062, 0.156, 0.152), (0.545, -0.100, 0.186, 0.196), (0.485, -0.142, 0.216, 0.242), (0.440, -0.162, 0.230, 0.262),
])


def skirt_weights(p):
    y, z = p[:, :, 1], p[:, :, 2]
    leg = 0.66 * smooth(0.56, 0.42, y) * smooth(0.0, 0.10, abs(z))
    return {"hip": 1 - leg, "legR": leg * (z > 0), "legL": leg * (z <= 0)}


def skirt(g, lod):
    n = (40, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    c, s = np.cos(turn), np.sin(turn)
    rows = SKIRT if not lod else SKIRT[[1, 4]]
    grid = []
    for y, back, front, wide in rows:
        t = (0.63 - y) / 0.19
        fold = 1 + (0.040 * t * np.where(np.arange(n) % 2, 1, -1) if not lod else 0)
        hem = (0.010 * np.sin(turn * 7 + 1) + 0.008 * np.sin(turn * 17)) * (t > 0.9) * (lod == 0)
        grid.append(np.column_stack([(back + front) / 2 + c * (front - back) / 2 * fold, y + hem, s * wide * fold]))
    grid = np.array(grid)
    g.add("skirt", grid, skirt_weights(grid))
    if lod == 0:
        inner = np.array([grid[-1] * [0.985, 1, 0.985], grid[2] * [0.9, 1, 0.9]])[:, ::2]
        g.add("lining", inner, skirt_weights(inner), inside=True)
        a, b = oval(7)
        g.add("seat", ends(np.array([np.column_stack([0.02 + a * w, np.full(7, y), b * d]) for y, w, d in ((0.445, 0.04, 0.05), (0.465, 0.085, 0.125), (0.50, 0.095, 0.15), (0.58, 0.075, 0.115))]), True, False), {"hip": 1})


def sleeve(g, s, lod):
    side = SIDE[s]
    down = BEND[s] - SHOULDER[s]
    rows = np.array([
        (0.046, 0.925, 0.085, 0.052, 0.040), (0.046, 0.915, 0.125, 0.070, 0.050), (0.047, 0.870, 0.163, 0.078, 0.056), (0.049, 0.810, 0.195, 0.080, 0.060),
        (0.052, 0.750, 0.228, 0.078, 0.060), (0.052, 0.742, 0.232, 0.088, 0.070), (0.053, 0.716, 0.247, 0.087, 0.069), (0.053, 0.712, 0.249, 0.072, 0.055), (0.052, 0.76, 0.225, 0.050, 0.042),
    ])
    pull = np.array([0.02, 0.28, 0.64, 0.94, 1, 1, 1, 1, 1])
    if lod:
        keep = [1, 6]
        rows, pull = rows[keep], pull[keep]
    n = (10, 4, 4)[lod]
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if not lod:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(2, 8):
            grid[i] += (grid[i] - grid[i].mean(0)) * (0.040 * np.sin(3 * t + 1.7 * i + s))[:, None]
        # Torn hem of the turned cuff.
        for i in (6, 7):
            grid[i] += np.multiply.outer(0.013 * np.sin(5 * t + s) + 0.008 * np.sin(2 * t), down / np.linalg.norm(down))
    else:
        grid, pull = ends(grid, False), np.r_[pull, 1]
    g.add("sleeve", grid, {"torso": 1 - pull, "arm" + side: pull})


def neck(g, lod):
    n = (8, 5, 3)[lod]
    c, s = oval(n)
    rows = [(0.930, 0.040, 0.060, 0.062), (0.965, 0.046, 0.050, 0.052), (0.995, 0.056, 0.047, 0.048), (1.030, 0.068, 0.052, 0.052)]
    up = np.array([0, 0.2, 0.7, 1])
    if lod:
        rows, up = rows[::3], up[::3]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y), s * b]) for y, x, a, b in rows]), {"torso": 1 - up, "head": up})
    if not lod:
        stub(g, np.array([0.048, 0.970, 0]), np.array([0.1, 1.0, 0]), 0.042, "torso")


# ---------------------------------------------------------------- limbs

def arm(g, s, lod):
    side = SIDE[s]
    down, on = BEND[s] - SHOULDER[s], FIST[s] - BEND[s]
    path = [SHOULDER[s] + down * t for t in (0.30, 0.55, 0.75, 0.90)] + [BEND[s] + on * t for t in (0.10, 0.55, 1.0)]
    size = [0.047, 0.045, 0.042, 0.040, 0.037, 0.032, 0.025]
    fore = np.array([0, 0, 0.04, 0.22, 0.55, 0.76, 0.05])
    palm = np.array([0, 0, 0, 0, 0.04, 0.20, 0.95])
    rows = np.column_stack([np.array(path), size, np.array(size) * 0.92])
    if lod:
        keep = [1, 6]
        rows, fore, palm = rows[keep], fore[keep], palm[keep]
    n = (8, 4, 3)[lod]
    g.add("arm", tube(rows, n, (1, 0.3, 0), np.pi / 4), {"arm" + side: 1 - fore - palm, "foreArm" + side: fore, "hand" + side: palm})
    if not lod:
        stub(g, BEND[s] + on * 0.74, on, 0.0215, "foreArm" + side)
        stub(g, SHOULDER[s] + down * 0.86, down, 0.030, "arm" + side)
    hand(g, s, lod)


def stub(g, middle, way, radius, joint):
    """The raw end inside a limb. A cut folds the skin away behind it."""
    way = way / np.linalg.norm(way)
    row = np.array([[*(middle - way * 0.004), radius, radius]] * 2)
    row[1, :3] += way * 0.008
    ring = tube(row, 6, (1, 0.3, 0))[0]
    g.add("stub", np.array([ring, np.tile(middle + way * 0.010, (6, 1))]), {joint: 1}, away=middle - way * 0.05)


def hand(g, s, lod):
    """A crooked claw reaching ahead and out: palm, four fingers, thumb."""
    joint = {"hand" + SIDE[s]: 1}
    d = np.array([0.66, -0.12, 0.74 * s])  # along the fingers
    d /= np.linalg.norm(d)
    b = np.array([0.10, -1.0, 0.0])  # out of the palm
    b -= d * (b @ d)
    b /= np.linalg.norm(b)
    a = np.cross(b, d) * s  # towards the thumb
    if a[2] * s > 0:
        a = -a
    at = lambda along, beside, out: FIST[s] + d * along + a * beside + b * out
    if lod:
        rows = [(*at(-0.015, 0, 0), 0.030, 0.026), (*at(0.055, 0, 0.0), 0.042, 0.022), (*at(0.115, 0, 0.040), 0.026, 0.012)]
        g.add("hand", ends(tube(rows if lod == 1 else [rows[0], rows[2]], 4 if lod == 1 else 3, a, np.pi / 4), False), joint)
        return
    rows = [(*at(-0.026, 0, 0), 0.031, 0.029), (*at(0.004, 0.001, 0), 0.035, 0.028), (*at(0.032, 0.001, -0.002), 0.041, 0.023), (*at(0.054, 0, 0), 0.040, 0.018)]
    g.add("hand", ends(tube(rows, 8, a, power=2.4)), joint)
    for beside, length, spread, curl, r in ((0.030, 0.072, 0.30, 1.0, 0.0125), (0.0095, 0.078, 0.08, 1.15, 0.0130), (-0.0115, 0.074, -0.12, 0.95, 0.0125), (-0.030, 0.062, -0.34, 1.2, 0.0112)):
        path = [at(0.040, beside, -0.002), at(0.040 + length * 0.42, beside + spread * length * 0.42, -0.012), at(0.040 + length * 0.78, beside + spread * length * 0.8, 0.004 + 0.016 * curl), at(0.040 + length * 0.80, beside + spread * length * 0.92, 0.020 + 0.030 * curl)]
        rows = np.column_stack([np.array(path), [r, r * 1.08, r * 0.98, r * 0.62], [r, r * 1.02, r * 0.92, r * 0.5]])
        g.add("finger", ends(tube(rows, 4, a, 0.785), False), joint)
    path = [at(0.006, 0.022, 0.006), at(0.026, 0.050, 0.020), at(0.050, 0.060, 0.034), at(0.070, 0.052, 0.050)]
    rows = np.column_stack([np.array(path), [0.016, 0.0150, 0.0130, 0.0075], [0.0145, 0.0140, 0.0120, 0.0065]])
    g.add("finger", ends(tube(rows, 4, b, 0.785), False), joint)


LEG = np.array([  # x, y, z, half depth, half width
    (0.020, 0.530, 0.085, 0.066, 0.064), (0.012, 0.470, 0.124, 0.076, 0.072), (0.012, 0.400, 0.150, 0.071, 0.067), (0.016, 0.340, 0.166, 0.064, 0.060), (0.022, 0.290, 0.178, 0.063, 0.058), (0.012, 0.248, 0.187, 0.058, 0.054),
    (-0.004, 0.212, 0.194, 0.052, 0.050), (-0.014, 0.170, 0.198, 0.046, 0.045),
])
SOCK = np.array([
    (-0.004, 0.196, 0.195, 0.049, 0.047), (-0.003, 0.212, 0.194, 0.060, 0.057), (-0.004, 0.204, 0.195, 0.067, 0.064), (-0.010, 0.180, 0.197, 0.064, 0.061), (-0.014, 0.170, 0.198, 0.054, 0.052), (-0.022, 0.135, 0.200, 0.056, 0.053), (-0.026, 0.095, 0.201, 0.058, 0.054),
])


def below(y, side):
    """Weights down the leg: the joint sits low, just above the sock's roll."""
    hip, low, foot = 0.5 * smooth(0.44, 0.56, y), smooth(0.285, 0.165, y), smooth(0.165, 0.11, y)
    return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: low * (1 - foot), "foot" + side: low * foot}


def leg(g, s, lod):
    side = SIDE[s]
    rows = LEG if not lod else LEG[[1, 4, 7]] if lod == 1 else np.array([LEG[1], (-0.024, 0.100, 0.201, 0.058, 0.056)])
    grid = tube(rows * [1, 1, s, 1, 1], (9, 4, 3)[lod], (1, 0, 0))
    g.add("leg", grid, below(rows[:, 1], side))
    if not lod:
        stub(g, np.array([0.012, 0.250, 0.187 * s]), np.array([0, -1.0, 0.2 * s]), 0.052, "leg" + side)
    if lod < 2:
        rows = SOCK if not lod else SOCK[[2, 6]]
        g.add("sock", tube(rows * [1, 1, s, 1, 1], 9 if not lod else 5, (1, 0, 0)), below(np.minimum(rows[:, 1], 0.205), side))
    shoe(g, s, lod)


FOOT = {1: np.array([-0.023, 0, 0.202]), -1: np.array([0.003, 0, -0.202])}


def shoe_ring(s, n, y, back, toe, half, lift=0.0, start=0.0, power=2.6):
    c, z = oval(n, power, start)
    along = (toe + back) / 2 + c * (toe - back) / 2
    width = half * (0.84 + 0.20 * smooth(-0.04, 0.09, along))
    q = FOOT[s] + np.multiply.outer(along, [0.988, 0, 0.155 * s]) + np.multiply.outer(z * width, [-0.155 * s, 0, 0.988])
    q[:, 1] = y + lift * smooth(-0.2, 1, c)
    return q


def shoe(g, s, lod):
    joint = {"foot" + SIDE[s]: 1}
    ring = lambda *a, **k: shoe_ring(s, *a, **k)
    if lod:
        n = 5 if lod == 1 else 4
        k = np.pi / n
        toe = (0.185, 0.215)[lod - 1]
        rows = [ring(n, 0, -0.118, toe, 0.088, start=k), ring(n, 0.085, -0.115, toe - 0.004, 0.086, start=k), ring(n, 0.150, -0.10, 0.035, 0.060, start=k)]
        g.add("shoe", ends(np.array(rows if lod == 1 else rows[::2]), True, True), joint)
        return
    n = 12
    sole = [ring(n, 0.0, -0.120, 0.180, 0.086, 0.006), ring(n, 0.037, -0.123, 0.186, 0.090, 0.002), ring(n, 0.040, -0.112, 0.174, 0.080)]
    g.add("sole", ends(np.array(sole), True, False), joint)
    upper = [ring(n, 0.034, -0.114, 0.177, 0.082), ring(n, 0.066, -0.117, 0.182, 0.086, 0.004), ring(n, 0.094, -0.116, 0.166, 0.082, 0.008), ring(n, 0.112, -0.114, 0.128, 0.074, 0.012), ring(n, 0.126, -0.112, 0.074, 0.066, 0.006),
             ring(n, 0.150, -0.094, 0.034, 0.061, -0.012), ring(n, 0.148, -0.083, 0.024, 0.053, -0.012), ring(n, 0.110, -0.076, 0.020, 0.048)]
    g.add("shoe", np.array(upper), joint)
    # The strap over the instep.
    t = np.linspace(-1.25, 1.25, 8)
    way, across, up = np.array([0.988, 0, 0.155 * s]), np.array([-0.155 * s, 0, 0.988]), np.array([0, 1.0, 0])
    rows = []
    for k, off in ((-1, 0.0), (-0.8, 0.012), (0.8, 0.012), (1, 0.0)):
        rows.append(np.array([FOOT[s] + way * (0.058 + 0.015 * k - 0.02 * (1 - np.cos(a))) + across * np.sin(a) * (0.076 + off) + up * (0.080 + np.cos(a) * (0.062 + off) - 0.012 * k) for a in t]))
    g.add("strap", np.array(rows), joint, closed=False, away=FOOT[s] + [0.05, 0.06, 0])


def sculpt(lod):
    lofts.DENSITY.clear()
    lofts.DENSITY.update(DENSITY)
    g = lofts.Body()
    head(g, lod)
    hair(g, lod)
    tail(g, lod)
    if lod < 2:
        neck(g, lod)
    shirt(g, lod)
    skirt(g, lod)
    for s in (1, -1):
        sleeve(g, s, lod)
        arm(g, s, lod)
        leg(g, s, lod)
    return g


if __name__ == "__main__":
    for lod in range(3):
        g = sculpt(lod)
        count = {}
        for p in g.pieces:
            count[p["name"]] = count.get(p["name"], 0) + len(p["faces"])
        print(lod, sum(count.values()), count)
