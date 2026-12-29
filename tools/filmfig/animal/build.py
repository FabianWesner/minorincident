"""An animal from its recipe: blender -b --factory-startup --python-exit-code 1 -P animal/build.py -- NAME OUTDIR [quick]
Skin, coat and parts come from the shelf (cm); bake, atlas, materials and export are the people's (kit/forge.py). Blender axes: x to its left, y to its back, z up, metres."""
import json, os, sys, time
from pathlib import Path
sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import bpy, numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
from kit import base, forge, mat as M, rig, ship, stuff, surface
from kit.glbio import Glb
from animal import body, coat, field as Q, parts
from animal.field import sm, unit
np.seterr(all='ignore')
CMS = [100.]                                                      # units of the shelf in a metre: an animal is drawn at a handy size and grows by the `size` of its frame
B3 = lambda P: np.stack([P[:, 0], -P[:, 1], P[:, 2]], 1) / CMS[0]
CM = lambda P: np.stack([P[:, 0], -P[:, 1], P[:, 2]], 1) * CMS[0]
D3 = lambda D: np.stack([D[:, 0], -D[:, 1], D[:, 2]], 1)
GL = lambda D: np.stack([D[:, 0], D[:, 2], D[:, 1]], 1)          # a direction in the axes of the file
BUDGET = dict(skin=9600, all=35500, tris=4, map=2048)            # what skin and gear leave over goes into the fur
LIGHT = dict(lod1=dict(skin=3900, tufts=1080, gear=.29, map=1024), lod2=dict(skin=1500, tufts=350, gear=.095, map=512))        # spikes of two triangles instead of cut-out tufts


def put(name, V, F, mats, tint, faces=None):
    """an object; F turns over because the axes do"""
    o = base.make_object(name, B3(V), [tuple(f)[::-1] for f in F]); [o.data.materials.append(m) for m in mats]; M.tint(o, tint); o['strip'] = 0
    if faces is not None: o.data.polygons.foreach_set('material_index', np.asarray(faces, np.int32))
    return o


class Near:
    """what belongs to the closest places of the skin"""
    def __init__(self, P): self.t = KDTree(len(P)); [self.t.insert(p, i) for i, p in enumerate(P)]; self.t.balance()
    def __call__(self, P, n=3):
        h = [self.t.find_n(p, n) for p in P]; I = np.array([[q[1] for q in r] for r in h]); w = 1 / (np.array([[q[2] for q in r] for r in h]) + 1e-4); return I, w / w.sum(1, keepdims=True)


def area(o): v, f = forge.soup([o]); v = np.array(v); f = np.array([(*t[:3],) for t in f] + [(t[0], t[2], t[3]) for t in f if len(t) == 4]); return float(np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1).sum() / 2)


def fewer(o, want, keep):
    """thins a skin and looks whether the body is still there: what is kept in one place is taken from the rest, and too much of it eats the legs. `keep(places)` 0..1"""
    if forge.tri(o) > want * 4: ship.decimate(o, want * 4 / forge.tri(o))
    whole, before = o.data.copy(), area(o); P0 = ship.points(o); test = P0[np.random.default_rng(1).permutation(len(P0))[:1500]]
    for much in (1., .8, .6, .4, .2, 0.):
        o.data = whole.copy(); ship.decimate(o, want / forge.tri(o), keep(CM(P0)) * much if much else None)
        if forge.tri(o) > want * 1.04: ship.decimate(o, want / forge.tri(o))
        t = BVHTree.FromPolygons(*(lambda q: ([tuple(p) for p in q[0]], q[1]))(forge.soup([o]))); off = np.array([t.find_nearest(Vector(p))[3] for p in test]) * CMS[0]; share = area(o) / before
        if share > .93 and np.quantile(off, .995) < .55 * (9600 / want) ** .5: break
    forge.log(o.name, forge.tri(o), 'triangles, kept', much, 'skin left', round(share, 3), 'off by', round(float(np.quantile(off, .995)), 2), 'cm')
    if share < .9: raise SystemExit(f'{o.name}: only {share:.2f} of the skin is left')


