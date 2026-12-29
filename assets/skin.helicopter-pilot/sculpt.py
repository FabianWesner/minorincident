"""Low-poly body of the helicopter pilot: white flight helmet, amber goggles, mic boom, olive suit,
parachute harness, cargo trousers and laced boots.

Same painting pixels and loft helpers as the living firefighter (1024 x 1536 front view: x to the
viewer's right, y down, d towards the viewer). Run through paint.py with the 3dpipeline Python.
"""

from pathlib import Path
import importlib.util
import sys

import numpy as np
from scipy.interpolate import PchipInterpolator


def load(name, path):
    if name not in sys.modules:
        spec = importlib.util.spec_from_file_location(name, path)
        sys.modules[name] = module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    return sys.modules[name]


ff = load("ff_sculpt", Path(__file__).with_name("suit_sculpt.py"))
spline, column, branch, oval, shell, blob, pick = ff.spline, ff.column, ff.branch, ff.oval, ff.shell, ff.blob, ff.pick
MID, SOLE, TALL, FACE_D = ff.MID, ff.SOLE, ff.TALL, ff.FACE_D

# A short, stout flight suit: sloping shoulders, a soft roll over the waist belt, hips narrower than the blouse.
# y, half width, front depth, back depth.
ff.TORSO = [
    (892, 148, 84, -88), (870, 178, 102, -104), (846, 184, 110, -112), (800, 170, 104, -106), (778, 174, 110, -112),
    (752, 186, 125, -122), (715, 186, 125, -122), (640, 189, 122, -118), (560, 198, 124, -116), (504, 190, 116, -112),
    (470, 174, 102, -106), (442, 152, 86, -95), (414, 114, 68, -78), (392, 80, 52, -62),
]
# x, y, d, half width, half depth: shoulder down to the gathered end, then the sewn cuff band.
ff.SLEEVE = [
    (444, 506, -8, 12, 20), (420, 499, -8, 31, 44), (380, 512, -8, 45, 55), (338, 544, -8, 53, 59), (308, 592, -8, 55, 57),
    (287, 632, -8, 61, 62), (267, 664, -6, 52, 54), (247, 695, -4, 58, 59), (232, 720, -2, 53, 54),
]
CUFF = [(233, 710, -2, 44, 44), (228, 726, -1, 56, 57), (214, 764, 0, 52, 52), (212, 769, 0, 35, 35)]
TRUNK = ("jacket", "strap", "chest", "belt", "buckle", "pouch", "collar", "lapel", "knit", "pack", "loop")
ff.TRUNK = TRUNK
# How the last sculpted level repeats itself: faces of one side, and the vertex step to the other.
TWIN = {}

# Trousers bloused over the boot tops.
LEG = [
    (1324, 304, 416, 56, -8), (1310, 277, 440, 80, -8), (1286, 262, 456, 92, -8), (1258, 264, 455, 92, -8), (1222, 279, 446, 80, -8),
    (1176, 292, 452, 73, -6), (1122, 300, 470, 85, 4), (1070, 306, 480, 82, 1), (1010, 306, 496, 83, 0), (950, 310, 517, 89, 0),
    (884, 328, 524, 90, -2), (812, 388, 508, 56, -2),
]


def half(rows, n, power=2.5):
    """One side of an upright tube, seam in front and behind. Rows run bottom to top: y, half width, half depth, centre depth."""
    t = np.pi + np.linspace(0, np.pi, n + 1)
    s, c = np.sin(t), np.cos(t)
    k = 2 / power
    return [np.column_stack([MID + np.sign(s) * abs(s) ** k * w, np.full(n + 1, y), d + np.sign(c) * abs(c) ** k * h]) for y, w, h, d in rows]


def legs(g):
    g.loft("leg", column(pick(LEG, g, (0, 2, 4, 6, 7, 9, 11), (0, 2, 7, 11)), g.limb + 2 * (g.lod == 0), 2.3), (g.lod == 0, False))
    if g.lod:
        return
    rows = LEG[2:]
    at = shell(column(rows, 64, 2.3))
    ys = [r[0] for r in rows][::-1]
    down = lambda u, y: at(u, float(np.interp(y, ys, range(len(rows))[::-1])))
    g.core = lambda p: np.array([390, p[1], 0])
    # Big cargo pocket on the outer thigh with its buttoned flap.
    g.relief("pocket", down, (-0.36, -0.08), (984, 1122), 11, (3, 3), 0.92, 9)
    g.relief("flap", down, (-0.375, -0.065), (956, 1014), 19, (3, 1), 0.95, 3)


