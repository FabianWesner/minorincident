"""Unwrap and paint the skater kid of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.skater/paint.py

The target picture (paint/target.webp) is laid straight onto the body in the pose of paint/pose.npz: the sculpt
was drawn over that picture, so each texel only looks up its own pixel, inside the outline of its own piece.
What the picture cannot show is drawn from the same cloth. Far tiers take over the near tier's finished surface.
"""

import json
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
from sculpt import CAP_X, EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_H, MOUTH_V, MOUTH_W, POSE, eye_r, from_head, mouth_r, step, to_head

ROOT = HERE.parents[1]
CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [2048, 512, 256]
W, H = 1006, 1563
LIVING = json.loads((ROOT / "src/render/characters/emotion/infectedLandmarks.json").read_text())
# The far rigs of the jogger carry their head joint elsewhere than the near one.
FAR_HEAD = np.array([-0.109, 0.840, 0.042])
TILT = json.loads((ROOT / "src/render/characters/faceBands.json").read_text())["inf.skater"][1]
LUMA = np.array([0.3, 0.59, 0.11])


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


def on_picture(posed):
    """Posed points on the picture's pixels, with depth (larger is closer)."""
    d = body._pose
    c = np.c_[posed, np.ones(len(posed))] @ (d["proj"] @ d["view"]).T
    c = c[:, :3] / c[:, 3:]
    flat = np.c_[(c[:, 0] + 1) / 2 * 693, (1 - c[:, 1]) / 2 * 1077, np.ones(len(c))] @ d["fit"].T
    return np.column_stack([flat, -c[:, 2]])


def pose_of(b):
    v = np.c_[b.v, np.ones(len(b.v))]
    return np.array([sum(k * (POSE[n] @ v[i])[:3] for n, k in b.drawn.get(i, w)) for i, w in enumerate(b.w)])


# ---------------------------------------------------------------- outlines of the pieces in the picture
AREAS = {
    "cap": [[(330, 232), (347, 178), (402, 128), (516, 118), (568, 120), (636, 168), (674, 236), (674, 336), (560, 343), (430, 336), (398, 330), (335, 268)]],
    "bill": [[(402, 336), (440, 338), (560, 346), (668, 342), (688, 398), (660, 407), (600, 402), (540, 405), (470, 388)]],
    "face": [[(374, 405), (398, 425), (432, 388), (470, 394), (540, 412), (626, 406), (604, 470), (560, 522), (535, 562), (495, 572), (458, 545), (400, 470), (383, 432)]],
    "ear": [[(330, 350), (345, 346), (372, 368), (384, 400), (376, 426), (352, 424), (333, 390)]],
    "hair": [[(240, 212), (326, 212), (340, 282), (402, 338), (430, 372), (402, 412), (385, 395), (370, 350), (332, 345), (322, 384), (285, 368), (240, 322)]],
    "neck": [[(335, 440), (380, 432), (402, 475), (460, 550), (480, 576), (440, 560), (390, 520)]],
    "hood": [[(140, 468), (205, 410), (272, 404), (302, 374), (332, 430), (372, 498), (462, 578), (455, 590), (380, 545), (300, 525), (250, 480), (185, 465)], [(604, 460), (638, 520), (638, 545), (560, 530), (590, 480)]],
    "hoodie": [[(140, 500), (185, 462), (255, 478), (385, 545), (455, 590), (520, 588), (560, 525), (636, 540), (612, 690), (630, 760), (668, 850), (652, 886), (560, 932), (440, 945), (300, 925), (250, 900), (250, 852), (320, 830), (342, 750), (310, 640), (275, 560)]],
    "pocket": [[(380, 788), (606, 764), (642, 804), (670, 852), (650, 886), (560, 932), (440, 946), (336, 922)]],
    "sleeveR": [[(132, 505), (165, 468), (232, 482), (268, 560), (318, 640), (340, 735), (322, 788), (262, 806), (250, 762), (200, 735), (168, 762), (148, 735), (152, 640), (165, 600)]],
    "sleeveL": [[(632, 560), (690, 545), (738, 572), (775, 598), (770, 628), (740, 640), (722, 688), (690, 716), (622, 710), (632, 640)]],
    "handR": [[(172, 765), (200, 742), (246, 762), (246, 803), (300, 835), (296, 852), (245, 842), (283, 896), (282, 928), (250, 954), (180, 945), (124, 900), (130, 830)]],
    "handL": [[(744, 638), (770, 630), (850, 647), (892, 682), (876, 738), (830, 788), (794, 778), (804, 730), (760, 710), (726, 688)]],
    "leg": [[(252, 948), (430, 958), (556, 944), (592, 1120), (570, 1226), (480, 1246), (385, 1306), (375, 1290), (440, 1210), (482, 1120), (470, 1070), (425, 1120), (395, 1225), (340, 1290), (270, 1236), (180, 1246), (152, 1304), (128, 1230), (155, 1178), (232, 1150)]],
    "shoeR": [[(188, 1266), (260, 1236), (318, 1272), (346, 1370), (348, 1432), (210, 1446), (160, 1408), (155, 1312)]],
    "shoeL": [[(354, 1296), (390, 1314), (480, 1258), (558, 1236), (606, 1282), (656, 1345), (668, 1398), (560, 1418), (470, 1396), (354, 1356)]],
}
SAME = {"button": "cap", "finger": "hand", "sole": "shoe", "strap": "shoe", "tooth": "face", "tongue": "face", "string": "hoodie", "cord": "hoodie", "tail": "leg"}
OWN = {"string", "cord", "raw", "seat"}


def area_of(kind, side):
    name = SAME.get(kind, kind)
    if name in ("sleeve", "hand", "shoe"):
        name += side
    # Cloth meets cloth: beside its own outline a piece may take its neighbour's paint.
    cloth = ("hood", "hoodie", "pocket", "sleeveR", "sleeveL")
    m = np.zeros((H, W), np.uint8)
    for n in cloth if name in ("hood", "hoodie", "pocket") else (name, "hoodie") if name.startswith("sleeve") else (name,):
        for s in AREAS[n]:
            cv2.fillPoly(m, [np.array(s)], 1)
    if name.startswith(("leg", "sleeve")):
        # The outermost strip is sunlit edge, not cloth.
        m = cv2.erode(m, np.ones((9, 9), np.uint8))
    if name == "hoodie":
        # A sleeve hangs in front of the hoodie's side; its rolls are not painted onto it.
        over = np.zeros((H, W), np.uint8)
        for n in ("sleeveR", "sleeveL", "handR"):
            for s in AREAS[n]:
                cv2.fillPoly(over, [np.array(s)], 1)
        m[cv2.dilate(over, np.ones((9, 9), np.uint8)) > 0] = 0
    return m > 0


def axis_of(name):
    s = "R" if name.endswith("R") else "L"
    if name[:-1] == "shoe":
        return J["foot" + s] + [0.06, 0, 0], np.array([0, 1.0, 0])
    if name[:-1] == "leg":
        a, c = J["leg" + s], J["foot" + s]
    else:
        line = np.array(body.ARM_LINE[1 if s == "R" else -1])
        a, c = line[0], line[2]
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


