"""Clean body of the infected nurse, lofted piece by piece.

The decimated scan tore at the collar and the shoulders and had mitts for hands. Here each garment,
limb and lock of hair is its own tube with its own joint weights. Bind space: X ahead, Y up, Z to her
right. paint.py calls sculpt(lod) and paints the result; both keep each piece's own strip of the atlas.
"""

import numpy as np

JOINTS = ["root", "hip", "torso", "head", "armL", "armR", "foreArmL", "foreArmR", "handL", "handR",
          "legL", "legR", "shinL", "shinR", "footL", "footR"]
P = {name: i for i, name in enumerate(JOINTS)}
# Rest joints of her rig, right side (the left one mirrors them closely enough for cloth).
SHOULDER, ELBOW, WRIST = np.array([-0.024, 0.898, 0.194]), np.array([0.021, 0.702, 0.433]), np.array([0.08, 0.642, 0.498])
# Texels per metre against the dress.
DENSITY = {"head": 2.3, "ear": 1.6, "neck": 1.5, "hand": 1.35, "finger": 1.3, "lapel": 1.5, "collar": 1.4, "cap": 1.2, "lock": 0.8,
           "eye": 1.6, "teeth": 2.2, "stub": 0.5, "lining": 0.4, "pelvis": 0.4}


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def oval(n, power=2.0, start=0.0):
    t = start + np.arange(n) * 2 * np.pi / n
    s, c = np.sin(t), np.cos(t)
    return np.sign(c) * abs(c) ** (2 / power), np.sign(s) * abs(s) ** (2 / power)


def spline(points, steps):
    p = np.asarray(points, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for t in np.linspace(0, len(p) - 1, steps):
        i = min(int(t), len(p) - 2)
        u = t - i
        a, b, c, d = q[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u**2 + (3 * b - a - 3 * c + d) * u**3))
    return np.array(out)


def tube(rows, n, across, start=0.0, power=2.0):
    """Tube along a path. Rows: x, y, z, half width along `across`, half depth beside it."""
    rows = np.asarray(rows, float)
    c, s = oval(n, power, start)
    rings = []
    for i, (x, y, z, w, h) in enumerate(rows):
        t = rows[min(i + 1, len(rows) - 1), :3] - rows[max(i - 1, 0), :3]
        t /= max(np.linalg.norm(t), 1e-9)
        side = np.asarray(across, float) - t * np.dot(across, t)
        side /= np.linalg.norm(side)
        rings.append(np.array([x, y, z]) + c[:, None] * side * w + s[:, None] * np.cross(t, side) * h)
    return np.array(rings)


def ends(grid, first=True, last=True):
    """Close a tube's ends in a point."""
    point = lambda ring: np.repeat(ring.mean(0)[None], grid.shape[1], 0)
    return np.array([*([point(grid[0])] if first else []), *grid, *([point(grid[-1])] if last else [])])


class Body:
    def __init__(self):
        self.pieces = []

    def add(self, name, grid, weights, closed=True, away=None, inside=False):
        """A grid of rows by columns. `weights` maps joint to a value, one per row or one per vertex.
        Faces turn out of the tube, or away from the point `away`."""
        grid = np.asarray(grid, float)
        rows, cols = grid.shape[:2]
        w = np.zeros((rows, cols, len(JOINTS)))
        for joint, value in weights.items():
            value = np.asarray(value, float)
            w[:, :, P[joint]] = value[:, None] if value.ndim == 1 else value
        if closed:
            grid, w = np.concatenate([grid, grid[:, :1]], 1), np.concatenate([w, w[:, :1]], 1)
        w = np.maximum(w, 0)
        w /= w.sum(2, keepdims=True)
        m, n = grid.shape[:2]
        j, i = (q.ravel() for q in np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing="ij"))
        a, b, c, d = j * n + i, j * n + i + 1, (j + 1) * n + i, (j + 1) * n + i + 1
        faces = np.concatenate([np.stack([a, b, d], 1), np.stack([a, d, c], 1)])
        p = grid.reshape(-1, 3)
        cross = lambda f: np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
        faces = faces[np.linalg.norm(cross(faces), axis=1) > 1e-7]
        if away is None:
            # Out of the ring each face sits on.
            middle = grid[:, : n - 1].mean(1)
            row = faces.min(1) // n
            centre = (middle[row] + middle[np.minimum(row + 1, m - 1)]) / 2
            outward = np.einsum("ij,ij->", p[faces].mean(1) - centre, cross(faces))
        else:
            outward = np.einsum("ij,ij->", p[faces].mean(1) - np.asarray(away, float), cross(faces))
        if (outward < 0) != inside:
            faces = faces[:, ::-1]
        self.pieces.append(dict(name=name, grid=grid, faces=faces, weights=w.reshape(-1, len(JOINTS))))


# ---------------------------------------------------------------- head and hair

SKULL = [  # y, back, front, half width
    (0.993, -0.115, -0.03, 0.036), (1.013, -0.15, -0.009, 0.053), (1.027, -0.17, -0.007, 0.06), (1.041, -0.185, -0.009, 0.0655),
    (1.055, -0.2, -0.0095, 0.071), (1.069, -0.21, -0.0085, 0.076), (1.083, -0.22, -0.007, 0.081), (1.097, -0.228, -0.009, 0.086), (1.112, -0.234, -0.013, 0.09),
    (1.13, -0.24, -0.016, 0.0945), (1.147, -0.245, -0.0185, 0.098), (1.166, -0.25, -0.018, 0.101), (1.188, -0.25, -0.018, 0.103),
    (1.22, -0.25, -0.03, 0.1), (1.25, -0.19, -0.07, 0.075),
]
MOUTH = (1.053, 0.034, 0.0315)
EYE = (1.147, 0.043)


