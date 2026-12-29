"""A picture of the light bodies beside the full figure, in their own colours without light: rows full, full as the street draws it from close by (filmlab/thin.ts), lod1, lod2. For the eye: it gives no verdict.
python3 kit/light_check.py FULL.glb [OUT.jpg] [careless | row]: numpy and node, half a minute, no Blender and no browser. `careless`: thinned without the care for raised parts, a zigzag on button strips. `row`: the light ones alone, standing and running, for the sheet of a build.
Tried on 29 Dec and given up: counting dark spots. Bodies with the zigzag and clean ones came out alike (nadia 23.3 and 22.5), because pockets, belts and faces differ more than a bad strip does."""
import io, json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
if __package__ in (None, ''): sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from kit.glbio import Glb

SIZE = 700                                                    # pixels for the height of a figure: a little nearer than zoom 0.6
VIEWS = {'front': (0, .75, 1.), 'left': (1., .75, .25), 'right': (-1., .75, .25), 'back': (0, .75, -1.)}      # from above, as the game looks


def picture(g, i):
    """picture of a texture as linear rows, 0 to 1"""
    t = g.j['textures'][i]; s = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source')); v = g.j['bufferViews'][g.j['images'][s]['bufferView']]; o = v.get('byteOffset', 0)
    return np.asarray(Image.open(io.BytesIO(bytes(g.bin[o:o + v['byteLength']]))).convert('RGB'), np.float32) / 255


def thinned(g, careless):
    """primitive -> its triangles as the street draws them from close by"""
    L = [p for _, p, m in g.prims() if m == 'figure']; X = {k: [] for k in 'PNJWSF'}; n = [0]
    for p in L:
        a = p['attributes']; [X[k].append(np.asarray(g.raw(a[q]) if k == 'J' else g.get(a[q]), np.float32)) for k, q in zip('PNJW', ('POSITION', 'NORMAL', 'JOINTS_0', 'WEIGHTS_0'))]; X['S'].append(np.asarray(g.raw(a['_SURFACE']), np.float32)[:, 0]); X['F'].append(np.asarray(g.raw(p['indices'])).reshape(-1, 3).astype(np.uint32) + n[-1]); n.append(n[-1] + len(X['P'][-1]))
    with tempfile.TemporaryDirectory() as d:
        for k, v in X.items(): np.concatenate(v).tofile(f'{d}/{k}.bin')
        r = subprocess.run(['node', '--import', 'tsx', str(Path(__file__).with_name('thin.ts')), d, *(['whole'] if careless else [])], capture_output=True, text=True, cwd=Path(__file__).parents[3]); assert r.returncode == 0, r.stderr[-600:]; F = np.fromfile(f'{d}/thin.bin', np.uint32).reshape(-1, 3).astype(int)
    print('LIGHT CHECK clothes from close by:', r.stdout.strip()); return {id(p): F[(F[:, 0] >= a) & (F[:, 0] < b)] - a for p, a, b in zip(L, n, n[1:])}


def soup(path, near=False, careless=False, pose=None, hair=False):
    """every triangle that is no hair: corners in metres, and a function (triangles, shares) -> colour with its occlusion"""
    g = Glb(path); P, C, at = [], [], 0; less = thinned(g, careless) if near else {}
    for m, p, mat in g.prims():
        if mat.startswith('hair') and (not hair or 'rim' in mat): continue
        a = p['attributes']; F = less.get(id(p), np.asarray(g.raw(p['indices'])).reshape(-1, 3).astype(int)); S = np.asarray(g.raw(a['_SURFACE']))[:, 0].round().astype(int) if '_SURFACE' in a else None
        if mat == 'figure' and S is not None and not hair: F = F[S[F[:, 0]] % 16 != 1]          # the light bodies carry their hair in the same mesh
        q = next(x for x in g.j['materials'] if x['name'] == mat)['pbrMetallicRoughness']; c = picture(g, q['baseColorTexture']['index']) if 'baseColorTexture' in q else np.ones((1, 1, 3), np.float32); o = picture(g, q['metallicRoughnessTexture']['index'])[..., 0] if 'metallicRoughnessTexture' in q else None
        X = np.asarray(g.get(a['POSITION']), float)
        if pose: B = np.einsum('vj,jab->vab', g.weights(p), np.array([pose[n] for n in g.names()])); X = B[:, 0] + np.einsum('va,vab->vb', X, B[:, 1:] - B[:, :1])
        P.append(X[F]); C.append((at, len(F), np.asarray(g.get(a['TEXCOORD_0']), float)[F], c, o, np.asarray(g.get(a['COLOR_0']), float)[F][..., :3] if 'COLOR_0' in a else None)); at += len(F)
    def tone(t, w):
        out = np.zeros((len(t), 3))
        for a, n, U, c, o, own in C:
            k = np.flatnonzero((t >= a) & (t < a + n))
            if not len(k): continue
            uv = (U[t[k] - a] * w[k][..., None]).sum(1) % 1; h, l = c.shape[:2]; x = c[(uv[:, 1] * h).astype(int) % h, (uv[:, 0] * l).astype(int) % l]
            if own is not None: x = x * np.clip((own[t[k] - a] * w[k][..., None]).sum(1), 0, 1) ** (1 / 2.2)
            if o is not None: h, l = o.shape; x = x * o[(uv[:, 1] * h).astype(int) % h, (uv[:, 0] * l).astype(int) % l][:, None] ** .45
            out[k] = x
        return out
    return np.concatenate(P), tone


