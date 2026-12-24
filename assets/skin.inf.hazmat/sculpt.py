"""Body of the infected hazmat worker, lofted piece by piece on his rig's rest joints.

Bind space: X ahead, Y up, Z to his right. The two sides mirror each other but for a small step of the left arm.
The head is modelled upright round the neck joint and tipped up by TILT, the angle the face shader undoes.
paint.py calls sculpt(lod) and paints the result. The loft helpers are the nurse's.
"""

from pathlib import Path
import importlib.util

import numpy as np

_spec = importlib.util.spec_from_file_location("nurse_sculpt", Path(__file__).resolve().parents[1] / "skin.inf.nurse/sculpt.py")
lofts = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(lofts)
smooth, oval, spline, tube, ends, stub = lofts.smooth, lofts.oval, lofts.spline, lofts.tube, lofts.ends, lofts.stub

# Texels per metre against the jacket.
DENSITY = {"head": 2.5, "hood": 1.3, "lining": 0.35, "filter": 1.7, "grille": 2.2, "jacket": 1.2, "collar": 1.0, "strap": 1.1, "pouch": 1.0, "sleeve": 1.2, "band": 0.9, "hand": 1.4, "finger": 1.35,
           "leg": 1.2, "seat": 0.6, "boot": 1.25, "sole": 0.8, "tab": 1.0, "lock": 1.4, "stub": 0.4, "neck": 0.7}

HEAD, TILT = np.array([0.134, 1.097, 0.0]), 0.39
SHOULDER = {1: np.array([0.048, 1.073, 0.236]), -1: np.array([0.048, 1.073, -0.236])}
ELBOW = {1: np.array([0.141, 0.902, 0.345]), -1: np.array([0.117, 0.891, -0.345])}
WRIST = {1: np.array([0.240, 0.761, 0.400]), -1: np.array([0.195, 0.737, -0.400])}
KNEE = {1: np.array([0.070, 0.410, 0.190]), -1: np.array([0.070, 0.410, -0.190])}
SIDE = {1: "R", -1: "L"}
MIDDLE = 0.0  # of the trunk


def tipped(p):
    """Upright head space to bind space."""
    p = np.asarray(p, float)
    c, s = np.cos(TILT), np.sin(TILT)
    return HEAD + np.stack([c * p[..., 0] - s * p[..., 1], s * p[..., 0] + c * p[..., 1], p[..., 2]], -1)


def upright(p):
    d = np.asarray(p, float) - HEAD
    c, s = np.cos(TILT), np.sin(TILT)
    return np.stack([c * d[..., 0] + s * d[..., 1], c * d[..., 1] - s * d[..., 0], d[..., 2]], -1)


def flat_ends(grid, first=True, last=True):
    """ends() for the coarsest body: a fan from the ring's own first corner saves two triangles."""
    point = lambda ring: np.repeat(ring[:1], grid.shape[1], 0)
    return np.array([*([point(grid[0])] if first else []), *grid, *([point(grid[-1])] if last else [])])


class Body(lofts.Body):
    def crown(self, name, grid, away=None, **more):
        """A piece of the head, given upright."""
        self.add(name, tipped(grid), {"head": 1}, away=None if away is None else tipped(away), **more)


# ---------------------------------------------------------------- head

SKULL = np.array([  # height, back, front, half width
    (0.044, -0.02, 0.112, 0.044), (0.050, -0.05, 0.130, 0.060), (0.058, -0.07, 0.136, 0.071), (0.067, -0.08, 0.136, 0.080), (0.078, -0.09, 0.132, 0.087), (0.092, -0.10, 0.129, 0.092),
    (0.108, -0.10, 0.127, 0.096), (0.124, -0.10, 0.126, 0.099), (0.142, -0.10, 0.124, 0.102), (0.160, -0.10, 0.117, 0.104), (0.178, -0.10, 0.110, 0.106), (0.198, -0.10, 0.105, 0.108),
    (0.218, -0.10, 0.101, 0.109), (0.238, -0.10, 0.099, 0.110), (0.258, -0.10, 0.102, 0.110), (0.282, -0.10, 0.102, 0.108), (0.345, -0.10, 0.075, 0.098),
])
MOUTH = (0.107, 0.050, 0.036)
EYE = (0.240, 0.0565)
SNARL = 2.4


def mouth(u, v):
    """1 on the edge of the lips: a gaping square with drooping corners."""
    u, v = np.asarray(u), np.asarray(v)
    v = v + 0.10 * u * u
    return (abs(u) ** SNARL + abs(v) ** SNARL) ** (1 / SNARL)


def head(g, lod):
    rows = SKULL
    turn = np.radians([0, 7.5, 15, 23, 32, 43, 58, 84, 125])
    if lod:
        rows = rows[[0, 4, 9, 16]] if lod == 1 else rows[[1, 14]]
        turn = np.radians([0, 32, 80] if lod == 1 else [34, 110])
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
            # A rotted stub of a nose, a heavy frown over deep sockets, sharp cheekbones, a hanging jaw.
            x = x + 0.022 * bump(0, 0.184, 0.020, 0.016) + 0.018 * bump(0, 0.212, 0.013, 0.022) + 0.010 * bump(0.020, 0.176, 0.011, 0.010)
            x += 0.022 * bump(0.040, 0.268, 0.036, 0.012) + 0.012 * bump(0.076, 0.205, 0.024, 0.014)
            x -= 0.017 * bump(EYE[1], EYE[0], 0.029, 0.014) + 0.008 * bump(0.085, 0.130, 0.020, 0.030)
            x += 0.009 * bump(0, 0.058, 0.034, 0.010)
            ring = mouth(z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2])
            x += face * (0.013 * np.exp(-(((ring - 1.14) / 0.17) ** 2)) - 0.034 * smooth(1.0, 0.62, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z]))
    grid = np.array(grid)
    g.crown("head", ends(grid) if lod < 2 else ends(flat_ends(grid, False, True), True, False))


# ---------------------------------------------------------------- hood