def mixed(W, I, w): return {k: (v[I] * w).sum(1) for k, v in W.items()}


def pieces(B, film):
    L = parts.eyes(B, film) + parts.nose(B, film) + parts.teeth(B, film) + parts.tongue(B, film); T = B.coat.T; mats = dict(eye=dict(dict(cloth='eye', color='#111111', irisColor=T.get('iris', '#6b3c1c'), iris=B.H['eye']['iris'] * T.get('small', 1.), pupil=B.H['eye']['pupil'] * T.get('small', 1.), highlight='round', white='#efe6dc'), **T.get('eye', {})), fur=dict(cloth='fur'), gum=dict(cloth='gum'), nose=dict(cloth='muzzle', color=T.get('nose', '#2b1c1d')), teeth=dict(cloth='teeth'), tongue=dict(cloth='tongue', color=T.get('tongue', '#d8646a')))
    for g in B.gear: p, m = parts.WEAR[g['kind']](B, g, film); L += p; mats.update(m)
    return L, mats


def onto(T, P, O, Len, rows, skin):
    """the drawn skin has fewer triangles than the shape and swells here and there: every tuft lies on what is drawn, clear of it from its second row on"""
    tree = BVHTree.FromPolygons([tuple(p) for p in skin[0]], skin[1]); V = T['V'].reshape(len(P), rows, 2, 3); still = np.abs(P - O).max(1) < .05; low = 0
    for i in np.flatnonzero(still):
        for r in range(1, rows):
            m = V[i, r].mean(0); at, n, _, _ = tree.find_nearest(Vector(B3(m[None])[0])); n = CM(np.array([n]))[0]; n /= np.linalg.norm(n); h = float((m - CM(np.array([at]))[0]) @ n); want = .15 + .05 * Len[i] * r / (rows - 1)
            if h < want: V[i, r] += n * (want - h); low += 1
    T['V'] = V.reshape(-1, 3); return low / max(int(still.sum()) * (rows - 1), 1)


def rim(B, p): dark = coat.lin(B.coat.T.get('lids', '#2a1816')); C = B.coat.color(p.V); w = np.choose(p.ring, [1., 1., .75, .12, 0., 0.])[:, None]; return C * (1 - w) + dark * w


