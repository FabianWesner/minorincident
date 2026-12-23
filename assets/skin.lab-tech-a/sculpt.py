"""Lab technician A, authored from nothing on the rest joints of his rig: a ball of dark curls with goggles pushed up,
an open lab jacket with rolled sleeves over a blue shirt, lanyard and badge, cargo trousers and heavy laced boots.

The head is drawn in its own frame (forward, up, side from the neck joint) and tipped up by TILT, as the
rig carries it. Limbs and boots are built for the right side and repeated on the left, which shares their
paint. `sculpt(lod)` returns the Body.
"""

import json
from pathlib import Path
import sys

import numpy as np
from scipy.spatial import Delaunay, cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/blender/figures"))
from authored import Body, between, curve, rigid, side_of, spline, spow, step, tube, unit  # noqa: E402

RIG = json.loads((ROOT / ".cache/assets/figures/lab-tech-a.lod0.json").read_text())["bones"]
NAMES = [b["name"] for b in RIG]
J = {b["name"]: np.array(b["point"], float) for b in RIG}
TILT = 0.45
# faceBands.json and infectedLandmarks.json carry the same places.
HEAD = 1.0
NECK = J["head"]
C, S = np.cos(TILT), np.sin(TILT)
# Eyes, nose and mouth in the head frame: height, half spacing, half sizes. The living-face shader draws its lids here.
EYE_V, EYE_W, EYE_RW, EYE_RV = 0.098, 0.0520, 0.0300, 0.0298
NOSE_V = 0.054
MOUTH_V, MOUTH_W = 0.010, 0.042


def from_head(q):
    q = np.asarray(q, float) * HEAD
    return np.stack([NECK[0] + q[..., 0] * C - q[..., 1] * S, NECK[1] + q[..., 0] * S + q[..., 1] * C, q[..., 2]], -1)


def to_head(p):
    x, y = p[..., 0] - NECK[0], p[..., 1] - NECK[1]
    return np.stack([x * C + y * S, -x * S + y * C, p[..., 2]], -1) / HEAD


# ---------------------------------------------------------------- head
FACE = [
    # height, half width, front, back
    (-0.072, 0.030, 0.104, -0.040), (-0.064, 0.054, 0.132, -0.070), (-0.050, 0.074, 0.148, -0.090), (-0.026, 0.094, 0.157, -0.105), (0.006, 0.108, 0.161, -0.115),
    (0.040, 0.118, 0.162, -0.125), (0.080, 0.123, 0.160, -0.130), (0.125, 0.124, 0.160, -0.135), (0.165, 0.119, 0.156, -0.130), (0.210, 0.106, 0.142, -0.115),
]


def eye_r(w, v):
    return np.hypot((np.abs(w) - EYE_W) / EYE_RW, (v - EYE_V) / EYE_RV)


def smile(w):
    """Height of the closed lips; a crooked smile, up on his right."""
    q = np.asarray(w) / MOUTH_W
    return MOUTH_V - 0.004 + 0.008 * q**2 + 0.0022 * q


def face_at(turn, v):
    """turn 0 is straight ahead, positive to his right."""
    w0, f, b = curve(FACE, v)
    s, c = np.sin(turn), np.cos(turn)
    w = spow(s, 0.90) * w0
    u = np.where(c > 0, spow(c, 0.80) * f, spow(c, 0.9) * -b)
    a = np.abs(w)
    ahead = step(0.0, 0.45, c)
    bump = lambda cw, cv, rw, rv: np.exp(-(((a - cw) / rw) ** 2) - ((v - cv) / rv) ** 2)
    e = eye_r(w, v)
    # A long nose with a round ball at its end.
    lift = 0.0450 * np.exp(-((a / 0.0275) ** 2.8) - (np.abs(v - NOSE_V) / 0.0240) ** 3.6) + 0.009 * bump(0, NOSE_V + 0.034, 0.013, 0.020) + 0.008 * bump(0.0240, NOSE_V - 0.005, 0.0085, 0.010)
    lift -= 0.008 * np.exp(-((e / 1.25) ** 4))
    lift += 0.009 * np.sqrt(np.clip(1 - (e / 1.0) ** 2, 0, 1))
    lift += 0.009 * bump(0.046, EYE_V + 0.046, 0.034, 0.012)
    lift += 0.007 * bump(0.076, NOSE_V - 0.012, 0.028, 0.024)
    line = v - smile(w)
    lips = np.exp(-((a / (MOUTH_W * 0.72)) ** 4))
    lift += 0.0036 * lips * (np.exp(-(((line - 0.006) / 0.005) ** 2)) + 1.3 * np.exp(-(((line + 0.007) / 0.006) ** 2)))
    lift -= 0.005 * bump(MOUTH_W, MOUTH_V + 0.004, 0.007, 0.008)
    lift += 0.009 * bump(0, -0.044, 0.032, 0.015)
    # The jaw climbs from the chin to the ear.
    jaw = 0.040 * step(0.62, -0.25, c) * step(0.04, -0.070, v)
    return np.stack([u + lift * ahead, v + jaw, w], -1)


def turn_of(w, v):
    w0 = curve(FACE, v)[0]
    return np.arcsin(np.clip(spow(np.clip(w / w0, -1, 1), 1 / 0.90), -1, 1))


def throat(points):
    """The neck stands in the collar: its foot belongs to the chest."""
    return [between("torso", "head", step(1.000, 1.070, p[1])) for p in points]


def head(g):
    inside = from_head([0.02, 0.03, 0])
    neck = [(0.004, 0.925, 0, 0.074, 0.072), (0.008, 0.965, 0, 0.062, 0.062), (0.014, 1.010, 0, 0.060, 0.060), (0.020, 1.050, 0, 0.060, 0.060), (0.016, 1.120, 0, 0.062, 0.056)]
    if g.lod:
        turns = np.radians([-112, -66, -26, 0, 26, 66, 112] if g.lod == 1 else [-100, -45, 45, 100])
        vs = [-0.072, -0.040, NOSE_V, 0.190] if g.lod == 1 else [-0.070, -0.010, 0.190]
        g.grid("face", from_head([face_at(turns, np.full(len(turns), v)) for v in vs]), rigid("head"), closed=False, out=inside, role=-1)
        g.grid("neck", tube([neck[1], neck[4]], 5 if g.lod == 1 else 3), throat, role=-1)
        g.both(lambda side: ear(g, side))
        return
    pts = []
    ring = lambda n: np.linspace(0, 2 * np.pi, n, endpoint=False)
    for side in (-1, 1):
        for n, k in ((1, 0.0), (6, 0.6), (12, 1.02), (10, 1.34)):
            pts += [(turn_of(side * (EYE_W + np.cos(a) * EYE_RW * k), EYE_V + np.sin(a) * EYE_RV * k), EYE_V + np.sin(a) * EYE_RV * k) for a in ring(n)]
    for d, ws in ((0.042, (0, 0.011)), (0.028, (0, 0.014)), (0.016, (0, 0.013, 0.025)), (0.003, (0, 0.014, 0.027, 0.036)), (-0.010, (0, 0.013, 0.026)), (-0.021, (0, 0.014))):
        pts += [(turn_of(s * w, NOSE_V + d), NOSE_V + d) for w in ws for s in ((1,) if w == 0 else (-1, 1))]
    for w in (0, 0.013, 0.028, 0.042):
        for d in (0.012, 0.005, 0.0, -0.007, -0.015) if w < 0.04 else (0.0,):
            pts += [(turn_of(s * w, smile(s * w) + d), float(smile(s * w) + d)) for s in ((1,) if w == 0 else (-1, 1))]
    fixed = np.array(pts, float)
    for v in (-0.072, -0.064, -0.054, -0.038, -0.016, 0.010, 0.040, 0.072, 0.106, 0.142, 0.180):
        for t in np.radians([-118, -96, -80, -66, -53, -41, -28, -14, 0, 14, 28, 41, 53, 66, 80, 96, 118]):
            if abs(t) > 1.8 and v not in (-0.072, -0.016, 0.072, 0.180):
                continue
            if np.min(np.hypot((fixed[:, 0] - t) * 0.14, fixed[:, 1] - v)) > 0.0175:
                pts.append((t, v))
    pts = np.array(pts, float)
    tri = Delaunay(pts * [0.14, 1]).simplices
    flat = lambda m: (m[:, 1, 0] - m[:, 0, 0]) * (m[:, 2, 1] - m[:, 0, 1]) - (m[:, 1, 1] - m[:, 0, 1]) * (m[:, 2, 0] - m[:, 0, 0])
    tri = tri[np.abs(flat(pts[tri] * [0.14, 1])) > 1e-6]
    turn = flat(pts[tri]) < 0
    tri[turn] = tri[turn][:, ::-1]
    n = len(pts)
    points = np.vstack([face_at(pts[:, 0], pts[:, 1]), [[0.02, -0.076, 0]]])
    low = np.flatnonzero(pts[:, 1] < -0.071)
    low = low[np.argsort(pts[low, 0])]
    under = [(n, low[i + 1], low[i]) for i in range(len(low) - 1)]
    g.add("face", from_head(points), np.vstack([tri, under]), rigid("head"), np.vstack([pts, [[0, -0.1]]]), out=inside, role=-1)
    g.grid("neck", tube(neck, 9), throat, role=-1)
    g.both(lambda side: ear(g, side))


