"""Little-league kid, authored from nothing on the rest joints of the delivery driver's rig he borrows.

Game metres: x forward, y up, z to his right. Every piece is its own sheet with its own weights. The head is drawn
in its own frame (forward, up, side from under the chin, tipped back by TIP as he rests). Forearms and hands are
drawn on the pixels of the target picture and carried back to rest through the pose in paint/pose.npz.
`sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import Delaunay

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from authored import Body, between, curve, rigid, side_of, spow, step, tube, unit

RIG = json.loads((ROOT / ".cache/assets/figures/inf.baseball-cap.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
SHOT = np.load(Path(__file__).parent / "paint/pose.npz")
POSE = dict(zip(SHOT["names"].tolist(), SHOT["bones"]))
TIP = 0.28
CHIN = np.array([0.060, 1.092, 0.041])
FRAME = np.array([[np.cos(TIP), np.sin(TIP), 0], [-np.sin(TIP), np.cos(TIP), 0], [0, 0, 1.0]])
# Eyes and mouth in the head frame: height, half spacing, half sizes.
EYE_V, EYE_W, EYE_RW, EYE_RV, EYE_SLOPE = 0.212, 0.0665, 0.0330, 0.0140, 0.24
MOUTH_V, MOUTH_W, MOUTH_H = 0.094, 0.053, 0.044


class Kid(Body):
    def __init__(self, lod):
        super().__init__(lod)
        self.nails = []

    def grid(self, part, rings, weights, closed=True, caps=(False, False), out=None, local=None, role=-7, normal=None):
        n = np.asarray(rings).shape[1]
        if self.lod and any(caps):
            # Far tiers close without a middle point.
            r = np.asarray(rings, float)
            row = weights(r.reshape(-1, 3)) if callable(weights) else [weights] * r.shape[0] * n
            self.grid(part, r, lambda p: row, closed, out=out)
            for on, k in zip(caps, (0, len(r) - 1)):
                if on:
                    m = n if closed else n - 1
                    lid(self, part, r[k, :m], lambda p, k=k: row[k * n : k * n + len(p)], r.reshape(-1, 3).mean(0))
            return
        if out is not None and np.ndim(out) == 2:
            out = np.asarray(out, float)
            out = np.vstack([out] + [out[k].mean(0)[None] for on, k in zip(caps, (slice(0, n), slice(-n, None))) if on])
        super().grid(part, rings, weights, closed, caps, out, local, role, normal)


def lid(g, part, ring, weights, away):
    """Closes a ring without a middle point. `away` lies behind the face."""
    n = len(ring)
    g.add(part, ring, [(0, i, i + 1) for i in range(1, n - 1)], weights, out=away)


# A child's round head: what is drawn below the eyes sits closer to them, and the cheeks are wider.
SHORT, BROAD, BROW = 0.88, 1.06, 0.205


def child(q, back=False):
    q = np.array(q, float)
    v = q[..., 1]
    drawn_v = BROW + (v - BROW) / SHORT if back else v
    wide = BROAD + (1 - BROAD) * step(0.24, 0.31, np.where(v < BROW, drawn_v, v))
    q[..., 1] = np.where(v < BROW, drawn_v if back else BROW + (v - BROW) * SHORT, v)
    q[..., 2] = q[..., 2] / wide if back else q[..., 2] * wide
    return q


def from_head(q):
    return CHIN + child(q) @ FRAME


def to_head(p):
    return child((np.asarray(p, float) - CHIN) @ FRAME.T, True)


# ---------------------------------------------------------------- the picture's space
def on_picture(posed):
    """Posed points on the target's pixels, with depth (larger is closer)."""
    c = np.c_[posed, np.ones(len(posed))] @ (SHOT["proj"] @ SHOT["view"]).T
    c = c[:, :3] / c[:, 3:]
    at = np.c_[(c[:, 0] + 1) / 2 * 718, (1 - c[:, 1]) / 2 * 1062, np.ones(len(c))] @ SHOT["fit"].T
    flow = SHOT["flow"]
    k = np.clip(np.rint(at / 8).astype(int), 0, [flow.shape[1] - 1, flow.shape[0] - 1])
    return np.column_stack([at + flow[k[:, 1], k[:, 0]], -c[:, 2]])


def off_picture(px, py, away):
    """The posed point behind a pixel, `away` metres from the lens."""
    fit, proj = SHOT["fit"], SHOT["proj"]
    x, y = np.linalg.solve(fit[:, :2], np.array([px, py]) - fit[:, 2])
    eye = np.array([(x / 718 * 2 - 1) * away / proj[0, 0], (1 - y / 1062 * 2) * away / proj[1, 1], -away, 1])
    return (np.linalg.inv(SHOT["view"]) @ eye)[:3]


def distance(p):
    return -(SHOT["view"] @ np.r_[p, 1])[2]


def carried(points, weights):
    """From the picture's pose back to rest."""
    return np.array([(np.linalg.inv(sum(k * POSE[n] for n, k in w)) @ np.r_[p, 1])[:3] for p, w in zip(points, weights)])


PIXEL = 1 / 890  # posed metres per pixel of the picture


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (-0.022, 0.030, 0.012, -0.030), (0.000, 0.060, 0.044, -0.060), (0.024, 0.086, 0.060, -0.095), (0.055, 0.107, 0.071, -0.130), (0.095, 0.124, 0.080, -0.160),
    (0.140, 0.133, 0.087, -0.185), (0.200, 0.136, 0.092, -0.200), (0.260, 0.136, 0.092, -0.205), (0.310, 0.130, 0.088, -0.200), (0.360, 0.112, 0.074, -0.180),
]


def mouth_r(w, v):
    """1 on the edge of the opening."""
    y = (v - MOUTH_V) / MOUTH_H
    wide = MOUTH_W * (1 - 0.04 * y)
    return (np.abs(w / wide) ** 2.4 + np.abs(y) ** 2.4) ** (1 / 2.4)


def eye_r(w, v):
    a = np.abs(w) - EYE_W
    return np.hypot(a / EYE_RW, (v - EYE_V - a * EYE_SLOPE) / EYE_RV)


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.84) * w0
    u = np.where(c > 0, spow(c, 0.80) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e, m = eye_r(w, v), mouth_r(w, v)
    lift = 0.044 * np.exp(-((a / 0.022) ** 2)) * step(0.236, 0.182, v) * step(0.150, 0.165, v)
    lift += 0.026 * bump(0.026, 0.171, 0.013, 0.012) + 0.008 * bump(0, 0.232, 0.014, 0.024)
    lift += 0.025 * np.exp(-(((v - 0.236 - (a - 0.040) * 0.36) / 0.012) ** 2)) * step(0.010, 0.025, a) * step(0.125, 0.09, a)
    lift -= 0.017 * np.exp(-((e / 1.45) ** 4))
    lift += 0.014 * np.sqrt(np.clip(1 - (e / 1.02) ** 2, 0, 1))
    lift += 0.012 * bump(0.090, 0.160, 0.024, 0.021)
    lift += 0.014 * np.exp(-(((m - 1.0) / 0.55) ** 2)) + 0.010 * np.exp(-(((m - 1.15) / 0.12) ** 2))
    lift -= 0.009 * bump(0.092, 0.080, 0.016, 0.036)
    lift += 0.015 * bump(0, 0.018, 0.034, 0.018)
    lift -= 0.050 * step(1.02, 0.72, m)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.84), -1, 1))


