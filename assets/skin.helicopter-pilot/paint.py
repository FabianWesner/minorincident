"""Draw every piece of sculpt.py from its own shape, with the firefighter's unwrap and baked shade.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.helicopter-pilot/paint.py

Writes lod0..2.glb (calm face), lod0..2.fear.png and the bare-skin mask lod0..2.skin.png where reconstruction.py looks for a matched scan.
Then tools/assets/build.ts, and tools/assets/resident_panels.py for the four-panel game maps (never a plain downscale).
"""

from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import maximum_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sculpt as pilot  # noqa: E402

# suit_paint.py (the loft and bake helpers shared with the first firefighter) imports "sculpt": give it its own.
sys.modules["sculpt"] = pilot.ff
base = pilot.load("ff_paint", HERE / "suit_paint.py")
sys.modules["sculpt"] = pilot

MID, WIDTH = pilot.MID, base.WIDTH
noise, bump, thread, sample, folds = base.noise, base.bump, base.thread, base.sample, base.folds

SKIN = np.array((236.0, 162, 116))
OLIVE = np.array((93.0, 83, 32))
WEB = np.array((44.0, 38, 32))
LEATHER = np.array((52.0, 39, 30))
WHITE = np.array((198.0, 190, 172))
RIM = np.array((34.0, 29, 26))
STEEL = np.array((114.0, 108, 99))


def draw_face(fear):
    """The face in front painting pixels, drawn at four times the size."""
    k = 4
    image = Image.new("RGB", (WIDTH * k, 460 * k), tuple(int(v) for v in SKIN))

    def blush(cx, cy, rx, ry, colour, amount):
        layer = Image.new("L", image.size, 0)
        ImageDraw.Draw(layer).ellipse([(cx - rx) * k, (cy - ry) * k, (cx + rx) * k, (cy + ry) * k], fill=int(255 * amount))
        layer = layer.filter(ImageFilter.GaussianBlur(min(rx, ry) * k * 0.45))
        image.paste(Image.new("RGB", image.size, colour), (0, 0), layer)

    for side in (-1, 1):
        blush(MID + side * 62, 316, 28, 20, (232, 106, 82), 0.6)
        blush(MID + side * 49, 262, 46, 38, (190, 108, 76), 0.35)
    blush(MID, 301, 15, 5, (150, 70, 48), 0.85)
    blush(MID, 291, 15, 9, (240, 128, 92), 0.6)
    blush(MID, 284, 8, 10, (255, 200, 150), 0.6)
    draw = ImageDraw.Draw(image)
    oval = lambda cx, cy, rx, ry, fill: draw.ellipse([(cx - rx) * k, (cy - ry) * k, (cx + rx) * k, (cy + ry) * k], fill=fill)
    rng = np.random.default_rng(4)
    for side in (-1, 1):
        for _ in range(14):
            oval(MID + side * rng.uniform(26, 74), rng.uniform(300, 318), 2.1, 1.9, (176, 96, 64))
    for side in (-1, 1):
        cx, cy = MID + side * 52, 262
        rx, ry = 31, 29 if not fear else 31
        oval(cx, cy, rx + 3, ry + 3, (80, 40, 24))
        oval(cx, cy + 2, rx, ry, (250, 242, 230))
        ix, iy, ir = cx - side * 5, cy + 3, 24 if not fear else 18
        oval(ix, iy, ir, ir + 1, (60, 26, 10))
        oval(ix, iy + 1, ir - 3.5, ir - 2.5, (112, 54, 16))
        oval(ix, iy + 8, ir - 9, ir - 13, (176, 98, 28))
        oval(ix, iy, ir * 0.6, ir * 0.62, (24, 10, 6))
        oval(ix - 8, iy - 8, 6.5, 6.5, (255, 255, 255))
        oval(ix + 7, iy + 9, 3, 3, (255, 232, 190))
        lid = []
        for t in np.linspace(-1, 1, 25):
            x = cx + side * t * (rx + 3)
            top = cy - (ry + 1) * np.sqrt(max(0, 1 - t * t * 0.92))
            if not fear:
                top = max(top, cy - 18 + 3 * t)
            lid.append((x * k, top * k))
        draw.polygon(lid + [(x, y - 16 * k) for x, y in lid[::-1]], fill=tuple(int(v) for v in SKIN * [0.9, 0.8, 0.76]))
        draw.line(lid, fill=(40, 18, 10), width=8 * k, joint="curve")
        inner, outer = (MID + side * 18, 232), (MID + side * 82, 226)
        middle = (MID + side * 50, 222)
        if fear:
            inner, outer, middle = (MID + side * 19, 224), (MID + side * 80, 238), (MID + side * 50, 222)
        points = [inner, middle, outer]
        thick = (6, 6, 3)
        draw.polygon([(px * k, (py - w) * k) for (px, py), w in zip(points, thick)]
                     + [(px * k, (py + w) * k) for (px, py), w in zip(points, thick)][::-1], fill=(92, 48, 24))
    for side in (-1, 1):
        oval(MID + side * 7, 297, 2.8, 2.4, (130, 60, 40))
    if fear:
        oval(MID, 330, 17, 13, (84, 22, 20))
        oval(MID, 336, 10, 6, (188, 82, 78))
    else:
        # A small confident smile, higher at one corner.
        draw.line([((MID - 38) * k, 319 * k), ((MID - 30) * k, 323 * k), ((MID - 14) * k, 329 * k), ((MID + 4) * k, 330 * k), ((MID + 22) * k, 325 * k), ((MID + 34) * k, 318 * k), ((MID + 41) * k, 311 * k)],
                  fill=(124, 44, 34), width=6 * k, joint="curve")
        draw.line([((MID - 9) * k, 340 * k), ((MID + 10) * k, 339 * k)], fill=(206, 110, 84), width=4 * k)
    return np.asarray(image.resize((WIDTH, 460), Image.Resampling.LANCZOS)).astype(np.float32)


