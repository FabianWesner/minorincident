"""Distance models: everything is melted into one skin (voxel remesh), reduced, and the finished game model is baked onto it.
Collapsing the game mesh itself does not work: hundreds of small pieces cannot give up their last triangles."""
import bpy, bmesh, numpy as np
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree
from . import bake as K


def _copy(L):
    C = []
    for o in L:
        c = o.copy(); c.data = o.data.copy(); c.parent = None; c.modifiers.clear(); bpy.context.scene.collection.objects.link(c)
        if c.data.shape_keys: c.shape_key_clear()
        C.append(c)
    return C


def _mod(o, kind, **kw):
    m = o.modifiers.new('m', kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=m.name)


def cull(o, rays=20, keep=2, even=0, block=None):
    """removes faces that hardly see the outside (hollow under the fringe, inside of sleeves); reduced, they would poke out"""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new(); bm.from_mesh(o.data); T = BVHTree.FromBMesh(bm); i = np.arange(rays) + .5; ph = np.arccos(1 - 2 * i / rays); th = np.pi * (1 + 5 ** .5) * i
    D = [Vector(d) for d in np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1)]; bad = []
    for f in bm.faces:
        c = f.calc_center_median() + f.normal * 1e-3; free = 0
        for d in D:
            if d.dot(f.normal) > .15 and T.ray_cast(c, d, 1.)[0] is None and (block is None or block.ray_cast(c, d, 1.)[0] is None):
                free += 1
                if free >= keep: break
        if free < keep: bad.append(f)
    if even:                                               # single faces follow their neighbours: whole patches go or stay, no ragged edges
        bm.faces.ensure_lookup_table(); bm.faces.index_update(); n = len(bm.faces); b = np.zeros(n); b[[f.index for f in bad]] = 1; E = np.array([(e.link_faces[0].index, e.link_faces[1].index) for e in bm.edges if len(e.link_faces) == 2]); deg = np.bincount(E.ravel(), minlength=n) + 1
        for _ in range(even): b = (b + np.bincount(E[:, 0], b[E[:, 1]], n) + np.bincount(E[:, 1], b[E[:, 0]], n)) / deg
        bad = [bm.faces[i] for i in np.flatnonzero(b > .6)]
    print('LOD hidden faces removed', len(bad), 'of', len(bm.faces)); bmesh.ops.delete(bm, geom=bad, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.to_mesh(o.data); bm.free()


def shell(o, tris, voxel, head_z, importance=2.5, thicken=0., fine=(), close=None, block=None, even=0):
    """melts o into one closed skin and reduces it. fine = [(place, radius, weight)]: the smaller the weight, the smaller the triangles stay there.
    close = (which(places) -> mask, metres): there gaps narrower than twice that are shut, so that locks of hair become one body instead of a torn rag. block = a tree of what else hides faces; even: hidden faces go in whole patches, small holes are shut"""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    for _ in range(2): bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)      # voxels need closed bodies: limbs, shirt and shorts are open tubes
    bm.to_mesh(o.data); bm.free()
    if thicken: _mod(o, 'SOLIDIFY', thickness=thicken, offset=0)     # open shells and thin locks survive the voxels
    _mod(o, 'REMESH', mode='VOXEL', voxel_size=voxel, use_smooth_shade=True)
    if close:
        for way in (1, -1):
            me = o.data; P = np.zeros(len(me.vertices) * 3); N = P.copy(); me.vertices.foreach_get('co', P); me.vertices.foreach_get('normal', N); P = P.reshape(-1, 3); P += N.reshape(-1, 3) * (close[0](P)[:, None] * close[1] * way); me.vertices.foreach_set('co', P.ravel()); me.update(); _mod(o, 'REMESH', mode='VOXEL', voxel_size=voxel, use_smooth_shade=True)
    # enclosed inner skins are invisible: keep the outermost shell only
    bm = bmesh.new(); bm.from_mesh(o.data); seen = set(); shells = []
    for v in bm.verts:
        if v in seen: continue
        st, c = [v], []; seen.add(v)
        while st:
            u = st.pop(); c.append(u)
            for e in u.link_edges:
                w = e.other_vert(u)
                if w not in seen: seen.add(w); st.append(w)
        shells.append(c)
    vol = lambda c: sum(f.verts[0].co.dot(f.verts[1].co.cross(f.verts[2].co)) + (f.verts[0].co.dot(f.verts[2].co.cross(f.verts[3].co)) if len(f.verts) > 3 else 0) for f in {f for v in c for f in v.link_faces})
    drop = [v for c in shells if vol(c) < 0 or len(c) < 40 for v in c]; bmesh.ops.delete(bm, geom=drop, context='VERTS'); bm.to_mesh(o.data); bm.free()
    cull(o, even=even, block=block)
    if even:                                              # a small hole left by hidden faces shows the hollow inside: shut it
        bm = bmesh.new(); bm.from_mesh(o.data); a = len([e for e in bm.edges if e.is_boundary]); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=60); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); print('LOD open edges', a, '->', len([e for e in bm.edges if e.is_boundary])); bm.to_mesh(o.data); bm.free()
    _mod(o, 'SMOOTH', factor=.5, iterations=2)
    g = o.vertex_groups.new(name='less'); P = np.zeros(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    for v, z in zip(o.data.vertices, P[:, 2]): g.add([v.index], 1. if z < head_z else 1 / importance, 'REPLACE')
    for c, r, w in fine:
        for i in np.flatnonzero(np.linalg.norm(P - c, axis=1) < r): g.add([int(i)], w, 'REPLACE')
    # A collapse on a nearly flat patch can send its corner far beyond the
    # patch. Keep the uncut surface for all passes, before UVs and weights.
    surface = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get())
    for _ in range(3):
        n = sum(len(p.vertices) - 2 for p in o.data.polygons)
        if n <= tris * 1.03: break
        _mod(o, 'DECIMATE', ratio=max(tris / n, .001), vertex_group='less', vertex_group_factor=.6, use_collapse_triangulate=True)
        # Allow local faceting (six voxels, about 2% of height) and inward
        # shortcuts. For an outward spike, return to its neighbours' patch.
        for v in o.data.vertices:
            p, normal, _, distance = surface.find_nearest(v.co)
            if distance > 6 * voxel and (v.co - p).dot(normal) > 0:
                ring = [o.data.vertices[i].co for e in o.data.edges if v.index in e.vertices for i in e.vertices if i != v.index]
                if ring:
                    v.co = surface.find_nearest(sum(ring[1:], ring[0].copy()) / len(ring))[0]
                    print('LOD outward spike', v.index, round(distance, 4), 'm')
                    o.data.update()
    o.vertex_groups.clear()


