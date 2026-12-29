"""What lies on a face from a face table: skin colour, eyeballs, lashes, brows, teeth, and the fine film skin."""
import bpy
import numpy as np
from . import eyes, face_sculpt, mat as M
from .face import eye_dir, on_ball
from .face_surface import ss
from .shape import catmull


def weld_nose(o, b, K, near=.75):
    """the base body's nostrils end in two knots of tiny faces; on a closed nose they are dark specks, so they become one point each"""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data); k = bm.verts.layers.int['bid']; own = set(b.verts('nose').tolist()); L = [v for v in bm.verts if v[k] in own]; bmesh.ops.remove_doubles(bm, verts=L, dist=near * K); bm.to_mesh(o.data); bm.free()


def open_sockets(o, b):
    """the bag behind the ball is never seen, and its faces cut across a wide open eye"""
    import bmesh
    bag = set(b.verts('eyebag', only=True).tolist()); bm = bmesh.new(); bm.from_mesh(o.data); k = bm.verts.layers.int['bid']; bmesh.ops.delete(bm, geom=[f for f in bm.faces if any(v[k] in bag for v in f.verts)], context='FACES'); bm.to_mesh(o.data); bm.free()


def refine(o, b, to_m, to_px, C=None, levels=2):
    """film skin: subdivided, then every fine point is put exactly on the smooth surface and, with colours C, painted. Needs the vertex attribute pw"""
    m = o.modifiers.new('s', 'SUBSURF'); m.render_levels = m.levels = levels; me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me
    if C is not None and b.surf.T.get('freckles'): closer(me, b.surf.T['freckles'], to_px)
    n = len(me.vertices); P = np.zeros(n * 3); me.vertices.foreach_get('co', P); w = np.zeros(n); me.attributes['pw'].data.foreach_get('value', w); px = face_sculpt.project(to_px(P.reshape(-1, 3)), w, b.surf, True); me.vertices.foreach_set('co', to_m(px).ravel()); me.update()
    if C is not None: col = np.zeros(n * 4); me.color_attributes['tint'].data.foreach_get('color', col); M.tint(o, paint(col.reshape(-1, 4)[:, :3], b.surf, px, C))


def closer(me, G, to_px, cuts=3):
    """freckles are smaller than a face of the fine skin: nose and cheeks get more points"""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); P = to_px(np.array([v.co[:] for v in bm.verts])); on = (np.abs(P[:, 0]) < G['x'][1] * 1.05) & (P[:, 2] > G['y'][0] - 1) & (P[:, 2] < G['y'][1] + 1) & (P[:, 1] > 0); bm.verts.ensure_lookup_table()
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if on[e.verts[0].index] and on[e.verts[1].index]], cuts=cuts, use_grid_fill=True); bm.to_mesh(me); bm.free()