# ---------------------------------------------------------------- unwrap
GAIN = {"raw": 1.0, "seat": 0.7, "face": 2.0, "tooth": 1.6, "ear": 1.4, "cap": 1.15, "bill": 1.15, "hoodie": 1.05, "pocket": 1.25, "hood": 0.95, "hand": 1.3, "finger": 1.35, "hair": 0.8, "shoe": 1.1, "sole": 0.9, "strap": 1.0, "neck": 0.8, "tail": 0.8}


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
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.5, q[:, 0], np.sign(q[:, 0]) * (1.5 + (np.abs(q[:, 0]) - 1.5) * 0.35)) * 0.185 * 2, q[:, 1] * 2, 0 * q[:, 0]])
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
def base_cloth(target, p, n, kind):
    """Hoodie all round: navy chest, plum below, brown yoke and back, with moss and old blood."""
    weave = lambda box, u, v: (lambda c: c / np.maximum((c @ LUMA).mean(), 1e-3))(tile(target, box, u, v))
    turn = np.arctan2(p[:, 2], p[:, 0] + 0.01)
    u, v = turn * 190 + 40 * noise(p, 4, 3), p[:, 1] * 1000 + 30 * noise(p, 4, 4)
    grain = weave((292, 560, 340, 640), u, v) @ LUMA
    grain = (0.72 + 0.28 * np.clip(grain, 0.5, 1.6))[:, None]
    navy, plum, brown, moss = np.array([0.150, 0.146, 0.212]), np.array([0.232, 0.176, 0.205]), np.array([0.255, 0.180, 0.176]), np.array([0.285, 0.265, 0.205])
    sway = 0.05 * noise(p, 7, 5)
    c = np.tile(plum, (len(p), 1))
    front = step(-1.9, -0.2, np.cos(turn) + 1.1 * noise(p, 6, 6))
    mix(c, navy, step(0.655, 0.700, p[:, 1] + sway) * front)
    mix(c, brown, step(0.800, 0.815, p[:, 1] + 0.02 * np.cos(turn) + sway * 0.25))
    mix(c, brown * 0.92, (1 - front) * 0.6)
    mix(c, moss, ragged(p * [1, 0.7, 1], 6, 21, 0.20, 9) * step(0.78, 0.66, p[:, 1]) * (0.10 + 0.24 * front))
    mix(c, [0.36, 0.055, 0.065], ragged(p * [1, 0.5, 1], 7, 23, 0.24, 9) * 0.7)
    hang = np.sin(turn * 9 + 6 * noise(p * [1, 0.35, 1], 7, 26)) * step(0.52, 0.60, p[:, 1]) * step(0.80, 0.72, p[:, 1])
    # Woven thread, old stains and paler rubbed cloth keep the back as busy as the front.
    knit = 0.34 * noise(p, 190, 27) + 0.26 * noise(p, 60, 28)
    # Cloth pulled from the shoulders to the hem breaks into slanting creases.
    rear = step(0.1, -0.4, np.cos(turn)) * step(0.53, 0.57, p[:, 1]) * step(0.80, 0.77, p[:, 1])
    slant = (p[:, 1] + np.where(p[:, 2] > 0, 0.62, -0.30) * p[:, 2] + 0.10 * noise(p, 8, 31)) * 11 + 3.4 * noise(p, 5, 32) + 0.6 * (p[:, 2] > 0)
    knit = knit + rear * (0.13 * np.sin(slant * 2 * np.pi * 0.7) - 0.24 * np.clip(np.sin(slant * 2 * np.pi * 0.7 + 0.9), 0, 1) ** 14)
    c = c * grain * (0.98 + 0.55 * noise(p, 9, 25) + 0.10 * hang + knit)[:, None]
    mix(c, [0.36, 0.30, 0.29], ragged(p, 13, 29, 0.27, 8) * 0.40)
    mix(c, [0.115, 0.085, 0.105], ragged(p * [1, 0.6, 1], 10, 30, 0.24, 6) * 0.45)
    # Seams: the yoke across the back, the middle of the back, the ribbed hem.
    back = np.cos(turn) < -0.2
    seam(c, (p[:, 1] - 0.805) * np.where(back, 1, 9))
    seam(c, np.where(back & (p[:, 1] < 0.805), p[:, 2], 1))
    seam(c, p[:, 1] - 0.535, 0.6)
    rib = step(0.530, 0.520, p[:, 1])
    c *= (1 - 0.22 * rib * (np.sin(turn * 95) > 0.2))[:, None]
    return c


def seam(c, away, depth=1.0, thread=(0.42, 0.33, 0.30)):
    c *= (1 - 0.40 * depth * np.exp(-((away / 0.0032) ** 2)))[:, None]
    mix(c, thread, 0.35 * depth * np.exp(-(((np.abs(away) - 0.0065) / 0.0012) ** 2)))


