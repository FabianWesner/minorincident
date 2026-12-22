"""The scan fuses his chin to the collar. Cut that bridge and set a neck behind it."""

import os

import cv2
import numpy as np

SIDES = 10
# Grown points stay on the chest.
ADDED = 0
SWATCHES = []


def grow(points, faces, uv, rgb, config):
    """A round neck, a lining behind the open collar, the collar itself, its chain and a raised tie."""
    if len(faces) < 2000:
        return points, faces, uv, rgb
    height, side = points[:, 1], points[:, 2]
    # Flat colours of the grown pieces; `repaint` gives each its own patch of free atlas.
    flesh, linen, cloth = (0.34, 0.37, 0.25), (0.80, 0.76, 0.74), (0.165, 0.125, 0.125)
    scarlet, gold, blood = (0.62, 0.035, 0.045), (0.50, 0.38, 0.16), (0.46, 0.02, 0.025)

    SWATCHES.clear()
    new_points, new_faces, new_uv, new_rgb = [points], [faces], [uv], [rgb]
    count = [len(points)]

    def add(vertices, triangles, paint, shade=1.0, outward=None):
        vertices = np.asarray(vertices, float)
        triangles = np.array(triangles)
        if outward is not None:
            tri = vertices[triangles]
            normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            flip = np.einsum("ij,ij->i", normal, tri.mean(1) - outward) < 0
            triangles[flip] = triangles[flip][:, ::-1]
        new_points.append(vertices)
        new_faces.append(triangles + count[0])
        colour = tuple(np.round(np.multiply(paint, shade), 3))
        SWATCHES.extend([colour] * len(triangles))
        new_uv.append(np.zeros((len(triangles), 3, 2)))
        new_rgb.append(np.tile(colour, (len(vertices), 1)))
        count[0] += len(vertices)

    def tube(rings, paint, shade, sides=SIDES):
        turn = np.arange(sides) * 2 * np.pi / sides
        vertices = [(x + deep * np.cos(a), h, wide * np.sin(a)) for x, h, deep, wide in rings for a in turn]
        triangles = []
        for j in range(len(rings) - 1):
            for i in range(sides):
                a, b = j * sides + i, j * sides + (i + 1) % sides
                triangles += [(a, b, b + sides), (a, b + sides, a + sides)]
        axis = np.array([(np.mean([r[0] for r in rings]), 0, 0)])
        tri = np.asarray(vertices)[np.array(triangles)]
        middle = tri.mean(1)
        normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        flip = ((middle - axis) * [1, 0, 1] * normal).sum(1) < 0
        triangles = np.array(triangles)
        triangles[flip] = triangles[flip][:, ::-1]
        add(vertices, triangles, paint, shade)

    def front(h, z, lift):
        rows = (np.abs(height - h) < 0.018) & (np.abs(side - z) < 0.025) & (points[:, 0] > 0)
        return (points[rows, 0].max() if rows.any() else 0.13) + lift

    tube([(0.035, 0.54, 0.068, 0.072), (0.048, 0.595, 0.056, 0.058), (0.062, 0.652, 0.062, 0.062)], flesh, 0.72)
    # Closes the holes through the chest and beside the collar.
    tube([(0.02, 0.42, 0.055, 0.095), (0.022, 0.53, 0.062, 0.112), (0.02, 0.605, 0.05, 0.088)], cloth, 0.55)

    for k in (-1, 1):
        # Folded shirt collar: band at the neck, point down on the chest.
        flap = [
            (0.085, 0.638, k * 0.052),
            (front(0.605, k * 0.016, 0.012), 0.606, k * 0.014),
            (front(0.575, k * 0.062, 0.016), 0.572, k * 0.064),
            (front(0.615, k * 0.092, 0.008), 0.618, k * 0.092),
        ]
        add(flap, [(0, 1, 2), (0, 2, 3)], linen, 1.0 if k > 0 else 0.93, outward=np.array((-0.2, 0.55, 0)))
        lapel = [
            (front(0.625, k * 0.095, 0.006), 0.628, k * 0.096),
            (front(0.585, k * 0.112, 0.016), 0.582, k * 0.124),
            (front(0.55, k * 0.085, 0.012), 0.552, k * 0.1),
            (front(0.495, k * 0.058, 0.008), 0.492, k * 0.062),
        ]
        add(lapel, [(0, 1, 2), (0, 2, 3)], cloth, 0.9, outward=np.array((-0.2, 0.55, 0)))
        chain = [
            (front(0.6, k * 0.07, 0.022), 0.604, k * 0.074),
            (front(0.6, k * 0.07, 0.022), 0.595, k * 0.072),
            (front(0.57, k * 0.012, 0.026), 0.567, k * 0.012),
            (front(0.57, k * 0.012, 0.026), 0.576, k * 0.012),
        ]
        add(chain, [(0, 1, 2), (0, 2, 3)], gold, 1.0, outward=np.array((-0.2, 0.55, 0)))

    knot_x = front(0.59, 0, 0.02)
    knot = [(knot_x - 0.02, 0.608, -0.032), (knot_x - 0.02, 0.608, 0.032), (knot_x - 0.02, 0.568, 0.022), (knot_x - 0.02, 0.568, -0.022), (knot_x, 0.589, 0.0)]
    add(knot, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], scarlet, 0.95, outward=np.array((knot_x - 0.05, 0.589, 0)))
    rows = [(0.57, 0.02), (0.52, 0.028), (0.465, 0.036), (0.41, 0.042)]
    blade, last = [], 9.0
    for h, wide in rows:
        x = front(h, 0, 0.012)
        blade += [(x - 0.006, h, -wide), (x + 0.004, h, 0.0), (x - 0.006, h, wide)]
    x = front(0.41, 0, 0.01)
    blade += [(x, 0.362, -0.02), (x, 0.39, -0.004), (x, 0.37, 0.018)]
    strip = []
    for j in range(len(rows) - 1):
        for i in range(2):
            a = j * 3 + i
            strip += [(a, a + 1, a + 4), (a, a + 4, a + 3)]
    strip += [(9, 10, 12), (10, 13, 12), (10, 13, 14), (10, 11, 14)]
    add(blade, strip, scarlet, 1.0, outward=np.array((-0.3, 0.48, 0)))
    global ADDED
    ADDED = count[0] - len(points)
    return (
        np.vstack(new_points),
        np.vstack(new_faces),
        np.vstack(new_uv),
        np.vstack(new_rgb),
    )