# Rings round the face opening from the hem to the back: depth at the top, the sides and below, top, bottom, half width.
HOOD = np.array([
    # Below it ends at the chin: a head thrown back shows the shirt, not a sheet of hood.
    (0.112, 0.052, 0.080, 0.328, 0.014, 0.147), (0.138, 0.060, 0.090, 0.346, 0.004, 0.167), (0.088, 0.022, 0.050, 0.392, -0.012, 0.190), (0.004, -0.036, 0.000, 0.420, -0.050, 0.203), (-0.080, -0.100, -0.080, 0.418, -0.075, 0.206),
    (-0.166, -0.168, -0.150, 0.384, -0.075, 0.199), (-0.236, -0.224, -0.200, 0.326, -0.050, 0.180), (-0.274, -0.258, -0.244, 0.258, 0.016, 0.146), (-0.292, -0.286, -0.278, 0.200, 0.092, 0.080),
])


def hood_ring(row, a, grow=0.0):
    """a runs from the top (0) over his right to the chin (pi)."""
    top, side, low, high, bottom, wide = row
    c, s = np.cos(a), np.sin(a)
    mid = 0.205
    y = np.where(c > 0, mid + (high + grow - mid) * abs(c) ** 0.98, mid - (mid - bottom + grow) * abs(c) ** 0.90)
    z = (wide + grow) * np.sign(s) * abs(s) ** np.where(c > 0, 1.10, 1.0)
    # The two halves meet in a soft peak over the crown.
    y += (0.016 + grow) * np.exp(-((np.arctan2(s, c) / 0.50) ** 2))
    x = np.where(c > 0, side + (top - side) * abs(c) ** 1.5, side + (low - side) * abs(c) ** 1.5)
    return np.column_stack([x, y, z])


def hood(g, lod):
    n = (22, 9, 6)[lod]
    a = np.arange(n) * 2 * np.pi / n
    rows = HOOD if not lod else HOOD[[1, 4, 6]] if lod == 1 else HOOD[[1, 5]]
    rings = [hood_ring(r, a) for r in rows]
    if not lod:
        for i, ring in enumerate(rings[2:8], 2):
            # Heavy cloth: soft folds that run back from the brow, a raised seam over the crown.
            k = 0.020 * np.sin(3 * a + 1.1 * i) * np.sin(a) ** 2 + 0.018 * np.sin(5 * a - 1.7 * i) * np.sin(a) ** 2 + 0.006 * (np.arange(n) == 0)
            ring += (ring - ring.mean(0)) * [0, 1, 1] * k[:, None]
        lining = [hood_ring((0.030, -0.010, 0.030, 0.345, -0.010, 0.140), a), hood_ring((-0.06, -0.06, -0.06, 0.300, 0.10, 0.060), a)]
        g.crown("lining", np.array([rings[0], *lining]), inside=True)
    shell = np.array(rings)
    shell = (ends if lod < 2 else flat_ends)(shell, False, True)
    shell[-1] += [-0.006 * (lod < 2), 0, 0]
    g.crown("hood", shell)
    if lod:
        # The dark between cloth and face.
        ring = rings[0]
        g.crown("lining", np.array([ring, np.repeat([[0.02, 0.19, 0]], n, 0)]), away=(-0.3, 0.2, 0))


def hair(g, lod):
    if lod:
        return
    # Copper strands that fall over the brow from under the hem and down the temples.
    rng = np.random.default_rng(8)
    for z, long, lean, wide in ((-0.098, 0.105, -0.034, 0.019), (-0.080, 0.062, -0.036, 0.021), (-0.062, 0.048, -0.032, 0.022), (-0.042, 0.040, -0.030, 0.023), (-0.006, 0.042, 0.032, 0.027), (0.030, 0.036, -0.026, 0.026),
                                (0.046, 0.040, 0.034, 0.023), (0.066, 0.048, 0.034, 0.022), (0.084, 0.066, 0.034, 0.021), (0.098, 0.100, 0.030, 0.019), (-0.112, 0.150, -0.022, 0.017), (0.112, 0.150, 0.022, 0.017), (-0.118, 0.100, -0.030, 0.018), (0.118, 0.100, 0.030, 0.018)):
        out = np.sqrt(max(0.0, 1 - (z / 0.124) ** 2))
        root = np.array([0.018 + 0.074 * out, 0.336 - 0.45 * max(0, abs(z) - 0.06), z])
        # A fat curl: out over the brow, across it, and its tip rolled back in.
        turn = np.sign(lean)
        path = np.array([root, root + [0.030 * out, -long * 0.40, -turn * 0.010], root + [0.036 * out, -long * 0.85, turn * 0.012], root + [0.014 * out, -long * 1.02, turn * 0.030]])
        size = wide * np.array([0.8, 1.0, 0.85, 0.16])
        g.crown("lock", tube(np.column_stack([path, size, size * 0.72]), 4, (0, 0, 1.0)))


def filters(g, lod):
    """The two canisters of his half mask, grown into the cheeks."""
    for s in (-1, 1):
        axis = np.array([0.66, -0.10, 0.74 * s])
        axis /= np.linalg.norm(axis)
        face, n = np.array([0.112, 0.112, 0.128 * s]), (12, 6, 3)[lod]
        up = np.array([0, 1.0, 0]) - axis * axis[1]
        up /= np.linalg.norm(up)
        side, a = np.cross(up, axis), np.arange(n) * 2 * np.pi / n + np.pi / n
        ring = lambda back, r: face - axis * back + r * (np.outer(np.cos(a), up) + np.outer(np.sin(a), side))
        if lod:
            g.crown("filter", (ends if lod == 1 else flat_ends)(np.array([ring(0.085, 0.062), ring(0.0, 0.072)]), False))
            continue
        g.crown("filter", np.array([ring(0.064, 0.061), ring(0.040, 0.071), ring(0.006, 0.073), ring(0.0, 0.068), ring(0.003, 0.056), ring(0.014, 0.053)]))
        g.crown("grille", ends(np.array([ring(0.013, 0.054), ring(0.007, 0.030)]), False), away=face - axis * 0.1)


# ---------------------------------------------------------------- trunk

