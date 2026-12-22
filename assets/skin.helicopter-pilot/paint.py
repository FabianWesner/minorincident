"""Draw every piece of sculpt.py from its own shape, with the firefighter's unwrap and baked shade.

    nice -n 10 ~/.venvs/3dpipeline/bin/python assets/skin.helicopter-pilot/paint.py

Writes lod0..2.glb (calm face) and lod0..2.fear.png where reconstruction.py looks for a matched scan.
"""

from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import sculpt as pilot  # noqa: E402

# The firefighter's paint.py imports "sculpt": give it his own.
sys.modules["sculpt"] = pilot.ff
base = pilot.load("ff_paint", HERE.parent / "skin.firefighter-alive/paint.py")
sys.modules["sculpt"] = pilot

MID, WIDTH = pilot.MID, base.WIDTH
noise, bump, thread, sample, folds = base.noise, base.bump, base.thread, base.sample, base.folds

SKIN = np.array((236.0, 162, 116))
OLIVE = np.array((86.0, 69, 25))
WEB = np.array((44.0, 38, 32))
LEATHER = np.array((52.0, 39, 30))
WHITE = np.array((198.0, 190, 172))
RIM = np.array((34.0, 29, 26))
STEEL = np.array((172.0, 170, 164))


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
    blush(MID, 297, 13, 6, (170, 86, 60), 0.8)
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
        ix, iy, ir = cx - side * 5, cy + 3, 23 if not fear else 18
        oval(ix, iy, ir, ir + 1, (60, 26, 10))
        oval(ix, iy + 1, ir - 3.5, ir - 2.5, (150, 76, 22))
        oval(ix, iy + 8, ir - 9, ir - 13, (214, 130, 36))
        oval(ix, iy, ir * 0.55, ir * 0.58, (24, 10, 6))
        oval(ix - 8, iy - 8, 6.5, 6.5, (255, 255, 255))
        oval(ix + 7, iy + 9, 3, 3, (255, 232, 190))
        lid = []
        for t in np.linspace(-1, 1, 25):
            x = cx + side * t * (rx + 3)
            top = cy - (ry + 1) * np.sqrt(max(0, 1 - t * t * 0.92))
            if not fear:
                top = max(top, cy - 23 + 3 * t)
            lid.append((x * k, top * k))
        draw.polygon(lid + [(x, y - 16 * k) for x, y in lid[::-1]], fill=tuple(int(v) for v in SKIN * [0.9, 0.8, 0.76]))
        draw.line(lid, fill=(48, 22, 12), width=7 * k, joint="curve")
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
        draw.line([((MID - 30) * k, 322 * k), ((MID - 14) * k, 328 * k), ((MID + 4) * k, 329 * k), ((MID + 20) * k, 325 * k), ((MID + 33) * k, 316 * k)],
                  fill=(128, 46, 34), width=6 * k, joint="curve")
        draw.line([((MID - 9) * k, 340 * k), ((MID + 10) * k, 339 * k)], fill=(206, 110, 84), width=4 * k)
    return np.asarray(image.resize((WIDTH, 460), Image.Resampling.LANCZOS)).astype(np.float32)


def seam(colour, distance, width=2.2):
    """A thin sewn seam: a dark groove with a lit lip."""
    colour[np.abs(distance) < width] *= 0.62
    colour[np.abs(distance - width * 2.2) < width] *= 1.14


def creases(where):
    """A few broad soft folds where the suit blouses and bends."""
    x, y, d = where.T
    u = np.abs(x - MID)
    light = np.zeros(len(where))
    # height, slant, reach up and down, strength
    for at, slant, width, amount in (
        (588, 0.45, 11, 0.8), (668, -0.5, 9, 0.7), (772, 0.2, 9, 0.5), (846, -0.12, 9, 0.6),
        (1012, 0.35, 12, 0.7), (1150, -0.3, 11, 0.8), (1235, 0.14, 9, 1.0), (1292, -0.1, 7, 0.8),
    ):
        line = y - at - slant * (u - 120) - 16 * (noise(where, 60, 21) - 0.5)
        fade = np.clip(noise(where, 90, 22 + int(at) % 7) * 2.2 - 0.5, 0, 1)
        light += amount * fade * (bump(line, -width, width) - bump(line, width, width))
    return 1 + 0.26 * np.clip(light, -1, 1)


