"""Fitting room: any outfit on any body, in poses, in clay or cloth. Rendered by Cycles on the CPU (small pictures, no shader cache).

    blender -b --factory-startup -P kit/wardrobe/look.py -- OUTPREFIX bodies=man-square,child poses=rest,up,crouch,twist views=front,side,back,34 [cloth] [size=300] [mark=yoke]"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))); sys.dont_write_bytecode = True
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; sys.argv = sys.argv[:1]
import time
from types import SimpleNamespace as NS
import bpy, numpy as np
from mathutils import Quaternion, Vector
from kit import base, body, mat, render, rig
from kit.pose import Pose
from kit import stuff, wardrobe
from kit.part import check
from kit.wardrobe import Tailor, usage

VIEWS = {'front': (0, -1, 0), 'side': (-1, 0, 0), 'back': (0, 1, 0), '34': (.75, -1, .2), 'low': (.5, -1, -.8), 'under': (.3, -1, -1.6), 'top': (.3, -1, .9)}


def clay(mats, n):
    """the colour of the cloth, paled, so that only the form speaks"""
    c = mats[n].get('color', '#9a9088'); c = mats[c]['color'] if c in mats else c; return '#' + ''.join(f'{int(int(c[i:i + 2], 16) * .62 + 82):02x}' for i in (1, 3, 5))


FIG = lambda P: np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1); BACK = lambda P: np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)


def joints(b):
    T = b.table; to = lambda p: np.asarray(p, float) * [.01, -.01, .01]; return rig.joints(b, NS(to_m=to, ARM=dict(dst=T['arm']['dst']), JOINTS=T['joints'], FACE=dict(eye=dict(x=5, d=10, y=T['joints']['head'][2]))))


def poses(r, name):
    p = Pose(r, name)
    if name == 'up':
        for s, m in (('L', 1), ('R', -1)): p.turn('clavicle' + s, z=m * 14); p.aim('arm' + s, (m * .42, 1, .12)); p.aim('foreArm' + s, (m * .12, 1, .2))
    if name == 'crouch':
        p.turn('hip', x=28); p.turn('spine', x=16); p.turn('chest', x=8); p.turn('head', x=-34)
        for s, m in (('L', 1), ('R', -1)): p.aim('leg' + s, (m * .34, -.22, 1)); p.aim('shin' + s, (m * .04, -1, -.62)); p.aim('foot' + s, (m * .15, -.52, 1)); p.aim('arm' + s, (m * .35, -.75, .7)); p.aim('foreArm' + s, (-m * .25, -.15, 1))
        p.ground('footL', 'footR')
    if name == 'twist':
        p.turn('torso', y=16); p.turn('spine', y=20, z=6); p.turn('chest', y=22); p.turn('head', y=-30); p.aim('armL', (.75, .1, -.7)); p.aim('foreArmL', (.1, -.35, -1)); p.aim('armR', (-.2, -.25, 1)); p.aim('foreArmR', (.75, .2, .7))
    return p


def bend(p, P, V):
    """linear blend skinning, like the game. P in metres, V = joint -> weights"""
    new = [k for k in V if k not in p.R]; V = {**V, 'chest': sum((V[k] for k in new), V.get('chest', 0) + np.zeros(len(P)))} if new else V      # joints that a part brings along (a backpack) hang on the chest
    Q = FIG(P); names = [k for k in V if np.max(V[k]) > 1e-4 and k in p.R]; M = np.stack([V[k] for k in names], 1); o = np.argsort(-M, 1)[:, 4:]; np.put_along_axis(M, o, 0, 1) if M.shape[1] > 4 else None; M /= np.maximum(M.sum(1, keepdims=True), 1e-9); out = np.zeros_like(Q)
    for j, k in enumerate(names): G = np.array(p.world(k).to_matrix()); out += M[:, j:j + 1] * ((Q - np.array(p.at(k))) @ G.T + np.array(p.foot(k)))
    return BACK(out)


FACES = {'man-square': 'dad', 'woman-slim': 'officer', 'woman-sturdy': 'grandma', 'stout': 'dad', 'child': 'kid', 'giant': 'alpha', 'stooped': 'zombie', 'bloated': 'heavy'}; TOPS = ('openshirt', 'workshirt', 'hoodie', 'pullover', 'cardigan', 'robe', 'tee', 'shirt')


def ours(name, film, outfit):
    """outfit = ['hoodie', 'jeans', 'sneaker']: cuts from the JSON files, through the calls of figures/SCHEMA.md"""
    b = body.load(name)
    if ours.face: from kit import faces; faces.fit(b, faces.load({'face': {'base': FACES[name]}}))      # hats and collars meet the head they will get
    M = body.Measure(b); of = {c: k for k, C in wardrobe.known().items() for c in C}; lines = [[of[c], {'cut': c, 'torn': ours.torn, 'seed': ours.seed, **({'lost': ours.lost} if of[c] == 'shoes' and ours.lost else {}), **({'slip': ours.slip} if of[c] == 'socks' else {})}] for c in outfit]; s = Tailor(M, film, lines); R = [check(wardrobe.make(k, D, s), len(b.co), film, k) for k, D in lines]
    J = joints(b); W = rig.heat_weights(b, J, (0, float(b.co[b.verts('skull'), 1].mean()), float(b.co[:, 2].max()))); hidden = np.zeros(len(b.co), bool); under = np.zeros(len(b.co)); out = []; look = {}
    for r in R: W = r.skin(W); hidden |= r.hides if r.hides is not None else False; under = np.maximum(under, r.under) if r.under is not None else under
    near = rig.Weights(b, W); b.co = b.co - b.normals() * under[:, None]
    for i, r in enumerate(R): look.update({(i, m): r.mats for m in r.mats}); out += [(q.name, q.V, q.F, (i, q.mat), q.weigh(q.V, near), q.sub, q.attrs) for q in r.pieces]
    ours.mats = look; return b, J, W, hidden, out, M.k


ours.face = True; ours.torn = 0.; ours.seed = 1; ours.lost = None; ours.slip = 0.
BELOW = ('jeans', 'slacks', 'cargo', 'shorts', 'skirt', 'plain', 'long', 'pleated', 'robe')


def dressed(b, F, shorts, bottoms=False, top=False):
    """every body wears at least shorts and a top: 0 skin, 1 trousers or shorts, 2 top"""
    z = b.man[:, 2] if hasattr(b, 'man') else b.src[:, 2]; p = b.parts; out = []
    for f in F: v = f[0]; k = p['arm'][v] < .5; out.append(0 if bottoms and z[v] < .55 else 1 if k and (.55 if shorts else .14) < z[v] < (.90 if shorts else .99) else 2 if not top and p['head'][v] < .3 and (k and .90 <= z[v] < 1.455 or not k and any(b.vsets[i] & {260} for i in f)) else 0)
    return out


def neutral(b):
    """smooth head without a face, until the figure has one"""
    w, f, r, lo, hi = np.array(b.table['head']) / 100; u, v = np.meshgrid(np.linspace(0, 2 * np.pi, 40, endpoint=False), np.linspace(.02, np.pi - .02, 24)); z = np.cos(v); s = np.sin(v) ** .78; k = 1 - .10 * np.clip(-z, 0, 1) ** 1.5
    P = np.stack([s * np.sin(u) * w * k * .98, -(f + r) / 2 - s * np.cos(u) * (f - r) / 2 * (1 - .14 * np.clip(-z, 0, 1)), (lo + hi) / 2 + z * (hi - lo) / 2], -1).reshape(-1, 3); F = [(i * 40 + j, (i + 1) * 40 + j, (i + 1) * 40 + (j + 1) % 40, i * 40 + (j + 1) % 40) for i in range(23) for j in range(40)] + [tuple(range(40)), tuple(range(920, 960))[::-1]]
    for m in (1, -1): q = P[:920] - P[:920].mean(0); q = q / np.abs(q).max(0) * [.014, .022, .032] + [m * w * 1.02, -(f + r) / 2 + .01, lo + (hi - lo) * .42]; o = len(P); P = np.vstack([P, q]); F += [tuple(o + i for i in g) for g in F[:22 * 40]]
    return P, F


def show(P, F, m, name='o'): o = base.make_object(name, P, F); o.data.materials.append(m); return o


def main():
    opt = {k: v for k, v in (a.split('=') for a in ARGS if '=' in a)}; film = 'low' not in ARGS; ours.torn, ours.seed = float(opt.get('torn', 0)), int(opt.get('seed', 1)); ours.lost = opt.get('lost'); ours.slip = float(opt.get('slip', 0)); cloth = 'cloth' in ARGS; out = ARGS[0]; bpy.ops.wm.read_factory_settings(use_empty=True); size = int(opt.get('size', 300)); views = opt.get('views', 'front,side,back,34').split(','); sc = bpy.context.scene
    render.studio(int(opt.get('samples', 14)), 'CYCLES'); sc.cycles.device = 'CPU'; sc.world.node_tree.nodes['Background'].inputs[1].default_value = .55; [bpy.data.objects.remove(o) for o in list(bpy.data.objects) if o.type == 'LIGHT']
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.data.angle = .25; sc.collection.objects.link(sun)
    MT = {}
    def paint(a):
        i, n = a if isinstance(a, tuple) else (0, a)
        if a not in MT: MT[a] = mat.make('c_' + n, clay(ours.mats[a], n) if isinstance(a, tuple) else '#9a9088', .8) if not cloth else usage.aged(stuff.make(n, ours.mats[a]), float(opt.get('worn', .35)), float(opt.get('dirt', .25))) if ours.mats[a][n]['cloth'] not in ('metal', 'brass', 'thread') else stuff.make(n, ours.mats[a])
        return MT[a]
    top = mat.make('c_top', '#d3c6b6', .8); red = mat.make('c_red', '#d02020', .8); skin = mat.make('c_skin', '#c79a7c' if cloth else '#c9b3a2', .6); suit = mat.make('c_suit', '#4a4650' if cloth else '#77736f', .8); files = []
    for name in opt.get('bodies', 'man-square').split(','):
        t = time.time(); b, J, W, hidden, pieces, k = ours(name, film, [k for k in opt.get('wear', 'hoodie').split(',') if k not in ('none', '')]); r = rig.armature(J); r.hide_render = True; print('LOOK', name, 'made in', round(time.time() - t, 1), 's', len(pieces), 'pieces', flush=True)
        F = [f for f in b.faces if not all(hidden[i] for i in f)]; NP, NF = neutral(b) if b.table.get('neutral') and not ours.face else (None, None); F = [f for f in F if not any(b.parts['head'][i] > .5 or b.man[i, 2] > body.LAND['neck'] and b.co[i, 1] < NP[:, 1].mean() - .3 * np.ptp(NP[:, 1]) for i in f)] if NP is not None else F
        for pose in opt.get('poses', 'rest').split(','):
            p = poses(r, pose); new = [show(bend(p, b.co, W), F, skin)]; o = new[0]; o.data.materials.append(suit); o.data.materials.append(top); o.data.polygons.foreach_set('material_index', dressed(b, F, opt.get('wear') == 'none', any(k in opt.get('wear', '') for k in BELOW), any(k in opt.get('wear', 'hoodie') for k in TOPS))); new += [show(bend(p, NP, {'head': np.ones(len(NP))}), NF, skin)] if NP is not None else []; m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 2
            for n, P, G, a, V, sub, at in pieces:
                q = show(bend(p, P, V), G, red if n == opt.get('mark') else paint(a), n); new.append(q); [q.data.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', x) for k, x in at.items()]
                if sub: m = q.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = sub
            box = np.vstack([np.array([v.co for v in q.data.vertices]) for q in new[:1]] + [BACK(FIG(np.array([[0, 0, 0]])))]); lo, hi = box.min(0), box.max(0); mid = (lo + hi) / 2; tall = float(opt['zoom']) * k * 839 if 'zoom' in opt else (hi - lo).max() * 1.06
            if 'zoom' in opt: mid = np.array([v.co for q in new[1:] if q.name.split('.')[0] in opt.get('on', 'trunk').split(',') for v in q.data.vertices]).mean(0) + np.array([0, 0, float(opt.get('up', 0))]) * k * 839
            for v in views:
                d = Vector(VIEWS[v]); sun.rotation_euler = (Vector((d.x, d.y, 0)).normalized() * 1. + Vector((-d.y, d.x, 0)) * -.7 + Vector((0, 0, 1.))).to_track_quat('Z', 'Y').to_euler(); f = f'{out}_{name}_{pose}_{v}.png'; render.ortho(f, mid, d, tall, (size, size), False); files.append(f)
            for q in new: me = q.data; bpy.data.objects.remove(q); bpy.data.meshes.remove(me)
        bpy.data.objects.remove(r)
    print('FILES', ' '.join(files))


if __name__ == '__main__': main()