TRUNK = np.array([  # y, back, front, half width
    (0.600, -0.220, -0.040, 0.090), (0.650, -0.275, 0.020, 0.170), (0.700, -0.296, 0.052, 0.230), (0.750, -0.304, 0.066, 0.248), (0.800, -0.306, 0.080, 0.252), (0.850, -0.302, 0.092, 0.250), (0.900, -0.292, 0.110, 0.262), (0.950, -0.276, 0.130, 0.276),
    (1.000, -0.256, 0.148, 0.286), (1.050, -0.236, 0.160, 0.290), (1.100, -0.216, 0.166, 0.284), (1.150, -0.196, 0.156, 0.256), (1.190, -0.180, 0.136, 0.212), (1.220, -0.166, 0.110, 0.160),
])


def trunk(turn, y, off=0.0):
    back, front, wide = (np.interp(y, TRUNK[:, 0], TRUNK[:, k]) for k in (1, 2, 3))
    c, s = np.cos(turn), np.sin(turn)
    mid, half = (back + front) / 2, (front - back) / 2 + off
    return np.stack([mid + half * np.sign(c) * abs(c) ** 0.86, np.broadcast_to(y, np.shape(c)), (wide + off) * np.sign(s) * abs(s) ** 0.86], -1)


def torso_weights(grid):
    chest = smooth(0.72, 0.90, grid[..., 1])
    return {"torso": chest, "hip": 1 - chest}


def neckline(turn):
    """A torn V ahead, high behind."""
    c = np.cos(turn)
    return 1.212 - 0.115 * np.exp(-((np.arctan2(np.sin(turn), c) / 0.42) ** 2))


def shell(turn):
    """The jacket's cloth from hem to neckline, and the height of the hem."""
    top = neckline(turn)
    rows, low = [], 0.722 - 0.012 * np.cos(turn) + 0.006 * np.sin(5 * turn)
    for v in (0, 0.05, 0.17, 0.31, 0.46, 0.62, 0.78, 0.91, 1.0):
        y = low + (top - low) * v
        fold = 0.010 * np.sin(4 * turn + 12 * y + 0.7) + 0.007 * np.sin(7 * turn - 24 * y)
        rows.append(trunk(turn, y, 0.012 - 0.010 * smooth(0.20, 0.0, v) + fold * smooth(1.0, 0.8, v)))
    return rows, low


def on_jacket(turn, y, off=0.0):
    """A point `off` metres above the jacket as it is modelled, folds and flat faces included."""
    n = 22
    rows = np.array(shell(np.arange(n) * 2 * np.pi / n)[0])
    turn, y, off = np.broadcast_arrays(np.asarray(turn, float) % (2 * np.pi), y, off)
    out = []
    for t, h, d in zip(turn, y, off):
        i, f = int(t / (2 * np.pi) * n), t / (2 * np.pi) * n % 1
        line = rows[:, i] * (1 - f) + rows[:, (i + 1) % n] * f
        way = trunk(t, h, 0.1) - trunk(t, h)
        out.append([np.interp(h, line[:, 1], line[:, k]) for k in range(3)] + way / np.linalg.norm(way) * d)
    return np.array(out)


def jacket(g, lod):
    n = (22, 8, 5)[lod]
    turn = np.arange(n) * 2 * np.pi / n + np.pi * (lod == 2)
    if lod:
        rows = [0.70, 0.98, 1.20] if lod == 1 else [0.70, 1.00, 1.18]
        close = ends if lod == 1 else flat_ends
        grid = close(np.array([trunk(turn, y, 0.012) for y in rows]), False, True)
        g.add("jacket", grid, torso_weights(grid))
        # Flush with the jacket hem, or a lying body shows the road through the slit.
        low = np.array([trunk(turn, y, off) for y, off in (((0.70, 0.012), (0.62, 0.0)) if lod == 1 else ((0.70, 0.012),))])
        g.add("seat", close(low, False, True), {"hip": 1})
        return
    rows, low = shell(turn)
    # Turned in under the hem and down behind the seat's own cloth: lying down, no slit opens between the two.
    inner = trunk(turn, low - 0.026, -0.040)
    lip = rows[-1] + (rows[-1] - rows[-1].mean(0)) * [-0.42, 0, -0.42] + [0, -0.030, 0]
    grid = np.array([inner, *rows, lip])
    # What is turned in at the hem stays with the hips, or a deep bend would push it through the seat.
    w = torso_weights(grid)
    w["torso"][:2], w["hip"][:2] = 0, 1
    g.add("jacket", grid, w)
    # The shirt under it fills the collar: a head thrown forward must not open a view through the suit.
    # Its middle hangs low, clear of the raw neck a lost head leaves.
    lid = ends(lip[None] + [0, 0.006, 0], False, True)
    lid[-1] -= [0, 0.090, 0]
    g.add("neck", lid, {"torso": 1}, away=(0, 0.6, 0))
    # A fat collar rolled out over the shoulders, open over the throat.
    m = 13
    t = np.radians(np.linspace(20, 340, m))
    rear = smooth(0.2, 1.0, np.sin(t / 2))
    spine = trunk(t, neckline(t) + 0.004 - 0.066 * rear, 0.004 * rear - 0.004)
    out = np.column_stack([np.cos(t), np.zeros(m), np.sin(t)])
    fat = 0.020 + 0.006 * rear
    # The harness presses it down where it crosses, or its edge would stand up through the strap.
    pressed = np.exp(-(((np.degrees(np.pi - abs(t - np.pi)) - 96) / 36) ** 2))
    fat = fat * (1 - 0.6 * pressed)
    spine[:, 1] -= 0.032 * pressed
    ring = [spine + out * (fat * u)[:, None] + np.outer(fat * v, [0, 1.0, 0]) for u, v in ((1.0, -1.5), (1.25, 0.0), (0.3, 1.0), (-1.4, 0.7), (-3.2, -0.6))]
    g.add("collar", np.array(ring), {"torso": 1}, closed=False, away=(-0.02, 1.05, 0))
    a = np.arange(12) * 2 * np.pi / 12
    grid = np.array([trunk(a, y, off) for y, off in ((0.574, 0.0), (0.645, 0.008), (0.708, 0.006), (0.762, -0.045))])
    # Its corners stay above the raw ends of the legs.
    grid[1, :, 1] += 0.018 * abs(np.sin(a)) ** 4
    g.add("seat", ends(grid, True, False), {"hip": 1})