def paint(t, s, px, C, lips=1.):
    """cheeks, nose, lips with a clear edge, the reddish edge of the lids. T['paint'] = (colour name, share, x, y, rx, ry) soft spots, both sides"""
    T, E, u = s.T, s.E, s.u; x, d, y = np.abs(px[:, 0]), px[:, 1], px[:, 2]; f = ss(-12.2 * u, -2.2 * u, d - E['d']) * (y > E['y'] - 80 * u) * (y < E['y'] + 65.5 * s.k)
    for c, a, cx, cy, rx, ry, *p in T['paint']: t = M.mix(t, C.get(c, c), f * a * np.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2) ** (p[0] if p else 1)))          # a seventh number > 1: a flatter spot with a clearer edge
    if T.get('stubble'):                                                      # a shaven beard: a cool shadow from under the nose along the jaw to the ear, none on the lips
        m = T['mouth']; h = m['half']; n = T['nose_form']['hole'][1]; top = np.interp(x, [0, .9 * h, 1.7 * h, 2.8 * h, 4 * h], [n + 1.5, n + 1.5, m['y'] - 2, m['y'] - 7, m['y'] - 14]); t = M.mix(t, C.get('stubble', '#2e3036'), T['stubble'] * .5 * ss(-2, 10, y - top) * ss(-44 * u, -30 * u, d - E['d']) * ss(m['y'] + 34, m['y'] + 20, y))
    if T.get('freckles'):                                                     # small spots over nose and cheeks, denser near the middle, no two sides alike
        G = T['freckles']; rng = np.random.default_rng(int(G['seed'])); a = np.zeros(len(px)); front = np.flatnonzero((px[:, 1] > 0) & (np.abs(px[:, 0]) < 1.2 * G['x'][1]))
        for i in range(int(G['n'])): fx = rng.choice((-1, 1)) * (G['x'][0] + (G['x'][1] - G['x'][0]) * rng.random() ** 1.3); fy = rng.uniform(*G['y']); r = rng.uniform(*G['size']); j = front[np.argmin((px[front, 0] - fx) ** 2 + (y[front] - fy) ** 2)]; a = np.maximum(a, rng.uniform(.5, 1) * np.exp(-((px - px[j]) ** 2).sum(1) / r ** 2))          # round on the skin itself, also on the side of the nose
        t = M.mix(t, C['freckle'], f * G['share'] * a)
    if T.get('pigment'): t = M.mix(t, C['fold'], f * T['pigment'] * s.folded(px[:, 0], y))
    hx, hy, hr, _ = T['nose_form']['hole']; t = M.mix(t, C['nostril'], f * T.get('nostril', .30) * np.exp(-((x - hx) / (1.04 * hr)) ** 2 - ((y - hy + .12 * (x - hx)) / (.5 * hr)) ** 2))
    if 'corner' in T['mouth']: q, up, _, far = s.round_lips(px[:, 0], y); E_ = np.array(T['mouth'].get('red_low', [[0, 1.4]]), float); q = np.where(q > 0, q * (up + (1 - up) * 1.4 / np.interp(x / T['mouth']['half'], E_[:, 0], E_[:, 1])), q); red = T.get('red', (.62, .55)); t = M.mix(t, C['lip'], f * ss(1.6, 1.2, q) * (red[0] * up + red[1] * (1 - up)) * lips); t = M.mix(t, C['seam'], f * ss(.9, -.4, far) * T.get('seam', .85)); return lid_edge(t, s, x, d, y, f, C)
    m = T['mouth']; q = x / m['half']; full = np.maximum(1 - (q * 1.12) ** 2, 0) ** .8; e, l = s.edges(px[:, 0]); v = y - e; w = y - l; up = m['up'] * full; lo = m['low'] * full; upper = v < (l - e) / 2
    inside = np.where(upper, ss(up + .35, up - .45, -v), ss(lo + .6, lo - 1.0, w)) * ss(.92, .70, q); red = T.get('red', (.62, .55)); t = M.mix(t, C['lip'], f * inside * np.where(upper, *red) * lips); t = M.mix(t, C['seam'], f * np.where(upper, np.exp(-(v / .42) ** 2), np.exp(-(w / .42) ** 2)) * ss(T.get('seam_end', 1.) + .1, T.get('seam_end', 1.), q) * T.get('seam', .85))
    return lid_edge(t, s, x, d, y, f, C)


def lid_edge(t, s, x, d, y, f, C):
    T, E, u = s.T, s.E, s.u
    r = np.sqrt((x - E['x']) ** 2 + (d - E['d']) ** 2 + (y - E['y']) ** 2) - E['r']; edge = ss(1.3 * u, .4 * u, r) * (np.abs(y - E['y']) < T.get('lid_reach', 14 * u)) * f; return M.mix(t, C['lid'], edge * T.get('lid_edge', .6) * np.where(y < E['y'], T.get('lid_upper', .08), 1))   # the upper rim stretches over the whole closed lid: hardly any red there


def eyeball(T, iris, side, low=False):
    """one closed ball (the renderer finds its middle from its back) turned outwards by splay -> points, faces, uv"""
    E = T['eye']; V, F = eyes.eyeball(E['r'], iris, *((28, 8) if low else ()), back=179.5, bowl=False)[0]; k = E.get('splay', 0); P = np.stack([V[:, 0] * np.cos(k) + side * V[:, 1] * np.sin(k), V[:, 1] * np.cos(k) - side * V[:, 0] * np.sin(k), -V[:, 2]], 1); c = np.array([E['x'], E['d'], E['y']]) * [side, 1, 1]
    outward = sum(np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]]) @ P[f[0]] for f in F) > 0; F = F if outward else [f[::-1] for f in F]; return P + c, F, [((V[i, 0] / E['r'] + 1) / 2, (V[i, 2] / E['r'] + 1) / 2) for f in F for i in f]


