"""Collapse the TRELLIS high to the game budgets, bake and repaint its colours and name its pieces.

    ~/.venvs/3dpipeline/bin/python assets/skin.inf.alpha-suit/paint.py

Writes lod0..2.glb (+ pieces.npz) where tools/blender/figures/reconstruction.py looks for a matched scan.
The high is in glTF axes: x to the viewer's right, y up (-0.5 sole .. 0.5 crown), z forward.
"""

from pathlib import Path
import subprocess
import sys

import numpy as np
import trimesh
import xatlas
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).parent))
from body import clothes  # noqa: E402

ARCHIVE = Path.home() / "Workspace/trellis-highs/astra-alpha-suit"
OUT = ARCHIVE / "refined/downstream/fal-trellis-2/matched"
SIZE, BUDGET = (2048, 512, 256), (2550, 528, 200)
# Arm chain in height fractions: shoulder, elbow, wrist (y, |x|), as in build.py.
ARM = np.array([(0.128, 0.615), (0.25, 0.509), (0.326, 0.389), (0.37, 0.30)])
# Eye centres on the scan's face: half spacing and height. Set per tier before painting.
EYE, LOD = (0.049, 0.752), 0
PARTS = ("head", "neck", "hand", "sleeve", "jacket", "shirt", "tie", "trousers", "shoe")
BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
BAKE = Path.home() / "Workspace/minorincident_3dpipeline/v2/bake.py"


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def wave(p, scale, seed=0.0):
    x, y, z = (p / scale + seed).T
    return (np.sin(2.1 * x + 1.7 * np.sin(1.3 * y + z)) + np.sin(2.7 * y + 1.9 * np.sin(1.9 * z + 0.8 * x)) + np.sin(2.3 * z + 1.4 * np.sin(1.6 * x - y))) / 3


def rough(p, scale, seed=0.0):
    return wave(p, scale, seed) + 0.5 * wave(p, scale * 0.42, seed + 3) + 0.28 * wave(p, scale * 0.17, seed + 7)


def cover(colour, amount, tint):
    colour += (np.asarray(tint) - colour) * np.clip(amount, 0, 1)[:, None]


def classify(p, rgb):
    x, h, z = p[:, 0], p[:, 1] + 0.5, p[:, 2]
    r, g, b = rgb.T
    value = rgb.max(1)
    sat = (value - rgb.min(1)) / np.maximum(value, 1e-3)
    part = np.full(len(p), PARTS.index("jacket"))
    line = np.array(ARM)
    q = np.column_stack([np.abs(x), h])
    far, down = np.full(len(p), 9.0), np.zeros(len(p))
    for i in range(len(line) - 1):
        a, axis = line[i], line[i + 1] - line[i]
        t = np.clip((q - a) @ axis / (axis @ axis), 0, 1)
        d = np.linalg.norm(q - a - t[:, None] * axis, axis=1)
        down = np.where(d < far, i + t, down)
        far = np.minimum(far, d)
    put = lambda where, name: part.__setitem__(where, PARTS.index(name))
    put((far < 0.075) & (np.abs(x) > 0.14), "sleeve")
    put((h < 0.385) & (np.abs(x) < 0.27), "trousers")
    put((h < 0.085), "shoe")
    put((down > 1.92) & (np.abs(x) > 0.27) & (far < 0.13) & (h > 0.22), "hand")
    skin = (r > 0.45) & (r > g * 1.12) & (g > b * 0.8)
    front = z > 0.02
    put((np.abs(x) < 0.14) & front & (h > 0.38) & (h < 0.65) & (value > 0.42) & (sat < 0.38), "shirt")
    red = (r > g * 1.9) & (r > b * 1.7) & (r > 0.25)
    put((np.abs(x) < 0.085) & (z > 0.06) & (h > 0.34) & (h < 0.60) & red, "tie")
    # Shoulders and the back of the collar rise above the chin line but stay jacket.
    put((h > 0.7) | ((h > 0.645) & (np.abs(x) < 0.11) & (z > -0.07)) | ((h > 0.625) & (np.abs(x) < 0.09) & (z > 0.085)), "head")
    put((h > 0.6) & (h <= 0.645) & (np.abs(x) < 0.07) & (z < 0.07) & (z > -0.04), "neck")
    return part, skin


