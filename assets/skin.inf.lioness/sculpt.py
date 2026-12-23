"""Authored infected lioness: the infected lion's sculpting tools with a sleek body, a lioness head without mane,
short fur tufts, and an atlas painted by projecting the target picture onto the sculpt.

Run by build.py with the 3dpipeline Python: sculpt.py <blueprint.json> <out prefix> <atlas pattern>.
Game metres: x forward, y up, z to the figure's right. Writes <out prefix>.lodN.json and the atlases.
"""

from pathlib import Path
import importlib.util
import sys

import numpy as np
from numba import njit
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

HERE = Path(__file__).resolve().parent
LION = HERE.parent / "skin.inf.lion"
sys.path.insert(0, str(LION))
spec = importlib.util.spec_from_file_location("lion", LION / "sculpt.py")
lion = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lion)

from strokes import mix, noise, smooth  # noqa: E402

v, unit, ball, cone, lock, peg, swatch, paw = lion.v, lion.unit, lion.ball, lion.cone, lion.lock, lion.peg, lion.swatch, lion.paw
PAWS, TOES = lion.PAWS, lion.TOES
lion.STRIP = STRIP = 0.12
# The far tiers keep the figure's declared counts (335 and 229 triangles with jaw, eyes and fangs).
lion.BODY, lion.JAW = [4100, 210, 150], [300, 40, 27]
EAR = (0.632, 1.052, 0.166)


def body():
    add = [
        cone("hip", (-0.44, 0.735, 0), (-0.08, 0.715, 0), 0.190, 0.196, 0.08),
        cone("torso", (-0.08, 0.715, 0), (0.30, 0.740, 0), 0.198, 0.250, 0.08),
        ball("hip", (-0.47, 0.800, 0), (0.17, 0.115, 0.140), 0.06, -0.15),
        ball("torso", (0.22, 0.655, 0), (0.24, 0.215, 0.220), 0.06),
        cone("tail", (-0.61, 0.80, 0), (-0.76, 0.70, 0), 0.050, 0.036, 0.05),
        cone("tail", (-0.76, 0.70, 0), (-0.89, 0.52, 0), 0.036, 0.029, 0.03),
        cone("tail", (-0.89, 0.52, 0), (-1.00, 0.44, 0), 0.029, 0.027, 0.02),
        cone("tail", (-1.00, 0.44, 0), (-1.09, 0.47, 0), 0.032, 0.050, 0.02),
        # A thick neck carried forward, and the deep fluffy chest under it.
        cone("mane", (0.32, 0.820, 0), (0.64, 0.940, 0), 0.220, 0.170, 0.07),
        ball("mane", (0.40, 0.690, 0), (0.200, 0.220, 0.232), 0.07),
        ball("mane", (0.515, 0.775, 0), (0.170, 0.180, 0.192), 0.06),
        # Skull, brow, muzzle.
        ball("head", (0.675, 0.975, 0), (0.158, 0.140, 0.155), 0.05),
        cone("head", (0.745, 1.012, 0), (0.895, 0.958, 0), 0.070, 0.046, 0.04, 1.30),
        cone("head", (0.76, 0.910, 0), (0.912, 0.903, 0), 0.070, 0.054, 0.035, 1.40),
        ball("head", (0.938, 0.942, 0), (0.042, 0.036, 0.064), 0.012),
        # Throat and jaw hinge: the open mouth stays joined to the neck.
        ball("head", (0.640, 0.805, 0), (0.105, 0.105, 0.118), 0.05),
    ]
    cut = []
    for s in (-1, 1):
        S = "L" if s < 0 else "R"
        front, back = PAWS["F" + S], PAWS["B" + S]
        add += [
            ball("head", (0.818, 1.022, s * 0.070), (0.050, 0.026, 0.064), 0.018, 0.0, -s * 0.50),
            ball("head", (0.710, 0.910, s * 0.118), (0.095, 0.092, 0.075), 0.04),
            ball("head", (0.900, 0.884, s * 0.046), (0.056, 0.050, 0.046), 0.018),
            cone("head", (0.752, 0.880, s * 0.098), (0.722, 0.775, s * 0.078), 0.048, 0.036, 0.035),
            # Rounded upright ears.
            ball("head", (EAR[0], EAR[1], s * EAR[2]), (0.038, 0.070, 0.064), 0.024, 0.20, s * 0.45),
            cone("head", (EAR[0] - 0.005, EAR[1] + 0.02, s * EAR[2]), (EAR[0] - 0.015, EAR[1] + 0.068, s * (EAR[2] + 0.018)), 0.038, 0.022, 0.025),
            ball("legF" + S, (0.322, 0.695, s * 0.180), (0.165, 0.200, 0.122), 0.06),
            cone("legF" + S, (0.338, 0.640, s * 0.205), (0.385, 0.400, s * 0.250), 0.150, 0.122, 0.05),
            ball("legF" + S, (0.35, 0.50, s * 0.250), (0.09, 0.12, 0.07), 0.05),
            cone("foreArm" + S, (0.388, 0.395, s * 0.248), (front[0] - 0.060, 0.12, front[1]), 0.122, 0.112, 0.04),
            ball("legB" + S, (-0.475, 0.665, s * 0.142), (0.180, 0.220, 0.126), 0.06, 0.35),
            cone("legB" + S, (-0.455, 0.60, s * 0.175), (-0.385, 0.40, s * 0.228), 0.145, 0.102, 0.05),
            cone("shin" + S, (-0.395, 0.385, s * 0.230), (-0.605, 0.215, s * 0.250), 0.102, 0.078, 0.04),
            cone("shin" + S, (-0.612, 0.215, s * 0.250), (back[0] - 0.055, 0.10, back[1]), 0.080, 0.090, 0.03),
            *paw("F" + S, "pawF" + S),
            *paw("B" + S, "pawB" + S),
        ]
        cut += [
            ball("head", (0.840, 0.982, s * 0.090), (0.034, 0.022, 0.034), 0.012),
            ball("head", (EAR[0] + 0.040, EAR[1] + 0.004, s * (EAR[2] + 0.004)), (0.033, 0.060, 0.050), 0.012),
            ball("head", (0.950, 0.933, s * 0.028), (0.014, 0.009, 0.011), 0.004),
        ]
    # The torn gash on top of the shoulders.
    cut.append(ball("mane", (0.385, 1.040, 0.070), (0.095, 0.072, 0.058), 0.012, 0.55))
    # The open mouth.
    cut.append(ball("head", (0.885, 0.785, 0), (0.165, 0.086, 0.082), 0.012))
    cut.append(ball("head", (0.93, 0.76, 0), (0.13, 0.102, 0.16), 0.012))
    return add, cut


