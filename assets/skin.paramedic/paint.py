"""Dress the lofted paramedic: every texel is coloured from its place on the body.

    ~/.venvs/3dpipeline/bin/python assets/skin.paramedic/paint.py

Writes lod0..2.glb (plus the frightened map lod0..2.fear.png and the bare-skin mask lod0..2.skin.png)
where tools/blender/figures/reconstruction.py looks for a matched scan.
"""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import sys

import numpy as np
from PIL import Image
import trimesh

HERE = Path(__file__).resolve().parent


def load(name, path):
    spec = spec_from_file_location(name, path)
    module = module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


body = load("paramedic_sculpt", HERE / "sculpt.py")
# The guardsman's rasteriser and brush helpers, the police officer's young face.
brush = load("guard_paint", HERE.parent / "skin.national-guard/paint.py")
officer = load("officer_paint", HERE.parent / "skin.police-officer/paint.py")
MID = body.MID
raster, normals, noise, line, ellipse, stroke = brush.raster, brush.normals, brush.noise, brush.line, brush.ellipse, brush.stroke

OUT = Path.home() / "Workspace/trellis-highs/astra-live-paramedic/sculpted/downstream/fal-trellis-2/matched"
SIZE = [2048, 512, 256]
SKIN = ("face", "ear", "neck", "forearm")
officer.FLESH = np.array([206, 136, 94], float)
officer.SKIN = SKIN

SHIRT = (208, 203, 198)
NAVY = (43, 33, 58)
RED = (168, 50, 36)
BLACK = (30, 27, 28)
YELLOW = (232, 176, 30)
SILVER = (168, 164, 156)
HAIR = (78, 46, 32)


def head(colour, where, facing, owner, fear, lod):
    officer.head(colour, where, facing, owner, fear, lod)
    x, y, d = where.T
    face = owner == "face"
    front = face & (d > 8)
    # Softer brown brows than the officer's.
    eyes = np.hypot((np.abs(x - MID) - 45) / 29, (y - 188) / 32) < 1
    brows = face & (d > 0) & (y > 138) & (y < 178) & (np.abs(x - MID) < 86) & ~eyes
    colour[brows] = officer.FLESH
    for s in (-1, 1):
        arch = [(MID + s * 17, 165, 0.6), (MID + s * 34, 157, 1.0), (MID + s * 55, 155, 0.9), (MID + s * 73, 162, 0.35)]
        mask = stroke(x, y, arch, 4.2 if lod == 0 else 6) * front
        colour += mask[:, None] * (np.array((70, 40, 26), float) - colour)
    # Cover the officer's dry scratches with skin, then two strips of white tape.
    patch = front & (x < MID - 50) & (x > MID - 86) & (y > 218) & (y < 254)
    colour[patch] = officer.FLESH * 1.03
    cheek = np.exp(-(((np.abs(x - MID) - 60) / 23) ** 2) - ((y - 232) / 14) ** 2)
    colour[patch] += ((cheek * 0.34)[:, None] * (np.array((232, 106, 82), float) - colour))[patch]
    for strip in ([(MID - 80, 226, 1), (MID - 56, 238, 1)], [(MID - 80, 241, 1), (MID - 60, 252, 1)]):
        mask = stroke(x, y, strip, 3.6 if lod == 0 else 5) * front
        colour += mask[:, None] * (np.array((238, 232, 222), float) - colour)
    # Sideburn paint of the officer turns brown.
    burn = face & (np.abs(x - MID) > 82) & (d < 58) & (y < 214 - 0.4 * np.clip(d, 0, 58))
    colour[burn] = HAIR


