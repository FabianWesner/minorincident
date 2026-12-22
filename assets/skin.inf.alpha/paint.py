"""Dress the Mega Alpha's refined body as the yellow-vest Alpha.

    ~/.venvs/3dpipeline/bin/python assets/skin.inf.alpha/paint.py

Reads the Mega's matched exports and writes the same meshes with a repainted atlas where
tools/blender/figures/reconstruction.py looks for this figure. Every texel is chosen by its
place on the body: x lateral, y up, +z forward, in the unit-height space of the export.
"""

from pathlib import Path
import numpy as np
import trimesh
from PIL import Image
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree

HIGHS = Path.home() / "Workspace/trellis-highs"
TAIL = "downstream/fal-trellis-2/matched"
SOURCE = HIGHS / "astra-mega-alpha-refined" / TAIL
OUT = HIGHS / "astra-alpha-refined" / TAIL

# Front-view outline of one shirt collar flap (the other mirrors it) and the single zip across the belly.
FLAP = [(-0.085, 0.215), (-0.04, 0.196), (-0.004, 0.14), (-0.058, 0.122), (-0.11, 0.18)]
ZIP = [(-0.215, 0.045), (-0.16, 0.035), (-0.11, 0.055), (-0.06, 0.05), (0.0, 0.066), (0.07, 0.075), (0.14, 0.088), (0.215, 0.102)]


def wave(x, y, z, seed):
    """Smooth mottling in body space, so both sides of a texture seam agree."""
    a, b, c = 31 + seed, 43 - seed, 37 + 2 * seed
    return (
        np.sin(a * x + 17 * y + 3 * np.sin(29 * z))
        + np.sin(b * y - 23 * z + 2 * np.sin(31 * x + seed))
        + np.sin(c * z + 19 * x - 11 * y + seed)
    ) / 3


def texels(mesh, size):
    """Body position and face normal under every covered texel."""
    place, normal = np.zeros((size, size, 3)), np.zeros((size, size, 3))
    bend, hollow = np.zeros((size, size)), cavity(mesh)
    used = np.zeros((size, size), bool)
    pixel = mesh.visual.uv * [size, -size] + [0, size]
    for face, n in zip(mesh.faces, mesh.face_normals):
        tri = pixel[face]
        edges = tri[1:] - tri[0]
        if abs(np.linalg.det(edges)) < 1e-6:
            continue
        lo = np.clip(np.floor(tri.min(0)).astype(int) - 1, 0, size - 1)
        hi = np.clip(np.ceil(tri.max(0)).astype(int) + 1, 0, size - 1)
        col, row = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        w = (np.stack([col, row], -1) + 0.5 - tri[0]) @ np.linalg.inv(edges)
        inside = (w.min(-1) >= -0.04) & (w.sum(-1) <= 1.04)
        row, col, w = row[inside], col[inside], w[inside]
        a, b, c = mesh.vertices[face]
        place[row, col] = a + w[:, :1] * (b - a) + w[:, 1:] * (c - a)
        normal[row, col] = n
        a, b, c = hollow[face]
        bend[row, col] = a + w[:, 0] * (b - a) + w[:, 1] * (c - a)
        used[row, col] = True
    return place, normal, bend, used


def inside(x, y, outline):
    hit = np.zeros(x.shape, bool)
    for (ax, ay), (bx, by) in zip(outline, outline[1:] + outline[:1]):
        cross = (ay > y) != (by > y)
        hit ^= cross & (x < ax + (y - ay) * (bx - ax) / (by - ay + 1e-12))
    return hit


def along(x, y, line):
    """Distance to a polyline and the length run along it."""
    best, run, total = np.full(x.shape, 9.0), np.zeros(x.shape), 0.0
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        dx, dy = bx - ax, by - ay
        length = np.hypot(dx, dy)
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / length**2, 0, 1)
        d = np.hypot(x - ax - t * dx, y - ay - t * dy)
        near = d < best
        best[near], run[near] = d[near], total + t[near] * length
        total += length
    return best, run


