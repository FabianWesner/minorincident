"""Draws the ring of skin that is kept inside long trousers at the knee further in, or a bent knee shows skin through the cloth (nadia, 29 Dec: 32 cm2 in a crouch).
The game takes the shin off there, so the ring has to stay: it is what one sees in the stump. It goes to two thirds of its width. finish.py does it in every build; a finished file and its pack
(its light versions are made from what shows at rest, the ring is not in them):
  python3 tools/filmfig/kit/knee_ring.py NAME ..  [--do]     (without --do it only tells; the files of before go to NAME/before-knee; FIGURES=folder)
On a torn knee only the covered front of the extra skin patch is pressed."""
import os, shutil, subprocess, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1])); sys.dont_write_bytecode = True
from kit.glbio import Glb

PULL = .35


def pieces(P, F):
    """number of the piece each corner belongs to; corners at one place count as one"""
    _, same = np.unique(np.round(P * 1e5).astype(int), axis=0, return_inverse=True); same = same.reshape(-1); T = same[F]; own = np.arange(same.max() + 1)
    while True:
        was = own.copy(); np.minimum.at(own, T.ravel(), np.repeat(own[T].min(1), 3)); own = own[own]
        if (own == was).all(): return own[same]


def press_patch(g, side, knee, leg, Q):
    """The cloth can bridge the bend in one chord. Recess the front of the
    retained patch, fading out up the thigh and down the shin."""
    bones = [g.names().index(j + side) for j in ('leg', 'shin')]
    cloth = []
    for _, prim, name in g.prims():
        if name.split('_')[0] not in ('cloth', 'denim', 'figure'): continue
        a = prim['attributes']
        P = g.get(a['POSITION'])
        F = g.raw(prim['indices']).reshape(-1, 3)
        share = np.isin(g.raw(a['JOINTS_0']), bones) * g.get(a['WEIGHTS_0'])
        near = (share.sum(1) > .9) & (np.abs(P[:, 1] - knee[1]) < .25 * leg)
        cloth.extend(P[F[near[F].all(1)]])
    if not cloth: return False
    A, B, C = np.asarray(cloth).transpose(1, 0, 2)
    N = np.cross(B - A, C - A)

    def covered(q, ray):
        # Cast out to twice the skin radius. A ray through the tear misses.
        with np.errstate(divide='ignore', invalid='ignore'):
            t = ((A - q) * N).sum(1) / (N @ ray)
            hit = q + t[:, None] * ray
            inside = (t > 0) & (t < 1)
            for a, b in ((A, B), (B, C), (C, A)):
                inside &= (np.cross(b - a, hit - a) * N).sum(1) >= 0
        return inside.any()

    ray = (Q - knee) * [1, 0, 1]
    t = np.maximum(0, 1 - abs(Q[:, 1] - knee[1]) / (.1 * leg)) * np.clip(ray[:, 2] / (.1 * leg), 0, 1)
    w = t * t * (3 - 2 * t) * [v > 0 and covered(q, r) for v, q, r in zip(t, Q, ray)]
    Q -= .12 * w[:, None] * ray
    return w.any()


def draw_in(g, pull=PULL):
    """-> which rings moved; a file remembers it, so nothing moves twice"""
    info = g.j['scenes'][0].setdefault('extras', {}).setdefault('figure', {}); nodes = g.j['nodes']; up = {c: i for i, o in enumerate(nodes) for c in o.get('children', [])}; moved = []
    if info.get('knee_ring'): return moved

    def place(name):
        i, p = next(i for i, o in enumerate(nodes) if o.get('name') == name), np.zeros(3)
        while i is not None: p = p + nodes[i].get('translation', [0, 0, 0]); i = up.get(i)
        return p
    for _, prim, name in list(g.prims()):
        if name != 'skin': continue
        at = prim['attributes']['POSITION']; P = g.get(at); F = g.raw(prim['indices']).reshape(-1, 3).astype(int); of = pieces(P, F)
        for side in 'LR':
            knee, leg = place('shin' + side), place('leg' + side)[1] - place('foot' + side)[1]
            for k in np.unique(of[F]):
                on = of == k; Q = P[on]
                if abs(Q[:, 0].mean() - knee[0]) > .1 * leg: continue
                height = np.abs(Q[:, 1] - knee[1]).max() / leg
                if height > .1:
                    if height < .25 and 'frayknee' in info.get('pieces', []) and press_patch(g, side, knee, leg, Q):
                        P[on] = Q
                        moved.append(side + ' patch')
                    continue
                P[on] = np.where([True, False, True], knee + (Q - knee) * (1 - pull), Q); moved.append(side)
        if moved: g.put(at, P)
    if moved: info['knee_ring'] = pull
    return moved


def main():
    do = '--do' in sys.argv; root = Path(__file__).resolve().parents[3]; home = Path(os.environ.get('FIGURES') or Path(os.environ.get('MI_PIXAR', '/Users/wesner/Workspace/mi-pixar')) / 'figures')
    for name in (a for a in sys.argv[1:] if a != '--do'):
        at = home / name; g = Glb(str(at / f'{name}.glb')); moved = draw_in(g)
        if not moved: print(f'{name}: nothing to do, no closed ring at the knee or drawn in already'); continue
        if not do: print(f'{name}: would draw in the ring', *moved); continue
        old = at / 'before-knee'; old.mkdir(exist_ok=True); [shutil.copy2(f, old / f.name) for f in [at / f'{name}.glb']]; packed = at / 'packed'
        if packed.exists(): shutil.copytree(packed, old / 'packed', dirs_exist_ok=True)
        part = at / f'{name}.part'; g.save(str(part)); os.replace(part, at / f'{name}.glb'); print(f'{name}: ring drawn in', *moved, f'; the files of before are in {old}', flush=True)
        subprocess.run(['nice', '-n', '19', 'node', '--import', 'tsx', 'tools/filmpack/pack.ts', str(packed), str(at / f'{name}.glb')], cwd=root, check=True)


if __name__ == '__main__': main()
