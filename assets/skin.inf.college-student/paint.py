"""Surface of the infected college student: the body of sculpt.py and an atlas laid on from her target picture.

Hair, limbs, sleeves and ribbon take strips of the picture (paint/target.webp): the strip runs along the piece and
folds round it, so front and back carry the same strands and cloth without a seam. The face is laid on through matched
spots, blouse and skirt through the bench pose, with what the picture hides mirrored from what it shows. LOD1 and LOD2
take over LOD0's finished surface. The texel helpers are those of the infected nurse.

Called by tools/blender/figures/surface_transfer.py per LOD, LOD0 first.
"""

from pathlib import Path
import importlib.util
import json
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


body = _load("college_sculpt", HERE / "sculpt.py")
sys.modules["sculpt"] = body.lofts  # the nurse's paint reads her own sculpt
base = _load("nurse_paint", HERE.parent / "skin.inf.nurse/paint.py")
del sys.modules["sculpt"]
sample, noise, rough, mix, line, skin, smooth = base.sample, base.noise, base.rough, base.mix, base.line, base.skin, body.smooth
EYE, MOUTH, MID = body.EYE, body.MOUTH, body.MID

CACHE = HERE.parents[1] / ".cache/assets/figures"
SIZE = [1024, 512, 256]
GROUPS = [("shirt", "collar"), ("sleeve",), ("skirt",), ("bow", "knot"), ("lock", "scalp", "mane"), ("pony", "tie"), ("nape",), ("arm",), ("hand", "finger"), ("leg",), ("sock",), ("shoe", "sole", "strap"), ("neck",)]

# Face: side from the middle, height; the same spot in the picture.
FACE = [
    ((0.055, 1.153), (534, 524)), ((0.083, 1.160), (505, 517)), ((0.028, 1.144), (564, 543)), ((-0.055, 1.153), (644, 552)), ((-0.028, 1.144), (616, 556)), ((-0.083, 1.160), (669, 539)),
    ((0.055, 1.169), (540, 508)), ((0.055, 1.137), (528, 541)), ((-0.055, 1.169), (648, 536)), ((-0.055, 1.137), (642, 569)),
    ((0, 1.125), (594, 580)), ((0, 1.107), (590, 593)), ((0, 1.150), (589, 541)), ((0.017, 1.117), (576, 580)), ((-0.017, 1.117), (607, 584)),
    ((0.056, 1.048), (506, 634)), ((-0.056, 1.048), (613, 614)), ((0, 1.091), (577, 596)), ((0, 1.009), (557, 677)), ((0, 1.048), (559, 636)), ((0.042, 1.080), (530, 603)), ((-0.042, 1.080), (608, 598)), ((0.042, 1.016), (514, 664)), ((-0.042, 1.016), (598, 656)),
    ((0, 0.990), (552, 689)), ((0.070, 1.010), (490, 648)), ((-0.070, 1.010), (614, 655)), ((0.098, 1.090), (464, 585)), ((0.110, 1.130), (448, 548)), ((-0.098, 1.090), (660, 590)), ((-0.110, 1.130), (676, 560)),
    ((0, 1.175), (597, 518)), ((0.055, 1.184), (530, 496)), ((-0.055, 1.184), (662, 516)), ((0, 1.205), (617, 487)), ((0, 1.235), (640, 457)), ((0.03, 1.215), (597, 478)), ((-0.04, 1.215), (668, 488)),
]
# Strips of the picture: pixels along the middle, half width.
STRIPS = {
    "sleeveR": ([(345, 590), (308, 680), (278, 765), (262, 850)], 50), "sleeveL": ([(632, 670), (655, 735), (676, 800)], 34),
    "arm": ([(640, 835), (700, 806), (755, 797)], 24),
    "legR": ([(356, 1085), (342, 1173), (319, 1224), (305, 1264)], 52), "legL": ([(604, 1070), (630, 1173), (626, 1224), (612, 1250)], 46),
    "sockR": ([(300, 1258), (294, 1290), (272, 1325)], 46), "sockL": ([(612, 1236), (598, 1272), (560, 1325)], 48),
    "loopR": ([(508, 776), (470, 792), (438, 818)], 34), "loopL": ([(526, 776), (560, 790), (590, 806)], 30),
    "tailR": ([(506, 798), (492, 860), (480, 922)], 24), "tailL": ([(532, 796), (546, 850), (552, 902)], 19),
    "strap": ([(556, 1372), (600, 1332), (640, 1322)], 11), "horn": ([(583, 262), (597, 236), (586, 212)], 8),
}
CROWN = [(400, 400), (418, 345), (462, 300), (530, 272), (600, 262), (660, 278), (712, 318), (745, 372), (752, 420), (700, 398), (640, 384), (560, 392), (470, 420)]
BOW = [(408, 762), (500, 742), (605, 762), (606, 850), (565, 905), (550, 925), (492, 945), (432, 896), (410, 850)]
HEAD = [(340, 340), (360, 510), (395, 610), (445, 640), (470, 640), (520, 700), (575, 700), (615, 665), (665, 668), (740, 640), (800, 500), (800, 340)]
HAND = [(100, 860), (230, 815), (290, 880), (285, 940), (220, 985), (100, 985)]


