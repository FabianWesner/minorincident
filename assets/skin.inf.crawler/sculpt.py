"""Clothes, limbs and hair of the infected crawler on the common worker's head, arms and hands.

The common worker's sculpt.py supplies the lofts, forearms, hands and the drawing space: pixels of his upright
paintings, (x, y, d) = right, down, towards the viewer. surface_transfer.py then bends the upright body onto the
crawler's own rig, which rests on its hands. Trunk and legs are given here in metres along that rig's bones.
"""

import importlib.util
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

_spec = importlib.util.spec_from_file_location("worker_sculpt", Path(__file__).resolve().parents[1] / "skin.inf.common-worker/sculpt.py")
worker = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(worker)
branch, ripple, smooth, to_pixels, to_scan = worker.branch, worker.ripple, worker.smooth, worker.to_pixels, worker.to_scan

HEIGHT, TALL, GROUND, SPINE = 1.61, 947.0, 965.0, -41.0
M = TALL / HEIGHT  # pixels in a metre
PELVIS, NECK, KNEE, ANKLE = 0.3855, 0.6663, 0.2324, 0.0762
LOIN, BACK, THIGH, SHIN = 0.156, 0.525, 0.282, 0.035  # lengths of the rig's bones


# The scan's own crown sets the scale: paint.py presses the hair below it and pose.py lets it rise again.
# The highest tip ends at TIP.
TIP = -2.0
RISE = (60 - TIP) / (60 - worker.CROWN)


def pressed(y):
    return np.where(y < 60, 60 - (60 - y) / RISE, y)


def up(s):
    """Pixel row of a place `s` metres above the hip joint, measured along the spine."""
    s, half = np.asarray(s, float), (NECK - PELVIS) / 2
    share = np.where(s < 0, PELVIS + s / HEIGHT, np.where(s < LOIN, PELVIS + half * s / LOIN, PELVIS + half + half * (s - LOIN) / BACK))
    share = np.where(s > LOIN + BACK, NECK + (s - LOIN - BACK) / HEIGHT, share)
    return GROUND - share * TALL


def down(s):
    """Pixel row of a place `s` metres below the hip joint, measured along the leg."""
    s = np.asarray(s, float)
    share = np.where(s < 0, PELVIS - s / HEIGHT, np.where(s < THIGH, PELVIS - (PELVIS - KNEE) * s / THIGH, KNEE - (KNEE - ANKLE) * (s - THIGH) / SHIN))
    return GROUND - share * TALL


_s = np.linspace(-0.5, 1.4, 4000)
height_of = lambda y: np.interp(-np.asarray(y, float), -up(_s), _s)
depth_of = lambda y: np.interp(np.asarray(y, float), down(np.linspace(-0.4, 0.33, 3000)), np.linspace(-0.4, 0.33, 3000))

# ---------------------------------------------------------------- trunk
# Above the hip, half width, front, back.
TRUNK = np.array([
    (-0.13, 0.284, 0.206, -0.226), (-0.05, 0.260, 0.184, -0.206), (0.02, 0.240, 0.164, -0.188), (0.10, 0.222, 0.148, -0.162), (0.20, 0.236, 0.142, -0.166), (0.32, 0.264, 0.136, -0.190),
    (0.44, 0.300, 0.118, -0.212), (0.53, 0.312, 0.092, -0.206), (0.60, 0.264, 0.060, -0.164), (0.66, 0.180, 0.030, -0.116), (0.70, 0.132, 0.012, -0.098),
])
# Half width of the opening: nearly closed over the belly, wide over the chest.
GAP = np.array([(-0.10, 0.080), (0.02, 0.040), (0.10, 0.026), (0.17, 0.046), (0.25, 0.092), (0.36, 0.128), (0.50, 0.146), (0.60, 0.128), (0.70, 0.096)])


def trunk(turn, s, lift=0.0, power=2.3):
    """Around the body: 0 is the front, his left (+x) a quarter."""
    wide, front, back = (np.interp(s, TRUNK[:, 0], TRUNK[:, k]) for k in (1, 2, 3))
    a, b = np.sin(turn), np.cos(turn)
    x = np.sign(a) * abs(a) ** (2 / power) * (wide + lift)
    d = (front + back) / 2 + np.sign(b) * abs(b) ** (2 / power) * ((front - back) / 2 + lift)
    return np.stack(np.broadcast_arrays(x * M, up(s), d * M + SPINE), -1)


def opening(s):
    wide = np.interp(s, TRUNK[:, 0], TRUNK[:, 1])
    return np.arcsin(np.minimum(0.95, (np.interp(s, GAP[:, 0], GAP[:, 1]) / wide) ** 1.15))


def torn(turn, seed, deep):
    """Tongues of a ragged hem, 0 to `deep`."""
    n = np.sin(turn * 3 + seed) + 0.8 * np.sin(turn * 7 + 2.3 * seed) + 0.7 * np.sin(turn * 12.5 + 1.3 * seed)
    return deep * (0.5 + n / 5)