def build(name, out, quick=False, budget=BUDGET, suffix=''):
    R = json.loads((Path(__file__).parent / 'beasts' / f'{name}.json').read_text()); bpy.ops.wm.read_factory_settings(use_empty=True); rng = np.random.default_rng(R.get('seed', 5)); log = forge.log; os.makedirs(out, exist_ok=True)
    CMS[0] = 100. / body.take('frames', R['frame']).get('size', 1.); B = body.Beast(R); B.gear = body.take('gear', R['gear']) if R.get('gear') else []; B.coat = K = coat.Coat(B, R['coat'], R.get('state')); S = B.mesh(.30 if quick else .24); log('skin', len(S.V)); near = Near(S.open)
    paint = K.color(S.open); inside = coat.lin('#7d2f33'); lipline = coat.lin('#2a1716'); T = body.turned(S.open, B.hinge, B.H['mouth']['open']); deep = np.minimum(S.open[:, 2] - B.lip(S.open), 0); paint[S.mouth] = inside
    edge = Q.spread(S.E, len(S.V), S.mouth.astype(float), 3); paint = np.where(((edge > .18) & (edge < .75) & ~S.mouth)[:, None], lipline, paint); bare = (edge > .05)
    # ------------------------------------------------ the pieces, once coarse for the game and once fine for the picture
    game, film, info = [], {}, {}; made = {}
    for fine in (False, True):
        L, mats = pieces(B, fine)
        for p in L:
            if p.mat not in made: made[p.mat] = stuff.make(p.mat, mats)
            tint = rim(B, p) if hasattr(p, 'ring') else np.ones((len(p.V), 3)); o = put(('F_' if fine else 'G_') + p.name, p.V, p.F, [made[p.mat]], tint)
            if fine: film[p.name] = [o]
            else:
                if p.tris: ship.decimate(o, min(1., p.tris / forge.tri(o)))
                game.append(o); info[p.name] = p
    made.setdefault('gum', stuff.make('gum', mats)); fur = made['fur']; Fm = S.mouth[S.F].all(1).astype(int); FF = [tuple(f) for f in S.F]
    fskin = put('F_skin', S.open, FF, [fur, made['gum']], paint * .86, Fm); gskin = put('G_skin', S.open, FF, [fur, made['gum']], paint, Fm); keep = np.clip(sm((S.open[:, 1] - B.o[1] - 1) / 5) * (.35 + .65 * sm(edge * 4)) * (1 - .9 * sm((edge - .75) / .2)) + .45 * sm((5.5 - S.open[:, 2]) / 2) + .5 * sm(1.6 - np.linalg.norm(np.c_[np.abs(S.open[:, 0]), S.open[:, 1:]] - B.eye, axis=1) / B.er), 0, 1)
    fewer(gskin, budget['skin'], lambda X: keep[Near(S.open)(X, 1)[0][:, 0]]); game.append(gskin); log('game skin', forge.tri(gskin))
    # ------------------------------------------------ fur: fine blades for the picture, big tufts for the game
    gear = [o for o in game if info.get(o.name[2:]) and info[o.name[2:]].mat not in ('eye', 'fur', 'nose', 'teeth', 'tongue')]; worn = BVHTree.FromPolygons(*(lambda s: ([tuple(p) for p in s[0]], s[1]))(forge.soup(gear))) if gear else None
    VN = Q.grad(B.rest, S.open); _, len0 = K.lay(S.open, VN)
    def free(P): return np.where(np.abs(P[:, 2]) < .35, 0., 1.)
    n = 26000 if quick else 90000; f, P, w = coat.scatter(S.open, S.F, lambda c: free(c), rng); pick = rng.permutation(len(P))[:0]; k = n / max(len(P), 1); f, P, w = coat.scatter(S.open, S.F, lambda c: free(c), rng, k); ok = (bare[f].sum(1) == 0); f, P, w = f[ok], P[ok], w[ok]; N = unit(np.einsum('ij,ijk->ik', w, VN[f])); D, Len = K.lay(P, N); C = np.einsum('ij,ijk->ik', w, paint[f]); ok = Len > .12; P, N, D, Len, C = P[ok], N[ok], D[ok], Len[ok], C[ok]
    clump = coat.noise(P, .9, 11)[:, None]; C = C * (1 + .13 * clump + .10 * rng.normal(0, 1, (len(P), 1))); L_ = np.clip(Len * .62, .35, 1.7) * rng.uniform(.75, 1.2, len(P)); V, F, c = coat.blades(P, N, D, L_, .07 + .05 * np.sqrt(L_), .20 + .10 * clump[:, 0], .03 * L_, C, rng); fb = put('F_blades', V, F, [fur], np.clip(c, 0, 1.2)); film['skin'] = [fskin, fb]; log('blades', len(P))
    most = (budget['all'] - sum(forge.tri(o) for o in game)) // budget['tris']          # `cards` of a recipe: a short coat has no tufts below this length but on the face, it is painted; small cards on bare legs look like scales
    f, P, w = coat.scatter(S.V, S.F, lambda c: free(c), rng, most * 5 / 4500); ok = bare[f].sum(1) == 0; f, P, w = f[ok], P[ok], w[ok]; O = np.einsum('ij,ijk->ik', w, S.open[f]); N = unit(np.einsum('ij,ijk->ik', w, VN[f])); D, Len = K.lay(O, N); face = np.linalg.norm((O - B.o - [0, 4, 0]) / [14, 15, 15], axis=1) < 1; ok = Len > np.where(face, 1.25, R.get('cards', 1.25)); f, P, w, O, N, D, Len = (a[ok] for a in (f, P, w, O, N, D, Len))
    if worn:
        b, nb = B3(P), D3(N); hit = np.array([worn.ray_cast(Vector(p - q * .004), Vector(q), .045)[0] is not None for p, q in zip(b, nb)]); d = np.array([worn.find_nearest(Vector(p))[3] for p in b]) * CMS[0]; ahead = np.array([worn.ray_cast(Vector(p + q * .006), Vector(t), l)[3] or 9. for p, q, t, l in zip(b, nb, D3(D), Len / CMS[0])]) * CMS[0]
        Len = np.minimum(Len, np.maximum(ahead + .8, .7)); ok = ~hit & (d > .35) & (Len > .8); f, P, w, O, N, D, Len = (a[ok] for a in (f, P, w, O, N, D, Len))
    W_ = (.55 + .34 * Len) * R.get('tuft', 1.); lo, hi = .1, 1.5
    for _ in range(9):
        mid = (lo + hi) / 2; I = coat.thin(P, mid * np.sqrt(W_ * Len), rng); lo, hi = (mid, hi) if len(I) > most else (lo, mid)
    I = coat.thin(P, hi * np.sqrt(W_ * Len), rng); f, P, w, O, N, D, Len, W_ = (a[I] for a in (f, P, w, O, N, D, Len, W_)); C = K.color(O) * (1 + .10 * rng.normal(0, 1, (len(I), 1))); T = coat.cards(P, N, D, Len * rng.uniform(.85, 1.2, len(I)), W_ * rng.uniform(.85, 1.2, len(I)), rng.uniform(.16, .34, len(I)) * np.clip(2.4 / Len, .6, 1.2), .035 * Len, C, rng, budget['tris']); T['V'] = coat.follow(B, T['V'].reshape(len(I), -1, 2, 3), Len).reshape(-1, 3); log('tufts', len(I), 'apart by', round(hi, 2))
    log('share of the tufts lifted clear of the skin', round(onto(T, P, O, Len, budget['tris'] // 2 + 1, forge.soup([o for o in game if o.name == 'G_skin'])), 2))
    SHEET = .56; tuft = base.make_object('tufts', B3(T['V']), [tuple(q) for q in T['F']], T['uv'][T['F'].ravel()]); tuft.data.materials.append(forge.strand_materials()['hair_rim']); c = tuft.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.c_[np.clip(T['C'] / SHEET, 0, 1), np.ones(len(T['C']))].astype(np.float32).ravel()); tuft.data.normals_split_custom_set_from_vertices([tuple(q) for q in D3(T['N'])])
    forge.put(tuft, '_TINT', T['C'] / SHEET); forge.put(tuft, '_FLOW', GL(T['flow'])); forge.put(tuft, '_SWAY', np.c_[T['t'] * np.clip(Len[T['root']] / 4, 0, 1.2), (T['root'] * .618) % 1., np.full(len(T['t']), -1.)])
    # ------------------------------------------------ the picture
    dens = dict(skin=1.15, lidL=1.6, lidR=1.6, nose=1.5, eyeL=.3, eyeR=.3, teethU=.6, teethD=.6, girth=.5, pad=.5, tongue=.8); size = 1024 if quick else budget['map']; forge.atlas(game, lambda n: dens.get(n[2:], .85), size); maps = forge.bake(game, film, [], size, quick, .55); lights = {} if quick else {k: light(B, k, v, game, info, made, T, dict(P=P, N=N, O=O, D=D, Len=Len, W=W_), maps, rng) for k, v in LIGHT.items()}
    # ------------------------------------------------ skeleton, who moves what
    arm = skeleton(B); W0 = dict(S.W); arrays = {'tufts': (T, P, O)}
    def carry(o, n, faces=None):
        X = ship.points(o); a = arrays.get(n)
        if a: t, roots, open_ = a; I, k = near(open_); Vv = {j: v[t['root']] for j, v in mixed(W0, I, k).items()}
        elif n == 'skin': P0 = CM(X); I, k = near(P0); Vv = mixed(W0, I, k); shut = body.turned(P0, B.hinge, B.H['mouth']['open']); o.data.vertices.foreach_set('co', B3(P0 + (shut - P0) * Vv['jaw'][:, None]).astype(np.float32).ravel()); o.data.update()
        elif isinstance(info[n].on, dict): Vv = info[n].on if len(X) == len(info[n].V) else {j: v[Near(B3(info[n].V))(X, 1)[0][:, 0]] for j, v in info[n].on.items()}
        elif info[n].on == 'near': I, k = near(CM(X), 8); Vv = mixed(W0, I, k)
        else: Vv = {info[n].on: np.ones(len(X))}
        rig.assign(o, Vv); on_face(B, o, n, info.get(n), Vv, a and a[0], a and a[1], faces)
    for o in [*game, tuft]: carry(o, o.name[2:] if o.name.startswith('G_') else o.name)
    kinds = {}; [forge.classed(m, maps, kinds) for o in sorted(game, key=lambda o: -forge.tri(o)) for m in o.data.materials if m and m['stitch']]
    for o in game:
        for i, m in enumerate(o.data.materials): o.data.materials[i] = forge.classed(m, maps, kinds)
        [o.data.color_attributes.remove(c) for c in list(o.data.color_attributes)]
        if o.name == 'G_skin': flow_of(B, o, near, S, VN)
    for level, L in lights.items():
        for o, n in L:
            if n == 'tufts': arrays[n] = LIGHTS[level]
            carry(o, n, ('blinkL', 'blinkR') if level == 'lod1' else ())
            if n in ('skin', 'lidL', 'lidR'): flow_of(B, o, near, S, VN)
    for L in film.values(): [bpy.data.objects.remove(o) for o in L]
    for m in bpy.data.materials:
        if m.name.startswith('hair'): m['silk'] = R.get('silk', .38); m['rough'] = 1.3
    groups = dict(skin=['skin', 'lidL', 'lidR'], eyes=['eyeL', 'eyeR'], mouth=['teethU', 'teethD', 'tongue'], gear=[o.name[2:] for o in gear] + ['nose']); by = {o.name[2:]: o for o in game}; whole = [tuft]
    for g, L in groups.items(): L = [by[n] for n in L if n in by]; o = forge.K.join(L, g) if len(L) > 1 else L[0]; o.name = g; whole.append(o)
    for o in whole: o.parent = arm; o.modifiers.new('rig', 'ARMATURE').object = arm; [o.data.attributes.remove(o.data.attributes[a]) for a in ('dirt',) if a in o.data.attributes]
    path = f'{out}/{name}{suffix}.glb'; forge.glb(path, arm); J = {k: [round(float(q), 4) for q in GL(v[None])[0] / CMS[0]] for k, v in B.J.items()}; tidy(path, R, J); log('done', os.path.getsize(path) // 1024, 'KB')
    for level, L in lights.items():
        if not L: continue
        for o in whole: o.parent = None
        for m in list(bpy.data.materials):
            if m.name == 'figure': m.name = 'figure_before'
        L[0][0].data.materials[0].name = 'figure'; o = forge.K.join([o for o, _ in L], level); o.parent = arm; o.modifiers.new('rig', 'ARMATURE').object = arm; whole = [o]; path = f'{out}/{name}.{level}.glb'; forge.glb(path, arm); tidy(path, R, J, False); log(level, os.path.getsize(path) // 1024, 'KB')


def on_face(B, o, n, p, W, T, roots, only=None):
    """moods as shape keys: skin and tufts by the same rule, the lids by their own"""
    P = CM(ship.points(o)); own = getattr(p, 'moves', None)
    if own is None and n not in ('skin', 'tufts', 'nose'): return
    if own is not None: S = own if len(P) == len(p.V) else (lambda i: {k: d[i] for k, d in own.items()})(Near(p.V)(P, 1)[0][:, 0])
    elif n == 'tufts': S = {k: d[T['root']] for k, d in B.moves(roots, W['jaw'][np.unique(T['root'], return_index=True)[1]]).items()}
    else: S = B.moves(P, W.get('jaw'))
    if only is not None and not set(S) & set(only): return
    o.shape_key_add(name='Basis', from_mix=False); X = ship.points(o)
    for k, d in S.items():
        if np.abs(d).max() < .02 or only is not None and k not in only: continue
        s = o.shape_key_add(name=k, from_mix=False); s.value = 0; s.data.foreach_set('co', (X + D3(d) / CMS[0]).astype(np.float32).ravel())


def mark(o, cls, tint, flow=None):
    n = len(o.data.vertices); forge.put(o, '_SURFACE', np.tile([[surface.CLASSES.index(cls), 0., 0.]], (n, 1))); forge.put(o, '_TINT', np.ones((n, 3)) * tint); forge.put(o, '_FLOW', np.tile([[0., 0., 1.]], (n, 1)) if flow is None else flow)


def light(B, level, G, game, info, made, T, U, maps, rng):
    """the pieces of a light version, out of the finished near ones and their pictures: [(object, piece name)]. One material; the class of a place stands at the corner, as in the light people"""
    out = []; k_ = f'.{level}'; img = {q: maps[q].copy() for q in ('color', 'orm')}; W = [q / maps['color'].size[0] for q in (2.5, 2.5)]
    for q, c in (('color', (1, 1, 1)), ('orm', (1, .5, 0))):                       # a clean corner in the pictures for what is coloured at its corners
        i = img[q]; n = i.size[0]; a = np.empty(n * n * 4, np.float32); i.pixels.foreach_get(a); a = a.reshape(n, n, 4); a[:6, :6, :3] = c; i.pixels.foreach_set(a.ravel()); i.update(); i.name = f'light_{q}{k_}'
        if n > G['map']: i.scale(G['map'], G['map'])
    m = bpy.data.materials.new('figure' + k_); m.use_nodes = True; nt = m.node_tree; L = nt.links; p = nt.nodes['Principled BSDF']; t = {q: nt.nodes.new('ShaderNodeTexImage') for q in img}; [setattr(t[q], 'image', img[q]) for q in img]; s = nt.nodes.new('ShaderNodeSeparateColor'); L.new(t['color'].outputs[0], p.inputs['Base Color']); L.new(t['orm'].outputs[0], s.inputs[0]); L.new(s.outputs[1], p.inputs['Roughness']); L.new(s.outputs[2], p.inputs['Metallic'])
    for o in game:
        n = o.name[2:]
        if n.startswith(('teeth', 'eye')): continue
        c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c); c.name = n + k_; [c.data.color_attributes.remove(q) for q in list(c.data.color_attributes)]
        if n == 'skin': fewer(c, G['skin'], lambda x: np.clip(.4 * sm((x[:, 1] - B.o[1] - 1) / 5) + .3 * sm((5 - x[:, 2]) / 2) + .4 * sm(1.7 - np.linalg.norm(np.c_[np.abs(x[:, 0]), x[:, 1:]] - B.eye, axis=1) / B.er), 0, 1))
        else: ship.decimate(c, dict(lidL=2.2, lidR=2.2, nose=1.6, tongue=1.8).get(n, 1.) * G['gear'])
        cls = made[info[n].mat]['class'] if n in info else 'hair'; mark(c, 'rubber' if cls == 'metal' else cls, 1.); out.append((c, n))
    # eyes: white, iris, pupil and light as caps one over the other, painted at their corners
    for S, s in ((1, 'L'), (-1, 'R')):
        at = B.eye * [S, 1, 1]; z = np.array([S * np.sin(np.radians(B.H['eye'].get('splay', 6))), 1., .05]); z /= np.linalg.norm(z); x = unit(np.cross(z, [0, 0, 1])[None])[0]; y = np.cross(x, z) * -1; V = []; F = []; C = []; n = 14 if level == 'lod1' else 8; E = B.H['eye']; iris = coat.lin(B.coat.T.get('iris', '#6b3c1c'))
        burn = bool(B.coat.T.get('eye', {}).get('glow')); W_ = [q * ([.55, .38, .3] if burn else 1.) for q in (coat.lin('#efe6dc'), coat.lin('#cfc2b8'))]          # eyes that burn, as the light people have them: dim white, no glint
        for a0, a1, r, c0, c1, off in ((0, 80, 1., *W_, (0, 0)), (0, 46 * E['iris'] / .74 * B.coat.T.get('small', 1.), 1.012, iris * (2.6 if burn else 1.25), iris * (1.6 if burn else .4), (0, 0)), (0, 28 * E['pupil'] / .52 * B.coat.T.get('small', 1.), 1.022, 0 * iris + .006, 0 * iris + .006, (0, 0)), (0, 8, 1.034, np.ones(3), np.ones(3), (.30, -.34)))[:3 if burn else 4]:
            b = len(V); d = unit((z + x * off[0] + y * off[1])[None])[0]; u = unit((x - d * (x @ d))[None])[0]; v = np.cross(d, u); rings = [0, a1] if a1 < 60 else [0, a1 * .6, a1]
            V.append(at + d * B.er * r); C.append(c0)
            for g in rings[1:]:
                q = np.radians(g); V += [at + B.er * r * (d * np.cos(q) + (u * np.cos(h) + v * np.sin(h)) * np.sin(q)) for h in np.linspace(0, 2 * np.pi, n, endpoint=False)]; C += [c1 if g == rings[-1] else c0] * n
            F += [(b, b + 1 + i, b + 1 + (i + 1) % n) for i in range(n)] + [(b + 1 + n * j + i, b + 1 + n * (j + 1) + i, b + 1 + n * (j + 1) + (i + 1) % n, b + 1 + n * j + (i + 1) % n) for j in range(len(rings) - 2) for i in range(n)]
        V = np.array(V); f = F[0]; back = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]]) @ z < 0; F = [q[::-1] if back else q for q in F]; o = base.make_object('eye' + s + k_, B3(V), [tuple(q)[::-1] for q in F]); uv = o.data.uv_layers.new(name='UVMap') if not o.data.uv_layers else o.data.uv_layers[0]; uv.data.foreach_set('uv', np.tile(W, len(o.data.loops))); mark(o, 'emissive' if burn else 'leather', np.array(C)); out.append((o, 'eye' + s))
    # spikes of fur: the longest tufts, wider, so that the outline stays shaggy. Not of the class hair: its shine on so smooth a surface lights them up as one pale sheet
    P, N, D, Len, wide = U['P'], U['N'], U['D'], U['Len'], U['W']; n = min(G['tufts'], len(P)); g = np.argsort(-Len * rng.uniform(.6, 1.4, len(P)))[:n]; k = np.sqrt(len(P) / n) ** .8; P, N, D, Len, wide = P[g], N[g], D[g], Len[g] * (1 + .12 * k), wide[g] * k; X, side = unit(D + N * (.17 if level == 'lod1' else .1)), unit(np.cross(N, D)); C = B.coat.color(U['O'][g])
    V = np.stack([P - N * .15 - side * wide[:, None] * .45, P - N * .15 + side * wide[:, None] * .45, P + X * Len[:, None] * .5 + side * wide[:, None] * .38 + N * .05, P + X * Len[:, None] * 1.05], 1); V[:, 2:] = coat.follow(B, np.stack([V[:, :2], V[:, 2:3].repeat(2, 1), V[:, 3:].repeat(2, 1)], 1), Len)[:, 1:, 0]; V = V.reshape(-1, 3); i = np.arange(n)[:, None] * 4; F = np.concatenate([i + [0, 1, 2], i + [0, 2, 3]]); o = base.make_object('tufts' + k_, B3(V), [tuple(q) for q in F]); uv = o.data.uv_layers.new(name='UVMap') if not o.data.uv_layers else o.data.uv_layers[0]; uv.data.foreach_set('uv', np.tile(W, len(o.data.loops))); o.data.normals_split_custom_set_from_vertices([tuple(q) for q in D3(np.repeat(N, 4, 0))]); mark(o, 'skin', np.repeat(C, 4, 0) * np.tile([[.78], [.78], [.95], [1.04]], (n, 1)), GL(np.repeat(D, 4, 0)))
    out.append((o, 'tufts')); o['roots'] = 1; LIGHTS[level] = (dict(root=np.repeat(np.arange(n), 4)), P, U['O'][g])
    for c, _ in out: c.data.materials.clear(); c.data.materials.append(m); c.data.polygons.foreach_set('material_index', np.zeros(len(c.data.polygons), np.int32))
    return out