def dress(colour, where, facing, owner, local, lod):
    """Cloth, leather, webbing and hair."""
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
    cuff = fill(["cuff"], (214, 208, 202))
    leaf = fill(["collar"], (206, 200, 194))
    legs = fill(["leg", "cargo", "flap", "pelvis"], NAVY)
    belt = fill(["belt"], (48, 34, 26))
    buckle = fill(["buckle"], (176, 172, 164))
    strap = fill(["strap"], RED)
    web = fill(["web", "clip"], BLACK)
    pack = fill(["pack", "pocket"], RED)

    # Shirt: button placket, chest pocket, side seams and soft folds.
    front = facing[:, 2] > 0.35
    shade(shirt, line(x, MID - 13, 1.6) + line(x, MID + 13, 1.6), 0.82)
    for by in (408, 488, 530, 576, 612):
        spot = np.hypot(x - MID, y - by)
        tint(shirt & front, np.clip((9.5 - spot) / 1.5, 0, 1), (44, 38, 40))
        tint(shirt & front, np.clip(2.5 - spot, 0, 1), (130, 122, 118))
    rim = np.maximum(np.abs(x - MID - 52) - 22, np.abs(y - 505) - 30)
    shade(shirt & front, line(rim, 0, 1.3), 0.78)
    shade(shirt, np.clip(np.sin(y * 0.11 + 0.05 * off + noise(where, 30, 9) * 6), 0, 1) * ((y > 565) | (off > 70)), 0.86)
    shade(shirt, np.clip((y - 600) / 24, 0, 1), 0.82)
    t = ((np.minimum(x, 2 * MID - x) - 505) * -89 + (y - 395) * 127) / (89**2 + 127**2)
    fold = np.sin(t * 30 + noise(where, 34, 9) * 6) * np.clip((t - 0.3) * 3, 0, 1)
    shade(sleeve, np.clip(fold, 0, 1), 0.88)
    shade(sleeve, np.clip(-fold, 0, 1), 1.08)
    shade(sleeve, np.clip((t - 0.9) * 12, 0, 1), 0.7)
    if lod:
        tint(sleeve, np.clip((t - 0.9) * 30, 0, 1), (206, 136, 94))
    shade(cuff, line(t * 150, 152, 2.0), 0.74)
    shade(cuff, line(t * 150, 159, 1.6), 1.08)
    shade(cuff, np.clip((t - 1.14) * 14, 0, 1), 0.8)
    shade(cuff, np.clip(np.sin(t * 90 + noise(where, 20, 8) * 5), 0, 1), 0.93)
    # Blue crescent on each shoulder: a disc with a smaller white one bitten out of it.
    px = np.minimum(x, 2 * MID - x)
    across = (px - 468) * 0.82 + (y - 420) * 0.57
    down = (px - 468) * -0.57 + (y - 420) * 0.82
    seen = sleeve & (d > -30)
    disc = np.clip(36 - np.hypot(across, down), 0, 1) * seen
    bite = np.clip(17 - np.hypot(across - 9, down - 3), 0, 1)
    tint(sleeve, disc * (1 - bite), (44, 40, 132))
    shade(leaf, line(local[:, 1] * 60, 55, 1.4), 0.8)

    # Harness: red padded straps with black webbing running down the middle and below the clips.
    lean = np.interp(y, [340, 385, 430, 490, 628], [82, 76, 76, 78, 80])
    mid_ = np.abs(off - lean)
    shade(strap, line(mid_, 16, 1.4), 0.6)
    shade(strap, line(mid_, 13, 1.0), 1.35)
    tint(strap, np.clip((8 - mid_) / 1.5, 0, 1) * (y > 468) * (d > 0), BLACK)
    tint(strap, np.clip((y - 566) / 2, 0, 1), BLACK)
    shade(web, line(y % 6, 3, 1.0), 1.25)
    shade(owner == "clip", line(x % 16, 8, 1.6), 2.2)
    if lod:
        tint(shirt | strap, (np.abs(y - 450) < 9) & (off < 80) & (d > 30), BLACK)
    if lod == 2:
        tint(shirt, (np.abs(off - 74) < 17) & (d > 20), RED)
    # Pack: zips, seams, a pale cross on the pocket.
    shade(pack, line(y, 372, 2.4) + line(y, 436, 2.0), 0.55)
    shade(pack, line(y, 376.5, 1.4) + line(y, 440, 1.2), 1.35)
    shade(pack, line(off, 80, 1.8), 0.65)
    shade(pack, np.clip((y - 600) / 20, 0, 1), 0.66)
    cross = (np.maximum(np.abs(x - MID) - 11, np.abs(y - 530) - 34) < 0) | (np.maximum(np.abs(x - MID) - 34, np.abs(y - 530) - 11) < 0)
    tint(owner == "pocket", cross * (d < -185), (226, 220, 212))

    # Belt: stitched leather, holes and a square steel buckle.
    shade(belt, line(y, 602, 1.6) + line(y, 627, 1.6), 1.9)
    shade(belt, np.clip((wear - 0.6) * 4, 0, 1), 1.3)
    shade(belt, np.clip(3 - np.hypot((x % 17) - 8, y - 615), 0, 1) * (off > 34) * (off < 90), 0.35)
    loops = belt & (((off > 58) & (off < 72)) | (off > 118))
    colour[loops] = (58, 44, 62)
    rim = np.maximum(np.abs(x - MID) - 17, np.abs(y - 615) - 10)
    tint(buckle, np.clip(-rim, 0, 1), (60, 46, 38))
    tint(buckle, line(x, MID, 2.4) * (rim < 0), (196, 192, 184))

    # Trousers: folds at knee and above the boot, seams, pockets, reflective bands.
    leg = owner == "leg"
    crease = np.sin(y * 0.15 + noise(where, 38, 9) * 8 + 0.02 * x)
    bunched = np.exp(-(((y - 1062) / 22) ** 2)) + 0.65 * np.exp(-(((y - 880) / 34) ** 2)) + 0.5 * np.exp(-(((y - 720) / 26) ** 2))
    shade(leg, bunched * np.clip(crease, 0, 1), 0.66)
    shade(leg, bunched * np.clip(-crease, 0, 1), 1.34)
    shade(leg | (owner == "pelvis"), line(x, MID, 1.6) * (y > 660) * (d > 0), 0.55)
    shade(leg, line(y + 0.03 * x, 850, 1.6) * (d > 0), 1.4)
    turn_leg = np.degrees(np.arctan2(538 - np.minimum(x, 2 * MID - x), d - 8))
    cargo, flap = owner == "cargo", owner == "flap"
    colour[flap] *= 1.35
    for piece, low, high, near, far in ((cargo, 634, 810, 40, 132), (flap, 612, 660, 36, 136)):
        stitch = line(y, high - 3, 1.6) + line(y, low + 4, 1.6) + line(turn_leg, near + 4, 1.4) + line(turn_leg, far - 4, 1.4)
        shade(piece, stitch, 1.9)
        shade(piece, line(turn_leg, near, 3) + line(turn_leg, far, 3), 0.5)
    shade(cargo, np.clip((678 - y) / 10, 0, 1), 0.55)
    shade(flap, line(y, 662, 3.0), 1.6)
    shade(cargo, line(turn_leg, 84, 2.0), 0.62)
    if lod == 0:
        snap = np.hypot((turn_leg - 84) * 1.1, y - 646)
        tint(flap, np.clip(6 - snap, 0, 1), (130, 122, 130))
    wrapped = leg | ((owner == "boot") & (y < 1030))
    band = np.clip((y - 936) / 2, 0, 1) * np.clip((1018 - y) / 2, 0, 1)
    tint(wrapped, band, YELLOW)
    tint(wrapped, np.clip((y - 963) / 2, 0, 1) * np.clip((991 - y) / 2, 0, 1), SILVER)
    shade(wrapped, line(y, 936, 2.0) + line(y, 1018, 2.0), 0.55)
    shade(wrapped, line(y, 942, 1.0) + line(y, 1012, 1.0), 0.8)
    tint(wrapped, band * np.clip((wear - 0.55) * 2.2, 0, 1), (130, 96, 54))

    # Boots: worn brown leather, toe cap, crossed laces, lugged sole.
    boot = fill(["boot"], (78, 52, 38))
    colour[boot] += (weave[:, None] * [30, 22, 16])[boot]
    tint(boot, (wear - 0.4) * 1.3 * np.clip((d - 70) / 50, 0, 1), (138, 106, 80))
    bx = np.minimum(x, 2 * MID - x) - 500
    cap_ = d - 92 - 0.012 * bx**2
    shade(boot, line(cap_, 0, 2.0), 0.45)
    shade(boot, line(cap_, 5, 1.3), 1.5)
    tongue = (y > 1052) & (y < 1160) & (d > 8) & (cap_ < 0)
    half = 20 + (y - 1060) * 0.06
    shade(boot, tongue & (np.abs(bx) < half), 0.72)
    shade(boot, line(np.abs(bx), half + 1, 1.3) * tongue, 0.45)
    shade(boot, line(np.abs(bx), half + 13, 1.2) * tongue, 1.45)
    if lod < 2:
        phase = ((y - 1058) % 22) / 22 * 2 - 1
        lace = np.clip(4.0 - np.abs(np.abs(bx) - np.abs(phase) * (half + 2)) * 0.72, 0, 1) * tongue
        tint(boot, lace, (158, 126, 100))
        eye = np.clip(4 - np.hypot(np.abs(bx) - half - 7, (y - 1058) % 22 - 11), 0, 1) * tongue
        tint(boot, eye, (176, 168, 156))
    shade(boot, line(y, 1066, 1.8), 0.5)
    shade(boot, line(y, 1056, 4), 1.35)
    sole = fill(["sole"], (40, 30, 25)) if lod == 0 else boot & (y > 1198)
    if lod:
        colour[sole] = (40, 30, 25)
    along = np.where(np.abs(facing[:, 0]) > 0.6, d, x)
    shade(sole, ((y > 1208) & (along % 19 < 7)).astype(float), 0.4)
    shade(sole, line(y, 1198, 2.4), 2.6)

    # Purple work gloves: wrist strap, padded knuckles, finger joints.
    glove = fill(["glove"], (62, 46, 100))
    colour[glove] += (weave[:, None] * [14, 12, 18])[glove]
    gx = np.minimum(x, 2 * MID - x)
    along_hand = (y - 640) * 0.92 - (gx - 362) * 0.4
    for at, wide in ((-17, 1.8), (8, 2.0), (72, 1.6), (101, 1.6), (124, 1.4)):
        shade(glove, line(along_hand, at, wide), 0.55)
        shade(glove, line(along_hand, at + 3.6, 1.3), 1.35)
    colour[glove & (along_hand > -12) & (along_hand < 5)] *= 0.8
    plate = fill(["pad"], (74, 56, 116))
    pu, pv = gx - 321, y - 689
    pa, pb = pu * 0.934 + pv * 0.358, -pu * 0.358 + pv * 0.934
    shade(plate, line(np.abs(pb), 20, 1.3) + line(np.abs(pa), 24, 1.3), 1.45)

    # Hair: warm brown locks with strands along each lock, shine at the bends, dark roots and tips pale.
    lock_ = fill(["curl"], HAIR)
    mop = fill(["mop"], (76, 46, 31))
    a, b = local[:, 0], local[:, 1]
    strands = noise(np.column_stack([a * 46 + noise(where, 40, 71) * 3, b * 3, a * 0]), 1.6, 21) - 0.5
    colour[lock_] += (strands[:, None] * [62, 40, 26])[lock_]
    wave = np.clip(np.sin(y * 0.055 + x * 0.018 + noise(where, 60, 61) * 5), 0, 1) ** 2
    colour[lock_] += ((wave * np.clip(0.6 + strands, 0, 1))[:, None] * [74, 46, 24])[lock_]
    shade(lock_, np.clip(1 - np.minimum(a, 1 - a) * 6, 0, 1), 0.68)
    swirl = noise(where * [2.4, 0.35, 2.4], 9.0, 23) - 0.5
    colour[mop] += (swirl[:, None] * [50, 32, 20])[mop]

    fabric = shirt | sleeve | cuff | leaf | legs | pack | strap
    colour[fabric] *= 1 + (grain * 0.16 + weave * 0.08)[fabric, None]
    colour[legs] *= 1 + (grain * 0.2)[legs, None]
    dusty = legs & (np.abs(y - 1035) < 40) | legs & (np.abs(y - 870) < 50) & (d > 40)
    tint(dusty, np.clip((wear - 0.6) * 2.4, 0, 1), (104, 82, 80))
    colour[boot | glove | plate] *= 1 + grain[boot | glove | plate, None] * 0.2
    # Light from above, baked.
    dressed = ~np.isin(owner, SKIN)
    pale = shirt | sleeve | cuff | leaf
    colour[dressed & ~pale] *= (1 - 0.26 * np.clip(facing[:, 1], -0.75, 0.8))[dressed & ~pale, None]
    colour[pale] *= (1 - 0.1 * np.clip(facing[:, 1], -0.75, 0.8))[pale, None]
    contact = np.ones(len(x))
    body_ = shirt
    # The straps and the chin shade the shirt.
    contact[body_] -= 0.22 * np.clip(1 - np.abs(off[body_] - 96) / 12, 0, 1) * (d[body_] > 0)
    contact[body_] -= 0.16 * np.clip((410 - y[body_]) / 40, 0, 1)
    contact[sleeve] -= 0.16 * np.clip((t[sleeve] < 0.25) * 1.0, 0, 1)
    contact[legs] -= 0.2 * np.clip((660 - y[legs]) / 30, 0, 1)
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
