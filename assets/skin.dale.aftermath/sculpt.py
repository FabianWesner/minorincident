"""Dale after the outbreak, authored from nothing on the rest joints of his rig: two-tone cap, silver hair and beard,
plaid shirt under a buckled pocket vest, blue cargo jeans with a bandaged knee, lugged work boots.

The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the
rig carries it. Whatever both sides share is built for the right one and repeated on the left, which borrows
its paint. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.spatial import Delaunay, cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from authored import Body, between, curve, rigid, side_of, spline, spow, step, tube, unit  # noqa: E402

RIG = json.loads((ROOT / ".cache/assets/figures/dale.aftermath.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.50
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.137, 0.0500, 0.0275, 0.0225
MOUTH_V, MOUTH_W = 0.060, 0.030


def from_head(q):
    q = np.asarray(q, float)
    return np.stack([NECK[0] + q[..., 0] * C - q[..., 1] * S, NECK[1] + q[..., 0] * S + q[..., 1] * C, q[..., 2]], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([x * C + y * S, -x * S + y * C, p[..., 2]], -1)


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (0.000, 0.042, 0.066, -0.095), (0.010, 0.064, 0.086, -0.110), (0.030, 0.086, 0.097, -0.125), (0.060, 0.102, 0.103, -0.138), (0.090, 0.111, 0.104, -0.148),
    (0.120, 0.114, 0.102, -0.152), (0.150, 0.112, 0.100, -0.152), (0.190, 0.108, 0.096, -0.150), (0.240, 0.100, 0.085, -0.140),
]
FACE_MID = -0.045


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """Height of the closed lips: one corner drawn up."""
    w = np.asarray(w, float)
    return MOUTH_V + 0.003 * np.minimum(np.abs(w / MOUTH_W), 1.5) ** 2 - 0.10 * w


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.90) * w0
    u = FACE_MID + np.where(c > 0, spow(c, 0.78) * (f - FACE_MID), spow(c, 0.9) * (FACE_MID - b))
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e = eye_r(w, v)
    # A big rounded nose with wings, its bridge running up between the brows.
    lift = 0.0400 * np.exp(-((a / 0.0190) ** 2.6) - (np.abs(v - 0.0965) / 0.0190) ** 2.6) + 0.018 * bump(0, 0.120, 0.012, 0.024) + 0.012 * bump(0.0190, 0.0920, 0.0090, 0.0095)
    lift -= 0.008 * np.exp(-((e / 1.30) ** 4))
    lift += 0.010 * np.sqrt(np.clip(1 - e**2, 0, 1))
    # Heavy brow, full cheeks, bags under the eyes.
    lift += 0.009 * bump(0.046, 0.173, 0.032, 0.011)
    lift += 0.009 * bump(0.070, 0.092, 0.026, 0.020)
    lift += 0.003 * bump(EYE_W, 0.108, 0.024, 0.006)
    away = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.8)) ** 4))
    lift += 0.0045 * lips * np.exp(-(((away + 0.007) / 0.006) ** 2))
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.90), -1, 1))


def throat(points):
    """The neck stands in the collar: its foot belongs to the chest."""
    return [between("torso", "head", step(1.026, 1.068, p[1])) for p in points]


# Bearings and heights of the plain face of the two far tiers.
FAR_FACE = {1: ([-112, -66, -26, 0, 26, 66, 112], [0.004, 0.050, 0.096, 0.225]), 2: ([-100, -45, 45, 100], [0.004, 0.080, 0.225])}


def far_face(lod, turn, v):
    """A place on the flat facets of a far tier's face."""
    turns, vs = FAR_FACE[lod]
    rows = np.array([face_at(np.radians(turns), np.full(len(turns), h)) for h in vs])
    row = np.array([np.interp(v, vs, rows[:, j, k]) for j in range(len(turns)) for k in range(3)]).reshape(-1, 3)
    return np.array([np.interp(turn, turns, row[:, k]) for k in range(3)])


def head(g):
    inside = from_head([-0.04, 0.12, 0])
    neck = [(-0.012, 0.966, 0, 0.094, 0.082), (-0.017, 0.985, 0, 0.080, 0.080), (-0.024, 1.003, 0, 0.065, 0.066), (-0.031, 1.024, 0, 0.056, 0.056), (-0.042, 1.072, 0, 0.057, 0.057), (-0.052, 1.120, 0, 0.060, 0.060)]
    if g.lod:
        turns, vs = np.radians(FAR_FACE[g.lod][0]), FAR_FACE[g.lod][1]
        g.grid("face", from_head([face_at(turns, np.full(len(turns), v)) for v in vs]), rigid("head"), closed=False, out=inside, role=-1)
        g.grid("neck", tube([(-0.028, 0.985, 0, 0.060, 0.058), (-0.045, 1.090, 0, 0.056, 0.056)], 5 if g.lod == 1 else 4), throat, role=-1)
        if g.lod == 1:
            wound(g, np.array([-0.030, 1.012, 0.0]), np.array([0.10, 0.995, 0.0]), 0.044, rigid("torso"), tip=np.array([-0.004, 1.066, 0.0]))
            g.both(lambda side: g.add("ear", from_head(np.array([[0.008, 0.136, side * 0.108], [-0.050, 0.142, side * 0.142], [-0.046, 0.074, side * 0.134], [-0.006, 0.066, side * 0.104]])), [(0, 1, 2), (0, 2, 3)], rigid("head"), out=from_head([-0.08, 0.10, side * 0.06]), role=-1))
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (10, 1.02), (9, 1.34)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for v, ws in ((0.140, (0, 0.010)), (0.124, (0, 0.012)), (0.112, (0, 0.011, 0.020)), (0.102, (0, 0.011, 0.022)), (0.092, (0, 0.012, 0.0255)), (0.082, (0, 0.012, 0.024))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    for w in (0, 0.012, 0.024):
        for d in (0.006, 0.0, -0.007, -0.015):
            pts += [(turn_of(s * w, smile(s * w) + d), float(smile(s * w) + d)) for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (0.002, 0.022, 0.046, 0.066, 0.088, 0.110, 0.140, 0.168, 0.190, 0.236):
        for t in np.radians([-118, -96, -80, -66, -53, -41, -28, -14, 0, 14, 28, 41, 53, 66, 80, 96, 118]):
            if abs(t) > 1.6 and v not in (0.002, 0.066, 0.140, 0.236):
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.14, fixed[:, 1] - v)) > 0.0145:
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.14, 1]).simplices
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(pts[tri] * [0.14, 1])) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(pts)
    points = np.vstack([face_at(pts[:, 0], pts[:, 1]), [[-0.02, -0.004, 0]]])
    low = np.flatnonzero(pts[:, 1] < 0.003)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, 0.0]]]), out=inside, role=-1)
    g.grid("neck", tube(neck, 8), throat, role=-1)
    # What is left when the head comes off: raw flesh domed over the folded skin.
    wound(g, np.array([-0.030, 1.029, 0.0]), np.array([0.10, 0.995, 0.0]), 0.0505, rigid("torso"), tip=np.array([-0.004, 1.063, 0.0]))
    g.both(lambda side: ear(g, side))


EAR_U, EAR_V = -0.022, 0.106


def ear(g, side):
    n = 9
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    # An egg, wide above, leaning back; the outer rim folds over the cup.
    wide, tall = 0.034 * (1 + 0.18 * np.sin(a)), 0.046
    at = lambda k, z: np.column_stack([EAR_U + np.cos(a) * wide * k - 0.010 * np.sin(a) * k, EAR_V + np.sin(a) * tall * k, side * (z + 0.022 * -np.cos(a) * k)])
    g.grid("ear", from_head([at(0.62, 0.094), at(1.0, 0.131), at(0.82, 0.144), at(0.50, 0.126)]), rigid("head"), caps=(False, True), out=from_head([EAR_U, EAR_V, side * 0.09]), role=-1)


# ---------------------------------------------------------------- hair
HAIR_U, HAIR_V = -0.048, 0.165


def on_hair(turn, v, off=0.0):
    """A place over the scalp by bearing (degrees), height and distance."""
    a = np.radians(np.asarray(turn, float))
    off = np.asarray(off, float) * 0.78
    v, off = np.broadcast_to(np.asarray(v, float), a.shape), np.broadcast_to(np.asarray(off, float), a.shape)
    c, s = np.cos(a), np.sin(a)
    r = np.sqrt(np.clip(1 - ((v - HAIR_V) / 0.300) ** 2, 0.0, 1))
    u, w = np.where(c > 0, 0.140, 0.126), 0.120
    out = unit(np.stack([c / u, 0 * v, s / w], -1))
    return np.stack([HAIR_U + spow(c, 0.94) * u * r, v, spow(s, 0.94) * w * r], -1) + out * off[..., None]


