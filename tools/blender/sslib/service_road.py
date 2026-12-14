"""Public works and medical services. Metres, +X outward, Z up."""

import math
from .heavy_transport import rolling_stock, fascia, lorry_cab
from .street_furniture import WHITE, STEEL, BLACK, SLATE, HONEY, OAK
from .street_frontages import lettering

MARINE = "poloDark"
GLASS = "poloLight"
STRIPE = "survivorRed"
SIDES = (-1, 1)
AXLE = (math.pi / 2, 0, 0)


def tanker(s):
    """Four axles, elliptical pressure vessel and inset amber strip."""
    rolling_stock(s, -5.496, 5.42, [-4.464, -3.279, 2.683, 4.461], 0.543, 1.217, 0.39)
    lorry_cab(s, 4.19, 2.415, 2.017, 1.35, WHITE)
    fascia(s, 5.378, 1.316, 1.58, 0.958, WHITE)
    s.box("carriage", (-1.372, 0, 1.212), (8.254, 2.648, 0.307), SLATE)
    s.box("bumper", (-5.472, 0, 0.737), (0.253, 3.108, 0.321), STEEL)

    # A continuous cross section across the shoulders. Collar and tank share the same axis.
    def shell(x, stations, token):
        count = (24, 16, 10)[s.lod]
        vertices = []
        faces = []
        for j, (offset, r) in enumerate(stations):
            for i in range(count):
                t = math.tau * i / count
                vertices.append((x + offset, 1.446 * r * math.cos(t), 2.606 + 1.285 * r * math.sin(t)))
                if j:
                    u = (j - 1) * count + i
                    v = (j - 1) * count + (i + 1) % count
                    faces.append((u, v, v + count, u + count))
        faces.extend([tuple(reversed(range(count))), tuple(range(len(vertices) - count, len(vertices)))])
        s.mesh("enamel", vertices, faces, token)

    shell(-1.389, [(-4.113, 0.52), (-3.945, 0.84), (-3.626, 1), (3.634, 1), (3.942, 0.848), (4.108, 0.534)], STEEL)
    for x in (-4.642, -1.389, 1.853):
        shell(x, [(-0.095, 1.017), (0.095, 1.017)], MARINE)
        s.tube("lid", (x, 0, 4.002), 0.36, 0.274, BLACK)
        if s.lod < 2:
            s.tube("knurl", (x, 0, 4.134), 0.381, 0.062, HONEY)
    for k in SIDES:
        s.box("livery", (-1.389, 1.44 * k, 2.613), (7.16, 0.038, 0.411), MARINE)
        s.box("sill", (-1.389, 1.475 * k, 1.483), (8.159, 0.205, 0.152), HONEY)
        if s.lod < 2:
            s.box("hose", (-1.147, k * 1.092, 0.827), (2.368, 0.61, 0.654), MARINE)
            for x in (-4.62, -3.215, -0.416, 1.653):
                s.box("reflector", (x, 1.552 * k, 1.505), (0.384, 0.074, 0.076), WHITE)
    if not s.lod:
        for i in range(10):
            s.box("rung", (-5.569, 0, 0.992 + i * 0.306), (0.098, 0.676, 0.059), STEEL)
        for k in SIDES:
            s.box("ladder", (-5.527, k * 0.308, 2.358), (0.126, 0.066, 2.919), SLATE)


