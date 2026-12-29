"""Tries hair on today's finished heads, without the pipeline: blender -b --factory-startup -P kit/groom_try.py -- HEAD STYLE|- OUT.jpg [beard=full] [brows=thick] [tones=silver] [views=0,45,90,180] [morph=open:1+smile:1,...] [size=.6] [glb=FILE] [lod=1] [hat=FIGURE.glb]
hat = wears the cap of a built figure with the same face, hair pressed under it as in the build. Black strips under raised light locks are this renderer's, the game shows none: judge those with glb= and filmlab/shots.mts.
HEAD = FACE[+skin][+eyes]@BODY from the library (kid+freckled@child, officer@woman-sturdy), or one of today's: resident, resident_b, zombie, alpha, heroine (mi-pixar/face-opus/*_game.blend). The old hair, brow and beard faces are left out. Pictures on the processor (Cycles)."""
import sys, os, json, math, subprocess, types
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); sys.dont_write_bytecode = True
A = sys.argv[sys.argv.index('--') + 1:]; sys.argv = ['x', '--', 'bald']
import bpy, numpy as np
from mathutils import Vector
from kit import groom as G, groom_beard as B, groom_part
MI = os.environ.get('MI_PIXAR', '/Users/wesner/Workspace/mi-pixar') + '/'; TMP = os.environ.get('GROOM_TMP', '/private/tmp/groom_try/'); os.makedirs(TMP, exist_ok=True); K = dict(a.split('=', 1) for a in A[3:] if '=' in a); HEAD, STYLE, OUT = A[:3]
# file, middle of the skull, (material of the old brows, lowest height)
HEADS = dict(resident=('resident_face', (0, .007, 1.384), None), resident_b=('resident_b_face', (0, .007, 1.384), None), zombie=('zombie_face', (0, -.075, 1.395), ('rubber', 1.385)), alpha=('alpha_face', (0, -.215, 2.215), ('hair', 2.14)), heroine=('heroine3', (0, 0, 1.205), None))


def library(who):
    """a face of kit/faces.json on a body of kit/bodies.json, in a painted shirt"""
    from kit import face_look, faces, forge
    n, body = who.split('@'); n, *more = n.split('+'); rec = dict(base=n); [rec.__setitem__('skin' if m in faces.known()['skins'] else 'eyes', m) for m in more]; bpy.ops.wm.read_factory_settings(use_empty=True); b, F, T = face_look.build(dict(face=rec, body={k: float(K[k]) for k in ('head', 'eye') if k in K}), body, 'rest', dict(shirt=K.get('shirt', '#4f6f83'))); [bpy.data.objects.remove(o) for o in list(bpy.data.objects) if o.name.startswith('brow')]
    on = np.array([bool(s & forge.HEAD) for s in b.vsets]) & (b.man[:, 2] > 1.44); Q = [f for f in b.faces if all(on[i] for i in f)]; use = np.unique([i for f in Q for i in f]); new = {v: i for i, v in enumerate(use)}; sk = b.co[b.verts('skull')]; e = F.FACE['eye']; eyes = tuple(faces.to_m(F, np.array([s * e['x'], e['d'], e['y']], float)) for s in (1, -1))
    return types.SimpleNamespace(b=b, F=[tuple(new[i] for i in f) for f in Q], V=b.co[use], ids=use, eyes=eyes, centre=(sk.max(0) + sk.min(0)) / 2, brow_line=faces.brow_line(b, F), brow_moves=faces.brow_moves(b, F), marks=faces.marks(b, F), hat=None, shapes=faces.shapes(b, F), around=(b.co, [tuple(f) for f in b.faces])), F


