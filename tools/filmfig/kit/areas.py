"""Which part of a figure may wear another colour when it is drawn. A number at every corner: `_SURFACE.x = class + 16 * area` (kit/surface.py).

    0 fixed   1 skin   2 hair, brows   3 top   4 top2   5 bottom   6 shoes   7 extras (the bag, else the hat; a sash)

Fixed is what keeps its colour in every palette: metal, soles, trims and prints in a colour of their own, eyes, teeth, belts, socks, and all clothes
of a uniform. Scene extras `figure.areas` say which colour the pictures show now, so the drawing can turn it into another one: kit/palettes.json."""
import io, json
from pathlib import Path
import numpy as np

NAMES = ['fixed', 'skin', 'hair', 'top', 'top2', 'bottom', 'shoes', 'extras']; TABLE = Path(__file__).with_name('palettes.json')
LUM = np.array([.2126, .7152, .0722])
rgb = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], float)


def lines(outfit):
    """the area of every line of an outfit, [(garment, cut)]. The outermost of vest, sweater and top is the top"""
    have = [k for k, _ in outfit]; fixed = json.loads(TABLE.read_text())['uniforms']; over = next((k for k in ('jacket', 'vest', 'sweater', 'top') if k in have), None); extra = next((k for k in ('bag', 'apron', 'hat') if k in have), None)
    if any(f'{k}/{c}' in fixed for k, c in outfit): return [0] * len(outfit)
    return [3 if k == over else 4 if k in ('vest', 'sweater', 'top') else 5 if k in ('trousers', 'skirt') else 6 if k == 'shoes' else 7 if k == extra else 0 for k, _ in outfit]


def alike(a, b):
    """the same dye, lighter or darker"""
    a, b = rgb(a), rgb(b); return np.abs(a - b).max() <= 12 or np.abs(a / max(a.max(), 1) - b / max(b.max(), 1)).max() <= .14 and .55 < max(a.max(), 1) / max(b.max(), 1) < 1.8


def of(area, name, color, main):
    """one piece of a garment: only cloth in the garment's own colour changes with it. The shirt that shows in a neckline is a second top, a sash an extra"""
    if not area or not isinstance(color, str) or color[0] != '#' or 'sole' in name: return 0
    if name == 'tee' and area == 3: return 4
    if name.startswith('sash'): return 7
    if alike(color, main): return area
    return 4 if area == 3 and name.startswith(('sleeve', 'gore', 'top_sleeve', 'jacket_sleeve')) else 0          # sleeves of a second cloth change on their own


def picture(data):
    """an encoded picture -> (h, w, 3), 0..255, first row on top. Blender's own python has no PIL: there Blender reads it"""
    try: from PIL import Image
    except ImportError:
        import bpy, tempfile
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / 'read').write_bytes(data); im = bpy.data.images.load(d + '/read'); w, h = im.size; px = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
        return np.round(px.reshape(h, w, 4)[::-1, :, :3] * 255).astype(np.uint8)
    return np.asarray(Image.open(io.BytesIO(data)).convert('RGB'))


def painted(g, which='baseColorTexture'):
    """(primitive, material) -> colour of the picture at every corner, 0..255, or None without a picture. metallicRoughnessTexture: its red is how open the place lies"""
    j = g.j; pics = {}
    def pixels(m):
        t = m.get('pbrMetallicRoughness', {}).get(which)
        if t is None: return None
        t = j['textures'][t['index']]; i = t.get('extensions', {}).get('EXT_texture_webp', t)['source']
        if i not in pics: v = j['bufferViews'][j['images'][i]['bufferView']]; o = v.get('byteOffset', 0); pics[i] = picture(bytes(g.bin[o:o + v['byteLength']]))
        return pics[i]
    def at(p):
        px = pixels(j['materials'][p['material']])
        if px is None: return None
        uv = np.asarray(g.get(p['attributes']['TEXCOORD_0'])) % 1; h, w = px.shape[:2]; return px[np.minimum((uv[:, 1] * h).astype(int), h - 1), np.minimum((uv[:, 0] * w).astype(int), w - 1)].astype(float)
    return at


hexed = lambda C: '#%02x%02x%02x' % tuple(int(round(x)) for x in np.clip(np.median(C, 0), 0, 255))


def apart(a, b):
    """distance of two colours as filmlab/surfaces.ts `threads` sees it: hue and saturation, brightness less"""
    n = lambda h: rgb(h) / 255 if isinstance(h, str) else np.asarray(h, float); lin = lambda h: np.where(n(h) <= .04045, n(h) / 12.92, ((n(h) + .055) / 1.055) ** 2.4); a, b = lin(a), lin(b); lum = np.array([.2126, .7152, .0722]); return np.linalg.norm(a / max(a.max(), .02) - b / max(b.max(), .02)) + .6 * abs((a - b) @ lum)


