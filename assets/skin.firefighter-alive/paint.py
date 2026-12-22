"""Unwrap the sculpted body, project the four paintings onto the cloth and draw face and helmet.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.firefighter-alive/paint.py

Writes lod0..2.glb (with the calm face) and lod0..2.fear.png (the same map with the frightened
face) where tools/blender/figures/reconstruction.py looks for a matched scan. finish.py pairs them.
"""

from pathlib import Path
import importlib.util
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from numba import njit
from scipy.ndimage import binary_dilation, binary_erosion, distance_transform_edt, map_coordinates, maximum_filter, minimum_filter
from scipy.spatial import cKDTree
import trimesh
import xatlas

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sculpt import FACE, MID, brim_y, DOME_D, DOME_RX, DOME_RD, sculpt, space

# The other hand-lofted figure's rasteriser, imported under its own name so numba can cache it.
_spec = importlib.util.spec_from_file_location("hoodie_paint", HERE.parent / "skin.inf.alpha-hoodie/paint.py")
_saved = sys.modules.pop("sculpt")
sys.path.insert(0, str(HERE.parent / "skin.inf.alpha-hoodie"))
_shared = sys.modules["hoodie_paint"] = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_shared)
sys.modules["sculpt"] = _saved
# Compiled here: a cached build would reimport the other module by name.
raster, spread = njit(_shared.raster.py_func), _shared.spread

OUT = Path.home() / "Workspace/trellis-highs/astra-live-firefighter-alive/sculpted/downstream/fal-trellis-2/matched"
WIDTH, HEIGHT = 1024, 1536
SIZE = [1536, 512, 256]
# Picture right and view axis of each painting, in (x, y, d), and the screen column of d = 0.
VIEWS = {"front": ((1, 0, 0), (0, 0, 1), MID), "back": ((-1, 0, 0), (0, 0, -1), MID), "left": ((0, 0, -1), (1, 0, 0), 490), "right": ((0, 0, 1), (-1, 0, 0), 497)}
# Painted from the pictures; everything else is drawn from its own shape.
PICTURED = ("jacket", "collar", "sleeve", "leg")

SKIN = np.array((236.0, 160, 114))
OCHRE = np.array((188.0, 118, 32))
ORANGE = np.array((190.0, 86, 28))
RED = np.array((176.0, 30, 26))
YELLOW = np.array((232.0, 204, 40))
SILVER = np.array((178.0, 176, 170))
DARK = np.array((50.0, 43, 40))


def picture(points, name):
    right, axis, centre = VIEWS[name]
    p = points - [MID, 0, 0]
    return np.column_stack([centre + p @ np.array(right, float), points[:, 1], p @ np.array(axis, float)])


def painting(name):
    rgb = np.asarray(Image.open(HERE / "paint" / f"{name}.webp").convert("RGB")).astype(np.float32)
    figure = (255 - rgb).max(-1) > 24
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # The target's reflective bands are mostly silver with thin yellow edges.
    yellow = figure & (r > 170) & (g > 165) & (b < g * 0.7)
    grey = figure & (np.ptp(rgb, axis=-1) < 45) & (r > 95) & (r < 215)
    grey &= binary_dilation(yellow, iterations=8)
    wide = binary_dilation(grey, iterations=7) & yellow
    rgb[wide] = SILVER * (0.82 + 0.2 * (rgb[wide][:, :1] / 255))
    rgb[yellow & ~wide] *= [0.98, 0.92, 0.8]
    # Golden ochre turnout cloth.
    cloth = (r > 110) & (r > g * 1.25) & (g > b * 1.15) & ~yellow
    # Boot leather and glove patches keep their brown.
    boots = np.arange(rgb.shape[0])[:, None] > 1355
    cloth &= ~boots
    light = (rgb[cloth] @ [0.3, 0.6, 0.1]) / 128
    rgb[cloth] = rgb[cloth] * 0.25 + 0.75 * OCHRE * np.clip(0.4 + 0.65 * light[:, None], 0.72, 1.18)
    inside = binary_erosion(figure, iterations=4)
    near = distance_transform_edt(~inside, return_distances=False, return_indices=True)
    return rgb[tuple(near)], distance_transform_edt(~figure) < 10