def head(g, lod):
    rows = np.array(SKULL)
    turn = np.radians([0, 6, 12, 19, 27, 36, 46, 58, 74, 95, 125, 155])
    if lod:
        rows = rows[[0, 4, 10, 13]] if lod == 1 else rows[[0, 8, 13]]
        # The chin hangs over the collar.
        rows[0] = 0.99, -0.13, -0.016, 0.05
        turn = np.radians([0, 38, 95] if lod == 1 else [30, 110])
        turn = np.r_[turn, 2 * np.pi - turn[::-1]] if lod == 2 else np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    else:
        turn = np.r_[turn, np.pi, 2 * np.pi - turn[:0:-1]]
    c, s = np.cos(turn), np.sin(turn)
    grid = []
    for y, back, front, wide in rows:
        # The face is a flatter curve than the skull behind it.
        mid = back + (front - back) * 0.42
        x = mid + np.where(c > 0, np.sign(c) * abs(c) ** 0.86 * (front - mid), c * (mid - back))
        z = wide * np.sign(s) * abs(s) ** 0.9
        if not lod:
            face = c > 0.2
            bump = lambda cz, cy, sz, sy: np.exp(-(((abs(z) - cz) / sz) ** 2) - ((y - cy) / sy) ** 2) * face
            x = x + 0.024 * bump(0, 1.1, 0.0125, 0.0115) + 0.012 * bump(0, 1.121, 0.0085, 0.024)
            x += 0.007 * bump(0.03, 1.174, 0.028, 0.011) + 0.006 * bump(0.062, 1.108, 0.024, 0.02)
            x -= 0.0115 * bump(0.044, 1.147, 0.026, 0.0125)
            u, v = z / MOUTH[1], (y - MOUTH[0]) / MOUTH[2]
            ring = np.hypot(u, v)
            x += face * (0.006 * np.exp(-(((ring - 1.08) / 0.22) ** 2)) - 0.034 * smooth(0.98, 0.55, ring))
        grid.append(np.column_stack([x, np.full(len(turn), y), z]))
    g.add("head", ends(np.array(grid)) if lod < 2 else np.array(grid), {"head": 1})
    skin = np.array(grid).reshape(-1, 3)
    skin = skin[skin[:, 0] > -0.09]
    eyes(g, lod, skin)
    if lod:
        return
    teeth(g, skin)
    for side in (-1, 1):
        a = np.arange(6) * 2 * np.pi / 6
        ring = lambda k, out: np.column_stack([-0.128 - np.cos(a) * 0.02 * k - 0.5 * out, 1.118 + np.sin(a) * 0.034 * k + 0.2 * out, np.full(6, side * (0.106 + out))])
        g.add("ear", ends(np.array([ring(0.7, -0.02), ring(1.0, 0.012), ring(0.82, 0.018), ring(0.4, 0.014)]), False), {"head": 1}, away=(-0.12, 1.118, 0))


def on_face(skin, y, z):
    """Depth of the face at a height and a side."""
    d = (skin[:, 1] - np.asarray(y)[..., None]) ** 2 + (skin[:, 2] - np.asarray(z)[..., None]) ** 2 + 2e-6
    w = d**-1.5
    return (w * skin[:, 0]).sum(-1) / w.sum(-1)


def eyes(g, lod, skin):
    """Glowing almonds that lie in their sockets, the outer corners raised."""
    n = (12, 6, 4)[lod]
    a = np.arange(n) * 2 * np.pi / n
    big = (1, 1.25, 1.5)[lod]
    for side in (-1, 1):
        across, up = 0.0205 * big * np.cos(a), 0.0128 * big * np.sin(a) * (1 - 0.3 * np.cos(a) ** 2)
        tilt = 0.36
        z = side * (EYE[1] + across * np.cos(tilt) - up * np.sin(tilt))
        y = EYE[0] + across * np.sin(tilt) + up * np.cos(tilt)
        lift = (0.0045, 0.006, 0.009)[lod]
        # Coarse faces are flat: a plane through the socket clears them.
        x = on_face(skin, y, z) if lod == 0 else np.full(n, -0.036) - 0.25 * (side * z - EYE[1])
        # The inner corner sits beside the bridge of the nose and must clear it.
        x = x + (0.004 * np.clip(-np.cos(a), 0, 1) if lod == 0 else 0)
        ring = np.column_stack([x + lift, y, z])
        middle = ring.mean(0) + [0.0045 if lod == 0 else 0.002, 0, 0]
        g.add("eye", np.array([ring, np.repeat(middle[None], n, 0)]), {"head": 1}, away=(-0.12, EYE[0], side * 0.02))


def teeth(g, skin):
    """Two bare rows behind the lips."""
    u = np.linspace(-0.8, 0.8, 9)
    for way in (1, -1):
        bow = np.sqrt(1 - u**2)
        root = MOUTH[0] + way * MOUTH[2] * ((0.92 if way > 0 else 0.84) * bow)
        lip = on_face(skin, np.full(9, MOUTH[0] + way * MOUTH[2] * 1.05), u * MOUTH[1] * 0.9)
        long = (0.0125 if way > 0 else 0.0105) * (0.75 + 0.25 * bow)
        rows = [np.column_stack([lip - 0.003 - 0.008 * u**2 - k, root - way * long * t, u * MOUTH[1] * 0.94]) for t, k in ((-0.15, 0.002), (1, 0.0035))]
        g.add("teeth", np.array(rows), {"head": 1}, closed=False, away=(-0.2, MOUTH[0], 0))