def samples():
    """Dense coloured points of the high with their normals."""
    m = trimesh.load(ARCHIVE / "fal-trellis-2.glb", force="mesh", process=False)
    texture = np.asarray(m.visual.material.baseColorTexture.convert("RGB"), np.float32) / 255
    rng = np.random.default_rng(3)
    area = m.area_faces
    face = rng.choice(len(area), 2_500_000, p=area / area.sum())
    a, b = rng.random((2, len(face)))
    flip = a + b > 1
    a[flip], b[flip] = 1 - a[flip], 1 - b[flip]
    bary = np.column_stack([1 - a - b, a, b])
    point = (m.vertices[m.faces[face]] * bary[:, :, None]).sum(1)
    uv = (m.visual.uv[m.faces[face]] * bary[:, :, None]).sum(1)
    th, tw = texture.shape[:2]
    at = [(1 - uv[:, 1]) * th - 0.5, uv[:, 0] * tw - 0.5]
    rgb = np.stack([map_coordinates(texture[:, :, i], at, order=1, mode="nearest") for i in range(3)], 1)
    return m, point.astype(np.float32), m.face_normals[face].astype(np.float32), rgb


@njit
def raster(tri, w, h):
    face, depth, bary = np.full((h, w), -1, np.int32), np.full((h, w), -1e9), np.zeros((h, w, 3))
    for i in range(len(tri)):
        a, b, c = tri[i]
        det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9:
            continue
        x0, x1 = max(0, int(min(a[0], b[0], c[0]) - 1)), min(w - 1, int(max(a[0], b[0], c[0]) + 1))
        y0, y1 = max(0, int(min(a[1], b[1], c[1]) - 1)), min(h - 1, int(max(a[1], b[1], c[1]) + 1))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = x + 0.5, y + 0.5
                s = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / det
                t = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / det
                if min(s, t, 1 - s - t) < -1e-6:
                    continue
                z = (1 - s - t) * a[2] + s * b[2] + t * c[2]
                if z > depth[y, x]:
                    depth[y, x], face[y, x] = z, i
                    bary[y, x, 0], bary[y, x, 1], bary[y, x, 2] = 1 - s - t, s, t
    return face, depth, bary


def openness(corners, where, facing, looks=40, size=420):
    """Share of the sky every point sees: folds and the undersides of locks go dark."""
    k = np.arange(looks) + 0.5
    tall, turn = 1 - 2 * k / looks, k * np.pi * (1 + 5**0.5)
    level = np.sqrt(1 - tall**2)
    seen, total = np.zeros(len(where)), np.full(len(where), 1e-6)
    for d in np.column_stack([level * np.cos(turn), tall, level * np.sin(turn)]):
        u = np.cross(d, (0.31, 0.2, 0.93))
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        frame = lambda q: np.stack([(q @ u + 0.7) / 1.4 * size, (q @ v + 0.7) / 1.4 * size, q @ d], -1)
        _, depth, _ = raster(frame(corners), size, size)
        at = frame(where)
        share = np.clip(facing @ d, 0, None)
        clear = map_coordinates(depth, [at[:, 1] - 0.5, at[:, 0] - 0.5], order=0, mode="constant", cval=-1e9) < at[:, 2] + 0.012
        seen += share * clear
        total += share
    return seen / total


def strands(where, facing, tree, lie):
    """Fine lines that follow each lock: solid noise averaged along the direction the lock runs."""
    noise = np.random.default_rng(11).standard_normal((96, 96, 96)).astype(np.float32)
    look = lambda q, scale: map_coordinates(noise, (q / scale).T % 95, order=1)
    fine, broad = np.zeros(len(where)), np.zeros(len(where))
    for way in (-1, 1):
        q, heading = where.copy(), None
        for step in range(11):
            fine += look(q, 0.003)
            broad += look(q, 0.0075)
            _, near = tree.query(np.hstack([q, facing * 0.014]))
            along = lie[near]
            heading = along if heading is None else along * np.where((along * heading).sum(1) < 0, -1, 1)[:, None]
            q = q + way * 0.0035 * heading
    unit = lambda a: a / a.std()
    return unit(fine), unit(broad)


