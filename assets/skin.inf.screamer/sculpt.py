"""Body of the infected screamer: the suburban mother's head, claws and lofting tools on the screamer's own rig, with
her own hair, hoodie, torn shorts and high-top shoes.

Bind space: X ahead, Y up, Z to her right. She rests upright, head laid back, arms out and legs apart. paint/view.npz
holds the target picture's camera and how each joint is turned in it: `facing` and `on_mass` take picture points back
to bind space, so hair, fingers and strings are traced. paint.py calls sculpt(lod).
"""

from pathlib import Path
import importlib.util

import numpy as np

HERE = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("screamer_donor", HERE.parent / "skin.inf.suburban-mom/sculpt.py")
donor = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(donor)
lofts, smooth, oval, spline, tube, ends, rope = donor.lofts, donor.smooth, donor.oval, donor.spline, donor.tube, donor.ends, donor.rope

_view = np.load(HERE / "paint/view.npz")
SCREEN, CAMERA = _view["screen"], _view["eye"]
MOVES = dict(zip(_view["names"].tolist(), _view["moves"]))
# Her shoes stand a little higher in the picture than the pose found for them; only the paint uses this.
PICTURE = dict(MOVES)
for _foot, _by in (("footR", (0.004, 0.022, -0.006)), ("footL", (-0.012, 0.018, 0.010))):
    PICTURE[_foot] = MOVES[_foot] + np.outer(_by, [0, 0, 0, 1])
SIDE = {1: "R", -1: "L"}

DENSITY = {"head": 3.6, "ear": 1.6, "neck": 1.1, "shell": 1.0, "liner": 0.3, "lock": 0.95, "trunk": 1.3, "lining": 0.35, "hood": 1.1, "sack": 1.0, "sleeve": 1.05, "rib": 1.0, "arm": 1.2, "hand": 1.6, "finger": 1.5,
           "seat": 0.8, "short": 1.15, "fray": 1.0, "leg": 1.1, "shoe": 1.35, "sole": 0.9, "tongue": 1.1, "lace": 0.6, "string": 0.8, "chain": 1.2, "stub": 0.4}

# ---------------------------------------------------------------- head: the mother's, narrower and tipped far back

HEAD, TILT = np.array([-0.123, 1.118, 0.019]), 0.39
SCALE, SHIFT = np.array([0.70, 0.585, 0.74]), np.array([0.044, 0.0378, 0.0])  # The mother's head units to metres.


def laid(p):
    """Upright metres from the neck joint to bind space."""
    p = np.asarray(p, float)
    c, s = np.cos(TILT), np.sin(TILT)
    return HEAD + np.stack([c * p[..., 0] - s * p[..., 1], s * p[..., 0] + c * p[..., 1], p[..., 2]], -1)


def raised(p):
    d = np.asarray(p, float) - HEAD
    c, s = np.cos(TILT), np.sin(TILT)
    return np.stack([c * d[..., 0] + s * d[..., 1], c * d[..., 1] - s * d[..., 0], d[..., 2]], -1)


def tipped(p):
    """The mother's upright head space to bind space."""
    return laid(np.asarray(p, float) * SCALE + SHIFT)


def upright(p):
    return (raised(p) - SHIFT) / SCALE


SKULL = donor.SKULL.copy()
# A pointed chin under wide cheekbones.
SKULL[:, 3] *= np.interp(SKULL[:, 0], [0.04, 0.064, 0.10, 0.15, 0.20, 0.26], [0.70, 0.70, 0.79, 0.90, 0.99, 1.02])
MOUTH, EYE = (0.146, 0.052, 0.060), (0.286, 0.070)
donor.HEAD, donor.TILT, donor.SKULL, donor.MOUTH, donor.EYE, donor.tipped, donor.upright = HEAD, TILT, SKULL, MOUTH, EYE, tipped, upright
mouth = donor.mouth


def ray(u, v, part):
    """The picture's line of sight through (u, v), in bind space of a joint."""
    turn = np.linalg.inv(MOVES[part][:, :3])
    d = turn @ np.linalg.inv(SCREEN[:, :3]) @ np.array([u, v, 1.0])
    return turn @ (CAMERA - MOVES[part][:, 3]), d / np.linalg.norm(d)


def facing(u, v, part, anchor, lift=0.0):
    """The picture point on the plane through `anchor` that faces the viewer, `lift` nearer to him."""
    o, d = ray(u, v, part)
    _, axis = ray(*shot(anchor, part), part)
    return o + d * (((np.asarray(anchor) - o) @ axis - lift) / (d @ axis))


def shot(p, part):
    q = MOVES[part][:, :3] @ np.asarray(p, float) + MOVES[part][:, 3]
    c = SCREEN[:, :3] @ q + SCREEN[:, 3]
    return c[:2] / c[2]


def head(g, lod):
    first = len(g.pieces)
    donor.head(g, lod)
    g.pieces[first:] = [p for p in g.pieces[first:] if p["name"] != "ear"]
    if lod:
        return
    # What of the skull lies well under the hair is left out.
    p = g.pieces[first]
    q = raised(p["grid"].reshape(-1, 3))
    p["faces"] = p["faces"][~((q[:, 0] < 0.020) & (q[:, 1] > 0.150))[p["faces"]].all(1)]
    # Her own ears, behind the light the game puts into her eyes: a rolled rim that runs up to a blunt point, a narrow lobe, a hollow inside.
    a = np.arange(8) * 2 * np.pi / 8
    c, s = np.cos(a), np.sin(a)
    wide, tall = 0.024 + 0.006 * s, np.where(s > 0, 0.052 + 0.012 * np.maximum(s, 0) ** 4, 0.040)
    for side in (-1, 1):
        ring = lambda k, out: tipped(np.column_stack([-0.026 - c * wide * k - 0.8 * out - 0.012 * np.maximum(s, 0) * k, 0.240 + s * tall * k, np.full(8, side * (0.128 + 1.25 * out))]))
        g.add("ear", ends(np.array([ring(0.62, -0.012), ring(1.0, 0.020), ring(0.76, 0.021), ring(0.42, 0.006)]), False), {"head": 1}, away=tipped([0.0, 0.246, 0]))


# ---------------------------------------------------------------- hair

MASS, WIDE = np.array([0.018, 0.232, 0.0]), np.array([0.158, 0.172, 0.142])  # Ellipsoid round the skull, upright metres.


def mass(turn, rise, lift=0.0):
    turn, rise = np.asarray(turn, float), np.asarray(rise, float)
    c, s = np.cos(turn), np.sin(turn)
    deep = WIDE[0] + lift
    down = np.where(rise > 0, WIDE[1], WIDE[1] * 1.12) + lift
    return laid(MASS + np.stack([np.cos(rise) * c * deep, np.sin(rise) * down, np.cos(rise) * s * (WIDE[2] + lift)], -1))


def on_mass(u, v, lift=0.0):
    """The picture point on the hair, or beside it where the line of sight misses."""
    o, d = ray(u, v, "head")
    o, d = raised(o) - MASS, raised(o + d) - raised(o)
    w = WIDE + lift
    a, b, c = ((d / w) ** 2).sum(), (o * d / w**2).sum(), ((o / w) ** 2).sum() - 1
    t = (-b - np.sqrt(max(b * b - a * c, 0))) / a
    return laid(MASS + o + d * t)


def hairline(turn):
    a = np.degrees(abs((np.asarray(turn) + np.pi) % (2 * np.pi) - np.pi))
    return np.radians(np.interp(a, [0, 20, 38, 56, 74, 90, 108, 130, 180], [38, 34, 24, 12, 2, -14, -42, -58, -62]))