def lower_jaw():
    add = [
        cone("jaw", (0.665, 0.772, 0), (0.80, 0.748, 0), 0.062, 0.048, 0.03, 1.55),
        cone("jaw", (0.80, 0.750, 0), (0.888, 0.758, 0), 0.046, 0.036, 0.03, 1.50),
        ball("jaw", (0.892, 0.744, 0), (0.036, 0.042, 0.050), 0.02),
    ]
    return add, [ball("jaw", (0.80, 0.806, 0), (0.105, 0.036, 0.052), 0.012)]


def far_parts(parts):
    add = [p for p in parts[0] if not (p.bone.startswith("paw") and (p.hi - p.lo).max() < 0.13)]
    for name, (x, z) in PAWS.items():
        add.append(ball("paw" + name, (x + 0.02, 0.055, z), (0.135, 0.075, 0.105), 0.03))
    return add, [p for p in parts[1] if (p.hi - p.lo).max() > 0.15]


# --------------------------------------------------------------------------- the picture and its camera

PICTURE = np.asarray(Image.open(HERE / "paint/target.webp").convert("RGB")).astype(float) / 255
H, W = PICTURE.shape[:2]
# yaw, pitch, roll, look-at x and y, distance and focal length of the target picture: the sculpt's outline fitted to
# the picture's figure (overlay with `sculpt.py --overlay out.png`).
CAMERA = np.array((0.4751, 0.0845, 0.0061, 0.1486, 0.515, 2.954, 2474.4))


def project(cam, p):
    yaw, pitch, roll, cx, cy, dist, focal = cam
    cs, sn = np.cos(yaw), np.sin(yaw)
    # The camera stands ahead of the figure and to its right, looking back and slightly down.
    forward = v(-cs * np.cos(pitch), -np.sin(pitch), -sn * np.cos(pitch))
    right = unit(np.cross(forward, v(0, 1, 0)))
    up = np.cross(right, forward)
    right, up = right * np.cos(roll) + up * np.sin(roll), up * np.cos(roll) - right * np.sin(roll)
    eye = v(cx, cy, 0) - forward * dist
    q = p - eye
    depth = q @ forward
    return np.column_stack([W / 2 + focal * (q @ right) / depth, H / 2 - focal * (q @ up) / depth]), depth, eye


# (point on the sculpt, pixel of the target picture): what the camera alone does not bring together is bent here.
MARKS = [
    ((0.828, 0.982, 0.100), (826, 226)), ((0.956, 0.945, 0.0), (1040, 250)), ((0.90, 0.715, 0.0), (950, 500)),
    ((0.80, 0.86, 0.105), (890, 372)), ((0.64, 1.10, 0.150), (655, 180)), ((-0.42, 0.905, 0.0), (392, 275)),
    ((-0.10, 0.90, 0.0), (520, 270)), ((0.705, 0.075, 0.268), (582, 1160)), ((0.660, 0.075, -0.268), (945, 1110)),
    ((-0.45, 0.075, 0.262), (200, 955)), ((-0.62, 0.55, 0.20), (215, 560)), ((0.36, 0.45, 0.30), (500, 790)),
]


def bend(xy):
    at = project(CAMERA, np.array([a for a, _ in MARKS]))[0]
    shift = np.array([b for _, b in MARKS], float) - at
    kernel = lambda q: np.exp(-((np.linalg.norm(q[:, None] - at[None], axis=2) / 200) ** 2))
    weight = np.linalg.solve(kernel(at) + 0.08 * np.eye(len(at)), shift)
    return xy + kernel(xy) @ weight


def cut_out():
    """The picture's figure; background pixels take the colour of the nearest fur so a slight misfit never paints sky."""
    r, b = PICTURE[..., 0], PICTURE[..., 2]
    mask = (r - b > 0.09) | (r > 0.55)
    core = gaussian_filter(mask.astype(float), 3) > 0.8
    index = distance_transform_edt(~core, return_distances=False, return_indices=True)
    return PICTURE[tuple(index)], gaussian_filter(core.astype(float), 6)


FIGURE, INSIDE = cut_out()