def cavity(mesh):
    """Signed bend per vertex: positive in grooves and folds, negative on ridges."""
    _, same = np.unique(mesh.vertices.round(5), axis=0, return_inverse=True)
    same = same.ravel()
    points = np.zeros((same.max() + 1, 3))
    normals = np.zeros_like(points)
    points[same] = mesh.vertices
    for k in range(3):
        np.add.at(normals, same[mesh.faces[:, k]], mesh.face_normals)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    total, count = np.zeros(len(points)), np.zeros(len(points))
    faces = same[mesh.faces]
    for i, j in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
        a, b = faces[:, i], faces[:, j]
        step = points[b] - points[a]
        bend = (step * normals[a]).sum(1) / np.maximum(np.linalg.norm(step, axis=1), 1e-9)
        np.add.at(total, a, bend)
        np.add.at(count, a, 1)
    bend = total / np.maximum(count, 1)
    for _ in range(2):
        total = np.zeros_like(bend)
        for i, j in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
            np.add.at(total, faces[:, i], bend[faces[:, j]])
        bend = (bend + total / np.maximum(count, 1)) / 2
    return bend[same]


def repaint(rgb, place, normal, bend):
    """Keep the Mega's painted detail and change only what the target picture changes."""
    x, y, z = np.moveaxis(place, -1, 0)
    front = (normal[..., 2] > 0.1) & (z > 0.02)

    # Lift the Mega's three zips off the chest: take the cloth just above them.
    old = front & (y > 0.032) & (y < 0.084) & (abs(x) < 0.215)
    donor = (normal[..., 2] > 0.1) & (z > 0.02) & (y > 0.084) & (y < 0.15) & (abs(x) < 0.22)
    spots = np.stack([x[donor], y[donor], z[donor] * 0.35], -1)
    _, near = cKDTree(spots).query(np.stack([x[old], y[old] + 0.052, z[old] * 0.35], -1))
    rgb = rgb.copy()
    rgb[old] = rgb[donor][near]

    r, g, b = np.moveaxis(rgb, -1, 0)
    value = rgb.max(-1)
    sat = (value - rgb.min(-1)) / np.maximum(value, 1e-6)
    lum = rgb @ [0.3, 0.6, 0.1]
    out = rgb.copy()
    rng = np.random.default_rng(7)
    grain = gaussian_filter(rng.standard_normal(x.shape), 0.8) * 1.6

    def tone(mask, colour, ref, amount=1.0):
        """Recolour, keeping the painting's own light and shade."""
        shade = np.clip(lum / ref, 0.3, 1.6)[..., None]
        out[mask] += (np.clip(np.array(colour) * shade, 0, 1)[mask] - out[mask]) * amount

    torso = (y > -0.075) & (y < 0.46) & (abs(x) < 0.27)
    hair = (y > 0.352) & ((z > 0.1) | (y > 0.445)) & (abs(x) < 0.16) & (r > g * 1.18) & (sat > 0.3) & ~((r > 0.75) & (g > 0.32))
    hair |= (y > 0.4) & (abs(x) < 0.14) & (z > 0.1) & (r > g * 1.1)
    orange = torso & ~hair & (r > 0.45) & (r > g * 1.35) & (g > b * 1.2) & (sat > 0.7)
    # The collar's brown lining belongs to the vest.
    lining = torso & ~hair & (abs(x) > 0.075) & (y > 0.2) & (r > g * 1.2) & (g > b * 1.1) & (sat > 0.3) & ~orange
    lining &= ~((abs(x) < 0.12) & (z > 0.2))
    yellow = torso & (r > 0.6) & (g > 0.52) & (b < g * 0.6)
    white = torso & (sat < 0.25) & (value > 0.5) & ~((abs(x) < 0.11) & (y > 0.14))
    # Fists hang beside olive trousers: below the waist only skin colours count as arm.
    fleshy = ((g > r * 1.04) & (value > 0.45)) | (r > g * 1.35)
    hands = (abs(x) > 0.215) & (y < 0.25) & (y > -0.21) & ((y > 0.02) | (abs(x) > 0.278) | ((abs(x) > 0.255) & fleshy))
    shirtcloth = (value < 0.42) & (sat < 0.3) & (y > -0.02)
    # Hair falls to the collar at the nape; below it the vest lies on the back, not a hood.
    nape = (y > 0.39 + 0.018 * np.abs(np.sin(95 * x))) & (z < 0.1) & (abs(x) < 0.11)
    hair |= nape
    lining &= ~nape
    orange &= ~nape
    # Warm orange with cream reflective stripes and no lemon edging.
    tone(orange | lining, (0.90, 0.43, 0.05), 0.50, 0.92)
    stripe = (white | yellow) & ~hands & ~((abs(x) < 0.1) & (y < 0.19))
    tone(white & stripe, (0.92, 0.82, 0.60), 0.80, 0.95)
    tone(yellow & stripe, (0.83, 0.47, 0.09), 0.70, 0.95)
    # Square off the stripes above the hem instead of the forked tips.
    hem = stripe & (y < 0.014) & (z > 0.0)
    out[hem] = (0.55, 0.22, 0.04)
    pale = stripe & white & ~hem
    ring = binary_dilation(pale, iterations=5) & ~binary_dilation(pale, iterations=2) & (orange | yellow)
    out[ring & ((y / 0.011) % 1 < 0.6)] = (0.93, 0.66, 0.30)
    grime = np.clip(wave(x, y, z, 5) * 2.2 - 0.6, 0, 1) * (orange | lining | stripe)
    out *= 1 - 0.28 * grime[..., None]
    out[(orange | lining | stripe) & (grain > 1.3)] *= 0.72

    # Mid brown locks instead of the Mega's rust red.
    tone(hair, (0.27, 0.165, 0.095), 0.24, 0.95)

    # One skin from shoulder to knuckles: grey green, mottled with dried blood.
    skin = hands & ~shirtcloth & ~orange & ~stripe
    flat = lum / np.maximum(gaussian_filter(lum, 7), 1e-3)
    big = gaussian_filter(lum, 3)
    shade = np.clip(0.7 + 0.3 * flat, 0.8, 1.15) * np.clip(0.55 + big, 0.85, 1.12) * (1 + 0.045 * grain)
    blood = wave(x, y, z, 1) + 0.55 * wave(2.7 * x, 2.7 * y, 2.7 * z, 2) + np.clip((-0.015 - y) * 9, 0, 1.0)
    wet = np.clip((blood - 0.45) * 1.8, 0, 0.92)[..., None]
    flesh = np.array((0.43, 0.47, 0.33)) * (1 - wet) + np.array((0.37, 0.10, 0.075)) * wet
    flesh = flesh * (1 - 0.09 * np.clip(wave(3 * x, 3 * y, 3 * z, 3) * 2, 0, 1))[..., None]
    out[skin] = np.clip(flesh * shade[..., None], 0, 1)[skin]

    # Dark shirt with its torn holes.
    shirt = shirtcloth & (y < 0.42) & (abs(x) < 0.34) & ~hair & (y > 0.0)
    tone(shirt, (0.15, 0.14, 0.16), 0.19, 0.6)

    # Olive trousers, blood soaked into the knees.
    trousers = (y < 0.0) & (y > -0.335) & (sat < 0.4) & (g > r * 0.85) & ~hands
    out[trousers] = np.clip(out[trousers] * (1.02, 1.07, 0.86), 0, 1)
    out[trousers] *= (1 + 0.07 * grain[trousers])[..., None]
    knee = np.hypot((abs(x) - 0.19) / 0.075, (y + 0.215) / 0.055) + 0.55 * wave(3 * x, 3 * y, 3 * z, 4)
    tone(trousers & (knee < 0.85) & (z > 0.02), (0.26, 0.055, 0.04), 0.27, 0.8)

    raw = (y < -0.02) & (y > -0.33) & (r > g * 1.3) & ~hands
    out[raw] *= (0.68, 0.6, 0.6)

    # The shirt hem hangs ragged over the waistband.
    edge = -0.016 - 0.014 * np.abs(np.sin(62 * x + 40 * z)) - 0.01 * np.abs(np.sin(137 * x - 90 * z))
    over = (y < 0.004) & (y > edge) & (abs(x) < 0.19) & (z > -0.02) & ~orange & ~stripe
    out[over] = np.clip(np.array((0.16, 0.135, 0.145)) * (1 + 0.1 * grain)[..., None], 0, 1)[over]
    out[over & (y < edge + 0.006)] = (0.30, 0.22, 0.20)

    # Worn leather boots with dark red stains.
    boots = y < -0.34
    stain = np.clip(wave(2 * x, 2 * y, 2 * z, 6) * 2.4 - 0.35, 0, 1) * (boots & (lum < 0.6) & (y > -0.462))
    out[boots] = np.clip((out[boots] - 0.33) * 1.18 + 0.33, 0, 1) * (1.0, 0.95, 0.9)
    out += (np.array((0.24, 0.035, 0.03)) - out) * (0.45 * stain)[..., None]
    # Scuffed, paler toe caps with a welt seam behind them.
    toe = boots & (y < -0.395) & (y > -0.458) & (z > 0.085)
    scuff = np.clip(0.55 + 0.5 * wave(4 * x, 4 * y, 4 * z, 9), 0, 1)
    out[toe] += (np.array((0.66, 0.45, 0.37)) - out[toe]) * (0.45 * scuff[toe])[..., None]
    out[boots & (y < -0.39) & (y > -0.458) & (abs(z - 0.083) < 0.0045)] *= 0.55
    # Laces and eyelets up each instep and shaft. The boots splay, so each finds its own front.
    for side in (-1, 1):
        boot = boots & (y > -0.455) & (x * side > 0.08)
        cx, cz = np.median(x[boot]), np.median(z[boot])
        dx, dz = np.linalg.eigh(np.cov(x[boot] - cx, z[boot] - cz))[1][:, -1]
        if dz < 0:
            dx, dz = -dx, -dz
        ahead = (x - cx) * dx + (z - cz) * dz
        across = (x - cx) * dz - (z - cz) * dx
        up = normal[..., 0] * dx + normal[..., 2] * dz + 1.3 * normal[..., 1]
        lace = boot & (y < -0.352) & (up > 0.35) & (ahead > 0.0) & (ahead < 0.085) & (abs(across) < 0.04)
        rise = y - 0.6 * ahead
        out[lace] *= 0.8
        cross = (((rise + 0.5 * across) / 0.021) % 1 < 0.23) | (((rise - 0.5 * across) / 0.021) % 1 < 0.23)
        out[lace & cross & (abs(across) < 0.031)] = (0.74, 0.55, 0.45)
        out[lace & (abs(abs(across) - 0.034) < 0.006) & ((rise / 0.021) % 1 < 0.4)] = (0.16, 0.08, 0.06)
    tone(y < -0.462, (0.27, 0.15, 0.11), 0.3, 0.7)

    # The face keeps the painting; deepen it and add crisp blood.
    face = (y > 0.2) & (y < 0.355) & (abs(x) < 0.11) & (z > 0.12) & ~hair
    out[face] = np.clip((out[face] - 0.38) * 1.1 + 0.44, 0, 1)
    greenish = face & (g > r * 0.98)
    tone(greenish, (0.54, 0.60, 0.43), 0.55, 0.45)
    for ax, ay, bx, by, width in [(-0.062, 0.318, -0.07, 0.268, 0.0048), (0.028, 0.388, 0.04, 0.35, 0.0038), (0.066, 0.29, 0.058, 0.256, 0.0045), (-0.018, 0.238, -0.028, 0.212, 0.0042)]:
        far, run = along(x, y, [(ax, ay), (bx, by)])
        out[face & (far < width * (1 - 9 * run))] = (0.36, 0.045, 0.035)

    # Torn shoulder holes show one dark wound each, not patches of arm skin.
    hole = (abs(x) > 0.17) & (abs(x) < 0.34) & (y > 0.19) & (y < 0.36) & ~orange & ~stripe & (value > 0.27) & (sat > 0.22)
    hole &= (r > g * 1.02) | (g > b * 1.08)
    meat = np.clip(0.8 + 0.3 * wave(5 * x, 5 * y, 5 * z, 8), 0.55, 1.15)
    out[hole] = (np.array((0.36, 0.085, 0.07)) * meat[..., None])[hole]

    # Strands running down the long hair at the back.
    strand = np.sin(190 * x + 4 * np.sin(48 * y + 30 * z)) + 0.5 * np.sin(390 * x - 120 * y)
    out[nape] *= np.clip(0.78 + 0.25 * strand, 0.5, 1.15)[nape][..., None]

    # Grooves between fingers, seams and folds hold shadow; ridges catch light.
    depth = np.where(skin, 0.8, 0.3) * np.where(y > 0.2, 0.1, 1.0)
    out *= np.clip(1 - depth * bend, 0.6, 1.2)[..., None]

    chest = front & ~hair & (abs(x) < 0.2) & (y < 0.23) & (y > -0.02)
    # Shirt collar over the vest's inner edge, with a dark seam round each flap.
    for side in (-1, 1):
        flap = [(px * side, py) for px, py in FLAP]
        on = chest & inside(x, y, flap)
        rim, _ = along(x, y, flap + flap[:1])
        shade = (0.8 + 0.06 * grain)[..., None]
        out[on] = np.clip(np.array((0.28, 0.33, 0.35)) * shade, 0, 1)[on]
        out[on & (rim < 0.004)] *= 0.45
    button = chest & (np.hypot(x + 0.022, y - 0.152) < 0.007)
    out[button] = (0.62, 0.6, 0.52)
    placket = chest & (abs(x - 0.004) < 0.0022) & (y < 0.13)
    out[placket] = (0.30, 0.07, 0.05)
    far, run = along(x, y, ZIP)
    zipper = front & (far < 0.0085)
    out[zipper] = (0.09, 0.065, 0.05)
    teeth = zipper & (far < 0.0048) & ((run / 0.0085) % 1 < 0.55)
    out[teeth] = (0.70, 0.62, 0.48)
    out[zipper & (far < 0.0011)] = (0.14, 0.1, 0.08)

    # The game's warm light lifts mid tones. Deepen them.
    return np.clip(out, 0, 1) ** 1.05