# Traced: (u, v, lift), root width, tip width in metres. All spring from the parting at (436, 162).
TRACED = [
    # The great sweep across her right eye and out past the ear.
    ([(440, 166, 0.004), (415, 185, 0.012), (392, 220, 0.017), (362, 252, 0.020), (325, 279, 0.022), (285, 284, 0.030), (245, 284, 0.036), (216, 304, 0.042), (206, 334, 0.046)], 0.030, 0.004, 5),
    ([(442, 168, 0.004), (436, 192, 0.011), (418, 226, 0.015), (392, 258, 0.019), (352, 280, 0.022), (310, 290, 0.022)], 0.026, 0.008, 5),
    ([(444, 168, 0.006), (446, 195, 0.011), (440, 225, 0.013), (430, 250, 0.015), (416, 268, 0.018)], 0.017, 0.003, 4),
    # Waves over her right side, the ends flicked up.
    ([(434, 160, 0.002), (395, 160, 0.014), (358, 178, 0.018), (334, 202, 0.016), (298, 216, 0.018), (264, 213, 0.028), (238, 198, 0.036), (228, 172, 0.040)], 0.028, 0.004, 5),
    ([(430, 158, 0.002), (385, 146, 0.012), (340, 160, 0.016), (312, 190, 0.012), (282, 206, 0.016), (264, 206, 0.022)], 0.028, 0.008, 4),
    ([(380, 200, 0.004), (345, 222, 0.012), (310, 244, 0.014), (272, 256, 0.022), (238, 257, 0.032), (208, 242, 0.040), (194, 216, 0.044)], 0.026, 0.004, 4),
    ([(424, 154, 0.000), (375, 130, 0.010), (325, 142, 0.010), (290, 172, 0.006), (272, 200, 0.006), (262, 232, 0.012)], 0.030, 0.010, 4),
    # Loops on the crown.
    ([(426, 160, -0.004), (412, 138, 0.004), (398, 112, 0.030), (400, 93, 0.050), (413, 98, 0.052), (417, 120, 0.030)], 0.017, 0.006, 4),
    ([(430, 158, 0.000), (452, 138, 0.012), (478, 129, 0.018), (500, 140, 0.026), (508, 158, 0.030), (503, 172, 0.030)], 0.021, 0.005, 4),
    ([(424, 150, -0.004), (420, 124, 0.010), (430, 106, 0.028), (445, 101, 0.034)], 0.013, 0.003, 3),
    # Her left side: down beside the brow and out over the hood.
    ([(442, 163, 0.004), (478, 172, 0.016), (508, 202, 0.022), (528, 230, 0.026), (552, 243, 0.034), (574, 236, 0.040), (588, 212, 0.044)], 0.027, 0.004, 5),
    ([(445, 166, 0.004), (482, 190, 0.018), (504, 228, 0.022), (518, 262, 0.022), (536, 296, 0.024), (549, 322, 0.030), (566, 342, 0.038), (588, 346, 0.044)], 0.026, 0.003, 5),
    ([(462, 178, 0.004), (490, 214, 0.014), (502, 252, 0.014), (510, 282, 0.014), (522, 300, 0.016), (516, 316, 0.018), (508, 324, 0.018)], 0.022, 0.003, 4),
    # Behind her right cheek, down onto the hood.
    ([(330, 262, 0.004), (290, 292, 0.010), (264, 322, 0.016), (264, 350, 0.024), (250, 374, 0.032), (228, 394, 0.038), (204, 402, 0.042)], 0.030, 0.004, 5),
    ([(330, 290, 0.000), (302, 312, 0.004), (290, 340, 0.006), (300, 366, 0.010)], 0.028, 0.010, 4),
]
# Behind, unseen in the picture: turn and rise of root and end in degrees, the way it is blown (1: towards her right), how
# long its loose end is, width. Long locks from the crown, then shorter ones between them that flare wide at the sides.
BEHIND = [(112, 58, 106, -12, 1, 0.150, 0.025), (136, 74, 134, -26, 1, 0.135, 0.027), (160, 82, 160, -31, 0.75, 0.105, 0.027), (184, 74, 181, -33, 0.45, 0.090, 0.027), (207, 80, 206, -31, -0.4, 0.100, 0.027), (231, 76, 233, -26, -1, 0.135, 0.027), (254, 60, 256, -14, -1, 0.150, 0.025),
          (123, 34, 118, -2, 1, 0.135, 0.022), (148, 36, 148, -14, 0.9, 0.110, 0.022), (195, 34, 194, -16, 0.6, 0.085, 0.022), (219, 36, 220, -14, -0.8, 0.110, 0.022), (242, 32, 245, 0, -1, 0.135, 0.022)]
# How thick a lock is along its way: full in the middle, running out evenly over its last half.
TAPER = ([0, 0.14, 0.40, 0.62, 0.80, 0.92], [0.60, 1.10, 1.30, 1.02, 0.58, 0.27])
# Long locks from under the others down to the hood, whose tips the chest holds: turn of the root on the hair, angle of the
# tip on the hood's rim, how far out of the rim and up it lies, width.
NAPE = [(152, 146, 0.058, -0.026, 0.023), (182, 180, 0.062, -0.036, 0.024), (212, 215, 0.056, -0.024, 0.023)]


# Locks that no picture shows, by turn, rise (beyond 90: past the crown) and lift from the hair: over the crown to the back,
# so that it does not fall in a plain star, and down over her left temple before the ear.
OVER = [([(-14, 62, -0.016), (-20, 88, 0.004), (-34, 114, 0.004), (-46, 140, 0.004), (-34, 162, 0.004), (-42, 178, 0.012)], 0.019), ([(0, 64, -0.016), (-4, 92, 0.004), (6, 120, 0.004), (-6, 146, 0.005), (8, 168, 0.005), (0, 182, 0.014)], 0.019), ([(16, 64, -0.016), (16, 92, 0.004), (30, 118, 0.004), (20, 144, 0.005), (34, 164, 0.005), (28, 178, 0.014)], 0.019),
        ([(-56, 58, -0.012), (-64, 36, 0.010), (-72, 14, 0.008), (-72, -10, 0.004), (-77, -28, 0.008), (-73, -44, 0.018), (-63, -52, 0.034)], 0.016), ([(-68, 54, -0.012), (-79, 34, 0.010), (-81, 12, 0.008), (-87, -10, 0.006), (-78, -30, 0.012), (-88, -40, 0.034)], 0.017), ([(-76, 50, -0.012), (-88, 28, 0.010), (-88, 8, 0.010), (-98, -6, 0.020), (-104, -8, 0.044), (-104, 2, 0.062)], 0.017),
        # Closes the temple behind the fringe on her right.
        ([(34, 70, -0.016), (38, 56, 0.002), (41, 43, 0.007), (45, 31, 0.007), (51, 20, 0.005), (58, 8, 0.000)], 0.022)]


def parted(p, w):
    """Two fine locks in the place of a broad one: side by side, crossing a little, the second one shorter with its own flick."""
    way = np.gradient(p, axis=0)
    out = p - laid(MASS)
    side = np.cross(way, out)
    side /= np.linalg.norm(side, axis=1)[:, None]
    t = np.linspace(0, 1, len(p))
    apart = (w * (0.50 * np.sin(np.pi * np.minimum(t * 1.5 + 0.12, 0.62)) + 0.10 * np.sin(7 * t)))[:, None]
    fine = spline(p - side * apart, 40)
    short = fine[np.linspace(0, 33, len(p)).astype(int)] + side * (-w * 1.3 * smooth(0.45, 1.0, t))[:, None]
    # One rides a little higher than the other, so that each keeps its own edge.
    out /= np.linalg.norm(out, axis=1)[:, None]
    return p + side * apart + out * w * 0.16, short - out * w * 0.16


def strand(g, p, size, sides, away, lead=1.0):
    """A lock that runs out in a fine tip where its path ends. `lead` is the head's share of it; the chest has the rest."""
    g.add("lock", rope(p, np.r_[size[:-1], 1e-5], sides, last=False, flat=0.55, start=away), {"head": lead, "torso": 1 - np.asarray(lead)} if np.ndim(lead) else {"head": 1})
    piece = g.pieces[-1]
    piece["owner"] = "head"


ENOUGH = 24  # Of 140 directions.
KEEP = {}  # What `unseen` found: the body is sculpted several times.


def whole(p, seen):
    """The faces a lock keeps. From where it leaves the hair on it is closed all round: a loose end with a side missing
    looks like a shard in the air from there."""
    row = p["faces"].min(1) // p["grid"].shape[1]
    each = [seen[row == k] for k in range(row.max() + 1)]
    shows = np.flatnonzero([k.max(initial=0) >= ENOUGH for k in each])
    if not len(shows):
        return np.zeros(len(seen), bool)
    free = next((k for k in range(len(each)) if min(e.min(initial=99) for e in each[k:]) >= 4), len(each))
    return (row >= free) | ((row >= shows[0]) & (seen >= 5))