def webbing(colour, mask, across, along, half):
    """Black woven strap with stitched edges."""
    web = WEB * (0.84 + 0.3 * (np.sin(along[mask] * 1.1) > 0))[:, None]
    edge = np.abs(across[mask]) / half
    web[edge > 0.86] = (22, 19, 16)
    web[(edge > 0.64) & (edge < 0.76) & ((along[mask] % 12) < 8)] = (132, 104, 60)
    colour[mask] = web


def fabric(part, where, local):
    """Olive canvas flight suit."""
    x, y, d = where.T
    side = np.abs(x - MID)
    front = d > 0
    a, b = local.T
    colour = np.tile(OLIVE, (len(where), 1))
    colour *= creases(where)[:, None]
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
        strap = (np.abs(side - 89) < 27) & (y < 850)
        webbing(colour, strap, side - 89, y, 27)
        webbing(colour, (side < 150) & (np.abs(y - 691) < 30) & front, y - 691, x, 30)
        webbing(colour, (y > 796) & (y < 828), y - 812, x + d, 16)
        rim = np.maximum(np.abs(side - 89) / 36, np.abs(y - 566) / 40)
        colour[front & (rim < 1) & (rim > 0.6)] = STEEL
        rim = np.maximum(side / 30, np.abs(y - 691) / 52)
        colour[front & (rim < 1) & (rim > 0.6)] = STEEL
    elif part == "sleeve":
        seam(colour, y - 726 - 0.2 * (side - 270))
        seam(colour, np.where(y < 690, d + 4, 99))
        cuff = y > 724
        colour[cuff] *= 1.07
        # Torn holes in the upper sleeves: dark lining inside a frayed, lit lip.
        u = MID - side
        rip = np.hypot((u - 306) / 30, (y - 586 + 0.55 * (u - 306)) / 16) + (noise(where, 8, 31) - 0.5) * 0.7
        rip[d < -20] = 9
        colour[rip < 1.45] = OLIVE * 1.55
        colour[rip < 1.12] = (20.0, 12, 8)
        colour[rip < 0.55] = (70.0, 44, 30)
    elif part == "leg":
        seam(colour, np.where(side > 120, d + 4, 99))
        seam(colour, np.where(y > 1270, y - 1300, 99))
        fly = front & (side < 34) & (y < 960)
        seam(colour, np.where(fly, side - 32, 99))
    elif part in ("collar", "lapel"):
        colour = np.tile(OLIVE * 1.3, (len(where), 1))
        if part == "lapel":
            rim = np.maximum(np.abs(a), np.abs(b))
            seam(colour, (rim - 0.72) * 30, 1.6)
            colour[rim > 0.93] *= 0.55
        else:
            colour[b < 0.3] *= 1.1
            colour[b > 0.8] *= 0.7
    elif part in ("pocket", "flap"):
        rim = np.maximum(np.abs(a), np.abs(b))
        seam(colour, (rim - 0.8) * 42)
        colour *= 1.1 if part == "flap" else 0.98
        colour[rim > 0.965] *= 0.55
        if part == "flap":
            snap = np.hypot(a * 40, (b - 0.1) * 26)
            colour[snap < 11] = (24, 20, 16)
            colour[snap < 7] = (130, 122, 100)
            colour[snap < 2.5] = (60, 54, 42)
        else:
            colour[np.abs(a) < 0.04] *= 0.72
    elif part == "pack":
        colour = np.tile(OLIVE * 0.72, (len(where), 1))
        seam(colour, side - 92, 3)
        seam(colour, y - 560, 3)
        webbing(colour, np.abs(side - 60) < 20, side - 60, y, 20)
    weave = (noise(where, 3.2, 5) - 0.5) * 0.24 + (noise(where, 26, 6) - 0.5) * 0.1
    colour *= 1 + weave[:, None]
    soot = np.clip(noise(where, 45, 12) - 0.64, 0, 1) * 1.3 * (0.5 + 0.5 * bump(y, 1250, 140) + 0.4 * bump(y, 1060, 90))
    soot = np.clip(soot, 0, 1)
    colour = colour * (1 - soot[:, None]) + np.array((56.0, 40, 22)) * soot[:, None]
    return colour


def scuffed(out, where, dirt=(96.0, 74, 52)):
    """Chipped, grimy lacquer."""
    grime = np.clip(noise(where, 30, 41) - 0.58, 0, 1)[:, None] * 0.75
    out = out * (1 - grime) + np.array(dirt) * grime
    chip = noise(where, 9, 42) * noise(where, 26, 43)
    out[chip > 0.62] = out[chip > 0.62] * 0.62
    return out * (0.96 + 0.08 * noise(where, 24, 44))[:, None]