def reshape(mesh, colour):
    """Lay the collar flat, pull the brim of hair back and round off the trousers' ridges."""
    _, first, same = np.unique(mesh.vertices.round(5), axis=0, return_index=True, return_inverse=True)
    same = same.ravel()
    p = mesh.vertices[first].copy()
    r, g, b = colour[first].T
    x, y, z = p.T
    vest = ((r > 0.45) & (r > g * 1.3)) | ((r > 0.6) & (g > 0.55))
    hairish = (r > g * 1.15) & (r < 0.7) & (z > 0.1)

    # Smooth the cloth below the waist; the pointed ridge and calf flap go.
    faces = same[mesh.faces]
    pairs = np.concatenate([faces[:, [i, j]] for i, j in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2))])
    count = np.maximum(np.bincount(pairs[:, 0], minlength=len(p)), 1)
    legs = (y < -0.04) & (y > -0.31) & (abs(x) < 0.29)
    for step in range(12):
        mean = np.stack([np.bincount(pairs[:, 0], p[pairs[:, 1], k], len(p)) for k in range(3)], 1) / count[:, None]
        # Taubin's pair of passes keeps the volume.
        p[legs] += (mean - p)[legs] * (0.55 if step % 2 == 0 else -0.57)

    # The collar stood up beside the ears like a hood.
    collar = np.clip((y - 0.31) / 0.03, 0, 1) * (z < 0.17) * (abs(x) < 0.27) * (vest | (abs(x) > 0.11) | (z < 0.09))
    over = np.maximum(p[:, 1] - 0.318, 0)
    p[:, 1] -= over * 0.78 * collar
    p[:, 2] -= over * 0.2 * collar
    # Wide round shoulders.
    broad = np.clip(1 - ((y - 0.3) / 0.13) ** 2, 0, 1) * np.clip((abs(x) - 0.11) / 0.08, 0, 1)
    p[:, 0] *= 1 + 0.07 * broad
    # The brow's hair stops above the face instead of jutting out like a cap.
    brim = (y > 0.375) & (abs(x) < 0.15) & (z > 0.245) & hairish
    p[brim, 2] = 0.245 + (p[brim, 2] - 0.245) * 0.3
    p[brim, 1] += (p[brim, 1] > 0.39) * 0.012
    return p[same]


