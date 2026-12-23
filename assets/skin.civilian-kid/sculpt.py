"""Boy with the purple mop, school bag, cargo shorts and high-top trainers, authored from nothing on the rest
joints of his rig.

Game metres: x forward, y up, z to his right. Every piece is its own sheet with its own weights. The head is drawn
in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the rig carries it. Whatever is
the same on both sides is built for the right one and repeated on the left, which shares its paint.
`sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial import Delaunay, cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from authored import Body, between, curve, rigid, side_of, spline, spow, step, tube, unit

RIG = json.loads((ROOT / ".cache/assets/figures/civilian-kid.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.5
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.138, 0.0480, 0.0305, 0.0365
MOUTH_V, MOUTH_W = 0.067, 0.031
# The target picture against the bench frame of 784 x 1069: scale and corner.
PICTURE = (2.0395, 165.056, 130.112)
# The body stands on its joints; the picture shows it a little further forward.
AHEAD = 0.030


def from_head(q):
    q = np.asarray(q, float)
    return np.stack([NECK[0] + q[..., 0] * C - q[..., 1] * S, NECK[1] + q[..., 0] * S + q[..., 1] * C, q[..., 2]], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([x * C + y * S, -x * S + y * C, p[..., 2]], -1)


class Sheets(Body):
    """Sheets built while `like` is set share the paint of the first one with that name."""

    like, known = None, None

    def add(self, *args, **kwargs):
        start = len(self.f)
        super().add(*args, **kwargs)
        self.known = self.known or {}
        first = self.known.setdefault(self.like, start) if self.like else start
        if first != start:
            self.twin[start:] = range(first, first + len(self.f) - start)
        self.like = None

    def shared(self, key, *args, **kwargs):
        self.like = key
        self.grid(*args, **kwargs)


def camera():
    """The picture's eye and its pixel rays in the head frame, from the bench pose (paint/pose.npz)."""
    d = np.load(HERE / "paint/pose.npz")
    bone = dict(zip(d["names"], d["bones"]))["head"]
    m = np.linalg.inv(d["proj"] @ d["view"] @ bone)
    eye = to_head((np.linalg.inv(bone) @ np.append(d["eye"], 1))[:3])
    rows = []
    for x, y in ((0, 0), (900, 0), (0, 900)):
        px, py = x / PICTURE[0] + PICTURE[1], y / PICTURE[0] + PICTURE[2]
        q = m @ np.array([px / 784 * 2 - 1, 1 - py / 1069 * 2, 0.5, 1])
        q = to_head(q[:3] / q[3]) - eye
        rows.append(q / np.linalg.norm(q))
    ahead = unit(rows[0])
    rows = [q / (q @ ahead) for q in rows]
    return {"eye": eye, "fit": np.column_stack([(rows[1] - rows[0]) / 900, (rows[2] - rows[0]) / 900, rows[0]])}


_camera = camera()


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (0.012, 0.046, 0.124, -0.036), (0.019, 0.074, 0.154, -0.052), (0.031, 0.102, 0.175, -0.062), (0.050, 0.124, 0.190, -0.074), (0.075, 0.137, 0.198, -0.084),
    (0.110, 0.140, 0.198, -0.090), (0.145, 0.137, 0.194, -0.090), (0.185, 0.130, 0.187, -0.090), (0.230, 0.119, 0.174, -0.090), (0.280, 0.102, 0.150, -0.080),
]
FACE_MID = 0.032


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """Height of the closed lips."""
    return MOUTH_V - 0.006 + 0.011 * np.minimum(np.abs(np.asarray(w) / MOUTH_W), 1.4) ** 2


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.90) * w0
    u = FACE_MID + np.where(c > 0, spow(c, 0.80) * (f - FACE_MID), spow(c, 0.9) * (FACE_MID - b))
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e = eye_r(w, v)
    # A round button of a nose.
    lift = 0.030 * np.exp(-((a / 0.0215) ** 3) - (np.abs((v - 0.098) / 0.0190) ** 3)) + 0.007 * bump(0, 0.113, 0.010, 0.014)
    lift -= 0.005 * np.exp(-((e / 1.2) ** 4))
    lift += 0.007 * np.sqrt(np.clip(1 - e**2, 0, 1))
    lift += 0.012 * bump(0.070, 0.074, 0.034, 0.026)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.75)) ** 4))
    lift += 0.0030 * lips * (np.exp(-(((line - 0.006) / 0.006) ** 2)) + 1.3 * np.exp(-(((line + 0.007) / 0.006) ** 2)))
    lift -= 0.005 * bump(MOUTH_W, MOUTH_V + 0.005, 0.007, 0.008)
    lift += 0.004 * bump(0, 0.034, 0.030, 0.012)
    lift += 0.004 * bump(0.045, 0.184, 0.034, 0.010)
    return np.stack([u + lift * ahead, v * np.ones_like(u), w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.90), -1, 1))


def head(g):
    inside = from_head([0.03, 0.12, 0])
    neck = [(0.006, 0.780, 0, 0.050, 0.050), (0.008, 0.815, 0, 0.045, 0.045), (0.012, 0.850, 0, 0.044, 0.046), (0.014, 0.920, 0, 0.047, 0.052)]
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [0.012, 0.046, 0.110, 0.230] if g.lod == 1 else [0.014, 0.07, 0.22]
        rows = [face_at(turns, np.full(len(turns), v)) for v in vs]
        m = len(turns)
        points = np.vstack([np.concatenate(rows), [[0.0, 0.004, 0]]])
        faces = [q for j in range(len(vs) - 1) for i in range(m - 1) for q in ((j * m + i, j * m + i + 1, j * m + m + i + 1), (j * m + i, j * m + m + i + 1, j * m + m + i))]
        g.add("face", from_head(points), faces + [(len(points) - 1, i + 1, i) for i in range(m - 1)], rigid("head"), out=inside, role=-1)
        g.grid("neck", tube([neck[0], neck[-1]], 5 if g.lod == 1 else 4), rigid("head"), role=-1)
        g.both(lambda side: ear(g, side))
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (12, 1.02), (11, 1.30)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for v, ws in ((0.128, (0,)), (0.118, (0, 0.009)), (0.110, (0, 0.011, 0.0200)), (0.099, (0, 0.012, 0.022)), (0.089, (0, 0.012, 0.021)), (0.081, (0, 0.010)), (0.076, (0,))):
        pts += [(turn_of(s * w, v), v) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    for w in (0, 0.011, 0.022, 0.031):
        for d in (0.006, -0.001, -0.008, -0.015) if w < 0.031 else (0.0,):
            pts += [(turn_of(s * w, smile(w) + d), float(smile(w) + d)) for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (0.010, 0.017, 0.028, 0.041, 0.058, 0.080, 0.108, 0.140, 0.182, 0.235):
        for t in np.radians([-150, -112, -86, -66, -52, -38, -25, -12, 0, 12, 25, 38, 52, 66, 86, 112, 150]):
            if abs(t) > 1.8 and v not in (0.010, 0.058, 0.140, 0.235):
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.15, fixed[:, 1] - v)) > 0.0150:
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.15, 1]).simplices
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(pts[tri] * [0.15, 1])) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(pts)
    points = np.vstack([face_at(pts[:, 0], pts[:, 1]), [[0.02, 0.003, 0]]])
    low = np.flatnonzero(pts[:, 1] < 0.0105)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, -0.01]]]), out=inside, role=-1)
    g.grid("neck", tube(neck, 9), rigid("head"), role=-1)
    g.both(lambda side: ear(g, side))