def head(g):
    if g.lod:
        turns = np.radians([-180, -95, -48, 0, 48, 95, 180] if g.lod == 1 else [-180, -70, 0, 70, 180])
        vs = [-0.025, 0.055, 0.15, 0.330] if g.lod == 1 else [-0.020, 0.100, 0.330]
        rows = [face_at(turns, np.full(len(turns), v)) for v in vs]
        for r in rows:
            r[:, 0] = np.maximum(r[:, 0], 0.080 * np.cos(turns))
        rows[0][:, 0] -= 0.012
        g.grid("face", from_head(rows), rigid("head"), closed=False, caps=(True, False), out=from_head([-0.03, 0.15, 0]))
        # Between chin and collar, so that a head thrown back stays on its neck.
        neck = [(-0.086, 1.030, 0.002, 0.066, 0.056), (-0.066, 1.200, 0.018, 0.084, 0.078)]
        g.grid("neck", tube(neck, 4), lambda p: [between("torso", "head", step(1.06, 1.16, q[1])) for q in p])
        return
    pts = []
    ring = lambda n, k, fn: [fn(a, k) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]

    def lip(a, k):
        y = MOUTH_V + spow(np.sin(a), 2 / 2.4) * MOUTH_H * k
        return spow(np.cos(a), 2 / 2.4) * MOUTH_W * k * (1 - 0.04 * (y - MOUTH_V) / MOUTH_H), y

    for n, k in ((7, 0.34), (14, 0.72), (20, 0.92), (20, 1.03), (20, 1.17), (15, 1.38)):
        pts += [(turn_of(w, v), v) for w, v in ring(n, k, lip) if v > 0.004]
    for side in (-1, 1):
        def lid(a, k, side=side):
            x = np.cos(a) * EYE_RW * k
            return side * (EYE_W + x), EYE_V + np.sin(a) * EYE_RV * k + x * EYE_SLOPE

        for n, k in ((1, 0.0), (8, 0.55), (14, 0.98), (14, 1.22), (12, 1.62)):
            pts += [(turn_of(w, v), v) for w, v in ring(n, k, lid)]
    for v, ws in ((0.242, (0, 0.013)), (0.224, (0, 0.010, 0.021)), (0.207, (0, 0.011)), (0.190, (0, 0.010, 0.021)), (0.177, (0, 0.010, 0.021, 0.031)), (0.166, (0, 0.010, 0.024)), (0.157, (0, 0.016, 0.034))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (-0.022, -0.004, 0.014, 0.032, 0.060, 0.094, 0.128, 0.160, 0.194, 0.228, 0.258, 0.284, 0.325):
        for t in np.radians([-180, -130, -96, -76, -60, -46, -34, -22, -11, 0, 11, 22, 34, 46, 60, 76, 96, 130, 180]):
            if abs(t) > 1.9 and v in (0.014, 0.060, 0.128, 0.194, 0.258):
                continue
            if abs(t) < 1.5 and eye_r(np.sin(t) * 0.137, v) < 1.95:
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.14, fixed[:, 1] - v)) > 0.0195:
                if abs(t) < 1.4 and mouth_r(np.sin(t) * 0.12, v) < 1.3:
                    continue
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.14, 1]).simplices
    q = face_at(pts[:, 0], pts[:, 1])
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(pts[tri] * [0.14, 1])) > 1e-6]
    n = len(q)
    low = np.flatnonzero(pts[:, 1] < -0.021)
    low = low[np.argsort(pts[low, 0])]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(np.vstack([q, [[-0.010, -0.024, 0]]])), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, -0.05]]]), out=from_head([-0.03, 0.15, 0]))
    teeth(g)
    t = np.array([(0.030, 0.058, 0, 0.030, 0.010), (0.058, 0.063, 0, 0.031, 0.009), (0.076, 0.058, 0, 0.024, 0.007), (0.084, 0.054, 0, 0.010, 0.003)])
    g.grid("tongue", from_head(tube(t, 4, up=(0, 1, 0))), rigid("head"), caps=(False, True))
    for side in (-1, 1):
        ear(g, side)


def teeth(g):
    # Angle round the opening, length, half width. Uneven on purpose.
    up = [(36, 0.011, 0.0065), (52, 0.013, 0.0080), (70, 0.016, 0.0088), (88, 0.015, 0.0094), (106, 0.017, 0.0088), (124, 0.013, 0.0080), (142, 0.011, 0.0065)]
    down = [(206, 0.011, 0.0065), (223, 0.013, 0.0076), (240, 0.015, 0.0082), (257, 0.014, 0.0086), (274, 0.016, 0.0086), (291, 0.014, 0.0082), (308, 0.015, 0.0078), (326, 0.011, 0.0065)]
    for deg, long, r in up + down:
        a = np.radians(deg)
        s = 1 if deg < 180 else -1
        y = MOUTH_V + spow(np.sin(a), 2 / 2.4) * MOUTH_H * 0.955
        w = spow(np.cos(a), 2 / 2.4) * MOUTH_W * 0.955
        root = face_at(turn_of(np.array(w * 1.06), np.array(y)), np.array(MOUTH_V + (y - MOUTH_V) * 1.1))
        root = np.array([root[0] - 0.008, y + s * 0.005, w])
        lean = np.array([0.02, -s, -np.sign(w) * 0.12 * abs(w) / MOUTH_W])
        across = unit(np.array([-abs(w) / MOUTH_W * np.sign(w) * 0.9, 0, 1.0]))
        deep = unit(np.cross(across, lean))
        face = deep * (np.sign(deep[0]) or 1)
        rows = []
        for t, k in ((0, 0.88), (0.55, 1.0), (1.0, 0.66)):
            c = root + lean * long * t
            rows.append([c + across * r * k, c + face * r * 0.7 * k, c - across * r * k])
        g.grid("tooth", from_head(rows), rigid("head"), closed=False, out=np.tile(from_head(root - face * 0.05), (9, 1)))


def ear(g, side):
    n = 7
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    wide, tall = 0.031 * (1 + 0.24 * np.sin(a)), 0.048 * (1 + 0.14 * np.clip(np.sin(a), 0, 1) ** 4)
    at = lambda k, z: np.column_stack([-0.022 + np.cos(a) * wide * k - 0.010 * np.sin(a) * k, 0.178 + np.sin(a) * tall * k, side * (z + 0.018 * -np.cos(a) * k)])
    rings = [at(0.76, 0.116), at(0.86, 0.150), at(0.42, 0.143)]
    g.grid("ear", from_head(rings), rigid("head"), caps=(False, True), out=from_head([-0.022, 0.178, side * 0.09]))


# ---------------------------------------------------------------- cap
CAP_U, CAP_RU, CAP_RW, CAP_TOP = -0.082, 0.208, 0.185, 0.511
DOME = [(0.0, 1.0), (0.20, 1.0), (0.40, 0.985), (0.58, 0.940), (0.74, 0.850), (0.87, 0.690), (0.955, 0.45), (0.99, 0.22), (1.0, 0.0)]


def rim_v(turn):
    """The edge sits high over the brow and drops behind the ears."""
    return 0.306 + 0.024 * np.cos(turn) - 0.004 * np.sin(turn) ** 2


def dome(turn, k, off=0.0):
    """Head frame. k runs 0 at the edge to 1 on the crown."""
    d = np.array(DOME)
    at = np.linspace(0, 1, len(d))
    h, r = np.interp(k, at, d[:, 0]), np.interp(k, at, d[:, 1])
    v = rim_v(turn)
    u = CAP_U + spow(np.cos(turn), 0.94) * (CAP_RU + off) * r + 0.016 * h
    return np.stack([u, v + (CAP_TOP - v) * h + off * h, spow(np.sin(turn), 0.94) * (CAP_RW + off) * r], -1)