# Wavy locks with curled tips: root to tip as x, y, z, half width. The crown stays at the scan's height,
# because the exporter scales the figure by its highest point.
QUIFF = [
    [(0.080, 0.430, 0.243, 0.020), (0.062, 0.468, 0.266, 0.027), (0.020, 0.488, 0.240, 0.024), (-0.012, 0.490, 0.262, 0.015), (-0.028, 0.474, 0.282, 0.004)],
    [(0.040, 0.428, 0.248, 0.020), (0.012, 0.466, 0.276, 0.028), (-0.038, 0.484, 0.252, 0.025), (-0.068, 0.470, 0.272, 0.015), (-0.070, 0.450, 0.292, 0.004)],
    [(-0.012, 0.428, 0.246, 0.018), (-0.046, 0.460, 0.268, 0.024), (-0.088, 0.466, 0.236, 0.021), (-0.112, 0.442, 0.248, 0.012), (-0.104, 0.424, 0.266, 0.004)],
    [(0.070, 0.452, 0.205, 0.022), (0.040, 0.490, 0.215, 0.027), (0.000, 0.492, 0.180, 0.025), (-0.035, 0.486, 0.198, 0.014), (-0.040, 0.494, 0.224, 0.004)],
    [(0.010, 0.450, 0.200, 0.022), (-0.030, 0.480, 0.200, 0.027), (-0.064, 0.484, 0.162, 0.022), (-0.096, 0.468, 0.176, 0.012), (-0.098, 0.456, 0.200, 0.004)],
    [(0.085, 0.430, 0.215, 0.018), (0.108, 0.458, 0.200, 0.022), (0.104, 0.452, 0.156, 0.019), (0.122, 0.426, 0.160, 0.011), (0.128, 0.428, 0.188, 0.004)],
    [(-0.070, 0.440, 0.188, 0.018), (-0.106, 0.452, 0.162, 0.022), (-0.108, 0.430, 0.126, 0.018), (-0.126, 0.410, 0.140, 0.004)],
    [(0.045, 0.470, 0.170, 0.020), (0.052, 0.492, 0.130, 0.024), (0.022, 0.482, 0.102, 0.018), (0.040, 0.490, 0.082, 0.004)],
    [(-0.020, 0.465, 0.160, 0.020), (-0.052, 0.482, 0.128, 0.022), (-0.034, 0.476, 0.096, 0.016), (-0.060, 0.470, 0.080, 0.004)],
]