def drawn(part, where, normal, local, face, plate):
    x, y, d = where.T
    side = np.abs(x - MID)
    u = MID - side
    a, b = local.T
    out = np.zeros((len(where), 3))
    grain = noise(where, 9) - 0.5
    if part in ("lapel", "pack"):
        return fabric(part, where, local)
    if part == "face":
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
        out[:] = (138.0, 128, 116)
    elif part == "hair":
        curl = noise(where * [1, 0.45, 1], 11, 2) + 0.5 * noise(where, 5, 3)
        out[:] = np.array((88.0, 46, 20)) * np.clip(0.4 + curl * 0.8, 0.5, 1.5)[:, None]
    elif part == "shield":
        # The eyes seen through amber glass.
        out = sample(face, x, np.clip(y, 0, 459)) * [0.5, 0.35, 0.22]
        rim = np.clip((np.hypot((side - 62) / 74, (y - 262) / 52) - 0.68) / 0.4, 0, 1)[:, None]
        out = out * (1 - rim) + np.array((52.0, 26, 6)) * rim
        # Two slanted reflections across the glossy glass.
        lean = (x - MID) * 0.6 + y
        for at, width, amount in ((212, 6, 0.3), (228, 2.5, 0.2), (322, 5, 0.12)):
            gleam = np.clip(1 - np.abs(lean - at) / width, 0, 1)
            out += gleam[:, None] * amount * np.array((235.0, 200, 140))
        brow = np.clip(1 - np.abs(y - 222 - (side / 126) ** 4 * 22) / 4, 0, 1) * np.clip((110 - side) / 30, 0, 1)
        out += brow[:, None] * np.array((130.0, 110, 80))
        out[normal[:, 2] < 0.15] = (46, 28, 14)
    elif part == "frame":
        out[:] = RIM * (1 + 0.3 * grain[:, None])
        out[normal[:, 1] < -0.55] = (86, 76, 68)
    elif part in ("dome", "cup"):
        out[:] = WHITE
        out = scuffed(out, where)
        if part == "dome":
            angle = np.arctan2((x - MID) / pilot.RX, (d - pilot.HD) / pilot.RD)
            edge = np.interp(np.degrees(np.abs(angle)), *pilot.EDGE)
            over = edge - y
            out[over < 24] = RIM + 10
            # Moulded seam panels above the ear cups.
            out[(np.abs(over - 42) < 5.5) & (np.abs(angle) > 0.2)] = (58, 52, 47)
            out[(np.abs(np.abs(angle) - 0.96) < 0.042) & (over > 42) & (y > 122)] = (58, 52, 47)
            out[(np.abs(y - 122) < 5) & (np.abs(angle) > 0.96) & (np.abs(angle) < 2.5)] = (58, 52, 47)
            for turn, height in ((0.34, 44), (-0.34, 44), (0.8, 46), (-0.8, 46), (1.15, 96), (-1.15, 96), (2.2, 60), (-2.2, 60)):
                r = np.hypot((angle - turn) * 150, over - height - 8)
                out[r < 8] = (74, 68, 62)
                out[r < 4.5] = (170, 164, 150)
            # The dark strap, also where it is only paint.
            strap = (side < 30) & (over >= 24)
            out[strap] = WEB * (1 + 0.25 * grain[strap, None])
            out[(np.abs(side - 31) < 2) & (over >= 24)] *= 0.6
            # Rivets along the padded edge and beside the strap.
            rivets = [np.hypot((angle - turn) * 165, over - 72) for turn in (0.36, -0.36, 0.72, -0.72, 2.3, -2.3, 2.8, -2.8)]
            rivets += [np.hypot(side - 46, y - h) * (d > 0) + 99 * (d <= 0) for h in (92, 150)]
            for r in rivets:
                out[r < 9] = (66, 60, 54)
                out[r < 5.5] = (176, 170, 156)
                out[(r < 2)] = (232, 228, 216)
        else:
            r = np.hypot((d + 22) / 76, (y - 302) / 82)
            out[(r > 0.9)] = RIM + 6
            out[(np.abs(r - 0.64) < 0.035)] *= 0.55
            for dd, dy in ((-62, 280), (-60, 336), (18, 320)):
                screw = np.hypot(d - dd, y - dy)
                out[screw < 8] = (70, 64, 58)
                out[screw < 4] = (160, 154, 142)
    elif part == "comb":
        out[:] = WEB * (1 + 0.3 * grain[:, None])
        out[np.abs(side - 20) < 2.2] = (104, 92, 76)
        buckle = (d > 40) & (y > 118) & (y < 160)
        out[buckle] = WEB * 1.5
        out[buckle & ((np.abs(y - 122) < 3) | (np.abs(y - 156) < 3))] = (24, 21, 19)
    elif part == "rim":
        out[:] = RIM * (1 + 0.4 * grain[:, None])
        out[normal[:, 1] < -0.5] = (82, 72, 62)
    elif part == "knob":
        out[:] = (214.0, 156, 16)
        out[normal[:, 1] > 0.35] = (150, 96, 8)
        out[normal[:, 1] < -0.3] = (244, 196, 46)
        out[(normal[:, 1] < -0.4) & (normal[:, 0] * np.sign(x - MID) > 0.25)] = (255, 236, 150)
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
    elif part == "glove":
        out[:] = LEATHER * (0.78 + 0.45 * noise(where, 12, 7))[:, None]
        down = (y - 754) + (u - 214) * -0.3
        # Gauntlet cuff, knuckle roll and the seams of the fingers.
        cuff = down < 26
        out[cuff] *= 0.8
        out[np.abs(down - 28) < 3] = (108, 82, 56)
        out[np.abs(down + 18) < 2] = (96, 74, 52)
        out[np.abs(down - 104) < 7] *= 1.55
        out[np.abs(down - 114) < 2.5] *= 0.5
        for at in (138, 156):
            out[np.abs(down - at) < 2] *= 0.6
        out[(down > 44) & (down < 92) & (np.abs(np.abs(d - 2) - 18) < 1.8)] = (112, 88, 62)
        out[normal[:, 1] < -0.45] *= 1.25
    elif part == "boot":
        worn = noise(where, 26, 8)
        out[:] = np.array((34.0, 23, 16)) * (0.72 + 0.55 * worn)[:, None]
        out *= (0.86 + 0.28 * noise(where, 6, 9))[:, None]
        toe = (d > 92) & (y > 1372)
        rub = (np.clip(worn * 1.5 - 0.3, 0, 1) * toe)[:, None]
        out = out * (1 - rub) + np.array((88.0, 62, 40)) * rub
        # Stitched toe cap, heel counter and the padded ankle.
        cap = d - 96 + 0.5 * (y - 1420)
        out[np.abs(cap) < 3.5] *= 0.4
        out[(np.abs(cap - 10) < 2.4) & ((x % 11) < 6)] = (156, 118, 76)
        out[(np.abs(d + 50 - 0.3 * (y - 1420)) < 2.6) & (y > 1370)] = (132, 100, 66)
        out[np.abs(y - 1352) < 5] *= 1.6
        out[y < 1300] *= 0.6
        u_ = MID - side
        tongue = (d > 16) & (np.abs(u_ - 344) < 31) & (y < 1420) & (y > 1290) & (cap < -6)
        out[tongue] = (34.0, 25, 18)
        step = (y + 0.35 * d) % 27
        lace = tongue & ((np.abs(step - 6 - np.abs(u_ - 344) * 0.2) < 3.6) | (np.abs(step - 19 + np.abs(u_ - 344) * 0.2) < 3.6))
        out[lace] = (124, 100, 68)
        hole = np.hypot(step - 6, np.abs(u_ - 344) - 34)
        eyelet = (d > 16) & (y < 1420) & (y > 1290) & (cap < -6)
        out[eyelet & (hole < 6)] = (176, 154, 116)
        out[eyelet & (hole < 2.6)] = (22, 17, 12)
    elif part == "sole":
        lug = np.sin(np.arctan2(x - np.where(x < MID, 346, 2 * MID - 346), (d - 35) / 2) * 15) > -0.15
        out[:] = np.array((46.0, 34, 24)) * np.where(lug | (y < 1466), 1.15, 0.35)[:, None]
        out *= (0.75 + 0.5 * noise(where, 18, 19))[:, None]
        out[(y > 1460) & (y < 1468)] *= 0.45
        out[y < 1458] = (84, 60, 38)
        out[(y < 1458) & ((np.arctan2(x - np.where(x < MID, 346, 2 * MID - 346), d - 35) * 26) % 3 < 1.6) & (y > 1452)] = (162, 128, 82)
    elif part in ("strap", "chest", "belt"):
        web = 0.82 + 0.34 * (np.sin((y if part == "strap" else x + d) * 1.2) > 0)
        out[:] = WEB * web[:, None]
        edge = np.abs(a) if part == "strap" else np.abs(b)
        if part == "belt":
            edge = np.where(y < 850, np.abs(y - 811) / 17, np.abs(y - 874) / 19)
        out[edge > 0.84] = (24, 21, 18)
        out[(edge > 0.62) & (edge < 0.74) & (((y + x) % 11) < 7)] = (128, 100, 58)
        if part == "strap":
            # Yellow stitched box where each strap is sewn down.
            box = (d > 0) & (y > 730) & (y < 786)
            v = (y - 758) / 27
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
        out[face_on & (np.abs(y - 874) < 3)] = (20, 17, 14)
        out[face_on & (np.abs(y - 864) < 2) & ((x % 9) < 5)] = (132, 108, 70)
        out[y < 856] *= 1.3
        snap = np.hypot(side - 116, y - 884)
        out[face_on & (snap < 9)] = (30, 26, 22)
        out[face_on & (snap < 6)] = (156, 144, 116)
    elif part == "pouch":
        out[:] = np.array((50.0, 42, 34)) * (0.8 + 0.4 * noise(where, 14, 46))[:, None]
        face_on = normal[:, 2] > 0.6
        out[face_on & (np.abs(y - 800) < 3)] = (20, 17, 14)
        out[face_on & (np.abs(y - 792) < 2) & ((x % 9) < 5)] = (124, 100, 64)
        snap = np.hypot(side - 108, y - 808)
        out[face_on & (snap < 7)] = (140, 128, 104)
    out += grain[:, None] * 8
    return np.clip(out, 0, 255)