def paint_near(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    posed = pose_of(b)
    screen, eye = on_picture(posed), body._pose["eye"]
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, spot, local = at(b.v), unit(at(normals(b.v, b.f))), at(screen), at(b.local)
    facing = (unit(at(normals(posed, b.f))) * unit(eye - at(posed))).sum(1)
    kind = b.part[b.f[face][:, 0]]
    right = where[:, 2] > 0
    _, depth, _ = raster(screen[b.f], W, H)
    pix = [spot[:, 1] - 0.5, spot[:, 0] - 0.5]
    shown = map_coordinates(maximum_filter(depth, 3), pix, order=0) - spot[:, 2] < 0.0009
    r, g, bl = target.transpose(2, 0, 1)
    # Edges the low sun gilds are light, not paint.
    gilt = ((r - bl > 0.24) & (g > 0.40 * r) & (g - bl > 0.10) & (bl < 0.55 * r) & (r > 0.48)).astype(np.uint8)
    gilt = cv2.dilate(cv2.morphologyEx(gilt, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), np.ones((5, 5), np.uint8)) > 0
    seen = sample(target, spot[:, 0] - 0.5, spot[:, 1] - 0.5)
    here = lambda m: map_coordinates(m.astype(np.uint8), pix, order=0, mode="constant") > 0
    amount = step(0.20, 0.42, facing) * shown
    for k in np.unique(kind):
        for side, half in (("R", right), ("L", ~right)):
            rows = (kind == k) & half
            if k in OWN:
                continue
            amount[rows] *= here(area_of(k, side))[rows]
    # Skin beside a strand is not hair.
    amount[(kind == "hair") & (seen[:, 1] > 0.76 * seen[:, 0])] = 0
    amount[here(gilt) & ~np.isin(kind, ("face", "tooth", "tongue", "bill"))] = 0
    out = np.tile([0.25, 0.18, 0.2], (len(where), 1)).astype(float)

    # The torn flap on his hip is its own cloth, not paint on the leg.
    rag = np.zeros((H, W), np.uint8)
    cv2.fillPoly(rag, [np.array([(235, 925), (455, 940), (440, 990), (350, 1004), (300, 1056), (215, 1125), (190, 1115)])], 1)
    amount[here(rag > 0) & (kind == "leg")] = 0
    # Limbs repeat the seen range of their height round the hidden side.
    for name in ("sleeveR", "sleeveL", "handR", "handL", "legR", "legL", "shoeR", "shoeL"):
        k, s = name[:-1], name[-1]
        rows = np.flatnonzero(np.isin(kind, [x for x in (k, "finger" if k == "hand" else k, "sole" if k == "shoe" else k, "strap" if k == "shoe" else k)]) & (right == (s == "R")))
        a, c = amount[rows], seen[rows]
        guess = fold_on(where[rows], c, a, name)
        calm = np.average(c, axis=0, weights=a + 1e-6)
        guess = calm + (guess - calm) * (0.85 if k in ("hand", "shoe") else 0.75)
        guess *= (0.95 + 0.25 * noise(where[rows], 8, 11))[:, None]
        if k == "hand":
            p = where[rows]
            tint = np.array([0.345, 0.355, 0.255]) * (0.92 + 0.55 * noise(p, 22, 101) + 0.35 * noise(p, 70, 102))[:, None]
            mix(tint, [0.30, 0.050, 0.045], ragged(p, 26, 103, 0.13, 9) * 0.8)
            guess += (tint - guess) * 0.7
            # The sun bleaches the back of his hand in the picture.
            c = c + (tint - c) * 0.35
            c = c * np.minimum(1, 0.37 / np.maximum(c @ LUMA, 1e-3))[:, None] ** 0.8
            # He has been clawing: blood runs from the fingertips over the knuckles.
            finger, at_ = kind[rows] == "finger", local[rows][:, 0]
            bump = lambda m, r: np.exp(-(((at_ - m) / r) ** 2))
            reach = np.where(finger, 0.62 * step(0.72, 0.95, at_) + 0.34 * bump(0.27, 0.07) + 0.26 * bump(0.52, 0.06) + 0.06, 0.12)
            gore = np.clip((reach + 1.3 * noise(p, 34, 104) + 0.9 * noise(p, 90, 107) - 0.50) * 2.6, 0, 1)
            # The picture's own red fingers are toned down to skin first.
            red = np.clip((c[:, 0] - 1.35 * c[:, 1]) * 8, 0, 1) * finger * (1 - 0.6 * step(0.70, 0.9, at_))
            c += (tint - c) * (0.75 * red)[:, None]
            # Pale knuckles between dark creases.
            joint = np.where(finger, bump(0.27, 0.045) + bump(0.52, 0.04), 0)
            crease = np.where(finger, bump(0.33, 0.014) + bump(0.21, 0.012) + bump(0.575, 0.013) + bump(0.46, 0.012), 0)
            for layer in (guess, c):
                layer *= (1 + 0.16 * joint - 0.17 * crease)[:, None]
                mix(layer, [0.29, 0.055, 0.045], gore * 0.66)
        if k == "sleeve":
            # Matt cloth: its folds read by shade, not by glare.
            guess, c = (calm + (x * np.minimum(1, 0.34 / np.maximum(x @ LUMA, 1e-3))[:, None] ** 0.7 - calm) * 0.74 for x in (guess, c))
            weave = (0.12 * noise(where[rows], 150, 17) + 0.10 * noise(where[rows], 60, 18))[:, None]
            guess, c = guess * (1 + 1.4 * weave), c * (1 + weave)
        if k == "leg":
            p = where[rows]
            weave = tile(target, (470, 990, 540, 1060), np.arctan2(p[:, 2] - 0.2 * np.sign(p[:, 2]), p[:, 0]) * 120, p[:, 1] * 1000) @ LUMA
            # Matt cloth: the low sun of the picture is not painted on.
            c = c * np.minimum(1, 0.36 / np.maximum(c @ LUMA, 1e-3))[:, None] ** 0.7
            cloth = np.array([0.248, 0.188, 0.238]) * (1 + 0.20 * noise(p, 150, 17) + 0.16 * noise(p, 60, 18))[:, None] * (0.75 + 0.25 * np.clip(weave / weave.mean(), 0.5, 1.6))[:, None] * (0.95 + 0.5 * noise(p, 9, 13))[:, None]
            mix(cloth, [0.29, 0.06, 0.065], ragged(p, 15, 15, 0.20, 5) * (0.35 + 0.5 * np.clip(0.5 + noise(p, 45, 16), 0, 1)))
            mix(cloth, [0.27, 0.245, 0.20], ragged(p, 11, 19, 0.28, 9) * 0.45)
            # Long soft folds from the hip, bunching across towards the hem.
            turn = np.arctan2(p[:, 2] - 0.2 * np.sign(p[:, 2]), p[:, 0])
            down = np.sin(turn * 5 + p[:, 1] * 9 + 5 * noise(p, 7, 105)) * step(0.30, 0.38, p[:, 1])
            round_ = np.sin(p[:, 1] * 105 + 2.6 * np.sin(turn * 1.5 + 1) + 7 * noise(p, 6, 106)) * step(0.33, 0.24, p[:, 1])
            cloth *= (1 + 0.06 * down + 0.10 * round_)[:, None]
            guess += (cloth - guess) * 0.95
            # Between the legs it is dark.
            guess *= 1 - 0.25 * step(-0.35, -0.8, normal[rows][:, 2] * np.sign(p[:, 2]))[:, None]
        out[rows] = guess + (c - guess) * a[:, None]
    out[(kind == "leg") & (where[:, 1] < 0.20) & (normal[:, 1] < -0.45)] = [0.165, 0.122, 0.158]
    # His left sleeve and leg show little: what is missing comes from the right ones, turned over.
    for k in ("sleeve", "leg"):
        a, c = (np.flatnonzero((kind == k) & h) for h in (right, ~right))
        _, i = cKDTree(where[a] * [1, 1, -1]).query(where[c] + (body.leg_shift(0.3, -1)[0] * np.array([-1.0, 0, 0]) if k == "leg" else 0), k=4)
        out[c] += (out[a][i].mean(1) * [0.97, 1, 1.02] - out[c]) * (1 - step(0.2, 0.6, amount[c]))[:, None] * 0.8

    for part in ("hoodie", "pocket"):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        base = base_cloth(target, p, normal[rows], part)
        a = amount[rows] * step(0.24, 0.50, facing[rows])
        if part == "pocket":
            # Both sides of the pocket show; its turned edge is dark cloth.
            base = base * [0.95, 0.9, 0.9]
        out[rows] = base + (seen[rows] - base) * a[:, None]
        if part == "hoodie":
            # What a missing head or leg lays open.
            raw = ((p[:, 1] > 0.895) & (normal[rows][:, 1] > 0.6) & (np.hypot(p[:, 0] + 0.06, p[:, 2]) < 0.05))
            out[rows[(p[:, 1] < 0.492) & (normal[rows][:, 1] < -0.3)]] = [0.19, 0.140, 0.175]
            out[rows[raw]] = np.array([0.30, 0.035, 0.036]) * (1 + 0.9 * noise(p[raw], 30, 17))[:, None]
    # The inside of a thigh is never the brightest cloth.
    rows = np.flatnonzero((kind == "leg") & (where[:, 1] > 0.27))
    inner = step(0.35, -0.35, normal[rows][:, 2] * np.sign(where[rows][:, 2]) + 0.5 * noise(where[rows], 14, 108)) * step(0.27, 0.34, where[rows][:, 1])
    out[rows] *= (1 - inner * (1 - np.minimum(1, 0.20 / np.maximum(out[rows] @ LUMA, 1e-3)) ** 0.6))[:, None]
    # The rolls of the hem lie in their own shade.
    rows = np.flatnonzero(kind == "leg")
    p = where[rows]
    turn = np.arctan2(p[:, 2] - 0.22 * np.sign(p[:, 2]), p[:, 0])
    sway = 0.007 * np.sin(turn * 2 + 1) + 0.010 * noise(p, 14, 109)
    fold = lambda y, r: np.exp(-(((p[:, 1] - y - sway) / r) ** 2))
    out[rows] *= (1 - 0.42 * fold(0.207, 0.009) - 0.30 * fold(0.150, 0.010) - 0.22 * fold(0.270, 0.008) + 0.14 * fold(0.186, 0.009) + 0.14 * fold(0.240, 0.012))[:, None]
    out[rows] *= (1 + 0.16 * noise(p, 150, 17) + 0.12 * noise(p, 70, 110))[:, None]
    seat_paint(out, where, normal, kind, local)
    hood_paint(out, target, where, normal, seen, amount, facing, kind)
    for part, tint in (("string", (0.44, 0.38, 0.35)), ("cord", (0.32, 0.100, 0.072))):
        rows = np.flatnonzero(kind == part)
        p = where[rows]
        u, v = local[rows].T
        c = np.tile(tint, (len(rows), 1)) * (0.95 + 0.7 * noise(p, 60, 61))[:, None]
        # Plaited strands; the drawstrings end in metal.
        along = p @ np.array([30.0, 95.0, 62.0])
        c *= (0.88 + 0.16 * np.sin(along * 2 * np.pi * 0.9 + u * 2 * np.pi * 2))[:, None]
        if part == "string":
            metal = step(0.74, 0.77, v)
            mix(c, np.array([0.50, 0.46, 0.44]), metal * (p[:, 1] > 0.6))
            mix(c, [0.40, 0.07, 0.07], ragged(p, 26, 63, 0.10) * 0.5)
        out[rows] = c
    tail_paint(out, target, where, local, seen, amount, facing, kind)
    cap_paint(out, target, where, normal, seen, amount, facing, kind, local)
    head_paint(out, target, where, seen, amount, facing, kind, local, spot)
    detail(out, where, normal, local, kind, amount, facing, b.nails)

    light = 0.45 + 0.65 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    light = 1 - (1 - np.minimum(light, 1.05)) * (1 - 0.65 * amount)
    soft = np.isin(kind, ("face", "tooth", "ear"))
    light[soft] = 1 - (1 - light[soft]) * 0.4
    h = to_head(where)
    light[kind == "raw"] = 1
    # A lost leg bares the inside of the hem.
    light[(kind == "hoodie") & (where[:, 1] < 0.492)] = 0.9
    # Thighs and seat part in a crawl or a fall: no black cloth between them.
    trousers = np.isin(kind, ("leg", "seat")) & (where[:, 1] > 0.36)
    light[trousers] = np.maximum(light[trousers], 0.84)
    glowing = (kind == "face") & (h[:, 0] > 0) & (eye_r(h[:, 2], h[:, 1]) < 0.97)
    out *= np.where(glowing, 1, light)[:, None] ** np.array([0.90, 1.02, 1.05])
    return used, where, normal, kind, grade(np.clip(out, 0, 1), kind, glowing)


def seat_paint(out, where, normal, kind, local):
    # The closed top of each trouser leg shows with it once a thigh swings up.
    rows = np.flatnonzero((kind == "seat") | ((kind == "leg") & (where[:, 1] > 0.494)))
    p = where[rows]
    c = np.array([0.215, 0.160, 0.21]) * (0.95 + 0.6 * noise(p, 9, 13) + 0.35 * noise(p, 60, 14))[:, None]
    mix(c, [0.34, 0.07, 0.075], ragged(p, 9, 15, 0.22, 9) * 0.6)
    seam(c, p[:, 2], 0.7)
    out[rows] = c
    # Torn ends: wet flesh round a pale bone.
    rows = np.flatnonzero(kind == "raw")
    p = where[rows]
    r = local[rows][:, 0] + 0.55 * noise(p, 26, 111) + 0.25 * noise(p, 70, 115)
    c = np.tile([0.36, 0.040, 0.040], (len(rows), 1)) * (1 + 0.9 * noise(p, 55, 112))[:, None]
    mix(c, [0.62, 0.20, 0.15], ragged(p, 45, 113, 0.10, 8) * 0.6)
    mix(c, [0.17, 0.015, 0.02], step(0.72, 0.95, r) + np.exp(-(((r - 0.36) / 0.06) ** 2)))
    mix(c, [0.62, 0.50, 0.37], step(0.33, 0.27, r))
    mix(c, [0.36, 0.10, 0.08], step(0.15, 0.08, r))
    out[rows] = c


def hood_paint(out, target, where, normal, seen, amount, facing, kind):
    rows = np.flatnonzero(kind == "hood")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] + 0.05)
    u, v = turn * 170 + 30 * noise(p, 5, 41), p[:, 1] * 900 + np.hypot(p[:, 0], p[:, 2]) * 500
    grain = (1 + 0.34 * noise(p, 95, 46) + 0.24 * noise(p, 40, 47))[:, None]
    fold = np.sin(turn * 7 + p[:, 1] * 60 + 5 * noise(p, 7, 48))
    c = np.array([0.275, 0.190, 0.180]) * grain * (0.97 + 0.5 * noise(p, 8, 43) + 0.09 * fold + 0.42 * noise(p, 210, 49))[:, None]
    # It lies in folds that hang from the neck like a sack.
    away = np.hypot(p[:, 0] + 0.05, p[:, 2]) - 0.35 * (p[:, 1] - 0.9)
    behind = step(1.2, 1.9, np.abs(turn))
    for at_, wave, deep_ in ((0.185, 0.020, 0.34), (0.222, 0.026, 0.42), (0.262, 0.018, 0.30)):
        d_ = away - at_ - wave * np.sin(turn * 2.5 + at_ * 60) - 0.030 * noise(p, 9, 50)
        c *= (1 + behind * (0.16 * np.exp(-(((d_ - 0.011) / 0.008) ** 2)) - deep_ * np.exp(-((d_ / 0.0055) ** 2))))[:, None]
    mix(c, [0.40, 0.325, 0.295], ragged(p, 24, 51, 0.20, 7) * behind * 0.45)
    mix(c, [0.135, 0.090, 0.090], ragged(p, 19, 52, 0.22, 7) * behind * 0.55)
    seam(c, np.where(np.abs(turn) > 2, p[:, 2] + 0.004 * noise(p, 20, 53), 1), 0.9)
    mix(c, [0.37, 0.335, 0.245], ragged(p, 8, 44, 0.24, 6) * 0.45)
    a, b_, cc, d = body.hood_at(turn)
    # The pale lining turns over the edge; a seam runs along it.
    rim = np.hypot(np.hypot(p[:, 0] - b_[:, 0], p[:, 2] - b_[:, 2]), p[:, 1] - b_[:, 1])
    inner = np.hypot(p[:, 0] + 0.05, p[:, 2]) < np.hypot(b_[:, 0] + 0.05, b_[:, 2]) + 0.012
    lining = np.array([0.52, 0.42, 0.405]) * grain
    mix_in = inner.astype(float)
    c += (lining - c) * mix_in[:, None]
    seam(c, np.where(inner, 1, rim - 0.016))
    mix(c, [0.27, 0.075, 0.075], ragged(p, 16, 45, 0.24, 9) * 0.6 * (1 - behind))
    deep = inner & (p[:, 1] < a[:, 1] - 0.012)
    c[deep] *= 0.45
    out[rows] = c + (seen[rows] - c) * (amount[rows] * step(0.24, 0.5, facing[rows]) * step(2.1, 1.8, np.abs(turn)))[:, None]
    rows = np.flatnonzero(kind == "neck")
    p = where[rows]
    c = tile(target, (392, 452, 425, 500), np.arctan2(p[:, 2], p[:, 0] + 0.05) * 90, p[:, 1] * 700) * 0.85
    out[rows] = c + (seen[rows] - c) * amount[rows][:, None]


