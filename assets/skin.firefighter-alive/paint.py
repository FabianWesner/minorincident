"""Unwrap the sculpted body and draw every piece from its own shape, with baked ambient shade.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.firefighter-alive/paint.py

Writes lod0..2.glb (with the calm face) and lod0..2.fear.png (the same map with the frightened
face) where tools/blender/figures/reconstruction.py looks for a matched scan. finish.py pairs them.
lod0..2.skin.png marks his bare skin: only that rots when he turns.
"""

from pathlib import Path
import importlib.util
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from numba import njit
from scipy.ndimage import binary_dilation, binary_erosion, distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
import trimesh
import xatlas

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from sculpt import FACE_D, LEG, MID, brim_y, DOME_D, DOME_RX, DOME_RD, sculpt, space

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
FACE_TURNS = {1536: 17, 512: 8, 256: 6}
# Cloth and what is sewn or strapped to it. Far tiers take the paint of the whole group.
GROUPS = {
    "jacket": ("jacket", "strap", "chest", "belt", "buckle", "clip", "ring", "pouch", "torch"),
    "collar": ("collar",),
    "sleeve": ("sleeve", "patch"),
    "leg": ("leg", "pad", "pocket", "flap"),
}

ARMS = ("sleeve", "patch", "glove", "guard")
SKIN = np.array((236.0, 160, 114))
OCHRE = np.array((186.0, 111, 28))
ORANGE = np.array((186.0, 78, 26))
RED = np.array((142.0, 22, 20))
LEATHER = np.array((62.0, 48, 40))
YELLOW = np.array((216.0, 180, 22))
SILVER = np.array((168.0, 168, 162))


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


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Painting:
    """One of the four paintings the body was traced from, read piece by piece."""

    def __init__(self, name):
        self.rgb = np.asarray(Image.open(HERE / "paint" / f"{name}.webp").convert("RGB")).astype(float)
        r, g, b = self.rgb.transpose(2, 0, 1)
        self.solid = self.rgb.min(2) < 225
        cloth = (r > g * 1.35) & (g > b * 1.25) & (r > 125) & (b < 88) & (r - b > 82)
        # Its sewn bands sit elsewhere: ours are drawn on, so the painted ones are filled in.
        bands = binary_dilation((g > 170) & (b < 120) | (abs(r - g) < 22) & (abs(g - b) < 22) & (r > 128) & self.solid, iterations=9)
        self.cloth = self.filled(cloth & ~bands, 5)
        leather = self.solid & (r - b < 72) & (r < 190) & ~((g > 170) & (b < 120))
        self.leather = self.filled(leather, 4)

    def filled(self, keep, inset):
        """Everything outside `keep` takes its nearest colour, eased so no streaks show."""
        core = binary_erosion(keep, iterations=inset)
        near = distance_transform_edt(~core, return_distances=False, return_indices=True)
        full = self.rgb[tuple(near)]
        far = np.clip(distance_transform_edt(~core) / 10, 0, 1)[:, :, None]
        return full * (1 - far) + gaussian_filter(full, (9, 9, 0)) * far

    def read(self, layer, x, y):
        return sample(getattr(self, layer), x, y)


def tint(colour, towards, mean):
    """Shift painted cloth to the target's dye, keeping its folds."""
    return colour * (np.asarray(towards) / np.asarray(mean))