# The harness on the jacket: turn round the trunk in degrees, height, half width, thickness.
STRAP = np.array([
    # They end under the back belt, above the waist: a deep bend folds the jacket hem into the seat, and would take longer ends along.
    (150, 0.862, 0.045, 0.010), (147, 0.96, 0.050, 0.015), (138, 1.085, 0.057, 0.020), (118, 1.170, 0.060, 0.024), (92, 1.198, 0.061, 0.029), (68, 1.190, 0.062, 0.033), (51, 1.145, 0.063, 0.035), (43, 1.050, 0.062, 0.035), (40, 0.890, 0.036, 0.024), (37, 0.725, 0.020, 0.002),
])
BELT = 0.862


def harness(g, lod):
    for s in (-1, 1):
        if lod:
            continue
        rows = STRAP
        at = lambda off: np.array([trunk(np.radians(t) * s, y, off) for t, y, _, _ in rows])
        spine, out = at(0.004), at(0.10) - at(0.0)
        # Behind they lie on the cloth itself.
        spine[:3] = on_jacket(np.radians(rows[:3, 0]) * s, rows[:3, 1], 0.003)
        out[:, 1] += np.interp(rows[:, 1], [1.09, 1.19], [0.0, 0.09])
        out /= np.linalg.norm(out, axis=1)[:, None]
        way = np.gradient(spine, axis=0)
        across = np.cross(way, out)
        across /= np.linalg.norm(across, axis=1)[:, None]
        w, h = rows[:, 2:3], rows[:, 3:4]
        # Its sides reach into the jacket: a hunched back must not lift the strap off the cloth.
        section = ((-1.0, -1.5), (-0.86, 0.75), (0.0, 1.05), (0.86, 0.75), (1.0, -1.5))
        grid = np.array([spine + across * w * u + out * h * v for u, v in section])
        # Over the shoulder its outer half goes along with the arm, or it would stand off as a stiff plate when he reaches ahead.
        w = torso_weights(grid)
        turn = rows[:, 0]
        give = np.exp(-(((turn - 72) / 30) ** 2)) * smooth(0.95, 1.12, rows[:, 1])
        outer = (grid[..., 2] * s - spine[:, 2] * s) / rows[:, 2]
        w["arm" + SIDE[s]] = np.clip(0.18 + 0.20 * outer, 0, 0.36) * give
        w["torso"] = w["torso"] - w["arm" + SIDE[s]]
        g.add("strap", grid, w, closed=False, away=(-0.05, 1.0, 0.10 * s))
    if lod:
        return
    # The belt both straps are sewn to, round his back from one front strap to the other.
    # It follows every face of the cloth below, and both ends run in under the front straps.
    turn = np.r_[np.radians(37), np.arange(3, 20) * 2 * np.pi / 22, np.radians(323)]
    crown = np.r_[0.006, np.full(17, 0.011), 0.006]
    grid = np.array([on_jacket(turn, BELT + 0.025 * u, v if v < 0 else crown * v) for u, v in ((-1.0, -0.010), (-0.80, 0.8), (0.80, 0.8), (1.0, -0.010))])
    g.add("strap", grid, torso_weights(grid), closed=False, away=(-0.05, BELT, 0))
    # A sagging pouch on his left hip.
    c, z = oval(8, 2.3)
    body = lambda k, y, x: np.column_stack([x + c * 0.050 * k, np.full(8, y), -0.158 + z * 0.056 * k])
    grid = ends(np.array([body(0.72, 0.714, 0.052), body(1.05, 0.742, 0.058), body(1.08, 0.794, 0.062), body(0.98, 0.844, 0.066), body(0.84, 0.880, 0.068), body(0.98, 0.888, 0.070), body(0.86, 0.910, 0.068)]))
    g.add("pouch", grid, torso_weights(grid))


# ---------------------------------------------------------------- arms

# x, y, z, half depth, half thickness, place along the arm: 0 shoulder, 1 elbow.
SLEEVE = np.array([
    (-0.018, 1.115, 0.130, 0.110, 0.070, 0), (-0.018, 1.114, 0.200, 0.144, 0.108, 0), (-0.014, 1.088, 0.256, 0.156, 0.128, 0.08), (-0.004, 1.044, 0.292, 0.156, 0.134, 0.25), (0.008, 1.000, 0.314, 0.148, 0.130, 0.40),
    (0.020, 0.960, 0.330, 0.139, 0.123, 0.58),
])
# The cuff goes with the forearm: metres along the glove, radius.
CUFF = ((-0.062, 0.122), (-0.036, 0.146), (0.004, 0.147), (0.031, 0.120), (0.029, 0.100))


def sleeve_rows(s):
    ahead = frame(s)[0]
    return np.array([*placed(SLEEVE, s), *((*(base(s) + ahead * k + [0.001, 0.005, 0]), r, r * 0.93) for k, r in CUFF)])


def placed(rows, s):
    """Rows of an arm on his own side: the left hand hangs a little further back."""
    rows = np.array(rows, float)
    if s < 0:
        k = np.interp(rows[:, 5], [0, 1], [0, 1])
        rows[:, 0] -= 0.030 * k
        rows[:, 1] += 0.026 * k
        rows[:, 2] -= 0.022 * k
    return rows[:, :5] * [1, 1, s, 1, 1]


