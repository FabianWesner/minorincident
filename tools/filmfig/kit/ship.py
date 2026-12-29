"""Game model of any figure in one call: ship(B, S, cfg). B = build module with make_all(film, preview) and OUT folder names,
S = design module, cfg = SimpleNamespace(out, fig, quick, size, head (name prefixes of the head pieces), density {prefix: factor},
decimate {prefix: ratio}, trim(b, px) -> vertices of the base body nobody sees, weights(name, P, px, RW, W) -> {joint: w} or None,
shapes(B, S, b, objects), shaped [names], strands (colour, columns), iris, near_ao).
Steps: both models -> atlas -> exploded bake -> occlusion -> skeleton -> class materials -> shapes -> GLB."""
import os, time
import bpy, bmesh, numpy as np
from mathutils.bvhtree import BVHTree
from . import rig, bake as K, strand

CLASS = dict(plastic='rubber', patch='cloth', dark='rubber', thread='cloth')
T0 = time.time()
log = lambda *k: print(f'T {time.time() - T0:.0f}', *k, flush=True)
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
base = lambda n: n.split('.')[0]


def meshes(skip=()): [bpy.data.objects.remove(o) for o in list(bpy.data.objects) if o.name.startswith('GEO-')]; return [o for o in bpy.data.objects if o.type == 'MESH' and o not in skip]


def points(o): P = np.zeros(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', P); return P.reshape(-1, 3)


def cut(o, dead):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if dead(f)], context='FACES'); bm.to_mesh(o.data); bm.free()


def decimate(o, k, keep=None):
    """keep = 0..1 per vertex: detail that must survive (hands)"""
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = k
    if keep is not None:
        g = o.vertex_groups.new(name='thin'); [g.add([i], float(1 - w), 'REPLACE') for i, w in enumerate(keep)]; m.vertex_group = 'thin'; m.vertex_group_factor = 10.
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.vertex_groups.clear(); o.data = me


