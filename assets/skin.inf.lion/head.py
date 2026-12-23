"""The infected lion's modelled face: skull and muzzle, a lower jaw on the jaw bone with a real mouth, teeth,
nose and ears. paint.py cuts the scan's closed snout away and sets this in its place.

Game space: x forward, y up, z to the lion's right. Each part owns a panel in the bottom strip of the atlas.
"""

import numpy as np

STRIP = 0.25  # share of the atlas height, at the bottom, that holds the face panels
# u0, v0, width, height of each panel in uv space (v up, 0 at the bottom of the atlas).
PANELS = {
    "skull": (0.0, 0.0, 0.46, STRIP),
    "lock": (0.46, 0.0, 0.10, STRIP),
    "jaw": (0.56, 0.0, 0.24, STRIP),
    "ear": (0.80, 0.0, 0.10, STRIP),
    "tongue": (0.90, 0.0, 0.10, 0.12),
    "gum": (0.90, 0.12, 0.05, 0.05),
    "tooth": (0.95, 0.12, 0.05, 0.05),
    "nose": (0.90, 0.17, 0.05, 0.05),
}
EYES = [(0.838, 0.968, -0.074), (0.838, 0.968, 0.074)]

# x, top, bottom, half width of the upper face, back to front.
SKULL = [
    (0.56, 1.080, 0.73, 0.215),
    (0.69, 1.105, 0.79, 0.188),
    (0.78, 1.070, 0.832, 0.156),
    (0.825, 1.030, 0.842, 0.128),
        (0.895, 0.952, 0.838, 0.094),
    (0.935, 0.940, 0.848, 0.074),
    (0.952, 0.918, 0.868, 0.040),
]
JAW = [
    (0.59, 0.840, 0.610, 0.150),
    (0.71, 0.774, 0.645, 0.112),
    (0.80, 0.752, 0.657, 0.078),
    (0.86, 0.750, 0.668, 0.064),
    (0.892, 0.744, 0.692, 0.042),
]


