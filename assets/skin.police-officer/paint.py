"""Dress the lofted police officer: every texel is coloured from its place on the body.

    ~/.venvs/3dpipeline/bin/python assets/skin.police-officer/paint.py

Writes lod0..2.glb (plus the frightened map lod0..2.fear.png and the bare-skin mask lod0..2.skin.png)
where tools/blender/figures/reconstruction.py looks for a matched scan.
"""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import map_coordinates
import trimesh

HERE = Path(__file__).resolve().parent


def load(name, path):
    spec = spec_from_file_location(name, path)
    module = module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


body = load("police_sculpt", HERE / "sculpt.py")
# The guardsman's rasteriser, chart packer and brush helpers.
brush = load("guard_paint", HERE.parent / "skin.national-guard/paint.py")
MID = body.MID
raster, normals, noise, line, ellipse, stroke = brush.raster, brush.normals, brush.noise, brush.line, brush.ellipse, brush.stroke

OUT = Path.home() / "Workspace/trellis-highs/astra-live-police-officer/sculpted/downstream/fal-trellis-2/matched"
SIZE = [2048, 512, 256]
SKIN = ("face", "ear", "neck", "forearm")
FLESH = np.array([228, 170, 136], float)

NAVY = (37, 47, 80)
SHIRT = (32, 42, 74)
BLUE = (86, 120, 172)
VEST = (39, 40, 48)
LEATHER = (38, 35, 36)
BRASS = np.array([214, 172, 80], float)


def lettering(text, width=680, height=290):
    """Tall embroidered capitals as a coverage mask."""
    font = None
    for path in ("/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"):
        if Path(path).exists():
            font = ImageFont.truetype(path, 300)
            break
    image = Image.new("L", (1600, 500), 0)
    ImageDraw.Draw(image).text((40, 40), text, font=font, fill=255, stroke_width=4, stroke_fill=255)
    return np.asarray(image.crop(image.getbbox()).resize((width, height), Image.Resampling.LANCZOS), float) / 255


NAME = lettering("POLICE")


def word(x, y, half_w, half_h, cy, soften):
    u = (x - (MID - half_w)) / (2 * half_w) * (NAME.shape[1] - 1)
    v = (y - (cy - half_h)) / (2 * half_h) * (NAME.shape[0] - 1)
    hit = map_coordinates(NAME, [v, u], order=1, mode="constant")
    return np.clip((hit - 0.5) * soften + 0.5, 0, 1)