def unseen(pieces, key):
    """Drops the faces of a rigid part that lie under the rest of it from wherever she is looked at."""
    tri = np.concatenate([p["grid"].reshape(-1, 3)[p["faces"]] for p in pieces])
    if key not in KEEP:
        own = np.repeat(np.arange(len(tri)), 7)
        share = np.array([(1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4), (3, 3, 0.4), (0.4, 3, 3), (3, 0.4, 3)], float)
        spots = np.einsum("sk,tkx->tsx", share / share.sum(1, keepdims=True), tri).reshape(-1, 3)
        way = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        seen = np.zeros(len(tri), int)
        for i in range(140):
            up = 1 - (i + 0.5) * 1.8 / 140
            d = np.array([np.sqrt(1 - up * up) * np.cos(2.39996 * i), up, np.sqrt(1 - up * up) * np.sin(2.39996 * i)])
            u = unit(np.cross(d, [0.3, 0.2, 0.9]))
            frame = np.array([u, np.cross(d, u), d]).T
            front = way @ d > 0
            (ax, ay, az), (bx, by, bz), (cx, cy, cz) = (tri[front] @ frame).transpose(1, 2, 0)
            area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
            now = np.zeros(len(tri), bool)
            s = np.flatnonzero(front[own] & (seen[own] < ENOUGH))
            for part in np.array_split(s, len(s) // 400 + 1):
                x, y, z = (spots[part] @ frame).T[:, :, None]
                b, c = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
                over = (b >= 0) & (c >= 0) & (b + c <= 1) & (az + b * (bz - az) + c * (cz - az) > z + 2e-4)
                now[own[part[~over.any(1)]]] = True
            seen += now
        KEEP[key] = seen
    at = 0
    for p in pieces:
        n = len(p["faces"])
        # What closes the head behind the locks, and a hand's skin, stays unless it is all but hidden.
        if p["name"] == "lock":
            p["faces"] = p["faces"][whole(p, KEEP[key][at : at + n])]
            at += n
            continue
        p["faces"] = p["faces"][KEEP[key][at : at + n] >= {"head": 5, "shell": 0, "liner": 3, "shoe": 1, "sole": 1, "hand": 3, "finger": 3}.get(p["name"], ENOUGH)]
        at += n


def nape(g):
    """Hair on her neck: a body that closes the hollow below the skull, and long locks over it down to the hood. The chest
    holds the lower ends, so that they stay where they lie when she throws her head back; the cut takes them with the head."""
    a = np.radians([-128, -92, -36, 36, 92, 128])
    rows, lead = [(-0.146, 1.095, 0.038, 0.054), (-0.162, 1.145, 0.050, 0.068), (-0.188, 1.195, 0.068, 0.098), (-0.222, 1.315, 0.080, 0.126)], np.array([0.06, 0.22, 0.75, 1])
    tuck = np.array([0.62, 1, 1, 1, 1, 0.62])  # Its edges turn in against the neck.
    lap = np.array([1, 0.4, 0, 0, 0.4, 1])  # And reach forward behind the ears.
    g.add("shell", np.array([np.column_stack([x - d * np.cos(a) + lap * 0.030 * smooth(1.20, 1.30, y), np.full(6, y), HEAD[2] * 0.5 + w * np.sin(a) * tuck]) for x, y, d, w in rows]), {"head": lead, "torso": 1 - lead}, closed=False, away=[-0.10, 1.17, 0])
    g.pieces[-1]["owner"] = "head"
    for k, (turn, end, u, v, w) in enumerate(NAPE):
        edge, out, _ = rim(np.array([np.radians(end)]))
        tip = edge[0] + out[0] * u + [0, v, 0]
        over = edge[0] + out[0] * (0.018 if u > 0 else -0.016) + [0, 0.024 if u > 0 else 0.022, 0]
        top = mass(np.radians(turn), np.radians(np.array([34, 6, -14])), np.array([-0.014, 0.010, 0.004]))
        sway = np.cross(out[0], [0, 1, 0]) * (0.014 if turn > 170 else -0.014)
        flick = [tip + out[0] * 0.016 + sway * 1.2 + [0, -0.024, 0], tip + out[0] * 0.030 + sway * 3.2 + [0, -0.040, 0], tip + out[0] * 0.046 + sway * 5.0 + [0, -0.042, 0]] if u > 0 else []
        p, t = curl(eased(spline(np.array([*top, (top[-1] + over) / 2 + sway, over - sway * 0.5, tip, *flick]), 30), 8), 7 if u > 0 else 5)
        lead = smooth(0.0, 1.0, np.interp(p[:, 1], [over[1] - 0.010, over[1] + 0.085], [0.12, 1]))
        strand(g, p, w * np.interp(t, [0, 0.25, 0.55, 0.75, 0.90], [0.7, 1.15, 1.10, 0.86, 0.42]), 3, p[1] - laid(MASS), np.maximum(lead, 0.05))


def eased(p, times):
    """A dense path with its corners spread into wide bends."""
    for _ in range(times):
        p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
    return p


def curl(path, rings):
    """Rings along a lock, closer where it bends, so that no curl shows a corner. Also how far along each one lies."""
    fine = spline(path, 60)
    way = np.r_[0, np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))]
    on = np.diff(fine, axis=0)
    on /= np.linalg.norm(on, axis=1)[:, None]
    bend = np.r_[0, 0, np.cumsum(np.arccos(np.clip((on[1:] * on[:-1]).sum(1), -1, 1)))]
    even = way / way[-1] + 0.50 * bend
    t = np.interp(np.linspace(0, even[-1], rings), even, way / way[-1])
    return np.array([np.interp(t * way[-1], way, fine[:, k]) for k in range(3)]).T, t


def hair(g, lod):
    n = (20, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod == 2 else 0)
    low = hairline(turn)
    behind = smooth(0.35, -0.35, np.cos(turn))
    middle = laid(MASS)
    if lod:
        # Down past the cheeks, where the locks hang on the near body.
        low = low - np.radians(20) * behind - np.radians(38) * np.exp(-((np.cos(turn) - 0.15) / 0.50) ** 2)
    if lod:
        low = low - np.radians(10) * behind + np.radians(12) * behind * (np.arange(n) % 2)
        # Full at the ears, drawn in below, the hem in points.
        rows = [mass(turn, low + (np.pi / 2 - low) * t, out + 0.010 * (np.arange(n) % 2)) for t, out in ((0, 0.016 - 0.026 * behind), (0.32, 0.030), (0.74, 0.014))]
        g.add("shell", ends(np.array([np.repeat([laid([0.0, 0.10, 0])], n, 0), *rows]), False), {"head": 1}, away=middle)
        for k in (0,) if lod == 1 else ():
            path, w = np.array([on_mass(*q) for q in TRACED[k][0]]), TRACED[k][1]
            g.add("lock", rope(path[[1, 4, -4]], [w * 0.7, w * 0.9, 1e-8], 3, last=False), {"head": 1})
            for a, rise in ((124, -26), (236, -26)):  # Loose ends behind.
                root, tip = mass(np.radians(a), np.radians(rise), 0.004), mass(np.radians(a), np.radians(rise - 12), 0.085)
                g.add("lock", rope([root, tip], [0.045, 1e-8], 3, last=False), {"head": 1})
        return
    rows = []
    for t in (0, 0.12, 0.32, 0.56, 0.80, 0.94):
        rise = low + (np.pi / 2 - low) * t
        wave = np.cos(8 * turn + 2.2 * np.sin(3 * rise) + 0.6 * np.sin(3 * turn))
        rows.append(mass(turn, rise, (0.004 + 0.004 * wave) * smooth(1.0, 0.7, t) - 0.012 * (t == 0) * (1 - behind) - 0.030 * smooth(0.30, 0.0, t) * behind))
    rows = np.array(rows)
    inner = raised(rows[0]) * [0.55, 1, 0.62] + [0.0, 0.012, 0]
    front = np.cos(turn) > 0.3
    inner[front] = (raised(rows[0]) * [0.88, 1, 0.92] + [0, 0.008, 0])[front]
    g.add("liner", np.array([np.repeat([laid([0.0, 0.17, 0])], n, 0), laid(inner), rows[0]])[:, ::2], {"head": 1}, away=laid([0.0, 0.3, 0]))
    g.add("shell", ends(rows, False), {"head": 1}, away=middle)
    for k, (path, w, *_) in enumerate(TRACED):
        p, _ = curl(np.array([on_mass(*q) for q in path]), 9)
        for j, (p, w, rings) in enumerate(((parted(p, w)[0], w * 0.68, 9 if k in (0, 3, 5, 11) else 7), (parted(p, w)[1], w * 0.60, 6)) if k in (0, 1, 3, 5, 10, 11) else ((p, w * 0.8, 8 if k in (8, 12, 13) else 6),)):
            # The game draws the eyes on all that hangs before them: the fringe ends above.
            q = raised(spline(p, 24))
            before = (q[:, 0] > 0.07) & (q[:, 2] > -0.090) & (q[:, 2] < 0.100)
            if before.any():  # It is drawn in as a whole, so that its end stays a point.
                end, top = 0.225 + w * 1.3 + 0.016 * ((k * 0.62 + j * 0.45) % 1), q[0, 1]
                q[before, 1] = top - (top - q[before, 1]) * min((top - end) / (top - q[before, 1].min() + 1e-9), 1)
            # Locks beside the eyes keep clear of them.
            beside = (q[:, 0] > 0.05) & (q[:, 1] < 0.25) & (abs(q[:, 2]) > 0.05)
            q[beside, 2] = np.sign(q[beside, 2]) * np.maximum(abs(q[beside, 2]), 0.094 + w * 1.2)
            p, t = curl(laid(eased(q, 9)), rings)  # What was moved aside bends softly there.
            strand(g, p, w * np.interp(t, *TAPER), 3, p[1] - middle)
    for k, (a0, r0, a1, r1, blown, out, w) in enumerate(BEHIND):
        # Down in one long wave, then blown out in a wide curve that rises at its end.
        t = np.linspace(0, 1, 6)
        sway = np.sin(2 * np.pi * (0.80 * t + 0.21 * (k % 4)))
        p = mass(np.radians(a0 + (a1 - a0) * t + 7 * sway * t**0.6), np.radians(r0 + (r1 - r0) * t), 0.010 * np.sin(np.pi * np.minimum(1.25 * t, 0.7)) + 0.004 * np.cos(4 * t + k) - 0.020 * (t == 0))
        off = (p[-1] - middle) * [1, 0, 1]
        off /= np.linalg.norm(off)
        side = np.array([-off[2], 0, off[0]]) * blown
        rise = 0.045 * np.sin(2.4 * k)
        loose = [(0.24, 0.12, -0.24), (0.46, 0.38, -0.38), (0.68, 0.72, -0.38 + rise), (0.84, 1.04, -0.24 + 2 * rise)]
        p, t = curl(eased(spline(np.array([*p, *(p[-1] + out * (off * a + side * b + [0, c, 0]) for a, b, c in loose)]), 30), 14), 10 if out > 0.12 else 8 if w > 0.025 else 7)
        strand(g, p, w * np.interp(t, *TAPER), 3, p[2] - middle)
    for path, w in OVER:
        a, rise, lift = np.array(path, float).T
        p, t = curl(mass(np.radians(a), np.radians(rise), lift), 6)
        strand(g, p, w * np.interp(t, [0, 0.2, 0.55, 0.8, 0.95], [0.35, 1.10, 1.10, 0.66, 0.24]), 3, p[1] - middle)
    nape(g)
    # The chest holds the long locks' ends: they move against the rest.
    unseen([p for p in g.pieces if p["name"] in ("head", "ear", "liner", "shell", "lock") and not p["weights"][:, lofts.P["torso"]].any()], "head")


