"""From parts to a finished figure: one build, one bake, one export, one set of distance models. Knows no figure by name.
`parts` offers the calls of figures/SCHEMA.md, section 3; every part hands over kit.part.Result."""
import json, os, time
import bpy, bmesh, numpy as np
from types import SimpleNamespace as NS
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from . import bake as K, base, hands, mat as M, rig, ship, stuff, wear
from .part import check

T0 = time.time(); log = lambda *k: print(f'T {time.time() - T0:.0f}', *k, flush=True)
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
link = lambda o: bpy.context.scene.collection.objects.link(o)
HEAD = {6, 27, 28, 29, 37, 44, 45, 46, 47, 48, 49}                                 # face sets of head and neck
CHIN = 1.467                                                                       # height on the base man where the head mesh ends


def get(o, name, n=1):
    a = np.zeros(len(o.data.vertices) * n); o.data.attributes[name].data.foreach_get('vector' if n == 3 else 'value', a); return a.reshape(-1, n) if n > 1 else a


def put(o, name, x):
    x = np.asarray(x); k = 'FLOAT_VECTOR' if x.ndim == 2 else 'INT' if x.dtype.kind == 'i' else 'FLOAT'; (o.data.attributes.get(name) or o.data.attributes.new(name, k, 'POINT')).data.foreach_set('vector' if x.ndim == 2 else 'value', x.ravel())


def drop(o, dead):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if dead(f)], context='FACES'); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.to_mesh(o.data); bm.free()


def outward(o):
    """closed pieces: outside is outside. An open piece (a patch pocket) has none that could be computed: there the side counts that its maker gave to most of its area"""
    bm = bmesh.new(); bm.from_mesh(o.data); was = [f.normal.copy() for f in bm.faces]; bm.faces.index_update(); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update(); seen = set()
    for f in bm.faces:
        if f in seen: continue
        L, todo = [], [f]; seen.add(f)
        while todo: q = todo.pop(); L.append(q); new = [g for e in q.edges for g in e.link_faces if g not in seen]; seen.update(new); todo += dict.fromkeys(new)
        one_way = sum((q.normal * q.calc_area() for q in L), Vector()).length > .5 * sum(q.calc_area() for q in L)          # a brim or a lining faces all ways, there the computed side is right
        if one_way and sum(q.normal.dot(was[q.index]) * q.calc_area() for q in L) < 0: bmesh.ops.reverse_faces(bm, faces=L); print('kept its side:', o.name, len(L), 'faces')
    bm.to_mesh(o.data); bm.free()


def finer(o, lv): m = o.modifiers.new('sub', 'SUBSURF'); m.render_levels = m.levels = lv; me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me


def soup(L):
    V, F, n = [], [], 0
    for o in L: V.append(ship.points(o)); F += [tuple(i + n for i in p.vertices) for p in o.data.polygons]; n += len(o.data.vertices)
    return np.concatenate(V), F


# ---------------------------------------------------------------- 1 parts -> objects
def mesh(p, material, film):
    V = np.asarray(p.V, float); own = getattr(p.F, 'uv', None); o = base.make_object(p.name, V, p.F, own); o['strip'] = int(own is not None); o.data.materials.append(material)
    if p.tint is not None: M.tint(o, np.ones((len(V), 3)) * M.srgb(p.tint) if isinstance(p.tint, str) else p.tint(V) if callable(p.tint) else p.tint)
    for k, x in p.attrs.items(): put(o, k, x)
    if film and stuff.WEAR.get('grime') and not material.get('used') and ('dirt' not in p.attrs or p.name.startswith('shoe')) and material['class'] in ('cloth', 'denim', 'leather', 'rubber'): from . import infect; put(o, 'dirt', np.maximum(infect.grime(V, stuff.WEAR['seed']), p.attrs.get('dirt', 0.))); put(o, 'fade', (0. if p.mat.startswith('thread') else .28) * infect.cloud(V, .11, stuff.WEAR['seed'] + 9))          # a pale thread would shine out of the dirt
    if film and stuff.WEAR.get('drained') and material.get('muddy'): from . import infect; put(o, 'mud', 0. * V[:, 0] if p.name.startswith(('hat', 'hood', 'bag_panel', 'bag_patch')) else stuff.WEAR['drained'] * infect.mud(V, stuff.WEAR['seed'], stuff.WEAR['tall']))
    if not (p.strip or getattr(p.F, 'keep', False)): outward(o)
    if film and p.sub: finer(o, p.sub)
    if film and p.press is not None: N = np.zeros(len(o.data.vertices) * 3); o.data.vertices.foreach_get('normal', N); o.data.vertices.foreach_set('co', np.asarray(p.press(ship.points(o), N.reshape(-1, 3))).ravel()); o.data.update()
    return o