def locks():
    """Tapered five-sided tubes along the wavy locks, with the swatch coordinate of every corner."""
    points, faces, uv = [], [], []
    for n, path in enumerate(QUIFF):
        path = np.array(path)
        t = np.linspace(0, len(path) - 1, 6)
        rows = np.stack([np.interp(t, np.arange(len(path)), path[:, i]) for i in range(4)], 1)
        rows[1:-1] = (rows[:-2] + 2 * rows[1:-1] + rows[2:]) / 4
        base = len(points)
        for j, (*at, width) in enumerate(rows):
            ahead = rows[min(j + 1, 5), :3] - rows[max(j - 1, 0), :3]
            ahead /= np.linalg.norm(ahead)
            side = np.cross(ahead, (0, 1, 0.2))
            side /= np.linalg.norm(side)
            up = np.cross(side, ahead)
            for k in range(5):
                a = k * 2 * np.pi / 5
                width = max(width * 1.05, 0.004)
                points.append(at + side * np.cos(a) * width + up * np.sin(a) * width * 0.5)
                uv.append(((k / 5 + n * 0.37) % 1, j / 5))
        for j in range(5):
            for k in range(5):
                a, b = base + j * 5 + k, base + j * 5 + (k + 1) % 5
                c, d = a + 5, b + 5
                faces += [(a, b, d), (a, d, c)]
    mesh = trimesh.Trimesh(points, faces, process=False)
    if mesh.volume < 0:
        mesh.invert()
    return mesh.vertices, mesh.faces, np.array(uv)