class Paintings:
    def __init__(self):
        self.front, self.back, self.right, self.left = (Painting(n) for n in ("front", "back", "right", "left"))
        # A plain stretch of trouser back: the cloth of everything the paintings hide under gear.
        tile = self.back.rgb[1030:1180, 325:445]
        self.tile = np.clip(tile.mean(2) / gaussian_filter(tile.mean(2), 45), 0.6, 1.4) ** 0.75
        self.runs = {n: self.outline(getattr(self, n)) for n in ("front", "back", "right", "left")}

    def outline(self, view):
        """Left and right edge of each leg, row by row. The side views hold one."""
        rows = np.arange(850, 1392)
        out = []
        for lo, hi in ((0, 512), (512, 1024), (0, 1024)):
            part = view.solid[850:1392, lo:hi]
            first, last = part.argmax(1), part.shape[1] - 1 - part[:, ::-1].argmax(1)
            out.append([gaussian_filter(v.astype(float) + lo, 3) for v in (first, last)])
        return rows, out

    def weave(self, u, v):
        """Folded cloth around 1, mirrored without seams."""
        h, w = self.tile.shape
        fold = lambda p, n: np.abs((p + n) % (2 * n) - n) * (n - 1) / n
        return map_coordinates(self.tile, [fold(v, h), fold(u, w)], order=1)

    def draped(self, where, facing):
        """`weave` laid on from the three axes."""
        x, y, d = where.T
        w = np.abs(facing) ** 3 + 1e-6
        w /= w.sum(1, keepdims=True)
        return w[:, 0] * self.weave(d * 1.0 + 40, y) + w[:, 1] * self.weave(x, d) + w[:, 2] * self.weave(x + 17 * (d > 0), y)

    def blend(self, facing, x):
        """Weights of the front, back and side picture. The inner side of a limb has no picture."""
        out = facing[:, 0] * np.sign(x - MID)
        w = np.column_stack([np.clip(facing[:, 2], 0, 1) ** 2 + 1e-3, np.clip(-facing[:, 2], 0, 1) ** 2 + 1e-3, 1.6 * np.clip(out, 0, 1) ** 3])
        return w

    def legs(self, where, facing, layer):
        x, y, d = where.T
        y = np.clip(y, 862, 1384)
        rows = np.array(LEG[1:])[::-1]
        left, right, half, middle = (np.interp(y, rows[:, 0], rows[:, k]) for k in (1, 2, 3, 4))
        mirrored = x > MID
        across = np.clip((np.where(mirrored, 2 * MID - x, x) - left) / (right - left), 0.04, 0.95)
        along = np.clip((d - middle) / half, -0.93, 0.93)
        w = self.blend(facing, x)
        # In the side views a hand hangs over the thigh.
        w[:, 2] *= smooth(925, 950, y) + (y < 950) * smooth(-0.15, 0.1, along)
        total = np.zeros((len(x), 3))
        for k, name in enumerate(("front", "back", "side")):
            for side in (0, 1):
                rows_ = mirrored == bool(side)
                view = name if k < 2 else ("right", "left")[side]
                ys, runs = self.runs[view]
                a, b = runs[2] if k == 2 else runs[side if k == 0 else 1 - side]
                a, b = np.interp(y[rows_], ys, a), np.interp(y[rows_], ys, b)
                if k == 2:
                    t = (along[rows_] * (1 if side == 0 else -1) + 1) / 2
                else:
                    t = across[rows_] if (side == 0) == (k == 0) else 1 - across[rows_]
                total[rows_] += w[rows_, k, None] * getattr(self, view).read(layer, a + (b - a) * t, y[rows_])
        return total / w.sum(1, keepdims=True)

    def sleeves(self, where, facing):
        x, y, d = where.T
        w = self.blend(facing, x)
        ys = [430, 470, 550, 650, 740, 770]
        middle, half = np.interp(y, ys, [448, 440, 436, 410, 400, 400]), np.interp(y, ys, [50, 60, 64, 54, 57, 57])
        along = np.clip((d + 7) / 64, -0.9, 0.9)
        total = np.zeros((len(x), 3))
        for k, at in enumerate((x, 2 * MID - x)):
            total += w[:, k, None] * (self.front if k == 0 else self.back).read("cloth", at, y)
        right = self.right.read("cloth", middle + along * half, y)
        left = self.left.read("cloth", 1024 - middle - along * half, y)
        total += w[:, 2, None] * np.where((x < MID)[:, None], right, left)
        return total / w.sum(1, keepdims=True)

    def boots(self, where, facing):
        x, y, d = where.T
        y = np.maximum(y, 1386)
        ahead = np.clip((d + 121) / 311, 0.02, 0.98)
        side = np.where((x < MID)[:, None], self.right.read("leather", 387 + ahead * 250, y), self.left.read("leather", 1024 - 387 - ahead * 250, y))
        front = self.front.read("leather", np.where(x < MID, x - 14, x + 14), y)
        back = self.back.read("leather", np.where(x < MID, 2 * MID - x - 6, 2 * MID - x + 6), y)
        w = np.column_stack([np.clip(facing[:, 2], 0, 1) ** 2, np.clip(-facing[:, 2], 0, 1) ** 2, np.abs(facing[:, 0]) ** 2 + 0.25 * np.clip(-facing[:, 1], 0, 1) + 1e-3])
        return (w[:, :1] * front + w[:, 1:2] * back + w[:, 2:] * side) / w.sum(1, keepdims=True)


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
    """FD in cut reflective letters, 260 x 180 pixels."""
    k = 4
    image = Image.new("L", (260 * k, 180 * k), 0)
    draw = ImageDraw.Draw(image)
    bar = lambda x, y, w, h: draw.rectangle([x * k, y * k, (x + w) * k, (y + h) * k], fill=255)
    for box in ((52, 42, 24, 96), (44, 42, 78, 22), (44, 120, 42, 18), (52, 80, 56, 20), (102, 42, 20, 34)):
        bar(*box)
    draw.polygon([(a * k, b * k) for a, b in ((140, 42), (192, 42), (218, 62), (218, 118), (192, 138), (140, 138))], fill=255)
    draw.polygon([(a * k, b * k) for a, b in ((166, 64), (184, 64), (194, 74), (194, 106), (184, 116), (166, 116))], fill=0)
    return np.asarray(image.resize((260, 180), Image.Resampling.LANCZOS)) / 255.0


LETTERS = lettering()
PAINTED = None
LOD = 0