def threads(g, weave_of, pieces):
    """for `"wear": {"fine": true}`: which weave the drawing lays over which painted colour, as filmlab/weave.ts reads it"""
    at = painted(g); L = []
    for _, p, n in g.prims():
        if n.split('_')[0] not in ('cloth', 'denim'): continue
        piece = g.raw(p['attributes']['_PIECE'])[:, 0].round().astype(int); c = at(p)
        for k in np.unique(piece):
            w = weave_of.get(pieces[k])
            if w and c is not None: L.append((int((piece == k).sum()), w, hexed(c[piece == k])))
    out = []
    for _, w, h in sorted(L, reverse=True):
        if all(apart(h, q) > .42 for _, q in out): out.append((w, h))          # the drawing knows a cloth by its colour alone: of two that look alike the larger one decides
    return ','.join(f'{w}:{h}' for w, h in out)


def rims(P, area, F):
    """triangles that touch another area, and those round them; which of their corners lie on a border; and for every area which ones it touches"""
    _, at = np.unique(np.round(P, 4), axis=0, return_inverse=True); at = at.ravel()[F]; k = area[F[:, 0]]; has = np.zeros((at.max() + 1, len(NAMES)), bool); has[at.ravel(), k.repeat(3)] = 1
    rim = (has.sum(1) > 1)[at].any(1); near = np.zeros(len(has), bool); near[at[rim].ravel()] = 1; return near[at].any(1), (has.sum(1) > 1)[at], {q: [int(x) for x in np.flatnonzero(has[has[:, q] & (has.sum(1) > 1)].any(0)) if x != q] for q in range(len(NAMES))}


def accents(g):
    """area number -> the other colours the full file itself wears in it (a cream heel on a purple shoe, a stain), 0..1: at least one corner in a hundred, and far from the colour the area is told as"""
    told = {n: rgb(c) for n, c in ((g.j['scenes'][0].get('extras') or {}).get('figure', {}).get('areas') or {}).items()}; at = painted(g); seen = {}
    for _, p, mat in g.prims():
        c = at(p) if '_SURFACE' in p['attributes'] else None
        if c is None: continue
        a = np.asarray(g.raw(p['attributes']['_SURFACE']))[:, 0].round().astype(int) // 16 % 16
        for k in np.unique(a[a > 0]): seen.setdefault(int(k), []).append(c[a == k, :3])
    out = {}
    for k, L in seen.items():
        if NAMES[k] not in told: continue
        c = np.concatenate(L); u, i, n = np.unique((c // 24).astype(int), axis=0, return_inverse=True, return_counts=True); i = i.ravel(); m = [np.median(c[i == j], 0) for j in np.flatnonzero(n >= .01 * len(c))]; m = [q for q in m if apart(hexed(q[None]), '#%02x%02x%02x' % tuple(int(v) for v in told[NAMES[k]])) > .42]
        if m: out[k] = np.array(m) / 255
    return out


def level(P, uv, area, F, picture, colors, box, own_too={}):
    """at a border the picture of a triangle also shows a strip of its neighbour: in another palette a white strip of shirt in the area of a vest would shine. It takes the colour beside it. Then the small picture of a light version blends areas at their borders: every area is brought back to the colour the full file has there, so one row of a palette fits all three. picture: (h, w, 4), changed in place"""
    lin = lambda c: np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4); back = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - .055); h, w = picture.shape[:2]; X = uv * [w, h] - .5; to = np.full((h, w), -1, np.int8); rim = np.zeros((h, w), bool); line = rim.copy(); near = rim.copy(); edge, on_it, beside = rims(P, area, F)
    for f, e, o in zip(F, edge, on_it):
        k = area[f[0]]
        if k == 2: continue
        p = X[f]; a, b = np.maximum(np.floor(p.min(0) - 1.5), 0).astype(int), np.minimum(np.ceil(p.max(0) + 1.5), [w - 1, h - 1]).astype(int); x, y = np.meshgrid(np.arange(a[0], b[0] + 1), np.arange(a[1], b[1] + 1)); d = np.full(x.shape, 9e9); g = d.copy(); s = np.sign(np.cross(p[1] - p[0], p[2] - p[0])) or 1.
        for i in range(3):
            v = p[(i + 1) % 3] - p[i]; q = s * (v[0] * (y - p[i][1]) - v[1] * (x - p[i][0])) / max(np.hypot(*v), 1e-6); d = np.minimum(d, q)
            if o[i] and o[(i + 1) % 3]: g = np.minimum(g, q)
        c = slice(a[1], b[1] + 1), slice(a[0], b[0] + 1); on = (d > -1.2) & (to[c] < 0); to[c][on] = k; rim[c] |= on & e; line[c] |= on & (g < 3); near[c] |= on & (g < 7)          # texels: 7 are about 3 cm. A stain in the middle of a back stays, however large the triangle is
    from .bake import fill
    far = lambda c, k: (lambda n, m: np.linalg.norm(n / np.maximum(n.max(-1, keepdims=True), .02) - m / max(m.max(), .02), axis=-1) + .6 * abs((n - m) @ LUM))(lin(c), lin(rgb(colors[NAMES[k]]) / 255)); x, y, s = box; S = slice(y, y + s), slice(x, x + s); n = 0; odd = set(); pad = lambda m: np.pad(m, [(0, 512 - s)] * 2 + [(0, 0)] * (m.ndim - 2)); own = picture[..., :3].copy()
    for k in np.unique(to[to > 0]):
        O = [far(own, q) for q in beside[k] if NAMES[q] in colors]
        if NAMES[k] not in colors or not beside[k]: continue
        me, o = far(own, k), np.min(O, 0) if O else np.full((h, w), 9.); bad = rim & (to == k) & ((line | near & (o < .15) & (me > .42)) & (o < .42) & (me > o + .08) | near & (me > .42) & (lin(own) @ LUM > 1.4 * (lin(rgb(colors[NAMES[k]]) / 255) @ LUM))); 
        if k in own_too: bad &= np.min([np.abs(own - q).max(-1) for q in own_too[k]], 0) > .11          # colours the full file wears here itself are no neighbour's
        m = np.pad(bad, 1); bad = rim & (to == k) & (bad | m[2:, 1:-1] | m[:-2, 1:-1] | m[1:-1, 2:] | m[1:-1, :-2]); ok = (to == k) & ~bad
        if bad.sum() > .6 * (to == k).sum(): print('LIGHT colour of', NAMES[k], colors[NAMES[k]], 'does not fit its picture, left as it is'); odd.add(k); continue
        if bad.any() and ok[S].any(): picture[S][bad[S]] = np.c_[fill(pad(own[S]), pad(ok[S]))[:s, :s][bad[S]], np.ones(bad[S].sum())]; n += int(bad.sum()); print('LIGHT neighbour in', NAMES[k], int(bad.sum()), 'of', int((to == k).sum()))
    bare = to[S] < 0; picture[S][bare, :3] = fill(pad(picture[S][..., :3]), pad(~bare))[:s, :s][bare]; print('LIGHT texels in the colour of the neighbour', n)
    for k in np.unique(to[to > 0]):
        if NAMES[k] not in colors or k in odd: continue
        m = np.median(picture[to == k, :3], 0); t = rgb(colors[NAMES[k]]) / 255; g = np.clip(lin(t) / np.maximum(lin(m), 1e-4), .8, 1.25); picture[to == k, :3] = back(np.clip(lin(picture[to == k, :3]) * g, 0, 1)); print('LIGHT level', NAMES[k], np.round(g, 2))


