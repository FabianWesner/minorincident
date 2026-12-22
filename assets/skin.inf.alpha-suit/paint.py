"""Collapse the TRELLIS high to the game budgets, bake and repaint its colours and name its pieces.

    ~/.venvs/3dpipeline/bin/python assets/skin.inf.alpha-suit/paint.py

Writes lod0..2.glb (+ pieces.npz) where tools/blender/figures/reconstruction.py looks for a matched scan.
The high is in glTF axes: x to the viewer's right, y up (-0.5 sole .. 0.5 crown), z forward.
"""

from pathlib import Path
import subprocess

import numpy as np
import trimesh
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree

ARCHIVE = Path.home() / "Workspace/trellis-highs/astra-alpha-suit"
OUT = ARCHIVE / "refined/downstream/fal-trellis-2/matched"
SIZE, BUDGET = (2048, 512, 256), (7400, 620, 204)
# Arm chain in height fractions: shoulder, elbow, wrist (y, |x|), as in build.py.
ARM = np.array([(0.128, 0.615), (0.25, 0.509), (0.326, 0.389), (0.37, 0.30)])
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


def paint(p, n, part, colour):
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

    hair = name("head") & ((~skin & (value < 0.6) & ((h > 0.8) | (z < 0.1))) | (h > 0.85) | ((z < -0.03) & (h > 0.72)))
    strand = np.sin(230 * x + 60 * h + 4 * wave(p, 0.05, 2)) * np.sin(170 * z - 40 * h)
    tone = np.clip(light / 0.27, 0.45, 1.6)[:, None] * np.array((0.12, 0.07, 0.062))
    tone += (smooth(0.1, 0.9, up) * smooth(0.16, 0.34, light + 0.04 * strand))[:, None] * np.array((0.2, 0.11, 0.06))
    fine = np.sin(610 * x + 420 * z + 6 * wave(p, 0.035, 8))
    tone *= (1 + 0.3 * strand + 0.3 * fine)[:, None]
    cover(tone, 0.8 * smooth(0.55, 0.8, rough(p, 0.035, 41)) * (z > 0.05), (0.42, 0.04, 0.035))
    out[hair] = tone[hair]

    face = name("head", "neck") & ~hair
    bright = skin & name("head", "neck", "hand")
    out[bright] = np.clip((out[bright] - 0.5) * 1.12 + 0.48, 0, 1)

    back = name("jacket", "sleeve", "trousers") & (z < 0.0) & (h < 0.66)
    cloth = (name("jacket", "sleeve", "trousers") & ~(skin & (value > 0.6)) & ~red & (value < 0.6)) | back | (name("trousers", "shoe") & (h > 0.082) & (h < 0.14))
    weave = np.sin(900 * x + 3 * wave(p, 0.02, 1)) * np.sin(900 * h + 900 * z)
    base = np.where(name("trousers", "shoe")[:, None], (0.225, 0.175, 0.19), (0.215, 0.17, 0.17))
    tone = base * np.clip(light / 0.30, 0.45, 2.0)[:, None] ** 0.9 * (1 + 0.07 * weave + 0.05 * grain + 0.12 * wave(p, 0.06, 4))[:, None]
    stain = smooth(0.55, 0.95, rough(p, 0.085, 9))
    cover(tone, 0.75 * smooth(0.42, 0.62, rough(p, 0.075, 31)), (0.34, 0.41, 0.25))
    cover(tone, 0.85 * stain, (0.36, 0.055, 0.045))
    # Creases stacked over the boots and at the knees and elbows, and the sewn lines of a suit.
    folds = np.sin(330 * h + 5 * wave(p, 0.03, 13))
    bunch = smooth(0.2, 0.14, h) + 0.6 * smooth(0.04, 0.0, np.abs(h - 0.24)) * name("trousers")
    tone *= (1 + 0.34 * folds * bunch)[:, None]
    # A coarse weave, and pale frayed threads around every patch.
    knit = np.sin(420 * (x + z) + 2 * wave(p, 0.015, 4)) * np.sin(420 * h)
    tone *= (1 + 0.08 * knit + 0.05 * grain)[:, None]
    fray = (np.abs(rough(p, 0.075, 31) - 0.52) < 0.035) & (np.sin(700 * h + 500 * x + 900 * z) > 0.2)
    cover(tone, 0.3 * fray, (0.5, 0.42, 0.34))
    seam = ((np.abs(x) < 0.0035) & (z < -0.03) & (h > 0.42) & (h < 0.63)) | ((np.abs(h - 0.405) < 0.003) & name("jacket"))
    seam |= (np.abs(h - 0.622) < 0.004) & (z < -0.02) & (np.abs(x) < 0.13)
    tone[seam] *= 0.45
    cover(tone, 0.8 * ((h > 0.626) & (h < 0.634) & (z < -0.02) & (np.abs(x) < 0.13)), (0.27, 0.205, 0.19))
    out[cloth] = tone[cloth]
    # Frayed pale edges where the cloth has torn open.
    torn = name("jacket", "sleeve", "trousers") & skin
    out[torn] = out[torn] * 0.45 + np.array((0.26, 0.05, 0.05)) * 0.55

    front = (z > 0.045) & name("shirt", "tie", "jacket", "neck") & (np.abs(x) < 0.12)
    shirt = (name("shirt") & ~red) | (front & red & (np.abs(x) < 0.09) & (h > 0.37) & (h < 0.625))
    tone = np.where(red[:, None], 0.95, np.clip(light / 0.62, 0.55, 1.2)[:, None]) * np.array((0.74, 0.67, 0.64))
    cover(tone, 0.8 * smooth(0.7, 0.95, rough(p, 0.05, 3)), (0.45, 0.08, 0.07))
    tone[(np.abs(x + 0.004) < 0.003)] *= 0.55
    for button in (0.415, 0.46, 0.505, 0.55):
        tone[np.hypot(x - 0.008, h - button) < 0.0055] = (0.2, 0.15, 0.14)
    out[shirt] = tone[shirt]
    # One knot and one hanging blade with a torn point.
    knot = front & (h > 0.568) & (h <= 0.605) & (np.abs(x) < 0.024 + 0.35 * (h - 0.568))
    edge = 0.024 + 0.018 * smooth(0.568, 0.40, h)
    tip = 0.372 + 0.022 * np.abs(np.sin(150 * x)) + 0.6 * np.abs(x)
    blade = front & (h <= 0.568) & (h > tip) & (np.abs(x) < edge)
    tie = knot | blade
    tone = np.tile((0.66, 0.035, 0.045), (len(p), 1)) * (1 + 0.1 * np.sin(900 * (x + h)) + 0.12 * wave(p, 0.03, 4))[:, None]
    cover(tone, 0.8 * smooth(0.55, 0.85, rough(p, 0.028, 12)), (0.24, 0.01, 0.03))
    tone[(np.abs(x) > edge - 0.004) | (np.abs(h - 0.568) < 0.0035)] *= 0.55
    out[tie] = tone[tie]

    # The scan's old tie point juts out below the belt: trousers colour.
    crotch = (h > 0.26) & (h < 0.378) & (np.abs(x) < 0.08) & (z > 0.02) & name("shirt", "tie", "jacket", "trousers")
    out[crotch] = (0.17, 0.125, 0.135)

    shoe = name("shoe") & ~cloth
    tone = np.clip(light / 0.18, 0.45, 2.0)[:, None] ** 0.8 * np.array((0.195, 0.095, 0.078))
    tone *= (1 + 0.22 * wave(p, 0.03, 6) + 0.08 * grain)[:, None]
    toe = smooth(0.2, 0.9, up) * smooth(0.03, 0.1, z)
    cover(tone, 0.4 * toe * smooth(0.0, 0.5, wave(p, 0.05, 1) + 0.6), (0.44, 0.24, 0.18))
    lace = (np.abs(np.abs(x) - 0.165) < 0.032) & (z > 0.02) & (h > 0.045) & (h < 0.088)
    cross = np.abs(np.sin(np.pi * (h + 0.45 * np.abs(np.abs(x) - 0.165)) / 0.014)) < 0.45
    tone[lace] *= 0.55
    cover(tone, 1.0 * (lace & cross), (0.40, 0.27, 0.2))
    cover(tone, 1.0 * (h < 0.02), (0.11, 0.065, 0.058))
    cover(tone, 0.8 * ((h > 0.021) & (h < 0.027)), (0.42, 0.28, 0.2))
    out[shoe] = tone[shoe]

    hand = name("hand")
    tone = np.clip(light / 0.5, 0.55, 1.35)[:, None] * np.array((0.36, 0.43, 0.27)) * (1 + 0.1 * wave(p, 0.014, 2) + 0.05 * grain)[:, None]
    cover(tone, 0.85 * smooth(0.5, 0.75, rough(p, 0.04, 17)), (0.56, 0.06, 0.05))
    cover(tone, 1.0 * smooth(0.338, 0.322, h), (0.50, 0.07, 0.07))
    out[hand] = tone[hand]
    cover(out, 0.6 * smooth(0.75, 1.05, rough(p, 0.05, 23)) * (face & skin & ~hair), (0.55, 0.05, 0.05))

    # The fringe hangs over the brow in the scan. Its locks become a bare, bloodied forehead.
    brow = name("head") & (z > 0.05) & (h > 0.772) & (h < 0.832 - 1.2 * x * x) & (np.abs(x) < 0.082)
    tone = np.tile((0.55, 0.60, 0.43), (len(p), 1)) * (1 + 0.1 * wave(p, 0.02, 3) + 0.04 * grain)[:, None]
    cover(tone, smooth(0.25, 0.55, rough(p, 0.03, 29) + smooth(0.05, 0.0, np.hypot(x - 0.018, h - 0.808))), (0.55, 0.045, 0.045))
    out[brow] = tone[brow]
    front = name("head") & (z > 0.07)
    for side in (-1, 1):
        u, v = x - side * 0.049, h - 0.754
        slant = v - 0.3 * side * u
        # Heavy brow dropping towards the nose.
        ridge = front & (np.abs(u) < 0.042) & (np.abs(slant - 0.022 + 2.5 * u * u) < 0.0075)
        out[ridge] = (0.11, 0.045, 0.04)
        socket = front & (np.hypot(u / 0.036, slant / 0.021) < 1)
        out[socket] = (0.2, 0.035, 0.04)
        ball = front & (np.hypot(u / 0.029, slant / 0.0135) < 1)
        hot = smooth(1.0, 0.1, np.hypot(u / 0.02, slant / 0.011))
        out[ball] = (np.array((0.95, 0.05, 0.03)) + hot[:, None] * np.array((0.05, 0.42, 0.14)))[ball]
    # Mouth: separate teeth over a black throat, then thick blood over the chin.
    mouth = front & (np.abs(x) < 0.048) & (h > 0.645) & (h < 0.712)
    tooth = mouth & (value > 0.55) & (colour[:, 1] > colour[:, 0] * 0.68)
    out[tooth] = (0.93, 0.86, 0.68)
    out[tooth & (np.abs(np.sin(np.pi * x / 0.0125)) < 0.28)] = (0.24, 0.05, 0.04)
    out[mouth & (value < 0.4)] = (0.09, 0.008, 0.015)
    drip = (z > 0.05) & (h > 0.565) & (h < 0.652) & (np.abs(x - 0.006 * np.sin(180 * h)) < 0.012 + 0.012 * smooth(0.60, 0.65, h))
    out[drip] = ((0.5, 0.012, 0.02) * (1 + 0.25 * wave(p, 0.012, 5))[:, None])[drip]
    return np.clip(out, 0, 1)