def creased(g, part, rings, row, *rest, **more):
    """A loft with a hard edge along one ring: shared points would bend the light round a lip and paint it pale."""
    n, start, first = len(rings[0]), len(g.v), len(g.f)
    g.loft(part, rings, *rest, **more)
    low, high = start + row * n, start + (row + 1) * n
    shift = len(g.v) - low
    for i in range(first, len(g.f)):
        if min(g.f[i]) < low:
            g.f[i] = [k + shift if low <= k < high else k for k in g.f[i]]
    # A tenth of a millimetre apart: surface_transfer.py welds what coincides.
    g.v += [[x, y - 0.06, d] for x, y, d in g.v[low:high]]
    g.part += g.part[low:high]
    g.tube += g.tube[low:high]


def shell(g, part, rows, n, lift, hem, seed, deep, gap=1.0, wave=0.012, inner=0.86, front=1.0, under=9.0, short=0.0):
    """A garment open in front, with turned-in edges and a torn hem. Above `under` it lies flat beneath another one."""
    grid = []
    for i, s in enumerate(rows):
        a = opening(max(s, hem)) * gap
        turn = np.linspace(a, 2 * np.pi - a, n)
        low = np.clip((hem + 0.16 - s) / 0.16, 0, 1)
        at = s - torn(turn, seed, deep) * low**2 * (front + (1 - front) * np.sin(turn / 2) ** 2)
        # Shorter in front: the legs show from the hip down.
        at = at + short * low**2 * np.exp(-((np.minimum(turn, 2 * np.pi - turn) / 1.0) ** 2))
        flat = np.clip((s - under) / 0.08, 0, 1)
        # Every other corner of the hem hangs lower: frayed points instead of a soft wave.
        at = at - deep * 0.15 * np.where(np.arange(n) % 2, 1, -1) * low**2 * (front + (1 - front) * np.sin(turn / 2) ** 2)
        ring = trunk(turn, at, lift - 0.014 * flat)
        fold = (1 - flat) * wave * (np.sin(turn * 5 + 8 * s + seed) + 0.7 * np.sin(turn * 9 - 11 * s)) * (0.4 + low)
        ring += np.column_stack([np.sin(turn), np.zeros(n), np.cos(turn)]) * (fold * M)[:, None]
        lip = ring[[0, -1]] + [[-2, 0, -9], [2, 0, -9]]
        grid.append(np.vstack([lip[0], ring, lip[1]]))
    grid = np.array(grid)
    heart = np.array([0, 0, SPINE])
    hidden = grid[0].copy()
    hidden[:, [0, 2]] = heart[[0, 2]] + (hidden[:, [0, 2]] - heart[[0, 2]]) * inner
    hidden[:, 1] -= 8
    creased(g, part, np.vstack([hidden[None], grid]), 1, closed=False, axis=(0, 480, SPINE), along=[-0.05, *np.linspace(0, 1, len(rows))])
    return grid[0][1:-1]


def tatters(g, part, hem, many, short, long, lift, seed):
    """Fine rags and threads below a torn hem: flat, seen from both sides."""
    rng = np.random.default_rng(seed)
    for a, b in zip(hem[:-1], hem[1:]):
        for k in range(many):
            thread = rng.random() < 0.28
            mid, half = (k + 0.5 + rng.uniform(-0.2, 0.2)) / many, (0.10 if thread else rng.uniform(0.40, 0.62)) / many
            root = [a + (b - a) * np.clip(mid + e, 0, 1) - [0, 7, 0] for e in (-half, half)]
            low = a + (b - a) * mid
            deep = rng.uniform(0.7, 1.0) * long if thread else rng.uniform(short, 0.7 * long)
            turn = np.arctan2(low[0], low[2] - SPINE) + rng.uniform(-0.07, 0.07)
            out = np.array([np.sin(turn), 0, np.cos(turn)])
            # Never inside the hem it hangs from.
            if part == "rag" and 0.25 < abs(turn) < 1.15:
                continue  # the broad front tails hang here
            tip = trunk(np.array([turn]), height_of(low[1]) - deep, lift)[0]
            reach = (low - tip) @ out
            tip = tip + out * max(0, reach + 2)
            for shift, facing in ((0.0, 1), (-1.6, -1)):
                tri = np.array([*root, tip]) + out * shift
                front = np.cross(tri[1] - tri[0], tri[2] - tri[0]) @ out < 0
                n = len(g.v)
                g.f.append([n, n + 1, n + 2] if front == (facing > 0) else [n, n + 2, n + 1])
                g.v += tri.tolist()
                g.part += [part] * 3
                g.tube += [[0.0, 0.0, 0.0]] * 3


# Above the hip, half width, front, back. The lowest ring stays deep in the chest, the top one inside the skull;
# pose.py hands it over from trunk to head in between, so it bends like a neck.
THROAT = np.array([(0.47, 0.090, 0.030, -0.090), (0.60, 0.112, 0.044, -0.112), (0.69, 0.086, 0.020, -0.118), (0.77, 0.084, 0.024, -0.124), (0.87, 0.098, 0.066, -0.128)])


def throat(turn, s):
    r, front, back = (np.interp(s, THROAT[:, 0], THROAT[:, k]) for k in (1, 2, 3))
    return np.column_stack([np.sin(turn) * r * M, np.full(len(turn), float(up(s))), SPINE + ((front + back) / 2 + np.cos(turn) * (front - back) / 2) * M])