MANE = np.array([-0.165, 1.13, 0.0])


def scalp(turn, rise, lift=0.0):
    """Surface of the hair: angle round the head (0 ahead, positive to her right), rise from the ear line."""
    turn, rise = np.asarray(turn, float), np.asarray(rise, float)
    c, s = np.cos(turn), np.sin(turn)
    deep = np.where(c > 0, 0.188, 0.152)
    down = np.where(rise < 0, 0.2, np.where(c > 0, 0.148, 0.134))
    return MANE + np.stack([np.cos(rise) * c * (deep + lift), np.sin(rise) * (down + lift), np.cos(rise) * s * (0.142 + lift)], -1)


def hairline(turn):
    """Where the hair ends: over the brow, behind the ears, at the nape."""
    a = np.degrees(abs((np.asarray(turn) + np.pi) % (2 * np.pi) - np.pi))
    return np.radians(np.interp(a, [0, 28, 50, 68, 85, 105, 180], [29, 27, 24, 17, -6, -44, -64]))


def tucked(p):
    """Hair under the cap lies flat, so none of it comes through the crown."""
    d = (p - CAP) @ UPWARD
    under = np.hypot((p - CAP) @ AHEAD / 0.112, p[..., 2] / 0.122) < 1
    return p - (np.maximum(d - 0.022, 0) * under)[..., None] * UPWARD


def skull(turn, y, inset):
    """Surface of the head at angles round it and heights, sunk in by `inset`."""
    back, front, wide = (np.interp(y, [r[0] for r in SKULL], [r[k] for r in SKULL]) for k in (1, 2, 3))
    c, s = np.cos(turn), np.sin(turn)
    mid = back + (front - back) * 0.42
    return np.stack([mid + c * (np.where(c > 0, front - mid, mid - back) - inset), y, s * (wide - inset)], -1)