# ---------------------------------------------------------------- hoodie

AXIS = np.array([  # x, y, z, half width, half depth: hem to neck, leaning back
    (0.016, 0.632, 0, 0.178, 0.128), (0.020, 0.654, 0, 0.178, 0.127), (0.028, 0.676, 0, 0.175, 0.124), (0.040, 0.714, 0, 0.172, 0.120), (0.048, 0.752, 0, 0.167, 0.114), (0.046, 0.800, 0, 0.155, 0.109), (0.032, 0.850, 0, 0.138, 0.101), (0.008, 0.900, 0, 0.136, 0.100),
    (-0.022, 0.955, 0, 0.142, 0.101), (-0.050, 1.005, 0, 0.146, 0.096), (-0.072, 1.050, 0, 0.128, 0.084), (-0.088, 1.086, 0, 0.096, 0.070), (-0.096, 1.105, 0, 0.074, 0.060),
])
_fine = spline(AXIS, 81)
_round = 72
_trunk = tube(_fine, _round, (0, 0, -1.0), power=2.25)
AHEAD = int(np.argmax(_trunk[20, :, 0]))
_way = 1 if _trunk[20, (AHEAD + 9) % _round, 2] > 0 else -1


# The hoodie reaches lower than the picture's camera has it: heights in the picture's hoodie and here.
DRAWN, WORN = (0.674, 0.722, 0.850, 1.4), (0.632, 0.674, 0.850, 1.4)


def trunk(turn, y, off=0.0):
    """Hoodie surface: turn 0 ahead, positive to her right, at the height y of its axis."""
    turn, y = np.broadcast_arrays(np.asarray(turn, float), np.asarray(y, float))
    k = (AHEAD + _way * turn / (2 * np.pi) * _round) % _round
    i = np.clip(np.interp(y, _fine[:, 1], np.arange(81)), 0, 79.999)
    a, b, u, v = k.astype(int) % _round, i.astype(int), (k - np.floor(k))[..., None], (i - np.floor(i))[..., None]
    p = (_trunk[b, a] * (1 - u) + _trunk[b, (a + 1) % _round] * u) * (1 - v) + (_trunk[b + 1, a] * (1 - u) + _trunk[b + 1, (a + 1) % _round] * u) * v
    middle = np.stack([np.interp(i, np.arange(81), _fine[:, m]) for m in range(3)], -1)
    out = p - middle
    out /= np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-9)
    # The pouch hangs full.
    pouch = 0.016 * np.exp(-((turn / 0.75) ** 4) - ((y - 0.757) / 0.050) ** 2)
    return p + out * (np.asarray(off) + pouch)[..., None]


def torso_weights(p):
    c = smooth(0.68, 0.86, p[..., 1])
    ride = 0.44 * smooth(0.76, 0.65, p[..., 1])  # Below a half: the hoodie stays the trunk's for what lays her on the road.
    right = smooth(-0.09, 0.09, p[..., 2])
    return {"torso": c * (1 - ride), "hip": (1 - c) * (1 - ride), "legR": ride * right, "legL": ride * (1 - right)}


def hoodie(g, lod):
    n = (22, 8, 6)[lod]
    turn = np.arange(n) * 2 * np.pi / n + (np.pi / n if lod == 2 else 0)
    if lod:
        ys = (0.645, 0.72, 0.90, 1.09) if lod == 1 else (0.645, 0.86, 1.10)
        grid = ends(np.array([trunk(turn, y, 0.006 + 0.010 * lod * (y < 0.7)) for y in ys]), False, False)
        g.add("trunk", grid, torso_weights(grid))
        hood(g, lod)
        return
    rows = []
    # A ribbed band round the hips, the cloth bagging over it in a heavy roll.
    for y, off in ((0.632, -0.014), (0.640, 0.001), (0.680, -0.006), (0.668, 0.016), (0.684, 0.036), (0.716, 0.036), (0.776, 0.012), (0.880, 0.001), (1.020, 0.001), (1.080, 0)):
        fold = 0.006 * np.sin(5 * turn + 30 * y) + 0.004 * np.sin(8 * turn - 40 * y + 1)
        if y > 1.05:
            y = y - 0.040 * np.maximum(1 - abs((turn + np.pi) % (2 * np.pi) - np.pi) / 0.50, 0)  # Open in a V at the throat.
        rows.append(trunk(turn, y, off + fold * smooth(0.012, 0.034, off + (y > 0.74)) * smooth(1.05, 0.98, y)))
    rows = np.array(rows)
    g.add("trunk", rows, torso_weights(rows))
    p = g.pieces[-1]
    q = p["grid"].reshape(-1, 3)
    p["faces"] = p["faces"][~((q[:, 1] > 0.965) & (q[:, 0] < -0.09) & (abs(q[:, 2]) < 0.12))[p["faces"]].all(1)]  # Under the hood.
    inner = np.array([rows[0], trunk(turn, 0.690, -0.024)])[:, ::2]
    g.add("lining", inner, torso_weights(inner), inside=True)
    hood(g, lod)
    strings(g)


# The hood's rim round the neck by angle (0 ahead): x, y, half width at that angle.
RIM = np.array([(0, -0.004, 1.058, 0.0), (20, -0.016, 1.084, 0.036), (45, -0.040, 1.132, 0.076), (75, -0.082, 1.172, 0.104), (105, -0.132, 1.194, 0.114), (140, -0.188, 1.196, 0.086), (180, -0.216, 1.188, 0.0)])


def rim(a):
    k = np.degrees(abs((a + np.pi) % (2 * np.pi) - np.pi))
    x, y, z = (np.interp(k, RIM[:, 0], RIM[:, j]) for j in (1, 2, 3))
    out = np.stack([np.interp(k, [0, 40, 90, 140, 180], [0.75, 0.55, -0.05, -0.75, -1.0]), np.zeros_like(k), np.sin(a)], -1)
    return np.stack([x, y, z * np.sign(np.sin(a))], -1), out / np.linalg.norm(out, axis=-1, keepdims=True), k