def ink(colour, distance, width, tint, soft=1.6, amount=1.0):
    """A line with a soft edge, so it never steps in the small game maps."""
    w = np.clip((width - np.abs(distance)) / soft + 0.5, 0, 1)[:, None] * amount
    colour[:] = colour * (1 - w) + np.asarray(tint, float) * w


def spot(colour, distance, radius, tint, soft=1.6):
    ink(colour, np.maximum(distance, 0), radius, tint, soft)


def seam(colour, distance, width=2.2):
    """A thin sewn seam: a dark groove with a lit lip."""
    groove = np.clip(1 - np.abs(distance) / (width * 1.3), 0, 1)
    lip = np.clip(1 - np.abs(distance - width * 2.2) / (width * 1.3), 0, 1)
    colour *= (1 - 0.5 * groove + 0.2 * lip)[:, None]


def ridge(q, scale, seed):
    return 1 - np.abs(2 * noise(q, scale, seed) - 1)


def creases(where, part):
    """Folds of heavy canvas, lit from above: they gather at elbow, waist, knee and the blousing."""
    x, y, d = where.T
    u = np.abs(x - MID)
    near = {
        "sleeve": 0.5 + bump(y, 625, 45) + 0.8 * bump(y, 700, 30),
        "leg": 0.35 + 0.8 * bump(y, 1130, 60) + 1.0 * bump(y, 1250, 60) + 0.4 * bump(y, 900, 40),
        "jacket": 0.35 + 1.0 * bump(y, 760, 45) + 0.5 * bump(y, 500, 45) + 0.25 * bump(y, 620, 40),
    }.get(part, 0.3 + 0 * y)

    def height(shift):
        # Folds run round the limb and sag to the outside.
        q = np.column_stack([u, y + shift + 0.38 * u * np.where(d > 0, 1, -1), d * 0.8])
        q = q + 18 * np.column_stack([noise(q, 80, 21), noise(q, 64, 22), noise(q, 80, 23)])
        return ridge(q * [1, 2.3, 1], 92, 24) ** 2.2 + 0.5 * ridge(q * [1, 2.6, 1], 47, 25) ** 2

    light = np.clip((height(6) - height(-6)) * 2.1, -1, 1)
    # The valley beside each fold stays dark.
    hollow = np.clip(0.45 - height(0), 0, 0.45)
    return 1 + np.clip(near, 0, 1.25) * (0.36 * light - 0.24 * hollow)


def webbing(colour, mask, across, along, half):
    """Black woven strap with stitched edges."""
    web = WEB * (0.92 + 0.14 * (np.sin(along[mask] * 0.7) > 0))[:, None]
    edge = np.abs(across[mask]) / half
    web[edge > 0.86] = (22, 19, 16)
    web[(np.abs(edge - 0.7) < 1.5 / half) & ((along[mask] % 12) < 8)] = (112, 88, 50)
    colour[mask] = web