def chest(g, n=9):
    """The bare, bloody front inside the open shirt, and the neck."""
    turn = np.arange(n) * 2 * np.pi / n
    rows = [trunk(turn, s, -0.009 if s > 0.1 else -0.04, 2.1) for s in (0.05, 0.26, 0.44, 0.58, 0.665)]
    g.loft("chest", rows, (True, True))
    g.loft("throat", [throat(turn, s) for s in THROAT[:, 0]])


def collar(g):
    """A turned-down collar, its two points spread over the chest."""
    a = np.linspace(0.50, 2 * np.pi - 0.50, 13)
    front = np.clip((np.cos(a) + 1) / 2, 0, 1)
    ring = lambda r, f, b, s: np.column_stack([np.sin(a) * r * M, up(s), SPINE + ((f + b) / 2 + np.cos(a) * (f - b) / 2) * M])
    top = 0.722 - 0.09 * front**1.4
    point = np.exp(-(((np.minimum(a, 2 * np.pi - a) - 0.72) / 0.22) ** 2))
    fall = top - 0.045 - 0.115 * point
    rows = [ring(0.119, 0.092, -0.112, top - 0.03 - 0.08 * (1 - front) ** 0.5), ring(0.130, 0.106, -0.132, top), ring(0.148, 0.128, -0.150, (top + fall) / 2), ring(0.162 + 0.02 * point, 0.140, -0.158, fall), ring(0.148 + 0.02 * point, 0.122, -0.144, fall + 0.005)]
    g.loft("collar", rows, closed=False, axis=(0, 340, SPINE))


def chain(g):
    """A chain round the neck, hanging to a point."""
    a = np.linspace(-1.6, 1.6, 9)
    # It lies on the skin of chest and neck.
    s, x = 0.625 - 0.150 * np.exp(-((a / 0.62) ** 2)), np.sin(a) * 0.112 * M
    around, skin = np.linspace(-1.57, 1.57, 60), []
    for si, xi in zip(s, x):
        body, neck = trunk(around, si, -0.009, 2.1), throat(around, si)
        skin.append(max(np.interp(xi, k[:, 0], k[:, 2], -999, -999) for k in (body, neck)))
    skin = np.where(np.array(skin) < -900, SPINE + 0.01 * M, skin)
    p = np.column_stack([x, up(s), skin + 0.013 * M])
    rows = []
    for i, q in enumerate(p):
        way = p[min(i + 1, 8)] - p[max(i - 1, 0)]
        way /= np.linalg.norm(way)
        out = np.array([np.sin(a[i]), 0, np.cos(a[i])])
        out -= way * (out @ way)
        out /= np.linalg.norm(out)
        side = np.cross(way, out)
        rows.append(q + 4.3 * np.array([out * 0.9, side, -side]))
    g.loft("chain", rows)


# Bearing (0 ahead, + to his left), half width (rad), where it starts and its two torn points, above the hip.
TAILS = [
    (1.62, 0.21, 0.040, -0.120, -0.060), (2.28, 0.22, 0.030, -0.070, -0.125),
    (-1.66, 0.21, 0.040, -0.065, -0.130), (-2.36, 0.22, 0.030, -0.130, -0.060),
]
# The two broad front tails. Bearing from the inner to the outer edge, start, how low each corner hangs, and the square torn out.
FLAPS = [
    ((0.22, 1.18), 0.085, (-0.050, -0.096, -0.072, -0.128, -0.080), (1, 2)),
    ((-0.18, -1.22), 0.085, (-0.090, -0.066, -0.116, -0.084, -0.104), (1, 1)),
]


def flaps(g):
    """Broad, pale tails in front of the thighs, with a real hole in each and seen from both sides."""
    for (inner, outer), start, ends, gone in FLAPS:
        n, turn = len(ends), np.linspace(inner, outer, len(ends))
        shares, grid = (0.0, 0.34, 0.68, 1.0), []
        for r, k in enumerate(shares):
            row = []
            for c, (t, end) in enumerate(zip(turn, ends)):
                # The sides narrow to the bottom; the corners inside wander, so the hole is a tear and not a window.
                t = t + (np.mean(turn) - t) * 0.16 * k + (0.035 * np.sin(5 * c + 3 * r) if 0 < r < 3 else 0)
                s = start + (end - start) * k + (0.008 * np.sin(4 * c + 2 * r) if 0 < r < 3 else 0)
                p = trunk(np.array([t]), max(s, -0.10), 0.005 + 0.026 * k + 0.009 * np.sin(c * 2.6 + 1) * k)[0]
                p[1] = up(s)
                row.append(p)
            grid.append(row)
        grid = np.array(grid)
        mid = np.mean(turn)
        out = np.array([np.sin(mid), 0, np.cos(mid)])
        for shift, facing in ((0.0, 1), (-1.8, -1)):
            first = len(g.v)
            for r in range(3):
                for c in range(n - 1):
                    if (r, c) == gone:
                        continue
                    a = r * n + c
                    for tri in ((a, a + 1, a + n + 1), (a, a + n + 1, a + n)):
                        p = grid.reshape(-1, 3)[list(tri)]
                        front = np.cross(p[1] - p[0], p[2] - p[0]) @ out < 0
                        g.f.append([first + k for k in (tri if front == (facing > 0) else tri[::-1])])
            g.v += (grid.reshape(-1, 3) + out * shift).tolist()
            g.part += ["rag"] * (4 * n)
            g.tube += [[1 - k, 0.0, 0.0] for k in shares for _ in range(n)]


