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
OLIVE = np.array((94.0, 79, 31))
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


def fabric(part, where, local):
    """Olive flight suit."""
    x, y, d = where.T
    side = np.abs(x - MID)
    front = d > 0
    a, b = local.T
    colour = np.tile(OLIVE, (len(where), 1))
    near = {"leg": "leg", "sleeve": "sleeve", "jacket": "jacket"}.get(part, "collar")
    colour *= folds(where, near)[:, None]
    if part == "jacket":
        # Zip in its placket, chest pockets and side seams.
        placket = front & (y < 700)
        colour[placket & (side < 22)] *= 1.1
        colour[placket & (np.abs(side - 23) < 2.5)] *= 0.55
        zip_ = placket & (side < 4.5)
        colour[zip_] = (120.0, 108, 80)
        colour[zip_ & ((y % 9) < 4)] = (64.0, 56, 40)
        # Grey shirt in the open neck.
        throat = front & (side < (484 - y) * 0.42) & (y < 484)
        colour[throat] = (128.0, 116, 102)
        # Lapels: a lighter folded band along the opening, with a dark edge under it.
        fold = front & (side >= (484 - y) * 0.42) & (side < (484 - y) * 0.42 + 26) & (y < 500)
        colour[fold] *= 1.22
        colour[front & (np.abs(side - ((484 - y) * 0.42 + 27)) < 3.5) & (y < 504)] *= 0.5
        thread(colour, np.where(front & (side > 24) & (side < 150), y - 662, 99), x)
        thread(colour, np.where(front & (y > 660) & (y < 706), side - 62, 99), y)
        thread(colour, y - 868, x)
        thread(colour, np.where(y < 660, d + 6, 99), y)
    elif part == "sleeve":
        thread(colour, y - 716 - 0.2 * (side - 270), x + d)
        thread(colour, np.where(y < 690, d + 4, 99), y)
        # Torn holes in the upper sleeves.
        u = MID - side
        rip = np.hypot((u - 318) / 34, (y - 566 + 0.5 * (u - 318)) / 19) + (noise(where, 9, 31) - 0.5) * 0.9
        rip[d < -30] = 9
        colour[rip < 1.35] *= 1.4
        colour[rip < 1.0] = (30.0, 16, 10)
    elif part == "leg":
        thread(colour, np.where(side > 118, d + 4, 99), y)
        thread(colour, np.where(y > 1240, y - 1262, 99), x)
        fly = front & (side < 34) & (y < 900)
        colour[fly] *= 0.88
        thread(colour, np.where(fly | (front & (y < 900)), side - 34, 99), y)
    elif part == "collar":
        colour *= 1.08
        colour[b < 0.3] *= 1.12
        thread(colour, (b - 0.3) * 26, a * 420)
        colour[y > 372] *= 1.0
    elif part in ("pocket", "flap"):
        rim = np.maximum(np.abs(a), np.abs(b))
        thread(colour, (rim - 0.82) * 45, x + y)
        colour *= 1.06 if part == "flap" else 0.97
        colour[rim > 0.975] *= 0.62
        if part == "flap":
            snap = np.hypot(a * 40, (b - 0.2) * 24)
            colour[snap < 9] = (30, 26, 20)
            colour[snap < 5] = (104, 96, 76)
        else:
            colour[np.abs(a) < 0.04] *= 0.75
    weave = (noise(where, 4.5, 5) - 0.5) * 0.2 + (noise(where, 40, 6) - 0.5) * 0.22
    colour *= 1 + weave[:, None]
    soot = np.clip(noise(where, 55, 12) - 0.58, 0, 1) * 1.6 * (0.6 + 0.4 * bump(y, 1250, 120) + 0.4 * bump(y, 1080, 90))
    soot = np.clip(soot, 0, 1)
    colour = colour * (1 - soot[:, None]) + np.array((56.0, 40, 22)) * soot[:, None]
    return colour


def scuffed(out, where, dirt=(96.0, 74, 52)):
    """Chipped, grimy lacquer."""
    grime = np.clip(noise(where, 30, 41) - 0.58, 0, 1)[:, None] * 0.75
    out = out * (1 - grime) + np.array(dirt) * grime
    chip = noise(where, 5, 42) * noise(where, 26, 43)
    out[chip > 0.55] = out[chip > 0.55] * 0.55
    return out * (0.93 + 0.14 * noise(where, 12, 44))[:, None]