def comb(painted, used, mesh):
    """Add the quiff to the mesh, textured from a streaked swatch in unused atlas space."""
    size = painted.shape[0]
    room = distance_transform_edt(np.pad(~used, 1))[1:-1, 1:-1]
    row, col = np.unravel_index(room.argmax(), room.shape)
    half = max(2, int(room[row, col] * 0.68))
    u, v = np.meshgrid(np.linspace(0, 1, 2 * half), np.linspace(0, 1, 2 * half))
    strand = 0.75 + 0.28 * np.sin(u * 2 * np.pi * 4 + np.sin(v * 5)) + 0.35 * np.sin(v * np.pi) ** 2
    painted[row - half : row + half, col - half : col + half] = np.clip(strand[..., None] * (0.23, 0.135, 0.078), 0, 1)
    points, faces, uv = locks()
    # Stay clear of the swatch edge when mips blend it.
    spot = (np.array((col - half, row - half)) + 1 + uv * (2 * half - 3)) / size
    spot[:, 1] = 1 - spot[:, 1]
    return trimesh.Trimesh(
        np.vstack([mesh.vertices, points]),
        np.vstack([mesh.faces, faces + len(mesh.vertices)]),
        process=False,
        visual=trimesh.visual.TextureVisuals(uv=np.vstack([mesh.visual.uv, spot])),
    ), 2 * half