EAR = (0.004, 0.046)


def ear(g, side):
    n = [10, 4, 3][g.lod]
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    # An egg, wide above, leaning back; the outer rim folds over the cup.
    wide, tall = 0.034 * (1 + 0.20 * np.sin(a)), 0.052
    at = lambda k, z: np.column_stack([EAR[0] + np.cos(a) * wide * k - 0.008 * np.sin(a) * k, EAR[1] + np.sin(a) * tall * k, side * (z + 0.014 * -np.cos(a) * k)])
    if g.lod:
        g.grid("ear", from_head([at(1.0, 0.142)]), rigid("head"), caps=(False, True), out=from_head([EAR[0] + 0.02, EAR[1], side * 0.05]), role=-1)
        return
    g.grid("ear", from_head([at(0.72, 0.108), at(1.02, 0.138), at(0.90, 0.153), at(0.55, 0.140)]), rigid("head"), caps=(False, True), out=from_head([EAR[0], EAR[1], side * 0.10]), role=-1)


# ---------------------------------------------------------------- hair
HAIR_U, HAIR_V = -0.030, 0.160
UP, DOWN = 0.176, 0.290


def rim_v(turn):
    """The hairline: under the goggles, down the sideburn, round the ear and to the nape."""
    a = np.degrees(np.abs((turn + np.pi) % (2 * np.pi) - np.pi))
    return np.interp(a, [0, 34, 46, 54, 62, 76, 90, 100, 115, 150, 180], [0.176, 0.168, 0.120, 0.075, 0.100, 0.112, 0.096, 0.020, -0.036, -0.052, -0.056])


def radius(turn, v):
    """How far the head of hair reaches at a height, by bearing."""
    c = np.cos(turn)
    r = np.sqrt(np.clip(1 - ((v - HAIR_V) / np.where(np.asarray(v) > HAIR_V, UP, DOWN)) ** 2, 0.0, 1))
    return spow(r, 0.90), np.where(c > 0, 0.182, 0.164), 0.176


def on_hair(turn, v, off=0.0):
    """A place over the scalp by bearing (degrees), height and distance."""
    a = np.radians(np.asarray(turn, float))
    v, off = np.broadcast_to(np.asarray(v, float), a.shape), np.broadcast_to(np.asarray(off, float), a.shape)
    r, u, w = radius(a, v)
    c, s = np.cos(a), np.sin(a)
    out = unit(np.stack([c / u * r, (v - HAIR_V) / np.where(v > HAIR_V, UP, 0.6) / UP, s / w * r], -1))
    return np.stack([HAIR_U + spow(c, 0.94) * u * r, v, spow(s, 0.94) * w * r], -1) + out * off[..., None]


def shell(g, n, rows):
    """The dark mass under the curls, from the hairline up to the crown."""
    t = np.arange(n) * 2 * np.pi / n
    out = []
    for k in rows:
        low = rim_v(t)
        v = low + (HAIR_V + UP - 0.004 - low) * np.sin(np.clip(k, 0, 1) * np.pi / 2) ** 1.1
        out.append(on_hair(np.degrees(t), v, np.full(n, 0.0 if k > 0 else -0.040)))
    g.grid("hair", from_head(out), rigid("head"), caps=(False, True), out=from_head([HAIR_U, 0.10, 0]), local=np.column_stack([np.tile(t, len(rows)), np.repeat(np.array(rows, float), n)]))


LOCKS = 47


def curl_places():
    """Where each curl sits: evenly over the head of hair, a row along the rim first."""
    rng = np.random.default_rng(11)
    out = []
    for b in (55, 110, 133, 157, 180, -157, -133, -110, -55):
        out.append((b, float(rim_v(np.radians(b))) + (0.034 if abs(b) > 60 else 0.050), 0.88 if abs(b) > 60 else 0.64))
    # Three small ones fall out below the goggles.
    out += [(2, 0.172, 0.48), (19, 0.176, 0.42), (-16, 0.176, 0.44), (40, 0.158, 0.57), (-40, 0.158, 0.57)]
    taken = [on_hair(np.array([b]), np.array([v]))[0] for b, v, _ in out]
    k, free = np.arange(1500) + 0.5, []
    for h, b in zip(1 - 2 * k / 1500, np.degrees(np.pi * (1 + 5**0.5) * k) % 360):
        b = (b + 180) % 360 - 180
        v = HAIR_V + h * (UP if h > 0 else DOWN)
        if v < rim_v(np.radians(b)) + 0.036 or (abs(b) < 52 and 0.13 < v < 0.248):
            continue
        free.append((b, v))
    free = np.array(free)
    at = on_hair(free[:, 0], free[:, 1])
    away = cKDTree(np.array(taken)).query(at)[0]
    # Always into the widest gap left, so no part of the head stays bare.
    while len(out) < LOCKS:
        i = int(np.argmax(away))
        out.append((*free[i], 1.0 + rng.uniform(-0.24, 0.30)))
        away = np.minimum(away, np.linalg.norm(at - at[i], axis=1))
    return out


def curls(g):
    """Fat locks that each roll round in a hook, thick in the middle and tucked in at both ends, no two alike."""
    rng = np.random.default_rng(4)
    steps, cols = 5, 4
    t, s = np.linspace(0, 1, steps), np.linspace(-1, 1, cols)
    for i, (b, v, big) in enumerate(curl_places()):
        big *= 1.24
        c = on_hair(np.array([b]), np.array([v]))[0]
        o = unit(on_hair(np.array([b]), np.array([v]), 0.01)[0] - c)
        a = unit(np.cross([0.0, 1.0, 0.0], o))
        u = np.cross(o, a)
        hand = 1.0 if rng.random() < 0.5 else -1.0
        # The hook hangs open downwards or to the side, swept back from the brow.
        turn = rng.uniform(-0.9, 0.9) + (np.pi / 2 if hand > 0 else np.pi / 2)
        sweep = rng.uniform(2.5, 3.5)
        way = turn + hand * (t - 0.5) * sweep
        r = 0.0300 * big * np.interp(t, [0, 1], [1.12, 0.80])
        x, y = np.cos(way) * r, np.sin(way) * r
        x, y = x - x.mean(), y - y.mean()
        rise = np.array([-0.008, 0.011, 0.018, 0.013, -0.006]) * big
        p = c + x[:, None] * a + y[:, None] * u + rise[:, None] * o
        # Bent back onto the round of the head.
        p -= o * ((x**2 + y**2) / (2 * 0.17))[:, None]
        along = unit(np.gradient(p, axis=0))
        side = unit(np.cross(along, o))
        w = np.array([0.0220, 0.0345, 0.0380, 0.0320, 0.0110]) * big
        rings = p[:, None] + side[:, None] * (s[:, None] * w[:, None, None]) + o * ((1 - s**2)[:, None] * 0.58 - 0.46 * np.abs(s[:, None]) ** 3) * w[:, None, None]
        normal = unit(side[:, None] * s[:, None] * 0.80 + o * 0.85 + along[:, None] * ((t - 0.45) * 0.5)[:, None, None])
        # Seen from the side the crown would lie in grazing light all over.
        normal[..., 1] = np.where(normal[..., 1] > 0, normal[..., 1] * 0.60, normal[..., 1])
        local = np.column_stack([np.tile(s, steps) + 10.0 * (i + 1), np.repeat(t, cols)])
        g.grid("lock", from_head(rings), rigid("head"), closed=False, out=from_head(c - o * 0.06), local=local, normal=unit(from_head(unit(normal).reshape(-1, 3)) - from_head(np.zeros(3))))


# ---------------------------------------------------------------- goggles
GOG = np.array([0.172, 0.222, 0.0])
GOG_UP = 0.10