def head(colour, where, facing, owner, fear, lod):
    """Smooth young skin, big round eyes, black brows, a small smile and a scuffed cheek."""
    x, y, d = where.T
    u, side = np.abs(x - MID), np.sign(x - MID)
    skin = np.isin(owner, SKIN)
    tone = np.tile(FLESH, (len(x), 1)) * (1 + 0.04 * (noise(where, 30, 41) - 0.5))[:, None]
    tone *= (1 - 0.1 * np.clip(facing[:, 1], -0.5, 1))[:, None]
    colour[skin] = tone[skin]
    neck = owner == "neck"
    colour[neck] *= np.array([0.86, 0.79, 0.74]) - 0.16 * np.clip((335 - y[neck]) / 40, 0, 1)[:, None]
    ear = owner == "ear"
    colour[ear] *= np.array([0.98, 0.87, 0.84])
    inner = ear & (np.hypot((d + 13) / 11, (y - 219) / 15) < 1) & (np.abs(facing[:, 0]) > 0.5)
    colour[inner] *= [0.82, 0.68, 0.64]
    face = owner == "face"

    def draw(mask, tone):
        colour[face] += (mask * front)[face, None] * (np.array(tone, float) - colour[face])

    front = np.clip((d - 8) / 14, 0, 1)
    cheeks = np.exp(-(((u - 60) / 23) ** 2) - ((y - 232) / 14) ** 2)
    draw(cheeks * 0.34, (232, 106, 82))
    freckle = np.zeros(len(x))
    for fx, fy in ((48, 225), (57, 229), (66, 224), (53, 236), (63, 235), (72, 230)):
        freckle = np.maximum(freckle, ellipse(u, y, fx, fy, 1.6, 1.6, 1.4))
    draw(freckle * 0.5, (150, 80, 50))
    draw(np.exp(-((u / 16) ** 4) - ((y - 222) / 15) ** 4) * 0.35, (236, 130, 96))
    draw(np.exp(-(((x - MID + 5) / 6) ** 2) - ((y - 216) / 5) ** 2) * 0.55, (255, 210, 176))
    draw(np.exp(-((u / 13) ** 2) - ((y - 237) / 3.6) ** 2) * 0.55, (150, 80, 56))
    big = [1.0, 1.06, 1.2][lod]
    for s in (-1, 1):
        cx, cy = MID + s * 45, 187
        rx, ry = 23.5 * big, (28 if fear else 25.5) * big
        draw(np.exp(-((np.hypot((x - cx) / (rx + 6), (y - cy) / (ry + 5))) ** 6)) * 0.18, (178, 102, 72))
        draw(ellipse(x, y, cx, cy - 2.5, rx + 2.4, ry + 1.4), (48, 26, 20))
        white = ellipse(x, y, cx, cy + 1, rx, ry)
        draw(white, (255, 253, 248))
        draw(white * np.clip((cy - ry * 0.55 - y) / 9, 0, 1) * 0.3, (170, 164, 176))
        ix, iy, r = cx - s * 3 + 1, cy + 1, (12.5 if fear else 19.5) * big
        draw(white * ellipse(x, y, ix, iy, r, r * 1.1), (36, 18, 12))
        draw(white * ellipse(x, y, ix, iy + 1, r * 0.84, r * 0.93), (66, 34, 24))
        glow = np.exp(-(((x - ix) / (r * 0.62)) ** 2) - ((y - iy - r * 0.55) / (r * 0.4)) ** 2)
        draw(white * ellipse(x, y, ix, iy + 1, r * 0.8, r * 0.9) * glow * 0.85, (176, 100, 44))
        draw(white * ellipse(x, y, ix, iy, r * 0.52, r * 0.6), (14, 8, 8))
        draw(ellipse(x, y, ix - r * 0.36, iy - r * 0.44, 5.6 * big, 6.2 * big), (255, 255, 255))
        if lod == 0:
            draw(ellipse(x, y, ix + r * 0.4, iy + r * 0.5, 2.4, 2.6), (255, 236, 212))
        lid_ = [(cx - s * (rx + 0.5), cy - ry * 0.25, 1.0), (cx - s * rx * 0.62, cy - ry * 0.8, 1.5), (cx, cy - ry - 0.5, 1.7), (cx + s * rx * 0.66, cy - ry * 0.78, 1.5), (cx + s * (rx + 4), cy - ry * 0.3, 0.6)]
        draw(stroke(x, y, lid_, 2.2), (34, 18, 14))
        up = -5 if fear else 0
        slope = -4 if fear else 1.5
        brow = [(MID + s * 14, 157 + slope * 0.6 + up, 0.8), (MID + s * 32, 154 + slope * 0.4 + up, 1.2), (MID + s * 54, 151 + up, 1.1), (MID + s * (70 if lod else 77), 157 + up, 0.45)]
        draw(stroke(x, y, brow, 6.4 * (1.15 if lod else 1)), (22, 18, 22))
    if fear:
        draw(ellipse(x, y, MID, 260, 16, 12), (122, 56, 44))
        draw(ellipse(x, y, MID, 261, 12, 9), (66, 16, 18))
    else:
        smile = [(MID - 27, 253, 0.7), (MID - 12, 259, 1.0), (MID + 5, 259.5, 1.0), (MID + 20, 255, 1.0), (MID + 29, 247, 0.85)]
        draw(stroke(x, y, smile, 2.4 * [1, 1.6, 2.3][lod]), (112, 46, 40))
        if lod == 0:
            draw(stroke(x, y, [(MID - 8, 268, 0.7), (MID + 10, 268, 0.7)], 2.4) * 0.3, (156, 86, 66))
    if lod == 0:
        # Two dry scratches on his right cheek.
        for line_ in ([(MID - 78, 224, 0.5), (MID - 66, 232, 1.0), (MID - 55, 242, 0.4)], [(MID - 79, 236, 0.4), (MID - 70, 242, 0.8), (MID - 64, 248, 0.3)]):
            draw(stroke(x, y, line_, 1.6) * 0.55, (128, 54, 46))
    colour[face] *= (1 - 0.24 * np.clip((160 - y[face]) / 22, 0, 1))[:, None]
    # Sideburns join the hair to the face.
    if lod:
        # Far away the back of the head and the nape are hair right up to the cap.
        colour[(face & (d < 14)) | (neck & (d < -14) & (y < 312))] = (26, 22, 26)
    burn = face & (u > 74 + 0.3 * np.clip(d, -20, 70) + 0.16 * np.clip(y - 150, 0, 80)) & (y < 226)
    colour[burn] = (30, 24, 28)