def lay_of(point, normal, step=0.012):
    """The direction a surface bends least: along a lock, a finger, a fold."""
    pick = np.random.default_rng(2).choice(len(point), 60_000, replace=False)
    near = cKDTree(np.hstack([point[pick], normal[pick] * 0.02]))
    _, ring = near.query(np.hstack([point[pick], normal[pick] * 0.02]), k=28)
    n = normal[pick]
    bend = n[ring] - n[ring].mean(1, keepdims=True)
    spread = np.einsum("nki,nkj->nij", bend, bend) + 3.0 * np.einsum("ni,nj->nij", n, n)
    least = np.linalg.eigh(spread)[1][:, :, 0]
    # Neighbouring lines agree.
    for _ in range(3):
        tensor = np.einsum("nki,nkj->nij", least[ring], least[ring]).copy()
        tensor -= 3.0 * 28 * np.einsum("ni,nj->nij", n, n)
        least = np.linalg.eigh(tensor)[1][:, :, 2]
    _, own = near.query(np.hstack([point, normal * 0.02]))
    return least[own].astype(np.float32)


def suit(p, light, grain):
    """Worn charcoal wool with green mould and dried blood. Lighter in front, where the figure stands in his own shade."""
    x, h, z = p[:, 0], p[:, 1] + 0.5, p[:, 2]
    ahead = smooth(-0.06, 0.05, z)[:, None]
    base = np.array((0.125, 0.112, 0.128)) * (1 - ahead) + np.array((0.33, 0.265, 0.265)) * ahead
    weave = np.sin(900 * x + 3 * wave(p, 0.02, 1)) * np.sin(900 * h + 900 * z)
    knit = np.sin(420 * (x + z) + 2 * wave(p, 0.015, 4)) * np.sin(420 * h)
    # Broad soft folds pulled across the body, sharp on the lit side.
    fold = np.sin(62 * h + 34 * x + 3.2 * wave(p, 0.09, 13))
    fold = 0.75 * fold + 0.25 * np.sin(140 * h - 70 * x + 4 * wave(p, 0.06, 5))
    tone = base * np.clip(light / 0.30, 0.5, 1.9)[:, None] ** 0.9
    mould, blood = rough(p, 0.075, 31) + 0.16 * wave(p, 0.006, 3), rough(p, 0.085, 9) + 0.14 * wave(p, 0.007, 8)
    speck = wave(p, 0.011, 21)
    green = np.array((0.37, 0.41, 0.265)) * (1 + 0.28 * speck)[:, None] * (0.6 + 0.55 * ahead)
    dried = np.array((0.42, 0.062, 0.055)) * (1 + 0.32 * wave(p, 0.013, 6))[:, None] * (0.6 + 0.5 * ahead)
    tone += (green - tone) * (0.78 * smooth(0.45, 0.66, mould))[:, None]
    tone += (dried - tone) * (0.85 * smooth(0.62, 0.86, blood))[:, None]
    # Frayed threads around every patch.
    fray = (np.abs(mould - 0.55) < 0.05) & (np.sin(700 * h + 500 * x + 900 * z) > 0.2)
    cover(tone, 0.32 * fray, (0.42, 0.37, 0.30))
    return tone * (1 + 0.24 * fold + 0.1 * weave + 0.12 * knit + 0.08 * grain)[:, None]


def skin_tone(p, light, grain):
    """Sick green skin: mottled, veined, with open pores."""
    x, h, z = p[:, 0], p[:, 1] + 0.5, p[:, 2]
    tone = np.array((0.565, 0.585, 0.445)) * np.clip(light / 0.62, 0.55, 1.2)[:, None]
    cover(tone, 0.5 * smooth(-0.3, 1.1, rough(p, 0.034, 19)), (0.42, 0.475, 0.33))
    cover(tone, 0.35 * smooth(0.3, 0.8, rough(p, 0.022, 55)), (0.60, 0.60, 0.44))
    cover(tone, 0.5 * smooth(0.72, 0.9, rough(p, 0.011, 3)), (0.33, 0.21, 0.15))
    return tone * (1 + 0.07 * wave(p, 0.0045, 2) + 0.05 * grain)[:, None]