def noise(where, scale, seed=0):
    """Smooth value noise in model space, so it carries across seams and tiers."""
    rng = np.random.default_rng(seed)
    table = rng.random(4096)
    p = where / scale
    base = np.floor(p).astype(np.int64)
    f = p - base
    f = f * f * (3 - 2 * f)
    total = 0
    for corner in range(8):
        o = np.array([(corner >> i) & 1 for i in range(3)])
        k = base + o
        h = (k[:, 0] * 73 + k[:, 1] * 179 + k[:, 2] * 283) % 4096
        total = total + table[h] * np.prod(np.where(o, f, 1 - f), axis=1)
    return total


def band(colour, y, top, height):
    """Yellow, silver, yellow."""
    t = (y - top) / height
    colour[(t > 0) & (t < 1)] = YELLOW
    colour[(t > 0.2) & (t < 0.8)] = SILVER


def cloth(where, part):
    """Cloth that no painting sees: the flank under the arm and the folds between shells."""
    x, y, d = where.T
    colour = np.tile(OCHRE, (len(where), 1))
    if part == "jacket":
        band(colour, y, 590, 50)
        band(colour, y, 815, 46)
        colour[(y > 668) & (y < 712)] = DARK
    elif part == "leg":
        band(colour, y, 1196, 72)
    elif part == "sleeve":
        colour[y > 610] = ORANGE
    return colour