def rags(g):
    """Torn shirt tails, a second layer below the hem: each ends in two uneven points and is seen from both sides."""
    for turn, half, start, one, two in TAILS:
        def at(t, s, lift):
            p = trunk(np.array([t]), max(s, -0.10), lift)[0]
            p[1] = up(s)
            return p

        low = min(one, two)
        notch = start + (max(one, two) - start) * 0.72
        # They come out from under the hem; at the sides they clear the thighs.
        wide = 0.016 * abs(np.sin(turn))
        # The root lies deep under the shirt: level with it, it broke through as a hard dark patch.
        root = [at(turn + half * k, start, -0.034) for k in (-1, 0, 1)]
        middle = [at(turn + half * k, notch + 0.012 * abs(k), 0.4 * wide - 0.004 + 0.008 * (k == 0.08)) for k in (-0.96, 0.08, 0.92)]
        tips = [at(turn - half * 0.62, one, wide + 0.018), at(turn + half * 0.60, two, wide + 0.012)]
        spots = np.array([*root, *middle, *tips])
        share = [1.0] * 3 + [1 - (start - notch) / (start - low)] * 3 + [0.0] * 2
        out = np.array([np.sin(turn), 0, np.cos(turn)])
        for shift, facing in ((0.0, 1), (-1.8, -1)):
            n = len(g.v)
            for tri in ((0, 1, 4), (0, 4, 3), (1, 2, 5), (1, 5, 4), (3, 4, 6), (4, 5, 7)):
                a, b, c = spots[list(tri)]
                front = np.cross(b - a, c - a) @ out < 0
                g.f.append([n + k for k in (tri if front == (facing > 0) else tri[::-1])])
            g.v += (spots + out * shift).tolist()
            g.part += ["rag"] * 8
            g.tube += [[k, 0.0, 0.0] for k in share]


# ---------------------------------------------------------------- arms
SLEEVE = np.array(worker.SLEEVE, float)
SLEEVE[:, 3:] *= np.array([1.32, 1.36, 1.32, 1.28, 1.20, 1.22, 1.24, 1.26])[:, None]
# The root of the sleeve stays in the trunk: a raised arm would pull it out as a loose web.
SLEEVE[0] = (-90, 332, -50, 33, 42)
# A wide, soft roll above the bare forearm.
CUFF = np.array(worker.CUFF, float)
CUFF[:, 3:] *= np.array([1.00, 1.24, 1.30, 1.22, 1.30, 1.34, 1.18])[:, None]
FORE = np.array(worker.FORE, float)
FORE[:, 3:] *= np.array([1.10, 1.16, 1.12, 1.02, 0.98])[:, None]


def sleeve():
    rows = np.array(ripple(branch(SLEEVE[[0, 1, 2, 3, 5, 7]], 10), 1.3))
    # It ends level, so the wound of a cut forearm closes it without a gap.
    end = rows[-1] - rows[-1].mean(0)
    flat = np.linalg.svd(end)[2][2]
    rows[-1] -= np.outer(end @ flat, flat)
    # Drawn in under the roll: the wound there is narrower than the sleeve.
    rows[-1] = rows[-1].mean(0) + (rows[-1] - rows[-1].mean(0)) * 0.76
    return rows


def arms(g):
    g.loft("sleeve", sleeve(), (True, False))
    cuff = ripple(branch(CUFF[[0, 1, 3, 4, 6]], 10), 1.7)
    # The roll sags and is torn on the outside.
    lean = np.array([-0.66, 0.75, 0])
    cuff[3:4] += np.multiply.outer([3, -2, 4, 8, 3, -4, -6, -1, 6, -1], lean)
    creased(g, "cuff", cuff, 3)
    # The hand turns a little in on the longer forearm.
    hand = branch(worker.PALM, 8)
    # Two shells that meet in one ring: a cut hand leaves a whole forearm. pose.py gives both rims the same weights.
    fore = branch(FORE, 8)
    creased(g, ["fore"] * 5 + ["palm"] * 4, [*fore, *hand], 4, (False, True))
    for i, path in enumerate(worker.FINGERS):
        worker.finger(g, *path[:-1], path[-1] * 1.0, sides=6, thumb=i == 4, joints=(0, 0.46, 0.84, 1.0), size=(1.0, 1.03, 0.98, 0.66))


# ---------------------------------------------------------------- legs
LEG = np.array([  # below the hip, outwards, ahead, half width, half depth. The inner sides part high up, or the legs look short.
    (0.276, 0.150, 0.030, 0.060, 0.060), (0.312, 0.160, 0.034, 0.108, 0.096), (0.284, 0.164, 0.034, 0.132, 0.118), (0.240, 0.168, 0.024, 0.138, 0.144),
    (0.194, 0.167, 0.024, 0.142, 0.160), (0.145, 0.163, 0.020, 0.128, 0.146), (0.095, 0.157, 0.010, 0.124, 0.148), (0.035, 0.146, -0.004, 0.124, 0.142), (-0.030, 0.118, -0.016, 0.108, 0.116), (-0.075, 0.100, -0.020, 0.080, 0.090),
])


