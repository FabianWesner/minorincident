"""Sample the colour-matched, welded reconstruction onto the game's rest rig.

Run with the 3dpipeline Python. Source landmarks use fractions of standing
height, feet at zero. The game samples clips against shared inverse binds,
so pose the scan onto those binds before export.
"""

import json
import sys
from pathlib import Path
import numpy as np
import trimesh
from PIL import Image
from scipy.spatial.transform import Rotation
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree


def paint(path, limit, tail_root=None):
    m = trimesh.load(path, force="mesh", process=False)
    texture = np.asarray(m.visual.material.baseColorTexture.convert("RGB")) / 255.0
    # Rays can miss the source in coarse wing and feather triangles.
    # Fill unpainted black texels before filtering the seams or sampling RGB.
    missing = texture.max(axis=2) == 0
    if tail_root is not None:
        # The coarse hound bake projects dark claw patches onto the tip.
        # Fill just the affected tail islands, preserving eyes, nose and paws.
        height, width = texture.shape[:2]
        xyz = m.vertices
        tail = (xyz[:, 2] < tail_root * np.ptp(xyz[:, 1])) & (
            xyz[:, 1] > xyz[:, 1].min() + 0.4 * np.ptp(xyz[:, 1])
        )
        pixels = m.visual.uv * [width, -height] + [0, height]
        for face in m.faces[tail[m.faces].any(axis=1)]:
            x, y = np.maximum(0, pixels[face].min(axis=0).astype(int) - 2)
            right, bottom = pixels[face].max(axis=0).astype(int) + 3
            tri = pixels[face]
            edges = tri[1:] - tri[0]
            if abs(np.linalg.det(edges)) < 1e-6:
                continue
            row, col = np.mgrid[y:min(bottom, height), x:min(right, width)]
            weights = (np.stack([col, row], -1) + 0.5 - tri[0]) @ np.linalg.inv(edges)
            inside = (weights.min(-1) >= -0.02) & (weights.sum(-1) <= 1.02)
            patch = texture[y:bottom, x:right]
            missing[y:bottom, x:right] |= inside & (patch.max(axis=2) < 0.48)
    if missing.any() and not missing.all():
        nearest = distance_transform_edt(missing, return_distances=False, return_indices=True)
        texture[missing] = texture[tuple(nearest[:, missing])]
    uv = m.visual.uv
    pix = [(1 - uv[:, 1]) * texture.shape[0] - 0.5, uv[:, 0] * texture.shape[1] - 0.5]
    c = np.stack(
        [
            map_coordinates(texture[:, :, i], pix, order=1, mode="nearest")
            for i in range(3)
        ],
        -1,
    )
    pts, inv = np.unique(m.vertices, axis=0, return_inverse=True)
    inv = inv.ravel()
    rgb = np.stack([np.bincount(inv, x) / np.bincount(inv) for x in c.T], 1)
    faces = inv[m.faces]
    if len(faces) > limit:
        raise ValueError("Reduce and rebake the scan before UV transfer")
    pts = pts[:, [2, 1, 0]]
    pts[:, 2] *= -1
    pts[:, 1] -= pts[:, 1].min()
    pts /= pts[:, 1].max()
    return pts, faces, rgb, uv[m.faces], texture


def align(a, b):
    axis = np.cross(a, b)
    norm = np.linalg.norm(axis)
    return Rotation.from_rotvec(
        axis * np.arctan2(norm, a @ b) / max(norm, 1e-10)
    ).as_matrix()


def bind(points, source, rest, chains, scale, bulk):
    distances = []
    poses = []
    names = []
    for name, end, radius in chains:
        start = source[name]
        axis = source[end] - start
        delta = points - start
        along = np.clip(delta @ axis / (axis @ axis), 0, 1)[:, None]
        radial = delta - along * axis
        distances.append(np.linalg.norm(radial, axis=1) - radius)
        dest = rest[end] - rest[name]
        girth = scale * bulk.get(name[:-1], 1)
        poses.append(rest[name] + along * dest + girth * radial @ align(axis, dest).T)
        names.append(name)
    return names, distances, poses


