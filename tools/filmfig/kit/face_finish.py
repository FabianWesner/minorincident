"""Last step for a face, on the finished GLB (plain python with numpy and PIL): python3 kit/face_finish.py FIGURE.glb
1. The rolled rim of a lid is a few texels wide and covers the whole eye when it closes: the detail of the normal map would stretch
   into an orange comb. Where a blink stretches the skin, the normal map becomes flat.
2. Eyes ask the lab for a round highlight."""
import io, json, struct, sys
import numpy as np
from PIL import Image, ImageFilter
TYPES = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; WIDE = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4); FULL = {'i1': 127, 'u1': 255, '<i2': 32767, '<u2': 65535}


def load(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); D = b[28 + n:]
    return j, [D[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in j['bufferViews']]


def save(path, j, views):
    out = b''
    for v, d in zip(j['bufferViews'], views): v['byteOffset'] = len(out); v['byteLength'] = len(d); out += d + b'\0' * (-len(d) % 4)
    j['buffers'][0]['byteLength'] = len(out); t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(out)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(out), b'BIN\0') + out)


def read(j, views, i):
    a = j['accessors'][i]; t = TYPES[a['componentType']]; k = WIDE[a['type']]; x = np.zeros((a['count'], k)); size = np.dtype(t).itemsize * k
    if 'bufferView' in a:
        s = j['bufferViews'][a['bufferView']].get('byteStride', size); raw = np.frombuffer(views[a['bufferView']], 'u1')[a.get('byteOffset', 0):]
        x = np.frombuffer(raw[np.arange(a['count'])[:, None] * s + np.arange(size)].tobytes(), t).reshape(-1, k).astype(float)
    if 'sparse' in a:
        q = a['sparse']; at = np.frombuffer(views[q['indices']['bufferView']], TYPES[q['indices']['componentType']], q['count'], q['indices'].get('byteOffset', 0))
        x[at] = np.frombuffer(views[q['values']['bufferView']], t, q['count'] * k, q['values'].get('byteOffset', 0)).reshape(-1, k)
    return x / FULL[t] if a.get('normalized') else x


def stretched(j, views, p, names):
    """uv triangles of a skin and how much each vertex is stretched by the blinks, 0 to 1"""
    P = read(j, views, p['attributes']['POSITION']); F = read(j, views, p['indices']).astype(int).reshape(-1, 3); edge = lambda Q: np.stack([np.linalg.norm(Q[F[:, k]] - Q[F[:, k - 1]], axis=1) for k in range(3)], 1); e = edge(P); w = np.zeros(len(P))
    for n in ('blinkL', 'blinkR'):
        if n in names: k = (edge(P + read(j, views, p['targets'][names.index(n)]['POSITION'])) / np.maximum(e, 1e-6)).max(1) * (e.max(1) > 1e-5); [np.maximum.at(w, F[:, c], k) for c in range(3)]
    return read(j, views, p['attributes']['TEXCOORD_0'])[F], (np.clip((w - 1.3) / .7, 0, 1))[F]


def flatten(im, uv, w):
    a = np.asarray(im.convert('RGB'), float); h, wd = a.shape[:2]; M = np.zeros((h, wd)); T = uv * [wd, h] - .5
    for t, k in zip(T, w):
        if k.max() <= 0: continue
        x0, y0 = np.floor(t.min(0) - 1).astype(int); x1, y1 = np.ceil(t.max(0) + 1).astype(int); x0, y0 = max(x0, 0), max(y0, 0); yy, xx = np.mgrid[y0:min(y1, h - 1) + 1, x0:min(x1, wd - 1) + 1]; A = np.array([[t[1][0] - t[0][0], t[2][0] - t[0][0]], [t[1][1] - t[0][1], t[2][1] - t[0][1]]])
        if abs(np.linalg.det(A)) < 1e-9 or not xx.size: continue
        b = np.linalg.solve(A, np.stack([xx.ravel() - t[0][0], yy.ravel() - t[0][1]])); b = np.stack([1 - b.sum(0), *b]); soft = 1.5 / max(np.abs(A).max(), 1.5); v = (np.clip(b, 0, 1) * k[:, None]).sum(0) * (b.min(0) > -soft); s = (slice(yy[0, 0], yy[-1, 0] + 1), slice(xx[0, 0], xx[0, -1] + 1)); M[s] = np.maximum(M[s], v.reshape(yy.shape))
    M = M[..., None]; return Image.fromarray(np.clip(a * (1 - M) + np.array([128, 128, 255]) * M + .5, 0, 255).astype('u1')), float(M.mean())


def finish(path):
    j, views = load(path); work = {}
    for m in j['meshes']:
        for p in m['primitives']:
            mt = j['materials'][p['material']]; names = m.get('extras', {}).get('targetNames', [])
            if 'skin' in mt['name'] and 'blinkL' in names and 'normalTexture' in mt: work.setdefault(mt['normalTexture']['index'], []).append(stretched(j, views, p, names))
    for t, parts in work.items():
        t = j['textures'][t]; i = t.get('extensions', {}).get('EXT_texture_webp', {}).get('source', t.get('source')); im = j['images'][i]; raw = Image.open(io.BytesIO(views[im['bufferView']])); new, share = flatten(raw, np.concatenate([p[0] for p in parts]), np.concatenate([p[1] for p in parts])); f = io.BytesIO()
        new.save(f, raw.format, **(dict(quality=92, method=6) if raw.format == 'WEBP' else {})); print(f'lids: {share:.2%} of the normal map flattened,', len(views[im['bufferView']]) // 1024, '->', len(f.getvalue()) // 1024, 'KB'); views[im['bufferView']] = f.getvalue()
    for m in j['materials']:
        if m['name'].startswith('eye'): m.setdefault('extras', {})['highlight'] = 'round'
    save(path, j, views); print('finished', path, len(open(path, 'rb').read()) // 1024, 'KB')


if __name__ == '__main__': finish(sys.argv[1])
