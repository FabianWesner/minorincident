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
from scipy.ndimage import distance_transform_edt, gaussian_filter

HIGHS = Path.home() / "Workspace/trellis-highs"
TAIL = "downstream/fal-trellis-2/matched"
SOURCE = HIGHS / "astra-mega-alpha-refined" / TAIL
OUT = HIGHS / "astra-alpha-refined" / TAIL

# Front-view outline of one shirt collar flap (the other mirrors it) and the zip across the chest.
FLAP = [(-0.09, 0.282), (-0.035, 0.252), (-0.004, 0.18), (-0.064, 0.152), (-0.128, 0.238)]
ZIP = [(-0.225, 0.096), (-0.17, 0.064), (-0.12, 0.082), (-0.07, 0.066), (0.0, 0.083), (0.07, 0.094), (0.14, 0.105), (0.225, 0.118)]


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
    x, y, z = np.moveaxis(place, -1, 0)
    r, g, b = np.moveaxis(rgb, -1, 0)
    value = rgb.max(-1)
    sat = (value - rgb.min(-1)) / np.maximum(value, 1e-6)
    lum = rgb @ [0.3, 0.6, 0.1]
    out = rgb.copy()
    rng = np.random.default_rng(7)
    grain = gaussian_filter(rng.standard_normal(x.shape), 0.8) * 1.6
    blotch = gaussian_filter(rng.standard_normal(x.shape), 9)
    blotch /= blotch.std()

    def tone(mask, colour, ref, amount=1.0):
        """Recolour, keeping the painting's own light and shade."""
        shade = np.clip(lum / ref, 0.25, 1.9)[..., None]
        out[mask] += (np.clip(np.array(colour) * shade, 0, 1)[mask] - out[mask]) * amount

    orange = (r > g * 1.3) & (g > b * 1.15) & (sat > 0.68) & (value > 0.38)
    yellow = (r > 0.62) & (g > 0.55) & (b < g * 0.66)
    white = (sat < 0.3) & (value > 0.62)
    hair = (y > 0.27) & (z > 0.0) & (abs(x) < 0.17) & (r > g * 1.22) & (g >= b * 0.95) & (value < 0.72) & ~orange
    hair &= (y > 0.385) | ((abs(x) > 0.105) & (z < 0.16))
    vest = (y > -0.07) & (y < 0.44) & (abs(x) < 0.3) & ~hair
    lining = vest & (r > g * 1.18) & (g > b * 1.12) & (sat > 0.4) & (value < 0.75) & ~orange & (y > 0.05)
    lining &= ~((abs(x) < 0.09) & (y > 0.24) & (z > 0.12))
    trousers = (y < 0.0) & (y > -0.335) & (abs(x) < 0.34) & (sat < 0.34) & (value < 0.62) & (g > r * 0.82)
    trousers |= (y < -0.03) & (y > -0.335) & (abs(x) < 0.34) & (value < 0.42) & (sat < 0.45)
    # The hanging fists stay skin.
    trousers &= ~((abs(x) > 0.25) & (y > -0.12))
    boots = y < -0.335
    skin = (g > r * 1.04) & (g > b * 0.98) & (value > 0.25) & ~trousers & ~boots
    blood = (r > g * 1.45) & (b > g * 0.72) & ~orange & ~boots

    tone(orange & vest, (0.54, 0.215, 0.045), 0.47, 0.9)
    tone((yellow | white) & vest & (y < 0.43) & ((z < 0.1) | (abs(x) > 0.05) | (y < 0.2)), (0.66, 0.57, 0.40), 0.78, 0.92)
    tone(lining, (0.40, 0.18, 0.065), 0.33, 0.85)
    tone(hair, (0.16, 0.095, 0.07), 0.27, 0.94)
    stripe = (yellow | white) & vest & (y < 0.43) & ((z < 0.1) | (abs(x) > 0.05) | (y < 0.2))
    out[stripe & (grain > 1.1)] *= 0.7
    cloth = (y < -0.005) & (y > -0.335) & (abs(x) < 0.34) & ~orange & ~yellow & ~((abs(x) > 0.235) & (y > -0.24))
    soft = gaussian_filter(lum, 2.5)
    weave = np.clip(0.55 + 0.45 * soft / 0.27, 0.72, 1.25) + 0.07 * grain
    out[cloth] = np.clip(np.array((0.25, 0.255, 0.165)) * weave[..., None], 0, 1)[cloth]
    tone(skin, (0.40, 0.45, 0.33), 0.55, 0.7)
    tone(blood & ~cloth, (0.32, 0.075, 0.065), 0.32, 0.75)
    shirt = (y > -0.005) & (y < 0.42) & (value < 0.42) & (sat < 0.42) & (abs(x) < 0.34) & ~hair & ~lining
    tone(shirt, (0.135, 0.135, 0.155), 0.24, 0.8)
    # Boots keep their laces: stretch the painting's own contrast.
    leather = boots & (sat > 0.2)
    tone(leather, (0.40, 0.15, 0.11), 0.34, 0.3)
    out[boots] = np.clip((out[boots] - (0.40, 0.21, 0.18)) * 1.45 + (0.40, 0.21, 0.18), 0, 1)

    # Lacing up both insteps: crossed cords between dark eyelets.
    across = abs(x) - 0.25
    rise = y - 0.55 * z
    instep = (y > -0.445) & (y < -0.355) & (normal[..., 2] > 0.25) & (abs(across) < 0.05)
    cord = (((rise + across * 0.45) / 0.022) % 1 < 0.2) | (((rise - across * 0.45) / 0.022) % 1 < 0.2)
    out[instep & (abs(across) < 0.042)] *= 0.82
    out[instep & cord & (abs(across) < 0.04)] = (0.66, 0.46, 0.39)
    out[instep & (abs(abs(across) - 0.043) < 0.006) & ((rise / 0.022) % 1 < 0.45)] = (0.17, 0.09, 0.07)

    # The shirt's torn holes read as wounds, without pale highlights.
    torn = (y > 0.1) & (abs(x) > 0.15) & (b > g * 0.9) & (r > g * 1.03) & (value > 0.3) & (value < 0.62) & ~orange
    tone(torn, (0.31, 0.075, 0.07), 0.45, 0.85)

    # Fists and wrists: bruised grey-green with dried blood over the knuckles, without the source's pale bands.
    hands = (abs(x) > 0.235) & (y < 0.0) & (y > -0.24) & ~orange
    patch = np.sin(63 * x + 21 * y) * np.sin(57 * y - 33 * z) + 0.6 * np.sin(91 * z + 47 * x + 2)
    # Red over the knuckles and finger joints, grey-green over the wrists.
    bruise = np.clip(0.45 + patch * 0.45 - (y + 0.12) * 7, 0, 1)[..., None]
    pale = np.array((0.40, 0.42, 0.30))
    flesh = pale + (np.array((0.38, 0.13, 0.10)) - pale) * bruise
    flat = np.clip(0.78 + 0.22 * gaussian_filter(lum, 1.5) / 0.45, 0.7, 1.1) + 0.035 * grain
    out[hands] = np.clip(flesh * flat[..., None], 0, 1)[hands]

    # Dried blood soaked into both knees, dirt and wear on the cloth.
    knee = np.hypot((abs(x) - 0.17) / 0.06, (y + 0.175) / 0.048) + blotch * 0.3
    tone(cloth & (knee < 0.8) & (z > 0.02), (0.23, 0.055, 0.04), 0.22, 0.75)
    # One rip over the right thigh: frayed pale threads round raw flesh.
    rip = np.hypot((x + 0.15) / 0.038, (y + 0.085 + 0.25 * (x + 0.15)) / 0.016) + 0.35 * np.sin(230 * x) * np.sin(310 * y + 2)
    rip = np.where((normal[..., 2] > 0.05) & (z > 0.02) & cloth, rip, 9)
    out[rip < 1.45] = (0.40, 0.39, 0.27)
    out[rip < 1.12] = (0.10, 0.07, 0.04)
    tone(rip < 0.9, (0.48, 0.15, 0.12), 0.24, 0.95)
    worn = (orange & vest) | trousers | lining
    out[worn] *= 1 - 0.26 * np.clip(blotch[worn] - 0.3, 0, 1)[..., None]

    tone(hair, (0.125, 0.072, 0.05), 0.16, 0.6)
    face = (y > 0.19) & (y < 0.4) & (abs(x) < 0.12) & (z > 0.09) & (skin | blood | (sat < 0.6)) & (value < 0.85) & ~orange & ~yellow
    complexion = np.clip(0.55 + 0.5 * lum / 0.42, 0.6, 1.3)[..., None] * (0.55, 0.66, 0.49)
    out[face] += (np.clip(complexion, 0, 1)[face] - out[face]) * 0.8
    # Soles, and no chalk spots on the toe caps.
    out[boots] = np.minimum(out[boots], (0.66, 0.45, 0.39))
    tone(y < -0.462, (0.24, 0.13, 0.095), 0.3, 0.9)
    tone((y >= -0.462) & (y < -0.452), (0.62, 0.42, 0.33), 0.4, 0.7)

    # Locks of the quiff: warm streaks swept to one side, dark partings between them.
    wave = np.sin(150 * x + 70 * z + 4 * np.sin(38 * y + 17 * z)) + 0.5 * np.sin(260 * x - 90 * y)
    out[hair] *= np.clip(0.95 + 0.34 * wave, 0.55, 1.4)[hair][..., None]

    # Grooves between fingers, seams and folds hold shadow; ridges catch light.
    depth = np.where(hands, 0.75, 0.7) * np.where(y > 0.19, 0.3, 1.0)
    out *= np.clip(1 - depth * bend, 0.55, 1.22)[..., None]

    front = (normal[..., 2] > 0.1) & (z > 0.02)
    chest = front & ~hair & (abs(x) < 0.24) & (y < 0.272) & (y > -0.02)
    # Shirt collar over the vest's inner edge, with a dark seam round each flap.
    for side in (-1, 1):
        flap = [(px * side, py) for px, py in FLAP]
        on = chest & inside(x, y, flap) & ~(skin & (y > 0.215) & (abs(x) < 0.04))
        edge, _ = along(x, y, flap + flap[:1])
        shade = (0.75 + 0.5 * np.clip(lum, 0, 0.7) + 0.05 * grain)[..., None]
        out[on] = np.clip(np.array((0.30, 0.355, 0.375)) * shade, 0, 1)[on]
        out[on & (edge < 0.0045)] *= 0.5
    button = chest & (np.hypot(x + 0.028, y - 0.19) < 0.0075)
    out[button] = (0.62, 0.6, 0.52)
    placket = chest & (abs(x - 0.004) < 0.0035) & (y < 0.18) & (y > 0.0) & ~orange
    out[placket] = (0.33, 0.07, 0.05)
    far, run = along(x, y, ZIP)
    zipper = front & (far < 0.0095) & ~skin
    out[zipper] = (0.075, 0.055, 0.045)
    teeth = zipper & (far < 0.0055) & ((run / 0.0085) % 1 < 0.55)
    out[teeth] = (0.66, 0.6, 0.5)
    out[zipper & (far < 0.0012)] = (0.14, 0.1, 0.08)

    # The game's warm light lifts mid tones. Deepen them.
    return np.clip(out, 0, 1) ** 1.08