def human(points, rest, config):
    scale = config["height"]
    # A broad equipment rig can pull the coat away from the torso.
    # Fit the scan to the underlying arm width while keeping the clip binds.
    if "arm_inset" in config:
        rest = rest.copy()
        for side, sign in (("L", -1), ("R", 1)):
            for part in ("arm", "foreArm", "hand"):
                joint = part + side
                rest[joint] = rest[joint] - [0, 0, sign * config["arm_inset"]]
    shoulder, elbow, wrist = config["arm"]
    pelvis, knee, ankle = config["leg"]
    neck = config["neck"]
    # A scan that already stoops keeps its own lean: depth of neck and arms.
    lean, reach = config.get("stoop", (0, 0))
    source = {
        "hip": (0, pelvis[0], 0),
        "torso": (0, (neck + pelvis[0]) / 2, 0),
        "head": (lean, neck, 0),
    }
    chains = [("hip", "torso", 0.075), ("torso", "head", 0.085)]
    for sign, side in [(-1, "L"), (1, "R")]:
        for name, (y, z) in zip(
            ("arm", "foreArm", "hand", "leg", "shin", "foot"),
            (shoulder, elbow, wrist, pelvis, knee, ankle),
        ):
            limb = 0 if name in ("leg", "shin", "foot") else reach
            source[name + side] = (limb, y, z * sign)
        for parent, child, radius in [
            ("arm", "foreArm", 0.042),
            ("foreArm", "hand", 0.041),
            ("leg", "shin", 0.053),
            ("shin", "foot", 0.038),
        ]:
            chains.append((parent + side, child + side, radius))
    source = {k: np.array(v) for k, v in source.items()}
    # Girth of single limbs relative to the scan, for a heavier silhouette.
    bulk = config.get("bulk", {})
    names, distances, poses = bind(points, source, rest, chains, scale, bulk)
    # Head and hands are rigid past the final joint. Raise the face towards the follow camera.
    for name in ("head", "handL", "handR", "footL", "footR"):
        delta = points - source[name]
        names.append(name)
        if name == "head":
            # A hunched back can rise as high as the face. "skull" is the depth
            # of the nape and the half width across the ears, so the collar,
            # shoulders and chest stay with the torso.
            outside = 0
            if "skull" in config:
                nape, ears = config["skull"]
                outside = np.maximum(0, nape - points[:, 0])
                outside += np.maximum(0, np.abs(points[:, 2]) - ears)
                outside += np.maximum(0, neck - points[:, 1])
            distances.append(neck - points[:, 1] - 0.057 + outside * 4)
            poses.append(
                rest[name]
                + delta
                @ Rotation.from_euler("z", config.get("tilt", 0.38)).as_matrix().T
                * scale
                * config.get("head_scale", 1)
            )
        elif name.startswith("foot"):
            distances.append(
                np.linalg.norm(delta[:, [1, 2]], axis=1)
                - 0.047
                - np.maximum(0, -delta[:, 1])
            )
            foot = rest[name] + scale * delta
            foot[:, 1] = points[:, 1] * rest[name][1] / ankle[0]
            poses.append(foot)
        else:
            arm = "foreArm" + name[-1]
            axis = source[name] - source[arm]
            distances.append(
                np.linalg.norm(delta, axis=1)
                - 0.043
                - np.clip(delta @ axis / np.linalg.norm(axis), 0, 0.09)
            )
            poses.append(
                rest[name]
                + scale * bulk.get("hand", 1) * delta @ align(axis, rest[name] - rest[arm]).T
            )
    return names, distances, poses