def hat(g):
    n = [18, 8, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    core = from_head([CAP_U, 0.31, 0])
    if g.lod == 0:
        lip = dome(t, 0.0, -0.002) - [0, 0.004, 0]
        rows = [lip] + [dome(t, k) for k in (0.16, 0.34, 0.50, 0.65, 0.78, 0.90)]
        # The lining closes under the crown round the brow: no daylight between bill and forehead.
        g.add("lining", from_head(np.vstack([dome(t, 0.0, -0.004), [[CAP_U, 0.318, 0]]])), [(i, (i + 1) % n, n) for i in range(n)], rigid("head"), out=from_head([CAP_U, 0.60, 0]))
        g.grid("cap", from_head(rows), rigid("head"), caps=(False, True), out=core)
        a = np.arange(6) * np.pi / 3
        top = np.array([CAP_U + 0.016, CAP_TOP, 0])
        g.grid("button", from_head([top + np.column_stack([np.cos(a) * r, 0 * a + h, np.sin(a) * r]) for r, h in ((0.024, -0.012), (0.027, 0.006), (0.018, 0.018))]), rigid("head"), caps=(False, True), out=from_head(top - [0, 0.02, 0]))
    else:
        g.grid("cap", from_head([dome(t, k, 0.004) for k in ([0, 0.48, 0.80] if g.lod == 1 else [0, 0.5, 0.84])]), rigid("head"), caps=(False, True), out=core)
        lid(g, "lining", from_head(dome(t, 0.0, 0.004)), rigid("head"), from_head([CAP_U, 0.60, 0]))
    # The bill springs from the front of the edge and bends down at both corners.
    m = [13, 5, 4][g.lod]
    s = np.linspace(-1, 1, m)
    turn = s * np.radians(60)
    root = dome(turn, 0.02, [-0.004, 0.010, 0.012][g.lod])
    reach = (0.108 if g.lod < 2 else 0.172) * np.clip(1 - np.abs(s) ** 3.2, 0, 1) ** 0.5
    if g.lod:
        # Few points draw a straight line from corner to corner: a horn at either end.
        reach *= 1 - 0.40 * np.abs(s)
        # It springs from the flat sides of the coarse crown, not from the round one they stand for.
        turn = s * np.radians([0, 58, 50][g.lod])
        rim, k = dome(np.append(t, 0), 0.0, 0.004), turn % (2 * np.pi) / (2 * np.pi) * n
        root = np.column_stack([np.interp(k, np.arange(n + 1), rim[:, j]) for j in range(3)]) + [0, 0.004, 0]
    out = np.column_stack([np.cos(turn * 0.42), 0 * s, np.sin(turn * 0.42)])
    droop = lambda k: -0.014 * np.abs(s) ** 2 - k * (0.004 + 0.030 * np.abs(s) ** 1.8)
    edge = lambda k, dv: root + out * (reach * k)[:, None] + np.column_stack([0 * s, droop(k) + dv, 0 * s])
    if g.lod == 0:
        rows = [edge(0, 0.012), edge(0.5, 0.016), edge(0.90, 0.010), edge(1.03, 0.004), edge(1.04, -0.010), edge(0.93, -0.016), edge(-0.05, -0.010)]
    else:
        rows = [edge(0, 0.014), edge(1.0, 0.004 - 0.020 * np.abs(s)), edge(0, -0.006)]
    mid = np.tile(root + out * (reach * 0.5)[:, None] + np.column_stack([0 * s, droop(0.5) - 0.002, 0 * s]), (len(rows), 1))
    g.grid("bill", from_head(rows), rigid("head"), closed=False, out=from_head(mid), local=np.column_stack([np.tile(s, len(rows)), np.repeat(np.linspace(0, 1, len(rows)), m)]))


# ---------------------------------------------------------------- hair
# Tiers of curls that fall and flip up at the end: root height, first turn, spacing, count, length, first and last slope (deg), half width.
TIERS = [(0.286, 80, 19.0, 6, 0.150, -52, 50, 0.032), (0.232, 90, 24.0, 4, 0.150, -58, 44, 0.038), (0.172, 96, 25.0, 4, 0.128, -66, 30, 0.034), (0.112, 114, 27.0, 3, 0.092, -74, 14, 0.032)]
# In front of the ear and on the brow: turn and height of root and tip, half width.
BURNS = [(76, 0.292, 71, 0.150, 0.020), (62, 0.300, 54, 0.236, 0.014), (33, 0.306, 20, 0.250, 0.012), (8, 0.306, 13, 0.256, 0.011)]


def skull_at(deg, v, off=0.0):
    a = np.radians(deg)
    return face_at(np.array(a), np.array(v)) + np.array([np.cos(a), 0, np.sin(a)]) * off


def hair(g):
    if g.lod:
        # The coarsest face is a flat chord from 70 degrees to the nape: the hair starts on that corner, or a slot opens beside the cheek.
        t = [70, 120, 180, 240, 290]
        # The front edges lie on the skull, so the shell never stands open like flaps.
        if g.lod == 1:
            t = [88, 118, 150, 180, 210, 242, 272]
        last = len(t) - 1
        rows = []
        for v, off, swing in ((0.318, 0.036, 0), (0.225, 0.092, 0.016), (0.092, 0.056, 0.026)):
            # Every other column hangs lower and further out: locks, not a helmet.
            rows.append([skull_at(a, v - swing * (i % 2), (off + swing * 0.8 * (i % 2)) if 0 < i < last else 0.006) for i, a in enumerate(t)])
        tuck = [skull_at(a, 0.120, -0.020) for a in t]
        core = np.array([*rows[0], *rows[2], *tuck])
        core[: 2 * len(t)] = [-0.05, 0.2, 0]
        core[2 * len(t) :, 1] += 0.1
        g.grid("hair", from_head([rows[0], rows[2], tuck]), rigid("head"), closed=False, out=from_head(core))
        # Single curls break the outline.
        for a, v in ((112, 0.225), (142, 0.190)) if g.lod == 1 else ():
            for side in (-1, 1):
                w = 14
                foot = np.array([skull_at((a - w) * side, v + 0.01, 0.030), skull_at((a + w) * side, v + 0.02, 0.030), skull_at(a * side, v - 0.05, 0.030), skull_at((a + 14) * side, v - 0.005, 0.128 if a < 140 else 0.105)])
                g.add("hair", from_head(foot), [(0, 1, 3), (1, 2, 3), (2, 0, 3)], rigid("head"), out=from_head(foot[:3].mean(0)))
        return
    # Over the ears it reaches forward to the corners of the bill.
    rows = [[skull_at(a, v, off if 0 < i < 7 else -0.004) for i, a in enumerate(np.linspace(ahead, 360 - ahead, 8))] for v, off, ahead in ((0.322, 0.034, 66), (0.252, 0.058, 76), (0.190, 0.054, 93), (0.118, 0.040, 91), (0.045, 0.004, 100))]
    g.grid("hair", from_head(rows), rigid("head"), closed=False, out=from_head([-0.05, 0.2, 0]), local=np.column_stack([np.repeat(0.35, 40), np.tile(np.linspace(0, 1, 8), 5)]))
    i = 0
    for tier, (v, first, gap, count, length, fall, flip, half) in enumerate(TIERS):
        for m in range(count):
            a = first + gap * m
            for side in (-1, 1):
                i += 1
                chance, other = np.sin(i * 12.9898) * 43758.5453 % 1, np.sin(i * 78.233) * 12543.123 % 1
                back = float(step(120, 165, a))
                k = 0.84 + 0.36 * chance
                ends = (0, 0.26, 0.54, 0.86, 1) if tier < 3 else (0, 0.38, 0.84, 1)
                # Follow the slope from the skull: down first, then round and up at the end.
                off, drop, spots = 0.010, 0.0, []
                fine = np.linspace(0, 1, 25)
                slope = np.radians(fall + (flip - 48 * back + 44 * (other - 0.5) - fall) * fine**1.5)
                for s, q in zip(fine, slope):
                    spots.append((off, drop))
                    off, drop = off + np.cos(q) * length * k / 24, drop + np.sin(q) * length * k / 24
                spots = np.array(spots)
                path, ups = [], []
                swing = (12 * (1 - back) + 26 * (other - 0.5)) * side
                for s, wide in zip(ends, np.interp(ends, [0, 0.26, 0.54, 0.86, 1], [0.80, 1.16, 1.20, 0.74, 0.10])):
                    j = int(round(s * 24))
                    turn = (a + 9 * (chance - 0.5)) * side + swing * s**1.4
                    p = skull_at(turn, v + 0.022 * (other - 0.5), spots[j, 0])
                    p[1] += spots[j, 1]
                    path.append((*p, half * (0.88 + 0.24 * chance) * wide, 0.0135 * wide + 0.001))
                    t = np.radians(turn)
                    ups.append((-np.sin(slope[j]) * np.cos(t), np.cos(slope[j]), -np.sin(slope[j]) * np.sin(t)))
                rings = tube(np.array(path), 4, up=np.array(ups))
                points = np.vstack([rings[:-1].reshape(-1, 3), rings[-1].mean(0)])
                n = len(ends) - 1
                faces = [f for j in range(n - 1) for c in range(4) for f in ((j * 4 + c, j * 4 + (c + 1) % 4, j * 4 + 4 + (c + 1) % 4), (j * 4 + c, j * 4 + 4 + (c + 1) % 4, j * 4 + 4 + c))]
                faces += [(4 * n - 4 + c, 4 * n - 4 + (c + 1) % 4, 4 * n) for c in range(4)]
                spot = np.column_stack([np.r_[np.repeat(ends[:-1], 4), 1], np.r_[np.tile([0.5, 1.0, 0.5, 0.0], n), 0.5] + 10 + 2 * i])
                core = np.vstack([np.repeat(rings[:-1].mean(1), 4, 0), rings[-2].mean(0)])
                g.add("hair", from_head(points), faces, rigid("head"), spot, from_head(core))
    for i, (a, v, b, low, half) in enumerate(BURNS):
        for side in (-1, 1):
            path = [(*skull_at((a + (b - a) * s) * side, v + (low - v) * s, 0.008 + 0.010 * np.sin(np.pi * s)), half * wide, 0.006 * wide + 0.001) for s, wide in ((0, 1.0), (0.45, 1.0), (1, 0.08))]
            normal = (np.cos(np.radians(a)), 0, np.sin(np.radians(a)) * side)
            g.grid("hair", from_head(tube(np.array(path), 3, up=normal)), rigid("head"), caps=(False, True), local=np.column_stack([np.repeat([0, 0.5, 1], 3), np.tile([0.5, 1.0, 0.0], 3) + 200 + 2 * (i * 2 + (side > 0))]))


# ---------------------------------------------------------------- trunk
# He carries his trunk a little to his right, and the shirt hangs open further over there.
LEAN, OPEN = 0.012, 0.13
TRUNK = [
    # y, half width, front, back
    (0.600, 0.166, 0.080, -0.205), (0.625, 0.174, 0.092, -0.216), (0.650, 0.187, 0.102, -0.234), (0.680, 0.186, 0.099, -0.241), (0.720, 0.181, 0.080, -0.240), (0.780, 0.180, 0.066, -0.234), (0.850, 0.187, 0.062, -0.229),
    (0.920, 0.198, 0.056, -0.224), (0.980, 0.208, 0.041, -0.216), (1.030, 0.210, 0.022, -0.202), (1.070, 0.204, 0.004, -0.186), (1.100, 0.176, -0.012, -0.168), (1.125, 0.118, -0.026, -0.150), (1.145, 0.076, -0.036, -0.136),
]


def trunk_at(turn, y, off=0.0, power=0.82):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), LEAN + spow(s, power) * (w - 0.008 + off)], -1)