def lock(g, path, width, seed, steps=6, cols=4, high=0.72, ends=(0.60, 0.16), belly=(0.30, 0.66), lined=True, late=0.74):
    """A combed lock with a rounded back that thins out to a point. Lit as one smooth roll."""
    # Most rings go where the lock curls; its root is under the cap.
    fine = spline(path, 49)
    t = np.linspace(0, 1, steps) ** 0.85
    p = np.column_stack([np.interp(t, np.linspace(0, 1, 49), fine[:, i]) for i in range(3)])
    away = unit((p - [HAIR_U, HAIR_V, 0]) * [1, 0.5, 1])
    way = unit(np.gradient(p, axis=0))
    side = np.cross(way, away)
    # The roll follows on from ring to ring, so a lock that turns outwards never flips over.
    for i in range(1, steps):
        side[i] += 0.72 * unit(side[i - 1] - way[i] * (way[i] @ side[i - 1]))
        side[i] = unit(side[i])
    side = unit(side)
    up = np.cross(side, way)
    w = width * np.interp(t, [0, belly[0], belly[1], 0.86, 1], [ends[0], 1, 1.0, late, ends[1]])
    s = np.linspace(-1, 1, cols)
    rings = p[:, None] + side[:, None] * (s[:, None] * w[:, None, None]) + up[:, None] * ((1 - s[:, None] ** 2) * high - 0.10) * w[:, None, None]
    normal = unit(up[:, None] * 0.8 + side[:, None] * s[:, None] * 1.3 + away[:, None] * 0.15)
    turn = lambda q: from_head(q) - from_head(np.zeros(3))
    u, v = np.meshgrid(np.linspace(0, 0.998, cols), t)
    core = np.repeat(rings.mean(1, keepdims=True), cols, 1)
    g.grid("lock", from_head(rings), rigid("head"), closed=False, out=from_head(core - up[:, None] * 0.02).reshape(-1, 3), local=np.column_stack([u.ravel() + np.floor(seed * 100), v.ravel()]), normal=turn(normal).reshape(-1, 3))
    if not lined:
        return
    # Its own dark inner side, so a lifted tip is never a lit shell from below.
    pick = np.arange(2, steps)
    g.grid("under", from_head(p[pick][:, None] + (rings[pick][:, [0, -1]] - p[pick][:, None]) * 0.97), rigid("head"), closed=False, out=from_head(p[pick].repeat(2, 0) + up[pick].repeat(2, 0) * 0.05), normal=turn(unit(away[pick] + [0, 0.5, 0]).repeat(2, 0)), local=np.column_stack([np.tile([0, 1.0], len(pick)), np.repeat(t[pick], 2)]))


# Bearing (0 ahead, positive to his right), height, distance from the scalp; then half width.
# Combed back from the temples over the ears, tips flicked out behind.
SIDE = [
    ([(56, 0.214, 0.002), (68, 0.202, 0.022), (83, 0.184, 0.038), (99, 0.166, 0.046), (116, 0.162, 0.064)], 0.029),
    ([(54, 0.200, 0.002), (66, 0.182, 0.018), (80, 0.166, 0.032), (94, 0.150, 0.042), (107, 0.140, 0.056)], 0.020),
    ([(78, 0.214, 0.006), (92, 0.196, 0.034), (107, 0.168, 0.048), (122, 0.140, 0.056), (137, 0.132, 0.078)], 0.033),
]
# Behind the ears long locks fall from under the cap over a shorter layer at the nape: bearing and height of the root, how
# far it swings, its length, how far its tip lifts, half width.
FALL = [
    (111, 0.204, 17, 0.112, 0.044, 0.036), (134, 0.206, 13, 0.136, 0.042, 0.038), (156, 0.206, 11, 0.142, 0.044, 0.038), (176, 0.204, 9, 0.122, 0.040, 0.036),
    (121, 0.122, 13, 0.090, 0.028, 0.034), (143, 0.116, 11, 0.098, 0.036, 0.036), (166, 0.112, 9, 0.096, 0.034, 0.036),
]
LONG = 4


def fallen(i, side):
    """One lock of FALL. The two sides differ, so the back of the head has no parting and no plait."""
    turn, v, swing, long, lift, w = FALL[i]
    a = np.sin(np.array([1.3, 2.9, 4.1, 5.7]) * (i + 1) + 1.9 * side)
    turn, swing, long = turn + 4.5 * a[0], swing * (1 + 0.55 * a[1]), long * (1 + 0.16 * a[2])
    # The long ones meet behind his head without crossing.
    swing = min(swing, ({2: 165, 3: 172 if side > 0 else 184}.get(i, 360) - turn) / 1.12)
    t = np.array([0.0, 0.28, 0.58, 0.84, 1.0])
    bow = np.array([0.0, 0.10, 0.36, 0.72, 1.12])
    fall = np.array([0.0, 0.34, 0.68, 0.93, 1.12 - 0.06 * (a[3] > 0)])
    off = np.array([0.008, 0.036, 0.046, 0.048, 0.046 + lift * 0.72 * float(np.interp(turn, [120, 165], [1.0, 0.70]))]) - 0.010 * (i >= LONG)
    return np.column_stack([turn + swing * bow, v - long * fall, off]), w * (1 + 0.10 * a[3])


def hair(g):
    inside = from_head([HAIR_U, 0.13, 0])
    if g.lod:
        if g.lod == 1:
            turns = [62, 80, 100, 124, 150, 180, -150, -124, -100, -80, -62]
            low = [0.100, 0.150, 0.146, 0.040, 0.016, 0.022, 0.016, 0.040, 0.146, 0.150, 0.100]
            off = [0.008, 0.026, 0.044, 0.046, 0.050, 0.052, 0.050, 0.046, 0.044, 0.026, 0.008]
        else:
            turns = [66, 100, 140, 180, -140, -100, -66]
            low = [0.120, 0.104, 0.020, 0.018, 0.020, 0.104, 0.120]
            off = [0.012, 0.044, 0.050, 0.050, 0.050, 0.044, 0.012]
        n = len(turns)
        # It ends well up inside the cap, at the temples most of all.
        high = np.interp(np.abs(turns), [100, 124], [0.226, 0.204])
        top = [on_hair(turns, high, np.array(off) * (0.45 if g.lod == 1 else 0.40))]
        rows = [on_hair(turns, low, off), on_hair(turns, (np.array(low) + 0.2) / 2, np.array(off) + 0.008), *top] if g.lod == 1 else [on_hair(turns, low, off), *top]
        # Its front edge lies in the temple, so nothing shows between hair and face.
        for row in rows:
            for i, side in ((0, 1), (-1, -1)):
                row[i] = far_face(g.lod, 62, row[i][1]) * [1, 1, side] - [0.004, 0, 0.004 * side]
        g.grid("hair", from_head(rows), rigid("head"), closed=False, out=inside, local=np.column_stack([np.tile(np.radians(turns), len(rows)), np.repeat(np.linspace(0.1, 0.9, len(rows)), n)]))
        under = np.vstack([from_head(rows[0]), from_head([[-0.03, 0.110, 0]])])
        g.add("under", under, [(i, i + 1, n) for i in range(1, n - 2)], rigid("head"), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.8, -0.6, 0])), (n + 1, 1)))
        return
    # The scalp between the locks, from the hairline up under the cap.
    b = np.array([56, 72, 88, 108, 132, 156, 180, 204, 228, 252, 272, 288, 304])
    far = np.abs((b + 180.0) % 360 - 180)
    hem = np.interp(far, [56, 72, 88, 108, 130, 180], [0.150, 0.130, 0.156, 0.050, 0.022, 0.012])
    rows = [on_hair(b, hem + (0.215 - hem) * k, np.where(far > 100, thick, 0.002 + 0.004 * k)) for k, thick in ((0.0, 0.012), (0.34, 0.024), (0.68, 0.022), (1.0, -0.004))]
    g.grid("hair", from_head(rows), rigid("head"), closed=False, out=inside, local=np.column_stack([np.tile(np.radians(b), 4), np.repeat([0.1, 0.37, 0.64, 0.9], len(b))]))
    core = np.vstack([from_head(rows[0]), from_head([[-0.030, 0.08, 0]])])
    n = len(b)
    g.add("nape", core, [(i, i + 1, n) for i in range(2, n - 3)], rigid("head"), np.column_stack([np.radians([*b, 180]), [0.1] * n + [0.9]]), out=from_head([0, 0.34, 0]), normal=np.tile(unit(np.array([0.9, 0.4, 0])), (n + 1, 1)))

    def one(side):
        for i, (rows, w) in enumerate(SIDE):
            lock(g, on_hair(*np.array(rows, float).T) * [1, 1, side], w, 0.01 * i, steps=6 if w > 0.02 else 5, cols=3, high=0.62, ends=(0.60, 0.07), late=0.60)
        for i in range(len(FALL)):
            rows, w = fallen(i, side)
            lock(g, on_hair(*rows.T) * [1, 1, side], w, 0.01 * (len(SIDE) + i), steps=6, cols=4 if i < LONG else 3, high=0.50, ends=(0.74, 0.06), belly=(0.28, 0.56), late=0.56)

    g.both(one)