def quadruped(points, rest, config):
    """Align the feet and trunk before weighting. Keep the mane contiguous."""
    scale = config["height"]
    rear, front = config["stance"]
    x, y, z = points.T
    knuckles = "pawFL" not in rest
    back_paw, fore_paw = (
        (rest["footL"], rest["handL"]) if knuckles else (rest["pawBL"], rest["pawFL"])
    )
    # Keep the head and tail at their original scale outside the wheelbase.
    axial = np.interp(x, (rear, front), (back_paw[0], fore_paw[0]))
    axial += (np.minimum(0, x - rear) + np.maximum(0, x - front)) * scale
    upper = np.clip((y - 0.18) / 0.4, 0, 1)
    center = (rear + front) / 2
    trunk = (x - center) * scale
    fitted = np.column_stack((axial + upper * (trunk - axial), y * scale, z * scale))
    names, distances = [], []

    def weight(name, distance):
        names.append(name)
        distances.append(distance)

    # Work in units of standing height so all LODs use the same boundaries.
    def segment(start, end):
        a = rest[start] / scale
        axis = rest[end] / scale - a
        delta = fitted / scale - a
        along = np.clip(delta @ axis / (axis @ axis), 0, 1)
        return np.linalg.norm(delta - along[:, None] * axis, axis=1)

    if knuckles:
        weight("hip", segment("hip", "torso") - 0.112)
        weight("torso", segment("torso", "head") - 0.134)
    elif "packSocket" in rest:
        # The companion has a direct body-to-head joint and short legs.
        weight("body", np.hypot(x + 0.06, y - 0.42) - 0.28)
        for side in "LR":
            ear = rest["ear" + side] / scale
            tip = np.hypot(x - ear[0], z - ear[2])
            weight("ear" + side, tip * 0.4 + 0.66 - y)
    else:
        weight("body", segment("hip", "neck") - 0.135)
        weight("neck", segment("neck", "head") - 0.092)
    head_x, head_y = config["skull"]
    skull = np.hypot(x - head_x, y - head_y) - config["mane"]
    weight("head", skull)
    if "packSocket" in rest:
        weight("jaw", np.hypot(x - 0.54, y - 0.469) - 0.106 + abs(z) * 0.22)
    elif "jaw" in rest:
        weight("jaw", np.hypot(x - head_x - 0.135, y - head_y + 0.112) - 0.06)
    if "tail" in rest:
        weight("tail", x - config["tail_root"] + np.abs(z) * 0.48)
    if "trunk" in rest:
        # Keep a band of neck between the heavy skull and the shoulder.
        distances[names.index("neck")] = (
            np.hypot(x - 0.088, y - 0.696) - 0.18 + np.abs(z) * 0.5
        )
        # The raised trunk curls over the forehead in the source.
        tip = np.maximum(0.44 - x, np.abs(z) - 0.105)
        weight("trunk", np.maximum(tip, 0.48 - y))
        weight("trunkTip", tip + 0.79 - y)
        for side, sign in (("L", -1), ("R", 1)):
            weight("ear" + side, np.hypot(x - 0.132, y - 0.695) - sign * z * 0.85)

    for side in "LR":
        for end, middle in (("F", "foreArm"), ("B", "shin")):
            root, joint, pad = "leg" + end + side, middle + side, "paw" + end + side
            if knuckles:
                root, pad = (
                    ("arm" + side, "hand" + side)
                    if end == "F"
                    else ("leg" + side, "foot" + side)
                )
            weight(root, segment(root, joint) - 0.09)
            weight(joint, segment(joint, pad) - 0.061)
            foot = fitted / scale - rest[pad] / scale
            weight(
                pad, np.linalg.norm(foot, axis=1) - 0.082 - np.maximum(0, -foot[:, 1])
            )
    return names, distances, [fitted] * len(names)


def wader(points, rest, config):
    """Match the two planted feet and open wings of the pond rig."""
    scale = config["height"]
    x, y, z = points.T
    wing = np.clip((abs(z) - 0.10) / 0.16, 0, 1)
    body = np.clip((y - 0.38) / 0.16, 0, 1)
    fitted = np.column_stack(
        (
            (x + 0.12) * scale * 0.76 - 0.28 * wing,
            y * scale,
            z * (0.98 + body * 0.52 + wing * 0.45),
        )
    )
    names, distances = [], []

    def weight(name, distance):
        names.append(name)
        distances.append(distance)

    # Coarse decimation can move the outer feathers beyond the wing span.
    # Retain the authored width and bill-to-tail length at every distance.
    for axis, span in zip((0, 2), config["span"]):
        fitted[:, axis] *= span / np.ptp(fitted[:, axis])
    weight("body", np.hypot(y - 0.584, x + 0.112) - 0.18 + np.abs(z))
    weight("neck", np.hypot(y - 0.73, x - 0.212) - 0.069)
    weight("head", np.hypot(y - 0.864, x - 0.47) - 0.176)
    weight("tail", x + 0.425)
    for sign, side in ((-1, "L"), (1, "R")):
        across = z * sign
        for part, center in (("wing", 0.186), ("foreArm", 0.303), ("hand", 0.401)):
            weight(
                part + side,
                abs(across - center) + np.maximum(0, 0.29 - y) + abs(x) * 0.35 - 0.1,
            )
        for part, center in (("leg", 0.386), ("shin", 0.197), ("foot", 0.04)):
            weight(part + side, abs(y - center) * 0.6 + abs(across - 0.072) - 0.081)
    return names, distances, [fitted] * len(names)