def limb(p, s, pull, fixed=5):
    """Weights of a sleeve: chest, upper arm, and forearm for its last `fixed` rows."""
    e, up, on = ELBOW[s], SHOULDER[s], WRIST[s]
    pull = np.broadcast_to(np.asarray(pull, float)[:, None], p.shape[:2])
    a, b = (on - e) / np.linalg.norm(on - e), (e - up) / np.linalg.norm(e - up)
    bend = (a + b) / np.linalg.norm(a + b)
    # The rolled cuff is the forearm's own, the cloth over the elbow gives way between.
    row = np.arange(p.shape[0])[:, None]
    low = np.where(row >= p.shape[0] - fixed, np.where(row == p.shape[0] - 5, 0.8, 1.0), 0.5 * smooth(-0.110, 0.060, (p - e) @ bend))
    if fixed == 5:
        low[-6] = 0.5
    return {"torso": 1 - pull, "arm" + SIDE[s]: pull * (1 - low), "foreArm" + SIDE[s]: pull * low}


def rolled(rows, n, across, power=2.0):
    """A tube whose last row turns back inside. tube() would take that turn for the way ahead and twist the ring."""
    rows = np.asarray(rows, float)
    grid = tube(rows[:-1], n, across, power=power)
    a, b = rows[-2], rows[-1]
    return np.array([*grid, b[:3] + (grid[-1] - a[:3]) * (b[3] / a[3])])


def arm(g, s, lod):
    rows, across = sleeve_rows(s), (1.0, 0.35, -0.2 * s)
    if lod:
        n = (6, 4)[lod - 1]
        if lod == 2:
            # The open end lies in the chest and covers the raw end of a lost arm; elbow and cuff keep their corners in.
            rows[0, 1:] = 1.090, 0.120 * s, 0.135, 0.105
            rows[5, 3:] *= 0.92
            rows[8, 3:] *= 0.84
        rows[8, 3:] *= 0.78
        rows[8, :3] -= frame(s)[0] * 0.012
        grid = tube(rows[[0, 3, 5, 8] if lod == 1 else [0, 5, 8]], n, across, np.pi / n)
        # Closed round the wrist: the glove starts inside, on the same bone, and cannot leave it.
        grid = (ends if lod == 1 else flat_ends)(grid, False, True)
        g.add("sleeve", grid, limb(grid, s, [0, 0.8, 1, 1, 1][: len(grid)], 2))
        return
    n = 16
    t = np.arange(n) * 2 * np.pi / n
    grid = rolled(rows, n, across, power=2.1)
    for i in range(1, 9):
        k = 0.022 * np.sin(2 * t + 1.7 * i + s) * smooth(1, 4, i) + 0.018 * np.sin(3 * t - 2 * i) * smooth(1, 4, i) + 0.045 * np.array([0, 0, 0, 0.3, -0.5, 0.2, -0.5, 0.3, 0.2])[i]
        grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
    g.add("sleeve", grid, limb(grid, s, [0, 0.10, 0.36, 0.70, 0.90, 1, 1, 1, 1, 1, 1]))
    # The ribbed knit between cuff and glove.
    ahead = frame(s)[0]
    at = lambda k, r: (*(base(s) + ahead * k), r, r * 0.92)
    grid = rolled([at(-0.020, 0.100), at(0.030, 0.111), at(0.068, 0.114), at(0.086, 0.105), at(0.074, 0.070)], 10, frame(s)[2])
    # Closed behind the glove: a bent wrist must not open a view through the sleeve.
    grid = np.array([*grid, np.repeat([base(s) + ahead * 0.030], 10, 0)])
    g.add("band", grid, {"foreArm" + SIDE[s]: 1})


def base(s):
    """Where the glove begins."""
    return np.array([0.082, 0.850, 0.382 * s]) + (np.array([-0.006, -0.012, 0.004]) if s < 0 else 0)


def frame(s):
    """Ahead along the hand, palm side (inwards), thumb side (ahead of him)."""
    ahead = np.array([0.70, -0.64, 0.24 * s])
    ahead /= np.linalg.norm(ahead)
    thumb = np.array([0.62, 0.72, -0.30 * s])
    thumb -= ahead * (thumb @ ahead)
    thumb /= np.linalg.norm(thumb)
    palm = np.cross(ahead, thumb)
    return ahead, palm * -np.sign(palm[2]) * s, thumb


BIG = 2.0


def domed(grid, r):
    """A fat round fingertip."""
    end = grid[-1].mean(0)
    on = end - grid[-2].mean(0)
    on /= np.linalg.norm(on)
    return np.array([*grid, end + on * r * 0.46 + (grid[-1] - end) * 0.66, np.repeat([end + on * r * 0.72], grid.shape[1], 0)])