def hood(g, lod):
    """The hood lies round her neck in two thick rolls and hangs as a sack behind."""
    n = (20, 6, 6)[lod]
    a = np.arange(n) * 2 * np.pi / n
    edge, out, k = rim(a)
    thick = np.interp(k, [0, 25, 70, 180], [0.45, 0.8, 1.0, 0.85])[:, None]
    up = np.array([0, 1.0, 0])
    # out from the rim and up, in metres, for a full roll
    profile = [(0.004, -0.060), (0.000, -0.012), (0.013, 0.010), (0.036, 0.005), (0.052, -0.029), (0.072, -0.042), (0.086, -0.074), (0.080, -0.128)]
    if lod:
        profile = [profile[k] for k in ((0, 2, 7) if lod == 1 else (2, 7))]
    grid = np.array([edge + out * u * thick + up * v * thick for u, v in profile])
    # Behind, the outer roll runs down into the hanging hood.
    grid[-1] += smooth(95, 150, k)[:, None] * np.array([0.045, -0.015 if lod < 2 else 0, 0])
    grid[-3:-1] += np.array([0, -0.024, 0]) * smooth(120, 175, k)[:, None] * (lod == 0)
    if lod < 2:
        # Its lining runs down to the neck: nobody looks in behind it.
        # In front it dives under the throat, which bows forward when she howls.
        grid = np.array([np.column_stack([-0.086 + 0.040 * np.cos(a), 1.062 - 0.060 * smooth(0.0, 0.8, np.cos(a)), 0.040 * np.sin(a)]), *grid])
        profile = [(0, 0), *profile]
    if lod == 0:
        grid[3:8] += (0.0035 * np.sin(5 * a + np.arange(5)[:, None] * 1.4))[:, :, None] * out
    share = smooth(0.02, 0.09, np.array([p[0] for p in profile]))[:, None] * np.ones(n)
    g.add("hood", grid, {"torso": 1}, away=[-0.095, 1.10, 0] if lod == 2 else None)
    if lod == 2:
        return
    m = (12, 4)[lod]
    c, s = oval(m, 2.2)
    rows = [(-0.205, 1.125, 0.076, 0.146), (-0.206, 1.080, 0.086, 0.154), (-0.182, 0.995, 0.074, 0.126), (-0.150, 0.905, 0.036, 0.046)]
    rows = rows if not lod else [rows[0], rows[3]]
    # It hangs in folds round a seam down its middle.
    fold = 1 + (0.035 * np.cos(4 * np.arctan2(s, -c)) if not lod else 0)
    g.add("sack", ends(np.array([np.column_stack([x + c * d * fold, np.full(m, y) + 0.02 * c, s * w]) for x, y, d, w in rows]), False, True), {"torso": 1})


def strings(g):
    """Two cords from the hood with metal tips, and the thin chain between its edges."""
    for path in ([(404, 432), (425, 480), (448, 545), (466, 600), (476, 640)], [(492, 424), (510, 470), (528, 530), (541, 585), (549, 638)]):
        p = np.array([on_trunk(*q, 0.012) for q in path])
        edge, out, _ = rim(np.array([0.60 * np.sign(p[0, 2])]))
        p[0] = 0.55 * p[0] + 0.45 * (edge[0] + out[0] * 0.020 - [0, 0.012, 0])  # Beside the open throat.
        g.add("string", rope(p, [0.0070, 0.0066, 0.0066, 0.0066, 0.0068], 3), {"torso": 1})
    p = np.array([on_trunk(*q, lift) for *q, lift in ((396, 428, 0.018), (415, 438, 0.015), (440, 439, 0.015), (460, 429, 0.015), (478, 409, 0.018))])
    for k in (0, -1):  # Out of the hood on both sides.
        edge, out, _ = rim(np.array([0.72 * np.sign(p[k, 2] - p[2, 2])]))
        p[k] = 0.35 * p[k] + 0.65 * (edge[0] + out[0] * 0.018 + [0.004, 0.004, 0])
    # Link by link: one lies flat on her, the next stands on its edge.
    links = rope(spline(p, 13), np.where(np.arange(13) % 2, 0.0078, 0.0026), 4, start=[1, 0, 0])
    for k in range(1, 13, 2):
        ring = links[k]
        links[k] = ring.mean(0) + (ring - ring.mean(0)) * (np.array([0.55, 1.25, 0.55, 1.25]) if k % 4 == 1 else np.array([1.10, 0.62, 1.10, 0.62]))[:, None]
    g.add("chain", links, {"torso": 1})
    for p in g.pieces[-3:]:  # Nobody sees the sides that lie on her.
        q = p["grid"].reshape(-1, 3)[p["faces"]]
        way = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        p["faces"] = p["faces"][way[:, 0] > -0.5 * np.linalg.norm(way, axis=1)]


def on_trunk(u, v, lift):
    """The picture point on the front of the hoodie."""
    o, d = ray(u, v, "torso")
    a, y = np.meshgrid(np.linspace(-1.5, 1.5, 121), np.linspace(0.72, 1.10, 96))
    p = trunk(a, y, lift)
    q = p - o
    miss = np.linalg.norm(q - (q @ d)[..., None] * d, axis=-1)
    return p[np.unravel_index(np.argmin(miss), miss.shape)]


# ---------------------------------------------------------------- sleeves, arms, claws

SHOULDER = {s: np.array([-0.040, 1.030, 0.150 * s]) for s in (1, -1)}
CUFF = {s: np.array([0.020, 0.874, 0.446 * s]) for s in (1, -1)}
SLEEVE = np.array([  # x, y, z, half width, half depth
    (-0.066, 1.045, 0.080, 0.072, 0.070), (-0.059, 1.012, 0.142, 0.098, 0.095), (-0.053, 0.987, 0.185, 0.107, 0.106), (-0.045, 0.960, 0.228, 0.105, 0.105), (-0.036, 0.936, 0.275, 0.101, 0.100), (-0.028, 0.924, 0.306, 0.093, 0.092),
    (-0.020, 0.917, 0.326, 0.103, 0.101), (-0.012, 0.911, 0.344, 0.090, 0.089), (-0.006, 0.903, 0.360, 0.095, 0.093), (0.000, 0.897, 0.378, 0.083, 0.082), (0.005, 0.890, 0.394, 0.085, 0.083), (0.010, 0.889, 0.410, 0.050, 0.050),
])
RIB = np.array([(0.006, 0.895, 0.396, 0.060, 0.060), (0.013, 0.884, 0.421, 0.047, 0.047), (0.021, 0.872, 0.450, 0.043, 0.043), (0.017, 0.878, 0.436, 0.031, 0.031)])
# Fingers in the picture: knuckle, middle joint, tip with their lift to the viewer, radius.
FINGERS = {
    1: [((166, 630, -0.004), (154, 609, 0.004), (146, 638, 0.040), 0.0125), ((146, 636, -0.006), (131, 619, 0.004), (124, 645, 0.040), 0.0125), ((136, 650, -0.006), (112, 636, 0.004), (122, 669, 0.036), 0.0120),
        ((136, 666, -0.004), (108, 668, 0.006), (138, 697, 0.028), 0.0110), ((188, 652, 0.004), (221, 658, 0.022), (199, 667, 0.050), 0.0135)],
    -1: [((918, 460, 0.006), (946, 466, 0.014), (966, 488, 0.024), 0.0120), ((925, 455, -0.004), (962, 452, 0.002), (985, 484, 0.016), 0.0120), ((928, 456, -0.016), (972, 446, -0.012), (998, 480, 0.002), 0.0115),
         ((924, 464, -0.026), (962, 462, -0.024), (982, 498, -0.008), 0.0105), ((890, 492, 0.014), (896, 508, 0.030), (906, 514, 0.040), 0.0130)],
}
PALM = {1: ((196, 652, -0.002), (166, 652, -0.004), (146, 648, -0.004)), -1: ((880, 488, 0.0), (904, 474, -0.002), (924, 461, -0.006))}
WRIST = {s: np.array([0.062, 0.798, 0.545 * s]) for s in (1, -1)}


def _mirrored():
    """Her right hand points at the viewer: how far it reaches is taken from the left one."""
    want = facing(*PALM[-1][0][:2], "foreArmL", WRIST[-1]) * [1, 1, -1]
    o, d = ray(*PALM[1][0][:2], "foreArmR")
    return o + d * ((want - o) @ d)


def claw(s, q):
    return facing(q[0], q[1], "foreArm" + SIDE[s], WRIST[s], q[2])


WRIST[1] = _mirrored()


def unit(v):
    return v / np.linalg.norm(v)