# Locks of the swept quiff: root to tip as x, y, z, half width. The crown stays at the scan's height,
# because the exporter scales the figure by its highest point.
QUIFF = [
    # A full roll over the brow, then broad locks lying on the crown and sides.
    [(0.090, 0.440, 0.255, 0.024), (0.055, 0.470, 0.305, 0.046), (0.000, 0.478, 0.315, 0.050), (-0.055, 0.468, 0.305, 0.040), (-0.100, 0.438, 0.270, 0.012)],
    [(0.085, 0.450, 0.205, 0.028), (0.045, 0.480, 0.250, 0.048), (-0.015, 0.482, 0.255, 0.048), (-0.070, 0.466, 0.235, 0.038), (-0.108, 0.430, 0.200, 0.012)],
    [(0.065, 0.458, 0.165, 0.030), (0.025, 0.478, 0.190, 0.046), (-0.030, 0.476, 0.180, 0.044), (-0.085, 0.445, 0.155, 0.014)],
    [(0.035, 0.465, 0.215, 0.022), (0.075, 0.468, 0.235, 0.032), (0.098, 0.445, 0.235, 0.024), (0.103, 0.415, 0.220, 0.008)],
    [(0.025, 0.478, 0.285, 0.016), (0.000, 0.488, 0.325, 0.024), (-0.035, 0.474, 0.340, 0.020), (-0.060, 0.448, 0.328, 0.006)],
]