def fabric(part, where, local):
    """Olive canvas flight suit."""
    x, y, d = where.T
    side = np.abs(x - MID)
    front = d > 0
    a, b = local.T
    colour = np.tile(OLIVE, (len(where), 1))
    colour *= creases(where, part)[:, None]
    if part == "jacket":
        # Zip in its placket, chest pockets and side seams.
        placket = front & (y < 860)
        colour[placket & (side < 22)] *= 1.08
        seam(colour, np.where(placket, side - 23, 99))
        zip_ = placket & (side < 4.5)
        colour[zip_] = (132.0, 118, 86)
        colour[zip_ & ((y % 9) < 4)] = (60.0, 52, 36)
        # Grey shirt in the open neck.
        throat = front & (side < (500 - y) * 0.42) & (y < 500)
        colour[throat] = SKIN * 0.86
        colour[throat & (y > 456)] = (132.0, 122, 108)
        colour[front & (np.abs(side - (500 - y) * 0.42) < 4) & (y < 500)] *= 0.55
        seam(colour, np.where(y < 660, d + 6, 99))
        seam(colour, np.where(front & (side > 122) & (side < 180), y - 610, 99))
        # The harness is also painted here, so the far tiers keep it.
        strap = (np.abs(side - 87) < 27) & (y < 838)
        webbing(colour, strap, side - 87, y, 27)
        webbing(colour, (side < 150) & (np.abs(y - 690) < 30) & front, y - 690, x, 30)
        webbing(colour, (y > 776) & (y < 804), y - 790, x + d, 14)
        webbing(colour, (y > 838) & (y < 868), y - 853, x + d, 15)
        rim = np.maximum(np.abs(side - 87) / 33, np.abs(y - 566) / 35)
        colour[front & (rim < 1) & (rim > 0.6)] = STEEL
        rim = np.maximum(side / 30, np.abs(y - 690) / 46)
        colour[front & (rim < 1) & (rim > 0.6)] = STEEL
    elif part == "sleeve":
        seam(colour, np.where(y < 690, d + 4, 99))
        u = MID - side
        # Armhole seam and the gathers above the cuff.
        colour *= (1 - 0.16 * np.clip((y - 690) / 30, 0, 1) * (np.sin(np.arctan2(d + 3, u - 238) * 13) > 0.2))[:, None]
        # Torn hole in the crook of the arm: dark inside, a frayed and lit lip round it.
        a_ = (u - 334) * 0.86 + (y - 632) * -0.5
        b_ = (u - 334) * 0.5 + (y - 632) * 0.86
        rip = (np.abs(a_) / 33) ** 1.8 + (np.abs(b_ - 3 * np.sin(a_ / 9)) / 18) ** 1.8 + (noise(where, 6, 31) - 0.5) * 0.75
        rip[d < 10] = 9
        lip = np.clip((1.75 - rip) / 0.3, 0, 1)[:, None]
        colour[:] = colour * (1 - lip) + OLIVE * np.where(b_ > 0, 1.85, 1.35)[:, None] * lip
        hole = np.clip((1.12 - rip) / 0.16, 0, 1)[:, None]
        inside = np.where((b_ > 3)[:, None], np.array((74.0, 44, 28)), np.array((34.0, 19, 13)))
        colour[:] = colour * (1 - hole) + inside * hole
        # Loose threads reach over the hole, and a pulled fold runs from either end.
        thread_ = np.clip(1 - np.abs((a_ + 0.3 * b_) % 13 - 6.5) / 1.9, 0, 1) * np.clip((rip - 0.28 - 0.5 * noise(where, 12, 33)) / 0.2, 0, 1) * (rip < 1.2)
        colour[:] = colour * (1 - thread_[:, None]) + OLIVE * 1.75 * thread_[:, None]
        pull = np.clip(1 - np.abs(b_ - 0.12 * a_) / 5, 0, 1) * np.clip((np.abs(a_) - 34) / 8, 0, 1) * np.clip((78 - np.abs(a_)) / 30, 0, 1) * (d > 10)
        colour *= (1 - 0.45 * pull)[:, None]
    elif part == "leg":
        seam(colour, np.where(side > 120, d + 4, 99))
        seam(colour, np.where(y > 1270, y - 1300, 99))
        # The closed hem round the boot shaft lies in shade.
        colour[y > 1323] *= 0.3
        fly = front & (side < 34) & (y < 960)
        seam(colour, np.where(fly, side - 32, 99))
    elif part in ("cuff", "loop"):
        colour = np.tile(OLIVE * (1.12 if part == "cuff" else 1.2), (len(where), 1))
        if part == "cuff":
            level = (y - 716) + 0.28 * (side - 285)
            seam(colour, level - 14, 2.4)
            seam(colour, level - 42, 2)
        else:
            colour[np.abs(a) > 0.72] *= 0.62
            colour[np.abs(b) > 0.86] *= 0.6
    elif part in ("collar", "lapel"):
        colour = np.tile(OLIVE * 1.18, (len(where), 1))
        if part == "lapel":
            rim = np.maximum(np.abs(a), np.abs(b))
            seam(colour, (rim - 0.72) * 30, 1.6)
            colour[rim > 0.93] *= 0.55
        else:
            # Inside of the stand is in shade, the turned-over leaf is stitched along its edge.
            colour *= np.interp(b, [0, 0.4, 0.66, 1], [0.55, 0.8, 1.12, 1.0])[:, None]
            seam(colour, (b - 0.93) * 30, 1.8)
    elif part in ("pocket", "flap"):
        rim = np.maximum(np.abs(a), np.abs(b))
        seam(colour, (rim - 0.8) * 42)
        colour *= 1.1 if part == "flap" else 0.98
        colour[rim > 0.965] *= 0.55
        if part == "flap":
            snap = np.hypot(a * 40, (b - 0.25) * 28)
            colour[snap < 10] = (24, 20, 16)
            colour[snap < 7] = (130, 122, 100)
            colour[snap < 2.5] = (60, 54, 42)
        else:
            seam(colour, a * 42, 2)
            # Shadow under the overhanging flap.
            colour *= np.clip(0.55 + (b + 0.75) * 1.6, 0.55, 1)[:, None]
    elif part == "pack":
        colour = np.tile(OLIVE * 0.72, (len(where), 1))
        seam(colour, side - 92, 3)
        seam(colour, y - 560, 3)
        webbing(colour, np.abs(side - 60) < 20, side - 60, y, 20)
    # Twill lines under the coarse grain of worn canvas.
    lean = (side + np.abs(d)) * 0.8
    twill = np.sin((y + lean) * 2 * np.pi / 11) * np.sin((y - lean) * 2 * np.pi / 11)
    weave = 0.16 * twill + (noise(where, 5.2, 5) - 0.5) * 0.34 + (noise(where, 11, 15) - 0.5) * 0.14 + (noise(where, 40, 6) - 0.5) * 0.1
    # The low sun catches the back full on: the same cloth is dyed a shade deeper there.
    colour *= (1 + weave)[:, None] * (1 - 0.16 * np.clip(-d / 60, 0, 1))[:, None]
    soot = np.clip(noise(where, 45, 12) - 0.7, 0, 1) * 0.8 * (0.5 + 0.5 * bump(y, 1250, 140) + 0.4 * bump(y, 1060, 90))
    soot = np.clip(soot, 0, 1)
    colour = colour * (1 - soot[:, None]) + np.array((56.0, 40, 22)) * soot[:, None]
    if part == "jacket":
        # Bare throat and grey shirt: smooth, without the canvas over them.
        throat = front & (side < (500 - y) * 0.42 - 3) & (y < 500)
        colour[throat] = SKIN * 0.86 * np.clip(1 - side[throat, None] / 90, 0.6, 1)
        colour[throat & (y > 456)] = (120.0, 112, 100)
    return colour