def primate(points, rest, config):
    # The frontal reconstruction extends the tail well behind the back.
    # Keep it on the existing animated pack pivot, clear of the hands.
    names, distances, poses = human(points, rest, config)
    # The shoulders sit above the wrists in the knuckle-walking bind.
    # Separate the inner arms from the chest before smoothing the weights.
    y, width = points[:, 1], np.abs(points[:, 2])
    gap = width - np.interp(y, [0.35, 0.46, 0.56, 0.64], [0.275, 0.22, 0.15, 0.13])
    for i, name in enumerate(names):
        arm = name.startswith(("arm", "foreArm", "hand"))
        distances[i] += np.maximum(0, -gap if arm else gap) * 2
        if arm:
            distances[i] += np.maximum(0, 0.215 - y) * 5
    names.append("backpackSocket")
    distances.append(points[:, 0] + 0.28)
    tail = points.copy()
    # The scan has a spurious straight branch past the curl. Taper it
    # into the bend without opening the UV seam or adding a cut surface.
    reach = np.maximum(0, -points[:, 0] - 0.22)
    branch = np.clip((reach - 0.96) / 0.16, 0, 1)
    branch *= np.clip((0.59 - points[:, 1]) / 0.10, 0, 1)
    tail[:, 0] = -0.19 - 0.28 * reach + branch * (reach - 0.96) * 0.265
    tail[:, 1] = 0.41 + 0.81 * (points[:, 1] - 0.4) + 0.12 * reach
    tail[:, 1] += branch * (0.56 - tail[:, 1])
    tail[:, 2] *= 1 - 0.94 * branch
    poses.append(tail)
    return names, distances, poses


def recolor_fur(colors, target, healthy=False):
    """Retain collar, eyes and wound colours when dyeing the base coat."""
    red, green, blue = np.moveaxis(colors, -1, 0)
    # Dark ridges between golden tufts still belong to the coat. Distinguish
    # their warm hue from the scarlet collar and the cooler nose.
    if healthy:
        coverage = np.clip((green - blue + 0.025) * 22, 0, 1)
    else:
        coverage = np.clip((green - 0.39 * red) * 12, 0, 1)
    coverage *= np.clip((red - blue) * 9, 0, 1)
    value = (red * 0.3 + green * 0.6 + blue * 0.1)[..., None]
    # Keep cream markings on the paws and muzzle under the charcoal dye.
    if target[0] < 1:
        coverage *= np.clip((0.93 - value[..., 0]) * 3, 0, 1)
    dye = np.clip(value * target, 0, 1)
    return colors + coverage[..., None] * (dye - colors)