EAR = np.array([0.080, 0.100, 0.145])


def ear(g, side):
    """A shell with a rolled rim, turned a little to the front."""
    out = unit(np.array([0.62, 0.0, 0.78]))
    ahead, up = np.array([out[2], 0, -out[0]]), np.array([0.0, 1.0, 0.0])
    if g.lod:
        if g.lod == 2:
            return
        a = np.arange(5) * 2 * np.pi / 5 + 0.3
        rim = EAR + (np.cos(a) * 0.036)[:, None] * ahead + (np.sin(a) * 0.042)[:, None] * up - out * 0.002
        g.add("ear", from_head(np.vstack([rim, EAR - out * 0.012]) * [1, 1, side]), [(i, (i + 1) % 5, 5) for i in range(5)], rigid("head"), role=-1, out=from_head((EAR - out * 0.05) * [1, 1, side]))
        return
    a = np.arange(11) * 2 * np.pi / 11
    egg = lambda k, dx=0.0: (np.cos(a) * (0.0375 + 0.005 * np.sin(a)) * k + dx)[:, None] * ahead + (np.sin(a) * 0.0450 * k)[:, None] * up + np.sin(a)[:, None] * -0.006 * ahead
    back = -0.5 * step(-0.3, 1.0, np.cos(a))
    rows = [EAR + egg(0.70) - out * 0.018, EAR + egg(1.0) + out * (0.016 + 0.014 * back)[:, None], EAR + egg(0.88) + out * (0.025 + 0.016 * back)[:, None], EAR + egg(0.62, 0.002) + out * (0.006 + 0.004 * back)[:, None]]
    u, v = np.meshgrid(a, np.linspace(0, 0.9, 4))
    g.grid("ear", from_head(np.array(rows) * [1, 1, side]), rigid("head"), caps=(False, True), local=np.column_stack([u.ravel(), v.ravel()]), role=-1, out=from_head(np.repeat(((EAR - out * 0.05) * [1, 1, side])[None], 45, 0)))


# ---------------------------------------------------------------- hair
HAIR_U, HAIR_V = 0.024, 0.188
FRONT, BACK, UP, DOWN, WIDE = 0.176, 0.146, 0.122, 0.196, 0.143