def scuffed(out, where, dirt=(96.0, 74, 52)):
    """Chipped, grimy lacquer."""
    grime = np.clip(noise(where, 30, 41) - 0.54, 0, 1)[:, None] * 0.7
    out = out * (1 - grime) + np.array(dirt) * grime
    # Chips down to the primer and hair-fine scratches.
    chip = np.clip((noise(where, 8, 42) * noise(where, 26, 43) - 0.53) / 0.07, 0, 1)[:, None] * 0.75
    out = out * (1 - chip) + np.array((88.0, 72, 56)) * chip
    for slant, seed in ((0.5, 61), (-1.1, 62), (0.1, 63)):
        q = (where[:, 1] + slant * where[:, 0] + 0.6 * where[:, 2]) / 46
        run = np.abs((q + 0.1 * noise(where, 30, seed)) % 1 - 0.5) * 46
        ink(out, np.where(noise(where, 34, seed + 5) > 0.7, run, 99), 0.7, (120, 104, 84), amount=0.55)
    out *= (0.86 + 0.28 * noise(where, 70, 46))[:, None]
    return out * (0.96 + 0.08 * noise(where, 24, 44))[:, None]


def drawn(part, where, normal, local, face, plate):
    x, y, d = where.T
    side = np.abs(x - MID)
    u = MID - side
    a, b = local.T
    out = np.zeros((len(where), 3))
    grain = noise(where, 9) - 0.5
    if part in ("lapel", "pack", "cuff", "loop", "seat"):
        return fabric(part, where, local)
    if part.startswith("raw"):
        # Raw flesh round the bone, only seen where a limb is gone.
        r = np.hypot(a, b) + (noise(where, 9, 71) - 0.5) * 0.22
        out[:] = np.array((150.0, 16, 14)) * (0.6 + 0.7 * noise(where, 13, 72))[:, None]
        out[r > 0.86] = (178, 74, 52)
        out[r < 0.3] = (214, 190, 152)
        out[r < 0.13] = (110, 24, 20)
    elif part == "face":
        out[:] = SKIN
        blend = np.clip((d - 14) / 34, 0, 1)
        blend = (blend * blend * (3 - 2 * blend))[:, None]
        out = out * (1 - blend) + sample(face, x, np.minimum(y, 459)) * blend
        out *= np.clip(1 - np.clip((225 - y) / 70, 0, 1) * 0.3, 0, 1)[:, None]
        # The shadowed leather lining above the visor: bare forehead there would not turn with him.
        lining = (np.clip((216 - y) / 6, 0, 1) * (d > 20))[:, None]
        out = out * (1 - lining) + RIM * lining
    elif part in ("neck", "ear"):
        out[:] = SKIN * [0.95, 0.92, 0.9]
    elif part == "knit":
        out[:] = SKIN * 0.88
    elif part == "hair":
        curl = noise(where * [1, 0.45, 1], 11, 2) + 0.5 * noise(where, 5, 3)
        out[:] = np.array((88.0, 46, 20)) * np.clip(0.4 + curl * 0.8, 0.5, 1.5)[:, None]
    elif part == "shield":
        # The eyes seen through amber glass.
        seen = sample(face, x, np.clip(y, 0, 459))
        # Skin sinks into the dark glass, the eyes stay bright behind it.
        bare = (np.clip(1 - np.abs(seen[:, 2] - 112) / 46, 0, 1) * np.clip((seen[:, 0] - 175) / 30, 0, 1))[:, None]
        out = seen * (np.array((0.54, 0.40, 0.22)) * (1 - bare) + np.array((0.225, 0.165, 0.08)) * bare)
        # Smoked towards the brow and the frame, warm where the light falls through below.
        smoke = np.clip((250 - y) / 34, 0, 1) * 0.5
        rim = np.clip((np.hypot((side - 62) / 74, (y - 264) / 50) - 0.6) / 0.4, 0, 1)
        dark = np.maximum(smoke * 0.75, rim * 0.8)[:, None]
        out = out * (1 - dark) + np.array((34.0, 17, 6)) * dark
        glow = np.clip((y - 268) / 34, 0, 1) * (1 - 0.5 * rim)
        out += glow[:, None] * np.array((26.0, 14, 2))
        # Two slanted reflections across the glossy glass.
        lean = (x - MID) * 0.6 + y
        for at, width, amount in ((190, 9, 0.62), (207, 2.6, 0.45), (326, 10, 0.42), (344, 3, 0.3)):
            gleam = np.clip(1 - np.abs(lean - at) / width, 0, 1)
            out += gleam[:, None] * amount * np.array((235.0, 200, 140))
        brow = np.clip(1 - np.abs(y - 222 - (side / 126) ** 4 * 22) / 4, 0, 1) * np.clip((110 - side) / 30, 0, 1)
        out += brow[:, None] * np.array((60.0, 48, 34))
        out[normal[:, 2] < 0.15] = (46, 28, 14)
    elif part == "frame":
        out[:] = RIM * (1 + 0.3 * grain[:, None])
        # Dull over the nose, where the lens cuts through the top of the tube.
        out[(normal[:, 1] < -0.55) & ~((side < 48) & (y > 236) & (y < 304))] = (92, 82, 74)
        # The skirt behind the rim lies in its shadow, so the two read apart.
        out[d < pilot.goggle_depth(x) - 5] = (17, 14, 12)
    elif part in ("dome", "cup"):
        out[:] = WHITE
        out = scuffed(out, where)
        if part == "dome":
            angle = np.degrees(np.abs(np.arctan2((x - MID) / pilot.RX, (d - pilot.HD) / pilot.RD)))
            edge = pilot.edge_height(angle)
            over = edge - y
            dark = (58.0, 51, 45)
            # Side panel over the ear: up behind the brow, across under the crown, and round to the nape.
            front = 52 + np.clip((y - 175) / 60, 0, 1) * 4
            top = 128 - 0.06 * (angle - 60)
            corner = np.maximum(front - angle, 0) * 3.0
            panel = np.where(angle < front + 9, np.hypot(np.maximum(front + 9 - angle, 0) * 3.0, np.maximum(top + 27 - y, 0)) - 27, top - y)
            panel = np.where(y > top + 27, (front - angle) * 3.0, panel)
            low = over > 30
            line = np.where(low, panel, 99.0)
            # Raised plate: lit along its edge, its shadow on the shell beside it.
            out *= (1 + 0.07 * (line < 0) - 0.34 * np.clip(1 - np.abs(line - 7) / 9, 0, 1) * (line > 0))[:, None]
            ink(out, line, 3.4, dark, 3)
            ink(out, line + 6.5, 1.5, (246, 240, 224), 3, amount=0.85)
            # The seam of the brow plate, and the rear panel's lower line.
            ink(out, np.where((angle > 12) & (angle < front), over - 48, 99), 3.2, dark, 3, amount=0.8)
            ink(out, np.where(angle > 118, y - 318 + 0.12 * (angle - 118), 99), 3.2, dark, 3, amount=0.8)
            shade = np.clip(1 - np.abs(over - 26) / 16, 0, 1)
            out *= (1 - 0.35 * shade)[:, None]
            out[over < (22 if len(where) > 30000 else 34)] = RIM + 6
            # Small countersunk screws, each on its own.
            for turn, height in ((19, 188), (44, 176), (62, 168), (66, 290), (100, 160), (140, 150), (150, 296), (168, 300)):
                r = np.hypot((angle - turn) * 2.9, y - height)
                spot(out, r, 7.4, (70, 62, 54), 2.4)
                spot(out, r + (y - height) * 0.35, 3.2, (150, 142, 126), 2.4)
            # The dark strap, also where it is only paint.
            strap = (side < 29) & (over >= 20)
            out[strap] = WEB * (1 + 0.25 * grain[strap, None])
            ink(out, np.where(over >= 20, side - 31, 99), 2, (96, 88, 78))
        else:
            # Raised disc on the ear dome with its three screws.
            r = np.hypot((d + 22) / 84, (y - 298) / 90)
            spot_ = np.clip((168 - side) / 3 + 0.5, 0, 1)[:, None]
            out = out * (1 - spot_) + (RIM + 8) * spot_
            # The step between shell and plate: dark in the corner, bright along the lip.
            ink(out, u - 306, 3.2, (52, 46, 40), 3)
            ink(out, u - 295, 1.6, (248, 242, 226), 3, amount=0.9)
            for dd, dy in ((-64, 330), (-34, 246), (30, 308)):
                screw = np.hypot(d - dd, y - dy)
                spot(out, screw, 8.6, (64, 57, 50), 2.4)
                spot(out, screw, 5.2, (168, 160, 146))
    elif part == "comb":
        out[:] = WEB * (1 + 0.3 * grain[:, None])
        ink(out, side - 20, 1.6, (112, 98, 74), amount=0.8)
        buckle = (d > 40) & (y > 140) & (y < 176)
        out[buckle] = WEB * 1.5
        out[buckle & ((np.abs(y - 143) < 3) | (np.abs(y - 173) < 3))] = (24, 21, 19)
    elif part == "rim":
        out[:] = np.array((46.0, 38, 32)) * (0.75 + 0.5 * noise(where, 12, 48))[:, None]
        out *= np.clip(1 - 0.45 * normal[:, 1], 0.7, 1.5)[:, None]
        # Brown cheek pads inside the opening, quilted.
        pad = np.clip((side < 128) & (d > -30) & (y > 262), 0, 1)[:, None] * 0.75
        out = out * (1 - pad) + np.array((92.0, 66, 46)) * (0.8 + 0.4 * noise(where, 10, 50))[:, None] * pad
        ink(out, np.where(pad[:, 0] > 0, (y - 300 + 0.2 * side) % 26 - 13, 99), 1.6, (40, 28, 20))
    elif part == "knob":
        up = np.clip(0.5 - 0.6 * normal[:, 1], 0, 1)[:, None]
        out[:] = np.array((128.0, 74, 4)) * (1 - up) + np.array((236.0, 178, 34)) * up
        out += np.clip(np.clip(-normal[:, 1], 0, 1) * 2.2 - 1.1, 0, 1)[:, None] * np.array((30.0, 60, 110))
    elif part == "collet":
        out[:] = (58.0, 50, 42)
    elif part == "tab":
        out[:] = WEB * (0.9 + 0.25 * (np.sin(y * 1.1) > 0))[:, None]
    elif part == "mic":
        out[:] = (38.0, 34, 32)
        out[normal[:, 1] < -0.5] = (92, 82, 72)
        out[(np.abs(x - 398) < 5) | (np.abs(x - 470) < 4)] = (70, 62, 54)
    elif part == "foam":
        out[:] = (34.0, 31, 30)
        out *= (0.6 + noise(where, 4, 45))[:, None]
    elif part in ("glove", "guard"):
        out[:] = LEATHER * np.array((1.12, 1.08, 1.05)) * (0.72 + 0.56 * noise(where, 12, 7))[:, None]
        down = (y - 754) + (u - 214) * -0.3
        # Worn light on what stands up, dark where the leather folds.
        out *= np.clip(1 - 0.4 * normal[:, 1] + 0.12 * normal[:, 2], 0.7, 1.45)[:, None]
        ink(out, down - 14, 2.4, (24, 17, 13))
        ink(out, down - 19, 1.5, (120, 94, 68), amount=0.7)
        for at in (108, 134, 156):
            ink(out, np.where(d < 52, down - at, 99), 1.8, (22, 16, 12), amount=0.8)
            ink(out, np.where(d < 52, down - at - 4, 99), 2.2, (104, 82, 64), amount=0.45)
        ink(out, np.where((down > 24) & (down < 84), np.abs(d - 2) - 26, 99), 1.4, (118, 92, 66), amount=0.7)
        if part == "guard":
            edge = np.maximum(np.abs(a), np.abs(b))
            out *= 1.28
            ink(out, (edge - 0.98) * 22, 2.4, (24, 17, 13))
            ink(out, (edge - 0.74) * 22, 1.2, (128, 100, 72), amount=0.8)
    elif part == "boot":
        worn = noise(where, 26, 8)
        out[:] = np.array((40.0, 28, 20)) * (0.72 + 0.55 * worn)[:, None]
        out *= (0.86 + 0.28 * noise(where, 6, 9))[:, None]
        toe = (d > 92) & (y > 1372)
        rub = (np.clip(0.35 + worn * 0.8, 0, 1) * toe)[:, None]
        out = out * (1 - rub) + np.array((98.0, 74, 52)) * rub
        # Stitched toe cap, heel counter and the padded ankle.
        cap = d - 96 + 0.5 * (y - 1420)
        out[np.abs(cap) < 3.5] *= 0.4
        out[(np.abs(cap - 10) < 2.4) & ((x % 11) < 6)] = (156, 118, 76)
        out[(np.abs(d + 50 - 0.3 * (y - 1420)) < 2.6) & (y > 1370)] = (132, 100, 66)
        out[np.abs(y - 1352) < 5] *= 1.6
        out[y < 1300] *= 0.6
        u_ = MID - side
        tongue = (d > 16) & (np.abs(u_ - 344) < 31) & (y < 1420) & (y > 1290) & (cap < -6)
        out[tongue] = (24.0, 17, 12)
        step = (y + 0.35 * d) % 27
        lace = tongue & ((np.abs(step - 6 - np.abs(u_ - 344) * 0.2) < 4.6) | (np.abs(step - 19 + np.abs(u_ - 344) * 0.2) < 4.6))
        out[lace] = (30, 22, 16)
        hole = np.hypot(step - 6, np.abs(u_ - 344) - 34)
        eyelet = (d > 16) & (y < 1420) & (y > 1290) & (cap < -6)
        out[eyelet & (hole < 6.5)] = (128, 110, 84)
        out[eyelet & (hole < 2.6)] = (22, 17, 12)
    elif part == "lace":
        out[:] = np.array((74.0, 56, 40)) * np.clip(0.8 - 0.55 * normal[:, 1], 0.35, 1.5)[:, None]
        out *= (0.86 + 0.28 * (np.sin((x + y) * 0.8) > 0))[:, None]
    elif part == "sole":
        out[:] = np.array((66.0, 50, 36)) * (0.78 + 0.44 * noise(where, 16, 19))[:, None]
        # Dark between the lugs, worn light along their edges.
        cx = np.where(x < MID, 346, 2 * MID - 346)
        if len(where) > 4000:
            far = cKDTree(pilot.ff.foot(720, 101, -127, 210, 1484)[:, [0, 2]]).query(np.column_stack([MID - side, d]))[0]
        recess = (y > 1470) & (far > 7) & (normal[:, 1] < 0.6) if len(where) > 4000 else y > 1480
        out[recess] = (19, 14, 11)
        ink(out, np.where(recess, 99, y - 1474), 1.8, (112, 88, 62), 2.4, amount=0.7)
        ink(out, y - 1468, 1.8, (22, 16, 12), 2.4)
        # Underneath: two rows of bars on dark rubber.
        under = normal[:, 1] > 0.6
        bars = ((d + 0.35 * np.abs(MID - side - 340)) % 34 < 20) & (np.abs(MID - side - 340) > 6)
        out[under] = np.where(bars[under, None], np.array((58.0, 45, 34)), np.array((22.0, 17, 13))) * (0.8 + 0.4 * noise(where[under], 14, 20))[:, None]
        welt = y < 1460
        out[welt] = np.array((68.0, 49, 33)) * (0.8 + 0.4 * noise(where[welt], 14, 21))[:, None]
        run = (np.arctan2(x - cx, (d - 40) / 1.7) * 130) % 13
        out[(np.abs(y - 1455) < 1.8) & (run < 8)] = (108, 82, 52)
    elif part in ("strap", "chest", "belt"):
        web = 0.9 + 0.18 * (np.sin((y if part == "strap" else x + d) * 0.7) > 0) + 0.1 * np.sin(np.abs(a) * 27)
        out[:] = WEB * web[:, None]
        edge = np.abs(a) if part == "strap" else np.abs(b)
        if part == "belt":
            out[:] = np.array((50.0, 41, 33)) * (0.78 + 0.44 * noise(where, 13, 49))[:, None]
            edge = np.abs(b) * 0.95
        out[edge > 0.84] = (24, 21, 18)
        if part == "belt":
            out[(np.abs(edge - 0.7) < 0.08) & (((d + x) % 11) < 7)] = (92, 72, 48)
        else:
            out[(np.abs(edge - 0.7) < 0.055) & ((y % 12) < 8)] = (124, 96, 50)
        if part == "strap":
            # Yellow stitched box where each strap is sewn down.
            box = (d > 0) & (y > 778) & (y < 832)
            v = (y - 805) / 27
            rim = np.maximum(np.abs(a) / 0.75, np.abs(v))
            out[box & (np.abs(rim - 0.9) < 0.1)] = (196, 148, 46)
            out[box & (rim < 0.9) & (np.abs(np.abs(a) / 0.75 - np.abs(v)) < 0.13)] = (196, 148, 46)
    elif part == "buckle":
        out[:] = STEEL * (0.82 + 0.3 * noise(where, 9, 47))[:, None]
        out[normal[:, 1] < -0.4] = (226, 222, 210)
        out[normal[:, 1] > 0.45] = (96, 90, 80)
        out = scuffed(out, where, (110.0, 96, 76))
    elif part == "pouch":
        out[:] = np.array((54.0, 45, 36)) * (0.82 + 0.36 * noise(where, 14, 46))[:, None]
        face_on = normal[:, 2] > 0.5
        out[face_on & (np.abs(y - 866) < 3)] = (20, 17, 14)
        out[face_on & (np.abs(y - 856) < 2) & ((x % 9) < 5)] = (132, 108, 70)
        out[y < 848] *= 1.3
        snap = np.hypot(side - 146, y - 876)
        out[face_on & (snap < 9)] = (30, 26, 22)
        out[face_on & (snap < 6)] = (156, 144, 116)
    out += grain[:, None] * 8
    return np.clip(out, 0, 255)