def fabric(part, where, local, facing):
    """Turnout cloth and its sewn trim. The folds are those of the four paintings."""
    x, y, d = where.T
    side = np.abs(x - MID)
    front = d > 0
    a, b = local.T
    if part in ("leg", "pocket", "flap", "pad"):
        colour = PAINTED.legs(where, facing, "leather" if part == "pad" else "cloth")
        if part == "pad":
            colour = np.array((66.0, 53, 45)) * (0.55 + 0.45 * colour.mean(1, keepdims=True) / 84)
        else:
            colour = tint(colour, OCHRE, (181, 95, 30))
    elif part == "sleeve":
        t = smooth(626, 634, y + (MID - side - 300) * -0.32)[:, None]
        colour = tint(PAINTED.sleeves(where, facing), OCHRE * (1 - t) + ORANGE * 1.06 * t, (185, 96, 30))
    else:
        colour = OCHRE * PAINTED.draped(where, facing)[:, None]
    if part in ("leg", "sleeve", "pocket", "flap", "jacket"):
        # Heavier cloth: folds read from the game camera.
        value = colour.mean(1, keepdims=True)
        fold = np.clip(value / value.mean(), 0.6, 1.3)
        # One even dye: creases darken it, they never stain it brown.
        dye = OCHRE
        if part == "sleeve":
            dye = OCHRE * (1 - t) + ORANGE * 1.06 * t
        even = dye * fold ** [0.62, 0.74, 0.84]
        colour = (0.2 * colour * fold**0.3 + 0.8 * even) * (0.92 if part == "leg" else 0.97)
    elif part == "pad":
        scuff = np.clip(noise(where, 34, 21) - 0.42, 0, 1)[:, None] * 1.1
        colour = colour * (1 - scuff) + np.array((122.0, 82, 54)) * scuff
    if part == "jacket":
        # Deeper creases where the belt gathers the coat.
        gather = np.sin(np.arctan2(x - MID, d) * 19 + 2 * noise(where, 60, 31)) * (bump(y, 700, 22) + bump(y, 792, 26))
        colour *= (1 + 0.1 * gather)[:, None]
        # Placket with a double seam.
        placket = front & (y > 476)
        colour[placket & (side < 38)] *= 1.05
        colour[placket & (side > 38) & (side < 43)] *= 0.62
        sub = colour[placket]
        thread(sub, side[placket] - 31, y[placket])
        colour[placket] = sub
        # Yoke, side seams and the armhole.
        thread(colour, np.where(side > 60, y - 470 - (side - 90) * 0.18, 99), x)
        thread(colour, np.where(y > 480, d - 4, 99), y)
        # Dark red knit in the open throat, edged by the open zip.
        throat = front & (side < (506 - y) * 0.62) & (y < 506)
        colour[throat] = np.array((104.0, 24, 28)) * (0.8 + 0.3 * (np.sin(x[throat] * 0.8) > 0))[:, None]
        edge = np.abs(side - (508 - y) * 0.62)
        zip_ = front & (edge < 5.5) & (y < 510)
        colour[zip_] = np.where((y[zip_] % 7 < 3.5)[:, None], (176.0, 168, 150), (52.0, 44, 40))
        off = ~(front & (side < 43))
        for top, tall in ((622, 56), (806, 38)):
            rows = off | (top > 700)
            sub = colour[rows]
            strip(sub, y[rows], top, tall)
            colour[rows] = sub
        thread(colour, y - 853, x)
    elif part == "leg":
        # Three darts of stitches down the seams, a turned-up hem.
        strip(colour, y + 0.03 * (x - MID), 1206, 62)
        colour[np.abs(y - 1353) < 2.2] *= 0.6
    elif part == "sleeve":
        # Distance down the arm, which leans outwards.
        run = y + (MID - side - 300) * -0.32
        strip(colour, run, 572, 48)
        strip(colour, run, 684, 34)
        colour[np.abs(run - 742) < 2.2] *= 0.6
        thread(colour, run - 749, x + d)
    elif part == "collar":
        colour *= 1.04
        thread(colour, (1 - np.abs(a)) * 260 - 13, y)
        thread(colour, (b - 0.72) * 46, a * 420)
        inside = np.hypot((x - MID) / 120, d / 82) < 0.98
        colour[inside & (y > 356)] *= 0.72
    elif part in ("pocket", "flap"):
        rim = np.maximum(np.abs(a), np.abs(b))
        thread(colour, (rim - 0.84) * 45, x + y)
        colour[rim > 0.985] *= 0.72
        if part == "flap":
            snap = np.hypot(a * 40, (b - 0.3) * 23)
            colour[snap < 7] = (70, 58, 46)
            colour[snap < 4] = (150, 136, 112)
    elif part == "patch":
        worn = noise(where, 26, 9)[:, None]
        colour = np.array((62.0, 49, 41)) * (0.75 + 0.4 * worn)
    if part in ("pad", "patch"):
        rim = np.maximum(np.abs(a), np.abs(b))
        colour[(rim > 0.8) & (rim < 0.91)] *= 0.72
        on = (rim > 0.83) & (rim < 0.88) & (((x * 0.7 + y) % 15) < 9)
        colour[on] = (158, 112, 62)
        colour[rim > 0.97] *= 0.7
    # Twill, and soot rubbed in low on the trousers and at the cuffs.
    twill = np.sin((x + y + d) * 1.15) * 0.03 + (noise(where, 60, 6) - 0.5) * 0.08
    colour *= 1 + twill[:, None]
    soot = np.clip(noise(where, 46, 12) - 0.58, 0, 1) * 1.8 * (bump(y, 1385, 50) + 0.25 * bump(y, 960, 60) + 0.8 * bump(y, 760, 18) * (part == "sleeve"))
    return colour * (1 - soot[:, None]) + np.array((70.0, 46, 28)) * soot[:, None]