def hand(g, s, lod):
    """A swollen paw: broad palm, four fat crooked fingers and a thumb that reach for him."""
    side = SIDE[s]
    ahead, palm, thumb = frame(s)
    at = lambda along, beside, out: base(s) + BIG * (ahead * along + thumb * beside + palm * out)
    joint = {"hand" + side: 1}
    if lod:
        near, far = [(*at(-0.022, 0, 0), 0.090, 0.084), (*at(0.040, 0.002, 0), 0.112, 0.078), (*at(0.100, 0, 0.026), 0.088, 0.054)], [(*at(-0.026, 0, 0), 0.056, 0.052), (*at(0.092, 0, 0.020), 0.104, 0.066)]
        w = {"foreArm" + side: np.array([1, 0.2, 0, 0] if lod == 1 else [1, 0, 0]), "hand" + side: np.array([0, 0.8, 1, 1] if lod == 1 else [0, 1, 1])}
        if lod == 1:
            path = np.array([(*at(0.020, 0.026, 0.012), 0.036, 0.034), (*at(0.058, 0.056, 0.040), 0.032, 0.030)])
            g.add("finger", ends(tube(path, 3, thumb), False), {"foreArm" + side: np.array([0.4, 0, 0]), "hand" + side: np.array([0.6, 1, 1])})
        g.add("hand", (ends if lod == 1 else flat_ends)(tube(np.array(near if lod == 1 else far), 5 if lod == 1 else 4, thumb, np.pi / 4), False), w)
        return
    rows = np.array([(*at(-0.014, 0, 0), 0.0430 * BIG, 0.0390 * BIG), (*at(-0.002, 0, 0), 0.0460 * BIG, 0.0400 * BIG), (*at(0.012, 0.001, 0), 0.0475 * BIG, 0.0385 * BIG), (*at(0.038, 0.001, 0), 0.0530 * BIG, 0.0365 * BIG), (*at(0.062, 0, 0.002), 0.0520 * BIG, 0.0270 * BIG)])
    g.add("hand", ends(tube(rows, 12, thumb, power=2.3), False), {"foreArm" + side: np.array([1, 1, 0.80, 0.25, 0, 0]), "hand" + side: np.array([0, 0, 0.20, 0.75, 1, 1])})
    for beside, long, spread, curl, r in ((0.0400, 0.066, 0.50, (-4, 30, 62), 0.0168), (0.0136, 0.076, 0.18, (4, 36, 64), 0.0176), (-0.0136, 0.075, -0.20, (2, 34, 64), 0.0170), (-0.0390, 0.068, -0.58, (8, 36, 64), 0.0156)):
        # Each root starts inside the palm, or a bent wrist would show its open end.
        p, path = np.array([0.050, beside, 0.000]), [np.array([0.038, beside * 0.78, 0.0])]
        for share, a in zip((0.42, 0.34, 0.24), np.radians(curl)):
            p = p + long * share * np.array([np.cos(a), spread * abs(np.cos(a)), np.sin(a)])
            path.append(p)
        path = np.array(path)
        rows = np.array([(*at(*q), r * k * BIG, r * k * 0.96 * BIG) for q, k in zip(path, (0.84, 1.08, 1.10, 1.02))])
        g.add("finger", domed(tube(rows, 7, thumb), r * BIG), joint)
    # Its root gives way with the palm it grows from, or a bent wrist would tear it off and show its open end.
    root = np.array([0.60, 0.25, 0, 0, 0, 0])
    path = np.array([at(0.012, 0.022, 0.012), at(0.026, 0.042, 0.022), at(0.042, 0.053, 0.034), at(0.060, 0.055, 0.044)])
    grid = tube(np.column_stack([path, np.array([0.0120, 0.0200, 0.0215, 0.0195]) * BIG, np.array([0.0110, 0.0195, 0.0205, 0.0185]) * BIG]), 7, thumb)
    g.add("finger", domed(grid, 0.0195 * BIG), {"foreArm" + side: root, "hand" + side: 1 - root})


# ---------------------------------------------------------------- legs

LEG = np.array([  # y, x, half depth, z, half width
    (0.760, -0.120, 0.160, 0.118, 0.105), (0.700, -0.118, 0.166, 0.144, 0.142), (0.650, -0.114, 0.164, 0.168, 0.146), (0.600, -0.108, 0.158, 0.188, 0.140), (0.550, -0.100, 0.150, 0.206, 0.130), (0.500, -0.094, 0.151, 0.208, 0.131),
    # Gathered: it bags over the knee and is drawn in at the hem.
    (0.455, -0.092, 0.181, 0.214, 0.150), (0.415, -0.097, 0.192, 0.220, 0.154), (0.375, -0.107, 0.186, 0.221, 0.146), (0.330, -0.116, 0.168, 0.217, 0.128), (0.290, -0.124, 0.152, 0.214, 0.118),
])
FOOT = {1: (np.array([-0.100, 0, 0.226]), 0.15), -1: (np.array([-0.100, 0, -0.226]), -0.15)}


def shaft(y):
    """How much of a boot's height follows the foot; the rest leans with the shin."""
    return smooth(0.260, 0.150, y)


def below_knee(p, s, lod=0):
    """How far a point follows the shin. What is behind the joint gives way later, or it would swing through the
    thigh when he folds up."""
    x, y = KNEE[s][0] + 0.040 - p[..., 0], p[..., 1] - 0.460
    # The cloth over the crease folds in under the thigh, so that hem and boot come out below it.
    back = smooth(*((112, 70) if lod == 2 else (126, 84)), np.degrees(np.arctan2(np.maximum(x, 0), -y)))
    front = smooth(0.460, 0.350, p[..., 1])
    # The hem itself hangs on the shin all round, or it would open behind the boot.
    return np.maximum(front + (back - front) * smooth(0.0, 0.12, x), smooth(0.400, 0.330, p[..., 1]))


def leg_weights(p, s, lod=0):
    y, side = p[..., 1], SIDE[s]
    hip = 0.85 * smooth(0.60, 0.76, y)
    low = below_knee(p, s, lod)
    foot = shaft(y)
    return {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: (1 - hip) * low * (1 - foot), "foot" + side: (1 - hip) * low * foot}


def hemmed(weights, rows):
    """The last rows, turned in behind the hem, move as one with it."""
    for w in weights.values():
        w[-rows:] = w[-rows - 1]
    return weights


def leg(g, s, lod):
    rows = LEG[:, [1, 0, 3, 2, 4]] * [1, 1, s, 1, 1]
    # He stands on his right leg, its knee drawn in.
    if s > 0:
        k = np.interp(rows[:, 1], [0.32, 0.44, 0.58, 0.72], [0.2, 1, 1, 0])
        rows[:, 0] += 0.012 * k
        rows[:, 2] -= 0.030 * k
    n = (14, 6, 4)[lod]
    if lod:
        keep = [0, 4, 7, 10] if lod == 1 else [0, 6, 10]
        rows = rows[keep]
        rows[0, 3:] *= 0.72 if lod == 1 else 0.50  # its open top stays inside the jacket
        grid = tube(rows, n, (1, 0, 0), np.pi / n)
        if lod == 2:
            grid += (grid - grid.mean(1)[:, None]) * 0.14
        grid = (ends if lod == 1 else flat_ends)(grid, False, True)
        g.add("leg", grid, hemmed(leg_weights(grid, s, lod), 1))
        boot(g, s, lod)
        return
    grid = tube(rows, n, (1, 0, 0), power=2.2)
    t = np.arange(n) * 2 * np.pi / n
    for i in range(1, len(grid)):
        k = 0.030 * np.sin(2 * t + 1.7 * i + 2 * s) + 0.032 * np.sin(3 * t - 2.1 * i) + 0.030 * np.array([0, 0, 0, 0, -0.6, 0, 0.4, 0.6, 0.4, 0, 0])[i]
        k = k * (1 - smooth(4, 1, i) * smooth(-0.2, 0.4, -np.cos(t)))
        grid[i] += (grid[i] - grid[i].mean(0)) * k[:, None]
        grid[i, :, 1] += 0.012 * np.sin(2 * t + 2.4 * i + s) * smooth(2, 5, i) - 0.030 * smooth(-0.2, 1, -np.cos(t)) * smooth(7, 10, i)
    # Behind, the top slips steeply under the seat: two lumpy sheets side by side would cut each other in steps.
    grid[:4, :, 0] += np.array([0.090, 0.064, 0.030, 0.006])[:, None] * smooth(0.0, 0.8, -np.cos(t))
    inner = grid[-1] + (grid[-1] - grid[-1].mean(0)) * -0.42 + [0, 0.030, 0]
    # Closed behind the hem: whatever opens between it and the boot shows dark cloth, not the road behind him.
    within = np.repeat([inner.mean(0) + [0, 0.012, 0]], n, 0)
    grid = np.array([grid[0], *grid, inner, within])  # open at the top, deep in the trunk
    g.add("leg", grid, hemmed(leg_weights(grid, s), 2))
    boot(g, s, lod)


