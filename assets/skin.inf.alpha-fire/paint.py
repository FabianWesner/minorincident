"""Unwrap and paint the fire Alpha of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.alpha-fire/paint.py

The target picture (paint/target.webp) is laid onto each piece in the workbench's idle pose
(paint/pose.npz) through its own marks. What the picture cannot show is drawn from the same cloth and
leather. Far tiers take over the near tier's finished surface.
"""

from pathlib import Path
import sys

import cv2
import numpy as np
import xatlas
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, map_coordinates, maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sculpt as body
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_H, MOUTH_V, MOUTH_W, eye_r, from_head, mouth_r, open_at, step, to_head, trunk_at

ROOT = HERE.parents[1]
CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [2048, 512, 256]
W, H = 1155, 1362
# The bench frame on the picture: zoom and shift.
ZOOM, LEFT, TOP = 1.40, -310, -257
LUMA = np.array([0.3, 0.59, 0.11])
ORANGE = np.array([0.585, 0.295, 0.128])
KHAKI = np.array([0.325, 0.305, 0.225])
LIME = np.array([0.76, 0.665, 0.10])
SILVER = np.array([0.55, 0.52, 0.45])


@njit
def raster(tri, w, h):
    """Nearest face and its weights per pixel. tri: x, y, depth (larger is closer)."""
    face, depth, bary = np.full((h, w), -1, np.int32), np.full((h, w), -1e9), np.zeros((h, w, 3))
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]) - 1)), min(h, int(max(a[1], b[1], c[1])) + 2)):
            for x in range(max(0, int(min(a[0], b[0], c[0]) - 1)), min(w, int(max(a[0], b[0], c[0])) + 2)):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -1e-6:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def normals(v, f):
    n = np.zeros_like(v)
    c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    for k in range(3):
        np.add.at(n, f[:, k], c)
    return unit(n)


def sample(image, x, y):
    return np.stack([map_coordinates(image[:, :, i], [y, x], order=1, mode="nearest") for i in range(3)], 1)


def noise(p, freq, seed):
    grid = np.random.default_rng(seed).random((32, 32, 32))
    return map_coordinates(grid, ((p * freq) % 32).T, order=1, mode="grid-wrap") - 0.5


def ragged(p, freq, seed, edge, sharp=12):
    return np.clip((noise(p, freq, seed) + noise(p, freq * 3, seed + 1) * 0.45 - edge) * sharp, 0, 1)


def mix(c, tint, amount):
    c += (np.asarray(tint, float) - c) * np.clip(amount, 0, 1)[:, None]


def tile(image, box, u, v):
    """A patch of the picture repeated by mirroring; u and v in its pixels."""
    x0, y0, x1, y1 = box
    fold = lambda t, n: np.abs((t + n) % (2 * n) - n)
    return sample(image, x0 + fold(u, x1 - x0), y0 + fold(v, y1 - y0))


def picture_pose(b):
    """The body as the bench poses it, on the picture's own pixels."""
    d = np.load(HERE / "paint/pose.npz")
    bones = dict(zip(d["names"], d["bones"]))
    v = np.c_[b.v, np.ones(len(b.v))]
    posed = np.array([sum(k * (bones[n] @ v[i]) for n, k in w) for i, w in enumerate(b.w)])
    c = np.c_[posed, np.ones(len(posed))] @ (d["proj"] @ d["view"]).T
    c = c[:, :3] / c[:, 3:]
    x, y = (c[:, 0] + 1) / 2 * W, (1 - c[:, 1]) / 2 * H
    return posed, np.column_stack([ZOOM * x + LEFT, ZOOM * y + TOP, -c[:, 2]]), d["eye"]


# ---------------------------------------------------------------- marks: spots on the body and in the picture
def skin(w, v):
    return from_head(body.face_at(body.turn_of(np.array(float(w)), np.array(float(v))), np.array(float(v))))


FACE = [
    ((EYE_W, EYE_V), (594, 327)), ((EYE_W + EYE_RW, EYE_V + 0.005), (572, 322)), ((EYE_W - EYE_RW, EYE_V - 0.005), (614, 331)), ((EYE_W, EYE_V - EYE_RV), (594, 339)),
    ((-EYE_W, EYE_V), (655, 326)), ((-EYE_W + EYE_RW, EYE_V - 0.005), (641, 331)), ((-EYE_W - EYE_RW, EYE_V + 0.005), (669, 323)), ((-EYE_W, EYE_V - EYE_RV), (654, 337)),
    ((0, 0.147), (638, 358)), ((0, 0.124), (634, 367)), ((0, 0.200), (629, 334)), ((0.025, 0.140), (614, 357)), ((-0.025, 0.140), (646, 355)),
    ((0, MOUTH_V + MOUTH_H), (620, 372)), ((MOUTH_W, MOUTH_V), (580, 396)), ((-MOUTH_W, MOUTH_V), (647, 385)), ((0, MOUTH_V - MOUTH_H), (613, 414)), ((0.040, MOUTH_V + 0.036), (594, 378)), ((0.050, MOUTH_V - 0.036), (590, 411)), ((-0.040, MOUTH_V + 0.036), (642, 370)), ((-0.050, MOUTH_V - 0.036), (635, 409)),
    ((0, -0.076), (604, 441)), ((0.055, -0.056), (572, 429)), ((0.090, 0.0), (546, 404)), ((0.118, 0.07), (528, 372)), ((0.134, 0.16), (522, 336)), ((-0.092, 0.16), (671, 345)), ((-0.088, 0.07), (660, 385)), ((-0.055, -0.045), (636, 426)),
]
dome = lambda deg, k: from_head(body.dome(np.radians(float(deg)), k))
rim = lambda deg: from_head(body.brim_at(np.radians(float(deg)), body.REACH + 0.02))
plate = lambda s, h: from_head(body.shield_at(np.array(float(s)), h, np.interp(h, [r[0] for r in body.SHIELD], [r[1] for r in body.SHIELD]), 0.031))
SHIELD = [(plate(1, 0.045), (572, 292)), (plate(0.5, 0.032), (606, 305)), (plate(0, 0.031), (655, 309)), (plate(-1, 0.045), (712, 287)), (plate(1, 0.178), (550, 191)), (plate(-1, 0.178), (708, 181)), (plate(0, 0.180), (642, 196)), (plate(0, 0.206), (660, 176)), (plate(0, 0.250), (654, 151)), (plate(1, 0.11), (562, 242)), (plate(-1, 0.11), (716, 232)), (plate(0, 0.10), (653, 250)), (plate(1, 0.200), (602, 198)), (plate(-1, 0.200), (696, 182))]
chest = lambda z, y: trunk_at(np.arcsin(np.sign(z) * (abs(z) / float(np.interp(y, [r[0] for r in body.TRUNK], [r[1] for r in body.TRUNK]))) ** (1 / 0.84)), np.array(float(y)), 0.0)
edge_z = lambda y, s: float(np.interp(y, [r[0] for r in body.OPEN], [r[2] for r in body.OPEN])) + s * float(np.interp(y, [r[0] for r in body.OPEN], [r[1] for r in body.OPEN]))
COAT = [
    (chest(edge_z(1.25, 1), 1.25), (503, 604)), (chest(edge_z(1.40, 1), 1.40), (518, 540)), (chest(edge_z(1.52, 1), 1.52), (524, 480)),
    (chest(edge_z(1.25, -1), 1.25), (578, 596)), (chest(edge_z(1.40, -1), 1.40), (611, 540)), (chest(edge_z(1.52, -1), 1.52), (630, 480)),
    (chest(0, 1.206), (540, 650)), (chest(0.1, 1.206), (480, 662)), (chest(0.2, 1.206), (418, 660)), (chest(-0.2, 1.206), (622, 628)), (chest(-0.1, 1.206), (585, 638)), (chest(0, 1.10), (530, 684)), (chest(0.2, 1.10), (400, 700)), (chest(-0.2, 1.10), (610, 668)),
    (chest(0.12, 0.915), (440, 736)), (chest(0.22, 0.915), (375, 742)), (chest(0, 1.0), (500, 716)), (chest(0.2, 1.0), (390, 722)), (chest(-0.2, 1.0), (612, 712)), (chest(0, 0.855), (478, 768)), (chest(0.25, 0.845), (362, 785)), (chest(-0.12, 0.855), (560, 746)), (chest(-0.25, 0.85), (620, 744)),
    (chest(0.25, 1.40), (420, 540)), (chest(0.25, 1.55), (410, 455)), (chest(-0.22, 1.40), (672, 520)), (chest(-0.24, 1.55), (690, 445)), (chest(0.32, 1.62), (355, 420)),
]
LEAF = [(0, 0.0, (520, 462)), (0, 1.0, (456, 440)), (1, 1.0, (449, 385)), (2, 1.0, (452, 345)), (1, 0.0, (504, 398)), (2, 0.0, (492, 350)), (0, 0.45, (490, 455)), (1, 0.45, (482, 385))]
# Extremes of the seen piece against the picture: W NW N NE E SE S SW.
EDGES = {
    "domeR": [(473, 215), (497, 150), (592, 97), (680, 130), (727, 255), (720, 290), (640, 300), (475, 250)],
    "brimR": [(398, 250), (415, 226), (460, 211), (735, 224), (774, 262), (750, 300), (655, 329), (470, 303)],
    "cuffR": [(98, 590), (102, 570), (250, 560), (300, 590), (318, 640), (285, 690), (205, 718), (140, 690)],
    "cuffL": [(822, 440), (832, 425), (850, 420), (960, 470), (968, 485), (945, 520), (860, 550), (800, 545)],
    "handR": [(103, 535), (120, 480), (180, 451), (270, 478), (293, 492), (225, 640), (175, 645), (110, 600)],
    "handL": [(878, 360), (900, 318), (970, 280), (1030, 295), (1057, 350), (975, 480), (900, 508), (868, 440)],
    "legR": [(224, 985), (245, 810), (300, 790), (470, 775), (462, 850), (430, 1030), (345, 1070), (245, 1045)],
    "legL": [(450, 990), (478, 780), (540, 775), (680, 790), (678, 860), (640, 1010), (560, 1068), (462, 1030)],
    "bootR": [(219, 1235), (238, 1060), (255, 1045), (352, 1060), (361, 1205), (359, 1252), (290, 1258), (222, 1245)],
    "bootL": [(421, 1200), (448, 1040), (470, 1030), (612, 1075), (674, 1195), (671, 1240), (590, 1257), (425, 1222)],
}
WAYS = [(-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1)]
PIECES = {
    "domeR": (("shell", "ridge", "strap", "shield", "edge"), 0), "brimR": (("brim",), 0),
    "cuffR": (("cuff",), 1), "handR": (("hand", "finger"), 1), "legR": (("leg",), 1), "bootR": (("boot", "sole", "lace", "welt"), 1),
    "cuffL": (("cuff",), -1), "handL": (("hand", "finger"), -1), "legL": (("leg",), -1), "bootL": (("boot", "sole", "lace", "welt"), -1),
}
# The picture's own hand hides the cloth behind it.
HANDS = [[(100, 455), (300, 455), (300, 510), (250, 545), (250, 640), (120, 650), (95, 570)]]