def forearm(s):
    """The bare forearm at rest: where it leaves the cuff, along the sleeve, and where the hand begins.
    At rest the two joints stand as they do in most of her clips, so that is where it runs straight."""
    along = unit(CUFF[s] - SLEEVE[7, :3] * [1, 1, s])
    out, root = CUFF[s] + along * 0.022, claw(s, PALM[s][0])
    return along, out, root, unit(root - out)


RAW = {}  # The last ring that stays at each cut.


def halves(g, name, grid, share, at, near, far):
    """A tube in two shells that meet in row `at`. The joint `near` leads the first one, `far` the second."""
    first, second = np.minimum(share[: at + 1], 0.4999), np.maximum(share[at:], 0.5001)
    g.add(name, grid[: at + 1], {near: 1 - first, far: first})
    g.add(name, grid[at:], {near: 1 - second, far: second})
    g.pieces[-1]["goes_on"] = True


def arm(g, s, lod):
    side, flip = SIDE[s], np.array([1, 1, s, 1, 1])
    rows = SLEEVE * flip
    pull = smooth(0.06, 0.22, SLEEVE[:, 2])
    pull[1] = 0.5
    n = (10, 5, 4)[lod]
    if lod:
        keep = [0, 1, 10] if lod == 1 else [0, 1, 9]
        rows, pull = rows[keep], pull[keep]
        rows[-1, 3:] *= 0.86
    grid = tube(rows, n, (1.0, 0, 0), np.pi / n if lod else 0)
    if lod:
        grid, pull = ends(grid, False), np.r_[pull, 1]
        if lod == 2:
            grid[0] += [0, 0, -0.030 * s]  # Well into the trunk.
    else:
        t = np.arange(n) * 2 * np.pi / n
        for i in range(1, len(grid) - 1):
            grid[i] += (grid[i] - grid[i].mean(0)) * (0.030 * np.sin(3 * t + 1.6 * i + s) + 0.022 * np.sin(5 * t - i))[:, None]
            # The pushed-up folds lie aslant.
            grid[i] += np.outer(0.010 * np.sin(t + 0.7 * i) * (i > 4), [0.1, -0.35, 0.9 * s])
    # A shell of its own on each side of every cut, so that a lost limb goes cleanly.
    RAW["arm" + side] = grid[1]
    halves(g, "sleeve", grid, pull, 1, "torso", "arm" + side)
    if not lod:
        g.add("rib", tube(RIB * flip, n, (1.0, 0, 0)), {"arm" + side: 1})
    along, out, root, way = forearm(s)
    index, small = claw(s, FINGERS[s][0][0]), claw(s, FINGERS[s][3][0])
    across = index - small
    # Centre, direction and radius of each ring: a mitre at the cut in the cuff, a round heel behind the hand.
    rows = [(CUFF[s] - along * 0.03, along, 0.030), (out, unit(along + way), 0.0315), (out * 0.68 + root * 0.32, way, 0.0300), (out * 0.34 + root * 0.66, way, 0.0280), (root, way, 0.0270), (root + way * 0.016, way, 0.0170)]
    fore = np.array([0, 0, 0.25, 0.5, 1, 1])
    wrist = 3
    if lod:
        rows, fore, wrist = [(p, d, r * 1.15) for p, d, r in (rows[0], rows[1], rows[3], rows[4])], fore[[0, 1, 3, 4]], 2
        rows[0] = (SLEEVE[8, :3] * [1, 1, s], along, rows[0][2])  # Up into the sleeve.
    n = (8, 4, 3)[lod]
    grid = np.array([tube([(*(p - d), r, r * 0.94), (*(p + d), r, r * 0.94)], n, across, np.pi / 4).mean(0) for p, d, r in rows])
    if lod == 2:
        grid[-1] = tube([(*root, 0.046, 0.016), (*(claw(s, PALM[s][2]) * 1.35 - root * 0.35), 0.046, 0.016)], n, across, np.pi / 4)[1]
    RAW["foreArm" + side], RAW["hand" + side] = grid[1], grid[wrist]
    g.add("arm", grid[:2], {"arm" + side: 1})
    rest = ends(grid[1:], False) if not lod else grid[1:]
    halves(g, "arm", rest, np.r_[fore[1:], [1] * (len(rest) - len(grid) + 1)], wrist - 1, "arm" + side, "foreArm" + side)
    g.pieces[-2]["goes_on"] = True
    first = len(g.pieces)
    hand(g, s, lod, across)
    if not lod:
        unseen(g.pieces[first:], "hand" + side)


def hand(g, s, lod, across):
    joint = {"foreArm" + SIDE[s]: 1}
    root, middle, top = (claw(s, q) for q in PALM[s])
    if lod == 2:
        return  # The arm runs out in a flat claw.
    if lod:
        if lod == 1:
            g.add("hand", ends(tube([(*root, 0.028, 0.024), (*top, 0.040, 0.020)], 4, across, np.pi / 4), False, False), joint)
        for k in (0, 1, 3, 4) if lod == 1 else (1,):
            a, b, c, r = FINGERS[s][k]
            a, b, c = (claw(s, q) for q in (a, b, c))
            foot = a * 1.1 - b * 0.1 if lod == 1 else a * 0.4 + top * 0.6
            ring = tube([(*foot, 1, 1), (*b, 1, 1)], 3, across)[0]
            at = ring.mean(0)
            g.add("finger", np.array([at + (ring - at) * r * (1.7 if lod == 1 else 2.8), np.repeat([b * 0.4 + c * 0.6 + (b - a) * 0.2], 3, 0)]), joint)
        return
    wide = np.linalg.norm(across) / 2
    rows = [(*(root * 1.3 - middle * 0.3), 0.0265, 0.025), (*root, 0.029, 0.024), (*middle, wide * 1.10, 0.022), (*(middle * 0.35 + top * 0.65), wide * 1.24, 0.0185), (*(top * 1.12 - middle * 0.12), wide * 1.16, 0.013)]
    g.add("hand", ends(tube(rows, 8, across, power=2.3), False), joint)
    for a, b, c, r in FINGERS[s]:
        a, b, c = (claw(s, q) for q in (a, b, c))
        path = spline([a, b, c], 5)
        grid = rope(path, r * np.array([1.08, 0.96, 1.08, 0.94, 0.74]), 5, last=False, start=across)
        end = grid[-1].mean(0)
        on = end - grid[-2].mean(0)
        g.add("finger", np.array([*grid, np.repeat([end + on / np.linalg.norm(on) * r * 0.75], 5, 0)]), joint)


# ---------------------------------------------------------------- shorts, bare legs

LEG = np.array([  # x, y, z, half depth, half width
    (0.006, 0.650, 0.088, 0.078, 0.072), (0.002, 0.590, 0.112, 0.083, 0.079), (-0.004, 0.530, 0.140, 0.075, 0.070), (-0.008, 0.470, 0.168, 0.065, 0.061), (-0.004, 0.415, 0.195, 0.057, 0.054), (0.003, 0.370, 0.217, 0.054, 0.051),
    (0.002, 0.330, 0.240, 0.050, 0.047), (-0.010, 0.290, 0.266, 0.049, 0.045), (-0.020, 0.250, 0.294, 0.044, 0.041), (-0.026, 0.205, 0.322, 0.036, 0.034), (-0.022, 0.160, 0.340, 0.034, 0.032),
])
SHORT = np.array([(0.030, 0.700, 0.068, 0.084, 0.070), (0.010, 0.626, 0.093, 0.098, 0.087), (0.007, 0.598, 0.106, 0.101, 0.090), (0.004, 0.566, 0.121, 0.104, 0.093)])


