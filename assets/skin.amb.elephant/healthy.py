"""Paints the healthy elephant from its target picture; calm.py finishes its surface first.

The projection, the hide quilt and the far tiers come from ../skin.inf.elephant/paint.py. This file holds what differs:
camera and picture, a healthy hide without wounds, the pink ears with their dark patch, the smile, the nostrils and nails.
"""

from pathlib import Path
import functools
import json
import sys

import numpy as np
import xatlas
from PIL import Image, ImageDraw
from scipy.ndimage import binary_erosion, binary_fill_holes, binary_opening, distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.registration import optical_flow_tvl1

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "skin.inf.elephant"), str(HERE)]
import paint as base  # noqa: E402  the infected elephant's
from calm import FACING, NAIL, NOSE, PALATE, TIP, TONGUE, TUSKS, build  # noqa: E402
from paint import ATLAS, around, collapse, hide_detail, look, noise, plant, raster, sample  # noqa: E402
import parts as made  # noqa: E402
from torso import SOLE, STAND, nail  # noqa: E402
from shape import along, ease, BODY, EYE, GUM, HAIR, IVORY, JAW, LID  # noqa: E402

base.HERE = HERE
base.CLOUD = CLOUD = base.CLOUD.with_name("amb.elephant.cloud.npz")
base.NEAR = NEAR = base.NEAR.with_name("amb.elephant.near.npz")
base.CAMERA = np.array([0.4541, 0.1545, -0.0047, 13.8444, 3.8212, 6.6388, 5128.7404])
base.SIZE = SIZE = (1163, 1352)
base.PUPIL = np.array([688.0, 441.0])
# Not the flank: its hem and long folds read as scratches and lines once they are quilted.
base.HIDE = ((405, 820, 555, 1000), (745, 900, 880, 1060))
LUMA = np.array([0.3, 0.55, 0.15])
_sheet = base.quilt


@functools.cache
def _mirrored():
    """The sheet of hide with its mirror images around it: no seam where it starts over."""
    sheet = _sheet()
    wide = np.hstack([sheet, sheet[:, ::-1]])
    return np.vstack([wide, wide[::-1]])


base.quilt = _mirrored


def lift(colour, ear=0.0):
    """The game's lamps are dimmer than the picture's: lighter, a little greyer midtones; the dark patch of the ear stays dark."""
    ratio = colour[..., :1] / np.maximum(colour[..., 1:2], 0.02)
    pink = np.maximum(np.clip((ratio - 1.65) / 0.25, 0, 1), np.clip((ratio - 1.5) / 0.25, 0, 1) * ear)
    light = np.clip(((colour @ LUMA)[..., None] - 0.1) / 0.16, 0, 1)
    colour = colour.clip(0, 1) ** 0.85 * (1.12 + (0.5 - 0.2 * pink) * light)
    return colour + ((colour @ LUMA)[..., None] - colour) * (0.13 - 0.1 * pink)


def relief(q, n):
    """Loose skin: fine creases ring the legs and drape over the flanks, each beside a lit roll. About 1.

    Every line is equally thin: its distance is the noise over its own slope, so no crease widens into a blotch.
    """
    leg = ease((1.35 - q[:, 1]) / 0.7)
    way = q + 0.035 * np.column_stack([noise(q * 5, k) for k in (31, 32, 33)])
    out = np.ones(len(q))
    for size, deep, wide, seed in ((1.0, 0.25, 0.012, 41), (1.9, 0.17, 0.0085, 42)):
        rings = lambda p: noise(p * size * [4.5, 17, 4.5], seed)
        drape = lambda p: noise(np.column_stack([p[:, 0] * 15 + p[:, 1] * 5, p[:, 1] * 6, p[:, 2] * 9]) * size, seed + 5)
        for wave, share in ((rings, leg), (drape, 0.55 * (1 - leg))):
            here = wave(way)
            slope = np.stack([(wave(way + step) - here) / 0.004 for step in 0.004 * np.eye(3)], 1)
            # Along the skin only.
            slope = np.linalg.norm(slope - (slope * n).sum(1, keepdims=True) * n, axis=1)
            off = here / np.maximum(slope, 11 * size)
            patch = np.clip(0.6 + 0.8 * noise(q * size * [4, 3.3, 4], seed + 9), 0.1, 1)
            out *= 1 + share * patch * deep * (0.5 * np.exp(-(((off - 2.6 * wide) / (1.3 * wide)) ** 2)) - np.exp(-((off / wide) ** 2)))
    return out


# Parts of the picture that keep their own colour: the ear's lining, the brow, the nails, the mouth.
EAR = [(205, 455), (228, 400), (300, 338), (375, 318), (445, 335), (500, 385), (528, 440), (545, 560), (580, 640), (592, 712),
       (572, 746), (520, 738), (430, 704), (320, 692), (262, 640), (200, 572), (154, 520), (158, 478)]
FLAP = [(466, 432), (482, 408), (506, 398), (530, 425), (536, 470), (524, 520), (498, 526), (482, 490)]
BROW = [(628, 408), (640, 372), (680, 344), (722, 344), (742, 376), (700, 372), (662, 384)]
NAILS = [(98, 1032, 322, 1100), (378, 1160, 628, 1250), (722, 1112, 968, 1200), (580, 975, 720, 1046)]
MOUTH = [(742, 640), (800, 668), (862, 672), (850, 706), (812, 712), (770, 690)]
# Ivory and the tuft on the chest never belong on the hide: filled in from around.
FILL = [[(660, 598), (735, 605), (775, 700), (925, 688), (935, 740), (840, 792), (730, 765), (672, 680)],
        [(925, 660), (1005, 615), (1070, 720), (1040, 765), (1000, 745)], [(705, 580), (760, 566), (775, 604), (745, 615), (712, 604)],
        [(760, 528), (822, 536), (830, 582), (800, 580), (766, 552)], [(662, 795), (715, 795), (722, 905), (662, 905)]]