def locks():
    """Tapered five-sided tubes along the quiff, with the swatch coordinate of every corner."""
    points, faces, uv = [], [], []
    for n, path in enumerate(QUIFF):
        path = np.array(path)
        t = np.linspace(0, len(path) - 1, 7)
        rows = np.stack([np.interp(t, np.arange(len(path)), path[:, i]) for i in range(4)], 1)
        rows[1:-1] = (rows[:-2] + 2 * rows[1:-1] + rows[2:]) / 4
        base = len(points)
        for j, (*at, width) in enumerate(rows):
            ahead = rows[min(j + 1, 6), :3] - rows[max(j - 1, 0), :3]
            ahead /= np.linalg.norm(ahead)
            side = np.cross(ahead, (0, 1, 0.2))
            side /= np.linalg.norm(side)
            up = np.cross(side, ahead)
            for k in range(5):
                a = k * 2 * np.pi / 5
                width = max(width, 0.006)
                points.append(at + side * np.cos(a) * width + up * np.sin(a) * width * 0.55)
                uv.append(((k / 5 + n * 0.37) % 1, j / 6))
        for j in range(6):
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
    painted[row - half : row + half, col - half : col + half] = np.clip(strand[..., None] * (0.14, 0.078, 0.05), 0, 1)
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
    swatch = 0
    if name in ("lod0", "near"):
        mesh, swatch = comb(painted, used, mesh)
    material = trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(np.rint(painted * 255).astype(np.uint8)), metallicFactor=0)
    mesh = trimesh.Trimesh(mesh.vertices, mesh.faces, process=False, visual=trimesh.visual.TextureVisuals(uv=mesh.visual.uv, material=material))
    OUT.mkdir(parents=True, exist_ok=True)
    mesh.export(OUT / f"{name}.glb")
    print(name, size, len(mesh.faces), swatch)
