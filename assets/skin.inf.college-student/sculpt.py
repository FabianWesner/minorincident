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
DENSITY = {"head": 2.5, "teeth": 2.0, "tongue": 0.8, "neck": 0.8, "hand": 1.3, "finger": 1.3, "collar": 2.2, "bow": 1.5, "knot": 1.3, "lock": 0.85, "pony": 0.75, "mane": 0.6, "nape": 0.55, "scalp": 0.9,
           "tie": 0.9, "horn": 0.8, "lining": 0.25, "seat": 0.3, "stub": 0.3, "sock": 1.1, "shoe": 1.25, "strap": 1.2, "sole": 0.7, "skirt": 1.1, "sleeve": 1.1, "leg": 1.0, "arm": 1.0}

MID = 0.016  # her face's middle
SHOULDER = {1: np.array([0.041, 0.818, 0.169]), -1: np.array([0.064, 0.789, -0.166])}
ELBOW = {1: np.array([0.026, 0.627, 0.361]), -1: np.array([0.062, 0.617, -0.340])}
WRIST = {1: np.array([0.078, 0.560, 0.365]), -1: np.array([0.075, 0.561, -0.368])}
# Her drawn elbow and wrist reach higher and further ahead than the pivots, as in the picture.
BEND = {s: ELBOW[s] + [0.010, 0.035, -0.030 * s] for s in (1, -1)}
FIST = {s: WRIST[s] + [0.045, 0.075, 0.0] for s in (1, -1)}
SIDE = {1: "R", -1: "L"}
MOUTH = (1.048, 0.052, 0.037)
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
    ([(692, 398), (730, 424), (752, 480), (742, 540), (708, 592)], 18, (0.006, 0.026)),
    ([(700, 380), (736, 424), (746, 484), (733, 548), (706, 604), (680, 648)], 20, (0.010, 0.022)),
    ([(716, 372), (746, 440), (756, 505), (742, 562), (720, 612), (710, 646)], 15, (0.012, 0.028)),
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
BEHIND = [(0, (-0.070, -0.03, -0.02))]


def width_at(t, n=0.45):
    return np.interp(t, [0, 0.2, 0.52, 0.74, 0.90, 1], [n, 1, 0.94, 0.66, 0.28, 0.01])