@njit(cache=True)
def zbuffer(xy, depth, faces, width, height):
    out = np.full((height, width), 1e9)
    for f in range(len(faces)):
        i, j, k = faces[f]
        ax, ay, bx, by, cx, cy = xy[i, 0], xy[i, 1], xy[j, 0], xy[j, 1], xy[k, 0], xy[k, 1]
        det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if abs(det) < 1e-9:
            continue
        for y in range(max(0, int(min(ay, by, cy))), min(height, int(max(ay, by, cy)) + 2)):
            for x in range(max(0, int(min(ax, bx, cx))), min(width, int(max(ax, bx, cx)) + 2)):
                s = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det
                t = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / det
                if s < -0.02 or t < -0.02 or s + t > 1.02:
                    continue
                d = (1 - s - t) * depth[i] + s * depth[j] + t * depth[k]
                if d < out[y, x]:
                    out[y, x] = d
    return out


DEPTH = {}


def sample(colours, xy):
    return np.stack([map_coordinates(colours[..., i], [xy[:, 1], xy[:, 0]], order=1, mode="nearest") for i in range(3)], -1)


def seen(p, n):
    """The picture's colour at a surface point and how far to trust it (facing the camera and not hidden)."""
    xy, depth, eye = project(CAMERA, p)
    facing = (unit(eye - p) * n).sum(1)
    nearest = map_coordinates(DEPTH["z"], [xy[:, 1], xy[:, 0]], order=0, mode="constant", cval=1e9)
    trust = smooth(0.16, 0.48, facing) * smooth(0.075, 0.030, depth - nearest)
    at = bend(xy)
    # Only well inside the picture's figure: beyond its outline the edge pixels would smear into stripes.
    trust *= smooth(0.80, 0.98, map_coordinates(INSIDE, [at[:, 1], at[:, 0]], order=1, mode="constant"))
    return sample(FIGURE, at), trust


# --------------------------------------------------------------------------- paint

TAN, CREAM, SHADE = v(0.76, 0.47, 0.22), v(0.83, 0.66, 0.50), v(0.52, 0.29, 0.13)
BLOOD = v(0.36, 0.03, 0.02)


def grade(c):
    """The picture carries its own light and the game lights the figure again: lift shadows, keep the gold."""
    c = np.clip(c, 0, 1) ** 0.76 * [0.99, 1.01, 0.98]
    grey = (c @ [0.3, 0.55, 0.15])[:, None]
    return (grey + (c - grey) * 1.12).clip(0, 1)


def fallback(p, n):
    """Short golden fur for what the picture does not show."""
    x, y, z = p.T
    hair = lion.fur(p, n)
    c = np.tile(TAN, (len(p), 1)) * (1 + 0.55 * hair + 0.25 * (noise(p, 6) - 0.5))[:, None]
    mix(c, SHADE, smooth(0.55, 0.75, noise(p * [1, 0.7, 1], 11)) * 0.3)
    mix(c, CREAM * (0.95 + 0.4 * hair)[:, None], smooth(0.2, 0.8, -n[:, 1]) * smooth(0.3, 0.45, y) * 0.8)
    mix(c, CREAM * (1 + 0.45 * hair)[:, None], smooth(0.19, 0.12, y))
    for px, pz in PAWS.values():
        s = np.sign(pz)
        near = (np.abs(x - px) < 0.19) & (np.abs(z - pz) < 0.14) & (y < 0.12)
        for a, b in zip(TOES[:-1], TOES[1:]):
            gap = np.abs(z - pz - 1.05 * s * (a[0] + b[0]) / 2)
            mix(c, v(0.36, 0.20, 0.13), smooth(0.011, 0.002, gap) * near * smooth(px, px + 0.05, x) * smooth(0.112, 0.085, y) * 0.9)
    return c


def projected(p, n, base):
    """The picture on the side it shows, mirrored onto the other side; `base` elsewhere."""
    mirror = p[:, 2] < -0.02
    q, m = p.copy(), n.copy()
    q[mirror, 2] *= -1
    m[mirror, 2] *= -1
    colour, trust = seen(q, m)
    # The far legs are in the picture too: take them where the near side shows them.
    own, sure = seen(p, n)
    use = sure > trust
    colour[use], trust[use] = own[use], sure[use]
    c = base.copy()
    c += (colour - c) * trust[:, None]
    # Fine strands keep the coat crisp at game distance.
    c *= (1 + 0.42 * lion.fur(p, n, 1.15) + 0.34 * lion.fur(p, n, 0.55))[:, None]
    return c


# Torn patches of the target picture: centre, radii. Right side (+z) and left.
WOUNDS = [
    ((0.40, 0.73, 0.26), (0.095, 0.105, 0.11)), ((0.02, 0.84, 0.20), (0.030, 0.105, 0.09)), ((0.13, 0.82, 0.22), (0.028, 0.095, 0.09)),
    ((-0.50, 0.66, 0.26), (0.085, 0.080, 0.09)), ((0.45, 0.22, 0.28), (0.075, 0.040, 0.09)), ((0.40, 0.45, 0.33), (0.060, 0.085, 0.08)),
    ((0.34, 0.74, -0.27), (0.070, 0.100, 0.09)), ((-0.10, 0.82, -0.20), (0.075, 0.075, 0.09)), ((-0.52, 0.55, -0.26), (0.055, 0.070, 0.08)),
    ((-0.20, 0.905, 0.04), (0.060, 0.050, 0.045)),
]


