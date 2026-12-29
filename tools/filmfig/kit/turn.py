"""python3 kit/turn.py IN.glb OUT.glb NAME=DEGREES... -> adds held clips that turn the root joint on the spot (+ = towards her left), so the
film lab's fixed cameras can photograph a figure from the angle of a painting: shots.mts OUT.glb DIR --pose NAME@0
Turning a node above the skeleton instead does not work: the lab's eyes look along +Z of the bind pose."""
import sys, json, struct, math
a = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', a[12:16])[0]; j = json.loads(a[20:20 + n]); o = 20 + n; m = struct.unpack('<I', a[o:o + 4])[0]; B = bytearray(a[o + 8:o + 8 + m])
kids = {c for i in j['skins'][0]['joints'] for c in j['nodes'][i].get('children', [])}; root = next(i for i in j['skins'][0]['joints'] if i not in kids); q0 = j['nodes'][root].get('rotation', [0, 0, 0, 1])
def acc(v, typ, **k):
    while len(B) % 4: B.append(0)
    d = struct.pack(f'<{len(v)}f', *v); j['bufferViews'].append(dict(buffer=0, byteOffset=len(B), byteLength=len(d))); B.extend(d)
    j['accessors'].append(dict(bufferView=len(j['bufferViews']) - 1, componentType=5126, count=len(v) // (4 if typ == 'VEC4' else 1), type=typ, **k)); return len(j['accessors']) - 1
t = acc([0., 1.], 'SCALAR', min=[0.], max=[1.])
for s in sys.argv[3:]:
    name, deg = s.split('='); h = math.radians(float(deg)) / 2; y, w = math.sin(h), math.cos(h); a1, b1, c1, d1 = q0; q = [w * a1 + y * c1, w * b1 + y * d1, w * c1 - y * a1, w * d1 - y * b1]
    j.setdefault('animations', []).append(dict(name=name, samplers=[dict(input=t, output=acc(q + q, 'VEC4'))], channels=[dict(sampler=0, target=dict(node=root, path='rotation'))]))
while len(B) % 4: B.append(0)
j['buffers'][0]['byteLength'] = len(B); b = json.dumps(j, separators=(',', ':')).encode(); b += b' ' * (-len(b) % 4)
open(sys.argv[2], 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(b) + len(B)) + struct.pack('<I4s', len(b), b'JSON') + b + struct.pack('<I4s', len(B), b'BIN\0') + bytes(B))
