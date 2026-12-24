"""Fits the infected elephant's rig to its drawn body: paw contact probes and the two trunk joints.

The rig still carried the probes of its old block body, up to 0.9 m behind each foot. A pitching paw dipped those
into the road and the contact solver lifted the whole leg. Its trunk hinged where the old one hung down, two metres
under the drawn tip, and tore the raised trunk into a ribbon. Run after `tools/assets/build.ts`, before the bake.
"""

import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# The healthy elephant has the same body: soles.py amb.
KIND = sys.argv[1] if len(sys.argv) > 1 else "inf"
# Middle of each drawn foot (x forward, z right) and half its sole.
FEET = {"pawFL": (0.95, -0.58), "pawFR": (0.99, 0.52), "pawBL": (-1.17, -0.66), "pawBR": (-1.21, 0.76)}
HALF = (0.28, 0.24)
JOINTS = {}
if KIND == "amb":
    # The healthy one stands upright (calm.py's STAND) on a shorter barrel: the fit follows these
    # joints, so run this before build.ts as well.
    FEET = {"pawFL": (0.9, -0.58), "pawFR": (0.9, 0.58), "pawBL": (-0.83, -0.58), "pawBR": (-0.83, 0.58)}
    JOINTS = {"hip": -0.764, "torso": 0.12, "legL": -0.861, "legR": -0.861, "tail": -1.318}
# The trunk joints of shape.py.
TRUNK = {"trunk": (1.86, 2.1, 0.0), "trunkTip": (2.5, 2.2, 0.0)}

for path in sorted((ROOT / "public/assets/models/skinned").glob(f"{KIND}.elephant.lod*.glb")):
    data = path.read_bytes()
    length = struct.unpack("<I", data[12:16])[0]
    doc = json.loads(data[20 : 20 + length])
    nodes = doc["nodes"]
    parent = {child: i for i, node in enumerate(nodes) for child in node.get("children", [])}

    def world(i):
        at = [0.0, 0.0, 0.0]
        while i is not None:
            at = [a + b for a, b in zip(at, nodes[i].get("translation", (0, 0, 0)))]
            i = parent.get(i)
        return at

    # Along the body only, parents first.
    for name, x in JOINTS.items():
        i = next(i for i, node in enumerate(nodes) if node.get("name") == name)
        nodes[i]["translation"][0] = x - world(parent[i])[0]
    for name, at in TRUNK.items():
        i = next(i for i, node in enumerate(nodes) if node.get("name") == name)
        nodes[i]["translation"] = [a - b for a, b in zip(at, world(parent[i]))]
    soles = next(node for node in nodes if node.get("name") == "root")["extras"]["animalSoles"]
    for i, node in enumerate(nodes):
        if node.get("name") in FEET:
            x, y, z = world(i)
            cx, cz = FEET[node["name"]]
            soles[node["name"]] = [[cx - x + a * HALF[0], -y, cz - z + b * HALF[1]] for a in (-1, 1) for b in (-1, 1)]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    out = bytearray(data[:12] + struct.pack("<I", len(text)) + data[16:20] + text + data[20 + length :])
    out[8:12] = struct.pack("<I", len(out))
    path.write_bytes(out)
    print("soles", path.name)