def paint(p, n, part, colour, lines):
    """Turn the flat turnaround colours into the target picture's darker, richer materials."""
    x, h, z = p[:, 0], p[:, 1] + 0.5, p[:, 2]
    r, g, b = colour.T
    value = colour.max(1)
    light = colour @ (0.3, 0.6, 0.1)
    red = (r > g * 1.9) & (r > b * 1.7)
    skin = (r > 0.45) & (r > g * 1.1) & (g > b * 0.82) & ~red
    out = colour.copy()
    grain = np.random.default_rng(5).standard_normal(len(p))
    name = lambda *k: np.isin(part, [PARTS.index(i) for i in k])
    up = n[:, 1]

    hair = name("head") & ((~skin & (value < 0.6) & ((h > 0.8) | (z < 0.1))) | (h > 0.85) | ((z < -0.03) & (h > 0.72)) | ((h > 0.79) & (np.abs(x) > 0.08)))
    # The scan's hair colour runs down over the collar.
    spill = hair & (h < 0.697) & (z > -0.06)
    hair &= ~spill
    fine, broad = np.zeros((2, len(p)))
    fine[hair], broad[hair] = lines(hair)
    tone = np.clip(light / 0.27, 0.5, 1.6)[:, None] * np.array((0.150, 0.106, 0.092))
    tone += (smooth(0.1, 0.9, up) * smooth(0.16, 0.34, light))[:, None] * np.array((0.115, 0.075, 0.052))
    tone *= np.clip(1 + 0.3 * fine + 0.36 * broad, 0.25, 2.2)[:, None]
    cover(tone, 0.8 * smooth(0.62, 0.8, rough(p, 0.035, 41) + 0.12 * broad) * (z > 0.05), (0.40, 0.04, 0.035))
    out[hair] = tone[hair]

    face = name("head", "neck") & ~hair
    # Everything bare is the same sick green; what the scan holds lighter or darker stays as shading.
    pink = face & (r > g * 1.32) & (h > 0.69) & (z > 0.03) & (np.abs(x) > 0.03)
    bare = face & ~spill & (value > 0.2) & ~((np.abs(x) < 0.05) & (h < 0.712) & (z > 0.05) & ~skin)
    tone = skin_tone(p, light, grain)
    cover(tone, 0.8 * pink * smooth(0.35, 0.6, rough(p, 0.02, 71)), (0.47, 0.055, 0.05))
    out[bare] = tone[bare]

    back = name("jacket", "sleeve", "trousers") & (z < 0.0) & (h < 0.66)
    # Cream scraps of the scan's lining at the waist and hems are cloth too.
    scrap = name("jacket", "sleeve", "trousers") & (value > 0.42) & (np.abs(x) > 0.095) & (h < 0.5)
    cloth = (name("jacket", "sleeve", "trousers") & ~(skin & (value > 0.6)) & ~red & (value < 0.6)) | back | scrap
    cloth |= name("trousers", "shoe") & (h > 0.082) & (h < 0.14)
    cloth |= spill
    tone = suit(p, np.where(name("sleeve") & (h < 0.45), np.minimum(light, 0.34), light), grain)
    # Creases stacked over the boots and at the knees.
    folds = np.sin(210 * h + 5 * wave(p, 0.03, 13))
    bunch = smooth(0.2, 0.14, h) + 0.6 * smooth(0.04, 0.0, np.abs(h - 0.24)) * name("trousers")
    tone *= (1 + 0.36 * folds * bunch)[:, None]
    # The sewn lines of a suit: centre back, trouser fronts and outer legs.
    seam = (np.abs(x) < 0.0035) & (z < -0.03) & (h > 0.42) & (h < 0.63)
    seam |= name("trousers") & (z > 0.02) & (np.abs(np.abs(x) - 0.105 - 0.25 * (0.38 - h)) < 0.0022) & (h < 0.37)
    tone[seam] *= 0.5
    # Frayed cuffs.
    cover(tone, 0.45 * (name("sleeve") & (h < 0.418) & (np.sin(600 * x + 900 * z) > 0)), (0.42, 0.33, 0.24))
    out[cloth] = tone[cloth]
    if not LOD:
        # Behind each hem: raw flesh. Behind each cuff: shadow, as the wrist shows a gap; a lost hand has a raw end of its own.
        away = 0.535 * n[:, 0] * np.sign(x) - 0.845 * n[:, 1]
        out[name("sleeve") & (away > 0.85) & (h < 0.42)] = (0.055, 0.04, 0.042)
        stump = name("trousers") & (up < -0.85) & (h > 0.105) & (h < 0.125)
        out[stump] = (np.array((0.44, 0.03, 0.035)) * (1 + 0.35 * wave(p, 0.007, 4))[:, None])[stump]
    # Where the cloth has torn open, wet flesh.
    torn = name("jacket", "sleeve", "trousers") & skin & ~cloth
    out[torn] = out[torn] * 0.3 + np.array((0.27, 0.045, 0.045)) * 0.7

    front = (z > 0.045) & name("shirt", "tie", "jacket", "neck") & (np.abs(x) < 0.12)
    shirt = (name("shirt") & ~red) | (front & red & (np.abs(x) < 0.09) & (h > 0.37) & (h < 0.625))
    pull = np.sin(95 * h + 60 * np.abs(x) + 3 * wave(p, 0.05, 2))
    tone = np.where(red, 0.95, np.clip(light / 0.62, 0.6, 1.2))[:, None] * np.array((0.66, 0.60, 0.585)) * (1 + 0.1 * pull + 0.05 * grain)[:, None]
    cover(tone, 0.5 * smooth(0.2, 0.7, rough(p, 0.05, 63)), (0.45, 0.43, 0.42))
    cover(tone, 0.85 * smooth(0.55, 0.8, rough(p, 0.045, 3)), (0.42, 0.05, 0.05))
    tone[(np.abs(x + 0.004) < 0.003)] *= 0.55
    out[shirt] = tone[shirt]
    if LOD:
        # Far tiers carry the tie in paint alone.
        knot = front & (h > 0.568) & (h <= 0.605) & (np.abs(x) < 0.024 + 0.35 * (h - 0.568))
        edge = 0.024 + 0.018 * smooth(0.568, 0.40, h)
        blade = front & (h <= 0.568) & (h > 0.372) & (np.abs(x) < edge)
        out[knot | blade] = (0.62, 0.035, 0.045)

    # The scan's old tie point juts out below the belt: trousers colour.
    crotch = (h > 0.24) & (h < 0.385) & (np.abs(x) < 0.10) & (z > 0.02) & name("shirt", "tie", "jacket", "trousers")
    tone = suit(p, np.full(len(p), 0.26), grain)
    out[crotch] = tone[crotch]

    shoe = name("shoe") & ~cloth
    tone = np.clip(light / 0.18, 0.45, 2.0)[:, None] ** 0.8 * np.array((0.225, 0.125, 0.112))
    tone *= (1 + 0.22 * wave(p, 0.03, 6) + 0.12 * wave(p, 0.008, 2) + 0.08 * grain)[:, None]
    toe = smooth(0.2, 0.9, up) * smooth(0.03, 0.1, z)
    cover(tone, 0.45 * toe * smooth(0.0, 0.5, wave(p, 0.05, 1) + 0.6), (0.44, 0.25, 0.2))
    cover(tone, 0.6 * smooth(0.5, 0.8, rough(p, 0.03, 77)), (0.30, 0.03, 0.035))
    # Laces cross the instep, on top of the boot.
    middle = np.abs(np.abs(x) - 0.196 - 0.13 * z)
    lace = (middle < 0.034) & (z > -0.005) & (z < 0.072) & (h > 0.06) & (up > 0.05)
    tone[lace] *= 0.5
    cross = np.abs(np.sin(np.pi * (z + 0.35 * middle) / 0.017)) < 0.42
    cover(tone, 1.0 * (lace & cross & (middle < 0.03)), (0.42, 0.30, 0.23))
    # Seam of the toe cap.
    cap = np.abs(z - 0.074 + 6 * middle**2) < 0.0022
    tone[cap & (h > 0.034)] *= 0.45
    # Worn, scuffed leather.
    cover(tone, 0.5 * smooth(0.45, 0.8, rough(p, 0.018, 91)), (0.36, 0.21, 0.17))
    cover(tone, 1.0 * (h < 0.022), (0.17, 0.085, 0.072))
    cover(tone, 1.0 * ((h > 0.0205) & (h < 0.0245)), (0.05, 0.03, 0.028))
    cover(tone, 0.7 * ((h > 0.0245) & (h < 0.031)), (0.36, 0.2, 0.15))
    out[shoe] = tone[shoe]

    hand = name("hand")
    tone = skin_tone(p, np.clip(light, 0.42, 0.75), grain)
    cover(tone, 0.7 * smooth(0.62, 0.85, rough(p, 0.04, 17)), (0.52, 0.06, 0.05))
    bone = np.abs(np.sin(np.pi * (h - 0.004) / 0.021))
    cover(tone, 0.4 * (bone < 0.22) * (h < 0.365), (0.30, 0.20, 0.13))
    tips = 0.316 + 0.006 * wave(p, 0.02, 9)
    cover(tone, 0.92 * smooth(tips + 0.006, tips - 0.004, h), (0.55, 0.06, 0.055))
    outer = n[:, 0] * np.sign(x) > 0.55
    cover(tone, 0.85 * (outer & (h < 0.312) & (h > 0.298)), (0.26, 0.03, 0.035))
    out[hand] = tone[hand]
    wrist = hand & (np.abs(h - 0.395) < 0.03) & (rough(p, 0.03, 5) > 0.2)
    cover(out, 0.6 * wrist, (0.45, 0.05, 0.045))
    # Blood spattered over cheeks and round the eyes.
    cover(out, 0.75 * smooth(1.0, 1.15, rough(p, 0.05, 23)) * bare, (0.50, 0.045, 0.045))

    # The fringe hangs over the brow in the scan. Its locks become a bare, bloodied forehead.
    brow = name("head") & (z > 0.05) & (h > 0.765) & (h < 0.838 - 1.6 * x * x + 0.016 * wave(p * [1, 0.2, 1], 0.012, 8)) & (np.abs(x) < 0.082)
    tone = skin_tone(p, np.full(len(p), 0.62), grain)
    splash = rough(p, 0.02, 29) - 0.35 + 1.5 * smooth(0.05, 0.005, np.hypot(x + 0.006, (h - 0.803) * 1.2))
    cover(tone, smooth(0.3, 0.5, splash), np.array((0.52, 0.04, 0.042)) * 1.0)
    out[brow] = tone[brow]
    front = name("head") & (z > 0.07)
    for side in (-1, 1):
        u, v = x - side * EYE[0], h - EYE[1]
        slant = v - 0.34 * side * u
        # Bruised hollow, deepest right around the eye, under a brow that drops towards the nose.
        hollow = smooth(1.0, 0.25, np.hypot(u / 0.044, (slant + 0.001) / 0.029)) * front
        cover(out, 0.75 * hollow, (0.30, 0.055, 0.05))
        cover(out, 0.9 * smooth(1.0, 0.75, np.hypot(u / 0.028, slant / 0.0145)) * front, (0.20, 0.016, 0.016))
        ridge = front & (np.abs(u + side * 0.002) < 0.042)
        hairs = 0.0075 * smooth(0.044, 0.02, np.abs(u)) * (1 + 0.14 * np.sin(900 * u + 500 * v))
        cover(out, 0.85 * (ridge & (np.abs(slant - 0.0255 + 3.0 * u * u) < hairs)), (0.13, 0.065, 0.05))
        # Skin catches light on top of the brow.
        cover(out, 0.4 * smooth(0.006, 0.0, np.abs(slant - 0.036 + 3 * u * u)) * ridge, (0.62, 0.66, 0.47))
        # Two furrows between the brows.
        cover(out, 0.6 * (front & (np.abs(x - side * (0.009 + 0.2 * np.abs(h - 0.768))) < 0.0022) & (np.abs(h - 0.772) < 0.014)), (0.2, 0.12, 0.09))
        ball = np.hypot(u / 0.0235, slant / 0.011)
        hot = smooth(0.9, 0.1, ball)
        # Near by a modelled ball glows in the socket, and goes out with him.
        out[front & (ball < 1)] = (np.array((0.9, 0.04, 0.03)) + hot[:, None] * np.array((0.1, 0.4, 0.14)))[front & (ball < 1)] if LOD else (0.10, 0.02, 0.018)
    # Mouth: separate teeth over a black throat.
    mouth = front & (np.abs(x) < 0.048) & (h > 0.645) & (h < 0.712)
    tooth = mouth & (value > 0.55) & (colour[:, 1] > colour[:, 0] * 0.68)
    out[tooth] = np.array((0.86, 0.79, 0.60)) * (1 + 0.1 * wave(p, 0.008, 3)[tooth])[:, None]
    out[tooth & (np.abs(np.sin(np.pi * x / 0.0125)) < 0.28)] = (0.24, 0.05, 0.04)
    out[mouth & (value < 0.4)] = (0.07, 0.006, 0.012)
    if not LOD:
        # Lips, teeth and throat are modelled (refine.py): the scan's painted ones turn back into skin.
        tone = skin_tone(p, np.full(len(p), 0.58), grain)
        around = front & (np.abs(x) < 0.056) & (h > 0.64) & (h < 0.722)
        out[around] = tone[around]
        tooth &= False
    # Thick wet blood over the lower lip and chin, running down the sides of the mouth.
    run = 0.022 * rough(p * [1, 0.45, 1], 0.02, 4)
    wet = name("head") & (z > 0.04) & ~tooth & (h < 0.668 + 0.4 * run) & (np.abs(x) < 0.052 + 0.5 * run)
    wet |= front & ~tooth & (np.abs(np.abs(x) - 0.052 - 0.2 * run) < 0.006) & (h > 0.62) & (h < 0.70)
    gloss = 0.7 * smooth(0.45, 1.1, rough(p, 0.010, 14))
    tone = np.array((0.44, 0.012, 0.02)) * (1 + 0.3 * wave(p, 0.012, 5))[:, None] + gloss[:, None] * np.array((0.34, 0.08, 0.075))
    out[wet] = tone[wet]
    return np.clip(out, 0, 1)