def tone(c):
    """The picture is an evening with an orange rim: lift it to the colours it stands for."""
    c = np.clip(c, 0, 1)
    return np.clip(c ** 0.80 * 1.06, 0, 1)


def pictures():
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    r, _, b = target.transpose(2, 0, 1)
    ground = cv2.dilate(cv2.morphologyEx(((b > r * 1.10)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), np.ones((5, 5), np.uint8)) > 0
    clear = lambda hole: target[tuple(distance_transform_edt(hole, return_distances=False, return_indices=True))]
    figure = clear(ground)
    hole = ground.astype(np.uint8)
    for shape in (BOW, HEAD, HAND):
        cv2.fillPoly(hole, [np.array(shape)], 1)
    hole = hole > 0
    blouse = np.stack([cv2.GaussianBlur(target[:, :, k] * ~hole, (0, 0), 22) for k in range(3)], 2) / np.maximum(cv2.GaussianBlur((~hole).astype(np.float32), (0, 0), 22), 1e-3)[:, :, None]
    blouse = np.where(hole[:, :, None], blouse, target)
    return target, figure, np.dstack([blouse, cv2.GaussianBlur(hole.astype(np.float32), (0, 0), 5)])


def strip(image, path, half, across, along):
    """Colour of a strip: `across` from -1 to 1 beside its middle, `along` from 0 to 1."""
    line_ = body.spline(np.asarray(path, float), 60)
    way = np.gradient(line_, axis=0)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    t = np.clip(along, 0, 1) * 59
    at = lambda v: np.stack([np.interp(t, np.arange(60), v[:, k]) for k in range(2)], 1)
    q = at(line_) + at(np.column_stack([-way[:, 1], way[:, 0]])) * (np.clip(across, -1, 1) * half)[:, None]
    return tone(sample(image, q[:, 0] - 0.5, q[:, 1] - 0.5))


def fold(turn):
    """Round a tube and back over the same strip: 1 on one flank, -1 on the other, even all the way."""
    return 4 * abs((np.asarray(turn) + 0.25) % 1 - 0.5) - 1


def calm(c):
    """Take the evening's orange rim out of a strip."""
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    rim = smooth(0.40, 0.62, c[:, 0]) * smooth(0.08, 0.22, c[:, 1] - c[:, 2])
    c = c + (grey * [0.98, 0.72, 0.58] - c) * (rim * 0.9)[:, None]
    # Sunlit edges keep their hue and lose their glare.
    return c * (1 - 0.35 * rim)[:, None]


def strands(p, turn, along, seed, tint=(0.375, 0.250, 0.195), fine=1.6):
    """Combed hair: fine lines running on along the lock."""
    twist = 2 * np.pi * (turn + 0.05 * noise(p, 9, seed))
    at = lambda wide, long, k: noise(np.column_stack([np.cos(twist) * wide, np.sin(twist) * wide, along * long]), 1, seed + k)
    streak = 1.1 * at(fine, 1.5, 0) + 0.9 * at(fine * 2.6, 2.2, 1) + 0.5 * at(fine * 6, 3.0, 2)
    c = np.tile(tint, (len(p), 1)).astype(float)
    mix(c, [0.62, 0.41, 0.30], smooth(0.05, 0.75, streak) * 0.60)
    mix(c, [0.20, 0.110, 0.085], smooth(0.05, -0.70, streak) * 0.75)
    return c


def grey_out(c, amount):
    return c + ((c @ [0.3, 0.59, 0.11])[:, None] * [1.10, 0.96, 0.86] - c) * np.asarray(amount)[:, None]


def ash(c):
    """Her brown is ashen under the evening's orange; blood stays red."""
    return grey_out(c, 0.34 * smooth(0.34, 0.20, c[:, 0] - c[:, 1])) * 0.93


# ---------------------------------------------------------------- pieces

def paint_hair(s, target, pieces):
    r, _, b = target.transpose(2, 0, 1)
    ground = cv2.dilate((b > r * 0.80).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    picture = target[tuple(distance_transform_edt(ground, return_distances=False, return_indices=True))]
    for number, piece in enumerate(pieces):
        if piece["name"] not in ("lock", "pony", "mane", "nape", "horn"):
            continue
        m = s.number == number
        q, (around, t) = s.p[m], s.grid[m].T
        across = fold(around + 0.25)
        if piece["name"] == "horn":
            s.colour[m] = strip(picture, *STRIPS["horn"], across * 0.7, t)
            continue
        own = (number * 0.618) % 1
        c = strands(q, around, t, number)
        mix(c, [0.40, 0.37, 0.27], smooth(0.05, 0.35, rough(q, 10, 7)) * 0.35)
        if piece["name"] in ("mane", "nape"):
            mix(c, [0.44, 0.10, 0.09], smooth(0.26, 0.40, rough(q * [1, 0.6, 1], 9, 8)) * (0.6 if piece["name"] == "mane" else 0.6 * smooth(0.97, 0.88, q[:, 1])))
            c = np.clip(c.mean(0) + (c - c.mean(0)) * 1.35, 0.03, 1) * (0.80 + 0.30 * own)
        else:
            half = 21 * np.interp(t, [0, 0.2, 0.62, 0.86, 1], [0.6, 0.85, 0.80, 0.5, 0.1])
            seen_ = calm(strip(picture, piece["strip"], 21, across * half / 21, 0.04 + 0.93 * t)) * [0.98, 0.93, 0.88]
            c = np.clip(c.mean(0) + (c - c.mean(0)) * 1.6, 0.03, 1)
            c += (seen_ - c) * 0.55
            # The evening sun lights some strands of the picture far more than others.
            c *= np.clip(0.27 / (c @ [0.3, 0.59, 0.11]).mean(), 0.65, 1.1)
        # Roots lie in the shade.
        c *= (0.70 + 0.30 * smooth(0.0, 0.22, t))[:, None]
        s.colour[m] = ash(c)
    m = s.kind == "scalp"
    q = s.p[m] - body.CRANIUM
    # Combed back from the parting in front.
    a = np.arctan2(q[:, 2], q[:, 0] - 0.12)
    up = np.clip(q[:, 1] / 0.15, 0, 1)
    c = strands(s.p[m], a / (2 * np.pi), np.hypot(q[:, 2], q[:, 0] - 0.12) * 6, 3, fine=6)
    c = np.clip(c.mean(0) + (c - c.mean(0)) * 1.7, 0.03, 1)
    c *= (0.72 + 0.34 * smooth(0.0, 0.8, up))[:, None]
    mix(c, [0.50, 0.24, 0.20], smooth(-0.05, 0.30, rough(s.p[m], 8, 6)) * smooth(0.6, 0.95, up) * 0.45)
    mix(c, [0.45, 0.08, 0.07], smooth(0.22, 0.36, rough(s.p[m], 11, 9)) * 0.6)
    s.colour[m] = c
    # What the picture shows of the crown lies on it as painted.
    eye = body.ray((600, 400), "head")[0]
    way = eye - s.p[m]
    facing = (s.n[m] * way).sum(1) / np.linalg.norm(way, axis=1)
    at = body.picture(s.p[m], "head")
    crown = np.zeros(target.shape[:2], np.uint8)
    cv2.fillPoly(crown, [np.array(CROWN)], 1)
    share = sample(cv2.GaussianBlur(crown.astype(np.float32), (0, 0), 9)[:, :, None], *(at.T - 0.5))[:, 0] * smooth(0.12, 0.40, facing)
    seen_ = calm(tone(sample(picture, *(at.T - 0.5))))
    s.colour[m] += (seen_ - s.colour[m]) * (share * 0.9)[:, None]
    s.colour[m] = ash(s.colour[m])
    m = s.kind == "tie"
    around, along = s.grid[m].T
    c = np.tile([0.56, 0.085, 0.080], (m.sum(), 1)) * (1 + 0.35 * rough(s.p[m], 30, 11) + 0.22 * np.sin(along * 14 + 2.5 * np.sin(2 * np.pi * around * 2)))[:, None]
    mix(c, [0.26, 0.03, 0.035], smooth(0.36, 0.5, abs(along - 0.5)) * 0.7)
    s.colour[m] = c


def paint_face(q, target, fine):
    z, h = q[:, 2] - MID, q[:, 1]
    spots, pixels = np.array([a for a, _ in FACE]), np.array([b for _, b in FACE], float)
    at = RBFInterpolator(spots, pixels, kernel="thin_plate_spline", smoothing=2e-6)(np.column_stack([np.clip(z, -0.108, 0.108), np.clip(h, 0.988, 1.236)]))
    c = tone(sample(target, at[:, 0] - 0.5, at[:, 1] - 0.5))
    plain = skin(q, 121) * [0.93, 0.93, 0.90]
    front = q[:, 0] > 0.10
    # Hair of the picture is no skin.
    hair = smooth(1.186, 1.200, h) * smooth(0.02, 0.08, c[:, 0] - c[:, 1])
    side = np.maximum(smooth(0.0, 0.018, abs(z) + 0.010 * noise(q, 40, 122) - np.interp(h, [1.0, 1.06, 1.12, 1.16], [0.066, 0.080, 0.090, 0.092])), smooth(0.13, 0.09, q[:, 0]))
    away = np.max([hair, side, smooth(0.992, 0.985, h), smooth(1.225, 1.24, h)], axis=0)
    c += (plain * 0.95 - c) * away[:, None]
    # Behind the ears it is all hair.
    mix(c, [0.24, 0.155, 0.125], smooth(0.110, 0.080, q[:, 0] + 0.012 * noise(q, 30, 123)))
    # Sockets: the living glow is drawn by the face shader.
    d = np.hypot((abs(z) - EYE[1]) / 0.031, (h - EYE[0] - 0.24 * (abs(z) - EYE[1])) / 0.0195)
    mix(c, [0.16, 0.05, 0.055], smooth(1.15, 0.80, d) * front)
    mix(c, [0.30, 0.13, 0.14], line(d - 1.25, 0.34) * front * 0.55)
    ring = body.gape(z, h)
    mix(c, [0.45, 0.13, 0.12], line(ring - 1.07, 0.15) * front * 0.55)
    if fine:
        # Gums, then the dark of the throat.
        mix(c, [0.27, 0.050, 0.050], smooth(1.0, 0.93, ring) * front)
        mix(c, [0.045, 0.004, 0.010], smooth(0.93, 0.70, ring) * front)
    c *= (1 - 0.35 * smooth(1.01, 0.985, h) * smooth(0.2, 0.1, q[:, 0]))[:, None]
    return c


def paint_head(s, target):
    p, k = s.p, s.kind
    m = k == "head"
    s.colour[m] = paint_face(p[m], target, True)
    m = k == "teeth"
    q, (across, along) = p[m], s.grid[m].T
    c = np.array([0.80, 0.70, 0.52]) * (1 + 0.40 * noise(q, 70, 131))[:, None]
    mix(c, [0.40, 0.12, 0.09], smooth(0.42, 0.10, along))
    mix(c, [0.30, 0.17, 0.10], smooth(0.30, 0.48, abs(across - 0.5)) * 0.75)
    s.colour[m] = c
    m = k == "tongue"
    s.colour[m] = np.array([0.25, 0.055, 0.060]) * (1 + 0.5 * noise(p[m], 80, 132))[:, None]
    m = k == "neck"
    c = skin(p[m], 101) * 0.72
    # Behind, the roots of the long hair grow on it.
    mix(c, [0.24, 0.155, 0.125], smooth(0.050, 0.030, p[m][:, 0]))
    s.colour[m] = c


SIGHT = np.array([0.82, 0.0, 0.57])  # towards the camera, level, in her chest's space


def seen(p):
    """Each spot, or its mirror image on the side the picture shows."""
    middle = np.array([0.055, 0, 0])
    d = (p - middle) @ SIGHT
    # Turning at the rim keeps cloth running on into the back.
    q = p - np.outer(np.minimum(d - 0.035, 0) * 2, SIGHT)
    return q, smooth(0.07, -0.05, d)


def placed(p):
    """Trunk spots on the picture, bending at the waist as the body does."""
    t = smooth(0.58, 0.74, p[:, 1])[:, None]
    a, b = body.picture(p, "hip"), body.picture(p, "torso")
    return a + (b - a) * t


def paint_clothes(s, target, figure, blouse):
    p, k = s.p, s.kind
    m = np.isin(k, ("shirt", "collar"))
    q, behind = seen(p[m])
    at = placed(q)
    c = sample(blouse, at[:, 0] - 0.5, at[:, 1] - 0.5)
    guess, c = c[:, 3], tone(c[:, :3])
    pale = np.array([0.625, 0.565, 0.515])
    x = p[m]
    turn, h = np.arctan2(x[:, 2], x[:, 0] - 0.055), x[:, 1]
    cloth = np.tile(pale, (m.sum(), 1)) * (1 + 0.12 * rough(x, 14, 1) + 0.05 * noise(x, 110, 2))[:, None]
    crease = np.sin(turn * 9 + 6 * h + 3 * noise(x, 7, 3))
    cloth *= (1 - 0.20 * smooth(0.1, 1, -crease) + 0.08 * smooth(0.2, 1, crease))[:, None]
    mix(cloth, [0.55, 0.42, 0.40], smooth(0.05, 0.42, rough(x, 8, 4)) * 0.55)
    mix(cloth, [0.55, 0.10, 0.09], smooth(0.24, 0.40, rough(x * [1, 0.6, 1], 19, 5)) * 0.6)
    drip = rough(x * [1, 0.35, 1], 17, 6)
    mix(cloth, [0.42, 0.055, 0.05], smooth(0.22, 0.36, drip) * smooth(-0.1, 0.15, noise(x, 6, 8)) * 0.75)
    mix(cloth, [0.33, 0.26, 0.20], smooth(-0.02, 0.36, rough(x, 11, 9)) * 0.55)
    # The picture lends its folds and blood; the grey of the cloth is the same all round.
    clear = (guess < 0.2) & (c[:, 0] - c[:, 1] < 0.12)
    c = c * np.clip(cloth.mean(0) / c[clear].mean(0), 0.5, 1.1)
    collar = k[m] == "collar"
    throat = ~collar * (x[:, 0] > 0.05) * smooth(-0.004, 0.004, h - 0.893 - 1.25 * abs(x[:, 2]))
    c += (cloth - c) * (0.35 + 0.65 * np.maximum.reduce([behind, smooth(0.86, 0.94, h), guess * 0.85]))[:, None] * np.where(collar, 1.0, 0.9)[:, None]
    c *= np.where(collar, 1.06, 1.0)[:, None]
    # The braided zigzag under the collar.
    arc = turn / np.pi * 7.5
    wave = abs((arc % 1) - 0.5) * 2
    trim = h - (0.846 + 0.030 * wave + 0.030 * smooth(1.0, 2.2, abs(turn)))
    on = ~collar
    c *= (1 - 0.35 * on * line(trim + 0.010, 0.010))[:, None]
    mix(c, [0.32, 0.12, 0.10], on * line(trim, 0.0125) * 0.95)
    mix(c, [0.56, 0.33, 0.24], on * line(trim, 0.0045) * ((arc * 14) % 1 < 0.55) * 0.85)
    # Hem seam, dirt below, collar edges.
    mix(c, [0.44, 0.33, 0.33], on * line(h - 0.628, 0.004) * 0.7)
    mix(c, [0.33, 0.24, 0.19], on * smooth(0.70, 0.60, h + 0.06 * rough(x, 16, 7)) * 0.65)
    rim = s.grid[m, 1]
    mix(c, [0.45, 0.32, 0.32], collar * line(rim - 0.80, 0.05) * 0.55)
    mix(c, [0.36, 0.26, 0.28], collar * smooth(0.95, 0.99, rim) * 0.7)
    mix(c, [0.45, 0.34, 0.35], on * (x[:, 0] > 0.05) * line(x[:, 2], 0.0035) * (h < 0.84) * 0.5)
    c += (skin(x, 101) * 0.62 - c) * throat[:, None]
    s.bare = np.zeros(len(k))
    s.bare[m] = throat
    s.colour[m] = c

    m = k == "skirt"
    x = p[m]
    q, behind = seen(x)
    at = placed(q)
    c = calm(tone(sample(figure, at[:, 0] - 0.5, at[:, 1] - 0.5)))
    turn, low = np.arctan2(x[:, 2], x[:, 0] - 0.04), s.grid[m, 1]
    # Plaid of its own keeps the pattern even all round.
    plaid = np.tile([0.47, 0.080, 0.090], (m.sum(), 1)) * (1 + 0.45 * rough(x, 16, 21))[:, None]
    bars = lambda v, n: smooth(0.30, 0.20, abs((v * n) % 1 - 0.5))
    a, b = bars(turn / (2 * np.pi), 18), bars(low, 3.2)
    mix(plaid, [0.20, 0.085, 0.13], a * 0.55)
    mix(plaid, [0.20, 0.085, 0.13], b * 0.55)
    mix(plaid, [0.66, 0.26, 0.24], np.maximum(line((turn / (2 * np.pi) * 18) % 1 - 0.02, 0.05), line((low * 3.2) % 1 - 0.02, 0.05)) * 0.36)
    c += (plaid - c) * np.maximum.reduce([0.40 + 0 * low, behind * 0.95, smooth(0.60, 0.40, low), smooth(0.23, 0.12, (x - [0.04, 0, 0]) @ SIGHT) * 0.95])[:, None]
    pleat = np.abs((s.grid[m, 0] * 18) % 1 - 0.5) * 2
    c *= (1 - 0.42 * smooth(0.45, 1.0, pleat) * smooth(0.02, 0.35, low))[:, None]
    c *= (1 - 0.40 * smooth(0.10, 0.0, low))[:, None]
    # Grime rises from the hem; threads hang loose in it.
    mix(c, [0.20, 0.10, 0.085], smooth(0.35, 1.0, low + 0.5 * rough(x, 12, 24)) * 0.60)
    thread = noise(np.column_stack([np.cos(turn) * 26, np.sin(turn) * 26, low * 3]), 1, 25)
    ragged = low + 0.05 * rough(x, 34, 22) + 0.16 * thread
    mix(c, [0.42, 0.30, 0.22], smooth(0.90, 0.96, ragged) * 0.8)
    mix(c, [0.08, 0.03, 0.035], smooth(0.965, 1.0, ragged) * 0.9)
    mix(c, [0.38, 0.30, 0.20], smooth(0.30, 0.42, rough(x, 13, 23)) * smooth(0.2, 0.7, low) * 0.7)
    s.colour[m] = c
    m = k == "seat"
    s.colour[m] = SHORTS * (1 + 0.25 * rough(p[m], 20, 28))[:, None]
    m = k == "lining"
    # Dull red cloth with its pleats, so that the skirt is no black hole when she lies.
    turn = np.arctan2(p[m][:, 2], p[m][:, 0] - 0.04)
    s.colour[m] = np.array([0.36, 0.105, 0.115]) * (1 + 0.30 * np.sin(turn * 20) + 0.35 * rough(p[m], 16, 27))[:, None]
    for number, piece in enumerate(s.pieces):
        name = piece.get("strip")
        if piece["name"] != "bow":
            continue
        m = s.number == number
        u = s.grid[m, 0] * 2 - 1 if name.startswith("tail") else fold(s.grid[m, 0] + 0.25)
        c = strip(figure, *STRIPS[name], u * 0.9, 0.04 + 0.92 * s.grid[m, 1])
        s.colour[m] = c * [1.04, 0.92, 0.92]
    m = k == "knot"
    s.colour[m] = strip(figure, [(515, 758), (515, 788)], 15, fold(s.grid[m, 0]) * 0.8, s.grid[m, 1]) * [1.05, 0.92, 0.92]

    for sign in (1, -1):
        m = (k == "sleeve") & (p[:, 2] * sign > 0)
        x, (around, along) = p[m], s.grid[m].T
        flank = fold(around)
        # The other arm shows less: both sleeves share her right one, turned about.
        c = strip(figure, *STRIPS["sleeveR"], flank * sign * 0.8, 0.05 + 0.92 * along / 0.80)
        if sign < 0:
            other = strip(figure, *STRIPS["sleeveL"], flank * 0.8, 0.05 + 0.9 * along / 0.80)
            c += (other - c) * smooth(0.35, 0.6, along)[:, None] * 0.8
        c = calm(c) * [0.90, 0.88, 0.80]
        c = grey_out(c, smooth(0.10, 0.20, c[:, 0] - c[:, 1]) * smooth(0.42, 0.34, c[:, 0] - c[:, 1]) * 0.6)
        back = smooth(0.45, -0.3, np.cos(2 * np.pi * around))
        cloth = pale * (1 + 0.16 * rough(x, 13, 31) + 0.05 * noise(x, 110, 32))[:, None]
        mix(cloth, [0.55, 0.42, 0.40], smooth(0.05, 0.42, rough(x, 9, 33)) * 0.55)
        mix(cloth, [0.42, 0.055, 0.05], smooth(0.18, 0.34, rough(x * [1, 0.4, 1], 16, 36)) * 0.8)
        mix(cloth, [0.36, 0.29, 0.23], smooth(0.02, 0.40, rough(x, 12, 37)) * 0.5)
        c += (cloth - c) * (0.30 + 0.60 * back)[:, None]
        crease = np.sin(2 * np.pi * around * 5 + 9 * along + 3 * noise(x, 10, 34))
        c *= (1 - 0.16 * smooth(0.2, 1, -crease))[:, None]
        mix(c, [0.40, 0.30, 0.31], line(along - 0.635, 0.018) * 0.75)
        # Torn hem: loose pale threads over a dark edge.
        thread = noise(np.column_stack([np.cos(2 * np.pi * around) * 7, np.sin(2 * np.pi * around) * 7, along * 4]), 1, 38)
        mix(c, [0.30, 0.17, 0.14], smooth(0.68, 0.78, along + 0.14 * thread) * 0.75)
        mix(c, [0.70, 0.62, 0.54], line(along + 0.14 * thread - 0.70, 0.022) * 0.6)
        c *= (1 - 0.42 * smooth(0.82, 0.92, along))[:, None]
        s.colour[m] = c


SHORTS = np.array([0.150, 0.125, 0.140])
FLESH = np.array([0.84, 0.90, 0.93])  # hands and forearms: greyer than the face


def paint_limbs(s, figure):
    p, k = s.p, s.kind
    m = k == "arm"
    x, (around, along) = p[m], s.grid[m].T
    # Upper arm, forearm and wrist are shells of their own.
    shell = np.cumsum([q["name"] == "arm" for q in s.pieces])[s.number[m]] - 1
    along = np.array([0, 0.58, 0.90])[shell % 3] + along * np.array([0.58, 0.32, 0.10])[shell % 3]
    c = strip(figure, *STRIPS["arm"], fold(around + 0.125) * 0.8, 0.1 + 0.85 * along)
    own = skin(x, 81)
    # At the wrist it has become the colour of the hand.
    c += (own * FLESH - c) * (0.75 + 0.25 * smooth(0.45, 0.80, along))[:, None]
    mix(c, [0.52, 0.12, 0.10], smooth(0.30, 0.36, rough(x * [1, 0.7, 1], 15, 72)) * 0.75)
    c *= (1 - 0.45 * smooth(0.35, 0.15, along))[:, None]
    s.colour[m] = c

    m = np.isin(k, ("hand", "finger"))
    x, along = p[m], s.grid[m, 1]
    c = skin(x, 81) * FLESH * (1 + 0.30 * rough(x, 34, 80))[:, None]
    finger = k[m] == "finger"
    # Blood in blotches, thicker towards the tips.
    blot = rough(x, 48, 82)
    mix(c, [0.45, 0.075, 0.065], np.where(finger, smooth(0.05, 0.45, blot + 0.75 * smooth(0.45, 1.05, along)), smooth(0.10, 0.36, rough(x, 24, 83)) * 0.7) * 0.85)
    for at in (0.36, 0.64):
        mix(c, [0.33, 0.25, 0.18], finger * line(along - at + 0.03 * noise(x, 90, 84), 0.05) * 0.35)
    mix(c, [0.26, 0.16, 0.12], finger * smooth(0.16, 0.0, along) * 0.35)
    top = smooth(0.25, 0.6, s.n[m, 0] * 0.8 + s.n[m, 1] * 0.6)
    mix(c, [0.20, 0.07, 0.06], finger * top * smooth(0.74, 0.79, along) * smooth(0.995, 0.97, along) * 0.8)
    mix(c, [0.56, 0.44, 0.30], finger * top * smooth(0.79, 0.82, along) * smooth(0.96, 0.93, along) * 0.75)
    s.colour[m] = c

    for sign, side in ((1, "R"), (-1, "L")):
        mine = p[:, 2] * sign > 0
        m = (k == "leg") & mine
        x, (around, along) = p[m], s.grid[m].T
        h = x[:, 1]
        face = np.cos(2 * np.pi * around)
        c = strip(figure, *STRIPS["leg" + side], fold(around) * sign * 0.75, np.interp(h, [0.20, 0.445], [1, 0]))
        own = skin(x, 91, 0.45)
        c += (own - c) * (0.30 + 0.55 * smooth(0.1, -0.6, face))[:, None]
        # Shins and calves are dirty all round; a scraped knee bleeds down the shin.
        mix(c, [0.40, 0.33, 0.24], smooth(0.05, 0.40, rough(x, 13, 93)) * 0.55)
        mix(c, [0.46, 0.09, 0.07], smooth(0.20, 0.36, rough(x * [1, 0.4, 1], 18, 94)) * 0.7)
        knee = np.exp(-(((h - 0.302) / 0.030) ** 2)) * smooth(0.3, 0.85, face)
        mix(c, [0.58, 0.20, 0.15], knee * 0.55)
        mix(c, [0.40, 0.035, 0.035], smooth(0.35, 0.75, 0.6 * knee + 1.3 * rough(x, 40, 92)) * smooth(0.05, 0.4, knee) * 0.85)
        run = smooth(0.12, 0.30, noise(np.column_stack([np.cos(2 * np.pi * around) * 4, np.sin(2 * np.pi * around) * 4, h * 6]), 1, 97 + sign))
        mix(c, [0.42, 0.04, 0.04], run * smooth(0.4, 0.8, face) * smooth(0.31, 0.28, h) * smooth(0.19, 0.25, h) * 0.75)
        # Round the kneecap and in the hollow behind it lies shade.
        c *= (1 - 0.22 * line(np.hypot((h - 0.300) / 0.036, (1 - face) / 0.45) - 1.1, 0.5) * smooth(0, 0.3, face) - 0.22 * np.exp(-(((h - 0.285) / 0.02) ** 2)) * smooth(-0.3, -0.8, face))[:, None]
        c *= (1 - 0.35 * smooth(0.40, 0.43, h) - 0.3 * smooth(0.225, 0.205, h))[:, None]
        mix(c, SHORTS, smooth(0.428, 0.434, h))
        s.colour[m] = c
        m = (k == "sock") & mine
        x, (around, along) = p[m], s.grid[m].T
        c = strip(figure, *STRIPS["sock" + side], fold(around) * sign * 0.75, along)
        c += (np.array([0.62, 0.54, 0.47]) - c) * 0.45
        c *= (1 + 0.13 * np.sin(2 * np.pi * around * 34) * (1 - 0.4 * smooth(0.4, 0.5, along)) + 0.14 * noise(x, 40, 95))[:, None]
        c *= (1 - 0.40 * line(along - 0.46, 0.05) - 0.30 * smooth(0.10, 0.0, along))[:, None]
        mix(c, [0.50, 0.13, 0.12], smooth(0.26, 0.34, rough(x, 18, 96)) * 0.6)
        s.colour[m] = c


def paint_shoes(s, figure):
    p, k = s.p, s.kind
    m = np.isin(k, ("shoe", "sole", "strap"))
    x = p[m]
    sign = np.where(x[:, 2] > 0, 1, -1)
    d = x - np.where((sign > 0)[:, None], body.FOOT[1], body.FOOT[-1])
    along, across = d[:, 0] * 0.988 + d[:, 2] * 0.155 * sign, -d[:, 0] * 0.155 * sign + d[:, 2] * 0.988
    h = x[:, 1]
    # Her left shoe stands side on in the picture: its flank serves both shoes, both sides.
    px = 464 + (along + 0.120) / 0.305 * 246
    ground = 1408 + (px - 464) * 0.215
    c = calm(tone(sample(figure, px - 0.5, ground - h * 880 - 3)))
    # Seen from ahead it is her right one.
    ahead = smooth(0.35, 0.75, s.n[m] @ np.array([1.0, 0.2, 0])) * smooth(0.08, 0.12, along)
    toe = calm(tone(sample(figure, 252 - across * 880 - 0.5, 1452 - h * 830 - 0.5)))
    c += (toe - c) * ahead[:, None]
    leather = k[m] != "sole"
    c *= [0.70, 0.66, 0.58]
    hide = np.array([0.295, 0.205, 0.210]) * (1 + 0.40 * rough(x, 14, 151) + 0.10 * noise(x, 120, 152))[:, None]
    over = np.maximum(smooth(0.105, 0.125, h), 0.15) * leather
    # Behind the strap the picture is all shade: plain hide there.
    heel = np.maximum(smooth(-0.085, -0.11, along), smooth(0.075, 0.05, along) * smooth(0.040, 0.050, h))
    c += (hide - c) * np.maximum.reduce([over, 0.35 * leather, heel * leather])[:, None]
    mix(c, [0.17, 0.10, 0.11], leather * line(h - 0.044, 0.007) * 0.7)
    mix(c, [0.23, 0.14, 0.15], leather * line(along - 0.055 + 0.35 * abs(across), 0.005) * (h > 0.05) * (k[m] == "shoe") * 0.3)
    mix(c, [0.40, 0.30, 0.26], leather * line(along - 0.064 + 0.35 * abs(across), 0.003) * (h > 0.05) * (k[m] == "shoe") * ((abs(across) / 0.008) % 1 < 0.6) * 0.6)
    mix(c, [0.23, 0.14, 0.15], (k[m] == "shoe") * line(h - 0.128, 0.004) * (along < 0.02) * 0.6)
    mix(c, [0.52, 0.38, 0.30], leather * smooth(0.08, 0.04, h + 0.05 * rough(x, 22, 153)) * 0.35)
    mix(c, [0.10, 0.05, 0.055], (k[m] == "shoe") * smooth(0.82, 0.88, s.grid[m, 1]))
    # Scuffed toe and flanks.
    mix(c, [0.46, 0.36, 0.31], leather * smooth(0.12, 0.34, rough(x, 30, 154)) * smooth(0.0, 0.10, along) * 0.45)
    band = k[m] == "strap"
    # The strap's shade on the vamp.
    c *= (1 - 0.35 * (k[m] == "shoe") * line(along - 0.044, 0.030))[:, None]
    rim = np.minimum(s.grid[m, 1], 1 - s.grid[m, 1])
    c *= np.where(band, 1.12, 1.0)[:, None]
    mix(c, [0.20, 0.12, 0.13], band * smooth(0.20, 0.12, rim) * 0.9)
    mix(c, [0.48, 0.36, 0.31], band * line(rim - 0.24, 0.025) * ((s.grid[m, 0] * 22) % 1 < 0.6) * 0.7)
    sole = ~leather
    mix(c, [0.24, 0.155, 0.12], sole * smooth(0.012, 0.002, h) * 0.6)
    mix(c, [0.50, 0.36, 0.28], sole * 0.30)
    s.colour[m] = c


def grade(c, kind):
    """The game's flat midday light eats contrast: deeper darks, full reds, green skin."""
    c = np.clip(c, 0, 1)
    grey = (c @ [0.3, 0.59, 0.11])[:, None]
    c = np.clip((grey + (c - grey) * 1.10 - 0.42) * 1.12 + 0.42, 0, 1)
    flesh = np.isin(kind, ("head", "arm", "hand", "finger", "neck"))[:, None] & (c[:, :1] < c[:, 1:2] * 1.22)
    return np.where(flesh, c * [1.0, 1.0, 0.97], c).clip(0, 1)


def take_over(s, source, target, lod):
    """Coarse surfaces sit off LOD0's: hand them its finished colour. The face is laid on again."""
    for names in GROUPS:
        rows, pool = np.isin(s.kind, names), np.isin(source["k"], names)
        if rows.any():
            tree = cKDTree(np.c_[source["p"][pool], source["n"][pool] * 0.03])
            _, pick = tree.query(np.c_[s.p[rows], s.n[rows] * 0.03], k=6 if lod == 1 else 16)
            s.colour[rows] = source["c"][pool][pick].mean(1)
    m = s.kind == "head"
    s.colour[m] = grade(paint_face(s.p[m], target, False), s.kind[m])


def paint(state):
    lod = int(str(state["atlas"]).split(".lod")[-1][0])
    size = SIZE[lod]
    g = body.sculpt(lod)
    whole = body.lofts.assemble(g)
    points, faces, uv, weights, names, _, _ = whole
    uv = np.column_stack([uv[:, 0], 1 - uv[:, 1]])[faces]
    target, figure, blouse = pictures()
    s = base.Spot(whole, uv, size)
    s.pieces = g.pieces
    saved = CACHE / "inf.college-student.paint.npz"
    if lod == 0:
        paint_hair(s, target, g.pieces)
        paint_head(s, target)
        paint_clothes(s, target, figure, blouse)
        paint_limbs(s, figure)
        paint_shoes(s, figure)
        s.colour = grade(s.colour, s.kind)
        # Under the game's warm light only a cooler cloth stays the off-white of the picture; blood, trim and bare throat keep theirs.
        m = np.isin(s.kind, ("shirt", "collar", "sleeve"))
        c = s.colour[m]
        grey = (c @ [0.3, 0.59, 0.11])[:, None] * [1.05, 1.0, 0.97] * 1.04
        s.colour[m] = np.clip(c + (grey - c) * (0.75 * smooth(0.22, 0.12, c[:, 0] - c[:, 1]) * (1 - s.bare[m]))[:, None], 0, 1)
        kind = np.where((s.kind == "sleeve") & (s.grid[:, 1] > 0.80), "lining", s.kind)
        np.savez(saved, p=s.p[::3], n=s.n[::3], c=s.colour[::3], k=kind[::3])
    else:
        take_over(s, np.load(saved), target, lod)
    texture = np.zeros((size, size, 3))
    texture[s.used] = s.colour
    texture = texture[tuple(distance_transform_edt(~s.used, return_distances=False, return_indices=True))]
    if lod == 0:
        texture = np.clip(texture + 0.6 * (texture - gaussian_filter(texture, (1.6, 1.6, 0))), 0, 1)
    rgb = np.zeros((len(points), 3))
    rgb[faces.ravel()] = sample(texture, uv[:, :, 0].ravel() * size - 0.5, (1 - uv[:, :, 1].ravel()) * size - 0.5)
    order = np.argsort(-weights, axis=1)[:, :4]
    # Light runs on over the cuts of an arm or leg.
    limbs = np.where(np.isin(names, ("arm", "leg")), 1000 + (points[:, 2] > 0), whole[6])
    # A lost leg leaves the skirt on, a lost head takes the long hair along.
    owner = order[:, 0].copy()
    owner[np.isin(names, ("skirt", "lining", "seat"))] = body.lofts.P["hip"]
    owner[names == "nape"] = body.lofts.P["head"]
    (CACHE / f"inf.college-student.finish.lod{lod}.json").write_text(json.dumps(dict(normals=base.shading((*whole[:6], limbs)).tolist(), stumps=body.stumps(lod), cut_owner=owner.tolist())))
    top = np.take_along_axis(weights, order, 1)
    state.update(points=points, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=order, weights=top / top.sum(1, keepdims=True))
    return state
