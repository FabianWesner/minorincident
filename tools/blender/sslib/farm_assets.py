"""Farmyard stock. Metres, Z up, +X forward."""

import math
import random
import bpy
from mathutils import Vector
from .palette import mat


def mesh(root, name, vertices, faces, token):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    data.materials.append(mat(token))
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = root
    return obj


def box(root, name, at, size, token, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    obj.rotation_euler = rotation
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.parent = root
    obj.data.materials.append(mat(token))
    return obj


def rod(root, name, a, b, radius, token, sides=6):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=(b - a).length, location=(a + b) / 2)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_euler = (b - a).to_track_quat("Z", "Y").to_euler()
    obj.parent = root
    obj.data.materials.append(mat(token))
    return obj


def fold_palette(obj):
    """Bake rigid palette faces to one material; district batching retains their RGB."""
    data = obj.data
    white = mat("picketWhite")
    base = white.diffuse_color[:3]
    layer = data.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="CORNER")
    for polygon in data.polygons:
        rgb = data.materials[polygon.material_index].diffuse_color[:3]
        for loop in polygon.loop_indices:
            layer.data[loop].color = (*[rgb[i] / base[i] for i in range(3)], 1)
        polygon.material_index = 0
    data.color_attributes.active_color = layer
    data.materials.clear()
    data.materials.append(white)


SIDES = (-1, 1)


def bulb(root, centre, radii, token, sides, bands=4):
    """Latitude rings and single poles, also used for distant closed shapes."""
    verts, faces = [], []

    def add(x, y, z):
        verts.append(tuple(a + b * c for a, b, c in zip(centre, radii, (x, y, z))))

    add(0, 0, -1)
    for row in range(1, bands):
        phi = -math.pi / 2 + row * math.pi / bands
        start = len(verts)
        for k in range(sides):
            a = math.tau * k / sides
            add(math.cos(phi) * math.cos(a), math.cos(phi) * math.sin(a), math.sin(phi))
            i, j = start + k, start + (k + 1) % sides
            faces.append((0, j, i) if row == 1 else (i - sides, j - sides, j, i))
    peak = len(verts)
    add(0, 0, 1)
    for k in range(sides):
        faces.append((start + k, start + (k + 1) % sides, peak))
    skin = mesh(root, "rounded", verts, faces, token)
    for face in skin.data.polygons:
        face.use_smooth = True


def stock(root, lod, dairy=False):
    """Animals on one flank with the lower feet ahead of the trailing pair."""
    coat = "woodWarm" if dairy else "khaki"
    socks = "hairChestnut"
    pale = "bandage"
    if lod == 2:
        from .lodbox import lens, beam

        lens(root, "flank", (-0.23, -0.27, 0.356), (0.926, 0.55, 0.356), coat, 6, ((-0.59, 0.94), (0.58, 0.93)), 0.32)
        lens(root, "head", (0.846, -0.244, 0.25), (0.424, 0.301, 0.26), socks, 6, ())
        for side in SIDES:
            beam(
                root,
                "legs",
                (side * 0.55 - 0.18, 0.02, 0.319),
                (side * 0.682 - 0.18, 0.943, 0.161),
                0.327,
                socks,
                caps=(),
            )
        lens(root, "muzzle", (1.048, -0.18, 0.175), (0.191, 0.211, 0.144), pale, 4, ())
        return
    n = (12, 8)[lod]
    bulb(root, (-0.23, -0.27, 0.356), (0.89, 0.51, 0.356), coat, n, (6, 4)[lod])
    bulb(root, (0.81, -0.24, 0.241), (0.37, 0.26, 0.24), socks, n, (5, 4)[lod])
    for side in SIDES:
        for i in SIDES:
            hip = (side * 0.55 - 0.18 + i * 0.06, 0.024, 0.31 + i * 0.144)
            knee = (hip[0] + side * 0.12, 0.468, hip[2] - 0.07)
            foot = (knee[0] - i * 0.126, 0.82 + i * 0.065, 0.123 + i * 0.05)
            rod(root, "thigh", hip, knee, 0.136, coat, 6 if not lod else 4)
            rod(root, "ankle", knee, foot, 0.079, socks, 6 if not lod else 4)
            if not lod:
                bulb(root, foot, (0.097, 0.12, 0.064), "uiDark", 6, 3)
    bulb(root, (0.56, -0.32, 0.27), (0.34, 0.24, 0.214), coat, n, 3)
    bulb(root, (1.05, -0.182, 0.175), (0.171, 0.211, 0.144), pale, n, 3)
    bulb(root, (0.745, -0.43, 0.418), (0.155, 0.185, 0.087), socks, n, 3)
    if not lod:
        bulb(root, (0.914, -0.337, 0.468), (0.043, 0.024, 0.015), "uiDark", 6, 2)
        for x, y, z in [(-0.59, -0.34, 0.624), (0.108, -0.14, 0.616)]:
            bulb(root, (x, y, z), (0.235, 0.163, 0.056), pale, 8, 3)
        if dairy:
            rod(root, "horn", (0.68, -0.125, 0.391), (0.625, -0.09, 0.683), 0.042, pale)


