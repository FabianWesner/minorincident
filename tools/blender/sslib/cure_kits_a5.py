"""L10 'The Cure' military-zone and research-campus kit modules (epic 32, row L10-A5).

Only what the existing stock lacks (army checkpoint, T-walls, sandbag pallets, guard tower, jersey barriers, evac tent,
light towers and military trucks are reused): a sandbagged guard post, a vehicle shelter and a perimeter fence for R4;
two low laboratory buildings, an isolation tent, an emergency generator and a quarantine fence panel for R5.
Same recipe machinery as `cure_kits` (closed solids at every tier, <= 4 palette tokens per module, forward +X).
"""

import math
from . import colliders, lodbox
from . import cure_kits
from .ring import ring
from .cure_kits import CREAM, SLATE, WARM, sash, condenser, cornice

ASSETS = (
    "bld.cure-guard-post",
    "bld.cure-motor-shelter",
    "prop.cure-mil-fence",
    "bld.cure-lab-main",
    "bld.cure-lab-annex",
    "prop.cure-iso-tent",
    "prop.cure-generator",
    "prop.cure-quarantine-fence",
)


def breastwork(s, x, y, length):
    """Stagger courses around a high concrete foot."""
    ends = (4, 3, 1)[s.lod]
    rows = (4, 3, 1)[s.lod]
    for j in range(rows):
        run = ends + (j % 2)
        step = length / run
        for i in range(run):
            offset = step * (i + 0.5) - length / 2
            s.plain(
                "sandbag",
                (x + 0.052 * math.sin(13 * i + j), y + offset, 0.181 + (j + 0.5) / rows),
                (0.627, step - 0.018, 1 / rows - 0.012),
                "olive",
                angle=0.069 * math.sin(i + 3 * j),
            )


def guard_window(s, normal, face, centre, width):
    """Deep wraparound reveal with amber transoms, a metal sun hood and divided lights."""
    def part(label, out, z, depth, span, height, token, offset=0):
        s.on_wall(normal, face, out, centre + offset, z, depth, span, height, token, label)

    part("reveal", 0.02, 2.03, 0.095, width, 1.15, "navy")
    part("transom", 0.071, 2.29, 0.045, width - 0.12, 0.44, "brass")
    part("hood", 0.106, 2.68, 0.346, width + 0.19, 0.082, "navy")
    if s.lod == 2:
        return
    part("sill", 0.083, 1.42, 0.24, width + 0.16, 0.09, "sidewalk")
    count = 4 if width > 2 else 1
    for i in range(count + 1):
        part("mullion", 0.109, 2.03, 0.09, 0.068, 1.16, "olive", width * (i / count - 0.5))
    if not s.lod:
        for i in range(count):
            part("shade", 0.077, 1.65, 0.032, width / count - 0.11, 0.18, "olive", width * ((i + 0.5) / count - 0.5))