def dye_variant(texture, triangles, uv, treatment):
    from expressions import surface_pixels

    for row, col, position in surface_pixels(texture, triangles, uv):
        color = texture[row, col]
        value = color @ [0.3, 0.6, 0.1]
        height = position[:, 1]
        orange = (color[:, 0] > color[:, 1] * 1.35) & (color[:, 1] > color[:, 2] * 1.25)
        vest = orange & (height > 0.43) & (height < 0.89) & (abs(position[:, 2]) < 0.26)
        # Trousers end where the hanging fists begin.
        side = np.interp(height, (0.2, 0.3, 0.35, 0.37, 0.39, 0.43), (0.5, 0.33, 0.266, 0.236, 0.214, 0.22))
        red, green, blue = color.T
        # Open wounds above the boots keep their blood; the dye fades out under the vest hem.
        wound = (red > green * 1.7) & (green < blue * 1.25) & (height > 0.17)
        # The outer hip lies behind the fists: tell its olive cloth from their grey-green skin by hue.
        olive = (red > green * 0.97) & (red < green * 1.2) & (green > blue * 1.1) & (value < 0.5) & (height > 0.17)
        reach = np.where(olive, 0.34, side)
        legs = (height < 0.53) & (abs(position[:, 2]) < reach) & ~wound & ~orange
        fade = np.interp(height, (0.44, 0.53), (1, 0))[:, None]
        warm = (red > green * 1.3) & (green > blue * 1.08) & (red < 0.75)
        hair = warm & (height > 0.8) & (position[:, 0] > 0.1) & (abs(position[:, 2]) < 0.14)
        if treatment == "ashen":
            ash = (value[:, None] ** 0.72) * [1.01, 1, 0.97]
            color[hair] = ash[hair]
            color[legs] += (ash[legs] - color[legs]) * fade[legs]
            color[vest] *= [0.74, 0.65, 0.66]
        elif treatment == "ember":
            color[vest] *= [1.12, 0.56, 0.49]
            color[height < 0.17] *= [1.02, 0.6, 0.5]
        else:
            color[vest] *= [1.12, 1.16, 0.8]
        texture[row, col] = color.clip(0, 1)


def nearer_hand(points, faces, config):
    """Signed surface distance: positive nearer to a wrist than to the thighs."""
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    length = np.linalg.norm(points[edges[:, 0]] - points[edges[:, 1]], axis=1)
    surface = coo_matrix((length, edges.T), shape=(len(points),) * 2).tocsr()
    _, wrist = config["arm"][1:]
    pelvis, knee, _ = config["leg"]

    def reach(y, z):
        seeds = [
            np.argmin(np.hypot(points[:, 1] - y, points[:, 2] - side * z))
            for side in (-1, 1)
        ]
        distance = dijkstra(surface, directed=False, indices=seeds).min(axis=0)
        return distance.clip(max=9)  # loose scraps reach neither limb

    legs = np.minimum(reach(*pelvis), reach(*knee))
    return (legs - reach(*wrist)).clip(-0.2, 0.2)


def refiner(config):
    """A figure's own shaping pass: assets/skin.<id>/<refine>.py with any of reshape, repose, reweight, repaint."""
    import runpy

    return runpy.run_path(config["refine"]) if "refine" in config else {}