SHEET = .58                                                # mean brightness of the shared strand sheet: near hair is multiplied by it in the game, baked hair has to carry it


def make(objs, name, tris, size, voxel, head_z, skip=('cornea',), importance=2.5, thicken=0., cage=.024):
    """objs = game meshes (final materials, skinned). Returns the new object with weights, class materials and maps."""
    src = K.join(_copy([o for o in objs if o.name not in skip]), 'LODSRC'); me = src.data
    bm = bmesh.new(); bm.from_mesh(me); bad = [i for i, m in enumerate(me.materials) if m.name.startswith('teeth')]; bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in bad], context='FACES'); bm.to_mesh(me); bm.free()
    o = src.copy(); o.data = me.copy(); bpy.context.scene.collection.objects.link(o); o.vertex_groups.clear(); o.name = name
    for a in list(o.data.attributes):
        if a.name.startswith('_'): o.data.attributes.remove(a)
    shell(o, tris, voxel, head_z, importance, thicken)
    # maps
    K.unwrap(o, 80); K.pack([o], lambda n: 1., size, 2); mats = [m for m in me.materials]; uniq = {m.name: m for m in mats}
    P = np.zeros(len(o.data.polygons) * 3); o.data.polygons.foreach_get('center', P); P = P.reshape(-1, 3); near = [src.closest_point_on_mesh(p) for p in map(tuple, P)]
    cls = [mats[me.polygons[h[3]].material_index].name.split('_')[0] if h[0] else 'cloth' for h in near]
    cls = ['cloth' if c == 'hair' else c for c in cls]                    # beard and brows without a far version of their own: baked like felt
    cls = ['skin' if c in ('eye', 'teeth', 'rubber') and P[i, 2] > head_z else c for i, c in enumerate(cls)]
    bk = bpy.data.materials.new('bakelod'); bk.use_nodes = True; o.data.materials.clear(); o.data.materials.append(bk); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons)); maps = {}
    for kind, col, fill in (('color', True, (.5, .5, .5)), ('orm', False, (1, .7, 0)), ('normal', False, (.5, .5, 1))):
        im = K.image(f'{name}_{kind}', size, col, fill); K.target([o], im, bk); undo = []
        if kind != 'normal':
            for m in uniq.values():
                nt = m.node_tree; t = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image.name.endswith(kind)), None); out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); e = nt.nodes.new('ShaderNodeEmission')
                undo.append((nt, out.inputs[0].links[0].from_socket, out, e)); bc = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color']; s = bc.links[0].from_socket if kind == 'color' and bc.is_linked else t.outputs[0] if t else None; e.inputs[0].default_value = (1, .62, 0, 1); e.inputs[1].default_value = SHEET if kind == 'color' and m.get('sheet') else 1.; nt.links.new(s, e.inputs[0]) if s else 0; nt.links.new(e.outputs[0], out.inputs[0])
        for x in bpy.data.objects: x.hide_render = x not in (o, src)
        K.bake('NORMAL' if kind == 'normal' else 'EMIT', o, [src], 4, cage, 4)
        for nt, old, out, e in undo: nt.links.new(old, out.inputs[0]); nt.nodes.remove(e)
        maps[kind] = im
    a = K.pixels(maps['orm']); ok = a[..., 1] > .02
    for kind, im in maps.items(): p = K.fill(K.pixels(im), ok); p[..., 3] = 1; im.pixels.foreach_set(p.astype(np.float32).ravel()); im.update(); im.pack()
    # weights of the nearest game vertices
    kd = KDTree(len(me.vertices)); [kd.insert(v.co, v.index) for v in me.vertices]; kd.balance(); names = [g.name for g in src.vertex_groups]; [o.vertex_groups.new(name=n) for n in names]
    for v in o.data.vertices:
        w = {}
        for co, i, d in kd.find_n(v.co, 4):
            for g in me.vertices[i].groups: w[g.group] = w.get(g.group, 0) + g.weight / (d + 1e-3)
        w = sorted(w.items(), key=lambda t: -t[1])[:4]; s = sum(k for _, k in w)
        for g, k in w: o.vertex_groups[g].add([v.index], k / s, 'REPLACE')
    o.data.materials.clear(); names = sorted(set(cls))
    for c in names:
        m = bpy.data.materials.new('x'); old = bpy.data.materials.get(c)
        if old: old.name = 'game_' + c
        m.name = c; m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; T = {}
        for kind in maps: t = nt.nodes.new('ShaderNodeTexImage'); t.image = maps[kind]; T[kind] = t
        s = nt.nodes.new('ShaderNodeSeparateColor'); nm = nt.nodes.new('ShaderNodeNormalMap'); g = nt.nodes.new('ShaderNodeGroup'); g.node_tree = bpy.data.node_groups['glTF Material Output']; L = nt.links
        L.new(T['color'].outputs[0], p.inputs['Base Color']); L.new(T['orm'].outputs[0], s.inputs[0]); L.new(s.outputs[1], p.inputs['Roughness']); L.new(s.outputs[2], p.inputs['Metallic']); L.new(s.outputs[0], g.inputs['Occlusion']); L.new(T['normal'].outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], p.inputs['Normal'])
        o.data.materials.append(m)
    o.data.polygons.foreach_set('material_index', [names.index(c) for c in cls]); o.data.polygons.foreach_set('use_smooth', [True] * len(cls)); bpy.data.objects.remove(src)
    print('LOD', name, sum(len(p.vertices) - 2 for p in o.data.polygons), 'triangles', names, flush=True); return o