def frayed(area, piece, pieces, F, c):
    """the yarn at the ends of a sash bears the name of the end it hangs on but has a colour of its own: every connected bit that is painted in another hue than the band stays fixed"""
    band = piece == pieces.index('sash'); on = np.isin(piece, [i for i, n in enumerate(pieces) if n.startswith('sashend')])
    if not band.any() or not on.any(): return area
    root = np.arange(len(area)); T = F[on[F].all(1)]
    while True:                                          # connected bits: the smallest number wanders through every triangle
        low = root[T].min(1); old = root.copy(); [np.minimum.at(root, T[:, k], low) for k in range(3)]
        if (old == root).all(): break
    ref = np.median(c[band], 0) / 255; area = area.copy(); n = 0
    for r in np.unique(root[on]):
        q = on & (root == r)
        if apart(np.median(c[q], 0) / 255, ref) > .42: area[q] = 0; n += q.sum()
    print('SASH corners of yarn that keep their colour', int(n), 'of', int(on.sum())); return area


def put(g, of_piece, pieces):
    """from the pieces of a fresh build: `_AREA` at every corner of the clothes, and the median colour each area has in the pictures now"""
    seen = {}; T = np.array([of_piece.get(n, 0) for n in pieces], np.float32); at = painted(g); shade = painted(g, 'metallicRoughnessTexture')
    for _, p, n in g.prims():
        a = p['attributes']; kind = n.split('_')[0]; piece = g.raw(a['_PIECE'])[:, 0].round().astype(int)
        if kind in ('eye', 'cornea', 'teeth', 'emissive'): continue
        if kind == 'hair':
            c = np.asarray(g.get(a['COLOR_0']))[:, :3]; seen.setdefault(2, []).append(np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - .055) * 255); continue
        area = np.where(piece == pieces.index('skin'), 1, 0) if kind == 'skin' else T[piece]; c = at(p)
        if kind != 'skin' and c is not None and 'sash' in pieces: area = frayed(area, piece, pieces, np.asarray(g.get(p['indices'])).astype(int).reshape(-1, 3), c)
        if kind != 'skin': a['_AREA'] = g.add(area.astype(np.float32)[:, None], 'SCALAR', 34962)
        if c is None: continue
        o = shade(p); o = np.ones(len(c)) if o is None else o[:, 0]
        for k in np.unique(area[area > 0]).astype(int): seen.setdefault(int(k), []).append(np.c_[c, o][area == k])
    def one(k, L):
        L = np.concatenate(L); c = hexed(L[:, :3])
        if k not in (3, 4, 5): return c
        out = hexed(L[L[:, 3] >= np.quantile(L[:, 3], .67), :3]); return out if apart(c, out) > .42 else c          # a skirt has as many corners in its grey lining as outside: what lies open counts
    return {NAMES[k]: one(k, L) for k, L in sorted(seen.items())}