def guard_post(s):
    """Ribbed field station, concrete apron, gabled metal roof and lookout."""
    s.plain("footing", (0, 0, 0.1), (9, 9.331, 0.2), "sidewalk")
    s.plain("guardhouse", (-1.6, 0, 1.694), (5.24, 5.25, 3.126), "olive")
    s.plain("plinth", (-1.6, 0, 0.39), (5.34, 5.35, 0.38), "navy")
    s.plain("deck", (-1.6, 0, 3.294), (5.774, 5.785, 0.243), "navy")
    s.plain("band", (-1.6, 0, 3.04), (5.38, 5.39, 0.16), "brass")
    s.door((1, 0), 1.02, 0, 0.221, 1.139, 2.44, "navy", "sidewalk")
    s.plain("doorGlass", (1.088, 0, 2.05), (0.062, 0.8, 0.67), "brass")
    for k in (-1, 1):
        guard_window(s, (1, 0), 1.023, k * 1.623, 1.198)
        guard_window(s, (0, k), 2.626, k * 1.6, 4.478)
        breastwork(s, 3.9, 2.9 * k, 3.4)
        s.plain("watchRail", (-1.603, 2.516 * k, 4.47), (5.321, 0.096, 0.117), "brass")
        s.plain("endRail", (-1.6 + k * 2.34, 0, 4.47), (0.09, 5.08, 0.1), "brass")
        for x in (-3.937, 0.79):
            s.plain("stilt", (x, k * 2.503, 4.594), (0.136, 0.134, 2.514), "navy")
        if s.lod < 2:
            for i in range(7):
                s.plain("baluster", (-3.371 + i * 0.56, k * 2.522, 3.918), (0.071, 0.067, 1.108), "sidewalk")
            for i in range(5):
                s.plain("endPost", (-1.6 + k * 2.36, i - 2, 3.92), (0.074, 0.075, 1.1), "olive")
            for x in (-4.15, 0.95):
                s.plain("corner", (x, k * 2.59, 1.72), (0.19, 0.18, 2.87), "navy", bevel=False)
            for i in range(0, 9, 1 if not s.lod else 2):
                s.plain("cladding", (-3.6 + i * 0.5, k * 2.64, 0.96), (0.055, 0.06, 0.77), "navy")
            s.plain("lamp", (0.89, k * 1.67, 5.54), (0.323, 0.714, 0.144), "brass")
            s.plain("edge", (0, k * 4.51, 0.208), (8.95, 0.18, 0.035), "navy")
            for i in range(6):
                s.plain("hazard", (-3.9 + i * 1.42, k * 4.515, 0.23), (0.6, 0.15, 0.021), "brass")
    guard_window(s, (-1, 0), 4.221, 0, 3.76)
    outline = [(-4.417, 5.704), (1.256, 5.704), (1.256, 5.887), (-1.52, 6.42), (-4.417, 5.887)]
    s.prism("rainCover", outline, "y", -2.861, 2.861, "olive")
    s.plain("ridgeCap", (-1.52, 0, 6.42), (0.23, 5.74, 0.094), "navy")
    if s.lod < 2:
        for y in (-2.8, -1.87, -0.94, 0, 0.94, 1.87, 2.8):
            s.prism("standingSeam", [(x, z + 0.052) for x, z in outline], "y", y - 0.032, y + 0.032, "navy")
        for x in (-4.39, 1.23):
            s.plain("gutter", (x, 0, 5.795), (0.11, 5.745, 0.178), "navy")
        for x in (-3, -1.5, 0, 1.5, 3):
            s.plain("apronJoint", (x, 0, 0.201), (0.022, 8.82, 0.008), "navy")
        for i in range(0, 7, 1 if not s.lod else 2):
            s.plain("drain", (2.65, i * 0.15 - 0.45, 0.21), (0.45, 0.066, 0.028), "navy")
    s.tube("aerial", (-3.63, 2.181, 5.282), 0.075, 3.806, "navy")
    s.tube("lamp", (-3.63, 2.181, 7.059), 0.152, 0.282, "brass")
    colliders.cuboid("block", (5.4, 5.4, 3.3), (-1.6, 0, 1.65), s.root)
    for y in (-2.9, 2.9):
        colliders.cuboid(f"sand{y}", (0.7, 3.4, 1.1), (3.9, y, 0.75), s.root)


def motor_shelter(s):
    """Four open service slots, one roof joint for camera cutaways."""
    roof = s.joint("roof")
    s.plain("pad", (0, 0, 0.087), (8.64, 11.771, 0.174), CREAM)
    s.plain("rearWall", (-4.01, 0, 1.796), (0.408, 11.267, 3.566), "olive")
    s.plain("canopy", (0, 0, 4.229), (8.725, 11.879, 0.306), SLATE, parent=roof)
    s.plain("fascia", (4.309, 0, 4.257), (0.123, 11.901, 0.211), WARM, parent=roof)
    for k in (-1, 1):
        s.plain("gutter", (-4.208, k * 2.984, 4.437), (0.282, 5.891, 0.226), CREAM, parent=roof)
    for y in (-5.4, -1.8, 1.8, 5.4):
        for x in (-3.7, 3.7):
            s.plain("beam", (x, y, 2.094), (0.249, 0.238, 4.174), SLATE)
            s.plain("heel", (x, y, 0.552), (0.361, 0.352, 1.104), WARM)
            if s.lod < 2:
                for h in (0.475, 0.863):
                    s.plain("guard", (x, y, h), (0.381, 0.369, 0.181), SLATE, bevel=False)
            colliders.cuboid(f"post{x}{y}", (0.4, 0.4, 4.3), (x, y, 2.15), s.root)
        s.plain("truss", (0, y, 3.884), (7.488, 0.229, 0.417), "olive", parent=roof)
    for y in (-3.6, 0, 3.6):
        s.plain("brake", (-2.844, y, 0.293), (0.246, 2.341, 0.251), SLATE)
        s.plain("workLight", (1.089, y, 4.018), (2.344, 0.325, 0.133), WARM, parent=roof)
        if s.lod < 2:
            for i in range(5):
                s.plain("channel", (0, y + (i - 2) * 0.684, 4.396), (8.21, 0.074, 0.081), "olive", parent=roof)
    colliders.cuboid("wall", (0.4, 11.2, 3.5), (-4.0, 0, 1.75), s.root)