def wounds(c, p):
    ragged = 1.0 * (noise(p, 30) - 0.5) + 0.6 * (noise(p, 75) - 0.5)
    for centre, radii in WOUNDS:
        d = np.linalg.norm((p - v(*centre)) / radii, axis=1) + ragged
        mix(c, v(0.33, 0.08, 0.04), smooth(1.35, 1.10, d) * 0.55)
        mix(c, v(0.66, 0.035, 0.03) * (0.62 + 0.75 * noise(p, 75))[:, None], smooth(1.04, 0.97, d))
        mix(c, v(0.27, 0.0, 0.01), smooth(0.55, 0.30, d + 0.6 * (noise(p, 55) - 0.5)) * 0.85)


def coat(p, n):
    x, y, z = p.T
    c = projected(p, n, fallback(p, n))
    hole = np.linalg.norm((p - v(0.467, 0.414, 0.319)) / [0.040, 0.048, 0.050], axis=1) + 0.45 * (noise(p, 70) - 0.5)
    mix(c, BLOOD, smooth(1.7, 1.2, hole) * 0.85)
    mix(c, v(0.07, 0.012, 0.01), smooth(0.95, 0.65, hole))
    # The pale fluffy chest faces down and away from the game's light: paint it lighter.
    bib = smooth(0.30, 0.46, x) * smooth(0.46, 0.58, y) * smooth(0.90, 0.78, y) * smooth(0.20, 0.10, np.abs(z)) * smooth(0.0, 0.5, n[:, 0])
    mix(c, v(0.99, 0.87, 0.70) * (1 + 0.6 * lion.fur(p, n, 0.8) + 0.55 * lion.fur(p, n, 0.4))[:, None], bib * 0.8)
    pale = smooth(0.74, 0.90, c @ [0.3, 0.55, 0.15]) * smooth(0.14, 0.20, y) * (1 - smooth(0.30, 0.46, x) * smooth(0.22, 0.12, np.abs(z)))
    mix(c, TAN * (1.05 + 0.5 * lion.fur(p, n))[:, None], pale * 0.85)
    wounds(c, p)
    # The gash on the shoulders: dark hole, wet torn rim.
    gash = np.linalg.norm((p - v(0.385, 1.025, 0.070)) / [0.120, 0.082, 0.075], axis=1) + 0.5 * (noise(p, 55) - 0.5)
    mix(c, BLOOD, smooth(1.35, 1.05, gash) * 0.9)
    mix(c, v(0.09, 0.02, 0.015), smooth(0.98, 0.75, gash))
    return grade(c)


def face(p, n):
    x, y, z = p.T
    w = np.abs(z)
    c = projected(p, n, fallback(p, n)) * (1 + 0.14 * smooth(0.74, 0.84, x))[:, None]
    m = np.column_stack([x, y, w])
    pad = np.linalg.norm((m - v(0.912, 0.897, 0.046)) / [0.060, 0.040, 0.050], axis=1)
    mix(c, v(0.93, 0.76, 0.56) * (1 + 0.35 * lion.fur(p, n, 1.6))[:, None], smooth(1.35, 0.75, pad) * 0.7)
    for k in range(3):
        for j in range(4):
            spot = v(0.950 - 0.022 * j, 0.912 - 0.014 * k, 0.030 + 0.014 * j)
            mix(c, v(0.22, 0.10, 0.06), smooth(0.0055, 0.002, np.linalg.norm(m - spot, axis=1)) * 0.8)
    # The cheek behind the mouth is golden fur, not the picture's gape.
    cheek = smooth(0.062, 0.095, w) * smooth(0.82, 0.78, x) * smooth(0.70, 0.74, x) * smooth(0.94, 0.90, y)
    mix(c, v(0.88, 0.62, 0.36) * (1 + 0.45 * lion.fur(p, n, 1.3))[:, None], cheek * 0.75)
    # Eye sockets: dark rim in a blood-red patch.
    eye = np.linalg.norm((m - v(0.832, 0.982, 0.088)) / [0.048, 0.032, 0.038], axis=1)
    mix(c, v(0.66, 0.12, 0.05), smooth(1.4, 1.0, eye) * 0.35)
    mix(c, v(0.14, 0.02, 0.015), smooth(1.05, 0.80, eye))
    nose = np.linalg.norm((m - v(0.958, 0.945, 0.0)) / [0.046, 0.040, 0.064], axis=1)
    mix(c, v(0.30, 0.11, 0.09) * (0.85 + 0.35 * noise(p, 150))[:, None], smooth(1.15, 0.85, nose))
    mix(c, v(0.06, 0.015, 0.012), smooth(1.3, 0.7, np.linalg.norm((m - v(0.954, 0.934, 0.026)) / [0.015, 0.009, 0.011], axis=1)))
    mix(c, v(0.14, 0.05, 0.035), smooth(0.007, 0.002, w) * (x > 0.92) * (y < 0.925))
    back = (np.linalg.norm((m - v(*EAR)) / [0.06, 0.075, 0.07], axis=1) < 1) & (y > 1.04)
    c[back] = (TAN * (1 + 0.5 * lion.fur(p, n))[:, None])[back]
    line = lambda a, b, r: smooth(r, r * 0.3, np.linalg.norm(m - v(*a) - np.clip((m - v(*a)) @ (v(*b) - v(*a)) / ((v(*b) - v(*a)) @ (v(*b) - v(*a))), 0, 1)[:, None] * (v(*b) - v(*a)), axis=1))
    mix(c, v(0.30, 0.10, 0.04), line((0.862, 1.000, 0.050), (0.800, 1.035, 0.105), 0.015) * 0.85)
    mix(c, v(0.95, 0.66, 0.30), line((0.858, 1.022, 0.045), (0.792, 1.060, 0.100), 0.014) * 0.6)
    mix(c, v(0.36, 0.17, 0.08), line((0.835, 0.972, 0.085), (0.925, 0.945, 0.040), 0.010) * 0.6)
    mix(c, v(0.13, 0.04, 0.035), smooth(0.014, 0.005, np.abs(y - 0.868)) * smooth(0.79, 0.84, x) * (w > 0.035))
    rim = np.linalg.norm((m - v(EAR[0] + 0.030, EAR[1], EAR[2])) / [0.05, 0.064, 0.056], axis=1)
    mix(c, v(0.93, 0.73, 0.48), smooth(0.32, 0.08, np.abs(rim - 0.95)) * smooth(0.0, 0.4, n[:, 0]) * (y > 1.0) * 0.8)
    ear = np.linalg.norm((m - v(EAR[0] + 0.034, EAR[1], EAR[2])) / [0.04, 0.060, 0.050], axis=1)
    mix(c, v(0.33, 0.14, 0.10) * (0.8 + 0.8 * noise(p * [1, 0.3, 1], 120))[:, None], smooth(1.1, 0.75, ear) * smooth(0.0, 0.4, n[:, 0]))
    # Dark gum line, red palate, black throat.
    inside = smooth(-0.25, -0.55, n[:, 1]) * (x > 0.70) * (y < 0.875)
    # Only what faces into the gape: the throat's outer side under the cheek is fur.
    throat = smooth(0.79, 0.72, x) * (y < 0.86) * (w < 0.085) * (y > 0.72) * smooth(0.2, 0.6, n[:, 0]) * (x > 0.68)
    mix(c, v(0.46, 0.06, 0.06) * (0.8 + 0.5 * noise(p * [1, 1, 0.3], 110))[:, None], np.maximum(inside, throat))
    mix(c, v(0.10, 0.01, 0.012), throat * smooth(0.79, 0.735, x))
    neck = smooth(0.74, 0.69, x) * smooth(0.90, 0.85, y) * smooth(0.075, 0.10, w)
    mix(c, v(0.86, 0.64, 0.42) * (1 + 0.45 * lion.fur(p, n, 1.3))[:, None], neck * 0.9)
    mix(c, v(0.20, 0.03, 0.03), smooth(0.012, 0.004, np.abs(y - 0.864)) * (x > 0.80) * (n[:, 1] < 0.2) * 0.8)
    fur_part = smooth(1.0, 1.5, nose) * smooth(1.05, 1.5, eye)
    gold = c * [1.20, 1.13, 0.98]
    mix(c, gold.clip(0, 1), fur_part * (1 - np.maximum(inside, throat)) * 0.85)
    return grade(c)