def blender(script, *args):
    subprocess.run([BLENDER, "-b", "-t", "4", "--python-exit-code", "1", "-P", script, "--", *map(str, args)], check=True, stdout=subprocess.DEVNULL)


def head_and_hands(source, target, tree, part):
    """Cut the solidified scan above the collar and at the wrists."""
    m = trimesh.load(source, process=False)
    x, y, z = m.vertices.T
    h = y + 0.5
    _, near = tree.query(np.hstack([m.vertices, m.vertex_normals * 0.014]))
    skull = (part[near] == PARTS.index("head")) & (h > 0.622)
    hands = (np.abs(x) > 0.25) & (h < 0.5) & (h > 0.22) & (0.535 * (np.abs(x) - 0.326) - 0.845 * (h - 0.389) > -0.05)
    m.update_faces((skull | hands)[m.faces].all(1))
    m.update_faces(large_pieces(m))
    m.remove_unreferenced_vertices()
    m.export(target)


def large_pieces(m):
    label = trimesh.graph.connected_component_labels(m.face_adjacency, len(m.faces))
    return np.bincount(label)[label] > 800


def unwrap(v, faces, part, size):
    """Charts for the near body. The face is seen from closest by, the hands next."""
    gain = np.select([part == PARTS.index("head"), part == PARTS.index("hand")], [1.7, 1.45], 1.0)
    charts, pack = xatlas.ChartOptions(), xatlas.PackOptions()
    charts.max_iterations, charts.max_cost = 3, 7
    pack.resolution, pack.padding, pack.bruteForce = size, 5, True
    atlas = xatlas.Atlas()
    owner = []
    for k in np.unique(part):
        rows = part == k
        used, small = np.unique(faces[rows], return_inverse=True)
        atlas.add_mesh((v[used] * gain[rows][0]).astype(np.float32), small.reshape(-1, 3).astype(np.uint32))
        owner.append(used)
    atlas.generate(charts, pack)
    out = [atlas[i] for i in range(len(owner))]
    first = np.cumsum([0] + [len(m) for m, _, _ in out])
    vertex = np.concatenate([used[m] for used, (m, _, _) in zip(owner, out)])
    uv = np.concatenate([u for _, _, u in out])
    return v[vertex], np.concatenate([f + a for (_, f, _), a in zip(out, first)]), uv * [1, -1] + [0, 1]