STEEL, BAND = "uiDark", "schoolBusYellow"
CONCRETE = "picketWhite"


def fence_frame(s, width, height, boot, color):
    """The steel sockets sit within the same slabs at all three distances."""
    for x in (-1.5, 1.5):
        s.plain("shoe", (x, 0, 0.084), (boot, width, 0.168), color, bevel=False)
        s.plain("stile", (x, 0, height / 2), (0.113, 0.125, height), STEEL, bevel=False)
        if s.lod < 2:
            s.plain("sleeve", (x, 0, 0.321), (0.137, 0.142, 0.342), STEEL, bevel=False)
            s.plain("reflector", (x, 0, height - 0.188), (0.123, 0.134, 0.134), BAND, bevel=False)


def lattice(s, half_width, bottom, top):
    # Clip each diagonal at the rails. Two wire planes keep the diamonds
    # open to view even with the two fence lines aligned behind each other.
    span = top - bottom
    pitch = 0.44
    for slope in (-1, 1):
        for i in range(math.ceil((half_width * 2 + span) / pitch)):
            start = half_width - i * pitch - 0.118
            a, b = max(-half_width, start), min(half_width, start + span)
            if b - a < 0.05:
                continue
            z = bottom + (a + b) / 2 - start
            wire = s.plain(
                "weave",
                (slope * (a + b) / 2, slope * 0.019, z),
                (0.022 + s.lod * 0.003, 0.024, math.sqrt(2) * (b - a)),
                "khaki",
                bevel=False,
            )
            wire.rotation_euler.y = slope * math.pi / 4


def mil_fence(s):
    fence_frame(s, 0.42, 2.48, 0.34, "khaki")
    for h in (0.444, 2.104, 2.41):
        s.plain("rail", (0, 0, h), (2.985, 0.084, 0.093), STEEL, bevel=False)
    s.plain("kickBoard", (0, 0, 0.24), (2.955, 0.118, 0.34), "olive", bevel=False)
    if not s.lod:
        for x in (-1.5, 1.5):
            s.plain("cap", (x, 0, 2.426), (0.174, 0.171, 0.094), "khaki", bevel=False)
        for x in (-1.11, -0.75, -0.39, -0.03, 0.33, 0.69, 1.05):
            bar = s.plain("rake", (x, 0, 2.259), (0.041, 0.045, 0.434), STEEL, bevel=False)
            bar.rotation_euler.y = 0.77
    lattice(s, 1.475, 0.47, 2.094)
    s.plain("permit", (0, 0, 1.33), (0.685, 0.129, 0.505), STEEL, bevel=False)
    s.plain("warning", (0, 0, 1.419), (0.569, 0.147, 0.173), BAND, bevel=False)
    colliders.cuboid("body", (3.2, 0.35, 2.5), (0, 0, 1.25), s.root)
    s.physics()


TILE = "backpackTeal"


