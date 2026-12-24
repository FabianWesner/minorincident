"""Put the placement and anchor markers back into a district's base GLB.

A Blender export that runs without the layout empties still writes valid ground, but the game then draws none of the
district's placed objects. Markers are copied from an earlier export and must match today's layout exactly.

  python3 tools/assets/restore-layout-markers.py D-GROVE <earlier base.glb>
"""
import json
import math
import struct
import sys
from pathlib import Path


def read(path):
    data = Path(path).read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20 + size]), data[20 + size:]


district, earlier = sys.argv[1:3]
path = Path(f'public/assets/layouts/{district}.base.glb')
gltf, binary = read(path)
source, _ = read(earlier)
layout = json.loads(Path(f'public/assets/layouts/{district}.layout.json').read_bytes())
# The exporter names a marker after its placement's one-based position in the layout.
placements = {f"inst:{p['assetId']}:{i + 1}": p for i, p in enumerate(layout['placements'])}
markers = [n for n in source['nodes'] if 'mesh' not in n and not n.get('children')]
assert not any('mesh' not in n for n in gltf['nodes']), 'the base GLB already has markers'
placed = [n for n in markers if 'assetId' in n.get('extras', {})]
assert {n['name'] for n in placed} == placements.keys(), 'markers and layout differ'
near = lambda a, b: all(abs(x - y) < 1e-3 for x, y in zip(a, b))
for node in placed:
    p, extras = placements[node['name']], node['extras']
    x, y, z, w = node.get('rotation', [0, 0, 0, 1])
    turn = 2 * math.atan2(y, w) - p['yaw']
    assert near(node.get('translation', [0, 0, 0]), p['position']), node
    assert near(node.get('scale', [1, 1, 1]), p['scale']), node
    assert abs(math.sin(turn / 2)) < 1e-3, (node, p['yaw'])
    assert all(extras[k] == p[k] for k in ('assetId', 'lightGroup', 'minTier', 'maxTier')), node
gltf['scenes'][0]['nodes'] += range(len(gltf['nodes']), len(gltf['nodes']) + len(markers))
gltf['nodes'] += markers
text = json.dumps(gltf, separators=(',', ':')).encode()
text += b' ' * (-len(text) % 4)
path.write_bytes(struct.pack('<IIIII', 0x46546C67, 2, 20 + len(text) + len(binary), len(text), 0x4E4F534A) + text + binary)
print(f'{district}: {len(placed)} placements and {len(markers) - len(placed)} other markers restored')