# ---------------------------------------------------------------- beard
def beard_top(turn):
    """Upper edge of the beard by bearing in degrees: under the lip, along the cheek, up to the ear."""
    return np.interp(np.abs(turn), [0, 14, 24, 34, 48, 62, 76, 90], [0.0475, 0.0480, 0.0560, 0.0610, 0.0680, 0.1020, 0.1480, 0.1560])


def beard_low(turn):
    return np.interp(np.abs(turn), [0, 20, 45, 70, 90], [-0.0300, -0.0270, -0.0150, 0.0160, 0.0620])


def beard_at(turn, k, off):
    """k runs from the lower edge (0) to the upper one (1)."""
    lo, hi = beard_low(turn), beard_top(turn)
    v = lo + (hi - lo) * k
    p = face_at(np.radians(turn), np.maximum(v, 0.012))
    out = unit((p - [FACE_MID, 0.0, 0.0]) * [1, 0, 1])
    p = p + out * np.asarray(off)[..., None]
    p[..., 1] = v
    return p


def beard(g):
    inside = from_head([-0.04, 0.05, 0])
    t = np.linspace(-80, 80, [21, 7, 4][g.lod])
    if g.lod:
        rows = [beard_at(t, np.full(len(t), k), np.full(len(t), o)) for k, o in ((0.0, 0.014), (1.0, 0.009))]
        g.grid("beard", from_head(rows), rigid("head"), closed=False, out=inside, local=np.column_stack([np.tile(t, 2), np.repeat([0.0, 1.0], len(t))]))
        return
    zig = (-1.0) ** np.arange(len(t))
    side = step(78, 44, np.abs(t))
    # Deep and round under the chin, tufted, lying flat before the ears.
    full = (0.004 + 0.019 * side) * (1 + 0.09 * np.sin(t * 0.21 + 0.8))
    rows = [beard_at(t, np.full(len(t), 0.24), -0.004 - 0.046 * step(80, 40, np.abs(t))), beard_at(t, 0.0 - 0.024 * zig * side, full * 0.62), beard_at(t, np.full(len(t), 0.30), full), beard_at(t, np.full(len(t), 0.68), full * 0.82), beard_at(t, 1.0 + 0.012 * zig, full * 0.16 + 0.0015), beard_at(t, np.full(len(t), 0.96), full * 0 - 0.004)]
    # Lit as one soft mass, not facet by facet.
    turn = lambda q: from_head(q) - from_head(np.zeros(3))
    round_ = [turn(unit(np.column_stack([np.cos(np.radians(t)), np.full(len(t), up), np.sin(np.radians(t))]))) for up in (-1.2, -0.7, -0.25, 0.10, 0.45, 0.8)]
    out = np.vstack([np.repeat(from_head([[-0.04, 0.20, 0]]), len(t), 0), np.repeat(inside[None], 5 * len(t), 0)])
    g.grid("beard", from_head(rows), rigid("head"), closed=False, out=out, local=np.column_stack([np.tile(t, 6), np.repeat([0.0, 0.0, 0.30, 0.66, 1.0, 1.02], len(t))]), normal=np.concatenate(round_))

    def moustache(side):
        # Half of the moustache: from under the nose out over the corner of the mouth.
        w, v = np.array([0.0008, 0.0130, 0.0270, 0.0400, 0.0490]), np.array([0.0745, 0.0735, 0.0690, 0.0620, 0.0530])
        path = (face_at(turn_of(w, v), v) + np.array([0.0015, 0.0015, 0.0020, 0.0040, 0.0060])[:, None] * [1, 0, 0]) * [1, 1, side]
        lock(g, path, 0.0108, 0.40, steps=6, cols=4, high=0.50, ends=(0.72, 0.15), belly=(0.25, 0.60), lined=False)

    g.both(moustache)


# ---------------------------------------------------------------- cap
CAP_U, CAP_TOP = -0.044, 0.349
# How square its dome is.
DOME = 2.35
# How far the peak stands out.
REACH = 0.120


def reach_at(a):
    """How far the peak stands out across its width: a full round front."""
    return REACH * np.clip(1 - np.abs(a) ** 2.2, 0, 1) ** 0.60


def rim_v(turn):
    """The edge of the cap: over the brow, down to the back of the head."""
    a = np.degrees(np.abs((np.asarray(turn) + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 40, 70, 100, 140, 180], [0.222, 0.211, 0.198, 0.184, 0.164, 0.156])


def cap_at(turn, k, off=0.0):
    """k runs from the edge (0) to the button (1)."""
    c, s = np.cos(turn), np.sin(turn)
    low = rim_v(turn)
    r = np.sqrt(np.clip(1 - k**DOME, 0, 1)) ** 0.92
    # The front panels stand up straight, the back slopes.
    front = np.where(c > 0, 0.163, 0.170)
    u = CAP_U - 0.010 * np.sin(k * np.pi / 2) * 1.0 + spow(c, 0.92) * (front + off) * r
    swell = 1 + 0.035 * np.sin(np.clip(k * 1.6, 0, 1) * np.pi)
    return np.stack([u * swell, low + (CAP_TOP + off - low) * k, spow(s, 0.96) * (0.152 + off) * r * swell], -1)


def peak(across, along, span=51, sink=0.0):
    """The peak: across -1 to 1, along 0 at the cap to 1 at its edge. It arches and dips at the sides."""
    a = np.asarray(across, float)
    turn = a * np.radians(span)
    root = cap_at(turn, np.full_like(a, 0.02))
    reach = reach_at(a)
    out = np.stack([np.ones_like(a), 0 * a, 0.34 * a], -1)
    drop = 0.030 * np.sin(np.clip(along, 0, 1) * np.pi * 0.80) + 0.006 * along**2 - 0.052 * along * np.abs(a) ** 2.1 * (1 - 0.60 * np.abs(a) ** 5) - 0.002
    q = root + out * (reach * along)[..., None]
    q[..., 1] += drop - 0.012 * np.abs(a) ** 6
    q[..., 1] -= sink * (0.45 + 0.55 * np.abs(a)) * (1 - along) ** 0.7
    return q


def cap(g):
    inside = from_head([-0.045, 0.22, 0])
    n = [22, 10, 7][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ks = ([0.0, 0.10, 0.33, 0.56, 0.76, 0.905, 0.982], [0.0, 0.42, 0.80], [0.0, 0.46, 0.84])[g.lod]
    rows = [cap_at(t, np.full(n, k)) for k in ks]
    if g.lod == 0:
        # The edge turns in under the cloth.
        rows = [cap_at(t, np.zeros(n), -0.012) + [0, 0.012, 0]] + rows
        ks = [-0.05, *ks]
    turn = np.tile(t, len(ks))
    g.grid("cap", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([turn, np.repeat(ks, n)]))
    m = [17, 6, 4][g.lod]
    a = np.sin(np.linspace(-1, 1, m) * np.pi / 2)
    along = [0.0, 0.52, 0.90, 1.0] if g.lod == 0 else [0.0, 1.0]
    top = np.array([peak(a, k) for k in along])
    uv = np.column_stack([np.tile(a, len(along)), np.repeat(along, m)])
    if g.lod == 0:
        # Its thick edge thins out towards the corners, where the peak runs into the cap.
        thick = 1 - np.abs(a) ** 8
        top[-1, :, 1] -= 0.013 * thick
        top[-2, :, 1] -= 0.0015
    g.grid("peak", from_head(top), rigid("head"), closed=False, out=from_head(top - [0, 0.05, 0]).reshape(-1, 3), local=uv)
    low = top - [0, 0.015 if g.lod == 0 else 0.004, 0]
    if g.lod == 0:
        low = np.array([peak(a, k) for k in along])
        low[:, :, 1] -= 0.021 * thick
        low[-1] = top[-1]
        low[0, :, 0] -= 0.02 * thick
    pick = [0, 2, 3] if g.lod == 0 else [0, 1]
    g.grid("lining", from_head(low[pick]), rigid("head"), closed=False, out=from_head(low[pick] + [0, 0.05, 0]).reshape(-1, 3), local=np.column_stack([np.tile(a, len(pick)), np.repeat([along[i] for i in pick], m)]))
    if g.lod:
        return
    # The olive sweatband hangs out below the rim beside the brows.

    def sweatband(side):
        a = np.radians([24, 36, 50, 64, 74])
        low = np.array([0.018, 0.036, 0.049, 0.041, 0.004])
        # It lies back against the brow; hanging free it would stand out as a shard on the far side.
        back = np.array([-0.018, -0.026, -0.028, -0.024, -0.010])
        rows = [cap_at(a, np.zeros(5), o) - np.column_stack([0 * a, low * f, 0 * a]) for f, o in ((-0.3, -0.004), (0.5, -0.002 + 0.25 * back), (1.0, back))]
        g.grid("band", from_head(np.array(rows) * [1, 1, side]), rigid("head"), closed=False, out=inside, local=np.column_stack([np.tile(a, 3), np.repeat([0.0, 0.6, 1.0], 5)]))

    g.both(sweatband)
    a = np.arange(5) * np.pi / 2.5
    dot = [np.column_stack([-0.054 + np.cos(a) * r, np.full(5, v), np.sin(a) * r]) for r, v in ((0.017, CAP_TOP - 0.004), (0.011, CAP_TOP + 0.004))]
    g.grid("button", from_head(dot), rigid("head"), caps=(False, True), out=from_head([-0.054, CAP_TOP - 0.03, 0]))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.604, 0.160, 0.126, -0.120), (0.612, 0.170, 0.137, -0.130), (0.650, 0.173, 0.140, -0.133), (0.700, 0.169, 0.133, -0.134), (0.780, 0.163, 0.117, -0.136), (0.860, 0.157, 0.099, -0.138),
    (0.920, 0.148, 0.083, -0.134), (0.960, 0.137, 0.069, -0.122), (0.995, 0.110, 0.052, -0.104), (1.018, 0.068, 0.036, -0.084),
]
POWER = 0.84
VEST = 0.682