def leg(g, s, lod):
    side, flip = SIDE[s], np.array([1, 1, s, 1, 1])
    y = LEG[:, 1]
    hip, low, foot = 0.45 * smooth(0.54, 0.66, y), smooth(0.420, 0.285, y), smooth(0.25, 0.18, y)
    rows = LEG * flip
    if lod:
        keep = [0, 5, 10]
        rows, hip, low, foot = rows[keep], hip[keep], low[keep], foot[keep]
        rows[:, 3:] *= 1.1
        rows[-1, :3] += [0.010, -0.050, 0.008 * s]  # Deep in the shoe.
        rows[-1, 3:] *= 1.15
    n = (10, 5, 4)[lod]
    grid = tube(rows, n, (1.0, 0, 0), np.pi / n if lod else 0)
    if not lod:
        # Knee cap and calf.
        t = grid - grid.mean(1, keepdims=True)
        grid += t * (0.17 * np.exp(-(((y - 0.352) / 0.034) ** 2))[:, None] * smooth(0.02, 0.045, t[:, :, 0]) + 0.17 * np.exp(-(((y - 0.285) / 0.04) ** 2))[:, None] * smooth(-0.015, -0.04, t[:, :, 0]))[:, :, None]
    knee = 1 if lod else 5
    RAW["shin" + side] = grid[knee]
    low[knee] = 0.5
    for part, lead in ((slice(0, knee + 1), np.minimum), (slice(knee, None), np.maximum)):
        bent = lead(low[part], 0.499 if part.start == 0 else 0.501)
        g.add("leg", grid[part], {"hip": hip[part], "leg" + side: (1 - hip[part]) * (1 - bent), "shin" + side: bent * (1 - foot[part]), "foot" + side: bent * foot[part]})
    g.pieces[-1]["goes_on"] = True
    n = (16, 5, 4)[lod]
    rows = SHORT * flip
    ride = np.array([0.85, 0.50, 0.32, 0.12])
    if lod:
        keep = [0, 1, 3] if lod == 1 else [0, 3]
        rows, ride = rows[keep], ride[keep]
    grid = tube(rows, n, (1.0, 0, 0), np.pi / n if lod else 0, power=2.2)
    a = np.arange(n) * 2 * np.pi / n
    weigh = lambda r: {"hip": r, "leg" + side: 1 - r}
    if not lod:
        # Cut off short: higher outside, the cloth standing off the leg.
        outward = (grid[-1, :, 2] - rows[-1, 2]) * s
        grid[-1, :, 1] += 0.13 * outward + 0.006 * np.sin(3 * a + s)
        grid[-1] += (grid[-1] - grid[-1].mean(0)) * (0.05 * np.sin(4 * a))[:, None]
    if lod == 2:
        RAW["leg" + side] = tube(SHORT[[1, 3]] * flip, 4, (1.0, 0, 0))[0]
        g.add("short", grid, weigh(ride * 0.5))
    else:
        RAW["leg" + side] = grid[1]
        halves(g, "short", grid, 1 - ride, 1, "hip", "leg" + side)
    if not lod:
        inner = np.array([grid[-1], rows[1, :3] + (grid[1] - rows[1, :3]) * 0.86])[:, ::2]
        g.add("lining", inner, weigh(ride[[3, 1]]), inside=True)
        m = 50
        b = np.arange(m) * 2 * np.pi / m
        at = lambda ring: np.array([np.interp(b, np.r_[a, 2 * np.pi], np.r_[ring[:, k], ring[0, k]]) for k in range(3)]).T
        hem, over = at(grid[-1]), at(grid[-2])
        down = (hem - over) / np.linalg.norm(hem - over, axis=1)[:, None]
        away = hem - hem.mean(0)
        away /= np.linalg.norm(away, axis=1)[:, None]
        # Threads of every length, leaning this way and that, with gaps up to the cloth between them.
        k = np.arange(m)
        drop = 0.004 + 0.024 * np.random.default_rng(5 + s).random(m) ** 1.6
        lean = (np.roll(hem, -1, 0) - np.roll(hem, 1, 0)) * (1.1 * np.sin(k * 3.7 + s))[:, None]
        top = hem - down * 0.004 + away * 0.004
        fringe = np.array([top, np.where((k % 2)[:, None], hem + down * drop[:, None] + away * (0.004 + 0.004 * np.sin(k * 1.9))[:, None] + lean, top)])
        g.add("fray", fringe, weigh(np.array([0.10, 0.10])), away=hem.mean(0))
    first = len(g.pieces)
    shoe(g, s, lod)
    if not lod:
        unseen(g.pieces[first:], "foot" + side)


def seat(g, lod):
    if lod:
        ring = lambda y, x, d, w: np.array([[x + d, y, w], [x - d, y, w], [x - d, y, -w], [x + d, y, -w]])
        g.add("seat", np.array([ring(0.560, 0.010, 0.03, 0.02), ring(0.720, 0.040, 0.085, 0.120)]), {"hip": 1})
        return
    a = np.arange(12) * 2 * np.pi / 12
    c, s = np.cos(a), np.sin(a)
    rows = [(0.008, 0.582, 0.050, 0.030), (0.010, 0.604, 0.084, 0.040), (0.010, 0.628, 0.097, 0.092), (0.030, 0.698, 0.088, 0.130)]
    g.add("seat", ends(np.array([np.column_stack([x + c * d, np.full(12, y), s * w]) for x, y, d, w in rows]), True, False), {"hip": 1})


# ---------------------------------------------------------------- high-top shoes

FOOT, SPLAY = {s: np.array([0.0, 0.0, 0.354 * s]) for s in (1, -1)}, {1: 0.13, -1: -0.13}
ROUND = {"shoe": 14, "sole": 12}


def shoe(g, s, lod):
    side, a = SIDE[s], SPLAY[s]
    ahead, across = np.array([np.cos(a), 0, np.sin(a)]), np.array([-np.sin(a), 0, np.cos(a)])

    def ring(n, y, back, toe, half, lift=0.0, start=0.0, heel=0.0, inward=0.0):
        c, z = oval(n, 2.5, start)
        along = (toe + back) / 2 + c * (toe - back) / 2
        width = half * (0.86 + 0.22 * smooth(-0.04, 0.10, along))
        q = FOOT[s] + np.multiply.outer(along, ahead) + np.multiply.outer(z * width - inward * s, across)
        q[:, 1] = y + lift * smooth(-0.1, 1, c) + heel * smooth(-0.3, -1, c)
        return q

    joint = {"foot" + side: 1}
    if lod:
        n = 5 if lod == 1 else 4
        k = np.pi / n
        rows = [ring(n, 0, -0.112, 0.190, 0.080, start=k), ring(n, 0.105, -0.112, 0.180, 0.076, start=k), ring(n, 0.235, -0.110, 0.045, 0.060, start=k, heel=0.03, inward=0.010)]
        g.add("shoe", ends(np.array(rows if lod == 1 else [rows[0], ring(n, 0.20, -0.112, 0.095, 0.066, start=k, inward=0.012)]), True, lod == 1), joint)
        return
    n = 12
    sole = [ring(n, 0.0, -0.104, 0.174, 0.068, 0.008), ring(n, 0.022, -0.112, 0.187, 0.077, 0.004), ring(n, 0.052, -0.106, 0.180, 0.072, 0.002)]
    g.add("sole", ends(np.array(sole), True, False), joint)
    n = 14
    upper = [
        ring(n, 0.044, -0.106, 0.178, 0.072), ring(n, 0.108, -0.105, 0.164, 0.071, 0.014), ring(n, 0.134, -0.101, 0.124, 0.064, 0.020, inward=0.003), ring(n, 0.162, -0.097, 0.086, 0.056, 0.022, inward=0.008),
        ring(n, 0.194, -0.096, 0.060, 0.053, 0.018, inward=0.008), ring(n, 0.222, -0.100, 0.046, 0.056, 0.012, heel=0.018, inward=0.010), ring(n, 0.236, -0.106, 0.042, 0.059, 0.010, heel=0.034, inward=0.010),
        ring(n, 0.206, -0.082, 0.026, 0.042, 0.004, heel=0.010, inward=0.010),
    ]
    g.add("shoe", np.array(upper), joint)
    top = lambda y, z, off=0.0: FOOT[s] + ahead * (np.interp(y, [0.12, 0.150, 0.18, 0.21, 0.27], [0.150, 0.106, 0.076, 0.058, 0.050]) + off) + across * (z - s * np.interp(y, [0.13, 0.23], [0.002, 0.010])) + np.array([0, y, 0])
    u, v = oval(5, 2.6)
    rings = [top(y, 0, off) + np.multiply.outer(u * w, across) + np.multiply.outer(v * d, ahead * 0.8 + [0, 0.6, 0]) for y, w, d, off in ((0.180, 0.030, 0.014, 0.004), (0.232, 0.036, 0.015, 0.002), (0.268, 0.030, 0.010, 0.006))]
    g.add("tongue", ends(np.array(rings), False), joint)
    # Laces cross the instep and end in a bow.
    for i, y in enumerate((0.158, 0.192)):
        for k in (-1, 1):
            g.add("lace", rope([top(y + 0.006, -0.031 * k, 0.006), top(y + 0.016, 0, 0.018 + 0.002 * k), top(y + 0.024, 0.031 * k, 0.006)], [0.0055] * 3, 3, last=False, start=ahead * 0.8 + [0, 0.6, 0]), joint)
            # Its flat side lies on the shoe.
            p = g.pieces[-1]
            q = p["grid"].reshape(-1, 3)[p["faces"]]
            p["faces"] = p["faces"][np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]) @ (ahead * 0.8 + [0, 0.6, 0]) > 0]
    c = top(0.226, 0.0, 0.022)
    for k in (-1, 1):
        at = lambda z, y, x: c + across * z * k + [0, y, 0] + ahead * x
        g.add("lace", rope(spline([at(0, 0, 0), at(0.018, 0.014, 0.010), at(0.038, 0.008, 0.018), at(0.038, -0.010, 0.020), at(0.018, -0.010, 0.012), at(0.002, -0.003, 0.006)], 6), [0.0050] * 6, 3, last=False), joint)
        g.add("lace", rope([at(0.002, -0.002, 0.006), at(0.012, -0.020, 0.024), at(0.017 + 0.004 * k, -0.040, 0.032), at(0.026 + 0.006 * k, -0.054, 0.046)], [0.0050, 0.0048, 0.0046, 0.0040], 3), joint)