def scarecrow(root, lod):
    if lod == 2:
        from .lodbox import lens, beam

        beam(root, "post", (0, 0, 0), (0, 0, 1.4), 0.111, "woodWarm", caps=(), spin=0)
        beam(root, "sleeves", (-0.824, 0, 1.47), (0.824, 0, 1.68), 0.223, "poloDark", caps=())
        lens(root, "shirt", (0, 0, 1.36), (0.371, 0.192, 0.452), "tealDark", 5)
        lens(root, "head", (0, 0, 1.98), (0.212, 0.193, 0.31), "canvasTan", 4)
        mesh(
            root,
            "brim",
            [(0.31 * math.cos(i * math.pi / 4), 0.31 * math.sin(i * math.pi / 4), 2.071) for i in range(8)]
            + [(0, 0, 2.172)],
            [(i, (i + 1) % 8, 8) for i in range(8)],
            "woodWarm",
        )
        return
    n = (10, 6)[lod]
    wood = "khakiSeam"
    rod(root, "stake", (0, 0, 0), (0, 0, 1.9), 0.056, wood, n)
    rod(root, "yoke", (-0.824, 0, 1.47), (0.824, 0, 1.68), 0.054, wood, n)
    bulb(root, (0, 0, 1.36), (0.365, 0.202, 0.448), "tealDark", n, 4)
    bulb(root, (0, 0, 1.94), (0.211, 0.176, 0.263), "canvasTan", n, 4)
    rod(root, "brim", (0, 0, 2.079), (0.015, 0, 2.134), 0.31, wood, n)
    rod(root, "crown", (0, 0, 2.096), (0.03, 0, 2.287), 0.168, "trouser", n)
    for side in SIDES:
        rod(root, "sleeve", (0, 0, 1.581), (side * 0.62, 0, 1.56 + side * 0.082), 0.116, "poloDark", n)
        for y in SIDES:
            bulb(root, (side * 0.09, y * 0.165, 1.986), (0.037, 0.023, 0.039), "uiDark", 4, 2)
    if not lod:
        rod(root, "kerchief", (0, 0, 1.721), (0, 0, 1.807), 0.193, "survivorRed", n)
        for side in SIDES:
            box(root, "patch", (0.143, 0.147 * side, 1.331), (0.102, 0.053, 0.131), "brass", (0, 0.3, 0))
            for j in range(4):
                rod(
                    root,
                    "straw",
                    (0.53 * side, 0, 1.555 + side * 0.074),
                    (0.786 * side, 0.074 * (j - 2), 1.417 + j * 0.062),
                    0.019,
                    "khakiLight",
                    4,
                )