def draw_face(fear):
    """His painted face with the hair combed off it, a set mouth and one soot mark, twice the size.

    Eyes, nose and mouth sit where the engine's lids and lips expect them.
    """
    k = 2
    yy, xx = np.mgrid[0 : 460 * k, 0 : WIDTH * k] / k
    side = np.where(xx < MID, -1.0, 1.0)
    u = np.abs(xx - MID)
    px, py = u / 1.12, np.interp(yy, [0, 190, 232, 262, 292, 320, 372, 460], [0, 194, 228, 257, 290, 319, 366, 454])
    # The gap between brow and lashes closes a little; frightened lids open wide instead.
    ex, ey = px - 44, py - 257
    if fear:
        near = np.exp(-((ex / 30) ** 4) - (ey / 30) ** 4)
        ey = ey * (1 - 0.16 * near)
        ring = np.hypot(ex, ey)
        shrink = 1 + 0.2 * np.exp(-((ring / 15) ** 4))
        px, py = 44 + ex * shrink, 257 + ey * shrink
    source = PAINTED.front.rgb
    skin = np.array(source)
    r, g, b = skin.transpose(2, 0, 1)
    iy, ix = np.mgrid[0:1536, 0:1024]
    iu = np.abs(ix - 511.5)
    # Fringe, sideburns, brows and smile give way to skin.
    eyes = (((iu - 44) / 28) ** 2 + ((iy - 255) / 26) ** 2) < 1
    brown = (r < 205) & (iy < 330)
    odd = binary_dilation(brown & ~eyes & ~((iu < 16) & (iy > 280)), iterations=3) & ~eyes
    odd |= (iu > 74) | (iy < 250) & ~eyes | (iu > np.interp(iy, [290, 305, 320, 335, 348, 356], [74, 66, 58, 46, 28, 4])) | (iy > 346)
    odd |= (iu < 40) & (np.abs(iy - 316) < 10) & (iy > 306) | (iu < 22) & (iy > 322) & (iy < 336)
    near = distance_transform_edt(odd, return_distances=False, return_indices=True)
    clean = skin[tuple(near)]
    flat = gaussian_filter(clean, (7, 7, 0))
    away = np.clip(distance_transform_edt(odd) / 5, 0, 1)[:, :, None]
    clean = clean * (1 - away) + flat * away
    look = lambda image, x, y: sample(image, x.ravel(), y.ravel()).reshape(x.shape + (3,))
    face = look(clean, MID - 0.5 + side * px, py)
    # The rim of the drawn face runs out in plain skin.
    fade = (smooth(66, 84, u) * (1 - 0.0))[:, :, None]
    face = face * (1 - fade) + np.array((236.0, 156, 100)) * fade
    top = (1 - smooth(214, 240 + 0.2 * np.clip(30 - u, 0, 30), yy))[:, :, None]
    face = face * (1 - top) + np.array((226.0, 144, 91)) * top
    image = Image.fromarray(face.clip(0, 255).astype(np.uint8))
    big = image.resize((WIDTH * 4, 460 * 4), Image.Resampling.BICUBIC)
    draw, q = ImageDraw.Draw(big), 4
    P = lambda pts: [(x * q, y * q) for x, y in pts]
    skin_lid = (224, 140, 90)
    for s in (-1, 1):
        # Large amber eyes. A heavy level lid cuts the calm ones, fright shows white all round.
        cx, cy, rx, ry = MID + s * 51, 263, 29, 25 if not fear else 28
        ball = lambda x, y, a, b, fill: draw.ellipse([(x - a) * q, (y - b) * q, (x + a) * q, (y + b) * q], fill=fill)
        ball(cx, cy, rx + 2.5, ry + 2, (112, 56, 40))
        ball(cx, cy + 0.5, rx, ry, (236, 226, 208))
        ix, iy, r_ = cx - s * 3, cy + 1, 19.5 if not fear else 15.5
        ball(ix, iy, r_, r_ + 1, (62, 30, 14))
        ball(ix, iy + 0.5, r_ - 3, r_ - 2.5, (184, 100, 30))
        ball(ix, iy + r_ * 0.42, r_ * 0.6, r_ * 0.36, (234, 158, 62))
        ball(ix, iy, r_ * 0.47, r_ * 0.5, (22, 12, 8))
        ball(ix - 6, iy - 7, 5, 5, (255, 255, 255))
        ball(ix + 6, iy + 6, 2, 2, (255, 236, 204))
        drop = 0 if fear else 3
        lid = [(cx + s * t * (rx + 3), max(cy - (ry + 1.5) * np.sqrt(max(0, 1 - 0.9 * t * t)), cy - 22 + drop + (1.5 - 2.5 * t) * (not fear))) for t in np.linspace(-1, 1, 17)]
        draw.polygon(P(lid + [(x, y - 13) for x, y in lid[::-1]]), fill=skin_lid)
        draw.line(P(lid), fill=(34, 18, 14), width=20, joint="curve")
        # Firm brows, thick at the nose; raised there in fright.
        at = [(17, 230, 6), (32, 225, 7.5), (50, 219, 7), (68, 219, 5), (81, 226, 1)] if not fear else [(18, 215, 6), (32, 211, 8), (50, 211, 8), (68, 217, 5.5), (80, 226, 1)]
        upper, lower = [(MID + s * x, y - w * 0.75) for x, y, w in at], [(MID + s * x, y + w * 0.75) for x, y, w in at]
        draw.polygon(P(upper + lower[::-1]), fill=(58, 34, 22))
    rng = np.random.default_rng(4)
    for s in (-1, 1):
        for _ in range(26):
            x, y = MID + s * abs(rng.normal(44, 20)), rng.normal(296, 6)
            if abs(x - MID) < 82:
                w = rng.uniform(1.0, 1.9)
                draw.ellipse([(x - w) * q, (y - w) * q, (x + w) * q, (y + w) * q], fill=(208, 120, 78))
    if fear:
        draw.ellipse(P([(MID - 17, 312), (MID + 17, 338)])[0] + P([(MID - 17, 312), (MID + 17, 338)])[1], fill=(84, 22, 20))
        draw.ellipse(P([(MID - 10, 325), (MID + 10, 336)])[0] + P([(MID - 10, 325), (MID + 10, 336)])[1], fill=(188, 82, 78))
    else:
        draw.line(P([(MID - 20, 321), (MID - 9, 319.5), (MID, 320.5), (MID + 9, 319.5), (MID + 20, 321)]), fill=(120, 52, 40), width=13, joint="curve")
        lip = Image.new("L", big.size, 0)
        ImageDraw.Draw(lip).ellipse([(MID - 14) * q, 323 * q, (MID + 14) * q, 331 * q], fill=120)
        big.paste(Image.new("RGB", big.size, (216, 112, 84)), (0, 0), lip.filter(ImageFilter.GaussianBlur(6)))
    # One soot smear, wiped down his cheek with a finger.
    soot = Image.new("L", big.size, 0)
    pen = ImageDraw.Draw(soot)
    pen.polygon(P([(437, 294), (446, 290), (456, 294), (458, 303), (453, 313), (447, 321), (443, 312), (438, 304)]), fill=150)
    pen.polygon(P([(462, 296), (470, 299), (466, 308), (460, 307)]), fill=90)
    big.paste(Image.new("RGB", big.size, (84, 60, 50)), (0, 0), soot.filter(ImageFilter.GaussianBlur(9)))
    out = np.asarray(big.resize((WIDTH, 460), Image.Resampling.LANCZOS)).astype(np.float32)
    return out