def rim_v(turn):
    """The lower edge: over the brow, round the ear, down to the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 25, 42, 52, 62, 76, 98, 114, 135, 180], [0.214, 0.212, 0.200, 0.172, 0.148, 0.154, 0.146, 0.068, 0.028, 0.018])


def shell_at(turn, k, off=0.0):
    """k runs 0 at the lower edge to 1 on the crown."""
    low = np.arcsin(np.clip((rim_v(turn) - HAIR_V) / np.where(rim_v(turn) > HAIR_V, UP, DOWN), -0.98, 0.98))
    a = low + (np.pi / 2 - low) * np.asarray(k, float)
    c, s = np.cos(turn), np.sin(turn)
    r = np.cos(np.clip(a, -0.8, 1.6)) ** 0.84
    return np.stack([HAIR_U + spow(c, 0.95) * (np.where(c > 0, FRONT, BACK) * r + off), HAIR_V + np.sin(a) * (np.where(np.sin(a) > 0, UP, DOWN) + off), spow(s, 0.95) * (WIDE * r + off)], -1)


def on_hair(turn, v, off=0.0):
    """A place over the mass by bearing (degrees) and height."""
    a = np.radians(np.asarray(turn, float))
    v = np.asarray(v, float)
    low = np.arcsin(np.clip((v - HAIR_V) / np.where(v > HAIR_V, UP, DOWN), -0.98, 0.98))
    r = np.cos(low) ** 0.84
    c, s = np.cos(a), np.sin(a)
    out = unit(np.stack([c * r, np.sin(low) * 0.8, s * r], -1))
    return np.stack([HAIR_U + c * np.where(c > 0, FRONT, BACK) * r, v + 0 * r, s * WIDE * r], -1) + out * np.asarray(off)[..., None]


def seen(x, y, off):
    """Where a spot of the picture lies on the hair: the mass grown by `off`, or beside it."""
    e, way = _camera["eye"], unit(_camera["fit"] @ np.array([x, y, 1.0]))
    mid = np.array([HAIR_U, HAIR_V, 0.0])
    size = np.array([FRONT, UP if y < 330 else DOWN, WIDE]) + off
    p, q = (e - mid) / size, way / size
    b_, a_, c_ = p @ q, q @ q, p @ p - 1
    root = b_ * b_ - a_ * c_
    return e + way * ((-b_ - np.sqrt(root)) / a_ if root > 0 else -b_ / a_)


PURPLE, BROWN, DIPPED = 0, 1, 2


def lock(g, points, width, tint, n=5, steps=6, flat=0.62, side=1):
    """A fat clump: round over its back, thickest in the middle, running out into a curled point.
    Clumps of one build and colour share their paint."""
    p = np.asarray(points, float)
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** 0.5)])
    t = np.array([0, 0.20, 0.45, 0.70, 0.89, 1]) if steps == 6 else np.array([0, 0.28, 0.60, 0.86, 1])
    p = CubicSpline(far / far[-1], p)(t)
    size = width * np.interp(t, [0, 0.20, 0.45, 0.70, 0.88, 1], [0.58, 0.96, 1.0, 0.72, 0.34, 0.02])
    out = unit(p - [HAIR_U, HAIR_V - 0.03, 0])
    ups = from_head(out) - from_head(np.zeros(3))
    rings = tube(np.column_stack([from_head(p), size, size * flat]), n, up=ups)
    local = np.column_stack([np.tile(np.arange(n) / n, steps) + 2 * tint, np.repeat(t, n)])
    g.shared(("lock", n, steps, tint), "lock", rings * [1, 1, side], rigid("head"), local=local)


# Clumps as the picture shows them, from the root to the tip: pixels of its head (three to one), half width, colour.
SEEN = [
    ([(1185, 350), (1300, 400), (1352, 530), (1290, 650), (1160, 728)], 0.040, DIPPED, 0.018),
    ([(1190, 370), (1130, 460), (1040, 575), (885, 650)], 0.037, DIPPED, 0.008),
    ([(1290, 370), (1420, 440), (1490, 560), (1450, 700), (1385, 775)], 0.042, DIPPED, 0.012),
    ([(1330, 600), (1350, 740), (1385, 840), (1442, 800)], 0.032, BROWN, 0.004),
    ([(1200, 385), (1110, 340), (1020, 270), (1005, 146)], 0.045, PURPLE, 0.026),
    ([(1195, 390), (1160, 510), (1040, 570), (940, 530), (888, 458)], 0.045, PURPLE, 0.024),
    ([(1020, 330), (900, 410), (790, 420), (728, 365), (748, 288)], 0.044, PURPLE, 0.014),
    ([(880, 260), (740, 310), (590, 370), (508, 330), (474, 238)], 0.044, PURPLE, 0.010),
    ([(920, 260), (770, 230), (655, 215), (606, 160), (626, 84)], 0.038, PURPLE, 0.006),
    ([(1020, 230), (940, 195), (870, 150), (820, 120)], 0.030, PURPLE, 0.002),
    ([(1215, 300), (1195, 180), (1150, 105), (1088, 64)], 0.036, PURPLE, 0.008),
    ([(1220, 350), (1310, 350), (1385, 330), (1340, 222)], 0.034, PURPLE, 0.006),
    ([(780, 390), (640, 510), (490, 605), (384, 520)], 0.045, PURPLE, 0.008),
    ([(600, 380), (430, 510), (270, 605), (142, 508)], 0.048, PURPLE, 0.004),
    ([(890, 440), (790, 570), (690, 690), (524, 680)], 0.044, DIPPED, 0.004),
    ([(930, 580), (850, 740), (740, 835), (612, 760)], 0.031, BROWN, -0.004),
    ([(490, 590), (470, 690), (530, 780), (640, 800)], 0.036, BROWN, 0.006),
    ([(440, 630), (340, 770), (240, 850), (134, 796)], 0.044, BROWN, 0.002),
    ([(330, 600), (210, 700), (130, 730), (56, 676)], 0.036, BROWN, 0.0),
    ([(430, 760), (300, 860), (200, 910), (100, 850)], 0.044, BROWN, 0.0),
    ([(640, 830), (665, 930), (700, 1010), (735, 1050)], 0.028, BROWN, -0.004),
    ([(620, 800), (650, 880), (690, 930), (672, 968)], 0.028, BROWN, -0.006),
    ([(280, 960), (190, 1080), (240, 1190), (170, 1215)], 0.034, BROWN, -0.004),
]


def behind():
    """What the picture hides, by bearing, height and stand-off: rows from the crown round the back to the nape."""
    out, dice = [], np.random.default_rng(7)
    for first, last, count, heights, offs, sweep, width, tint in (
        (-112, -196, 5, (0.096, 0.056, 0.022, 0.018), (-0.010, 0.010, 0.016, 0.046), 9, 0.034, BROWN),
        (-88, -222, 6, (0.176, 0.128, 0.082, 0.086), (-0.010, 0.018, 0.028, 0.074), 15, 0.041, BROWN),
        (-72, -236, 6, (0.258, 0.210, 0.158, 0.168), (-0.010, 0.020, 0.036, 0.086), 17, 0.045, DIPPED),
        (-54, -262, 5, (0.309, 0.292, 0.236, 0.256), (-0.012, 0.012, 0.036, 0.092), 20, 0.052, PURPLE),
    ):
        for turn in np.linspace(first, last, count):
            turn, up = turn + dice.uniform(-6, 6), dice.uniform(-0.012, 0.012)
            out.append(([on_hair(turn - sweep * k, v + up, o) for k, v, o in zip((0, 0.45, 1.0, 1.75), heights, offs)], width * dice.uniform(0.92, 1.10), tint))
    # In front of his left ear and over that temple.
    out.append(([on_hair(-44, 0.204, -0.006), on_hair(-50, 0.168, 0.012), on_hair(-52, 0.132, 0.010), on_hair(-47, 0.100, 0.002)], 0.034, BROWN))
    out.append(([on_hair(-58, 0.206, -0.008), on_hair(-72, 0.172, 0.018), on_hair(-86, 0.140, 0.022), on_hair(-98, 0.128, 0.048)], 0.034, BROWN))
    return out


def hair(g):
    inside = from_head([HAIR_U, HAIR_V, 0])
    look = lambda x, y, off: seen(230 + x / 3, 90 + y / 3, off)
    place = lambda row: [look(*q, o + row[3]) for q, o in zip(row[0], (-0.006, 0.018, 0.028, 0.042, 0.068))]
    if g.lod:
        n = 11 if g.lod == 1 else 8
        t = np.arange(n) * 2 * np.pi / n + 0.2
        zig = (-1.0) ** np.arange(n)
        ks = ((0, 0.012, 0.006), (0.34, 0.036, 0.010), (0.76, 0.026, 0.010)) if g.lod == 1 else ((0, 0.012, 0.004), (0.55, 0.032, 0.008))
        rows = [shell_at(t, np.full(n, k), off + amp * zig * (-1) ** i) for i, (k, off, amp) in enumerate(ks)]
        rows[0][:, 1] -= 0.006 * zig * (np.cos(t) < 0.75)
        if g.lod == 2:
            rows[1] = shell_at(t, np.full(n, 0.62), 0.030 + 0.016 * zig)
            rows[0][:, [0, 2]] *= 1.06
        g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside)
        if g.lod == 2:
            # The crown stands up from its ring.
            g.v[-1] = from_head(np.array([HAIR_U, HAIR_V + UP + 0.020, 0]))
        for i in (4, 6, 7, 8, 13, 17) if g.lod == 1 else (4, 7, 13):
            spike(g, np.array(place(SEEN[i])), SEEN[i][1])
        for i in (6,) if g.lod == 1 else (11,):
            spike(g, np.array(behind()[i][0]), behind()[i][1])
        return
    n = 14
    t = np.arange(n) * 2 * np.pi / n
    ks = (0, 0.42, 0.80)
    rows = [shell_at(t, np.zeros(n), -0.034) + [0, 0.010, 0]] + [shell_at(t, np.full(n, k)) for k in ks]
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=inside, local=np.column_stack([np.tile(t, len(rows)), np.repeat([-0.1, *ks], n)]))
    for row in SEEN:
        lock(g, place(row), row[1], row[2], 5 if row[1] > 0.0345 else 4)
    for path, width, tint in behind():
        lock(g, path, width, tint, 5 if tint == DIPPED else 4, 5)


def spike(g, p, width):
    """What a clump leaves at a distance: a three-sided horn."""
    p = p[[0, len(p) // 2, -1]]
    out = unit(p - [HAIR_U, HAIR_V, 0])
    side = unit(np.cross(p[2] - p[0], out[1]))
    if g.lod == 2:
        points = np.array([p[1] - side * width, p[1] + side * width, p[1] + out[1] * width * 0.7, p[2]])
        faces = [(0, 2, 3), (2, 1, 3)]
    else:
        a, b = width * 0.8, width * 1.1
        points = np.array([p[0] - side * a, p[0] + side * a, p[1] - side * b, p[1] + out[1] * b * 0.7, p[1] + side * b, p[2]])
        faces = [(0, 3, 2), (0, 1, 3), (1, 4, 3), (2, 3, 5), (3, 4, 5)]
    g.add("hair", from_head(points), faces, rigid("head"), out=from_head(p.mean(0) - out[1] * 0.03))


# ---------------------------------------------------------------- trunk
TRUNK = [
    # y, half width, front, back
    (0.508, 0.128, 0.118, -0.094), (0.514, 0.134, 0.124, -0.100), (0.540, 0.133, 0.123, -0.099), (0.550, 0.128, 0.118, -0.094), (0.585, 0.133, 0.123, -0.096), (0.635, 0.124, 0.116, -0.090),
    (0.690, 0.117, 0.108, -0.084), (0.735, 0.118, 0.098, -0.078), (0.770, 0.112, 0.086, -0.070), (0.797, 0.090, 0.070, -0.058), (0.812, 0.062, 0.056, -0.046),
]


def trunk_at(turn, y, off=0.0, power=0.90):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    mid, half = (f + b) / 2, (f - b) / 2
    y = np.asarray(y, float) - 0.014 * step(0.74, 0.81, y) * step(-0.25, 1.0, c)
    y = y - 0.006 * step(0.60, 0.52, y) * c
    return np.stack([mid + spow(c, power) * (half + off), y * np.ones_like(turn), spow(s, power) * (w + off)], -1)


def on_shirt(z, y, off=0.0):
    """A place on the front of the shirt by its distance from the middle."""
    y, z = np.broadcast_arrays(np.asarray(y, float), np.asarray(z, float))
    w = curve(TRUNK, y)[0] + off
    return trunk_at(np.arcsin(np.clip(spow(z / w, 1 / 0.90), -1, 1)), y, off)


def trunk_weights(points):
    return [between("hip", "torso", step(0.525, 0.650, p[1])) for p in points]


def shirt_fold(t, y):
    """Cloth sagging over the hem, in metres."""
    low = step(0.68, 0.58, y) * step(0.548, 0.566, y)
    return 0.005 * np.sin(t * 3 + y * 60 + 0.8) * low + 0.003 * np.sin(t * 5 - y * 80) * low


def shirt(g):
    n = [18, 8, 7][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    ys = [[0.508, 0.514, 0.540, 0.550, 0.590, 0.680, 0.735, 0.770, 0.797, 0.812], [0.510, 0.62, 0.745, 0.806], [0.51, 0.72, 0.80]][g.lod]
    rows = []
    for y in ys:
        r = trunk_at(t, np.full(n, float(y)))
        if g.lod == 0:
            r[:, 0] += shirt_fold(t, y) * np.cos(t)
            r[:, 2] += shirt_fold(t, y) * np.sin(t)
        rows.append(r)
    u, v = np.meshgrid(t, ys)
    local = np.column_stack([u.ravel(), v.ravel()])
    if g.lod == 0:
        # The hem turns in, so no open edge shows when he bends.
        rows.insert(0, trunk_at(t, np.full(n, 0.512), -0.016) + [0, 0.012, 0])
        local = np.vstack([np.column_stack([t, np.full(n, 0.500)]), local])
    out = np.tile([[0.012, 0.66, 0]], (len(rows) * n, 1))
    if g.lod == 0:
        out[:n] = rows[0] * [1.6, 0, 1.6] + [0, 0.6, 0]
    g.grid("shirt", rows, trunk_weights, caps=(False, g.lod > 0), out=np.vstack([out, out[-1:]]) if g.lod else out, local=local)
    if g.lod:
        return
    m = 10
    a = np.arange(m) * 2 * np.pi / m
    band = [(0.058, 0.053, 0.800, 0), (0.063, 0.058, 0.806, 0), (0.060, 0.055, 0.822, 0), (0.051, 0.047, 0.821, 0), (0.048, 0.045, 0.800, 0)]
    rows = [np.column_stack([np.cos(a) * d + 0.007, y - 0.016 * np.cos(a), np.sin(a) * w]) for w, d, y, _ in band]
    u, v = np.meshgrid(a, np.linspace(0, 1, 5))
    out = np.concatenate([np.tile([[0.007, 0.80, 0]], (3 * m, 1)), rows[3] * [1.5, 1, 1.5], rows[4] * [1.8, 1, 1.8]])
    g.grid("collar", rows, rigid("torso"), out=out, local=np.column_stack([u.ravel(), v.ravel()]))
    # What is left when the head comes off.
    a = np.arange(8) * 2 * np.pi / 8
    g.grid("plug", [np.column_stack([np.cos(a) * d + 0.007, y - 0.012 * np.cos(a), np.sin(a) * w]) for w, d, y in ((0.056, 0.052, 0.794), (0.034, 0.032, 0.808))], rigid("torso"), caps=(False, True), out=[0, 0.7, 0])


# ---------------------------------------------------------------- school bag
BAG = [
    # y, half width, towards his back, outer face
    (0.506, 0.112, -0.090, -0.214), (0.519, 0.160, -0.076, -0.284), (0.566, 0.185, -0.070, -0.322), (0.632, 0.192, -0.068, -0.332), (0.645, 0.185, -0.068, -0.324), (0.708, 0.180, -0.068, -0.316), (0.757, 0.158, -0.068, -0.284), (0.795, 0.116, -0.072, -0.226), (0.808, 0.056, -0.085, -0.160),
]


def bag(g):
    n = [9, 4, 4][g.lod]
    # From the middle of the outer face round his right to the middle of his back.
    t = np.linspace(0, np.pi, n)
    rows = BAG if g.lod == 0 else [BAG[i] for i in ((0, 3, 6, 8) if g.lod == 1 else (0, 3, 7))]

    def one(side):
        rings = [np.column_stack([(a + b) / 2 - spow(np.cos(t), 0.70) * (a - b) / 2, np.full(n, y), spow(np.sin(t), 0.70) * w * side]) for y, w, a, b in rows]
        u, v = np.meshgrid(t, [r[0] for r in rows])
        points = np.vstack([np.concatenate(rings), [rings[0][0] * [0, 1, 0] + [-0.15, 0, 0]], [rings[-1][0] * [0, 1, 0] + [-0.11, 0.003, 0]]])
        faces = [q for j in range(len(rows) - 1) for i in range(n - 1) for q in ((j * n + i, j * n + i + 1, j * n + n + i + 1), (j * n + i, j * n + n + i + 1, j * n + n + i))]
        k = len(rows) * n
        faces += [(k, i + 1, i) for i in range(n - 1)] + [(k + 1, k - n + i, k - n + i + 1) for i in range(n - 1)]
        g.add("bag", points, faces, rigid("torso"), np.vstack([np.column_stack([u.ravel(), v.ravel()]), [[0.0, 0.505]], [[0.0, 0.812]]]), out=[-0.14, 0.655, 0])

    g.both(one)
    if g.lod == 0:
        path = [(-0.118, 0.800, -0.046, 0.021, 0.008), (-0.118, 0.827, -0.036, 0.023, 0.009), (-0.118, 0.837, 0.0, 0.023, 0.009), (-0.118, 0.827, 0.036, 0.023, 0.009), (-0.118, 0.800, 0.046, 0.021, 0.008)]
        u, v = np.meshgrid(np.arange(5) / 5, np.linspace(0, 1, 5))
        g.grid("handle", tube(path, 5, up=(0, 1, 0.001), power=0.8), rigid("torso"), local=np.column_stack([u.ravel(), v.ravel()]))


# Middle of the right strap from behind the shoulder down the chest and back under the arm; the way it faces.
STRAP = [
    (-0.066, 0.752, 0.070, -0.8, 0.6, 0.1), (-0.044, 0.794, 0.073, -0.4, 0.9, 0.2), (0.006, 0.808, 0.076, 0.15, 1.0, 0.25), (0.058, 0.786, 0.077, 0.65, 0.75, 0.25), (0.092, 0.742, 0.078, 0.90, 0.35, 0.28),
    (0.103, 0.690, 0.082, 0.92, 0.1, 0.38), (0.105, 0.640, 0.092, 0.88, 0.0, 0.48), (0.080, 0.594, 0.116, 0.62, 0.0, 0.78), (0.010, 0.566, 0.136, 0.0, 0.0, 1.0), (-0.080, 0.552, 0.128, -0.2, 0.0, 1.0),
]


def straps(g):
    if g.lod == 2:
        return

    def one(side):
        rows = STRAP if g.lod == 0 else [STRAP[i] for i in (1, 3, 5, 7)]
        p = np.array([r[:3] for r in rows])
        up = unit(np.array([r[3:] for r in rows]))
        wide = np.interp(np.arange(len(p)), [0, 5, 6.4, 7, 9], [0.0275, 0.0265, 0.0250, 0.0185, 0.0170]) if g.lod == 0 else np.full(len(p), 0.027)
        along = unit(np.gradient(p, axis=0))
        across = unit(np.cross(along, up))
        thick = 0.011 if g.lod == 0 else 0.017
        edge = ((-1, -0.7), (-0.93, 0.85), (0, 1.12), (0.93, 0.85), (1, -0.7)) if g.lod == 0 else ((-1, 1), (1, 1))
        cols = [p + across * (wide * a)[:, None] + up * thick * b for a, b in edge]
        ring = np.stack(cols, 1) * [1, 1, side]
        u, v = np.meshgrid([a for a, _ in edge], np.linspace(0, 1, len(p)))
        g.grid("strap", ring, trunk_weights, closed=False, out=np.repeat((p - up * 0.05) * [1, 1, side], len(edge), 0), local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod:
            return
        # The stitched patch where the webbing is sewn on.
        mid, up, along = np.array([0.1065, 0.660, 0.0875]), unit(np.array([0.90, 0.04, 0.42])), unit(np.array([0.02, -1.0, 0.18]))
        across = unit(np.cross(along, up))
        corner = lambda k, o: np.array([mid + across * a * 0.0300 * k + along * b * 0.0330 * k + up * o for a, b in ((-1, -0.7), (-0.7, -1), (0.7, -1), (1, -0.7), (1, 0.7), (0.7, 1), (-0.7, 1), (-1, 0.7))])
        flat = np.array([(-1, -0.7), (-0.7, -1), (0.7, -1), (1, -0.7), (1, 0.7), (0.7, 1), (-0.7, 1), (-1, 0.7)])
        g.grid("patch", np.array([corner(1.02, 0.004), corner(1.0, 0.016), corner(0.86, 0.019)]) * [1, 1, side], trunk_weights, caps=(False, True), out=(mid - up * 0.03) * [1, 1, side], local=np.vstack([flat * 1.1, flat, flat * 0.86]))

    g.both(one)


# ---------------------------------------------------------------- arms
SHOULDER, ELBOW = J["armR"], J["foreArmR"]
UPPER = unit(ELBOW - SHOULDER)


def sleeve(g):
    n = [10, 5, 4][g.lod]

    def one(side):
        k = side_of(side)
        # x, y, z, half across, half deep: from inside the shirt over the shoulder to the turned-up edge
        path = [(0.010, 0.752, 0.062, 0.044, 0.056), (0.010, 0.756, 0.094, 0.053, 0.066), (0.010, 0.748, 0.124, 0.058, 0.070), (0.010, 0.728, 0.148, 0.061, 0.070),
                (0.010, 0.703, 0.164, 0.0630, 0.070), (0.010, 0.697, 0.167, 0.0665, 0.0735), (0.010, 0.678, 0.176, 0.0680, 0.0750), (0.010, 0.673, 0.178, 0.0620, 0.0690), (0.008, 0.696, 0.170, 0.042, 0.047)]
        if g.lod:
            path = [path[i] for i in ((0, 3, 6) if g.lod == 1 else (0, 6))]
        rings = tube(path, n)
        if g.lod == 0:
            rings[4:] = np.array([tube([np.array(q), np.array(q) + [*(UPPER * 0.01), 0, 0]], n)[0] for q in path[4:]])
            a = np.arange(n) * 2 * np.pi / n
            for i in (2, 3):
                rings[i] += (0.0025 * np.sin(a * 3 + i * 1.8))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        u, v = np.meshgrid(np.arange(n) / n, np.linspace(0, 1, len(path)))
        core = np.concatenate([np.repeat([q[:3]], n, 0) for q in path])
        if g.lod == 0:
            core[-2 * n : -n] = np.array(path[-1][:3]) - UPPER * 0.05
            core[-n:] = rings[-1] + unit(rings[-1] - np.array(path[-1][:3])) * 0.03

        def hold(points):
            # The cloth over the shoulder follows softly; nothing pinches when the arm goes forward.
            t = np.repeat(np.array([0, 0.10, 0.42, 0.80, 1, 1, 1, 1, 1]) if g.lod == 0 else [0, 0.8, 1] if g.lod == 1 else [0, 1], n)
            t = np.append(t, [1.0] * (len(points) - len(t)))
            return [between("torso", "arm" + k, x) for x in t]

        g.grid("sleeve", rings * [1, 1, side], hold, caps=(False, g.lod > 0), local=np.column_stack([u.ravel(), v.ravel()]), out=core * [1, 1, side] if g.lod == 0 else None)

    g.both(one)


HAND_D, HAND_T = unit(np.array([0.16, -0.97, 0.16])), np.array([0.70, 0.0, -0.71])
HAND_T = unit(HAND_T - HAND_D * (HAND_D @ HAND_T))
HAND_B = np.cross(HAND_T, HAND_D) * -1
WRIST = np.array([0.018, 0.556, 0.223])
HAND = 0.80


def hand_at(t, a=0.0, o=0.0):
    return WRIST + (HAND_D * t + HAND_T * a + HAND_B * o) * HAND


def arms(g):
    def one(side):
        k = side_of(side)
        mirror = np.array([1, 1, side])

        def weights(points):
            return [between("arm" + k, "foreArm" + k, step(0.694, 0.636, p[1])) if p[1] > 0.60 else between("foreArm" + k, "hand" + k, step(0.574, 0.538, p[1])) for p in points]

        r = HAND
        if g.lod:
            if g.lod == 1:
                path = [(0.008, 0.695, 0.172, 0.042, 0.044), (*WRIST, 0.031, 0.032), (*hand_at(0.070), 0.050 * r, 0.027 * r), (*hand_at(0.165, -0.004, -0.018), 0.030 * r, 0.016 * r)]
            else:
                path = [(0.008, 0.695, 0.172, 0.043, 0.045), (*hand_at(-0.02), 0.034, 0.034), (*hand_at(0.160), 0.034 * r, 0.020 * r)]
            g.grid("arm", tube(path, 5 if g.lod == 1 else 4, up=HAND_B) * mirror, weights, caps=(False, True), role=-1)
            q = 0.020
            g.grid("arm", tube([(*hand_at(0.030, 0.028), q, q), (*hand_at(0.100, 0.076, -0.010), q * 0.7, q * 0.6)], 3, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1)
            return
        path = [(0.007, 0.716, 0.162, 0.043, 0.047), (0.006, 0.680, 0.182, 0.0460, 0.050), (0.009, 0.646, 0.196, 0.0450, 0.048), (0.015, 0.600, 0.211, 0.0370, 0.038), (*WRIST, 0.0310, 0.032),
                (*hand_at(0.026, 0.001), 0.0500 * r, 0.0390 * r), (*hand_at(0.056, 0.001), 0.0560 * r, 0.0330 * r), (*hand_at(0.092, 0.000, -0.006), 0.0500 * r, 0.0120 * r)]
        ups = np.array([[0.3, 0.0, 0.95]] * 3 + [[0.5, 0, 0.87]] + [HAND_B] * 4)
        g.grid("arm", tube(path, 9, up=ups) * mirror, weights, caps=(False, True), role=-1)
        for i, (a, long, fan) in enumerate(((0.0410, 0.94, 0.10), (0.0140, 1.04, 0.03), (-0.0130, 0.98, -0.06), (-0.0385, 0.82, -0.15))):
            way = unit(HAND_D + HAND_T * fan)
            at, ang, p = hand_at(0.042, a * 0.95, 0.004), 0.02, []
            q = (0.0188 - 0.0014 * (i == 3)) * r
            for length, turn, w in ((0.0, 0.0, 0.72), (0.036, 0.22, 1.06), (0.036, 0.40, 1.04), (0.028, 0.34, 0.98), (0.0130, 0.10, 0.62)):
                ang += turn * (1 + 0.12 * i)
                at = at + (way * np.cos(ang) - HAND_B * np.sin(ang)) * length * long * r
                p.append((*at, q * w, q * w))
            g.shared("finger", "finger", tube(p, 5, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1)
        p = [(*hand_at(-0.006, 0.010, -0.002), 0.0250 * r, 0.0280 * r), (*hand_at(0.032, 0.041, -0.008), 0.0270 * r, 0.0265 * r), (*hand_at(0.062, 0.064, -0.015), 0.0225 * r, 0.0220 * r), (*hand_at(0.088, 0.076, -0.022), 0.0220 * r, 0.0205 * r), (*hand_at(0.106, 0.081, -0.029), 0.0130 * r, 0.0115 * r)]
        g.grid("thumb", tube(p, 6, up=HAND_B) * mirror, rigid("hand" + k), caps=(False, True), role=-1)
        # What is left when the hand, the forearm or the whole arm comes off: raw flesh inside the limb.
        for at, way, size, hold in ((J["handR"] + HAND_D * 0.004, HAND_D, 0.026, "foreArm" + k), (ELBOW + UPPER * 0.001, UPPER, 0.034, "arm" + k), (np.array([0.010, 0.745, 0.134]), np.array([0.0, -0.15, 1.0]), 0.052, "torso")):
            wound(g, at * mirror, unit(way) * mirror, size, rigid(hold))

    g.both(one)


def wound(g, at, way, r, hold):
    """A short stub of raw flesh. What is cut off shrinks into the joint, so the stub reaches past it."""
    a = np.arange(6) * 2 * np.pi / 6
    one = unit(np.cross(way, [1.0, 0.1, 0.0]))
    disc = at + (np.cos(a) * r)[:, None] * one + (np.sin(a) * r)[:, None] * np.cross(way, one)
    faces = [(i, (i + 1) % 6, 12) for i in range(6)] + [q for i in range(6) for q in ((i, (i + 1) % 6, 6 + (i + 1) % 6), (i, 6 + (i + 1) % 6, 6 + i))]
    ring = np.column_stack([np.cos(a), np.sin(a)])
    core = np.vstack([np.repeat([at - way * 0.012], 12, 0), [at - way]])
    g.like = "wound"
    g.add("wound", np.vstack([disc + way * 0.008, disc - way * 0.022, at + way * (0.008 + r * 0.14)]), faces, hold, np.vstack([ring, ring * 1.5, [[0, 0]]]), out=core)


# ---------------------------------------------------------------- legs
SHORTS = [
    # y, x, z, half across, half deep
    (0.522, 0.012, 0.060, 0.062, 0.090), (0.470, 0.014, 0.0655, 0.0660, 0.098), (0.420, 0.014, 0.0690, 0.0675, 0.097), (0.392, 0.012, 0.0710, 0.0680, 0.095), (0.372, 0.012, 0.0720, 0.0665, 0.092),
    (0.368, 0.012, 0.0725, 0.0710, 0.097), (0.346, 0.012, 0.0735, 0.0720, 0.098), (0.342, 0.012, 0.0735, 0.0660, 0.091), (0.372, 0.010, 0.075, 0.048, 0.056),
]
TIGHTS = [(0.375, 0.011, 0.077, 0.0520, 0.060), (0.313, 0.013, 0.0845, 0.0510, 0.058), (0.270, 0.006, 0.088, 0.0490, 0.056), (0.220, -0.002, 0.093, 0.0460, 0.053), (0.175, -0.004, 0.097, 0.0420, 0.048), (0.125, -0.002, 0.101, 0.0390, 0.044)]


def leg_weights(p, k):
    if p[1] > 0.40:
        return between("hip", "leg" + k, step(0.515, 0.430, p[1]))
    if p[1] > 0.20:
        return between("leg" + k, "shin" + k, step(0.350, 0.276, p[1]))
    return between("shin" + k, "foot" + k, 0.6 * step(0.185, 0.125, p[1]))


def ring_of(t, row):
    y, x, z, w, d = row
    q = np.column_stack([x + spow(np.cos(t), 0.90) * d, np.full(len(t), y), z + spow(np.sin(t), 0.90) * w])
    q[:, 2] = np.maximum(q[:, 2], 0.003)
    return q


def on_shorts(turn, y, off):
    row = [np.interp(y, [r[0] for r in SHORTS[4::-1]], [r[i] for r in SHORTS[4::-1]]) for i in range(1, 5)]
    x, z, w, d = row
    return np.array([x + spow(np.cos(turn), 0.90) * (d + off), y, z + spow(np.sin(turn), 0.90) * (w + off)])


def legs(g):
    n = [12, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def one(side):
        k = side_of(side)
        mirror = np.array([1, 1, side])
        hold = lambda points: [leg_weights(p, k) for p in points]
        # Far away the cloth above the knee stays with the thigh as well.
        cloth = lambda points: [leg_weights(p, k) if p[1] > 0.40 else [("leg" + k, 1.0)] for p in points]
        rows = SHORTS if g.lod == 0 else [SHORTS[i] for i in (0, 3, 6)] if g.lod == 1 else [SHORTS[0], SHORTS[6]]
        rings = np.array([ring_of(t, r) for r in rows])
        if g.lod == 0:
            for i, amp in ((1, 0.003), (2, 0.004), (3, 0.004)):
                rings[i][:, [0, 2]] += (amp * np.sin(t * 3 + i * 2.2))[:, None] * np.column_stack([np.cos(t), np.sin(t)])
                rings[i][:, 2] = np.maximum(rings[i][:, 2], 0.003)
        axis = np.repeat([[r[1], r[0], r[2]] for r in rows], n, 0)
        if g.lod == 0:
            axis[-2 * n : -n] += [0, 0.05, 0]
            axis[-n:] = rings[-1] + (rings[-1] - np.array([rows[-1][1], rows[-1][0], rows[-1][2]])) * 0.5
        u, v = np.meshgrid(t, [r[0] for r in rows])
        if g.lod == 0:
            v[-1] = 0.0
        g.grid("shorts", rings * mirror, cloth, out=axis * mirror, local=np.column_stack([u.ravel(), v.ravel()]))
        m = [9, 5, 4][g.lod]
        a = np.arange(m) * 2 * np.pi / m
        rows = TIGHTS if g.lod == 0 else [TIGHTS[i] for i in (0, 2, 5)] if g.lod == 1 else [TIGHTS[0], TIGHTS[4]]
        u, v = np.meshgrid(a, [r[0] for r in rows])
        g.grid("tights", np.array([ring_of(a, r) for r in rows]) * mirror, hold, out=np.repeat([[r[1], r[0], r[2]] for r in rows], m, 0) * mirror, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod:
            return
        # A bellows pocket on the outside of the thigh, its flap over it.
        for part, low, high, wide, off in (("pocket", 0.386, 0.478, 0.62, 0.015), ("flap", 0.466, 0.499, 0.68, 0.021)):
            q = np.array([-1.0, -0.90, 0, 0.90, 1.0])
            ys = np.array([low, low + 0.006, (low + high) / 2, high - 0.005, high])
            mid = np.radians(66)
            grid = [[on_shorts(mid + x * wide * (0.90 if j in (0, 4) else 1.0), y, off if 0 < j < 4 and abs(x) < 0.99 else -0.003) for x in q] for j, y in enumerate(ys)]
            u, v = np.meshgrid(q, np.linspace(0, 1, 5))
            g.grid(part, np.array(grid) * mirror, cloth, closed=False, out=np.array([0.012, 0.44, 0.070]) * mirror, local=np.column_stack([u.ravel(), v.ravel()]))
        wound(g, np.array([0.012, J["shinR"][1], 0.0845]) * mirror, np.array([0.0, -1.0, 0.0]), 0.046, rigid("leg" + k))
        wound(g, np.array([0.012, J["legR"][1] - 0.02, 0.068]) * mirror, np.array([0.0, -1.0, 0.0]), 0.055, rigid("hip"))

    g.both(one)
    # Seat and fly between them.
    n = [10, 7, 6][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    seat = [(0.535, 0.114, 0.100, -0.078), (0.490, 0.118, 0.102, -0.080), (0.455, 0.086, 0.092, -0.070), (0.432, 0.050, 0.050, -0.030)]
    seat = seat if g.lod == 0 else [seat[0], seat[2]]
    rows = [np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(n, y), spow(np.sin(t), 0.9) * w]) for y, w, f, b in seat]

    def hold(points):
        out = []
        for p in points:
            low, right = 0.70 * float(step(0.515, 0.430, p[1])), float(step(-0.07, 0.07, p[2]))
            out.append([(m, round(w, 4)) for m, w in (("hip", 1 - low), ("legR", low * right), ("legL", low * (1 - right))) if w > 1e-3])
        return out

    u, v = np.meshgrid(t, [s[0] for s in seat])
    g.grid("seat", rows, hold, caps=(False, True), out=np.array([0.012, 0.50, 0]), local=np.column_stack([u.ravel(), v.ravel()]))


# ---------------------------------------------------------------- high-top trainers
YAW = 0.24
HEEL, TOE = -0.074, 0.196


def shoe_point(a, h, w, side=1):
    """Along the shoe, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] + 0.002 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def shoe_ring(t, y, heel, toe, half, slope=0.0, side=1, square=0.78):
    s, co = spow(np.sin(t), square), spow(np.cos(t), square)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.84 + 0.22 * step(0.25, 0.80, along))
    return shoe_point(a, y + slope * along, w, side)