LASH = dict(band=[(0, .08), (.10, .5), (.3, 1.3), (.55, 2.2), (.8, 2.8), (.94, 2.5), (1, 1.3)], down=[(0, .02), (.2, .3), (.6, .9), (1, .7)], lift=1.45,
            hairs=[(.60, 1.3, 2.4, .5), (.68, 1.9, 2.6, .5), (.75, 2.4, 2.8, .5), (.815, 2.9, 3.0, .45), (.87, 3.4, 3.4, .45), (.925, 3.9, 3.8, .4), (.985, 4.0, 4.6, .3)], root=(.80, .09), lower=[(0, .03), (.3, .14), (.7, .30), (1, .55)])


def lashes(T, low=False):
    """T['lash']: band (share along the lid, height), hairs (share, length, sweep outwards, curl), root width = a + b * length, lower line"""
    E = T['eye']; L = LASH | T.get('lash', {}); u = E['r'] / 20; n, m = (22, 6) if low else (44, 10); c = np.array([E['x'], E['d'], E['y']]); R = E['r']; t = np.linspace(0, 1, n); parts = []; tab = lambda k: np.interp(t, *np.array(L[k], float).T) * u
    C = catmull(E['upper'], t); a = np.stack(eye_dir(C[:, 0], C[:, 1], R), 1); tg = np.gradient(a, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); nr = np.stack([-tg[:, 1], tg[:, 0]], 1); h, down = tab('band'), tab('down')
    lo = on_ball(c, *(a - nr * (down / R)[:, None]).T, R + .9 * u); hi = on_ball(c, *(a + nr * (h / R)[:, None]).T, R + .9 * u + L['lift'] * u * np.minimum(h / (1.3 * u), 1) + .10 * h); mid = (lo + hi) / 2; B = hi - lo; hw = np.linalg.norm(B, axis=1) / 2; B /= (2 * hw)[:, None]
    out = mid - c; out /= np.linalg.norm(out, axis=1, keepdims=True); out -= (out * B).sum(1)[:, None] * B; parts.append(eyes.tube(mid, out, B, hw, np.minimum(.06 * u + .5 * h, .3 * u + .27 * h), m))
    G = np.gradient(mid, axis=0); G /= np.linalg.norm(G, axis=1, keepdims=True); at = lambda A, i: np.array([np.interp(i, np.arange(n), A[:, k]) for k in range(3)])
    for ts, ln, sweep, curl in L['hairs'][::2 if low and len(L['hairs']) > 12 else 1]:
        i = ts * (n - 1); o_, b_, t_ = at(out, i), at(B, i), at(G, i); ln = ln * u; w0 = (L['root'][0] * u + L['root'][1] * ln) * (1.5 if low and len(L['hairs']) > 12 else 1); p = at(mid, i) + b_ * np.interp(i, np.arange(n), hw) * L.get('from', .35); d = o_ * .45 + b_ * .9 + t_ * sweep * .62; d /= np.linalg.norm(d); q = np.linspace(0, 1, 4 if low else 7)
        side = np.cross(d, o_); side /= np.linalg.norm(side); w = w0 * (1 - q) ** .85 + .03; parts.append(eyes.tube(p + np.outer(q, d) * (ln + u) + np.outer(q ** 2, b_ + o_ * .4) * ln * curl, np.tile(np.cross(side, d), (len(q), 1)), np.tile(side, (len(q), 1)), w, w * .7, 4 if low else 6))
    C = catmull(E['lower'], t); yaw, pit = eye_dir(C[:, 0], C[:, 1], R); lw = tab('lower'); P = on_ball(c, yaw, pit - .004, R + u); o = P - c; o /= np.linalg.norm(o, axis=1, keepdims=True); G = np.gradient(P, axis=0); B = np.cross(G, o); B /= np.linalg.norm(B, axis=1, keepdims=True)
    k = slice(1, n); parts.append(eyes.tube(P[k], o[k], B[k], lw[k], lw[k] * .7, 4 if low else 6)); return eyes.merge(parts)