def draw_shield():
    """Black leather plate with a stitched rim and the station number."""
    k = 4
    image = Image.new("RGB", (WIDTH * k, 230 * k), (48, 37, 32))
    draw = ImageDraw.Draw(image)
    from sculpt import SHIELD

    centre = np.array([512, 112])
    outline = lambda s: [tuple((centre + (np.array(p) - centre) * s) * k) for p in SHIELD]
    path = np.array(outline(0.87) + outline(0.87)[:1], float)
    for a, b in zip(path[:-1], path[1:]):
        n = max(1, round(np.linalg.norm(b - a) / (9 * k)))
        draw.line([tuple(a), tuple(b)], fill=(30, 23, 20), width=5 * k)
        for i in range(n):
            draw.line([tuple(a + (b - a) * (i + 0.15) / n), tuple(a + (b - a) * (i + 0.8) / n)], fill=(176, 134, 82), width=int(2.6 * k))
    cream = (240, 226, 190)
    for left in (478, 530):
        top, bottom, stem = 78, 150, 18
        draw.polygon([(x * k, y * k) for x, y in [(left, top), (left + stem, top), (left + stem, bottom - 10), (left + stem + 9, bottom - 10), (left + stem + 9, bottom), (left - 9, bottom), (left - 9, bottom - 10), (left, bottom - 10), (left, top + 22), (left - 13, top + 28), (left - 13, top + 14)]], fill=cream)
    for x, y in ((512, 56), (446, 132), (578, 132)):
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
        # The drawn face runs out in the same plain skin before the skull turns away.
        blend = smooth(8, 34, d)[:, None]
        out = out * (1 - blend) + sample(face, x, np.minimum(y, 459)) * SKIN / (236, 156, 100) * blend
        # Shade under the brim.
        out *= np.clip(1 - np.clip((215 - y) / 70, 0, 1) * 0.2, 0, 1)[:, None]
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
        # Strands run along each lock, dark at the root and in the partings.
        lock, along = np.floor(b / 10), b % 10
        turn = a * 2 * np.pi
        strand = np.sin(turn * 5 + lock * 2 + 2.5 * noise(where, 22, 2)) * 0.5 + 0.5 * np.sin(turn * 11 + lock * 5)
        tone = np.where(lock > 0, 0.62 + 0.55 * np.clip(along * 1.25, 0, 1), 0.6) + 0.17 * strand * (lock > 0)
        out[:] = np.array((82.0, 50, 32)) * np.clip(tone, 0.4, 1.5)[:, None]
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
            sides = (abs(angle) > 0.5) & (abs(angle) < 2.86)
            colour = out[sides]
            # Too fine for the farthest map: there it only bleaches the lacquer.
            if LOD < 2:
                strip(colour, k[sides], 44, 44)
            out[sides] = colour
            taped = sides & (k > 41) & (k < 91)
            rib = np.abs(((angle + np.pi / 6) % (np.pi / 3)) - np.pi / 6)
            out[(rib < 0.03) & (k > 4)] *= 1.28
            out[(rib >= 0.03) & (rib < 0.062) & (k > 4)] *= 0.55
            out[k < 9] *= 0.55
        else:
            out *= 1.06
            taped = np.zeros(len(x), bool)
        # Chips and soot on the lacquer.
        chip = noise(where * [1, 0.5, 1], 6, 15) * noise(where, 26, 16)
        chip = (chip > 0.46) & ~taped
        out[chip] = out[chip] * 0.5 + np.array((48.0, 34, 30)) * 0.4
        scratch = (np.abs(np.sin(x * 0.11 + y * 0.05 + 2.4 * noise(where, 60, 33))) < 0.02) & (noise(where, 34, 34) > 0.46) & ~taped
        out[scratch] = out[scratch] * 0.55 + (60, 48, 44)
        out *= (0.8 + 0.34 * noise(where, 44, 17))[:, None]
    elif part == "brim":
        r = np.hypot((x - MID) / 196, (d + 20) / 196)
        under = y > brim_y(d) + 7
        out[:] = RED * (1 + 0.12 * grain[:, None])
        out[(r > 0.985) & ~under] *= 1.22
        out[(r > 0.9) & (r < 0.93) & ~under] *= 0.72
        out[under & (r < 0.95)] = RED * 0.42
        chip = noise(where, 6, 15) * noise(where, 26, 18)
        out[chip > 0.46] = out[chip > 0.46] * 0.5 + (38, 30, 28)
        out *= (0.82 + 0.3 * noise(where, 34, 35))[:, None]
    elif part in ("glove", "guard"):
        # His left glove's coordinates; the right one mirrors them.
        u = MID - np.abs(x - MID)
        worn = noise(where, 18, 7)
        out[:] = LEATHER * (0.72 + 0.36 * worn)[:, None]
        if part == "glove":
            back = facing_front(normal, 0.5, 0.85)[:, None]
            seen = PAINTED.front.read("leather", x, y)
            # Its cool sheen would read as lilac under the game's light.
            seen = seen.mean(1, keepdims=True) * LEATHER / LEATHER.mean()
            back *= 0.6
            out = out * (1 - back) + seen * (0.92, 0.88, 0.86) * back
            wrist = y < 776
            out[wrist] = np.array((40.0, 34, 32)) * (0.8 + 0.35 * (np.sin(y[wrist] * 0.75) > 0))[:, None]
            out[(y > 776) & (y < 781)] = (92, 70, 48)
            # Joint creases and seams in the palm.
            palm = normal[:, 2] < 0
            for at in (886, 912):
                out[palm & (np.abs(y - at + (u - 165) * 0.2) < 2)] *= 0.55
            # Three padded segments down the back of each finger.
            joint = y - (u - 165) * 0.25
            for at in (862, 888, 912):
                out[~palm & (np.abs(joint - at) < 2.6)] *= 0.5
                out[~palm & (np.abs(joint - at - 6) < 3)] *= 1.22
            # Strap round the cuff.
            band = (y > 783) & (y < 799)
            out[band] = np.array((44.0, 37, 34))
            out[band & (np.abs(y - 791) > 6)] = (24, 20, 19)
        else:
            rim = np.maximum(np.abs(a), np.abs(b))
            out *= 1.02
            out[(rim > 0.72) & (rim < 0.82) & (((x + y) % 11) < 7)] = (128, 92, 58)
            for at in (-0.25, 0.25):
                out[np.abs(b - at) < 0.05] *= 0.55
            out[rim > 0.9] *= 0.55
    elif part in ("boot", "sole"):
        out = PAINTED.boots(where, normal) * (0.64, 0.57, 0.54)
        if part == "boot":
            # Toe cap and heel counter, each behind a seam.
            thread(out, np.where(y > 1398, d - 100 + 0.25 * (y - 1430), 99), x)
            thread(out, np.where(y > 1392, d + 62, 99), y)
            inner = np.abs(np.abs(x - MID) - 168)
            # A worn cap, darker leather behind it, and laces over the tongue.
            cap = d > 100 - 0.25 * (y - 1430)
            out[cap] = out[cap] * 1.12 + np.array((14.0, 7, 2)) * np.clip(noise(where[cap], 22, 44) * 2 - 0.7, 0, 1)[:, None]
            out[~cap] *= 0.8
            tongue = (d > 0) & ~cap & (inner < 30) & (normal[:, 1] < 0.2) & (normal[:, 2] > 0.12)
            out[tongue] *= 0.55
            run = (y + 0.35 * inner) % 13
            out[tongue & (inner < 25) & (run < 5)] = (150, 116, 78)
            out[tongue & (np.abs(inner - 27) < 3) & (run < 6)] = (150, 140, 120)
        if part == "sole":
            out[y < 1462] = np.array((72.0, 56, 44)) * light_wear(where[y < 1462])
            notch = (y > 1474) & (np.sin(np.arctan2(np.abs(x - MID) - 166, (d - 35) / 2) * 15) > 0.35)
            out[notch] *= 0.22
            under = normal[:, 1] > 0.7
            lug = np.sin(d * 0.24) > -0.2
            out[under] = np.array((50.0, 42, 38)) * np.where(lug, 1.0, 0.5)[under, None]
    elif part in ("strap", "chest", "belt"):
        web = 0.86 + 0.22 * (np.sin((y if part == "strap" else x + d) * 1.25) > 0)
        out[:] = np.array((48.0, 44, 44)) * web[:, None]
        edge = np.abs(a) if part == "strap" else np.abs(b)
        if part == "belt":
            edge = np.abs(y - 744) / 16
        out[edge > 0.86] = (34, 31, 32)
        out[(edge > 0.66) & (edge < 0.74) & (((y + x) % 8) < 5)] = (92, 84, 78)
        if part == "strap":
            # Slider and keeper loops.
            for at in (452, 700):
                out[np.abs(y - at) < 9] = (74, 70, 70)
                out[np.abs(y - at) < 3] = (30, 28, 28)
        if part == "belt":
            turn = np.arctan2(x - MID, d)
            loop = np.abs((turn + np.pi / 9) % (2 * np.pi / 9) - np.pi / 9) < 0.045
            out[loop & (np.abs(x - MID) > 50)] = (86, 62, 44)
            hole = front_of(d) & (np.abs(np.abs(x - MID) - 62) < 3) & (np.abs(y - 744) < 3)
            out[hole] = (16, 14, 14)
    elif part == "lamp":
        across = x - (MID - 98)
        r = np.hypot(across, y - 596)
        out[:] = (40, 37, 37)
        glass = r < 37
        turn = np.arctan2(y - 596, across)
        out[glass] = np.array((176.0, 184, 188)) * (0.8 + 0.3 * (np.cos(turn[glass] * 8) > 0))[:, None]
        out[(r > 34) & (r < 40)] = (118, 116, 114)
        out[r < 13] = (222, 232, 234)
        out[(r > 11) & (r < 14)] = (110, 118, 122)
        out[np.hypot(across + 12, y - 582) < 6] = (255, 255, 255)
        out[normal[:, 2] < 0.4] = (44, 40, 40)
    elif part == "torch":
        # Yellow pouch with its flap and rolled edge.
        out[:] = np.array((206.0, 176, 22)) * (0.78 + 0.32 * noise(where, 20, 20))[:, None]
        across = x - (MID - 104)
        rim = np.maximum(np.abs(across) / 52, np.abs(y - 668) / 46)
        thread(out, (rim - 0.8) * 40, x + y)
        out[(np.abs(y - 662 - across * 0.12) < 2.5)] *= 0.5
        out[rim > 0.95] *= 0.7
    elif part == "pack":
        # Padded black pack: stitched panel, webbing and reflective letters.
        across, up = (MID - x) / 104, (y - 552) / 116
        flat = normal[:, 2] < -0.6
        rim = np.maximum(np.abs(across), np.abs(up))
        out[:] = np.array((50.0, 47, 47)) * (0.82 + 0.3 * noise(where, 24, 40))[:, None]
        out[flat & (np.abs(rim - 0.8) < 0.02)] = (112, 102, 92)
        out[flat & (np.abs(up - 0.38) < 0.075)] = (34, 32, 33)
        out[flat & (np.abs(up - 0.38) < 0.075) & (np.abs(np.abs(across) - 0.3) < 0.08)] = (120, 116, 112)
        px, py = 130 + across * 126, 92 + (up + 0.22) * 132
        inside = flat & (px > 1) & (px < 258) & (py > 1) & (py < 178)
        ink = map_coordinates(LETTERS, [py[inside], px[inside]], order=1)[:, None]
        out[inside] = out[inside] * (1 - ink) + np.array((226.0, 200, 132)) * ink
    elif part in ("radio", "pouch"):
        out[:] = (46, 43, 44)
        across = np.abs(x - MID) - 100
        face_on = normal[:, 2] > 0.6
        if part == "radio":
            grille = face_on & (np.abs(across) < 18) & (y > 500) & (y < 538) & ((y % 8) < 3.5)
            out[grille] = (16, 15, 16)
            out[face_on & (np.abs(across) < 18) & (np.abs(y - 476) < 11)] = (78, 84, 82)
            out[face_on & (np.abs(across) < 15) & (np.abs(y - 476) < 8)] = (34, 40, 40)
        elif part == "pouch":
            rim = np.maximum(np.abs(across) / 25, np.abs(y - 634) / 44)
            out[face_on & (rim > 0.74) & (rim < 0.8)] = (92, 84, 78)
            out[face_on & (np.abs(y - 616) < 3)] = (24, 22, 23)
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
        out[:] = (48, 40, 36)
        bolt = np.hypot(a, b * 1.2)
        out[bolt < 0.5] = (150, 140, 126)
        out[bolt < 0.26] = (72, 64, 58)
    elif part == "ring":
        out[:] = (196, 198, 200)
    out += grain[:, None] * 3
    return np.clip(out, 0, 255)