def chin(p, n):
    x, y, z = p.T
    base = np.tile(CREAM, (len(p), 1)) * (0.92 + 0.4 * lion.fur(p, n, 1.4))[:, None]
    c = projected(p, n, base)
    mix(c, CREAM * 1.08, smooth(0.2, -0.4, n[:, 1]) * 0.55)
    mix(c, BLOOD, smooth(0.55, 0.8, noise(p * [1, 0.45, 1], 42)) * smooth(0.70, 0.75, y) * 0.8)
    lip = np.maximum(smooth(0.772, 0.786, y), (np.linalg.norm((p - v(0.80, 0.795, 0)) / [0.112, 0.06, 0.058], axis=1) < 1) * 1.0)
    mix(c, v(0.16, 0.05, 0.06), smooth(0.014, 0.004, np.abs(y - 0.780)) * smooth(0.5, 0.0, n[:, 1]))
    mix(c, v(0.52, 0.10, 0.11) * (0.8 + 0.5 * noise(p, 90))[:, None], lip * smooth(-0.1, 0.4, n[:, 1]) * 0.6)
    return grade(c)


TONES = [(0.55, 0.30, 0.13), (0.68, 0.40, 0.17), (0.80, 0.50, 0.22), (0.90, 0.61, 0.29), (0.72, 0.52, 0.35), (0.86, 0.71, 0.55), (0.94, 0.85, 0.72), (0.30, 0.14, 0.06)]


def panels(size):
    """Short-hair panels for the tufts, and above them the flat swatches."""
    rows = round(size * STRIP)
    v_, u_ = np.mgrid[0:rows, 0:size]
    t = np.clip(((1 - (v_ + 0.5) / rows) / 0.8 - 0.03) / 0.94, 0, 1)
    across = (u_ + 0.5) / size * lion.HAIR
    index = np.minimum(across.astype(int), lion.HAIR - 1)
    a = np.clip((across - index - 0.06) / 0.88, 0, 1)
    spread = (a - 0.5) * (1 + 1.1 * t ** 3)
    q = np.column_stack([(spread * 14 + index * 40).ravel(), (t * 1.8).ravel(), np.full(t.size, 3.0)])
    light = 0.82 + 0.36 * noise(q, 1.0).reshape(t.shape) + 0.16 * t
    c = grade((np.array(TONES)[index] * light[..., None]).reshape(-1, 3)).reshape(*t.shape, 3)
    # gum, tongue, tooth, claw, eye, whisker
    flat = np.array([(0.45, 0.05, 0.06), (0.66, 0.13, 0.13), (0.86, 0.76, 0.56), (0.13, 0.06, 0.05), (1.0, 0.12, 0.07), (0.95, 0.90, 0.80), (0.66, 0.38, 0.17), (0, 0, 0)])
    top = (v_ + 0.5) / rows < 0.2
    c[top] = flat[np.minimum((u_ / size * 8).astype(int), 7)][top]
    return c


# --------------------------------------------------------------------------- fur, mouth, claws