def boot(g, s, lod):
    side = SIDE[s]
    centre, splay = FOOT[s]
    ahead, across = np.array([np.cos(splay), 0, np.sin(splay)]), np.array([-np.sin(splay), 0, np.cos(splay)])

    def ring(n, y, back, toe, half, lift=0.0, start=0.0):
        c, z = oval(n, 2.5, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        width = 1.09 * half * (0.86 + 0.20 * smooth(-0.05, 0.12, along))
        q = centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width, across)
        q[:, 1] = y + lift * smooth(-0.1, 1, c)
        return q

    def spread(q):
        # The top of the shaft gives way with the hem round it.
        foot = shaft(q[..., 1])
        low = np.ones(foot.shape) if lod else 1 - (1 - below_knee(q, s)) * smooth(0.27, 0.36, q[..., 1])
        return {"foot" + side: foot, "shin" + side: (1 - foot) * low, "leg" + side: (1 - foot) * (1 - low)}

    if lod:
        n = 6 if lod == 1 else 4
        k = np.pi / n
        far = 0.225 if lod == 1 else 0.245
        rows = [ring(n, 0, -0.195, far, 0.122, start=k), ring(n, 0.120, -0.195, far - 0.005, 0.120, start=k), ring(n, 0.205, -0.180, 0.100, 0.110, start=k), ring(n, 0.350, -0.130, 0.040, 0.092 if lod == 1 else 0.080, start=k)]
        grid = ends(np.array(rows), True, False) if lod == 1 else flat_ends(np.array([rows[0], rows[1], rows[3]]), True, False)
        g.add("boot", grid, spread(grid))
        return
    joint = {"foot" + side: 1}
    n = 16
    sole = [ring(n, 0.012, -0.184, 0.202, 0.102), ring(n, 0.018, -0.193, 0.213, 0.111), ring(n, 0.050, -0.196, 0.218, 0.115), ring(n, 0.070, -0.176, 0.194, 0.097)]
    g.add("sole", ends(np.array(sole), True, False), joint)
    # Deep lugs round the rim, a heel block.
    for along, beside in ((0.160, 0.042), (0.160, -0.042), (0.098, 0.076), (0.098, -0.076), (0.026, 0.076), (0.026, -0.076), (-0.130, 0.044), (-0.130, -0.044)):
        at = centre + ahead * along + across * beside
        u, v = np.array([1, 1, -1, -1]) * (0.022 if along > 0 else 0.040), np.array([1, -1, -1, 1]) * (0.022 if along > 0 else 0.030)
        block = lambda k, y: at + np.multiply.outer(u * k, ahead) + np.multiply.outer(v * k, across) + np.array([0, y, 0])
        g.add("sole", ends(np.array([block(1.08, 0.028), block(1.0, 0.0)]), False), joint)
    n = 16
    upper = [
        ring(n, 0.060, -0.182, 0.200, 0.102), ring(n, 0.100, -0.186, 0.210, 0.110, 0.004), ring(n, 0.142, -0.182, 0.198, 0.107, 0.014), ring(n, 0.172, -0.176, 0.150, 0.098, 0.020),
        ring(n, 0.196, -0.170, 0.085, 0.092, 0.028), ring(n, 0.226, -0.162, 0.052, 0.090, 0.026), ring(n, 0.262, -0.160, 0.046, 0.093, 0.012), ring(n, 0.306, -0.154, 0.046, 0.092), ring(n, 0.348, -0.120, 0.022, 0.066),
    ]
    upper = np.array(upper)
    upper[4:8] += (upper[4:8] - upper[4:8].mean(1)[:, None]) * (0.045 * np.cos(np.arange(n) * 2 * np.pi / n * 3) * np.array([1, -1, 1, -1])[:, None])[:, :, None]
    g.add("boot", upper, spread(upper))
    local = upper - centre
    fore, wide, high = local @ ahead, local @ across, upper[..., 1]

    def over(h, w, off):
        """A point `off` metres above the instep at height h, w beside its middle."""
        front = [i for i in range(n) if fore[2, i] > fore[2].mean() - 0.02]
        line = sorted((np.interp(h, high[1:7, i], wide[1:7, i]), np.interp(h, high[1:7, i], fore[1:7, i])) for i in front)
        at = np.interp(w, *zip(*line))
        lean = ahead * 0.62 + across * 5.5 * w + np.array([0, 0.78, 0])
        return centre + ahead * at + across * w + [0, h, 0] + lean / np.linalg.norm(lean) * off

    # Two yellow tabs across the instep.
    for low in (0.172, 0.216):
        v = np.linspace(-1, 1, 6)
        rows = []
        for up, off in ((-0.018, -0.010), (-0.010, 0.013), (0.010, 0.013), (0.018, -0.010)):
            y = low + 0.012 + up * (1 - 0.25 * abs(v) ** 6) - 0.012 * abs(v) ** 2.2
            rows.append(np.array([over(h, w, o) for h, w, o in zip(y, v * 0.070, off - 0.010 * abs(v) ** 8 * (off > 0))]))
        g.add("tab", np.array(rows), joint, closed=False, away=centre + [0, 0.12, 0])