UPPERS = [
    # height, heel, toe, half width, rise to the toe
    (0.044, HEEL + 0.005, TOE - 0.006, 0.0590, 0), (0.070, HEEL + 0.001, TOE - 0.001, 0.0620, 0), (0.094, HEEL + 0.004, TOE - 0.018, 0.0570, 0), (0.112, HEEL + 0.009, 0.128, 0.0490, 0), (0.134, HEEL + 0.013, 0.082, 0.0460, 0.004),
    (0.152, HEEL + 0.010, 0.062, 0.0490, 0.006), (0.170, HEEL + 0.010, 0.056, 0.0480, 0.008), (0.174, HEEL + 0.018, 0.046, 0.0400, 0.008), (0.150, HEEL + 0.026, 0.040, 0.0360, 0),
]


def shoes(g):
    n = [12, 7, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n

    def one(side):
        k = side_of(side)
        ring = lambda *r: shoe_ring(t, *r, side=side)
        core = shoe_point(np.array(0.04), 0.03, np.array(0.0), side)
        hold = rigid("foot" + k)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.066), ring(0.080, HEEL + 0.004, TOE - 0.006, 0.063), ring(0.168, HEEL + 0.008, 0.055, 0.048)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], ring(0.150, HEEL, 0.110, 0.052)], hold, caps=(g.lod == 1, True), out=core)
            return
        m = 14
        a = np.arange(m) * 2 * np.pi / m
        round_ = lambda *r: shoe_ring(a, *r, side=side, square=0.84)
        local = np.column_stack([np.tile(a, 4), np.repeat([0.0, 0.25, 0.9, 1.0], m)])
        g.grid("sole", [round_(0.0, HEEL + 0.006, TOE - 0.008, 0.0610), round_(0.010, HEEL - 0.005, TOE + 0.006, 0.0690), round_(0.043, HEEL - 0.005, TOE + 0.006, 0.0690), round_(0.048, HEEL + 0.006, TOE - 0.006, 0.0590)], hold, caps=(True, False), out=core, local=np.vstack([local, [[0, 0]]]))
        rows = [ring(*r) for r in UPPERS]
        u, v = np.meshgrid(t, np.linspace(0, 1, len(rows)))
        out = np.tile(shoe_point(np.array(0.0), 0.07, np.array(0.0), side), (len(rows) * n, 1))
        out[-n:] = rows[-1] + (rows[-1] - rows[-1].mean(0))
        g.grid("upper", rows, hold, out=out, local=np.column_stack([u.ravel(), v.ravel()]))
        at = lambda a, h, w: shoe_point(np.array(float(a)), float(h), np.array(float(w)), side)
        # The padded tongue stands out of the shaft.
        path = [(*at(0.064, 0.132, 0), 0.030, 0.0110), (*at(0.054, 0.156, 0), 0.0330, 0.0170), (*at(0.051, 0.175, 0), 0.0345, 0.0200), (*at(0.047, 0.187, 0), 0.0240, 0.0130)]
        u, v = np.meshgrid(np.arange(6) / 6, np.linspace(0, 1, 4))
        g.grid("tongue", tube(path, 6, up=at(1, 0.3, 0) - at(0, 0, 0), power=0.8), hold, caps=(False, True), local=np.column_stack([u.ravel(), v.ravel()]))
        for x, h, w, lean in ((0.140, 0.1110, 0.038, 0.012), (0.122, 0.1230, 0.040, -0.012), (0.103, 0.1370, 0.041, 0.012), (0.084, 0.1530, 0.043, -0.012)):
            path = [(*at(x - 0.040 * abs(q) ** 2 + q * lean, h - 0.009 * abs(q) ** 2, q * w * 0.92), 0.0080, 0.0070) for q in (-1, -0.45, 0.45, 1)]
            g.shared("lace", "lace", tube(path, 4, start=np.pi / 4, up=(0.5, 1, 0)), hold)

    g.both(one)