def tail_paint(out, target, where, local, seen, amount, facing, kind):
    rows = np.flatnonzero(kind == "tail")
    p = where[rows]
    weave = tile(target, (262, 965, 300, 1020), np.arctan2(p[:, 2], p[:, 0]) * 160, p[:, 1] * 1000) @ LUMA
    weave = (0.4 + 0.6 * np.clip(weave / weave.mean(), 0.5, 1.6))[:, None]
    turn = np.degrees(np.arctan2(p[:, 2], p[:, 0]))
    pale, moss = np.array([0.40, 0.315, 0.305]), np.array([0.262, 0.240, 0.178])
    c = np.tile(pale, (len(rows), 1))
    mix(c, moss, step(48, 66, turn + 20 * noise(p, 12, 71)) * step(150, 120, turn))
    c *= (1 + 0.5 * noise(p, 18, 74) + 0.5 * noise(p, 60, 75) + 0.35 * noise(p, 150, 81))[:, None]
    mix(c, [0.19, 0.15, 0.12], ragged(p, 22, 76, 0.20, 5) * 0.45)
    mix(c, [0.36, 0.075, 0.07], ragged(p, 13, 73, 0.20, 7) * 0.7 * step(140, 110, np.abs(turn)))
    mix(c, [0.40, 0.31, 0.29], ragged(p, 14, 78, 0.16, 7) * 0.55)
    mix(c, [0.33, 0.055, 0.055], ragged(p, 17, 79, 0.10, 8) * step(0.25, 0.75, local[rows][:, 1] + 0.3 * noise(p, 20, 80)) * 0.8)
    c *= 1 - 0.35 * step(100, 130, np.abs(turn))[:, None]
    # Loose threads fray along the torn edge.
    v_ = local[rows][:, 1] + 0.10 * noise(p * [1, 0.2, 1], 60, 82)
    lane = p * [1, 0.06, 1]
    thread = 1.5 * noise(lane, 210, 83)
    fray = step(0.76, 0.90, v_)
    c = c * weave * (1 - 0.25 * fray + 1.5 * fray * thread)[:, None]
    mix(c, [0.090, 0.070, 0.070], fray * np.clip((-thread - 0.02) * 9, 0, 1) * step(0.80, 0.97, v_) * 0.85)
    seam(c, (v_ - 0.70 - 0.05 * noise(p, 30, 84)) * 0.12, 0.7)
    a = amount[rows] * step(0.3, 0.6, facing[rows]) * (turn > 0) * (turn < 130)
    a = a * (1 - 0.7 * fray)
    out[rows] = c + (seen[rows] - c) * a[:, None]