def one_pass(parts, film, stains=()):
    """body, face and outfit once -> objects by game name. film: details lie under the name of their host"""
    wear.LOW = not film; b = parts.body(film); R = [('face', parts.face(b, film)), ('hands', parts.nails(b, film)), *parts.outfit(b, film)]; n = len(b.co); owner = {}
    for what, r in R:
        check(r, n, film, what)
        for p in r.pieces:
            if owner.setdefault(p.name, what) != what and not p.host: raise ValueError(f'{what} and {owner[p.name]} both have a piece {p.name}')
    skin = parts.skin(b); tint = np.asarray(skin['tint'], float); hide = np.zeros(n, bool); under = np.zeros(n)
    for w, c in [*[r.stain for _, r in R if r.stain is not None], *stains]: tint = M.mix(tint, c, np.clip(w, 0, 1))          # before the skin is refined: later nobody knows which point was which
    for _, r in R:
        if r.hides is not None: hide |= r.hides
        if r.under is not None: under = np.maximum(under, r.under)
    b.co = b.co - b.normals() * (under * (1 - getattr(b, 'unshod', 0)))[:, None]; o = base.make_object('body', b.co, b.faces, b.uv); o.data.materials.append(stuff.make('skin', {'skin': {'cloth': 'skin', **skin.get('mat', {})}})); M.tint(o, tint); put(o, 'bid', np.arange(n)); [put(o, k, skin[k]) for k in ('dirt', 'stubble', 'streak') if k in skin]; hide[b.verts('eyebag', only=True)] = True
    drop(o, lambda f: all(hide[v.index] for v in f.verts)); parts.dress(o, b, film); G = {'body': [o]}; by = {}; made = {}
    for what, r in R:
        for p in r.pieces:
            if (what, p.mat) not in made: made[what, p.mat] = stuff.make(p.mat, r.mats, what)
            G.setdefault(p.host or p.name, []).append(mesh(p, made[what, p.mat], film)); by.setdefault(p.name, p)
    for o in [o for L in G.values() for o in L if o.data.color_attributes.get('tint') is None]: M.tint(o, np.ones((len(o.data.vertices), 3)))
    return NS(b=b, results=R, objects=G, piece=by)


def hair_mesh(p, mats):
    """hair comes complete: own normals, colours in the vertices, places on the strand sheet"""
    o = base.make_object(p.name, p.V, p.F, p.F.uv); me = o.data; o.data.materials.append(mats[p.role]); c = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', np.c_[np.clip(p.tint, 0, 1), np.ones(len(p.V))].astype(np.float32).ravel()); me.color_attributes.active_color = c
    [put(o, k, p.attrs[k]) for k in ('_FLOW', '_SWAY')]; me.normals_split_custom_set_from_vertices([tuple(q) for q in p.attrs['normal']]); return o


def split_hair(H):
    """strands lie on the shared sheet; a hair tie is cloth like any other and goes through the atlas"""
    H.far = H.far or {}
    for p in [*H.pieces, *[q for L in H.far.values() for q in L]]: p.role = H.mats[p.mat].get('cloth', p.mat) if p.mat in H.mats else p.mat
    return [p for p in H.pieces if p.role.startswith('hair_')], [p for p in H.pieces if not p.role.startswith('hair_')]