def infirmary(s):
    """Night dispensary, intact or evacuated after a fire."""
    roof = s.joint("roof")
    burned = s.decay == "burned"
    wall, trim = (SLATE, "denimLight") if burned else (WHITE, MARINE)
    s.box("plinth", (0, 0, 0.177), (7.657, 9.608, 0.354), SLATE)
    s.box("clinic", (-0.157, 0, 2.111), (7.119, 9.196, 3.897), wall)
    s.box("cornice", (-0.106, 0, 4.17), (7.624, 9.695, 0.332), STEEL, roof)
    s.box("roof", (-0.095, 0, 4.366), (7.494, 9.459, 0.114), SLATE, roof)
    for side in SIDES:
        y = side * 3.47
        s.box("plant", (-1.134, y, 4.721), (1.959, 1.581, 0.672), STEEL, roof)
        s.tube("vent", (-1.134, y, 5.098), 0.64, 0.148, SLATE, parent=roof)
        if s.lod < 2:
            for i in range(5):
                s.box("guard", (-1.134, y + 0.179 * (i - 2), 5.176), (0.97, 0.053, 0.058), STEEL, roof)
        for k in range(4):
            x = -2.816 + k * 1.815
            s.box("frame", (x, side * 4.626, 2.258), (1.544, 0.179, 2.223), trim)
            s.box("pane", (x, side * 4.71, 2.256), (1.352, 0.068, 1.957), SLATE if burned else GLASS)
            if s.lod < 2:
                s.box("sash", (x, side * 4.766, 2.613), (1.428, 0.084, 0.085), STEEL)
                if burned:
                    s.beam("board", (x - 0.683, side * 4.741, 1.765), (x + 0.689, side * 4.741, 2.879), 0.161, OAK)
        for y in (side * 2.013, side * 3.621):
            s.box("inset", (3.426, y, 2.014), (0.099, 1.442, 2.111), trim)
            s.box("glass", (3.492, y, 2.031), (0.064, 1.227, 1.848), SLATE if burned else GLASS)
            s.box("stone", (3.567, y, 0.951), (0.346, 1.583, 0.138), STEEL)
            if s.lod < 2:
                s.box("transom", (3.529, y, 2.316), (0.145, 1.332, 0.083), wall)
        s.box("door", (3.436, side * 0.576, 1.467), (0.156, 1.127, 2.706), trim)
        s.box("vision", (3.517, side * 0.576, 1.827), (0.061, 0.944, 1.276), SLATE if burned else GLASS)
        s.box("pull", (3.579, side * 0.146, 1.474), (0.079, 0.074, 0.519), trim)
    s.box("portico", (3.661, 0, 3.057), (0.634, 3.145, 0.386), trim)
    s.box("panel", (3.665, 0, 3.696), (0.197, 1.121, 1.108), wall)
    if not burned:
        s.box("cross", (3.775, 0, 3.68), (0.07, 0.24, 0.787), STRIPE)
        s.box("cross", (3.78, 0, 3.68), (0.074, 0.801, 0.25), STRIPE)


def transformers(s):
    s.box("slab", (0, 0, 0.121), (6.671, 7.02, 0.242), STEEL)
    for side in SIDES:
        y = side * 1.761
        s.box("tank", (0, y, 1.303), (3.912, 2.188, 2.173), MARINE)
        s.box("hood", (0, y, 2.453), (4.109, 2.398, 0.25), SLATE)
        for x in (-1.401, 0, 1.401):
            s.tube("core", (x, y, 3.09), 0.152, 1.244, STEEL)
            for i in range((5, 3, 2)[s.lod]):
                s.tube("porcelain", (x, y, 2.713 + 0.192 * i), 0.32, 0.081, WHITE)
            s.beam("line", (x, y, 3.653), (x, 0, 4.337), 0.063, BLACK)
        for i in range((13, 9, 6)[s.lod]):
            count = (13, 9, 6)[s.lod]
            s.box(
                "cooler", (-1.696 + i * 3.392 / (count - 1), y + side * 1.219, 1.364), (0.124, 0.58, 1.722), SLATE
            )
        for x in (-2.547, 2.547):
            s.box("foot", (x, y, 0.511), (0.638, 0.839, 0.686), SLATE)
            s.box("post", (x, y, 2.602), (0.153, 0.158, 3.784), STEEL)
            s.box("band", (x, y, 0.99), (0.166, 0.179, 0.245), HONEY)
            s.beam("tie", (x, 0, 4.336), (x, y, 4.328), 0.117, SLATE)
    s.box("truss", (0, 0, 4.404), (5.281, 0.218, 0.221), STEEL)
    s.box("panel", (2.001, -1.761, 1.308), (0.194, 0.952, 1.403), SLATE)
    s.box("notice", (2.111, -1.761, 1.387), (0.055, 0.524, 0.489), HONEY)