LIBRARY = '@' in HEAD
if LIBRARY: head, FACE = library(HEAD); centre = head.centre; O = bpy.data.objects; sv, sf = head.V, head.F; real = G.Head; gone = []; ov = None; rig = None; line = head.brow_line
else:
    f, centre, bw = HEADS[HEAD]; bpy.ops.wm.open_mainfile(filepath=MI + f'face-opus/{f}_game.blend'); O = bpy.data.objects; rig, face, body = O['rig'], O['face'], O['body']; me = face.data; names = [me.materials[p.material_index].name for p in me.polygons]; V = np.array([v.co for v in me.vertices]); shapes = {k.name: np.array([v.co for v in k.data]) - V for k in me.shape_keys.key_blocks[1:]}
    brow = lambda p, m: bw and m.startswith(bw[0]) and min(V[i][2] for i in p.vertices) > bw[1]; old = [p for p, m in zip(me.polygons, names) if m.startswith('hair') or brow(p, m)]; gone = {p.index for p in old}; keep = [p for p in me.polygons if p.index not in gone and not names[p.index].startswith('rubber')]; F = [tuple(p.vertices) for p in keep]; eye = np.array(rig.data.bones['eyeL'].head_local)
    mesh = lambda o: (np.array([o.matrix_world @ v.co for v in o.data.vertices]), [tuple(p.vertices) for p in o.data.polygons]); ov = O.get('hair'); hv, hf = mesh(ov) if ov else (np.zeros((0, 3)), []); bv, bf = mesh(body); hat = (bv, bf) if HEAD == 'resident' else None
    line = None
    if bw:
        P = V[sorted({i for p, m in zip(me.polygons, names) if brow(p, m) for i in p.vertices})]; P = P[P[:, 0] > 0]; x = np.linspace(np.percentile(P[:, 0], 2), np.percentile(P[:, 0], 98), 7); line = np.array([P[np.argsort(np.abs(P[:, 0] - q))[:max(len(P) // 8, 4)]].mean(0) for q in x]); src = G.shapes(face, sorted({i for p, m in zip(me.polygons, names) if brow(p, m) for i in p.vertices}))


    def brow_moves(P):
        from mathutils.kdtree import KDTree
        t = KDTree(len(src[0])); [t.insert(p, i) for i, p in enumerate(src[0])]; t.balance(); out = {}; N = [[(i, 1 / (d + 1e-4) ** 2) for _, i, d in t.find_n(p, 6)] for p in P]
        for n, m in src[1].items():
            q = np.array([sum(m[i] * w for i, w in h) / sum(w for _, w in h) for h in N])
            if np.linalg.norm(q, axis=1).max() > .001: out[n] = q
        return out


    marks = B.Marks(V, F, V + shapes['open'], eye, centre[1], [j for j, p in enumerate(keep) if names[p.index] == 'teeth']) if K.get('beard') else None
    sv, sf = np.concatenate([V, hv]), F + [tuple(i + len(V) for i in q) for q in hf] if HEAD != 'heroine' else F      # skull: under the old hair the skin was trimmed away; its cap closes the hole
    head = types.SimpleNamespace(V=V, F=F, centre=np.array(centre), eyes={'eyeL': eye}, brow_line=line, brow_moves=brow_moves if line is not None else None, shapes=shapes, marks=marks, hat=hat, around=(bv, bf), b=None, T=None)
CAP = None
if LIBRARY and K.get('hat'):                            # hat=FIGURE.glb: the cap of a built figure with the same face, placed by its ears and eyes; hair is pressed under it as in the build
    was = set(O); bpy.ops.import_scene.gltf(filepath=K['hat']); new = [o for o in O if o not in was]; mesh_ = lambda n: next(o for o in new if o.type == 'MESH' and o.name.split('.')[0] == n); pts = lambda o: np.array([o.matrix_world @ v.co for v in o.data.vertices])
    fo, bo, eo = mesh_('face'), mesh_('body'), mesh_('eyes'); fv, bv_, ev = pts(fo), pts(bo), pts(eo); mine = np.array(groom_part.left(head)); e = ev[ev[:, 0] > 0]; mid = (e.max(0) + e.min(0)) / 2; k_ = np.abs(head.V[:, 0]).max() / np.abs(fv[:, 0]).max(); y_ = head.V[:, 1].min() - fv[:, 1].min() * k_
    put_ = lambda q: q * k_ + [0, y_, mine[2] - mid[2] * k_]; top = bv_[:, 2] > float(K.get('from', 1.335)); f_ = [tuple(q.vertices) for q in bo.data.polygons if all(top[i] for i in q.vertices)]; use_ = sorted({i for q in f_ for i in q}); w_ = {v: i for i, v in enumerate(use_)}; CAP = (put_(bv_[use_]), [tuple(w_[i] for i in q) for q in f_]); head.hat = CAP
    print('G hat', len(f_), 'faces, scale', round(k_, 3)); [bpy.data.objects.remove(o) for o in new]
    m = bpy.data.meshes.new('cap'); m.from_pydata([tuple(v) for v in CAP[0]], [], CAP[1]); o = bpy.data.objects.new('new_cap', m); bpy.context.scene.collection.objects.link(o); q = bpy.data.materials.new('cap'); q.use_nodes = True; q.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.12, .05, .2, 1); q.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .9; m.materials.append(q)
D = groom_part.load({**({} if STYLE == '-' else dict(style=STYLE)), **{k: v for k, v in K.items() if k in ('beard', 'brows', 'tones')}, 'set': json.loads(K.get('set', '{}'))}); 
if not LIBRARY: real = G.Head; G.Head = lambda v, q, c: (lambda h: (setattr(h, 'skin', G.BVHTree.FromPolygons([tuple(x) for x in v], [tuple(f) for f in q])), h)[1])(real(sv, sf, c))      # the old hair closes the skull, but only the skin has ears
import time; t0 = time.time(); r = groom_part.make(head, D); print('G', HEAD, STYLE, r.notes, f'{time.time() - t0:.0f} s', 'bones', len(r.bones))
if K.get('lod'): r.pieces = [p for p in r.pieces if not p.name.startswith('hair')] + r.far[int(K['lod'])]
# the pipeline's work, in short
sheet = MI + 'resident/groom/sheet'; MATS = {'solid': G.material(sheet, 'hair_solid', False), 'rim': G.material(sheet, 'hair_rim')}; t = bpy.data.materials.new('tie'); t.use_nodes = True; t.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.45, .04, .035, 1); MATS['tie'] = t
if r.bones and rig:
    bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
    for n, p, a, b in r.bones: e = rig.data.edit_bones.new(n); e.head = a; e.tail = b; e.parent = rig.data.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT')
if LIBRARY and r.stain is not None:
    from kit import mat as M
    o = O['body']; c = o.data.color_attributes['tint'].data; q = np.zeros(len(c) * 4); c.foreach_get('color', q); from mathutils.kdtree import KDTree
    t = KDTree(len(head.b.co)); [t.insert(v, i) for i, v in enumerate(head.b.co)]; t.balance(); w = np.array([sum(r.stain[0][i] / (d + 1e-5) for _, i, d in h) / sum(1 / (d + 1e-5) for _, _, d in h) for h in (t.find_n(v.co, 4) for v in o.data.vertices)]); M.tint(o, M.mix(q.reshape(-1, 4)[:, :3], r.stain[1], w))
import bmesh
if not LIBRARY: bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); drop = [bm.faces[i] for i in gone if brow(me.polygons[i], names[i]) or K.get('beard') or not names[i].startswith('hair')]; bmesh.ops.delete(bm, geom=drop, context='FACES'); print('G open edges near the brows', sum(e.is_boundary and line is not None and min(np.linalg.norm(line * [np.sign(e.verts[0].co.x), 1, 1] - np.array(e.verts[0].co), axis=1)) < .03 for e in bm.edges)); holes = [e for e in bm.edges if e.is_boundary and line is not None and min(np.linalg.norm(line * [np.sign(e.verts[0].co.x), 1, 1] - np.array(e.verts[0].co), axis=1)) < .05]; bmesh.ops.holes_fill(bm, edges=holes, sides=60); bm.to_mesh(me); bm.free()
if ov and STYLE != '-': bpy.data.objects.remove(ov)
for i, p in enumerate(r.pieces):
    m = bpy.data.meshes.new(p.name); m.from_pydata([tuple(v) for v in p.V], [], [tuple(q) for q in p.F]); m.update(); o = bpy.data.objects.new('new_' + p.name, m); bpy.context.scene.collection.objects.link(o); m.materials.append(MATS[p.mat]); m.polygons.foreach_set('use_smooth', [True] * len(m.polygons)); m.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(p.F.uv, np.float32).ravel())
    if p.tint is not None: m.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[p.tint, np.ones(len(p.V))].astype(np.float32).ravel())
    for k in ('_FLOW', '_SWAY'):
        if k in p.attrs: m.attributes.new(k, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', p.attrs[k].astype(np.float32).ravel())
    if 'normal' in p.attrs: m.normals_split_custom_set_from_vertices([tuple(n) for n in p.attrs['normal']])
    for j, w in (p.weigh if isinstance(p.weigh, dict) else {p.weigh: np.ones(len(p.V))}).items():
        g = o.vertex_groups.new(name=j); [g.add([int(q)], float(w[q]), 'REPLACE') for q in np.flatnonzero(w > 1e-3)]
    if rig: o.parent = rig; o.modifiers.new('rig', 'ARMATURE').object = rig
    if p.moves:
        o.shape_key_add(name='Basis', from_mix=False)
        for n, d in p.moves.items(): k = o.shape_key_add(name=n, from_mix=False); k.value = 0.; k.data.foreach_set('co', (p.V + d).astype(np.float32).ravel())
if K.get('glb'):
    bpy.ops.object.select_all(action='DESELECT'); [(q.hide_set(False), q.select_set(True)) for q in [rig] + [q for q in O if q.parent == rig]]; bpy.ops.export_scene.gltf(filepath=K['glb'], export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_skins=True, export_morph=True, export_morph_normal=True, export_animations=False, export_image_format='WEBP', export_image_quality=90, export_attributes=True, export_extras=True, export_influence_nb=4)
from kit import faces
if LIBRARY and K.get('morph'):                          # the skin of a library face moves too, inside of the mouth included
    for o in [q for q in O if q.type == 'MESH' and not q.name.startswith('new_')]:
        try: f = faces.carry(head.b, FACE, o)
        except Exception as e: print('G', o.name, 'does not move:', e); continue
        o.shape_key_add(name='Basis')
        for n, m in head.shapes.items(): k = o.shape_key_add(name=n); k.slider_min = -1; k.data.foreach_set('co', (np.array([v.co for v in o.data.vertices]) + f(m)).astype(np.float32).ravel())
    print('G shapes', *head.shapes)
s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = int(K.get('samples', 14)); s.cycles.use_denoising = False; s.cycles.max_bounces = 2; s.cycles.transparent_max_bounces = 6; s.render.threads_mode = 'FIXED'; s.render.threads = 5; W = int(K.get('px', 460)); s.render.resolution_x = s.render.resolution_y = W; s.render.resolution_percentage = 100; s.render.image_settings.file_format = 'PNG'; s.render.film_transparent = False
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .53, .56, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .75; [bpy.data.objects.remove(o) for o in list(O) if o.type in ('LIGHT', 'CAMERA')]; L = O.new('L', bpy.data.lights.new('L', 'SUN')); L.data.energy = 2.8; L.data.angle = .15; s.collection.objects.link(L); c = O.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(c); s.camera = c; c.data.angle = math.radians(25)
hr = real(sv, sf, centre).hr; size = float(K.get('size', 4.6)) * hr; at = Vector((0, centre[1] - .1 * hr, centre[2] + float(K.get('up', -.25)) * hr)); d = size / 2 / math.tan(math.radians(12.5)); shots = [(v, '') for v in K.get('views', '0,45,90,135,180,225,270,315').split(',')] + [(K.get('mv', '0'), m) for m in K.get('morph', '').split(',') if m]; keys = [k for o in O if o.type == 'MESH' and o.data.shape_keys for k in o.data.shape_keys.key_blocks]; P = []
for q, m in shots:
    want = {**dict.fromkeys([], 0), **{a.split(':')[0]: float((a.split(':') + ['1'])[1]) for a in m.split('+') if a and a != 'rest'}}
    for k in keys: k.value = want.get(k.name, 0.)
    az, el = (q.split('/') + ['5'])[:2]; a, e = math.radians(float(az)), math.radians(float(el)); u = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))); c.location = at + u * d; c.rotation_euler = (-u).to_track_quat('-Z', 'Y').to_euler(); l = Vector((math.sin(a + .7), -math.cos(a + .7), .9)); L.rotation_euler = (-l).to_track_quat('-Z', 'Y').to_euler(); n = TMP + f'{HEAD}-{len(P)}.png'; s.render.filepath = n; bpy.ops.render.render(write_still=True); P += ['-label', m or q, n]
subprocess.run(['magick', 'montage', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', *P, '-tile', K.get('tile', '4x'), '-geometry', '+2+2', '-quality', '90', OUT])