def turn_strays(o):
    """thinning can leave a single triangle folded over, with a piece of foreign texture: it is turned round and takes the texture place of its neighbours."""
    me = o.data; near = {}; uv = me.uv_layers.active.data; n = 0
    for p in me.polygons: [near.setdefault(v, []).append(p.index) for v in p.vertices]
    N = np.array([p.normal[:] for p in me.polygons])
    for p in me.polygons:
        side = [q for q in {j for v in p.vertices for j in near[v]} - {p.index} if len(set(me.polygons[q].vertices) & set(p.vertices)) >= 2]
        if len(side) < 2 or max(N[side] @ N[p.index]) > -.3: continue
        for l in p.loop_indices:
            v = me.loops[l].vertex_index; other = [k for q in side for k in me.polygons[q].loop_indices if me.loops[k].vertex_index == v]
            if other: uv[l].uv = uv[other[0]].uv
        p.flip(); n += 1
    me.update(); print('STRAYS', o.name, n)


def brow(surf, W):
    """W: pts (x, y) from the nose outwards, width per share, strokes, length, stroke width, lift. A tapering body with hair strokes over it, lying on the smooth surface"""
    u = surf.u; n = 14; q = np.linspace(0, 1, 60); P = catmull(np.array(W['pts'], float), q); G = np.gradient(P, axis=0); G /= np.linalg.norm(G, axis=1, keepdims=True); N = np.stack([G[:, 1], -G[:, 0]], 1); half_ = np.interp(q, np.linspace(0, 1, len(W['width'])), W['width']) / 2; lift = W.get('lift', 1.); sw, sl = W.get('hair', .36), W.get('length', (4.6, 6.4))
    at = lambda A, t: np.stack([np.interp(t, q, A[:, k]) for k in range(A.shape[1])], -1); half = lambda t: np.interp(t, q, half_)
    def lay(xy, up): p = np.stack([xy[:, 0], np.full(len(xy), surf.c[1] + 23.), xy[:, 1]], 1); e = surf(surf.front(p), False); e[:, 1] += up; return e
    t = np.linspace(.0, .99, n); V = []; m = 5; v = np.linspace(-1, 1, m)                     # body: a thin lens, open below
    for i in range(n): V.append(lay(at(P, t[i])[None] + at(N, t[i])[None] * (v[:, None] * half(t[i]) * .92 * np.interp(t[i], [0, .1], [W.get('blunt', .35), 1])), np.interp(np.abs(v), [0, 1], [.75 * lift, .10])))
    parts = [(np.vstack(V), [(i * m + k, i * m + k + 1, (i + 1) * m + k + 1, (i + 1) * m + k) for i in range(n - 1) for k in range(m - 1)])]; rng = np.random.default_rng(5); S = W.get('strokes', 42); rows = W.get('rows', (.85, -.75, .1))
    for i in range(S):                                                                          # hairs: upright near the nose, then along the brow
        t0 = (i + .5 * rng.random()) / S * .93; s0 = rows[i % len(rows)] * rng.uniform(.7, 1); ln = rng.uniform(*sl) * np.interp(t0, [0, .25, 1], [.8, 1.05, .8]); up = np.interp(t0, [0, .12, .4, 1], [.75, .42, .2, .08]) * (1 if s0 < .5 else .8); p = at(P, t0) + at(N, t0) * s0 * half(t0) * .8
        d = at(G, t0) + at(N, t0) * up; d /= np.linalg.norm(d); r = np.linspace(0, 1, 4); c = p + np.outer(r, d) * ln + np.outer(r ** 2, at(G, t0) - at(N, t0) * .35) * ln * .22; sd = np.array([d[1], -d[0]]); w = np.array([.33, 1., .83, .06]) * sw; e = lay(np.vstack([c + sd * w[:, None], c - sd * w[:, None]]), np.tile(np.array([.45, .95, .9, .5]) * lift, 2)); e[:4, 1] += .12; parts.append((e, [(k, k + 1, k + 5, k + 4) for k in range(3)]))
    return eyes.merge(parts)


