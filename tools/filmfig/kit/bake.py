"""Atlas and baking: film pieces -> maps of the game pieces. Every pair is moved to its own place first ("exploded"),
so a ray never hits a neighbour; occlusion is baked afterwards on the assembled figure."""
import bpy, os
import numpy as np


def islands(me, uv):
    """connected face groups in UV space -> island id per loop"""
    n = len(me.polygons); par = list(range(n))
    def f(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    lv = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', lv); key = {}; q = np.round(uv, 5)
    for p in me.polygons:
        for l in p.loop_indices:
            k = (lv[l], q[l, 0], q[l, 1]); o = key.setdefault(k, p.index)
            if o != p.index: a, b_ = f(o), f(p.index); par[a] = b_
    out = np.zeros(len(me.loops), int)
    for p in me.polygons:
        r = f(p.index)
        for l in p.loop_indices: out[l] = r
    return out


def area_scale(me, uv, sel):
    """metres per uv unit of an island (keeps texel density even)"""
    A = a = 0
    for p in sel:
        P = me.polygons[p]; A += P.area; u = uv[list(P.loop_indices)]; a += abs(np.sum(u[:, 0] * np.roll(u[:, 1], -1) - np.roll(u[:, 0], -1) * u[:, 1])) / 2
    return np.sqrt(A / max(a, 1e-12))


def pack(objs, density, size, margin=3, shared=()):
    """objs: [object]; density(object name) = relative texel density. Skyline packing without rotation, so directions
    stay (hair: v along the lock). Objects in `shared` = [(copy, original)] reuse the original's island."""
    boxes = []
    for o in objs:
        me = o.data; uv = np.zeros(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); isl = islands(me, uv); poly = {}
        for p in me.polygons: poly.setdefault(isl[p.loop_start], []).append(p.index)
        for r, ps in poly.items():
            l = np.flatnonzero(isl == r); s = area_scale(me, uv, ps) * density(o.name); u = uv[l] - uv[l].min(0); boxes.append([o, l, u * s, None])
    order = sorted(range(len(boxes)), key=lambda i: -boxes[i][2][:, 1].max()); G = 4 if size > 1024 else 2; cols = size // G; gaps = {}
    def shelf(k):                                                   # skyline: every island drops to the lowest place that is wide enough
        sky = np.zeros(cols, int); pos = {}
        for i in order:
            # large islands stand further apart: seen from a distance the smaller texture levels mixed the zombie's slipper into the stripe of his robe
            wide = boxes[i][2].max(0) * k; m = gaps[i] = margin + 5 if wide.min() > size / 40 and size > 1024 else margin; w, t = np.ceil(wide) + m + 1; n = int(np.ceil(w / G))
            if n > cols: return None
            top = np.lib.stride_tricks.sliding_window_view(sky, n).max(1); x = int(top.argmin()); y = int(top[x])
            if y + t > size: return None
            pos[i] = (x * G + m / 2, y + m / 2); sky[x:x + n] = y + int(t)
        return pos
    lo, hi = (100. if shelf(100.) else 10.), 2e4                    # a giant's far model needs less than 100 px per metre
    for _ in range(22):
        mid = np.sqrt(lo * hi)
        if shelf(mid) is None: hi = mid
        else: lo = mid
    pos = shelf(lo); out = {}
    if pos is None: raise SystemExit(f'atlas {size}: {len(boxes)} islands do not fit even at 10 px per metre')
    for i, (o, l, u, _) in enumerate(boxes): out.setdefault(o, []).append((l, (u * lo + np.array(pos[i]) + .5) / size))
    for o, L in out.items():
        uv = np.zeros((len(o.data.loops), 2))
        for l, u in L: uv[l] = u
        o.data.uv_layers.active.data.foreach_set('uv', uv.ravel())
    print(f'atlas {size}: {len(boxes)} islands, {lo / 1000:.2f} px per mm at density 1, {sum(g > margin for g in gaps.values())} with a wide gap'); return lo


def unwrap(o, angle=66):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    if not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=.0, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')


def emission_copies(kind):
    """switch every material's output to pure colour ('color') or ORM values; returns a function that restores them"""
    saved = []
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        nt = m.node_tree; p = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None); out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        if not p or not out: continue
        e = nt.nodes.new('ShaderNodeEmission'); old = out.inputs[0].links[0].from_socket
        if kind == 'color':
            s = p.inputs['Base Color']
            if s.is_linked: nt.links.new(s.links[0].from_socket, e.inputs[0])
            else: e.inputs[0].default_value = s.default_value
        else: e.inputs[0].default_value = (1, p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value, 1)
        nt.links.new(e.outputs[0], out.inputs[0]); saved.append((nt, old, out, e))
    def back():
        for nt, old, out, e in saved: nt.links.new(old, out.inputs[0]); nt.nodes.remove(e)
    return back


def image(name, size, color, fill):
    im = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False); im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'; im.generated_color = (*fill, 1); return im


def target(objs, im, mat):
    """one material with the target picture on all game pieces"""
    nt = mat.node_tree; n = nt.nodes.get('bake') or nt.nodes.new('ShaderNodeTexImage'); n.name = 'bake'; n.image = im; nt.nodes.active = n


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.hide_render = False; o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = name; return o


def gpu():
    try:
        p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
        for d in p.devices: d.use = d.type == 'METAL'
        bpy.context.scene.cycles.device = 'GPU'
    except Exception as e: print('bake on CPU', e)


def bake(kind, active, sources, samples, extrude, margin=6):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = False; gpu()
    bpy.ops.object.select_all(action='DESELECT')
    for s in sources: s.select_set(True)
    active.select_set(True); bpy.context.view_layer.objects.active = active
    bpy.ops.object.bake(type=kind, use_selected_to_active=bool(sources), cage_extrusion=extrude, max_ray_distance=extrude * 2.5, margin=margin, margin_type='EXTEND', normal_space='TANGENT', use_clear=True)


def pixels(im): a = np.zeros(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(im.size[1], im.size[0], 4)


def fill(a, ok):
    """push-pull: texels no ray reached (and the empty atlas) take the colour of their surroundings"""
    if a.shape[0] <= 2 or ok.all(): return a
    w = ok.astype(np.float32)[..., None]; h, k = a.shape[0] // 2, a.shape[1] // 2; box = lambda m: m.reshape(h, 2, k, 2, -1).sum((1, 3))
    ws = box(w); small = np.where(ws > 0, box(a * w) / np.maximum(ws, 1e-6), 0); small = fill(small, ws[..., 0] > 0)
    big = small.repeat(2, 0).repeat(2, 1); big = (big * 2 + np.roll(big, 1, 0) + np.roll(big, -1, 0) + np.roll(big, 1, 1) + np.roll(big, -1, 1)) / 6
    return np.where(ok[..., None], a, big)