def patch(colour, local):
    """White roundel with a red rescue star on each shoulder."""
    a, b = local.T
    r = np.hypot(a, b)
    colour = colour.copy()
    ink(colour, np.maximum(r - 1.1, 0), 0.02, (30, 24, 20), 0.01)
    # A stitched rim round the white field, every edge soft enough for the small maps.
    ink(colour, r - 0.93, 0.02, (74, 62, 50), 0.05)
    ink(colour, np.maximum(r - 0.8, 0), 0.03, (222, 214, 198), 0.07)
    star = np.full(len(a), 9.0)
    for turn in (0, np.pi / 3, -np.pi / 3):
        along = a * np.sin(turn) + b * np.cos(turn)
        across = a * np.cos(turn) - b * np.sin(turn)
        star = np.minimum(star, np.maximum(np.abs(along) - 0.62, np.abs(across) - 0.13))
    ink(colour, np.maximum(star, 0), 0.03, (172, 26, 20), 0.07)
    return colour


def lapel_drawn(where, local):
    return fabric("lapel", where, local)


shared_fabric = fabric


def bake_fabric(part, where, local):
    colour = shared_fabric(part, where, local)
    return patch(colour, local) if part == "patch" else colour


base.fabric, base.drawn, base.draw_face = bake_fabric, drawn, draw_face
base.draw_shield = lambda: None
DOME_TURN = 0.62