def irrigator(root, lod):
    if lod:
        from .lodbox import beam

        beam(root, "trunk", (-6, 0, 2.045), (6, 0, 2.045), 0.187, "plaidBlue", caps=())
        for x in (-5, 0, 5):
            for side in SIDES:
                y = side * 0.6
                if lod == 1:
                    beam(root, "outrigger", (x, 0, 2.045), (x, y, 0.071), 0.144, "poloDark", spin=0)
                    rod(root, "wheel", (x, 0.538 * side, 0.24), (x, 0.689 * side, 0.24), 0.239, "uiDark", 6)
                else:
                    mesh(
                        root,
                        "outrigger",
                        [(x + dx, 0, 2.045) for dx in (-0.08, 0.08)]
                        + [(x + dx, y, 0.071) for dx in (-0.08, 0.08)]
                        + [(x - side * 0.074, dy, 2.045) for dy in (-0.074, 0.074)]
                        + [(x - side * 0.074, y + dy, 0.071) for dy in (-0.074, 0.074)],
                        [(0, 1, 3, 2), (4, 5, 7, 6)],
                        "poloDark",
                    )
                    mesh(
                        root,
                        "wheel",
                        [
                            (x + dx, y + (0.014 + dz * sign) * side, z)
                            for dx, sign in ((-0.235, 1), (0.235, -1))
                            for dz, z in ((-0.075, 0), (0.075, 0.478))
                        ],
                        [(0, 1, 3, 2)],
                        "uiDark",
                    )
            mesh(
                root, "brace", [(x, y, z) for y in (-0.54, 0.54) for z in (0.455, 0.525)], [(0, 1, 3, 2)], "denimLight"
            )
        for x in range(-5, 6, 2):
            if lod == 1:
                beam(root, "hose", (x, 0, 2.03), (x, 0, 1.29), 0.088, "navy", caps=(), spin=0)
            elif abs(x) == 3:
                mesh(
                    root,
                    "hose",
                    [(x + dx, 0, z) for dx in (-0.091, 0.091) for z in (1.29, 2.03)],
                    [(0, 1, 3, 2)],
                    "navy",
                )
        if lod == 2:
            for x in (-1, 1):
                mesh(root, "drop", [(x - 0.082, 0, 2.04), (x + 0.082, 0, 2.04), (x, 0, 1.29)], [(0, 1, 2)], "navy")
        for x in (-5, 0):
            for end in (x, x + 5):
                if lod == 1:
                    beam(root, "wire", (end, 0, 2.023), (x + 2.5, 0, 1.31), 0.063, "silver", caps=())
                else:
                    mesh(
                        root, "wire", [(end, 0, 2.023), (x + 2.5, 0, 1.239), (x + 2.5, 0, 1.389)], [(0, 1, 2)], "silver"
                    )
        return
    n = 10
    rod(root, "trunk", (-6, 0, 2.045), (6, 0, 2.045), 0.092, "plaidBlue", n)
    for x in (-5, 0, 5):
        for side in SIDES:
            rod(root, "outrigger", (x, 0, 2.045), (x, side * 0.6, 0.071), 0.072, "poloDark", n)
            rod(root, "wheel", (x, 0.538 * side, 0.24), (x, 0.689 * side, 0.24), 0.239, "uiDark", 8)
        box(root, "brace", (x, 0, 0.49), (0.09, 1, 0.067), "denimLight")
    for x in range(-5, 6, 2):
        rod(root, "hose", (x, 0, 2.03), (x, 0, 1.32), 0.036, "navy", 4)
        rod(root, "nozzle", (x, 0, 1.39), (x, 0, 1.29), 0.088, "brass", 4)
    for x in (-5, 0):
        rod(root, "wire", (x, 0, 2.023), (x + 2.5, 0, 1.31), 0.031, "silver", 4)
        rod(root, "wire", (x + 2.5, 0, 1.31), (x + 5, 0, 2.023), 0.031, "silver", 4)