def leg(g, n=11, rows=LEG, start=0.0):
    s, c = worker.oval(n, 2.15, start)
    turn = start + np.arange(n) * 2 * np.pi / n
    grid = np.array([np.column_stack([-(o * M) + s * w * M, np.full(n, float(down(y))), SPINE + (a + c * h) * M]) for y, o, a, w, h in rows])
    if len(rows) > 5:
        grid = ripple(grid, 1.0)
        for ring, (y, *_) in zip(grid[1:], rows[1:]):
            low = np.clip((y - 0.04) / 0.10, 0, 1)
            climb = 0.016 * np.sin(2 * turn + y * 26) * low
            if y > 0.25:
                climb = climb * 0.4 + torn(turn, 2.0 + y, 0.016) - 0.012
            ring[:, 1] = down(y + climb)
    # The hem hangs level round the ankle, however the thigh slants.
    names = ["hem"] * 3 + ["leg"] * (len(rows) - 3) if len(rows) > 5 else ["hem"] + ["leg"] * (len(rows) - 1)
    if len(rows) > 5:
        creased(g, names, grid, 1, (True, True))
    else:
        g.loft(names, grid, (False, True))


# Ahead of the ankle, half width, top (m).
FOOT = np.array([(-0.105, 0.040, 0.050), (-0.060, 0.062, 0.084), (0.010, 0.068, 0.096), (0.075, 0.080, 0.080), (0.130, 0.088, 0.060), (0.170, 0.074, 0.046)])
# Across from the big toe outwards, root and tip ahead, radius (m).
TOES = [(0.058, 0.135, 0.232, 0.030), (0.016, 0.145, 0.226, 0.0215), (-0.017, 0.142, 0.214, 0.0205), (-0.047, 0.132, 0.196, 0.0195), (-0.074, 0.115, 0.174, 0.018)]
SPLAY = 0.20


def foot_at(across, ahead, high):
    """A place on his right foot. The rig flattens what lies over the ankle, so heights are drawn that much taller."""
    c, s = np.cos(SPLAY), np.sin(SPLAY)
    x = -(0.146 + s * ahead - c * across)
    return np.stack(np.broadcast_arrays(x * M, GROUND - np.asarray(high) * ANKLE / 0.04 * TALL, SPINE + (c * ahead + s * across + 0.004) * M), -1)


def foot(g, lod=0):
    n = (6, 3, 3)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / 2 if lod else 0)
    k = 1.25 if lod else 1.0
    # Far off a wedge does, its heel up inside the hem.
    rows = FOOT if not lod else np.array([(-0.085, 0.056, 0.150), (0.225, 0.074, 0.040)])
    ring = lambda a, w, top: foot_at(np.cos(turn) * w * k, a, np.clip(top / 2 + np.sin(turn) * top * (0.5 * k), 0, None))
    g.loft("foot", [ring(*r) for r in rows], (not lod, not lod))
    if lod:
        # One triangle closes the toes.
        tri = list(range(len(g.v) - 3, len(g.v)))
        a, b, c = np.array(g.v)[tri]
        g.f.append(tri if np.cross(b - a, c - a) @ (a - np.array(g.v[tri[0] - 3])) < 0 else tri[::-1])
        return
    around = np.arange(5) * 2 * np.pi / 5
    for across, a, b, r in TOES:
        rows = []
        for t, size, lift in ((0, 0.85, 0.0), (0.42, 0.90, 0.006), (0.80, 1.12, 0.001), (1.0, 0.62, 0.0)):
            if t == 0.42 and r < 0.03:
                continue  # only the big toe bends
            rows.append(foot_at(across + np.cos(around) * r * size, a + (b - a) * t, np.clip(r + lift + np.sin(around) * r * size, 0, None)))
        g.loft("toe", rows, (False, True))


def seat(g, n=8):
    turn = np.arange(n) * 2 * np.pi / n
    rows = []
    for s, w, f, b in ((-0.060, 0.06, 0.06, -0.08), (-0.045, 0.150, 0.110, -0.135), (0.0, 0.215, 0.142, -0.168), (0.08, 0.205, 0.130, -0.155)):
        a, c = np.sin(turn), np.cos(turn)
        rows.append(np.column_stack([a * w * M, np.full(n, float(up(s))), SPINE + ((f + b) / 2 + c * (f - b) / 2) * M]))
    g.loft("seat", rows, (True, False))