def trunk_weights(points):
    return [between("hip", "torso", step(0.60, 0.80, p[1])) for p in points]


def neck_y(turn):
    """The open neck: a deep V in front, high at the nape."""
    a = np.abs((np.asarray(turn) - OPEN + np.pi) % (2 * np.pi) - np.pi)
    return np.interp(np.degrees(a), [0, 9, 24, 45, 75, 110, 180], [0.948, 0.965, 1.022, 1.080, 1.118, 1.129, 1.134])


def shirt(g):
    n = [18, 7, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod == 2 else 0)
    ys = [[0.606, 0.640, 0.685, 0.730, 0.830, 0.950, 1.020, 1.062, 1.098, 1.130], [0.606, 0.665, 0.860, 1.090], [0.600, 1.080]][g.lod]
    rows = []
    for y in ys:
        # Loose cloth: long shallow folds gathered over the belt.
        fold = (0.0060 * np.sin(t * 6 + 1) * step(0.80, 0.66, y) + 0.004 * np.sin(t * 5 + y * 22)) * step(0.61, 0.65, y) * step(1.0, 0.9, y) if g.lod == 0 else 0
        r = trunk_at(t, np.full(n, float(y)), 0.0)
        r[:, 0] += np.cos(t) * fold
        r[:, 2] += np.sin(t) * fold
        rows.append(r)
    g.grid("shirt", rows, trunk_weights, caps=(g.lod == 0, True), out=np.array([-0.08, 0.86, 0]))
    if g.lod:
        return
    # The rolled edge of the open neck, sewn over the cloth.
    a = OPEN + np.radians([0, 9, 24, 42, 64, 90, 120, 150, 180, 210, 240, 270, 296, 318, 336, 351])
    y = neck_y(a)
    c = trunk_at(a, y, 0.001)
    along = unit(np.roll(c, -1, 0) - np.roll(c, 1, 0))
    away = unit(trunk_at(a, y, 0.03) - c)
    across = np.cross(along, away)
    rings = [c + away * h + across * s for h, s in ((-0.012, 0.014), (0.004, 0.009), (0.004, -0.009), (-0.012, -0.014))]
    g.grid("collar", rings, rigid("torso"), out=np.tile(c - away * 0.03, (4, 1)))
    for at in (0.897, 0.806, 0.742):
        top = trunk_at(np.array([0.09]), np.array([at]), 0.0)[0]
        b = np.arange(6) * 2 * np.pi / 6
        g.grid("button", [top + np.column_stack([np.full(6, h), np.sin(b) * r, np.cos(b) * r]) for h, r in ((-0.004, 0.0135), (0.007, 0.0125))], trunk_weights, caps=(False, True), out=top - [0.02, 0, 0])
    neck = [(-0.086, 1.030, 0.000, 0.062, 0.050), (-0.080, 1.110, 0.006, 0.066, 0.056), (-0.068, 1.190, 0.018, 0.074, 0.066)]
    g.grid("neck", tube(neck, 6), lambda p: [between("torso", "head", step(1.06, 1.16, q[1])) for q in p])


