"""Reading and changing finished GLB files with numpy alone: a step that runs on anybody's result, without Blender."""
import json, struct
import numpy as np

TYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
np.seterr(divide='ignore', over='ignore', invalid='ignore')      # Apple's matmul raises false alarms
SIZE = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)


class Glb:
    def __init__(self, path):
        b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; self.path = path; self.j = json.loads(b[20:20 + n]); m = struct.unpack('<I', b[20 + n:24 + n])[0]; self.bin = bytearray(b[28 + n:28 + n + m]); [self.dense(i) for i, a in enumerate(list(self.j['accessors'])) if 'sparse' in a]

    def raw(self, i):
        """accessor -> array in its own number type (a writable view if the data lie closely packed)"""
        a = self.j['accessors'][i]
        t = np.dtype(TYPE[a['componentType']]); k = SIZE[a['type']]
        if 'bufferView' not in a: return np.zeros((a['count'], k), t)
        v = self.j['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); s = v.get('byteStride', 0) or k * t.itemsize
        return np.ndarray((a['count'], k), t, self.bin, o, (s, t.itemsize))

    def dense(self, i):
        """sparse accessor (morph data) -> an ordinary one"""
        a = self.j['accessors'][i]; s = a.pop('sparse'); X = self.raw(i).copy(); V = self.j['bufferViews']; n = s['count']; k = X.shape[1]; at = lambda q: V[q['bufferView']].get('byteOffset', 0) + q.get('byteOffset', 0)
        t = s['indices']; I = np.frombuffer(self.bin, TYPE[t['componentType']], n, at(t)); X[I] = np.frombuffer(self.bin, X.dtype, n * k, at(s['values'])).reshape(n, k); j = self.add(X, a['type']); a['bufferView'] = self.j['accessors'].pop(j)['bufferView']; a['byteOffset'] = 0

    def get(self, i):
        a = self.raw(i); d = self.j['accessors'][i]; x = a.astype(float)
        return np.maximum(x / np.iinfo(a.dtype).max, -1) if d.get('normalized') else x

    def put(self, i, x):
        a = self.raw(i); d = self.j['accessors'][i]; assert 'bufferView' in d or not np.any(x), 'accessor without data'
        if 'bufferView' in d: a[:] = np.round(x * np.iinfo(a.dtype).max) if d.get('normalized') else x
        if 'min' in d: d['min'], d['max'] = [[float(q) for q in f(a.astype(np.float32), 0)] for f in (np.min, np.max)]

    def prims(self):
        for m in self.j['meshes']:
            for p in m['primitives']: yield m, p, self.j['materials'][p['material']]['name'] if 'material' in p else ''

    def add(self, x, kind, target=None):
        """a new accessor"""
        x = np.ascontiguousarray(x); self.bin = self.bin + b'\0' * (-len(self.bin) % 4); self.j['bufferViews'].append(dict(buffer=0, byteOffset=len(self.bin), byteLength=x.nbytes, **({'target': target} if target else {}))); self.bin = self.bin + x.tobytes()
        a = dict(bufferView=len(self.j['bufferViews']) - 1, componentType=next(k for k, t in TYPE.items() if t == x.dtype), count=len(x), type=kind)
        if x.dtype == np.float32 and kind == 'VEC3': a.update(min=x.min(0).tolist(), max=x.max(0).tolist())
        self.j['accessors'].append(a); return len(self.j['accessors']) - 1

    def joints(self):
        """name -> rest place. The kit's rigs have no rest rotations"""
        N = self.j['nodes']; W = {}
        def go(i, p):
            x = N[i]; q = x.get('rotation', [0, 0, 0, 1]); assert abs(q[3]) > .9999 and 'matrix' not in x and np.allclose(x.get('scale', 1), 1, atol=1e-3), 'rest rotation or scale on ' + x['name']
            t = p + np.array(x.get('translation', [0, 0, 0]), float); W[x['name']] = t; [go(c, t) for c in x.get('children', [])]
        for r in self.j['scenes'][self.j.get('scene', 0)]['nodes']: go(r, np.zeros(3))
        return W

    def names(self): return [self.j['nodes'][i]['name'] for i in self.j['skins'][0]['joints']]

    def move_joints(self, new):
        """new rest places (name -> place); children that are not named stay where they are"""
        N = self.j['nodes']; old = self.joints(); W = {**old, **new}
        def go(i, p): x = N[i]; w = W[x['name']]; x['translation'] = [float(q) for q in w - p]; [go(c, w) for c in x.get('children', [])]
        for r in self.j['scenes'][self.j.get('scene', 0)]['nodes']: go(r, np.zeros(3))
        for s in self.j['skins']:
            M = self.raw(s['inverseBindMatrices'])
            for k, i in enumerate(s['joints']): M[k, 12:15] -= np.float32(W[N[i]['name']] - old[N[i]['name']])

    def weights(self, p):
        """vertices x joints"""
        a = p['attributes']; J = self.raw(a['JOINTS_0']).astype(int); w = self.get(a['WEIGHTS_0']); M = np.zeros((len(J), len(self.names())))
        for k in range(4): np.add.at(M, (np.arange(len(J)), J[:, k]), w[:, k])
        return M / np.maximum(M.sum(1, keepdims=True), 1e-9)

    def compact(self):
        """drops the bytes nobody refers to any more (replaced pictures, sparse deltas made dense)"""
        j = self.j; use = [(a, 'bufferView') for a in j.get('accessors', []) if 'bufferView' in a] + [(i, 'bufferView') for i in j.get('images', []) if 'bufferView' in i]
        use += [(a['sparse'][k], 'bufferView') for a in j.get('accessors', []) if 'sparse' in a for k in ('indices', 'values')]; out, views, new = bytearray(), [], {}
        for o, k in use:
            i = o[k]
            if i not in new: v = dict(j['bufferViews'][i]); a = v.get('byteOffset', 0); out += b'\0' * (-len(out) % 4); new[i] = len(views); v['byteOffset'] = len(out); out += self.bin[a:a + v['byteLength']]; views.append(v)
            o[k] = new[i]
        j['bufferViews'] = views; self.bin = out

    def save(self, path):
        lost = [i for i, t in enumerate(self.j.get('textures', [])) if t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source')) is None]; assert not lost, f'textures {lost} of the file have no picture: export it again'
        self.compact()
        self.bin += b'\0' * (-len(self.bin) % 4); self.j['buffers'][0]['byteLength'] = len(self.bin); s = json.dumps(self.j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
        open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(s) + len(self.bin)) + struct.pack('<I4s', len(s), b'JSON') + s + struct.pack('<I4s', len(self.bin), b'BIN\0') + bytes(self.bin))