def trunk_at(turn, y, off=0.0):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, POWER) * (half + off), y * np.ones_like(turn), spow(s, POWER) * (w + off)], -1)


def front_at(y, z, off=0.0):
    """The cloth in front at a height and distance from the middle."""
    w = curve(TRUNK, y)[0]
    t = np.arcsin(np.clip(np.abs(z) / w, 0, 1) ** (1 / POWER)) * np.sign(z)
    return trunk_at(t, y, off)


def open_at(y):
    """Half the width of the shirt seen between the two sides of the vest."""
    return np.interp(y, [0.68, 0.76, 0.84, 0.90, 0.94, 0.98, 1.02], [0.036, 0.029, 0.030, 0.041, 0.066, 0.086, 0.070])


def trunk_weights(points):
    return [between("hip", "torso", step(0.600, 0.760, p[1])) for p in points]


CORNERS = np.array([(-1, -0.75), (-0.75, -1), (0.75, -1), (1, -0.75), (1, 0.75), (0.75, 1), (-0.75, 1), (-1, 0.75)])


def slab(centre, across, down, out_, half, high, deep, round_=0.75):
    """Rings of a soft-edged block: across and down lie on the cloth, out_ stands off it."""
    a, d, o = (unit(np.array(v, float)) for v in (across, down, out_))
    c = np.array(centre, float)
    corner = [(-1, -round_), (-round_, -1), (round_, -1), (1, -round_), (1, round_), (round_, 1), (-round_, 1), (-1, round_)]
    ring = lambda k, z: np.array([c + a * half * k * x + d * high * k * y + o * z for x, y in corner])
    return [ring(1.0, 0.0), ring(0.94, deep)]


def pillow(rings, middle, out_, soft=0.45):
    """Normals of a block: its face looks out, its edge rounds off."""
    o = unit(np.array(out_, float))
    r = np.array(rings, float)
    rim = r - np.array(middle, float)
    rim = unit(rim - (rim @ o)[..., None] * o)
    n = [unit(rim + o * k) for rim, k in zip(rim, [0.1, 1 / soft] if len(r) == 2 else [0.1, 0.5, 1 / soft])]
    return np.vstack([np.concatenate(n), o])


# Vest pockets: middle across, half width; they stand on the vest.
POCKETS = ((0.1185, 0.0220), (0.0700, 0.0215))
POCKET_Y, POCKET_H = 0.776, 0.079
STRAP_Z = 0.099


def on_vest(y, z, off=0.0):
    """Place on the front of the vest with its way out and up."""
    p = front_at(np.array(y, float), np.array(z, float), 0.010)
    a, b = front_at(np.array(y, float), np.array(z + 0.01, float), 0.010), front_at(np.array(y + 0.01, float), np.array(z, float), 0.010)
    out = unit(np.cross(a - p, b - p))
    out = out if out[0] > 0 else -out
    return p + out * off, out, unit(b - p)