def campus(s, half_x, half_y, bays):
    """Inpatient wing. Ribbon glazing interrupted by tiled buttresses."""
    s.plain("kerb", (0, 0, 0.276), (2 * half_x + 0.217, 2 * half_y + 0.173, 0.552), SLATE)
    s.plain("wing", (0, 0, 2.553), (2 * half_x, 2 * half_y, 4.677), CREAM)
    s.plain("drip", (0, 0, 4.726), (2 * half_x + 0.272, 2 * half_y + 0.256, 0.275), TILE)
    s.plain("roof", (0, 0, 4.958), (2 * half_x + 0.142, 2 * half_y + 0.192, 0.216), SLATE)
    cornice(s, half_x + 0.063, half_y + 0.072, 5.136, CREAM)
    pitch = 2 * half_x / bays
    for side in (-1, 1):
        for i in range(bays):
            u = -half_x + pitch * (i + 0.5)
            sash(s, (0, side), half_y, u, 2.637, pitch * 0.728, 1.951, (i + side) % 3 == 0)
            s.plain("band", (u, side * half_y, 1.196), (pitch - 0.036, 0.217, 0.472), TILE)
            if s.lod < 2:
                s.plain("fin", (u - pitch * 0.468, side * half_y, 2.397), (0.19, 0.317, 4.371), TILE)
        sash(s, (-1, 0), half_x, side * half_y * 0.481, 2.59, half_y * 0.776, 1.831, side > 0)
        if s.lod < 2:
            s.plain("coping", (half_x * 0.437, side * half_y * 0.652, 5.178), (half_x, 0.173, 0.206), TILE)
    # Louvered monitor above the clean room.
    for j in range(2 if s.lod < 2 else 1):
        condenser(s, -half_x * 0.54, half_y * (0.37 - j * 0.74), 5.052)


def decontamination_door(s, front, width):
    s.plain("airlock", (front - 0.861, 0, 1.838), (1.834, width, 3.669), TILE)
    s.plain("seal", (front + 0.1, 0, 1.701), (0.19, width * 0.827, 3.187), SLATE)
    for k in (-1, 1):
        s.plain("slidingLeaf", (front + 0.204, k * width * 0.196, 1.588), (0.106, width * 0.367, 2.809), CREAM)
        s.plain("window", (front + 0.264, k * width * 0.196, 1.979), (0.078, width * 0.304, 1.127), WARM)
        if s.lod < 2:
            s.plain("label", (front + 0.27, k * width * 0.193, 1.104), (0.11, width * 0.308, 0.271), TILE)
            s.plain("bar", (front + 0.314, k * 0.223, 1.398), (0.103, 0.061, 0.686), SLATE)
    s.plain("porch", (front + 0.06, 0, 3.729), (0.825, width + 0.313, 0.232), CREAM)


def lab_main(s):
    campus(s, 10.177, 7.184, 6)
    s.plain("entry", (11.474, 0, 2.072), (3.324, 6.238, 4.139), SLATE)
    s.plain("cover", (13.133, 0, 4.268), (6.084, 6.509, 0.316), TILE)
    decontamination_door(s, 13.512, 5.182)
    for k in (-1, 1):
        s.plain("column", (15.845, k * 2.88, 2.127), (0.265, 0.247, 4.247), CREAM)
        sash(s, (1, 0), 10.18, k * 5.061, 2.716, 3.118, 1.728, True)
        s.plain("strip", (15.184, k * 1.526, 4.059), (0.243, 2.831, 0.113), WARM)
        s.tube("waterTower", (-2.272, 3.351 * k, 6.018), 0.813, 2.095, TILE)
        s.tube("cap", (-2.272, 3.351 * k, 7.094), 0.897, 0.129, CREAM)
    s.tube("dishPost", (5.34, 1.46, 6.103), 0.122, 2.268, CREAM)
    if s.lod < 2:
        s.tube("dish", (5.518, 1.46, 6.589), 0.941, 0.193, CREAM, (0, 1.038, 0))
        for i in range(-4, 5):
            s.plain("louvre", (2.33 + i * 0.688, -2.889, 5.271), (0.402, 2.252, 0.451), TILE)
    s.tube("navigationLight", (5.34, 1.46, 7.346), 0.139, 0.205, WARM)
    colliders.cuboid("body", (20.6, 14.6, 5.5), (0, 0, 2.75), s.root)
    colliders.cuboid("entry", (4.6, 6.4, 4.5), (11.7, 0, 2.25), s.root)