def axis_of(name):
    s = "R" if name.endswith("R") else "L"
    ends = {"sleeve": ("arm", "foreArm"), "cuff": ("foreArm", "hand"), "hand": ("foreArm", "hand"), "leg": ("leg", "foot"), "boot": ("foot", None)}[name[:-1]]
    a = J[ends[0] + s]
    c = J[ends[1] + s] if ends[1] else a + [0, 0.2, 0]
    if name[:-1] == "boot":
        a = np.array([-0.02, 0.0, a[2]])
    return a, unit(c - a)


def wrap(p, name):
    a, d = axis_of(name)
    u = unit(np.array([1.0, 0, 0]) - d * d[0])
    q = p - a
    return np.arctan2(q @ np.cross(d, u), q @ u), q @ d


def fold_on(p, colour, amount, name, bins=24):
    """Unseen cloth repeats the seen range of its height, mirrored at the range's ends."""
    angle, along = wrap(p, name)
    seen = amount > 0.8
    if seen.sum() < 200:
        seen = amount > 0.3
    middle = np.arctan2(np.sin(angle[seen]).mean(), np.cos(angle[seen]).mean())
    angle = (angle - middle + np.pi) % (2 * np.pi) - np.pi
    lo, hi = along[seen].min(), along[seen].max()
    slot = np.clip(((along - lo) / (hi - lo) * bins).astype(int), 0, bins - 1)
    a, b = np.full(bins, np.nan), np.full(bins, np.nan)
    for i in range(bins):
        mine = angle[seen & (slot == i)]
        if len(mine) > 60:
            a[i], b[i] = np.percentile(mine, [4, 96])
    ok, at = ~np.isnan(a), np.arange(bins)
    soft = lambda v: np.convolve(np.pad(np.interp(at, at[ok], v[ok]), 3, mode="edge"), np.ones(7) / 7, "valid")
    along = along + 0.010 * noise(p, 16, 9)
    spot = np.clip((along - lo) / (hi - lo) * bins - 0.5, 0, bins - 1)
    a, b = np.interp(spot, at, soft(a)), np.interp(spot, at, soft(b))
    span = np.maximum(b - a, 0.6)
    tree = cKDTree(np.c_[angle[seen] * 0.12, along[seen]])

    def reach(t):
        f = a + np.abs((t - a + span) % (2 * span) - span)
        _, k = tree.query(np.c_[f * 0.12, np.clip(along, lo, hi)], k=9)
        return colour[seen][k].mean(1)

    other = reach(angle - 2 * np.pi * np.sign(angle))
    share = 0.5 * step(np.pi - 0.45, np.pi, np.abs(angle) + 0.5 * noise(p, 18, 5))[:, None]
    return reach(angle) * (1 - share) + other * share


# Cloth of each limb: its patch of the picture and the mean it is held to.


def ridges(phase):
    """Folds with a sharp valley and a broad back, -1 to 1."""
    return 2 * np.abs(np.sin(phase / 2)) ** 0.7 - 1


def twill(run, around):
    """The diagonal rib of heavy cotton, in metres."""
    return np.sin((run + around) * 2 * np.pi / 0.0085) * 0.6 + np.sin((run - around) * 2 * np.pi / 0.0052) * 0.4


def grain(p, amount=1.0):
    return (1 + amount * (0.30 * noise(p, 5, 24) + 0.24 * noise(p, 22, 27) + 0.22 * noise(p, 60, 25)))[:, None]


def reflective(c, across, run, p, wide):
    """Lime tape with a silver stripe down its middle; `across` in metres from the middle."""
    a = np.abs(across)
    on = step(wide, wide - 0.004, a)
    tape = LIME * grain(p, 0.9)
    silver = SILVER * grain(p, 0.8)
    s = step(wide * 0.36, wide * 0.30, a)[:, None]
    tape = tape + (silver - tape) * s
    mix(tape, [0.34, 0.20, 0.07], ragged(p, 20, 301, 0.14, 8) * 0.65)
    mix(tape, [0.38, 0.05, 0.03], ragged(p, 9, 302, 0.24, 9) * 0.7)
    mix(tape, [0.25, 0.17, 0.05], np.exp(-(((a - wide * 0.34) / 0.003) ** 2)) * 0.7)
    c += (tape - c) * on[:, None]
    stitched(c, a - wide + 0.004, run, (0.62, 0.50, 0.22))
    return on


def orange_cloth(p, run, around):
    c = ORANGE * grain(p) * (1 + 0.09 * twill(run, around))[:, None]
    mix(c, [0.68, 0.38, 0.19], ragged(p, 19, 47, 0.22) * 0.45)
    mix(c, [0.44, 0.20, 0.09], ragged(p, 7, 48, 0.02, 5) * 0.5)
    mix(c, [0.24, 0.13, 0.08], ragged(p, 22, 49, 0.22, 8) * 0.5)
    mix(c, [0.24, 0.17, 0.12], ragged(p * [1, 0.4, 1], 34, 50, 0.20, 8) * 0.45)
    return c


def khaki_cloth(p, run, around):
    c = KHAKI * grain(p) * (1 + 0.11 * twill(run, around))[:, None]
    mix(c, [0.24, 0.21, 0.15], ragged(p, 7, 51, 0.10, 6) * 0.55)
    mix(c, [0.54, 0.48, 0.34], ragged(p, 17, 52, 0.26, 9) * 0.45)
    return c


def bloody(c, p, seed, edge, tint=(0.27, 0.035, 0.03), freq=5):
    """Old blood: soaked patches with a broken edge, drier and darker in the middle, and spatter round them."""
    wet = noise(p, freq, seed) + noise(p, freq * 3, seed + 1) * 0.45 + noise(p, freq * 9, seed + 2) * 0.30 - edge
    mix(c, tint, np.clip(wet * 9, 0, 1) * (0.80 + 0.5 * noise(p, 50, seed + 3)))
    mix(c, [0.13, 0.03, 0.028], np.clip(wet * 6 - 0.7, 0, 1) * (0.55 + 0.8 * noise(p, 30, seed + 4)))
    mix(c, tint, ragged(p, 45, seed + 5, 0.36, 14) * step(-0.25, 0.0, wet) * 0.8)


# Holes in his trousers: across the thigh from its middle, height, half width, half height, lean.
HOLES = {1: [(-0.015, 0.665, 0.082, 0.140, 0.25)], -1: [(-0.010, 0.690, 0.060, 0.100, -0.35)]}