def trunk(g):
    if g.lod:
        n = 8 if g.lod == 1 else 6
        t = np.arange(n) * 2 * np.pi / n + np.pi / n
        ys = [0.606, 0.690, 0.860, 0.990] if g.lod == 1 else [0.606, 0.985]
        rows = [trunk_at(t, np.full(n, y), 0.008) for y in ys]
        if g.lod == 2:
            # Without a collar of its own the trunk rises round the neck.
            rows.append(rows[-1] * [0.62, 1, 0.62] + [-0.014, 0.060, 0])
        g.grid("shirt", rows, trunk_weights, caps=(False, True), out=np.array([-0.01, 0.80, 0]))
        if g.lod == 1:
            s = np.array([-1.0, -0.78, -0.45, 0, 0.45, 0.78, 1.0])
            fall = collar_row(3, s)
            fall = fall + unit((fall - [-0.03, 0, 0]) * [1, 0, 1]) * 0.014 + [0, 0.012, 0]
            g.grid("collar", [collar_row(1, s), fall], rigid("torso"), closed=False, out=np.tile([[-0.03, 0.9, 0]], (14, 1)), local=np.column_stack([np.tile(s, 2), np.repeat([0.3, 0.8], 7)]))
        return
    core = np.array([-0.01, 0.80, 0])

    def one(side):
        m = np.array([1, 1, side])
        # The shirt: its hem all round, and what shows in the opening of the vest.
        t = np.linspace(0, np.pi, 9)
        ys = [0.622, 0.604, 0.612, 0.632, 0.664, 0.696]
        rows = []
        for i, y in enumerate(ys):
            r = trunk_at(t, np.full(9, y), -0.012 if i == 0 else 0.0) + (np.column_stack([np.cos(t), 0 * t, np.sin(t)]) * (0.0035 * np.sin(t * 5 + 1.0))[:, None] if i in (3, 4) else 0)
            r[[0, -1], 2] = 0
            rows.append(r * m)
        out = np.tile(core, (54, 1))
        out[:9] = rows[0] * [3, 1, 3]
        g.grid("shirt", rows, trunk_weights, closed=False, out=out, local=np.column_stack([np.tile(t, 6), np.repeat(ys, 9)]))
        ys = np.array([0.690, 0.760, 0.840, 0.900, 0.945, 0.985])
        zs = np.stack([0 * ys, open_at(ys) * 0.55, open_at(ys) + 0.012], 1)
        g.grid("shirt", [front_at(np.full(3, y), z, 0.0) * m for y, z in zip(ys, zs)], trunk_weights, closed=False, out=core, local=np.column_stack([zs.ravel(), np.repeat(ys, 3)]))
        # The vest.
        ys = [0.690, VEST, 0.700, 0.750, 0.810, 0.870, 0.920, 0.960, 0.995, 1.018]
        rows, local = [], []
        for i, y in enumerate(ys):
            w = curve(TRUNK, y)[0]
            e = np.arcsin(np.clip(open_at(y) / w, 0, 0.9) ** (1 / POWER))
            t = np.concatenate([[e, e, e + 0.06], np.linspace(e + 0.36, np.pi, 7)])
            off = np.full(10, 0.011 if y < 0.95 else 0.003)
            off[:2] = -0.003, 0.009
            if i == 0:
                off[:] = -0.003
                off[1] = -0.001
            if y > 1.0:
                # Under the fold of the collar.
                off[:] = -0.016
            r = trunk_at(t, np.full(10, y), off)
            r[-1, 2] = 0
            rows.append(r * m)
            local += [(a, y) for a in t]
        ref = np.tile(core, (100, 1))
        ref[::10] = np.array(rows)[:, 0] * [1, 1, 3]
        ref[:10] = np.array(rows)[0] * [1, 1, 1] + [0, 0.05, 0]
        ref[90:] -= [0, 0.05, 0]
        first = len(g.f)
        g.grid("vest", rows, trunk_weights, closed=False, out=ref, local=np.array(local))
        # Open where the arm goes in, hidden by the binding: a lost arm leaves a hole there.
        q = np.array(g.v)[np.array(g.f[first:])] * m - ARMHOLE[0]
        g.drop(first, (np.hypot(q[:, :, 0] / 0.108, q[:, :, 1] / 0.097).max(1) < 1) & (q[:, :, 2].min(1) > -0.06))
        # Bound armhole.
        a = np.arange(11) * 2 * np.pi / 11
        way = unit(np.array([-0.02, 0.26, 0.97]))
        fore = unit(np.cross([0, 1, 0], way))
        up = np.cross(way, fore)
        mid = np.array([-0.017, 0.928, 0.146])
        ring = lambda k, d: (mid + way * d + (np.cos(a) * 0.091 * k)[:, None] * fore + (np.sin(a) * 0.081 * k)[:, None] * up) * m
        rows = [ring(1.23, -0.022), ring(1.13, 0.009), ring(0.86, -0.004)]
        g.grid("binding", rows, rigid("torso"), out=np.tile((mid - way * 0.05) * m, (33, 1)), local=np.column_stack([np.tile(a, 3), np.repeat([0.0, 0.45, 1.0], 11)]))
        # Pockets with their flaps.
        for i, (z, half) in enumerate(POCKETS):
            c, o, u = on_vest(POCKET_Y, z)
            c, o, u = c * m, o * m, u * m
            across = np.cross(u, o) * side
            across = across * (1 if across[2] * side > 0 else -1)
            box = [c + across * a_ * half * k + u * b_ * POCKET_H * k2 + o * h for h, k, k2 in ((-0.012, 1.0, 1.0), (0.017, 1.0, 1.0), (0.021, 0.86, 0.95)) for a_, b_ in CORNERS]
            loc = np.vstack([np.column_stack([CORNERS * [k, k2]]) for k, k2 in ((1.12, 1.03), (1.0, 1.0), (0.86, 0.95))] + [[[0, 0]]])
            g.grid("pouch%d" % i, np.array(box[:16]).reshape(2, 8, 3), trunk_weights, caps=(False, True), out=c - o * 0.05, local=np.vstack([loc[:16], loc[-1:]]))
            f = c + u * POCKET_H * 0.60
            box = [f + across * a_ * (half + 0.0025) * k + u * b_ * POCKET_H * 0.42 * k2 + o * (h - 0.004 * (b_ > 0)) for h, k, k2 in ((0.010, 1.0, 1.0), (0.0275, 1.0, 1.0), (0.0305, 0.88, 0.90)) for a_, b_ in CORNERS]
            g.grid("flap%d" % i, np.array(box).reshape(3, 8, 3), trunk_weights, caps=(False, True), out=f - o * 0.05, local=loc)
        # The strap from the shoulder through its buckle down to the pockets.
        ys = np.array([0.846, 0.875, 0.900, 0.918, 0.934])
        rows = []
        for q, h in ((-1.0, 0.001), (-0.9, 0.0075), (0.9, 0.0075), (1.0, 0.001)):
            rows.append([on_vest(y, STRAP_Z - 0.10 * max(y - 0.93, 0) + q * 0.0205, h)[0] * m for y in ys])
        g.grid("strap", rows, trunk_weights, closed=False, out=np.tile([[-0.05, 0.9, 0.09 * side]], (20, 1)), local=np.column_stack([np.repeat([-1.0, -0.9, 0.9, 1.0], 5), np.tile(ys, 4)]))
        c, o, u = on_vest(0.908, STRAP_Z, 0.010)
        c, o, u = c * m, o * m, u * m
        across = np.cross(u, o)
        across = across * (1 if across[2] * side > 0 else -1)
        rows = [[c + (across * a_ * 0.0310 + u * b_ * 0.0330) * k + o * h for a_, b_ in CORNERS] for k, h in ((1.0, -0.004), (1.0, 0.0065), (0.72, 0.0085), (0.70, -0.002))]
        ref = np.concatenate([np.tile(c - o * 0.02, (24, 1)), np.array(rows[3]) + (np.array(rows[3]) - c)])
        g.grid("buckle", rows, trunk_weights, out=ref, local=np.vstack([CORNERS * k for k in (1.05, 1.0, 0.72, 0.65)]))

    g.both(one)
    # Button band above, brass zip below, down to the hem.
    ys = np.array([0.606, 0.650, 0.700, 0.750, 0.786, 0.800])
    rows = [front_at(np.full(4, y), np.array([-0.0125, -0.0105, 0.0105, 0.0125]) - 0.004, np.array([-0.002, 0.0070, 0.0070, -0.002])) for y in ys]
    g.grid("zip", rows, trunk_weights, closed=False, caps=(False, False), out=core, local=np.column_stack([np.tile([-1.0, -0.85, 0.85, 1.0], 6), np.repeat(ys, 4)]))
    ys = np.array([0.792, 0.830, 0.870, 0.910, 0.932])
    rows = [front_at(np.full(4, y), np.array([-0.0155, -0.0135, 0.0135, 0.0155]) - 0.004, np.array([-0.002, 0.0045, 0.0045, -0.002])) for y in ys]
    g.grid("placket", rows, trunk_weights, closed=False, out=core, local=np.column_stack([np.tile([-1.0, -0.85, 0.85, 1.0], 5), np.repeat(ys, 4)]))
    for y in (0.898, 0.848):
        a = np.arange(5) * np.pi / 2.5
        c = front_at(np.array(y), np.array(-0.004), 0.005)
        ring = lambda r, h: c + np.column_stack([0 * a + h, np.sin(a) * r, np.cos(a) * r])
        g.grid("stud", [ring(0.0080, -0.002), ring(0.0072, 0.0050)], trunk_weights, caps=(False, True), out=c - [0.03, 0, 0], local=np.vstack([np.column_stack([np.cos(a), np.sin(a)]), np.column_stack([np.cos(a), np.sin(a)]) * 0.9, [[0, 0]]]))
    # The zip's pull hangs at its foot.
    c = front_at(np.array(0.640), np.array(-0.004), 0.010)
    rows = [[c + [h, 0.0150 * b * k, 0.0070 * a_ * k] for a_, b in CORNERS] for h, k in ((-0.004, 1.0), (0.005, 0.9))]
    g.grid("pull", rows, trunk_weights, caps=(False, True), out=c - [0.03, 0, 0], local=np.vstack([CORNERS, CORNERS * 0.9, [[0, 0]]]))
    s = np.linspace(-1, 1, 13)
    rows = [collar_row(k, s) for k in range(4)]
    under = rows[3] * 0.78 + rows[2] * 0.22 - np.column_stack([0.024 * np.sign(rows[3][:, 0] + 0.03), 0.010 + 0 * s, 0.006 * np.sign(s)])
    axis = [collar_row(1, s) * [0.8, 0, 0.8] + [0, y, 0] for y in (1.10, 0.95, 0.92, 0.90, 1.10)]
    g.grid("collar", [*rows, under], rigid("torso"), closed=False, out=np.concatenate([rows[0] * [2, 1, 2], *axis[1:4], under + [0, 0.05, 0]]), local=np.column_stack([np.tile(s, 5), np.repeat(np.linspace(0, 1, 5), 13)]))


COLLAR = [
    [(-0.098, 0.985, 0.0), (-0.078, 0.985, 0.048), (-0.030, 0.980, 0.066), (0.020, 0.962, 0.052), (0.058, 0.930, 0.017)],
    [(-0.116, 1.046, 0.0), (-0.094, 1.046, 0.058), (-0.034, 1.040, 0.080), (0.028, 1.008, 0.070), (0.072, 0.956, 0.030)],
    [(-0.140, 1.024, 0.0), (-0.116, 1.022, 0.078), (-0.036, 1.014, 0.108), (0.044, 0.990, 0.100), (0.084, 0.947, 0.066)],
    [(-0.152, 0.978, 0.0), (-0.126, 0.978, 0.092), (-0.034, 0.970, 0.130), (0.050, 0.958, 0.132), (0.082, 0.932, 0.110)],
]