for name in ("lod0", "near", "lod1", "lod2"):
    mesh = trimesh.load(SOURCE / f"{name}.glb", force="mesh", process=False)
    image = mesh.visual.material.baseColorTexture.convert("RGB")
    size = image.width
    rgb = np.asarray(image) / 255.0
    place, normal, bend, used = texels(mesh, size)
    near = distance_transform_edt(~used, return_distances=False, return_indices=True)
    painted = repaint(rgb, place[tuple(near)], normal[tuple(near)], bend[tuple(near)])
    u, v = mesh.visual.uv.T
    colour = painted[np.clip(((1 - v) * size).astype(int), 0, size - 1), np.clip((u * size).astype(int), 0, size - 1)]
    shaped = reshape(mesh, colour)
    mesh = trimesh.Trimesh(shaped, mesh.faces, process=False, visual=trimesh.visual.TextureVisuals(uv=mesh.visual.uv))
    swatch = 0
    if name in ("lod0", "near"):
        mesh, swatch = comb(painted, used, mesh)
    material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(np.rint(painted * 255).astype(np.uint8)), metallicFactor=0)
    mesh = trimesh.Trimesh(mesh.vertices, mesh.faces, process=False, visual=trimesh.visual.TextureVisuals(uv=mesh.visual.uv, material=material))
    OUT.mkdir(parents=True, exist_ok=True)
    mesh.export(OUT / f"{name}.glb")
    print(name, size, len(mesh.faces), swatch)