class Mesh:
    def __init__(self):
        self.points, self.faces, self.uv, self.owner, self.part = [], [], [], [], []

    def add(self, points, tris, uvs, bone, part, inside):
        """Triangles wound to face away from `inside` (a point, or a function of the face centre)."""
        u0, v0, w, h = PANELS[part]
        base = len(self.points)
        self.points += [np.asarray(p, float) for p in points]
        self.owner += [bone] * len(points) if isinstance(bone, str) else list(bone)
        for tri, coords in zip(tris, uvs):
            a, b, c = (np.asarray(points[i], float) for i in tri)
            centre = (a + b + c) / 3
            core = inside(centre) if callable(inside) else np.asarray(inside, float)
            order = [0, 1, 2] if np.cross(b - a, c - a) @ (centre - core) >= 0 else [0, 2, 1]
            self.faces.append([base + tri[k] for k in order])
            self.uv.append([(u0 + (0.02 + 0.96 * coords[k][0]) * w, v0 + (0.02 + 0.96 * coords[k][1]) * h) for k in order])
            self.part.append(part)

    def loft(self, rings, bone, part, inside, caps=(False, True)):
        """Join rings of equal size; uv runs round the ring (u) and along the loft (v)."""
        n, m = len(rings[0]), len(rings)
        points = [p for ring in rings for p in ring]
        tris, uvs = [], []
        for k in range(m - 1):
            for i in range(n):
                j = (i + 1) % n
                a, b, c, d = k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i
                u, u1 = i / n, (i + 1) / n
                v, v1 = k / m, (k + 1) / m
                tris += [(a, b, c), (a, c, d)]
                uvs += [[(u, v), (u1, v), (u1, v1)], [(u, v), (u1, v1), (u, v1)]]
        for end, on in zip((0, m - 1), caps):
            if not on:
                continue
            points.append(np.mean(rings[end], axis=0))
            centre = len(points) - 1
            v = 1.0 if end else 0.0
            for i in range(n):
                tris.append((end * n + i, end * n + (i + 1) % n, centre))
                uvs.append([(i / n, v * (m - 1) / m), ((i + 1) / n, v * (m - 1) / m), ((i + 0.5) / n, v)])
        self.add(points, tris, uvs, bone, part, inside)

    def cone(self, base, tip, radius, sides, bone, part, curve=(0, 0, 0)):
        base, tip = np.array(base, float), np.array(tip, float)
        axis = tip - base
        side = np.cross(axis, [1.0, 0.1, 0.0])
        side /= np.linalg.norm(side)
        other = np.cross(axis, side)
        other /= np.linalg.norm(other)
        ring = lambda c, r: [c + r * (side * np.cos(a) + other * np.sin(a)) for a in np.arange(sides) * 2 * np.pi / sides]
        inside = lambda q: base + axis * np.clip((q - base) @ axis / (axis @ axis), 0, 1)
        points = ring(base, radius)
        tris, uvs = [], []
        if any(curve):
            points += ring(base + axis * 0.55 + np.array(curve, float), radius * 0.66)
            for i in range(sides):
                j = (i + 1) % sides
                tris += [(i, j, sides + j), (i, sides + j, sides + i)]
        start = len(points) - sides
        points.append(tip)
        tris += [(start + i, start + (i + 1) % sides, len(points) - 1) for i in range(sides)]
        uvs = [[((i % 4) / 4, 0), ((i % 4 + 1) / 4, 0), ((i % 4 + 0.5) / 4, 1)] for i in range(len(tris))]
        self.add(points, tris, uvs, bone, part, inside)

    def lock(self, root, out, flow, length, width, bone):
        """A curved tapered lock of mane lying on the surface."""
        side = np.cross(out, flow)
        side /= np.linalg.norm(side)

        def ring(c, w):
            return [c + side * w / 2, c + out * w * 0.16, c - side * w / 2]

        mid = root + flow * length * 0.52 + out * length * 0.09 + side * length * 0.09
        tip = root + flow * length + out * length * 0.03 - side * length * 0.05
        points = ring(root - out * 0.028, width) + ring(mid, width * 0.66) + [tip]
        tris, uvs = [], []
        for i in range(3):
            j = (i + 1) % 3
            u, u1 = i / 3, (i + 1) / 3
            tris += [(i, j, 3 + j), (i, 3 + j, 3 + i), (3 + i, 3 + j, 6)]
            uvs += [[(u, 0), (u1, 0), (u1, 0.55)], [(u, 0), (u1, 0.55), (u, 0.55)], [(u, 0.55), (u1, 0.55), ((u + u1) / 2, 1)]]
        self.add(points, tris, uvs, bone, "lock", lambda q: root + flow * np.clip((q - root) @ flow, 0, length) - out * 0.05)


def section(x, top, bottom, width, n, shape, mouth_side):
    """One cross section; angle 0 is the top, running towards +z. `mouth_side` flattens the edge of the mouth."""
    a = np.arange(n) * 2 * np.pi / n
    s, c = np.sin(a), np.cos(a)
    mid, half = (top + bottom) / 2, (top - bottom) / 2
    y = mid + half * np.sign(c) * np.abs(c) ** (0.7 if mouth_side < 0 else 0.85)
    z = width * np.sign(s) * np.abs(s) ** 0.8
    xs = np.full(n, float(x))
    return shape(np.column_stack([xs, y, z]), a)