def hair(g, lod):
    n, m = ((16, 5), (8, 4), (6, 3))[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    # Without its locks the shell carries their bulk behind the ears.
    full = (0, 0.024, 0.05)[lod] * smooth(0.1, -0.7, np.cos(turn))
    grid = [scalp(turn, hairline(turn) + (np.pi / 2 - hairline(turn)) * t, 0.004 * np.sin(turn * 7) * (1 - t) if lod == 0 else full * (1 - t)) for t in np.linspace(0, 1, m)]
    grid = [tucked(row) for row in grid]
    if lod == 0:
        # The hair slopes down onto the skin, so there is no hollow at the temples and behind the ears.
        skin = lambda row, low, inset: skull(turn, np.clip(row[:, 1] - low, 1.02, 1.21), inset)
        for i, near in enumerate((0.62, 0.3)):
            grid[i] = grid[i] + (skin(grid[i], 0, -0.012) - grid[i]) * near * smooth(0.95, 0.5, np.cos(turn))[:, None]
        edge = skin(grid[0], 0.03, 0.006)
        grid = [edge, edge * 0.4 + grid[0] * 0.6 - [0, 0.008, 0], *grid]
    else:
        # Close the shell under the ears: nobody looks into an empty wig.
        grid = [np.repeat([[-0.13, 1.09, 0.0]], n, 0), *grid]
    g.add("hair", np.array(grid), {"head": 1}, away=MANE - [0, 0.03 * (lod > 0), 0])
    for path, w in LOCKS if lod == 0 else [LOCKS[i] for i in FAR]:
        path = np.asarray(path)
        if lod == 2:
            break
        rows = spline(path, (7 if len(path) > 6 else 6) if lod == 0 else 3)
        rows = tucked(rows)
        t = np.linspace(0, 1, len(rows))
        size = w * np.interp(t, [0, 0.2, 0.6, 1], [0.45, 1, 0.86, 0.28])
        grid = tube(np.column_stack([rows, size, size * 0.86]), 4 if lod == 0 else 3, (0.2, 0.3, 1.0), np.pi / 4)
        g.add("lock", ends(grid, False), {"head": 1})


def drape(a0, a1, r0, r1, lift, flick, width, sag=0.0, curl=None):
    """A lock along the scalp from one spot to another; `flick` bends the loose end off the head."""
    out = []
    for t in np.linspace(0, 1, 5):
        a, r = np.radians(a0 + (a1 - a0) * t), np.radians(r0 + (r1 - r0) * t - sag * np.sin(np.pi * t))
        out.append(scalp(a, r, lift * np.sin(np.pi * min(0.75 * t + 0.25, 1)) ** 0.6 - 0.036 * (1 - t) ** 5))
    out = np.array(out)
    out[-1] += np.asarray(flick) * 0.55
    out = [*out, out[-1] + np.asarray(flick)]
    if curl:
        out.append(out[-1] + np.asarray(curl))
    return np.array(out), width


def locks():
    out = []
    # The fringe sweeps from the parting over the brow to both sides.
    for a0, a1, r0, r1, lift in ((-22, 62, 44, 30, 0.012), (-26, 80, 54, 38, 0.02), (-16, 96, 64, 24, 0.02), (-30, 48, 40, 26, 0.008)):
        out.append(drape(a0, a1, r0, r1, lift, (-0.02, -0.014, 0.022), 0.017, 3))
    for a0, a1, r0, r1, lift in ((-20, -66, 42, 24, 0.01), (-24, -84, 52, 14, 0.016), (-32, -72, 40, 4, 0.012)):
        out.append(drape(a0, a1, r0, r1, lift, (0.004, -0.03, -0.014), 0.016))
    # Big ropes back over her right side, their ends curling free.
    for a0, a1, r0, r1, lift, flick in (
        (50, 150, 44, 11, 0.026, (-0.045, -0.006, 0.026)), (60, 128, 40, 2, 0.028, (-0.01, -0.012, 0.05)), (66, 112, 30, -14, 0.022, (0.0, -0.03, 0.04)),
        (84, 165, 34, 13, 0.024, (-0.05, -0.008, 0.02)), (92, 140, 24, -22, 0.022, (-0.02, -0.006, 0.045)), (92, 118, 14, -36, -0.004, (0.012, -0.036, 0.012)),
    ):
        out.append(drape(a0, a1, r0, r1, lift, flick, 0.0215, curl=(flick[0] * 0.5 + 0.012, -0.014 if r1 > 10 else -0.004, flick[2] * 0.7)))
    for a0, a1, r0, r1, lift, flick in (
        (-48, -140, 44, 11, 0.024, (-0.045, -0.006, -0.024)), (-58, -118, 38, 0, 0.026, (0.0, -0.03, -0.036)), (-64, -96, 26, -26, 0.02, (0.018, -0.03, -0.022)),
        (-78, -160, 34, 13, 0.022, (-0.05, -0.008, -0.016)), (-92, -132, 22, -24, 0.022, (-0.018, -0.006, -0.042)), (-92, -118, 14, -36, -0.004, (0.014, -0.034, -0.01)),
    ):
        out.append(drape(a0, a1, r0, r1, lift, flick, 0.0215, curl=(flick[0] * 0.5 + 0.012, -0.014 if r1 > 10 else -0.004, flick[2] * 0.7)))
    # The back: rows of ropes from the crown to the nape, turned a little so none lies parallel.
    for i, a in enumerate(range(118, 246, 21)):
        out.append(drape(a - 8, a + 9 * (-1) ** i, 27, -48 - 9 * (i % 2), 0.018 + 0.007 * (i % 2), (-0.012 - 0.01 * (i % 3), -0.03, 0.02 * np.sin(np.radians(a))), 0.027))
    # A second storey stands off the head and curls up at the ends, fuller on her right.
    for a0, a1, r0, r1, lift, flick in (
        (70, 118, 46, 24, 0.045, (-0.03, 0.012, 0.05)), (88, 146, 40, 6, 0.05, (-0.036, -0.004, 0.044)), (104, 160, 48, 26, 0.045, (-0.055, 0.014, 0.022)),
        (118, 168, 30, -8, 0.046, (-0.05, -0.002, 0.02)), (-76, -124, 46, 22, 0.042, (-0.03, 0.01, -0.044)), (-94, -150, 38, 4, 0.046, (-0.042, -0.004, -0.034)),
        (-112, -166, 46, 24, 0.042, (-0.055, 0.012, -0.018)), (150, 186, 36, 2, 0.044, (-0.05, -0.004, -0.008)), (80, 112, 32, -22, 0.0, (0.004, -0.03, 0.012)),
    ):
        out.append(drape(a0, a1, r0, r1, lift, flick, 0.0215, curl=(flick[0] * 0.3 + 0.008, 0.02, flick[2] * 0.35)))
    return out


LOCKS = locks()
FAR = [7, 8, 13, 14]

CAP = np.array([-0.146, 1.203, 0.0])
LEAN = np.radians(27)
AHEAD, UPWARD = np.array([np.cos(LEAN), np.sin(LEAN), 0]), np.array([-np.sin(LEAN), np.cos(LEAN), 0])


def cap(g, lod):
    n = (20, 8, 5)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    c, s = np.cos(turn), np.sin(turn)

    def ring(k, up):
        # Higher in front, dipping at the sides.
        rise = up * (0.07 + 0.05 * smooth(-0.7, 1, c) + 0.004 * np.cos(2 * turn))
        return CAP + np.multiply.outer(c * np.where(c > 0, 0.122, 0.104) * k, AHEAD) + np.multiply.outer(s * 0.124 * k, [0, 0, 1.0]) + np.multiply.outer(rise, UPWARD)

    rows = [ring(0.93, 0.05), ring(0.99, 0), ring(1.1, 0.97), ring(1.09, 1.0), ring(1.0, 0.95)]
    if lod:
        rows = [ring(0.98, 0), ring(1.1, 1.0)]
    g.add("cap", ends(np.array(rows), False), {"head": 1})
    if lod == 0:
        # Hair fills the cap from below: no view through between its brim and the locks.
        brim = ring(0.97, 0.03)[::2]
        g.add("hair", ends(brim[None], False), {"head": 1}, away=CAP + UPWARD)


# ---------------------------------------------------------------- dress

BODICE = np.array([  # y, back, front, half width
    (0.677, -0.072, 0.097, 0.099), (0.713, -0.073, 0.094, 0.095), (0.72, -0.068, 0.087, 0.089), (0.745, -0.085, 0.083, 0.09), (0.775, -0.11, 0.083, 0.098),
    (0.803, -0.135, 0.087, 0.109), (0.83, -0.152, 0.088, 0.119), (0.857, -0.165, 0.073, 0.127), (0.884, -0.171, 0.044, 0.13), (0.908, -0.171, 0.012, 0.123), (0.93, -0.166, -0.02, 0.1), (0.948, -0.158, -0.045, 0.07),
])


def trunk(turn, y, fine=True):
    """Points of the bodice at angles round it and one height."""
    back, front, wide = (np.interp(y, BODICE[:, 0], BODICE[:, k]) for k in (1, 2, 3))
    c, s = np.cos(turn), np.sin(turn)
    mid, half = (back + front) / 2, (front - back) / 2
    x, z = mid + half * np.sign(c) * abs(c) ** 0.92, wide * np.sign(s) * abs(s) ** 0.92
    if fine:
        bust = np.exp(-(((abs(z) - 0.052) / 0.036) ** 2) - ((y - 0.832) / 0.034) ** 2) * (c > 0)
        x = x + 0.02 * bust - 0.008 * np.exp(-((z / 0.018) ** 2) - ((y - 0.84) / 0.03) ** 2) * (c > 0)
    return np.stack([x, np.broadcast_to(y, np.shape(x)), z], -1)


def front(y, z):
    """The bodice's surface ahead at a height and a side."""
    a = np.linspace(-1.5, 1.5, 121)
    out = []
    for yy, zz in zip(np.atleast_1d(y), np.atleast_1d(z)):
        p = trunk(a, yy)
        out.append([np.interp(zz, p[:, 2], p[:, 0]), yy, zz])
    return np.array(out)


def bodice(g, lod):
    n = (24, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    ys = BODICE[:, 0] if not lod else BODICE[[0, 2, 6, 11], 0] if lod == 1 else BODICE[[0, 6, 11], 0]
    grid = np.array([trunk(turn, y, lod == 0) for y in ys])
    if lod:
        # The top ring stands up as the collar.
        grid[-1] = np.column_stack([-0.1 + 0.07 * np.cos(turn), np.full(n, 0.982), 0.07 * np.sin(turn)])
    y = grid[:, :, 1]
    chest = smooth(0.66, 0.8, y)
    # Shoulders lift a little with the arms.
    g.add("dress", ends(grid, False), {"torso": np.vstack([chest, chest[-1:]]), "hip": 1 - np.vstack([chest, chest[-1:]])})
    skirt(g, lod)
    if lod == 0:
        lapels(g)


def lapels(g):
    """The open collar: a fold round the neck and two pointed lapels down to the first button."""
    for s in (-1, 1):
        # Down the edge of the opening; the outer edge runs to a point and back in.
        t = np.linspace(0, 1, 8)
        y = 0.942 - 0.09 * t
        inner = np.interp(t, [0, 0.5, 1], [0.05, 0.034, 0.002])
        outer = np.interp(t, [0, 0.12, 0.2, 1], [0.062, 0.09, 0.096, 0.006])
        drop = np.interp(t, [0, 0.2, 1], [0.0, 0.012, 0.012])
        rows = []
        for k, lift in ((0.0, -0.002), (0.02, 0.0065), (0.5, 0.0085), (1.0, 0.0055), (1.03, -0.004)):
            zz = inner + (outer - inner) * k
            p = front(np.clip(y - drop * k, 0.82, 0.947), s * zz)
            rows.append(p + [lift, 0.4 * lift, 0])
        g.add("lapel", np.array(rows), {"torso": 1}, closed=False, away=(-0.3, 0.8, 0))
    # Round the nape and down to the notch on each side.
    a = np.radians(np.linspace(-118, 118, 15))
    c, s = -np.cos(a), np.sin(a)
    tip = smooth(70, 112, abs(np.degrees(a)))
    ring = lambda r, y, ahead: np.column_stack([-0.1 + c * r + ahead * tip, y, s * (r - 0.012 * tip)])
    fall = 0.944 - 0.012 * tip
    rows = [ring(0.056, 0.945 - 0.03 * tip, 0.006), ring(0.0625, 0.977 - 0.03 * tip, 0.012), ring(0.068, 0.978 - 0.034 * tip, 0.014),
            ring(0.096, fall - 0.006 - 0.02 * tip, 0.019), ring(0.09, fall - 0.01 - 0.02 * tip, 0.014)]
    g.add("collar", np.array(rows), {"torso": 1}, closed=False, away=(-0.1, 0.93, 0))


SKIRT = np.array([  # y, back, front, half width
    (0.682, -0.064, 0.086, 0.089), (0.655, -0.083, 0.098, 0.108), (0.615, -0.107, 0.108, 0.136), (0.57, -0.129, 0.118, 0.163), (0.525, -0.147, 0.129, 0.189), (0.482, -0.16, 0.139, 0.211), (0.44, -0.171, 0.149, 0.231),
])


def skirt(g, lod):
    n = (32, 10, 8)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod else 0)
    c, s = np.cos(turn), np.sin(turn)
    rows = SKIRT if not lod else SKIRT[[0, 3, 6]] if lod == 1 else SKIRT[[0, 6]]
    signed = (np.degrees(turn) + 180) % 360 - 180
    # Hem: ragged, longest in front of the placket, torn open beside it on her right.
    hem = 0.012 * np.sin(turn * 9 + 1) + 0.01 * np.sin(turn * 14 + 2.2)
    hem = hem - 0.05 * np.exp(-(((signed - 6) / 14) ** 2)) + 0.105 * np.exp(-(((signed - 28) / 8) ** 2)) - 0.012 * np.exp(-(((signed - 60) / 16) ** 2)) + 0.03 * np.exp(-(((signed + 150) / 7) ** 2))
    grid = []
    for y, back, ahead, wide in rows:
        t = (0.682 - y) / 0.242
        fold = 1 + (0.03 * np.sin(9 * turn + 0.8) + 0.022 * np.sin(5 * turn + 2)) * t * (lod == 0)
        q = np.column_stack([(back + ahead) / 2 + c * (ahead - back) / 2 * fold, y + (hem * smooth(0.45, 1, t) if not lod else -0.03 * np.exp(-((signed / 30) ** 2)) * (t > 0.9)), s * wide * fold])
        grid.append(q)
    grid = np.array(grid)

    def weights(p):
        y, z = p[:, :, 1], p[:, :, 2]
        leg = 0.62 * smooth(0.6, 0.43, y) * smooth(0.0, 0.1, abs(z))
        return {"hip": 1 - leg, "legR": leg * (z > 0), "legL": leg * (z <= 0)}

    g.add("skirt", grid, weights(grid))
    if lod == 0:
        inner = np.array([grid[-1] * [0.985, 1, 0.985], grid[2] * [0.8, 1, 0.8]])
        g.add("lining", inner, weights(inner), inside=True)
    k = (8, 5, 4)[lod]
    a, b = oval(k)
    rows = [(0.44, 0.03, 0.05), (0.47, 0.07, 0.115), (0.54, 0.085, 0.13), (0.62, 0.07, 0.1)]
    rows = rows if not lod else rows[:3:2]
    if lod == 0:
        g.add("pelvis", ends(np.array([np.column_stack([-0.02 + a * w, np.full(k, y), b * d]) for y, w, d in rows]), True, False), {"hip": 1})


def sleeve(g, s, lod):
    side = "R" if s > 0 else "L"
    rows = np.array([
        (-0.06, 0.898, 0.085, 0.06, 0.038), (-0.06, 0.918, 0.12, 0.079, 0.052), (-0.052, 0.921, 0.155, 0.09, 0.066), (-0.042, 0.898, 0.192, 0.09, 0.07),
        (-0.034, 0.868, 0.22, 0.079, 0.062), (-0.032, 0.86, 0.227, 0.084, 0.067), (-0.024, 0.834, 0.25, 0.087, 0.07), (-0.0235, 0.832, 0.252, 0.08, 0.064), (-0.03, 0.855, 0.232, 0.05, 0.045),
    ])
    pull = np.array([0.02, 0.3, 0.62, 0.9, 1, 1, 1, 1, 1])
    if lod:
        keep = [1, 3, 6] if lod == 1 else [1, 6]
        rows, pull = rows[keep], pull[keep]
    n = (12, 5, 4)[lod]
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    if not lod:
        # Gathers of the puff, and a band turned up at the cuff.
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, 5):
            grid[i] += (grid[i] - grid[i].mean(0)) * (0.045 * np.sin(3 * t + 1.3 * i + s))[:, None]
    if lod:
        grid, pull = ends(grid), np.r_[pull[:1], pull, 1]
    g.add("sleeve", grid, {"torso": 1 - pull, "arm" + side: pull})


