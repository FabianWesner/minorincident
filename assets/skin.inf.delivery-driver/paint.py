"""Unwrap and paint the delivery driver of sculpt.py, then hand the three tiers to build.py.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.inf.delivery-driver/paint.py

The target picture (paint/target.webp) is laid onto the body as the figure bench posed it for the
picture (paint/pose.npz: camera, bones, and how that body hung on them). His other half takes the
mirrored paint; what the picture never shows is drawn from the same cloth. Far tiers take over the
near tier's finished surface.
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
from sculpt import EYE_RV, EYE_RW, EYE_V, EYE_W, J, MOUTH_H, MOUTH_V, MOUTH_W, eye_r, from_head, mouth_r, step, to_head

ROOT = HERE.parents[1]
CACHE = ROOT / ".cache/assets/figures"
WEB = ROOT / "public/assets/models/skinned"
SIZE = [2048, 512, 256]
QUALITY = {"": 84, "mid": 80, "low": 82}
W, H = 1084, 1451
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



_guide = {}


def picture(points):
    """Rest spots on the picture: posed place, and pixel with nearness in metres."""
    if not _guide:
        d = np.load(HERE / "paint/pose.npz")
        share = np.zeros((len(d["rest"]), len(d["names"])))
        rows = np.arange(len(share))
        for k in range(3):
            np.add.at(share, (rows, d["part"][:, k].astype(int)), d["share"][:, k].astype(float))
        _guide.update(tree=cKDTree(d["rest"]), share=share, bones=d["bones"], view=d["view"], proj=d["proj"], eye=d["eye"])
    g, p = _guide, np.atleast_2d(np.asarray(points, float))
    away, k = g["tree"].query(p, k=8)
    w = 1 / (away + 0.006) ** 2
    share = (g["share"][k] * (w / w.sum(1, keepdims=True))[:, :, None]).sum(1)
    posed = np.einsum("ij,jkl,il->ik", share, g["bones"], np.c_[p, np.ones(len(p))])
    near = np.c_[posed, np.ones(len(p))] @ g["view"].T
    c = near @ g["proj"].T
    c = c[:, :2] / c[:, 3:]
    zoom = 1.375 * W / 784
    return posed, np.column_stack([((c[:, 0] + 1) / 2 * 784 - 120) * zoom, ((1 - c[:, 1]) / 2 * 1049 - 143) * zoom, near[:, 2]])


def skin(w, v):
    return from_head(body.face_at(body.turn_of(np.array(float(w)), np.array(float(v))), np.array(float(v))))


def on_cap(deg, k):
    return from_head(body.cap_at(np.radians(np.array(float(deg))), np.array(float(k))))


def on_brim(deg, k):
    return from_head(body.brim_at(np.radians(np.array(float(deg))), k))


# Spots on the body and where the picture shows them.
FACE = [
    ((EYE_W, EYE_V), (496, 398)), ((EYE_W + EYE_RW, EYE_V + 0.008), (470, 392)), ((EYE_W - EYE_RW, EYE_V - 0.008), (524, 403)), ((EYE_W, EYE_V + EYE_RV), (497, 389)), ((EYE_W, EYE_V - EYE_RV), (496, 408)),
    ((-EYE_W, EYE_V), (600, 370)), ((-EYE_W + EYE_RW, EYE_V - 0.008), (583, 383)), ((-EYE_W - EYE_RW, EYE_V + 0.008), (617, 358)), ((-EYE_W, EYE_V + EYE_RV), (601, 359)), ((-EYE_W, EYE_V - EYE_RV), (600, 382)),
    ((0, 0.168), (569, 410)), ((0, 0.156), (564, 424)), ((0.022, 0.168), (545, 418)), ((-0.022, 0.168), (583, 408)), ((0, 0.218), (557, 382)),
    ((0, MOUTH_V + MOUTH_H), (557, 447)), ((MOUTH_W, MOUTH_V), (508, 484)), ((-MOUTH_W, MOUTH_V), (601, 459)), ((0, MOUTH_V - MOUTH_H), (556, 510)), ((0.056, MOUTH_V + 0.032), (524, 461)), ((-0.056, MOUTH_V + 0.032), (590, 440)), ((0.056, MOUTH_V - 0.034), (520, 505)), ((-0.056, MOUTH_V - 0.034), (598, 490)),
    ((0, 0.004), (548, 536)), ((0.05, 0.012), (508, 520)), ((-0.04, 0.012), (585, 527)), ((0.10, 0.045), (458, 480)), ((0.12, 0.10), (428, 448)), ((0.13, 0.17), (418, 415)), ((0.10, 0.15), (455, 430)), ((-0.10, 0.10), (620, 455)), ((-0.115, 0.17), (625, 400)),
]
CAP = [
    (on_cap(4, 0.50), (540, 186)), (on_cap(22, 0.20), (484, 277)), (on_cap(-20, 0.20), (590, 240)), (on_cap(0, 0.06), (537, 283)), (on_cap(45, 0.05), (440, 312)), (on_cap(66, 0.04), (388, 316)), (on_cap(-45, 0.05), (612, 262)), (on_cap(-62, 0.05), (640, 264)),
    (on_cap(100, 0.03), (318, 285)), (on_cap(100, 0.4), (312, 210)), (on_cap(90, 0.75), (355, 145)), (on_cap(0, 0.96), (452, 110)), (on_cap(-60, 0.5), (622, 180)), (on_cap(-50, 0.75), (565, 120)), (on_cap(60, 0.4), (385, 220)),
]
BRIM = [(on_brim(0, 1), (610, 354)), (on_brim(25, 1), (545, 380)), (on_brim(45, 1), (480, 385)), (on_brim(62, 1), (425, 352)), (on_brim(68, 0.5), (398, 322)), (on_brim(-25, 1), (672, 338)), (on_brim(-45, 1), (697, 328)), (on_brim(-62, 1), (680, 297)), (on_brim(0, 0), (540, 288)), (on_brim(45, 0), (440, 316)), (on_brim(-45, 0), (612, 266))]
# Limb edges in the picture: W NW N NE E SE S SW.
WAYS = [(-1, 0), (-1, -1), (0, -1), (1, -1), (1, 0), (1, 1), (0, 1), (-1, 1)]
PIECES = {
    "sleeveR": (("sleeve",), 1), "handR": (("hand", "finger"), 1), "legR": (("leg",), 1), "cargoR": (("cargo",), 1), "shoeR": (("shoe", "sole", "lace"), 1), "pocketR": (("pocket",), 1),
    "sleeveL": (("sleeve",), -1), "handL": (("hand", "finger"), -1), "legL": (("leg",), -1), "cargoL": (("cargo",), -1), "shoeL": (("shoe", "sole", "lace"), -1), "pocketL": (("pocket",), -1),
}
EDGES = {
    "sleeveR": [(212, 622), (250, 510), (318, 462), (362, 500), (375, 640), (362, 718), (345, 712), (222, 665)],
    "sleeveL": [(655, 560), (650, 440), (690, 440), (730, 478), (752, 590), (738, 625), (692, 672), (672, 660)],
    "handR": [(256, 900), (262, 800), (300, 640), (372, 780), (418, 875), (400, 892), (305, 947), (268, 930)],
    "handL": [(700, 660), (745, 600), (765, 598), (905, 655), (984, 770), (972, 787), (965, 788), (735, 706)],
    "shoeR": [(241, 1300), (255, 1200), (300, 1180), (410, 1200), (426, 1290), (424, 1322), (330, 1337), (245, 1322)],
    "shoeL": [(464, 1270), (490, 1150), (520, 1140), (720, 1190), (794, 1290), (790, 1310), (690, 1330), (468, 1290)],
}


def axis_of(name):
    s = 1 if name.endswith("R") else -1
    ends = {"sleeve": ((-0.015, 1.14, 0.24), (0.0, 0.92, 0.30)), "hand": ((0.0, 0.86, 0.32), (0.30, 0.76, 0.43)), "leg": ((0.0, 0.56, 0.11), (0.0, 0.20, 0.275)), "shoe": ((0.03, 0.0, 0.28), (0.03, 0.25, 0.28))}[name[:-1]]
    a, c = (np.array(e) * [1, 1, s] for e in ends)
    return a, unit(c - a)


def wrap(p, name):
    a, d = axis_of(name)
    u = np.array([0, 1.0, 0]) if name[:-1] == "hand" else np.array([1.0, 0, 0])
    u = unit(u - d * (d @ u))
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
GAIN = {"face": 2.1, "tooth": 1.5, "ear": 1.2, "cap": 1.25, "button": 0.8, "brim": 1.1, "shirt": 1.15, "leaf": 1.3, "collar": 0.8, "buckle": 1.3, "scanner": 1.3, "hand": 1.2, "finger": 1.2, "hair": 0.65, "sole": 0.9, "neck": 0.4, "tongue": 0.8, "lace": 0.8, "plug": 0.8, "stub": 0.5, "pack": 0.85, "strap": 0.8, "belt": 0.9}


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
        flat[rows] = np.column_stack([move["face"] + np.where(np.abs(q[:, 0]) < 1.5, q[:, 0], np.sign(q[:, 0]) * (1.5 + (np.abs(q[:, 0]) - 1.5) * 0.35)) * 0.150 * 2, q[:, 1] * 2, 0 * q[:, 0]])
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
    c *= (1 - 0.35 * np.exp(-((away / 0.0038) ** 2)))[:, None]
    mix(c, tint, step(0.0021, 0.0011, np.abs(away)) * ((along % 0.010) < 0.0066) * 0.75)


def apart(p, kind):
    """Arms held off the trunk for the shading."""
    limb = np.isin(kind, ("sleeve", "hand", "finger"))
    return p + np.column_stack([0 * limb, 0 * limb, np.sign(p[:, 2]) * limb * 0.05])


# What the bench's midday light shows for each paint value, measured on this figure.
SHOWN = [0.10, 0.13, 0.18, 0.24, 0.34, 0.42, 0.52, 0.62, 0.78, 1.0]
PAINT = [0.01, 0.06, 0.17, 0.29, 0.43, 0.55, 0.68, 0.79, 0.92, 1.0]




def grade(c, kind, glowing):
    """Paint that comes out as the picture once the game's flat light is on it."""
    grey = (c @ LUMA)[:, None]
    vivid = np.isin(kind, ("cap", "button", "brim", "shirt", "sleeve"))
    c = np.clip(grey + (c - grey) * np.where(vivid, 1.0, 0.95)[:, None], 0.095, 1)
    c = np.interp(c, SHOWN, PAINT)
    skin_ = np.isin(kind, ("face", "ear")) & ~glowing
    c[skin_] = np.clip(c[skin_] * [1.10, 1.15, 1.12], 0, 1)
    c[np.isin(kind, ("leg", "hair"))] *= [1.10, 1.08, 1.02]
    c = np.clip(c, 0, 1)
    c[glowing] = np.clip(c[glowing] * [1.15, 0.8, 0.8], 0, 1)
    return c