def gog(a, up, w):
    """Forward from the brow, up and across in the goggles' own frame, which leans back a little."""
    a, up, w = np.broadcast_arrays(np.asarray(a, float), np.asarray(up, float), np.asarray(w, float))
    return GOG + np.stack([a * np.cos(GOG_UP) - up * np.sin(GOG_UP), a * np.sin(GOG_UP) + up * np.cos(GOG_UP), w], -1)


LENS_W = 0.0665


def goggles(g):
    n = [14, 6, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod == 2 else 0)
    hold = rigid("head")

    def barrel(side):
        # The outer side sweeps back round the brow.
        oval = lambda a, rw, ru: gog(a - 0.55 * np.clip(np.sin(t) * rw, 0, 1) * (1.0 if a < 0.05 else 0.35), spow(np.cos(t), 0.86) * ru, (LENS_W + spow(np.sin(t), 0.86) * rw) * side)
        if g.lod:
            rows = [oval(-0.030, 0.062, 0.046), oval(0.076, 0.062, 0.046)]
            g.grid("goggle", from_head(rows), hold, caps=(False, True), out=from_head(gog(0.01, 0, LENS_W * side)), local=np.vstack([np.column_stack([np.tile(np.arange(n) / n, 2), np.repeat([0.0, 0.75], n)]), [[0, 1.0]]]))
            return
        rows = [(-0.040, 0.060, 0.043), (0.008, 0.0650, 0.0490), (0.019, 0.0600, 0.0445), (0.030, 0.0665, 0.0510), (0.066, 0.0665, 0.0510), (0.075, 0.0600, 0.0450), (0.074, 0.0475, 0.0340), (0.066, 0.0445, 0.0315)]
        r = np.array([oval(*q) for q in rows])
        out = np.repeat([gog(q[0] - (0.02 if i > 5 else 0), 0, LENS_W * side) for i, q in enumerate(rows)], n, 0)
        # The inner lip looks in over the glass.
        out[-n:] = r[-1] * 2 - out[-n:]
        g.grid("goggle", from_head(r), hold, out=from_head(out), local=np.column_stack([np.tile(np.arange(n) / n, len(rows)), np.repeat(np.arange(len(rows)) / 7.0, n)]))
        # Glass, a shallow dome.
        rows = [oval(0.0680, 0.0465, 0.0330), oval(0.0755, 0.0260, 0.0185)]
        flat = np.vstack([np.column_stack([np.sin(t) * k, np.cos(t) * k]) for k in (1.0, 0.55)] + [np.zeros((1, 2))])
        g.grid("lens", from_head(rows), hold, caps=(False, True), out=from_head(gog(0.0, 0, LENS_W * side)), local=flat)

    g.both(barrel)
    if g.lod:
        return
    # The bridge between them and the strap that runs back into the curls.
    q = np.arange(6) * np.pi / 3
    g.grid("goggle", from_head([gog(0.046 + np.cos(q) * 0.018, 0.004 + np.sin(q) * 0.017 + 0.004, z) for z in (-0.016, 0.016)]), hold, out=from_head(gog(0.044, 0.006, 0.0)), local=np.column_stack([np.tile(q / 7, 2), np.full(2 * len(q), 0.62)]))

    def strap(side):
        b = np.array([50, 64, 80, 98, 114.0]) * side
        v = np.array([0.206, 0.186, 0.166, 0.150, 0.140])
        off = np.array([0.030, 0.037, 0.037, 0.030, 0.004])
        lo, hi = on_hair(b, v - 0.0135, off), on_hair(b, v + 0.0135, off)
        lo0, hi0 = on_hair(b, v - 0.0135, off - 0.024), on_hair(b, v + 0.0135, off - 0.024)
        rows = [lo0, lo, hi, hi0]
        g.grid("strap", from_head(rows), hold, closed=False, out=from_head(np.tile((lo0 + hi0) / 2, (4, 1))), local=np.column_stack([np.repeat([-0.4, 0, 1.0, 1.4], 5), np.tile(np.linspace(0, 1, 5), 4)]))
        # The buckle that joins it to the frame.
        a, o = gog(-0.050, -0.006, 0.138 * side), unit(np.array([0.42, 0.0, 0.90 * side]))
        along = unit(np.cross([0, 1.0, 0], o)) * side
        block(g, "goggle", a, along, np.array([0, 1.0, 0]), o, 0.030, 0.0230, 0.015, hold, turn=from_head, place=0.55)

    g.both(strap)


CORNER = np.array([(-1, -0.72), (-0.72, -1), (0.72, -1), (1, -0.72), (1, 0.72), (0.72, 1), (-0.72, 1), (-1, 0.72)])


def block(g, part, c, a, u, o, wide, high, deep, hold, turn=lambda p: p, inset=0.90, bend=0.0, corners=CORNER, place=None, base=-0.006):
    """A rounded slab on a surface: its middle, its axes across, up and out."""
    rows = [[c + a * x * wide * k + u * y * high * k + o * (h - bend * x * x) for x, y in corners] for k, h in ((1.0, base), (inset, deep))]
    n = pillow(rows, c, o, 0.55)
    m = len(corners)
    local = np.vstack([np.tile(corners, (2, 1)) * np.repeat([1.0, inset], m)[:, None], [[0, 0]]])
    if place is not None:
        local = np.column_stack([local[:, 0] * 0 + 0.2, np.full(len(local), place)])
    rows = np.array(rows)
    if turn is from_head:
        n = unit(from_head(n) - from_head(np.zeros(3)))
    g.grid(part, turn(rows), hold, normal=n, caps=(False, True), out=turn(c - o * 0.05), local=local)


def far_hair(g):
    if g.lod == 1:
        turns = np.array([0, 40, 62, 90, 116, 148, 180, -148, -116, -90, -62, -40.0])
        hem = [0.180, 0.150, 0.095, 0.105, -0.020, -0.046, -0.052, -0.046, -0.020, 0.105, 0.095, 0.150]
        zig = 0.024 * (-1.0) ** np.arange(12)
        rows = [on_hair(turns, hem, np.where(np.abs(turns) < 60, -0.020, 0.012)), on_hair(turns, np.maximum(np.array(hem) + 0.055, 0.150), 0.026 + zig), on_hair(turns + 12, np.full(12, 0.268), 0.024 - zig), on_hair(turns, np.full(12, 0.322), 0.020)]
    else:
        turns = np.array([0, 58, 92, 132, 180, -132, -92, -58.0])
        hem = [0.190, 0.090, 0.090, -0.040, -0.046, -0.040, 0.090, 0.090]
        zig = 0.016 * (-1.0) ** np.arange(8)
        rows = [on_hair(turns, hem, np.where(np.abs(turns) < 50, -0.016, 0.012)), on_hair(turns, np.full(8, 0.215), 0.026 + zig), on_hair(turns, np.full(8, 0.316), 0.020 - zig)]
    n = len(turns)
    t = np.radians(turns)
    g.grid("hair", from_head(rows), rigid("head"), caps=(False, True), out=from_head([HAIR_U, 0.10, 0]), local=np.column_stack([np.tile(t, len(rows)), np.repeat(np.linspace(0.1, 0.9, len(rows)), n)]))
    if g.lod == 2:
        return
    under = np.vstack([from_head(rows[0]), from_head([[0.02, 0.080, 0]])])
    behind = [i for i in range(n) if 85 <= min(turns[i] % 360, turns[(i + 1) % n] % 360) and max(turns[i] % 360, turns[(i + 1) % n] % 360) <= 275]
    g.add("under", under, [(i, (i + 1) % n, n) for i in behind], rigid("head"), out=from_head([0, 0.30, 0]), normal=np.tile(unit(np.array([0.8, -0.6, 0])), (n + 1, 1)))


def hair(g):
    if g.lod:
        far_hair(g)
        return
    shell(g, 18, (-0.02, 0.10, 0.38, 0.66, 0.90))
    # The dark inner side of the hair, towards the neck.
    b = np.array([106, 128, 154, 180, 206, 232, 254.0])
    inner = from_head([on_hair(b, np.full(7, 0.100), -0.040), on_hair(b, rim_v(np.radians(b)), -0.0385), on_hair(b, rim_v(np.radians(b)) - 0.006, -0.004)])
    near = from_head(np.stack([on_hair(b, np.full(7, 0.060), -0.090)] * 3))
    g.grid("under", inner, rigid("head"), closed=False, out=2 * inner.reshape(-1, 3) - near.reshape(-1, 3), normal=unit(near - inner).reshape(-1, 3))
    curls(g)