# ---------------------------------------------------------------- hair
WHORL = np.array([20.0, 26.0, -22.0])
# Bearing (0 ahead, + to his left), start, length along the head, width, curl of the tip.
LOCKS = [
    (-0.58, 0, 200, 38, -0.6), (0.92, 0, 196, 38, -0.9),
    (-1.05, 0, 196, 37, 0.7), (1.30, 0, 172, 34, -0.8), (-1.55, 10, 206, 38, 1.0), (1.85, 10, 186, 35, -1.0), (-2.20, 0, 196, 40, 0.8), (2.45, 0, 180, 36, -0.8), (3.05, 0, 184, 36, 0.7),
    (-1.28, 120, 150, 28, 1.3), (1.55, 120, 146, 28, -1.3), (-1.90, 130, 158, 31, 1.1), (2.15, 130, 156, 31, -1.1), (2.85, 135, 158, 34, 1.0), (-2.65, 130, 160, 34, -0.9),
    (-2.95, 70, 170, 32, 0.9),
]
# The fringe, parted over his left eye and swept to his right in separate points of uneven length:
# places from the root to the tip, width, clearance. High and low ones take turns.
FRINGE = [
    ([(18, 40), (-36, 52), (-86, 84), (-116, 126), (-140, 156)], 31, 5), ([(30, 42), (-14, 66), (-58, 102), (-92, 142), (-124, 180)], 30, 13),
    ([(40, 44), (4, 76), (-34, 114), (-68, 150), (-104, 172)], 28, 4), ([(46, 46), (16, 82), (-16, 122), (-46, 156), (-84, 180)], 27, 14),
    ([(54, 48), (32, 86), (6, 126), (-18, 154), (-50, 172)], 26, 5), ([(58, 50), (46, 92), (26, 132), (6, 160), (-22, 182)], 26, 14),
    ([(64, 52), (60, 94), (48, 134), (34, 158), (10, 172)], 24, 3), ([(68, 50), (80, 88), (86, 128), (80, 158), (58, 180)], 28, 9),
    ([(74, 50), (100, 88), (113, 130), (114, 166), (98, 202)], 28, 6), ([(40, 38), (2, 54), (-34, 84), (-66, 108), (-108, 120)], 25, 22),
]


# Tousled tufts that rise from the crown and flick out at the sides: root, way out, bend, length, width.
# All lean their own way: two alike would read as ears.
CREST = [
    ((26, 42, 22), (-0.90, -0.50, 0.34), (-0.70, 0.72, 0.25), 156, 50), ((-22, 44, 26), (-0.92, -0.42, 0.45), (-0.55, 0.75, 0.20), 134, 44),
    ((40, 46, 4), (0.10, -0.36, -0.95), (-0.35, 0.90, -0.30), 112, 38), ((66, 62, -6), (0.92, -0.22, 0.10), (0.35, 0.92, 0.10), 88, 34),
    ((50, 32, -22), (-0.52, -0.34, 0.78), (-0.75, 0.62, 0.22), 138, 48),
    ((-58, 58, -14), (-1.00, -0.42, -0.10), (-0.45, 0.65, -0.15), 126, 42), ((10, 42, -36), (-0.78, -0.44, -0.60), (-0.55, 0.75, -0.50), 138, 46),
    ((46, 54, -62), (0.66, -0.40, -0.75), (0.25, 0.80, -0.40), 94, 32), ((-44, 60, -70), (-0.65, -0.40, -0.80), (-0.20, 0.80, -0.35), 98, 34),
    ((-96, 106, 0), (-1.0, 0.25, 0.1), (-0.35, -0.55, 0.1), 98, 32),
]


def crest(g):
    for root, way, bend, length, width in CREST:
        way, bend = (np.array(k, float) / np.linalg.norm(k) for k in (way, bend))
        t = np.array([0, 0.30, 0.58, 0.82, 1.0])
        spots = np.array(root, float) - way * 14 + (np.outer(t, way) + np.outer(t**2 * 0.58, bend)) * length * 0.90
        # One plane for the whole bow: its back stays outside round the tip.
        across, along = np.cross(way, bend), way + np.outer(2 * t * 0.58, bend)
        strand(g, spots, np.cross(along, across) * np.sign(np.cross(way, across) @ -bend), 0.90 * width * np.array([0.62, 1.0, 0.94, 0.62, 0.03]), np.zeros(5), np.zeros(5), 3)


def strand(g, spots, ups, size, lift, hook, sides=4):
    """One lock: thick at the root, hooked at the tip."""
    u, rings, last = np.arange(sides) * 2 * np.pi / sides, [], len(spots) - 1
    for i in range(last + 1):
        way = spots[min(i + 1, last)] - spots[max(i - 1, 0)]
        way /= np.linalg.norm(way)
        top = ups[i] - way * (ups[i] @ way)
        top /= np.linalg.norm(top)
        across = np.cross(way, top)
        rings.append(spots[i] + top * lift[i] + across * hook[i] + size[i] * (np.cos(u)[:, None] * top * 0.62 + np.sin(u)[:, None] * across))
    g.loft("curl", rings, (False, False))


