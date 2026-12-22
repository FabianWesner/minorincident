"""Camera-project the figure's target picture onto the fitted scan's atlases.

    ~/.venvs/3dpipeline/bin/python assets/skin.inf.construction-worker/paint.py

paint/view.npz holds the figure bench's target-angle camera and the vertices as drawn there
(first infected-idle frame). The picture is warped onto that drawing by the landmarks below.
Texels the camera cannot see take the mirrored surface, or the old paint shifted to the colours
of the seen surface. Run after bake-civilians and portrait_atlas.py, which overwrite the maps.
Always paints from the atlases in BASE (a git revision), so it can be run repeatedly.
"""

import gzip
import io
import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from numba import njit
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SKINS = "public/assets/models/skinned/skin.inf.construction-worker"
BASE = "fc9c6fc17"
W, H = 787, 1096
# Drawing pixel -> target pixel.
MARKS = [
    ((335, 197), (308, 80)), ((250, 340), (193, 262)), ((470, 292), (478, 212)), ((380, 335), (345, 262)),
    ((300, 352), (232, 282)), ((360, 372), (345, 309)), ((431, 354), (431, 285)), ((398, 410), (390, 376)),
    ((372, 420), (352, 390)), ((425, 408), (428, 362)), ((402, 440), (392, 432)), ((295, 375), (252, 322)),
    ((215, 392), (137, 345)), ((268, 375), (215, 318)), ((495, 345), (500, 290)), ((185, 450), (95, 450)),
    ((524, 375), (552, 320)), ((262, 708), (197, 725)), ((372, 700), (343, 743)), ((545, 655), (560, 705)),
    ((470, 695), (452, 732)), ((420, 699), (405, 736)), ((172, 575), (80, 572)), ((285, 640), (225, 625)),
    ((200, 650), (108, 642)), ((318, 685), (264, 718)), ((272, 765), (212, 808)), ((208, 730), (118, 740)),
    ((560, 490), (603, 455)), ((555, 520), (590, 522)), ((640, 625), (698, 660)), ((646, 595), (704, 615)),
    ((590, 600), (600, 600)), ((228, 785), (167, 840)), ((385, 745), (357, 830)), ((560, 755), (558, 820)),
    ((250, 825), (187, 900)), ((240, 903), (172, 995)), ((332, 908), (300, 995)), ((596, 858), (602, 975)),
    ((515, 884), (476, 1010)), ((418, 860), (360, 962)), ((470, 790), (432, 870)), ((405, 792), (392, 880)),
]