def cap_paint(out, target, where, normal, seen, amount, facing, kind, local):
    rows = np.flatnonzero(np.isin(kind, ("cap", "button")))
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0] - CAP_X)
    u, v = turn * 170 + 40 * noise(p, 5, 51), p[:, 1] * 1000 + np.hypot(p[:, 0] - CAP_X, p[:, 2]) * 600 + 40 * noise(p, 5, 52)
    felt = tile(target, (470, 160, 560, 262), u, v)
    tone = np.clip((felt @ LUMA) / (felt @ LUMA).mean(), 0.4, 1.6)[:, None]
    c = np.array([0.60, 0.098, 0.080]) * (0.35 + 0.65 * tone) * (0.95 + 0.35 * noise(p, 8, 53))[:, None]
    mix(c, [0.24, 0.07, 0.05], ragged(p, 20, 55, 0.14, 6) * 0.40)
    # Six panels, a turned edge and the strap at the back.
    off = np.abs((turn + np.pi / 6) % (np.pi / 3) - np.pi / 6 * 1.0)
    panel = np.abs((turn / (np.pi / 3)) % 1 - 0.5) * np.pi / 3
    reach = np.hypot(p[:, 0] - CAP_X, p[:, 2])
    seam(c, np.where(kind[rows] == "cap", panel * reach, 1), 0.8, (0.62, 0.20, 0.16))
    seam(c, np.where(kind[rows] == "cap", p[:, 1] - body.rim_y(turn) - 0.018, 1), 0.7, (0.62, 0.20, 0.16))
    behind = np.abs(np.abs(turn) - np.pi)
    hole = np.hypot(behind * 0.17 / 0.050, (p[:, 1] - body.rim_y(turn) - 0.024) / 0.032)
    mix(c, [0.10, 0.055, 0.045], step(1.03, 0.94, hole) * (p[:, 1] > body.rim_y(turn) + 0.020))
    seam(c, np.where(behind < 0.6, (hole - 1.14) * 0.032, 1), 0.7, (0.62, 0.20, 0.16))
    a = amount[rows] * step(0.24, 0.5, facing[rows])
    # Past the front panels the picture only shows sun on the crown.
    a *= step(1.35, 0.75, np.abs(turn) - 0.35 * noise(p, 9, 57))
    # The sun on his left temple would end in a hard edge where the picture ends.
    a *= 1 - (1 - step(-0.95, -0.35, turn - 0.35 * noise(p, 9, 58))) * (p[:, 1] > body.rim_y(turn) + 0.062)
    felt_seen = seen[rows] * np.minimum(1, 0.30 / np.maximum(seen[rows] @ LUMA, 1e-3))[:, None] ** 0.6
    band = p[:, 1] < body.rim_y(turn) + 0.062
    c = c + (np.where(band[:, None], seen[rows], felt_seen) - c) * a[:, None]
    inside = (p[:, 1] < body.rim_y(turn) + 0.004) & (reach < 0.150) & (np.abs(normal[rows][:, 1]) > 0.3)
    c[inside] = [0.12, 0.04, 0.035]
    out[rows] = c
    rows = np.flatnonzero(kind == "bill")
    p = where[rows]
    s, t = local[rows].T
    felt = tile(target, (470, 352, 640, 372), p[:, 2] * 700, p[:, 0] * 700)
    tone = np.clip((felt @ LUMA) / (felt @ LUMA).mean(), 0.5, 1.5)[:, None]
    c = np.array([0.62, 0.085, 0.075]) * (0.35 + 0.65 * tone)
    # Rows of stitching along the edge.
    for row in (0.16, 0.24, 0.32):
        c *= (1 - 0.22 * np.exp(-(((t - row) / 0.012) ** 2)))[:, None]
    c[t > 0.62] *= 0.42
    c = c + (seen[rows] - c) * (amount[rows] * (t < 0.62))[:, None]
    out[rows] = c