def skull_shape(p, a):
    x, y, z = p.T
    # A heavy brow over each eye, a bridge down to the nose, full whisker pads and a dipped mouth roof.
    brow = np.exp(-(((x - 0.822) / 0.035) ** 2 + ((np.abs(z) - 0.075) / 0.05) ** 2 + ((y - 1.015) / 0.035) ** 2))
    pad = np.exp(-(((x - 0.895) / 0.04) ** 2 + ((np.abs(z) - 0.055) / 0.035) ** 2 + ((y - 0.875) / 0.04) ** 2))
    socket = np.exp(-(((x - 0.838) / 0.03) ** 2 + ((np.abs(z) - 0.074) / 0.034) ** 2 + ((y - 0.968) / 0.03) ** 2))
    p = p.copy()
    p[:, 0] += 0.02 * brow - 0.012 * socket
    p[:, 1] += 0.014 * brow - 0.012 * pad * (y < 0.875)
    p[:, 2] += np.sign(z) * 0.016 * pad
    under = np.clip(-np.cos(a) - 0.6, 0, 1) / 0.4
    p[:, 1] += 0.022 * under * ((x > 0.68) & (x < 0.93))
    return p


def jaw_shape(p, a):
    p = p.copy()
    over = np.clip(np.cos(a) - 0.55, 0, 1) / 0.45
    p[:, 1] -= 0.026 * over * ((p[:, 0] > 0.66) & (p[:, 0] < 0.88))
    return p


# (point on the model, pixel of the target picture); the near side is +z and both halves read it.
LANDMARKS = [
    ((0.838, 0.968, 0.074), (830, 368)),
    ((0.968, 0.918, 0.0), (978, 418)),
    ((0.935, 0.945, 0.0), (950, 398)),
    ((0.86, 0.99, 0.0), (905, 350)),
    ((0.79, 1.07, 0.0), (870, 280)),
    ((0.72, 1.085, 0.12), (740, 290)),
    ((0.95, 0.862, 0.0), (955, 505)),
    ((0.90, 0.862, 0.085), (855, 488)),
    ((0.77, 0.845, 0.14), (822, 505)),
    ((0.70, 0.93, 0.17), (750, 420)),
    ((0.892, 0.744, 0.0), (935, 612)),
    ((0.87, 0.668, 0.0), (925, 690)),
    ((0.80, 0.74, 0.085), (850, 610)),
    ((0.66, 0.73, 0.11), (810, 570)),
]


def pictured(p):
    """Picture pixels for points of the face: an affine fit of the landmarks, bent through each of them."""
    at = np.array([a for a, _ in LANDMARKS])
    to = np.array([b for _, b in LANDMARKS], float)
    n = len(at)
    kernel = lambda q: np.linalg.norm(q[:, None] - at[None], axis=2)
    plane = np.column_stack([np.ones(n), at])
    system = np.block([[kernel(at) - np.eye(n) * 0.012, plane], [plane.T, np.zeros((4, 4))]])
    weights = np.linalg.solve(system, np.concatenate([to, np.zeros((4, 2))]))
    q = p * [1, 1, 0] + np.abs(p) * [0, 0, 1]
    return np.concatenate([kernel(q), np.ones((len(q), 1)), q], 1) @ weights