# ---------------------------------------------------------------- inside


def neck(g, lod):
    n = (10, 4, 3)[lod]
    c, s = oval(n)
    rows = [(-0.070, 1.030, 0.075, 0.085), (-0.082, 1.070, 0.058, 0.062), (-0.092, 1.105, 0.046, 0.046), (-0.105, 1.145, 0.042, 0.041), (-0.122, 1.185, 0.045, 0.044), (-0.136, 1.215, 0.050, 0.050)]
    up = np.array([0, 0.03, 0.50, 0.75, 0.95, 1])  # Half at the cut: only there do both shells share a ring.
    if lod:
        rows, up = [rows[1], rows[2], rows[-1]], up[[1, 2, -1]]
    cut = 1 if lod else 2
    grid = np.array([np.column_stack([x + c * a, np.full(n, y) + 0.3 * c * a, HEAD[2] * smooth(1.08, 1.16, y) + s * b]) for x, y, a, b in rows])
    RAW["head"] = grid[cut]
    if lod == 2:
        g.add("neck", grid[cut:], {"head": 1})  # The hood hides the rest.
    else:
        g.add("neck", grid[: cut + 1], {"torso": 1 - up[: cut + 1] * 0.998, "head": up[: cut + 1] * 0.998})
        # The upper shell goes with the head when it is cut off, but the chest holds its foot: neither a howl nor the
        # face shader, which tilts what the head leads, pulls it out of the collar.
        over = grid[cut - (lod == 0) :].copy()
        over[0] = over[0].mean(0) + (over[0] - over[0].mean(0)) * 1.01
        lead = np.r_[[0.04] * (lod == 0), np.maximum(up[cut:], 0.501)]
        g.add("neck", over, {"torso": 1 - lead, "head": lead})
        g.pieces[-1]["owner"] = "head"
        g.pieces[-1]["goes_on"] = True


CAPS = ["head", "armL", "armR", "foreArmL", "foreArmR", "legL", "legR", "shinL", "shinR", "handL", "handR"]  # crowdParts.ts capNames


def stumps(lod):
    """Raw ends of what is cut, for the exporter: a torn dark rim, wet flesh, and a splintered bone standing out of it."""
    sculpt(lod)
    out = {}

    def raw(name, way, joints, bone=0.30, bulge=0.010, corners=5):
        ring, way = RAW[name], unit(np.asarray(way, float))
        big = lod == 1 and name[:3] in ("arm", "leg")
        n = (corners, 5 if big else 3 if name.startswith("hand") else 4, 3)[lod]
        middle = ring.mean(0)
        at = np.linspace(0, len(ring), n, endpoint=False)
        i = at.astype(int)
        edge = ring[i] + (ring[(i + 1) % len(ring)] - ring[i]) * (at - i)[:, None]
        # Fewer corners than the limb: a little wider, so that no gap opens between them.
        edge = middle + (edge - middle) * (1.0 + 0.10 * (n < len(ring)))
        if np.cross(edge[1] - edge[0], edge[2] - edge[0]) @ way < 0:
            edge = edge[::-1]
        inner = lambda k, up, jag=0.0: middle + (edge - middle) * k + np.outer(up + jag * (np.arange(n) % 2), way)
        rings, colors = [edge, inner(0.62, bulge, 0.006), inner(bone, bulge + 0.014, 0.012)], [[(0.13, 0.006, 0.008)], [(0.46, 0.020, 0.022), (0.27, 0.010, 0.013)], [(0.60, 0.36, 0.20), (0.36, 0.10, 0.06)]]
        if name[:3] in ("arm", "leg") and not lod:
            # Shoulder and thigh, under torn cloth: ragged skin, wet flesh sunk round a broken bone.
            rings = [edge, inner(0.80, 0.022, 0.018), inner(0.50, 0.036, -0.010), inner(0.23, 0.022), inner(0.17, 0.056, 0.014)]
            colors = [[(0.055, 0.012, 0.014)], [(0.30, 0.020, 0.018), (0.42, 0.19, 0.11)], [(0.40, 0.018, 0.020), (0.24, 0.008, 0.011)], [(0.10, 0.004, 0.006)], [(0.66, 0.48, 0.30), (0.52, 0.30, 0.17)]]
        if name.startswith("arm") and not lod:
            rings, colors = [rings[k] for k in (0, 1, 3, 4)], [colors[k] for k in (0, 1, 3, 4)]
        elif big:
            rings = [edge, middle[None] + way * bulge * 1.6]
            colors = [[(0.028, 0.004, 0.005), (0.085, 0.007, 0.009)], [(0.60, 0.13, 0.085)]]
        elif lod == 1:
            rings, colors = [edge, middle[None] + way * bulge * 1.4], [[(0.16, 0.007, 0.009)], [(0.50, 0.050, 0.040)]]
        elif lod == 2:
            rings, colors = [edge + way * bulge], [[(0.26, 0.014, 0.014)]]
        # The exporter knows seven meshes: a hand's end lies in the forearm's, a shin's in the thigh's.
        home = name.replace("hand", "foreArm").replace("shin", "leg")
        out.setdefault(home, []).append(dict(code=CAPS.index(name), rings=[np.asarray(r).tolist() for r in rings], colors=colors, joints=joints))

    raw("head", (-0.3, 1, 0), {"torso": 0.51, "head": 0.49})
    for s in (-1, 1):
        k = SIDE[s]
        raw("arm" + k, (0.05, -0.45, 1.0 * s), {"torso": 0.51, "arm" + k: 0.49}, 0.22, 0.014, 7)
        along, _, _, way = forearm(s)
        raw("foreArm" + k, along + way, {"arm" + k: 1}, 0.34)
        raw("hand" + k, way, {"arm" + k: 0.51, "foreArm" + k: 0.49}, 0.38, 0.006)
        raw("leg" + k, (0, -0.9, 0.42 * s), {"hip": 0.51, "leg" + k: 0.49}, 0.22, 0.034, 8)
        raw("shin" + k, (0.05, -0.88, 0.44 * s), {"leg" + k: 0.51, "shin" + k: 0.49}, 0.34)
    return out


def sculpt(lod, raw=False):
    lofts.DENSITY = dict(DENSITY)
    if lod:
        lofts.DENSITY.update(head=4.4 if lod == 1 else 5.0, shoe=1.4)
    g = lofts.Body()
    head(g, lod)
    hair(g, lod)
    neck(g, lod)
    hoodie(g, lod)
    seat(g, lod)
    for s in (-1, 1):
        arm(g, s, lod)
        leg(g, s, lod)
    return g if raw else joined(g, lofts.assemble(g))


def owners(lod):
    """The joint each point is cut off with: mostly the one that leads it."""
    g = sculpt(lod, raw=True)
    made = lofts.assemble(g)
    lead = made[3].argmax(1)
    for k, p in enumerate(g.pieces):
        if "owner" in p:
            lead[made[6] == k] = lofts.P[p["owner"]]
    return lead.tolist()


def joined(g, made):
    """Shells that go on from the one before count as one piece for paint and light."""
    points, faces, uv, weights, names, grid, number = made
    grid, number = grid.copy(), number.copy()
    long = [np.linalg.norm(np.diff(p["grid"], axis=0), axis=2).mean(1).sum() for p in g.pieces]
    i = 0
    while i < len(g.pieces):
        j = i + 1
        while j < len(g.pieces) and g.pieces[j].get("goes_on"):
            j += 1
        start = np.r_[0, np.cumsum(long[i:j])] / sum(long[i:j])
        for k in range(i, j) if j > i + 1 else ():
            rows = made[6] == k
            grid[rows, 1] = start[k - i] + grid[rows, 1] * (start[k - i + 1] - start[k - i])
            number[rows] = i
        i = j
    return points, faces, uv, weights, names, grid, np.unique(number, return_inverse=True)[1]
