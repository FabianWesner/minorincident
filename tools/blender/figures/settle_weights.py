"""Settle the skin weights of a fitted four-legged figure.

The fit binds skin to the nearest bone. Under a long coat that is often the wrong one: belly and breast hang
on the legs, and a heel hangs on the tail that passes behind it. `settle` gives both back.

Repairs exported models in place: python3 settle_weights.py [--tuck=back,front,line,side] assets/skin.hound-black/model*.glb
"""

import json
import struct
import sys

import numpy as np

LEGS = {
    "BL": ("legBL", "shinL"),
    "BR": ("legBR", "shinR"),
    "FL": ("legFL", "foreArmL"),
    "FR": ("legFR", "foreArmR"),
}


def ramp(value, start, end):
    t = np.clip((value - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def settle(points, faces, names, rest, indices, weights):
    """New four-bone (indices, weights) of a mesh facing +x; `rest` holds the bones' standing positions."""
    points, faces, rest = np.asarray(points, float), np.asarray(faces), np.asarray(rest, float)
    indices, weights = np.asarray(indices), np.asarray(weights, float)
    at = {name: rest[i] for i, name in enumerate(names)}
    column = {name: i for i, name in enumerate(names)}
    height = np.ptp(points[:, 1])
    # Vertices split along texture seams are one point of the skin.
    _, first, weld = np.unique(np.round(points / height, 4), axis=0, return_index=True, return_inverse=True)
    weld = weld.reshape(-1)
    p = points[first]
    full = np.zeros((len(points), len(names)))
    for k in range(indices.shape[1]):
        np.add.at(full, (np.arange(len(points)), indices[:, k]), weights[:, k])
    skin = full[first]
    f = weld[faces]
    edges = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    edges = np.unique(np.sort(edges[edges[:, 0] != edges[:, 1]], 1), axis=0)

    # A patch cut off from the rest of its bone's skin belongs to its neighbours.
    stray = np.zeros(len(p), bool)
    lead = skin.argmax(1)
    patch = np.arange(len(p))
    same = edges[lead[edges[:, 0]] == lead[edges[:, 1]]]
    while True:
        low = np.minimum(patch[same[:, 0]], patch[same[:, 1]])
        before = patch.copy()
        np.minimum.at(patch, same[:, 0], low)
        np.minimum.at(patch, same[:, 1], low)
        if (patch == before).all():
            break
    # Only the tail and jaw reach round to skin that is not theirs; the other bones' small islands are hair.
    for name in ("tail", "jaw"):
        own = lead == column.get(name, -1)
        if own.any():
            sizes = np.bincount(patch[own], minlength=len(p))
            stray |= own & (patch != sizes.argmax())
    if "tail" in at:
        # The rest of the patch's tail weight fades out along the leg.
        behind = np.hypot(p[:, 0] - at["pawBL"][0], abs(p[:, 2]) - abs(at["pawBL"][2])) < 0.16 * height
        shank = behind & (p[:, 1] < at["shinL"][1] + 0.05 * height) & (abs(p[:, 2]) > 0.09 * height)
        shank &= np.isin(patch, np.unique(patch[stray])) | (lead != column["tail"])
        skin[shank, column["tail"]] = 0
    skin[stray] = 0
    total = skin.sum(1)
    skin[total > 0] /= total[total > 0, None]
    bare = total <= 1e-6
    while bare.any():
        gather, count = np.zeros_like(skin), np.zeros(len(p))
        for a, b in (edges.T, edges.T[::-1]):
            use = ~bare[b]
            np.add.at(gather, a[use], skin[b[use]])
            np.add.at(count, a[use], 1)
        ready = bare & (count > 0)
        if not ready.any():
            break
        skin[ready] = gather[ready] / count[ready, None]
        bare &= ~ready

    # Belly, breast and rump stay on the trunk: a leg moves only the column of skin around its own bones.
    for leg, (upper, lower) in LEGS.items():
        hip, knee = at[upper], at[lower]
        side = np.sign(hip[2])
        down = np.clip((hip[1] - p[:, 1]) / (hip[1] - knee[1]), 0, 1.3)
        axis = hip[0] + (knee[0] - hip[0]) * down
        inner = ramp(p[:, 2] * side, 0.02 * height, 0.1 * height)
        # The thigh is wide where it leaves the trunk and narrows to the knee.
        span = (0.21 if leg[0] == "B" else 0.2) * height - 0.05 * height * np.clip(down, 0, 1)
        keep = inner * (1 - ramp(abs(p[:, 0] - axis), span * 0.72, span * 1.3))
        # Below the belly there is nothing but leg.
        belly = hip[1] - 0.72 * (hip[1] - knee[1])
        keep = np.maximum(keep, inner * (1 - ramp(p[:, 1], belly - 0.14 * height, belly)))
        # Hair of the trunk hangs lower than the belly between the leg pairs.
        between = ramp(p[:, 0], at["legBL"][0] + 0.17 * height, at["legBL"][0] + 0.25 * height) * (
            1 - ramp(p[:, 0], at["legFL"][0] - 0.2 * height, at["legFL"][0] - 0.12 * height)
        )
        keep *= 1 - between * ramp(p[:, 1], knee[1] - 0.1 * height, knee[1] - 0.04 * height)
        moved = skin[:, column[upper]] * (1 - keep)
        skin[:, column[upper]] -= moved
        skin[:, column["body"]] += moved
    # The jaw ends at the throat; the ruff below it hangs on the breast.
    if "jaw" in at:
        throat = 1 - ramp(p[:, 1], at["jaw"][1] - 0.13 * height, at["jaw"][1] - 0.07 * height)
        moved = skin[:, column["jaw"]] * throat
        skin[:, column["jaw"]] -= moved
        skin[:, column["body"]] += moved

    # Spread what is left of the steps over their neighbourhood. Paws and mouth stay rigid.
    rigid = skin[:, [column[n] for n in names if n.startswith("paw") or n in ("jaw", "tongue")]].sum(1)
    soft = (1 - ramp(rigid, 0.3, 0.8))[:, None]
    count = np.bincount(edges.ravel(), minlength=len(p))[:, None]
    # A coarse mesh reaches just as far in fewer steps.
    for _ in range(max(1, round(6 * (len(faces) / 4000) ** 0.5))):
        mean = np.zeros_like(skin)
        np.add.at(mean, edges[:, 0], skin[edges[:, 1]])
        np.add.at(mean, edges[:, 1], skin[edges[:, 0]])
        skin += 0.5 * soft * (mean / np.maximum(count, 1) - skin)

    order = np.argsort(-skin, 1)[:, :4]
    values = np.take_along_axis(skin, order, 1)
    values[values < 0.02] = 0
    values /= values.sum(1, keepdims=True)
    return order[weld], values[weld]


def tuck(points, box):
    """Press a clump the scan left under the belly up to the belly line."""
    back, front, line, side = box
    points = np.array(points, float)
    under = (points[:, 0] > back) & (points[:, 0] < front) & (abs(points[:, 2]) < side) & (points[:, 1] < line)
    # A trace of its shape stays, so its faces keep an area.
    points[under, 1] = line + 0.08 * (points[under, 1] - line)
    return points


TYPES = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def repair(path, box=None):
    data = bytearray(open(path, "rb").read())
    size = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20 : 20 + size])
    start = 28 + size

    def accessor(i):
        a = gltf["accessors"][i]
        view = gltf["bufferViews"][a["bufferView"]]
        offset = start + view.get("byteOffset", 0) + a.get("byteOffset", 0)
        shape = (a["count"], WIDTH[a["type"]])
        return np.ndarray(shape, TYPES[a["componentType"]], data, offset)

    primitive = gltf["meshes"][0]["primitives"][0]
    skin = gltf["skins"][0]
    names = [gltf["nodes"][j]["name"] for j in skin["joints"]]
    binds = accessor(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    rest = np.linalg.inv(binds.astype(float))[:, :3, 3]
    joints, weights = (accessor(primitive["attributes"][k]) for k in ("JOINTS_0", "WEIGHTS_0"))
    indices, values = settle(
        accessor(primitive["attributes"]["POSITION"]), accessor(primitive["indices"]).reshape(-1, 3), names, rest, joints, weights
    )
    if box:
        positions = accessor(primitive["attributes"]["POSITION"])
        positions[:] = tuck(positions, box)
    joints[:] = np.where(values > 0, indices, 0)
    weights[:] = values
    open(path, "wb").write(data)


if __name__ == "__main__":
    boxes = [[float(v) for v in arg[7:].split(",")] for arg in sys.argv if arg.startswith("--tuck=")]
    for file in [arg for arg in sys.argv[1:] if not arg.startswith("--")]:
        repair(file, *boxes)
        print(file)