def unwrap(points, faces, part, size):
    """The right side repeats the left one, so both share their map: twice the pixels for everything.

    Helmet, visor and cloth carry the fine work. The half shell is unrolled as one fan: its only cut runs under the strap.
    """
    gain = np.select(
        [part == "face", part == "shield", part == "dome", part == "cup", np.isin(part, ["glove", "guard", "buckle"]), part == "patch",
         np.isin(part, ["jacket", "sleeve", "boot", "collar", "lapel", "cuff", "leg", "strap"]), np.isin(part, ["neck", "knit", "pack", "rim", "tab", "belt", "lace"]), (part == "sole"), np.isin(part, ["hair"]) | np.char.startswith(part.astype(str), "raw") | (part == "seat")],
        [1.15, 1.75, 1.45, 1.4, 1.2, 1.5, 1.3, 0.55, 0.75, 0.3],
        1.0,
    )
    if size < 300:
        gain[part == "face"], gain[part == "shield"] = 2.2, 2.4
    # Close together: far out the coordinates lose their fine digits, which once cut the face in two at the mouth.
    offset = {k: i * 1200.0 for i, k in enumerate(sorted(np.unique(part), key=lambda k: k != "face"))}
    flat = points.copy()
    head = np.flatnonzero(part == "face")
    turn = np.arctan2(points[head, 0] - MID, points[head, 2] - pilot.FACE_D)
    grid = head[:-1].reshape(-1, base.FACE_TURNS[size])
    turn = np.sign(turn) * np.where(np.abs(turn) < 1.5, np.abs(turn), 1.5 + (np.abs(turn) - 1.5) * 0.3)
    flat[head, 0], flat[head, 2] = MID + turn * 95, 0
    flat[grid[:, 0], 0], flat[grid[:, -1], 0] = MID - 190, MID + 190
    flat[head[-1]] = MID, points[head, 1].max() + 40, 0
    dome = np.flatnonzero(part == "dome")
    dx, dd = (points[dome, 0] - MID) / pilot.RX, (points[dome, 2] - pilot.HD) / pilot.RD
    angle = np.abs(np.arctan2(dx, dd))
    reach = np.pi / 2 - np.arcsin(np.clip((pilot.HY - points[dome, 1]) / pilot.RY, -1, 1))
    flat[dome] = np.column_stack([MID + np.sin(angle * DOME_TURN) * reach * 185, np.cos(angle * DOME_TURN) * reach * 185, np.zeros(len(dome))])
    # The glass lies flat in one piece: a seam at the nose notch sparkles in the small maps.
    flat[part == "shield", 2] = 0
    spaced = flat * gain[:, None] + [[offset[k], 0, 0] for k in part]
    n, step = pilot.TWIN["faces"], pilot.TWIN["step"]
    own = np.concatenate([np.arange(n), np.arange(2 * n, len(faces))])
    atlas = base.xatlas.Atlas()
    atlas.add_mesh(spaced.astype(np.float32), faces[own].astype(np.uint32))
    charts, pack = base.xatlas.ChartOptions(), base.xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 9 if size > 1000 else 14
    pack.resolution, pack.padding, pack.bruteForce = size, 9 if size > 1000 else 3, True
    atlas.generate(charts, pack)
    mapping, indices, uv = atlas[0]
    left = indices[:n]
    used, again = np.unique(left, return_inverse=True)
    again = again.reshape(left.shape) + len(mapping)
    indices = np.concatenate([left, again[:, [0, 2, 1]], indices[n:]])
    return np.concatenate([mapping, mapping[used] + step]), indices, np.concatenate([uv, uv[used]])