def belt(g):
    if g.lod == 2:
        return
    n = 16 if g.lod == 0 else 7
    t = np.arange(n) * 2 * np.pi / n
    at = lambda y, off: trunk_at(t, np.full(n, 0.612), off) * [1, 0, 1] + [0, y, 0]
    if g.lod:
        g.grid("belt", [at(0.590, 0.016), at(0.640, 0.014)], rigid("hip"), out=[-0.06, 0.613, 0])
        return
    g.grid("belt", [at(0.592, 0.014), at(0.635, 0.013)], rigid("hip"), out=[-0.06, 0.613, 0])
    # Buckle: a bent plate over the belt.
    c = trunk_at(np.array([-0.27, 0.03, 0.33]), np.full(3, 0.612), 0.020)
    rows = [c * [1, 0, 1] + [dx, y, 0] for y, dx in ((0.585, -0.012), (0.589, 0.003), (0.638, 0.003), (0.642, -0.012))]
    g.grid("buckle", rows, rigid("hip"), closed=False, out=[-0.06, 0.613, 0])


PELVIS = [
    (0.622, 0.166, 0.082, -0.206), (0.592, 0.190, 0.092, -0.214), (0.555, 0.199, 0.098, -0.212), (0.515, 0.196, 0.098, -0.198), (0.475, 0.160, 0.082, -0.168), (0.450, 0.095, 0.045, -0.115),
]


def pelvis(g):
    """The trousers' seat stays with the hips and fills in between spread thighs."""
    n = [14, 5, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)
    rows = [np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(n, y), spow(np.sin(t), 0.9) * w]) for y, w, f, b in (PELVIS[1:], [PELVIS[1], PELVIS[4]], [(0.640, 0.150, 0.066, -0.196), (0.462, 0.122, 0.070, -0.158)])[g.lod]]
    g.grid("pelvis", rows, rigid("hip"), caps=(False, g.lod == 0), out=[-0.05, 0.58, 0])
    if g.lod:
        lid(g, "pelvis", rows[-1], rigid("hip"), [-0.05, 0.58, 0])


def raw(g, middle, facing, radius, weights, long=0.0, wide=1.0):
    """A torn end inside the cloth or skin around it, standing out by `long`. It shows once what hangs beyond it is gone."""
    if g.lod:
        return  # Far tiers carry only the hidden caps of build.py.
    n = 7
    middle, d = np.asarray(middle, float), unit(np.asarray(facing, float))
    u = unit([1.0, 0, 0] - d * d[0]) if abs(d[0]) < 0.8 else unit(np.cross(d, [0.31, 0.2, 0.93]))
    v = np.cross(d, u)
    a = np.arange(n) * 2 * np.pi / n
    ring = lambda k, h: middle + (np.cos(a) * k * wide)[:, None] * u + (np.sin(a) * k)[:, None] * v + np.multiply.outer(h * np.ones(n), d)
    torn = 0.12 * np.sin(a * 3 + 1)
    rows = [ring(radius * 1.02, -0.012), ring(radius * (0.90 + torn), long + radius * torn)] if long else [ring(radius * (1 + torn * 0.7), 0)]
    points = np.vstack([*rows, [middle + d * (long + radius * 0.24)]])
    m = (len(rows) - 1) * n
    faces = [(m + i, m + (i + 1) % n, m + n) for i in range(n)]
    if long:
        faces += [f for i in range(n) for f in ((i, (i + 1) % n, n + (i + 1) % n), (i, n + (i + 1) % n, n + i))]
    g.add("raw", points, faces, weights, np.vstack([*(np.column_stack([np.full(n, k), a]) for k in ((0.60, 0.62) if long else (1.0,))), [[0, 0]]]), out=middle - d * 0.1)


def fray(g, edge, along, away, weights, longest, seed, closed=True):
    """Loose threads and scraps hanging from a torn edge."""
    if g.lod:
        return
    m = len(edge)
    dice = np.random.default_rng(seed).random((m, 3))
    n = m if closed else m - 1
    nxt = edge[(np.arange(n) + 1) % m]
    long = longest * (0.25 + 0.75 * dice[:n, 0] ** 1.6)[:, None]
    tip = edge[:n] * dice[:n, 1:2] + nxt * (1 - dice[:n, 1:2]) + along[:n] * long + away[:n] * long * (0.55 * dice[:n, 2:3] - 0.05)
    for face in (1, -1) if closed else (1,):
        shift = away * 0.0015 * face
        points = np.vstack([edge + shift, tip + shift[:n]])
        i = np.arange(n)
        spot = np.vstack([np.column_stack([np.linspace(0, 1, m), np.zeros(m)]), np.column_stack([np.linspace(0, 1, n), np.ones(n)])])
        out = points - np.vstack([away, away[:n]]) * face
        g.add("fray", points, np.column_stack([i, (i + 1) % m, m + i]), weights, spot, out)


# ---------------------------------------------------------------- arms
SLEEVE = [
    # x, y, z, half width across, half depth
    (-0.086, 1.026, 0.120, 0.066, 0.072), (-0.085, 1.000, 0.186, 0.089, 0.099), (-0.084, 0.936, 0.232, 0.091, 0.108), (-0.077, 0.872, 0.268, 0.092, 0.110), (-0.067, 0.812, 0.300, 0.093, 0.110), (-0.058, 0.764, 0.324, 0.096, 0.112),
]
# Pixels of the target: x, y, metres nearer than the wrist, half width.
FOREARM = {1: [(203, 806, -0.085, 47), (194, 850, -0.055, 55), (186, 892, -0.022, 51), (186, 940, 0.0, 37)], -1: [(700, 696, -0.030, 47), (742, 716, -0.015, 46), (780, 738, -0.004, 40), (812, 756, 0.0, 34)]}
WRIST = {1: (0.085, 0.712, 0.418), -1: (0.070, 0.712, -0.415)}
HANDS = {
    1: {
        "palm": [(188, 940, 0.0, 36, 34), (192, 962, 0.018, 42, 34), (200, 983, 0.032, 53, 31), (204, 999, 0.042, 52, 27), (200, 1010, 0.046, 40, 18)],
        "thumb": [(218, 988, 0.030, 25), (248, 975, 0.042, 23), (274, 968, 0.048, 21), (297, 968, 0.052, 20), (309, 971, 0.054, 12)],
        "index": [(200, 962, 0.050, 21), (211, 973, 0.076, 20), (225, 990, 0.100, 19), (237, 1004, 0.115, 18), (243, 1011, 0.120, 11)],
        "middle": [(166, 984, 0.048, 21), (147, 995, 0.070, 19.5), (157, 1018, 0.090, 19), (175, 1036, 0.102, 18), (185, 1045, 0.106, 11)],
        "ring": [(156, 1000, 0.034, 19), (138, 1016, 0.044, 17), (145, 1040, 0.054, 16.5), (166, 1053, 0.060, 16), (180, 1057, 0.061, 10)],
        "little": [(172, 1008, 0.018, 16), (158, 1026, 0.020, 15), (166, 1042, 0.022, 14), (182, 1046, 0.026, 13), (191, 1045, 0.028, 9)],
    },
    -1: {
        "palm": [(808, 754, 0.0, 34, 32), (832, 762, 0.003, 36, 31), (856, 767, 0.008, 39, 28), (876, 768, 0.012, 38, 25), (888, 771, 0.012, 28, 17)],
        "thumb": [(806, 772, 0.028, 23), (806, 797, 0.044, 21), (817, 817, 0.050, 20), (830, 831, 0.053, 18), (837, 838, 0.054, 11)],
        "index": [(870, 749, 0.034, 18), (895, 753, 0.048, 18), (911, 768, 0.060, 17), (915, 788, 0.066, 16), (912, 806, 0.066, 10)],
        "middle": [(878, 752, 0.006, 18), (906, 764, 0.004, 17), (921, 789, 0.008, 16), (918, 814, 0.016, 15.5), (908, 830, 0.022, 10)],
        "ring": [(882, 764, -0.020, 17), (906, 784, -0.030, 15), (915, 806, -0.026, 14.5), (908, 825, -0.016, 14), (900, 834, -0.010, 9)],
        "little": [(872, 780, -0.028, 15), (889, 795, -0.034, 14), (893, 810, -0.030, 13), (886, 821, -0.022, 12), (878, 826, -0.018, 8)],
    },
}