def fringe(g, scalp):
    front = scalp[1][:, 2] > 0.1
    points, normals = scalp[0][front], scalp[1][front]
    tree = cKDTree(points[:, :2])
    for path, width, clear in FRINGE:
        path = np.array(path, float)
        spots, ups = [], []
        for x, y in np.array([[np.interp(t, np.linspace(0, 1, len(path)), path[:, i]) for i in (0, 1)] for t in np.linspace(0, 1, 5)]):
            _, near = tree.query([x, y], k=250)
            spots.append([x, y, np.percentile(points[near, 2], 85)])
            up = normals[near].mean(0) + [0, 0, 0.5]
            ups.append(up / np.linalg.norm(up))
        spots, ups = np.array(spots), np.array(ups)
        # One even bow over the scan's bumps.
        spots[1:-1, 2] = np.maximum(spots[1:-1, 2], (spots[:-2, 2] + spots[2:, 2]) / 2)
        lift = np.array([-16, 0.3 * clear - 3, clear, 0.9 * clear, 0.6 * clear + 3])
        strand(g, spots, ups, width * np.array([0.34, 0.92, 1.0, 0.58, 0.02]), lift, np.zeros(5), 3)
    # Before the ears, over the corner of the temple.
    for side in (-1, 1):
        spots = np.array([(112, 132, 40), (104, 170, 48), (91, 204, 49), (84, 234, 40)], float) * [side, 1, 1]
        strand(g, spots, np.tile([side * 1.0, 0, 0.35], (4, 1)), 21 * np.array([0.50, 1.0, 0.86, 0.03]), np.array([0, 3, 3, 2]), np.zeros(4), 3)


def locks(g, scalp, sides=4, choice=LOCKS):
    """Curls that follow the skull and lift their tips."""
    tree = cKDTree(scalp[0])
    for k, (angle, begin, length, width, curl) in enumerate(choice):
        p, heading = WHORL.copy(), np.array([np.sin(angle), 0.1, np.cos(angle)])
        steps, at, out = 26, [], []
        for i in range(steps + 1):
            _, near = tree.query(p, k=300)
            q, m = scalp[0][near].mean(0), scalp[1][near].mean(0)
            m /= np.linalg.norm(m)
            at.append(q)
            out.append(m)
            heading = heading + np.cross(heading, m) * 0.035 * np.sign(curl) + [-0.045 if abs(angle) < 0.9 else 0, 0.06, 0]
            heading -= m * (heading @ m)
            heading /= np.linalg.norm(heading)
            p = q + heading * (begin + length) / steps
            # The fringe ends over the brows.
            if q[2] > 60 and abs(q[0]) < 96 and q[1] > 158:
                break
        at, out = np.array(at), np.array(out)
        for _ in range(4):
            at[1:-1] = (at[:-2] + 2 * at[1:-1] + at[2:]) / 4
            out[1:-1] = (out[:-2] + 2 * out[1:-1] + out[2:]) / 4
        whole = (begin + length) * (len(at) - 1) / steps
        place = (begin + np.array([0, 0.24, 0.52, 0.80, 1.0]) * (whole - begin)) / whole * (len(at) - 1)
        pick = lambda a: np.array([np.interp(place, np.arange(len(at)), a[:, i]) for i in range(3)]).T
        spots, ups = pick(at), pick(out)
        size = width * np.array([0.35, 0.95, 1.06, 0.62, 0.03])
        lift = np.array([-12, 11, 17, 21, 46]) * (1 + 0.25 * np.sin(k * 2.7)) + np.array([0, 11, 16, 7, 0]) * (abs(angle) < 0.7)
        if abs(angle) < 1:
            # Under the fringe: a raised tip would pierce it.
            lift[-1] = 6
        if abs(angle) > 1:
            # Upright tips at the sides turn their dark faces to the viewer.
            lift[-1] *= 0.65
        if -1.3 < angle < -0.5:
            # Over his right temple they lie close, or daylight shows under them.
            lift = np.minimum(lift, [0, 8, 10, 9, 22])
        hook = np.array([0, 0.10, -0.02, 0.08, 1.05]) * width * curl
        strand(g, spots, ups, size, lift, hook, 3 if begin > 100 or abs(angle) > 2.3 else sides)


TUFTS = [
    (-70, 40, 60, -48, 6, 52, 34), (70, 45, 50, 50, 8, 34, 34), (118, 90, 20, 56, 40, 10, 32), (-122, 90, 20, -60, 42, 14, 34),
    (122, 150, -40, 48, 60, -8, 32), (-120, 150, -40, -50, 60, -14, 34), (-60, 130, -140, -20, 74, -30, 38), (50, 140, -145, 16, 76, -26, 38), (0, 70, 110, -22, 66, 26, 34),
]


# Low over ears and nape: anything that rises from the crown reads as a cat's ear.
FAR_TUFTS = [(116, 122, 10, 34, 60, 6, 50), (-116, 116, 10, -44, 58, 8, 54), (-5, 135, -145, -6, 66, -34, 70)]


# Root and tip of the far fingers and the thumb, half their width.
FAR_FINGERS = [((-344, 612, 58), (-356, 696, 86), 41), ((-350, 616, 8), (-364, 708, 14), 42), ((-342, 612, -44), (-350, 688, -64), 39), ((-318, 572, 40), (-290, 636, 100), 40)]