class Picture(base.Picture):
    """The target without its lamp, tusks and backdrop, and the flow from the body's render onto it."""

    def __init__(self, surface, uv_source, texture_source):
        rgb = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
        figure = binary_opening((rgb[..., 0] > rgb[..., 2] + 0.012) | (rgb[..., 0] > 0.6), iterations=2)
        figure[:60] = False
        # The flap of skin at the root of the ear breaks the dark patch in two: fur grows over it.
        flap = Image.new("L", SIZE)
        ImageDraw.Draw(flap).polygon(FLAP, fill=255)
        flap = gaussian_filter(np.asarray(flap) / 255.0, 3)[..., None]
        rgb = rgb + (np.roll(rgb, (12, 62), (0, 1)) - rgb) * flap
        figure = binary_fill_holes(figure)
        self.figure = figure

        def area(shapes, soft):
            plate = Image.new("L", SIZE)
            pen = ImageDraw.Draw(plate)
            for shape in shapes:
                pen.rectangle(shape, fill=255) if len(shape) == 4 and not isinstance(shape[0], tuple) else pen.polygon(shape, fill=255)
            return gaussian_filter(np.asarray(plate) / 255.0, soft)

        ear, brow, nails, mouth = area([EAR], 2.5), area([BROW], 2), area(NAILS, 2), area([MOUTH], 2)
        good = binary_erosion(figure, iterations=4) & (area(FILL, 6) < 0.12)
        near = distance_transform_edt(~good, return_distances=False, return_indices=True)
        filled = rgb[tuple(near)]
        smear = gaussian_filter(np.where(good, 0.0, 1.0), 2)[..., None]
        blurred = np.stack([gaussian_filter(filled[..., i], 7) for i in range(3)], -1)
        filled = filled + (blurred - filled) * smear
        # The orange rim light belongs to the picture's own lamp: give the hide its plain colour there.
        light = (filled @ LUMA)[..., None]
        plain = figure & (ear < 0.1) & (nails < 0.1) & (brow < 0.1) & good
        self.hue = np.median(filled[plain] / np.maximum(light[plain], 0.05), axis=0)
        warm = filled[..., 0] / np.maximum(filled[..., 2], 0.05) - self.hue[0] / self.hue[2]
        lamp = gaussian_filter(np.clip((filled[..., 0] - 0.55) / 0.2, 0, 1) * np.clip((warm - 0.12) / 0.3, 0, 1), 1.5)[..., None]
        lamp = lamp * (1 - np.maximum(nails, ear * 0.7))[..., None]
        filled = filled * (1 - lamp) + lamp * self.hue * light * 0.78
        # Flatten part of the baked shading; the game lights the hide again.
        broad = gaussian_filter(light[..., 0] * plain, 38) / np.maximum(gaussian_filter(plain.astype(float), 38), 1e-3)
        level = np.median(light[plain])
        even = np.clip((level / np.maximum(broad, 0.1)) ** 0.55, 0.75, 1.5)
        self.rgb = filled * (even + (1 - even) * np.maximum.reduce([ear, brow, mouth]))[..., None]
        self.own = np.stack([np.maximum.reduce([ear, brow, mouth]), nails, ear], -1)
        # Where the lamp burns the outline, or a tusk hid the hide, the quilt fills in.
        burnt = (gaussian_filter(lamp[..., 0], 5) > 0.08) & (distance_transform_edt(figure) < 60) | (area(FILL, 3) > 0.3)
        self.outside = distance_transform_edt(~(figure & ~burnt & (smear[..., 0] < 0.4)))
        points, faces = surface
        at, depth = look(points)
        face, z, bary = raster(np.concatenate([at, (1 / depth)[:, None]], 1)[faces], *SIZE)
        self.depth = np.where(face >= 0, 1 / np.maximum(z, 1e-9), 1e3)
        seen = face >= 0
        f, weight = face[seen], bary[seen]
        coord = (uv_source[f] * weight[..., None]).sum(1)
        h, w = texture_source.shape[:2]
        image = np.zeros((SIZE[1], SIZE[0], 3))
        image[seen] = sample(texture_source, coord[:, 0] * w - 0.5, (1 - coord[:, 1]) * h - 0.5)

        def flat(picture, mask):
            light = np.where(mask, picture @ LUMA, 0.0)
            count = np.maximum(gaussian_filter(mask.astype(float), 16), 1e-3)
            mean = gaussian_filter(light, 16) / count
            spread = np.sqrt(np.maximum(gaussian_filter(light * light, 16) / count - mean * mean, 1e-4))
            return np.where(mask, np.clip((light - mean) / (spread + 0.08), -2, 2) * 0.25 + 0.5, 0.0)

        # Inside the ear the donor's holes and the dark patch differ: only the outlines may steer the flow there.
        calm = np.zeros(seen.shape)
        calm[seen] = ~uv_source[f].any((1, 2))
        calm = gaussian_filter(np.maximum.reduce([ear, area(FILL, 6), calm]), 6)
        a, b = flat(image, seen), flat(rgb, figure)
        a, b = (k * (1 - calm) + 0.5 * calm * m for k, m in ((a, seen), (b, figure)))
        v, u = optical_flow_tvl1(a, b, attachment=9, tightness=0.3, num_warp=12, num_iter=20)
        u, v = (np.clip(gaussian_filter(k, 4), -46, 46) for k in (u, v))
        # Eye, lids and brow move as one piece.
        eye = look(EYE[None])[0][0]
        y, x = np.mgrid[0 : SIZE[1], 0 : SIZE[0]]
        hold = np.exp(-((((x - eye[0]) ** 2 + (y - eye[1] + 25) ** 2) / 105**2) ** 2))
        u, v = (k + (to - k) * hold for k, to in zip((u, v), base.PUPIL - eye))
        self.flow = np.stack([u, v], -1)
        print("flow median px", np.median(np.hypot(u, v)[seen]).round(1), "hue", self.hue.round(3))

    def marks(self, p, n):
        """How far a point lies in a part with its own colour, on a nail, in the ear."""
        self.rgb, kept = self.own, self.rgb
        out, _ = self.read(p, n)
        self.rgb = kept
        return out