def boots(g):
    n = [14, 6, 5][g.lod]
    # Chunky toe caps on a thick lug sole. The short shaft stays inside the trouser blousing.
    sole = [(86, -112, 190, 1495), (100, -126, 208, 1485), (101, -127, 210, 1464), (95, -121, 203, 1450), (80, -106, 182, 1446)]
    if g.lod == 0:
        # Between the lugs the rubber stands back.
        sole = [(90, -116, 198, 1488), (92, -118, 201, 1472), (102, -128, 211, 1468), (97, -123, 205, 1449), (82, -108, 184, 1446)]
    upper = [
        (86, -112, 192, 1462), (92, -116, 198, 1446), (91, -114, 192, 1424), (87, -108, 170, 1404), (80, -100, 128, 1388),
        (70, -90, 84, 1372), (60, -76, 58, 1348), (54, -70, 46, 1292),
    ]
    g.loft("sole", [ff.foot(n, *r) for r in pick(sole, g, (0, 2, 3), (0, 3))], (True, False))
    g.loft("boot", [ff.foot(n, *r) for r in pick(upper, g, (0, 3, 5, 7), (0, 4, 7))], (False, True))
    if g.lod:
        return
    # Cut lugs all round, evenly spaced along the outline.
    edge = lambda grow, y, t: outline(ff.foot(240, 101 + grow, -127 - grow, 210 + grow, y), t)
    count, floor = 12, ff.foot(n, *sole[0])
    for i in range(count):
        a, b = (i - 0.36) / count, (i + 0.36) / count
        top, low, back = (np.array([edge(grow, y, t) for t in (a, b)]) for grow, y in ((0, 1471), (0, 1495), (-26, 1495)))
        for quad in ((top[0], top[1], low[1], low[0]), (low[0], low[1], back[1], back[0]), (top[0], low[0], back[0], back[0] - [0, 20, 0]), (top[1], low[1], back[1], back[1] - [0, 20, 0])):
            plate(g, "sole", quad, np.mean(quad, 0) - (np.mean([*top, *back], 0) + [0, 2, 0]))
        # A web under the sole holds each lug to it: one piece, not twelve loose blocks.
        root = min(floor, key=lambda p: np.linalg.norm(p - back.mean(0)))
        plate(g, "sole", (back[0], back[1], root, root), np.array([0, 1.0, 0]))
    # Round laces crossing over the tongue.
    ys = [r[3] for r in upper][::-1]
    def front(x, y):
        row = [float(np.interp(y, ys, [r[k] for r in upper][::-1])) for k in range(3)]
        ring = ff.foot(64, *row, y)
        ring = ring[ring[:, 2] > (row[1] + row[2]) / 2]
        ring = ring[np.argsort(ring[:, 0])]
        return np.array([x, y, np.interp(x, ring[:, 0], ring[:, 2])])
    for y in (1326, 1343, 1360):
        for way, off in ((1, 3.0), (-1, 5.0)):
            path = [front(344 + way * k * 27, y + 7 - 7 * k) + [0, -off * (k == 0), off * (k == 0) - 2 * abs(k)] for k in (-1, 0, 1)]
            tube(g, "lace", path, 5.6, 3, (False, False))


def outline(ring, t):
    """The place a share t of the way round a closed ring."""
    ring = np.vstack([ring, ring[:1]])
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    return np.array([np.interp((t % 1) * run[-1], run, ring[:, k]) for k in range(3)])


def plate(g, part, quad, out):
    """One flat face that looks along `out`, with corners of its own."""
    base = len(g.v)
    g.pad()
    g.v += [np.asarray(p, float).tolist() for p in quad]
    g.part += [part] * 4
    turn = np.cross(np.subtract(quad[1], quad[0]), np.subtract(quad[2], quad[0])) @ out
    g.f += [[base + a, base + (c if turn > 0 else b), base + (b if turn > 0 else c)] for a, b, c in ((0, 1, 2), (0, 2, 3))]
    g.pad()