def tooth_line(D, w, low):
    """where a row of teeth is measured: at every gap, beside it and at the edges of a hole. -> x, share of the gap (1 between two teeth), number of the tooth"""
    W = D['wide']; h = [c for a, c in D.get('holes', ()) if a < 0 < c and c - a < .6 * W]; start = h[0] if h else -.5 * W          # a gap between the two front teeth: the row starts at it
    off = (0, .16, .84) if low else (0, .05, .12, .3, .5, .7, .88, .95); x = [start + (k + o) * W for k in range(int((w - start) / W) + 1) for o in off]; x = [v for v in x if 0 <= v < w - .15 * W] + [e + d for a, c in D.get('holes', ()) for e in (abs(a), abs(c)) for d in (-.03, .03)] + [w]
    x = np.unique(np.round([-v for v in x] + x, 4)); f = (np.abs(x) - start) / W; g = np.clip((np.abs(f % 1 - .5) * 2 - .84) / .16, 0, 1) * (f > -.01); return x, g, (np.sign(x) * np.floor(f + 1e-6)).astype(int)


def tooth_tint(T, low, color, dark='#4a2c20'):
    """each tooth its own tone, yellower at the root, a dark line between two: without it a row of teeth is one pale bar. -> linear colour per point, upper and lower row"""
    D = T['teeth']; out = []; old = D.get('worn', .35); c, line, root = (np.array(M.srgb(v)) for v in (color, dark, '#c9a066'))
    for key, seed in (('upper', 0), ('lower', 5)):
        x, g, k = tooth_line(D, D[key][1], low); tone = 1 - (.05 + .16 * old) * (.5 + .5 * np.sin(k * 2.4 + seed)); deep = np.tile([.75, .45, .12, 0, 0, .3], (len(x), 1)) * (.25 + .5 * old); t = c * tone[:, None, None] * (1 - deep[..., None]) + root * deep[..., None]; m = (.88 * g)[:, None, None]; out.append((t * (1 - m) + line * m).reshape(-1, 3))
    return out


def teeth(T, low=False):
    """two arcs of simple teeth, T['teeth'] = upper / lower: (row of the root, half width, row of the bite), arc (depth, bend), wide = one tooth, worn = how uneven their edge is. -> [upper, lower]"""
    D = T['teeth']; M_ = T['mouth']; out = []; d0, bend = D['arc']; u = T['eye']['r'] / 20; old = D.get('worn', .35)
    for key, sg, seed in (('upper', 1, 0), ('lower', -1, 5)):
        root0, w, bite0 = D[key]; x, g, k = tooth_line(D, w, low); n = len(x); d = d0 - bend * x ** 2; V = []; rise = D.get('rise', M_['smile']) * (np.abs(x) / M_['half']) ** 2; root = root0 - rise
        bite = bite0 - rise - sg * u * old * (1.1 * (.5 + .5 * np.sin(k * 3.7 + seed)) + .5 * np.sin(x * 2.1 / D['wide'] + seed) ** 2)          # never longer than the row was: the lips are fitted to it
        for a, c in D.get('holes', ()) if key == 'upper' else (): bite = np.where((x > a) & (x < c), root + .3 * u, bite)          # a gap, or a tooth that is missing
        bite = root + (bite - root) * (.35 + .65 * np.clip((w - np.abs(x)) / (.9 * D['wide']), 0, 1) ** .5)          # the last tooth is small and round, or its cut end shows as a stump beside the row
        for i in range(n):
            q = g[i]; o = 1 - .9 * q; V += [(x[i], d[i] - 2 * u, root[i]), (x[i], d[i] + (.2 * o - .5 * q) * u, root[i]), (x[i], d[i] + (.9 * o - .5 * q) * u, (root[i] + bite[i]) / 2), (x[i], d[i] + (.6 * o - .5 * q) * u, bite[i] - (.25 + .7 * q) * sg * u), (x[i], d[i] - .4 * u, bite[i] - .8 * q * sg * u), (x[i], d[i] - 2 * u, bite[i] - .4 * sg * u)]
        out.append((np.array(V), [(i * 6 + k_, i * 6 + (k_ + 1) % 6, (i + 1) * 6 + (k_ + 1) % 6, (i + 1) * 6 + k_) for i in range(n - 1) for k_ in range(6)] + [tuple(range(6)), tuple(range((n - 1) * 6, n * 6))]))
    return out