# ---------------------------------------------------------------- the near tier
# Where the picture shows only this cloth.
CLEAR = {
    "shirt": [[(384, 648), (420, 578), (470, 560), (530, 548), (548, 578), (600, 545), (640, 532), (664, 560), (672, 640), (652, 740), (654, 830), (570, 866), (424, 862), (408, 800), (384, 770), (376, 700)]],
    "leaf": [[(378, 436), (412, 556), (466, 544), (520, 532), (452, 488), (408, 446)], [(612, 500), (636, 514), (636, 492), (620, 456)]],
    "pack": [[(112, 348), (276, 290), (322, 420), (284, 462), (244, 520), (206, 612), (232, 690), (274, 800), (256, 816), (228, 812), (164, 730), (140, 580), (110, 505)], [(640, 350), (674, 346), (674, 410), (650, 396)]],
    "belt": [[(420, 876), (560, 884), (650, 830), (654, 856), (606, 904), (420, 906)]],
}
SHOES = [[(235, 1184), (262, 1196), (345, 1186), (425, 1200), (440, 1345), (235, 1345)], [(455, 1160), (492, 1140), (540, 1168), (640, 1166), (725, 1168), (805, 1240), (800, 1340), (455, 1320)]]
HAND = [(254, 880), (262, 790), (290, 740), (345, 742), (384, 800), (424, 872), (408, 900), (366, 900), (352, 915), (306, 952), (262, 930)]
HEAD = [(262, 285), (330, 160), (450, 98), (610, 130), (650, 260), (704, 330), (632, 360), (628, 420), (616, 500), (560, 545), (500, 530), (440, 480), (350, 420), (270, 350)]