def neck(g, lod):
    n = (8, 5, 4)[lod]
    c, s = oval(n)
    rows = [(0.915, -0.092, 0.064, 0.062), (0.94, -0.094, 0.05, 0.05), (0.963, -0.096, 0.0435, 0.043), (0.975, -0.0965, 0.0425, 0.042), (0.987, -0.097, 0.0425, 0.042), (1.004, -0.098, 0.044, 0.043), (1.03, -0.1, 0.047, 0.047)]
    up = np.array([0, 0, 0.15, 0.35, 0.55, 0.85, 1])
    if lod:
        rows, up = [(y, x, a * 1.3, b * 1.3) for y, x, a, b in (rows[1], rows[-1])], up[[1, -1]]
    g.add("neck", np.array([np.column_stack([x + c * a, np.full(n, y), s * b]) for y, x, a, b in rows]), {"torso": 1 - up, "head": up})
    if not lod:
        c, s = oval(7)
        stub = np.array([np.column_stack([-0.096 + c * a, y + 0.007 * np.cos(np.arange(7) * 2.4) * (y > 0.96), s * a]) for y, a in ((0.93, 0.041), (0.972, 0.0385), (0.978, 0.027))])
        g.add("stub", ends(stub, False), {"torso": 1})


# ---------------------------------------------------------------- limbs