def torn(c, p, side):
    """Real holes: a black shadow under the upper edge, raw striped flesh inside, pale threads round it."""
    front = step(-0.02, 0.05, p[:, 0] - np.interp(p[:, 1], [0.35, 0.56, 0.71, 0.96], [0.0, 0.146, 0.080, -0.05]))
    middle = np.interp(p[:, 1], [0.48, 0.63, 0.80, 0.96], [0.316, 0.286, 0.226, 0.178])
    for across, high, wide, tall, lean in HOLES[side]:
        v = p[:, 1] - high
        u = np.abs(p[:, 2]) - middle - across - lean * v
        r = np.hypot(u / wide, v / tall) + 0.42 * noise(p, 26, 171) + 0.26 * noise(p, 70, 172)
        # The blood soaked into the cloth round it.
        mix(c, [0.27, 0.035, 0.032], step(1.95, 1.05, r) * front * (0.72 + 0.7 * noise(p, 18, 173)))
        inside = step(1.0, 0.95, r) * front
        fibre = 0.6 * np.sin(u * 300 + 40 * noise(p, 10, 174)) + 1.6 * noise(p * [1, 0.35, 1], 46, 177)
        flesh = np.array([0.47, 0.13, 0.12]) * (1 + 0.18 * fibre + 0.8 * noise(p, 40, 175))[:, None]
        mix(flesh, [0.70, 0.44, 0.38], step(0.4, 1.2, fibre) * step(0.9, 0.3, r) * 0.45)
        # Shade from the cloth above, and from the side.
        mix(flesh, [0.035, 0.012, 0.014], np.clip(step(0.35, 0.95, v / tall + 0.5 * u / wide) + 0.8 * step(0.78, 0.97, r), 0, 1) * 0.92)
        c += (flesh - c) * inside[:, None]
        mix(c, [0.58, 0.47, 0.32], np.exp(-(((r - 1.05) / 0.045) ** 2)) * front * step(-0.1, 0.15, noise(p, 60, 176) + 0.1) * 0.8)


def trousers(p, name):
    """Olive outside, brown inside, with a side pocket and seams."""
    angle, along = wrap(p, name)
    side = 1 if name[-1] == "R" else -1
    out = np.abs(p[:, 2])
    stack = step(0.72, 0.52, p[:, 1])
    fold = ridges(p[:, 1] * 70 + 3.2 * np.sin(angle * 1.5 + side) + 8 * noise(p, 5, 23)) * stack + 0.7 * ridges(p[:, 1] * 30 + 3.2 * np.cos(angle + 0.6 * side) + 5 * noise(p, 3, 24)) * (1 - stack)
    rib = twill(along, angle * 0.16)
    c = np.array([0.250, 0.175, 0.135]) * grain(p) * (1 + 0.26 * fold + 0.12 * rib)[:, None]
    olive = np.array([0.290, 0.270, 0.190]) * grain(p, 1.4) * (1 + 0.25 * fold + 0.12 * rib)[:, None]
    zone = step(-0.01, 0.01, out - 0.335 + 0.07 * noise(p, 9, 27) + 0.5 * np.maximum(0, p[:, 0] - 0.12)) * step(0.50, 0.54, p[:, 1])
    c += (olive - c) * zone[:, None]
    # A bellows pocket low on the outside of the thigh, and the seam above it.
    u, v = p[:, 0] - 0.02, p[:, 1] - 0.70
    pocket = np.where(out > 0.33, np.maximum(np.abs(u) - 0.105, np.abs(v) - 0.085), 1)
    c *= (1 - 0.35 * np.exp(-((pocket / 0.012) ** 2)))[:, None]
    stitched(c, pocket + 0.012, u + v, (0.52, 0.45, 0.28))
    stitched(c, np.where((out > 0.33) & (np.abs(u) < 0.1), v - 0.048, 1), u, (0.52, 0.45, 0.28))
    stitched(c, np.where(p[:, 0] < 0, out - 0.21, 1), p[:, 1], (0.42, 0.30, 0.18))
    c *= (1 + 0.28 * ridges(p[:, 1] * 150 + 2.6 * np.sin(angle * 2 + side) + 5 * noise(p, 8, 26)) * step(0.47, 0.43, p[:, 1]))[:, None]
    mix(c, [0.15, 0.09, 0.06], step(0.40, 0.33, p[:, 1]) * 0.35)
    bloody(c, p, 28, 0.24)
    return c


GAIN = {"face": 1.9, "tooth": 1.4, "ear": 1.0, "eye": 0.9, "shell": 1.0, "ridge": 1.0, "brim": 0.95, "shield": 1.7, "edge": 0.8, "stud": 1.2, "strap": 1.0, "coat": 0.95, "leaf": 1.1, "collar": 0.8, "hand": 1.1, "finger": 1.2, "hair": 0.7, "sole": 0.8, "neck": 0.7, "tongue": 0.8, "lace": 0.8, "wound": 0.7, "liner": 0.3, "lining": 0.3, "welt": 0.6}