def arms(g):
    """Thick sleeve with its cuff band and a padded flying glove: palm to the thigh, thumb forward, fingers a little curled."""
    g.loft("sleeve", branch(pick(ff.SLEEVE, g, (1, 2, 3, 5, 6, 8), (1, 3, 5, 8))[::-1], g.limb + 2 * (g.lod == 0)), (True, True))
    if g.lod < 2:
        g.loft("cuff", branch((CUFF if g.lod == 0 else [(240, 700, -3, 52, 53), (214, 766, 0, 46, 47)])[::-1], [14, 5][g.lod]), (True, False))
    # Down the hand, and towards the thigh across it.
    wrist = np.array([214.0, 754, 0])
    along = np.array([-0.3, 1.0, 0])
    along /= np.linalg.norm(along)
    inward = np.array([along[1], -along[0], 0])
    at = lambda t, i=0.0, d=0.0: wrist + along * t + inward * i + [0, 0, d]
    row = lambda rows: [(*at(t, i, d), w, h) for t, i, d, w, h in rows]
    if g.lod:
        mitten = row([(-8, 0, 0, 34, 38), (60, 0, 4, 36, 52), (112, 4, 0, 32, 50), (166, 26, -4, 16, 34)])
        g.loft("glove", branch(mitten[::-1] if g.lod == 1 else [mitten[3], mitten[1], *row([(-46, 0, 0, 44, 46)])], [6, 4][g.lod - 1]), (True, False))
        if g.lod == 1:
            g.loft("glove", branch(row([(28, 8, 26, 20, 18), (84, 24, 56, 15, 15)])[::-1], 4), (True, False))
        return
    # Half width is across the hand (palm thickness), half depth front to back.
    palm = row([(0, 0, 0, 35, 38), (22, 0, 0, 34, 39), (50, 0, 2, 37, 51), (82, 1, 2, 37, 58), (108, 3, 0, 33, 57), (122, 6, -1, 23, 50)])
    g.loft("glove", branch(palm[::-1], 12), (True, False))
    # Rounded fingers, side by side: the forefinger is the one towards the viewer.
    for d, length in ((41, 58), (13.5, 68), (-14, 65), (-40, 52)):
        r = 15.6
        k = length / 66
        finger = [(98, 3, d, r - 1, r - 1), (98 + 26 * k, 4, d * 1.03, r + 0.8, r + 0.8), (98 + 48 * k, 10, d * 1.03, r, r),
                  (98 + 68 * k, 22, d * 1.01, r - 1.8, r - 1.5), (98 + 78 * k, 33, d, r - 6.5, r - 6)]
        g.loft("glove", branch(row(finger)[::-1], 6), (True, False))
    thumb = [(26, 4, 24, 21, 22), (52, 14, 48, 20, 20), (76, 22, 62, 18.5, 18), (98, 29, 66, 16, 15.5), (110, 33, 66, 9, 9)]
    g.loft("glove", branch(row(thumb)[::-1], 7), (True, False))
    # Padded roll over the knuckles and a panel on the back of the hand.
    back = shell(branch(palm, 48))
    g.core = lambda p: at(p[1] - 754)
    outer = 0.25 if back(0.25, 3)[0] < back(0.75, 3)[0] else 0.75
    g.relief("guard", back, (outer - 0.125, outer + 0.125), (3.4, 4.35), 4, (3, 1), 0.86)
    g.relief("guard", back, (outer - 0.1, outer + 0.1), (1.9, 2.9), 3.5, (2, 1), 0.86)


# Raw flesh inside the clothes where a limb can be cut: the piece that stays, middle, the way it faces, radius.
RAW = [
    ("rawShoulder", (324, 490, -2), (-1, 0.1, 0), 38), ("rawElbow", (303, 596, -8), (-0.6, 0.8, 0), 38), ("rawWrist", (212.5, 767, 0), (-0.3, 1, 0), 35),
    ("rawHip", (420, 948, 0), (0, 1, 0), 62), ("rawKnee", (383, 1108, -3), (0, 1, 0), 56),
]


def seat(g):
    """Trouser cloth inside the hip, just under the flesh: no hole opens where the thigh folds."""
    if g.lod:
        return
    t = np.arange(7) * 2 * np.pi / 7
    ring = lambda y, k: np.column_stack([418 + np.cos(t) * 50 * k, np.full(7, float(y)), np.sin(t) * 50 * k])
    g.loft("seat", [ring(y, k) for y, k in ((946, 0.6), (932, 1.1), (868, 1.14))][::-1], (False, True))