def dress(colour, where, facing, owner, local, lod):
    """Cloth, leather and brass."""
    x, y, d = where.T
    off = np.abs(x - MID)
    grain = noise(where, 2.6, 3) - 0.5
    weave = noise(where, 9.0, 5) - 0.5
    wear = noise(where, 17.0, 25)

    def fill(parts, tone):
        rows = np.isin(owner, parts)
        colour[rows] = tone
        return rows

    def shade(rows, mask, gain):
        colour[rows] *= (1 + (gain - 1) * np.clip(mask, 0, 1))[rows, None]

    def tint(rows, mask, tone):
        colour[rows] += (np.clip(mask, 0, 1)[:, None] * (np.array(tone, float) - colour))[rows]

    shirt = fill(["shirt"], SHIRT)
    sleeve = fill(["sleeve"], SHIRT)
    cuff = fill(["cuff"], BLUE)
    leaf = fill(["collar"], BLUE)
    legs = fill(["leg", "cargo", "flap", "pelvis"], NAVY)
    vest = fill(["vest", "strap", "strapbox", "web"], VEST)
    pouch = fill(["pouch", "lid"], (39, 39, 46))
    belt = fill(["belt"], LEATHER)
    crown = fill(["cap"], (30, 39, 74))
    band = fill(["capband"], (20, 22, 34))
    visor = fill(["visor"], (17, 19, 28) if lod == 0 else (6, 8, 14))
    fill(["liner"], (14, 14, 18))
    hair = fill(["curl"], (22, 19, 25))
    strands = np.clip((noise(where * [2.2, 0.2, 2.2], 8.0, 21) - 0.45) * 2.8, 0, 1)
    colour[hair] += (strands[:, None] * [20, 16, 17])[hair]
    if lod == 0:
        # Each lock: dark at the root, fine strands over its belly, a lighter ridge towards the tip.
        round_, along_ = local[:, 0], local[:, 1]
        slim = hair & (along_ > 0)
        colour[slim] *= (0.5 + 0.95 * np.clip(along_ * 1.25, 0, 1) ** 1.3)[slim, None]
        ridge = np.exp(-(((round_ - 0.5) / 0.13) ** 2)) * np.clip((along_ - 0.12) * 3, 0, 1) * np.clip((1.05 - along_) * 2.2, 0, 1)
        colour[slim] += (ridge[:, None] * [20, 17, 20])[slim]
        fine = np.clip(np.sin(round_ * 62) * 2 - 1.1, 0, 1) * np.clip(1.3 - np.abs(along_ - 0.55) * 2.2, 0, 1)
        colour[slim] += (fine[:, None] * [16, 13, 14])[slim]
    else:
        sheen = np.exp(-(((y - 156 - 12 * noise(where, 30, 61)) / 13) ** 2)) * strands
        colour[hair] += (sheen[:, None] * [30, 26, 28])[hair]

    # Shirt and sleeves: placket, seams, folds; the pale turned-up cuff.
    shade(shirt, line(x, MID, 1.5) * (facing[:, 2] > 0.4), 0.55)
    for by in (352, 384):
        brass_at = np.hypot(x - MID - 7, y - by)
        tint(shirt, np.clip(3.2 - brass_at, 0, 1) * (d > 30), (110, 140, 196))
    t = ((np.minimum(x, 2 * MID - x) - 505) * -89 + (y - 395) * 127) / (89**2 + 127**2)
    fold = np.sin(t * 34 + noise(where, 34, 9) * 6) * np.clip((t - 0.3) * 3, 0, 1)
    shade(sleeve, np.clip(fold, 0, 1), 0.82)
    shade(sleeve, np.clip(-fold, 0, 1), 1.16)
    shade(sleeve, line(t * 150, 38, 1.4), 0.66)
    shade(sleeve, np.clip((t - 0.9) * 12, 0, 1), 0.55)
    if lod:
        tint(sleeve, np.clip((t - 0.86) * 30, 0, 1), BLUE)
    shade(cuff, line(t * 150, 154, 2.4), 0.55)
    shade(cuff, line(t * 150, 160, 1.6), 1.25)
    shade(cuff, np.clip((t - 1.14) * 14, 0, 1), 0.72)
    shade(cuff, np.clip(np.sin(t * 90 + noise(where, 20, 8) * 5), 0, 1), 0.9)
    # Shoulder insignia: a gold shield over three cream bars, stitched straight onto the cloth.
    px = np.minimum(x, 2 * MID - x)
    across = (px - 474) * 0.82 + (y - 420) * 0.57  # towards the viewer's side of the arm
    down = (px - 474) * -0.57 + (y - 420) * 0.82  # down the arm
    on = sleeve & (d > -14)
    seat_ = np.maximum(np.abs(across) - 30, np.abs(down) - 33)
    tint(on, np.clip(-seat_, 0, 1), (38, 52, 96))
    tint(on, line(seat_, -1, 1.6) * (np.sin((across + down) * 1.1) > -0.4), (150, 132, 96))
    for at in (4, 14.5, 25):
        tint(on, np.clip(24 - np.abs(across), 0, 1) * line(down + np.abs(across) * 0.3, at + 3, 3.2) * (0.4 if lod == 2 else 1), (232, 226, 206))
    crest = np.clip((12.5 - np.hypot(across, (down + 15) * 0.95)) / 1.5, 0, 1)
    tint(on, crest * (0.5 if lod == 2 else 1), (222, 176, 78))
    tint(on, line(np.hypot(across, (down + 15) * 0.95), 8, 1.2), (128, 92, 34))

    # Collar: a bright stitched edge.
    shade(leaf, np.clip(-facing[:, 1] * 0.0 + (facing[:, 2] < -0.2) * 1.0, 0, 1), 0.86)
    rim = np.abs(off - np.interp(y, [346, 356, 372, 398, 430], [48, 78, 90, 84, 45]))
    shade(owner == "collar", line(rim, 7, 1.2), 0.62)
    shade(owner == "collar", line(rim, 2, 1.6), 1.14)

    if lod == 2:
        tint(shirt, np.clip((384 - y) / 6, 0, 1), BLUE)

    # Vest: bound neck edge, waist straps, stitched side panels, woven face.
    body_ = owner == "vest"
    cells = ((x % 7 < 3.4) ^ (y % 7 < 3.4)).astype(float)
    if lod == 0:
        # A bound edge all round the carrier's flanks and stitched seams across it.
        tint(body_, line(off, 108, 2.4), (88, 86, 96))
        tint(body_, line(y, 634, 2.6), (84, 80, 86))
        tint(body_, line(np.hypot((x - MID) / 1.0, (y - 392) * 1.15), 74, 2.6) * (d > 20), (88, 86, 96))
        shade(body_, line(off, 112, 1.6), 0.5)
        shade(body_, line(y, 530, 1.4) * (off > 96), 1.6)
        shade(vest, cells, 1.2)
        tint(vest, ((x % 11 < 3) & (y % 11 < 3)) * 0.55, (86, 86, 98))
        shade(vest, (x + y) % 5 < 1.6, 0.88)
        shade(body_, line(y, 634, 3.0), 1.6)
        shade(body_, line(y, 628, 1.4), 0.5)
        web = owner == "web"
        colour[web] *= 1.22
        shade(web, line(y, 566 - 8, 1.6) + line(y, 566 + 8, 1.6) + line(y, 603 - 8, 1.6) + line(y, 603 + 8, 1.6), 1.5)
    top_edge = 408 + 30 * np.clip(off / 110, 0, 1) ** 3
    shade(body_, line(y, top_edge + 6, 3.4), 1.45)
    shade(body_, line(y, top_edge + 12, 1.3), 0.5)
    shade(body_, line(off, 96, 1.6), 0.45)
    shade(body_, line(off, 92, 1.2), 1.4)
    for top in (556, 590, 624):
        row = np.clip((y - top) / 1.5, 0, 1) * np.clip((top + 22 - y) / 1.5, 0, 1) * (off > 98)
        shade(body_, row, 1.35)
        shade(body_, line(y, top + 24, 2.0) * (off > 98), 0.4)
    shade(body_, line(y, 434, 1.4) * (off < 70), 1.35)
    shade(body_, line(y, 437.5, 1.2) * (off < 70), 0.5)
    strap = np.isin(owner, ["strap", "strapbox"])
    across_ = np.abs(off - np.interp(y, [330, 400, 470], [94, 82, 74]))
    colour[strap] *= (0.86 - 0.22 * np.clip(-facing[:, 1], 0, 1))[strap, None]
    shade(strap, line(across_, 25, 1.4), 1.45)
    shade(strap, line(across_, 20, 1.1), 0.55)
    box = owner == "strapbox"
    bu, bv = off - 80, y - 413
    if lod == 0:
        edge_ = np.maximum(np.abs(bu) - 24, np.abs(bv) - 16)
        front_ = box & (facing[:, 2] > 0.5)
        shade(front_, line(edge_, 0, 1.6), 1.85)
        shade(front_, (line(bv - bu * 0.66, 0, 1.8) + line(bv + bu * 0.66, 0, 1.8)) * (edge_ < 0), 1.85)
        shade(front_, np.clip(edge_ - 3, 0, 1), 0.6)
        shade(strap & ~box, ((y % 9) < 3) & (across_ < 16), 0.82)

    # Name patch: navy label, stitched border, white embroidery.
    patch = owner == "patch"
    if lod == 0:
        colour[patch] = (26, 34, 64)
        rim = np.maximum(np.abs(x - MID) - 86, np.abs(y - 488) - 41)
        shade(patch, line(rim, 1.5, 1.4), 2.1)
        shade(patch, np.clip(rim - 4, 0, 1), 0.55)
        rear_ = patch & (d < 0)
        colour[rear_] = (26, 34, 64)
        rim = np.maximum(np.abs(x - MID) - 84, np.abs(y - 514) - 32)
        shade(rear_, line(rim, 1.5, 1.4), 2.1)
        shade(rear_, np.clip(rim - 4, 0, 1), 0.55)
        tint(rear_ & (facing[:, 2] < -0.5), word(2 * MID - x, y, 78, 28, 514, 3), (240, 238, 226))
        front = patch & (d > 100)
        shadow = word(x - 3, y - 4, 82, 36, 488, 3)
        tint(front, shadow * 0.75, (6, 8, 18))
        letters = word(x, y, 82, 36, 488, 3.4)
        tint(front, letters, (255, 253, 240))
        tint(front, letters * (np.sin((x + y) * 1.3) > 0.55) * 0.35, (196, 196, 196))
    else:
        front = body_ & (d > 50)
        tint(front, ((off < 94) & (np.abs(y - 488) < 49)).astype(float), (26, 34, 64))
        tint(front, word(x, y, 82, 36 if lod == 1 else 41, 488, 1.6), (236, 236, 232))

    # Pouches: flapped, stitched, one brass stud each.
    lid = owner == "lid"
    colour[lid] *= 1.2
    if lod == 0:
        shade(owner == "pouch", np.clip((y - 603) / 3, 0, 1) * np.clip((612 - y) / 6, 0, 1), 0.45)
        shade(lid, line(y, 599, 2.0), 1.5)
        shade(lid, line(y, 567, 1.6), 1.45)
        for cx in (0, -69, 69):
            near = np.abs(x - MID - cx)
            shade(pouch, line(near, 27, 1.1) * (d > 60), 1.45)
            shade(pouch, line(y, 638, 1.4) * (near < 27), 1.4)
        stud = owner == "stud"
        flat = np.tile(BRASS, (len(x), 1)) * (1 - 0.35 * np.clip(facing[:, 1], -0.6, 1))[:, None]
        colour[stud] = flat[stud]
        for cx in (0, -69, 69):
            tint(stud, np.clip(1 - np.hypot(np.abs(x - MID) - abs(cx) + 3, y - 597) / 7, 0, 1) * 1.2, (255, 236, 170))
    else:
        rows = owner == "pouch"
        tint(rows, np.clip((y - 644) / 4, 0, 1), LEATHER)
        cell = (x - MID + 32) % 64
        shade(rows, line(cell, 0, 3) + line(cell, 64, 3), 0.35)
        shade(rows, (y < 602).astype(float), 1.3)
        tint(rows, np.clip(14 - np.hypot(cell - 32, y - 602), 0, 1) * (off < 100) * (d > 40), (236, 190, 86))
        if lod == 1:
            tint(np.isin(owner, ["sleeve", "strap"]), np.clip(8 - np.hypot(off - 122, y - 372), 0, 1) * (d > 20), (214, 172, 80))

    # Belt: worn leather with bright stitched edges.
    shade(belt, line(y, 648, 2.0) + line(y, 671, 2.0), 2.4)
    shade(belt, np.clip((wear - 0.6) * 4, 0, 1), 1.35)
    gold = owner == "epaulet"
    colour[gold] = (np.tile(BRASS, (len(x), 1)) * (1 - 0.4 * np.clip(facing[:, 1], -0.6, 1))[:, None])[gold]

    # Cap: panel seams, strap over the band, glossy peak, brass badge and studs.
    turn = np.degrees(np.abs(np.arctan2(x - MID, d + 10)))
    y = y + body.CAP_LIFT * np.isin(owner, ["cap", "capband", "badge", "capstud", "visor"])
    lid_top = crown & (facing[:, 1] < -0.75)
    ringed = np.hypot((x - MID) / 1.05, d + 20)
    shade(lid_top, line(ringed, 98, 2.2), 1.5)
    shade(lid_top, line(ringed, 103, 1.6), 0.6)
    shade(lid_top, line(x, MID, 1.6) * (ringed < 98), 0.6)
    tint(lid_top, np.exp(-(((x - MID + 30) / 70) ** 2) - ((d - 20) / 80) ** 2) * 0.5, (58, 70, 116))
    shade(crown, line(y, 96, 2.0), 0.6)
    shade(crown, line(y - 26 * np.clip(np.cos(np.radians(turn)), 0, 1) ** 2, 52, 1.5), 1.45)
    shade(crown, ((turn % 90) > 44) & ((turn % 90) < 46.5), 0.65)
    tint(band, line(y, 128, 9), (30, 29, 34))
    shade(band, line(y, 118, 1.6) + line(y, 138, 1.6), 2.2)
    shade(band, line(y, 111, 2.2), 0.5)
    if lod == 0:
        tint(visor, np.exp(-(((x - MID + 34) / 46) ** 2) - ((d - 132) / 15) ** 2) * (facing[:, 1] < -0.3), (128, 144, 188))
        tint(visor, line(np.hypot((x - MID) / 1.1, d + 4), 143, 4) * 0.55, (92, 104, 140))
    else:
        # The badge is paint on the far crown.
        tint(crown, np.clip((26 - np.hypot(x - MID, (where[:, 1] - 74) * 1.1)) / 6, 0, 1) * (d > 70), (214, 178, 100))
    badge = owner == "badge"
    flat = np.tile((172, 146, 100), (len(x), 1)) * (1 - 0.35 * np.clip(facing[:, 1], -0.6, 1))[:, None]
    colour[badge] = flat[badge]
    shade(badge, facing[:, 2] < 0.45, 0.55)
    r = np.hypot(x - MID, y - 72)
    tint(badge, line(r, 24, 2.6), (86, 66, 36))
    tint(badge, line(r, 19.5, 2.0), (236, 210, 150))
    ang = np.arctan2(x - MID, 72 - y)
    point = np.abs(((ang / (2 * np.pi / 5)) % 1) - 0.5) * 2
    star = np.clip((6 + 11 * point**1.5 - r) / 1.4, 0, 1)
    tint(badge, np.clip((17 - r) / 1.5, 0, 1), (120, 96, 56))
    tint(badge, star * (d > 100), (250, 232, 180))
    tint(badge, line(r, 33, 1.4) * 0.7, (240, 218, 164))
    studs = owner == "capstud"
    flat = np.tile(BRASS, (len(x), 1)) * (1 - 0.45 * np.clip(facing[:, 1], -0.6, 1))[:, None]
    colour[studs] = flat[studs]
    tint(studs, np.clip(1 - np.abs(y - 123) / 7, 0, 1) * np.clip(np.abs(x - MID) / 100, 0, 1) * 0.7, (255, 236, 176))

    y = where[:, 1]
    # Trousers: folds at the knee and above the boot, seams, flapped pockets with brass buttons.
    leg = owner == "leg"
    crease = np.sin(y * 0.15 + noise(where, 38, 9) * 8 + 0.02 * x)
    bunched = np.exp(-(((y - 1030) / 52) ** 2)) + 0.65 * np.exp(-(((y - 925) / 34) ** 2)) + 0.4 * np.exp(-(((y - 740) / 20) ** 2))
    shade(leg, bunched * np.clip(crease, 0, 1), 0.66)
    shade(leg, bunched * np.clip(-crease, 0, 1), 1.36)
    for at in (1000, 1036, 952):
        shade(leg, line(y + 0.05 * x, at + 27, 3.5), 1.16)
    for at in (1018, 980, 920):
        shade(leg, line(y + 0.05 * x, at + 27, 4), 0.75)
    shade(leg, line(y, 1062, 2.4), 0.5)
    shade(leg, line(y, 1056, 2.0), 1.35)
    shade(leg | (owner == "pelvis"), line(x, MID, 1.6) * (y > 640) * (d > 0), 0.55)
    if lod == 0:
        cloth = leg | np.isin(owner, ["cargo", "flap", "pelvis", "sleeve", "shirt"])
        # Twill: fine diagonal ribs, broken up so they read as thread.
        rib = np.sin((x + y * 0.62 + d * 0.5) * 1.05) * (0.6 + 0.8 * noise(where, 4.0, 91))
        shade(cloth, np.clip(rib, 0, 1), 1.14)
        shade(cloth, np.clip(-rib, 0, 1), 0.88)
        # Soft folds fanning from the crotch and across the shins.
        px_ = np.abs(x - MID)
        fan = np.sin((y - 0.8 * px_) * 0.15 + noise(where, 26, 77) * 5)
        folds = 0.5 * np.exp(-(((y - 752 - 0.4 * px_) / 26) ** 2) - (((px_ - 30) / 34) ** 2)) + np.exp(-(((y - 985) / 30) ** 2))
        hips = leg | (owner == "pelvis")
        shade(hips, folds * np.clip(fan, 0, 1), 0.72)
        shade(hips, folds * np.clip(-fan, 0, 1), 1.3)
        # Broad soft folds down the whole leg, a faded front and road dust at the hem.
        broad = np.sin(y * 0.052 + 0.045 * px_ + noise(where, 60, 78) * 5) * np.clip((y - 740) / 60, 0, 1)
        shade(leg, np.clip(broad, 0, 1), 0.8)
        shade(leg, np.clip(-broad, 0, 1), 1.18)
        tint(leg, np.exp(-(((px_ - 74) / 26) ** 2)) * (d > 0) * np.clip((y - 760) / 90, 0, 1) * 0.3, (92, 98, 128))
        tint(leg, np.clip((y - 985) / 80, 0, 1) * (0.25 + 0.5 * wear) * 0.5, (92, 74, 66))
        # Double seams down the front crease, the inside and the back of the leg.
        way = np.abs(np.abs(x - MID) - 62) + 2 * noise(where, 12, 71)
        seam = line(way, 1, 1.5) * (np.abs(d) > 20) * leg * (y > 700)
        tint(leg, seam * 0.7, (18, 22, 40))
        tint(leg, line(way, 5, 1.0) * (np.sin(y * 0.9) > -0.3) * (np.abs(d) > 20) * (y > 700) * 0.6, (128, 104, 84))
        # Seat pockets.
        seat = np.maximum(np.abs(px_ - 62) - 30, np.abs(y - 745) - 28)
        tint(leg & (d < -20), line(seat, 0, 1.5) * 0.7, (20, 24, 44))
        tint(leg & (d < -20), line(seat, -4, 1.0) * (np.sin((x + y) * 0.9) > -0.3) * 0.6, (128, 104, 84))
        knee = np.exp(-(((np.abs(x - MID) - 72) / 30) ** 2) - ((y - 915) / 36) ** 2) * (d > 20)
        tint(leg, knee * np.clip((noise(where, 6, 73) - 0.2) * 2.2, 0, 1) * 0.85, (112, 108, 124))
    turn_leg = np.degrees(np.arctan2(538 - np.minimum(x, 2 * MID - x), d - 8))
    cargo, flap = owner == "cargo", owner == "flap"
    colour[flap] *= 1.06
    for piece, low, high, near, far in ((cargo, 0, 908, 12, 122), (flap, 726, 772, 8, 126)):
        stitch = line(y, high - 3, 1.4) + (line(y, low + 3, 1.4) if low else 0) + line(turn_leg, near + 3, 1.3) + line(turn_leg, far - 3, 1.3)
        shade(piece, stitch, 1.34)
    shade(cargo, np.clip((789 - y) / 9, 0, 1), 0.55)
    shade(flap, line(y, 774, 3.0), 1.5)
    shade(cargo, line(y, 784, 4.0), 0.55)
    shade(cargo, line(turn_leg, 67, 1.6), 0.6)
    shade(cargo, line(turn_leg, 71, 1.4), 1.35)
    if lod == 0:
        studs2 = owner == "stud2"
        colour[studs2] = (np.tile(BRASS, (len(x), 1)) * (1 - 0.4 * np.clip(facing[:, 1], -0.6, 1))[:, None])[studs2]
    else:
        # Far away the pockets are paint.
        px_ = np.minimum(x, 2 * MID - x)
        pocket = leg & (px_ < 500) & (y > 735) & (y < 906)
        shade(pocket, np.ones(len(x)), 1.18)
        shade(pocket, line(y, 777, 4), 0.5)
        tint(pocket, np.clip(10 - np.hypot(px_ - 476, y - 757), 0, 1), BRASS)
    if lod == 1:
        shade(cargo, line(y, 777, 3), 0.5)

    # Boots: black leather, toe cap, laces, heavy treaded sole, scuffed grey at the toe.
    boot = fill(["boot"], (27, 25, 26))
    colour[boot] += (weave[:, None] * [20, 17, 16])[boot]
    tint(boot, (wear - 0.4) * 0.8 * np.clip((d - 80) / 40, 0, 1), (66, 57, 53))
    tint(boot, np.clip(facing[:, 1] * -1.4 - 0.5, 0, 1) * (d > 60), (52, 47, 46))
    if lod == 0:
        tint(boot, np.clip((noise(where, 7, 81) - 0.66) * 3, 0, 1) * 0.45, (62, 54, 50))
        flex = np.sin((y + 9 * noise(where, 16, 83)) * 0.36)
        for at in (1111, 1091, 1070):
            shade(boot, line(y, at, 3.0), 0.5)
        for at in (1101, 1081):
            tint(boot, line(y, at, 3.0) * (0.3 + 0.5 * noise(where, 12, 83)), (66, 57, 53))
    bx = np.minimum(x, 2 * MID - x) - 500
    # The toe cap is a dome of its own; a seam runs round behind it.
    cap_ = d - 74 - 0.010 * bx**2 - 0.25 * np.clip(y - 1118, 0, 80)
    shade(boot, line(cap_, 0, 2.2) * (y > 1112), 0.35)
    shade(boot, line(cap_, 5, 1.2) * (y > 1112) * (np.sin(x * 0.8 + y * 0.8) > -0.2), 1.9)
    tongue = (y > 1056) & (y < 1112) & (d > 8)
    half = 19 + (y - 1060) * 0.1
    shade(boot, tongue & (np.abs(bx) < half), 0.8)
    shade(boot, line(np.abs(bx), half + 1, 1.3) * tongue, 0.5)
    shade(boot, line(np.abs(bx), half + 6, 1.0) * tongue * (np.sin(y * 0.9) > -0.3), 1.9)
    # Stitched heel counter and side seam.
    counter = np.hypot((d + 58) * 0.9, (y - 1196) * 0.9)
    shade(boot, line(counter, 62, 1.8), 0.45)
    shade(boot, line(counter, 57, 1.0) * (np.sin(np.arctan2(y - 1196, d + 58) * 50) > -0.3), 1.8)
    tint(boot, np.exp(-(((bx + 6) / 34) ** 2) - ((y - 1146) / 15) ** 2) * np.clip((d - 92) / 16, 0, 1) * 0.5, (110, 100, 94))
    shade(boot, line(y, 1066, 1.8), 0.5)
    shade(boot, line(y, 1056, 4), 1.4)
    sole = fill(["sole"], (22, 20, 21)) if lod == 0 else boot & (y > 1198)
    if lod:
        colour[sole] = (22, 20, 21)
    if lod == 0:
        welt = owner == "welt"
        colour[welt] = (27, 22, 20)
        turn_ = np.where(np.abs(facing[:, 0]) > 0.6, d, x)
        tint(welt, line(y, 1191.5, 1.2) * (turn_ % 9 < 5.5) * 0.6, (120, 98, 74))
        lugs = owner == "lug"
        colour[lugs] = (30, 26, 24)
        shade(lugs, np.abs(facing[:, 1]) > 0.6, 0.5)
    along = np.where(np.abs(facing[:, 0]) > 0.6, d, x)
    if lod:
        shade(sole, ((y > 1208) & (along % 19 < 7)).astype(float), 0.35)
        shade(sole, line(y, 1199, 2.2), 2.4)
    else:
        colour[sole] = (28, 24, 23)
        shade(sole, line(y, 1203, 1.4), 1.6)
        shade(sole, y > 1211, 0.3)

    # Black tactical gloves: wrist strap, padded knuckles, finger joints.
    glove = fill(["glove", "finger"], (38, 36, 40))
    colour[glove] += (weave[:, None] * [14, 13, 14])[glove]
    gx = np.minimum(x, 2 * MID - x)
    along_hand = (y - 640) * 0.92 - (gx - 362) * 0.4
    for at, wide in ((-17, 1.8), (8, 2.0), (72, 1.6), (101, 1.6), (124, 1.4)):
        palm_ = owner == "glove"
        shade(palm_, line(along_hand, at, wide), 0.45)
        shade(palm_, line(along_hand, at + 3.6, 1.3), 1.55)
    if lod == 0:
        # Every finger: two folded joints with a stitched pad between, and a seam along its side.
        finger, way = owner == "finger", local[:, 1]
        for at in (0.44, 0.66):
            shade(finger, line(way * 100, at * 100, 2.0), 0.4)
            shade(finger, line(way * 100, at * 100 + 4.6, 1.4) + line(way * 100, at * 100 - 4.6, 1.4), 1.6)
        shade(finger, line(local[:, 0] * 60, 15, 0.8) + line(local[:, 0] * 60, 45, 0.8), 1.45)
        shade(finger, np.clip((way - 0.86) * 8, 0, 1), 1.2)
    colour[glove & (along_hand > -12) & (along_hand < 5)] *= 0.8
    plate = fill(["wrist"], (34, 32, 37))
    shade(plate, line(y, 622, 1.6) + line(y, 634, 1.6), 1.7)
    shade(plate, line(y, 628, 2.4), 0.5)
    if lod == 0:
        pu, pv = gx - 326, y - 687
        pa, pb = pu * 0.934 + pv * 0.358, -pu * 0.358 + pv * 0.934
        r_ = np.maximum(np.abs(pa) - 17, np.abs(pb) - 23)
        guard = glove & (d > -34)
        shade(guard, np.clip(-r_, 0, 1), 1.3)
        shade(guard, line(r_, 0, 1.8), 1.9)
        shade(guard, line(r_, 4, 2.0), 0.35)
        for at in (-11, 0, 11):
            shade(guard, line(pb, at, 1.4) * (np.abs(pa) < 13), 0.5)
        shade(glove, ((along_hand % 8) < 2.0) * (np.abs(pb) > 27), 0.86)

    fabric = shirt | sleeve | cuff | leaf | legs | vest | pouch | crown
    colour[fabric] *= 1 + (grain * 0.2 + weave * 0.16)[fabric, None]
    # Dust on knees and seat, worn edges.
    dusty = legs & (np.abs(y - 930) < 90) & (d > 20)
    tint(dusty, np.clip((wear - 0.62) * 2.4, 0, 1), (84, 76, 76))
    kit = vest | pouch | belt
    tint(kit, np.clip((noise(where, 4.5, 51) - 0.72) * 5, 0, 1) * np.clip((wear - 0.55) * 4, 0, 1) * np.clip(facing[:, 2] + 0.3, 0, 1), (84, 74, 66))
    rear = body_ & (d < -40)
    for top in (548, 580, 612):
        row = np.clip((y - top) / 1.5, 0, 1) * np.clip((top + 17 - y) / 1.5, 0, 1) * (off < 88)
        shade(rear, row, 1.3)
        shade(rear, line(y, top + 20, 2.0) * (off < 88), 0.45)
        shade(rear, row * ((x - MID) % 30 < 2.4), 0.55)
    if lod:
        tint(rear & (off < 88) & (np.abs(y - 510) < 40), np.ones(len(x)), (26, 34, 62))
        tint(rear, word(2 * MID - x, y, 74, 27, 510, 1.5), (206, 208, 210))
    colour[boot | glove | plate] *= 1 + grain[boot | glove | plate, None] * 0.2
    # Light from above and a cool lift on edges turned away, baked so dark kit reads from the game camera.
    dressed = ~np.isin(owner, SKIN + ("badge", "capstud", "epaulet", "stud"))
    colour[dressed] *= (1 - 0.3 * np.clip(facing[:, 1], -0.75, 0.8))[dressed, None]
    edge = np.clip((np.abs(facing[:, 0]) - 0.6) * 2.2, 0, 1)
    lifted = dressed & (owner != "curl")
    colour[lifted] += (edge[:, None] * [9, 9, 11])[lifted]
    # The shirt front under the open collar, in one flat tone so its folds at the throat do not glint.
    throat = shirt & (off < 62) & (y < 425) & (d > 20)
    colour[throat] = np.where(off[throat] < 26, 1.0, 0.0)[:, None] * [100, 138, 192] + np.where(off[throat] < 26, 0.0, 1.0)[:, None] * [34, 46, 82]
    # A stitched placket with two small buttons runs down from the collar.
    shade(throat, line(off, 11, 1.2), 0.62)
    shade(throat, line(off, 24, 3.0), 0.7)
    for by in (384, 404):
        tint(throat, np.clip((4.2 - np.hypot(x - MID, y - by)) / 1.2, 0, 1), (206, 214, 230))
        tint(throat, line(np.hypot(x - MID, y - by), 4.6, 0.9), (44, 64, 104))
    cross = np.isin(owner, ["pelvis", "leg"]) & (y < 790)
    share = np.clip((790 - y) / 50, 0, 1) * cross
    tint(cross, share * 0.6, NAVY)
    contact = np.ones(len(x))
    contact[body_] -= 0.25 * np.clip((y[body_] - 620) / 16, 0, 1)
    contact[hair] -= 0.3 * np.clip((180 - y[hair]) / 34, 0, 1)
    colour *= contact[:, None]