def bake():
    global LOD
    _, point, normal, rgb = samples()
    lie = lay_of(point, normal)
    part, _ = classify(point, rgb)
    tree = cKDTree(np.hstack([point, normal * 0.014]), balanced_tree=False)
    OUT.mkdir(parents=True, exist_ok=True)
    work = ARCHIVE / "refined"
    solid = ARCHIVE / "downstream/fal-trellis-2/solid-volume.ply"
    cloth_v, cloth_f, cloth_part = clothes(point.astype(float), normal, part, PARTS, ARM)
    fresh = "--repaint" not in sys.argv
    if fresh:
        head_and_hands(solid, work / "bare.ply", tree, part)
        blender(Path(__file__).with_name("reduce.py"), solid, work / "bare.ply", work, *BUDGET)
        bare = trimesh.load(work / "low0.ply", process=False)
        print("head and hands", len(bare.faces), "clothes", len(cloth_f))
        trimesh.Trimesh(np.vstack([bare.vertices, cloth_v]), np.vstack([bare.faces, cloth_f + len(bare.vertices)]), process=False).export(work / "low0.ply")
    for lod, size in enumerate(SIZE):
        if lod:
            baked = work / f"baked{lod}.glb"
            if fresh and not (baked.exists() and "--near" in sys.argv):
                blender(BAKE, ARCHIVE / "fal-trellis-2.glb", work / f"low{lod}.ply", baked, size)
            m = trimesh.load(baked, force="mesh", process=False)
            v, faces, uv = np.array(m.vertices), np.array(m.faces), np.array(m.visual.uv)
            base = np.asarray(m.visual.material.baseColorTexture.convert("RGB").resize((size, size)), float) / 255
        else:
            m = trimesh.load(work / "low0.ply", process=False)
            bare = len(m.faces) - len(cloth_f)
            low = np.where(m.triangles_center[:bare, 1] > 0.08, PARTS.index("head"), PARTS.index("hand"))
            v, faces, uv = unwrap(np.array(m.vertices), np.array(m.faces), np.concatenate([low, cloth_part]), size)
        welded, same = np.unique(v.round(5), axis=0, return_inverse=True)
        same = same.ravel()
        solid = trimesh.Trimesh(welded, same[faces], process=False)
        vn = np.array(solid.vertex_normals)[same]
        _, near = tree.query(np.hstack([welded, solid.vertex_normals * 0.014]))
        vpart = part[near]
        screen = np.column_stack([uv[:, 0] * size, (1 - uv[:, 1]) * size, np.zeros(len(uv))])
        face, _, bary = raster(screen[faces], size, size)
        used = face >= 0
        corner, w = faces[face[used]], bary[used][:, :, None]
        where = (v[corner] * w).sum(1)
        facing = (vn[corner] * w).sum(1)
        facing /= np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)
        _, near = tree.query(np.hstack([where, facing * 0.014]))
        owner = part[near]
        colour = base[used] if lod else rgb[near].astype(float)
        # The bake's rays miss inside folds: take those texels from the nearest point of the scan.
        hole = colour.max(1) < 0.02
        colour[hole] = rgb[near][hole]
        if not lod:
            # The authored garments know what they are. Their cloth keeps the scan's shading, not its colours.
            apart, close = cKDTree(cloth_v[cloth_f].mean(1)).query(v[faces].mean(1))
            named = np.where(apart < 1e-4, cloth_part[close], -1)[face[used]]
            dressed = named >= 0
            owner = np.where(dressed, named, owner)
            shade = colour @ (0.3, 0.6, 0.1)
            cloth = dressed & (named != PARTS.index("shoe"))
            colour[cloth] = np.clip(0.55 * shade[cloth] + 0.17, 0.24, 0.40)[:, None]
            colour[named == PARTS.index("shoe")] = np.clip(shade[named == PARTS.index("shoe")], 0.13, 0.23)[:, None]
            named = np.where(apart < 1e-4, cloth_part[close], -1)
            for name_ in np.unique(cloth_part):
                vpart[np.unique(same[faces[named == name_]])] = name_
        LOD = lod
        colour = paint(where, facing, owner, colour, lambda rows: strands(where[rows], facing[rows], tree, lie))
        # Baked occlusion, softer on the face.
        sky = openness(v[faces], v, vn)
        sky = (sky[corner] * w[:, :, 0]).sum(1)
        depth = np.where(np.isin(owner, [0, 2]), 0.25, 0.34)
        colour *= (1 - depth * (1 - smooth(0.12, 0.72, sky)))[:, None]
        # Soft light from above, like the target's key light.
        colour *= (0.93 + 0.13 * np.clip(facing[:, 1], -1, 1))[:, None]
        texture = np.zeros((size, size, 3))
        texture[used] = colour.clip(0, 1)
        nearest = distance_transform_edt(~used, return_distances=False, return_indices=True)
        texture = Image.fromarray(np.rint(texture[tuple(nearest)] * 255).astype(np.uint8))
        material = trimesh.visual.material.PBRMaterial(baseColorTexture=texture, metallicFactor=0)
        out = trimesh.Trimesh(v, faces, process=False, visual=trimesh.visual.TextureVisuals(uv=uv, material=material))
        out.export(OUT / f"lod{lod}.glb")
        # Same axes and unit height as surface_transfer.paint.
        scan = welded[:, [2, 1, 0]] * [1, 1, -1]
        scan[:, 1] -= scan[:, 1].min()
        np.savez(OUT / f"lod{lod}.pieces.npz", points=scan / scan[:, 1].max(), part=np.array(PARTS)[vpart])
        print(lod, len(faces), "triangles", {k: int((vpart == i).sum()) for i, k in enumerate(PARTS)})


if __name__ == "__main__":
    bake()