def patch(colour, local):
    """White roundel with a red rescue star on each shoulder."""
    a, b = local.T
    r = np.hypot(a, b)
    colour = colour.copy()
    disc = r < 1.02
    colour[disc] = (30, 24, 20)
    colour[r < 0.84] = (222, 214, 198)
    arm = np.zeros(len(a), bool)
    for turn in (0, np.pi / 3, -np.pi / 3):
        along = a * np.sin(turn) + b * np.cos(turn)
        across = a * np.cos(turn) - b * np.sin(turn)
        arm |= (np.abs(along) < 0.66) & (np.abs(across) < 0.15)
    colour[arm] = (168, 26, 20)
    return colour


def lapel_drawn(where, local):
    return fabric("lapel", where, local)


shared_fabric = fabric


def bake_fabric(part, where, local):
    colour = shared_fabric(part, where, local)
    return patch(colour, local) if part == "patch" else colour


base.fabric, base.drawn, base.draw_face = bake_fabric, drawn, draw_face
base.draw_shield = lambda: None
firefighter_unwrap = base.unwrap


def unwrap(points, faces, part, size):
    """More map for the helmet and visor, which carry the fine work; less for what is hardly seen."""
    gain = np.select(
        [np.isin(part, ["dome", "cup"]), np.isin(part, ["patch", "glove", "boot"]), np.isin(part, ["hair", "sole", "pack", "knit"])],
        [1.8, 1.3, 0.7],
        1.0,
    )
    return firefighter_unwrap(points * gain[:, None], faces, part, size) if size > 1000 else firefighter_unwrap(points, faces, part, size)


base.unwrap = unwrap
base.GROUPS = {
    "jacket": ("jacket", "strap", "chest", "belt", "buckle", "pouch"),
    "collar": ("collar", "lapel"),
    "sleeve": ("sleeve", "patch"),
    "leg": ("leg", "pocket", "flap"),
    # The blouse is drawn afresh on every tier, so the painted harness stays on the far ones.
    "blouse": ("jacket",),
}
# Soft fill: the hem and the blousing must not turn black.
shade = base.shade
base.shade = lambda *args: np.maximum(shade(*args), 0.5)
base.sculpt, base.MID = pilot.sculpt, MID
base.OUT = Path.home() / "Workspace/trellis-highs/astra-live-helicopter-pilot/sculpted/downstream/fal-trellis-2/matched"

if __name__ == "__main__":
    base.main()