def sculpt(lod):
    g = Sheets(lod)
    for build in (head, hair, shirt, bag, straps, sleeve, arms, legs, shoes):
        build(g)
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
    halves = g.part == "bag"
    keys = np.rint(g.v * 2e4).astype(int)
    _, same = np.unique(keys[halves], axis=0, return_inverse=True)
    same = same.ravel()
    total = np.zeros((same.max() + 1, 3))
    np.add.at(total, same, n[halves])
    n[halves] = total[same]
    n = unit(n)
    old = n.copy()
    for one, two, reach, most in (("shorts", "seat", 0.05, 0.5), ("seat", "shorts", 0.05, 0.5), ("finger", "arm", 0.036, 0.85), ("thumb", "arm", 0.036, 0.85), ("sleeve", "shirt", 0.045, 0.8), ("shirt", "sleeve", 0.030, 0.35)):
        if one not in g.part or two not in g.part:
            continue
        a, b = np.flatnonzero(g.part == one), np.flatnonzero(g.part == two)
        far, i = cKDTree(g.v[b]).query(g.v[a], k=3)
        share = most * step(reach, 0.012, far[:, :1])
        # Never from cloth that faces the other way.
        share = share * step(-0.2, 0.3, (old[a] * old[b][i].mean(1)).sum(1))[:, None]
        n[a] = unit(old[a] * (1 - share) + old[b][i].mean(1) * share)
    # Clumps keep their own round light, softened by the shape of the whole head.
    lock = g.part == "lock"
    away = unit(to_head(g.v[lock]) - [HAIR_U, HAIR_V - 0.05, 0])
    n[lock] = unit(0.62 * n[lock] + 0.55 * (from_head(away) - from_head(np.zeros(3))))
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