def drawn(part, where, normal, local, face, plate):
    x, y, d = where.T
    side = np.abs(x - MID)
    u = MID - side
    a, b = local.T
    out = np.zeros((len(where), 3))
    grain = noise(where, 9) - 0.5
    if part == "face":
        out[:] = SKIN
        blend = np.clip((d - 14) / 34, 0, 1)
        blend = (blend * blend * (3 - 2 * blend))[:, None]
        out = out * (1 - blend) + sample(face, x, np.minimum(y, 459)) * blend
        out *= np.clip(1 - np.clip((225 - y) / 70, 0, 1) * 0.3, 0, 1)[:, None]
    elif part in ("neck", "ear"):
        out[:] = SKIN * [0.95, 0.92, 0.9]
    elif part == "knit":
        out[:] = (138.0, 128, 116)
    elif part == "hair":
        curl = noise(where * [1, 0.45, 1], 11, 2) + 0.5 * noise(where, 5, 3)
        out[:] = np.array((88.0, 46, 20)) * np.clip(0.4 + curl * 0.8, 0.5, 1.5)[:, None]
    elif part == "shield":
        # The eyes seen through amber glass.
        out = sample(face, x, np.clip(y, 0, 459)) * [0.56, 0.41, 0.25]
        rim = np.clip((np.hypot((side - 66) / 55, (y - 261) / 48) - 0.5) / 0.45, 0, 1)[:, None]
        out = out * (1 - rim) + np.array((48.0, 24, 6)) * rim
        # Two slanted reflections.
        lean = (x - MID) * np.sign(x - MID) * 0.55 + y
        for at, width, amount in ((268, 6, 0.5), (282, 2.5, 0.35)):
            gleam = np.clip(1 - np.abs(lean - at) / width, 0, 1) * np.clip((side - 66) / 16, 0, 1)
            out += gleam[:, None] * amount * np.array((230.0, 190, 120))
        crescent = np.clip(1 - np.abs(np.hypot((side - 70) / 46, (y - 262) / 40) - 0.78) / 0.09, 0, 1) * np.clip((244 - y) / 12, 0, 1)
        out += crescent[:, None] * np.array((150.0, 130, 100))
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
            out[(np.abs(over - 44) < 3.5) & (np.abs(angle) > 0.2)] = (50, 44, 40)
            out[(np.abs(np.abs(angle) - 0.96) < 0.028) & (over > 44) & (y > 108)] = (50, 44, 40)
            out[(np.abs(y - 110) < 3.5) & (np.abs(angle) > 0.96) & (np.abs(angle) < 2.5)] = (50, 44, 40)
            for turn, height in ((0.34, 44), (-0.34, 44), (0.8, 46), (-0.8, 46), (1.15, 96), (-1.15, 96), (2.2, 60), (-2.2, 60)):
                r = np.hypot((angle - turn) * 150, over - height - 8)
                out[r < 8] = (74, 68, 62)
                out[r < 4.5] = (170, 164, 150)
            # The dark strap, also where it is only paint.
            strap = (side < 30) & (over >= 24)
            out[strap] = WEB * (1 + 0.25 * grain[strap, None])
            out[(np.abs(side - 24) < 2) & (over >= 24) & ((y + d) % 12 < 7)] = (108, 96, 80)
        else:
            r = np.hypot((d + 24) / 64, (y - 286) / 68)
            out[(r > 0.86)] = RIM + 6
            out[(np.abs(r - 0.6) < 0.045)] *= 0.62
            for dd, dy in ((-52, 262), (-58, 312)):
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
        out[:] = (204.0, 150, 14)
        glint = (normal[:, 1] < -0.35) & (normal[:, 0] * np.sign(x - MID) > 0.1)
        out[glint] = (250, 214, 90)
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
        out[:] = LEATHER * (0.7 + 0.5 * noise(where, 16, 7))[:, None]
        if part == "glove":
            for at in (888, 913):
                out[(y > 862) & (np.abs(y - at + (u - 165) * 0.1) < 2)] *= 0.45
            out[(d > 0) & (np.abs(y - 856 + (u - 165) * 0.12) < 2.5)] *= 0.5
            pads = (d > 4) & (np.abs(y - 872 + (u - 165) * 0.12) < 9)
            out[pads] *= 1.45
            wrist = y < 778
            out[wrist] = np.array((34.0, 28, 24)) * (0.85 + 0.3 * (np.sin(y[wrist] * 0.6) > 0))[:, None]
            out[np.abs(y - 780) < 3] = (112, 82, 52)
        else:
            rim = np.maximum(np.abs(a), np.abs(b))
            out *= 1.35
            out[(rim > 0.74) & (rim < 0.83)] = (120, 88, 56)
            out[rim > 0.97] *= 0.6
    elif part == "boot":
        worn = noise(where, 30, 8)
        out[:] = np.array((46.0, 32, 22)) * (0.7 + 0.55 * worn)[:, None]
        toe = (d > 104) & (y > 1394)
        rub = (np.clip(worn * 1.4 - 0.35, 0, 1) * toe)[:, None]
        out = out * (1 - rub) + np.array((112.0, 80, 52)) * rub
        thread(out, np.where(y > 1400, d - 100, 99), x)
        thread(out, np.where(y > 1394, d + 56, 99), y)
        thread(out, np.where(y > 1420, y - 1444, 99), x + d)
        out[y < 1286] *= 0.6
        tongue = (d > 20) & (np.abs(u - 345) < 30) & (y < 1420) & (y > 1286)
        out[tongue] = (44.0, 31, 21)
        step = (y + 0.25 * d) % 25
        lace = tongue & ((step < 7) | (np.abs(np.abs(u - 345) - (step - 4) * 1.7) < 2.5))
        out[lace] = (112, 90, 62)
        eyelet = np.hypot(step - 3.5, np.abs(u - 345) - 31) < 4.5
        out[eyelet & (d > 20) & (y < 1420) & (y > 1286)] = (168, 148, 112)
    elif part == "sole":
        lug = np.sin(np.arctan2(x - np.where(x < MID, 346, 2 * MID - 346), (d - 35) / 2) * 14) > -0.2
        out[:] = np.array((52.0, 38, 27)) * np.where(lug | (y < 1466), 1.1, 0.4)[:, None]
        out *= (0.75 + 0.5 * noise(where, 18, 19))[:, None]
        out[(y > 1462) & (y < 1468)] *= 0.5
        out[y < 1456] = (92, 66, 42)
    elif part in ("strap", "chest", "belt"):
        web = 0.82 + 0.34 * (np.sin((y if part == "strap" else x + d) * 1.2) > 0)
        out[:] = WEB * web[:, None]
        edge = np.abs(a) if part == "strap" else np.abs(b)
        if part == "belt":
            edge = np.where(y < 760, np.abs(y - 727) / 19, np.abs(y - 792) / 14)
        out[edge > 0.84] = (24, 21, 18)
        out[(edge > 0.62) & (edge < 0.74) & (((y + x) % 11) < 7)] = (128, 100, 58)
        if part == "strap":
            # Yellow stitched box where each strap is sewn down.
            box = (d > 0) & (y > 660) & (y < 706)
            v = (y - 683) / 21
            rim = np.maximum(np.abs(a) / 0.75, np.abs(v))
            out[box & (np.abs(rim - 0.9) < 0.1)] = (196, 148, 46)
            out[box & (rim < 0.9) & (np.abs(np.abs(a) / 0.75 - np.abs(v)) < 0.13)] = (196, 148, 46)
    elif part == "buckle":
        out[:] = WEB * 0.8
        rim = np.maximum(np.abs(a), np.abs(b))
        out[rim > 0.55] = STEEL
        out[rim > 0.93] = (86, 82, 76)
        out[(np.abs(a) < 0.16) & (np.abs(b) < 0.75)] = STEEL * 1.12
        out[(rim > 0.5) & (rim < 0.6)] = (20, 18, 16)
        out = scuffed(out, where, (110.0, 96, 76))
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


shared_fabric = fabric


def bake_fabric(part, where, local):
    colour = shared_fabric(part, where, local)
    return patch(colour, local) if part == "patch" else colour


base.fabric, base.drawn, base.draw_face = bake_fabric, drawn, draw_face
base.draw_shield = lambda: None
base.sculpt, base.MID = pilot.sculpt, MID
base.OUT = Path.home() / "Workspace/trellis-highs/astra-live-helicopter-pilot/sculpted/downstream/fal-trellis-2/matched"

if __name__ == "__main__":
    base.main()