def raw_end(g, part, centre, way, radius):
    if g.lod == 2 or (g.lod and part not in ("rawShoulder", "rawHip", "rawNeck")):
        return
    way = np.array(way, float) / np.linalg.norm(way)
    side = np.cross(way, [0, 0, 1.0]) if abs(way[2]) < 0.9 else np.array([1.0, 0, 0])
    side /= np.linalg.norm(side)
    other = np.cross(way, side)
    n = [7, 4][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    # The hip's flesh reaches up round the end of the collapsed trouser leg.
    shape = ((1.0, 0), (0.62, 0.2)) if part != "rawHip" else ((1.0, -0.62), (1.0, 0), (0.62, 0.2))
    if part == "rawWrist":
        # The stump stands out of the cuff.
        shape = ((1.0, 0), (0.6, 0.2))
    g.pad()
    if g.lod:
        # One flat patch, wound like the lofts: the painting's y runs down.
        base = len(g.v)
        radius *= 0.8
        g.v += (np.array(centre) + (np.cos(t)[:, None] * side + np.sin(t)[:, None] * other) * radius).tolist()
        g.part += [part] * n
        g.local += [[np.cos(a), np.sin(a)] for a in t]
        turn = np.cross(np.subtract(g.v[base + 1], g.v[base]), np.subtract(g.v[base + 2], g.v[base])) @ way
        g.f += [[base, base + 1, base + 2][:: -1 if turn > 0 else 1], [base, base + 2, base + 3][:: -1 if turn > 0 else 1]]
        return
    g.loft(part, [np.array(centre) + (np.cos(t)[:, None] * side + np.sin(t)[:, None] * other) * radius * k + way * radius * rise for k, rise in shape], (False, True))
    for k, _ in shape:
        g.local += [[np.cos(a) * k, np.sin(a) * k] for a in t]
    g.pad()


def badge(g):
    """Round sewn patch lying on the upper sleeve."""
    if g.lod == 2:
        return
    centre = np.array([322.0, 560, -8])
    axis = np.array([-0.55, 0.83, 0])
    axis /= np.linalg.norm(axis)
    outer = np.array([-axis[1], axis[0], 0])
    normal = outer * 0.72 + np.array([0, 0, 0.69])
    normal /= np.linalg.norm(normal)
    across = np.cross(axis, normal)
    n = [14, 5][g.lod]
    t = np.arange(n) * 2 * np.pi / n
    rings = []
    shape = ((1.05, -8), (1.0, 7), (0.55, 8), (0.05, 8)) if g.lod == 0 else ((1.06, -8), (0.9, 9), (0.05, 11))
    for r, lift in shape:
        # Bent round the sleeve like cloth.
        bend, v = np.cos(t) * r * 46 / 56, np.sin(t) * r
        out = (54 + lift + 3 * v)[:, None]
        rings.append(centre + axis * (v * 46)[:, None] + (across * np.sin(bend)[:, None] + normal * np.cos(bend)[:, None]) * out)
    q = rings[1]
    if np.cross(q[1] - q[0], q[n // 3] - q[0]) @ normal > 0:
        rings = [ring[::-1] for ring in rings]
        t = t[::-1]
    g.pad()
    g.loft("patch", rings, (False, True))
    for r, _ in shape:
        g.local += [[np.cos(a) * r, np.sin(a) * r] for a in t]
    if len(g.local) < len(g.v):
        g.local += [[0.0, 0.0]] * (len(g.v) - len(g.local))


def collar(g):
    """Folded open collar: up from the neck, over its roll and down onto the shoulders, ending in two flat points."""
    n = [18, 10, 6][g.lod]
    band = [
        # start angle, half width, front, back, height in front, height behind
        (0.62, 62, 58, -66, 452, 408), (0.66, 68, 62, -74, 424, 374), (0.68, 80, 72, -84, 424, 372), (0.6, 112, 88, -100, 452, 404),
    ]
    skin = []
    for start, w, f, b, front, behind in pick(band, g, (0, 1, 3), (0, 1, 3)):
        t = np.linspace(start, 2 * np.pi - start, n)
        s, c = np.sin(t), np.cos(t)
        k = np.clip(c, 0, 1) ** 1.3
        x = MID + np.sign(s) * abs(s) ** 0.85 * w
        skin.append(np.column_stack([x, front * k + behind * (1 - k), (f + b) / 2 + np.sign(c) * abs(c) ** 0.85 * (f - b) / 2]))
    g.pad()
    g.loft("collar", skin[::-1], (False, False), closed=False)
    for ring in range(len(skin)):
        g.local += [[a, ring / (len(skin) - 1)] for a in np.linspace(-1, 1, n)]


def lapel(g):
    """One side; mirrored by the caller."""
    g.core = lambda p: np.array([p[0], p[1], 0])
    # Top edge along the throat, bottom edge running out to the point.
    corners = np.array([(28, 440), (84, 432), (52, 536), (116, 492)], float)

    def at(u, v):
        top = corners[0] * (1 - u) + corners[1] * u
        low = corners[2] * (1 - u) + corners[3] * u
        px, py = top * (1 - v) + low * v
        return ff.torso_at(-px, py, off=4 + 5 * u)

    g.relief("lapel", at, (0, 1), (0, 1), 8, (2, 2), 1.0, root=9)


def torso(g):
    """One side of the jacket; mirrored by the caller."""
    rows = pick(ff.TORSO, g, (0, 2, 5, 8, 10, 12, 13), (0, 5, 9, 11, 13)) if g.lod else ff.TORSO
    g.loft("jacket", half([(y, w, (f - b) / 2, (f + b) / 2) for y, w, f, b in rows], [13, 5, 3][g.lod]), (True, True), closed=False)


def ring_belt(g, top, bottom, off, drop=0.0):
    """Half a flat leather belt lying on the suit; mirrored by the caller. `drop` lowers it in front."""
    n = [11, 5][g.lod]
    rows = []
    for y, out in ((top + 1, -4), (top, off), (bottom, off), (bottom - 1, -4)):
        w = float(np.interp(y, *zip(*sorted((r[0], r[1]) for r in ff.TORSO))))
        front, back = (float(np.interp(y, *zip(*sorted((r[0], r[k]) for r in ff.TORSO)))) for k in (2, 3))
        rows.append((y, w + out, (front - back) / 2 + out, (front + back) / 2))
    rings = half(rows, n)
    for ring in rings:
        ring[:, 1] += drop * ring[:, 2] / 110
    g.pad()
    g.loft("belt", rings[::-1], (False, False), closed=False)
    for v in (1, 1, -1, -1):
        g.local += [[0.0, v]] * (n + 1)


def frame_buckle(g, centre, w, h, at_y, bar=7.0):
    """A flat metal frame round the webbing, which rises through it."""
    cx, cy = centre
    a = (np.arange(12) + 0.5) * np.pi / 6
    s, c = np.sin(a), np.cos(a)
    ring = lambda k, lift: np.array([
        at_y(px, py) + [0, 0, lift]
        for px, py in zip(cx + np.sign(s) * np.abs(s) ** 0.45 * (w - k), cy - np.sign(c) * np.abs(c) ** 0.45 * (h - k))
    ])
    rings = [ring(0, -10), ring(1, 5), ring(bar, 5), ring(bar + 1, -6)]
    g.loft("buckle", rings, (False, False))


def harness(g):
    """One side of the straps, belts and pouches; mirrored by the caller."""
    if g.lod == 2:
        return
    at_ = ff.torso_at
    if g.lod == 0:
        ring_belt(g, 776, 804, 8)
    ring_belt(g, 838, 868, 10, 8)
    g.core = lambda p: np.array([p[0], p[1], 0])
    box(g, "pouch", -146, 862, 36, 40, 30)
    if g.lod:
        return
    lapel(g)
    across = -88
    front = [at_(across * k, y, off=4) for y, k in ((838, 0.93), (790, 0.93), (752, 0.94), (700, 0.95), (620, 0.98), (530, 1.02), (470, 1.03), (432, 0.98), (412, 0.82))]
    # Straight over the hollow of the waist.
    front[1][2] = max(front[1][2], (front[0][2] + front[2][2]) / 2)
    back = [at_(across * 0.9 * k, y, True, 4) for y, k in ((412, 0.85), (432, 1.0), (480, 1.0), (560, 1.0), (680, 1.0), (770, 1.0))]
    top = [front[-1] * (1 - t) + back[0] * t + [0, -14, 0] for t in (0.25, 0.5, 0.75)]
    path = np.array(front + top + back)

    def at(u, v):
        q = np.clip(v, 0, len(path) - 1.001)
        i = int(q)
        p = path[i] * (1 - q + i) + path[i + 1] * (q - i)
        y = min(max(p[1], 416), 840)
        slope = at_(across + 10, y)[2] - at_(across - 10, y)[2]
        return p + np.array([u, 0, np.sign(p[2]) * slope / 20 * u * min(1, abs(p[2]) / 60)])

    g.relief("strap", at, (-27, 27), (0, len(path) - 1), 7, (1, 14), 1.0)
    frame_buckle(g, (MID + across, 566), 33, 35, lambda u, y: at_(u - MID, y, off=17))
    # The webbing comes up through the frame and over its bar.
    g.relief("strap", lambda u, y: at_(across + u, y, off=11), (-22, 22), (546, 586), 9, (1, 2), 1.0)
    ring_belt(g, 662, 718, 6)
    # Cloth loops that carry the waist belt.
    for u in (-46, -136):
        g.relief("loop", lambda a, y, u=u: at_(u + a, y, off=12), (-11, 11), (764, 818), 4, (1, 1), 1.0)


def box(g, part, across, y, w, h, deep, back=False):
    x, z = MID + across, ff.torso_at(across, y, back)[2]
    e = oval(12, 5) if g.lod == 0 else np.array([[1.0, 1, -1, -1], [1.0, -1, -1, 1]])
    out = -1 if back else 1
    rows = ((-34, 1.0), (deep - 10, 1.0), (deep, 0.84)) if g.lod == 0 else ((-10, 1.05), (deep, 0.95))
    rings = [np.column_stack([x + e[0] * w * k, y + e[1] * h * k, np.full(len(e[0]), z + out * d)]) for d, k in rows]
    g.loft(part, [r[::-1] for r in rings] if back else rings, (False, True))


def middle(g):
    """What sits on the centre line: the pack, the chest buckle and the belt buckle."""
    box(g, "pack", 0, 606, 112, 136, 46, True)
    if g.lod:
        return
    at_ = ff.torso_at
    g.core = lambda p: np.array([p[0], p[1], 0])
    frame_buckle(g, (MID, 690), 30, 46, lambda u, y: at_(u - MID, y, off=17), 8)
    g.relief("strap", lambda u, y: at_(u, y, off=11), (-15, 15), (656, 724), 10, (1, 2), 1.0)
    frame_buckle(g, (MID, 861), 32, 20, lambda u, y: np.array([u, y, at_(u - MID, 846)[2] + 14]), 6)


# Helmet shell: centre height and depth, radii.
HY, HD, RX, RY, RD = 242.0, -20.0, 186.0, 196.0, 162.0
# Degrees from the front against the height of the lower edge.
EDGE = ([0, 14, 25, 35, 44, 53, 65, 83, 104, 140, 180], [195, 195, 199, 224, 282, 335, 358, 370, 370, 356, 348])
edge_height = PchipInterpolator(*EDGE)


def helmet_point(angle, k, grow=1.0, lift=0.0):
    """k 0 is the lower edge, 1 the crown. angle 0 faces forward. `lift` raises the edge in pixels."""
    edge = edge_height(np.degrees(np.abs((angle + np.pi) % (2 * np.pi) - np.pi))) - lift
    low = np.arcsin(np.clip((HY - edge) / RY, -1, 1))
    phi = low + (np.pi / 2 - low) * k
    s, c = np.sin(angle), np.cos(angle)
    wide = np.abs(np.cos(phi)) ** 0.8
    x = MID + np.sign(s) * np.abs(s) ** 0.92 * RX * wide * grow
    d = HD + np.sign(c) * np.abs(c) ** 0.92 * RD * wide * grow
    return np.stack([x, HY - RY * np.sin(phi) * (1 + (grow - 1) * k) * np.ones_like(x), d], -1)


# The padded edge from brow to nape: angle in radians and height, evenly spaced along its own length.
def edge_path(n):
    a = np.linspace(0, 180, 400)
    run = np.column_stack([np.radians(a) * 165, edge_height(a)])
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(run, axis=0), axis=1))])
    pick_ = np.linspace(0, far[-1], n + 1)
    run = np.column_stack([np.interp(pick_, far, run[:, k]) for k in (0, 1)])
    way = np.gradient(run, axis=0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    return run, np.column_stack([way[:, 1], -way[:, 0]])


def tube(g, part, path, radius, sides, caps=(True, True)):
    path = np.asarray(path, float)
    r = np.broadcast_to(radius, len(path))
    g.loft(part, branch(np.column_stack([path, r, r]), sides), caps)


def on_shell(run, grow):
    """Shell surface at rows of (turn in pixels, height), on the viewer's left."""
    a, y = -np.clip(run[:, 0] / 165, 0, np.pi), run[:, 1]
    phi = np.arcsin(np.clip((HY - y) / RY, -1, 1))
    wide = np.abs(np.cos(phi)) ** 0.8 * grow
    s, c = np.sin(a), np.cos(a)
    return np.column_stack([MID + np.sign(s) * np.abs(s) ** 0.92 * RX * wide, y, HD + np.sign(c) * np.abs(c) ** 0.92 * RD * wide])


def helmet(g):
    """One side of the shell with its padded edge; mirrored by the caller."""
    turns = [[0, 10, 19, 27, 34, 41, 48, 56, 67, 80, 95, 111, 127, 142, 155, 168, 180], [0, 30, 48, 68, 104, 142, 180], [0, 38, 72, 118, 180]][g.lod]
    t = -np.radians(np.array(turns, float))
    ks = [[0, 0.09, 0.19, 0.29, 0.39, 0.49, 0.59, 0.69, 0.79, 0.88, 0.95], [0, 0.3, 0.55, 0.78, 0.92], [0, 0.45, 0.8]][g.lod]
    rings = [helmet_point(t, k) for k in ks]
    g.loft("dome", rings, (False, True), closed=False)
    # The fan closes on the crown itself, without the sliver between its two ends.
    g.f.pop()
    g.v[-1] = [MID, HY - RY, HD]
    if g.lod == 2:
        return
    run, out = edge_path([17, 7][g.lod])
    if g.lod == 0:
        # Padded leather lying on the shell round the face opening and the nape.
        profile = [(-5, 0.95), (-6, 1.02), (3, 1.045), (17, 1.04), (22, 1.0)]
    else:
        profile = [(-6, 0.96), (4, 1.06), (24, 1.02)]
    band = [on_shell(run + out * k, grow) for k, grow in profile]
    # A cheek pad swells from the edge in to the skin, so no gap opens beside face and jaw.
    a = -run[:, 0] / 165
    turn = np.degrees(-a)
    tight = np.interp(run[:, 1], [300, 335, 370], [84, 70, 50])
    inner = np.column_stack([MID + np.sin(a) * tight, np.clip(run[:, 1] - 8, 214, 356), np.interp(turn, [0, 40, 75, 110, 180], [66, 50, 34, -20, -90])])
    if g.lod == 0:
        cheek = np.interp(turn, [30, 45, 80, 100], [0.25, 1, 1, 0.2])[:, None]
        pad = inner * 0.45 + band[0] * 0.55 + cheek * [2, 5, 14]
        g.loft("rim", [inner, pad] + band, (False, False), closed=False)
    else:
        g.loft("rim", [inner] + band, (False, False), closed=False)


def strap_over(g):
    if g.lod:
        return
    # Raised centre strap from the brow over the crown.
    path = np.concatenate([helmet_point(np.zeros(9), np.linspace(0.1, 0.98, 9), 1.02), helmet_point(np.full(8, np.pi), np.linspace(0.98, 0.06, 8), 1.02)])
    out = path - [MID, HY, HD]
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    g.loft("comb", [np.array([a - [27, 0, 0] - o * 4, a - [25, 0, 0] + o * 6, a + [25, 0, 0] + o * 6, a + [27, 0, 0] - o * 4]) for a, o in zip(path, out)], (True, True))


def cups(g):
    """One side; mirrored by the caller. Large white ear dome, rounded amber lamps and the strap below."""
    if g.lod == 2:
        square = lambda x, k: np.array([[x, 296 - 86 * k, -22], [x, 296, -22 + 60 * k], [x, 296 + 80 * k, -22], [x, 296, -22 - 80 * k]], float)
        g.loft("cup", [square(388, 1.0), square(306, 0.66)], (False, True))
        return
    # A turned dome lying against the shell: radius against how far it stands out.
    n = [18, 6][g.lod]
    a = np.arange(n) * 2 * np.pi / n
    # Two layers: the shell of the cup, and a plate standing proud of it.
    dish = [(386, 0.98), (338, 1.0), (314, 0.9), (304, 0.76), (294, 0.72), (284, 0.5), (280, 0.24)]
    g.loft("cup", [np.column_stack([np.full(n, float(x)), 298 + np.cos(a) * 90 * k, -22 + np.sin(a) * 84 * k]) for x, k in (dish if g.lod == 0 else [(386, 0.98), (336, 1.0), (293, 0.6)])], (False, True))
    lamps = [((284, 268, 4), 23), ((298, 344, -6), 25)]
    p = helmet_point(np.array(-1.2), 0.42, 1.0)
    lamps.append(((p[0] + 4, p[1], p[2] + 6), 21))
    for (x, y, d), r in lamps:
        m = [12, 5][g.lod]
        b = np.arange(m) * 2 * np.pi / m
        ring = lambda out, k: np.column_stack([np.full(m, x - out), y + np.cos(b) * r * k, d + np.sin(b) * r * k])
        if g.lod == 0:
            g.loft("collet", [ring(-12, 1.32), ring(5, 1.26), ring(8, 0.84)], (False, False))
            g.loft("knob", [ring(5, 0.86), ring(16, 0.55)], (False, True))
        else:
            g.loft("knob", [ring(2, 1.0), ring(13, 0.5)], (False, True))
    if g.lod:
        return
    tube(g, "tab", [(372, 360, -8), (384, 396, 2), (398, 426, 10)], [13.0, 10.0, 8.0], 4)


def face_depth(x, y):
    """The skin at a painting pixel, with this man's bigger nose."""
    u = abs(x - MID)
    nose = 13 * np.exp(-((u / 15) ** 2) - ((y - 292) / 12) ** 2) + 6 * np.exp(-((u / 12) ** 2) - ((y - 272) / 16) ** 2)
    return ff.face_front(x, y) + nose


def goggle_depth(x):
    return 107 - 27 * (np.abs(x - MID) / 126) ** 2.3


# One wide visor: its outline on one side from the brow centre to the nose notch.
LENS = [(0, 226), (42, 221), (92, 221), (119, 232), (127, 254), (117, 286), (96, 307), (64, 314), (36, 302), (20, 280), (0, 272)]


def goggles(g):
    half = np.array(LENS if g.lod == 0 else [LENS[i] for i in (0, 2, 4, 6, 8, 10)], float)
    if g.lod == 0:
        ext = np.vstack([half[1] * [-1, 1], half, half[-2] * [-1, 1]])
        mid = (9 * (ext[1:-2] + ext[2:-1]) - ext[:-3] - ext[3:]) / 16
        half = np.array([q for i in range(len(half) - 1) for q in (half[i], mid[i])] + [half[-1]])
    # Around the whole visor: right side down, left side back up.
    ring = np.vstack([half, half[-2:0:-1] * [-1, 1]])
    centre = np.array([0.0, 256])
    at = lambda pts, k: np.column_stack([MID + pts[:, 0], pts[:, 1], goggle_depth(MID + pts[:, 0]) + k + 5])
    if g.lod:
        rings = [at(centre + (ring - centre) * s, k) for s, k in pick([(1.0, -34), (1.0, -2), (0.82, 7), (0.55, 11), (0.2, 13)], g, (0, 1, 3), (0, 2))]
        g.loft("shield", rings, (False, True))
    else:
        # One sheet of glass in upright columns, in one piece of the map: a fan round a centre was cut there and sparkled.
        x = np.array([-125, -119, -108, -92, -76, -60, -46, -34, -22, -11, 0, 11, 22, 34, 46, 60, 76, 92, 108, 119, 125], float)
        low, high = LENS[4:][::-1], LENS[:5]
        bottom, top = (np.interp(np.abs(x), *zip(*side)) for side in (low, high))
        rows = [at(np.column_stack([x, bottom * (1 - t) + top * t]), 3 + 24 * t * (1 - t)) for t in (0, 0.33, 0.67, 1)]
        g.loft("shield", rows, (False, False), closed=False)
    if g.lod < 2:
        if g.lod == 0:
            # Rubber skirt from the glass out to the padded edge: no dark gap above and beside the goggles.
            way = (ring - centre) / [135, 60]
            way /= np.linalg.norm(way, axis=1, keepdims=True)
            reach = np.clip((292 - ring[:, 1]) / 40, 0, 1)[:, None]
            # Below, the foam runs straight back into cheeks and nose.
            foam = np.array([face_depth(MID + q[0], q[1]) for q in ring]) - 6
            skirt = [at(ring * 1.0, 2), at(ring + way * [18, 24] * reach, -6), at(ring + way * [27, 32] * reach, -34)]
            low = reach[:, 0] == 0
            skirt[1][low, 2] = (skirt[0][low, 2] + np.minimum(foam[low], skirt[0][low, 2] - 8)) / 2
            skirt[2][low, 2] = np.minimum(foam[low], skirt[0][low, 2] - 8)
            g.loft("frame", skirt, (False, False))
        # Its two ends meet at the side, where the strap covers them.
        turned = np.roll(ring, -8 if g.lod == 0 else 0, axis=0)
        path = np.vstack([turned, turned[:1]])
        # Slimmer over the nose, where the thick tube would fold into itself.
        slim = 4.5 * np.exp(-((path[:, 0] / 24) ** 2)) * (path[:, 1] > 256)
        tube(g, "frame", at(path, 2), 14.0 - g.lod - slim, [4, 3][g.lod], (False, False))
        for side in (-1, 1) if g.lod == 0 else ():
            tube(g, "frame", [(MID + side * 120, 256, 84), (MID + side * 130, 258, 72), (MID + side * 136, 260, 40)], [17.0, 12.0, 10.0], 4)


def mic(g):
    if g.lod:
        return
    path = [(350, 318, 6), (380, 352, 62), (424, 370, 100), (478, 370, 118), (522, 360, 122)]
    tube(g, "mic", path, 9.0, 5)
    blob(g, "foam", (542, 353, 120), (28, 19, 19), [10, 5][g.lod], [5, 3][g.lod])


def hair(g):
    if g.lod:
        return
    n = [6, 5, 4][g.lod]
    rings = []
    for y, w, h in pick([(210, 110, 108), (262, 108, 100), (305, 90, 84), (340, 62, 60)], g, (), ())[::-1]:
        s, c = oval(n)
        x, d = MID + s * w, -22 + c * h
        if y > 160:
            d = np.where(c > -0.15, np.minimum(d, -18), d)
        rings.append(np.column_stack([x, np.full(n, float(y)), d]))
    g.loft("hair", rings, (True, True))
    if g.lod:
        return
    # Short locks showing at the nape under the shell.
    for row in ([(470, 300, -110, 24), (462, 344, -106, 15), (456, 368, -96, 2)], [(512, 300, -122, 26), (514, 352, -112, 16), (522, 376, -102, 2)],
                [(556, 300, -108, 24), (566, 340, -100, 14), (576, 362, -90, 2)]):
        rows = spline(np.array(row, float), 3)
        rows[:, 3] = np.maximum(rows[:, 3], 1.5)
        g.loft("hair", branch(np.column_stack([rows, rows[:, 3] * 0.7])[::-1], g.lock), (False, True))


def space(points, part):
    """Painting pixels to scan space, all in one scale: refine.py seats the trunk on the rig."""
    return np.column_stack([(points[:, 0] - MID) / TALL, (SOLE - points[:, 1]) / TALL, points[:, 2] / TALL])


def head(g):
    """The face behind the visor. Fewer rows than the bareheaded men: the shell hides brow and skull."""
    if g.lod:
        ff.head(g)
        return
    ys = [206, 236, 254, 270, 283, 291, 299, 308, 318, 328, 339, 350, 361, 372]
    angles = np.radians([-180, -140, -108, -86, -68, -54, -42, -32, -23, -15, -7, 0, 7, 15, 23, 32, 42, 54, 68, 86, 108, 140, 180])
    rows = []
    for y in ys:
        w = np.interp(y, ff.FACE[:, 0], ff.FACE[:, 1])
        s, c = np.sin(angles), np.cos(angles)
        x = MID + np.sign(s) * abs(s) ** (2 / 2.5) * w
        d = face_depth(x, y)
        behind = c < 0
        d[behind] = FACE_D + c[behind] * (100 - max(0, y - 300) * 0.9)
        rows.append(np.column_stack([x, np.full(len(x), y), d]))
    g.loft("face", rows[::-1], (True, False))
    g.loft("neck", column([(470, 460, 564, 50, 4), (415, 466, 558, 46, -4), (340, 470, 554, 42, -8)], 12), (False, False))


def sculpt(lod):
    g = ff.Sculpt(lod)
    start = len(g.v), len(g.f)
    legs(g)
    boots(g)
    arms(g)
    badge(g)
    for row in RAW:
        raw_end(g, *row)
    seat(g)
    cups(g)
    helmet(g)
    torso(g)
    harness(g)
    g.pad()
    side, step = len(g.f), len(g.v)
    g.mirror(*start)
    middle(g)
    raw_end(g, "rawNeck", (MID, 388, -6), (0, -1, 0), 33)
    if g.lod < 2:
        collar(g)
    head(g)
    if g.lod:
        # A wide plug from inside the chest to inside the skull, so the far tiers never open at the neck.
        g.loft("knit", column([(480, 420, 604, 80, -8), (320, 452, 572, 60, -10)], [0, 5, 4][g.lod]), (False, True))
    hair(g)
    strap_over(g)
    goggles(g)
    mic(g)
    g.pad()
    v, f = np.array(g.v), np.array(g.f)
    area = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
    real = area > 1e-3
    TWIN.update(faces=int(real[:side].sum()), step=step)
    assert TWIN["faces"] == real[side : 2 * side].sum()
    return v, f[real], np.array(g.part), np.array(g.local)