base.unwrap = unwrap
one_side = base.bake


def bake(*args):
    """The far tiers look their colours up on both sides."""
    *rest, (where, facing, owner, colour) = one_side(*args)
    # Only bare skin rots when he turns, never the olive cloth.
    size, indices, uv = base.SIZE[args[0]], rest[4], rest[5]
    used = base.raster(np.concatenate([uv * size, np.zeros((len(uv), 1))], 1)[indices], size, size)[0] >= 0
    x, y, d = where.T
    skin = np.zeros((size, size), np.uint8)
    throat = (owner == "jacket") & (d > 0) & (np.abs(x - MID) < (500 - y) * 0.42) & (y < 456)
    skin[used] = 255 * (np.isin(owner, ["face", "neck", "ear", "knit"]) | throat)
    Image.fromarray(np.where(used, skin, maximum_filter(skin, 5))).save(base.OUT / f"lod{args[0]}.skin.png")
    other = where * [-1, 1, 1] + [2 * MID, 0, 0], facing * [-1, 1, 1]
    return *rest, (np.concatenate([where, other[0]]), np.concatenate([facing, other[1]]), np.tile(owner, 2), np.tile(colour, (2, 1)))


base.bake = bake
base.GROUPS = {
    "jacket": ("jacket", "strap", "chest", "belt", "buckle", "pouch", "loop"),
    "collar": ("collar", "lapel"),
    "sleeve": ("sleeve", "patch"),
    "leg": ("leg", "pocket", "flap"),
    # The blouse is drawn afresh on every tier, so the painted harness stays on the far ones.
    "blouse": ("jacket",),
    "cuff": ("cuff",),
    "pack": ("pack",),
}
# Soft fill: the hem and the blousing must not turn black.
shade = base.shade


def lit(points, faces, where, facing):
    """The smooth shell takes an even light: the hard-edged shadows of ear cup and lamps looked like patches on it."""
    light = np.maximum(shade(points, faces, where, facing), 0.5)
    y = np.clip((pilot.HY - where[:, 1]) / pilot.RY, -1, 1)
    wide = np.maximum(np.sqrt(1 - y * y), 1e-3) ** 0.8
    across, ahead = (np.abs(v / wide) ** (1 / 0.92) for v in ((where[:, 0] - MID) / pilot.RX, (where[:, 2] - pilot.HD) / pilot.RD))
    shell = (np.abs(np.hypot(across, ahead) - 1) < 0.03) & (where[:, 1] < 372)
    return np.where(shell, 0.72 - 0.2 * facing[:, 1], light)


base.shade = lit
base.sculpt, base.MID, base.space = pilot.sculpt, MID, pilot.space
base.OUT = Path.home() / "Workspace/trellis-highs/astra-live-helicopter-pilot/sculpted/downstream/fal-trellis-2/matched"

if __name__ == "__main__":
    base.main()