def lab_annex(s):
    campus(s, 5.117, 4.623, 3)
    s.plain("link", (5.606, 0, 1.803), (1.083, 3.77, 3.584), CREAM)
    decontamination_door(s, 7.067, 3.946)
    s.tube("scrubber", (-2.614, -6.11, 2.935), 1.27, 5.87, TILE)
    for h in (0.486, 4.778, 5.818):
        s.tube("flange", (-2.614, -6.11, h), 1.349, 0.249, SLATE)
    for i in (-1, 1):
        s.tube("stack", (-2.614, -6.11 + i * 0.515, 6.428), 0.351, 1.241, CREAM)
        s.tube("grille", (-2.614, -6.11 + i * 0.515, 7.069), 0.428, 0.157, SLATE)
    colliders.cuboid("body", (10.6, 9.6, 5.4), (0, 0, 2.7), s.root)
    colliders.cuboid("airlock", (2.8, 4.0, 3.8), (6.1, 0, 1.9), s.root)
    colliders.cuboid("scrubber", (2.8, 2.8, 6.2), (-2.6, -6.0, 3.1), s.root)


def iso_tent(s):
    """Segmented inflatable ward with a capped, offset decontamination porch."""
    arc = [(2.174 * math.cos(i * math.pi / 8), 1.552 + 1.462 * math.sin(i * math.pi / 8)) for i in range(9)]
    s.prism("ward", [(-2.218, 0.06), (2.218, 0.06), *arc], "y", -3.74, 3.74, "apronSage")
    s.plain("skirt", (0, 0, 0.189), (4.466, 7.559, 0.378), TILE, bevel=False)
    for i in range(-2, 3):
        if s.lod == 2 and i % 2:
            continue
        band = [(x * 1.043, h + 0.055) for x, h in arc]
        s.prism("arch", [(-2.244, 0.316), (2.244, 0.316), *band], "y", i * 1.769 - 0.107, i * 1.769 + 0.107, TILE)
    for k in (-1, 1):
        for j in (-1, 1):
            s.plain("port", (k * 2.174, j * 2.648, 1.115), (0.143, 1.062, 0.653), SLATE, bevel=False)
        # A plain white ring: no cross of any colour stands in the game.
        verts, faces = ring(0.8, 0.1, (24, 16, 12)[s.lod])
        s.solid("patch", [(-k * b, k * (3.74 + a), 1.536 + c) for a, b, c in verts], faces, CREAM)
    s.plain("annex", (2.98, 0, 1.089), (2.088, 2.873, 2.164), TILE, bevel=False)
    s.plain("flap", (4.011, 0, 1.063), (0.102, 2.16, 1.977), SLATE, bevel=False)
    if s.lod < 2:
        for i in (-1, 1):
            s.plain("curtain", (4.052, i * 0.493, 1.037), (0.091, 0.924, 1.867), "apronSage", bevel=False)
            s.plain("stripe", (4.102, i * 0.493, 1.277), (0.044, 0.841, 0.239), CREAM, bevel=False)
            for x in (-1.446, 1.446):
                s.beam("tension", (x, i * 3.723, 0.41), (0, i * 3.717, 2.755), 0.073, TILE)
    colliders.cuboid("body", (4.6, 7.4, 3.2), (0, 0, 1.6), s.root)
    colliders.cuboid("annex", (2.2, 3.0, 2.0), (2.95, 0, 1.0), s.root)
    s.physics()