def unwrap(b, size):
    gain = np.array([GAIN.get(p, 1.0) for p in b.part])
    names = np.unique(b.part)
    move = {k: i * 9.0 for i, k in enumerate(names)}
    flat = b.v * gain[:, None]
    flat[:, 0] += [move[k] for k in b.part]
    # The face unrolls from the nape into one chart.
    if b.lod == 0:
        rows = np.flatnonzero(b.part == "face")
        q = b.local[rows]
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.5, q[:, 0], np.sign(q[:, 0]) * (1.5 + (np.abs(q[:, 0]) - 1.5) * 0.35)) * 0.21 * 2, q[:, 1] * 2.3, 0 * q[:, 0]])
    atlas = xatlas.Atlas()
    atlas.add_mesh(flat.astype(np.float32), b.f.astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 8 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 7 if size > 1000 else 3, size < 1000
    atlas.generate(charts, pack)
    _, faces, uv = atlas[0]
    return uv[faces]


def texels(b, uv, size):
    flat = np.concatenate([uv * size, np.zeros((*uv.shape[:2], 1))], 2)
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    return used, face[used], bary[used]


def sky(v, f, where, facing, views=64, size=560):
    """Share of the sky each texel sees."""
    k = np.arange(views) + 0.5
    up, turn = 1 - 1.5 * k / views, np.pi * (1 + 5**0.5) * k
    seen, total = np.zeros(len(where)), np.zeros(len(where))
    mid, scale = v.mean(0), size * 0.9 / np.ptp(v, axis=0).max()
    for h, a in zip(up, turn):
        d = np.array([np.cos(a) * np.sqrt(1 - h * h), h, np.sin(a) * np.sqrt(1 - h * h)])
        r = unit(np.cross([0, 1, 0], d))
        frame = np.stack([r, np.cross(d, r), d])
        place = lambda p: (p - mid) @ frame.T * scale + [size / 2, size / 2, 0]
        _, depth, _ = raster(place(v)[f], size, size)
        at = place(where + facing * 0.004)
        weight = np.clip(facing @ d, 0, 1)
        seen += weight * (map_coordinates(depth, [at[:, 1] - 0.5, at[:, 0] - 0.5], order=0) - at[:, 2] < 2.0)
        total += weight
    return seen / np.maximum(total, 1e-6)


def spread(colour, used, size):
    out = np.zeros((size, size, 3))
    out[used] = colour
    near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return np.clip(np.rint(out[tuple(near)] * 255), 0, 255).astype(np.uint8)


# ---------------------------------------------------------------- the near tier
def without_glow(target):
    """The low sun on the picture's edges is light, not cloth."""
    r, g, b = target.transpose(2, 0, 1)
    glow = ((r > 0.66) & (g > 0.52 * r) & (g < 0.80 * r) & (b < 0.58 * r) & (r - b > 0.30)).astype(np.uint8)
    figure = (b < r * 0.98).astype(np.uint8)
    figure = cv2.morphologyEx(figure, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    # Only along the outline.
    glow &= 1 - cv2.erode(figure, np.ones((29, 29), np.uint8))
    glow = cv2.dilate(glow, np.ones((5, 5), np.uint8))
    return cv2.inpaint(np.rint(target * 255).astype(np.uint8), glow, 5, cv2.INPAINT_TELEA).astype(np.float32) / 255


def lay(target, spots, marks, smoothing=4.0):
    """Picture colour at projected spots, bent so the marks meet."""
    marks = np.array(marks, float)
    shift = RBFInterpolator(marks[:, 0], marks[:, 1] - marks[:, 0], kernel="thin_plate_spline", smoothing=smoothing)
    q = spots[:, :2] + shift(spots[:, :2])
    return sample(target, q[:, 0] - 0.5, q[:, 1] - 0.5), q


def stretch(target, spots, marks):
    """One straight fit of a limb onto the picture: nothing smears."""
    marks = np.array(marks, float)
    a, c = marks[:, 0], marks[:, 1]
    m = np.linalg.lstsq(np.c_[a, np.ones(len(a))], c, rcond=None)[0]
    q = np.c_[spots[:, :2], np.ones(len(spots))] @ m
    return sample(target, q[:, 0] - 0.5, q[:, 1] - 0.5), q


def stitched(c, away, along, tint=(0.80, 0.52, 0.24)):
    """A seam at distance 0: its groove and the thread on it, in metres."""
    c *= (1 - 0.35 * np.exp(-((away / 0.0065) ** 2)))[:, None]
    mix(c, tint, step(0.0036, 0.0020, np.abs(away)) * ((along % 0.018) < 0.012) * 0.75)


def coat_paint(p):
    """The whole coat from its cut: tape round the ribs and the hem, a yoke, seams, soot and old blood."""
    core = np.interp(p[:, 1], *body._SPINE)
    turn = np.arctan2(p[:, 2], p[:, 0] - core)
    r = np.hypot(p[:, 2], p[:, 0] - core)
    front = p[:, 0] > core
    run = turn * r
    out = orange_cloth(p, p[:, 1], run)
    crease = np.sin(turn * 9 + p[:, 1] * 11 + 7 * noise(p, 4, 41)) * step(1.5, 1.2, p[:, 1])
    out *= (0.97 + 0.10 * crease)[:, None]
    # The lower corners of the skirt are faded to khaki.
    khaki = khaki_cloth(p, p[:, 1], run)
    out += (khaki - out) * (step(0.27, 0.31, np.abs(p[:, 2]) + 0.05 * noise(p, 10, 61)) * step(0.97, 0.94, p[:, 1]))[:, None]
    # Rolls: shadow in the grooves.
    out *= (1 - 0.45 * np.exp(-(((p[:, 1] - 1.058) / 0.014) ** 2)) - 0.45 * np.exp(-(((p[:, 1] - 0.962) / 0.014) ** 2)) - 0.40 * np.exp(-(((p[:, 1] - 1.166) / 0.012) ** 2)))[:, None]
    # Soot over the shoulders, the yoke's seam, the middle seam behind.
    mix(out, [0.150, 0.095, 0.095], step(1.50, 1.68, p[:, 1] + 0.16 * noise(p, 6, 62)) * step(0.34, 0.22, np.abs(p[:, 2]) + 0.10 * noise(p, 8, 63)) * 0.85)
    stitched(out, np.where(front, 1, p[:, 1] - 1.44 + 0.10 * np.abs(p[:, 2])), p[:, 2])
    stitched(out, np.where(front, 1, p[:, 2]), p[:, 1])
    stitched(out, np.where(np.abs(p[:, 0] - core) < 0.05, p[:, 0] - core, 1), p[:, 1])
    bloody(out, p * [1, 0.5, 1], 64, 0.30)
    mix(out, [0.27, 0.035, 0.03], step(1.46, 1.62, p[:, 1]) * step(0.18, 0.28, np.abs(p[:, 2])) * ragged(p, 13, 65, np.where(p[:, 2] > 0, -0.02, 0.16), 6) * (0.8 + 0.6 * noise(p, 45, 66)))
    mix(out, [0.26, 0.13, 0.07], ragged(p, 5, 35, 0.22) * 0.35)
    # Tape.
    reflective(out, p[:, 1] - 1.222 - 0.010 * np.sin(turn * 3), run, p, 0.056)
    reflective(out, p[:, 1] - 0.915 - 0.012 * np.sin(turn * 2 + 1), run, p, 0.030)
    # Hem: stitched, then loose threads with gaps between them.
    stitched(out, p[:, 1] - 0.876, run)
    fray = noise(np.column_stack([turn * 0.36, p[:, 1] * 0.12, 0 * run]), 170, 36)
    low = step(0.872, 0.846, p[:, 1])
    mix(out, [0.62, 0.45, 0.24], low * step(0.05, 0.18, fray) * 0.75)
    mix(out, [0.09, 0.05, 0.035], low * step(0.0, -0.14, fray) * 0.85)
    return out


def shirt_paint(p):
    """A pale undershirt, hanging in folds and streaked with blood that ran down from the throat."""
    c = np.tile([0.68, 0.62, 0.54], (len(p), 1)) * grain(p, 0.6)
    c *= (1 + 0.13 * np.sin(p[:, 2] * 105 + 9 * noise(p, 6, 71)) + 0.05 * np.sin(p[:, 2] * 420))[:, None]
    lane = p * [1, 0.16, 1]
    mix(c, [0.60, 0.30, 0.29], ragged(lane, 12, 73, 0.02, 5) * 0.5)
    mix(c, [0.44, 0.03, 0.035], ragged(lane, 24, 72, 0.16 - 0.10 * step(1.52, 1.70, p[:, 1]), 11) * 0.92)
    mix(c, [0.30, 0.02, 0.025], ragged(lane, 30, 74, 0.27, 12) * 0.8)
    return c


# Across him (his right positive) and height, along the front of the coat.
CHAIN = [(0.315, 1.395), (0.235, 1.425), (0.165, 1.475), (0.135, 1.425), (0.095, 1.462), (0.050, 1.418), (0.000, 1.440), (-0.050, 1.425), (-0.105, 1.492), (-0.150, 1.505), (-0.180, 1.462), (-0.215, 1.488), (-0.315, 1.470)]
POCKETS = [(0.222, 1.325, 0.10), (-0.225, 1.345, -0.10)]


def along_line(z, y, line):
    """Distance to a broken line and the way run along it."""
    best, run, gone = np.full(len(z), 9.0), np.zeros(len(z)), 0.0
    for a, b in zip(np.array(line[:-1]), np.array(line[1:])):
        d, long = b - a, np.linalg.norm(b - a)
        t = np.clip(((z - a[0]) * d[0] + (y - a[1]) * d[1]) / long**2, 0, 1)
        far = np.hypot(z - a[0] - t * d[0], y - a[1] - t * d[1])
        nearer = far < best
        best[nearer], run[nearer] = far[nearer], gone + t[nearer] * long
        gone += long
    return best, run


def front_paint(c, p):
    """What is sewn on the front: two flap pockets, and the broken zip that hangs across him like a chain."""
    z, y = p[:, 2], p[:, 1]
    for mid, high, tilt in POCKETS:
        u, v = z - mid - 0.1 * (y - high), y - high - tilt * (z - mid)
        box = np.maximum(np.abs(u) - 0.056, np.abs(v) - 0.062)
        flap = np.maximum(np.abs(u) - 0.062, np.abs(v - 0.045) - 0.022)
        c *= (1 - 0.55 * np.exp(-((np.maximum(box, 0) / 0.010) ** 2)) * (box > 0) - 0.55 * np.exp(-(((v - 0.017) / 0.007) ** 2)) * (np.abs(u) < 0.060))[:, None]
        mix(c, [0.60, 0.42, 0.25], np.exp(-(((box + 0.006) / 0.006) ** 2)) * 0.75)
        mix(c, [0.66, 0.36, 0.17], step(0.002, -0.002, flap) * 0.6)
        mix(c, [0.72, 0.55, 0.36], np.exp(-(((flap + 0.005) / 0.005) ** 2)) * 0.8)
        mix(c, [0.16, 0.09, 0.06], step(0.009, 0.006, np.hypot(u, v - 0.036)))
        mix(c, [0.70, 0.62, 0.48], step(0.005, 0.003, np.hypot(u, v - 0.037)))
    far, run = along_line(z, y, CHAIN)
    c *= (1 - 0.55 * step(0.034, 0.014, far))[:, None]
    mix(c, [0.055, 0.045, 0.045], step(0.0175, 0.0145, far))
    mix(c, [0.46, 0.41, 0.36], step(0.0100, 0.0070, far) * ((run % 0.0125) < 0.0062) * 0.9)


_view = {}


def picture_spots(points, mode="head"):
    """Rest spots of trunk and head on the picture."""
    if not _view:
        d = np.load(HERE / "paint/pose.npz")
        _view.update(bones=dict(zip(d["names"], d["bones"])), m=d["proj"] @ d["view"])
    p = np.asarray(points, float)
    v = np.c_[p, np.ones(len(p))]
    if mode == "head":
        q = v @ _view["bones"]["head"].T
    else:
        t = step(0.94, 1.26, p[:, 1])[:, None]
        q = v @ _view["bones"]["hip"].T * (1 - t) + v @ _view["bones"]["torso"].T * t
    c = np.c_[q, np.ones(len(q))] @ _view["m"].T
    c = c[:, :3] / c[:, 3:]
    return np.column_stack([ZOOM * (c[:, 0] + 1) / 2 * W + LEFT, ZOOM * (1 - c[:, 1]) / 2 * H + TOP, -c[:, 2]])


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "cuff", "hand", "finger", "welt"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.04])


# What the bench's midday light shows for each paint value, measured on this figure.


# What the bench's midday light shows for each paint value, measured on this family.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.01, 0.06, 0.17, 0.29, 0.43, 0.55, 0.68, 0.79, 0.92, 1.0]
BRIGHT = ("shell", "brim", "ridge", "coat", "sleeve", "strap", "edge", "shield", "stud")


def grade(c, kind):
    """Paint that comes out as the picture once the game's flat light is on it."""
    grey = (c @ LUMA)[:, None]
    vivid = np.isin(kind, BRIGHT)
    c = np.clip((grey + (c - grey) * np.where(vivid, 1.06, 0.95)[:, None]) * np.where(vivid, 1.02, 1.06)[:, None], 0.105, 1)
    return np.interp(c, SHOWN, PAINT)


def bare(p):
    """Skin the picture never shows."""
    c = np.tile([0.40, 0.405, 0.305], (len(p), 1)) * (1 + 0.35 * noise(p, 20, 131) + 0.22 * noise(p, 62, 132))[:, None]
    mix(c, [0.43, 0.10, 0.09], ragged(p * [1, 0.5, 1], 10, 133, 0.10, 8) * 0.8)
    return c