def draw(P, tone, eye, box):
    """(colour, place, mask) seen from `eye`: flat colours, no light"""
    d = np.array(eye, float); d /= np.linalg.norm(d); r = np.cross([0, 1., 0], d); r /= np.linalg.norm(r); u = np.cross(d, r); mid, tall = box; px = SIZE / tall; X = (P - mid) @ np.stack([r, u, d], 1); X[..., :2] = X[..., :2] * px + [SIZE / 2, SIZE / 2]
    long = np.linalg.norm(X[:, [1, 2, 0], :2] - X[:, :, :2], axis=2).max(1); Z = np.full(SIZE * SIZE, -1e9); T = np.zeros(SIZE * SIZE, int); W = np.zeros((SIZE * SIZE, 3)); was = 0
    for n in (1, 2, 4, 8, 16, 32, 64, 128, 256):
        t = np.flatnonzero((long * 1.6 <= n) & (long * 1.6 > was)) if n < 256 else np.flatnonzero(long * 1.6 > was); was = n
        for a, b in ((i / n, j / n) for i in range(n + 1) for j in range(n + 1 - i)) if len(t) else ():
            w = np.array([1 - a - b, a, b]); q = np.einsum('nij,i->nj', X[t], w); x, y = np.floor(q[:, :2]).astype(int).T; ok = np.flatnonzero((x >= 0) & (x < SIZE) & (y >= 0) & (y < SIZE)); i = (SIZE - 1 - y[ok]) * SIZE + x[ok]; o = np.argsort(q[ok, 2], kind='stable'); i, k = i[o], ok[o]; up = q[k, 2] > Z[i]; i, k = i[up], k[up]; Z[i] = q[k, 2]; T[i] = t[k]; W[i] = w          # the last of equal places is the nearest
    on = Z > -1e8; c = np.zeros((SIZE * SIZE, 3)); c[on] = tone(T[on], W[on]); at = np.zeros((SIZE * SIZE, 3)); at[on] = np.einsum('nij,ni->nj', P[T[on]], W[on]); return c.reshape(SIZE, SIZE, 3), at.reshape(SIZE, SIZE, 3), on.reshape(SIZE, SIZE)


def sheet(full, out, careless=False):
    """rows: the full body, the full one as the street draws it from close by, lod1, lod2"""
    P, tone = soup(full); lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0); box = ((lo + hi) / 2, float((hi - lo).max() * 1.05)); f = Path(full); rows = [(P, tone), soup(full, True, careless)] + [soup(str(q)) for q in (f.with_suffix('.lod1.glb'), f.with_suffix('.lod2.glb')) if q.exists()]
    pic = np.concatenate([np.concatenate([draw(*b, e, box)[0][:, SIZE // 6:-SIZE // 6] for e in VIEWS.values()], 1) for b in rows]); Image.fromarray((np.clip(pic, 0, 1) * 255).astype(np.uint8)).save(out, quality=92); print(out)


def row(full, out):
    """for the sheet of a build: lod1 and lod2, standing and running, from the front and from behind, with a little light so that folds and holes show"""
    r = subprocess.run(['node', '--import', 'tsx', str(Path(__file__).with_name('pose_at.ts')), str(Path(full).resolve()), 'live-run', '2.2'], capture_output=True, text=True, cwd=Path(__file__).parents[3]); assert r.returncode == 0, r.stderr[-600:]; run = json.loads(r.stdout.strip().splitlines()[-1]); f = Path(full); T = []
    for v in ('lod1', 'lod2'):
        for pose in (None, run):
            P, tone = soup(str(f.with_suffix(f'.{v}.glb')), pose=pose, hair=True); N = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0)
            for e in ((.45, .75, 1.), (-.45, .75, -1.)):
                l = np.array(e) + [.5, .6, 0]; l /= np.linalg.norm(l); c, _, on = draw(P, lambda t, w: tone(t, w) * (.55 + .6 * np.abs(N[t] @ l))[:, None], e, ((lo + hi) / 2, float((hi - lo).max() * 1.15))); c[~on] = .36; T.append(c[:, SIZE // 8:-SIZE // 8])
    W = Image.fromarray((np.clip(np.concatenate(T, 1), 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(W); k = W.width // 8
    for i in range(8): d.text((i * k + 10, SIZE - 34), f"{('lod1', 'lod2')[i // 4]} {('standing', 'running')[i // 2 % 2]}", fill='white', font=ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 24))
    W.save(out, quality=88); print(out)


if __name__ == '__main__':
    A = [a for a in sys.argv[1:] if '=' not in a and a not in ('careless', 'row')]; f = Path(A[0]); row(str(f), A[1]) if 'row' in sys.argv else sheet(str(f), A[1] if len(A) > 1 else str(f.with_name('light.jpg')), 'careless' in sys.argv)