def collar_row(k, s):
    from scipy.interpolate import PchipInterpolator

    p = PchipInterpolator([0, 0.35, 0.62, 0.84, 1.0], np.array(COLLAR[k]), axis=0)(np.abs(s))
    if k > 1:
        # Its points lie on the vest and the straps.
        least = front_at(p[:, 1], np.minimum(p[:, 2], 0.120), 0.040)[:, 0]
        p[:, 0] = np.where(np.abs(s) > 0.45, np.maximum(p[:, 0], least), p[:, 0])
    return p * np.column_stack([np.ones(len(s)), np.ones(len(s)), np.where(s < 0, -1.0, 1.0)])


# ---------------------------------------------------------------- arms
def wound(g, at, way, r, hold, long=1.0, tip=None):
    """What is left when a limb comes off, hidden inside it until then. It fronts the joint the limb folds into."""
    a = np.arange(8) * np.pi / 4
    across = unit(np.cross(way, [0.0, 0.1, 1.0]))
    rim = np.column_stack([np.cos(a), np.sin(a)])
    disc = at + rim[:, :1] * across * r * long + rim[:, 1:] * np.cross(way, across) * r
    g.add("wound", np.vstack([disc, at + way * r * 0.20 if tip is None else tip]), [(i, (i + 1) % 8, 8) for i in range(8)], hold, np.vstack([rim, [[0, 0]]]), out=at - way)


SLEEVE = [
    (-0.017, 0.946, 0.088, 0.052, 0.054), (-0.016, 0.942, 0.128, 0.0770, 0.0840), (-0.014, 0.924, 0.172, 0.085, 0.095), (-0.011, 0.888, 0.201, 0.083, 0.097), (0.000, 0.812, 0.229, 0.076, 0.088),
    (0.017, 0.752, 0.251, 0.080, 0.090), (0.032, 0.714, 0.258, 0.071, 0.077), (0.037, 0.698, 0.263, 0.059, 0.064), (0.038, 0.690, 0.263, 0.063, 0.068), (0.044, 0.646, 0.263, 0.0600, 0.064), (0.042, 0.656, 0.262, 0.0270, 0.0290), (0.041, 0.664, 0.262, 0.044, 0.048),
]
CUFF = 7
# The sleeve has a round head of its own and turns with the arm; padding() fills the armhole behind it.
ARMHOLE = np.array([-0.017, 0.928, 0.146]), unit(np.array([-0.02, 0.26, 0.97]))


def padding(g, side):
    """What joins the sleeve to the vest however the arm turns: the shirt's own round shoulder fixed in the armhole, a ball
    at the joint, and cloth stretched between vest and sleeve. A lost arm draws ball and cloth back into the shoulder
    (shoulderCut in src/assets/viewTraits.ts) and the wound, which hangs on the forearm by a share, out of it (shoulderWound)."""
    m, way, k = np.array([1, 1, side]), ARMHOLE[1], side_of(side)
    fore = unit(np.cross([0, 1, 0], way))
    up = np.cross(way, fore)

    def rings(n, middle, rows):
        a = np.arange(n) * 2 * np.pi / n
        return [(middle + way * d + (np.cos(a) * r * 0.94)[:, None] * fore + (np.sin(a) * r)[:, None] * up) * m for d, r in rows]

    core = (ARMHOLE[0] - way * 0.03) * m
    g.grid("padding", rings(8, ARMHOLE[0], ((-0.014, 0.090), (0.016, 0.0730), (0.045, 0.0580), (0.062, 0.0370))), rigid("torso"), caps=(False, True), out=core)
    middle = np.array([-0.004, 0.964, 0.180])
    g.grid("padding", rings(7, middle, ((-0.018, 0.038), (0.018, 0.036))), rigid("arm" + k), caps=(True, True), out=middle * m)
    share = iter(np.repeat([0.0, 0.5, 1.0], 9))
    g.grid("padding", rings(9, ARMHOLE[0], ((-0.006, 0.0850), (0.020, 0.0670), (0.038, 0.0640))), lambda points: [between("torso", "arm" + k, next(share)) for _ in points], out=np.tile(core, (27, 1)))
    wound(g, (ARMHOLE[0] + way * 0.020) * m, way * m, 0.055, between("torso", "foreArm" + k, 0.12), tip=(ARMHOLE[0] + way * 0.032) * m)


def sleeve(g):
    n = [11, 5, 4][g.lod]

    def one(side):
        k = side_of(side)
        path = SLEEVE if g.lod == 0 else [(-0.018, 0.932, 0.080, 0.060, 0.066), (-0.017, 0.930, 0.150, 0.0750, 0.0850), *(SLEEVE[i] for i in (4, 5, 9))] if g.lod == 1 else [(-0.016, 0.926, 0.088, 0.070, 0.082), SLEEVE[5], SLEEVE[9]]
        rings = tube(path, n)
        if g.lod == 0:
            # The last ring turns back inside; it leans like the cuff.
            d = unit(np.array(SLEEVE[9][:3]) - np.array(SLEEVE[8][:3]))
            for i in (10, 11):
                q = rings[9] - np.array(SLEEVE[9][:3])
                rings[i] = np.array(SLEEVE[i][:3]) + (q - np.outer(q @ d, d)) * SLEEVE[i][3] / SLEEVE[9][3]
            a = np.arange(n) * 2 * np.pi / n
            for i in (2, 3, 4, 5):
                rings[i] += (0.0055 * np.sin(a * 3 + i * 2.2))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        elbow, wrist, shoulder = J["foreArm" + k], J["hand" + k], J["arm" + k]
        bend = unit(unit(wrist - elbow) + unit(elbow - shoulder))

        def hold(points):
            out = []
            for p in points:
                e = step(-0.026, 0.046, (p - elbow) @ bend)
                out.append(between("arm" + k, "foreArm" + k, e))
            return out

        mirror = np.array([1, 1, side])
        if g.lod == 0:
            padding(g, side)
            wound(g, elbow - bend * 0.006, bend, 0.056, rigid("arm" + k))
            hand = hand_frame(side)[2]
            wound(g, wrist + hand * 0.009, hand, 0.0350, rigid("foreArm" + k))
        # Near by the cuff ends where its hem turns in against the wrist.
        last = len(rings) - 1
        rings = rings[: last if g.lod == 0 else None]
        m = len(rings)
        around = np.column_stack([np.tile(np.arange(n) / n, m), np.repeat(np.arange(m) / last, n)])
        g.grid("sleeve", rings * [1, 1, side], hold, caps=(g.lod == 0, g.lod > 0), local=np.vstack([around, [[0, 0]]]))

    g.both(one)


def hand_frame(side):
    k = side_of(side)
    flip = np.array([1, 1, side])
    d = unit(np.array([0.33, -0.93, -0.06])) * flip
    thumb = np.array([0.86, 0.25, -0.52]) * flip
    thumb = unit(thumb - d * (d @ thumb))
    return J["foreArm" + k], J["hand" + k], d, thumb, np.cross(d, thumb) * side


HAND = 1.36
FINGERS = ((0.0335, 0.98, 0.24), (0.0115, 1.10, 0.07), (-0.0115, 1.04, -0.08), (-0.0325, 0.86, -0.26))


