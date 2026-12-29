"""The flamingo both casts share: one closed body loft, layered feather blades, a hooked bill and jointed legs.

Game metres, +X forward, +Y up, +Z the bird's right. Left and right share one atlas half (flamingo_atlas.py), so a
512 px tall map carries individual quills. No Blender import here: the atlas painter reads the same outline.
"""

from math import cos, pi, radians, sin, tau

import numpy as np

# Atlas rectangles in pixels of the 2048 x 1024 source: left, top, width, height.
ATLAS = (2048, 1024)
BODY = (0, 0, 2048, 330)
FEATHERS = (0, 330, 2048, 370)  # three columns and rows of blades
LEG = (0, 700, 900, 130)
TOE = (0, 830, 600, 194)
BILL = (900, 700, 610, 324)
JAW = (1510, 700, 250, 324)
EYE = (1770, 700, 278, 278)
BLADES = {
    name: i
    for i, name in enumerate(
        ["long", "covert", "worn", "short", "split", "pale", "black", "flight", "burnt"]
    )
}

# Dorsal and ventral outline of the body, bill socket excluded, with the half width of each section.
SECTIONS = np.array(
    [
        (-0.505, 0.985, -0.505, 0.975, 0.006),
        (-0.41, 1.020, -0.43, 0.930, 0.050),
        (-0.28, 1.052, -0.31, 0.845, 0.105),
        (-0.13, 1.070, -0.16, 0.755, 0.150),
        (-0.01, 1.072, -0.01, 0.705, 0.168),
        (0.07, 1.070, 0.13, 0.710, 0.166),
        (0.118, 1.078, 0.245, 0.765, 0.148),
        (0.14, 1.096, 0.312, 0.855, 0.120),
        (0.15, 1.125, 0.332, 0.950, 0.094),
        (0.157, 1.165, 0.320, 1.050, 0.074),
        (0.163, 1.218, 0.294, 1.150, 0.0615),
        (0.167, 1.285, 0.280, 1.250, 0.054),
        (0.179, 1.355, 0.284, 1.325, 0.052),
        (0.212, 1.425, 0.306, 1.372, 0.055),
        (0.268, 1.490, 0.350, 1.388, 0.064),
        (0.340, 1.548, 0.410, 1.370, 0.082),
        (0.425, 1.586, 0.470, 1.332, 0.102),
        (0.515, 1.598, 0.530, 1.308, 0.110),
        (0.595, 1.572, 0.590, 1.312, 0.099),
        (0.652, 1.520, 0.640, 1.335, 0.076),
        (0.690, 1.450, 0.675, 1.375, 0.046),
        (0.700, 1.420, 0.690, 1.405, 0.010),
    ]
)
# Bill spines: x, y, half depth, half width.
UPPER = [
    (0.560, 1.420, 0.088, 0.070),
    (0.640, 1.382, 0.098, 0.076),
    (0.705, 1.322, 0.099, 0.070),
    (0.748, 1.246, 0.092, 0.060),
    (0.762, 1.166, 0.080, 0.050),
    (0.742, 1.092, 0.058, 0.038),
    (0.704, 1.036, 0.032, 0.023),
    (0.668, 1.004, 0.004, 0.004),
]
LOWER = [
    (0.545, 1.352, 0.052, 0.062),
    (0.512, 1.282, 0.054, 0.058),
    (0.500, 1.212, 0.050, 0.053),
    (0.516, 1.150, 0.042, 0.046),
    (0.560, 1.103, 0.030, 0.035),
    (0.610, 1.080, 0.017, 0.022),
    (0.654, 1.072, 0.003, 0.004),
]
# The healthy bird keeps its bill shut and less hooked, the lower horn tucked under the upper one.
SHUT_UPPER = [
    (0.560, 1.425, 0.088, 0.070),
    (0.645, 1.385, 0.095, 0.074),
    (0.715, 1.325, 0.094, 0.068),
    (0.762, 1.250, 0.088, 0.060),
    (0.784, 1.175, 0.078, 0.052),
    (0.782, 1.105, 0.060, 0.042),
    (0.764, 1.045, 0.036, 0.027),
    (0.744, 1.008, 0.004, 0.004),
]
SHUT_LOWER = [
    (0.560, 1.350, 0.050, 0.060),
    (0.618, 1.302, 0.048, 0.060),
    (0.666, 1.243, 0.044, 0.055),
    (0.698, 1.178, 0.038, 0.047),
    (0.714, 1.115, 0.029, 0.037),
    (0.722, 1.065, 0.016, 0.023),
    (0.726, 1.035, 0.003, 0.004),
]
EYE_CENTRE = np.array([0.552, 1.464, 0.107])
EYE_AXIS = np.array([0.36, 0.05, 1.0])
LEG_RINGS = [
    (0.82, 0.056),
    (0.74, 0.050),
    (0.67, 0.036),
    (0.60, 0.026),
    (0.525, 0.0245),
    (0.497, 0.034),
    (0.470, 0.037),
    (0.443, 0.031),
    (0.415, 0.0235),
    (0.30, 0.0205),
    (0.17, 0.0205),
    (0.125, 0.025),
    (0.095, 0.032),
    (0.062, 0.034),
    (0.036, 0.041),
    (0.004, 0.040),
]
LEG_Z = 0.087
LEG_SPAN = 0.81