# ---------------------------------------------------------------- jacket and shirt
TRUNK = [
    # y, half width, front, back
    (0.442, 0.236, 0.158, -0.168), (0.466, 0.246, 0.168, -0.176), (0.520, 0.246, 0.172, -0.172), (0.570, 0.226, 0.170, -0.158), (0.612, 0.192, 0.162, -0.134), (0.640, 0.174, 0.158, -0.122), (0.690, 0.172, 0.156, -0.118),
    (0.750, 0.180, 0.150, -0.118), (0.810, 0.188, 0.140, -0.118), (0.870, 0.194, 0.126, -0.116), (0.920, 0.192, 0.112, -0.112), (0.958, 0.176, 0.100, -0.106), (0.990, 0.140, 0.086, -0.098), (1.012, 0.102, 0.076, -0.088),
]
HEM = 0.442
POWER = 0.86
# Half width of the opening by height; the badge hangs in it.
OPEN = [(0.44, 0.060), (0.54, 0.052), (0.64, 0.046), (0.70, 0.046), (0.78, 0.054), (0.86, 0.067), (0.94, 0.082), (1.02, 0.084)]


def trunk_at(turn, y, off=0.0):
    w, f, b = curve(TRUNK, y)
    s, c = np.sin(turn), np.cos(turn)
    return np.stack([(f + b) / 2 + spow(c, POWER) * ((f - b) / 2 + off), y * np.ones_like(turn), spow(s, POWER) * (w + off)], -1)


def turn_at(z, y):
    """Bearing of a place on the front by its distance from the middle."""
    w = curve(TRUNK, y)[0]
    return np.arcsin(np.clip(spow(np.clip(np.asarray(z) / w, -1, 1), 1 / POWER), -1, 1))


def on_front(z, y, off=0.0):
    return trunk_at(turn_at(z, y), np.asarray(y, float), off)


def gap_at(y):
    return curve(OPEN, y)[0]


def jacket_fold(t, y):
    """Soft pulls at the waist, a wave in the skirt; the paint shades the same folds."""
    return 0.0050 * np.sin(t * 6 + y * 34) * step(0.76, 0.68, y) * step(0.56, 0.62, y) + 0.0070 * np.sin(t * 5 + 0.7) * step(0.56, 0.46, y)


def trunk_weights(points):
    """The skirt lies on the thighs and goes with them, so no stride or lean pushes a leg through it."""
    out = []
    for p in points:
        t = float(step(0.622, 0.780, p[1]))
        ahead = float(step(-0.10, 0.09, p[0]))
        leg = float(step(0.632, 0.505, p[1])) * (0.80 + 0.12 * ahead) * (1 - 0.12 * (1 - ahead) * float(step(0.14, 0.0, abs(p[2]))))
        rest = [(n, round(w * (1 - leg), 4)) for n, w in between("hip", "torso", t)]
        reach = 0.13 - 0.09 * ahead
        out.append(rest if leg < 0.01 else rest + [(n, round(w * leg, 4)) for n, w in between("legL", "legR", step(-reach, reach, p[2]))])
    return out


def jacket(g):
    if g.lod:
        n = [0, 9, 6][g.lod]
        t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod == 2 else 0)
        ys = [[], [HEM, 0.540, 0.650, 0.860, 0.960, 1.012], [HEM, 0.640, 0.900, 1.000]][g.lod]
        g.grid("jacket", [trunk_at(t, np.full(n, y), 0.004) for y in ys], trunk_weights, caps=(True, True), out=np.repeat([[0.0, y, 0] for y in ys], n, 0).tolist() + [[0, 0.60, 0], [0, 0.9, 0]], local=np.array([(a, y) for y in ys for a in t]))
        return
    ys = np.array([HEM + 0.003, HEM, HEM + 0.014, 0.505, 0.566, 0.612, 0.650, 0.710, 0.785, 0.860, 0.918, 0.960, 0.990, 1.010])
    m = 21
    rows, local, core = [], [], []
    for i, y in enumerate(ys):
        edge = float(turn_at(gap_at(y), y))
        s = np.linspace(0, 1, m - 4)
        # Closer columns in front, where the thighs lift it.
        s = s + 0.055 * np.sin(4 * np.pi * s) / 2
        t = np.concatenate([[edge + 0.02, edge], edge + 0.012 + s * (2 * np.pi - 2 * edge - 0.024), [2 * np.pi - edge, 2 * np.pi - edge - 0.02]])
        off = np.zeros(m)
        off[[0, -1]] = -0.016
        off[[1, -2]] = -0.004
        if i == 0:
            off[:] = np.minimum(off, -0.012)
        signed = np.where(t > np.pi, t - 2 * np.pi, t)
        r = trunk_at(signed, np.full(m, y), off + jacket_fold(signed, y))
        r[:, 1] += 0.007 * np.sin(signed * 3 + 0.8) * step(0.50, 0.44, y)
        # The corners of the skirt round off.
        r[:, 1] += 0.016 * step(0.30, 0.0, np.minimum(t - edge, 2 * np.pi - edge - t)) * step(0.50, 0.44, y)
        rows.append(r)
        local += [(a, y) for a in signed]
        core.append(np.column_stack([np.zeros(m), np.full(m, y), np.zeros(m)]))
    rows, core = np.array(rows), np.array(core)
    core[0] += [0, 0.03, 0]
    g.grid("jacket", rows, trunk_weights, closed=False, out=core.reshape(-1, 3), local=np.array(local))
    # Its inner side, seen under the swinging hem and in the opening.
    n = 15
    lo = []
    for y in (HEM + 0.004, 0.505, 0.572):
        edge = float(turn_at(gap_at(y), y)) + 0.02
        t = np.linspace(edge, 2 * np.pi - edge, n)
        r = trunk_at(t, np.full(n, y), -0.022)
        if y < 0.5:
            signed = np.where(t > np.pi, t - 2 * np.pi, t)
            r[:, 1] += 0.007 * np.sin(signed * 3 + 0.8) + 0.018 * step(0.30, 0.0, np.minimum(t - edge, 2 * np.pi - edge - t))
        lo.append(r)
    lo = np.array(lo)
    axis = np.column_stack([np.zeros(3 * n), lo.reshape(-1, 3)[:, 1], np.zeros(3 * n)])
    g.grid("lining", lo, trunk_weights, closed=False, out=2 * lo.reshape(-1, 3) - axis, normal=unit((axis - lo.reshape(-1, 3)) + [0, -0.05, 0]))
    lapels(g)
    hip_pockets(g)
    breast(g)


def lapels(g):
    """The front folds back in a broad lapel; the collar leaf runs on from its notch round the nape."""

    def lapel(side):
        ys = np.array([0.700, 0.755, 0.815, 0.866, 0.892, 0.914])
        wide = np.array([0.003, 0.032, 0.058, 0.077, 0.077, 0.046])
        drop = np.array([0.0, 0.000, 0.000, 0.004, 0.010, 0.006])
        rows = []
        for k, off, more in ((-0.05, -0.008, 0.0), (0.0, 0.0075, 0.0), (0.97, 0.0090, 0.0), (1.0, -0.002, 0.0)):
            y = ys + drop * max(k, 0)
            rows.append(on_front(gap_at(ys) - 0.003 + wide * k, y, off) * [1, 1, side])
        rows = np.array(rows)
        g.grid("lapel", rows, trunk_weights, closed=False, out=rows.reshape(-1, 3) - np.array([0.05, 0, 0.012 * side]), local=np.column_stack([np.repeat([-0.05, 0, 0.97, 1.0], 6), np.tile(ys, 4)]))

    g.both(lapel)
    # The collar: in front it starts at the notch, over the shoulders it stands against the shirt.
    m = 15
    k = np.linspace(-1, 1, m)
    a = np.abs(k)
    turn = np.pi + k * (np.pi - 0.90)
    fall = step(0.45, 1.0, a)
    c, s = np.cos(turn), np.sin(turn)
    rows = []
    for w, d, back, front, push in ((0.074, 0.082, 1.000, 0.905, 0.000), (0.078, 0.086, 1.036, 0.925, 0.016), (0.092, 0.098, 1.038, 0.920, 0.0180), (0.134, 0.124, 0.992, 0.886, 0.0170), (0.132, 0.122, 0.988, 0.883, 0.000)):
        y = back + (front - back) * fall
        ring = np.column_stack([-0.006 + c * d, y, s * w])
        # In front it lies on the chest.
        lying = on_front(np.abs(ring[:, 2]), y, push)[:, 0]
        ring[:, 0] = np.where(c > 0, ring[:, 0] + (lying - ring[:, 0]) * step(0.55, 0.85, a), ring[:, 0])
        rows.append(ring)
    rows = np.array(rows)
    core = np.repeat([[0.0, 0.96, 0]], m * 5, 0)
    core[:m] = 2 * rows[0] - core[:m]
    g.grid("revers", rows, rigid("torso"), closed=False, out=core, local=np.column_stack([np.tile(k, 5), np.repeat([-0.3, 0, 0.12, 0.96, 1.0], m)]))