def stub(g, at, way, r, joint, n=6):
    """A bloody end inside a limb, shown when what follows it is gone."""
    at, way = np.asarray(at, float), np.asarray(way, float) / np.linalg.norm(way)
    across = np.cross(way, [0.3, 0.2, 1.0])
    rows = [(*(at - way * 0.05), r, r), (*(at - way * 0.004), r * 0.97, r * 0.97)]
    grid = ends(tube(rows, n, across), False)
    grid[1] += np.multiply.outer(0.007 * np.sin(np.arange(n) * 2.6), way)
    g.add("stub", grid, joint if isinstance(joint, dict) else {joint: 1})


def arm(g, s, lod):
    side, flip = ("R" if s > 0 else "L"), np.array([1, 1, s])
    down, on = ELBOW - SHOULDER, WRIST - ELBOW
    path = [(0.08, 0.045), (0.3, 0.043), (0.46, 0.038), (0.6, 0.0405), (0.74, 0.0415), (0.88, 0.0365), (1.0, 0.0325)]
    rows = [(*(SHOULDER + down * t + [0.006 * np.sin(np.pi * t), 0, 0]), r, r * 0.92) for t, r in path]
    rows += [(*(ELBOW + on * t), r, r * 0.86) for t, r in ((0.45, 0.0295), (0.9, 0.0275), (1.12, 0.029))]
    fore = np.array([0, 0, 0, 0, 0.06, 0.24, 0.55, 0.92, 0.5, 0])
    palm = np.array([0, 0, 0, 0, 0, 0, 0, 0.02, 0.5, 1])
    if lod:
        keep = [1, 4, 9] if lod == 1 else [1, 9]
        rows, fore, palm = [rows[i] for i in keep], fore[keep], palm[keep]
    n = (8, 4, 3)[lod]
    grid = tube(np.array(rows) * [1, 1, s, 1, 1], n, (1, 0.3, 0), np.pi / 4)
    g.add("arm", grid, {"arm" + side: 1 - fore - palm, "foreArm" + side: fore, "hand" + side: palm})
    if not lod:
        stub(g, [-0.038, 0.885, s * 0.186], [0.1, -0.3, s], 0.047, "torso")
        stub(g, (ELBOW + down * 0.01) * flip, down * flip, 0.024, "arm" + side)
        stub(g, (WRIST - on * 0.07) * flip, on * flip, 0.0195, "foreArm" + side)
    hand(g, s, side, on / np.linalg.norm(on), lod)