def lock(g, name, path, half, pixels=None, steps=7, sides=5, flat=0.62, joint="head", across=(0.3, 0.2, 1.0), root=0.45):
    """A tapering strand. On the head it lies flat; free ones carry their frame along the curl, so no bend pinches it."""
    if steps:
        # Rows lie closer where the lock thins out; it ends in a point.
        t = 1 - (1 - np.linspace(0, 1, steps)) ** 1.25
        rows = spline(path, 41)
        rows = np.stack([np.interp(t, np.linspace(0, 1, 41), rows[:, k]) for k in range(3)], 1)
    else:
        rows, t = np.array(path, float), np.linspace(0, 1, len(path))
    way = np.gradient(rows, axis=0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    side = np.cross(way, rows - CRANIUM) if name == "lock" else np.tile(np.asarray(across, float), (len(rows), 1))
    for i in range(len(rows)):
        if i and name != "lock":
            side[i] = side[i - 1]
        side[i] -= way[i] * (side[i] @ way[i])
        side[i] /= np.linalg.norm(side[i])
    c, s = oval(sides)
    size = (half * width_at(t, root))[:, None, None]
    grid = rows[:, None] + size * (c[:, None] * side[:, None] + flat * s[:, None] * np.cross(way, side)[:, None])
    grid[-1] = rows[-1]
    g.add(name, grid, {joint: 1} if isinstance(joint, str) else joint(rows))
    g.pieces[-1]["strip"] = pixels


def tied(row):
    """A traced strand of the tied hair: it swings back and rolls in again at its tip."""
    pixels, _, (a, b) = PONY[row]
    return [at_depth(p, "head", a + (b - a) * np.sin(2.1 * t)) for p, t in zip(pixels, np.linspace(0, 1, len(pixels)))]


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
    n, m = ((18, 5), (8, 3), (6, 2))[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    low = hairline(turn)
    if lod:
        # Without its locks the shell carries their bulk.
        low = np.minimum(low, np.radians(26)) - np.radians(14) * (np.cos(turn) < 0.5)
    bulk = (0.006, 0.034, 0.046)[lod]
    rows = [crown(turn, low + (np.pi / 2 - low) * t, bulk * (1 - 0.5 * t) + (0.005 * np.sin(turn * 5 + 1) * np.sin(np.pi * t) if not lod else 0)) for t in np.linspace(0, 1, m + 1)[:-1]]
    rows.append(crown(turn, np.full(n, np.pi / 2), bulk * 0.5))
    inner = crown(turn, low + 0.06, -0.05)
    g.add("scalp", np.array(rows) if lod else np.array([inner, *rows]), {"head": 1}, away=CRANIUM - [0, 0.05, 0])
    if lod == 1:
        # The arch over the crown, three thick strands that fall from it, the tuft on her left: all rise out of the skull at the band.
        band = at_depth((500, 222), "head", -0.045)
        for row, wide, steps, sides in ((0, 2.3, 5, 4), (3, 2.2, 4, 3), (4, 2.4, 4, 3), (5, 2.3, 4, 3), (9, 2.6, 3, 3)):
            lock(g, "pony", [CRANIUM + (band - CRANIUM) * 0.76, band, *tied(row)[1:]], PONY[row][1] / METRE * wide, steps=steps, sides=sides, flat=0.8, root=0.7)
    if lod:
        if lod == 2:
            # Tied hair as one full crest: from the tuft on her left over the crown and down on her right.
            crest = [((692, 268), -0.10), ((606, 246), -0.05), ((515, 206), -0.03), ((408, 200), -0.06), ((306, 262), -0.12), ((238, 360), -0.20), ((246, 474), -0.27)]
            rows = spline([at_depth(p, "head", x) for p, x in crest], 4) - [0, 0.055, 0]
            wide = 0.112 * np.interp(np.linspace(0, 1, 4), [0, 0.16, 0.34, 0.55, 0.8, 1], [0.10, 0.50, 1, 1, 0.72, 0.12])
            g.add("pony", ends(tube(np.column_stack([rows, wide, wide * 1.1]), 3, (0, 0.4, 1.0), 0.6)), {"head": 1})
        if lod == 1:
            for i in (2, 8):
                pixels, half, lifts = FRONT[i]
                lock(g, "lock", traced(pixels, lifts), 0.036, steps=3, sides=3, flat=0.7, root=0.6)
        return
    for pixels, half, lifts in FRONT:
        lock(g, "lock", traced(pixels, lifts), half / METRE * 1.12, pixels, steps=min(len(pixels) + (3 if half > 14 else 2), 8), sides=5 if half > 19 else 4, flat=0.62)
    for i, (pixels, half, _) in enumerate(PONY):
        path = tied(i)
        lock(g, "pony", path, half / METRE * 1.42, pixels, steps=10 if i < 2 else min(len(pixels) + 3, 8), sides=7 if i < 2 else 6, flat=0.94, root=0.62)
        for j, shift in BEHIND:
            if i == j:
                lock(g, "pony", np.array(path) + shift, half / METRE * 1.7, pixels, steps=6, sides=6, flat=1.0, root=0.62)
    # Sides and back: loose ends that leave the combed crown at the ears and the nape.
    for i, (a0, a1, low, lift, out) in enumerate([
        (62, 80, -62, 0.022, (0.01, -0.050, 0.010)), (86, 106, -42, 0.028, (0.004, -0.058, 0.018)), (106, 130, -54, 0.022, (-0.02, -0.050, 0.014)), (130, 154, -46, 0.028, (-0.026, -0.055, 0.004)),
        (158, 178, -58, 0.022, (-0.024, -0.050, 0.0)), (186, 204, -50, 0.028, (-0.026, -0.055, 0.0)), (216, 234, -56, 0.024, (-0.020, -0.052, -0.006)), (262, 278, -60, 0.028, (-0.004, -0.058, -0.016)),
    ]):
        path = [crown(np.radians(a0 + (a1 - a0) * t), np.radians(24 + (low - 24) * t), -0.030 + (lift + 0.030) * smooth(0, 0.75, t)) for t in np.linspace(0, 1, 4)]
        path.append(path[-1] + np.array(out) * [1, 1.55, 1])
        lock(g, "mane", path, 0.034, FRONT[(1, 2, 8)[i % 3]][0], steps=4, sides=4, flat=0.42, across=(-np.sin(np.radians(a1)), 0, np.cos(np.radians(a1))), root=0.8)
    # The root of the tied hair, from which all its strands leave.
    root = at_depth((500, 222), "head", -0.045)
    lock(g, "pony", [CRANIUM + (root - CRANIUM) * 0.80, root, root + [-0.02, 0.05, 0.0]], 0.052, PONY[1][0], steps=4, sides=6, flat=1.0, root=0.8)
    # Two red bands round the tied hair and the stiff red strand on the crown.
    for pixels, x, r in (([(476, 226), (424, 246)], -0.035, 0.034), ([(498, 256), (548, 238)], -0.03, 0.036)):
        a, b = (at_depth(p, "head", x) for p in pixels)
        way = (b - a) / np.linalg.norm(b - a)
        middle = (a + b) / 2
        if x == -0.03:
            way = np.array([0.0, 0.95, -0.3])
        rows = [(*(middle + way * k), r * w, r * w) for k, w in ((-0.017, 0.86), (-0.010, 1.0), (0.010, 1.0), (0.017, 0.86))]
        g.add("tie", ends(tube(rows, 5, (1.0, 0, 0))), {"head": 1})
    base = on_head((580, 272), -0.014)
    lock(g, "horn", [base, *(at_depth(p, "head", base[0] - x) for p, x in (((594, 246), 0.004), ((592, 222), 0.010), ((580, 206), 0.002)))], 0.011, steps=5, sides=3, flat=0.9, root=1.2)


def tail(g, lod):
    """The long hair down her back. It leaves the back of the head, crosses the collar on its outside and hangs with the
    blouse: whichever way head and chest turn against each other, only the bit over the neck stretches."""
    def down(rows):
        low, high = smooth(0.58, 0.74, rows[..., 1]), 0.02 + 0.98 * smooth(1.015, 1.05, rows[..., 1])
        return {"torso": low * (1 - high), "hip": 1 - low, "head": high}

    if lod:
        rows = [(0.0, 1.060, 0, 0.070, 0.036), (-0.072, 0.985, 0, 0.100, 0.034), (-0.104, 0.80, 0, 0.108, 0.036), (-0.090, 0.57, 0, 0.03, 0.018)]
        rows = rows if lod == 1 else [rows[0], (-0.088, 0.985, 0, 0.108, 0.036), rows[3]]
        grid = tube(rows, 3, (0, 0, 1), -np.pi / 2)
        g.add("nape", grid if lod == 1 else ends(grid, False), down(np.array(rows if lod == 1 else [*rows, rows[-1]])))
        return
    # Five full locks lie on the blouse, sway a little and end in points above the skirt.
    for i, (z0, z1, z2, back, low, half) in enumerate([(-0.052, -0.078, -0.060, 0.004, 0.610, 0.050), (0.0, -0.022, -0.030, -0.016, 0.570, 0.056), (0.034, 0.044, 0.022, -0.012, 0.590, 0.054), (0.066, 0.100, 0.082, 0.004, 0.625, 0.046), (-0.070, -0.124, -0.104, 0.016, 0.650, 0.034)]):
        sway = 0.010 * (-1) ** i
        path = [(0.0, 1.060, z0 * 0.9), (-0.062 + back * 0.6, 1.000, z0 * 1.15), (-0.096 + back * 0.6, 0.905, z1), (-0.096 + back, 0.735, z1 + sway), (-0.078 + back * 0.6, low, z2)]
        # They wave from side to side and off the back, never into it.
        t = np.linspace(0, 1, 6)
        rows = spline(path, 6)
        rows[:, 2] += 0.011 * np.sin(9.5 * t + 1.9 * i) * smooth(0.25, 0.6, t)
        rows[:, 0] -= 0.010 * (1 + np.sin(9.5 * t + 1.9 * i + 1.2)) * smooth(0.3, 0.6, t)
        lock(g, "nape", rows, half, FRONT[(1, 2, 8)[i % 3]][0], steps=0, sides=4, flat=0.46, joint=down, across=(0, 0, 1), root=0.8)


# ---------------------------------------------------------------- head

SKULL = [  # y, back, front, half width
    (0.978, 0.06, 0.226, 0.040), (0.990, 0.02, 0.254, 0.062), (1.006, -0.01, 0.266, 0.078), (1.020, -0.02, 0.268, 0.089), (1.035, -0.03, 0.264, 0.097), (1.051, -0.04, 0.262, 0.104), (1.067, -0.05, 0.262, 0.109),
    (1.082, -0.05, 0.264, 0.113), (1.098, -0.06, 0.264, 0.115), (1.115, -0.06, 0.260, 0.116), (1.133, -0.06, 0.255, 0.116), (1.153, -0.06, 0.252, 0.116), (1.175, -0.06, 0.254, 0.115), (1.250, -0.04, 0.222, 0.100),
]


def gape(z, y):
    """Place in the mouth, 1 on the lips: a wide scream with square corners."""
    return ((abs(z) / MOUTH[1]) ** 2.8 + (abs(y - MOUTH[0]) / MOUTH[2]) ** 2.8) ** (1 / 2.8)


def head(g, lod):
    rows = np.array(SKULL)
    if lod:
        rows = rows[[0, 3, 10, 13]] if lod == 1 else rows[[0, 9, 13]]
        # The brow stays under the coarse hair.
        rows[-1] *= [1, 1, 0.88, 0.82]
        turn = np.radians([0, 42, 100, 180, 260, 318] if lod == 1 else [40, 130, 230, 320])
    else:
        turn = np.radians([0, 6, 12, 19, 27, 36, 46, 58, 82])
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
            x += 0.010 * bump(0.036, 1.181, 0.032, 0.012) + 0.012 * bump(0.074, 1.100, 0.028, 0.026)
            x -= 0.011 * bump(EYE[1], EYE[0], 0.028, 0.0145)
            ring = gape(z, y)
            x += face * (0.008 * np.exp(-(((ring - 1.08) / 0.2) ** 2)) - 0.055 * smooth(1.0, 0.55, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z + MID]))
    grid = np.array(grid)
    g.add("head", ends(grid, True, lod == 0), {"head": 1})
    if lod:
        return
    skin = grid.reshape(-1, 3)
    skin = (skin - [0, 0, MID])[skin[:, 0] > 0.12]
    # Bare teeth, each on its own and none straight.
    for way, sides, wide in ((1, (-0.80, -0.56, -0.30, -0.02, 0.27, 0.54, 0.79), 0.0066), (-1, (-0.78, -0.55, -0.33, -0.10, 0.13, 0.36, 0.58, 0.79), 0.0056)):
        for i, u in enumerate(sides):
            odd = np.sin(i * 2.4 + way)
            z, root = u * MOUTH[1] * 0.96, MOUTH[0] + way * MOUTH[2] * 0.95 * (1 - abs(u) ** 2.8) ** (1 / 2.8)
            lip = lofts.on_face(skin, np.array([MOUTH[0] + way * MOUTH[2] * 1.06]), np.array([z * 0.95]))[0] - 0.007 - 0.010 * u**2
            long = (0.0165 if way > 0 else 0.0135) * (1 + 0.28 * odd) * (0.80 if abs(u) > 0.7 else 1)
            lean = 0.0022 * np.sin(i * 1.7 + 2 * way)
            rows = [[(lip + 0.0015 * (1 - abs(k)) - 0.002 * t, root + way * (0.003 - long * t), z + MID + lean * t + k * wide * (1 + 0.15 * odd) * (1 - 0.42 * t)) for k in (-1, 0, 1)] for t in (0, 1)]
            g.add("teeth", np.array(rows), {"head": 1}, closed=False, away=(-0.2, MOUTH[0], 0))
    a = np.linspace(-1, 1, 5)
    rows = [np.column_stack([np.full(5, x), y + 0.004 * (1 - a**2) - 0.003 * (a == 0), a * w + MID]) for x, y, w in ((0.200, 1.024, 0.026), (0.226, 1.026, 0.026), (0.240, 1.018, 0.018))]
    g.add("tongue", np.array(rows), {"head": 1}, closed=False, away=(0.2, 0.9, MID))


# ---------------------------------------------------------------- blouse and skirt

SHIRT = np.array([  # y, back, front, half width
    (0.592, -0.050, 0.150, 0.146), (0.606, -0.062, 0.164, 0.160), (0.640, -0.062, 0.160, 0.155), (0.690, -0.066, 0.172, 0.152), (0.750, -0.068, 0.186, 0.154), (0.810, -0.068, 0.194, 0.157), (0.860, -0.064, 0.192, 0.158),
    (0.905, -0.054, 0.180, 0.150), (0.950, -0.034, 0.148, 0.118), (0.986, -0.008, 0.106, 0.072),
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
    n = (14, 7, 4)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    ys = SHIRT[:, 0] if not lod else SHIRT[[1, 6, 9], 0]
    grid = np.array([trunk(turn, float(y)) for y in ys])
    if not lod:
        k = smooth(0.70, 0.60, grid[:, :, 1])
        grid[:, :, 0] += 0.006 * np.sin(turn * 7 + 1)[None] * k
        grid[0, :, 1] += 0.006 * np.sin(turn * 5) + 0.004 * np.sin(turn * 11)
        # The blouse turns in under its hem.
        grid = np.array([grid[0] * [0.86, 1, 0.86] + [0.007, 0.012, 0], *grid])
    g.add("shirt", grid, shirt_weights(grid))
    if lod:
        far_bow(g, lod)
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
    g.add("collar", np.array([ring(0.022, 0.950, 0.030), ring(0.052, 0.965, 0.066), ring(0.060, 1.000, 0.074), ring(0.076, 0.996, 0.088), ring(0.106, 0.945, 0.126), ring(0.100, 0.938, 0.124)]), {"torso": 1}, closed=False, away=(0.05, 0.93, 0))
    bow(g)


def bow(g):
    """Silk ribbon: two loops, two tails, a knot."""
    knot = on_shirt(0.796, 0.0, 0.022)[0]
    for s in (1, -1):
        rows = []
        for t, wide, deep in ((0, 0.013, 0.012), (0.28, 0.032, 0.018), (0.62, 0.044, 0.021), (0.90, 0.041, 0.016), (1.0, 0.026, 0.008)):
            y, z = knot[1] + (0.010 * np.sin(np.pi * t) - 0.034 * t), s * 0.098 * t
            rows.append((*(on_shirt(y, z, 0.018)[0]), wide, deep))
        g.add("bow", ends(tube(rows, 6, (0, 1, 0), 0), False), {"torso": 1})
        g.pieces[-1]["strip"] = f"loop{SIDE[s]}"
    for s, z1, y1, half in ((1, 0.050, 0.618, 0.040), (-1, -0.046, 0.638, 0.036)):
        t = np.linspace(0, 1, 5)
        path = np.array([on_shirt(knot[1] + (y1 - knot[1]) * k, z1 * (k**0.8), 0.022 + 0.002 * k)[0] for k in t])
        w = half * np.interp(t, [0, 0.25, 1], [0.35, 0.80, 1.15])
        left, right = path - np.column_stack([0 * w, 0 * w, w]), path + np.column_stack([0 * w, 0 * w, w])
        # Ribbon ends follow the blouse round and hang with it.
        for q in (left, right):
            q[:, 0] = np.maximum(q[:, 0] - 0.022, on_shirt(q[:, 1], q[:, 2], 0.010)[:, 0])
        middle = path + [0.008, 0, 0]
        right[-1, 1] -= 0.012 * s
        left[-1, 1] += 0.012 * s
        middle[-1, 1] += 0.024
        grid = np.stack([left, middle, right], 1)
        hang = 0.7 + 0.3 * shirt_weights(grid)["torso"]
        g.add("bow", grid, {"torso": hang, "hip": 1 - hang}, closed=False, away=(-0.3, 0.74, 0))
        g.pieces[-1]["strip"] = f"tail{SIDE[s]}"
    rows = [(*(knot + [0, k, 0]), w, w * 0.8) for k, w in ((-0.022, 0.013), (-0.010, 0.0205), (0.010, 0.0205), (0.022, 0.013))]
    g.add("knot", ends(tube(rows, 5, (0, 0, 1))), {"torso": 1})


def far_bow(g, lod):
    """The ribbon as a few triangles: it is her one bright mark from afar."""
    for s in (1, -1):
        at = lambda y, z, off: on_shirt(y, z * s, off)[0]
        loop = np.array([[at(0.808, 0.0, 0.030), at(0.785, 0.0, 0.030)], [at(0.835, 0.092, 0.034), at(0.740, 0.092, 0.034)]])
        g.add("bow", loop, {"torso": 1}, closed=False, away=(-0.3, 0.8, 0))
        tail_ = np.array([[at(0.798, -0.004, 0.028), at(0.798, 0.014, 0.028)], [at(0.610, 0.006, 0.034), at(0.618, 0.070, 0.034)]])
        g.add("bow", tail_, shirt_weights(tail_), closed=False, away=(-0.3, 0.8, 0))


SKIRT = np.array([  # y, back, front, half width
    (0.616, -0.050, 0.146, 0.142), (0.545, -0.100, 0.186, 0.196), (0.485, -0.142, 0.216, 0.242), (0.440, -0.162, 0.230, 0.262),
])


def skirt_weights(p):
    y, z = p[:, :, 1], p[:, :, 2]
    leg = 0.66 * smooth(0.56, 0.42, y) * smooth(0.0, 0.10, abs(z))
    return {"hip": 1 - leg, "legR": leg * (z > 0), "legL": leg * (z <= 0)}


def skirt(g, lod):
    n = (36, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    c, s = np.cos(turn), np.sin(turn)
    rows = SKIRT if not lod else SKIRT[[0, 3]]
    grid = []
    for y, back, front, wide in rows:
        t = (0.63 - y) / 0.19
        fold = 1 + (0.040 * t * np.where(np.arange(n) % 2, 1, -1) if not lod else 0)
        hem = (0.008 * np.sin(turn * 7 + 1) + 0.016 * np.sin(np.arange(n) * 2.4) * np.sin(np.arange(n) * 0.9 + 1)) * (t > 0.9) * (lod == 0)
        grid.append(np.column_stack([(back + front) / 2 + c * (front - back) / 2 * fold, y + hem, s * wide * fold]))
    grid = np.array(grid)
    g.add("skirt", grid, skirt_weights(grid))
    if lod == 0:
        middle = np.array([(SKIRT[2, 1] + SKIRT[2, 2]) / 2, 0.482, 0])
        inner = np.array([grid[-1] * [0.985, 1, 0.985], middle + (grid[2] - middle) * [0.62, 0, 0.72]])[:, ::2]
        g.add("lining", inner, skirt_weights(inner), inside=True)
        a, b = oval(6)
        g.add("seat", ends(np.array([np.column_stack([0.02 + a * w, np.full(6, y), b * d]) for y, w, d in ((0.445, 0.04, 0.05), (0.465, 0.085, 0.125), (0.50, 0.095, 0.15), (0.58, 0.075, 0.115))]), True, False), {"hip": 1})


def sleeve(g, s, lod):
    side = SIDE[s]
    down = BEND[s] - SHOULDER[s]
    rows = np.array([
        (0.046, 0.925, 0.085, 0.052, 0.040), (0.047, 0.870, 0.163, 0.078, 0.056), (0.049, 0.810, 0.195, 0.080, 0.060),
        (0.052, 0.750, 0.228, 0.078, 0.060), (0.052, 0.742, 0.232, 0.088, 0.070), (0.053, 0.716, 0.247, 0.087, 0.069), (0.053, 0.712, 0.249, 0.072, 0.055), (0.052, 0.76, 0.225, 0.050, 0.042),
    ])
    pull = np.array([0.02, 0.64, 0.94, 1, 1, 1, 1, 1])
    if lod:
        keep = [0, 1, 5] if lod == 1 else [0, 5]
        rows, pull = rows[keep] * [1, 1, 1, 0.94, 0.94], pull[keep] * [1, 1, 1][-len(keep) :]
        # Coarse shoulders start inside the coarse blouse.
        rows[0, 2] -= 0.030
    n = (8, 4, 4)[lod]
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if not lod:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, 7):
            grid[i] += (grid[i] - grid[i].mean(0)) * (0.040 * np.sin(3 * t + 1.7 * i + s))[:, None]
        # Torn hem of the turned cuff.
        for i in (5, 6):
            grid[i] += np.multiply.outer(0.018 * np.sin(np.arange(n) * 2.5 + s) + 0.010 * np.sin(2 * t), down / np.linalg.norm(down))
    else:
        grid, pull = ends(grid, False), np.r_[pull, 1]
    g.add("sleeve", grid, {"torso": 1 - pull, "arm" + side: pull})


def neck(g, lod):
    n = (6, 5, 3)[lod]
    c, s = oval(n)
    rows = [(0.930, 0.040, 0.060, 0.062), (0.965, 0.046, 0.050, 0.052), (0.995, 0.056, 0.047, 0.048), (1.030, 0.068, 0.052, 0.052)]
    up = np.array([0, 0.2, 0.45, 1])
    if lod:
        rows, up = rows[::3], up[::3]
    grid = np.array([np.column_stack([x + c * a, np.full(n, y), s * b]) for y, x, a, b in rows])
    g.add("neck", grid, {"torso": 1 - up, "head": up})
    if not lod:
        # The severed neck fills the collar from rim to rim.
        RAW["head"] = np.column_stack([0.053 + c * 0.065, np.full(n, 0.974), s * 0.076]), (0.1, 1, 0), {"torso": 1}


# ---------------------------------------------------------------- limbs

def arm(g, s, lod):
    side = SIDE[s]
    down, on = BEND[s] - SHOULDER[s], FIST[s] - BEND[s]
    path = [SHOULDER[s] + down * t for t in (0.34, 0.68, 0.90)] + [BEND[s] + on * t for t in (0.12, 0.34, 0.72, 1.06, 1.26)]
    size = [0.047, 0.043, 0.040, 0.038, 0.037, 0.034, 0.033, 0.024]
    fore = np.array([0, 0.02, 0.22, 0.55, 0.76, 0.84, 0.54, 0.05])
    palm = np.array([0, 0, 0, 0.02, 0.06, 0.14, 0.45, 0.95])
    rows = np.column_stack([np.array(path), size, np.array(size) * 0.92])
    keep = [[0, 1, 2, 3, 4], [4, 5, 6], [6, 7]] if not lod else [[1, 4], [4, 6]]
    grid = tube(rows, (8, 4, 3)[lod], (1, 0.3, 0), np.pi / 4)
    # A shell of its own on each side of the forearm's and the wrist's cut; the last bit hides in the palm. The forearm is cut
    # clear of the elbow, where the plane of the cut would graze the upper arm, the hand at the heel of the palm.
    for k in keep:
        g.add("arm", grid[k], {"arm" + side: (1 - fore - palm)[k], "foreArm" + side: fore[k], "hand" + side: palm[k]})
    if not lod:
        for part, i, way in (("foreArm", 4, on), ("hand", 6, on)):
            RAW[part + side] = grid[i], way, {"arm" + side: 1 - fore[i] - palm[i], "foreArm" + side: fore[i], "hand" + side: palm[i]}
    hand(g, s, lod)


def rounded(grid):
    """A fingertip instead of a flat end."""
    middle = grid.mean(1)
    way = middle[-1] - middle[-2]
    tip = middle[-1] + way / np.linalg.norm(way) * np.linalg.norm(grid[-1, 0] - middle[-1]) * 0.8
    return np.concatenate([grid, np.repeat(tip[None, None], grid.shape[1], 1)])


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
        g.add("hand", ends(tube(rows if lod == 1 else [rows[0], rows[2]], 3, a, np.pi / 4), False), joint)
        return
    rows = [(*at(0.002, 0, 0), 0.034, 0.029), (*at(0.014, 0.001, 0), 0.037, 0.027), (*at(0.032, 0.001, -0.002), 0.041, 0.023), (*at(0.054, 0, 0), 0.040, 0.018)]
    g.add("hand", ends(tube(rows, 8, a, power=2.4)), joint)
    for beside, length, spread, curl, r in ((0.031, 0.070, 0.34, 1.0, 0.0148), (0.0100, 0.078, 0.10, 1.12, 0.0152), (-0.0115, 0.074, -0.14, 0.95, 0.0148), (-0.031, 0.060, -0.40, 1.15, 0.0132)):
        # Bent like a hook; a round tip.
        path = [at(0.036, beside, -0.002), at(0.036 + length * 0.42, beside + spread * length * 0.42, -0.014), at(0.036 + length * 0.80, beside + spread * length * 0.76, -0.001), at(0.036 + length * 0.92, beside + spread * length * 0.90, 0.020 * curl), at(0.036 + length * 0.80, beside + spread * length * 0.92, 0.040 * curl)]
        rows = np.column_stack([np.array(path), r * np.array([1.0, 1.10, 1.02, 0.95, 0.66]), r * np.array([1.0, 1.04, 0.98, 0.92, 0.62])])
        g.add("finger", rounded(tube(rows, 5, a)), joint)
    path = [at(0.004, 0.022, 0.004), at(0.024, 0.050, 0.014), at(0.048, 0.064, 0.028), at(0.066, 0.056, 0.048)]
    rows = np.column_stack([np.array(path), [0.0175, 0.0170, 0.0155, 0.0105], [0.0165, 0.0160, 0.0145, 0.0100]])
    g.add("finger", rounded(tube(rows, 5, b)), joint)


LEG = np.array([  # x, y, z, half depth, half width
    (0.019, 0.490, 0.112, 0.080, 0.074), (0.028, 0.405, 0.148, 0.074, 0.070), (0.036, 0.350, 0.161, 0.065, 0.061), (0.044, 0.312, 0.169, 0.064, 0.060), (0.040, 0.276, 0.176, 0.060, 0.057),
    (0.018, 0.242, 0.185, 0.056, 0.053), (-0.004, 0.210, 0.193, 0.053, 0.050), (-0.014, 0.170, 0.198, 0.046, 0.045),
])
SOCK = np.array([
    (-0.004, 0.196, 0.195, 0.049, 0.047), (-0.003, 0.212, 0.194, 0.060, 0.057), (-0.004, 0.204, 0.195, 0.067, 0.064), (-0.010, 0.180, 0.197, 0.064, 0.061), (-0.014, 0.168, 0.198, 0.054, 0.052), (-0.026, 0.095, 0.201, 0.058, 0.054),
])


def below(y, side):
    """Weights down the leg, bending at the knee."""
    hip, low, foot = 0.5 * smooth(0.44, 0.56, y), smooth(0.325, 0.190, y), smooth(0.165, 0.11, y)
    return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: low * (1 - foot), "foot" + side: low * foot}


def leg(g, s, lod):
    side = SIDE[s]
    rows = LEG if not lod else LEG[[0, 3, 7]] if lod == 1 else np.array([LEG[0], LEG[3], (-0.024, 0.100, 0.201, 0.058, 0.056)])
    grid = tube(rows * [1, 1, s, 1, 1], (9, 4, 3)[lod], (1, 0, 0))
    if lod:
        # The far knees part on the plane of the raw end (a hair above), or a lost shin takes the thigh along.
        ring = tube(LEG * [1, 1, s, 1, 1], 9, (1, 0, 0))[3]
        flat = np.linalg.svd(ring - ring.mean(0))[2][2]
        grid[1, :, 1] = ring[:, 1].mean() - (grid[1] - ring.mean(0))[:, [0, 2]] @ flat[[0, 2]] / flat[1] + 0.001
    if not lod:
        # Kneecap ahead, calf behind.
        ahead = np.cos(np.arange(9) * 2 * np.pi / 9)
        grid[:, :, 0] += 0.012 * np.exp(-(((grid[:, :, 1] - 0.300) / 0.030) ** 2)) * np.maximum(ahead, 0) ** 2 + 0.010 * np.exp(-(((grid[:, :, 1] - 0.225) / 0.03) ** 2)) * np.minimum(ahead, 0)
    knee = 1 if lod else 3
    for part in (slice(0, knee + 1), slice(knee, None)):
        g.add("leg", grid[part], below(rows[part, 1], side))
    if not lod:
        RAW["shin" + side] = grid[knee], (0, -1, 0), {"leg" + side: 1}
    if lod < 2:
        rows = SOCK if not lod else SOCK[[2, 5]]
        g.add("sock", tube(rows * [1, 1, s, 1, 1], 8 if not lod else 4, (1, 0, 0)), below(np.minimum(rows[:, 1], 0.205), side))
    shoe(g, s, lod)


RAW = {}  # Where each limb ends when cut: its ring, the way out and the joints that carry it, from the finest body.
CAPS = ["head", "armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"]  # crowdParts.ts capNames


def stumps(lod):
    """Raw ends of what is cut, for the exporter: torn skin, flesh, and a splintered bone standing out of it."""
    if not RAW:
        sculpt(0)
    n, out = (5, 4, 3)[lod], {}

    def raw(name, ring, way, joints):
        # Straight out of the ring's own plane: the crowd tells both sides of a cut by it.
        ring = np.asarray(ring, float)
        flat = np.linalg.svd(ring - ring.mean(0))[2][2]
        way = flat * np.sign(flat @ np.asarray(way, float))
        middle, at = ring.mean(0), np.linspace(0, len(ring), n, endpoint=False)
        i = at.astype(int)
        edge = ring[i] + (ring[(i + 1) % len(ring)] - ring[i]) * (at - i)[:, None]
        edge = middle + (edge - middle) * 1.17
        if np.cross(edge[1] - edge[0], edge[2] - edge[0]) @ way < 0:
            edge = edge[::-1]
        inner = lambda k, up, jag=0.0: middle + (edge - middle) * k + np.outer(up + jag * (np.arange(n) % 2), way)
        rings, colors = [edge, inner(0.42, 0.010), inner(0.30, 0.028, 0.010)], [[(0.20, 0.008, 0.012)], [(0.50, 0.035, 0.035), (0.24, 0.010, 0.014)], [(0.62, 0.40, 0.22), (0.40, 0.14, 0.09)]]
        if lod:
            rings, colors = [edge, middle[None] + way * 0.012], [[(0.20, 0.008, 0.012)], [(0.60, 0.10, 0.07)]]
        # The exporter knows seven meshes: a hand's end lies in the forearm's, a shin's in the thigh's.
        home = name.replace("hand", "foreArm").replace("shin", "leg")
        out.setdefault(home, []).append(dict(code=CAPS.index(name), rings=[r.tolist() for r in rings], colors=colors, joints=joints))

    for name, end in RAW.items():
        raw(name, *end)
    disc = lambda at, way, r: tube([(*at, r, r), (*(np.array(at) + way), r, r)], 6, np.cross(way, [0.3, 0.2, 1.0]))[0]
    cloth, dirt, soaked, dark, flesh, bone = (0.25, 0.22, 0.205), (0.19, 0.15, 0.135), (0.24, 0.060, 0.050), (0.15, 0.008, 0.012), (0.46, 0.035, 0.035), (0.62, 0.40, 0.22)
    for s in (1, -1):
        # The torn top of the sleeve stays on her shoulder, the arm's raw end fills it.
        m = (6, 3, 3)[lod]
        rows = [(0.047, 0.892, 0.105 * s, 0.070, 0.052), (0.048, 0.868, 0.176 * s, 0.076, 0.058), (0.048, 0.868, 0.177 * s, 0.066, 0.050), (0.048, 0.864, 0.184 * s, 0.034, 0.028), (0.049, 0.857, 0.208 * s, 0.010, 0.010)]
        if not lod:
            # Up close the cloth has a clear edge and the wound lies inside it.
            rows = [(0.047, 0.900, 0.092 * s, 0.062, 0.048), (0.048, 0.874, 0.148 * s, 0.069, 0.053), (0.048, 0.875, 0.146 * s, 0.062, 0.047), (0.048, 0.870, 0.158 * s, 0.032, 0.026), (0.049, 0.864, 0.174 * s, 0.010, 0.010)]
        rings = tube(rows, m, (1, 0, 0), np.pi / 4 if lod else 0)
        out_ = rows[1][:3] - np.array(rows[0][:3])
        out_ /= np.linalg.norm(out_)
        # The hem hangs in tatters.
        rings[1] += np.multiply.outer((0.012 if lod else 0.007) * (np.arange(m) % 2) + 0.006 * np.sin(np.arange(m) * 2.3 + s), out_)
        colors = [[cloth], [dirt, soaked], [dark], [flesh], [bone]] if lod else [[cloth], [dirt, soaked, cloth], [dark], [flesh], [bone]]
        if lod:
            rings, colors = [rings[0], rings[1], rings[2].mean(0)[None]], [colors[0], [soaked], [flesh]]
            if lod == 2:
                rings, colors = rings[::2], colors[::2]
        else:
            rings = [*rings[:4], rings[4].mean(0)[None]]
        if np.cross(rings[0][1] - rings[0][0], rings[0][2] - rings[0][0]) @ out_ < 0:
            rings = [r[::-1] for r in rings]
        out.setdefault("arm" + SIDE[s], []).append(dict(code=CAPS.index("arm" + SIDE[s]), rings=[r.tolist() for r in rings], colors=colors, joints={"torso": 1}))
        way = np.array([0, -1, 0.25 * s])
        raw("leg" + SIDE[s], disc((0.012, 0.462, 0.118 * s), way, 0.080), way, {"hip": 1})
    return out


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
        n = 4
        k = np.pi / n
        toe = (0.185, 0.215)[lod - 1]
        rows = [ring(n, 0, -0.118, toe, 0.088, start=k), ring(n, 0.085, -0.115, toe - 0.004, 0.086, start=k), ring(n, 0.150, -0.10, 0.035, 0.060, start=k)]
        g.add("shoe", ends(np.array(rows if lod == 1 else rows[::2]), True, lod == 1), joint)
        return
    n = 11
    sole = [ring(n, 0.0, -0.120, 0.180, 0.086, 0.006), ring(n, 0.037, -0.123, 0.186, 0.090, 0.002), ring(n, 0.040, -0.112, 0.174, 0.080)]
    g.add("sole", ends(np.array(sole), True, False), joint)
    upper = [ring(n, 0.034, -0.114, 0.177, 0.082), ring(n, 0.066, -0.117, 0.182, 0.086, 0.004), ring(n, 0.094, -0.116, 0.166, 0.082, 0.008), ring(n, 0.112, -0.114, 0.128, 0.074, 0.012), ring(n, 0.126, -0.112, 0.074, 0.066, 0.006),
             ring(n, 0.150, -0.094, 0.034, 0.061, -0.012), ring(n, 0.148, -0.083, 0.024, 0.053, -0.012), ring(n, 0.110, -0.076, 0.020, 0.048)]
    g.add("shoe", np.array(upper), joint)
    # The strap over the instep lies on the upper, from welt to welt.
    way, across = np.array([0.988, 0, 0.155 * s]), np.array([-0.155 * s, 0, 0.988])
    rows = []
    for k, off in ((-1, -0.005), (-0.80, 0.0055), (0.80, 0.0055), (1, -0.005)):
        along, side = 0.044 + 0.0195 * k, []
        for y, back, toe, half, lift in ((0.050, -0.116, 0.179, 0.083, 0), (0.078, -0.117, 0.177, 0.085, 0.006), (0.103, -0.115, 0.148, 0.078, 0.010), (0.126, -0.112, 0.082, 0.066, 0.006)):
            c = (along - (toe + back) / 2) / ((toe - back) / 2)
            wide = half * (0.84 + 0.20 * smooth(-0.04, 0.09, along)) * (1 - min(abs(c), 0.999) ** 2.6) ** (1 / 2.6)
            side.append((y + lift * smooth(-0.2, 1, c) + off * 0.35, wide + off))
        top = 0.148 - 0.34 * (along - 0.034)
        profile = [(y, z) for y, z in side] + [(top + off - 0.004, 0.026), (top + off - 0.004, -0.026)] + [(y, -z) for y, z in side[::-1]]
        rows.append(np.array([FOOT[s] + way * along + across * z + [0, y, 0] for y, z in profile]))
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