def hip_pockets(g):
    """A bellows pocket on each skirt and the flap over it, with its stud."""

    def one(side):
        z, y = 0.166, 0.524
        t = float(turn_at(z, y))
        at = lambda dz, h, off: trunk_at(np.array(t + dz / 0.20), np.array(h), off)
        c = at(0, y, 0)
        a = unit(at(0.03, y, 0) - at(-0.03, y, 0))
        u = unit(at(0, y + 0.04, 0) - at(0, y - 0.04, 0))
        o = unit(np.cross(a, u))
        o = o * np.sign(o @ [1, 0, 1])
        m = np.array([1, 1, side])
        block(g, "pocket", (c - u * 0.006) * m, a * m, u * m, o * m, 0.078, 0.058, 0.026, trunk_weights, bend=0.030)
        block(g, "flap", (c + u * 0.049) * m, a * m, u * m, (o + u * 0.10) * m, 0.079, 0.026, 0.043, trunk_weights, bend=0.030, inset=0.90)

    g.both(one)


def breast(g):
    """His left chest pocket with a phone, an orange pen and a folded cloth."""
    y, z = 0.750, 0.137
    p = on_front(np.array(z), np.array(y))
    a = unit(on_front(np.array(z + 0.02), np.array(y)) - on_front(np.array(z - 0.02), np.array(y)))
    u = unit(on_front(np.array(z), np.array(y + 0.03)) - on_front(np.array(z), np.array(y - 0.03)))
    o = unit(np.cross(a, u))
    o = o * np.sign(o[0])
    # The full pocket stands off the chest and faces forward.
    o = unit(o + [0.75, 0.0, 0.0])
    a = unit(np.cross(u, o)) * np.sign(np.cross(u, o)[2])
    m = np.array([1, 1, -1])
    lean = lambda k: (unit(a + u * k) * m, unit(u - a * k) * m)
    block(g, "pocket2", p * m, a * m, u * m, o * m, 0.064, 0.062, 0.030, trunk_weights, bend=0.012, base=-0.050)
    a1, u1 = lean(-0.42)
    block(g, "phone", (p + u * 0.076 + a * 0.004 + o * 0.014) * m, a1, u1, o * m, 0.026, 0.060, 0.013, trunk_weights, inset=0.94)
    block(g, "pen", (p + u * 0.064 - a * 0.040 + o * 0.016) * m, *lean(-0.12), o * m, 0.0115, 0.032, 0.017, trunk_weights, inset=0.70)
    corners = np.array([(-1, -1), (1, -1), (1.0, 0.45), (0.55, 1), (0.30, 0.80), (-1, -0.35)])
    a2, u2 = lean(-0.50)
    block(g, "cloth", (p + u * 0.066 + a * 0.040 + o * 0.019) * m, a2, u2, o * m, 0.030, 0.066, 0.016, trunk_weights, corners=corners, inset=0.88)


def shirt(g):
    if g.lod:
        if g.lod == 1:
            t = np.linspace(0.35, 2 * np.pi - 0.35, 6)
            g.grid("collar", [np.column_stack([0.006 + np.cos(t) * r, np.full(6, y) - 0.035 * np.clip(np.cos(t), 0, 1), np.sin(t) * r]) for r, y in ((0.064, 1.045), (0.100, 1.000))], rigid("torso"), closed=False, out=[0, 0.95, 0])
        return
    # Only the strip in the opening shows, so the cloth is a bib that tucks in behind the fronts.
    ys = [0.590, 0.640, 0.700, 0.770, 0.840, 0.900, 0.958]
    x = np.array([-1, -0.45, 0, 0.45, 1.0])
    rows, local = [], []
    for y in ys:
        z = x * (gap_at(y) + 0.030 + 0.016 * step(0.80, 0.90, y))
        r = trunk_at(np.sign(z) * turn_at(np.abs(z), y), np.full(5, y), -0.016 - 0.007 * np.abs(x) ** 2)
        r[:, 0] += 0.0035 * np.sin(y * 90 + x * 4)
        rows.append(r)
        local += [(b, y) for b in z]
    g.grid("shirt", rows, trunk_weights, closed=False, out=np.repeat([[-0.2, y, 0] for y in ys], 5, 0), local=np.array(local))
    # Shoulders under the collar close the trunk.
    n = 12
    t = np.arange(n) * 2 * np.pi / n
    ring = lambda w, f, b, h: np.column_stack([(f + b) / 2 + np.cos(t) * (f - b) / 2, h - 0.055 * np.clip(np.cos(t), 0, 1) ** 3, np.sin(t) * w])
    g.grid("yoke", [ring(0.128, 0.084, -0.098, 0.985), ring(0.070, 0.074, -0.062, 1.005)], rigid("torso"), out=[0, 0.90, 0])
    # The collar: a stand round the neck and two leaves folded over it, open at the throat.
    m = 13
    k = np.linspace(-1, 1, m)
    turn = np.pi + k * (np.pi - 0.66)
    a = np.abs(k)
    fall = step(0.35, 0.95, a)
    rows = []
    for w, d, cx, back, front in ((0.062, 0.058, 0.004, 0.980, 0.925), (0.068, 0.065, 0.006, 1.046, 0.962), (0.076, 0.074, 0.006, 1.046, 0.960), (0.098, 0.100, 0.006, 1.006, 0.888)):
        outer = w > 0.08
        y = back + (front - back) * fall
        z = np.sin(turn) * w + np.sign(k) * (0.018 if outer else 0.004) * step(0.70, 1, a)
        lying = on_front(np.abs(z), y, 0.0170 if outer else 0.0110)[:, 0]
        x = cx + np.cos(turn) * d
        rows.append(np.column_stack([np.where(np.cos(turn) > 0, x + (lying - x) * step(0.55, 0.88, a), x), y, z]))
    core = np.repeat([[0.0, 0.92, 0]], m * 4, 0)
    core[:m] = 2 * rows[0] - core[:m]
    g.grid("collar", rows, rigid("torso"), closed=False, out=core, local=np.column_stack([np.tile(np.linspace(0, 1, m), 4), np.repeat(np.linspace(0, 1, 4), m)]))
    # Inside the neck, at the ring that still belongs to the chest.
    wound(g, np.array([0.014, 1.012, 0.0]), np.array([0.10, 1.0, 0.0]), 0.053, rigid("torso"))


BADGE = np.array([0.176, 0.690, -0.002])