def facing_front(normal, low, high):
    return smooth(low, high, normal[:, 2])


def light_wear(where):
    return (0.75 + 0.4 * noise(where, 16, 19))[:, None]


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


def unwrap(points, faces, part, size, twins):
    first, base = twins
    faces = faces[~((faces[:, 0] >= base) & (faces[:, 0] < 2 * base - first))]
    atlas = xatlas.Atlas()
    gain = np.select(
        [part == "face", part == "shield", np.isin(part, ["hair", "brim", "neck", "knit", "comb", "strap", "belt", "chest"]),
         np.isin(part, ["lamp", "buckle", "clip", "guard", "radio"]), np.isin(part, ["jacket", "dome", "sleeve", "boot", "sole", "glove", "leg"])],
        [2.1, 1.9, 0.62, 1.4, 1.2],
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
    # The other arm and leg reuse the painted ones, turned inside out.
    again = (mapping >= first) & (mapping < base)
    row = np.cumsum(again) - 1 + len(mapping)
    copies = indices[again[indices[:, 0]]]
    mapping = np.concatenate([mapping, mapping[again] + base - first])
    return mapping, indices, np.concatenate([indices, row[copies][:, ::-1]]), np.concatenate([uv, uv[again]])


def bake(lod, faces_art, plate, near=None):
    global LOD
    LOD = lod
    points, faces, part, local, twins = sculpt(lod)
    normal = vertex_normals(points, faces)
    size = SIZE[lod]
    mapping, painted, indices, uv = unwrap(points, faces, part, size, twins)
    flat = np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[painted]
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    corner = mapping[painted[face[used]]]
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
            # Look from outside: what is strapped on top hides the cloth beneath.
            known = np.isin(near[2], GROUPS[k])
            _, at = cKDTree(np.hstack([near[0], near[1] * 25])[known]).query(np.hstack([where + facing * 14, facing * 25])[rows], k=8 if lod == 1 else 24)
            colour[rows] = fear[rows] = near[3][known][at].mean(1)
        elif cloth and k in ("jacket", "collar", "sleeve", "leg", "pocket", "flap", "pad", "patch"):
            colour[rows] = fear[rows] = fabric(k, where[rows], across[rows], facing[rows]) * light[rows]
        else:
            soft = 0.55 + 0.45 * light[rows] if k == "face" else light[rows]
            colour[rows] = drawn(k, where[rows], facing[rows], across[rows], faces_art[0], plate) * soft
            fear[rows] = colour[rows]
            if k == "face":
                fear[rows] = drawn(k, where[rows], facing[rows], across[rows], faces_art[1], plate) * soft
    calm = colour
    surface = (where, facing, owner, calm)
    skin = spread(np.where(np.isin(owner, ("face", "ear", "neck"))[:, None], 255.0, 0.0) * np.ones((1, 3)), used, size)[:, :, 0] > 127
    return points, faces, part, mapping, indices, uv, spread(calm, used, size), spread(fear, used, size), surface, skin


def uncovered(surface):
    """Which texels of the near body are seen: not the cloth under a strap, a pad or the belt."""
    where, facing, owner, _ = surface
    seen = np.ones(len(where), bool)
    for base, *worn in GROUPS.values():
        over = np.isin(owner, worn)
        if over.any():
            under = np.flatnonzero(owner == base)
            far, _ = cKDTree(where[over]).query(where[under] + facing[under] * 12)
            seen[under[far < 11]] = False
    return tuple(values[seen] for values in surface)


def main():
    global PAINTED
    OUT.mkdir(parents=True, exist_ok=True)
    PAINTED = Paintings()
    art, plate = (draw_face(False), draw_face(True)), draw_shield()
    near = None
    for lod in range(3):
        points, faces, part, mapping, indices, uv, calm, fear, surface, skin = bake(lod, art, plate, near)
        near = near or uncovered(surface)
        material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(calm), metallicFactor=0)
        flipped = np.column_stack([uv[:, 0], 1 - uv[:, 1]])
        mesh = trimesh.Trimesh(space(points, part)[mapping], indices, process=False, visual=trimesh.visual.TextureVisuals(uv=flipped, material=material))
        mesh.export(OUT / f"lod{lod}.glb")
        Image.fromarray(fear).save(OUT / f"lod{lod}.fear.png")
        Image.fromarray(skin.astype(np.uint8) * 255).save(OUT / f"lod{lod}.skin.png")
        # Same axes and unit height as surface_transfer.paint.
        scan = space(points, part)[:, [2, 1, 0]] * [1, 1, -1]
        scan[:, 1] -= scan[:, 1].min()
        np.savez(OUT / f"lod{lod}.pieces.npz", points=scan / scan[:, 1].max(), part=part)
        print(lod, len(faces), "triangles", calm.shape, "helmet top", round(float(points[:, 1].min())))


if __name__ == "__main__":
    main()