def reweight(nearest, weights, names, points, faces, rgb, config):
    """The skull is rigid down to the jaw, so a cut takes all of it. The neck column stays on the chest."""
    nearest, weights = nearest.copy(), weights.copy()
    head = points[:, 1] > config["neck"] - 0.008
    column = np.zeros(len(points), bool)
    if len(faces) >= 2000:
        start = len(points) - ADDED
        column[start:] = True
    for rows, name in ((head & ~column, "head"), (column, "torso")):
        nearest[rows] = names.index(name)
        weights[rows] = (1, 0, 0)
    return nearest, weights


def weld(nearest, weights, names, points, faces, config):
    """True for faces to drop: in front of the neck, one corner on the head and another on the chest."""
    if len(faces) < 2000:
        return np.zeros(len(faces), bool)
    share = (weights * np.array([n == "head" for n in names])[nearest]).sum(1)
    corner = share[faces]
    centre = points[faces].mean(1)
    front = (centre[:, 0] > 0.08) & (centre[:, 1] < config["neck"] + 0.02) & (np.abs(centre[:, 2]) < 0.06)
    return front & (corner.max(1) > 0.6) & (corner.min(1) < 0.4)


def repaint(texture, triangles, uv):
    """Each grown colour takes a block of atlas no face uses, with a little weave."""
    if len(triangles) < 2000:
        return
    height, width = texture.shape[:2]
    first = len(uv) - len(SWATCHES)
    used = np.zeros((height, width), np.uint8)
    for tri in uv[:first] * [width, -height] + [0, height]:
        cv2.fillConvexPoly(used, np.rint(tri).astype(np.int32), 1)
    used = cv2.dilate(used, np.ones((9, 9), np.uint8))
    size = 40
    free = ((c, r) for r in range(0, height - size, size) for c in range(0, width - size, size) if not used[r : r + size, c : c + size].any())
    noise = np.random.default_rng(7).standard_normal((size, size, 1))
    blocks = {}
    for i, colour in enumerate(SWATCHES):
        if colour not in blocks:
            c, r = blocks[colour] = next(free)
            texture[r : r + size, c : c + size] = np.clip(np.array(colour) * (1 + 0.07 * noise), 0, 1)
        c, r = blocks[colour]
        corners = np.array([(c + 12, r + 12), (c + 28, r + 12), (c + 20, r + 28)], float)
        uv[first + i] = corners / [width, -height] + [0, 1]
    if os.environ.get("ALPHA_DUMP"):
        np.savez(os.environ["ALPHA_DUMP"], texture=texture, triangles=triangles, uv=uv, swatches=np.array(SWATCHES))


def reshape(points, faces, rgb, config):
    """The scan's old tie point juts out below the belt and catches the rim light: press it flat."""
    x, h, z = points.T
    rows = (h > 0.27) & (h < 0.38) & (np.abs(z) < 0.075) & (x > 0.075)
    points = points.copy()
    points[rows, 0] = 0.075 + (x[rows] - 0.075) * 0.1
    return points