def tufts(mesh, parts):
    """Short locks that break the outline where the target's fur stands out."""
    rng = np.random.default_rng(7)
    skin = [p for p in parts[0] if (p.hi - p.lo).max() > 0.09]
    core = lambda q: lion.field(q, skin)
    normal = lambda q: unit(np.array([(core((q + e)[None]) - core((q - e)[None]))[0] for e in np.eye(3) * 0.010]))

    def grow(start, ray, flow, length, width, lift=0.07, bone="mane"):
        reach = np.linspace(0.0, 0.45, 120)
        # None at the corner of the mouth: there they would take the dark gums' colour and hang as shards.
        hit = np.flatnonzero(core(start + ray * reach[:, None]) > 0)
        if not len(hit):
            return
        root = start + ray * reach[hit[0]]
        if root[0] > 0.50 and root[1] < 0.90:
            return
        out = normal(root)
        flow = unit(flow + rng.uniform(-0.15, 0.15, 3))
        flow = unit(unit(flow - out * (flow @ out)) + out * lift)
        out = unit(out - flow * (out @ flow))
        lock(mesh, root - out * 0.006, out, flow, length * rng.uniform(0.85, 1.2) * 0.8, width * rng.uniform(0.85, 1.15) * 0.58, 2, bone, 2, rng.uniform(-0.05, 0.05), 0.05, 0.02)

    # The chest's bib, three rows down between the forelegs.
    for y, half, count, length in ((0.72, 0.13, 6, 0.12), (0.63, 0.11, 5, 0.12), (0.56, 0.07, 3, 0.10)):
        for i in range(count):
            z = half * (2 * (i + 0.5 * rng.uniform(0.6, 1.4)) / count - 1)
            grow(v(0.45, y, z * 0.6), unit(v(1, 0, z * 2.6)), v(-0.15, -1, z), length, 0.055)
    for s in (-1, 1):
        # Crest of the neck and the line of the back.
        for i in range(7):
            x = 0.56 - 0.13 * i
            grow(v(x, 0.75, s * 0.03), unit(v(0.1 if i < 2 else 0, 1, s * 0.25)), v(-1, 0.02, s * 0.1), 0.085, 0.030, lift=0.06)
        # Elbows, haunches, belly.
        for i in range(3):
            grow(v(0.37, 0.47 - 0.07 * i, s * 0.25), unit(v(-1, 0, s * 0.2)), v(-0.5, -1, 0), 0.075, 0.035)
            grow(v(-0.50, 0.70 - 0.09 * i, s * 0.19), unit(v(-1, 0.1, s * 0.2)), v(-0.6, -1, 0), 0.085, 0.045, bone="body")
            grow(v(0.25 - 0.14 * i, 0.68, s * 0.05), unit(v(0, -1, s * 0.3)), v(-1, -0.25, 0), 0.085, 0.045, bone="body")
    for s in (-1, 1):
        # Cheek ruff, crown and rump: the outline the target wears.
        for i in range(4):
            y = 1.00 - 0.035 * i
            grow(v(0.69, y, s * 0.04), unit(v(-0.1, 0.1 - 0.12 * i, s)), v(-1, -0.45, s * 0.25), 0.085, 0.026, lift=0.05)
        for i in range(4):
            grow(v(0.70 - 0.04 * i, 0.98, s * 0.035), unit(v(0.1, 1, s * 0.35)), v(-1, 0.25, 0), 0.060, 0.024, lift=0.10)
        for i in range(5):
            a = 0.4 + 0.45 * i
            grow(v(-0.48, 0.70, s * 0.08), unit(v(-np.sin(a), np.cos(a), s * 0.45)), v(-1, -0.5, 0), 0.075, 0.035, lift=0.16, bone="body")
    for i in range(6):
        a = 2 * np.pi * i / 6
        out = v(0.25 * np.cos(a), np.cos(a), np.sin(a))
        lock(mesh, v(-1.07, 0.465, 0) + out * 0.025, unit(out), unit(v(-1, 0.3 + 0.3 * np.cos(a), 0.34 * np.sin(a))), 0.12, 0.06, 7, "tail", 2, 0.05, 0.14, -0.1)