def generator(s):
    """Mobile plant on steel rails with twin louvres and a caged top exhaust."""
    s.plain("sump", (0, 0, 0.321), (2.793, 1.161, 0.447), SLATE)
    s.plain("enclosure", (0, 0, 1.048), (2.622, 1.032, 1.082), BAND)
    s.plain("lid", (0, 0, 1.606), (2.765, 1.131, 0.123), SLATE)
    s.tube("exhaust", (-0.924, 0, 1.952), 0.089, 0.723, SLATE)
    s.tube("rainCover", (-0.924, 0, 2.317), 0.144, 0.126, CREAM)
    for k in (-1, 1):
        s.plain("rail", (0, k * 0.426, 0.101), (2.729, 0.121, 0.202), SLATE)
        s.plain("vent", (-0.586, k * 0.52, 1.077), (1.155, 0.077, 0.736), SLATE, bevel=False)
        s.plain("controls", (0.664, k * 0.528, 1.206), (0.85, 0.082, 0.462), SLATE, bevel=False)
        if s.lod < 2:
            for i in range(6):
                s.plain("blade", (-0.583, k * 0.564, 0.814 + i * 0.097), (1.053, 0.052, 0.044), CREAM, bevel=False)
            for i in range(3):
                s.plain("pilot", (0.471 + i * 0.199, k * 0.578, 1.298), (0.109, 0.041, 0.087), WARM, bevel=False)
            for side in (-1, 1):
                s.tube("stay", (k * 1.348, side * 0.458, 1.024), 0.042, 1.208, SLATE)
        if not s.lod:
            for x in (-0.431, 0.844):
                s.tube("lift", (x, k * 0.184, 1.823), 0.038, 0.39, CREAM)
                if k == 1:
                    s.tube("handle", (x, 0, 2.002), 0.042, 0.413, CREAM, (math.pi / 2, 0, 0))
    colliders.cuboid("body", (2.9, 1.2, 1.7), (0, 0, 0.85), s.root)
    s.physics("heavy", 600)


def quarantine_fence(s):
    fence_frame(s, 0.90, 2.1, 0.18, STEEL)
    s.plain("shield", (0, 0, 1.115), (2.941, 0.074, 1.654), CONCRETE, bevel=False)
    s.plain("seal", (0, 0, 0.461), (2.934, 0.104, 0.206), "survivorRed", bevel=False)
    s.plain("caution", (0, 0, 1.819), (2.948, 0.117, 0.235), BAND, bevel=False)
    s.plain("topRail", (0, 0, 2.014), (2.997, 0.113, 0.13), STEEL, bevel=False)
    if s.lod == 2:
        # Painted stripes need just the two faces on the warning band.
        for i in range(-3, 4):
            bar = lodbox.box(s.body, "stripe", (0, 0, 0), (0.18, 0.13, 0.182), STEEL,
                             skip=("top", "bottom", "xp", "xn"))
            bar.location = (i * 0.414, 0, 1.818)
            bar.rotation_euler.y = 0.47
    else:
        for i in range(-4, 5):
            bar = s.plain("chevron", (i * 0.321, 0, 1.818), (0.158, 0.128, 0.213), STEEL, bevel=False)
            bar.rotation_euler.y = 0.47
        for sign in (-1, 1):
            for x in (0.712, 1.044):
                s.plain("crease", (x * sign, 0, 1.113), (0.026, 0.092, 1.074), CONCRETE, bevel=False)
            if not s.lod:
                for x in (-1.5, 1.5):
                    s.beam("footBrace", (x, sign * 0.387, 0.13), (x, sign * 0.034, 0.795), 0.063, STEEL)
    panel = s.plain("diamond", (0, 0, 1.106), (0.724, 0.135, 0.724), "survivorRed", bevel=False)
    panel.rotation_euler.y = math.pi / 4
    s.plain("bar", (0, 0, 1.108), (0.544, 0.147, 0.142), CONCRETE, bevel=False)
    colliders.cuboid("body", (3.2, 0.9, 2.2), (0, 0, 1.1), s.root)
    s.physics()


cure_kits.RECIPES.update(
    {
        "bld.cure-guard-post": guard_post,
        "bld.cure-motor-shelter": motor_shelter,
        "prop.cure-mil-fence": mil_fence,
        "bld.cure-lab-main": lab_main,
        "bld.cure-lab-annex": lab_annex,
        "prop.cure-iso-tent": iso_tent,
        "prop.cure-generator": generator,
        "prop.cure-quarantine-fence": quarantine_fence,
    }
)
cure_kits.REFINE.update(
    {
        "bld.cure-guard-post": (3.4, 5.2, 0),
        "bld.cure-motor-shelter": (3.4, 6.1, 0),
        "bld.cure-lab-main": (4.6, 8.6, 0),
        "bld.cure-lab-annex": (3.4, 5.5, 0),
        "prop.cure-iso-tent": (2.8, 4.15, 0),
    }
)
build_set = cure_kits.build_set