def build():
    m = Mesh()
    core = lambda table: (lambda q: np.array([np.clip(q[0], table[0][0], table[-1][0] - 0.02), np.interp(q[0], [r[0] for r in table], [(r[1] + r[2]) / 2 for r in table]), 0]))
    m.loft([section(x, t, b, w * 1.09, 18, skull_shape, 1) for x, t, b, w in SKULL], "head", "skull", core(SKULL))
    m.loft([section(x, t, b, w * 1.1, 12, jaw_shape, -1) for x, t, b, w in JAW], "jaw", "jaw", core(JAW), caps=(True, True))
    # Throat: the dark back of the mouth.
    ring = [np.array([0.70, 0.80 + 0.055 * np.cos(a), 0.1 * np.sin(a)]) for a in np.arange(10) * 2 * np.pi / 10]
    m.add(ring + [np.array([0.69, 0.80, 0])], [(i, (i + 1) % 10, 10) for i in range(10)], [[(i / 10, 0), ((i + 1) / 10, 0), ((i + 0.5) / 10, 0.45)] for i in range(10)], "head", "gum", (0, 0.8, 0))
    # Tongue, a flat tapered slab lying in the jaw with its tip over the front teeth.
    tongue = []
    for x, y, w, h in [(0.70, 0.768, 0.062, 0.015), (0.78, 0.757, 0.056, 0.015), (0.84, 0.750, 0.043, 0.012), (0.876, 0.760, 0.020, 0.006)]:
        tongue.append([np.array([x, y + h * np.cos(a), w * np.sin(a)]) for a in np.arange(8) * 2 * np.pi / 8])
    m.loft(tongue, "jaw", "tongue", lambda q: np.array([q[0], 0.752, q[2] * 0.3]))
    # Nose leather.
    nose = [[np.array([x, 0.922 + h * np.cos(a), w * np.sin(a) * (1 + 0.25 * np.cos(a))]) for a in np.arange(8) * 2 * np.pi / 8] for x, w, h in [(0.925, 0.040, 0.027), (0.955, 0.034, 0.022), (0.968, 0.014, 0.010)]]
    m.loft(nose, "head", "nose", (0.93, 0.92, 0))
    for s in (-1, 1):
        # Fangs, then the small front teeth.
        m.cone((0.908, 0.866, s * 0.056), (0.928, 0.793, s * 0.055), 0.022, 6, "head", "tooth", (0.008, 0, 0))
        m.cone((0.868, 0.730, s * 0.048), (0.882, 0.794, s * 0.050), 0.018, 6, "jaw", "tooth", (0.006, 0, 0))
        for x, z in ((0.935, 0.013), (0.928, 0.034)):
            m.cone((x, 0.856, s * z), (x + 0.002, 0.833, s * z), 0.0105, 4, "head", "tooth")
        for x, z in ((0.884, 0.012), (0.880, 0.031)):
            m.cone((x, 0.736, s * z), (x + 0.002, 0.759, s * z), 0.0095, 4, "jaw", "tooth")
        m.cone((0.82, 0.856, s * 0.090), (0.822, 0.826, s * 0.088), 0.012, 4, "head", "tooth")
        m.cone((0.80, 0.736, s * 0.074), (0.802, 0.765, s * 0.072), 0.011, 4, "jaw", "tooth")
        # Round ears standing out of the mane: a shallow cup.
        centre = np.array([0.70, 1.12, s * 0.20])
        face = np.array([0.82, 0.22, s * 0.52])
        face /= np.linalg.norm(face)
        right = np.cross([0, 1, 0], face)
        right /= np.linalg.norm(right)
        up = np.cross(face, right)
        rings = []
        for r, depth in ((0.082, -0.03), (0.072, 0.012), (0.046, 0.020), (0.022, 0.006)):
            rings.append([centre + face * depth + (right * np.cos(a) + up * np.sin(a)) * r for a in np.arange(10) * 2 * np.pi / 10])
        m.loft(rings, "head", "ear", centre - face * 0.06)
    return m


def noise(p, seed=0.0):
    x, y, z = (p + seed).T
    n = np.sin(x * 1.7 + 1.9 * np.sin(y * 1.3 + z)) + np.sin(y * 2.3 + 1.6 * np.sin(z * 1.9 + x))
    return (n + np.sin(z * 2.9 + 1.4 * np.sin(x * 2.1 + y))) / 3


def mix(c, colour, amount):
    return c + (np.array(colour) - c) * np.clip(amount, 0, 1)[:, None]


def band(d, soft):
    return np.clip(1 - d / soft, 0, 1)


def segment(p, a, b):
    a, b = np.array(a), np.array(b)
    t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None]
    return np.linalg.norm(p - a - t * (b - a), axis=1)