def mouth(mesh):
    for s in (-1, 1):
        peg(mesh, (0.910, 0.868, s * 0.048), (0.917, 0.812, s * 0.046), 0.0135, 2, "head", 5, (0.003, 0, 0))
        peg(mesh, (0.894, 0.776, s * 0.040), (0.897, 0.820, s * 0.041), 0.0100, 2, "jaw", 5, (0.003, 0, 0))
        for x, z in ((0.928, 0.028),):
            peg(mesh, (x, 0.864, s * z), (x + 0.001, 0.840, s * z), 0.0068, 2, "head", 4)
        for x, z in ((0.906, 0.020),):
            peg(mesh, (x, 0.778, s * z), (x + 0.001, 0.800, s * z), 0.0058, 2, "jaw", 4)
        for x, z, r in ((0.848, 0.072, 0.0075),):
            peg(mesh, (x, 0.862, s * z), (x, 0.832, s * z), r, 2, "head", 4)
        # Whiskers.
        for y, x, rise, long in ((0.905, 0.905, 0.035, 0.10), (0.888, 0.915, 0.002, 0.115), (0.875, 0.895, -0.032, 0.095), (0.915, 0.880, 0.055, 0.085)):
            peg(mesh, (x, y, s * 0.075), (x - 0.035, y + rise - 0.015, s * (0.075 + long)), 0.0014, 5, "head", 3, (0.022, 0.012, 0))
    # Strings of blood from the lip.
    for x, z, long, bone in ((0.920, 0.040, 0.085, "jaw"), (0.885, 0.058, 0.110, "jaw"), (0.915, -0.030, 0.060, "jaw"), (0.905, 0.056, 0.045, "head")):
        y = 0.752 if bone == "jaw" else 0.866
        peg(mesh, (x, y, z), (x + 0.002, y - long * 0.8, z * 1.02), 0.0085, 0, bone, 4)
    # Tongue: a broad arched slab in the jaw, its tip over the lip.
    rings = [(0.71, 0.786, 0.048, 0.013), (0.80, 0.790, 0.044, 0.016), (0.868, 0.792, 0.035, 0.014)]
    points = [(x, y + h * np.cos(a), w * np.sin(a)) for x, y, w, h in rings for a in np.linspace(-np.pi / 2, np.pi / 2, 4)] + [(0.908, 0.778, 0)]
    tris = [t for k in range(2) for i in range(3) for t in ((4 * k + i, 4 * k + i + 5, 4 * k + i + 1), (4 * k + i, 4 * k + i + 4, 4 * k + i + 5))]
    tris += [(8 + i, 12, 9 + i) for i in range(3)]
    p = np.array(points)
    tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]])[1] > 0 else t[::-1] for t in tris]
    mesh.add(points, tris, "peg", "jaw", unit(p - v(0.79, 0.74, 0)), [[swatch(1)] * 3] * len(tris))


def fangs(mesh):
    for s in (-1, 1):
        peg(mesh, (0.902, 0.874, s * 0.050), (0.912, 0.822, s * 0.048), 0.017, 2, "head", 3)
        peg(mesh, (0.882, 0.766, s * 0.040), (0.890, 0.812, s * 0.042), 0.014, 2, "jaw", 3)


def far_ears(mesh):
    """The reduction eats the ears: give the far tiers a four-sided point of their own."""
    for s in (-1, 1):
        peg(mesh, (EAR[0], EAR[1] - 0.035, s * (EAR[2] - 0.015)), (EAR[0] - 0.01, EAR[1] + 0.082, s * (EAR[2] + 0.030)), 0.062, 6, "head", 4)


def claws(mesh):
    for name, (x, z) in PAWS.items():
        for dz, dx, _ in TOES:
            at = z + dz * 1.05 * np.sign(z)
            peg(mesh, (x + 0.102 + dx, 0.062, at), (x + 0.140 + dx, 0.008, at), 0.0190, 3, "paw" + name, 5, (0.010, 0.012, 0))


# --------------------------------------------------------------------------- assembly


def eyes(mesh, lod):
    """Flat glowing hexagons facing out of the sockets, as in the picture."""
    r = (0.022, 0.026, 0.030)[lod]
    for s in (-1, 1):
        axis = unit(v(0.78, 0.08, s * 0.62))
        a = unit(np.cross(axis, v(0, 1, 0)))
        b = np.cross(a, axis)
        c = v(0.828, 0.982, s * (0.085, 0.090, 0.094)[lod])
        points = [c + axis * 0.020] + [c + axis * 0.008 + (a * np.cos(q) + b * np.sin(q)) * r for q in np.arange(6) * np.pi / 3]
        points += [c - axis * 0.012 + (a * np.cos(q) + b * np.sin(q)) * r * 0.9 for q in np.arange(6) * np.pi / 3]
        tris = []
        for i in range(6):
            j = (i + 1) % 6
            tris += [(0, 1 + i, 1 + j), (1 + i, 7 + i, 7 + j), (1 + i, 7 + j, 1 + j)]
        p = np.array(points)
        if lod:
            tris = tris[::3]  # the far tiers need only the glowing face
        tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ (p[list(t)].mean(0) - c) > 0 else t[::-1] for t in tris]
        mesh.add(points, tris, "eye", "head", unit(p - c + axis * 0.02), [[swatch(4)] * 3] * len(tris))


LION_UNWRAP = lion.unwrap
points_bone = lambda mesh: np.array(mesh.bone)


def unwrap(mesh, size):
    """Every tuft wears the atlas colour of the fur under its root: it breaks the outline without a patch of its own."""
    uv = LION_UNWRAP(mesh, size)
    faces, points, mats = np.array(mesh.f), np.array(mesh.v), np.array(mesh.mat)
    tuft = np.flatnonzero((mats[faces[:, 0]] == "lock") & (points_bone(mesh)[faces[:, 0]] != "tail"))
    skin = np.flatnonzero(np.isin(mats[faces[:, 0]], ("coat", "face")))
    if len(tuft):
        share = np.array([(2, 1, 1), (1, 2, 1), (1, 1, 2)]) / 4
        spots = np.einsum("kj,fjc->fkc", share, points[faces[skin]]).reshape(-1, 3)
        places = np.einsum("kj,fjc->fkc", share, uv[skin]).reshape(-1, 2)
        near = cKDTree(spots).query(points[faces[tuft]].mean(1))[1]
        uv[tuft] = places[near][:, None]
        # And it is lit as the skin is, not as a shard of its own.
        normals = np.array(mesh.n)
        body_points = np.unique(faces[skin])
        verts = np.unique(faces[tuft])
        under = body_points[cKDTree(points[body_points]).query(points[verts])[1]]
        for at, source in zip(verts, under):
            mesh.n[at] = normals[source]
    return uv


LION_WEIGHTS = lion.weights