def hand(g, s, side, d, lod):
    """An open claw: a palm, four spread crooked fingers and a thumb."""
    a = np.array([1.0, 0.1, 0]) - d * d[0]
    a /= np.linalg.norm(a)
    b = np.cross(a, d)  # out of the palm
    b *= -np.sign(b[1])
    flip = np.array([1, 1, s])
    at = lambda along, beside, out: (WRIST + d * along + a * beside + b * out) * flip
    joint = {"hand" + side: 1}
    across = a * flip
    if lod:
        rows = [(*at(0.0, 0, 0), 0.029, 0.022), (*at(0.05, 0, 0.004), 0.04, 0.02), (*at(0.1, 0, 0.03), 0.028, 0.012)]
        g.add("hand", ends(tube(rows if lod == 1 else [rows[0], rows[2]], 4 if lod == 1 else 3, across, np.pi / 4), False), joint)
        return
    rows = [(*at(0.006, 0, 0), 0.0285, 0.0225), (*at(0.02, 0.001, 0.001), 0.034, 0.0215), (*at(0.04, 0.001, 0.0), 0.0385, 0.019), (*at(0.054, 0, 0.001), 0.036, 0.0155)]
    g.add("hand", ends(tube(rows, 9, across, power=2.4), False), joint)
    for beside, length, spread, curl, r in ((0.027, 0.054, 0.3, 0.9, 0.0112), (0.0085, 0.06, 0.08, 1.05, 0.0116), (-0.0105, 0.056, -0.13, 0.8, 0.0112), (-0.027, 0.045, -0.36, 1.1, 0.01)):
        # Knuckles arch back, the tips hook in.
        path = [at(0.043, beside, -0.002), at(0.043 + length * 0.42, beside + spread * length * 0.42, -0.009),
                at(0.043 + length * 0.8, beside + spread * length * 0.8, -0.001 + 0.013 * curl), at(0.043 + length * 0.9, beside + spread * length * 0.92, 0.012 + 0.024 * curl)]
        rows = np.column_stack([np.array(path), [r, r * 1.06, r * 0.92, r * 0.6], [r, r, r * 0.88, r * 0.5]])
        g.add("finger", ends(tube(rows, 5, across, 0.3), False), joint)
    path = [at(0.012, 0.024, 0.004), at(0.03, 0.046, 0.013), at(0.05, 0.058, 0.022), at(0.066, 0.054, 0.036)]
    rows = np.column_stack([np.array(path), [0.0145, 0.0135, 0.0115, 0.0065], [0.013, 0.0125, 0.0105, 0.006]])
    g.add("finger", ends(tube(rows, 5, b * flip, 0.3), False), joint)


KNEE = np.array([0.014, 0.2235, 0.265])
LEG = np.array([  # centre x, y, z, half depth, half width
    (-0.018, 0.57, 0.082, 0.07, 0.066), (-0.02, 0.49, 0.112, 0.073, 0.068), (-0.018, 0.42, 0.146, 0.063, 0.06), (-0.01, 0.37, 0.17, 0.054, 0.053), (-0.004, 0.33, 0.189, 0.0535, 0.052), (-0.015, 0.29, 0.21, 0.054, 0.05),
    (-0.03, 0.25, 0.24, 0.05, 0.045), (-0.045, 0.21, 0.274, 0.037, 0.034), (-0.048, 0.13, 0.297, 0.032, 0.031),
])


