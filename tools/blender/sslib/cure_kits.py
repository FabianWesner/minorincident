"""L10 'The Cure' residential-fringe and industrial-area kit modules (epic 32, row L10-A4).

Only the modules that the existing stock lacks: low duplex, security post, masonry garden wall (R2) and
low warehouse, service building, container stack, drum/pallet stack (R3). Everything is built from closed
solids (boxes, prisms, cylinders) at every tier; LOD1/LOD2 drop fittings and radial sides, they never
collapse panels. At most four palette materials per module. Forward is +X (`front` is added by finish()).
"""

import json
import math
import bmesh
import bpy
from . import palette, sockets, colliders
from . import export, ao
from .rescue_assets import Scene

ASSETS = (
    "bld.cure-duplex",
    "bld.cure-security-post",
    "prop.cure-garden-wall",
    "bld.cure-warehouse",
    "bld.cure-service-building",
    "prop.cure-container-stack",
    "prop.cure-drum-stack",
)


class K(Scene):
    def plain(self, name, pos, size, token, parent=None, angle=0, bevel=None):
        """Closed box. LOD0 keeps a one-segment bevel on parts >= 12 cm (light catch); small fittings stay flat."""
        obj = self.box(name, pos, size, token, parent, angle)
        if bevel is None:
            bevel = self.lod == 0 and min(size) >= 0.12
        if not bevel and "bevel" in obj.modifiers:
            obj.modifiers.remove(obj.modifiers["bevel"])
        return obj

    def prism(self, name, pts, axis, a0, a1, token, parent=None):
        """Closed prism: polygon `pts` (x,z for axis 'y'; y,z for axis 'x') extruded from a0 to a1 along `axis`."""
        count = len(pts)

        def vert(p, a):
            return (p[0], a, p[1]) if axis == "y" else (a, p[0], p[1])

        vs = [vert(p, a0) for p in pts] + [vert(p, a1) for p in pts]
        fs = [tuple(reversed(range(count))), tuple(range(count, 2 * count))]
        fs += [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
        return self.solid(name, vs, fs, token, parent)

    def solid(self, name, vs, fs, token, parent=None):
        """A closed mesh from its own vertices and faces."""
        data = bpy.data.meshes.new(name)
        data.from_pydata(vs, [], fs)
        data.materials.append(palette.mat(token))
        bm = bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(data)
        bm.free()
        obj = bpy.data.objects.new(name, data)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent or self.body
        return obj

    def on_wall(self, n, f, d, u, z, depth, width, height, token, name="part"):
        """Box on a wall whose outward normal is n=(nx,ny) at distance f: d out of the wall plane, u along it, z centre."""
        nx, ny = n
        tx, ty = -ny, nx
        pos = (nx * (f + d) + tx * u, ny * (f + d) + ty * u, z)
        size = (depth, width, height) if nx else (width, depth, height)
        return self.plain(name, pos, size, token)

    def window(self, n, f, u, z, w, h, glass="backpackTeal", frame="picketWhite"):
        """Recessed pane plus (tier-dependent) frame bars whose faces all sit in different planes."""
        self.on_wall(n, f, 0.01, u, z, 0.06, w, h, glass, "pane")
        if self.lod == 0:
            self.on_wall(n, f, 0.03, u - w / 2 - 0.06, z, 0.10, 0.12, h + 0.02, frame, "frameSide")
            self.on_wall(n, f, 0.03, u + w / 2 + 0.06, z, 0.10, 0.12, h + 0.02, frame, "frameSide")
            self.on_wall(n, f, 0.035, u, z + h / 2 + 0.06, 0.12, w + 0.36, 0.12, frame, "lintel")
            self.on_wall(n, f, 0.06, u, z - h / 2 - 0.06, 0.16, w + 0.46, 0.12, frame, "sill")
        elif self.lod == 1:
            self.on_wall(n, f, 0.04, u, z + h / 2 + 0.06, 0.10, w + 0.3, 0.12, frame, "lintel")
            self.on_wall(n, f, 0.07, u, z - h / 2 - 0.06, 0.16, w + 0.4, 0.12, frame, "sill")

    def door(self, n, f, u, z0, w, h, leaf="backpackTeal", frame="picketWhite"):
        self.on_wall(n, f, 0.02, u, z0 + h / 2, 0.08, w, h, leaf, "door")
        if self.lod < 2:
            self.on_wall(n, f, 0.045, u - w / 2 - 0.07, z0 + h / 2 + 0.06, 0.10, 0.14, h + 0.12, frame, "doorJamb")
            self.on_wall(n, f, 0.045, u + w / 2 + 0.07, z0 + h / 2 + 0.06, 0.10, 0.14, h + 0.12, frame, "doorJamb")
            self.on_wall(n, f, 0.065, u, z0 + h + 0.13, 0.14, w + 0.42, 0.16, frame, "doorHead")
            self.on_wall(n, f, 0.08, u + w * 0.32, z0 + h * 0.48, 0.06, 0.08, 0.24, frame, "handle")


CREAM, SLATE, WARM = "picketWhite", "uiDark", "windowGlow"


def sash(s, normal, face, u, z, width, height, lit=False):
    """Shadow box with an amber lower pane and a deep sill."""
    s.on_wall(normal, face, 0.02, u, z, 0.085, width + 0.126, height + 0.139, SLATE, "reveal")
    if lit or s.lod < 2:
        s.on_wall(
            normal, face, 0.073, u, z, 0.048, width - 0.059, height - 0.063, WARM if lit else SLATE, "glazing"
        )
    if s.lod < 2:
        s.on_wall(normal, face, 0.064, u, z - height / 2 - 0.06, 0.235, width + 0.298, 0.108, CREAM, "sill")
        s.on_wall(normal, face, 0.069, u, z + height / 2 + 0.055, 0.118, width + 0.203, 0.09, CREAM, "lintel")
    if not s.lod:
        for x in (-width / 2, 0, width / 2):
            s.on_wall(normal, face, 0.106, u + x, z, 0.084, 0.057, height + 0.036, CREAM, "mullion")
        s.on_wall(normal, face, 0.104, u, z + 0.192 * height, 0.08, width, 0.068, SLATE, "transom")


def cornice(s, half_x, half_y, height, color, centre=(0, 0)):
    x, y = centre
    for sign in (-1, 1):
        s.plain("coping", (x + sign * half_x, y, height), (0.17, 2 * half_y + 0.182, 0.142), color)
        s.plain("coping", (x, y + sign * half_y, height), (2 * half_x - 0.15, 0.165, 0.135), color)


def duplex(s):
    """Pair of brick row houses, steep attic with dormers and a shared porch."""
    red = "brick"
    s.plain("footing", (0, 0, 0.24), (8.766, 13.68, 0.48), CREAM)
    s.plain("townhouse", (0, 0, 3.126), (8.093, 13.282, 5.708), red)
    s.plain("belt", (0, 0, 3.24), (8.22, 13.4, 0.155), CREAM)
    s.prism("attic", [(-4.054, 5.96), (4.054, 5.96), (0, 8.48)], "y", -6.623, 6.623, red)
    for k in (-1, 1):
        roof = s.plain("roof", (k * 2.235, 0, 7.194), (5.292, 14.129 + 0.028 * k, 0.22), SLATE)
        roof.rotation_euler.y = k * 0.548
        s.plain("eaves", (k * 4.44, 0, 5.762), (0.112, 14.145, 0.192), CREAM)
        for i in range(-5, 6):
            r = s.plain("seam", (k * 2.235, i * 1.287, 7.308), (5.182, 0.039, 0.037), CREAM)
            r.rotation_euler.y = k * 0.548
        # The attic gable is also visible at either end of a row.
        for j in (-1, 1):
            for floor in (1.882, 4.553):
                sash(s, (0, k), 6.641, j * 2.06, floor, 1.116, 1.56, j == k and floor > 2)
        sash(s, (0, k), 6.624, 0, 6.82, 1.071, 0.81, True)
        y = 3.287 * k
        for sign in (-1, 1):
            for j in (-1, 1):
                u = y + 1.481 * j
                sash(s, (sign, 0), 4.047, u, 4.53, 1.301, 1.45, j == sign)
                if sign < 0 or j != k:
                    sash(s, (sign, 0), 4.047, u, 1.93, 1.458, 1.605, j != sign)
        s.door((1, 0), 4.05, y + k * 1.481, 0.489, 1.218, 2.073, SLATE)
        s.plain("stoop", (4.769, y, 0.228), (1.424, 5.052, 0.456), CREAM)
        s.plain("awning", (4.773, y, 3.004), (1.458, 5.232, 0.189), SLATE)
        for i in (-1, 1):
            s.plain("baluster", (5.292, y + 2.333 * i, 1.678), (0.135, 0.137, 2.551), CREAM)
        if s.lod < 2:
            s.plain("dormer", (2.895, y, 7.091), (1.131, 2.14, 1.446), red)
            s.plain("bonnet", (2.912, y, 7.877), (1.55, 2.405, 0.167), SLATE)
            sash(s, (1, 0), 3.461, y, 7.232, 1.5, 0.822, k > 0)
            for i in (-1, 1):
                s.plain("blind", (4.198, y + i * 2.469, 4.523), (0.098, 0.392, 1.532), SLATE)
            s.plain("porchLight", (5.039, y, 2.816), (0.336, 0.54, 0.207), WARM)
        s.plain("flue", (-1.063, y, 7.64), (0.795, 0.974, 2.61), red)
        s.plain("chimneyPot", (-1.063, y, 8.951), (0.956, 1.171, 0.158), CREAM)
    s.plain("ridge", (0, 0, 8.589), (0.398, 14.164, 0.194), SLATE)
    colliders.cuboid("body", (8.8, 13.8, 8.15), (0, 0, 4.075), s.root)


def security_post(s):
    """Twin lane windows under a ribbed, cantilevered navy canopy."""
    blue = "poloDark"
    s.plain("island", (-1.2, -2.9, 0.15), (3.8, 3.4, 0.3), CREAM)
    s.plain("booth", (-1.2, -2.9, 1.618), (3.32, 2.881, 2.669), blue)
    s.plain("visor", (-1.2, -2.9, 3.054), (3.793, 3.358, 0.204), CREAM)
    for side in (-1, 1):
        sash(s, (0, side), 1.441 - 2.9 * side, side * 1.2, 2.109, 2.836, 1.159, True)
    sash(s, (1, 0), 0.46, -2.9, 2.117, 2.249, 1.224, True)
    s.door((-1, 0), 2.86, 2.9, 0.301, 1.117, 2.201, SLATE)
    s.plain("canopy", (0, -0.389, 4.471), (9.892, 8.18, 0.495), blue)
    s.plain("fascia", (0, -0.389, 4.323), (9.92, 8.225, 0.101), CREAM)
    cornice(s, 4.853, 4.008, 4.789, SLATE, (0, -0.389))
    for x in (-3.8, 3.8):
        for y in (-3.4, 2.9):
            s.plain("column", (x, y, 2.197), (0.245, 0.263, 4.391), SLATE)
            s.plain("shoe", (x, y, 0.531), (0.417, 0.418, 1.062), CREAM)
            if s.lod < 2:
                for h in (0.271, 0.693):
                    s.plain("flash", (x, y, h), (0.426, 0.429, 0.136), blue)
                for k in (-1, 1):
                    s.beam("knee", (x, y, 3.15), (x + 1.016 * k, y, 4.246), 0.102, CREAM)
            colliders.cuboid(f"post{x}{y}", (0.4, 0.4, 4.8), (x, y, 2.4), s.root)
        sign = 1 if x > 0 else -1
        s.plain("overhead", (sign * 4.731, -0.99, 3.937), (0.139, 4.963, 0.728), SLATE)
        for k in (-1, 1):
            s.plain("laneLamp", (x, k * 1.654, 4.177), (1.709, 0.298, 0.128), WARM)
        if s.lod < 2:
            for i in range(9):
                s.plain("seam", (sign * (0.253 + i * 0.514), -0.389, 4.754), (0.093, 7.99, 0.081), SLATE)
            for k in (-1, 1):
                s.beam("arrow", (x * 1.26, 0.567, 3.67), (x * 1.26, 0.567 + 0.382 * k, 4.074), 0.124, WARM)
    colliders.cuboid("booth", (3.8, 3.4, 3.15), (-1.2, -2.9, 1.575), s.root)


def garden_wall(s):
    """Brick piers, cut stone sills and pointed wrought iron spindles."""
    stone, iron = "picketWhite", "uiDark"
    s.plain("foundation", (0, 0, 0.117), (3.08, 0.41, 0.234), stone, bevel=False)
    s.plain("infill", (0, 0, 0.563), (2.949, 0.32, 0.716), "brick", bevel=False)
    s.plain("sill", (0, 0, 0.969), (2.89, 0.425, 0.116), stone, bevel=False)
    for sign in (-1, 1):
        x = sign * 1.5
        s.plain("brickPier", (x, 0, 0.845), (0.428, 0.442, 1.69), "brick")
        s.plain("pierHat", (x, 0, 1.739), (0.54, 0.54, 0.123), stone, bevel=False)
        if s.lod < 2:
            s.plain("band", (x, 0, 1.489), (0.458, 0.49, 0.108), stone)
            s.plain("base", (x, 0, 0.212), (0.49, 0.492, 0.424), stone)
        if not s.lod:
            s.tube("urn", (x, 0, 1.849), 0.118, 0.127, iron)
    s.plain("topRail", (0, 0, 1.626), (2.76, 0.08, 0.063), iron, bevel=False)
    half = (5, 4, 1)[s.lod]
    for i in range(-half, half + 1):
        x = i * (1.138 / half)
        high = 1.929 - 0.165 * abs(i / half)
        s.plain("spindle", (x, 0, 0.502 + high / 2), (0.045, 0.054, high - 1.004), iron, bevel=False)
        if not s.lod:
            leaf = s.plain("petal", (x, 0, high - 0.065), (0.103, 0.087, 0.103), "khaki", bevel=False)
            leaf.rotation_euler.y = math.pi / 4
    if not s.lod:
        for i in range(5):
            s.plain("course", (0, 0, 0.322 + i * 0.128), (2.65, 0.337, 0.019), "khaki", bevel=False)
    colliders.cuboid("body", (3.2, 0.5, 1.6), (0, 0, 0.8), s.root)
    s.physics()


def condenser(s, x, y, base, h=1.28):
    s.plain("housing", (x, y, base + h * 0.48), (2.086, 1.841, h), CREAM)
    s.tube("fanWell", (x, y, base + h), 0.801, 0.157, SLATE)
    if s.lod < 2:
        s.tube("motor", (x, y, base + h + 0.06), 0.192, 0.18, CREAM)
        for k in range(3):
            s.plain(
                "guard", (x, y, base + h + 0.094 + 0.013 * k), (1.528, 0.061, 0.036), CREAM, angle=k * math.pi / 3
            )
    if not s.lod:
        for i in range(7):
            s.plain("intake", (x + 0.212 * (i - 3), y, base + h * 0.493), (0.128, 1.862, h * 0.64), SLATE)


def warehouse(s):
    """Sawtooth depot with three north lights and a four-bay loading dock."""
    side = "brick"
    s.plain("course", (0, 0, 0.49), (18.3, 30.3, 0.98), SLATE)
    s.plain("core", (0, 0, 3.737), (18, 30, 5.843), side)
    for i in range(3):
        x = -9.43 + i * 6.289
        s.prism("roof", [(x, 6.51), (x + 6.283, 6.51), (x + 0.395, 9.981), (x, 9.981)], "y", -15.98, 15.98, SLATE)
        for y in (-10.37, 0, 10.37):
            s.plain(
                "northLight", (x - 0.011, y, 8.35), (0.086, 9.819, 1.839), WARM if i != 1 else CREAM, bevel=False
            )
            if s.lod < 2:
                for dx in (-3, -1, 1, 3):
                    s.plain("stile", (x - 0.067, y + dx, 8.364), (0.093, 0.125, 1.899), SLATE)
        s.plain("ridge", (x - 0.029, 0, 9.711), (0.137, 31.865, 0.221), CREAM)
        for j in range(-7, 8):
            seam = s.plain("flashing", (x + 3.298, j * 2.013, 8.304), (6.725, 0.055, 0.052), CREAM)
            seam.rotation_euler.y = 0.532
    s.plain("plinth", (10.6, 0, 0.644), (3.3, 24.953, 1.286), SLATE)
    s.plain("lip", (10.63, 0, 1.295), (3.37, 25, 0.154), CREAM)
    s.plain("marquee", (10.72, 0, 5.887), (3.834, 25.462, 0.298), SLATE)
    s.plain("edge", (12.597, 0, 5.923), (0.176, 25.521, 0.167), CREAM)
    for y in (-9, -3, 3, 9):
        s.plain("bay", (9.05, y, 3.456), (0.291, 4.35, 4.24), SLATE)
        s.plain("shutter", (9.2, y, 3.323), (0.084, 3.941, 3.829), CREAM, bevel=False)
        s.plain("transom", (9.25, y, 4.495), (0.095, 3.826, 0.567), WARM, bevel=False)
        if s.lod < 2:
            for side_sign in (-1, 1):
                u = y + side_sign * 2.451
                s.beam("knee", (9.061, u, 4.133), (11.959, u, 5.836), 0.174, SLATE)
                s.plain("rubber", (12.317, u, 0.751), (0.291, 0.336, 0.892), SLATE)
            if not s.lod:
                for k in range(7):
                    s.plain("slat", (9.263, y, 1.537 + 0.382 * k), (0.078, 3.872, 0.037), SLATE)
    for k in (-1, 1):
        s.tube("bollard", (13.506, k * 12.761, 0.715), 0.136, 1.43, WARM)
        for u in (-6.084, 0, 6.084):
            sash(s, (0, k), 15, u, 4.774, 4.21, 1.94, u != 0)
            s.plain("corner", (u - 2.703, k * 15.044, 3.244), (0.448, 0.517, 6.471), side)
    for i in range(5):
        sash(s, (-1, 0), 9, (i - 2) * 5.798, 4.75, 4.539, 2.104, i % 2 == 1)
    colliders.cuboid("body", (18.3, 30.3, 9.1), (0, 0, 4.55), s.root)
    colliders.cuboid("dock", (3.3, 25, 1.32), (10.6, 0, 0.66), s.root)


def service_building(s):
    """Copper-red switch house with inset roof, vents and a service shutter."""
    s.plain("footing", (0, 0, 0.319), (10.185, 8.183, 0.638), SLATE)
    s.plain("switchHouse", (0, 0, 2.478), (9.826, 7.743, 4.684), "brick")
    s.plain("roof", (0, 0, 4.823), (10.091, 8.051, 0.229), SLATE)
    cornice(s, 5, 3.996, 5.011, CREAM)
    for i in (-1, 1):
        condenser(s, -2.631, i * 1.76, 4.918)
        s.tube("pipe", (-4.384, 2.849 * i, 5.899), 0.276, 2.016, SLATE)
        s.tube("hood", (-4.384, 2.849 * i, 6.906), 0.427, 0.191, CREAM)
        for j in (-1, 1):
            sash(s, (0, i), 3.872, j * 2.39, 2.569, 2.92, 1.352, i == j)
        sash(s, (-1, 0), 4.913, i * 1.831, 2.488, 2.161, 1.712, True)
        s.door((1, 0), 4.913, 0.855 * i, 0.252, 1.236, 3.041, SLATE)
        s.plain("guide", (5.01, i * 2.073, 1.765), (0.256, 0.181, 3.529), WARM)
    s.plain("step", (5.48, 0, 0.113), (1.244, 3.576, 0.226), CREAM)
    s.plain("awning", (5.442, 0, 3.814), (1.414, 4.709, 0.156), SLATE)
    s.plain("strip", (5.856, 0, 3.692), (0.261, 3.563, 0.108), WARM)
    colliders.cuboid("body", (10.2, 8.2, 5.2), (0, 0, 2.6), s.root)


def container(s, cx, cy, bottom, yaw, color):
    """Freight module. Keep guide markings on the upper surface even at distance."""

    def part(name, x, y, z, dims, token):
        pos = (cx + math.cos(yaw) * x - math.sin(yaw) * y, cy + math.sin(yaw) * x + math.cos(yaw) * y, bottom + z)
        s.plain(name, pos, dims, token, angle=yaw, bevel=False)

    part("box", 0, 0, 1.238, (6.017, 2.447, 2.471), color)
    for k in (-1, 1):
        part("roofRail", 0, k * 1.164, 2.443, (6.1, 0.145, 0.114), SLATE)
        part("endFrame", k * 3.007, 0, 1.236, (0.08, 2.358, 2.385), SLATE)
        part("door", k * 3.045, 0, 1.231, (0.017, 2.192, 2.166), color)
        for j in (-1, 1):
            part("lever", k * 3.062, j * 0.386, 1.193, (0.035, 0.059, 2.11), CREAM)
            part("lock", k * 2.914, j * 1.199, 1.227, (0.177, 0.124, 2.457), SLATE)
        part("band", k * 2.337, 0, 2.472, (0.139, 2.276, 0.03), CREAM)
        n = (11, 6, 3)[s.lod]
        for i in range(n):
            part("channel", (i - (n - 1) / 2) * 5.148 / (n - 1), k * 1.243, 1.272, (0.146, 0.092, 2.091), color)
        part("cargoMark", -1.621, k * 1.301, 1.592, (1.203, 0.041, 0.568), CREAM)
        if not s.lod:
            part("code", -1.621, k * 1.326, 1.599, (0.964, 0.025, 0.201), SLATE)
            for j in range(5):
                part("stiffener", 0, k * (0.158 + j * 0.201), 2.463, (4.134, 0.069, 0.056), color)


def container_stack(s):
    container(s, 0, -1.34, 0, 0, "backpackTeal")
    container(s, 0, 1.34, 0, math.pi, "survivorRed")
    container(s, 0, 0, 2.493, math.pi / 2, "survivorRed")
    colliders.cuboid("body", (6.1, 6.1, 5.2), (0, 0, 2.6), s.root)
    s.physics()


def drum_stack(s):
    """Two tiers of banded fuel drums with sealed caps in a timber carrier."""
    timber = "woodWarm"
    for k in range(2):
        bed = k * 1.066
        s.plain("tray", (0, 0, bed + 0.074), (1.28, 1.071, 0.148), timber, bevel=False)
        for side in (-1, 1):
            s.plain("slot", (0.344 * side, 0, bed + 0.071), (0.367, 1.084, 0.069), SLATE, bevel=False)
        for i in range(4):
            x = -0.312 if i % 2 else 0.312
            y = -0.267 if i < 2 else 0.267
            color = "backpackTeal" if (i + k) % 3 else "survivorRed"
            s.tube("drum", (x, y, bed + 0.601), 0.251, 0.903, color)
            rings = (0.239, 0.43, 0.822, 1.026) if not s.lod else (0.39, 0.875)
            for h in rings:
                s.tube("hoop", (x, y, bed + h), 0.262, 0.042, SLATE)
            if not s.lod or k:
                s.tube("bung", (x - 0.12, y, bed + 1.054), 0.046, 0.043, SLATE)
            if not s.lod:
                s.plain("stencil", (x, y, bed + 0.63), (0.182, 0.511, 0.161), timber, bevel=False)
    if s.lod < 2:
        for i in (-1, 1):
            s.plain("binding", (0.277 * i, -0.543, 1.04), (0.068, 0.028, 2.079), SLATE, bevel=False)
    s.physics("heavy", 300)
    colliders.cuboid("body", (1.3, 1.1, 2.2), (0, 0, 1.1), s.root)


RECIPES = {
    "bld.cure-duplex": duplex,
    "bld.cure-security-post": security_post,
    "prop.cure-garden-wall": garden_wall,
    "bld.cure-warehouse": warehouse,
    "bld.cure-service-building": service_building,
    "prop.cure-container-stack": container_stack,
    "prop.cure-drum-stack": drum_stack,
}


def refine(obj, step):
    """Cut the mesh with axis-aligned planes every `step` metres so the per-vertex AO bake resolves big walls
    and roofs instead of interpolating four corner values (regular grid, no slivers)."""
    if not step:
        return
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for axis in range(3):
        values = [v.co[axis] for v in bm.verts]
        c = math.ceil(min(values) / step) * step
        while c < max(values):
            normal = [0, 0, 0]
            normal[axis] = 1
            geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
            bmesh.ops.bisect_plane(
                bm, geom=geom, dist=1e-5, plane_co=[c * (k == axis) for k in range(3)], plane_no=normal
            )
            c += step
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()


# Longest triangle edge per tier before the AO bake (metres) and the AO floor that keeps the palette readable.
REFINE = {
    "bld.cure-duplex": (3.4, 5.2, 0),
    "bld.cure-security-post": (2.0, 3.0, 0),
    "bld.cure-warehouse": (4.8, 8.5, 0),
    "bld.cure-service-building": (3.4, 5.4, 0),
}  # small props keep their authored faces (AO floor only)
AO_FLOOR = 0.7


def finish(s, path):
    export.merge_by_material(s.root, s.protected)
    bpy.context.view_layer.update()
    meshes = [o for o in s.root.children_recursive if o.type == "MESH"]
    points = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    low = [min(p[k] for p in points) for k in range(3)]
    high = [max(p[k] for p in points) for k in range(3)]
    sockets.empty("front", (high[0], 0, 0), s.root)
    if "ss_physics" in s.root:
        physics = json.loads(s.root["ss_physics"])
        physics["centerOfMass"] = [(low[0] + high[0]) / 2, (low[2] + high[2]) / 2, -(low[1] + high[1]) / 2]
        s.root["ss_physics"] = json.dumps(physics)
    for o in meshes:
        refine(o, REFINE.get(s.asset, (0, 0, 0))[s.lod])
    ao.bake_all(meshes, 16)
    for o in meshes:  # bounded AO contrast, like the evac bus: contact shading without black walls
        for value in o.data.color_attributes["ao"].data:
            value.color = tuple(AO_FLOOR + (1 - AO_FLOOR) * c for c in value.color[:3]) + (1,)
    export.glb(s.root, path)
    tris = 0
    for o in meshes:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    return {
        "triangles": tris,
        "dimensions": {"x": high[0] - low[0], "y": high[2] - low[2], "z": high[1] - low[1], "tolerance": 0.1},
    }


def build_set(asset, directory):
    from pathlib import Path

    directory = Path(directory)
    stats = {}
    for lod in (0, 1, 2):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        s = K(asset, lod)
        RECIPES[asset](s)
        stats["lod" + str(lod)] = finish(
            s, directory / ("model" + ("" if lod == 0 else ".lod" + str(lod)) + ".glb")
        )
    (directory / "lod-stats.json").write_text(json.dumps(stats, indent=2) + "\n")
    return stats