def outline(count):
    """Resample the sections evenly along the body and return them with the arc length."""
    mid = (SECTIONS[:, :2] + SECTIONS[:, 2:4]) / 2
    arc = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(mid, axis=0).T))])
    if count is None:
        return SECTIONS, arc
    # The small round skull needs closer rings than the trunk.
    t = np.linspace(0, 1, count)
    at = arc[-1] * (1 - (1 - t) ** 1.35)
    # A smooth interpolant keeps the throat round at every ring count.
    from_curve = np.stack([_catmull(arc, SECTIONS[:, k], at) for k in range(5)], 1)
    return from_curve, at


def _catmull(x, y, at):
    slope = np.gradient(y, x)
    i = np.clip(np.searchsorted(x, at, side="right") - 1, 0, len(x) - 2)
    h = x[i + 1] - x[i]
    t = (at - x[i]) / h
    return (
        (2 * t**3 - 3 * t**2 + 1) * y[i]
        + (t**3 - 2 * t**2 + t) * h * slope[i]
        + (3 * t**2 - 2 * t**3) * y[i + 1]
        + (t**3 - t**2) * h * slope[i + 1]
    )


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Mesh:
    """Triangles with corner UVs and at most two joints per vertex."""

    def __init__(self, atlas=ATLAS):
        self.verts, self.faces, self.uvs, self.weights = [], [], [], []
        self.size = atlas

    def vertex(self, point, weights):
        self.verts.append(tuple(float(v) for v in point))
        self.weights.append([(n, w) for n, w in weights if w > 1e-3])
        return len(self.verts) - 1

    def tri(self, a, b, c, uva, uvb, uvc, flip=False):
        if len({a, b, c}) < 3:
            return
        corners = [(a, uva), (b, uvb), (c, uvc)]
        if flip:
            corners.reverse()
        self.faces.append([k for k, _ in corners])
        self.uvs.extend([(u / self.size[0], 1 - v / self.size[1]) for _, (u, v) in corners])

    def quad(self, a, b, c, d, *uv, flip=False):
        self.tri(a, b, c, uv[0], uv[1], uv[2], flip)
        self.tri(a, c, d, uv[0], uv[2], uv[3], flip)


def within(rect, u, v, inset=5):
    x, y, w, h = rect
    return x + inset + u * (w - 2 * inset), y + inset + v * (h - 2 * inset)


def body_weights(arc, point):
    """Tail, trunk, neck and skull share wide blends so the S-bend curls instead of folding."""
    tail = 1 - smooth(0.12, 0.34, arc)
    neck = smooth(0.66, 1.00, arc)
    head = smooth(1.17, 1.42, arc)
    if tail > 0:
        return [("tail", tail), ("body", 1 - tail)]
    if head > 0:
        return [("head", head), ("neck", 1 - head)]
    return [("neck", neck), ("body", 1 - neck)]


def body(m, rings, sides):
    sections, arc = outline(rings)
    half = sides // 2
    grid = []
    for (dx, dy, vx, vy, w), s in zip(sections, arc):
        row = []
        for i in range(sides):
            a = tau * i / sides  # 0 dorsal, pi ventral; positive z first
            c = (1 + cos(a)) / 2
            # A slightly flat flank reads as folded plumage and keeps the breast keel narrow.
            z = w * sin(a) * (1 + 0.08 * sin(a) ** 2)
            row.append(
                m.vertex((vx + (dx - vx) * c, vy + (dy - vy) * c, z), body_weights(s, None))
            )
        grid.append(row)
    total = arc[-1]
    for j in range(len(grid) - 1):
        for i in range(sides):
            k = (i + 1) % sides
            u0 = i / half if i <= half else 2 - i / half
            u1 = (i + 1) / half if i + 1 <= half else 2 - (i + 1) / half
            uv = [
                within(BODY, arc[j] / total, u0),
                within(BODY, arc[j + 1] / total, u0),
                within(BODY, arc[j + 1] / total, u1),
                within(BODY, arc[j] / total, u1),
            ]
            m.quad(grid[j][i], grid[j + 1][i], grid[j + 1][k], grid[j][k], *uv, flip=True)