def colour(part, p):
    """The face's painting, as a function of the surface point."""
    x, y, z = p.T
    w = np.abs(z)
    mirrored = np.column_stack([x, y, w])
    grain = noise(p * [60, 150, 150], 3) * 0.55 + noise(p * [160, 300, 300], 1) * 0.45
    tan, cream, dark = (0.73, 0.47, 0.24), (0.93, 0.85, 0.72), (0.09, 0.03, 0.02)
    red, blood = (0.58, 0.06, 0.06), (0.42, 0.015, 0.01)
    c = np.tile(tan, (len(p), 1)) * (1 + 0.2 * grain + 0.1 * noise(p * 22, 6))[:, None]
    if part == "skull":
        c = mix(c, (0.90, 0.68, 0.40), band(np.abs(y - 1.04) - 0.01, 0.04) * 0.7)
        # Darker nose bridge and furrowed brow.
        c = mix(c, (0.46, 0.25, 0.12), band(w, 0.045) * band(np.abs(y - 0.97) - 0.02, 0.03) * 0.7)
        for a, b in (((0.83, 1.02, 0.008), (0.79, 1.07, 0.022)), ((0.825, 1.01, 0.05), (0.80, 1.055, 0.09)), ((0.875, 0.958, 0.012), (0.90, 0.948, 0.04))):
            c = mix(c, (0.34, 0.15, 0.07), band(segment(mirrored, a, b), 0.009))
        # Cream muzzle pads, whisker rows and whiskers.
        muzzle = band(1 - 1.6 * np.clip((x - 0.84) / 0.04, 0, 1), 1) * band(y - 0.915 + 0.25 * np.maximum(w - 0.06, 0), 0.02)
        c = mix(c, cream, muzzle * (0.95 + 0.1 * grain))
        for k, level in enumerate((0.892, 0.874, 0.857)):
            for spot in range(5):
                at = (0.945 - spot * 0.014 - k * 0.003, level - spot * 0.003, 0.028 + spot * 0.014)
                c = mix(c, (0.25, 0.11, 0.08), band(np.linalg.norm(mirrored - at, axis=1) - 0.0032, 0.003))
        for k, (a, b) in enumerate((((0.915, 0.885, 0.07), (0.80, 0.90, 0.15)), ((0.915, 0.87, 0.07), (0.80, 0.855, 0.15)), ((0.905, 0.862, 0.065), (0.81, 0.825, 0.13)))):
            c = mix(c, (0.97, 0.94, 0.88), band(segment(mirrored, a, b) - 0.0016, 0.0025) * 0.85)
        c = mix(c, dark, band(segment(mirrored, (0.957, 0.902, 0.0), (0.953, 0.872, 0.0)) - 0.002, 0.004))
        # Black eye rims, the glow around them and the blood running down.
        eye = np.sqrt(((x - 0.838) / 1.3) ** 2 + (y - 0.968 - 0.35 * (w - 0.074)) ** 2 * 2.0 + (w - 0.074) ** 2)
        c = mix(c, (0.72, 0.1, 0.05), band(eye - 0.038, 0.022) * 0.7)
        c = mix(c, dark, band(eye - 0.036, 0.007))
        c = mix(c, dark, band(segment(mirrored, (0.85, 0.965, 0.045), (0.875, 0.935, 0.025)) - 0.004, 0.006))
        streak = segment(p, (0.845, 0.945, -0.072), (0.87, 0.875, -0.083)) + 0.006 * noise(p * 90, 2)
        c = mix(c, blood, band(streak - 0.007, 0.006))
        c = mix(c, blood, band(segment(p, (0.87, 0.875, -0.083), (0.90, 0.845, -0.078)) - 0.004, 0.006))
        # Lip line, bloody gum, then the dark roof of the mouth.
        lip = 0.862 - 0.02 * np.clip((0.90 - x) / 0.1, 0, 1)
        c = mix(c, blood, band(y - lip - 0.012, 0.01) * np.clip(0.4 + 1.5 * noise(p * 45, 4), 0, 1) * (x > 0.72))
        c = mix(c, dark, band(y - lip, 0.006) * (x > 0.7))
        roof = (y < lip - 0.004) & (x > 0.66)
        c[roof] = np.array((0.36, 0.035, 0.05)) * (1 + 0.25 * noise(p[roof] * [20, 20, 110], 5))[:, None]
    elif part == "jaw":
        c = mix(c, cream, band(0.86 - x, 0.09) * (0.9 + 0.1 * grain))
        lip = 0.748 + 0.035 * np.clip((0.80 - x) / 0.14, 0, 1)
        c = mix(c, blood, band(lip - 0.04 - y, 0.022) * np.clip(0.6 + 1.6 * noise(p * 40, 7), 0, 1))
        c = mix(c, blood, band(segment(p, (0.89, 0.73, 0.025), (0.87, 0.66, 0.03)) - 0.006, 0.008))
        c = mix(c, dark, band(lip - 0.018 - y, 0.007))
        floor = (y > lip - 0.012) & (x < 0.90)
        c[floor] = np.array((0.42, 0.04, 0.06)) * (1 + 0.2 * noise(p[floor] * 70, 5))[:, None]
    elif part == "ear":
        face = np.array([0.82, 0.22, 0.52]) / np.linalg.norm([0.82, 0.22, 0.52])
        d = mirrored - (0.70, 1.12, 0.20)
        r = np.linalg.norm(d - (d @ face)[:, None] * face, axis=1)
        c = mix(c, (0.55, 0.30, 0.15), band(r - 0.062, 0.012))
        c = mix(c, (0.40, 0.17, 0.11), band(r - 0.034, 0.022))
        c = mix(c, (0.80, 0.56, 0.34), band(np.abs(r - 0.07), 0.01) * 0.6)
    elif part == "tongue":
        c = np.tile(red, (len(p), 1)) * (1.15 + 0.14 * noise(p * 120, 2))[:, None]
        c = mix(c, (0.35, 0.02, 0.04), band(w - 0.003, 0.006))
        c = mix(c, (0.30, 0.02, 0.04), band(x - 0.70, 0.08))
    elif part == "lock":
        # Painted from the atlas by paint(), which carries the picture's strands here.
        pass
    elif part == "gum":
        c = np.tile((0.34, 0.03, 0.05), (len(p), 1)) * (0.45 + 0.55 * band(np.hypot(y - 0.79, w), 0.14) + 0.3 * noise(p * 60, 2))[:, None]
    elif part == "tooth":
        c = np.tile((0.95, 0.88, 0.68), (len(p), 1))
        root = np.minimum(np.abs(y - 0.857), np.abs(y - 0.733))
        c = mix(c, (0.62, 0.30, 0.18), band(root - 0.004, 0.02) * 0.8)
    elif part == "nose":
        c = np.tile((0.27, 0.07, 0.06), (len(p), 1)) * (1 + 0.25 * noise(p * 160, 1))[:, None]
        c = mix(c, dark, band(np.hypot(y - 0.918, w - 0.023) - 0.007, 0.006))
    return c.clip(0, 1)


def far(p, coat):
    """The far tiers keep the scan's head: paint the same face flat onto its front."""
    x, y, z = p.T
    w = np.abs(z)
    front = np.clip((x - 0.66) / 0.05, 0, 1) * band(w - 0.13, 0.03) * band(np.abs(y - 0.86) - 0.19, 0.03)
    c = mix(coat, (0.80, 0.52, 0.28), front)
    c = mix(c, (0.95, 0.86, 0.72), front * band(np.hypot(w / 1.3, y - 0.865) - 0.05, 0.015))
    c = mix(c, (0.20, 0.05, 0.04), front * band(np.hypot(w / 1.4, y - 0.915) - 0.018, 0.012))
    c = mix(c, (0.30, 0.02, 0.03), front * band(np.hypot(w / 1.3, y - 0.775) - 0.038, 0.012))
    c = mix(c, (0.93, 0.85, 0.66), front * band(np.hypot(w - 0.038, (y - 0.80) / 1.8) - 0.009, 0.008))
    return mix(c, (0.22, 0.04, 0.03), front * band(np.hypot(w - 0.074, y - 0.968) - 0.028, 0.015))