@njit(cache=True)
def raster(tri, w, h):
    """Nearest face and barycentric weights per pixel. tri: x, y, depth (larger is closer)."""
    face = np.full((h, w), -1, np.int32)
    depth = np.full((h, w), -1e18, np.float64)
    bary = np.zeros((h, w, 3), np.float64)
    for i in range(len(tri)):
        a, b, c = tri[i, 0], tri[i, 1], tri[i, 2]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(a[1], b[1], c[1]) - 1)), min(h - 1, int(max(a[1], b[1], c[1]) + 1)) + 1):
            for x in range(max(0, int(min(a[0], b[0], c[0]) - 1)), min(w - 1, int(max(a[0], b[0], c[0]) + 1)) + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -1e-5:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def git(path):
    return subprocess.run(["git", "show", f"{BASE}:{path}"], cwd=ROOT, check=True, capture_output=True).stdout


def old(suffix):
    return np.asarray(Image.open(io.BytesIO(git(f"{SKINS}.{suffix}.webp"))).convert("RGBA")).copy()


def bake(lod):
    """UVs, bind vertices, faces and vertex pose parts of the drawn crowd geometry."""
    path = json.loads((ROOT / "src/assets/civilianBakes.json").read_text())[f"inf.construction-worker:lod{lod}:infected"]
    data = gzip.decompress((ROOT / f"public{path}").read_bytes())
    length = int.from_bytes(data[:4], "little")
    header = json.loads(data[4 : 4 + length])
    offset, arrays = (length + 7) // 4 * 4, {}
    for item in header["arrays"]:
        a = np.frombuffer(data, "<u4" if item.get("uint") else "<f4", item["length"], offset)
        arrays[item["name"]] = a.reshape(-1, item["size"])
        offset += a.nbytes
    return arrays["uv"].astype(float), arrays["position"].astype(float), arrays["index"].reshape(-1, 3).astype(int), arrays["_part_index"][:, 0].astype(int)


def normals(points, faces):
    """Outward vertex normals, joined across seams."""
    _, same = np.unique(points.round(4), axis=0, return_inverse=True)
    same = same.ravel()
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    n = np.zeros_like(points)
    for k in range(3):
        np.add.at(n, same[faces[:, k]], cross)
    n = n[same]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def texels(uv, faces, size):
    """Used texel mask, and each used texel's face corners and weights."""
    tri = np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[faces]
    face, _, bary = raster(tri, size, size)
    used = face >= 0
    return used, faces[face[used]], bary[used][:, :, None]


def fill(colour, used, size):
    out = np.zeros((size, size, colour.shape[1]))
    out[used] = colour
    near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    return out[tuple(near)]


def noise(p, cell, seed):
    """Smooth 3D value noise in -1..1."""
    q = p / cell
    base = np.floor(q).astype(np.int64)
    f = q - base
    f = f * f * (3 - 2 * f)
    out = 0
    for corner in range(8):
        o = np.array([(corner >> k) & 1 for k in range(3)])
        h = (base + o) @ [73856093, 19349663, 83492791] + seed * 2654435761
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFF
        out = out + (h / 0x7FFFFF - 1) * np.prod(np.where(o, f, 1 - f), axis=1)
    return out


def target():
    """The picture (at its own resolution, sharpened) and each drawing pixel's distance outside the figure."""
    image = Image.open(HERE / "paint/target.webp").convert("RGB")
    fine = np.asarray(image).astype(float)
    fine = np.clip(fine + 0.6 * (fine - cv2.GaussianBlur(fine, (0, 0), 1.6)), 0, 255)
    rgb = np.asarray(image.resize((W, H), Image.Resampling.LANCZOS)).copy()
    mask = np.zeros((H, W), np.uint8)
    back, front = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.setRNGSeed(1)
    cv2.grabCut(rgb, mask, (60, 60, 670, 965), back, front, 6, cv2.GC_INIT_WITH_RECT)
    figure = cv2.erode(((mask == 1) | (mask == 3)).astype(np.uint8), np.ones((3, 3), np.uint8))
    near = distance_transform_edt(figure == 0, return_distances=False, return_indices=True)
    scale = image.width / W
    big = cv2.resize(figure, image.size, interpolation=cv2.INTER_NEAREST)
    near = distance_transform_edt(big == 0, return_distances=False, return_indices=True)
    return fine[tuple(near)], scale, distance_transform_edt(figure == 0)


class Camera:
    def __init__(self):
        v = np.load(HERE / "paint/view.npz")
        self.bind, self.posed, self.eye = v["bind"].astype(float), v["posed"].astype(float), v["eye"]
        self.faces = v["index"].reshape(-1, 3)
        self.matrix = v["view"].reshape(4, 4).T
        self.normal = normals(self.posed, self.faces)
        towards = ((self.eye - self.posed) * self.normal).sum(1)
        if np.median(towards) < 0 and (towards > 0).mean() < 0.4:
            self.normal = -self.normal
        tri = self.screen(self.posed)[self.faces]
        _, self.depth, _ = raster(tri, W, H)

    def screen(self, points):
        clip = np.column_stack([points, np.ones(len(points))]) @ self.matrix.T
        w = clip[:, 3]
        return np.column_stack([(clip[:, 0] / w + 1) / 2 * W, (1 - clip[:, 1] / w) / 2 * H, 1 / w])


# The turnaround is lit flat and bright; the target's lower half sits in shadow.
SHADE = {"trousers": 0.74, "boot": 0.72, "vest": 0.92, "helmet": 0.94}

# Albedo when the camera saw too little of a garment.
FALLBACK = {
    "helmet": (200, 88, 20), "hair": (52, 34, 24), "skin": (112, 52, 52), "vest": (196, 80, 18), "shirt": (88, 38, 54),
    "sleeve": (118, 108, 84), "glove": (132, 122, 92), "trousers": (88, 66, 52), "boot": (92, 50, 30),
}


def garments(part, where, normal, before):
    """Which piece of the costume each texel belongs to. Parts are the crowd pose parts."""
    x, y, z = where.T
    r, g, b = before.T
    orange = (r > 140) & (r - g > 35) & (g - b > 5)
    pale = (before.min(1) > 120) & (np.ptp(before, axis=1) < 75)
    out = np.full(len(y), "shirt", dtype="<U8")
    head = part == 3
    out[head] = "skin"
    out[head & (normal[:, 0] < -0.2)] = "hair"
    out[head & ((y > 1.42) | ((y > 1.3) & (orange | pale)))] = "helmet"
    torso = (part == 1) | (part == 2)
    out[torso & (orange | pale) & (y > 0.6)] = "vest"
    out[((torso & (np.abs(z) < 0.25)) | (head & (y < 1.06))) & (normal[:, 0] < -0.35) & (y > 0.64) & (y < 1.14)] = "vest"
    out[torso & (y <= 0.6)] = "trousers"
    out[(part == 6) | (part == 7)] = "sleeve"
    out[(part == 8) | (part == 9)] = "glove"
    out[(part >= 10) & (part <= 13)] = "trousers"
    out[(part == 14) | (part == 15)] = "boot"
    out[((part == 14) | (part == 15)) & (y > 0.2)] = "trousers"
    return out


def likely(name, paint):
    """Keep reflective stripes, gore and neighbouring pieces out of a garment's base colour."""
    r, g, b = paint.T
    if name in ("vest", "helmet"):
        return (r > 90) & (r > g * 1.5) & (g > b)
    if name in ("sleeve", "glove"):
        return r < g * 1.35
    return np.ones(len(r), bool)


def weather(colour, where, normal, kind):
    """Cloth grain, grime, old blood and the back of the reflective vest on unseen texels."""
    x, y, z = where.T
    cloth = ~np.isin(kind, ["skin", "helmet", "boot"])
    colour = colour * (1 + 0.14 * noise(where, 0.035, 1) + 0.09 * noise(where, 0.011, 2))[:, None]
    colour[cloth] *= (1 + 0.07 * noise(where[cloth], 0.006, 3))[:, None]

    def over(amount, value):
        nonlocal colour
        colour = colour + (np.array(value, float) - colour) * np.clip(amount, 0, 1)[:, None]

    vest = kind == "vest"
    back = vest & (normal[:, 0] < -0.2)
    wobble = 0.006 * noise(where, 0.05, 4)
    upright = np.abs(np.abs(z) - 0.135 + wobble) - 0.032
    level = np.abs(y - 0.73 + wobble) - 0.033
    band = np.minimum(np.where(y > 0.73, upright, 1), level)
    grey = np.array([168, 156, 140]) * (1 + 0.16 * noise(where, 0.02, 5))[:, None]
    over(back * np.clip((0.006 - band) / 0.006, 0, 1) * 0.95, grey)
    over(back * np.clip(1 - np.abs(band - 0.008) / 0.004, 0, 1) * 0.6, (105, 42, 14))
    # Scuffed paint on the hard hat.
    helmet = kind == "helmet"
    over(helmet * np.clip((noise(where, 0.022, 6) - 0.22) * 2.6, 0, 1) * 0.55, (170, 128, 98))
    over(helmet * np.clip((noise(where, 0.009, 7) - 0.3) * 3, 0, 1) * 0.6, (92, 48, 22))
    over((vest | (kind == "trousers")) * np.clip((noise(where, 0.07, 8) - 0.1) * 1.8, 0, 1) * 0.45, (74, 40, 26))
    blood = np.isin(kind, ["vest", "shirt", "trousers", "glove", "sleeve"]) * np.clip((noise(where, 0.055, 9) + 0.4 * noise(where, 0.015, 10) - 0.45) * 4, 0, 1)
    over(blood * 0.8, (100, 14, 18))
    return colour


# The turnaround the scan was built from: which way each picture's right points and where it looks from.
VIEWS = {"back": (2, 1, (-1, 0, 0)), "left": (0, -1, (0, 0, -1)), "right": (0, 1, (0, 0, 1))}


def turnaround(bind, faces, where, normal):
    """Colour and cover of every texel from the back and side pictures. They show the A-pose the
    game binds, so a straight parallel projection of the bind mesh lands on them."""
    total, weight = np.zeros_like(where), np.zeros(len(where))
    lo, hi = bind.min(0), bind.max(0)
    for name, (axis, sign, towards) in VIEWS.items():
        image = np.asarray(Image.open(HERE / f"paint/{name}.webp").convert("RGB")).astype(float)
        solid = np.abs(image - np.median(image[:8], axis=(0, 1))).sum(2) > 28
        solid = cv2.morphologyEx(solid.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
        rows, cols = np.flatnonzero(solid.sum(1) > 4), np.flatnonzero(solid.sum(0) > 4)
        top, bottom, first, last = rows[0], rows[-1], cols[0], cols[-1]
        scale = (bottom - top) / (hi[1] - lo[1])
        middle = (lo[axis] + hi[axis]) / 2

        def screen(q):
            return np.column_stack([
                (first + last) / 2 + sign * (q[:, axis] - middle) * scale,
                bottom - (q[:, 1] - lo[1]) * scale,
                q @ np.array(towards, float),
            ])

        h, w = solid.shape
        depth = raster(screen(bind)[faces], w, h)[1]
        at = screen(where)
        pixel = [at[:, 1] - 0.5, at[:, 0] - 0.5]
        front = np.max([map_coordinates(depth, [pixel[0] + dy, pixel[1] + dx], order=0, mode="nearest") for dx in (-1, 0, 1) for dy in (-1, 0, 1)], 0)
        inside = distance_transform_edt(solid)
        fade = np.clip((map_coordinates(inside, pixel, order=1) - 1) / 3, 0, 1)
        cos = normal @ np.array(towards, float) / np.maximum(np.linalg.norm(normal, axis=1), 1e-9)
        share = np.clip((cos - 0.05) / 0.6, 0, 1) ** 2 * fade * (at[:, 2] > front - 0.035)
        near = distance_transform_edt(~solid, return_distances=False, return_indices=True)
        picture = image[tuple(near)]
        total += np.stack([map_coordinates(picture[:, :, i], pixel, order=1, mode="nearest") for i in range(3)], 1) * share[:, None]
        weight += share
    return total / np.maximum(weight, 1e-6)[:, None], np.clip(weight / 0.12, 0, 1)


def paint_lod0():
    """Paint the 2048 portrait atlas and return its surface for the other maps."""
    camera = Camera()
    uv, bind, faces, parts = bake(0)
    _, at = cKDTree(camera.bind).query(bind)
    posed, normal = camera.posed[at], camera.normal[at]
    rest_normal = normals(bind, faces)
    size = 2048
    used, corner, weight = texels(uv, faces, size)
    interp = lambda v: (v[corner] * weight).sum(1)
    where, here, facing, rest = interp(bind), interp(posed), interp(normal), interp(rest_normal)
    source = old("lod0.portrait")
    before, label = source[:, :, :3][used].astype(float), source[:, :, 3][used]

    screen = camera.screen(here)
    pixel = [screen[:, 1] - 0.5, screen[:, 0] - 0.5]
    near = np.zeros(len(screen), bool)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            d = map_coordinates(camera.depth, [pixel[0] + dy, pixel[1] + dx], order=0, mode="nearest")
            near |= (d > 0) & (1 / screen[:, 2] - 1 / np.where(d > 0, d, 1) < 0.02)
    view = camera.eye - here
    view /= np.linalg.norm(view, axis=1, keepdims=True)
    cos = (view * facing).sum(1) / np.maximum(np.linalg.norm(facing, axis=1), 1e-9)

    # Fit the drawing's light: which albedo gives which screen colour.
    drawn = np.asarray(Image.open(HERE / "paint/drawn.webp").convert("RGB")).astype(float)
    cal = near & (cos > 0.5) & (label == 128)
    shown = np.stack([map_coordinates(drawn[:, :, i], pixel, order=1) for i in range(3)], 1)
    levels = np.linspace(0.01, 0.99, 50)
    curves = []
    for i in range(3):
        a, s = np.quantile(before[cal, i], levels), np.quantile(shown[cal, i], levels)
        curves.append((np.concatenate([[0], s, [255]]), np.concatenate([[0], a, [255]])))

    marks = np.array(MARKS, float)
    warp = RBFInterpolator(marks[:, 0], marks[:, 1], kernel="thin_plate_spline", smoothing=2.0)
    moved = warp(screen[:, :2])
    rgb, scale, outside = target()
    # The toy mouth is small: draw the picture's gaping one larger on it.
    gape = (moved - [392, 385]) / [62, 52]
    grow = np.clip(1 - (gape**2).sum(1), 0, 1)[:, None]
    moved = moved - (moved - [392, 376]) * 0.3 * grow
    pick = [moved[:, 1] - 0.5, moved[:, 0] - 0.5]
    paint = np.stack([map_coordinates(rgb[:, :, i], [p * scale for p in pick], order=1, mode="nearest") for i in range(3)], 1)
    for i in range(3):
        light = np.interp(paint[:, i], *curves[i])
        paint[:, i] = light * 0.8 + paint[:, i] * 0.2
    # Teeth are a few texels wide and go muddy in the reduced maps. Lift their enamel.
    mouth = (((moved - [392, 383]) / [46, 36]) ** 2).sum(1) < 1
    enamel = mouth * np.clip((paint.mean(1) - 85) / 40, 0, 1)
    paint = np.clip(paint * (1 + 0.5 * enamel)[:, None], 0, 255)
    # A face or hat met edge-on smears the picture along it; the side pictures serve those better.
    edge = np.where(parts[corner[:, 0]] == 3, 0.34, 0.18)
    amount = near * np.clip((cos - edge) / 0.34, 0, 1)
    amount *= np.clip(1 - (map_coordinates(outside, pick, order=1, mode="nearest") - 2) / 8, 0, 1)

    # Unseen: each garment in the colours the camera saw on it, with the mirrored surface where seen.
    seen = amount > 0.7
    kind = garments(parts[corner[:, 0]], where, rest, before)
    rest_colour = paint.copy()
    hidden = amount < 1
    detail = before.mean(1)
    for name in np.unique(kind):
        rows = kind == name
        known = rows & seen & likely(name, paint)
        base = np.median(paint[known], axis=0) if known.sum() > 50 and name not in ("hair", "sleeve") else np.array(FALLBACK[name], float)
        level = np.median(detail[rows])
        shade = 1 + np.clip((detail[rows] - level) / 255, -0.35, 0.35) * (0.25 if name in ("vest", "helmet") else 0.7)
        rest_colour[rows & hidden] = (base * shade[:, None])[hidden[rows]]

    side = np.column_stack([where, rest * 0.03])
    mirror = side * [1, 1, -1, 1, 1, -1]
    all_seen = np.flatnonzero(seen)
    at_hidden = np.flatnonzero(hidden)
    d, k = cKDTree(side[all_seen]).query(mirror[at_hidden], k=1)
    use = np.clip((0.04 - d) / 0.02, 0, 1) * (kind[at_hidden] == kind[all_seen[k]]) * (kind[at_hidden] != "helmet")
    copy = paint[all_seen[k]]
    lit = np.maximum(1, copy.mean(1) / np.maximum(1, 1.25 * rest_colour[at_hidden].mean(1)))
    rest_colour[at_hidden] += (copy / lit[:, None] - rest_colour[at_hidden]) * use[:, None]
    rest_colour[at_hidden] = weather(rest_colour[at_hidden], where[at_hidden], rest[at_hidden], kind[at_hidden])
    rest_colour[kind != "vest"] *= 0.9
    # The turnaround, garment by garment in the target picture's colours. Forearms and hands stay:
    # it shows them bare, the target in rolled sleeves and gloves.
    part = parts[corner[:, 0]]
    shot, cover = turnaround(bind, faces, where, rest)
    cover *= ~np.isin(part, (6, 7, 8, 9))
    # The pictured hands hang a little off the bound ones. Keep their pink off the hips and vest.
    r, g, b = shot.T
    cover *= ~((r > 130) & (r > 1.35 * g) & (b > 0.7 * g) & (where[:, 1] > 0.36) & np.isin(part, (1, 2, 10, 11)))
    piece = garments(part, where, rest, shot)
    for name in np.unique(piece):
        rows = (piece == name) & (cover > 0.5)
        if rows.sum() < 50:
            continue
        known = (kind == name) & seen & likely(name, paint)
        goal = np.median(paint[known], axis=0) if known.sum() > 200 and name not in ("hair", "sleeve", "skin", "trousers") else np.array(FALLBACK[name], float)
        gain = goal / np.maximum(1, np.median(shot[rows], axis=0))
        # Keep the reflective stripes and the blood: only the garment's own hue shifts.
        matched = shot[piece == name] * (0.3 + 0.7 * np.clip(gain, 0.45, 1.25)) * SHADE.get(name, 1)
        rest_colour[piece == name] += (matched - rest_colour[piece == name]) * cover[piece == name][:, None]
    colour = rest_colour + (paint - rest_colour) * amount[:, None]
    # The warm game light washes the hard hat out. Deepen it.
    hat = kind == "helmet"
    colour[hat] = colour[hat] * [0.9, 0.8, 0.72]
    colour[kind == "glove"] *= [0.78, 0.84, 0.72]
    colour[(kind == "glove") | (kind == "sleeve")] *= (0.8 + 0.2 * amount[(kind == "glove") | (kind == "sleeve")])[:, None]
    # One painted eye too many peeps out under the glowing ones.
    head = parts[corner[:, 0]] == 3
    stray = head & (label != 255) & (where[:, 1] < 1.45) & (where[:, 1] > 1.25) & (colour[:, 0] > 150) & (colour[:, 1] < 0.45 * colour[:, 0])
    colour[stray] = colour[stray] * 0.4 + np.array([52, 16, 20]) * 0.6
    # Hair tufts under the brim, temples and nape; the fringe hangs short over the brow.
    strand = noise(where * [1, 0.22, 1], 0.009, 11) + 0.5 * noise(where * [1, 0.3, 1], 0.022, 12)
    side_hair = head & ((np.abs(where[:, 2]) > 0.115) | (where[:, 0] < -0.1)) & (kind != "helmet")
    band = np.clip((where[:, 1] - 1.33 - 0.05 * strand) / 0.03, 0, 1) * side_hair
    fringe = head & (kind != "helmet") & (where[:, 1] > 1.43 + 0.035 * strand) & (label != 255)
    hair = np.maximum(band, fringe * 0.9)
    lock = np.array([62, 40, 26]) * (1 + 0.55 * np.clip(noise(where * [1, 0.2, 1], 0.006, 13), -0.6, 1))[:, None]
    colour += (lock - colour) * hair[:, None]
    # Knit gloves: melt the hard patches the projection left on their facets.
    gloves = np.flatnonzero(kind == "glove")
    if len(gloves):
        _, k = cKDTree(where[gloves]).query(where[gloves], k=48, distance_upper_bound=0.035, workers=1)
        pool = np.vstack([colour[gloves], np.full(3, np.nan)])
        soft = np.nanmean(pool[k], axis=1)
        colour[gloves] = (0.3 * colour[gloves] + 0.7 * soft) * (1 + 0.16 * noise(where[gloves], 0.005, 14))[:, None]
    # No instance tint: it bleached the painted hair. 255 keeps the eyes glowing. The soles carry
    # the hair label so albedo-low.py --check still sees a labelled infected map and leaves it be.
    alpha = np.where(label == 255, 255, np.where((kind == "boot") & (rest[:, 1] < -0.8), 38, 128))
    return dict(where=where, normal=rest, colour=colour, used=used, alpha=alpha, amount=amount, before=before, size=size)


def surfaces(uv, bind, faces, size, lod0, soft):
    """Colour another map of the same figure from the painted surface."""
    used, corner, weight = texels(uv, faces, size)
    where = (bind[corner] * weight).sum(1)
    normal = (normals(bind, faces)[corner] * weight).sum(1)
    known = np.column_stack([lod0["where"], lod0["normal"] * 0.03])
    _, k = cKDTree(known).query(np.column_stack([where, normal * 0.03]), k=soft)
    colour = lod0["colour"][k]
    # Labels follow the painted surface: the old ones would tint the hands again.
    near = k[:, 0] if soft > 1 else k
    alpha = fill(lod0["alpha"][near][:, None].astype(float), used, size)[:, :, 0].astype(np.uint8)
    return used, colour.mean(1) if soft > 1 else colour, alpha


def save(name, colour, used, size, alpha):
    """Write a map with its .mid and .low siblings at the sizes they had."""
    rgb = fill(colour, used, size).clip(0, 255).round().astype(np.uint8)
    for suffix in ("", ".mid", ".low"):
        was = old(name + suffix)
        height, width = was.shape[:2]
        out = Image.fromarray(rgb).resize((width, height), Image.Resampling.LANCZOS)
        label = Image.fromarray(alpha).resize((width, height), Image.Resampling.NEAREST)
        out.putalpha(label)
        out.save(ROOT / f"{SKINS}.{name}{suffix}.webp", quality=90, method=6)


def main():
    lod0 = paint_lod0()
    size = lod0["size"]
    alpha = fill(lod0["alpha"][:, None].astype(float), lod0["used"], size)[:, :, 0].astype(np.uint8)
    save("lod0.portrait", lod0["colour"], lod0["used"], size, alpha)
    for lod in (1, 2):
        side = old(f"lod{lod}").shape[0]
        uv, bind, faces, _ = bake(lod)
        used, colour, label = surfaces(uv, bind, faces, side, lod0, 6)
        save(f"lod{lod}", colour, used, side, label)
    # The loose GLB (severed parts, rigid fallback) keeps the source unwrap.
    glb = json.loads(Path(HERE / "paint/glb0.json").read_text())
    uv, bind, faces = np.array(glb["uv"]).reshape(-1, 2), np.array(glb["bind"]).reshape(-1, 3), np.array(glb["index"]).reshape(-1, 3)
    side = old("lod0").shape[0]
    used, colour, label = surfaces(uv, bind, faces, side, lod0, 1)
    save("lod0", colour, used, side, label)


if __name__ == "__main__":
    main()