def spline(rows, count):
    rows = np.array(rows, float)
    if count == len(rows):
        return rows
    arc = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(rows[:, :2], axis=0).T))])
    return np.stack(
        [_catmull(arc, rows[:, k], np.linspace(0, arc[-1], count)) for k in range(rows.shape[1])], 1
    )


def bill(m, rows, rect, rings, sides, groove=0.0):
    """A closed horn. The section narrows toward the biting edge."""
    rows = spline(rows, rings)
    half, grid = sides // 2, []
    for j, (x, y, depth, width) in enumerate(rows):
        a, b = rows[max(0, j - 1)], rows[min(len(rows) - 1, j + 1)]
        t = np.array([b[0] - a[0], b[1] - a[1]])
        t /= np.hypot(*t)
        out = np.array([-t[1], t[0]])  # the culmen side
        row = []
        for i in range(sides):
            q = tau * i / sides
            c, s = cos(q), sin(q)
            pinch = 1 - groove * max(0, -c) ** 2
            p = np.array([x, y]) + out * depth * c
            row.append(m.vertex((p[0], p[1], width * s * pinch), [("head", 1)]))
        grid.append(row)
    for j in range(len(grid) - 1):
        for i in range(sides):
            k = (i + 1) % sides
            u0 = i / half if i <= half else 2 - i / half
            u1 = (i + 1) / half if i + 1 <= half else 2 - (i + 1) / half
            v0, v1 = j / (len(grid) - 1), (j + 1) / (len(grid) - 1)
            m.quad(
                grid[j][i], grid[j + 1][i], grid[j + 1][k], grid[j][k],
                within(rect, v0, u0), within(rect, v1, u0), within(rect, v1, u1), within(rect, v0, u1),
                flip=True,
            )


def eye(m, side, sides, profile, size=1):
    axis = EYE_AXIS * (1, 1, side)
    axis = axis / np.linalg.norm(axis)
    up = np.array([0, 1.0, 0]) - axis * axis[1]
    up /= np.linalg.norm(up)
    across = np.cross(up, axis)
    centre = EYE_CENTRE * (1, 1, side)
    if size < 1:
        # The coarse skulls of the far tiers would cut through a lens this deep.
        centre = centre + axis * (-0.010 if sides > 8 else 0.010)
    previous = None
    for radius, height in profile:
        row = []
        for i in range(sides if radius else 1):
            a = tau * i / sides
            p = centre + axis * height * size + (across * cos(a) + up * sin(a)) * radius * size
            row.append((m.vertex(p, [("head", 1)]), within(EYE, 0.5 + side * 0.5 * cos(a) * radius / 0.083, 0.5 - 0.5 * sin(a) * radius / 0.083)))
        if previous:
            for i in range(sides):
                a, b = previous[i], previous[(i + 1) % sides]
                c, d = row[i % len(row)], row[(i + 1) % len(row)]
                m.tri(a[0], b[0], c[0], a[1], b[1], c[1])
                if len(row) > 1:
                    m.tri(b[0], d[0], c[0], b[1], d[1], c[1])
        previous = row