# Spots of the face: aside and height in the head frame, and where the picture has them.
FACE = [
    ((EYE_W, EYE_V), (488, 427)), ((EYE_W + EYE_RW, EYE_V), (461, 420)), ((EYE_W - EYE_RW, EYE_V), (513, 434)), ((EYE_W, EYE_V + EYE_RV), (489, 414)), ((EYE_W, EYE_V - EYE_RV), (489, 440)),
    ((-EYE_W, EYE_V), (586, 438)), ((-EYE_W + EYE_RW, EYE_V), (567, 442)), ((-EYE_W - EYE_RW, EYE_V), (603, 430)), ((-EYE_W, EYE_V + EYE_RV), (589, 426)), ((-EYE_W, EYE_V - EYE_RV), (585, 449)),
    ((0, 0.200), (541, 466)), ((0, 0.176), (533, 484)), ((0.030, 0.193), (524, 467)), ((-0.030, 0.193), (563, 474)),
    ((0, MOUTH_V + MOUTH_H), (524, 487)), ((MOUTH_W, MOUTH_V), (467, 506)), ((-MOUTH_W, MOUTH_V), (556, 502)), ((0, MOUTH_V - MOUTH_H), (503, 541)), ((0.055, MOUTH_V + 0.040), (490, 487)), ((0.052, MOUTH_V - 0.042), (475, 530)), ((-0.052, MOUTH_V + 0.040), (550, 493)), ((-0.050, MOUTH_V - 0.042), (534, 536)),
    ((0, 0.005), (497, 570)), ((0.05, 0.0), (468, 556)), ((0.10, 0.05), (425, 510)), ((0.13, 0.15), (412, 455)),
]


def head_paint(out, target, where, seen, amount, facing, kind, local, spot):
    rows = np.flatnonzero(kind == "face")
    h = to_head(where[rows])
    place = lambda p: on_picture((np.c_[p, np.ones(len(p))] @ POSE["head"].T)[:, :3])[:, :2]
    a = np.array([q for q, _ in FACE], float)
    mark = place(from_head(body.face_at(body.turn_of(a[:, 0], a[:, 1]), a[:, 1])))
    goal = np.array([c for _, c in FACE], float)
    shift = RBFInterpolator(mark, goal - mark, kernel="thin_plate_spline", smoothing=2.0)
    fade = lambda q: step(60, 20, np.min(np.linalg.norm(q[:, None] - mark[None, ::2], axis=2), 1))[:, None]

    def lay(p):
        q = place(p)
        q = q + shift(q) * fade(q)
        return sample(target, q[:, 0] - 0.5, q[:, 1] - 0.5), q

    own, q = lay(where[rows])
    twin, _ = lay(where[rows] * [1, 1, -1])
    flesh = np.array([0.315, 0.305, 0.225]) * (0.95 + 1.1 * noise(h, 14, 121) + 0.5 * noise(h, 60, 122))[:, None]
    # Mottled, bruised skin with veins and fine spatter where the picture shows none.
    flesh *= (1 + 0.45 * noise(h, 150, 133) + 0.45 * noise(h, 28, 134))[:, None]
    mix(flesh, [0.255, 0.170, 0.165], ragged(h, 9, 135, 0.12, 4) * 0.55)
    mix(flesh, [0.20, 0.165, 0.135], np.exp(-((noise(h, 13, 136) / 0.018) ** 2)) * 0.45)
    mix(flesh, [0.36, 0.05, 0.045], ragged(h, 70, 137, 0.34, 12) * 0.8)
    mix(flesh, [0.17, 0.10, 0.07], ragged(h, 55, 123, 0.30, 9) * 0.7)
    mix(flesh, [0.40, 0.07, 0.06], ragged(h, 18, 124, 0.20, 9) * 0.7)
    good = np.maximum(step(-0.012, 0.012, h[:, 2]), step(0.40, 0.65, facing[rows]))
    c = twin + (own - twin) * good[:, None]
    wide = np.abs(np.arctan2(h[:, 2], h[:, 0]))
    c += (flesh - c) * np.maximum(step(0.55, 1.20, wide + 0.55 * noise(h, 16, 125) + 0.35 * step(0.10, 0.03, h[:, 1])), step(-0.016, -0.034, h[:, 1]))[:, None]
    # Under the bill and the hair: brow skin, then dark roots.
    c += (flesh * 0.75 - c) * step(0.288, 0.302, h[:, 1])[:, None]
    mix(c, [0.13, 0.08, 0.055], np.maximum(step(0.315, 0.335, h[:, 1]), step(1.75, 2.0, wide) * step(0.04, 0.10, h[:, 1])))
    m, e = mouth_r(h[:, 2], h[:, 1]), eye_r(h[:, 2], h[:, 1])
    m[h[:, 0] < 0] = e[h[:, 0] < 0] = 9
    aside = np.abs(h[:, 2])
    line = body.brow_v(aside) + 0.004 * noise(h, 40, 128)
    brow = (h[:, 0] > 0) * np.exp(-(((h[:, 1] - line) / 0.0115) ** 4)) * step(0.014, 0.026, aside) * step(0.145, 0.120, aside)
    mix(c, [0.080, 0.042, 0.034], brow * 0.95)
    # A frown pulls the brows down over the nose; a fold runs from each nostril round the mouth.
    crease = lambda d, r: np.exp(-((d / r) ** 2))
    up = h[:, 0] > 0
    c *= (1 - 0.55 * up * crease(aside - 0.013 - (h[:, 1] - 0.262) * 0.25, 0.0042) * step(0.236, 0.250, h[:, 1]) * step(0.296, 0.282, h[:, 1]))[:, None]
    fold = aside - 0.050 - (0.200 - h[:, 1]) * 0.62
    c *= (1 + up * step(0.105, 0.130, h[:, 1]) * step(0.205, 0.190, h[:, 1]) * (0.20 * crease(fold - 0.011, 0.007) - 0.50 * crease(fold, 0.0055)))[:, None]
    # Fresh blood runs from the lower lip over the chin.
    drip = noise(np.column_stack([h[:, 2], h[:, 1] * 0.12, 0 * aside]), 60, 138) + 0.5 * noise(h, 40, 139)
    mix(c, [0.37, 0.030, 0.034], up * step(1.12, 1.2, m) * step(MOUTH_V - 0.030, MOUTH_V - 0.046, h[:, 1]) * step(0.085, 0.055, aside) * np.clip(0.75 + 2.4 * drip - 8 * np.clip(0.030 - h[:, 1], 0, 1), 0, 1) * 0.8)
    # Swollen, wet lips with a dark line below them.
    mix(c, [0.27, 0.045, 0.045], up * crease(m - 1.13, 0.085) * np.clip(0.45 + 1.6 * noise(h, 22, 127), 0, 1) * 0.75)
    mix(c, [0.55, 0.22, 0.18], up * crease(m - 1.12, 0.035) * np.clip(0.15 + 1.9 * noise(h, 34, 126), 0, 1) * 0.55)
    mix(c, [0.12, 0.035, 0.030], up * crease(m - 1.33, 0.055) * 0.55)
    mix(c, [0.26, 0.045, 0.05], step(1.03, 0.97, m))
    # Raw red in the cheeks and floor of the mouth, dark only in the throat.
    throat = np.exp(-((h[:, 2] / 0.040) ** 2) - ((h[:, 1] - MOUTH_V - 0.012) / 0.024) ** 2)
    inside = np.array([0.225, 0.040, 0.048]) * (1 - 0.62 * throat + 0.4 * noise(h, 40, 129))[:, None]
    c += (inside - c) * step(0.93, 0.80, m)[:, None]
    # Eyes: hot red, a soft bright middle, dark lids.
    s = aside - EYE_W
    mix(c, [0.10, 0.03, 0.035], np.exp(-(((e - 1.06) / 0.15) ** 2)) * 0.9)
    mix(c, [0.95, 0.055, 0.04], step(1.0, 0.93, e))
    glow = np.exp(-((s / 0.020) ** 2) - ((h[:, 1] - EYE_V - 0.003) / 0.011) ** 2)
    mix(c, [1.0, 0.36, 0.27], glow * step(1.0, 0.9, e) * 0.65)
    out[rows] = c
    rows = np.flatnonzero(kind == "ear")
    p = where[rows]
    h = to_head(p)
    a = amount[rows] * (p[:, 2] > 0)
    c = np.array([0.40, 0.27, 0.20]) * (0.95 + 0.5 * noise(h, 30, 71))[:, None]
    cup = np.hypot((h[:, 0] + 0.020) / 0.023, (h[:, 1] - 0.192) / 0.040)
    mix(c, [0.16, 0.055, 0.05], step(1.05, 0.55, cup) * 0.85)
    good = np.flatnonzero(a > 0.6)
    if len(good) > 100:
        mirrored = h * [1, 1, np.sign(1)] * np.column_stack([np.ones(len(h)), np.ones(len(h)), np.where(h[:, 2] < 0, -1, 1)])
        far, i = cKDTree(h[good]).query(mirrored, k=4)
        c += (seen[rows][good][i].mean(1) - c) * step(0.030, 0.008, far[:, 0])[:, None]
    out[rows] = c + (seen[rows] - c) * a[:, None]
    rows = np.flatnonzero(kind == "tooth")
    p = to_head(where[rows])
    c = np.tile([0.60, 0.50, 0.39], (len(rows), 1))
    mix(c, [0.42, 0.17, 0.12], step(0.40, 0.0, local[rows][:, 1]) * 0.8 + 0.2 * (np.abs(local[rows][:, 0] - 0.5) > 0.36))
    # Each its own shade, some brown with old blood.
    shade = np.sin(np.floor(np.arctan2(p[:, 1] - MOUTH_V, p[:, 2]) * 3.6) * 12.9)
    mix(c, [0.40, 0.25, 0.15], np.clip(shade, 0, 1) * np.where(p[:, 1] < MOUTH_V, 0.25, 0.55))
    mix(c, [0.36, 0.06, 0.05], ragged(p, 50, 79, 0.18, 8) * 0.7)
    out[rows] = c * (1 + 0.35 * noise(p, 60, 75))[:, None]
    rows = np.flatnonzero(kind == "tongue")
    p = to_head(where[rows])
    c = np.tile([0.40, 0.095, 0.098], (len(rows), 1))
    mix(c, [0.25, 0.035, 0.045], np.exp(-(((p[:, 2] - 0.001) / 0.0045) ** 2)) * 0.75)
    mix(c, [0.15, 0.025, 0.032], step(0.146, 0.108, p[:, 0]))
    mix(c, [0.28, 0.035, 0.045], step(0.026, 0.044, np.abs(p[:, 2])) * 0.6)
    mix(c, [0.66, 0.26, 0.23], ragged(p, 45, 78, 0.22, 7) * step(0.140, 0.165, p[:, 0]) * 0.5)
    out[rows] = c * (1 + 0.5 * noise(p, 70, 77))[:, None]
    rows = np.flatnonzero(kind == "hair")
    h = to_head(where[rows])
    along, seed = local[rows].T
    lane = np.column_stack([np.arctan2(h[:, 2], h[:, 0] - 0.02) * 0.17, h[:, 1] * 0.10, seed * 0.05])
    streak = noise(lane, 210, 81) + 0.8 * noise(lane, 480, 82) + 0.3 * (seed - 0.5)
    c = np.tile([0.200, 0.122, 0.088], (len(rows), 1))
    mix(c, [0.330, 0.222, 0.152], step(0.0, 0.6, streak + 0.35 * (along - 0.4)) * 0.95)
    mix(c, [0.105, 0.058, 0.042], step(-0.02, -0.5, streak) * 0.9)
    c *= (0.62 + 0.46 * step(0.05, 0.7, along))[:, None]
    # Close to the picture where it lies the same way.
    out[rows] = c + (seen[rows] - c) * (amount[rows] * 0.6)[:, None]