def blade(g, root, tip, half):
    """One far finger, flat and seen from both sides."""
    way = (tip - root) / np.linalg.norm(tip - root)
    across = np.cross(way, [-1.0, -0.2, 0.0])
    across *= half / np.linalg.norm(across)
    tri = np.array([root - across, root + across, tip])
    back = np.cross(tri[1] - tri[0], tri[2] - tri[0])
    back *= -np.sign(back[0]) / np.linalg.norm(back)
    for shift, facing in ((4.0, 1), (-4.0, -1)):
        n, p = len(g.v), tri + back * shift
        front = np.cross(p[1] - p[0], p[2] - p[0]) @ back * facing < 0
        g.f.append([n, n + 1, n + 2] if front else [n, n + 2, n + 1])
        g.v += p.tolist()
        g.part += ["finger"] * 3
        g.tube += [[0.0, facing, 0.0], [0.0, facing, 0.0], [1.0, facing, 0.0]]


def coarse(g, lod, scalp):
    """Distant tiers, some 140 triangles: the near figure's outline, open wherever another piece covers the end."""
    start = len(g.v), len(g.f)
    s, c = worker.oval(4, 2.15, np.pi / 4)
    g.loft(["hem", "leg"], [np.column_stack([-(o * M) + s * w * M, np.full(4, float(down(y))), SPINE + (a + c * h) * M]) for y, o, a, w, h in LEG[[1, 9]]])
    foot(g, lod)
    g.loft("sleeve", branch(np.array([SLEEVE[0] * [1, 1, 1, 1.5, 1.5], CUFF[4] * [1, 1, 1, 0.86, 0.86]]) if lod == 1 else np.array([SLEEVE[0], CUFF[4]]), 4 if lod == 1 else 3, np.pi / 4 if lod == 1 else np.pi / 3))
    # As one wedge the hands read as bars: the palm spreads into three fingers and a thumb, two triangles each.
    g.loft(["fore", "palm"], branch([(-262, 484, -25, 48, 54), (-342, 652, 12, 34, 84)], 3, np.pi / 6))
    for root, tip, half in FAR_FINGERS:
        blade(g, np.array(root, float), np.array(tip, float), half)
    g.mirror(*start)
    turn = np.arange(6) * np.pi / 3 + np.pi / 6
    g.loft("shirt", [trunk(turn, s, lift) for s, lift in ((-0.075, 0.018), (0.46, 0.014), (0.69, 0.0) if lod == 1 else (0.79, -0.03))])
    if lod == 1:
        # The neck shows when he rears up.
        turn = np.arange(3) * 2 * np.pi / 3
        g.loft("throat", [np.column_stack([np.sin(turn) * 0.11 * M, np.full(3, float(up(s))), SPINE + (-0.025 + np.cos(turn) * 0.10) * M]) for s in (0.64, 0.86)])
        worker.spikes(g, scalp, FAR_TUFTS)
    else:
        # The collar closes with a flat lid.
        top = len(g.v) - 6
        lid = [[top, top + i, top + i + 1] for i in range(1, 5)]
        a, b, c = np.array(g.v)[lid[0]]
        g.f += [f if np.cross(b - a, c - a)[1] > 0 else f[::-1] for f in lid]


def sculpt(lod, scalp):
    g = worker.Sculpt()
    if lod:
        coarse(g, lod, scalp)
    else:
        start = len(g.v), len(g.f)
        arms(g)
        leg(g)
        foot(g)
        g.mirror(*start)
        seat(g)
        chest(g)
        hem = shell(g, "shirt", [0.02, 0.06, 0.13, 0.24, 0.38, 0.52, 0.66, 0.71], 17, 0.006, 0.02, 1.0, 0.082, wave=0.018, under=0.34, short=0.055)
        tatters(g, "rag", hem, 2, 0.020, 0.085, 0.020, 5)
        # A short dark waistcoat over it, torn off at different heights.
        hem = shell(g, "vest", [0.36, 0.44, 0.52, 0.61, 0.69], 15, 0.013, 0.36, 4.2, 0.085, 1.22, 0.003, 0.97, front=0.15)
        tatters(g, "vest", hem, 1, 0.012, 0.055, 0.014, 9)
        rags(g)
        flaps(g)
        collar(g)
        chain(g)
        locks(g, scalp)
        fringe(g, scalp)
        crest(g)
    v, f = np.array(g.v), np.array(g.f)
    if not lod:
        # Under the back of the waistcoat nobody sees the shirt.
        mid, piece = v[f].mean(1), np.array(g.part)[f[:, 0]]
        h = height_of(mid[:, 1])
        f, mid, piece = (k[~((piece == "chest") & (abs(np.arctan2(mid[:, 0], mid[:, 2] - SPINE)) > 1.7))] for k in (f, mid, piece))
        h = height_of(mid[:, 1])
        f = f[~((piece == "shirt") & (abs(np.arctan2(mid[:, 0], mid[:, 2] - SPINE)) > 0.95) & (h > 0.42) & (h < 0.66))]
    high = v[:, 1] < 60
    if not lod:
        tufts = v[:, 1] < 20
        v[tufts, 1] = 20 - (20 - v[tufts, 1]) * (20 - TIP) / (20 - v[:, 1].min())
    elif v[:, 1].min() < 60:
        v[high, 1] = 60 - (60 - v[high, 1]) * (60 - worker.CROWN) / (60 - v[:, 1].min())
    tri = v[f]
    solid = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) > 1e-3
    return v, f[solid], np.array(g.part), np.array(g.tube)
