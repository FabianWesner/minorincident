"""Long-john courier bicycle. +X forward, Z up. Dimensions in unscaled metres."""

import itertools
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector
from sslib import ao, export, palette, sockets

TEAL, SEA, AQUA = "139f99", "103d50", "48d7bd"
ORANGE, GOLD, CREAM = "ff7025", "ffbd43", "fff8db"
RUBBER, TREAD, ALLOY = "19182a", "38394c", "c5e0e9"
LEATHER, RED = "973d25", "ff3535"
SIDES = (-1, 1)


class Cycle:
    """One vertex-coloured mesh per moving assembly. Fit all parts in rest space."""

    def __init__(self, tier):
        self.tier = tier
        self.root = sockets.empty("root")
        self.body = sockets.empty("body", parent=self.root)
        self.parts = {}
        self.paint = {}
        self.origin = {self.root: Vector(), self.body: Vector()}

    def pivot(self, name, xyz, parent=None):
        parent = parent or self.root
        node = sockets.empty(name, xyz, parent)
        self.origin[node] = self.origin[parent] + Vector(xyz)
        return node

    def part(self, points, faces, colour, owner=None, bevel=0):
        owner = owner or self.body
        if owner not in self.parts:
            self.parts[owner] = bmesh.new()
        bm = self.parts[owner]
        vertices = [bm.verts.new(Vector(p) - self.origin[owner]) for p in points]
        index = self.paint.setdefault(colour, len(self.paint))
        for face in faces:
            bm.faces.new([vertices[i] for i in face]).material_index = index
        if bevel and self.tier == 0:
            bm.normal_update()
            edges = dict.fromkeys(e for v in vertices for e in v.link_edges)
            bmesh.ops.bevel(bm, geom=[*vertices, *edges], offset=bevel, segments=2, profile=0.5, affect="EDGES")

    def box(self, pos, size, colour, bevel=0, owner=None):
        points = [
            tuple(c + s * d / 2 for c, s, d in zip(pos, sign, size))
            for z in SIDES
            for sign in [(-1, -1, z), (1, -1, z), (1, 1, z), (-1, 1, z)]
        ]
        self.part(
            points,
            [(3, 2, 1, 0), (4, 5, 6, 7)] + [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)],
            colour,
            owner,
            bevel,
        )

    def rod(self, a, b, r, colour, owner=None, segments=None):
        n = segments or (12, 7, 4)[self.tier]
        axis = (Vector(b) - Vector(a)).normalized()
        u = axis.orthogonal().normalized() * r
        v = axis.cross(u)
        circle = [u * math.cos(math.tau * i / n) + v * math.sin(math.tau * i / n) for i in range(n)]
        self.part(
            [Vector(c) + p for c in (a, b) for p in circle],
            [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
            + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)],
            colour,
            owner,
        )

    def band(self, x, z, section, colour, owner=None, arc=None, segments=None):
        n = segments or ((18, 10, 6) if arc else (40, 24, 16))[self.tier]
        start, end = arc or (0, math.tau)
        points, faces = [], []
        m = len(section)
        for i in range(n + int(bool(arc))):
            a = start + (end - start) * i / n
            points.extend((x + r * math.cos(a), y, z + r * math.sin(a)) for r, y in section)
            if i == n:
                break
            j = (i + 1 if arc else (i + 1) % n) * m
            for k in range(m):
                h = (k + 1) % m
                faces.append((i * m + k, i * m + h, j + h, j + k))
        if arc:
            faces.extend([tuple(reversed(range(m))), tuple(range(n * m, n * m + m))])
        self.part(points, faces, colour, owner)

    def wheel(self, x, r, front):
        wheel = self.pivot("wheel_front" if front else "wheel_rear", (x, 0, r))
        self.pivot("wheelF" if front else "wheelR", (0, 0, 0), wheel)
        section = [
            (r, 0),
            (r - 0.012, 0.047),
            (r - 0.045, 0.062),
            (r - 0.082, 0.041),
            (r - 0.082, -0.041),
            (r - 0.045, -0.062),
            (r - 0.012, -0.047),
        ]
        if self.tier == 2:
            section = [(r, 0.04), (r - 0.09, 0.04), (r - 0.09, -0.04), (r, -0.04)]
        self.band(x, r, section, RUBBER, wheel)
        if self.tier < 2:
            self.band(
                x,
                r,
                [(r - 0.074, 0.039), (r - 0.096, 0.029), (r - 0.096, -0.029), (r - 0.074, -0.039)],
                ALLOY,
                wheel,
            )
            for s in SIDES:
                self.band(x, r, [(r - 0.036, s * 0.061), (r - 0.053, s * 0.062), (r - 0.05, s * 0.051)], CREAM, wheel)
        count = (16, 16, 12)[self.tier]
        for i in range(count):
            a = math.tau * i / count
            s = SIDES[i % 2]
            self.rod(
                (x + 0.036 * math.cos(a + 0.7), s * 0.041, r + 0.036 * math.sin(a + 0.7)),
                (x + (r - 0.08) * math.cos(a), 0, r + (r - 0.08) * math.sin(a)),
                0.009,
                ALLOY,
                wheel,
                4,
            )
        self.rod((x, -0.085, r), (x, 0.085, r), 0.058, TEAL, wheel)
        for s in SIDES:
            self.box((x + s * (r - 0.138), 0, r), (0.039, 0.042, 0.083), ORANGE, 0.008, wheel)
            if self.tier < 2:
                self.rod((x, s * 0.08, r), (x, s * 0.118, r), 0.032, GOLD, wheel)
        # Asymmetric mudguards leave the steering end clear.
        # Fit the mudguard tips to bicycleGeometry's longitudinal limits.
        outer = r + 0.044
        arc = (math.acos((1.411812 - x) / outer), 2.52) if front else (0.95, math.acos((-1.385681 - x) / outer))
        self.band(x, r, [(r + 0.016, -0.078), (outer, -0.092), (outer, 0.092), (r + 0.016, 0.078)], ORANGE, arc=arc)
        if self.tier == 0:
            self.band(
                x,
                r,
                [(outer - 0.002, -0.015), (outer + 0.003, 0), (outer - 0.002, 0.015)],
                GOLD,
                arc=(arc[0] + 0.065, arc[1] - 0.065),
            )
            for i in range(40):
                a = math.tau * i / 40
                self.band(
                    x,
                    r,
                    [(r - 0.016, -0.043), (r, -0.025), (r, 0.025), (r - 0.016, 0.043)],
                    TREAD,
                    wheel,
                    (a, a + 0.058),
                    segments=1,
                )

    def cargo(self):
        tub = self.pivot("cargo_box", (0.53, 0, 0.37))
        self.pivot("basket", (0, 0, 0), tub)
        self.pivot("box_lid_top", (0.53, 0, 0.89))

        # The bin flares from a narrow keel into an octagonal, swept prow.
        def shell(bottom, top, colour):
            def ring(z, rear, nose, width):
                return [
                    (x, y, z)
                    for x, y in (
                        (rear, -width + 0.06),
                        (rear + 0.06, -width),
                        (nose - 0.13, -width),
                        (nose, -width + 0.13),
                        (nose, width - 0.13),
                        (nose - 0.13, width),
                        (rear + 0.06, width),
                        (rear, width - 0.06),
                    )
                ]

            self.part(
                ring(*bottom) + ring(*top),
                [tuple(reversed(range(8))), tuple(range(8, 16))]
                + [(i, (i + 1) % 8, (i + 1) % 8 + 8, i + 8) for i in range(8)],
                colour,
            )

        keel = (0.33, 0.09, 0.603, 0.25)
        waist = (0.53, 0.055, 0.65, 0.34)
        rim = (0.78, 0.023, 0.892, 0.34)
        seal = (0.815, 0.018, 0.915, 0.37)
        shell(keel, waist, SEA)
        shell(waist, rim, ORANGE)
        shell(rim, seal, RUBBER)
        shell(seal, (0.89, 0.048, 0.87, 0.336), TEAL)
        # Winged airmail. The envelope faces the rider, clear of the parcel socket.
        self.box((0.49, 0, 0.895), (0.31, 0.383, 0.012), CREAM, 0.005)
        for side in SIDES:
            self.rod((0.625, side * 0.18, 0.903), (0.46, 0, 0.903), 0.021, SEA, segments=4)
            self.rod((0.13, side * 0.277, 0.36), (0.60, side * 0.277, 0.36), 0.035, AQUA)
            self.rod((0.58, side * 0.277, 0.36), (0.695, side * 0.342, 0.741), 0.032, SEA)
            self.box((0.36, side * 0.344, 0.651), (0.26, 0.014, 0.156), CREAM, 0.006)
            for sign in SIDES:
                self.rod((0.36 + sign * 0.12, side * 0.353, 0.72), (0.36, side * 0.353, 0.639), 0.014, SEA, segments=4)
            if self.tier < 2:
                for i in range(3):
                    self.box(
                        (0.41 + i * 0.083, side * (0.23 + i * 0.02), 0.896), (0.044, 0.079 + i * 0.031, 0.009), GOLD
                    )
                    self.box(
                        (0.172 + i * 0.012, side * 0.345, 0.598 + i * 0.05), (0.053 + i * 0.025, 0.014, 0.026), CREAM
                    )
                self.rod((0.60, side * 0.279, 0.36), (0.933, side * 0.111, 0.36), 0.026, TEAL)
                self.box((0.086, side * 0.17, 0.889), (0.048, 0.11, 0.039), ALLOY, 0.009)
                self.box((0.818, side * 0.141, 0.891), (0.055, 0.092, 0.019), GOLD, 0.006)
        self.drive_cover()

    def drive_cover(self):
        # Taper the guard between the hub and crank. Keep the pedal arms outside.
        profile = [(-0.98, 0.449), (-0.476, 0.399), (-0.394, 0.35), (-0.414, 0.29), (-0.959, 0.377)]
        self.part(
            [(x, y, z) for y in (-0.11, -0.086) for x, z in profile],
            [tuple(range(5)), tuple(reversed(range(5, 10)))]
            + [(i, i + 5, (i + 1) % 5 + 5, (i + 1) % 5) for i in range(5)],
            TEAL,
            bevel=0.009,
        )
        if self.tier < 2:
            self.rod((-0.90, -0.112, 0.41), (-0.56, -0.112, 0.36), 0.011, CREAM)
            self.rod((-0.574, 0, 0.79), (-0.078, 0, 0.62), 0.038, TEAL)

    def panniers(self):
        for side in SIDES:
            # Paired waxed canvas dispatch bags astride the rack behind the pedal sweep.
            self.box((-1.071, side * 0.203, 0.704), (0.381, 0.155, 0.346), SEA, 0.044)
            self.box((-1.071, side * 0.213, 0.808), (0.398, 0.179, 0.167), TEAL, 0.031)
            self.box((-1.071, side * 0.303, 0.749), (0.353, 0.011, 0.03), AQUA)
            for x in (-1.183, -0.959):
                self.box((x, side * 0.302, 0.734), (0.043, 0.021, 0.269), ORANGE, 0.008)
                if self.tier < 2:
                    self.box((x, side * 0.313, 0.687), (0.071, 0.019, 0.056), GOLD, 0.007)
                    self.box((x, side * 0.323, 0.687), (0.039, 0.006, 0.021), LEATHER)
            self.box((-1.268, side * 0.207, 0.805), (0.019, 0.131, 0.048), RED, 0.009)
            if self.tier < 2:
                self.box((-1.264, side * 0.207, 0.657), (0.013, 0.113, 0.036), CREAM, 0.005)

    def chassis(self):
        self.pivot("seat", (-0.65, 0, 1.16))
        self.pivot("driverSeat", (-0.65, 0, 1.16))
        self.pivot("saddle_mount", (-0.65, 0, 1.115))
        self.pivot("front", (1.41, 0, 0))
        self.pivot("exitL", (-0.5, 0.56, 0))
        self.pivot("exitR", (-0.5, -0.56, 0))
        self.rod((-0.47, 0, 0.3), (-0.65, 0, 1.09), 0.041, ALLOY)
        self.rod((-0.47, 0, 0.3), (-0.59, 0, 0.86), 0.059, ORANGE)
        self.rod((-0.47, 0, 0.3), (-0.075, 0, 0.86), 0.054, ORANGE)
        self.rod((-0.47, 0, 0.3), (0.62, 0, 0.3), 0.055, SEA)
        self.rod((-0.075, 0, 0.3), (-0.075, 0, 1.065), 0.047, TEAL)
        # Broad cantle, narrow nose, contrast piping.
        pad = [
            (-0.815, -0.106),
            (-0.705, -0.128),
            (-0.551, -0.06),
            (-0.476, -0.048),
            (-0.476, 0.048),
            (-0.551, 0.06),
            (-0.705, 0.128),
            (-0.815, 0.106),
        ]
        for base, top, colour in [(1.074, 1.103, GOLD), (1.098, 1.16, LEATHER)]:
            self.part(
                [(x, y, z) for z in (base, top) for x, y in pad],
                [tuple(reversed(range(8))), tuple(range(8, 16))]
                + [(i, (i + 1) % 8, (i + 1) % 8 + 8, i + 8) for i in range(8)],
                colour,
                bevel=(top - base) * 0.43,
            )
        self.box((-0.65, 0, 1.073), (0.25, 0.219, 0.041), RUBBER, 0.017)
        self.box((-1.042, 0, 0.904), (0.458, 0.31, 0.05), SEA, 0.019)
        self.box((-1.28, 0, 0.899), (0.032, 0.15, 0.062), RED, 0.012)
        for s in SIDES:
            self.rod((-0.94, s * 0.087, 0.405), (-0.57, s * 0.04, 0.8), 0.025, ORANGE)
            self.rod((-0.94, s * 0.087, 0.405), (-0.47, s * 0.05, 0.30), 0.028, TEAL)
            self.rod((-0.94, s * 0.087, 0.405), (-1.16, s * 0.12, 0.9), 0.022, SEA)
            self.rod((0.55, s * 0.1, 0.302), (1.035, s * 0.104, 0.335), 0.037, ORANGE)
            self.rod((1.035, s * 0.104, 0.335), (0.961, s * 0.104, 0.741), 0.028, SEA)
            if self.tier < 2:
                self.rod((-0.94, s * 0.087, 0.405), (-0.86, s * 0.12, 0.9), 0.014, ALLOY)
                self.rod((-0.076, s * 0.1, 0.3), (0.6, s * 0.1, 0.3), 0.026, ORANGE)
        self.rod((-1.196, -0.195, 0.999), (-1.196, 0.195, 0.999), 0.079, ORANGE)
        if self.tier < 2:
            for s in SIDES:
                self.rod((-1.196, s * 0.095, 0.999), (-1.196, s * 0.142, 0.999), 0.088, LEATHER)
                self.rod((-1.196, s * 0.195, 0.999), (-1.196, s * 0.2, 0.999), 0.056, GOLD)
            self.rod((-0.558, 0, 0.728), (-0.569, 0, 0.778), 0.061, CREAM)
            self.rod((-0.075, 0, 0.91), (-0.075, 0, 0.952), 0.055, GOLD)
        if self.tier == 0:
            # Toe stays and lamp glass.
            for s in SIDES:
                self.rod((-0.94, s * 0.088, 0.405), (-1.358, s * 0.064, 0.52), 0.009, ALLOY)
                self.rod((1.035, s * 0.102, 0.335), (1.356, s * 0.062, 0.504), 0.009, ALLOY)
            self.rod((1.15, 0, 0.78), (1.165, 0, 0.78), 0.048, GOLD)
            self.rod((1.165, 0, 0.78), (1.17, 0, 0.78), 0.041, CREAM)
        self.rod((0.961, -0.115, 0.741), (0.961, 0.115, 0.741), 0.036, SEA)
        self.rod((0.953, 0, 0.74), (1.08, 0, 0.785), 0.028, SEA)
        self.pivot("lightsFront", (1.1, 0, 0.78))
        self.rod((1.016, 0, 0.78), (1.116, 0, 0.78), 0.108, SEA)
        self.rod((1.116, 0, 0.78), (1.143, 0, 0.78), 0.099, GOLD)
        self.rod((1.143, 0, 0.78), (1.15, 0, 0.78), 0.081, CREAM)

    def controls(self):
        handle = self.pivot("handlebar", (-0.075, 0, 1.065))
        crank = self.pivot("crank", (-0.47, 0, 0.3))
        stand = self.pivot("kickstand", (-0.1, 0, 0.32))
        self.rod((-0.47, -0.111, 0.3), (-0.47, 0.121, 0.3), 0.076, SEA, crank)
        self.rod((-0.47, -0.118, 0.3), (-0.47, -0.111, 0.3), 0.055, GOLD, crank)
        self.rod((-0.94, -0.106, 0.405), (-0.94, -0.074, 0.405), 0.048, TREAD)
        if self.tier == 0:
            for i in range(12):
                a = math.tau * i / 12
                self.box(
                    (-0.47 + 0.071 * math.sin(a), -0.104, 0.3 + 0.071 * math.cos(a)),
                    (0.019, 0.024, 0.019),
                    ALLOY,
                    owner=crank,
                )
        for s in SIDES:
            self.rod((-0.94, -0.098, 0.405 + s * 0.045), (-0.47, -0.098, 0.3 + s * 0.072), 0.012, TREAD)
            self.rod((-0.1, 0, 0.32), (-0.145, s * 0.165, 0.023), 0.024, ORANGE, stand)
            self.box((-0.145, s * 0.165, 0.016), (0.111, 0.045, 0.032), RUBBER, 0.009, stand)
            suffix = "l" if s > 0 else "r"
            pedal = self.pivot("pedal_" + suffix, (s * 0.08, s * 0.18, -s * 0.08), crank)
            # Rider contacts sample pedal_l/r. The platform counter-rotates on pedalL/R.
            platform = self.pivot("pedal" + suffix.upper(), (0, 0, 0), pedal)
            p = (-0.47 + s * 0.08, s * 0.18, 0.3 - s * 0.08)
            self.rod((-0.47, s * 0.12, 0.3), (p[0], s * 0.12, p[2]), 0.023, ALLOY, crank)
            self.box(p, (0.142, 0.142, 0.037), RUBBER, 0.01, platform)
            if self.tier < 2:
                self.box((p[0], s * 0.252, p[2]), (0.094, 0.007, 0.023), GOLD, owner=platform)
            self.pivot("grip_" + suffix, (-0.155, s * 0.29, 0.11), handle)
            self.rod((-0.075, 0, 1.055), (-0.23, s * 0.222, 1.175), 0.023, ALLOY, handle)
            self.rod((-0.23, s * 0.207, 1.175), (-0.23, s * 0.38, 1.175), 0.027, LEATHER, handle)
            if self.tier < 2:
                self.rod((-0.23, s * 0.207, 1.175), (-0.23, s * 0.229, 1.175), 0.029, GOLD, handle)
                self.rod((-0.221, s * 0.217, 1.16), (-0.179, s * 0.335, 1.128), 0.012, TREAD, handle)
        if self.tier == 0:
            cable = [
                (-0.19, -0.224, 1.16),
                (-0.033, -0.18, 1.097),
                (0.011, -0.1, 0.984),
                (-0.016, -0.06, 0.886),
                (-0.075, 0, 0.83),
            ]
            for a, b in itertools.pairwise(cable):
                self.rod(a, b, 0.009, RUBBER, handle, 6)
        self.rod((-0.18, 0.16, 1.13), (-0.18, 0.16, 1.193), 0.046, GOLD, handle)
        self.rod((-0.18, 0.16, 1.193), (-0.18, 0.16, 1.204), 0.032, CREAM, handle)

    def save(self, path):
        meshes = []
        for parent, bm in self.parts.items():
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            bmesh.ops.triangulate(bm, faces=list(bm.faces))
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-9], context="FACES")
            mesh = bpy.data.meshes.new(parent.name + "_paint")
            bm.to_mesh(mesh)
            bm.free()
            mesh.materials.append(palette.mat("picketWhite"))
            obj = bpy.data.objects.new(mesh.name, mesh)
            bpy.context.scene.collection.objects.link(obj)
            obj.parent = parent
            meshes.append(obj)
        bpy.context.view_layer.update()
        ao.bake_all(meshes, 16)
        colours = [tuple((int(token[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) for token in self.paint]
        for obj in meshes:
            layer = obj.data.color_attributes["ao"].data
            for face in obj.data.polygons:
                rgb = colours[face.material_index]
                face.material_index = 0
                for i in face.loop_indices:
                    shade = 0.47 + 0.53 * layer[i].color[0]
                    layer[i].color = (*(c * shade for c in rgb), 1)
        export.glb(self.root, path)


for lod, suffix in enumerate(("", ".lod1", ".lod2")):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cycle = Cycle(lod)
    cycle.wheel(1.035, 0.335, True)
    cycle.wheel(-0.94, 0.405, False)
    cycle.chassis()
    cycle.cargo()
    cycle.panniers()
    cycle.controls()
    cycle.save(Path(__file__).with_name("model" + suffix + ".glb"))

Path(sys.argv[sys.argv.index("--glb") + 1]).write_bytes(Path(__file__).with_name("model.glb").read_bytes())