def bake(lod, fear=False):
    g = body.sculpt(lod)
    points, faces, part = np.array(g.v), np.array(g.f), np.array(g.part)
    normal = normals(points, faces, part)
    size = SIZE[lod]
    lying, spots, scale = brush.layout(g.charts, size)
    chart, uv = np.array(g.chart), np.array(g.uv, float)
    local = uv / np.array([[max(w, 1e-6), max(h, 1e-6)] for w, h, _ in g.charts])[chart][:, None]
    turn = np.array(lying)[chart]
    uv[turn] = uv[turn][:, :, ::-1]
    uv = (uv * scale + np.array(spots)[chart][:, None]) / [2, 1]
    own = ~np.array(g.twin)
    flat = np.concatenate([uv[own] * size, np.zeros((own.sum(), 3, 1))], 2)
    face, _, bary = raster(flat, size, size)
    used = face >= 0
    corner = faces[own][face[used]]
    weight = bary[used][:, :, None]
    where = (points[corner] * weight).sum(1)
    facing = (normal[corner] * weight).sum(1)
    facing /= np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)
    owner = part[corner[:, 0]]
    inside = (local[own][face[used]] * weight).sum(1)
    colour = np.zeros((len(where), 3))
    dress(colour, where, facing, owner, inside, lod)
    head(colour, where, facing, owner, fear, lod)
    texture = brush.spread(colour, used, size)
    skin = brush.spread(np.isin(owner, SKIN)[:, None] * np.array([255.0] * 3), used, size)[:, :, 0]
    keys = np.column_stack([faces.reshape(-1, 1), (uv.reshape(-1, 2) * 1e6).round().astype(np.int64)])
    unique, inverse = np.unique(keys, axis=0, return_inverse=True)
    if not fear:
        print(lod, len(faces), "triangles", len(unique), "corners", "density", round(scale * size / 4, 3), "used", round(used.mean(), 3))
    return points, part, unique[:, 0], inverse.reshape(-1, 3), unique[:, 1:] / 1e6, texture, skin


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for lod in range(3):
        Image.fromarray(bake(lod, True)[5]).save(OUT / f"lod{lod}.fear.png")
        points, part, mapping, indices, uv, texture, skin = bake(lod)
        Image.fromarray(skin).save(OUT / f"lod{lod}.skin.png")
        points = body.proportion(points, part)
        material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(texture), metallicFactor=0)
        flipped = np.column_stack([uv[:, 0], 1 - uv[:, 1]])
        mesh = trimesh.Trimesh(body.space(points)[mapping], indices, process=False, visual=trimesh.visual.TextureVisuals(uv=flipped, material=material))
        mesh.export(OUT / f"lod{lod}.glb")
        scan = body.space(points)[:, [2, 1, 0]] * [1, 1, -1]
        scan[:, 1] -= scan[:, 1].min()
        np.savez(OUT / f"lod{lod}.pieces.npz", points=scan / scan[:, 1].max(), part=part)