def bend_head(mesh):
    p, bones = np.array(mesh.v), np.array(mesh.bone)
    head = np.isin(bones, ("head", "jaw"))
    x, y, z = p.T.copy()
    front = smooth(0.73, 0.88, x) * head
    wide = 1 + 0.22 * front
    p[:, 2] = z * wide
    p[:, 1] = y + (y - 0.90) * 0.10 * front
    p[:, 0] = x + 0.34 * np.maximum(x - 0.74, 0) * head
    lump = lambda zc, r: np.exp(-(((x - 0.835) / 0.045) ** 2 + ((y - 1.030) / 0.032) ** 2 + ((np.abs(z) - zc) / r) ** 2)) * head
    # Low over the nose, high at the temples: she scowls.
    p[:, 1] += -0.030 * lump(0.040, 0.034) + 0.018 * lump(0.120, 0.040)
    mesh.v = [row for row in p]


def weights(mesh, names, body_count):
    """The short tufts move with the skin under them, so no leg or neck leaves them behind."""
    index, value = LION_WEIGHTS(mesh, names, body_count)
    bend_head(mesh)
    points, mats, bones = np.array(mesh.v), np.array(mesh.mat), np.array(mesh.bone)
    tuft = np.flatnonzero((mats == "lock") & (bones != "tail") & (bones != "head"))
    skin = np.flatnonzero(np.isin(mats[:body_count], ("coat", "face")))
    under = skin[cKDTree(points[skin]).query(points[tuft])[1]]
    index[tuft], value[tuft] = index[under], value[under]
    return index, value


def build(lod):
    mesh = lion.Mesh()
    near = body()
    parts = far_parts(near) if lod else near
    for part, count, bone, shape in ((parts, lion.BODY[lod], "body", "coat"), (lower_jaw(), lion.JAW[lod], "jaw", "chin")):
        fine = lion.surface(part, (0.022 if lod else 0.0075) if bone == "body" else 0.006)
        focus = lion.FOCUS if not lod else [((0.84, 0.93, 0), 0.2, (1.7, 2.4)[lod - 1])] + lion.FOCUS[3:]
        points, faces = lion.reduce(*fine, count, focus)
        faces = lion.outward(points, faces)[1]
        if lod == 2 and bone == "jaw":
            # The reduction leaves one splinter of a jaw: give the farthest tier a solid wedge.
            points, faces = wedge((0.66, 0.772, 0.070), (0.905, 0.755, 0.046), 0.045)
        normals = lion.facets(points, faces) if lod == 2 else lion.gradient(points, part)
        if bone == "body":
            c = points[faces].mean(1)
            skin = (c[:, 0] > 0.655) & (c[:, 1] > 0.70) | (np.linalg.norm((np.abs(c) - v(*EAR)) / [0.06, 0.095, 0.085], axis=1) < 1)
            for rows, name in ((~skin, "coat"), (skin, "face")):
                used, tris = np.unique(faces[rows], return_inverse=True)
                mesh.add(points[used], tris.reshape(-1, 3), name, "body", normals[used])
            skinned = len(mesh.v)
        else:
            mesh.add(points, faces, shape, bone, normals)
    if not lod:
        # What the picture's camera sees of the sculpt itself decides where its colours may land.
        xy, depth, _ = project(CAMERA, np.array(mesh.v))
        DEPTH["z"] = zbuffer(xy, depth, np.array(mesh.f), W, H)
        DEPTH["xy"] = xy
    eyes(mesh, lod)
    if lod == 1:
        far_ears(mesh)
        fangs(mesh)
    if not lod:
        mouth(mesh)
        claws(mesh)
        before = len(mesh.f)
        tufts(mesh, parts)
        print("tufts", len(mesh.f) - before)
    print("lod", lod, "triangles", len(mesh.f))
    return mesh, skinned


def wedge(back, tip, deep):
    (x0, y0, w0), (x1, y1, w1) = back, tip
    p = np.array([(x, y + h, s * w) for x, y, w, h0 in ((x0, y0, w0, deep), (x1, y1, w1, deep * 0.7)) for h, s in ((0.014, -1), (0.014, 1), (-h0, 1), (-h0, -1))])
    quads = ((0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0))
    tris = [t for a, b, c, d in quads for t in ((a, b, c), (a, c, d))]
    centre = p.mean(0)
    tris = [t if np.cross(p[t[1]] - p[t[0]], p[t[2]] - p[t[0]]) @ (p[list(t)].mean(0) - centre) > 0 else t[::-1] for t in tris]
    return p, np.array(tris)


def overlay(path):
    """The sculpt's outline over the picture, for fitting."""
    mesh, _ = build(0)
    xy, depth, _ = project(CAMERA, np.array(mesh.v))
    cover = zbuffer(xy, depth, np.array(mesh.f), W, H) < 1e8
    out = PICTURE.copy()
    edge = cover ^ (gaussian_filter(cover.astype(float), 2) > 0.85)
    out[cover] = out[cover] * 0.55 + np.array([0.1, 0.9, 0.9]) * 0.45
    out[edge] = [1, 1, 1]
    Image.fromarray((out * 255).astype(np.uint8)).resize((W // 2, H // 2)).save(path)


lion.unwrap, lion.weights = unwrap, weights
lion.body, lion.lower_jaw, lion.build, lion.coat, lion.face, lion.chin, lion.panels = body, lower_jaw, build, coat, face, chin, panels
lion.in_mane = lambda p: np.zeros(len(p), bool)

if __name__ == "__main__":
    if sys.argv[1] == "--overlay":
        overlay(sys.argv[2])
    else:
        lion.main(*sys.argv[1:])