def stop(s):
    roof = s.joint("roof")
    s.box("paving", (0, 0, 0.068), (2.041, 4.954, 0.136), SLATE)
    s.box("canopy", (0, 0, 2.553), (1.975, 4.968, 0.242), MARINE, roof)
    s.box("drip rail", (0.929, 0, 2.493), (0.151, 4.963, 0.132), STEEL, roof)
    for k in SIDES:
        y = k * 2.237
        s.box("post", (-0.791, y, 1.31), (0.173, 0.157, 2.469), MARINE)
        s.beam("corbel", (-0.784, y, 1.839), (0.559, y, 2.455), 0.111, STEEL)
        s.box("windbreak", (-0.806, y * 0.5, 1.312), (0.064, 2.16, 2.214), GLASS)
        s.box("stool", (-0.28, k * 1.39, 0.362), (0.417, 0.106, 0.483), SLATE)
    s.box("edge", (-0.744, 0, 1.621), (0.116, 4.622, 0.118), MARINE)
    s.box("seat", (-0.298, 0, 0.609), (0.633, 3.319, 0.123), OAK)
    for i in range(3):
        s.box("slat", (-0.59, 0, 0.771 + i * 0.183), (0.087, 3.357, 0.157), OAK)
    s.box("board", (0.066, -2.208, 1.158), (1.52, 0.113, 2.045), SLATE)
    s.box("map", (0.077, -2.21, 1.272), (1.279, 0.152, 1.48), WHITE)
    for i in range(5):
        s.box(
            "line",
            (-0.046 + i * 0.033, -2.214, 1.685 - i * 0.154),
            (0.733, 0.179, 0.063),
            GLASS if i % 2 else MARINE,
        )


def notices(s):
    for i, (y, label) in enumerate(
        [(-1.675, "AUTHORIZED"), (-0.83, "NO BICYCLES"), (0, "!"), (0.85, "DELIVERIES"), (1.71, "READY")]
    ):
        s.box("post", (-0.056, y, 0.592), (0.094, 0.095, 1.184), SLATE)
        s.box("panel", (0.019, y, 1.017), (0.182, 0.678, 0.672), MARINE)
        s.box("trim", (0.111, y, 1.25), (0.031, 0.622, 0.073), STRIPE if i < 3 else HONEY)
        if s.lod != 2:
            lettering(s, label, (0.122, y, 1.071), 0.195 if i == 2 else 0.081, WHITE)
        s.box("arrow", (0.119, y - 0.064, 0.873), (0.036, 0.431, 0.046), STEEL)
        s.box("shoe", (-0.025, y, 0.041), (0.284, 0.214, 0.082), STEEL)


def bicycle(s):
    n = (20, 15, 12)[s.lod]
    for x in (-1.023, 1.049):
        z = 0.353
        y = 0
        # Hollow tyres and wire spokes. One indexed tube surface per wheel.
        vertices = []
        faces = []
        for i in range(n):
            angle = math.tau * i / n
            for j in range(6):
                a = math.tau * j / 6
                r = 0.312 + 0.049 * math.cos(a)
                vertices.append((x + r * math.cos(angle), 0.059 * math.sin(a), z + r * math.sin(angle)))
                left = 6 * i
                right = 6 * ((i + 1) % n)
                k = (j + 1) % 6
                faces.append((left + j, left + k, right + k, right + j))
            if i % 2 == 0:
                s.beam(
                    "spoke", (x, y, z), (x + 0.293 * math.cos(angle), y, z + 0.293 * math.sin(angle)), 0.019, STEEL
                )
        s.mesh("tyre", vertices, faces, BLACK)
        s.tube("hub", (x, 0, z), 0.082, 0.164, MARINE, AXLE)
    for a, b in [
        ((-1.023, 0, 0.353), (-0.579, 0, 0.819)),
        ((-0.579, 0, 0.819), (-0.534, 0, 0.297)),
        ((-1.023, 0, 0.353), (-0.534, 0, 0.297)),
        ((-0.534, 0, 0.297), (0.811, 0, 0.345)),
        ((-0.534, 0, 0.297), (-0.153, 0, 0.863)),
        ((-0.164, 0, 0.254), (-0.181, 0, 1.143)),
        ((0.811, 0, 0.345), (1.049, 0, 0.353)),
    ]:
        s.beam("frame", a, b, 0.066, STRIPE)
    s.box("saddle", (-0.593, 0, 0.876), (0.32, 0.23, 0.093), BLACK)
    s.tube("handlebar", (-0.181, 0, 1.128), 0.05, 0.752, STEEL, AXLE)
    s.box("bin", (0.346, 0, 0.567), (0.885, 0.642, 0.446), MARINE)
    s.box("lip", (0.346, 0, 0.795), (0.93, 0.68, 0.069), HONEY)
    s.box("cover", (0.346, 0, 0.844), (0.849, 0.599, 0.033), OAK)
    for k in SIDES:
        s.box("badge", (0.369, k * 0.326, 0.551), (0.314, 0.027, 0.175), WHITE)


def bills(s):
    for i in range(8):
        s.box(
            "sheet",
            (0.427 * math.sin(i * 3), 0.384 * math.cos(i * 5), 0.004 + 0.004 * i),
            (0.304, 0.183, 0.007),
            WHITE if i % 3 else OAK,
            angle=i * 0.896,
        )
