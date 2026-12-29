"""Pictures of library faces without a whole figure: blender -b --factory-startup -P kit/face_look.py -- OUTPREFIX base=kid[+skin][+eyes] body=child [set=jaw:.3,age:.5] [head=29 eye=8.4]
shapes=rest,smile,fear views=front,34,side [clay] [size=420] [zoom=1] [close=mouth|eye]. Every body is painted with a shirt; brows and hair are plain stand-ins for the hair job. Cycles on the CPU, small."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); sys.dont_write_bytecode = True
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; sys.argv = sys.argv[:1]
import time, bpy, numpy as np
from kit import base, body, faces, face_parts, face_shapes as FS, mat as M, render as R, wear

VIEW = dict(front=(0, -1, 0), side=(-1, 0, 0), back=(0, 1, 0), low=(.25, -1, -.45)); VIEW['34'] = (.75, -1, .06); VIEW['other'] = (-.7, -1, .1)
EXTRA, MOVED = {}, {}; MIX = dict(happy='smile*1.1+open*.6+browUp*.45', afraid='fear*1.15+browUp*.35+open*.22+wide*.5', angry='browDown*1.2+press*.8', bared='browDown*1+bare*1', sad='fear*.6+frown*.6', dead='slack*1', shut='blinkL*1+blinkR*1')


def show(name, V, F, m, sub=0, uv=None, tint=None):
    o = base.make_object(name, V, F, uv); o.data.materials.append(m)
    if tint is not None: M.tint(o, tint)
    if sub: q = o.modifiers.new('s', 'SUBSURF'); q.levels = q.render_levels = sub
    return o


def hair(b, F, tone):
    """a stand-in: a close cap of hair, so nobody is bald"""
    px = faces.to_px(F, b.co); s = b.surf; u = F.grain / 200; a = np.arctan2(np.abs(px[:, 0]), px[:, 1] - 0); lim = np.interp(a, [0, .5, .95, 1.25, 1.6, 2.2, 3.2], [30, 31, 35, 44, 50, 80, 84]) * F.grain / 100; skull = np.array([v <= {44, 6} for v in b.vsets]); up = np.clip((lim - px[:, 2]) / (9 * u), 0, 1)
    ff = [f for f in b.faces if all(skull[i] and up[i] > 0 for i in f)]; use = sorted({i for f in ff for i in f}); ix = {v: i for i, v in enumerate(use)}; n = b.normals(); w = .5 + .5 * np.sin(a * 23 + 2.2 * np.sin(px[:, 2] * .09 / u)); return b.co[use] + n[use] * ((-.8 + (7.4 + 1.4 * w[use]) * up[use] ** .6) * u * F.K)[:, None], [tuple(ix[i] for i in f) for f in ff]


def groom(c, F, opt):
    """hair, brows and beard of the hair library (style= tones= beard= brows=), standing still"""
    from types import SimpleNamespace as NS
    from kit import forge, groom as G, groom_part
    on = np.array([bool(s & forge.HEAD) for s in c.vsets]) & (c.man[:, 2] > 1.44); Q = [f for f in c.faces if all(on[i] for i in f)]; use = np.unique([i for f in Q for i in f]); new = {v: i for i, v in enumerate(use)}; sk = c.co[c.verts('skull')]; e = F.FACE['eye']
    head = NS(b=c, F=[tuple(new[i] for i in f) for f in Q], V=c.co[use], ids=use, eyes=tuple(faces.to_m(F, np.array([s * e['x'], e['d'], e['y']], float)) for s in (1, -1)), centre=(sk.max(0) + sk.min(0)) / 2, brow_line=faces.brow_line(c, F), brow_moves=lambda P: {}, marks=faces.marks(c, F), hat=None, shapes={}, around=(c.co, [tuple(f) for f in c.faces]))
    r = groom_part.make(head, groom_part.load({k: opt[k] for k in ('style', 'beard', 'brows', 'tones') if k in opt})); sheet = os.environ.get('MI_PIXAR', '/Users/wesner/Workspace/mi-pixar') + '/resident/groom/sheet'; mats = dict(solid=G.material(sheet, 'hair_solid', False), rim=G.material(sheet, 'hair_rim'), tie=M.make('tie', '#8a2f2a', .7))
    for p in r.pieces:
        o = show('groom', p.V, p.F, mats[p.mat], uv=getattr(p.F, 'uv', None))
        if p.tint is not None: o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[p.tint, np.ones(len(p.V))].astype(np.float32).ravel())
        if '_FLOW' in p.attrs: o.data.attributes.new('_FLOW', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', p.attrs['_FLOW'].astype(np.float32).ravel())
        if 'normal' in p.attrs: o.data.normals_split_custom_set_from_vertices([tuple(n) for n in p.attrs['normal']])
    return r


def build(recipe, bodyname, shape, opt):
    F = faces.load(recipe); b = body.load(bodyname); b.rough = b.co.copy(); faces.place(F, b); T0 = F.FACE; W = F.BROW; note = ''
    mix = shape if '*' in shape else None; shape = 'rest' if mix else shape
    if shape != 'rest': W = FS.brow(W, shape, T0); F.shown = FS.variant(T0, shape)
    c = faces.solve(F, b, getattr(F, 'shown', None)); c.name = bodyname; px = faces.to_px(F, c.co); g = F.grain / 100; sk = faces.skin(c, F)['tint']; z = b.man[:, 2]; cloth = np.clip((1.472 - z - .020 * np.clip((-b.man[:, 1]) / .06, -1, 1)) / .008, 0, 1) * (b.parts['head'] < .4); sk = M.mix(sk, opt.get('shirt', '#5f7f8c'), cloth)
    styled = groom(c, F, opt) if 'style' in opt else None
    if styled and styled.stain is not None: sk = M.mix(sk, styled.stain[1], np.clip(styled.stain[0], 0, 1))
    o = show('body', c.co, c.faces, M.make('skin', rough=F.colors.get('rough', .55), sss=.25, spec=.4), uv=c.uv, tint=sk); o.data.attributes.new('bid', 'INT', 'POINT').data.foreach_set('value', np.arange(len(c.co)))
    if mix:
        key = str((recipe, bodyname)); F.moved = MOVED.get(key)                                                                             # the subdivision itself hands the moves to the fine skin
        b.co, b.surf, b.pw = c.co, c.surf, c.pw; go_ = sum(v * faces.moved(b, F)[0][k] for k, v in weights_of(mix)); o.data.attributes.new('go', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', go_.astype(np.float32).ravel()); MOVED[key] = F.moved
    if 'cage' not in ARGS: faces.dress(o, c, F, True)
    T = getattr(F, 'shown', T0); wear.LOW = False; P = faces.pieces(F, T, False); im = M.iris_image(iris=T['iris'] / T['eye']['r'], colors=F.eyes['colors'], pupil=F.eyes.get('pupil', T['pupil']), white=F.eyes.get('white', '#f3efec')); eye = M.make('eye', rough=.12, image=im); lash = M.make('lash', F.colors.get('lash', '#1a0f0c'), .5); teeth = M.make('teeth', F.teeth_color, .3); tongue = M.make('tongue', '#b5544c', .4); tone = opt.get('hair', F.colors.get('brow', '#3a2418')); browm = M.make('brow', tone, .8)
    for s in (1, -1):
        V, Q, uv = face_parts.eyeball(T0, T0['iris'], s); show('eye', faces.to_m(F, V), Q, eye, uv=uv); V, Q = P['lash']; show('lash', faces.to_m(F, V * [s, 1, 1]), Q if s > 0 else [f[::-1] for f in Q], lash)
        if styled: continue
        V, Q = face_parts.brow(c.surf, dict(W, pts=W['pts'] if s > 0 else W.get('pts_r', W['pts']), strokes=int(W.get('strokes', 42)))); show('brow', faces.to_m(F, V * [s, 1, 1]), Q, browm)
    for n in ('teethU', 'teethD', 'tongue'): V, Q = P[n]; q = show(n, faces.to_m(F, V), Q, tongue if n == 'tongue' else teeth, int(n == 'tongue')); import bmesh; bm = bmesh.new(); bm.from_mesh(q.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(q.data); bm.free()
    if mix: play(b, c, F, o, mix, len(P))
    if 'bald' not in ARGS and not styled: show('hair', *hair(c, F, tone), M.make('hair', tone, .55), 2)
    if 'bun' in ARGS: q = M.make('bun', tone, .55); bpy.ops.mesh.primitive_uv_sphere_add(radius=13 * F.K * g, location=faces.to_m(F, np.array([0, -44 * g, 22 * g]))); bpy.context.object.data.materials.append(q)
    return c, F, T


def weights_of(mix): return [(k, float(v)) for k, v in (t.split('*') for t in mix.split('+'))]


def play(b, c, F, o, mix, n):
    """the shapes as the game adds them up. smile*1+open*.5"""
    _, piece, _ = faces.moved(b, F); go = faces.brow_moves(b, F); D = np.zeros(len(o.data.vertices) * 3); o.data.attributes['go'].data.foreach_get('vector', D)
    def push(q, D): P = np.zeros(len(q.data.vertices) * 3); q.data.vertices.foreach_get('co', P); q.data.vertices.foreach_set('co', (P.reshape(-1, 3) + D).ravel()); q.data.update()
    pts = lambda q: (lambda P: (q.data.vertices.foreach_get('co', P), P.reshape(-1, 3))[1])(np.zeros(len(q.data.vertices) * 3)); W = weights_of(mix); push(o, D.reshape(-1, 3))
    for q in list(bpy.data.objects):
        k = q.name.split('.')[0]
        if k == 'brow': D = go(pts(q)); push(q, sum(v * D[k_] for k_, v in W if k_ in D))
        if k in ('teethU', 'teethD', 'tongue', 'lash'): k = k if k != 'lash' else 'lash' + ('L' if pts(q)[:, 0].mean() > 0 else 'R'); A = faces.to_m(F, faces.pieces(F, F.FACE, True)[k[:4] if k.startswith('lash') else k][0] * ([-1, 1, 1] if k == 'lashR' else 1)); i = np.argmin(((pts(q)[:, None] - A[None]) ** 2).sum(2), 1); push(q, sum(v * piece[k].get(k_, 0) for k_, v in W)[i] if any(k_ in piece[k] for k_, v in W) else 0)


def main():
    opt = dict(a.split('=', 1) for a in ARGS if '=' in a); out = ARGS[0]; size = int(opt.get('size', 420)); files = []; sets = {k: float(v) for k, v in (q.split(':') for q in opt.get('set', '').split(',') if q)}
    ready = {k: opt[k] for k in opt}
    for who in opt.get('preset', opt.get('base', 'dad')).split(','):
        if 'preset' in opt:                                                                     # one of the people saved in faces.json, with hair
            q = faces.LIB()['people'][who]; opt = dict(ready); opt.update({k: v for k, v in dict(q['hair'], body=q['body']['base'], shirt=q.get('shirt', '#5f7f8c')).items()}); full = dict(face=q['face'], body={k: v for k, v in q['body'].items() if k != 'base'})
        else: full = None
        n, *more = who.split('+') if not full else [who]; rec = dict(base=n, set=sets); [rec.__setitem__('skin' if m in faces.known()['skins'] else 'eyes' if m in faces.known()['eyes'] else 'teeth', m) for m in more]; full = full or dict(face=rec, body={k: float(opt[k]) for k in ('head', 'eye') if k in opt})
        for sh in opt.get('shapes', 'rest').split(','):
            t = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); s = EXTRA.get(sh, sh); s = MIX.get(sh, s); b, F, T = build(full, opt.get('body', 'man-square'), s, opt); k = F.K * F.grain / 100
            if 'clay' in ARGS: R.clay(); q = bpy.context.scene.display.shading; q.show_cavity = False; q.color_type = 'SINGLE'; q.single_color = (.8, .8, .8)
            else:
                R.studio(int(opt.get('samples', 20)), 'CYCLES'); bpy.context.scene.cycles.device = 'CPU'; z = float(b.co[:, 2].max()) / 1.45                     # the lights stand as for the heroine
                for l in bpy.data.objects:
                    if l.type == 'LIGHT': l.location *= z; l.data.size *= z; l.data.energy *= z * z
            mid = faces.to_m(F, np.array([0, 2 * F.grain / 100, 56 * F.grain / 100])); tall = 118 * k
            if 'close' in opt: E, m = T['eye'], T['mouth']; mid = faces.to_m(F, np.array([0 if opt['close'] == 'mouth' else E['x'], E['d'], m['y'] + m.get('open', 0) / 2 if opt['close'] == 'mouth' else E['y']])); tall = (44 if opt['close'] == 'mouth' else 34) * k
            for v in opt.get('views', 'front,34,side').split(','): f = f'{out}_{n}_{sh.split('*')[0]}_{v}.png'; R.ortho(f, mid, VIEW[v], tall / float(opt.get('zoom', 1)), (size, size), False); files.append(f)
            print('FACE', n, sh, 'K', round(F.K * 1000, 3), 'mm, head', round(float(np.ptp(b.co[b.verts('ear', 'skull'), 0])) * 100, 1), 'cm, eye', round(F.FACE['eye']['r'] * F.K * 200, 2), 'cm, miss', round(float(b.surf.fit.max()), 2), 's', round(time.time() - t, 1), flush=True)
    print('FILES', ' '.join(files))


if __name__ == '__main__': main()