def strand_materials():
    out = {}
    for n in ('hair_solid', 'hair_rim'):                 # the pictures are put into the finished file by finish.py
        m = bpy.data.materials.new(n); m.use_nodes = True; nt = m.node_tree; a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; nt.links.new(a.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color']); m.use_backface_culling = False; m['silk'] = 1.3; m['rough'] = 1.35; m['sheet'] = 'strands'; out[n] = m
    return out


# ---------------------------------------------------------------- 2 atlas and bake
def atlas(L, density, size):
    for o in L:
        if o.name[2:] not in ('body', 'face') and not o.get('strip'): K.unwrap(o)
        if o.name[2:] != 'face': ship.heal(o); ship.fold(o, .42) if o.get('strip') else ship.halve(o)
    K.pack(L, density, size, 3 if size > 1024 else 2)


def loops_uv(o): a = np.zeros(len(o.data.loops) * 2); o.data.uv_layers.active.data.foreach_get('uv', a); return a.reshape(-1, 2)


def bake(game, film, hair, size, quick, scale):
    """film pieces onto game pieces, each pair at a place of its own; then the occlusion of the assembled figure. Hair shades the skin it grows on and not the clothes: it swings, and what a
    ponytail left on a white shirt looked like dirt; its shadow falls there while it moves"""
    bk = bpy.data.materials.new('bake'); bk.use_nodes = True; dg = bpy.context.evaluated_depsgraph_get(); maps = {}; F = 4. * max(scale, 1); off = {o: ((i % 12) * F + 6, (i // 12) * F + 6, 0) for i, o in enumerate(game)}
    def joined(explode, L=game):
        C = []
        for o in L: q = o.copy(); q.data = o.data.copy(); link(q); q.data.materials.clear(); q.data.materials.append(bk); q.data.polygons.foreach_set('material_index', [0] * len(q.data.polygons)); q.location = off[o] if explode else (0, 0, 0); C.append(q)
        bpy.context.view_layer.update(); return K.join(C, 'BAKE')
    for o in bpy.data.objects: o.hide_render = True
    act = joined(True); src = []
    for o in game:
        for f in film[o.name[2:]]: q = bpy.data.objects.new('src', bpy.data.meshes.new_from_object(f.evaluated_get(dg))); link(q); q.location = off[o]; src.append(q)
    bpy.context.view_layer.update(); src = K.join(src, 'SRC'); log('game', tri(act), 'film', tri(src), 'triangles'); reach = .016 * scale
    for kind, colour, fill in (('color', True, (.5, .5, .5)), ('orm', False, (1, .7, 0)), ('normal', False, (.5, .5, 1))):
        im = K.image(f'all_{kind}', size, colour, fill); K.target([act], im, bk); back = K.emission_copies(kind) if kind != 'normal' else None
        K.bake('NORMAL' if kind == 'normal' else 'EMIT', act, [src], 1 if kind != 'normal' else (4 if quick else 16), reach, 8); back() if back else 0; maps[kind] = im; log('baked', kind)
    ok = K.pixels(maps['orm'])[..., 0] > .5
    for o in game:
        q = (loops_uv(o) * size).astype(int).clip(0, size - 1); m = np.array([q[list(p.loop_indices)].mean(0) for p in o.data.polygons]).astype(int); hit = ok[m[:, 1], m[:, 0]].mean(); print(f'    reached: {o.name[2:]} {hit:.2f}') if hit < .85 else 0
    def save(im, a): im.pixels.foreach_set(a.astype(np.float32).ravel()); im.update()
    P = {k: K.fill(K.pixels(im), ok) for k, im in maps.items()}; P['normal'][P['normal'][..., 2] < .68] = (.5, .5, 1, 1); bpy.data.objects.remove(act); bpy.data.objects.remove(src)
    w = bpy.context.scene.world or bpy.data.worlds.new('W'); bpy.context.scene.world = w; w.light_settings.distance = .20 * scale; ao = np.zeros((size, size, 4), np.float32); skin = [o for o in game if o.name[2:] in ('body', 'face')]
    parts = [(joined(False, L), L is skin) for L in (skin, [o for o in game if o not in skin]) if L]
    for whole, grown in parts:
        for h in hair: h.hide_render = not grown
        im = K.image('ao', size, False, (1, 1, 1)); K.target([whole], im, bk); K.bake('AO', whole, [], 12 if quick else 96, 0, 0); ao = np.maximum(ao, K.pixels(im)); bpy.data.images.remove(im)
    P['orm'][..., 0] = np.clip(K.fill(ao, ao[..., 0] > 0)[..., 0], .45, 1) ** .8; [bpy.data.objects.remove(o) for o, _ in parts]      # joints open up again when it moves: never black
    for k in P: P[k][..., 3] = 1; save(maps[k], P[k])
    maps['orm'].scale(size // 2, size // 2); [im.pack() for im in maps.values()]; log('occlusion'); return maps


def classed(old, maps, made, few=()):
    """one material per class and stitch width: fewer draws"""
    k = ('rubber' if old['class'] == 'metal' else old['class'], round(old['stitch'], 1), old['woven']); n = [q for q in made if q[0] == k[0]]          # metal is painted (blue of the orm map): the renderer needs no draw of its own for it
    if k in made: return made[k]
    if n and (not k[1] or k in few): return made[n[0]]                 # threads, linings, seams: no stitch of their own, they join the first cloth
    if not n and k[0] in bpy.data.materials: bpy.data.materials[k[0]].name = 'film_' + k[0]
    m = made[k] = bpy.data.materials.new(k[0] + (('_woven' if k[2] else f'_{int(k[1] * 10)}') if n else '')); m.use_nodes = True; nt = m.node_tree; L = nt.links; p = nt.nodes['Principled BSDF']; T = {}
    g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    if not len(g.interface.items_tree): g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    for q in maps: T[q] = nt.nodes.new('ShaderNodeTexImage'); T[q].image = maps[q]
    s = nt.nodes.new('ShaderNodeSeparateColor'); nm = nt.nodes.new('ShaderNodeNormalMap'); q = nt.nodes.new('ShaderNodeGroup'); q.node_tree = g
    L.new(T['color'].outputs[0], p.inputs['Base Color']); L.new(T['orm'].outputs[0], s.inputs[0]); L.new(s.outputs[1], p.inputs['Roughness']); L.new(s.outputs[2], p.inputs['Metallic']); L.new(s.outputs[0], q.inputs['Occlusion']); L.new(T['normal'].outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], p.inputs['Normal'])
    if k[1] and not k[2]: m['knit'] = k[1] / 1000
    for q, x in old['render'].to_dict().items(): m[q] = x
    return m


# ---------------------------------------------------------------- 3 weights, shapes, export
def add_shapes(o, names, move):
    P = ship.points(o); o.shape_key_add(name='Basis', from_mix=False)
    for n in names:
        k = o.shape_key_add(name=n, from_mix=False); k.value = 0
        if n in move: k.data.foreach_set('co', (P + move[n]).astype(np.float32).ravel())


def ride(P, b, S, near=6):
    """'skin': the face shapes of the nearest skin"""
    from mathutils.kdtree import KDTree
    on = np.flatnonzero([bool(s & HEAD) for s in b.vsets]); t = KDTree(len(on)); [t.insert(b.co[i], int(i)) for i in on]; t.balance(); h = [t.find_n(p, near) for p in P]; I = np.array([[q[1] for q in r] for r in h]); w = 1 / (np.array([[q[2] for q in r] for r in h]) + 1e-4) ** 2; w /= w.sum(1, keepdims=True); return {k: (d[I] * w[..., None]).sum(1) for k, d in S.items()}


def rounder(face, b, over):
    """a skull that neither hair nor hat covers is seen against the sky: two round subdivisions there, so its outline has no corners"""
    over = BVHTree.FromPolygons([tuple(p) for p in over[0]], over[1]); up = np.array([44 in s for s in b.vsets]); z = float(np.mean(b.co[b.verts('ear'), 2])); before = len(face.data.polygons)
    for _ in range(2):
        bm = bmesh.new(); bm.from_mesh(face.data); L = bm.verts.layers.float.get('bid') or bm.verts.layers.int.get('bid'); bm.verts.ensure_lookup_table()
        F = [f for f in bm.faces if f.calc_center_median().z > z and all(up[int(v[L])] for v in f.verts) and all(over.ray_cast(f.calc_center_median() + f.normal * .001, d, r)[0] is None for d, r in ((f.normal, .08), (Vector((0, 0, 1)), .3)))]
        if len(F) <= 12: bm.free(); break
        n = len(bm.verts); bmesh.ops.subdivide_edges(bm, edges=list({e for f in F for e in f.edges}), cuts=1, smooth=1., use_grid_fill=True); bm.verts.ensure_lookup_table()
        for v in bm.verts[n:]: v[L] = min((e.other_vert(v) for e in v.link_edges), key=lambda o: (o.index >= n, (o.co - v.co).length))[L]          # a new point has no number of its own on the body
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(face.data); bm.free(); print('bare skull:', len(F), 'faces made rounder, face', before, '->', len(face.data.polygons))


def glb(path, arm):
    bpy.ops.object.select_all(action='DESELECT'); L = [o for o in bpy.data.objects if o.parent == arm]
    for o in [arm, *L]: o.hide_set(False); o.hide_render = False; o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_skins=True, export_morph=True, export_morph_normal=True, export_animations=False, export_image_format='WEBP', export_image_quality=90, export_tangents=False, export_attributes=True, export_extras=True, export_influence_nb=4)


GAME = lambda p: [float(p[0]), float(p[2]), float(-p[1])]


def moving(R):
    out, seen = [], set()
    for what, r in R:
        for m in r.moving:
            if m.name in seen: raise ValueError(f'{what}: a second moving part named {m.name}')
            seen.add(m.name); e = dict(m.more); [e.__setitem__(k, GAME(e[k])) for k in ('at', 'root', 'tip', 'whorl') if k in e]
            if 'size' in e: e['size'] = [float(e['size'][0]), float(e['size'][2]), float(e['size'][1])]
            out.append(dict(kind=m.kind, look=m.look, name=m.name, parent=m.parent, on=[*m.on, *e.pop('also', [])], more=e))          # also: pieces of another garment that go along
    return out


def thin(skin, b, k, fingers=.45):
    """arms, hands, a bare foot (in a shoe it is long gone) and the neck (it lies close under collars) keep `fingers` of their triangles, everything else k. The open rim stays: it is sewn to the face, and a point missing there is a black slit in the neck"""
    w = hands.tips(b); w[b.verts('neck', 'forearm', 'upperarm', 'foot', *base.HAND)] = 1.; w = w[get(skin, 'bid').astype(int)]; n = tri(skin); h = sum(len(p.vertices) - 2 for p in skin.data.polygons if min(w[v] for v in p.vertices) > .5)
    c = {}; [c.__setitem__(e, c.get(e, 0) + 1) for p in skin.data.polygons for e in p.edge_keys]; w[sorted({v for e, q in c.items() if q == 1 for v in e})] = 1.; r = (k * (n - h) + max(k, fingers) * h) / n; full = skin.data.copy(); tall = np.ptp(b.co[:, 2])
    longest = lambda: max((skin.data.vertices[i].co - skin.data.vertices[j].co).length for i, j in skin.data.edge_keys)
    for _ in range(6):                                   # little free skin among much that has to stay (an infected leg in a torn trouser) shrinks to splinters from hip to ankle: then all of it gets more triangles
        ship.decimate(skin, r, w)
        if r >= 1 or longest() < .1 * tall: break
        print(f'    skin at {r:.2f}: an edge of {100 * longest():.0f} cm, once more with more triangles'); skin.data = full.copy(); r = min(r + .08, 1.)
    print(f'    skin {n}, of it arms, hands and neck {h} ->', tri(skin))


def seat_neckbands(game):
    """After reduction the underside of a ribbed band can stand clear of its own
    shirt. Bury only the inward-facing lip, before baking and assigning weights."""
    pieces = {o.name[2:]: o for o in game}
    for name, band in pieces.items():
        if name != 'neck' and not name.endswith('_neck'): continue
        shirt = pieces.get(name.removesuffix('neck') + 'trunk')
        if shirt is None: continue
        surface = BVHTree.FromPolygons(*soup([shirt]))
        # Scale the search and overlap with the width of the neck opening.
        points = ship.points(band); width = np.ptp(points[:, 0]); centre = Vector(points.mean(0))
        moves = []
        for v in band.data.vertices:
            p, n, _, _ = surface.find_nearest(v.co, .05 * width)
            if p is None or v.normal.dot(n) >= 0: continue
            # The turned-in edge faces the opening. Pulling across it folds the band back on itself.
            if n.xy.dot((p - centre).xy) < 0: continue
            gap = (v.co - p).dot(n)
            if gap > 0: moves.append((v, n * (gap + .012 * width)))
        for v, delta in moves: v.co -= delta
        if moves: band.data.update()


def stand(worn, J, side):
    """a foot that lost its shoe hangs in the air by the height of the sole: from the knee down everything on that leg, skin, sock and trousers alike, goes down until the foot stands"""
    of = lambda V, n, *bones: sum((np.asarray(V[k + side], float) for k in bones if k + side in V), np.zeros(n))
    low = min(float(P[on, 2].min()) for on, P in ((of(V, len(P), 'foot', 'toe') > .5, P) for _, P, V in worn) if on.any()); knee, ankle = J['shin' + side][2], J['foot' + side][2]
    for o, P, V in worn:
        t = np.clip((knee - P[:, 2]) / (knee - ankle), 0, 1); w = np.clip(of(V, len(P), 'leg', 'shin', 'foot', 'toe'), 0, 1) * t * t * (3 - 2 * t)
        if w.any(): P[:, 2] -= low * w; o.data.vertices.foreach_set('co', P.ravel()); o.data.update()          # in place: the other foot starts from here
    log(f'bare foot {side} let down by {low * 100:.1f} cm')


def build(parts, recipe, out, quick=False):
    name = recipe['name']; os.makedirs(out, exist_ok=True); size = 1024 if quick else 2048
    stuff.WEAR = recipe.get('wear') or {}
    # ------------------------------------------------ game pass, hair, film pass
    g = one_pass(parts, False); b = g.b; game = []
    for n, L in g.objects.items(): o = K.join(L, 'G_' + n) if len(L) > 1 else L[0]; o.name = 'G_' + n; game.append(o)
    hgt = float(b.co[:, 2].max()); scale = hgt / 1.55; stuff.WEAR.update({'tall': hgt} if stuff.WEAR else {}); shapes = parts.shapes(b); skin = bpy.data.objects['G_body']; log('game pass', sum(map(tri, game)), 'triangles')
    head = NS(b=b, shapes=shapes, around=soup([o for o in game if o is not skin and o.name[2:] not in {p.name for w, r in g.results if w == 'face' for p in r.pieces}]), skin=soup([skin])); [setattr(head, k, v) for k, v in parts.head(b, g).items()]; H = parts.hair(head); check(H, len(b.co), False, 'hair'); hm = strand_materials()
    strands, ties = split_hair(H); hair = [(p, hair_mesh(p, hm)) for p in strands]
    for p in ties: o = mesh(p, stuff.make(p.mat, H.mats, 'hair'), False); M.tint(o, np.ones((len(o.data.vertices), 3))) if o.data.color_attributes.get('tint') is None else 0; o.name = 'G_' + p.name; game.append(o); g.piece[p.name] = p
    log('hair', {p.name: tri(o) for p, o in hair})
    if H.hides is not None: bid = get(skin, 'bid').astype(int); drop(skin, lambda f: all(H.hides[bid[v.index]] for v in f.verts))
    man = getattr(b, 'man', b.src); up = np.array([bool(s & HEAD) for s in b.vsets]) & (man[:, 2] > CHIN); bid = get(skin, 'bid').astype(int); face = skin.copy(); face.data = skin.data.copy(); face.name = 'G_face'; link(face); fb = get(face, 'bid').astype(int); drop(face, lambda f: not all(up[fb[v.index]] for v in f.verts)); drop(skin, lambda f: all(up[bid[v.index]] for v in f.verts)); game.insert(0, face); rounder(face, b, soup([*[o for _, o in hair], *[o for o in game if o is not face and g.piece.get(o.name[2:]) is not None]]))
    for o in game:
        p = g.piece.get(o.name[2:])
        if p and p.reduce < 1: ship.decimate(o, p.reduce)
    seat_neckbands(game)
    rest = sum(tri(o) for o in game if o is not skin) + sum(tri(o) for _, o in hair); k = float(np.clip((recipe['tris'][0] - rest) / tri(skin), .30, parts.skin_share)); thin(skin, b, k) if k < 1 else 0; log('body skin reduced to', round(k, 2)); print('   ', ', '.join(f'{o.name[2:]} {tri(o)}' for o in sorted(game, key=lambda o: -tri(o))))
    f = one_pass(parts, True, [H.stain] if H.stain is not None else []); F = f.objects
    for p in ties: o = mesh(p, stuff.make(p.mat, H.mats, 'hair'), True); M.tint(o, np.ones((len(o.data.vertices), 3))) if o.data.color_attributes.get('tint') is None else 0; F[p.name] = [o]
    F['face'] = F['body']; lack = [o.name[2:] for o in game if o.name[2:] not in F]; extra = [n for n in F if 'G_' + n not in bpy.data.objects]
    if lack or extra: raise ValueError(f'the two passes differ: only in the game {lack}, only in the film {extra}')
    dens = {n: p.density for n, p in g.piece.items()}; atlas(game, lambda n: dens.get(n[2:], parts.density.get(n[2:], 1.)), size); log('film pass and atlas')
    film = sorted({o for L in F.values() for o in L}, key=lambda o: o.name); maps = bake(game, F, [o for _, o in hair], size, quick, scale)
    # ------------------------------------------------ skeleton and weights
    J = parts.joints(b); W = rig.heat_weights(b, J, (0, float(b.co[b.verts('skull'), 1].mean()), hgt)); W = parts.weights(b, W)
    for _, r in g.results: W = r.skin(W) or W if r.skin else W
    near = rig.Weights(b, W); parts.near(near); arm = rig.armature({k: v for k, v in J.items() if not k.startswith('ring')}); made = {}; names = []; worn = []; bones(arm, [q for _, r in g.results for q in r.bones] + list(H.bones))
    for o in game + [o for _, o in hair]:
        n = o.name[2:] if o.name.startswith('G_') else o.name; p = g.piece.get(n) or next((q for q, x in hair if x is o), None); P = ship.points(o)
        if p is None: V = {k: v[get(o, 'bid').astype(int)] for k, v in W.items()} if n == 'face' else near.near(P, 3)
        elif isinstance(p.weigh, str): V = near.near(P) if p.weigh == 'near' else {p.weigh: np.ones(len(P))}
        else: V = p.weigh if isinstance(p.weigh, dict) else p.weigh(P, near)
        rig.assign(o, V); worn.append((o, P, V)); n = 'skin' if p is None else p.name; names += [n] if n not in names else []; put(o, '_PIECE', np.full(len(P), float(names.index(n))))
    from .wardrobe.shoes import unshod
    for side in sorted({k for p, D in recipe['outfit'] if p == 'shoes' for k in unshod(D)}): stand(worn, J, 'R L'[1 + side])
    share = {}; [share.__setitem__(k, share.get(k, 0) + tri(o)) for o in game for m in o.data.materials[:1] for k in [(m['class'], round(m['stitch'], 1), m['woven'])]]; few = {k for k, v in share.items() if v < .12 * sum(x for q, x in share.items() if q[0] == k[0])}          # a collar of 300 triangles is no reason for a draw
    [classed(m, maps, made, few) for o in sorted(game, key=lambda o: -tri(o)) for m in o.data.materials if m['stitch']]
    for o in game:
        for i, m in enumerate(o.data.materials): o.data.materials[i] = classed(m, maps, made, few)
        [o.data.color_attributes.remove(x) for x in list(o.data.color_attributes)]
        for k in ('strip',):
            if k in o: del o[k]
    for o in film: bpy.data.objects.remove(o)
    # ------------------------------------------------ shapes, joining, export
    S = {k: v for k, v in shapes.items()}; order = list(S); group = dict(face=[face], eyes=[], body=[]); apart = {p.name: r.notes['loose'] for _, r in g.results if r.notes.get('loose') for p in r.pieces}; fcarry = parts.carry(b, face); add_shapes(face, order, {k: fcarry(d) for k, d in S.items()})
    def moves(p, o): m = p.moves; P = ship.points(o); return ride(P, b, S) if m == 'skin' else m(P) if callable(m) else m
    for o in game:
        if o is face: continue
        p = g.piece.get(o.name[2:])
        if p is not None and p.moves is not None: add_shapes(o, order, moves(p, o)); group['face'].append(o)
        else: group.setdefault(apart.get(o.name[2:], 'eyes' if o.name[2:].startswith('eye') else 'body'), []).append(o)          # what can be lost is a node of its own
    for p, o in hair:
        if p.moves is not None: mv = {k: d for k, d in moves(p, o).items() if np.linalg.norm(d, axis=1).max() > .001}; add_shapes(o, [k for k in order if k in mv], mv)
        group.setdefault(p.name if p.moves is None else 'whiskers' + '_rim' * p.name.endswith('_rim'), []).append(o)
    objs = {}
    for n, L in group.items():
        if not L: continue
        o = K.join(L, n) if len(L) > 1 else L[0]; o.name = n; o.parent = arm; o.modifiers.new('rig', 'ARMATURE').object = arm; objs[n] = o; [o.data.attributes.remove(o.data.attributes[a]) for a in ('bid', 'pw', 'dirt', 'stubble', 'streak') if a in o.data.attributes]
    print('TRIANGLES', {n: tri(o) for n, o in objs.items()}, sum(map(tri, objs.values()))); path = f'{out}{name}'; glb(path + '.glb', arm)
    R = [*g.results, ('hair', H)]; first = lambda L: next((r.outline for w, r in L if r.outline), ''); info = dict(name=name, version=1, body=recipe['body']['base'], height=round(max(float(ship.points(o)[:, 2].max()) for o in objs.values()), 4), outline=parts.outline(R), motion=recipe['motion'], pieces=names, area_of={n: p.area for n, p in g.piece.items() if p.area}, fine=stuff.fine(g.results), moving=moving(R), solids=[[n, j, GAME(e) if not isinstance(e, str) else e, list(on), *share] for _, r in R for n, j, e, on, *share in r.solids], sizes=recipe['body'], tears=[t for _, r in R for t in r.tears], eyes={k: [GAME(c), float(r)] for _, q in g.results for k, (c, r) in q.notes.get('eyes', {}).items()})
    info['made'] = {'cloth': sorted(stuff.USED)}; json.dump(info, open(path + '.json', 'w')); log('exported', os.path.getsize(path + '.glb') // 1024, 'KB')


def bones(arm, L):
    if not L: return
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT'); E = arm.data.edit_bones
    for n, parent, h, t in L: e = E.new(n); e.head, e.tail = tuple(h), (h[0], h[1], h[2] + .04); e.parent = E[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