LIGHTS = {}


def flow_of(B, o, near, S, VN):
    I, k = near(CM(ship.points(o))); N = unit((VN[I] * k[..., None]).sum(1)); D, _ = B.coat.lay((S.open[I] * k[..., None]).sum(1), N); forge.put(o, '_FLOW', GL(D))


def skeleton(B):
    a = bpy.data.armatures.new('rig'); o = bpy.data.objects.new('rig', a); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT')
    for k in ['root', *[k for k in body.PARENT if k in B.J]]: e = a.edit_bones.new(k); h = Vector(B3(np.array([B.J.get(k, [0, 0, 0])], float))[0]); e.head = h; e.tail = h + Vector((0, 0, .04)); e.roll = 0
    for k in B.J:
        if k in body.PARENT: a.edit_bones[k].parent = a.edit_bones[body.PARENT[k]]
    bpy.ops.object.mode_set(mode='OBJECT'); return o


def tidy(path, R, J, near=True):
    """strands from the shared sheet, tufts brighter than 1 (the sheet darkens them), hard stuffs in one draw"""
    g = Glb(path)
    for m in g.j['materials']:
        if m['name'] == 'hair_rim': m.update(doubleSided=True, pbrMetallicRoughness={}, alphaMode='MASK')
        elif m['name'].startswith('hair'): m['extras'].pop('sheet', None)          # the fur on the skin has its own picture
    for _, p, n in g.prims():
        a = p['attributes']
        if not near: a['_SURFACE'] = g.add(g.raw(a['_SURFACE'])[:, :2].astype(np.float32), 'VEC2', 34962)
        if not near: a.pop('COLOR_0', None); a.pop('COLOR_1', None)
        if '_TINT' in a: a['COLOR_0'] = a.pop('_TINT'); g.j['accessors'][a['COLOR_0']].pop('normalized', None)
    [m.setdefault('extras', {}).update(highlight='round') for m in g.j['materials'] if m['name'].startswith('eye')]; s = g.j['scenes'][0]; s['extras'] = {**s.get('extras', {}), 'figure': dict(name=R['name'], version=1, beast=R, joints=J, parents={k: v for k, v in body.PARENT.items() if k in J})}
    if near: surface.merge(g)
    g.save(path)
    print('BEAST', path, sum(g.j['accessors'][p['indices']]['count'] // 3 for _, p, _ in g.prims()), 'triangles', sum(1 for _ in g.prims()), 'draws:', ', '.join(f"{n} {g.j['accessors'][p['indices']]['count'] // 3}" for _, p, n in g.prims()))


if __name__ == '__main__': a = sys.argv[sys.argv.index('--') + 1:]; build(a[0], a[1], 'quick' in a)