def hands(g):
    def one(side):
        k = side_of(side)
        elbow, wrist, d, thumb, back = hand_frame(side)
        hold = rigid("hand" + k)
        hand = lambda t, a=0.0, o=0.0: wrist + (d * t + thumb * a + back * o) * HAND
        cuff = lambda points: [between("foreArm" + k, "hand" + k, step(0.004, 0.026, (p - wrist) @ d)) for p in points]
        if g.lod:
            m = 4 if g.lod == 1 else 3
            path = [(*hand(-0.024), 0.040, 0.042), (*hand(0.058), 0.032, 0.062), (*hand(0.138, 0, -0.030), 0.016, 0.038)]
            g.grid("hand", tube(path, m, up=thumb, side=side), cuff, caps=(False, True), role=-1)
            g.grid("hand", tube([(*hand(0.012, 0.018), 0.024, 0.024), (*hand(0.066, 0.066, -0.014), 0.016, 0.017)], 3, up=back, side=side), hold, caps=(False, g.lod == 1), role=-1)
            return
        path = [(*hand(-0.022), 0.0415, 0.0440), (*hand(0.004), 0.0400, 0.0455), (*hand(0.028, 0.002), 0.0410, 0.0590), (*hand(0.054, 0.000), 0.0385, 0.0660), (*hand(0.076, -0.002), 0.0300, 0.0620), (*hand(0.084, -0.002), 0.0170, 0.0510)]
        g.grid("hand", tube(path, 10, up=thumb, side=side), cuff, caps=(False, True), role=-1)
        for i, (a, long, fan) in enumerate(FINGERS):
            way = unit(d + thumb * fan)
            at, ang, p = hand(0.060, a, 0.002), 0.02, []
            r = 0.0200 - 0.0020 * (i == 3)
            for length, turn, w in ((0.0, 0.0, 0.96), (0.036, 0.42, 1.0), (0.023, 0.52, 0.92), (0.0145, 0.16, 0.80)):
                ang += turn * (1 + 0.16 * i)
                at = at + (way * np.cos(ang) - back * np.sin(ang)) * length * long * HAND
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 6, up=back, side=side), hold, caps=(False, True), role=-1, local=np.vstack([np.column_stack([np.tile(np.arange(6) / 6 + i * 2, 4), np.repeat([0, 0.5, 0.78, 1.0], 6)]), [[i * 2, 1]]]))
        p = [(*hand(0.006, 0.014, -0.004), 0.0275, 0.0290), (*hand(0.028, 0.038, -0.009), 0.0265, 0.0275), (*hand(0.046, 0.056, -0.013), 0.0222, 0.0230), (*hand(0.064, 0.069, -0.017), 0.0225, 0.0222), (*hand(0.079, 0.076, -0.020), 0.0160, 0.0160)]
        g.grid("finger", tube(p, 6, up=back, side=side), hold, caps=(False, True), role=-1, local=np.vstack([np.column_stack([np.tile(np.arange(6) / 6 + 8, 5), np.repeat(np.arange(5) / 4, 6)]), [[8, 1]]]))

    g.both(one)


# ---------------------------------------------------------------- legs
LEG = [
    # y, x, z, half across, half deep
    (0.650, 0.002, 0.074, 0.066, 0.104), (0.605, 0.004, 0.082, 0.082, 0.117), (0.550, 0.007, 0.091, 0.091, 0.118), (0.490, 0.009, 0.096, 0.090, 0.112), (0.408, 0.007, 0.100, 0.087, 0.106),
    (0.356, 0.003, 0.103, 0.086, 0.103), (0.318, -0.002, 0.105, 0.100, 0.117), (0.288, -0.005, 0.105, 0.089, 0.104), (0.266, -0.008, 0.107, 0.102, 0.118), (0.248, -0.010, 0.107, 0.104, 0.120), (0.230, -0.012, 0.108, 0.092, 0.107), (0.206, -0.014, 0.110, 0.104, 0.117), (0.189, -0.014, 0.110, 0.094, 0.106), (0.181, -0.014, 0.110, 0.081, 0.092), (0.205, -0.012, 0.112, 0.064, 0.072),
]
# Backs and valleys of the cloth stacked over the boot, 1 to -1.
ROLLS = ((0.170, -0.6), (0.206, 1.0), (0.230, -1.0), (0.256, 1.0), (0.288, -1.0), (0.318, 0.9), (0.352, -0.5), (0.390, 0.0), (0.700, 0.0))


def roll(y):
    from scipy.interpolate import PchipInterpolator

    return PchipInterpolator(*np.array(ROLLS).T)(np.clip(y, 0.170, 0.700))


def sag(t, y):
    """The rolls hang aslant: lower at the back and outside."""
    return (0.0085 * np.sin(t + 2.2) + 0.0040 * np.sin(2 * t + 0.5)) * step(0.37, 0.32, y) * step(0.183, 0.205, y)


def leg_weights(p, k):
    if p[1] > 0.45:
        return between("hip", "leg" + k, step(0.625, 0.510, p[1]))
    if p[1] > 0.27:
        return between("leg" + k, "shin" + k, step(0.408, 0.300, p[1]))
    return between("shin" + k, "foot" + k, 0.35 * step(0.255, 0.185, p[1]))


def crease(t, y):
    """Cloth bunched below the knee and over the boot."""
    return 0.0060 * np.sin(2 * t + 1 + y * 26) * step(0.40, 0.30, y) * step(0.185, 0.205, y) + 0.0035 * np.sin(3 * t + y * 40) * step(0.56, 0.47, y) * step(0.33, 0.40, y)


def leg_at(t, y, off=0.0, folds=1.0):
    r = np.array(LEG[:-1])[::-1]
    x, z, w, d = (np.interp(y, r[:, 0], r[:, i]) for i in (1, 2, 3, 4))
    c = crease(t, y) * folds * 0.55 + off
    p = np.stack([x + spow(np.cos(t), 0.92) * d + c * np.cos(t), y + sag(t, y), z + spow(np.sin(t), 0.92) * w + c * np.sin(t)], -1)
    p[..., 2] = np.maximum(p[..., 2], 0.004)
    return p


# The cargo pocket: bearings round the leg, heights.
CARGO_T, CARGO_Y = (0.34, 1.60), (0.424, 0.582)