def paint_near(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    cloth = without_glow(target)
    posed, screen, eye = picture_pose(b)
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, spot, local = at(b.v), unit(at(normals(b.v, b.f))), at(screen), at(b.local)
    facing = (unit(at(normals(posed, b.f))) * unit(eye - at(posed))).sum(1)
    kind = b.part[b.f[face][:, 0]]
    seen_face, depth, _ = raster(screen[b.f], W, H)
    pix = [spot[:, 1] - 0.5, spot[:, 0] - 0.5]
    shown = map_coordinates(maximum_filter(depth, 3), pix, order=0) - spot[:, 2] < 0.0007
    r, g, bl = target.transpose(2, 0, 1)
    slate = cv2.morphologyEx(((bl > r * 1.06) & (g > r * 1.01)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    slate = cv2.dilate(slate, np.ones((9, 9), np.uint8)).astype(float)
    hands = np.zeros((H, W), np.uint8)
    cv2.fillPoly(hands, [np.array(s) for s in HANDS], 1)
    hands = cv2.blur(cv2.dilate(hands, np.ones((13, 13), np.uint8)).astype(float), (9, 9))
    free = lambda q: 1 - map_coordinates(hands, [q[:, 1], q[:, 0]], order=1)
    amount = step(0.20, 0.46, facing) * shown
    clear = lambda q: map_coordinates(slate, [q[:, 1] - 0.5, q[:, 0] - 0.5], order=1) < 0.2
    out = np.tile([0.3, 0.2, 0.2], (len(where), 1)).astype(float)

    # Pieces laid on through the extremes of their seen part.
    owner = b.part[b.f[:, 0]]
    right = b.v[b.f].mean(1)[:, 2] > 0
    picture, share = np.zeros((len(where), 3)), np.zeros(len(where))
    for name, (kinds, side) in PIECES.items():
        rows = np.flatnonzero(np.isin(kind, kinds) & ((side == 0) | ((where[:, 2] > 0) == (side > 0))))
        mine = np.isin(owner, kinds) & ((side == 0) | (right == (side > 0)))
        ys, xs = np.nonzero(np.isin(seen_face, np.flatnonzero(mine)))
        marks = []
        for (dx, dy), goal in zip(WAYS, EDGES[name]):
            k = np.argmax(xs * dx + ys * dy)
            marks.append(((xs[k], ys[k]), goal))
        colour, q = stretch(target if side == 0 else cloth, spot[rows], marks)
        a = amount[rows] * clear(q)
        if name[:-1] in ("leg", "cuff"):
            a = a * free(q)
        picture[rows], share[rows] = colour, a
        if name[:-1] in ("hand", "boot"):
            out[rows] = fold_on(where[rows], colour, a, name) * (0.94 + 0.22 * noise(where[rows], 7, 11))[:, None]
            calm = colour[a > 0.6].mean(0)
            out[rows] = calm + (out[rows] - calm) * 0.9
            out[rows] += (colour - out[rows]) * a[:, None]

    helmet_paint(out, target, where, normal, local, spot, kind, amount, picture, share, clear)

    # Coat.
    lift = lambda marks, mode="head": [(picture_spots([a], mode)[0, :2], c) for a, c in marks]
    rows = np.flatnonzero(kind == "coat")
    p = where[rows]
    base = coat_paint(p)
    gap = open_at(p)
    shirt = shirt_paint(p)
    base += (shirt - base) * step(0.004, -0.004, gap)[:, None]
    stitched(base, np.where(gap < 0.4, gap - 0.014, 1), p[:, 1])
    colour, q = lay(target, spot[rows], lift(COAT, "coat"), 1.0)
    front = step(-0.02, 0.06, p[:, 0] - np.interp(p[:, 1], *body._SPINE))
    a = amount[rows] * clear(q) * free(q) * front * step(1.735, 1.70, p[:, 1])
    # Behind the raised right cuff and past his left flank the picture shows other things.
    a *= step(0.36, 0.30, p[:, 2]) * step(-0.34, -0.30, p[:, 2]) * step(0.14, 0.36, facing[rows]) / np.maximum(step(0.20, 0.46, facing[rows]), 0.3)
    # Below the ribs he folds over himself in the picture's pose: the rolls and the skirt keep their own cloth.
    a = np.minimum(a, 1) * step(1.235, 1.262, p[:, 1])
    # His own chin and mouth hang in front of the collar there.
    chin = np.zeros((H, W), np.uint8)
    cv2.fillPoly(chin, [np.array([(490, 290), (700, 290), (700, 400), (655, 452), (590, 462), (535, 432), (505, 380)])], 1)
    a *= 1 - map_coordinates(cv2.blur(chin.astype(float), (15, 15)), [q[:, 1], q[:, 0]], order=1)
    # He leans so far there that the picture only smears over him: a breath of its shading, the cut itself is drawn.
    a *= 0.12
    run_ = np.exp(-(((p[:, 2] + 0.02 - 0.03 * np.sin(p[:, 1] * 14)) / 0.085) ** 2)) * front * step(1.27, 1.22, p[:, 1])
    mix(base, [0.36, 0.04, 0.035], run_ * ragged(p * [1, 0.35, 1], 13, 68, 0.06, 8) * 0.8)
    mix(base, [0.13, 0.03, 0.028], run_ * ragged(p * [1, 0.35, 1], 24, 69, 0.10, 8) * 0.7)
    base += (colour - base) * a[:, None]
    sewn = np.flatnonzero((p[:, 0] > np.interp(p[:, 1], *body._SPINE)) & (p[:, 1] > 1.2))
    part = base[sewn]
    front_paint(part, p[sewn])
    base[sewn] = part
    out[rows] = base
    rows = np.flatnonzero(kind == "lining")
    out[rows] = np.array([0.27, 0.20, 0.15]) * grain(where[rows])

    # Sleeves: ring numbers run down `local`; the tape sits on rings 4 to 6.
    for side, name in ((1, "sleeveR"), (-1, "sleeveL")):
        rows = np.flatnonzero((kind == "sleeve") & (where[:, 2] * side > 0))
        p = where[rows]
        angle, along = wrap(p, name)
        c = orange_cloth(p, along, angle * 0.16)
        fold = ridges(along * 48 + 2.4 * np.sin(angle * 2 + side) + 9 * noise(p, 5, 23))
        c *= (1 + 0.10 * fold)[:, None]
        near = coat_paint(p)
        c += (near - c) * step(-0.02, -0.12, along + 0.05 * noise(p, 9, 81))[:, None]
        bloody(c, p, 82, 0.13 if side > 0 else 0.26, freq=7)
        stitched(c, np.where(np.abs(np.abs(angle) - 1.6) < 0.4, (np.abs(angle) - 1.6) * 0.16, 1), along)
        ring = local[rows][:, 1]
        reflective(c, (ring - 5.02) * 0.040 * np.where(ring > 5, 1.0, 1.0), angle * 0.16, p, 0.041)
        out[rows] = c
        rows = np.flatnonzero((kind == "cuff") & (where[:, 2] * side > 0))
        p = where[rows]
        angle, along = wrap(p, name)
        ring = local[rows][:, 1]
        c = khaki_cloth(p, along, angle * 0.16)
        c *= (1 + 0.17 * ridges(ring * 5.2 + 1.6 * np.sin(angle * 2 + side) + 5 * noise(p, 7, 83)))[:, None]
        # The thick frayed lip, and the dark inside.
        mix(c, [0.44, 0.34, 0.20], np.exp(-(((ring - 5.1) / 0.16) ** 2)) * 0.45)
        stitched(c, (ring - 4.6) * 0.045, angle * 0.17, (0.62, 0.50, 0.30))
        inner = step(5.6, 6.6, ring)
        a = share[rows] * (1 - step(5.2, 5.6, ring)) * 0.62
        c += (picture[rows] - c) * a[:, None]
        c *= (1 - 0.72 * inner)[:, None]
        out[rows] = c

    # Trousers: the picture where it shows them, tape round the rolled cuff.
    for name in ("legR", "legL"):
        side = 1 if name[-1] == "R" else -1
        rows = np.flatnonzero((kind == "leg") & (where[:, 2] * side > 0))
        p = where[rows]
        c = trousers(p, name)
        ring = local[rows][:, 1]
        a = share[rows] * step(7.0, 6.7, ring) * step(0.42, 0.68, facing[rows]) * 0.30
        # The picture's legs stand in the coat's shadow.
        lum = np.maximum(picture[rows] @ LUMA, 0.01)
        picture[rows] *= (np.maximum(lum, 0.55 * lum + 0.085) / lum)[:, None]
        c += (picture[rows] - c) * a[:, None]
        angle, along = wrap(p, name)
        reflective(c, (ring - 7.5) * 0.068, angle * 0.19, p, 0.033)
        torn(c, p, side)
        mix(c, [0.12, 0.07, 0.05], np.exp(-(((ring - 6.55) / 0.3) ** 2)) * 0.6)
        c *= (1 - 0.6 * step(9.0, 10.0, ring))[:, None]
        out[rows] = c

    # Raw ends: wet meat, a dark ring of marrow round the bone.
    rows = np.flatnonzero(kind == "wound")
    p, (_, v) = where[rows], local[rows].T
    flesh = np.tile([0.46, 0.035, 0.04], (len(rows), 1)) * (0.95 + 1.3 * noise(p, 26, 111) + 0.7 * noise(p, 70, 112))[:, None]
    mix(flesh, [0.62, 0.30, 0.20], np.exp(-(((v - 0.42) / 0.05) ** 2)) * 0.45)
    mix(flesh, [0.10, 0.010, 0.014], np.exp(-(((v - 0.80) / 0.07) ** 2)) * 0.9 + step(0.12, 0.0, v) * 0.6)
    mix(flesh, [0.74, 0.62, 0.46], step(0.86, 0.90, v))
    mix(flesh, [0.20, 0.03, 0.03], step(0.965, 0.985, v))
    out[rows] = flesh

    # Collar: faded khaki inside, orange outside.
    for part in ("leaf", "collar"):
        rows = np.flatnonzero(kind == part)
        p, (s, v) = where[rows], local[rows].T
        c = np.array([0.30, 0.305, 0.235]) * grain(p) * (1 + 0.12 * twill(s * 0.3, v * 0.2))[:, None]
        mix(c, [0.40, 0.045, 0.035], ragged(p, 10, 91, 0.16, 8) * 0.75)
        outer = step(1.02, 1.06, v) if part == "leaf" else step(0.50, 0.56, v)
        c += (orange_cloth(p, v * 0.2, s * 0.4) * 0.72 - c) * outer[:, None]
        if part == "leaf":
            grid = np.array([body.LEAF[0], body.LEAF[1], body.LEAF[2]])
            marks = [(picture_spots([grid[{0.0: 0, 0.45: 1, 1.0: 2}[w], k]], "coat")[0, :2], goal) for k, w, goal in LEAF]
            twin = p * [1, 1, 0] + np.abs(p) * [0, 0, 1]
            colour, q = lay(target, picture_spots(twin, "coat"), marks, 1.0)
            a = step(1.02, 0.97, v) * clear(q) * step(0.80, 0.55, s) * 0.9
            c += (colour - c) * a[:, None]
        else:
            mix(c, [0.150, 0.095, 0.095], outer * 0.6)
        rim_ = 1.0 if part == "leaf" else 0.5
        mix(c, [0.42, 0.28, 0.15], np.exp(-(((v - rim_) / 0.03) ** 2)) * 0.45)
        stitched(c, (v - rim_ + 0.10) * 0.14, s * 0.35, (0.55, 0.42, 0.25))
        out[rows] = c

    head_paint(out, target, where, normal, spot, local, kind, amount, facing, lift)
    boots_and_hands(out, where, normal, local, kind, share)
    light = 0.42 + 0.68 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    soft = np.isin(kind, ("coat", "sleeve", "cuff", "leg", "leaf", "collar", "boot", "sole", "lace", "welt", "shell", "shield"))
    light[soft] = 0.64 + 0.40 * (light[soft] - 0.42) / 0.68
    # Seen paint already carries the picture's shade.
    light = 1 - (1 - np.minimum(light, 1.06)) * (1 - 0.6 * amount)
    skin_ = np.isin(kind, ("face", "tooth", "ear"))
    light[skin_] = 1 - (1 - light[skin_]) * 0.45
    light[kind == "lining"] = 0.85
    light[kind == "hair"] = np.maximum(light[kind == "hair"], 0.72)
    light[kind == "neck"] = np.maximum(light[kind == "neck"], 0.80)
    out *= light[:, None] ** np.array([0.90, 1.02, 1.05])
    return used, where, normal, kind, grade(np.clip(out, 0, 1), kind)


def calm(c, top):
    """Takes the picture's own shine off."""
    lum = np.maximum(c @ LUMA, 1e-3)
    return c * (np.where(lum > top, top + (lum - top) * 0.25, lum) / lum)[:, None]


def helmet_paint(out, target, where, normal, local, spot, kind, amount, picture, share, clear):
    lift = lambda marks: [(picture_spots([a])[0, :2], c) for a, c in marks]
    rows = np.flatnonzero(np.isin(kind, ("shell", "ridge", "strap")))
    h = to_head(where[rows])
    turn = np.arctan2(h[:, 2], h[:, 0] - body.HELMET_U)
    up = h[:, 1] - body.BRIM_V
    c = np.tile([0.38, 0.065, 0.045], (len(rows), 1)) * grain(h, 1.6)
    mix(c, [0.21, 0.085, 0.055], ragged(h, 8, 151, -0.04, 5) * 0.8)
    mix(c, [0.13, 0.065, 0.045], ragged(h * [1, 0.5, 1], 17, 152, 0.08, 9) * 0.75)
    mix(c, [0.075, 0.05, 0.045], ragged(h * [1, 3, 1], 11, 156, 0.17, 14) * 0.8)
    mix(c, [0.50, 0.40, 0.33], ragged(h * [1, 6, 1], 20, 157, 0.33, 16) * 0.6)
    mix(c, [0.50, 0.15, 0.09], ragged(h, 26, 153, 0.27, 12) * 0.5)
    mix(c, [0.10, 0.05, 0.04], ragged(h * [1, 2, 1], 42, 155, 0.24, 10) * 0.7)
    # Seams of the eight gores.
    seam = np.abs(((turn / (np.pi / 4)) + 0.5) % 1 - 0.5) * (np.pi / 4) * 0.23
    c *= (1 - 0.5 * np.exp(-(((seam - 0.011) / 0.004) ** 2)))[:, None]
    mix(c, [0.62, 0.13, 0.08], np.exp(-((seam / 0.006) ** 2)) * 0.6)
    # Lime trapezoids between the seams, over the strap.
    lime = LIME * grain(h, 1.2)
    mix(lime, [0.60, 0.56, 0.42], step(0.0, 0.03, up - 0.10) * 0.7)
    mix(lime, [0.30, 0.17, 0.06], ragged(h, 22, 154, 0.12, 9) * 0.7)
    for middle in (1.02, -1.02, 2.36, -2.36):
        d = np.abs(np.arctan2(np.sin(turn - middle), np.cos(turn - middle))) * 0.23
        on = step(0.004, 0.0, np.maximum(d - 0.040 + 0.14 * (up - 0.06), np.abs(up - 0.092) - 0.040)) * (kind[rows] == "shell")
        c += (lime - c) * on[:, None]
    strap = kind[rows] == "strap"
    leather = np.array([0.20, 0.115, 0.075]) * grain(h, 1.3)
    c[strap] = leather[strap]
    stitched(c, np.where(strap, up - 0.016, 1), turn * 0.23, (0.42, 0.28, 0.17))
    stitched(c, np.where(strap, up - 0.038, 1), turn * 0.23, (0.42, 0.28, 0.17))
    a = share[rows] * step(0.30, 0.60, amount[rows]) * step(0.02, -0.02, turn - 1.75) * step(-0.95, -0.85, turn)
    # The painted plate must not land beside the modelled one.
    near_plate = step(0.80, 0.90, np.abs(turn)) + step(0.235, 0.25, up)
    out[rows] = c + (calm(picture[rows], 0.24) - c) * (a * np.clip(near_plate, 0, 1) * 0.85)[:, None]

    rows = np.flatnonzero(kind == "brim")
    h, (turn, k) = to_head(where[rows]), local[rows].T
    c = np.tile([0.30, 0.155, 0.095], (len(rows), 1)) * grain(h, 1.3)
    mix(c, [0.14, 0.075, 0.05], ragged(h, 9, 161, 0.02, 6) * 0.8)
    mix(c, [0.46, 0.30, 0.17], ragged(h, 19, 162, 0.24, 9) * 0.6)
    red = np.tile([0.40, 0.06, 0.045], (len(rows), 1)) * grain(h, 1.6)
    mix(red, [0.24, 0.09, 0.06], ragged(h, 18, 163, 0.12, 9) * 0.8)
    reach = np.hypot((h[:, 0] - body.HELMET_U) / body.HAT_U, h[:, 2] / body.HAT_W)
    c += (red - c) * step(body.REACH - 0.085, body.REACH - 0.06, reach)[:, None]
    c *= (1 - 0.5 * np.exp(-(((reach - body.REACH + 0.075) / 0.012) ** 2)))[:, None]
    below = normal[rows] @ np.array([-body.S, body.C, 0]) < -0.35
    a = share[rows] * 0.8 * ~below
    c += (picture[rows] - c) * a[:, None]
    c[below & (reach < body.REACH - 0.02)] *= 0.65
    out[rows] = c

    rows = np.flatnonzero(np.isin(kind, ("shield", "edge", "stud")))
    colour, q = lay(target, spot[rows], lift(SHIELD), 1.0)
    c = np.array([0.115, 0.085, 0.080]) * grain(where[rows], 1.6)
    front = kind[rows] == "shield"
    a = np.where(front, 1.0, 0.0) * step(0.1, 0.3, amount[rows])
    out[rows] = c + (colour - c) * a[:, None]
    steel = kind[rows] == "stud"
    out[rows[steel]] = np.array([0.62, 0.64, 0.68]) * grain(where[rows[steel]], 1.2)
    out[rows[kind[rows] == "edge"]] *= [2.0, 1.5, 1.3]


def head_paint(out, target, where, normal, spot, local, kind, amount, facing, lift):
    rows = np.flatnonzero(kind == "face")
    h = to_head(where[rows])
    marks = [(skin(*a), c) for a, c in FACE]
    # The picture's near half serves both sides; the far half only where it is well seen.
    own, q = lay(target, spot[rows], lift(marks), 0.5)
    other, q2 = lay(target, picture_spots(where[rows] * [1, 1, -1]), lift(marks), 0.5)
    pale = np.tile([0.47, 0.475, 0.385], (len(rows), 1)) * (0.94 + 0.35 * noise(h, 24, 57) + 0.25 * noise(h, 70, 58))[:, None]
    mix(pale, [0.40, 0.07, 0.06], ragged(h * [1, 0.45, 1], 11, 59, 0.14, 9) * 0.8)
    mix(pale, [0.27, 0.27, 0.205], ragged(h * [1, 2.2, 1], 16, 60, 0.12, 6) * 0.45)
    good = np.maximum(step(-0.012, 0.012, h[:, 2]), step(0.42, 0.7, facing[rows]) * step(668, 655, q[:, 0]))
    c = other + (own - other) * good[:, None]
    wide = np.abs(np.arctan2(h[:, 2], h[:, 0]))
    c += (pale - c) * np.maximum(step(0.80, 1.05, wide), step(-0.066, -0.088, h[:, 1]))[:, None]
    # Above the eyes the picture's brim gets in the way: a bruised brow instead.
    brow = np.tile([0.36, 0.27, 0.22], (len(rows), 1)) * grain(h, 1.3)
    mix(brow, [0.45, 0.45, 0.36], step(0.232, 0.262, h[:, 1]) * 0.8)
    c += (brow - c) * step(0.212, 0.222, h[:, 1] - 0.12 * np.maximum(0, np.abs(h[:, 2]) - 0.05))[:, None]
    slate = (c[:, 2] > c[:, 0] * 1.05) & (c[:, 1] > c[:, 0])
    c[slate] = pale[slate]
    c *= (1 - 0.5 * step(-0.064, -0.095, h[:, 1]))[:, None]
    mix(c, [0.13, 0.085, 0.06], np.maximum(step(0.285, 0.31, h[:, 1]), step(1.75, 2.0, wide)))
    m, e = mouth_r(h[:, 2], h[:, 1]), eye_r(h[:, 2], h[:, 1])
    m[h[:, 0] < 0] = e[h[:, 0] < 0] = 9
    side_ = np.abs(h[:, 2])
    front_ = h[:, 0] > 0.05
    # The picture's skin is stretched over the longer face: calm it, and redraw the lip under the nose, the folds and the jaw.
    muzzle = np.exp(-((side_ / 0.052) ** 4)) * step(0.076, 0.088, h[:, 1]) * step(0.134, 0.122, h[:, 1])
    clean = pale * 1.06
    c += (clean - c) * (front_ * step(1.7, 2.6, e) * step(0.205, 0.165, h[:, 1]) * np.maximum(0.62, muzzle))[:, None]
    fold = np.exp(-(((side_ - 0.034 - (0.136 - h[:, 1]) * 0.62) / 0.0065) ** 2)) * step(0.144, 0.128, h[:, 1]) * step(0.010, 0.050, h[:, 1])
    mix(c, [0.17, 0.095, 0.080], front_ * fold * 0.6)
    ridge = np.exp(-(((side_ - 0.047 - (0.136 - h[:, 1]) * 0.62) / 0.008) ** 2)) * step(0.144, 0.128, h[:, 1]) * step(0.010, 0.050, h[:, 1])
    ridge = ridge + np.exp(-(((side_ - 0.100) / 0.026) ** 2) - (((h[:, 1] - 0.148) / 0.013) ** 2)) + np.exp(-((side_ / 0.040) ** 2) - (((h[:, 1] + 0.050) / 0.014) ** 2))
    mix(c, [0.62, 0.61, 0.49], front_ * ridge * 0.45)
    mix(c, [0.40, 0.045, 0.04], front_ * step(1.0, 1.1, m) * step(0.10, 0.02, h[:, 1]) * ragged(h * [1, 0.16, 1], 34, 163, 0.34, 9) * 0.8)
    # Red raw lips, then black red inside.
    mix(c, [0.36, 0.055, 0.06], np.exp(-(((m - 1.08) / 0.07) ** 2)) * 0.8)
    mix(c, [0.26, 0.05, 0.055], step(1.03, 0.97, m))
    mix(c, [0.085, 0.015, 0.022], step(0.93, 0.80, m))
    # Shade beside the nose and under its tip, and in the hollow of the cheek.
    c *= (1 - front_ * (0.42 * np.exp(-(((side_ - 0.033) / 0.010) ** 2)) * step(0.126, 0.142, h[:, 1]) * step(0.235, 0.205, h[:, 1]) + 0.45 * np.exp(-((side_ / 0.030) ** 2) - (((h[:, 1] - 0.127) / 0.008) ** 2)) + 0.42 * np.exp(-(((side_ - 0.096 - (h[:, 1] - 0.07) * 0.25) / 0.018) ** 2) - (((h[:, 1] - 0.070) / 0.045) ** 2))))[:, None]
    mix(c, [0.60, 0.57, 0.46], front_ * np.exp(-((side_ / 0.010) ** 2)) * step(0.136, 0.152, h[:, 1]) * step(0.235, 0.215, h[:, 1]) * 0.6)
    # The glowing ball sits in a dark, bloodied socket.
    # The picture's glow spreads over half the face; most of it goes back to skin.
    red = step(1.5, 2.6, c[:, 0] / np.maximum(c[:, 1], 0.02)) * step(1.7, 2.3, e) * (h[:, 1] > 0.135) * (h[:, 0] > 0.05)
    mix(c, [0.44, 0.42, 0.33], red * (0.70 + 0.5 * noise(h, 30, 160)))
    mix(c, [0.30, 0.05, 0.045], step(2.2, 1.4, e) * 0.5)
    mix(c, [0.10, 0.02, 0.025], step(1.45, 1.0, e) * 0.9)
    out[rows] = c
    rows = np.flatnonzero(kind == "ear")
    h = to_head(where[rows])
    c = bare(h * 1.2) * 1.1
    ring = local[rows][:, 1]
    mix(c, [0.42, 0.10, 0.08], ragged(h, 22, 72, 0.12, 6) * 0.55)
    mix(c, [0.16, 0.07, 0.06], np.exp(-(((ring - 0.62) / 0.13) ** 2)) * 0.7 + step(0.42, 0.30, ring) * 0.65)
    mix(c, [0.56, 0.52, 0.41], np.exp(-(((ring - 0.93) / 0.07) ** 2)) * 0.55)
    out[rows] = c * (1 + 0.3 * noise(h, 40, 71))[:, None]
    # Lids for a blink and for death: a dark lash line over a bruised fold.
    rows = np.flatnonzero(kind == "eye")
    a, b = local[rows].T
    c = np.tile([0.40, 0.20, 0.17], (len(rows), 1)) * (0.95 + 0.5 * noise(where[rows], 70, 74) + 0.15 * b)[:, None]
    mix(c, [0.035, 0.012, 0.015], np.exp(-(((b + 0.30 - 0.25 * a * a) / 0.13) ** 2)))
    mix(c, [0.20, 0.08, 0.075], np.exp(-(((b - 0.45 + 0.3 * a * a) / 0.12) ** 2)) * 0.6 + step(0.8, 1.0, np.hypot(a, b)) * 0.7)
    out[rows] = c
    rows = np.flatnonzero(kind == "tooth")
    p = to_head(where[rows])
    c = np.tile([0.58, 0.49, 0.32], (len(rows), 1))
    mix(c, [0.42, 0.20, 0.12], step(0.35, 0.0, local[rows][:, 1]) * 0.8 + 0.2 * (np.abs(local[rows][:, 0] - 0.5) > 0.36))
    out[rows] = c * (1 + 0.35 * noise(p, 60, 75))[:, None]
    rows = np.flatnonzero(kind == "tongue")
    p = to_head(where[rows])
    c = np.tile([0.40, 0.080, 0.085], (len(rows), 1))
    mix(c, [0.16, 0.03, 0.04], np.exp(-((p[:, 2] / 0.006) ** 2)) * 0.7 + step(0.13, 0.09, p[:, 0]) * 0.7)
    out[rows] = c * (1 + 0.5 * noise(p, 70, 77))[:, None]
    rows = np.flatnonzero(kind == "liner")
    out[rows] = [0.12, 0.07, 0.055]
    rows = np.flatnonzero(kind == "neck")
    p = where[rows]
    c = bare(p) * 1.05
    mix(c, [0.42, 0.03, 0.03], ragged(p * [1, 0.22, 1], 15, 135, 0.06, 9) * 0.9)
    # The throat under the jaw: bare skin and two cords, no blood, as the crawl stretches it.
    # Kept cold and dark: the game adds a warm bounce to what faces the ground.
    throat = np.array([0.235, 0.315, 0.235]) * grain(p, 0.8) * (0.90 + 0.10 * np.exp(-(((np.abs(p[:, 2]) - 0.045) / 0.014) ** 2)))[:, None]
    c += (throat - c) * step(0.74, 0.80, local[rows][:, 1])[:, None]
    c *= (1 - 0.45 * step(0.80, 1.0, local[rows][:, 1]))[:, None]
    out[rows] = c * (0.70 + 0.30 * step(1.66, 1.76, p[:, 1]))[:, None]
    rows = np.flatnonzero(kind == "hair")
    h = to_head(where[rows])
    along, seed = local[rows].T
    # Strands run down each lock in waves.
    lane = np.column_stack([np.arctan2(h[:, 2], h[:, 0] - 0.02) * 0.17 + 0.009 * np.sin(along * 15 + seed * 40), h[:, 1] * 0.10, seed * 0.05])
    streak = noise(lane, 260, 81) + 0.9 * noise(lane, 620, 82) + 0.3 * (seed - 0.5)
    c = np.tile([0.245, 0.165, 0.110], (len(rows), 1))
    mix(c, [0.46, 0.34, 0.225], step(0.02, 0.6, streak) * 0.95)
    mix(c, [0.105, 0.066, 0.046], step(-0.02, -0.5, streak) * 0.95)
    out[rows] = c * (0.62 + 0.55 * step(0.0, 0.6, along))[:, None]


def boots_and_hands(out, where, normal, local, kind, share):
    rows = np.flatnonzero(np.isin(kind, ("hand", "finger")))
    c, p = out[rows], where[rows]
    # Even, dead skin with knuckle creases and veins; the picture lends only a little of its light.
    lum = np.clip(c @ LUMA, 0.2, 0.6)
    c = np.tile([0.445, 0.445, 0.350], (len(rows), 1)) * (0.88 + 0.30 * lum + 0.14 * noise(p, 9, 141) + 0.16 * noise(p, 60, 145))[:, None]
    vein = np.abs(noise(p * [0.5, 1, 1], 13, 146) + 0.4 * noise(p, 30, 148))
    mix(c, [0.31, 0.32, 0.27], step(0.035, 0.0, vein) * 0.55)
    mix(c, [0.30, 0.05, 0.045], ragged(p * [0.5, 1, 1], 17, 143, 0.27, 12) * 0.8)
    mix(c, [0.36, 0.07, 0.06], ragged(p, 48, 144, 0.36, 14) * 0.7)
    out[rows] = c
    rows = np.flatnonzero(kind == "sole")
    p = where[rows]
    c = np.tile([0.215, 0.150, 0.118], (len(rows), 1)) * (0.95 + 0.8 * noise(p, 28, 91) + 0.4 * noise(p, 70, 92))[:, None]
    mix(c, [0.30, 0.21, 0.155], np.exp(-(((p[:, 1] - 0.080) / 0.010) ** 2)) * 0.8)
    mix(c, [0.10, 0.06, 0.05], np.exp(-(((p[:, 1] - 0.064) / 0.004) ** 2)) * 0.7 + step(0.040, 0.0, p[:, 1]) * 0.35)
    out[rows] = c
    rows = np.flatnonzero(kind == "welt")
    out[rows] = np.array([0.20, 0.13, 0.10]) * grain(where[rows])
    # Leather: a rubbed, bloodied toe cap in front of a double seam, heel counter, eyelets.
    rows = np.flatnonzero(kind == "boot")
    p, c = where[rows], out[rows]
    side = np.where(p[:, 2] > 0, 1.0, -1.0)
    z = (np.abs(p[:, 2]) - 0.342) - 0.10 * p[:, 0]
    lum = (c @ LUMA)[:, None]
    lum = np.where(lum > 0.22, 0.22 + (lum - 0.22) * 0.3, lum)
    c += (lum * [1.32, 0.94, 0.76] - c) * 0.7
    leather = np.array([0.215, 0.145, 0.108]) * grain(p, 1.8)
    mix(leather, [0.33, 0.24, 0.175], ragged(p, 24, 156, 0.18, 8) * 0.6)
    mix(leather, [0.10, 0.065, 0.05], ragged(p * [1, 2.5, 1], 20, 157, 0.12, 8) * 0.7)
    c += (leather - c) * (0.75 - 0.55 * share[rows])[:, None]
    x = p[:, 0] + 0.9 * np.maximum(p[:, 1] - 0.20, 0) - z**2 / 0.14
    cap = step(0.070, 0.085, x) * step(0.275, 0.26, p[:, 1])
    mix(c, [0.28, 0.185, 0.135], cap * 0.45)
    mix(c, [0.30, 0.05, 0.04], cap * step(0.15, 0.21, p[:, 1] + 0.10 * noise(p, 18, 154)) * ragged(p, 24, 155, -0.06, 5) * 0.62)
    for d in (0.066, 0.050):
        stitched(c, np.where(p[:, 1] < 0.27, x - d, 1), z + p[:, 1], (0.52, 0.36, 0.22))
    stitched(c, np.where(p[:, 1] < 0.30, p[:, 0] + 0.125 + 0.3 * (p[:, 1] - 0.2), 1), p[:, 1], (0.48, 0.33, 0.20))
    for i in range(4):
        spot = np.hypot(p[:, 0] - (0.145 - 0.040 * i), p[:, 1] - (0.238 + 0.030 * i)) + 9 * (np.abs(z) < 0.03)
        mix(c, [0.55, 0.40, 0.24], step(0.014, 0.010, spot))
        mix(c, [0.05, 0.03, 0.02], step(0.007, 0.005, spot))
    c *= (1 - 0.5 * step(0.112, 0.094, p[:, 1]))[:, None]
    out[rows] = c
    rows = np.flatnonzero(kind == "lace")
    out[rows] = np.array([0.33, 0.25, 0.18]) * (0.95 + 0.6 * noise(where[rows], 120, 93))[:, None]
    # Nails: a dark red plate on the back of each fingertip, blood round it and down to the last joint.
    rows = np.flatnonzero(kind == "finger")
    t, w = local[rows].T
    off = np.abs((w % 1 + 0.5) % 1 - 0.5)
    c = out[rows]
    mix(c, [0.40, 0.065, 0.055], step(0.58, 0.80, t + 0.9 * noise(where[rows], 24, 95)) * (0.52 + 0.9 * noise(where[rows], 50, 96)))
    for k in (0.38, 0.42, 0.61, 0.65):
        mix(c, [0.20, 0.12, 0.10], np.exp(-(((t - k) / 0.010) ** 2)) * step(0.34, 0.15, off) * 0.6)
    d = (np.abs((t - 0.86) / 0.105) ** 3 + np.abs(off / 0.150) ** 3) ** (1 / 3)
    mix(c, [0.10, 0.02, 0.02], step(1.28, 1.05, d) * 0.9)
    mix(c, [0.50, 0.16, 0.13], step(1.02, 0.90, d) * 0.95)
    mix(c, [0.70, 0.42, 0.34], np.exp(-((off / 0.045) ** 2) - (((t - 0.85) / 0.05) ** 2)) * 0.5)
    out[rows] = c


FAMILY = {"cuff": "cuff", "finger": "hand", "sole": "boot", "lace": "boot", "welt": "boot", "collar": "leaf", "ridge": "shell", "strap": "shell", "liner": "shell", "edge": "shield", "stud": "shield", "tooth": "face", "tongue": "face", "ear": "face", "lining": "coat"}


def paint_far(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(normals(b.v, b.f)))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, k, colour = near
    family = lambda a: np.array([FAMILY.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    for part in np.unique(fk):
        mine = fk == part
        # The far sleeve and its cuff are one piece.
        his = np.flatnonzero(np.isin(fn, ("sleeve", "cuff")) if part == "sleeve" else fn == part)
        his = his[colour[his].max(1) > 0.16] if part in ("sleeve", "leg", "hand") else his
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.10]).query(np.c_[where[mine], normal[mine] * 0.10], k=5 if b.lod == 1 else 12)
        out[mine] = colour[his][i].mean(1)
    h = to_head(where)
    rows = (kind == "face") & (h[:, 0] > 0.05)
    e, m = eye_r(h[:, 2], h[:, 1]), mouth_r(h[:, 2], h[:, 1])
    c = out[rows]
    mix(c, [0.10, 0.02, 0.03], step(1.0, 0.8, m[rows]))
    mix(c, [0.86, 0.76, 0.58], step(1.0, 0.9, m[rows]) * step(0.55, 0.65, m[rows]) * (np.abs(h[rows, 1] - MOUTH_V) > 0.022) * 0.5)
    mix(c, [0.12, 0.03, 0.04], step(1.9, 1.4, e[rows]))
    out[rows] = c
    return used, where, normal, kind, out


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = paint_near(b, uv) if lod == 0 else paint_far(b, uv, near)
        near = near or done
        used = done[0]
        image = spread(done[4], used, SIZE[lod])
        path = WEB / f"skin.inf.alpha-fire.lod{lod}.webp"
        Image.fromarray(image).save(path, quality=88, method=5)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # glTF exporters flip v; Blender's origin is bottom left.
        up = uv * [1, -1] + [0, 1]
        np.savez(CACHE / f"alpha-fire.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role)
        print(lod, len(b.f), "triangles", f"{used.mean():.2f} of the map used", path.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