def drawn(rows, side):
    """Pixel rows as posed metres; widths too."""
    k = side_of(side)
    near = distance((POSE["foreArm" + k] @ np.r_[WRIST[side], 1])[:3])
    return np.array([[*off_picture(x, y, near - d), *(PIXEL * w for w in wide)] for x, y, d, *wide in rows])


def sleeve(g, side):
    k = side_of(side)
    n = [12, 5, 3][g.lod]
    rows = SLEEVE if g.lod == 0 else [SLEEVE[i] for i in ((0, 2, 5) if g.lod == 1 else (0, 5))]
    path = np.array(rows) * [1, 1, side, 1, 1]
    # The cloth hangs round the forearm, so the arm leaves the middle of its opening.
    bone = carried(drawn(FOREARM[side], side)[:, :3], [rigid("arm" + k)] * 4)
    line = unit(bone[0] - bone[2])
    for i, share in zip(range(-len(rows), 0), [0, 0, 0.1, 0.35, 0.72, 1.0] if g.lod == 0 else [0, 0.1, 1.0] if g.lod == 1 else [0, 1.0]):
        path[i, :3] += (bone[0] + line * ((path[i, :3] - bone[0]) @ line) - path[i, :3]) * share
    path[-1, 3:] = 0.083, 0.088
    path[:, 3:] *= [1, 1.06, 1.18][g.lod]
    rings = tube(path, n, up=(1, 0, 0), side=side, power=0.92)
    axis = unit(path[-1, :3] - path[-2, :3])
    if g.lod == 0:
        a = np.arange(n) * 2 * np.pi / n
        for i in range(2, len(rings)):
            rings[i] += unit(rings[i] - path[i, :3]) * (0.004 * np.sin(a * 5 + i * 1.7) + 0.003 * np.sin(a * 3 + i))[:, None]
        # Torn hem, turned in to a raw lining that closes round the arm.
        tear = np.array([0.014, 0.002, 0.010, -0.003, 0.016, 0.005, 0.012, -0.002, 0.014, 0.003, 0.016, -0.003])
        q = path[-1, :3]
        flare = unit(rings[-1] - q)
        hem = rings[-1] + axis * (0.006 + tear)[:, None] + flare * (0.003 + tear * 0.35)[:, None]
        back = rings[-1] - flare * 0.010
        deep = q - axis * 0.034 + flare * 0.040
        fine = lambda ring: np.stack([ring, ring * 0.5 + np.roll(ring, -1, 0) * 0.5], 1).reshape(-1, 3)
        fray(g, fine(hem) - axis * 0.004, np.tile(axis, (2 * n, 1)), unit(fine(flare)), rigid("arm" + k), 0.044, 7 + side)
        rings = np.array([*rings, hem, back, deep])
    share = [0.0, 0.45, 0.88] if g.lod == 0 else [0.0]
    # The first ring stays sewn to the trunk, so a raised arm stretches the cloth instead of opening it.
    hold = lambda points: [between("torso", "arm" + k, (share + [1.0] * 20)[min(i // n, len(rings) - 1)]) for i in range(len(points))]
    core = np.repeat([p[:3] for p in path], n, 0)
    if g.lod == 0:
        # Hem and lining face out and in.
        q = path[-1, :3]
        core = np.vstack([core, np.tile(q, (n, 1)), rings[-2] * 2 - q, rings[-1] * 2 - q - axis * 0.03])
    g.grid("sleeve", rings, hold, caps=(False, False), out=None if g.lod == 0 else core)
    if g.lod:
        lid(g, "sleeve", rings[-1], rigid("arm" + k), path[0, :3])


FINGER = [(0.12, 0.0), (0.0, 0.15), (0.0, 0.60), (0.0, 0.90), (0.0, 1.0)]


def hand(g, side):
    k = side_of(side)
    H = {n: drawn(r, side) for n, r in HANDS[side].items()}
    arm = drawn(FOREARM[side], side)
    # The forearm joint of this rig sits in the palm: the upper arm carries wrist and forearm, a cut takes the whole hand.
    # That joint turns far when he crawls, so wrist and palm bend over their whole length.
    grasp = lambda share: [(n, round(w, 4)) for n, w in (("arm" + k, share[0]), ("foreArm" + k, (1 - share[0]) * (1 - share[1])), ("hand" + k, (1 - share[0]) * share[1])) if w > 1e-3]
    upper = rigid("arm" + k)
    n = [9, 4, 3][g.lod]
    line = np.column_stack([arm, arm[:, 3] * 0.94])
    if g.lod == 0:
        # It starts well inside the sleeve.
        line = np.vstack([line[0] * [1, 1, 1, 0, 0] + (line[0] - line[1]) * [0.9, 0.9, 0.9, 0, 0] + [0, 0, 0, 0.046, 0.046], line])
        # The heel of the hand closes over its end.
        line[-1] += (line[-1] - line[-2]) * [0.28, 0.28, 0.28, 0, 0] - [0, 0, 0, 0.003, 0.003]
        w = [upper] * (5 * n)
        rest = carried(tube(line, n, up=(0, 1, 0), side=side).reshape(-1, 3), w).reshape(5, n, 3)
        g.grid("forearm", rest, upper)
        wrist = rest[-1].mean(0)
        raw(g, wrist, wrist - rest[-2].mean(0), 0.034, upper, 0.001)
    else:
        mid = (H["middle"] + H["ring"]) / 2
        tip = (H["palm"][3, :3] * 1.7 - arm[3, :3] * 0.7 + mid[3, :3]) / 2
        rows = [(*(arm[0, :3] * [1.2, 1.3][g.lod - 1] - arm[1, :3] * [0.2, 0.3][g.lod - 1]), [0.050, 0.036][g.lod - 1], [0.050, 0.036][g.lod - 1]), (*arm[3, :3], 0.047, 0.047), (*H["palm"][2, :3], 0.047, 0.062), (*tip, 0.034, 0.054)]
        share = [upper, upper, grasp((0.35, 0)), grasp((0, 0.8))]
        # No ring at the wrist: with so few sides it folds the hand.
        keep = (0, 2, 3) if g.lod == 1 else (0, 2)
        rows, share = [rows[i] for i in keep], [share[i] for i in keep]
        rings = tube(rows, n, up=H["index"][0, :3] - H["little"][0, :3], side=side)
        w = [s for s in share for _ in range(n)]
        rest = carried(rings.reshape(-1, 3), w).reshape(rings.shape)
        g.grid("hand", rest, lambda p, w=w: w + [w[-1]] * (len(p) - len(w)), caps=(False, True))
        if g.lod == 1:
            t, w = H["thumb"], rigid("foreArm" + k)
            rest = carried(tube([(*((H["palm"][2, :3] + t[0, :3]) / 2), 0.034, 0.034), (*t[4, :3], 0.015, 0.015)], 3).reshape(-1, 3), [w] * 6)
            g.grid("hand", rest.reshape(2, 3, 3), w)
        return
    across = H["index"][0, :3] - H["little"][0, :3]
    p = H["palm"]
    share = [(0.74, 0), (0.50, 0), (0.36, 0), (0.10, 0.04), (0, 0.15)]
    p[0, :3] += (arm[2, :3] - arm[3, :3]) * 0.04
    p[0, 3:] = arm[3, 3] * 1.05, arm[3, 3] * 1.02
    rings = tube(p[:, [0, 1, 2, 4, 3]], 10, up=across, side=side)
    w = [grasp(s) for s in share for _ in range(10)]
    rest = carried(rings.reshape(-1, 3), w).reshape(rings.shape)
    g.grid("hand", rest, lambda q, w=w: w + [w[-1]] * (len(q) - len(w)), caps=(True, True))
    for i, name in enumerate(("index", "middle", "ring", "little", "thumb")):
        q = H[name]
        # Knuckles swell, the last joint rounds off.
        at = [0, 1.0, 1.5, 2.0, 3.1, 4.0] if i in (0, 4) else [0, 1.0, 2.0, 3.1, 4.0]
        fine = PchipInterpolator(np.arange(5), q, axis=0)(at)
        fine[:, 3] *= [1, 1.07, 0.96, 1.05, 1.03, 0.78] if len(at) == 6 else [1, 1.06, 1.05, 1.02, 0.78]
        s = [(x, 0.0) for x in np.interp(at, [0, 1.5, 3], [0.36, 0.12, 0.0])] if name == "thumb" else PchipInterpolator(np.arange(5), np.array(FINGER), axis=0)(at).tolist()
        n = 5
        rings = tube(fine[:, [0, 1, 2, 3, 3]], n, up=across, side=side)
        w = [grasp(x) for x in s for _ in range(n)]
        rest = carried(rings.reshape(-1, 3), w).reshape(rings.shape)
        # The nail sits outside the curl.
        tip = unit(q[4, :3] - q[3, :3])
        away = q[2, :3] - (q[0, :3] + q[4, :3]) / 2
        away = unit(away - tip * (away @ tip))
        c = q[3, :3] * 0.35 + q[4, :3] * 0.65
        top = c + away * q[3, 3] * 0.8
        g.nails.append(carried([top, top + tip * 0.01], [grasp(s[-1])] * 2))
        g.grid("finger", rest, lambda q, w=w: w + [w[-1]] * (len(q) - len(w)), caps=(False, True), local=np.column_stack([np.repeat(np.linspace(0, 1, len(at)), n), np.full(len(at) * n, i / 4)]))


# ---------------------------------------------------------------- legs
LEG = [
    # y, centre z, half width, front, back for his right; short trousers gathered under the knee
    (0.596, 0.092, 0.080, 0.078, -0.194), (0.515, 0.138, 0.101, 0.102, -0.188), (0.470, 0.162, 0.110, 0.102, -0.166), (0.425, 0.180, 0.114, 0.092, -0.154), (0.385, 0.194, 0.109, 0.080, -0.160),
    (0.326, 0.209, 0.102, 0.074, -0.164), (0.282, 0.214, 0.087, 0.052, -0.148), (0.273, 0.216, 0.072, 0.026, -0.134), (0.292, 0.218, 0.060, 0.004, -0.122),
]
SOCK = [(0.325, 0.216, 0.066, 0.008, -0.128), (0.280, 0.222, 0.070, 0.012, -0.138), (0.258, 0.226, 0.068, 0.011, -0.137), (0.236, 0.230, 0.066, 0.010, -0.136), (0.215, 0.233, 0.064, 0.009, -0.134), (0.140, 0.250, 0.056, 0.006, -0.118)]


def leg_shift(y, side):
    """How far his left leg stands off the right one's drawing."""
    return (0.0, 0.0) if side > 0 else (np.interp(y, [0.10, 0.30, 0.50], [-0.036, -0.022, 0.0]), np.interp(y, [0.10, 0.30, 0.55], [-0.014, -0.024, -0.004]))


def leg_weights(k, side):
    def weights(points):
        out = []
        for p in points:
            y = p[1]
            if y > 0.40:
                out.append(between("hip", "leg" + k, step(0.585, 0.42, y) * step(-0.01, 0.09, p[2] * side)))
                continue
            # This rig bends low, at 0.215: the trousers hang from the thigh whole and the sock takes the bend.
            low, bend = float(step(0.205, 0.145, y)), float(step(0.285, 0.165, y))
            shares = ("leg" + k, 1 - bend), ("shin" + k, bend * (1 - low)), ("foot" + k, bend * low)
            out.append([(q, round(w, 4)) for q, w in shares if w > 1e-3])
        return out

    return weights


def leg(g, side):
    k = side_of(side)
    weights = leg_weights(k, side)

    def ring(row, t, power=0.9):
        y, z, w, f, r = row
        dx, dz = leg_shift(y, side)
        s, c = spow(np.sin(t), power), spow(np.cos(t), power)
        q = np.column_stack([dx + (f + r) / 2 + c * (f - r) / 2, np.full(len(t), y), z + dz + s * w])
        if y > 0.33:
            q[:, 2] = np.maximum(q[:, 2], np.interp(y, [0.33, 0.42, 0.5], [0.030, 0.012, -0.004]))
        return q, [[dx + (f + r) / 2, y, (z + dz) * side]] * len(t)

    n = [12, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)
    rows = [LEG, [LEG[i] for i in (0, 4, 7)], [(0.625, 0.082, 0.060, 0.060, -0.170), LEG[4], LEG[7]]][g.lod]
    rings, core = [], []
    for i, row in enumerate(rows):
        q, c = ring(row, t)
        if g.lod == 0 and 1 < i < 7:
            q += unit(q - np.array(c) * [1, 1, side]) * (0.005 * np.sin(t * 4 + i * 1.9 + side) + 0.004 * np.sin(t * 7 + i))[:, None]
            q[:, 1] += 0.008 * np.sin(t * 2 + i * 0.9 + side) * (i > 3)
        rings.append(q * [1, 1, side])
        core += c
    core = np.array(core, float)
    if g.lod == 0:
        # The hem tucks in under itself.
        core[-n:, 1] += 0.05
        core[-2 * n : -n, 1] += 0.03
        core[-n:] = rings[-1] * 2 - core[-n:]
    g.grid("leg", rings, weights, out=core)
    if g.lod:
        # A body on the road is seen from the feet: closed hems, closed soles.
        lid(g, "leg", rings[-1], weights, rings[-1].mean(0) + [0, 0.1, 0])
    n = [8, 4, 3][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    socks = [SOCK, [SOCK[0], SOCK[-1]], [SOCK[0], SOCK[-1]]][g.lod]
    built = [ring(r, t, 1.0) for r in socks]
    g.grid("sock", [q * [1, 1, side] for q, _ in built], weights, out=np.concatenate([c for _, c in built]))
    if g.lod == 0:
        rags(g, side, weights)
        # Under the hem, for a lost shin.
        dx, dz = leg_shift(0.294, side)
        raw(g, (dx - 0.048, 0.292, (0.214 + dz) * side), (0, -1, 0), 0.072, rigid("leg" + k))
    shoe(g, side)


def rags(g, side, weights):
    """Scraps of torn cloth standing off the thigh under each hole."""
    for a, y, long in (((58, 74, 90, 106, 122), 0.440, (0.020, 0.052, 0.030, 0.058, 0.022)), ((8, 26, 44, 60), 0.502, (0.006, -0.026, -0.014, -0.008))):
        a = np.radians(np.array(a, float))
        rows = []
        for t in (0.0, 1.0):
            h = y - np.array(long) * t
            q = np.array([[np.interp(v, [r[0] for r in LEG[::-1][2:]], [r[j] for r in LEG[::-1][2:]]) for j in (1, 2, 3, 4)] for v in h])
            off = 0.004 + (0.020 if long[1] > 0 else 0.010) * t
            dx, dz = leg_shift(y, side)
            rows.append(np.column_stack([dx + (q[:, 2] + q[:, 3]) / 2 + spow(np.cos(a), 0.9) * ((q[:, 2] - q[:, 3]) / 2 + off), h, q[:, 0] + dz + spow(np.sin(a), 0.9) * (q[:, 1] + off)]))
        rows, m = np.array(rows), len(a)
        inner = rows - np.column_stack([np.cos(a), 0 * a, np.sin(a)]) * 0.006
        sheet = np.array([rows[0], rows[1], inner[1], inner[0]]) * [1, 1, side]
        core = np.tile((rows.mean(0) + inner.mean(0)) / 2 * [1, 1, side], (4, 1))
        if long[1] > 0:
            fine = np.linspace(0, m - 1, 2 * m)
            edge = np.stack([np.interp(fine, np.arange(m), (rows[1] * 0.7 + rows[0] * 0.3)[:, j]) for j in range(3)], 1) * [1, 1, side]
            turned = np.interp(fine, np.arange(m), a)
            away = np.column_stack([np.cos(turned), 0 * turned, np.sin(turned) * side])
            fray(g, edge, np.tile([0, -1.0, 0], (2 * m, 1)), away, weights, 0.036, 21 + side, closed=False)
        g.grid("rag", sheet, weights, closed=False, out=core, local=np.column_stack([np.tile(np.linspace(0, 1, m), 4), np.repeat([0, 1, 1, 0], m)]))


def shoe(g, side):
    """A chunky trainer: footprint rows from the sole to the padded collar, the toe turned out."""
    k = side_of(side)
    c = J["foot" + k]
    yaw = 0.25
    ANKLE = 0.042 if side > 0 else 0.032
    x0, z0 = c[0], abs(c[2]) + (0.012 if side > 0 else 0.0)
    n = [12, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod else 0)

    def place(x, h, z):
        return np.column_stack([x0 + x * np.cos(yaw) - z * np.sin(yaw), h, z0 + x * np.sin(yaw) + z * np.cos(yaw)]) * [1, 1, side]

    def ring(y, heel, toe, half, slope=0.0, dip=0.0):
        s, co = spow(np.sin(t), 0.78), spow(np.cos(t), 0.78)
        x = (toe + heel) / 2 + co * (toe - heel) / 2
        along = np.clip((x - heel) / (toe - heel), 0, 1)
        w = half * (0.84 + 0.22 * np.sin(np.pi * np.clip(along * 1.02 - 0.05, 0, 1)) ** 0.8)
        s = s - ANKLE * step(0.085, 0.175, y) / half
        return place(x, np.full(n, float(y)) + slope * step(0.62, 1.0, along) - dip * np.abs(np.sin(t)) ** 2, s * w)

    mid = np.array([x0 + 0.02 * np.cos(yaw), 0.05, (z0 + 0.02 * np.sin(yaw)) * side])
    ankle = lambda p: [between("foot" + k, "shin" + k, 0.6 * step(0.150, 0.205, q[1])) for q in p]
    if g.lod:
        rows = [(0.0, -0.172, 0.215, 0.088), (0.095, -0.162, 0.198, 0.084), (0.190, -0.138, 0.040, 0.064)]
        g.grid("shoe", [ring(*r) for r in rows], ankle, out=np.tile(mid, (n * len(rows), 1)))
        lid(g, "sole", ring(*rows[0]), rigid("foot" + k), mid)
        return
    sole = [(0.0, -0.164, 0.196, 0.078, 0.016), (0.010, -0.177, 0.216, 0.088, 0.014), (0.042, -0.178, 0.222, 0.089, 0.008)]
    g.grid("sole", [ring(*r) for r in sole], rigid("foot" + k), caps=(True, False), out=np.tile(mid - [0, 0.02, 0], (n * 3, 1)))
    upper = [(0.040, -0.171, 0.215, 0.087), (0.076, -0.170, 0.214, 0.085), (0.112, -0.162, 0.184, 0.079), (0.150, -0.146, 0.094, 0.067), (0.170, -0.138, 0.054, 0.063, 0, 0.002), (0.188, -0.134, 0.030, 0.063, 0, 0.006), (0.186, -0.120, 0.016, 0.052, 0, 0.008), (0.155, -0.108, 0.006, 0.044)]
    core = np.tile(mid, (n * 8, 1))
    core[-n:] = np.array([ring(*upper[-1])])[0] * 2 - [mid[0] - 0.06, 0.16, mid[2]]
    g.grid("shoe", [ring(*r) for r in upper], ankle, out=core)
    # The tongue stands up in front of the shin.
    rows = []
    for x, h, half in ((0.090, 0.140, 0.030), (0.058, 0.176, 0.034), (0.036, 0.212, 0.036), (0.022, 0.214, 0.034), (0.012, 0.170, 0.030)):
        z = np.linspace(-1, 1, 5) * half
        rows.append(place(x - 9 * z**2, np.full(5, h) - 5 * z**2, z - ANKLE * step(0.085, 0.175, h)))
    g.grid("shoe", rows, ankle, closed=False, out=np.tile(place(np.array([0.030]), np.array([0.150]), np.array([0.0]))[0], (25, 1)))
    # Laces over the instep.
    for x, half, top, lean in ((0.132, 0.046, 0.137, 0.010), (0.106, 0.047, 0.152, -0.010), (0.080, 0.048, 0.170, 0.010), (0.056, 0.049, 0.189, -0.008)):
        a = np.linspace(-1, 1, 3)
        rows = [place(x + dx - 0.016 * a**2 + lean * a, top + up - 0.026 * a**2 - dx * 0.5, a * half - ANKLE * step(0.085, 0.175, top)) for dx, up in ((-0.008, -0.006), (0.0, 0.007), (0.008, -0.006))]
        g.grid("lace", rows, rigid("foot" + k), closed=False, out=np.tile(mid, (9, 1)), local=np.column_stack([np.tile(a, 3), np.repeat([0, 0.5, 1], 3)]))


def sculpt(lod):
    g = Kid(lod)
    head(g)
    hat(g)
    hair(g)
    shirt(g)
    belt(g)
    pelvis(g)
    raw(g, (-0.090, 1.130, 0.004), (0.1, 1, 0), 0.070, rigid("torso"))
    for side in (1, -1):
        sleeve(g, side)
        hand(g, side)
        leg(g, side)
    g.v, g.f, g.part, g.local, g.role = np.array(g.v), np.array(g.f), np.array(g.part), np.array(g.local), np.array(g.role)
    a, b, c = (g.v[g.f[:, i]] for i in range(3))
    g.f = g.f[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-9]
    return g


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