def region(shapes, shrink=0):
    m = np.zeros((H, W), np.uint8)
    for s in shapes:
        cv2.fillPoly(m, [np.array(s)], 1)
    if shrink:
        m = cv2.erode(m, np.ones((shrink * 2 + 1,) * 2, np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.5)


def look(mask, q):
    return map_coordinates(mask, [q[:, 1] - 0.5, q[:, 0] - 0.5], order=1)


def paint_near(b, uv):
    target = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(np.float32) / 255
    posed, screen = picture(b.v)
    eye = _guide["eye"]
    used, face, bary = texels(b, uv, SIZE[0])
    at = lambda values: (values[b.f[face]] * bary[:, :, None]).sum(1)
    where, normal, local = at(b.v), unit(at(normals(b.v, b.f))), at(b.local)
    kind = b.part[b.f[face][:, 0]]
    pn = normals(posed, b.f)
    tree = cKDTree(b.v)
    seen_face, depth, _ = raster(screen[b.f], W, H)
    near = maximum_filter(depth, 3)
    r, g, bl = target.transpose(2, 0, 1)
    # The grey blue behind him, and the gold the low sun lays on his edges.
    wall = cv2.morphologyEx(((g > r * 1.12) & (bl > g * 1.03) & (bl < g * 1.45)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
    wall = cv2.GaussianBlur(cv2.dilate(wall, np.ones((9, 9), np.uint8)).astype(np.float32), (0, 0), 1.2)
    gilt = ((r - bl > 0.24) & (g > 0.40 * r) & (g < 0.82 * r) & (r > 0.45)).astype(np.uint8)
    gilt = cv2.GaussianBlur(cv2.dilate(cv2.morphologyEx(gilt, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), np.ones((7, 7), np.uint8)).astype(np.float32), (0, 0), 1.2)
    hands, heads, shoes = region([HAND]), region([HEAD]), cv2.dilate(region(SHOES), np.ones((17, 17)))

    spot, posed_at, posed_n = at(screen), at(posed), unit(at(pn))

    def shown(rows, twin=False):
        """How well the picture shows each texel (or its mirror image), and where."""
        if not twin:
            s, facing = spot[rows], (posed_n[rows] * unit(eye - posed_at[rows])).sum(1)
        else:
            p, n = where[rows] * [1, 1, -1], normal[rows] * [1, 1, -1]
            pp, s = picture(p)
            tip, _ = picture(p + n * 0.01)
            facing = (unit(tip - pp) * unit(eye - pp)).sum(1)
        free = look(near, s) - s[:, 2] < 0.022
        return s, step(0.16, 0.42, facing) * free * (look(wall, s) < 0.15)

    out = np.tile([0.3, 0.2, 0.2], (len(where), 1)).astype(float)
    owner, right = b.part[b.f[:, 0]], b.v[b.f].mean(1)[:, 2] > 0

    def fit(name):
        """Marks that stretch a limb's seen outline onto the picture's."""
        kinds, side = PIECES[name]
        if name not in EDGES:
            return None
        mine = np.isin(owner, kinds) & (right == (side > 0))
        ys, xs = np.nonzero(np.isin(seen_face, np.flatnonzero(mine)))
        return [((xs[k], ys[k]), goal) for (dx, dy), goal in zip(WAYS, EDGES[name]) for k in [np.argmax(xs * dx + ys * dy)]]

    marks = {name: fit(name) for name in PIECES}

    def limb(rows, name, twin):
        other = name[:-1] + ("L" if name.endswith("R") else "R")
        s, a = shown(rows, twin)
        m = marks[other if twin else name]
        colour, q = stretch(target, s, m) if m else (sample(target, s[:, 0] - 0.5, s[:, 1] - 0.5), s)
        a = a * (look(wall, q) < 0.15)
        if name[:-1] != "hand":
            a = a * (look(hands, q) < 0.1) * (look(heads, q) < 0.1)
        if name[:-1] in ("leg", "cargo"):
            a = a * (look(shoes, q) < 0.05)
        if name[:-1] == "hand":
            # Low sun on the forearm is light, not skin.
            lum = np.maximum(colour @ LUMA, 1e-3)
            lit = step(0.36, 0.55, lum)
            green = np.minimum(lum, 0.34 + (lum - 0.34) * 0.35)[:, None] * [0.98, 1.06, 0.76]
            colour = colour + (green - colour) * (lit * step(0.62, 0.72, colour[:, 1] / np.maximum(colour[:, 0], 1e-3)))[:, None]
        if name[:-1] in ("sleeve", "leg", "hand", "shoe"):
            a = a * (look(gilt, q) < 0.2)
        if name[:-1] == "shoe":
            # Sunlit skin and cloth behind the heel is no shoe leather.
            a = a * ~((colour[:, 0] - colour[:, 2] > 0.17) & (colour[:, 1] > 0.6 * colour[:, 0]))
        if name[:-1] == "sleeve":
            lum = np.maximum(colour @ LUMA, 1e-3)
            colour = colour * (np.minimum(lum, 0.30 + (lum - 0.30) * 0.4) / lum)[:, None]
        return colour, a

    for name, (kinds, side) in PIECES.items():
        rows = np.flatnonzero(np.isin(kind, kinds) & ((where[:, 2] > 0) == (side > 0)))
        c1, a1 = limb(rows, name, False)
        c2, a2 = limb(rows, name, True)
        # The torn hole and the badge stay on their own side.
        a2 = a2 * (step(1.09, 1.03, where[rows][:, 1]) if name == "sleeveL" else 1.0)
        a = a1 + (1 - a1) * a2
        c = (c1 * a1[:, None] + c2 * ((1 - a1) * a2)[:, None]) / np.maximum(a, 1e-3)[:, None]
        if name[:-1] in ("cargo", "pocket"):
            plain = np.array([0.225, 0.225, 0.145] if name[:-1] == "cargo" else [0.40, 0.225, 0.095])
            if name[:-1] == "pocket":
                # A rolled green flap over an amber pocket.
                flap = step(0.60, 0.66, local[rows][:, 1])[:, None]
                plain = plain + (np.array([0.27, 0.27, 0.17]) - plain) * flap
                a = a * step(0.52, 0.40, c @ LUMA)
            else:
                a = a * step(0.36, 0.27, c @ LUMA)
            plain = plain * (0.95 + 0.7 * noise(where[rows], 30, 13) + 0.4 * noise(where[rows], 90, 14))[:, None]
            lum = np.maximum(c @ LUMA, 1e-3)
            c = c * (np.minimum(lum, 0.30 if name[:-1] == "cargo" else 1) / lum)[:, None]
            out[rows] = plain + (c - plain) * a[:, None]
            continue
        base = fold_on(where[rows], c, a, name) * (0.95 + 0.20 * noise(where[rows], 7, 11))[:, None]
        calm = c[a > 0.6].mean(0)
        base = calm + (base - calm) * (0.85 if name[:-1] in ("hand", "shoe") else 0.7)
        out[rows] = base + (c - base) * a[:, None]
        if name[:-1] == "shoe":
            # The picture never shows his heels: dark uppers, scuffed and splashed.
            p = where[rows]
            heel = np.array([0.205, 0.165, 0.160]) * (0.95 + 0.5 * noise(p, 26, 43) + 0.35 * noise(p, 90, 44))[:, None]
            mix(heel, [0.42, 0.37, 0.33], np.exp(-(((p[:, 1] - 0.205) / 0.012) ** 2)) * 0.6)
            mix(heel, [0.40, 0.06, 0.06], ragged(p, 12, 45, 0.22) * 0.8)
            back = step(-0.045, -0.085, p[:, 0]) * (kind[rows] != "sole")
            out[rows] += (heel - out[rows]) * back[:, None]
        if name[:-1] == "leg":
            c, p = np.minimum(out[rows] * 1.22 + 0.012, 1), where[rows]
            wet = step(0.10, 0.22, c[:, 0] - np.maximum(c[:, 1], c[:, 2])) * (1 - 0.85 * a1)
            cloth_ = np.array([0.215, 0.170, 0.165]) * (0.95 + 0.6 * noise(p, 30, 46) + 0.4 * noise(p, 110, 47))[:, None]
            c += (cloth_ - c) * (wet * step(0.05, -0.1, noise(p, 9, 48)))[:, None]
            lum = np.maximum(c @ LUMA, 1e-3)
            glare = step(0.30, 0.34, p[:, 1]) * step(0.12, 0.17, np.abs(p[:, 2]))
            c *= (1 - glare * (1 - np.minimum(lum, 0.27) / lum))[:, None]
            for y in (0.292, 0.246, 0.200):
                c *= (1 - 0.38 * np.exp(-(((p[:, 1] - y - 0.012 * noise(p, 14, 49)) / 0.009) ** 2)))[:, None]
            out[rows] = c
        if name[:-1] == "hand":
            # Scratched forearms: old blood round the wrist and elbow.
            p, sore = where[rows], out[rows] * [0.90, 0.92, 0.92]
            ring_ = np.exp(-(((p[:, 0] - 0.178) / 0.030) ** 2)) * 0.27 + np.exp(-(((p[:, 0] - 0.03) / 0.05) ** 2)) * 0.12
            mix(sore, [0.44, 0.075, 0.065], ragged(p * [1.6, 1, 1], 13, 41, 0.33 - ring_, 9) * 0.8)
            lum = np.maximum(sore @ LUMA, 1e-3)
            out[rows] = sore * (np.minimum(lum, 0.27 + (lum - 0.27) * 0.35) / lum)[:, None]

    def cloth(rows, marks, shape, s=None, a=None, smoothing=3.0):
        if s is None:
            s, a = shown(rows)
        colour, q = lay(target, s, marks, smoothing) if marks else (sample(target, s[:, 0] - 0.5, s[:, 1] - 0.5), s)
        if shape:
            a = a * look(region(CLEAR[shape], 3), q)
        return colour, a * (look(wall, q) < 0.15), q

    lift = lambda ms: [(picture(p)[1][0, :2], q) for p, q in ms]

    # Cap and brim.
    rows = np.flatnonzero(np.isin(kind, ("cap", "button")))
    h = to_head(where[rows])
    turn = np.arctan2(h[:, 2], h[:, 0] - body.CAP_U)
    c1, a1, _ = cloth(rows, lift(CAP), None)
    # Low sun that bleached the crown is not its cloth.
    lum = np.maximum(c1 @ LUMA, 1e-3)
    pale = step(0.25, 0.40, lum) * (np.ptp(c1, axis=1) < 0.30) * step(0.13, 0.17, h[:, 1] - body.CAP_V + 0.05 * np.maximum(0, turn))
    c1 = c1 + (np.array([0.20, 0.20, 0.42]) * (0.75 + 0.6 * lum[:, None]) - c1) * (pale * 0.85)[:, None]
    lum = np.maximum(c1 @ LUMA, 1e-3)
    blue = step(1.05, 1.25, c1[:, 2] / np.maximum(c1[:, 0], 1e-3))
    c1 = c1 * (1 - blue * (1 - np.minimum(lum, 0.23 + (lum - 0.23) * 0.2) / lum))[:, None]
    navy = lambda u, v: tile(target, (400, 205, 474, 270), u, v)
    plain = navy(turn * 130 + 20 * noise(h, 6, 51), h[:, 1] * 600 + 20 * noise(h, 6, 52)) * (0.98 + 0.35 * noise(h, 8, 53))[:, None]
    # Six panels with a double seam each, a taped band.
    for deg in (30, 90, 150, 210, 270, 330):
        away = np.abs((turn - np.radians(deg) + np.pi) % (2 * np.pi) - np.pi) * np.hypot(h[:, 2], h[:, 0] - body.CAP_U)
        plain *= (1 - 0.45 * np.exp(-((away / 0.0035) ** 2)))[:, None]
        stitched(plain, away - 0.010, h[:, 1], (0.55, 0.45, 0.36))
    stitched(plain, h[:, 1] - body.CAP_V - 0.020, turn * 0.2, (0.55, 0.45, 0.36))
    mix(plain, [0.27, 0.27, 0.17], ragged(h, 6, 55, 0.24, 9) * 0.75)
    mix(plain, [0.42, 0.09, 0.09], ragged(h, 8, 57, 0.36, 9) * 0.7)
    s2, a2 = shown(rows, True)
    c2, a2, _ = cloth(rows, lift(CAP), None, s2, a2 * step(0.9, 1.3, np.abs(turn)))
    plain += (c2 - plain) * (a2 * step(0.0, 0.02, h[:, 1] - body.CAP_V))[:, None]
    under = normal[rows] @ np.array([-body.S, body.C, 0]) < -0.5
    a1 = a1 * step(1.45, 1.20, turn) * step(-1.30, -0.95, turn)
    out[rows] = plain + (c1 - plain) * a1[:, None]
    out[rows[under]] *= 0.35
    rows = np.flatnonzero(kind == "brim")
    p, (u, v) = where[rows], local[rows].T
    c1, a1, _ = cloth(rows, lift(BRIM), None, smoothing=1.0)
    c2, a2, _ = cloth(rows, lift(BRIM), None, *shown(rows, True), smoothing=1.0)
    plain = np.array([0.30, 0.31, 0.20]) * (0.95 + 0.7 * noise(p, 26, 61) + 0.5 * noise(p, 80, 62))[:, None]
    plain += (c2 - plain) * a2[:, None]
    c = plain + (c1 - plain) * a1[:, None]
    low = v > 1.02
    c[low] = (np.array([0.155, 0.15, 0.10]) * (0.95 + 0.7 * noise(p, 26, 61))[:, None])[low]
    out[rows] = c

    # Shirt: the front from the picture, sides and back from its own navy cloth.
    rows = np.flatnonzero(kind == "shirt")
    p = where[rows]
    turn = np.arctan2(p[:, 2], p[:, 0])
    plain = tile(target, (470, 640, 540, 690), turn * 150 + 30 * noise(p, 5, 63), p[:, 1] * 600 + 30 * noise(p, 5, 64)) * (0.98 + 0.4 * noise(p, 7, 65))[:, None]
    mix(plain, [0.25, 0.26, 0.17], ragged(p, 6, 67, 0.16, 9) * 0.8)
    mix(plain, [0.42, 0.07, 0.09], ragged(p, 7, 69, 0.24, 9) * 0.75)
    # The zip runs across the chest, clear of the collar.
    s1, a1 = shown(rows)
    s1 = s1 - np.column_stack([0 * s1[:, 0], 22 * step(800, 660, s1[:, 1]), 0 * s1[:, 0]])
    c1, a1, _ = cloth(rows, None, "shirt", s1, a1)
    out[rows] = plain + (c1 - plain) * a1[:, None]
    throat = step(1.10, 1.16, p[:, 1]) * step(0.075, 0.05, np.abs(p[:, 2] - 0.030)) * (p[:, 0] > 0)
    c = out[rows]
    mix(c, [0.24, 0.27, 0.17], throat)
    out[rows] = c

    # Collar and leaves in the washed out green, straps in black webbing.
    rows = np.flatnonzero(np.isin(kind, ("leaf", "collar")))
    p, (s, v) = where[rows], local[rows].T
    plain = tile(target, (395, 470, 425, 530), p[:, 2] * 300 + 20 * noise(p, 7, 71), p[:, 1] * 450) * (1.0 + 0.35 * noise(p, 10, 73))[:, None]
    leafy = kind[rows] == "leaf"
    c1, a1, _ = cloth(rows, None, "leaf")
    c = plain + (c1 - plain) * (a1 * leafy * (p[:, 2] > 0) * 0.0)[:, None]
    away = np.where(leafy, np.minimum((1 - v) * 0.09, np.minimum(s, 9) * 0.2), 1.0)
    c *= (1 - 0.35 * np.exp(-(((away - 0.010) / 0.0035) ** 2)))[:, None]
    mix(c, [0.44, 0.42, 0.30], step(0.004, 0.001, away) * leafy * 0.6)
    mix(c, [0.40, 0.08, 0.08], ragged(p, 11, 75, 0.30) * 0.7)
    out[rows] = c
    rows = np.flatnonzero(kind == "strap")
    p = where[rows]
    c = np.array([0.155, 0.145, 0.145]) * (0.95 + 0.7 * noise(p, 40, 77) + 0.5 * noise(p, 110, 78))[:, None]
    away = np.abs(np.abs(p[:, 2] - body.shift(p[:, 1])) - np.interp(p[:, 0], [-0.17, 0.13], [0.162, 0.186]))
    stitched(c, away - 0.026, p[:, 0] + p[:, 1], (0.36, 0.33, 0.30))
    mix(c, [0.40, 0.07, 0.07], ragged(p, 10, 79, 0.26) * 0.7)
    out[rows] = c

    # The delivery box: its right side and lid from the picture, mirrored to his left; the back from its cut.
    rows = np.flatnonzero(kind == "pack")
    p, n = where[rows], normal[rows]
    dark = np.array([0.150, 0.135, 0.135]) * (0.95 + 0.6 * noise(p, 22, 81) + 0.45 * noise(p, 90, 82))[:, None]
    amber = np.array([0.46, 0.245, 0.09]) * (0.92 + 0.6 * noise(p, 12, 83) + 0.4 * noise(p, 60, 84))[:, None]
    line = p[:, 1] + 0.030 * noise(p, 14, 85)
    plain = np.where((line < 0.86)[:, None], amber, dark)
    mix(plain, [0.225, 0.225, 0.14], (line < 0.70) * 0.9)
    behind = n[:, 0] < -0.5
    for y in (0.70, 0.86):
        plain *= (1 - 0.6 * np.exp(-(((line - y) / 0.005) ** 2)))[:, None]
        stitched(plain, line - y - 0.014, p[:, 2] + p[:, 0], (0.42, 0.34, 0.25))
    mix(plain, [0.60, 0.42, 0.22], ragged(p, 7, 87, 0.22, 10) * 0.85 * (line > 0.86))
    mix(plain, [0.44, 0.06, 0.06], ragged(p, 6, 89, 0.25, 9) * 0.8)
    # The courier's warning triangle, sewn on large.
    bx, by = 612 - p[:, 2] / 0.115 * 36, 712 - (p[:, 1] - 0.91) / 0.20 * 102
    inside = region([[(613, 611), (642, 699), (583, 712)]])
    patch = look(inside, np.c_[bx, by]) * behind * (by > 600) * (by < 720)
    plain += (sample(target, bx, by) - plain) * patch[:, None]
    # Piping round the edges.
    edge = np.maximum.reduce([np.abs(n[:, 0]), np.abs(n[:, 1]), np.abs(n[:, 2])])
    plain *= (1 - 0.30 * step(0.86, 0.72, edge))[:, None]
    c1, a1, _ = cloth(rows, None, "pack")
    c2, a2, _ = cloth(rows, None, "pack", *shown(rows, True))
    plain += (c2 - plain) * (a2 * (p[:, 2] < 0))[:, None]
    out[rows] = plain + (c1 - plain) * (a1 * (p[:, 2] > -0.02))[:, None]

    rows = np.flatnonzero(kind == "belt")
    p = where[rows]
    leather = np.tile([0.135, 0.108, 0.092], (len(rows), 1)) * (0.95 + 0.7 * noise(p, 30, 91) + 0.5 * noise(p, 90, 92))[:, None]
    for y in (0.581, 0.611):
        stitched(leather, p[:, 1] - y, np.arctan2(p[:, 2], p[:, 0]) * 0.2, (0.33, 0.27, 0.21))
    out[rows] = leather
    rows = np.flatnonzero(kind == "buckle")
    p = where[rows]
    c = np.array([0.50, 0.43, 0.35]) * (0.95 + 0.7 * noise(p, 45, 93))[:, None]
    mix(c, [0.30, 0.18, 0.12], ragged(p, 40, 95, 0.1) * 0.6)
    out[rows] = c
    rows = np.flatnonzero(kind == "scanner")
    p, (u, v) = where[rows], local[rows].T
    out[rows] = np.array([0.215, 0.205, 0.215]) * (0.95 + 0.6 * noise(p, 50, 97))[:, None] * (0.75 + 0.5 * step(0.2, 0.45, v) - 0.45 * step(0.80, 0.90, v))[:, None]

    rows = np.flatnonzero(kind == "plug")
    p, far = where[rows], local[rows][:, 0]
    flesh = np.tile([0.52, 0.055, 0.055], (len(rows), 1)) * (0.95 + 1.3 * noise(p, 45, 111) + 0.6 * noise(p, 120, 112))[:, None]
    mix(flesh, [0.12, 0.014, 0.018], np.exp(-(((far - 0.42) / 0.09) ** 2)) * 0.85)
    mix(flesh, [0.60, 0.22, 0.14], np.exp(-(((far - 0.80) / 0.08) ** 2)) * 0.45)
    mix(flesh, [0.20, 0.035, 0.030], step(0.90, 1.0, far) * 0.8)
    mix(flesh, [0.66, 0.55, 0.42], step(0.31, 0.26, far))
    mix(flesh, [0.34, 0.09, 0.07], step(0.13, 0.08, far))
    out[rows] = flesh
    rows = np.flatnonzero(kind == "stub")
    p = where[rows]
    c = np.array([0.27, 0.29, 0.19]) * (0.95 + 0.6 * noise(p, 24, 113))[:, None]
    mix(c, [0.42, 0.05, 0.05], ragged(p, 18, 114, 0.0) * 0.8 + step(1.236, 1.254, p[:, 1]))
    mix(c, np.array([0.24, 0.15, 0.11]) * (0.9 + 0.8 * noise(p, 30, 115))[:, None], step(0.074, 0.082, np.hypot(p[:, 0], p[:, 2] - 0.032)) * step(1.20, 1.19, p[:, 1]))
    out[rows] = c

    head_paint(out, target, where, normal, spot, local, kind, shown, lift)
    details(out, where, local, kind)
    light = 0.42 + 0.68 * sky(apart(b.v, b.part), b.f, apart(where, kind), normal) ** 0.8
    # Seen paint already carries the picture's shade.
    _, amount = shown(np.arange(len(where)))
    light = 1 - (1 - np.minimum(light, 1.06)) * (1 - 0.6 * amount)
    soft = np.isin(kind, ("face", "tooth", "ear"))
    light[soft] = 1 - (1 - light[soft]) * 0.45
    # A wound sees daylight once the limb is gone.
    light[kind == "plug"] = 1.0
    light[kind == "stub"] = np.maximum(light[kind == "stub"], 0.8)
    h = to_head(where)
    glowing = (kind == "face") & (h[:, 0] > body.FACE_U) & (eye_r(h[:, 2], h[:, 1]) < 0.97)
    out *= np.where(glowing, 1, light)[:, None] ** np.array([0.92, 1.02, 1.04])
    return used, where, normal, kind, grade(np.clip(out, 0, 1), kind, glowing)


def head_paint(out, target, where, normal, spot, local, kind, shown, lift):
    rows = np.flatnonzero(kind == "face")
    h = to_head(where[rows])
    marks = lift([(skin(*a), c) for a, c in FACE])
    s, a1 = shown(rows)
    own, q = lay(target, s, marks, 0.5)
    s2, a2 = shown(rows, True)
    # The mirror runs through his nose, not through the world's middle.
    twin = where[rows] * [1, 1, -1] + [0, 0, 2 * body.NECK[2]]
    s2 = picture(twin)[1]
    other, q2 = lay(target, s2, marks, 0.5)
    flesh = np.array([0.335, 0.365, 0.235]) * (0.95 + 0.45 * noise(h, 14, 21) + 0.35 * noise(h, 60, 22))[:, None]
    mix(flesh, [0.40, 0.10, 0.09], ragged(h, 17, 23, 0.30) * 0.55)
    # Straight ahead is well seen on both sides; past the far cheek the near one serves.
    good = np.maximum(step(-0.075, -0.045, h[:, 2]), 0)
    c = other + (own - other) * good[:, None]
    wide = np.abs(np.arctan2(h[:, 2], h[:, 0] - body.FACE_U))
    # What neither side of the picture shows well is plain skin.
    lost = 1 - np.maximum(a1 * good, a2 * (h[:, 2] < 0.02))
    lost *= step(0.10, 0.06, h[:, 1]) + step(0.8, 1.1, wide)
    c += (flesh - c) * np.clip(lost, 0, 1)[:, None]
    c += (flesh - c) * np.maximum(step(1.05, 1.35, wide), step(0.004, -0.006, h[:, 1]))[:, None]
    # Lighter, greener skin; the blood on it stays.
    lum = np.maximum(c @ LUMA, 1e-3)
    bare = step(1.45, 1.15, c[:, 0] / np.maximum(c[:, 1], 1e-3))
    green = ((0.10 + 0.86 * lum)[:, None] * [0.93, 1.10, 0.70])
    c += (green - c) * (bare * 0.62)[:, None]
    # The brim's shadow in the picture belongs to the brim, not the forehead.
    brow_v = step(0.245, 0.262, h[:, 1])
    c += (flesh * 0.75 - c) * brow_v[:, None]
    mix(c, [0.11, 0.08, 0.055], np.maximum(step(0.30, 0.325, h[:, 1]), step(1.75, 2.0, wide) * step(0.06, 0.12, h[:, 1])))
    m, e = mouth_r(h[:, 2], h[:, 1]), eye_r(h[:, 2], h[:, 1])
    m[h[:, 0] < body.FACE_U] = e[h[:, 0] < body.FACE_U] = 9
    a = np.abs(h[:, 2])
    line = 0.232 + (a - 0.018) * 0.38
    brow = (h[:, 0] > 0.2) * np.exp(-(((h[:, 1] - line) / 0.0085) ** 4)) * step(0.010, 0.020, a) * step(0.118, 0.100, a)
    mix(c, [0.085, 0.065, 0.045], brow * 0.42)
    mix(c, [0.30, 0.085, 0.085], step(1.02, 0.97, m))
    mix(c, [0.075, 0.012, 0.018], step(0.93, 0.80, m))
    # Bruised lips, fuller below.
    mix(c, [0.40, 0.16, 0.15], np.exp(-(((m - 1.13) / 0.09) ** 2)) * 0.55)
    mix(c, [0.14, 0.05, 0.045], np.exp(-(((m - 1.02) / 0.04) ** 2)) * 0.7)
    mix(c, [0.10, 0.03, 0.035], np.exp(-(((e - 1.08) / 0.12) ** 2)) * 0.75)
    mix(c, [0.10, 0.07, 0.05], np.exp(-(((e - 1.6) / 0.35) ** 2)) * 0.10)
    mix(c, [0.93, 0.055, 0.04], step(1.0, 0.92, e))
    side = a - EYE_W
    glow = np.exp(-((side / 0.017) ** 2) - ((h[:, 1] - EYE_V - 0.003) / 0.009) ** 2)
    mix(c, [1.0, 0.40, 0.30], glow * step(1.0, 0.9, e) * 0.75)
    out[rows] = c
    rows = np.flatnonzero(kind == "ear")
    h = to_head(where[rows])
    c = np.array([0.31, 0.34, 0.22]) * (0.95 + 0.5 * noise(h, 40, 71))[:, None]
    cup = np.hypot((h[:, 0] - 0.108) / 0.016, (h[:, 1] - 0.206) / 0.027)
    mix(c, [0.42, 0.17, 0.12], ragged(h, 20, 72, 0.12) * 0.4)
    mix(c, [0.14, 0.06, 0.05], step(1.05, 0.5, cup) * (np.abs(h[:, 2]) < 0.156) * 0.7)
    out[rows] = c
    rows = np.flatnonzero(kind == "tooth")
    p = to_head(where[rows])
    c = np.tile([0.66, 0.57, 0.41], (len(rows), 1))
    mix(c, [0.42, 0.20, 0.12], step(0.35, 0.0, local[rows][:, 1]) * 0.8)
    mix(c, [0.17, 0.07, 0.05], step(0.36, 0.48, np.abs(local[rows][:, 0] - 0.5)) * 0.85)
    out[rows] = c * (1 + 0.35 * noise(p, 60, 75))[:, None]
    rows = np.flatnonzero(kind == "tongue")
    p = to_head(where[rows])
    c = np.tile([0.40, 0.095, 0.105], (len(rows), 1))
    mix(c, [0.16, 0.03, 0.04], np.exp(-((p[:, 2] / 0.005) ** 2)) * 0.7 + step(0.24, 0.20, p[:, 0]) * 0.7)
    out[rows] = c * (1 + 0.5 * noise(p, 70, 77))[:, None]
    rows = np.flatnonzero(kind == "neck")
    out[rows] = np.array([0.24, 0.26, 0.17]) * (0.95 + 0.6 * noise(where[rows], 20, 78))[:, None]
    rows = np.flatnonzero(kind == "hair")
    h = to_head(where[rows])
    seed = local[rows][:, 1]
    lane = np.column_stack([np.arctan2(h[:, 2], h[:, 0] - body.FACE_U) * 0.16, h[:, 1] * 0.10, seed * 0.05])
    streak = noise(lane, 190, 81) + 0.8 * noise(lane, 430, 82) + 0.3 * (seed - 0.5)
    c = np.tile([0.235, 0.165, 0.110], (len(rows), 1))
    mix(c, [0.45, 0.33, 0.215], step(0.02, 0.6, streak) * 0.95)
    mix(c, [0.105, 0.068, 0.045], step(-0.02, -0.5, streak) * 0.95)
    out[rows] = c * (0.72 + 0.5 * step(0.33, 0.22, h[:, 1]))[:, None]


def details(out, where, local, kind):
    """What the folded picture cannot carry round: sole edges, laces, bloody finger ends."""
    rows = np.flatnonzero(kind == "sole")
    p = where[rows]
    c = np.tile([0.47, 0.42, 0.37], (len(rows), 1)) * (0.95 + 0.5 * noise(p, 28, 91) + 0.4 * noise(p, 80, 92))[:, None]
    mix(c, [0.44, 0.06, 0.06], ragged(p, 13, 93, 0.24) * 0.75)
    mix(c, [0.14, 0.12, 0.11], step(0.016, 0.010, p[:, 1]))
    c *= (1 - 0.45 * np.exp(-(((p[:, 1] - 0.055) / 0.004) ** 2)))[:, None]
    out[rows] += (c - out[rows]) * 0.6
    rows = np.flatnonzero(kind == "lace")
    out[rows] = np.array([0.50, 0.46, 0.40]) * (0.95 + 0.6 * noise(where[rows], 120, 94))[:, None]
    rows = np.flatnonzero(kind == "finger")
    t = local[rows][:, 0]
    c, p = out[rows], where[rows]
    base = np.array([0.33, 0.36, 0.24]) * (0.95 + 0.5 * noise(p, 30, 95))[:, None]
    c += (base - c) * 0.35
    c *= (1 - 0.16 * np.exp(-(((t - 0.42) / 0.05) ** 2)) - 0.12 * np.exp(-(((t - 0.66) / 0.04) ** 2)))[:, None]
    red = np.array([0.50, 0.075, 0.07]) * (1.0 + 0.7 * noise(p, 45, 97))[:, None]
    c += (red - c) * (step(0.66, 0.86, t + 0.8 * noise(p, 22, 96)) * 0.8)[:, None]
    out[rows] = c


FAMILY = {"finger": "hand", "sole": "shoe", "lace": "shoe", "leaf": "collar", "strap": "shirt", "buckle": "shirt", "scanner": "shirt", "belt": "shirt", "button": "cap", "tooth": "face", "tongue": "face", "ear": "face", "neck": "face", "pocket": "pack", "cargo": "leg", "plug": "none", "stub": "none"}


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
        mine, his = fk == part, np.flatnonzero(fn == part)
        his = his[:: max(1, len(his) // 150000)]
        _, i = cKDTree(np.c_[p[his], n[his] * 0.10]).query(np.c_[where[mine], normal[mine] * 0.10], k=5 if b.lod == 1 else 12)
        out[mine] = colour[his][i].mean(1)
    # At a distance the face is two embers and a shout.
    h = to_head(where)
    rows = (kind == "face") & (h[:, 0] > body.FACE_U)
    e, m = eye_r(h[rows, 2], h[rows, 1]), mouth_r(h[rows, 2], h[rows, 1])
    c = out[rows]
    mix(c, [0.26, 0.035, 0.04], step(1.1, 0.9, m))
    mix(c, [0.80, 0.70, 0.52], step(1.0, 0.9, m) * (np.abs(h[rows, 1] - MOUTH_V) > 0.014) * 0.9)
    mix(c, [0.12, 0.03, 0.04], step(1.8, 1.4, e))
    mix(c, [1.0, 0.10, 0.06], step(1.3, 1.05, e))
    out[rows] = c
    return used, where, normal, kind, out


def save(image, path):
    """The full map, and the half and quarter the tiers draw, averaged in linear light."""
    Image.fromarray(image).save(path, quality=QUALITY[""], method=6)
    full = (image / 255.0) ** 2.2
    for tier, k in (("mid", 2), ("low", 4)):
        n = image.shape[0] // k
        small = full.reshape(n, k, n, k, 3).mean((1, 3)) ** (1 / 2.2)
        Image.fromarray(np.rint(small * 255).astype(np.uint8)).save(path.with_suffix(f".{tier}.webp"), quality=QUALITY[tier], method=6)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    near = None
    for lod in range(3):
        b = body.sculpt(lod)
        uv = unwrap(b, SIZE[lod])
        done = paint_near(b, uv) if lod == 0 else paint_far(b, uv, near)
        near = near or done
        path = WEB / f"skin.inf.delivery-driver.lod{lod}.webp"
        save(spread(done[4], done[0], SIZE[lod]), path)
        flat = [(i, body.NAMES.index(n), w) for i, row in enumerate(b.w) for n, w in row]
        # Blender's texture origin is bottom left.
        up = uv * [1, -1] + [0, 1]
        np.savez(CACHE / f"delivery-driver.lod{lod}.npz", v=b.v, f=b.f, uv=up.reshape(-1, 2), w=np.array(flat), role=b.role)
        print(lod, len(b.f), "triangles", f"{done[0].mean():.2f} of the map used", [path.with_suffix(s).stat().st_size // 1024 for s in (".webp", ".mid.webp", ".low.webp")], "KB")


if __name__ == "__main__":
    main()