def detail(out, where, normal, local, kind, amount, facing, nails):
    """What the folded picture cannot carry round: the sole's tread and edge, nails."""
    rows = np.flatnonzero(kind == "sole")
    p = where[rows]
    foot = np.where((p[:, 2] > 0)[:, None], J["footR"], J["footL"])
    s = np.where(p[:, 2] > 0, 1, -1)
    x, z = p[:, 0] - foot[:, 0], (p[:, 2] - foot[:, 2]) * s
    turn = np.arctan2(z, (x - 0.09) * 0.55)
    c = np.array([0.50, 0.385, 0.345]) * (0.93 + 0.5 * noise(p, 26, 91))[:, None]
    mix(c, [0.24, 0.15, 0.12], ragged(p, 20, 93, 0.10, 8) * 0.5 + step(0.022, 0.004, p[:, 1]) * 0.65)
    mix(c, [0.15, 0.09, 0.075], np.exp(-(((p[:, 1] - 0.040 - 0.010 * step(0.12, 0.28, x)) / 0.0025) ** 2)) * 0.8)
    under = normal[rows][:, 1] < -0.6
    tread = (np.sin(x * 210) > 0.1) ^ (np.sin(z * 120) > 0.5)
    c[under] = np.where(tread[under, None], [[0.20, 0.13, 0.11]], [[0.10, 0.06, 0.055]])
    a = amount[rows] * step(0.3, 0.55, facing[rows])
    out[rows] = c + (out[rows] - c) * a[:, None]
    rows = np.flatnonzero(kind == "finger")
    at_ = local[rows][:, 0]
    # Skin folds over both finger joints, between pale bulges, on top of the blood.
    line = lambda m, r: np.exp(-(((at_ - m - 0.022 * noise(where[rows], 55, 111)) / r) ** 2))
    fold = line(0.235, 0.012) + 0.55 * line(0.285, 0.010) + line(0.490, 0.012) + 0.55 * line(0.540, 0.010) + 0.5 * line(0.75, 0.010)
    out[rows] *= (1 - 0.48 * np.clip(fold * (0.75 + 1.6 * noise(where[rows], 80, 112)), 0, 1))[:, None]
    for a, b_ in nails:
        d = where[rows] - a
        t = (b_ - a) / np.linalg.norm(b_ - a)
        along = d @ t
        aside = np.linalg.norm(d - along[:, None] * t, axis=1)
        r = ((np.abs(along) / 0.0115) ** 3 + (aside / 0.0092) ** 3) ** (1 / 3)
        c = out[rows]
        mix(c, [0.10, 0.045, 0.038], step(1.38, 1.12, r) * 0.85)
        mix(c, [0.47, 0.40, 0.29], step(1.06, 0.92, r) * 0.95)
        # Dirt under the free edge.
        mix(c, [0.17, 0.06, 0.045], step(0.55, 0.95, along / 0.0115) * step(1.06, 0.95, r) * 0.75)
        out[rows] = c
    rows = np.flatnonzero(kind == "strap")
    v = local[rows][:, 1]
    edge = np.exp(-(((np.abs(v - 0.5) - 0.44) / 0.07) ** 2))
    out[rows] *= (1 - 0.45 * edge)[:, None]
    p = where[rows]
    # Stitching along both edges, scuffs across.
    mix(out_ := out[rows], [0.20, 0.12, 0.10], np.exp(-(((np.abs(v - 0.5) - 0.30) / 0.03) ** 2)) * (np.sin(local[rows][:, 0] * 60) > 0) * 0.55)
    mix(out_, [0.27, 0.17, 0.14], ragged(p, 34, 94, 0.18, 7) * 0.55)
    out[rows] = out_
    # The upper is dark where it runs into the sole.
    rows = np.flatnonzero(kind == "shoe")
    p = where[rows]
    out[rows] *= (1 - 0.45 * np.exp(-(((p[:, 1] - 0.057) / 0.006) ** 2)) + 0.22 * noise(p, 90, 95))[:, None]
    rows = np.flatnonzero(kind == "sole")
    p = where[rows]
    # Notches in its lower edge.
    notch = (np.sin(np.arctan2(p[:, 2] - np.where(p[:, 2] > 0, J["footR"][2], J["footL"][2]), p[:, 0] - 0.05) * 26) > 0.55) * step(0.022, 0.017, p[:, 1])
    out[rows] *= (1 - 0.5 * notch)[:, None]


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "hand", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.05])