def paint(s):
    points, faces, rest = s["points"], s["faces"], s["rest"]
    indices, weights = s["indices"], s["weights"]
    lod = int(Path(s["atlas"]).name.split(".lod")[1][0])
    old, old_uv = s["texture"], s["uv"]
    names = list(rest)
    if lod:
        points, faces, old_uv, indices, weights = collapse(names, *(None, (423, "earless"), (158, "earless"))[lod], apart=0.3, tail=False)
    points, faces, old_uv, indices, weights, kinds, shade, tint = build(
        points, faces, old_uv, indices, weights, names, lod, (6358, 556, 238)[lod], made.sails(np.load(NEAR), names, (14, 10)[lod - 1]) if lod else ())
    # Faces of the clean legs and the breast: they have no skin of the scan.
    new_leg = (kinds == BODY) & ~old_uv.any((1, 2))
    picture = Picture((points, faces[kinds == BODY]), old_uv[kinds == BODY], old) if lod == 0 else None

    size = ATLAS[lod]
    atlas = xatlas.Atlas()
    drawn = kinds != HAIR
    head = np.clip((points[:, 0] - 1.0) / 0.4, 0, 1) * (points[:, 1] > 1.4)
    # The face is looked at closest: give it more of the map.
    atlas.add_mesh((points * (1 + 0.45 * head)[:, None]).astype(np.float32), faces[drawn].astype(np.uint32))
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 2, 8 if lod == 0 else 30
    pack.resolution, pack.padding, pack.bruteForce = size, 5 if lod == 0 else 2, False
    atlas.generate(charts, pack)
    mapping, corners, chart_uv = atlas[0]
    assert (mapping[corners] == faces[drawn]).all()
    new_uv = np.zeros((len(faces), 3, 2))
    new_uv[drawn] = chart_uv[corners]
    face_id, _, bary = raster(np.concatenate([new_uv[drawn] * size * [1, -1] + [0, size], np.ones((drawn.sum(), 3, 1))], 2), size, size)
    used = face_id >= 0
    f, b = face_id[used], bary[used]
    p = (points[faces[f]] * b[..., None]).sum(1)
    n = (shade[faces[f]] * b[..., None]).sum(1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    kind = kinds[f]
    body = kind == BODY
    colour = np.zeros((len(p), 3))
    far = np.array([1, 1, -1])

    if lod == 0:
        q, m = p[body], n[body]
        direct, seen = picture.read(q, m)
        mirrored, other = picture.read(q * far, m * far)
        # The clean legs take the picture only where it looks straight at them, each from its own side.
        limb = ~new_leg[f[body]]
        # The lobes of the ears hang where the scan has none.
        sheet = (old_uv[f[body]] == 0.5).all((1, 2))
        way = base.CAMERA[3:6] - q * np.where(q[:, 2:] < 0, far, 1)
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        facing = np.clip(((m * np.where(q[:, 2:] < 0, far, 1) * way).sum(1) - 0.6) / 0.3, 0, 1)
        seen, other = np.where(limb, seen, seen * facing * (q[:, 2] > 0)), np.where(limb, other, other * facing * (q[:, 2] < 0))
        other = other * (1 - seen)
        have = seen + other
        blend = lambda a, b: (a * seen[:, None] + b * other[:, None]) / np.maximum(have, 1e-6)[:, None]
        mixed = blend(direct, mirrored)
        lobe = (np.isin(indices[faces[f[body]]], [names.index("earL"), names.index("earR")]) * weights[faces[f[body]]]).sum((1, 2)) / 3
        lobe = np.where(sheet, 1.0, (lobe > 0.6).astype(float))
        own, claw, ear = blend(picture.marks(q, m), picture.marks(q * far, m * far)).T
        cover = np.clip(have * 1.6, 0, 1)
        cover = np.minimum(cover, around(q + m * 0.3, cover, np.ones(len(q)), 0.14) ** 1.3)
        # Higher up the picture shows its own ear and cheek there.
        cover *= np.where(limb, 1, np.clip(1 - 4 * np.maximum(own, ear), 0, 1) * np.clip((1.2 - q[:, 1]) / 0.25, 0, 1))
        own, claw, ear = own * limb, claw * limb, ear * limb
        plain = np.clip(1 - np.maximum(own, claw) * 1.4, 0, 1)
        front = (cover > 0.9) & (plain > 0.95)
        light = mixed @ LUMA
        level, hue = np.median(light[front]), picture.hue
        # The back lies square under the lamps: darker and cooler, or it glows.
        rear = np.clip((0.9 - q[:, 0]) / 1.2, 0, 1)
        dim = 1 - 0.17 * rear - 0.12 * np.clip(m[:, 1], 0, 1) * np.clip((1.2 - q[:, 0]) / 0.3, 0.3, 1)
        # What the picture does not show: the same hide with its folds, never mirrored or repeated.
        # Behind the shoulder the flank dives under the foreleg: read the hide sheet from the side there, or it smears.
        dive = np.clip((0.3 - np.abs(q[:, 0] - 0.45)) / 0.1, 0, 1) * np.clip((1.75 - q[:, 1]) / 0.15, 0, 1) * limb
        detail = hide_detail(q * 1.45, m * np.column_stack([1 - dive, np.ones(len(q)), np.ones(len(q))]) + 1e-4, 0.2) ** 0.95
        # Only its fine grain: the broad light and dark of the patches read as bark from afar.
        detail = (detail / np.maximum(around(q, detail, np.ones(len(q)), 0.09), 0.3)) ** 0.8
        detail = np.where(detail < 0.92, 0.92 - (0.92 - detail) * 0.35, detail)
        slack = noise(q * [10, 15, 3.5], 2) + 0.22 * noise(q * [21, 26, 17], 8)
        fold = np.clip(1 - np.abs(slack) / 0.11, 0, 1) * np.clip(0.55 + 0.9 * noise(q * [4, 5, 4], 13), 0, 1)
        unseen = hue * level * 1.04 * (detail * (1 - 0.05 * fold) * (1 + 0.06 * noise(q * [6, 8, 6], 5)) * dim * (1 + (relief(q, m) - 1) * (1 - lobe) * np.where(q[:, 0] > 1.0, np.where(limb, 0.5, 1), 1)))[:, None]
        on_ear = np.maximum(np.clip((q[:, 0] - 0.5) / 0.1, 0, 1) * np.clip((m[:, 0] - 0.2) / 0.2, 0, 1), around(q, lobe, np.ones(len(q)), 0.05)) * np.clip((m[:, 0] - 0.02) / 0.15, 0, 1)
        # The flank lies further in than the spread ear.
        clear = (q[:, 0] > 0.9) | (np.abs(q[:, 2]) > 0.84 - 0.75 * np.clip(q[:, 0] - 0.45, 0, 1))
        on_ear *= clear * limb
        # The linings of the ears stay pink where the picture fades out.
        lining = (np.abs(q[:, 2]) > 0.55) & ((q[:, 0] < 1.25) | sheet) & (q[:, 1] > 1.5) & (m[:, 0] > 0.15) & limb
        pink = around(q, np.where(lining, ear, 0), cover * lining + 1e-4, 0.12) * lining * np.clip(on_ear * 2 - 0.6, 0, 1)
        pink = np.maximum(pink, np.clip(on_ear * 2 - 0.6, 0, 1) * lining * (lobe > 0) * np.clip((2.25 - q[:, 1]) / 0.3, 0, 1))
        # Down to the hem of the fan, not only where it faces the camera squarely.
        hem = lobe * np.clip((m[:, 0] + 0.02) / 0.12, 0, 1) * np.clip((2.3 - q[:, 1]) / 0.3, 0, 1) * ((np.abs(q[:, 2]) > 0.55) | sheet) * clear
        pink = np.maximum(pink, hem)
        # Soft folds run from the root of the ear out to its hem.
        off = np.column_stack([q[:, 0] - 1.05, q[:, 1] - 2.35])
        ray = noise(np.column_stack([np.arctan2(off[:, 1], off[:, 0]) * 9, 0.6 * np.linalg.norm(off, axis=1), np.sign(q[:, 2])]), 51)
        ray = 1 - 0.2 * np.clip(1 - np.abs(ray) / 0.4, 0, 1) * ease((np.linalg.norm(off, axis=1) - 0.4) / 0.4)
        unseen += (np.array([0.66, 0.35, 0.3]) * ((0.4 + 0.6 * detail) * ray)[:, None] - unseen) * pink[:, None]
        # One brightness and hue all over, keeping the creases.
        local = around(q + m * 0.3, light, plain * cover + 1e-4)
        goal = level * dim
        even = mixed * np.clip(goal / np.maximum(local, 0.05), 0.65, 1.45)[:, None] ** 0.8
        even += ((even @ LUMA)[:, None] * hue - even) * 0.55
        mixed = mixed + (even - mixed) * plain[:, None]
        # Pink beyond the edge of the ear would land on the flank behind it.
        flank = np.clip((ear - 0.1) / 0.3, 0, 1) * (on_ear < 0.5)
        # Nor does the lit cheek of the picture belong on the lower jaw.
        jaws = (np.isin(indices[faces[f[body]]], [names.index("jaw")]) * weights[faces[f[body]]]).sum((1, 2)) / 3
        cover = cover * (1 - flank) * (1 - np.clip(jaws * 4 - 0.2, 0, 1)) * (1 - np.clip((1.76 - q[:, 1]) / 0.05, 0, 1) * (q[:, 0] > 1.42))
        cover = cover * (1 - 0.9 * hem * (1 - np.clip(ear * 1.5, 0, 1)))
        # The corner of the lobe hangs lower than the picture's.
        cover = cover * np.where(sheet, np.maximum(ease((1.2 - q[:, 0]) / 0.15), ease((q[:, 1] - 1.6) / 0.12)), 1)
        # The two halves of the picture meet in a seam down the forehead, where the trunk hides it.
        cover = cover * (1 - 0.9 * np.exp(-((q[:, 2] / 0.07) ** 4)) * np.clip((q[:, 1] - 2.3) / 0.1, 0, 1) * np.clip((2.0 - q[:, 0]) / 0.1, 0, 1))
        # Nor does the hair of the picture belong on the skin of the crown.
        cover = cover * (1 - np.clip((q[:, 1] - 2.74) / 0.08, 0, 1) * (lobe == 0) * np.clip((1.75 - q[:, 0]) / 0.08, 0, 1))
        mixed = unseen + (mixed - unseen) * cover[:, None]
        # A clean ear: the rolled rim is hide, everything under the dark band inside it is pink.
        shine = mixed @ LUMA
        for side in (-1, 1):
            fan = np.flatnonzero((lobe > 0) & ~sheet & (q[:, 2] * side > 0.55))
            off = q[fan] * [1, 1, side] - [1.05, 2.35, 0.5]
            u = np.hypot(np.minimum(off[:, 0], 0), np.maximum(off[:, 2], 0))
            turn, reach = np.arctan2(off[:, 1], u), np.hypot(u, off[:, 1])
            bins = np.linspace(-1.5, 1.5, 61)
            slot = np.clip(np.digitize(turn, bins) - 1, 0, 59)
            edge = np.array([np.percentile(reach[slot == k], 99.5) if (slot == k).sum() > 20 else np.nan for k in range(60)])
            middle = (bins[1:] + bins[:-1]) / 2
            edge = np.interp(turn, middle[~np.isnan(edge)], gaussian_filter(edge[~np.isnan(edge)], 1.5))
            dark = (shine[fan] < 0.24) & (m[fan, 0] > 0.2) & (reach > 0.2)
            column = np.clip((u / 0.025).astype(int), 0, 47)
            low = np.array([np.percentile(off[dark & (column == k), 1], 25) if (dark & (column == k)).sum() > 30 else np.nan for k in range(48)])
            known = np.flatnonzero(~np.isnan(low))
            above = off[:, 1] - np.interp(column, known, gaussian_filter(low[known], 1.0))
            part = reach / edge
            inside = np.clip((m[fan, 0] - 0.02) / 0.1, 0, 1)
            clear_of_dark = np.clip((shine[fan] - 0.24) / 0.08, 0, 1)
            rim = np.maximum(np.clip((part - 0.93) / 0.04, 0, 1), np.clip(above / 0.05, 0, 1)) * clear_of_dark * np.clip((u - 0.25) / 0.1, 0, 1)
            fleshy = np.clip((0.93 - part) / 0.05, 0, 1) * np.clip(-above / 0.05, 0, 1) * inside * clear_of_dark * np.clip((u - 0.2) / 0.1, 0, 1)
            hide = hue * level * (0.55 * detail[fan] + 0.4)[:, None]
            pale = np.clip((1.62 - mixed[fan, 0] / np.maximum(mixed[fan, 1], 0.05)) / 0.12, 0, 1)
            pink = np.array([0.7, 0.36, 0.31]) * np.clip(0.55 + 0.45 * detail[fan], 0, 1.1)[:, None]
            tone = mixed[fan] + (pink - mixed[fan]) * (fleshy * pale)[:, None]
            mixed[fan] = tone + (hide - tone) * (rim * 0.9)[:, None]
        # Loose skin rings the clean legs.
        rings = q[:, 1] + 0.05 * noise(q * [3, 2, 3], 23) + 0.012 * noise(q * [14, 5, 14], 24)
        for height, deep in ((0.4, 0.3), (0.47, 0.2), (0.56, 0.26), (0.69, 0.16), (0.8, 0.22), (0.93, 0.14)):
            off = (rings - height) / 0.014
            ring = np.exp(-np.where(off > 0, off / 1.6, off) ** 2) * np.clip(0.7 + 0.9 * noise(q * [4, 1.5, 4], int(height * 100)), 0, 1)
            glow = np.exp(-((off - 3) / 1.6) ** 2)
            mixed *= (1 + (0.35 * glow - ring) * deep * ~limb * (1 - 0.7 * cover))[:, None]
        # The nails of torso.horn() sit in dark folds of skin.
        for front in (True, False):
            for side in (-1, 1):
                foot = (q[:, 1] < 0.42) & (q[:, 2] * side > 0) & ((q[:, 0] > 0) == front)
                rim = np.hypot((q[foot, 0] - STAND[front][0]) / SOLE[0], (q[foot, 2] * side - STAND[front][1]) / SOLE[1])
                off, up = nail(q[foot], front, side)
                high = (up - 0.1) / np.where(up > 0.1, 0.13, 0.11)
                bulge = (np.abs(off / 0.86) ** 2.6 + np.abs(high) ** 2.6) ** (1 / 2.6)
                on = np.clip((1.0 - bulge) / 0.07, 0, 1) * np.clip((rim - 0.72) / 0.1, 0, 1)
                fold = np.exp(-(((bulge - 1.07) / 0.1) ** 2)) * np.clip((rim - 0.72) / 0.1, 0, 1) * (off < 1.3)
                hide = mixed[foot] / np.maximum(mixed[foot] @ LUMA, 0.05)[:, None] * np.clip(mixed[foot] @ LUMA, 0, level * 1.1)[:, None]
                hide += (hue * level * 0.86 * detail[foot][:, None] - hide) * (0.75 * np.clip((0.36 - up) / 0.12, 0, 1))[:, None]
                # Folds fan out between the toes and ring the ankle.
                wave = 0.035 * noise(q[foot] * [9, 4, 9], 17)
                between = np.clip(1 - np.abs(off - 1.05 - wave * 2) / 0.22, 0, 1) * np.clip((up - 0.2) / 0.05, 0, 1) * np.clip((0.42 - up) / 0.12, 0, 1) * (off < 1.4)
                hide *= (1 - 0.3 * between)[:, None]
                hide *= (1 - 0.25 * fold)[:, None]
                mixed[foot] = hide * (1 - 0.35 * on[:, None])
        # Short sandy hair covers the crown between the locks.
        crown = ease((q[:, 1] - 2.6) / 0.1) * ease((q[:, 0] - 0.9) / 0.15) * ease((1.66 - q[:, 0]) / 0.16) * ease((0.23 - np.abs(q[:, 2])) / 0.12) * ease((m[:, 1] - 0.35) / 0.3)
        lock = noise(np.column_stack([q[:, 0] * 7, q[:, 1] * 7, q[:, 2] * 75 + 4 * np.sin(q[:, 0] * 9)]), 29)
        fluff = np.array([0.31, 0.2, 0.13]) * (1 + 0.35 * lock)[:, None]
        mixed += (fluff - mixed) * (crown * np.clip(0.7 + 0.5 * lock, 0, 1) * 0.8)[:, None]
        # A dark tuft ends the tail.
        hangs = (np.isin(indices[faces[f[body]]], [names.index("tail")]) * weights[faces[f[body]]]).sum((1, 2)) / 3
        end = np.clip((0.98 - q[:, 1]) / 0.12, 0, 1) * (hangs > 0.5)
        mixed += (np.array([0.16, 0.1, 0.08]) * (0.7 + 0.3 * noise(q * [40, 6, 40], 9))[:, None] - mixed) * end[:, None]
        # The donor's torn mouth: the inside is wet and pink.
        inside = np.clip((2.12 - q[:, 0]) / 0.05, 0, 1) * np.clip((q[:, 0] - 1.55) / 0.08, 0, 1) * np.clip((0.25 - np.abs(q[:, 2])) / 0.05, 0, 1)
        inside *= np.clip((1.86 - q[:, 1]) / 0.05, 0, 1) * (q[:, 1] > 1.3) * np.clip((0.35 - m[:, 0] * 0.4 - np.abs(m[:, 1])) / 0.2 + 0.6, 0, 1) * (m[:, 1] * np.where(q[:, 1] > 1.68, -1, 1) > 0.1)
        mixed += (np.array([0.45, 0.13, 0.13]) - mixed) * inside[:, None]
        # The game's lamps are dimmer than the picture's: lift the midtones.
        cool = (rear * plain)[:, None]
        mixed *= 1 + (np.array([0.955, 1.0, 1.025]) - 1) * cool
        mixed *= 1 - 0.6 * (np.clip(own * 1.3 - 0.3, 0, 1) * (1 - ear) * (q[:, 1] > 2.38) * (q[:, 0] > 1.4) * cover)[:, None]
        # In the ear the patch of short dark fur keeps its depth, and the lamp of the picture burns no spots into the pink.
        shine = mixed @ LUMA
        lined = np.clip((m[:, 0] - 0.02) / 0.1, 0, 1) * lobe * (np.abs(q[:, 2]) > 0.5)
        fur = np.clip((0.32 - shine) / 0.1, 0, 1) * lined
        fur = np.clip((np.maximum(around(q, fur, lined + 1e-6, 0.03), 0.5 * fur) - 0.35) / 0.25, 0, 1) * lined * np.clip((0.37 - shine) / 0.06, 0, 1)
        # Up to the root of the ear, where the picture shows only the edge of the cheek.
        root = ease((q[:, 0] - 0.8) / 0.1) * ease((1.24 - q[:, 0]) / 0.1) * ease((q[:, 1] - 1.98) / 0.06) * ease((2.62 - q[:, 1]) / 0.1) * ease((np.abs(q[:, 2]) - 0.36) / 0.08) * ease((m[:, 0] + 0.05) / 0.1) * ease((0.34 - shine) / 0.09)
        fur, shine = np.maximum(fur, root), shine + (np.minimum(shine, 0.12) - shine) * root
        fur_tone = np.array([0.105, 0.078, 0.066]) * (0.75 + 1.1 * np.clip(shine / 0.2, 0, 1.3) + 0.2 * noise(q * [70, 12, 70], 27))[:, None]
        mixed += (fur_tone - mixed) * (np.maximum(0.85 * fur, root))[:, None]
        mixed *= (1 + (np.minimum(1, 0.44 / np.maximum(shine, 0.05)) - 1) * lined)[:, None]
        colour[body] = lift(mixed, (lobe * np.clip((m[:, 0] - 0.02) / 0.1, 0, 1))[:, None])

        skin = hue * level
        tree, shown = cKDTree(q[::5]), colour[body][::5]
        same = plain[::5] > 0.9
        bright = shown @ LUMA > 1.3 * (lift(skin) @ LUMA)

        def near(which, count=60, glint=True):
            row = tree.query(p[which], k=count)[1]
            # `glint`: the lit rim of the picture's lip counts as hide.
            ok = same[row] & (glint | ~bright[row])
            return np.where(ok.any(1)[:, None], (shown[row] * ok[..., None]).sum(1) / np.maximum(ok.sum(1), 1)[:, None], skin)

        lid = kind == LID
        q, eye = p[lid] * np.where(p[lid][:, 2:] < 0, far, 1), np.array(EYE)
        ring = np.linalg.norm(q - eye, axis=1)
        # The picture's own lids, read a little wider so its eyeball stays out.
        at = eye + (q - eye) * (1 + 0.16 * np.clip((0.17 - ring) / 0.06, 0, 1))[:, None]
        way = base.CAMERA[3:6] - eye
        read, seen = picture.read(at, np.tile(way / np.linalg.norm(way), (len(q), 1)))
        read = lift(read)
        read = read * (1 - 0.55 * np.clip(picture.marks(at, np.tile(way / np.linalg.norm(way), (len(q), 1)))[:, :1] * 1.3 - 0.3, 0, 1))
        white = np.clip(((read @ LUMA) - 0.62) / 0.1, 0, 1)[:, None]
        hide = near(lid)
        read = read + (hide - read) * white
        share = np.clip(seen + 0.5, 0, 1)[:, None]
        tone = hide * (0.4 + 0.6 * hide_detail(q * 1.3, n[lid]))[:, None]
        tone = tone + (read - tone) * share
        above = np.clip((q[:, 1] - eye[1]) / 0.05, 0, 1)
        rim = np.clip((0.114 - ring) / 0.012, 0, 1)[:, None]
        tone = tone * (1 - 0.35 * above * np.exp(-(((ring - 0.165) / 0.01) ** 2)))[:, None]
        colour[lid] = tone * (1 - rim) + np.array([0.2, 0.11, 0.085]) * rim
        gum = kind == GUM
        q = p[gum]
        tone, close = near(gum, 200, False), near(gum, 24, False)
        away = tree.query(q)[0]
        tone += (close - tone) * np.clip(1.3 - away / 0.07, 0, 1)[:, None]
        # The hide's own hue: what lies nearest is partly the wet mouth.
        cheek = np.median(shown[same & (tree.data[:, 0] > 1.45) & (np.abs(tree.data[:, 2]) > 0.25)], axis=0)
        plain_hue = cheek / (cheek @ LUMA)
        tone = np.maximum(tone @ LUMA, 0.05)[:, None] ** 0.3 * (0.97 * (cheek @ LUMA)) ** 0.7 * plain_hue
        tone += (close - tone) * 0.8 * np.clip(1.2 - away / 0.06, 0, 1)[:, None]
        grain = hide_detail(q * 1.45, n[gum], 0.2) * relief(q * 1.6, n[gum])
        colour[gum] = tone * (0.55 + 0.45 * grain / grain.mean())[:, None]
        # The lip darkens into the crease around the tusk.
        root, _ = along(q * np.where(q[:, 2:] < 0, far, 1), TUSKS[:, :3])
        colour[gum] *= (1 - 0.25 * np.clip((0.15 - root) / 0.02, 0, 1) * np.clip((1.84 - q[:, 1]) / 0.08, 0, 1))[:, None]
        jaw = kind == JAW
        q = p[jaw]
        inner = np.clip((n[jaw][:, 1] * 0.95 + n[jaw][:, 0] * 0.2 - 0.62) / 0.2, 0, 1)[:, None]
        wet = np.array([0.4, 0.12, 0.12]) + np.array([0.3, 0.16, 0.15]) * np.clip((0.15 - np.abs(q[:, 2])) / 0.04, 0, 1)[:, None]
        wet = wet * (0.85 + 0.15 * noise(q * [24, 16, 30], 5))[:, None]
        colour[jaw] = (cheek * (0.3 + 0.7 * hide_detail(q, n[jaw]))[:, None]) * (1 - inner) + wet * inner
        tongue = kind == TONGUE
        q = p[tongue]
        groove = np.clip(1 - np.abs(q[:, 2]) / 0.018, 0, 1) * 0.3
        colour[tongue] = np.array([0.78, 0.33, 0.31]) * (1 - groove + 0.05 * noise(q * [60, 60, 60], 4))[:, None]
        roof = kind == PALATE
        colour[roof] = np.array([0.4, 0.13, 0.13]) * (0.9 + 0.1 * noise(p[roof] * [70, 6, 6], 5))[:, None]
        # Its front end closes the gaps under the root of the trunk: hide in shade.
        colour[roof] += (cheek * 0.6 - colour[roof]) * ease((p[roof][:, 0] - 1.96) / 0.06)[:, None]
        disc = kind == NOSE
        q, m = p[disc], n[disc]
        way = FACING / np.linalg.norm(FACING)
        off = q - TIP
        out = off @ way
        flat = off - out[:, None] * way
        up, side = flat @ np.cross([0, 0, 1.0], way), flat[:, 2]
        away = np.hypot((np.abs(side) - 0.054) / 0.043, up / 0.05)
        hole = np.clip((1.3 - away) / 0.75, 0, 1) * (out > 0)
        # Lit lower lip and shaded upper wall make each nostril read as deep.
        lip = np.exp(-(((away - 1.45) / 0.25) ** 2)) * np.where(up < 0, 0.16, -0.2) * (out > 0)
        rose = np.clip((out + 0.05) / 0.07, 0, 1)[:, None]
        tone = near(disc) * (1 - rose) + np.array([0.76, 0.5, 0.43]) * rose
        tone *= ((0.7 + 0.3 * hide_detail(q * 1.5, m)) * (1 + lip))[:, None]
        colour[disc] = tone * (1 - hole)[:, None] + np.array([0.13, 0.05, 0.045]) * hole[:, None]
    else:
        cloud = np.load(CLOUD)
        tree = cKDTree(np.column_stack([cloud["p"], cloud["n"] * 0.09]))
        row = tree.query(np.column_stack([p[body], n[body] * 0.09]), k=[9, 6][lod - 1] * 4)[1]
        # Flat far facets catch more light than the creased near hide.
        colour[body] = cloud["c"][row].mean(1) * (None, 0.98, 0.93)[lod]
        # The nails are only paint on these feet.
        for front in (True, False):
            for side in (-1, 1):
                foot = np.flatnonzero(body & (p[:, 1] < 0.3) & (p[:, 2] * side > 0) & ((p[:, 0] > 0) == front) & (np.abs(n[:, 1]) < 0.8))
                off, up = nail(p[foot], front, side)
                on = np.clip((1.0 - np.hypot(off, (up - 0.122) / 0.124)) / 0.3, 0, 1)[:, None]
                colour[foot] += (np.array([0.76, 0.64, 0.53]) - colour[foot]) * on
    claw = kind == NAIL
    if claw.any():
        q = p[claw]
        grain = 0.95 + 0.1 * noise(q * [60, 4, 60], 3) + 0.07 * noise(q * [150, 9, 150], 6) - 0.1 * np.clip(noise(q * [95, 5, 95], 12) - 0.35, 0, 1)
        # Darker and warmer where the horn dives into its fold of skin.
        out = np.zeros(len(q))
        for front in (True, False):
            for side in (-1, 1):
                foot = (q[:, 2] * side > 0) & ((q[:, 0] > 0) == front)
                off, up = nail(q[foot], front, side)
                out[foot] = np.hypot(off, (up - 0.122) / 0.124)
        edge = np.clip((out - 0.72) / 0.4, 0, 1)[:, None]
        colour[claw] = (np.array([0.75, 0.63, 0.52]) * (1 - edge) + np.array([0.52, 0.36, 0.28]) * edge) * (grain * (0.94 + 0.5 * q[:, 1]))[:, None]
    ivory = kind == IVORY
    q = p[ivory]
    right = q * np.where(q[:, 2:] < 0, np.array([1, 1, -1]), 1)
    off, reach = along(right, TUSKS[:, :3])
    span = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(TUSKS[:, :3], axis=0), axis=1))])
    out = right - np.stack([np.interp(reach * span[-1], span, TUSKS[:, k]) for k in range(3)], 1)
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6)
    # Growth lines run along the tusk; the root is stained by the lip.
    grain = 0.94 + 0.05 * noise(np.column_stack([reach * 9, out[:, 1:] * 9]), 21) + 0.05 * noise(np.column_stack([reach * 14, out[:, 1:] * 26]), 8) - 0.05 * np.clip(np.sin(reach * 95 + 2 * noise(q * 12, 4)) - 0.4, 0, 1)
    crack = np.clip(1 - np.abs(noise(np.column_stack([reach * 6, out[:, 1:] * 7]), 14)) / 0.05, 0, 1) * 0.12
    old = np.where(off > 0.142, 0.9, np.clip((reach - 0.12) / 0.2, 0, 1))[:, None]
    small = off > 0.142
    colour[ivory] = (np.array([0.7, 0.53, 0.4]) * (1 - old) + np.array([0.93, 0.8, 0.64]) * old) * (grain * (1 - crack))[:, None]
    if lod == 0:
        # The small horns grow out of a collar of hide.
        rooted = made.grown(right[small])
        around_it = (gum | (body & (p[:, 0] > 1.7) & (p[:, 1] > 1.9)))
        row = cKDTree(p[around_it]).query(p[ivory][small], k=120)[1]
        collar = colour[around_it][row].mean(1)
        colour[np.flatnonzero(ivory)[small]] += (collar * (0.8 + 0.2 * grain[small])[:, None] - colour[ivory][small]) * (1 - ease((rooted - 0.52) / 0.24))[:, None]

    colour = colour.clip(0, 1)
    if lod == 0:
        on = np.flatnonzero(np.isin(kind, (BODY, LID, NOSE)))
        np.savez(CLOUD, p=p[on[::3]], n=n[on[::3]], c=colour[on[::3]])
    texture = np.zeros((size, size, 3))
    texture[used] = colour
    nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
    texture = texture[tuple(nearest)]
    if (kinds == HAIR).any():
        # The blades read two swatches in the widest gaps of the map: sandy on the crown, dark on the tail.
        blades = np.flatnonzero(kinds == HAIR)
        busy = used.copy()
        for dark, (root, tip) in enumerate((((0.36, 0.25, 0.18), (0.68, 0.5, 0.37)), ((0.1, 0.06, 0.05), (0.26, 0.17, 0.13)))):
            room = distance_transform_edt(np.pad(~busy, 1))[1:-1, 1:-1]
            y, x = np.unravel_index(np.argmax(room), room.shape)
            r = min(24, int(room[y, x] * 0.7))
            assert r >= 6, "no room for the hair swatch"
            texture[y - r : y + r, x - r : x + r] = np.linspace(root, tip, 2 * r)[:, None]
            busy[y - r - 2 : y + r + 2, x - r - 2 : x + r + 2] = True
            own = tint[:, 0] == dark
            new_uv[blades[own]] = np.stack([np.full((own.sum(), 3), x / size), 1 - (y + r * (0.8 * tint[own, 1:] - 0.4) * 2) / size], -1)

    unplanted = points
    points = plant(points)
    rgb = np.zeros((len(points), 3))
    for k in range(3):
        rgb[faces[:, k]] = sample(texture, new_uv[:, k, 0] * size - 0.5, (1 - new_uv[:, k, 1]) * size - 0.5)
    (CLOUD.parent / f"amb.elephant.normals{lod or ''}.json").write_text(json.dumps(shade.round(4).tolist()))
    if lod == 0:
        solid, skin = np.isin(kinds, (BODY, JAW, NOSE)), np.isin(kinds, (BODY, NOSE))
        fan = ((np.isin(indices, [names.index("earL"), names.index("earR")]) * weights).sum(1) > 0.45)[faces].all(1)
        np.savez(NEAR, points=unplanted, faces=faces[solid], body=faces[skin], earless=faces[skin & ~fan], indices=indices, weights=weights)
    s.update(points=points, faces=faces, uv=new_uv, texture=texture, rgb=rgb, indices=indices, weights=weights)
    return s