def blender(script, *args):
    subprocess.run([BLENDER, "-b", "-t", "4", "--python-exit-code", "1", "-P", script, "--", *map(str, args)], check=True, stdout=subprocess.DEVNULL)


def bake():
    _, point, normal, rgb = samples()
    part, _ = classify(point, rgb)
    tree = cKDTree(np.hstack([point, normal * 0.014]), balanced_tree=False)
    OUT.mkdir(parents=True, exist_ok=True)
    work = ARCHIVE / "refined"
    blender(Path(__file__).with_name("reduce.py"), ARCHIVE / "downstream/fal-trellis-2/solid-volume.ply", work, *BUDGET)
    for lod, size in enumerate(SIZE):
        baked = work / f"baked{lod}.glb"
        blender(BAKE, ARCHIVE / "fal-trellis-2.glb", work / f"low{lod}.ply", baked, size)
        m = trimesh.load(baked, force="mesh", process=False)
        v, faces, uv = np.array(m.vertices), np.array(m.faces), np.array(m.visual.uv)
        base = np.asarray(m.visual.material.baseColorTexture.convert("RGB").resize((size, size)), float) / 255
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
        colour = base[used]
        # The bake's rays miss inside folds: take those texels from the nearest point of the scan.
        hole = colour.max(1) < 0.02
        colour[hole] = rgb[near][hole]
        colour = paint(where, facing, owner, colour)
        # Baked occlusion, softer on the face.
        sky = openness(v[faces], v, vn)
        sky = (sky[corner] * w[:, :, 0]).sum(1)
        depth = np.where(np.isin(owner, [0, 2]), 0.25, 0.45)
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