# What the bench's midday light shows for each paint value, measured on painted figures.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.01, 0.06, 0.17, 0.29, 0.43, 0.55, 0.68, 0.79, 0.92, 1.0]


def grade(c, kind, glowing):
    """Paint that comes out as the picture once the game's flat light is on it."""
    grey = (c @ LUMA)[:, None]
    c = np.clip((grey + (c - grey) * 0.98) * 1.12, 0.105, 1)
    c = np.interp(c, SHOWN, PAINT)
    c *= np.where(np.isin(kind, ("cap", "button")), 0.80, np.where(kind == "bill", 0.88, 1.0))[:, None]
    c[glowing] = np.clip(c[glowing] * [1.15, 0.8, 0.8], 0, 1)
    return c


FAMILY = {"finger": "hand", "sole": "shoe", "strap": "shoe", "button": "cap", "pocket": "hoodie", "string": "hoodie", "cord": "hoodie", "tail": "leg", "tooth": "face", "tongue": "face", "ear": "face", "neck": "neck", "seat": "leg"}


def paint_far(b, uv, near):
    used, face, bary = texels(b, uv, SIZE[b.lod])
    at = lambda v: (v[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal = at(b.v), unit(at(normals(b.v, b.f)))
    kind = b.part[b.f[face][:, 0]]
    _, p, n, k, colour = near
    family = lambda a: np.array([FAMILY.get(x, x) for x in a])
    fk, fn = family(kind), family(k)
    out = np.zeros((len(where), 3))
    q = to_head(p)
    # Cloth that is always dark under the near hood lies open far away.
    p = p.copy()
    p[(k == "hoodie") & (p[:, 1] > 0.80)] = 9
    # The rag stands only for the outside of his hip there.
    fn[(k == "tail") & ((np.abs(p[:, 2]) < 0.18) | (p[:, 1] < 0.39) | (n[:, 2] * p[:, 2] < 0))] = "rag"
    fn[(k == "leg") & (p[:, 1] < 0.21) & (n[:, 1] < -0.3)] = "hem"
    near_eye = (k == "face") & (q[:, 0] > 0) & (eye_r(q[:, 2], q[:, 1]) < 2.0)
    for part in np.unique(fk):
        mine, his = fk == part, np.flatnonzero((fn == part) & ~near_eye)
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.10]).query(np.c_[where[mine], normal[mine] * 0.10], k=5 if b.lod == 1 else 12)
        out[mine] = colour[his][i].mean(1) * (1.6 if part == "hair" else 1)
    h = to_head(where)
    rows = (kind == "face") & (h[:, 0] > 0.05)
    e, m = eye_r(h[:, 2], h[:, 1]), mouth_r(h[:, 2], h[:, 1])
    c = out[rows]
    mix(c, [0.10, 0.02, 0.03], step(1.0, 0.8, m[rows]))
    mix(c, [0.86, 0.76, 0.58], step(1.0, 0.9, m[rows]) * step(0.55, 0.65, m[rows]) * (np.abs(h[rows, 1] - MOUTH_V) > 0.022) * 0.85)
    # Only dark sockets: the living face draws the eyes, in its own frame (infectedLandmarks.json, faceBands.json).
    q = at(lifted(b))[rows] - FAR_HEAD
    x, y, z, span = LIVING[f"inf.skater:lod{b.lod}"][:4]
    c_, s_ = np.cos(TILT), np.sin(TILT)
    u, v = (np.abs(q[:, 2] - z) - span) / span, (q[:, 1] * c_ - q[:, 0] * s_ - y) / span
    # Brow skin instead of the roots under the cap.
    mix(c, np.array([0.46, 0.43, 0.30]) * (1 + 0.4 * noise(q, 40, 131))[:, None], step(0.236, 0.256, h[rows, 1]) * step(0.10, 0.13, h[rows, 0]))
    mix(c, [0.17, 0.05, 0.05], step(1.25, 0.8, np.hypot(u / 0.62, v / 0.42)))
    out[rows] = c
    return used, where, normal, kind, out


def lifted(b):
    """The living face nods 0.12 rad about this point of the mouth while he stands; the picture has that nod in it."""
    pivot = np.array(J["head"]) + [0.1285, 0.1829, 0]
    c, s = np.cos(0.12), np.sin(0.12)
    up = pivot + (b.v - pivot) @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])
    share = np.array([sum(k for n, k in w if n == "head") for w in b.w])
    return b.v + (up - b.v) * share[:, None]


def smaller(image, factor, path, quality):
    """The tiers the game loads, averaged in linear light."""
    w = image.shape[0] // factor
    a = (image.astype(np.float32) / 255) ** 2.2
    a = a.reshape(w, factor, w, factor, 3).mean((1, 3)) ** (1 / 2.2)
    Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)).save(path, quality=quality, method=6)
    return path.stat().st_size // 1024


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = paint_near(b, uv) if lod == 0 else paint_far(b, uv, near)
        near = near or done
        image = spread(done[4], done[0], SIZE[lod])
        path = WEB / f"skin.inf.skater.lod{lod}.webp"
        Image.fromarray(image).save(path, quality=84, method=5)
        sizes = [smaller(image, 2, path.with_suffix(".mid.webp"), 74 if lod == 0 else 86), smaller(image, 4, path.with_suffix(".low.webp"), 80)]
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        up = uv * [1, -1] + [0, 1]
        np.savez(CACHE / f"skater.lod{lod}.npz", v=lifted(b), f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role, unseen=np.array(b.unseen, int))
        print(lod, len(b.f), "triangles", f"{done[0].mean():.2f} of the map used", path.stat().st_size // 1024, "KB, mid and low", sizes)


if __name__ == "__main__":
    main()