def fold(o, limit):
    """tubes and tapes are unrolled along their length; pieces longer than limit (metres) would dictate the scale of the whole atlas: cut them"""
    me = o.data; q = np.zeros(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', q); q = q.reshape(-1, 2); isl = K.islands(me, q); W = np.ptp(q[:, 0]) + 1
    poly = {}
    for p in me.polygons: poly.setdefault(isl[p.loop_start], []).append(p.index)
    for r, ps in poly.items():
        l = np.flatnonzero(isl == r); s = K.area_scale(me, q, ps); h = np.ptp(q[l, 1]) * s
        if h <= limit: continue
        n = int(np.ceil(h / limit)); y0 = q[l, 1].min(); step = np.ptp(q[l, 1]) / n
        for p in ps: i = list(me.polygons[p].loop_indices); k = int(np.clip((q[i, 1].mean() - y0) / step, 0, n - 1)); q[i, 0] += k * W * 2
    me.uv_layers.active.data.foreach_set('uv', q.ravel())


def heal(o):
    """islands squeezed to nothing (slivers left by decimation) would blow up the scale of the atlas: laid out again flat"""
    me = o.data; q = np.zeros(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', q); q = q.reshape(-1, 2); isl = K.islands(me, q); poly = {}; P = points(o)
    for p in me.polygons: poly.setdefault(isl[p.loop_start], []).append(p)
    s = {r: K.area_scale(me, q, [p.index for p in ps]) for r, ps in poly.items()}; A = {r: sum(p.area for p in ps) for r, ps in poly.items()}; o_ = sorted(s, key=s.get); c = np.cumsum([A[r] for r in o_]); med = s[o_[int(np.searchsorted(c, c[-1] / 2))]]; far = q[:, 0].max() + 1; n = 0
    for r, ps in poly.items():
        ext = np.ptp(q[isl == r], axis=0).max() * s[r]; real = max(np.ptp(P[[v for p in ps for v in p.vertices]], axis=0).max(), 1e-5)
        if s[r] < 2.5 * med and ext < 6 * real: continue
        for p in ps:
            v = P[list(p.vertices)]; N = np.array(p.normal); a = np.cross(N, [.3, .5, .81]); a /= max(np.linalg.norm(a), 1e-9); b = np.cross(N, a); u = np.stack([v @ a, v @ b], 1) / med; u -= u.min(0); q[list(p.loop_indices)] = u + [far, 0]; far += np.ptp(u[:, 0]) + .1; n += 1
    me.uv_layers.active.data.foreach_set('uv', q.ravel())
    if n: print(f'    laid out again: {o.name[2:]} {n} faces')


def halve(o, fill=.42, least=.12, rounds=3):
    """rings and crescents waste their whole box in the atlas: islands that fill little of it are cut across the longer side"""
    me = o.data; q = np.zeros(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', q); q = q.reshape(-1, 2)
    step = np.ptp(q[:, 0]) + 1; W = 0
    for _ in range(rounds):
        isl = K.islands(me, q); poly = {}; any_ = False
        for p in me.polygons: poly.setdefault(isl[p.loop_start], []).append(p)
        for r, ps in poly.items():
            l = np.flatnonzero(isl == r); b = np.ptp(q[l], axis=0); s = K.area_scale(me, q, [p.index for p in ps]); area = sum(p.area for p in ps) / s ** 2
            if len(ps) < 8 or b.max() * s < least or area > fill * b.prod(): continue
            a = int(b.argmax()); m = q[l, a].min() + b[a] / 2; far = [p for p in ps if q[list(p.loop_indices), a].mean() > m]; near = [p for p in ps if p not in far]
            if min(len(far), len(near)) < 3 or any(not .6 < K.area_scale(me, q, [p.index for p in h]) / s < 1.7 for h in (far, near)): continue       # a sliver of its own would blow up the scale
            W += step; any_ = True
            for p in far: q[list(p.loop_indices), 0] += W
        if not any_: break
    me.uv_layers.active.data.foreach_set('uv', q.ravel())


def ship(B, S, c):
    cls_ = {**CLASS, **getattr(c, 'classes', {})}; strandy = ('hair',) + tuple(getattr(c, 'strandy', ()))        # classes: fewer draws by merging; strandy: more pieces on the strand picture (brows)
    is_head = lambda n: n.startswith(tuple(c.head)); quick = c.quick; put = lambda im, a: (im.pixels.foreach_set(a.astype(np.float32).ravel()), im.update())
    # ------------------------------------------------ 1 both models; pieces of one name become one piece
    b, _ = B.make_all(False, preview=False); G = {}
    for o in meshes(): G.setdefault(base(o.name), []).append(o) if '@' not in o.name else bpy.data.objects.remove(o)
    game = [K.join(L, 'G_' + n) if len(L) > 1 else L[0] for n, L in G.items()]
    for n, o in zip(G, game): o.name = 'G_' + n
    body = bpy.data.objects['G_body']; bid = np.zeros(len(body.data.vertices), int); body.data.attributes['bid'].data.foreach_get('value', bid); up = np.array([bool(s & {6, 27, 28, 29, 37, 44, 45, 46, 47, 48, 49}) for s in b.vsets]) & (S.to_px(b.co)[:, 2] < 250)
    face = body.copy(); face.data = body.data.copy(); face.name = 'G_face'; bpy.context.scene.collection.objects.link(face); game.append(face)
    cut(face, lambda f: not all(up[bid[v.index]] for v in f.verts)); cut(body, lambda f: all(up[bid[v.index]] for v in f.verts)); dead = c.trim(b, S.to_px(b.co)); fb = np.zeros(len(face.data.vertices), int); face.data.attributes['bid'].data.foreach_get('value', fb); cut(face, lambda f: all(dead[fb[v.index]] for v in f.verts))
    for o in game:
        for p, k in c.decimate.items():
            if o.name[2:].startswith(p): decimate(o, k, c.protect(b)[(lambda i: (o.data.attributes['bid'].data.foreach_get('value', i), i)[1])(np.zeros(len(o.data.vertices), int))] if p == 'body' else None); break
    B.make_all(True); film = meshes(game); F = {}
    for o in film: n = o.name; F.setdefault(base(n.split('@')[1]) if '@' in n else base(n), []).append(o)
    F['face'] = F['body']; dg = bpy.context.evaluated_depsgraph_get(); log('built; game triangles', sum(tri(o) for o in game), 'film pieces', len(film), 'film triangles', sum(tri(o) for o in film))
    print('   ', ', '.join(f'{o.name[2:]} {tri(o)}' for o in sorted(game, key=lambda o: -tri(o)))); missing = [o.name for o in game if o.name[2:] not in F]; assert not missing, missing
    lost = [k for k in F if 'G_' + k not in bpy.data.objects]; print('film pieces without a game piece:', lost) if lost else 0
    # ------------------------------------------------ 2 atlas; the strand picture reserves its place as a plain board
    plain = lambda n: n.startswith(tuple(c.plain))                   # pieces without maps
    for o in game:
        if not o.name[2:].startswith(strandy + ('body', 'face')) and 'strip' not in o: K.unwrap(o)
    bpy.ops.mesh.primitive_plane_add(size=1); board = bpy.context.object; board.name = 'G_strands'; board.scale = (*c.board, 1); bpy.ops.object.transform_apply(); uvs = lambda o: (lambda t: (o.data.uv_layers.active.data.foreach_get('uv', t), t.reshape(-1, 2))[1])(np.zeros(len(o.data.loops) * 2)); board.data.uv_layers.active.data.foreach_set('uv', [q for l in board.data.loops for q in board.data.vertices[l.vertex_index].co[:2]])
    ho = bpy.data.objects['G_hair']; HS = [o for o in game if o.name[2:].startswith(strandy)]; [(heal(o), fold(o, c.fold) if 'strip' in o else halve(o)) for o in game if o not in HS and not o.name[2:].startswith('face') and not plain(o.name[2:])]
    print('uv layers', {tuple(l.name for l in o.data.uv_layers) for o in game}, 'locations', {tuple(round(x, 3) for x in o.location) for o in game}, 'scales', {tuple(o.scale) for o in game})
    density = lambda n: next((v for k, v in c.density.items() if n[2:].startswith(k)), 1.); sets = {'all': list(game)}; mapped = {k: [o for o in L if o not in HS and not plain(o.name[2:])] for k, L in sets.items()}
    size = []
    for o in mapped['all'] + [board]:
        q = uvs(o); isl = K.islands(o.data, q); poly = {}
        for p in o.data.polygons: poly.setdefault(isl[p.loop_start], []).append(p.index)
        for r, ps in poly.items(): e = np.ptp(q[isl == r], axis=0) * K.area_scale(o.data, q, ps) * density(o.name); size.append((round(float(e.max()), 2), round(float(e.min()), 2), o.name[2:], len(ps)))
    print('islands', len(size), 'largest (m)', sorted(size, reverse=True)[:8], 'box area', round(sum(a * b for a, b, *_ in size), 2), 'm2')
    for k, L in mapped.items(): K.pack(L + [board], density, c.size, 3 if c.size > 1024 else 2)
    H = c.size; t = uvs(board) * H; box = tuple(int(round(x)) for x in (*t.min(0), *t.max(0))); bpy.data.objects.remove(board); [h.data.uv_layers.active.data.foreach_set('uv', ((np.array(box[:2]) + 1 + uvs(h) * (np.array(box[2:]) - np.array(box[:2]) - 2)) / H).ravel()) for h in HS]; log('atlas; strands', box)
    big = sorted(((np.ptp(uvs(o), axis=0).max(), o.name) for o in game if o not in HS and not plain(o.name[2:])), reverse=True)[:5]; bad = [o.name for o in game if not np.isfinite(uvs(o)).all()]; print('widest in the atlas', big, 'broken', bad)
    # ------------------------------------------------ 3 bake, every pair at a place of its own
    maps = {}; bk = bpy.data.materials.new('bake'); bk.use_nodes = True
    for i, o in enumerate(game): o['off'] = ((i % 12) * 4. + 6, (i // 12) * 4. + 6, 0)
    def joined(L, explode):
        C = []
        for o in L:
            q = o.copy(); q.data = o.data.copy(); bpy.context.scene.collection.objects.link(q); q.data.materials.clear(); q.data.materials.append(bk); q.data.polygons.foreach_set('material_index', [0] * len(q.data.polygons)); q.location = o['off'] if explode else (0, 0, 0); C.append(q)
        bpy.context.view_layer.update(); return K.join(C, 'BAKE')
    for o in game + film: o.hide_render = True
    for k, L in mapped.items():
        act = joined(L, True); src = []
        for o in L:
            for f in F[o.name[2:]]: q = bpy.data.objects.new('src', bpy.data.meshes.new_from_object(f.evaluated_get(dg))); bpy.context.scene.collection.objects.link(q); q.location = o['off']; src.append(q)
        bpy.context.view_layer.update(); src = [K.join(src, 'SRC')]; log(k, 'joined', tri(act), 'from', tri(src[0]))
        for kind, col, fill in (('color', True, (.5, .5, .5)), ('orm', False, (1, .7, 0)), ('normal', False, (.5, .5, 1))):
            im = K.image(f'{k}_{kind}', c.size, col, fill); K.target([act], im, bk); back = K.emission_copies(kind) if kind != 'normal' else None; K.bake('NORMAL' if kind == 'normal' else 'EMIT', act, src, 1 if kind != 'normal' else (4 if quick else 16), c.extrude, 8)
            if back: back()
            maps[k, kind] = im; log('baked', k, kind)
        ok = K.pixels(maps[k, 'orm'])[..., 0] > .5                          # occlusion is baked as pure 1, so 0 = no ray arrived
        for o in L:                                                         # how much of every piece was reached
            q = (uvs(o) * c.size).astype(int).clip(0, c.size - 1); m = np.array([q[list(p.loop_indices)].mean(0) for p in o.data.polygons]).astype(int); hit = ok[m[:, 1], m[:, 0]].mean()
            print(f'    rays: {o.name[2:]} {hit:.2f} at {tuple(o["off"])} mats {sorted({m.name for f in F[o.name[2:]] for m in f.data.materials})}') if hit < .85 or 'DEBUG' in os.environ else 0
        for kind in ('color', 'orm', 'normal'):
            p = K.fill(K.pixels(maps[k, kind]), ok); p[..., 3] = 1
            if kind == 'normal': p[p[..., 2] < .68] = (.5, .5, 1, 1)
            put(maps[k, kind], p)
        bpy.data.objects.remove(act); bpy.data.objects.remove(src[0])
    P_ = {kind: K.pixels(maps['all', kind]) for kind in ('color', 'orm', 'normal')}; strand.paint(P_, box, [int(c.strands[i:i + 2], 16) / 255 for i in (1, 3, 5)], 3); x0, y0, x1, y1 = box; P_['orm'][y0:y1, x0:x1, 1] = np.clip(P_['orm'][y0:y1, x0:x1, 1] + getattr(c, 'hair_rough', 0.), 0, 1)
    # ------------------------------------------------ occlusion on the assembled figure
    w = bpy.context.scene.world or bpy.data.worlds.new('W'); bpy.context.scene.world = w; w.light_settings.distance = c.ao; occ = {k: joined(L, False) for k, L in mapped.items()}; h_ = ho.copy(); h_.data = ho.data.copy(); bpy.context.scene.collection.objects.link(h_); h_.hide_render = False
    for k in sets:
        im = K.image(f'{k}_ao', c.size, False, (1, 1, 1)); K.target([occ[k]], im, bk); K.bake('AO', occ[k], [], 12 if quick else 96, 0, 8); orm = K.pixels(maps[k, 'orm']); orm[..., 0] = np.clip(K.pixels(im)[..., 0], .45, 1) ** .8       # joints open up again when it moves: never black
        orm[y0:y1, x0:x1] = P_['orm'][y0:y1, x0:x1]
        put(maps[k, 'orm'], orm); log('occlusion', k)
    for o in (*occ.values(), h_): bpy.data.objects.remove(o)
    for kind in ('color', 'normal'): q = K.pixels(maps['all', kind]); q[y0:y1, x0:x1] = P_[kind][y0:y1, x0:x1]; put(maps['all', kind], q)
    tr = [ho, *(bpy.data.objects['G_' + n] for n in ('face', 'scalp'))]; VV, FF, at = [], [], 0
    for o in tr: VV += [tuple(v.co) for v in o.data.vertices]; FF += [tuple(i + at for i in p.vertices) for p in o.data.polygons]; at = len(VV)
    me = ho.data; n = len(me.vertices); N = np.zeros(n * 3); me.vertices.foreach_get('normal', N); ao = strand.occlusion(points(ho), N.reshape(-1, 3), BVHTree.FromPolygons(VV, FF), 16 if quick else 40, c.hair_ao); lk = np.zeros(n, int); me.attributes['lock'].data.foreach_get('value', lk); q = np.zeros(n * 3); me.attributes['_FLOW'].data.foreach_get('vector', q)
    ring = np.unique(np.c_[lk, q.reshape(-1, 3).round(5)], axis=0, return_inverse=True)[1].ravel(); ao = .3 * ao + .7 * (np.bincount(ring, ao) / np.bincount(ring))[ring]; col = np.zeros(n * 4, np.float32); me.color_attributes[0].data.foreach_get('color', col); col = col.reshape(-1, 4); col[:, :3] *= (.42 + .58 * np.clip(ao / .85, 0, 1) ** 1.1)[:, None]; log('hair shaded')
    os.makedirs(c.out + 'maps', exist_ok=True)
    for (k, kind), im in maps.items(): im.filepath_raw = f'{c.out}maps/{c.fig}_{kind}.png'; im.file_format = 'PNG'; im.save(); im.scale(c.size // 2, c.size // 2) if kind == 'orm' else 0
    # ------------------------------------------------ 4 skeleton and weights
    J = rig.joints(b, S); W = rig.heat_weights(b, J, S.to_m(np.array(c.top, float))); c.fix(W, S.to_px(b.co), b.smooth_field); RW = rig.Weights(b, W); arm = rig.armature({k: v for k, v in J.items() if not k.startswith('ring')}); log('weights')
    for o in game:
        n, P = o.name[2:], points(o)
        if n == 'face': i = np.zeros(len(P), int); o.data.attributes['bid'].data.foreach_get('value', i); V = {k: v[i] for k, v in W.items()}
        else: V = c.weights(n, P, S.to_px(P), RW)
        rig.assign(o, V)
    # ------------------------------------------------ 5 materials by class, shapes, export
    g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat'); FM = {}
    def final(old, k):
        q = old.split('_')[0]; cls = cls_.get(old, cls_.get(q, q)); keep = old if cls == 'emissive' else cls
        if keep in FM: return FM[keep]
        if keep in bpy.data.materials: bpy.data.materials[keep].name = 'film_' + keep
        m = bpy.data.materials.new(keep); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; FM[keep] = m
        if cls == 'emissive': p.inputs['Base Color'].default_value = (0, 0, 0, 1); p.inputs['Emission Color'].default_value = (*c.glow[old], 1); p.inputs['Emission Strength'].default_value = 1; p.inputs['Roughness'].default_value = .3; return m
        tex = {}
        for kind in ('color', 'orm', 'normal'): t = nt.nodes.new('ShaderNodeTexImage'); t.image = maps['all', kind]; tex[kind] = t
        nt.links.new(tex['color'].outputs[0], p.inputs['Base Color']); s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex['orm'].outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], p.inputs['Roughness']); nt.links.new(s.outputs[2], p.inputs['Metallic'])
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tex['normal'].outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], p.inputs['Normal']); q = nt.nodes.new('ShaderNodeGroup'); q.node_tree = g; nt.links.new(s.outputs[0], q.inputs['Occlusion'])
        if cls == 'hair': va = nt.nodes.new('ShaderNodeVertexColor'); va.layer_name = 'Color'; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1.; nt.links.new(tex['color'].outputs[0], mx.inputs[6]); nt.links.new(va.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], p.inputs['Base Color'])
        return m
    plan = [(o, i, m.name.split('.')[0], k) for k, L in sets.items() for o in L for i, m in enumerate(o.data.materials)]
    for o, i, n, k in plan: o.data.materials[i] = final(n, k)
    for o in film: bpy.data.objects.remove(o)
    for o in game:
        o.hide_render = False
        for k in ('off', 'strip'):
            if k in o: del o[k]
        own = np.ones((len(o.data.vertices), 4), np.float32)
        if o in HS and o is not ho: z = np.zeros(own.size, np.float32); o.data.color_attributes[0].data.foreach_get('color', z); own = z.reshape(-1, 4)
        [o.data.color_attributes.remove(x) for x in list(o.data.color_attributes)]
        if o.name[2:] in ('hair', 'scalp') or len(HS) > 1 and o.name[2:] in c.shaped: x = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); x.data.foreach_set('color', (col if o is ho else own).ravel()); o.data.color_attributes.active_color = x
    G = {o.name[2:]: o for o in game}; c.shapes(B, S, b, {n: G[n] for n in c.shaped}); log('shapes'); eyes_ = [n for n in G if n.startswith(('eye', 'iris')) and n not in c.shaped]
    parts = dict(face=[G[n] for n in c.shaped], hair=[G['hair'], G['scalp']], eyes=[G[n] for n in eyes_], body=[o for n, o in G.items() if n not in c.shaped and n not in eyes_ and n not in ('hair', 'scalp')]); out = []
    for n, L in parts.items():
        o = K.join(L, n); o.parent = arm; o.modifiers.new('rig', 'ARMATURE').object = arm; out.append(o)
        for a in ('bid', 'tail', 'lock', 'dirt', 'stubble', 'streak'):
            if a in o.data.attributes: o.data.attributes.remove(o.data.attributes[a])
    print('TRIANGLES', {o.name: tri(o) for o in out}, sum(tri(o) for o in out)); bpy.ops.wm.save_as_mainfile(filepath=f'{c.out}{c.fig}_game.blend', compress=True); glb(f'{c.out}{c.fig}.glb', arm); log('exported', os.path.getsize(f'{c.out}{c.fig}.glb') // 1024, 'KB')


def glb(path, arm, **k):
    bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); [o.select_set(True) for o in bpy.data.objects if o.parent == arm]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, **{**dict(export_yup=True, export_apply=False, export_skins=True, export_morph=True, export_morph_normal=True, export_animations=False, export_image_format='WEBP', export_image_quality=90, export_tangents=False, export_attributes=True, export_extras=True, export_influence_nb=4), **k})