def legs(g):
    n = [12, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def one(side):
        k = side_of(side)
        mirror = [1, 1, side]
        hold = lambda points: [leg_weights(p, k) for p in points]
        rows = LEG if g.lod == 0 else [LEG[i] for i in (0, 4, 8, 12)] if g.lod == 1 else [LEG[0], LEG[5], LEG[12]]
        rings = [leg_at(t, np.full(n, r[0])) if g.lod == 0 and i < len(LEG) - 1 else np.column_stack([r[1] + np.cos(t) * r[4], np.full(n, r[0]), r[2] + np.sin(t) * r[3]]) for i, r in enumerate(rows)]
        axis = np.repeat([[r[1], r[0], r[2]] for r in rows], n, 0)
        if g.lod == 0:
            axis[-2 * n : -n] += [0, 0.05, 0]
            axis[-n:] = rings[-1] + (rings[-1] - np.array([rows[-1][1], rows[-1][0], rows[-1][2]])) * 0.5
        u, v = np.meshgrid(t, [r[0] for r in rows])
        if g.lod == 0:
            v[-1] = 0.0
        g.grid("leg", np.array(rings) * mirror, hold, out=axis * mirror, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod:
            return
        wound(g, np.array([0.008, J["shinR"][1] + 0.014, 0.102]) * mirror, np.array([0.0, -1.0, 0.0]), 0.070, rigid("leg" + k))
        wound(g, np.array([0.002, J["legR"][1] - 0.026, 0.092]) * mirror, np.array([0.0, -1.0, 0.0]), 0.074, rigid("hip"), 1.15)
        # The cargo pocket and its flap wrap round the outside of the thigh.
        for part, (lo, hi), ys, high in (("cargo", CARGO_T, np.array([0.424, 0.430, 0.480, 0.545]), 0.015), ("lid", (0.31, 1.63), np.array([0.528, 0.534, 0.578, 0.586]), 0.021)):
            a = np.array([lo, lo + 0.05, (lo * 2 + hi) / 3, (lo + hi * 2) / 3, hi - 0.05, hi])
            rim_a, rim_y = np.array([0, 1, 1, 1, 1, 0]), np.array([0, 1, 1, 1 if part == "cargo" else 0.2])
            points = [leg_at(a, np.full(6, y), np.where(rim_a * e > 0, high * np.maximum(rim_a * e, 0), -0.003)) * mirror for y, e in zip(ys, rim_y)]
            x, y = np.meshgrid(np.linspace(-1, 1, 6), ys)
            x = np.tile([-1.0, -0.93, -0.31, 0.31, 0.93, 1.0], 4)
            g.grid(part, points, hold, closed=False, out=np.tile([[0.006, 0.5, 0.10 * side]], (24, 1)), local=np.column_stack([x, (y.ravel() - ys[0]) / (ys[-1] - ys[0]) * 2 - 1]))

    g.both(one)
    if g.lod < 2:
        # A pale cloth bound round his left knee, and the tear above it.
        m = 12 if g.lod == 0 else 6
        a = np.arange(m) * 2 * np.pi / m
        ys = (0.222, 0.226, 0.256, 0.290, 0.294) if g.lod == 0 else (0.222, 0.294)
        offs = (0.000, 0.0075, 0.0115, 0.0080, 0.000) if g.lod == 0 else (0.012, 0.012)
        rows = [leg_at(a, y + 0.005 * np.sin(a + 0.4), o, 0.0) * [1, 1, -1] for y, o in zip(ys, offs)]
        if g.lod:
            for r in rows:
                c = np.array([-0.008, 0, -0.113])
                r[:] = (r - c) * [1.04, 1, 1.04] + c
        g.grid("bandage", rows, lambda points: [leg_weights(p, "L") for p in points], out=np.tile([[-0.008, 0.258, -0.113]], (len(rows) * m, 1)), local=np.column_stack([np.tile(a, len(rows)), np.repeat(ys, m)]))
    if g.lod == 0:
        a, y = np.meshgrid(np.linspace(-0.62, 0.02, 4), np.linspace(0.485, 0.545, 4))
        g.grid("tear", leg_at(a, y, 0.0022) * [1, 1, -1], lambda points: [leg_weights(p, "L") for p in points], closed=False, out=np.array([0, 0.51, -0.1]), local=np.column_stack([a.ravel(), y.ravel()]))
    # Seat and fly between them.
    n = [12, 7, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    seat = [(0.650, 0.156, 0.122, -0.118), (0.600, 0.164, 0.122, -0.116), (0.550, 0.120, 0.106, -0.100), (0.515, 0.062, 0.050, -0.052)]
    seat = seat if g.lod == 0 else [seat[0] if g.lod == 1 else (0.625, 0.140, 0.100, -0.096), seat[2]]
    rows = [np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(n, y), spow(np.sin(t), 0.9) * w]) for y, w, f, b in seat]

    def hold(points):
        out = []
        for p in points:
            low, right = 0.80 * float(step(0.620, 0.510, p[1])), float(step(-0.09, 0.09, p[2]))
            out.append([(n, round(w, 4)) for n, w in (("hip", 1 - low), ("legR", low * right), ("legL", low * (1 - right))) if w > 1e-3])
        return out

    u, v = np.meshgrid(t, [s[0] for s in seat])
    g.grid("seat", rows, hold, caps=(False, True), out=np.array([0.0, 0.60, 0]), local=np.column_stack([u.ravel(), v.ravel()]))


# ---------------------------------------------------------------- boots
YAW = 0.20
HEEL, TOE = -0.122, 0.168
SOLE = 0.054


def shoe_point(a, h, w, side=1):
    """Along the boot, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] - 0.004 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def shoe_ring(t, y, heel, toe, half, slope=0.0, side=1, waist=0.08):
    s, co = spow(np.sin(t), 0.78), spow(np.cos(t), 0.78)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.86 + 0.18 * step(0.35, 0.80, along) - waist * np.exp(-(((along - 0.42) / 0.16) ** 2)))
    return shoe_point(a, y + slope * along, w, side)


# Height and how far forward the leather reaches there.
FRONT = ((0.100, 0.160), (0.122, 0.128), (0.134, 0.096), (0.150, 0.078), (0.172, 0.064), (0.200, 0.055), (0.230, 0.050))


def shoes(g):
    n = [14, 7, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 5 if g.lod == 2 else 0)

    def one(side):
        k = side_of(side)
        ring = lambda *r, **m: shoe_ring(t, *r, side=side, **m)
        core = shoe_point(np.array(0.02), 0.05, np.array(0.0), side)
        foot = rigid("foot" + k)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.080), ring(0.100, HEEL + 0.004, TOE - 0.004, 0.078), ring(0.205, HEEL + 0.020, 0.058, 0.062)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], ring(0.180, HEEL + 0.01, TOE - 0.06, 0.068)], foot, caps=(True, True), out=core)
            return
        # The lugs are cut into the edge of the sole.
        m = 32
        q = (np.repeat(np.arange(8), 4) + np.tile([0.0, 0.50, 0.55, 0.95], 8)) * np.pi / 4 + 0.2
        lug = np.where(np.arange(m) % 4 < 2, 0.0, 0.0085)
        edge = lambda y, *r: shoe_ring(q, y, *r, side=side)
        base = edge(0.0, HEEL + 0.003, TOE - 0.003, 0.0790)
        base[:, 1] += lug
        g.grid("sole", [base, edge(0.0420, HEEL - 0.002, TOE + 0.003, 0.0830)], foot, caps=(True, False), out=core, local=np.vstack([np.column_stack([np.tile(q, 2), np.repeat([0.0, 0.7], m)]), [[0, 0]]]))
        g.grid("sole", [ring(0.0420, HEEL - 0.002, TOE + 0.003, 0.0830), ring(SOLE, HEEL - 0.001, TOE + 0.002, 0.0820), ring(SOLE + 0.002, HEEL + 0.010, TOE - 0.010, 0.0720)], foot, out=core, local=np.column_stack([np.tile(t, 3), np.repeat([0.7, 0.9, 1.0], n)]))
        upper = [ring(SOLE - 0.002, HEEL + 0.008, TOE - 0.007, 0.0735), ring(0.082, HEEL + 0.004, TOE - 0.001, 0.0770), ring(0.108, HEEL + 0.004, TOE - 0.012, 0.0750), ring(0.128, HEEL + 0.006, TOE - 0.046, 0.0660, waist=0.03),
                 ring(0.138, HEEL + 0.010, 0.090, 0.0600, waist=0.0), ring(0.160, HEEL + 0.017, 0.070, 0.0590, waist=0.0), ring(0.236, HEEL + 0.030, 0.050, 0.0600, waist=0.0)]
        g.grid("upper", upper, foot, out=np.tile(shoe_point(np.array(-0.01), 0.09, np.array(0.0), side), (7 * n, 1)), local=np.column_stack([np.tile(t, 7), np.repeat(np.linspace(0, 1, 7), n)]))
        at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        front = lambda h: np.interp(h, [f[0] for f in FRONT], [f[1] for f in FRONT])
        # Laces cross over the tongue from eyelet to eyelet.
        cord = 0.0066
        for i, h in enumerate((0.136, 0.152, 0.168, 0.184)):
            for q in (-1, 1):
                w = 0.034
                path = [(*at(front(h) - 0.004, h, -q * w), cord * 0.8, cord), (*at(front(h + 0.006) + 0.009 + 0.002 * q, h + 0.007, 0), cord * 0.8, cord), (*at(front(h + 0.014) - 0.004, h + 0.014, q * w), cord * 0.8, cord)]
                g.grid("lace", tube(path, 3, start=-2 * np.pi / 3, up=(1, 0.7, 0)), foot, closed=False, out=np.repeat([p[:3] for p in np.array(path) - [0.004, 0.003, 0, 0, 0]], 3, 0))

    g.both(one)


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    beard(g)
    cap(g)
    trunk(g)
    sleeve(g)
    hands(g)
    legs(g)
    shoes(g)
    g.v, g.f, g.part, g.local, g.role = np.array(g.v), np.array(g.f), np.array(g.part), np.array(g.local), np.array(g.role)
    g.twin, g.flip = np.array(g.twin), np.array(g.flip)
    g.n = normals(g)
    return g


def normals(g):
    """Smooth over each sheet and across the middle; sheets that meet share theirs there."""
    n, f = np.zeros_like(g.v), g.f
    face = np.cross(g.v[f[:, 1]] - g.v[f[:, 0]], g.v[f[:, 2]] - g.v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], face)
    if g.lod == 0:
        halves = np.isin(g.part, ("vest", "shirt", "sole"))
        keys = np.column_stack([np.unique(g.part, return_inverse=True)[1], np.rint(g.v * 2e4)]).astype(int)
        _, same = np.unique(keys[halves], axis=0, return_inverse=True)
        same = same.ravel()
        total = np.zeros((same.max() + 1, 3))
        np.add.at(total, same, n[halves])
        n[halves] = total[same]
    n = unit(n)
    own = np.array(g.n)
    locks = g.part == "lock"
    n = np.where(np.isfinite(own), np.where(locks[:, None], unit(own + 0.35 * n), own), n)
    old = n.copy()
    for one, two, reach in (("leg", "seat", 0.05), ("seat", "leg", 0.05), ("finger", "hand", 0.045), ("neck", "shirt", 0.060)):
        a, b = np.flatnonzero(g.part == one), np.flatnonzero(g.part == two)
        if not len(a) or not len(b) or g.lod:
            continue
        far, i = cKDTree(g.v[b]).query(g.v[a], k=3)
        share = (0.80 if two == "hand" else 0.5) * step(reach, 0.012, far[:, :1])
        n[a] = unit(old[a] * (1 - share) + old[b][i].mean(1) * share)
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