def transfer(data, config, path):
    hooks = refiner(config)
    rest = {b["name"]: np.array(b["point"]) for b in data["bones"]}
    points, faces, rgb, uv, texture = paint(
        path, config["triangles"], config.get("clean_tail")
    )
    if "coat" in config:
        healthy = config.get("golden_base", False)
        texture = recolor_fur(texture, config["coat"], healthy)
        rgb = recolor_fur(rgb, config["coat"], healthy)
    if config.get("profile_axis"):
        # Some profile reconstructions retain the input camera as +Z.
        points[:, [0, 2]] = points[:, [2, 0]] * [-1, 1]
    points[:, 0] -= config["spine"]
    if "mouth" in config:
        # Keep the open mouth dark when coarse triangles bridge the lips.
        x, y, width, height = config["mouth"]
        opening = ((points[:, 1] - y) / height) ** 2 + (points[:, 2] / width) ** 2
        rgb[(points[:, 0] > x) & (opening < 1)] = [0.19, 0.023, 0.044]
    if "reshape" in hooks:
        points = hooks["reshape"](points, faces, rgb, config)
    if "grow" in hooks:
        points, faces, uv, rgb = hooks["grow"](points, faces, uv, rgb, config)
    if "wingL" in rest:
        fit = wader
    elif "stance" in config:
        fit = quadruped
    elif config.get("curl"):
        fit = primate
    else:
        fit = human
    names, distances, poses = fit(points, rest, config)
    if "repose" in hooks:
        poses = hooks["repose"](names, poses, points, rest, config)
    dist = np.array(distances).T
    # Distance over which one joint hands over to the next.
    blend = np.full(len(points), 0.009)
    if "garments" in config:
        # Authored bodies know their pieces. A hem never follows a passing hand.
        piece = np.load(path.replace(".glb", ".pieces.npz"))
        _, row = cKDTree(piece["points"]).query(points + [config["spine"], 0, 0])
        for garment, bones in config["garments"].items():
            barred = [i for i, name in enumerate(names) if name.rstrip("LR") not in bones]
            dist[np.ix_(piece["part"][row] == garment, barred)] += 1
        for garment, width in config.get("softness", {}).items():
            blend[piece["part"][row] == garment] = width
    if "sleeve" in config:
        # Keep the front of a loose vest off the wrists during a raised strike.
        # Trace the inside sleeve edge from cuff to armpit in the source image.
        height, width = np.array(config["sleeve"]).T
        y = points[:, 1]
        outside = np.abs(points[:, 2]) - np.interp(y, height, width)
        if config.get("loose_fists"):
            # Fists that hang in front of the thighs overlap them in the
            # front view. Follow the surface from the wrist and the hip.
            low = y < config["arm"][2][0]
            outside[low] = nearer_hand(points, faces, config)[low]
        for i, name in enumerate(names):
            arm = name.startswith(("arm", "foreArm", "hand"))
            dist[:, i] += np.maximum(0, -outside if arm else outside) * 2.5
            if name == "head":
                dist[:, i] += np.maximum(0, config["neck"] - y) * 2
            if name.startswith("leg"):
                dist[:, i] += np.maximum(0, y - config["leg"][0][0]) * 2
    if "sleeve" in config or "packSocket" in rest or "trunk" in rest or config.get("curl"):
        # Diffuse weights only along connected edges. Nearby fingers and
        # clothing must not share weights across an air gap.
        graph = csr_matrix(
            (np.ones(faces.size), (faces.ravel(), np.roll(faces, 1, axis=1).ravel())),
            shape=(len(points),) * 2,
        )
        graph = graph + graph.T
        degree = np.maximum(1, graph.sum(axis=1).A)
        influence = np.exp((dist.min(axis=1)[:, None] - dist) / 0.016)
        influence /= influence.sum(axis=1, keepdims=True)
        for _ in range(8 if "trunk" in rest or config.get("curl") else 3):
            influence = (influence + graph @ influence / degree) * 0.5
        dist = -0.009 * np.log(influence.clip(1e-10))
    if "packSocket" in rest and "pawBL" in rest:
        # Keep the companion's tail above its hocks after weight diffusion.
        # The coarse mesh shares edges between the rump and both heels.
        height = points[:, 1]
        dist[:, names.index("tail")] += np.maximum(0, 0.35 - height)
        for paw in ("pawBL", "pawBR", "pawFL", "pawFR"):
            pad = names.index(paw)
            sole = (dist.argmin(axis=1) == pad) & (height < 0.06)
            dist[sole, pad] -= (0.06 - height[sole])
    if config.get("cloth_off_arms"):
        # A vest is cut away at the armholes: a raised arm must not drag its side up as a flap.
        red, green, blue = rgb.T
        vest = (red > 0.45) & (red > green * 1.35) & (green > blue * 1.2) & (red - blue > 0.3)
        vest &= (points[:, 1] > config["leg"][0][0]) & (points[:, 1] < config["neck"] + 0.08)
        vest &= np.abs(points[:, 2]) < 0.24
        arms = [i for i, name in enumerate(names) if name.startswith(("arm", "foreArm", "hand"))]
        dist[np.ix_(vest, arms)] += 0.06
    nearest = np.argsort(dist, axis=1)[:, :3]
    rows = np.arange(len(points))[:, None]
    # Thick limbs need a wide crease: a deep squat folds a narrow one into flaps.
    # Head, fists and shoes stay rigid.
    crease = blend.copy()
    if "pliant" in config:
        bones = np.array([name.rstrip("LR") for name in names])[nearest]
        crease[~np.isin(bones[:, 0], ("head", "hand", "foot"))] = config["pliant"]
        crease[np.isin(bones[:, 1], ("head", "hand", "foot"))] = 0.009
    weights = np.exp((dist.min(axis=1)[:, None] - dist[rows, nearest]) / crease[:, None])
    weights[weights < 0.025] = 0
    weights /= weights.sum(axis=1, keepdims=True)
    if "reweight" in hooks:
        nearest, weights = hooks["reweight"](nearest, weights, names, points, faces, rgb, config)
    if "weld" in hooks:
        # A scan can fuse parts that touch at rest. Drop those bridges.
        keep = ~hooks["weld"](nearest, weights, names, points, faces, config)
        faces, uv = faces[keep], uv[keep]
    fitted = (np.array(poses)[nearest, rows] * weights[:, :, None]).sum(axis=1)
    if config.get("curl"):
        # Ease the pose change where the upright scan bends onto its hands.
        for _ in range(4 if len(points) > 500 else 1):
            fitted = 0.55 * fitted + 0.45 * (graph @ fitted / degree)
    fitted[:, 1] -= fitted[:, 1].min()
    indices = np.array([list(rest).index(k) for k in names])[nearest]
    # Restore local contrast lost when the diffuse map is averaged at decimation.
    rgb = np.clip((rgb - 0.48) * 1.24 + 0.48, 0, 1)
    linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    if "treatment" in config:
        dye_variant(texture, points[faces], uv, config["treatment"])
    if config.get("navy"):
        # Recover navy detail in shadowed armour without tinting exposed skin.
        red, green, blue = texture.transpose(2, 0, 1)
        armor = np.clip((blue - red * 0.72) * 18, 0, 1)
        lift = texture ** 0.74 * [0.87, 0.95, 1.05]
        texture += armor[:, :, None] * (lift.clip(0, 1) - texture)
    if "repaint" in hooks:
        hooks["repaint"](texture, points[faces], uv)
    if "insignia" in config:
        from insignia import embroider

        for patch in config["insignia"]:
            embroider(texture, points[faces], uv, **patch)
    panels = 1
    if config.get("expressions"):
        from expressions import expression_map

        if "outfit" in config:
            from field_dressings import dress

            texture = dress(texture, points[faces], uv, **config["outfit"])
        if config.get("painted_face"):
            # The authored map keeps its face; the frightened one was painted beside it.
            fear = Image.open(path.replace(".glb", ".fear.png")).convert("RGB")
            texture = np.concatenate([texture, np.asarray(fear) / 255.0], axis=1)
        else:
            texture = expression_map(
                texture, points[faces], uv, config["face_band"], config.get("features", ()),
                skin_tint=config.get("outfit", {}).get("skin"),
            )
        panels = 2
        uv[:, :, 0] *= 0.5
    if "packSocket" in rest:
        from expressions import surface_pixels

        # Lift the shadowed pinnae of a plain scan without changing the orange outer fur.
        for row, col, position in surface_pixels(texture, points[faces], uv) if config.get("lift_ears", True) else ():
            rgb_patch = texture[row, col]
            inner = (position[:, 1] > 0.726) & (rgb_patch[:, 1] < 0.27)
            rgb_patch[inner] = rgb_patch[inner] * 0.34 + [0.61, 0.23, 0.26]
            texture[row, col] = rgb_patch.clip(0, 1)
        # Reserve a swatch outside the UV islands for the animated tongue.
        uv[:, :, 1] = 0.02 + uv[:, :, 1] * 0.98
        strip = round(texture.shape[0] * 0.02)
        texture = np.pad(texture, ((0, strip), (0, 0), (0, 0)))
        texture[-strip:] = config.get("tongue", [0.96, 0.32, 0.4])
    if config.get("bitten"):
        from expressions import surface_pixels

        # Darken the fur and paint the torn muzzle and shoulder in bind space.
        texture *= [0.83, 0.67, 0.68]
        for row, col, position in surface_pixels(texture, fitted[faces], uv):
            x, y, z = position.T
            edge = 0.014 * np.sin(y * 185 + 4 * np.sin(z * 113))
            jaw = (x > 0.33) & (abs(z) < 0.07 + edge) & (abs(y - 0.791) < 0.039 + edge)
            slash = (x > -0.13) & (abs(y - 0.61 + z * 0.4) < 0.034 + edge)
            slash &= (abs(z + 0.16) < 0.092) & (x < 0.12)
            hit = jaw | slash
            texture[row[hit], col[hit]] *= [0.94, 0.12, 0.21]
    if "swatches" in config:
        from pack_patch import finish, fit_grip
        from expressions import expression_map

        fit_grip(fitted, indices, weights, rest)
        band = (.766, .887) if config["trousers"] else (.738, .856)
        texture = expression_map(texture, points[faces], uv, band)[:, :texture.shape[1]].copy()

        texture = finish(texture, points[faces], uv, config["swatches"], config["trousers"])
    if "paint" in config:
        # A figure's own paint.py may repaint the atlas and reshape or extend the fitted mesh.
        import runpy

        surface = dict(points=fitted, faces=faces, uv=uv, texture=texture, rgb=rgb, indices=indices, weights=weights, rest=rest, atlas=config["atlas"])
        surface = runpy.run_path(config["paint"])["paint"](surface)
        fitted, faces, uv, texture, rgb, indices, weights = (surface[k] for k in ("points", "faces", "uv", "texture", "rgb", "indices", "weights"))
        linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
        roles = np.full(len(fitted), -7)
    image = Image.fromarray(np.rint(texture * 255).astype(np.uint8))
    side = config.get("atlas_size", 1024)
    image.thumbnail((side * panels, side), Image.Resampling.LANCZOS)
    if config.get("painted_face"):
        # Albedo alpha carries region labels (portrait_regions.py); opaque reads as a glowing iris.
        image.putalpha(128)
    image.save(config["atlas"], quality=config.get("atlas_quality", 95) if image.width > 1024 else 95)
    if "paint" not in config:
        roles = np.full(len(points), -7)
    if "jaw_height" in config:
        # The open mouth is part of the continuous scan. Preserve the crowd
        # jaw role on its front surface even when coarse LODs bridge the lips.
        x, y, z = points[faces].mean(axis=1).T
        radius = np.hypot(y - config["jaw_height"], z)
        candidates = np.flatnonzero((radius < 0.075) & (x > 0))
        if not len(candidates):
            raise ValueError("No front surface at the jaw landmark")
        closest = candidates[np.argmin(radius[candidates] - 0.35 * x[candidates])]
        roles[faces[closest]] = -11
    if "face_band" in config:
        # Mark exposed skin in scan space before posing the face. The living
        # and turned crowd bakes translate this tag to their own palettes.
        chin, brow = config["face_band"]
        # A chin that hangs below the eye-and-mouth band is still skin.
        chin = config.get("skin_chin", chin)
        x, y, z = points.T
        face = (y >= chin) & (y <= brow) & (x > 0.02) & (abs(z) < 0.108)
        roles[face] = -1
    if "skin_pieces" in config:
        # An authored head is skin all round: the living glow must not end in a line at the temples.
        roles[np.isin(piece["part"][row], config["skin_pieces"])] = -1
    if "caps" in config:
        # Raw ends modelled with the body: hidden until that limb is lost (crowdParts.ts, `stumpCaps: 'folded'`).
        from stumps import CODES

        for name, limb in config["caps"].items():
            for i in np.flatnonzero(piece["part"][row] == name):
                roles[i] = -100 - (21 if limb == "head" else CODES[limb + ("L" if points[i, 2] < 0 else "R")])
    extra = dict(normals=surface["normals"].tolist()) if "paint" in config and "normals" in surface else {}
    return dict(
        **extra,
        roles=roles.tolist(),
        uv=uv.reshape(-1, 2).tolist(),
        points=fitted.tolist(),
        faces=faces.tolist(),
        colors=linear.ravel().tolist(),
        indices=indices.tolist(),
        weights=weights.tolist(),
    )


if __name__ == "__main__":
    blueprint, config, path, out = sys.argv[1:]
    Path(out).write_text(
        json.dumps(
            transfer(json.loads(Path(blueprint).read_text()), json.loads(config), path)
        )
    )