def corn(root, lod):
    """Amber tassels above curved leaves. The same seed preserves each row on approach."""
    rng = random.Random(261)
    verts, faces = [], []

    def blade(start, end, width, arc):
        axis = Vector(end) - Vector(start)
        sideways = Vector((axis.y, -axis.x, 0)).normalized() * width
        last = len(verts)
        for i in range(3):
            p = Vector(start) + axis * (i * 0.5)
            if i == 1:
                p.z += arc
            if i == 2:
                verts.append(p)
                faces.append((last + 2, last + 3, last + 4))
            else:
                verts.extend([p - sideways, p + sideways])
        faces.append((last, last + 1, last + 3, last + 2))

    for row in range(10):
        for k in range(10):
            x = (row - 4.5) * 1.08
            y = (k - 4.5) * 1.09 + rng.uniform(-0.06, 0.06)
            h = 1.69 + rng.random() * 0.73
            # Overlapping, upright leaf fans. Keep a broad face to the game
            # camera at every distance, with no diagonal across adjacent rows.
            a = len(verts)
            bend = 0.06 if (row + k) % 2 else -0.06
            verts.extend([(x-0.49,y-0.38,0.06), (x+0.49,y+0.38,0.06),
                          (x+0.49,y+0.38+bend,h), (x-0.49,y-0.38+bend,h)])
            faces.extend([(a, a+1, a+2), (a, a+2, a+3)])
            # Folded leaf pairs share their plan outline across distance tiers.
            # The near model repeats that whorl farther up the stalk.
            for i in range((8, 4, 3)[lod]):
                t = (i % 3) * math.tau / 3 + k * 1.39 + row * .73
                height = h * (.19 + i * (.087, .162, .205)[lod])
                dx, dy = .53 * math.cos(t), .53 * math.sin(t)
                a = len(verts)
                verts.extend([(x,y,height), (x+.5*dx-.24*dy,y+.5*dy+.24*dx,height+.275),
                              (x+dx,y+dy,height-.105), (x+.5*dx+.24*dy,y+.5*dy-.24*dx,height+.275)])
                faces.extend([(a,a+1,a+2),(a,a+2,a+3)])
            if lod < 2:
                blade((x + 0.08, y, h - 0.26), (x + 0.21, y + 0.09, h + 0.22), 0.12, 0.112)
    shades = ("apronOlive", "apronSage", "oliveLight", "khaki", "brass", "canvasTan")
    obj = mesh(root, "maize", verts, faces, shades[0])
    for color in shades[1:]:
        obj.data.materials.append(mat(color))
    # A blade has a triangle and a quad. Keep both the same colour, even at the tassel.
    bands = ((2, 0, 0, 1, 1, 2, 1, 2, 3, 5), (2, 0, 1, 2, 3, 5), (2, 0, 1, 2))[lod]
    for face in obj.data.polygons:
        obj_blade = (face.index // 2) % len(bands)
        face.material_index = bands[obj_blade]


def casting(root, at, length, beam, height, token, lod):
    """Fold the four shoulders of a sheet-metal cover."""
    if lod == 2:
        box(root, "casting", at, (length, beam, height), token)
        return
    x, y, z = at
    rim = 0.16 * min(length, beam, height)
    points = []
    for h, cut in ((-height / 2, 0), (height / 2 - rim, 0), (height / 2, rim)):
        a, b = length / 2 - cut, beam / 2 - cut
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            points.append((x + sx * a, y + sy * b, z + h))
    faces = [(3, 2, 1, 0), (8, 9, 10, 11)]
    for i in range(8):
        j = i + 1 if i % 4 != 3 else i - 3
        faces.append((i, j, j + 4, i + 4))
    mesh(root, "casting", points, faces, token)


def wheels(root, lod, axles, paint):
    rubber = "uiDark"
    for x, gauge, r in axles:
        for side in SIDES:
            n = (16, 9, 6)[lod]
            y = gauge * side

            def hub(d1, d2, radius, tint):
                rod(root, "wheel", (x, y + d1 * side, r), (x, y + d2 * side, r), radius, tint, n)

            hub(-0.232, 0.183, r, rubber)
            hub(0.161, 0.197, r * 0.64, paint)
            hub(0.186, 0.219, r * 0.39, "trouser")
            hub(0.212, 0.234, r * 0.21, "silver")
            if lod:
                continue
            for j in range(14):
                a = j * math.tau / 14
                box(
                    root,
                    "tyre lug",
                    (x + (r - 0.012) * math.sin(a), y, r + (r - 0.012) * math.cos(a)),
                    (0.104, 0.385, 0.063),
                    "leatherEdge",
                    (0, a, 0.268 * side),
                )


def vehicle(root, lod, combine, burned):
    paint = "pantsDark" if burned else "hoodieShade" if combine else "tealLight"
    iron = "navy"
    trim = "trouserSeam" if burned else "canvasTan"
    glass = "uiDark" if burned else "blueTrim"
    centre = -0.51
    axles = (
        ((-2.13, 1.08, 0.46), (0.63, 1.08, 0.782)) if combine else ((-1.09, 0.864, 0.735), (1.134, 0.861, 0.448))
    )
    wheels(root, lod, axles, trim)
    casting(root, (centre if combine else 0, 0, 0.667), 4.4 if combine else 3.48, 1.435, 0.38, iron, lod)
    if combine:
        casting(root, (-1.64, 0, 1.394), 2.71, 2.035, 1.35, paint, lod)
        casting(root, (-1.45, 0, 2.166), 2.102, 2.217, 0.46, trim, lod)
        casting(root, (1.574, 0, 0.75), 1.515, 1.639, 0.628, paint, lod)
        x = 0.39
        box(root, "tray", (2.75, 0, 0.37), (1.105, 3.588, 0.165), iron)
        rod(root, "reel", (2.803, -1.69, 0.75), (2.803, 1.69, 0.75), 0.335, paint, (12, 8, 4)[lod])
        for i in range(8):
            box(root, "rake", (3.236, -1.59 + i * 0.452, 0.367), (0.35, 0.04, 0.05), trim)
        for k in SIDES:
            rod(root, "bearing", (2.801, 1.64 * k, 0.75), (2.801, 1.753 * k, 0.75), 0.391, iron, 6 if lod==2 else 8)
        rod(root, "auger", (-1.578, 0.96, 2.051), (-3.03, 1.148, 2.309), 0.133, paint, 8)
        rod(root, "discharge", (-3.03, 1.148, 2.309), (-3.148, 1.148, 1.982), 0.151, iron, 8)
    else:
        casting(root, (1.032, 0, 1.19), 1.55, 1.15, 0.733, paint, lod)
        box(root, "grille", (1.813, 0, 1.196), (0.072, 0.93, 0.533), iron)
        x = -0.396
        rod(root, "stack", (0.631, 0.448, 1.46), (0.631, 0.448, 2.294), 0.077, iron, 10)
        rod(root, "cap", (0.61, 0.448, 2.251), (0.771, 0.448, 2.353), 0.091, iron, 8)
        box(root, "bumper", (1.811, 0, 0.678), (0.221, 1.46, 0.236), trim)
        for i in range(7):
            box(root, "fin", (1.856, -0.375 + i * 0.125, 1.207), (0.021, 0.055, 0.439), paint)
        for side in SIDES:
            box(root, "lamp", (1.803, 0.443 * side, 1.495), (0.095, 0.221, 0.135), trim)
            casting(root, (-1.105, 0.746 * side, 1.519), 1.45, 0.611, 0.156, paint, lod)
    casting(root, (x, 0, 1.22), 1.249, 1.323, 0.714, paint, lod)
    casting(root, (x, 0, 2.045), 1.193, 1.262, 1.067, glass, lod)
    casting(root, (x, 0, 2.633), 1.473, 1.56, 0.214, trim, lod)
    for side in SIDES:
        y = 0.634 * side
        box(root, "belt", (x, y, 1.54), (1.263, 0.08, 0.096), trim)
        for k in SIDES:
            box(root, "post", (x + 0.569 * k, y, 2.053), (0.078, 0.073, 1.045), paint)
        if lod:
            continue
        box(root, "mirror", (x + 0.519, side * 0.859, 2.214), (0.114, 0.162, 0.26), iron)
        rod(root, "support", (x + 0.52, y, 2.326), (x + 0.52, side * 0.894, 2.326), 0.027, trim)
        box(root, "step", (x + 0.39, side * 0.79, 0.574), (0.676, 0.259, 0.07), trim)
        box(root, "handle", (x - 0.308, side * 0.677, 1.708), (0.245, 0.062, 0.047), trim)
        box(root, "window", (x - 0.143, y, 2.103), (0.054, 0.046, 0.908), paint)
        if not burned:
            rod(
                root,
                "light",
                (x + 0.707, 0.441 * side, 2.637),
                (x + 0.783, 0.441 * side, 2.637),
                0.102,
                "windowGlow",
                10,
            )


def gables(root, lod, width, depth, eave, ridge, gap, wall, trim, burned):
    half = width / 2
    for side in SIDES:
        y = side * depth / 2
        face = y + side * 0.122
        for sign in SIDES:
            w = (width - gap) / 2
            x = sign * (gap + w) / 2
            box(root, "portal", (x, y, eave / 2), (w, 0.18, eave), wall)
            box(root, "jamb", (sign * (gap / 2 + 0.088), face, 1.128), (0.154, 0.104, 2.25), trim)
            box(root, "corner", (sign * half, face, eave / 2), (0.215, 0.15, eave), trim)
            if lod == 2:
                continue
            box(root, "shutter", (x, face, 1.437), (0.955, 0.045, 1.213), trim)
            box(root, "reveal", (x, face + 0.033 * side, 1.437), (0.813, 0.07, 1.05), "navy")
            box(root, "transom", (x, face + 0.08 * side, 1.469), (0.921, 0.065, 0.096), trim)
            if burned:
                box(
                    root,
                    "repair",
                    (x, face + 0.13 * side, 1.212),
                    (1.2, 0.061, 0.17),
                    "trouserSeam",
                    (0, 0.43 * side, 0),
                )
            else:
                box(root, "mullion", (x, face + 0.089 * side, 1.44), (0.081, 0.042, 1.09), trim)
                box(root, "sill", (x, face + 0.117 * side, 0.803), (1.127, 0.254, 0.092), "silver")
            if not lod:
                for k in range(10):
                    box(
                        root,
                        "rib",
                        (x - w * 0.44 + k * w * 0.097, y + 0.093 * side, eave / 2),
                        (0.031, 0.033, eave - 0.066),
                        "pantsCargo" if burned else "trouser",
                    )
        box(root, "beam", (0, y, (eave + 2.2) / 2), (gap, 0.196, eave - 2.2), wall)
        box(root, "lintel", (0, face, 2.255), (gap + 0.33, 0.138, 0.145), trim)
        mesh(root, "loft", [(-half, y, eave), (half, y, eave), (0, y, ridge)], [(0, 1, 2)], wall)
        box(root, "stringer", (0, face, eave), (width + 0.09, 0.15, 0.142), trim)
        if lod == 2:
            continue
        for sign in SIDES:
            rod(root, "truss", (sign * half, face, eave), (0, face, ridge), 0.102, trim, 5)
            rod(
                root,
                "strut",
                (sign * 0.65, face, eave),
                (sign * half * 0.52, face, eave + (ridge - eave) * 0.48),
                0.064,
                trim,
                5,
            )
        rod(root, "roundel", (0, y, eave + 0.42), (0, face + side * 0.067, eave + 0.42), 0.273, trim, 12)
        rod(root, "vent", (0, face, eave + 0.42), (0, face + side * 0.084, eave + 0.42), 0.198, "navy", 12)


def building(root, lod, house, burned):
    """Match both clearances and the independent destruction zones of the farm."""
    w, d, eave, ridge, gap = (8, 7, 2.55, 3.72, 1.8) if house else (7, 8, 3.35, 5.18, 2.8)
    wall = "pantsDark" if burned else "poloDark" if house else "brick"
    trim = "trouserSeam" if burned else "shirt"
    roof = "uiDark" if burned else "denim"
    gables(root, lod, w, d, eave, ridge, gap, wall, trim, burned)
    pitch = math.atan2(ridge - eave, w / 2)
    span = math.hypot(w / 2, ridge - eave)
    for side in SIDES:
        x = side * w / 2
        box(root, "wall", (x, 0, eave / 2), (0.18, d, eave), wall)
        box(root, "foundation", (x, 0, 0.19), (0.285, d, 0.38), "pantsCargo")
        box(root, "gutter", (x + side * 0.14, 0, eave - 0.08), (0.153, d + 0.47, 0.19), roof)
        for k in range(6):
            y = (k - 2.5) * d / 6
            box(root, "batten", (x + side * 0.096, y, eave / 2), (0.117, 0.098, eave), trim)
        count = (13, 7, 4)[lod] if house else (12, 8, 6)[lod]
        for k in range(count):
            y = (k + 0.5 - count / 2) * (d + 0.38) / count
            # A missing lower course shows the truss, never a white roof gap.
            broken = burned and (k + side) % 3 == 1
            r = 0.52 if broken else 1
            if not house and abs(y + side) < 1.6:
                r = .19 + .28 * abs(y + side)
                box(root, "exposed rafter", (x/2, y, (ridge+eave)/2-.11),
                    (span, .13, .16), "trouserSeam", (0, pitch*side, 0))
            box(
                root,
                "pitch",
                (x * r / 2, y, ridge - (ridge - eave) * r / 2),
                ((span + 0.29) * r, (d + 0.38) / count, 0.135),
                roof,
                (0, pitch * side, 0),
            )
            if lod == 2 or r < 1:
                continue
            box(
                root,
                "standing seam",
                (x / 2, y, ridge - (ridge - eave) / 2 + 0.075),
                (span + 0.22, 0.044, 0.116),
                "navySeam" if burned else "denimLight",
                (0, pitch * side, 0),
            )
        if not lod:
            for i in range(13):
                box(
                    root,
                    "siding",
                    (x + side * 0.092, 0, 0.451 + i * (eave - 0.44) / 13),
                    (0.035, d - 0.26, 0.05),
                    "trouserSeam" if burned else "hairCopper" if not house else "tealDark",
                )
    rod(root, "ridge", (0, -d / 2 - 0.24, ridge), (0, d / 2 + 0.24, ridge), 0.137, roof, 8)
    if house:
        box(root, "stack", (-2, d * 0.22, 2.2), (0.65, 0.65, 3.8), "trouser" if burned else "brick")
        box(root, "coping", (-2, d * 0.22, 4.017), (0.75, 0.75, 0.146), trim)
        if lod < 2:
            for k in range(5):
                box(root, "course", (-2, d * 0.22, 3.26 + k * 0.14), (0.667, 0.667, 0.038), trim)
    else:
        n = (18, 10, 6)[lod]
        rod(root, "silo", (4.3, 2.55, 0), (4.3, 2.55, 3.79), 0.78, "pantsDark" if burned else "plaidBlue", n)
        bulb(root, (4.3, 2.55, 3.73), (0.788, 0.788, 0.618), roof, n, 4)
        if lod < 2:
            for k in range(6):
                h = 0.3 + k * 0.645
                rod(root, "band", (4.3, 2.55, h), (4.3, 2.55, h + 0.074), 0.795, trim, n)
        for y in (-0.75, -2.2):
            rod(
                root,
                "bale",
                (4.32, y - 0.54, 0.55),
                (4.32, y + 0.54, 0.55),
                0.55,
                "trouser" if burned else "khaki",
                n,
            )
            if not lod:
                for k in SIDES:
                    rod(root, "binding", (4.32, y + 0.29 * k, 0.55), (4.32, y + 0.34 * k, 0.55), 0.561, trim, n)