# ---------------------------------------------------------------- inside


def neck(g, lod):
    n = (10, 4, 3)[lod]
    c, s = oval(n)
    # It spreads into his chest, which closes the open collar.
    rows = [(1.060, 0.010, 0.128, 0.190), (1.120, 0.030, 0.112, 0.128), (1.165, 0.056, 0.092, 0.090), (1.215, 0.074, 0.086, 0.082)]
    up = np.array([0, 0.10, 0.75, 1])
    if lod:
        rows, up = [rows[0], rows[-1]], up[[0, -1]]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y) + 0.25 * c * a * (y > 1.13), s * b]) for y, x, a, b in rows]), {"torso": 1 - up, "head": up})


# Raw ends of what is cut: middle, direction, radius.
def cuts():
    out = {"head": ((0.050, 1.172, 0.0), (0.22, 1, 0), 0.098)}
    for s in (-1, 1):
        k, rows = SIDE[s], placed(SLEEVE, s)
        ahead = frame(s)[0]
        out["arm" + k] = (np.array([-0.012, 1.066, 0.312 * s]), (0.12, -0.40, s), 0.100)
        out["foreArm" + k] = (rows[5, :3] - [0, 0.006, 0], ELBOW[s] - SHOULDER[s], 0.106)
        out["hand" + k] = (base(s) + ahead * 0.044, ahead, 0.074)
        out["leg" + k] = ((-0.100, 0.650, 0.188 * s), (0.05, -1.0, 0.12 * s), 0.098)
        out["shin" + k] = ((-0.072, 0.610, 0.198 * s - (0.024 if s > 0 else 0)), (0.0, -1.0, 0.0), 0.080)
    return out


# Share of the foot in the raw end of a shin. It lies high in the thigh, where no fold of the knee bares it; shinDrop lets it
# out below the cloth by this share once the shin is gone.
SHIN_DROP = (0.066, 0.040, 0.050)


def stubs(g, lod):
    """Bloody ends inside the clothes, shown when what follows them is gone."""
    joints = {"head": {"torso": 1} if lod < 2 else {"torso": 0.84, "head": 0.16}}
    for s in (-1, 1):
        k = SIDE[s]
        joints.update({"arm" + k: {"torso": 0.80, "arm" + k: 0.20} if lod < 2 else {"torso": 0.62, "arm" + k: 0.38}, "hand" + k: {"foreArm" + k: 1}, "foreArm" + k: {"arm" + k: 0.82, "foreArm" + k: 0.18}, "leg" + k: {"hip": 0.6, "leg" + k: 0.4}, "shin" + k: {"leg" + k: 1 - SHIN_DROP[lod], "foot" + k: SHIN_DROP[lod]}})
    for name, (at, way, r) in cuts().items():
        way = np.array(way, float) / np.linalg.norm(way)
        if lod:
            if lod == 2 and name.startswith(("hand", "leg")):
                continue
            # Deep inside, or a bent wrist or hip would show it on a whole body.
            if name.startswith("hand"):
                at, r = np.array(at) - way * 0.025, r * 0.8
            elif name.startswith("leg"):
                at, r = np.array(at) - way * 0.045, r * 0.75
            elif name == "head":
                # On top of the jacket's closed lid, or a lost head would leave no wound.
                at = np.array(at) + way * (0.050 if lod == 1 else 0.045)
                r = r * (0.95 if lod == 1 else 0.80)
            elif name.startswith("shin"):
                r = r * 1.10
                if lod == 2:
                    # Its two rings do not fold in at the knee.
                    at = np.array(at) - [0.026, 0.054, 0]
            elif lod == 2 and name.startswith("arm"):
                at, r = np.array([-0.040, 1.030, 0.220 * np.sign(at[2])]), r * 0.62
            ring = tube([(*at, r * 0.9, r * 0.9), (*(np.array(at) + way), r, r)], (4, 3)[lod - 1], np.cross(way, [0.3, 0.2, 1.0]))[0]
            g.add("stub", np.array([ring, np.repeat([at + way * (0.060 if name.startswith("shin") else 0.030 if name.startswith("foreArm") else 0.012)], len(ring), 0)]), joints[name], away=at - way)
            continue
        if name.startswith("leg"):
            # Torn meat in the middle of the wound painted on the seat, and nearly as firm on the hips.
            way = np.array([0, -0.65, 0.76 * np.sign(at[2])])
            at, r, joints[name] = np.array([-0.058, 0.652, 0.176 * np.sign(at[2])]) + way * 0.004, 0.050, {"hip": 0.75, "leg" + name[3:]: 0.25}
        stub(g, at, way, r, joints[name], 8)
        if name.startswith(("arm", "foreArm", "shin", "hand", "leg")):
            # Torn, not sawn: a ragged edge and meat that bulges out.
            grid = g.pieces[-1]["grid"]
            k = 0.16 * np.sin(np.arange(8) * 2.3 + 1) + 0.07 * np.sin(np.arange(8) * 3.9)
            grid[1] += (grid[1] - grid[1].mean(0)) * np.append(k, k[0])[:, None]
            grid[-1] += way * (0.046 if name.startswith("hand") else 0.026)


def sculpt(lod):
    lofts.DENSITY = dict(DENSITY)
    if lod:
        lofts.DENSITY.update(head=3.2 if lod == 1 else 3.8, hood=1.5, boot=1.3)
    g = Body()
    head(g, lod)
    hair(g, lod)
    filters(g, lod)
    hood(g, lod)
    if lod < 2:
        neck(g, lod)
    jacket(g, lod)
    harness(g, lod)
    for s in (-1, 1):
        arm(g, s, lod)
        hand(g, s, lod)
        leg(g, s, lod)
    stubs(g, lod)
    return lofts.assemble(g)
