"""Unwrap the sculpted body and draw every piece from its own shape, with baked ambient shade.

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
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
import trimesh
import xatlas

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sculpt import FACE_D, MID, brim_y, DOME_D, DOME_RX, DOME_RD, sculpt, space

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
WIDTH = 1024
SIZE = [1536, 512, 256]
# Vertices round the skull per map size.
FACE_TURNS = {1536: 23, 512: 9, 256: 6}
# Cloth and what is sewn or strapped to it. Far tiers take the paint of the whole group.
GROUPS = {
    "jacket": ("jacket", "strap", "chest", "belt", "buckle", "clip", "ring", "pouch"),
    "collar": ("collar",),
    "sleeve": ("sleeve", "patch"),
    "leg": ("leg", "pad", "pocket", "flap"),
}

ARMS = ("sleeve", "patch", "glove", "guard")
SKIN = np.array((236.0, 160, 114))
OCHRE = np.array((196.0, 122, 34))
ORANGE = np.array((190.0, 86, 28))
RED = np.array((164.0, 27, 24))
LEATHER = np.array((62.0, 48, 40))
YELLOW = np.array((232.0, 204, 40))
SILVER = np.array((188.0, 188, 180))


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


def folds(where, part):
    """Light on soft creases that run round a limb: lit from above, dark below."""
    x, y, d = where.T
    # Creases gather at the joints and cuffs.
    near = {
        "sleeve": lambda: 0.45 + bump(y, 600, 60) + 0.8 * bump(y, 720, 40),
        "leg": lambda: 0.35 + bump(y, 1190, 50) + bump(y, 1330, 60) + 0.5 * bump(y, 960, 50),
        "jacket": lambda: 0.35 + 0.5 * bump(y, 770, 50) + 0.4 * bump(y, 640, 40),
    }.get(part, lambda: 0.3 + 0 * y)()

    def height(shift):
        q = where + [0, shift, 0]
        q = q + 16 * np.column_stack([noise(q, 70, 21), noise(q, 60, 22), noise(q, 70, 23)])
        big = 1 - np.abs(2 * noise(q * [1, 2.6, 1], 74, 24) - 1)
        return big**2 + 0.45 * (1 - np.abs(2 * noise(q * [1, 2.8, 1], 36, 25) - 1)) ** 2

    light = np.clip((height(5) - height(-5)) * 2.2, -1, 1)
    return 1 + light * 0.34 * np.clip(near, 0, 1.2)


def bump(v, at, width):
    return np.exp(-(((v - at) / width) ** 2))


def thread(colour, distance, along, pitch=15, width=2.3):
    """A stitched line where `distance` is zero, with its shaded groove."""
    colour[np.abs(distance) < width * 2.4] *= 0.8
    on = (np.abs(distance) < width) & ((along % pitch) < pitch * 0.62)
    colour[on] = (222, 164, 82)


def strip(colour, y, top, height):
    """Reflective band sewn on: thin yellow edges, silver middle with a worn sheen."""
    t = (y - top) / height
    colour[(np.abs(t + 0.05) < 0.05) | (np.abs(t - 1.06) < 0.06)] *= 0.72
    band(colour, y, top, height)
    colour[(np.abs(t - 0.2) < 0.03) | (np.abs(t - 0.8) < 0.03)] *= 0.8


def lettering():
    """FD patch on the back, 260 x 180 pixels."""
    k = 4
    image = Image.new("L", (260 * k, 180 * k), 0)
    draw = ImageDraw.Draw(image)
    bar = lambda x, y, w, h: draw.rectangle([x * k, y * k, (x + w) * k, (y + h) * k], fill=255)
    for box in ((52, 42, 22, 96), (44, 42, 78, 20), (44, 122, 42, 16), (52, 80, 56, 18), (104, 42, 18, 32)):
        bar(*box)
    draw.polygon([(a * k, b * k) for a, b in ((140, 42), (192, 42), (216, 62), (216, 118), (192, 138), (140, 138))], fill=255)
    draw.polygon([(a * k, b * k) for a, b in ((168, 62), (184, 62), (194, 72), (194, 108), (184, 118), (168, 118))], fill=0)
    return np.asarray(image.resize((260, 180), Image.Resampling.LANCZOS)) / 255.0


LETTERS = lettering()


def fabric(part, where, local):
    """Turnout cloth and its sewn trim."""
    x, y, d = where.T
    side = np.abs(x - MID)
    front = d > 0
    colour = np.tile(OCHRE, (len(where), 1))
    a, b = local.T
    if part == "sleeve":
        t = np.clip((y - 606) / 16, 0, 1)[:, None]
        colour = OCHRE * (1 - t) + ORANGE * 1.08 * t
    colour *= folds(where, part)[:, None]
    if part == "jacket":
        # Placket with a double seam, yoke and side seams.
        placket = front & (y > 470)
        colour[placket & (side < 38)] *= 1.05
        colour[placket & (side > 38) & (side < 44)] *= 0.66
        for at in (30,):
            rows = placket.copy()
            sub = colour[rows]
            thread(sub, side[rows] - at, y[rows])
            colour[rows] = sub
        thread(colour, y - 452 - (side - 90) * 0.18 + 1e3 * (side < 60), x)
        # Dark red knit in the open throat, edged by the open zip.
        throat = front & (side < (500 - y) * 0.62) & (y < 500)
        colour[throat] = np.array((112.0, 26, 30)) * (0.8 + 0.3 * (np.sin(x[throat] * 0.8) > 0))[:, None]
        zip_ = front & (np.abs(side - (502 - y) * 0.62) < 4) & (y < 504)
        colour[zip_] = (150.0, 140, 124)
        off = ~(front & (side < 44))
        for top, tall in ((610, 48), (846, 40)):
            rows = off | (top > 700)
            sub = colour[rows]
            strip(sub, y[rows], top, tall)
            colour[rows] = sub
        thread(colour, y - 893, x)
        # Letter patch on the back.
        u, v = 130 - (x - MID) * 1.32, (y - 470) * 1.32
        back = ~front & (u > 8) & (u < 252) & (v > 22) & (v < 160)
        if back.any():
            ink = map_coordinates(LETTERS, [v[back], u[back]], order=1)[:, None]
            colour[back] = colour[back] * (1 - ink) + np.array((232.0, 206, 150)) * ink
    elif part == "leg":
        strip(colour, y, 1222, 62)
        thread(colour, y - 1362, x)
        thread(colour, np.where(side > 118, d + 4, 99), y)
        # The fly.
        fly = front & (side < 40) & (y < 880)
        colour[fly] *= 0.9
    elif part == "sleeve":
        # Distance down the arm, which leans outwards.
        run = y + (MID - side - 300) * -0.32
        strip(colour, run, 566, 46)
        strip(colour, run, 690, 34)
        thread(colour, run - 758, x + d)
    elif part == "collar":
        colour *= 1.04
        colour[b > 0.9] *= 1.12
        thread(colour, (1 - np.abs(a)) * 260 - 12, y)
        thread(colour, (b - 0.8) * 40, a * 420)
        inside = np.hypot((x - MID) / 118, d / 80) < 0.98
        colour[inside & (y > 356)] *= 0.72
    elif part in ("pocket", "flap"):
        rim = np.maximum(np.abs(a), np.abs(b))
        thread(colour, (rim - 0.84) * 45, x + y)
        colour[rim > 0.985] *= 0.72
        if part == "flap":
            snap = np.hypot(a * 40, (b - 0.3) * 23)
            colour[snap < 7] = (92, 78, 62)
            colour[snap < 4] = (150, 136, 112)
        else:
            colour[np.abs(a) < 0.05] *= 0.8
    elif part in ("pad", "patch"):
        rim = np.maximum(np.abs(a), np.abs(b))
        worn = noise(where, 26, 9)[:, None]
        colour = np.array((70.0, 56, 46)) * (0.72 + 0.4 * worn) + np.array((60.0, 34, 12)) * np.clip(worn - 0.62, 0, 1) * 2.2
        colour[(rim > 0.76) & (rim < 0.8)] *= 0.6
        on = (rim > 0.79) & (rim < 0.86) & (((x * 0.7 + y) % 15) < 9)
        colour[on] = (168, 122, 72)
        colour[rim > 0.97] *= 0.7
    # Weave, soot and rubbed edges.
    weave = (noise(where, 4.5, 5) - 0.5) * 0.12 + (noise(where, 40, 6) - 0.5) * 0.16
    colour *= 1 + weave[:, None]
    soot = np.clip(noise(where, 55, 12) - 0.6, 0, 1) * 1.5 * (0.5 + 0.5 * bump(y, 1380, 120) + 0.4 * bump(y, 1000, 90))
    colour = colour * (1 - soot[:, None]) + np.array((74.0, 50, 32)) * soot[:, None]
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
        rx, ry = (29, 27) if not fear else (29, 29)
        oval(draw, cx, cy - 2, rx + 3, ry + 3, (92, 48, 32))
        oval(draw, cx, cy + 1, rx, ry, (252, 246, 236))
        ix, iy, ir = cx - side * 5, cy + 3, 19 if not fear else 17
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
            inner, outer = (MID + side * 17, 214), (MID + side * 80, 229)
        middle = (MID + side * 50, 215 if not fear else 213)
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
    for x, y, rx, ry, a in ((446, 304, 9, 14, 0.62), (451, 312, 7, 8, 0.55), (441, 296, 5, 6, 0.5)):
        blush(x, y, rx, ry, (92, 68, 54), a)
    return np.asarray(image.resize((WIDTH, 460), Image.Resampling.LANCZOS)).astype(np.float32)


def draw_shield():
    """Black leather plate with a stitched rim and the station number."""
    k = 4
    image = Image.new("RGB", (WIDTH * k, 230 * k), (48, 37, 32))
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


def drawn(part, where, normal, local, face, plate):
    """Colour of the parts that come from their shape rather than a painting."""
    x, y, d = where.T
    out = np.zeros((len(where), 3))
    a, b = local.T
    grain = noise(where, 9) - 0.5
    if part == "face":
        out[:] = SKIN
        # The drawn face melts into plain skin towards the ears.
        blend = np.clip((d - 14) / 34, 0, 1)
        blend = (blend * blend * (3 - 2 * blend))[:, None]
        out = out * (1 - blend) + sample(face, x, np.minimum(y, 459)) * blend
        # Shade under the brim.
        out *= np.clip(1 - np.clip((215 - y) / 70, 0, 1) * 0.28, 0, 1)[:, None]
    elif part in ("neck", "ear"):
        out[:] = SKIN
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
        worn = noise(where, 20, 14)[:, None]
        out *= 0.86 + 0.3 * worn
        # The plate's sides are plain leather.
        out[normal[:, 2] < 0.3] = (40, 31, 27)
    elif part in ("dome", "comb"):
        out[:] = RED * (1 + 0.1 * grain[:, None])
        angle = np.arctan2((x - MID) / DOME_RX, (d - DOME_D) / DOME_RD)
        if part == "dome":
            # Height over the tilted brim.
            k = brim_y(-20) - (d + 20) * 0.25 * 0.55 - y
            sides = abs(angle) > 0.66
            colour = out[sides]
            band(colour, k[sides], 38, 46)
            out[sides] = colour
            rib = np.abs(((angle + np.pi / 6) % (np.pi / 3)) - np.pi / 6)
            out[(rib < 0.035) & (k > 4)] *= 0.66
            out[(rib >= 0.035) & (rib < 0.075) & (k > 4)] *= 1.2
            out[k < 12] *= 0.62
            out *= (0.9 + 0.2 * np.clip((k - 30) / 140, 0, 1))[:, None]
        else:
            out *= 1.06
        # Chips and soot on the lacquer.
        chip = noise(where * [1, 0.5, 1], 7, 15) * noise(where, 30, 16)
        out[chip > 0.58] = out[chip > 0.58] * 0.55 + np.array((52.0, 34, 28)) * 0.3
        out *= (0.86 + 0.26 * noise(where, 44, 17))[:, None]
    elif part == "brim":
        r = np.hypot((x - MID) / 196, (d + 20) / 196)
        under = y > brim_y(d) + 7
        out[:] = RED * (1 + 0.12 * grain[:, None])
        out[(r > 0.985) & ~under] *= 1.22
        out[(r > 0.9) & (r < 0.93) & ~under] *= 0.72
        out[under & (r < 0.95)] = RED * 0.42
        chip = noise(where, 6, 15) * noise(where, 26, 18)
        out[chip > 0.5] *= 0.62
    elif part in ("glove", "guard"):
        # His left glove's coordinates; the right one mirrors them.
        u = MID - np.abs(x - MID)
        out[:] = LEATHER * (0.7 + 0.42 * noise(where, 16, 7))[:, None]
        if part == "glove":
            # Finger joints, the seam round the palm and a ribbed wrist.
            for at in (888, 913):
                out[(y > 862) & (np.abs(y - at + (u - 165) * 0.1) < 2)] *= 0.5
            out[(d > 0) & (np.abs(y - 856 + (u - 165) * 0.12) < 2.5)] *= 0.55
            pads = (d > 4) & (np.abs(y - 872 + (u - 165) * 0.12) < 9)
            out[pads] *= 1.4
            wrist = y < 770
            out[wrist] = np.array((44.0, 37, 35)) * (0.8 + 0.35 * (np.sin(y[wrist] * 0.75) > 0))[:, None]
            out[np.abs(y - 771) < 2.5] = (96, 74, 52)
            out[(d < -12) & (y > 780)] *= 0.86
        elif part == "guard":
            rim = np.maximum(np.abs(a), np.abs(b))
            out *= 1.3
            out[(rim > 0.74) & (rim < 0.83)] = (150, 108, 66)
            out[rim > 0.97] *= 0.6
    elif part == "boot":
        u = MID - np.abs(x - MID)
        worn = noise(where, 30, 8)
        out[:] = np.array((70.0, 50, 38)) * (0.7 + 0.5 * worn)[:, None]
        # Rubbed toe cap behind its seam.
        toe = (d > 104) & (y > 1400)
        rub = (np.clip(worn * 1.3 - 0.35, 0, 1) * toe)[:, None]
        out = out * (1 - rub) + np.array((146.0, 104, 70)) * rub
        thread(out, np.where(y > 1404, d - 102, 99), x)
        thread(out, np.where(y > 1396, d + 58, 99), y)
        thread(out, np.where(y > 1420, y - 1450, 99), x + d)
        tongue = (d > 30) & (d < 100) & (np.abs(u - 342) < 30) & (y < 1440)
        out[tongue] = np.array((46.0, 34, 28))
        lace = tongue & (((d % 17) < 6) | (np.abs(np.abs(u - 342) - ((d % 17) - 3) * 1.6) < 2))
        out[lace] = (126, 98, 70)
        eyelet = np.hypot((d % 17) - 3, np.abs(u - 342) - 31) < 3.4
        out[eyelet & (d > 30) & (d < 100) & (y < 1440)] = (170, 150, 120)
        out[y < 1366] = (40, 31, 27)
    elif part == "sole":
        lug = np.sin(np.arctan2(x - np.where(x < MID, 346, 2 * MID - 346), (d - 35) / 2) * 13) > -0.2
        out[:] = np.array((66.0, 52, 42)) * np.where(lug | (y < 1468), 1.05, 0.42)[:, None]
        out *= (0.75 + 0.5 * noise(where, 18, 19))[:, None]
        out[(y > 1464) & (y < 1469)] *= 0.55
        out[y < 1459] = (96, 72, 52)
    elif part in ("strap", "chest", "belt"):
        web = 0.86 + 0.22 * (np.sin((y if part == "strap" else x + d) * 1.25) > 0)
        out[:] = np.array((48.0, 44, 44)) * web[:, None]
        edge = np.abs(a) if part == "strap" else np.abs(b)
        if part == "belt":
            edge = np.abs(y - 716) / 22
        out[edge > 0.86] = (34, 31, 32)
        out[(edge > 0.66) & (edge < 0.74) & (((y + x) % 8) < 5)] = (92, 84, 78)
        if part == "strap":
            # Slider and keeper loops.
            for at in (520, 664):
                out[np.abs(y - at) < 9] = (74, 70, 70)
                out[np.abs(y - at) < 3] = (30, 28, 28)
        if part == "belt":
            turn = np.arctan2(x - MID, d)
            loop = np.abs((turn + np.pi / 9) % (2 * np.pi / 9) - np.pi / 9) < 0.045
            out[loop & (np.abs(x - MID) > 50)] = (86, 62, 44)
            hole = front_of(d) & (np.abs(np.abs(x - MID) - 62) < 3) & (np.abs(y - 716) < 3)
            out[hole] = (16, 14, 14)
    elif part == "lamp":
        across = x - (MID - 98)
        r = np.hypot(across, y - 585)
        out[:] = (40, 37, 37)
        glass = r < 34
        turn = np.arctan2(y - 585, across)
        out[glass] = np.array((176.0, 184, 188)) * (0.8 + 0.3 * (np.cos(turn[glass] * 8) > 0))[:, None]
        out[(r > 31) & (r < 37)] = (118, 116, 114)
        out[r < 13] = (222, 232, 234)
        out[(r > 11) & (r < 14)] = (110, 118, 122)
        out[np.hypot(across + 12, y - 572) < 6] = (255, 255, 255)
        out[normal[:, 2] < 0.4] = (44, 40, 40)
    elif part == "torch":
        out[:] = (222, 196, 34)
        out *= (0.8 + 0.3 * noise(where, 18, 20))[:, None]
        out[y > 664] *= 0.8
    elif part in ("radio", "pouch"):
        out[:] = (46, 43, 44)
        across = np.abs(x - MID) - 100
        face_on = normal[:, 2] > 0.6
        if part == "radio":
            grille = face_on & (np.abs(across) < 18) & (y > 492) & (y < 526) & ((y % 8) < 3.5)
            out[grille] = (16, 15, 16)
            out[face_on & (np.abs(across) < 18) & (np.abs(y - 470) < 11)] = (78, 84, 82)
            out[face_on & (np.abs(across) < 15) & (np.abs(y - 470) < 8)] = (34, 40, 40)
        elif part == "pouch":
            rim = np.maximum(np.abs(across) / 25, np.abs(y - 628) / 40)
            out[face_on & (rim > 0.74) & (rim < 0.8)] = (92, 84, 78)
            out[face_on & (np.abs(y - 610) < 3)] = (24, 22, 23)
    elif part == "buckle":
        # A square steel frame, its prong and the webbing behind.
        out[:] = (46, 42, 42)
        rim = np.maximum(np.abs(a), np.abs(b))
        out[rim > 0.66] = (178, 176, 170)
        out[rim > 0.95] = (112, 110, 106)
        out[(np.abs(b) < 0.13) & (a > -0.2)] = (196, 194, 188)
        out[(rim > 0.62) & (rim < 0.68)] = (24, 22, 22)
    elif part == "clip":
        # Side-release buckle.
        out[:] = (72, 70, 72)
        out[np.abs(np.abs(a) - 0.48) < 0.05] = (26, 25, 26)
        out[(np.abs(a) < 0.4) & (np.abs(b) < 0.4)] = (92, 90, 92)
        out[np.maximum(np.abs(a), np.abs(b)) > 0.96] = (40, 38, 40)
    elif part == "rivet":
        out[:] = (58, 52, 48)
        out[abs(normal[:, 0]) > 0.8] = (146, 138, 126)
    elif part == "ring":
        out[:] = (196, 198, 200)
    out += grain[:, None] * 9
    return np.clip(out, 0, 255)


def front_of(d):
    return d > 0


def shade(points, faces, where, facing, views=72, size=640):
    """Share of the sky each texel sees, from depth maps all around."""
    k = np.arange(views) + 0.5
    # Mostly from above, some bounce from the ground.
    up = 1 - 1.55 * k / views
    turn = np.pi * (1 + 5**0.5) * k
    open_, total = np.zeros(len(where)), np.zeros(len(where))
    middle, scale = points.mean(0), size * 0.92 / np.ptp(points, axis=0).max()
    for h, a in zip(up, turn):
        axis = np.array([np.sin(a) * np.sqrt(1 - h * h), -h, np.cos(a) * np.sqrt(1 - h * h)])
        right = np.cross([0, 1, 0], axis)
        right /= np.linalg.norm(right)
        frame = np.stack([right, np.cross(axis, right), axis])
        place = lambda p: (p - middle) @ frame.T * [scale, scale, 1] + [size / 2, size / 2, 0]
        _, depth, _ = raster(place(points)[faces], size, size)
        at = place(where + facing * 2.5)
        weight = np.clip(facing @ axis, 0, 1)
        seen = map_coordinates(depth, [at[:, 1] - 0.5, at[:, 0] - 0.5], order=0) - at[:, 2] < 3
        open_ += weight * seen
        total += weight
    return open_ / np.maximum(total, 1e-6)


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
    gain = np.select(
        [part == "face", part == "shield", np.isin(part, ["jacket", "collar", "sleeve"]), np.isin(part, ["hair", "brim", "neck", "knit", "comb", "sole", "ear"]),
         np.isin(part, ["lamp", "buckle", "clip", "guard", "radio"])],
        [2.05, 1.9, 1.2, 0.72, 1.4],
        1.0,
    )
    if size < 300:
        gain[part == "face"], gain[part == "shield"] = 2.6, 2.8
    offset = {k: i * 5000.0 for i, k in enumerate(np.unique(part))}
    # Unroll the head from the nape: one chart, no seam across his cheeks.
    flat = points.copy()
    head = np.flatnonzero(part == "face")
    turn = np.arctan2(points[head, 0] - MID, points[head, 2] - FACE_D)
    grid = head[:-1].reshape(-1, FACE_TURNS[size])
    # The hidden back of the skull needs few pixels.
    turn = np.sign(turn) * np.where(np.abs(turn) < 1.5, np.abs(turn), 1.5 + (np.abs(turn) - 1.5) * 0.3)
    flat[head, 0], flat[head, 2] = MID + turn * 95, 0
    flat[grid[:, 0], 0], flat[grid[:, -1], 0] = MID - 190, MID + 190
    # The chin's underside hangs below the lowest ring.
    flat[head[-1]] = MID, points[head, 1].max() + 40, 0
    spaced = flat * gain[:, None] + [[offset[k], 0, 0] for k in part]
    atlas.add_mesh(spaced.astype(np.float32), faces.astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 9 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 9 if size > 1000 else 3, True
    atlas.generate(charts, pack)
    mapping, indices, uv = atlas[0]
    return mapping, indices, uv


def bake(lod, faces_art, plate, near=None):
    points, faces, part, local = sculpt(lod)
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
    across = (local[corner] * weight).sum(1)
    colour, fear = np.zeros((len(where), 3)), np.zeros((len(where), 3))
    # Hang the arms clear of the jacket, as the rig does.
    clear = lambda p, k: p + np.column_stack([np.where(np.isin(k, ARMS), 52 * np.sign(p[:, 0] - MID), 0), np.zeros((len(p), 2))])
    light = shade(clear(points, part), faces, clear(where, owner), facing)
    light = (0.42 + 0.62 * np.clip(light * 1.12, 0, 1) ** 0.9)[:, None]
    # Shade on skin and warm cloth stays saturated.
    light = light ** [0.86, 1.03, 1.12]
    for k in np.unique(owner):
        rows = owner == k
        cloth = any(k in group for group in GROUPS.values())
        if near is not None and k in GROUPS:
            known = np.isin(near[2], GROUPS[k])
            _, at = cKDTree(np.hstack([near[0], near[1] * 25])[known]).query(np.hstack([where, facing * 25])[rows], k=8 if lod == 1 else 24)
            colour[rows] = fear[rows] = near[3][known][at].mean(1)
        elif cloth and k in ("jacket", "collar", "sleeve", "leg", "pocket", "flap", "pad", "patch"):
            colour[rows] = fear[rows] = fabric(k, where[rows], across[rows]) * light[rows]
        else:
            soft = 0.55 + 0.45 * light[rows] if k == "face" else light[rows]
            colour[rows] = drawn(k, where[rows], facing[rows], across[rows], faces_art[0], plate) * soft
            fear[rows] = colour[rows]
            if k == "face":
                fear[rows] = drawn(k, where[rows], facing[rows], across[rows], faces_art[1], plate) * soft
    calm = colour
    surface = (where, facing, owner, calm)
    return points, faces, part, mapping, indices, uv, spread(calm, used, size), spread(fear, used, size), surface


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    art, plate = (draw_face(False), draw_face(True)), draw_shield()
    near = None
    for lod in range(3):
        points, faces, part, mapping, indices, uv, calm, fear, surface = bake(lod, art, plate, near)
        near = near or surface
        material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(calm), metallicFactor=0)
        flipped = np.column_stack([uv[:, 0], 1 - uv[:, 1]])
        mesh = trimesh.Trimesh(space(points, part)[mapping], indices, process=False, visual=trimesh.visual.TextureVisuals(uv=flipped, material=material))
        mesh.export(OUT / f"lod{lod}.glb")
        Image.fromarray(fear).save(OUT / f"lod{lod}.fear.png")
        # Same axes and unit height as surface_transfer.paint.
        scan = space(points, part)[:, [2, 1, 0]] * [1, 1, -1]
        scan[:, 1] -= scan[:, 1].min()
        np.savez(OUT / f"lod{lod}.pieces.npz", points=scan / scan[:, 1].max(), part=part)
        print(lod, len(faces), "triangles", calm.shape, "helmet top", round(float(points[:, 1].min())))


if __name__ == "__main__":
    main()