def blade_rect(name):
    x, y, w, h = FEATHERS
    i = BLADES[name]
    return x + (i % 3) * w / 3, y + (i // 3) * h / 3, w / 3, h / 3


# Half width along the quill.
VANE = np.array([(0, 0.26), (0.10, 0.62), (0.28, 0.93), (0.45, 1.0), (0.65, 0.84), (0.82, 0.50), (1, 0.0)])


def feather(m, base, along, normal, length, width, blade, weights, rows=5, droop=0.10, bend=0.0, notch=0, lining=None):
    """One curved vane with a raised quill and a closed underside. A notch tears the barbs off one side."""
    along = along / np.linalg.norm(along)
    normal = normal - along * (normal @ along)
    normal /= np.linalg.norm(normal)
    across = np.cross(normal, along)
    # Gravity sweeps the tip within the vane's own plane.
    down = across * -np.sign(across[1] or 1) * bend
    rect = blade_rect(blade)

    def keep(t, s):
        return 0.55 if notch and 0.3 < t < 0.9 and (round(t * rows) % 2 == 0) == (s == notch) else 1

    top, under = [], []
    ts = np.linspace(0, 1, rows + 1)
    for t in ts:
        half = width * np.interp(t, *VANE.T)
        left, right = (half * keep(t, s) for s in (-1, 1))
        # Quills leave the arm raised and curl back toward the body.
        c = base + along * length * t + normal * length * droop * (1.25 * t * (1 - t) - 0.55 * t * t) + down * length * t * t
        w = weights(c) if callable(weights) else weights
        ridge = normal * width * 0.20 * (1 - t) ** 0.5
        if t == 1:
            tip = m.vertex(c, w)
            top.append((tip, tip, tip))
        else:
            top.append((m.vertex(c - across * left, w), m.vertex(c + ridge, w), m.vertex(c + across * right, w)))
        under.append(tuple(m.vertex(np.array(m.verts[v]) - normal * 0.0035, w) for v in (top[-1][0], top[-1][2])))
    def uv(t, s, rect=rect):
        half = np.interp(t, *VANE.T) * keep(t, s)
        return within(rect, t, 0.5 + 0.5 * s * half, 3)
    inner = blade_rect(lining or blade)
    for j in range(rows):
        a, b, t0, t1 = top[j], top[j + 1], ts[j], ts[j + 1]
        for k in (0, 1):
            m.quad(a[k], a[k + 1], b[k + 1], b[k], uv(t0, k - 1), uv(t0, k), uv(t1, k), uv(t1, k - 1), flip=True)
        c, d = under[j], under[j + 1]
        m.quad(c[0], c[1], d[1], d[0], uv(t0, -1, inner), uv(t0, 1, inner), uv(t1, 1, inner), uv(t1, -1, inner))


WING_YAW = radians(46)
SHOULDER = np.array([0.030, 1.035, 0.150])


def wing_frame(side):
    """Arm, down and outward axes of the half-open rest wing."""
    arm = np.array([-cos(WING_YAW), 0.10, side * sin(WING_YAW)])
    arm /= np.linalg.norm(arm)
    out = np.array([sin(WING_YAW), 0.46, side * cos(WING_YAW)])
    out -= arm * (out @ arm)
    out /= np.linalg.norm(out)
    up = np.cross(arm, out) * side
    return arm, up, out


def wing_point(side, a, v, n):
    arm, up, out = wing_frame(side)
    return SHOULDER * (1, 1, side) + arm * a + up * v + out * n


def wing_weights(side):
    s = "R" if side > 0 else "L"
    arm = wing_frame(side)[0]

    def blend(p):
        a = (np.asarray(p) - SHOULDER * (1, 1, side)) @ arm
        t = smooth(0.16, 0.34, a)
        return [("foreArm" + s, t), ("wing" + s, 1 - t)]

    return blend


# base along the arm, height, layer, degrees below the arm line, length, width, blade
WING = [
    # Exposed charcoal flight feathers under the torn coverts.
    (0.20, 0.00, -0.012, 30, 0.43, 0.052, "black"),
    (0.17, -0.02, -0.014, 43, 0.43, 0.054, "black"),
    (0.13, -0.03, -0.016, 57, 0.40, 0.054, "black"),
    (0.09, -0.04, -0.016, 72, 0.36, 0.052, "black"),
    (0.04, -0.05, -0.012, 86, 0.31, 0.050, "black"),
    # Primaries, top to bottom.
    (0.24, 0.055, 0.004, -11, 0.42, 0.034, "long"),
    (0.25, 0.040, 0.010, -4, 0.50, 0.042, "long"),
    (0.25, 0.018, 0.004, 5, 0.46, 0.040, "long"),
    (0.25, -0.005, 0.000, 15, 0.50, 0.040, "worn"),
    (0.21, -0.030, -0.004, 33, 0.47, 0.034, "pale"),
    (0.17, -0.050, -0.006, 49, 0.44, 0.036, "pale"),
    (0.11, -0.050, -0.006, 66, 0.37, 0.036, "worn"),
    # Secondaries.
    (0.17, 0.045, 0.018, 0, 0.29, 0.040, "covert"),
    (0.17, 0.020, 0.020, 12, 0.31, 0.043, "split"),
    (0.14, 0.000, 0.019, 26, 0.29, 0.045, "covert"),
    (0.11, -0.020, 0.017, 42, 0.30, 0.045, "covert"),
    (0.07, -0.030, 0.014, 60, 0.32, 0.044, "worn"),
    (0.02, -0.040, 0.010, 78, 0.27, 0.036, "split"),
    # A looser middle row breaks up the fan.
    (0.20, 0.032, 0.026, 5, 0.22, 0.030, "covert"),
    (0.16, 0.008, 0.027, 19, 0.23, 0.032, "split"),
    (0.13, -0.010, 0.026, 34, 0.24, 0.033, "covert"),
    (0.09, -0.022, 0.024, 51, 0.24, 0.033, "covert"),
    (0.05, -0.030, 0.020, 70, 0.23, 0.032, "worn"),
    # Lesser coverts climb over the shoulder.
    (0.08, 0.050, 0.030, 2, 0.20, 0.036, "short"),
    (0.08, 0.030, 0.032, 17, 0.21, 0.040, "short"),
    (0.05, 0.010, 0.031, 35, 0.21, 0.041, "short"),
    (0.02, -0.010, 0.027, 55, 0.20, 0.040, "short"),
    (-0.02, -0.020, 0.021, 80, 0.20, 0.036, "short"),
    (0.00, 0.045, 0.036, 8, 0.15, 0.034, "short"),
    (-0.02, 0.025, 0.036, 34, 0.15, 0.036, "short"),
    (-0.045, 0.005, 0.028, 64, 0.15, 0.034, "short"),
    # Scapulars knit the shoulder into the back.
    (-0.11, 0.055, 0.020, -14, 0.22, 0.044, "short"),
    (-0.10, 0.035, 0.030, 8, 0.19, 0.042, "short"),
    (-0.10, 0.010, 0.026, 36, 0.16, 0.038, "short"),
]


# The torn wing: ragged primaries above, a draped covert fan, and loose vanes hanging under two open black wounds.
TORN = [
    # Charred hollows behind the plumage: mid-wing, below it, at the root and between the primaries.
    (0.03, -0.07, -0.012, 10, 0.44, 0.095, "black"),
    (0.00, -0.15, -0.010, 6, 0.42, 0.080, "black"),
    (-0.035, -0.02, 0.008, 82, 0.27, 0.078, "black"),
    (0.14, 0.00, -0.012, 20, 0.40, 0.045, "black"),
    # The broken lower edge.
    (-0.01, -0.225, 0.000, 4, 0.42, 0.036, "pale"),
    (0.02, -0.195, 0.002, -4, 0.50, 0.036, "worn"),
    (0.06, -0.165, -0.002, -8, 0.50, 0.032, "pale"),
    (-0.02, -0.235, 0.002, 18, 0.26, 0.034, "split"),
    # Primaries, top to bottom.
    (0.24, 0.060, 0.006, -14, 0.46, 0.034, "long"),
    (0.25, 0.045, 0.012, -6, 0.55, 0.041, "long"),
    (0.25, 0.025, 0.008,  2, 0.55, 0.041, "long"),
    (0.24, 0.000, 0.006,  10, 0.54, 0.040, "long"),
    (0.22, -0.020, 0.000, 19, 0.40, 0.030, "worn"),
    # Secondaries drape from the arm.
    (0.17, 0.045, 0.020, 0, 0.31, 0.041, "covert"),
    (0.17, 0.020, 0.022, 12, 0.33, 0.044, "covert"),
    (0.14, 0.000, 0.021, 25, 0.33, 0.046, "covert"),
    (0.11, -0.020, 0.019, 39, 0.33, 0.046, "covert"),
    (0.08, -0.030, 0.016, 53, 0.32, 0.042, "covert"),
    (0.05, -0.035, 0.012, 66, 0.27, 0.032, "worn"),
    (0.14, 0.035, 0.030, 6, 0.22, 0.030, "covert"),
    (0.11, 0.012, 0.031, 21, 0.22, 0.032, "covert"),
    (0.08, -0.005, 0.029, 37, 0.22, 0.032, "covert"),
    (0.05, -0.015, 0.026, 54, 0.21, 0.030, "covert"),
    # Lesser coverts and the shoulder.
    (0.06, 0.050, 0.034, 2, 0.19, 0.032, "short"),
    (0.05, 0.030, 0.036, 18, 0.19, 0.034, "short"),
    (0.03, 0.012, 0.034, 36, 0.18, 0.034, "short"),
    (0.00, 0.000, 0.030, 56, 0.17, 0.032, "short"),
    (-0.10, 0.055, 0.022, -12, 0.22, 0.040, "short"),
    (-0.09, 0.035, 0.032, 8, 0.18, 0.038, "short"),
    (-0.06, 0.020, 0.034, 38, 0.17, 0.036, "short"),
    (-0.10, 0.005, 0.028, 62, 0.17, 0.034, "short"),
    # A strip of plumage in front of the root wound.
    (-0.12, -0.010, 0.020, 86, 0.22, 0.032, "covert"),
    (-0.13, -0.030, 0.010, 98, 0.20, 0.028, "split"),
]
# On the left the wrist folds sharply. Coverts fixed to the forearm wrap that bend in place of the broken lower edge.
WRIST = [
    (0.170, 0.050, 0.046, -4, 0.26, 0.046, "covert"),
    (0.160, 0.008, 0.050, 5, 0.28, 0.048, "covert"),
    (0.155, -0.036, 0.050, 12, 0.28, 0.048, "covert"),
    (0.155, -0.080, 0.048, 20, 0.27, 0.046, "covert"),
    (0.160, -0.122, 0.044, 28, 0.25, 0.042, "covert"),
]
TORN_LEFT = TORN[:3] + WRIST + TORN[8:]
MIDDLE = {False: (0, 2, 4, 5, 9, 11, 13, 15, 17, 25, 30), True: (1, 3, 6, 8, 9, 11, 13, 15, 17, 25, 27, 32, 33)}
FAR = {
    False: [(-0.06, 0.04, 0.0, -2, 0.76, 0.075, "long"), (-0.10, -0.08, -0.01, 6, 0.58, 0.12, "black"), (-0.10, 0.0, 0.0, 40, 0.48, 0.11, "covert")],
    True: [(0.05, 0.05, 0.01, 2, 0.66, 0.085, "long"), (0.05, 0.0, 0.0, 30, 0.58, 0.10, "worn"), (0.0, 0.0, 0.0, 62, 0.42, 0.10, "split")],
}


# The hollow at the wing root, by its place on the arm.
ROOT_WOUND = (-0.035, -0.02)


def arm_flesh(m, side, weights, healthy):
    """The fleshy arm fills the space behind the quills."""
    previous = None
    for a, r in [(-0.07, 0.020), (0.0, 0.034), (0.12, 0.024), (0.25, 0.015), (0.34, 0.004)]:
        row = []
        for i in range(8):
            q = tau * i / 8
            p = wing_point(side, a, 0.008 + r * cos(q), -0.004 + 0.42 * r * sin(q))
            row.append(m.vertex(p, weights(p)))
        if previous:
            for i in range(8):
                k = (i + 1) % 8
                u = lambda j, i: within(BODY, 0.30 + 0.05 * j, (0.78 if healthy else 0.30) + 0.04 * abs(4 - i))
                m.quad(previous[i], previous[k], row[k], row[i], u(0, i), u(0, k), u(1, k), u(1, i), flip=side > 0)
        previous = row


def wing(m, side, detail, healthy):
    arm, up, out = wing_frame(side)
    weights = wing_weights(side)
    if detail == 0:
        arm_flesh(m, side, weights, healthy)
    table = WING if healthy else TORN if side > 0 else TORN_LEFT
    chosen = [table, [table[i] for i in MIDDLE[healthy]], FAR[healthy]][detail]
    for i, (a, v, n, down, length, width, blade) in enumerate(chosen):
        if (a, v) == ROOT_WOUND and side < 0:
            # The left shoulder stands out beside the chest, so its wound opens further along the arm, over the coverts.
            a, n, length = 0.055, 0.044, 0.24
        elif not healthy and side < 0 and blade == "black":
            # These plates face outward past the wrist, where black would only show as flat olive.
            blade = "burnt"
        fold = side < 0 and (a, v, n, down, length, width, blade) in WRIST
        if healthy:
            # Dark flight feathers belong to a healthy bird too, hidden until the wing opens.
            blade = {"worn": "flight", "pale": "flight", "split": "covert", "black": "flight"}.get(blade, blade)
        # The two torn wings decay differently: every vane has its own angle, length and break.
        seed = i * 12.9 + (0 if side > 0 else 1.7)
        loose = 0 if healthy or detail else (0.02 if blade in ("short", "black", "burnt") else 0.03 if n > 0.025 else 0.09)
        q = radians(down) + loose * sin(seed)
        length *= 1 + 2.4 * loose * min(0 if a > 0.12 else 1, sin(seed * 2.3))
        broken = not healthy and detail == 0 and length > 0.25 and blade not in ("black", "burnt") and sin(seed * 5.1) > 0.45
        direction = arm * cos(q) - up * sin(q) + out * 0.05
        feather(
            m, wing_point(side, a, v, n), direction, out, length * (1.12 if healthy and length > 0.3 and detail == 0 else 1), width * [(1.22, 1.5, 1.25)[detail] if healthy else 1.2 if length > 0.36 or blade in ("black", "burnt") else 1.06, 1.1 if blade in ("black", "burnt") else 1.6, 1.16][detail], blade, [("foreArmL", 1)] if fold else weights,
            [5 if length > 0.25 else 4, 2, 2][detail],
            droop=0.13 if length > 0.3 else 0.10,
            bend=(0.34 if broken else 0.16) if down < 40 else 0.05,
            notch=0 if healthy or detail or blade == "short" else (1 if sin(seed) > 0 else -1),
            lining="burnt" if blade in ("black", "worn") and not healthy else None,
        )


def tail(m, detail, healthy):
    spread = [(-32, 0.0), (-20, 0.006), (-8, 0.012), (8, 0.012), (20, 0.006), (32, 0.0), (-14, 0.022), (0, 0.026), (14, 0.022)]
    if detail:
        spread = [(-22, 0.0), (0, 0.012), (22, 0.0)] if detail == 1 else [(0, 0.012)]
    for i, (yaw, lift) in enumerate(spread):
        q = radians(yaw)
        base = np.array([-0.36 + abs(yaw) * 0.0006, 0.995 + lift, -sin(q) * 0.11])
        along = np.array([-cos(q), -0.10 + 0.06 * sin(i * 5.1), -sin(q)])
        feather(m, base, along, np.array([-0.05, 1, 0]), 0.27 if i < 6 else 0.20, 0.036 if detail == 0 else 0.07,
                "covert" if i < 6 else "short", [("tail", 1)], [4, 2, 1][detail], droop=0.12)


def ruffle(m):
    """Loose down breaks the smooth outline under the belly, on the breast and down the nape."""
    sections, arc = outline(None)
    tufts = [(s, pi + k * a, 0.125, 0.030, 0.20) for s, a in ((0.40, 0.72), (0.40, 1.16), (0.55, 0.28), (0.55, 0.72), (0.70, 0.28), (0.70, 0.72)) for k in (1, -1)]
    tufts += [(1.20, 0, 0.070, 0.018, 0.22), (1.28, 0.6, 0.065, 0.017, 0.20), (1.28, -0.6, 0.065, 0.017, 0.20), (1.36, 0, 0.065, 0.017, 0.20)]
    for i, (s, a, length, width, lift) in enumerate(tufts):
        def at(s, a=a):
            dx, dy, vx, vy, w = (np.interp(s, arc, sections[:, k]) for k in range(5))
            c = (1 + cos(a)) / 2
            return np.array([vx + (dx - vx) * c, vy + (dy - vy) * c, w * sin(a) * (1 + 0.08 * sin(a) ** 2)])
        p = at(s)
        along = at(s - 0.05) - p
        along /= np.linalg.norm(along)
        normal = np.cross(at(s, a + 0.2) - p, along)
        normal *= np.sign(normal @ (p - (at(s, 0) + at(s, pi)) / 2)) / np.linalg.norm(normal)
        feather(m, p - normal * 0.006, along + normal * lift * (1 + 0.25 * sin(i * 3.1)), normal, length * (1 + 0.18 * sin(i * 5.3)), width,
                "short", body_weights(s, None), 2, droop=0.10)


def leg(m, side, rings, sides):
    s = "R" if side > 0 else "L"
    hip, knee, ankle = (np.array([-0.055, 0.862]), np.array([-0.065, 0.475]), np.array([-0.035, 0.080]))
    rows = LEG_RINGS if rings is None else [LEG_RINGS[i] for i in rings]
    grid = []
    for y, r in rows:
        if y > 0.475:
            c = knee + (hip - knee) * (y - 0.475) / 0.387
        else:
            c = ankle + (knee - ankle) * (y - 0.080) / 0.395
        row = []
        for i in range(sides):
            a = tau * i / sides
            p = (c[0] + r * cos(a) * (1.12 if abs(y - 0.47) < 0.04 else 1), y, side * LEG_Z + r * sin(a) * side)
            if y > 0.62:
                w = [("leg" + s, 1 - smooth(0.70, 0.84, y)), ("body", smooth(0.70, 0.84, y))]
            elif y > 0.30:
                t = smooth(0.445, 0.505, y)
                w = [("leg" + s, t), ("shin" + s, 1 - t)]
            else:
                t = smooth(0.07, 0.125, y)
                w = [("shin" + s, t), ("foot" + s, 1 - t)]
            row.append(m.vertex(p, w))
        grid.append(row)
    for j in range(len(grid) - 1):
        v0, v1 = ((0.82 - rows[k][0]) / LEG_SPAN for k in (j, j + 1))
        for i in range(sides):
            k = (i + 1) % sides
            u0, u1 = i / sides, (i + 1) / sides
            m.quad(grid[j][i], grid[j + 1][i], grid[j + 1][k], grid[j][k],
                   within(LEG, v0, u0), within(LEG, v1, u0), within(LEG, v1, u1), within(LEG, v0, u1), flip=side > 0)
    return s


TOES = [(4, 0.232, 0.034), (54, 0.200, 0.032), (-40, 0.200, 0.032), (172, 0.120, 0.027)]
# Along the toe: fraction of its length, relative width and height. Two knuckles, then a blunt separate claw.
CLAWED = [
    (0.08, 0.92, 1.00),
    (0.25, 0.80, 0.82),
    (0.38, 1.02, 1.04),
    (0.52, 0.76, 0.76),
    (0.66, 0.92, 0.90),
    (0.755, 0.72, 0.68),
    (0.765, 0.62, 0.66),
    (0.90, 0.48, 0.44),
    (1.00, 0.06, 0.08),
]
HALLUX = [(0.0, 1.0, 1.0), (0.45, 1.0, 1.0), (0.66, 0.78, 0.76), (0.765, 0.66, 0.70), (1.0, 0.06, 0.08)]


def foot(m, side, s, detail, webbed=False):
    ankle = np.array([-0.032, 0.0, side * LEG_Z])
    sides = [10, 4, 3][detail]
    toes = TOES if detail == 0 else TOES[:3] if detail == 1 else TOES[:1]
    for yaw, length, r in toes:
        q = radians(yaw)
        d = np.array([cos(q), 0, sin(q) * side])
        across = np.array([-d[2], 0, d[0]])
        # Knuckle, pads and a hooked claw. The sole stays on the ground.
        stations = (
            [(0.0, 1.0, 1.0), (0.45, 1.0, 1.0), (0.70, 0.75, 0.8), (1.0, 0.05, 0.08)]
            if detail
            else CLAWED
            if length > 0.15
            else HALLUX
        )
        if detail == 2:
            stations = [(-0.15, 1.6, 1.8), (1.0, 1.3, 0.2)]
        previous = None
        for f, wide, tall in stations:
            row = []
            for i in range(sides):
                a = tau * i / sides + pi / 2
                h = r * tall
                p = ankle + d * (f * length) + across * r * wide * cos(a) + np.array([0, h * (1 + sin(a)) * 0.92, 0])
                # Flatten the pad.
                p[1] = max(0.0, p[1] - 0.18 * h)
                row.append(m.vertex(p, [("foot" + s, 1)]))
            if previous:
                for i in range(sides):
                    k = (i + 1) % sides
                    u = [abs(1 - 2 * ((i + o) / sides)) for o in (0, 1)]
                    m.quad(previous[0][i], previous[0][k], row[k], row[i],
                           within(TOE, max(0, previous[1]), u[0]), within(TOE, max(0, previous[1]), u[1]), within(TOE, f, u[1]), within(TOE, f, u[0]), flip=True)
            previous = (row, f)
    if webbed and detail == 0:
        # A thin skin spans the front toes; its free edge draws in between them.
        def spot(yaw, reach, y):
            q = radians(yaw)
            return m.vertex(ankle + np.array([cos(q) * reach, y, sin(q) * side * reach]), [("foot" + s, 1)])
        for a, b in ((TOES[2], TOES[0]), (TOES[0], TOES[1])):
            rim = [(a[0], a[1] * 0.66), ((a[0] + b[0]) / 2, 0.105), (b[0], b[1] * 0.66)]
            for y, turn in ((0.016, side < 0), (0.008, side > 0)):
                heel, *edge = [spot(yaw, r, h) for yaw, r, h in [(rim[1][0], 0.0, y + 0.012), *((*p, y) for p in rim)]]
                for j in (0, 1):
                    m.tri(heel, edge[j], edge[j + 1], within(TOE, 0.1, 0.3), within(TOE, 0.34, 0.1 + 0.4 * j), within(TOE, 0.34, 0.5 - 0.4 * j), flip=turn)


def figure(lod, healthy=False):
    m = Mesh()
    body(m, [38, 14, 9][lod], [20, 8, 6][lod])
    bill(m, SHUT_UPPER if healthy else UPPER, BILL, [15, 5, 4][lod], [12, 6, 4][lod], 0.35)
    bill(m, SHUT_LOWER if healthy else LOWER, JAW, [10, 4, 3][lod], [10, 4, 3][lod])
    for side in (1, -1):
        # A heavy socket surrounds a shallow lens.
        eye(m, side, [20, 8, 5][lod], [
            [(0.080, -0.030), (0.083, 0.004), (0.078, 0.017), (0.069, 0.019), (0.0625, 0.010), (0.050, 0.019), (0.028, 0.026), (0, 0.029)],
            [(0.082, -0.020), (0.076, 0.016), (0, 0.022)],
            [(0.086, -0.004), (0, 0.030)],
        ][lod], 0.79 if healthy else 1)
        s = leg(m, side, [None, (0, 3, 6, 9, 14), (0, 6, 14)][lod], [10, 4, 3][lod])
        foot(m, side, s, lod, healthy)
        wing(m, side, lod, healthy)
    tail(m, lod, healthy)
    if healthy and lod == 0:
        ruffle(m)
    return m


def fit(f, lod, healthy=False):
    """Fill an atelier Figure for the regular exporter."""
    m = figure(lod, healthy)
    f.verts, f.faces, f.corner_uv = m.verts, m.faces, m.uvs
    f.owner = [f.names.index(max(w, key=lambda e: e[1])[0]) for w in m.weights]
    f.roles = [-7] * len(m.verts)
    f.colors = [0.62, 0.16, 0.15] * len(m.verts)

    def influences():
        for i, row in enumerate(m.weights):
            total = sum(w for _, w in row)
            for name, w in row:
                yield i, f.names.index(name), w / total

    f.influences = influences


if __name__ == "__main__":
    for lod in range(3):
        m = figure(lod)
        p = np.array(m.verts)
        print(lod, len(m.faces), len(p), p.min(0).round(3), p.max(0).round(3))
