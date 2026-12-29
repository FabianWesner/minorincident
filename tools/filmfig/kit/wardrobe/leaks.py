"""Does skin or the inside of the cloth look out at collar and shoulders? Rays from 12 sides and 4 heights, the last almost from above onto the reduced game meshes.
blender -b --factory-startup -P kit/wardrobe/leaks.py -- bodies=stout,child wear=shirt,slacks+tee,cardigan,slacks poses=rest,crouch [film]
Prints cm2 seen as `skin` (below the collar, above the chest, not the foot of the neck) and `cut` (inside of the skin, seen past its cut edge) and under the name of a piece (its inside looks out), and where the largest spot lies."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import numpy as np, bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from kit import body, base, rig
from kit.body import LAND
from kit.wardrobe import look, outfit

STEP = .003


def thin(V, F, share):
    """as the pipeline reduces a piece"""
    o = base.make_object('t', V, [tuple(map(int, f)) for f in F]); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = share; me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); V = np.array([v.co for v in me.vertices]); F = [tuple(p.vertices) for p in me.polygons]; old = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(old); bpy.data.meshes.remove(me); return V, F


def scan(b, p, W, hidden, pieces, name):
    z = b.man[:, 2]; part = b.parts; B = look.bend(p, b.co, W); F = [tuple(f) for f in b.faces if not all(hidden[i] for i in f)]
    V, G, tag = [B], F, [('skin', f) for f in F]; n = len(B)
    for q in pieces:
        k = q[0]; P, H = q[1], q[2]; w = q[4]; P2 = look.bend(p, P, w); s = outfit.budget(k)[0]
        if s < 1 and len(H) > 30: P2, H = thin(P2, H, s)
        G = G + [tuple(int(i) + n for i in f) for f in H]; V.append(P2); tag += [(k, None)] * len(H); n += len(P2)
    V = np.vstack(V); T = BVHTree.FromPolygons([Vector(v) for v in V], G); ring = B[(z > LAND['chest']) & (z < LAND['neck']) & (part['arm'] < .75) & (part['head'] < .3)]; lo, hi = ring.min(0) - .01, ring.max(0) + .01; mid = (lo + hi) / 2; r = np.linalg.norm(hi - lo) / 2; seen = {}
    for e in (0., .5, 1., 1.35):
        for a in np.arange(12) * np.pi / 6:
            d = np.array([np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)]); u = np.array([np.cos(a), np.sin(a), 0]); v = np.cross(d, u); g = np.arange(-r, r, STEP); spot = []
            for x in g:
                for y in g:
                    h, nn, i, _ = T.ray_cast(Vector(mid + u * x + v * y + d * 1.5), Vector(-d))
                    if i is None or not np.all((np.array(h) > lo) & (np.array(h) < hi)): continue
                    k, f = tag[i]
                    if k == 'skin':
                        j = list(f); low = z[j].max() < LAND['neck'] - .02 and part['head'][j].max() < .1 and part['arm'][j].max() < .9; vee = np.abs(b.man[j, 0]).max() < .085
                        if nn @ Vector(d) < 0: spot.append(('cut', h))
                        elif low and not vee: spot.append(('skin', h))
                    elif nn @ Vector(d) < 0 and any(t in k for t in ('trunk', 'yoke', 'sleeve')): spot.append((k, h))
            for kind in {t for t, _ in spot}:
                q = [h for t, h in spot if t == kind]
                if len(q) > seen.get(kind, (0,))[0]: seen[kind] = (len(q), round(np.degrees(a)), round(np.degrees(e)), [round(float(c) * 100, 1) for c in np.mean(q, 0)])
    return {k: (round(v[0] * STEP * STEP * 1e4, 1), *v[1:]) for k, v in seen.items()}


def main():
    A = look.ARGS; opt = dict(a.split('=') for a in A if '=' in a); bpy.ops.wm.read_factory_settings(use_empty=True)
    for name in opt.get('bodies', 'man-square').split(','):
        for wear in opt['wear'].split('+'):
            b, J, W, hidden, pieces, k = look.ours(name, 'film' in A, wear.split(',')); r = rig.armature(J)
            for pose in opt.get('poses', 'rest,crouch').split(','): print('LEAK', name, wear, pose, scan(b, look.poses(r, pose), W, hidden, pieces, name), flush=True)
            bpy.data.objects.remove(r)


if __name__ == '__main__': main()