def leg(g, s, lod):
    side = "R" if s > 0 else "L"
    rows = LEG if not lod else LEG[[1, 4, 8]] if lod == 1 else LEG[[1, 8]]
    n = (8, 5, 4)[lod]
    grid = tube(rows * [1, 1, s, 1, 1], n, (1, 0, 0), np.pi / n if lod else 0)
    y = rows[:, 1]
    hip = 0.55 * smooth(0.47, 0.58, y)
    low = smooth(0.29, 0.2, y)
    # The ankle bends above the collar: what stands inside the shoe goes with it.
    foot = smooth(0.245, 0.2, y)
    g.add("leg", ends(grid, True, False) if not lod else grid, {k: np.r_[v[:1], v] if not lod else v for k, v in {"hip": hip, "leg" + side: (1 - hip) * (1 - low), "shin" + side: low * (1 - foot), "foot" + side: foot}.items()})
    if not lod:
        stub(g, np.array([-0.031, 0.24, 0.249]) * [1, 1, s], np.array([-0.1, -0.86, 0.46]) * [1, 1, s], 0.026, "leg" + side)
    shoe(g, s, side, lod)


def shoe(g, s, side, lod):
    centre, ahead = np.array([-0.006, 0, s * 0.3]), np.array([0.985, 0, s * 0.17])
    across = np.array([-s * 0.17, 0, 0.985])

    def ring(n, y, back, toe, half, lift=0.0, start=0.0):
        c, z = oval(n, 2.5, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        # The ball is wider than the heel.
        width = half * (0.86 + 0.18 * smooth(-0.03, 0.09, along))
        q = centre + np.multiply.outer(along, ahead) + np.multiply.outer(z * width, across)
        q[:, 1] = y + lift * smooth(-0.2, 1, c)
        return q

    joint = {"foot" + side: 1}
    if lod:
        n = 6 if lod == 1 else 4
        k = np.pi / n
        rows = [ring(n, 0, -0.142, 0.15, 0.082, start=k), ring(n, 0.09, -0.14, 0.146, 0.08, start=k), ring(n, 0.2, -0.125, 0.0, 0.053, start=k)]
        g.add("shoe", ends(np.array(rows if lod == 1 else rows[::2]), True, lod == 1), joint)
        return
    n = 14
    sole = [ring(n, 0.0, -0.143, 0.151, 0.082, 0.005), ring(n, 0.036, -0.146, 0.156, 0.085), ring(n, 0.039, -0.137, 0.146, 0.077)]
    g.add("sole", ends(np.array(sole), True, False), joint)
    upper = [
        ring(n, 0.034, -0.139, 0.148, 0.079), ring(n, 0.066, -0.143, 0.154, 0.083, 0.004), ring(n, 0.098, -0.141, 0.139, 0.079, 0.012), ring(n, 0.124, -0.137, 0.104, 0.07, 0.022),
        ring(n, 0.148, -0.132, 0.062, 0.061, 0.026), ring(n, 0.192, -0.124, 0.01, 0.055, 0.024), ring(n, 0.197, -0.116, 0.002, 0.048, 0.024), ring(n, 0.17, -0.105, -0.008, 0.04, 0.012),
    ]
    g.add("shoe", np.array(upper), joint)


# ---------------------------------------------------------------- assembly

def pack(sizes):
    """Shelf-pack rectangles (width, height) into a unit square. Returns scale and corners."""
    order = np.argsort([-h for _, h in sizes])
    lo, hi, best = 0.05, 20.0, None
    for _ in range(40):
        k, pad = (lo + hi) / 2, 0.006
        x = y = pad
        shelf, spots, fits = 0.0, [None] * len(sizes), True
        for i in order:
            w, h = sizes[i][0] * k, sizes[i][1] * k
            fits &= w <= 1 - 2 * pad
            if x + w > 1 - pad:
                x, y, shelf = pad, y + shelf + pad, 0.0
            spots[i] = (x, y)
            x, shelf = x + w + pad, max(shelf, h)
        if fits and y + shelf <= 1 - pad:
            best, lo = (k, spots), k
        else:
            hi = k
    return best


def assemble(body):
    """Points, faces, uv, weights, piece names, and each point's place (across, along) on its piece in metres."""
    sizes = []
    for p in body.pieces:
        q, k = p["grid"], DENSITY.get(p["name"], 1)
        sizes.append((max(np.linalg.norm(np.diff(q, axis=1), axis=2).sum(1).max(), 0.02) * k, max(np.linalg.norm(np.diff(q, axis=0), axis=2).mean(1).sum(), 0.02) * k))
    scale, spots = pack(sizes)
    out, base = [], 0
    for number, (p, (sw, sh), (x, y)) in enumerate(zip(body.pieces, sizes, spots)):
        q = p["grid"]
        across = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=1), axis=2).max(0))]
        along = np.r_[0, np.cumsum(np.maximum(np.linalg.norm(np.diff(q, axis=0), axis=2).mean(1), 1e-4))]
        grid = np.stack(np.meshgrid(across / across[-1], along / along[-1]), 2).reshape(-1, 2)
        count = q.shape[0] * q.shape[1]
        out.append((q.reshape(-1, 3), p["faces"] + base, grid * [sw * scale, sh * scale] + [x, y], p["weights"], np.full(count, p["name"]), grid, np.full(count, number)))
        base += count
    return tuple(map(np.concatenate, zip(*out)))


def sculpt(lod):
    g = Body()
    cap(g, lod)
    head(g, lod)
    hair(g, lod)
    neck(g, lod)
    bodice(g, lod)
    for s in (-1, 1):
        sleeve(g, s, lod)
        arm(g, s, lod)
        leg(g, s, lod)
    return assemble(g)