def draw_face(fear):
    """The face in front painting pixels, drawn at four times the size."""
    k = 4
    image = Image.new("RGB", (WIDTH * k // 1, 460 * k), tuple(int(v) for v in SKIN))

    def blush(cx, cy, rx, ry, colour, amount):
        layer = Image.new("L", image.size, 0)
        ImageDraw.Draw(layer).ellipse([(cx - rx) * k, (cy - ry) * k, (cx + rx) * k, (cy + ry) * k], fill=int(255 * amount))
        layer = layer.filter(ImageFilter.GaussianBlur(min(rx, ry) * k * 0.45))
        image.paste(Image.new("RGB", image.size, colour), (0, 0), layer)

    oval = lambda draw, cx, cy, rx, ry, fill: draw.ellipse([(cx - rx) * k, (cy - ry) * k, (cx + rx) * k, (cy + ry) * k], fill=fill)
    for side in (-1, 1):
        blush(MID + side * 66, 298, 28, 20, (232, 108, 86), 0.55)
        blush(MID + side * 49, 258, 40, 34, (206, 122, 88), 0.3)
    blush(MID, 192, 100, 30, (170, 96, 66), 0.5)
    blush(MID, 297, 13, 6, (176, 92, 66), 0.75)
    blush(MID, 285, 8, 10, (255, 196, 150), 0.6)
    draw = ImageDraw.Draw(image)
    rng = np.random.default_rng(4)
    for side in (-1, 1):
        for _ in range(17):
            x, y = MID + side * rng.uniform(30, 78), rng.uniform(286, 303)
            oval(draw, x, y, 2.1, 1.9, (178, 100, 68))
    for side in (-1, 1):
        cx, cy = MID + side * 49, 262
        rx, ry = (29, 27) if not fear else (29, 31)
        oval(draw, cx, cy - 2, rx + 3, ry + 3, (92, 48, 32))
        oval(draw, cx, cy + 1, rx, ry, (252, 246, 236))
        ix, iy, ir = cx - side * 5, cy + 3, 19 if not fear else 15
        oval(draw, ix, iy, ir, ir + 1, (78, 36, 16))
        oval(draw, ix, iy + 1, ir - 3.5, ir - 2.5, (178, 98, 30))
        oval(draw, ix, iy + 7, ir - 8, ir - 11, (222, 142, 44))
        oval(draw, ix, iy, ir * 0.52, ir * 0.55, (30, 14, 8))
        oval(draw, ix - 7, iy - 7, 5.5, 5.5, (255, 255, 255))
        oval(draw, ix + 6, iy + 8, 2.6, 2.6, (255, 236, 200))
        # Heavy upper lid: level and determined when calm.
        lid = []
        for t in np.linspace(-1, 1, 25):
            x = cx + side * t * (rx + 3)
            top = cy - (ry + 1) * np.sqrt(max(0, 1 - t * t * 0.92))
            if not fear:
                top = max(top, cy - 20 + 5 * t)
            lid.append((x * k, top * k))
        draw.polygon(lid + [(x, y - 16 * k) for x, y in lid[::-1]], fill=tuple(int(v) for v in SKIN * [0.93, 0.85, 0.82]))
        draw.line(lid, fill=(46, 22, 14), width=7 * k, joint="curve")
        # Brows: low at the nose when firm, raised there when frightened.
        inner, outer = (MID + side * 16, 232), (MID + side * 82, 219)
        if fear:
            inner, outer = (MID + side * 18, 205), (MID + side * 80, 222)
        middle = (MID + side * 50, 215 if not fear else 204)
        points = [inner, middle, outer]
        thick = (8, 7.5, 3)
        upper = [(px * k, (py - w) * k) for (px, py), w in zip(points, thick)]
        lower = [(px * k, (py + w) * k) for (px, py), w in zip(points, thick)]
        draw.polygon(upper + lower[::-1], fill=(72, 38, 22))
    for side in (-1, 1):
        oval(draw, MID + side * 6, 297, 2.6, 2.2, (138, 66, 46))
    if fear:
        oval(draw, MID, 325, 17, 13, (84, 22, 20))
        oval(draw, MID, 331, 10, 6, (188, 82, 78))
    else:
        draw.line([((MID - 22) * k, 322 * k), ((MID - 8) * k, 319 * k), ((MID + 8) * k, 319 * k), ((MID + 22) * k, 322 * k)], fill=(122, 48, 38), width=5 * k, joint="curve")
        draw.line([((MID - 8) * k, 331 * k), ((MID + 8) * k, 331 * k)], fill=(204, 116, 88), width=3 * k)
    # One soot mark high on a cheek.
    for x, y, rx, ry, a in ((440, 303, 13, 8, 0.6), (433, 309, 8, 6, 0.5), (449, 298, 6, 4, 0.5)):
        blush(x, y, rx, ry, (92, 68, 54), a)
    return np.asarray(image.resize((WIDTH, 460), Image.Resampling.LANCZOS)).astype(np.float32)


def draw_shield():
    """Black leather plate with a stitched rim and the station number."""
    k = 4
    image = Image.new("RGB", (WIDTH * k, 230 * k), (38, 28, 24))
    draw = ImageDraw.Draw(image)
    from sculpt import SHIELD

    centre = np.array([512, 112])
    outline = lambda s: [tuple((centre + (np.array(p) - centre) * s) * k) for p in SHIELD]
    draw.line(outline(0.86) + outline(0.86)[:1], fill=(150, 118, 76), width=3 * k)
    cream = (240, 226, 190)
    for left in (478, 530):
        top, bottom, stem = 78, 150, 18
        draw.polygon([(x * k, y * k) for x, y in [(left, top), (left + stem, top), (left + stem, bottom - 10), (left + stem + 9, bottom - 10), (left + stem + 9, bottom), (left - 9, bottom), (left - 9, bottom - 10), (left, bottom - 10), (left, top + 22), (left - 13, top + 28), (left - 13, top + 14)]], fill=cream)
    for x, y in ((446, 74), (578, 74), (456, 146), (568, 146)):
        draw.ellipse([(x - 6) * k, (y - 6) * k, (x + 6) * k, (y + 6) * k], fill=(150, 140, 126))
        draw.ellipse([(x - 2) * k, (y - 2) * k, (x + 2) * k, (y + 2) * k], fill=(70, 62, 56))
    return np.asarray(image.resize((WIDTH, 230), Image.Resampling.LANCZOS)).astype(np.float32)


def sample(image, x, y):
    return np.stack([map_coordinates(image[:, :, i], [y - 0.5, x - 0.5], order=1, mode="nearest") for i in range(3)], 1)


def drawn(part, where, normal, face, plate):
    """Colour of the parts that come from their shape rather than a painting."""
    x, y, d = where.T
    out = np.zeros((len(where), 3))
    grain = noise(where, 9) - 0.5
    if part == "face":
        out[:] = SKIN
        front = (d > 45) & (abs(x - MID) < np.interp(y, FACE[:, 0], FACE[:, 1]))
        out[front] = sample(face, x[front], np.minimum(y[front], 459))
        # Shade under the brim and the jaw.
        out *= np.clip(1 - np.clip((215 - y) / 70, 0, 1) * 0.28 - np.clip((y - 356) / 30, 0, 1) * 0.18, 0, 1)[:, None]
    elif part in ("neck", "ear"):
        out[:] = SKIN * 0.97
        if part == "ear":
            side = abs(x - MID)
            inner = np.hypot((d + 14) / 11, (y - 283) / 20)
            out[(inner < 1) & (side > 104)] = SKIN * [0.82, 0.62, 0.56]
    elif part == "knit":
        ribs = 0.82 + 0.3 * (np.sin(np.arctan2(x - MID, d + 4) * 34) > 0)
        out[:] = np.array((112.0, 26, 30)) * ribs[:, None]
    elif part == "hair":
        curl = noise(where * [1, 0.55, 1], 13, 2) + 0.5 * noise(where, 6, 3)
        out[:] = np.array((74.0, 40, 22)) * np.clip(0.45 + curl * 0.8, 0.5, 1.55)[:, None]
    elif part == "shield":
        out = sample(plate, np.clip(x, 0, WIDTH - 1), np.clip(y, 0, 229))
        # The plate's sides are plain leather.
        out[abs(normal[:, 2]) < 0.45] = (34, 25, 22)
    elif part in ("dome", "comb"):
        out[:] = RED * (1 + 0.1 * grain[:, None])
        angle = np.arctan2((x - MID) / DOME_RX, (d - DOME_D) / DOME_RD)
        if part == "dome":
            # Height over the tilted brim.
            k = brim_y(-20) - (d + 20) * 0.25 * 0.55 - y
            sides = abs(angle) > 0.66
            colour = out[sides]
            band(colour, k[sides], 34, 46)
            out[sides] = colour
            rib = np.abs(((angle + np.pi / 6) % (np.pi / 3)) - np.pi / 6)
            out[(rib < 0.035) & (k > 4)] *= 0.66
            out[(rib >= 0.035) & (rib < 0.075) & (k > 4)] *= 1.2
            out[k < 12] *= 0.62
            out *= (0.9 + 0.2 * np.clip((k - 30) / 140, 0, 1))[:, None]
        else:
            out *= 1.12
    elif part == "brim":
        r = np.hypot((x - MID) / 196, (d + 20) / 196)
        under = y > brim_y(d) + 7
        out[:] = RED * (1 + 0.12 * grain[:, None])
        out[(r > 0.985) & ~under] *= 1.22
        out[(r > 0.9) & (r < 0.93) & ~under] *= 0.72
        out[under & (r < 0.95)] = RED * 0.42
    elif part == "glove":
        # His left glove's coordinates; the right one mirrors them.
        u = MID - np.abs(x - MID)
        out[:] = (58, 46, 40)
        back = d > 8
        pad = back & (np.abs(u - 184 + (y - 800) * 0.2) < 26) & (np.abs(y - 800) < 24)
        out[pad] = (112, 80, 54)
        stitch = back & (np.abs(np.maximum(np.abs(u - 184 + (y - 800) * 0.2) - 19, np.abs(y - 800) - 17)) < 2)
        out[stitch] = (170, 134, 94)
        knuckle = back & (np.abs(y - 852 + (u - 160) * 0.12) < 12) & (y > 830)
        out[knuckle] = (92, 70, 54)
        out[(y > 868) & (np.abs(y - 893) < 3)] = (24, 18, 16)
        out[y > 915] = (80, 60, 46)
        out[y < 762] = (34, 29, 28)
        out[np.abs(y - 762) < 4] = (118, 100, 80)
    elif part == "boot":
        u = MID - np.abs(x - MID)
        out[:] = (84, 54, 36)
        out *= (0.9 + 0.45 * noise(where, 22, 8))[:, None]
        toe = (d > 92) & (y > 1396)
        out[toe] *= 1.18
        out[(np.abs(d - 92) < 3) & (y > 1400)] = (40, 26, 18)
        tongue = (d > 20) & (d < 96) & (y < 1425) & (np.abs(u - 342) < 25)
        out[tongue] = (58, 38, 28)
        cross = (np.abs(((y + (u - 342) * 0.55) % 17) - 8) < 2.6) | (np.abs(((y - (u - 342) * 0.55) % 17) - 8) < 2.6)
        out[tongue & cross] = (188, 150, 100)
        out[tongue & (np.abs(np.abs(u - 342) - 24) < 3.5)] = (30, 22, 18)
        out[y < 1357] = (52, 36, 26)
    elif part == "sole":
        out[:] = np.array((58.0, 42, 32)) * np.where(np.sin(d / 6.5) > 0.2, 1.2, 0.55)[:, None]
        out[y < 1463] = (122, 88, 56)
    elif part == "lamp":
        r = np.hypot(x - 404, y - 548)
        out[:] = (40, 36, 34)
        face_on = d > 122
        out[face_on & (r < 27)] = (176, 180, 184)
        out[face_on & (r < 21)] = (214, 232, 240)
        out[face_on & (r < 11)] = (150, 184, 204)
        out[face_on & (np.hypot(x - 397, y - 541) < 6)] = (255, 255, 255)
    elif part == "torch":
        out[:] = (232, 178, 26)
        out[(np.abs(y - 590) < 7) | (np.abs(y - 640) < 4)] = (132, 96, 20)
    elif part == "radio":
        out[:] = (44, 40, 40)
        out[(d > 118) & (np.abs(x - 616) < 17) & (y > 462) & (y < 500) & ((y % 9) < 4)] = (116, 110, 106)
        out[(d > 118) & (np.hypot(x - 606, y - 512) < 5)] = (196, 60, 40)
    elif part in ("buckle", "clip"):
        out[:] = (150, 146, 140) if part == "buckle" else (62, 58, 58)
        cx, cy = (512, 705) if part == "buckle" else (512, 503)
        out[(np.abs(x - cx) < 18) & (np.abs(y - cy) < 10)] = (38, 32, 30)
        out[(np.abs(x - cx) < 3) & (np.abs(y - cy) < 12)] = (190, 188, 182)
    elif part == "amber":
        out[:] = (242, 150, 28)
    elif part == "rivet":
        out[:] = (58, 52, 48)
        out[abs(normal[:, 0]) > 0.8] = (146, 138, 126)
    elif part == "ring":
        out[:] = (196, 198, 200)
    out += grain[:, None] * 9
    return np.clip(out, 0, 255)


def vertex_normals(points, faces):
    n = np.zeros_like(points)
    cross = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    _, same = np.unique(points.round(3), axis=0, return_inverse=True)
    same = same.ravel()
    for k in range(3):
        np.add.at(n, same[faces[:, k]], -cross)
    n = n[same]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def unwrap(points, faces, part, size):
    atlas = xatlas.Atlas()
    gain = np.select([part == "face", part == "shield", np.isin(part, ["dome", "brim"]), part == "glove", part == "boot"], [2.4, 2.0, 0.85, 1.15, 1.15], 1.0)
    offset = {k: i * 5000.0 for i, k in enumerate(np.unique(part))}
    spaced = points * gain[:, None] + [[offset[k], 0, 0] for k in part]
    atlas.add_mesh(spaced.astype(np.float32), faces.astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 6 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 5 if size > 1000 else 2, True
    atlas.generate(charts, pack)
    mapping, indices, uv = atlas[0]
    return mapping, indices, uv


def bake(lod, faces_art, plate, near=None):
    points, faces, part = sculpt(lod)
    normal = vertex_normals(points, faces)
    size = SIZE[lod]
    mapping, indices, uv = unwrap(points, faces, part, size)
    flat = np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[indices]
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    corner = mapping[indices[face[used]]]
    weight = bary[used][:, :, None]
    where = (points[corner] * weight).sum(1)
    facing = (normal[corner] * weight).sum(1)
    facing /= np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)
    owner = part[corner[:, 0]]
    colour = np.zeros((len(where), 3))
    pictured = np.isin(owner, PICTURED)
    if lod == 2:
        # A few pixels per part: clean cloth and bands read better than shrunken paintings.
        for k in np.unique(owner[pictured]):
            rows = owner == k
            colour[rows] = cloth(where[rows], "jacket" if k == "collar" else k)
            u = np.abs(where[rows][:, 0] - MID)
            if k == "jacket":
                plain = colour[rows]
                plain[(u > 62) & (u < 98) & (where[rows][:, 1] < 690)] = DARK
                colour[rows] = plain
            if k == "leg":
                plain = colour[rows]
                knee = (np.abs(where[rows][:, 1] - 1080) < 70) & (where[rows][:, 2] > 25)
                plain[knee] = DARK * 1.4
                colour[rows] = plain
    elif near is not None:
        for k in np.unique(owner[pictured]):
            rows, known = owner == k, near[2] == k
            _, at = cKDTree(np.hstack([near[0], near[1] * 25])[known]).query(np.hstack([where, facing * 25])[rows], k=4)
            colour[rows] = near[3][known][at].mean(1)
    else:
        names = [str(p) for p in np.unique(part)]
        label = np.array([names.index(p) for p in part])[faces[:, 0]]
        total = np.zeros(len(where))
        for name in VIEWS:
            rgb, figure = painting(name)
            tri = picture(points, name)[faces]
            shown, depth, _ = raster(tri, WIDTH, HEIGHT)
            shown = np.where(shown >= 0, label[shown], -1)
            solid = (minimum_filter(shown, 3) == maximum_filter(shown, 3)) * (shown + 1) - 1
            at = picture(where, name)
            pixel = [at[:, 1] - 0.5, at[:, 0] - 0.5]
            front = map_coordinates(depth, pixel, order=0, mode="nearest") - at[:, 2] < 4
            front &= map_coordinates(solid, pixel, order=0, mode="nearest") == label[face[used]]
            front &= map_coordinates(figure.astype(np.uint8), pixel, order=0, mode="nearest") > 0
            toward = facing @ np.array(VIEWS[name][1], float)
            amount = np.where(front, np.clip((toward - 0.15) / 0.85, 0, 1) ** (2.2 if name in ("front", "back") else 3.4), 0)
            amount *= {"front": 1.6, "back": 1.1}.get(name, 0.8)
            colour += sample(rgb, at[:, 0], at[:, 1]) * amount[:, None]
            total += amount
        seen = pictured & (total > 0.03)
        colour[seen] /= total[seen, None]
        for k in np.unique(owner[pictured]):
            rows = owner == k
            if k in ("jacket", "sleeve", "leg", "collar"):
                # Fade into plain cloth where the paintings barely see the surface.
                plain = cloth(where[rows], k)
                trust = np.clip((total[rows] - 0.03) / 0.22, 0, 1)[:, None]
                colour[rows] = np.where((total[rows] > 0.03)[:, None], colour[rows], 0) * trust + plain * (1 - trust)
                continue
            hidden, known = rows & ~seen, np.flatnonzero(rows & seen)
            if hidden.any() and len(known):
                _, at = cKDTree(where[known] * [1, 1, 0.4]).query(where[hidden] * [1, 1, 0.4], k=6)
                colour[hidden] = colour[known[at]].mean(1)
        # Leather knee pads with a stitched edge.
        u, height = MID - np.abs(where[:, 0] - MID), where[:, 1]
        edge = (np.abs(u - 392 - (1080 - height) * 0.12) / 50) ** 4 + (np.abs(height - 1082) / 74) ** 4
        pad = (owner == "leg") & (where[:, 2] > 12) & (edge < 1)
        colour[pad] = np.array((76.0, 54, 40)) * (0.8 + 0.5 * noise(where[pad], 24, 9))[:, None]
        colour[pad & (edge > 0.72)] = (46, 34, 28)
        colour[pad & (edge > 0.5) & (edge < 0.62)] = (148, 112, 74)
        # Forearms turn orange on the target.
        fore = owner == "sleeve"
        t = np.clip((where[fore][:, 1] - 592) / 30, 0, 1)[:, None]
        sleeve = colour[fore]
        r, g, b = sleeve.T
        ochre = ((r > g * 1.25) & (g > b * 1.1))[:, None]
        colour[fore] = np.where(ochre, sleeve * (1 + t * ([0.98, 0.74, 0.8] - np.ones(3))), sleeve)
        # Cloth weave and grime.
        worn = np.isin(owner, ["jacket", "collar", "sleeve", "leg"])
        weave = (noise(where[worn], 4.5, 5) - 0.5) * 0.11 + (noise(where[worn], 34, 6) - 0.5) * 0.09
        colour[worn] *= 1 + weave[:, None]
    fear = None
    for k in np.unique(owner):
        if k not in PICTURED:
            rows = owner == k
            colour[rows] = drawn(k, where[rows], facing[rows], faces_art[0], plate)
    calm = colour.copy()
    fear = colour.copy()
    rows = owner == "face"
    fear[rows] = drawn("face", where[rows], facing[rows], faces_art[1], plate)
    surface = (where, facing, owner, calm)
    return points, faces, part, mapping, indices, uv, spread(calm, used, size), spread(fear, used, size), surface


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    art, plate = (draw_face(False), draw_face(True)), draw_shield()
    for lod in range(3):
        points, faces, part, mapping, indices, uv, calm, fear, surface = bake(lod, art, plate)
        material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(calm), metallicFactor=0)
        flipped = np.column_stack([uv[:, 0], 1 - uv[:, 1]])
        mesh = trimesh.Trimesh(space(points)[mapping], indices, process=False, visual=trimesh.visual.TextureVisuals(uv=flipped, material=material))
        mesh.export(OUT / f"lod{lod}.glb")
        Image.fromarray(fear).save(OUT / f"lod{lod}.fear.png")
        # Same axes and unit height as surface_transfer.paint.
        scan = space(points)[:, [2, 1, 0]] * [1, 1, -1]
        scan[:, 1] -= scan[:, 1].min()
        np.savez(OUT / f"lod{lod}.pieces.npz", points=scan / scan[:, 1].max(), part=part)
        print(lod, len(faces), "triangles", calm.shape, "helmet top", round(float(points[:, 1].min())))


if __name__ == "__main__":
    main()