def lanyard(g):
    """Two blue ribbons from under the collar to the clip, and the badge with its gear."""
    if g.lod == 2:
        return
    hold = lambda points: trunk_weights([np.array([p[0], max(p[1], 0.64), p[2]]) for p in points])
    o = unit(np.array([1.0, 0.10, 0.0]))
    a, u = np.array([0, 0, 1.0]), np.cross(np.array([0, 0, 1.0]), o)
    if g.lod == 1:
        q = [BADGE + a * x * 0.036 + u * y * 0.040 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        g.grid("badge", [np.array(q) - o * 0.02, q], hold, caps=(False, True), out=BADGE - o * 0.05, local=np.vstack([np.tile([(-1, -1), (1, -1), (1, 1), (-1, 1)], (2, 1)), [[0, 0]]]))
        return
    for side in (-1, 1):
        z = np.array([0.050, 0.046, 0.034, 0.020, 0.007]) * side
        y = np.array([0.945, 0.900, 0.848, 0.796, 0.752])
        p = trunk_at(np.sign(z) * turn_at(np.abs(z), y), y, -0.007)
        p[-1, 0] += 0.010
        p[-2, 0] += 0.004
        way = unit(np.gradient(p, axis=0))
        across = unit(np.cross(way, o)) * -side
        rows = [p + across * 0.0095 * k + o * h for k, h in ((-1.0, -0.006), (-0.9, 0.0025), (0.9, 0.0025), (1.0, -0.006))]
        g.grid("ribbon", rows, hold, closed=False, out=np.tile(p - o * 0.03, (4, 1)), local=np.column_stack([np.repeat([0, 0.05, 0.95, 1.0], 5), np.tile(np.linspace(0, 1, 5), 4)]))
    block(g, "clip", BADGE + u * 0.056 - o * 0.004, a, u, o, 0.0155, 0.0150, 0.013, hold)
    corners = np.array([(-1, -0.55), (-0.62, -1), (0.62, -1), (1, -0.55), (0.96, 0.62), (0.66, 1), (-0.66, 1), (-0.96, 0.62)])
    block(g, "badge", BADGE, a, u, o, 0.0400, 0.0430, 0.019, hold, corners=corners, inset=0.93)


def pillow(rings, middle, out_, soft=0.45):
    """Normals of a block: its face looks out, its edge rounds off."""
    o = unit(np.array(out_, float))
    r = np.array(rings, float)
    rim = r - np.array(middle, float)
    rim = unit(rim - (rim @ o)[..., None] * o)
    n = [unit(rim + o * k) for rim, k in zip(rim, [0.1, 1 / soft] if len(r) == 2 else [0.1, 0.5, 1 / soft])]
    return np.vstack([np.concatenate(n), o])


# ---------------------------------------------------------------- arms
def wound(g, at, way, r, hold, long=1.0, tip=None):
    """What is left when a limb comes off, hidden inside it until then."""
    a = np.arange(8) * np.pi / 4
    across = unit(np.cross(way, [0.0, 0.1, 1.0]))
    rim = np.column_stack([np.cos(a), np.sin(a)])
    disc = at + rim[:, :1] * across * r * long + rim[:, 1:] * np.cross(way, across) * r
    g.add("wound", np.vstack([disc, at + way * r * 0.20 if tip is None else tip]), [(i, (i + 1) % 8, 8) for i in range(8)], hold, np.vstack([rim, [[0, 0]]]), out=at - way)


# x, y, z, half across, half deep; then how far the ring follows the arm.
SLEEVE = [
    (-0.008, 0.892, 0.105, 0.0880, 0.0880, 0), (-0.008, 0.906, 0.172, 0.1040, 0.0980, 0.12), (-0.004, 0.905, 0.232, 0.1130, 0.1060, 0.40), (0.001, 0.876, 0.284, 0.1080, 0.1080, 0.8), (0.006, 0.825, 0.314, 0.0960, 0.1020, 1),
    (0.009, 0.786, 0.320, 0.0830, 0.0930, 1), (0.012, 0.770, 0.325, 0.0930, 0.1040, 1), (0.018, 0.726, 0.338, 0.0900, 0.1010, 1), (0.019, 0.711, 0.342, 0.0770, 0.0870, 1), (0.015, 0.756, 0.329, 0.0520, 0.0600, 1),
]


def sleeve(g):
    n = [12, 4, 4][g.lod]

    def one(side):
        k = side_of(side)
        path = SLEEVE if g.lod == 0 else [SLEEVE[i] for i in ((0, 2, 4, 7) if g.lod == 1 else (0, 3, 7))]
        rings = tube([p[:5] for p in path], n)
        if g.lod == 0:
            # The cuff's rings lean alike, square to the arm.
            d = unit(np.array(SLEEVE[7][:3]) - np.array(SLEEVE[4][:3]))
            base = tube([SLEEVE[i][:5] for i in (3, 4, 7)], n)[1] - np.array(SLEEVE[4][:3])
            base = base - np.outer(base @ d, d)
            a = np.arange(n) * 2 * np.pi / n
            for i in range(5, 10):
                rings[i] = np.array(SLEEVE[i][:3]) + base * SLEEVE[i][3] / SLEEVE[4][3]
                # Rolled by hand: the roll wanders a little up and down the arm.
                rings[i] += np.outer(0.006 * np.sin(a + 0.6) + 0.004 * np.sin(a * 2 + i), d)
            for i in (2, 3, 4):
                rings[i] += (0.0060 * np.sin(a * 3 + i * 1.7))[:, None] * unit(rings[i] - np.array(path[i][:3]))
        elbow, wrist, shoulder = J["foreArm" + k], J["hand" + k], J["arm" + k]
        bend = unit(unit(wrist - elbow) + unit(elbow - shoulder))

        def hold(points):
            out = []
            for i, p in enumerate(points):
                t = path[min(i // n, len(path) - 1)][5]
                e = step(-0.060, 0.062, (p - elbow) @ bend)
                out.append(between("torso", "arm" + k, t) if t < 0.999 else between("arm" + k, "foreArm" + k, e))
            return out

        mirror = np.array([1, 1, side])
        if g.lod == 0:
            # The raw end is a ring of the sleeve drawn in a little and moves with it, so no raised arm ever bares it.
            mid = np.array(SLEEVE[2][:3])
            disc = np.vstack([mid + (rings[2] - mid) * 0.46, mid + [0, 0, 0.004]]) * mirror
            rim = np.column_stack([np.cos(np.arange(n) * 2 * np.pi / n), np.sin(np.arange(n) * 2 * np.pi / n)])
            g.add("wound", disc, [(i, (i + 1) % n, n) for i in range(n)], lambda points: [between("torso", "arm" + k, SLEEVE[2][5]) for _ in points], np.vstack([rim, [[0, 0]]]), out=(mid - [0, 0, 0.2]) * mirror)
            wound(g, elbow - bend * 0.010, bend, 0.042, rigid("arm" + k))
            hand = hand_frame(side)[2]
            wound(g, wrist - hand * 0.014, hand, 0.0340, rigid("foreArm" + k))
        m = len(rings)
        around = np.column_stack([np.tile(np.arange(n) / n, m), np.repeat(np.arange(m) / (m - 1), n)])
        mid = np.repeat([p[:3] for p in path], n, 0) * mirror
        if g.lod == 0:
            mid[-n:] = (rings[-1] * 2 - np.array(path[-1][:3])) * mirror
        if g.lod:
            g.grid("sleeve", rings * mirror, hold, caps=(False, True), out=np.vstack([mid, mid[:1]]))
            return
        g.grid("sleeve", rings * mirror, hold, local=around, out=mid)
        if side > 0:
            patch(g, rings, hold(rings.reshape(-1, 3)))

    g.both(one)


def patch(g, rings, weights):
    """The black badge with a star, sewn to his right sleeve: every corner takes the place and the weights of the cloth below it."""
    n = rings.shape[1]
    hexa = np.array([(-1, -0.60), (-0.10, -1), (0.92, -0.72), (1, 0.55), (0.15, 1), (-0.92, 0.72)])
    middle = rings.mean(1)

    # The cloth is searched for the place under each corner, so the badge keeps its shape on the round of the sleeve.
    rows, turns = np.meshgrid(np.linspace(2.6, 4.4, 91), np.linspace(-0.4, 3.4, 153), indexing="ij")
    net = np.array([[(1 - q % 1) * ((1 - w % 1) * rings[int(q), int(w // 1) % n] + w % 1 * rings[int(q), int(w // 1 + 1) % n]) + q % 1 * ((1 - w % 1) * rings[int(q) + 1, int(w // 1) % n] + w % 1 * rings[int(q) + 1, int(w // 1 + 1) % n]) for w in turns[0]] for q in rows[:, 0]])
    look = unit(np.array([0.72, 0.18, 0.66]))
    across = unit(np.cross([0.05, 1, 0], look))
    up = np.cross(look, across)

    def cloth(x, y):
        aim = BADGE_ARM + across * x * 0.030 + up * y * 0.032 - net
        q = np.argmin(np.linalg.norm(aim - (aim @ look)[..., None] * look * 0.7, axis=-1))
        row, turn = rows.flat[q], turns.flat[q]
        i, j = int(row), int(np.floor(turn))
        a, b = row - i, turn - j
        share = [((1 - a) * (1 - b), i, j % n), ((1 - a) * b, i, (j + 1) % n), (a * (1 - b), i + 1, j % n), (a * b, i + 1, (j + 1) % n)]
        at = sum(w * rings[q, c] for w, q, c in share)
        total = {}
        for w, q, c in share:
            for name, v in weights[q * n + c]:
                total[name] = total.get(name, 0) + w * v
        return at, unit(at - (1 - a) * middle[i] - a * middle[i + 1]), [(name, round(v, 4)) for name, v in total.items() if v > 1e-3]

    points, hold = [], []
    for k, h in ((1.0, 0.0020), (0.93, 0.0135), (0.0, 0.0165)):
        for x, y in hexa * k if k else [(0, 0)]:
            at, away, w = cloth(x, y)
            points.append(at + away * h)
            hold.append(w)
    m = len(hexa)
    faces = [q for i in range(m) for q in ((i, (i + 1) % m, m + (i + 1) % m), (i, m + (i + 1) % m, m + i), (m + i, m + (i + 1) % m, 2 * m))]
    _, o, _ = cloth(0, 0)
    g.add("patch", points, faces, lambda _: hold, np.vstack([hexa, hexa * 0.93, [[0, 0]]]), out=points[-1] - o * 0.05, normal=np.tile(o, (2 * m + 1, 1)))


# On the outside of the sleeve, a little to the front.
BADGE_ARM = np.array([0.083, 0.915, 0.325])


def hand_frame(side):
    k = side_of(side)
    flip = np.array([1, 1, side])
    d = unit(np.array([0.16, -0.95, 0.12])) * flip
    thumb = np.array([1.0, 0.12, -0.42]) * flip
    thumb = unit(thumb - d * (d @ thumb))
    return J["foreArm" + k], J["hand" + k], d, thumb, np.cross(d, thumb) * side


HAND = 1.27
# Place across the palm, length, fan.
FINGERS = ((0.0325, 1.00, 0.13), (0.0110, 1.10, 0.03), (-0.0112, 1.05, -0.06), (-0.0320, 0.88, -0.17))


def arms(g):
    def one(side):
        k = side_of(side)
        elbow, wrist, d, thumb, back = hand_frame(side)
        shoulder = J["arm" + k]
        fore = unit(wrist - elbow)
        long = np.linalg.norm(wrist - elbow)
        above = lambda t: elbow + (shoulder - elbow) * t
        mid = lambda t: elbow + fore * long * t

        def weights(points):
            out = []
            for p in points:
                if (p - elbow) @ fore < 0.085:
                    out.append(between("arm" + k, "foreArm" + k, step(-0.040, 0.040, (p - elbow) @ unit(fore + unit(elbow - shoulder)))))
                else:
                    out.append(between("foreArm" + k, "hand" + k, step(-0.050, 0.030, (p - wrist) @ fore)))
            return out

        hand = lambda t, a=0.0, o=0.0: wrist + (d * t + thumb * a + back * o) * HAND
        if g.lod:
            m = 4 if g.lod == 1 else 3
            g.grid("arm", tube([(*mid(0.42), 0.040, 0.040), (*mid(0.90), 0.038, 0.041)], m, up=thumb, side=side), weights, role=-1)
            path = [(*mid(0.84), 0.043, 0.047), (*hand(0.060), 0.030, 0.064), (*hand(0.142, 0, -0.030), 0.013, 0.042)]
            g.grid("glove", tube(path, m, up=thumb, side=side), weights, caps=(False, True))
            g.grid("glove", tube([(*hand(0.010, 0.018), 0.024, 0.024), (*hand(0.068, 0.066, -0.010), 0.016, 0.016)], 3, up=back, side=side), rigid("hand" + k), caps=(False, False))
            return
        path = [(*mid(0.22), 0.0400, 0.042), (*mid(0.40), 0.0465, 0.050), (*mid(0.62), 0.0430, 0.047), (*mid(0.95), 0.0370, 0.041)]
        g.grid("arm", tube(path, 9, up=thumb, side=side), weights, role=-1, local=np.column_stack([np.tile(np.arange(9) / 9, 4), np.repeat(np.arange(4) / 3, 9)]))
        # The rubber glove: a rolled rim, the wrist drawn in, a full palm.
        path = [(*mid(0.90), 0.0340, 0.038), (*mid(0.835), 0.0470, 0.0510), (*mid(0.875), 0.0480, 0.0520), (*mid(0.915), 0.0410, 0.0450), (*hand(0.006), 0.0365, 0.0445), (*hand(0.024, 0.002), 0.0375, 0.0570), (*hand(0.046, 0.001), 0.0320, 0.0615), (*hand(0.064, -0.001), 0.0205, 0.0560), (*hand(0.075, -0.002), 0.0090, 0.0440)]
        mids = np.array([p[:3] for p in path])
        ref = np.vstack([np.repeat(mids, 9, 0), mids[-1:] - d * 0.02])
        rings = tube(path[1:], 9, up=thumb, side=side)
        rim = mids[1] + fore * 0.016 + (rings[0] - mids[1]) * 0.76
        rings = np.concatenate([rim[None], rings])
        ref[:9] = 2 * rings[0] - ref[:9]
        g.grid("glove", rings, weights, caps=(False, True), out=ref, local=np.vstack([np.column_stack([np.tile(np.arange(9) / 9, 9), np.repeat([0, 1 / 7, 1.5 / 7, 2 / 7, 3 / 7, 4 / 7, 5 / 7, 6 / 7, 1], 9)]), [[0, 1]]]))
        for i, (a, size, fan) in enumerate(FINGERS):
            way = unit(d + thumb * fan)
            at, ang, p = hand(0.050, a, 0.002), 0.02, []
            r = 0.0190 - 0.0018 * (i == 3)
            for length, turn, w in ((0.0, 0.0, 1.06), (0.034, 0.34, 1.03), (0.022, 0.52, 0.97), (0.015, 0.30, 0.88), (0.0065, 0.10, 0.52)):
                ang += turn * (1 + 0.18 * i)
                at = at + (way * np.cos(ang) - back * np.sin(ang)) * length * size * HAND
                p.append((*at, r * w, r * w))
            g.grid("finger", tube(p, 5, up=back, side=side), rigid("hand" + k), caps=(False, True), local=np.vstack([np.column_stack([np.tile(np.arange(5) / 5 + i * 2, 5), np.repeat([0, 0.5, 0.76, 0.92, 1.0], 5)]), [[i * 2, 1]]]))
        p = [(*hand(0.004, 0.012, -0.004), 0.0255, 0.0270), (*hand(0.024, 0.034, -0.008), 0.0245, 0.0255), (*hand(0.042, 0.053, -0.012), 0.0205, 0.0245), (*hand(0.060, 0.068, -0.015), 0.0200, 0.0235), (*hand(0.072, 0.076, -0.017), 0.0165, 0.0165), (*hand(0.078, 0.079, -0.018), 0.0090, 0.0090)]
        g.grid("finger", tube(p, 5, up=back, side=side), rigid("hand" + k), caps=(False, True), local=np.vstack([np.column_stack([np.tile(np.arange(5) / 5 + 8, 6), np.repeat([0, 0.3, 0.55, 0.78, 0.94, 1.0], 5)]), [[8, 1]]]))

    g.both(one)


# ---------------------------------------------------------------- legs
LEG = [
    # y, x, z, half width, half depth
    (0.620, 0.016, 0.084, 0.064, 0.068), (0.570, 0.016, 0.106, 0.086, 0.084), (0.500, 0.012, 0.124, 0.098, 0.100), (0.430, 0.004, 0.134, 0.101, 0.111), (0.372, 0.007, 0.141, 0.098, 0.106), (0.332, 0.005, 0.145, 0.103, 0.111), (0.300, 0.002, 0.148, 0.095, 0.101),
    (0.266, 0.000, 0.151, 0.102, 0.109), (0.238, -0.002, 0.154, 0.095, 0.103), (0.210, -0.004, 0.157, 0.102, 0.112), (0.186, -0.005, 0.160, 0.098, 0.108), (0.216, -0.010, 0.170, 0.050, 0.066),
]


def leg_weights(k):
    def weights(points):
        out = []
        for p in points:
            if p[1] > 0.455:
                out.append(between("leg" + k, "hip", step(0.507, 0.630, p[1])))
            else:
                out.append(between("leg" + k, "shin" + k, step(0.440, 0.318, p[1])))
        return out

    return weights


def legs(g):
    n = [10, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / n if g.lod == 2 else 0)
    rows = LEG if g.lod == 0 else [LEG[i] for i in ((2, 4, 6, 10) if g.lod == 1 else (2, 5, 10))]

    def one(side):
        k = side_of(side)
        rings = np.array([np.column_stack([x + spow(np.cos(t), 0.93) * d, np.full(n, y), np.maximum(z + spow(np.sin(t), 0.93) * w, 0.004)]) for y, x, z, w, d in rows])
        if g.lod:
            # Well inside the skirt: a coarse ring has corners where the skirt has flats.
            rings[0] = rings[0].mean(0) + (rings[0] - rings[0].mean(0)) * (0.84 if g.lod == 1 else 0.62)
        if g.lod == 0:
            for i in range(3, 10):
                rings[i] += (0.0050 * np.sin(t * 3 + i * 2.1))[:, None] * unit(rings[i] - rings[i].mean(0))
                rings[i][:, 1] += 0.007 * np.sin(t * 2 + i * 1.7 + 0.6)
            rings[9:12, :, 1] += 0.004 * np.sin(t + 1.0)
        mirror = np.array([1, 1, side])
        axis = np.repeat([[r[1], r[0], r[2]] for r in rows], n, 0)
        if g.lod == 0:
            axis[-n:] = rings[-1] + (rings[-1] - axis[-n:])
        u, v = np.meshgrid(np.arange(n) / n, np.arange(len(rows)) / (len(rows) - 1))
        g.grid("leg", rings * mirror, leg_weights(k), caps=(False, g.lod == 1), out=np.vstack([axis, axis[-1:] + [0, 0.05, 0]]) * mirror if g.lod == 1 else axis * mirror, local=np.column_stack([u.ravel(), v.ravel()]))
        if g.lod == 0:
            wound(g, np.array([0.006, J["shinR"][1] + 0.010, 0.142]) * mirror, np.array([0.0, -1.0, 0.0]), 0.074, rigid("leg" + k))
            wound(g, np.array([0.000, J["legR"][1] - 0.032, 0.104]) * mirror, np.array([0.0, -1.0, 0.0]), 0.076, rigid("hip"), 1.05)
            # The cargo pocket on the outer thigh and its flap.
            turn = np.radians(62.0)
            o = np.array([np.cos(turn), 0.0, np.sin(turn)])
            a = np.array([-np.sin(turn), 0.0, np.cos(turn)])
            c = np.array([0.006 + 0.105 * np.cos(turn), 0.388, 0.140 + 0.099 * np.sin(turn)])
            # It goes with the thigh, so the knee never tears it.
            on = lambda points: [between("leg" + k, "shin" + k, 0.35 * step(0.385, 0.330, p[1])) for p in points]
            block(g, "cargo", c * mirror, a * mirror, np.array([0, 1.0, 0]), o * mirror, 0.052, 0.056, 0.030, on, bend=0.014)
            block(g, "cargoflap", (c + [0, 0.051, 0]) * mirror, a * mirror, np.array([0, 1.0, 0]), (o + [0, 0.08, 0]) * mirror, 0.057, 0.025, 0.039, on, bend=0.015, inset=0.90)

    g.both(one)
    if g.lod == 2:
        return
    m = [10, 6][g.lod]
    t = np.arange(m) * 2 * np.pi / m
    ring = lambda y, w, f, b: np.column_stack([(f + b) / 2 + spow(np.cos(t), 0.9) * (f - b) / 2, np.full(m, y), spow(np.sin(t), 0.9) * w])
    rows = [ring(0.655, 0.140, 0.134, -0.084), ring(0.612, 0.142, 0.140, -0.084), ring(0.550, 0.122, 0.128, -0.084), ring(0.490, 0.050, 0.084, -0.066)]
    g.grid("pelvis", rows if g.lod == 0 else [rows[1], rows[3]], rigid("hip"), caps=(False, True), out=[0.0, 0.60, 0])


YAW = 0.12
HEEL, TOE = -0.118, 0.204


def boot_point(a, h, w, side=1):
    """Along the boot, up, across towards the outside."""
    c = J["footR"]
    return np.stack([c[0] + a * np.cos(YAW) - w * np.sin(YAW), np.asarray(h, float) + 0 * a, (c[2] + 0.000 + a * np.sin(YAW) + w * np.cos(YAW)) * side], -1)


def boot_ring(t, y, heel, toe, half, slope=0.0, side=1, waist=0.10):
    s, co = spow(np.sin(t), 0.80), spow(np.cos(t), 0.80)
    a = (toe + heel) / 2 + co * (toe - heel) / 2
    along = np.clip((a - HEEL) / (TOE - HEEL), 0, 1)
    w = s * half * (0.90 + 0.16 * step(0.35, 0.80, along) - waist * np.exp(-(((along - 0.42) / 0.16) ** 2)))
    return boot_point(a, y + slope * along, w, side)


def boots(g):
    n = [13, 6, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n + (np.pi / 4 if g.lod == 2 else 0)

    def one(side):
        k = side_of(side)
        ring = lambda *r, **m: boot_ring(t, *r, side=side, **m)
        foot = rigid("foot" + k)
        at = lambda a, h, w: boot_point(np.array(float(a)), float(h), np.array(float(w)), side)
        core = at(0.03, 0.05, 0.0)
        if g.lod:
            rows = [ring(0.0, HEEL, TOE, 0.086), ring(0.100, HEEL + 0.004, TOE - 0.006, 0.083), ring(0.215, HEEL + 0.058, 0.052, 0.050)]
            g.grid("upper", rows if g.lod == 1 else [rows[0], rows[2]], foot, caps=(True, g.lod == 2), out=core)
            return
        # Thick rubber; the lugs are painted.
        sole = np.arange(14) * 2 * np.pi / 14
        rows = [boot_ring(sole, *r, side=side) for r in ((0.0, HEEL + 0.001, TOE - 0.001, 0.0880), (0.049, HEEL - 0.001, TOE + 0.001, 0.0895), (0.055, HEEL + 0.008, TOE - 0.008, 0.081))]
        g.grid("sole", rows, foot, caps=(True, False), out=core)
        # A swollen toe cap, then the throat climbs to the padded collar under the trousers.
        upper = [ring(0.052, HEEL + 0.008, TOE - 0.008, 0.081), ring(0.082, HEEL + 0.004, TOE - 0.003, 0.0845), ring(0.110, HEEL + 0.004, TOE - 0.012, 0.079, waist=0.06), ring(0.130, HEEL + 0.006, TOE - 0.040, 0.066, waist=0.02),
                 ring(0.138, HEEL + 0.008, 0.124, 0.062, 0.004, waist=0.0), ring(0.158, HEEL + 0.012, 0.094, 0.060, 0.010, waist=0.0), ring(0.190, HEEL + 0.030, 0.068, 0.058, 0.012, waist=0.0), ring(0.232, HEEL + 0.044, 0.048, 0.056, 0.010, waist=0.0)]
        mid = np.concatenate([np.tile(at(0.02, 0.09, 0.0), (6 * n, 1)), np.tile(at(-0.02, 0.180, 0.0), (2 * n, 1)), at(-0.02, 0.20, 0.0)[None]])
        g.grid("upper", upper, foot, caps=(False, True), out=mid)
        # Laces cross over the tongue, row over row.
        front = lambda h: np.interp(h, [0.130, 0.140, 0.164, 0.190, 0.220], [0.160, 0.130, 0.104, 0.084, 0.071])
        for i, h in enumerate((0.141, 0.158, 0.175)):
            w = 0.031 - 0.0012 * i
            for s in (-1, 1):
                path = [(*at(front(h) - 0.011, h - 0.001, -w * s), 0.0056, 0.0044), (*at(front(h + 0.009) + 0.0065 + 0.0015 * s, h + 0.010, 0.0), 0.0060, 0.0050), (*at(front(h + 0.018) - 0.011, h + 0.016, w * s), 0.0056, 0.0044)]
                g.grid("lace", tube(path, 3, up=(0.75, 0.66, 0)), foot)

    g.both(one)


def sculpt(lod):
    g = Body(lod)
    head(g)
    hair(g)
    goggles(g)
    jacket(g)
    shirt(g)
    lanyard(g)
    sleeve(g)
    arms(g)
    legs(g)
    boots(g)
    g.v, g.f, g.part, g.local, g.role = np.array(g.v), np.array(g.f), np.array(g.part), np.array(g.local), np.array(g.role)
    g.twin, g.flip = np.array(g.twin), np.array(g.flip)
    g.n = normals(g)
    return g


def normals(g):
    """Smooth over each sheet; a sleeve and the shoulder it leaves share theirs where they meet."""
    n, f = np.zeros_like(g.v), g.f
    face = np.cross(g.v[f[:, 1]] - g.v[f[:, 0]], g.v[f[:, 2]] - g.v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], face)
    n = unit(n)
    own = np.array(g.n)
    # Authored rolls keep half of their true facing: turned away from the viewer they would glow in the edge light.
    mix = np.where((g.part == "lock")[:, None], unit(own + 0.45 * n), own)
    n = np.where(np.isfinite(own), mix, n)
    a, b = np.flatnonzero(g.part == "jacket"), np.flatnonzero(g.part == "sleeve")
    old = n.copy()
    for one, two in ((a, b), (b, a)):
        far, i = cKDTree(g.v[two]).query(g.v[one], k=3)
        share = 0.5 * step(0.110, 0.020, far[:, :1])
        n[one] = unit(old[one] * (1 - share) + old[two][i].mean(1) * share)
    return n


if __name__ == "__main__":
    for lod in range(3):
        b = sculpt(lod)
        names, count = np.unique(b.part[b.f[:, 0]], return_counts=True)
        print(lod, len(b.f), dict(zip(names.tolist(), count.tolist())), b.v.min(0).round(3), b.v.max(0).round(3))
