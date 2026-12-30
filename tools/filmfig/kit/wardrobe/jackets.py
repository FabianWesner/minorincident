"""Open jacket, worn over a shirt or hoodie, and the lab coat made from it. Trunk and sleeves are those of sweater.py with an open front; here are the
way it hangs (from chest, belly and seat straight down, never in again below them), lapels with a collar, half belt, and how it swings. Numbers: jacket.json.
It is sewn first, as the outermost garment: what lies below goes under it, and the hood of a hoodie comes out over it."""
from pathlib import Path
from types import SimpleNamespace as NS
import numpy as np
from .. import tables, wear as W
from .. import garment as G
from ..body import LAND
from ..part import Moving
from . import lower, sweater as S, tops
from .sweater import plump
from .sweater import step, follow, TAU

FILE = Path(__file__).with_name('jacket.json')
way = lambda A: (lambda l: l / l[-1])(np.r_[0, np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))])
unit = lambda A: A / np.maximum(np.linalg.norm(A, axis=-1, keepdims=True), 1e-9)


def hanging(M, D):
    """the numbers of the trunk for this body with its fall in them: below chest, belly and seat the cloth goes in again only by `fall` (side, front, back: width per height)"""
    r = S.trunk_rows(M, D); y, w, f, m, b, _ = r.T.copy(); side, front, back = D.get('fall', (.25, .06, .30)); c = float(M.z(LAND['chest'])); mid = (m - b) / (f - b)
    hip = float(M.z(LAND['crotch'] + .03)); k = D.get('fill', .5); on = (y > c) & (y < hip)                    # between chest and hip it bridges the waist by `fill`
    for q, sign in ((w, 1), (f, 1), (b, -1)): line = np.interp(y, [c, hip], [np.interp(c, y, q), np.interp(hip, y, q)]); q[on] += k * sign * np.maximum(sign * (line - q), 0)[on]
    if y[-1] > float(M.z(LAND['crotch'])):                 # and a long one hangs clear of legs that stand apart
        P = M.P[(M.b.parts['arm'] < .3) & (M.b.parts['head'] < .1)]; e = D.get('clear', .24) * M.wide
        for i in np.flatnonzero(y > float(M.z(LAND['hip']))): Q = P[np.abs(P[:, 2] - y[i]) < .25 * M.wide]; w[i] = max(w[i], np.abs(Q[:, 0]).max() + e); f[i] = max(f[i], Q[:, 1].max() + e)
        a, z = float(M.z(LAND['waist'])), float(M.z(LAND['hip']))
        for i in np.flatnonzero(y > a): Q = P[np.abs(P[:, 2] - y[i]) < .15 * M.wide]; b[i] = min(b[i], Q[:, 1].min() - e * (.3 + .55 * step((y[i] - a) / (z - a))))          # air over the seat: lying on his front, or pushed, the trousers came out below the half belt
        i = int(np.argmin(b)); on = (y > c) & (y < y[i]); b[on] += .75 * np.minimum(np.interp(y, [c, y[i]], [np.interp(c, y, b), b[i]]) - b, 0)[on]          # and the back falls straight to there
    for i in range(1, len(y)):
        if y[i] <= c: continue
        d = y[i] - y[i - 1]; w[i] = max(w[i], w[i - 1] - side * d); f[i] = max(f[i], f[i - 1] - front * d); b[i] = min(b[i], b[i - 1] + back * d)
    R = np.array(D['trunk'], float); own = M.ring(S.height(D, R[:, 0])); e = D.get('ease', 1.) * M.wide; t = M.thick; R[:, 1] = (w - own[0] - t) / e; R[:, 2] = (f - own[1] - t) / e; R[:, 3] = mid; R[:, 4] = (own[2] - t - b) / e
    return {**{k: v for k, v in D.items() if k != 'hem_clear'}, 'trunk': R.tolist(), 'waist_in': 0}


def jacket(s, D):
    s.long = (LAND[D['hem']] if isinstance(D['hem'], str) else D['hem']) < .78; S.sweater(s, {'show': 1.35 if s.long else np.pi, 'rows_up': 1.5, 'seam_up': 1.8, **hanging(s.M, D)})


def fine(s, gap):
    """the trunk as smooth as the film model's: the collar of the game model lies on it too, and its own rows are closer at the top (rows_up), else they cut 5 mm off the shoulder's curve"""
    q = np.linspace(0, 1, 180); u = np.linspace(0, 1, 200); P = np.stack([s.T.at(gap(t) + (TAU - 2 * gap(t)) * u, np.full(200, t)) for t in q]); return W.Surface(*plump.skin(P, np.tile(P.reshape(-1, 3).mean(0) * [0, 1, 1], (P.size // 3, 1)), closed=False))


def lapels(s, D):
    """collar and lapels in one strip along the opening: it folds over at the edge of the front, from `from` (share of the way down) up to the neck, and stands up behind it.
    `out`: its width in chest widths over the way from the fold's lower end (0) to the middle of the back (1); a sharp cut in it is the notch"""
    M, T, film, g = s.M, s.T, s.film, s.M.wide; a = S.gap(s.D); trunk = s.on['trunk'] if film else fine(s, a); t = np.linspace(D['from'], D.get('corner', .07), 60); b = np.linspace(a(0.) + .45, np.pi, 40)
    E = np.vstack([follow(T.at, a(t), t, .5)[0], follow(T.at, b, 0 * b, .5)[0]]); n0 = len(t)
    for _ in range(40): E[n0 - 16:n0 + 14] = .5 * E[n0 - 16:n0 + 14] + .25 * (E[n0 - 17:n0 + 13] + E[n0 - 15:n0 + 15])          # one soft turn from the front to the neck
    out = np.array(D['out'], float); u = np.unique(np.r_[np.linspace(0, 1, 150), out[:, 0]]); few = np.unique(np.r_[out[:, 0], [np.linspace(p, q, max(2, int(round((q - p) * 12)) + 1)) for p, q in zip(out[:-1, 0], out[1:, 0])][0], np.linspace(out[-2, 0], 1, 5)])
    v = way(E); E = np.stack([np.interp(u, v, E[:, k]) for k in range(3)], 1); H = [trunk.near(p) for p in E]; N = np.array([h[1] for h in H]); neck = np.array([0, float(M.J['neck'][1]), 0]); d = unit(np.gradient(E, axis=0)); B = unit(np.cross(d, N)); B *= np.sign(B[0, 0]) or 1
    behind = step((u - D['turn']) / (1 - D['turn']) / .55)[:, None]; flat = unit((E - neck) * [1, 1, 0]); B = unit(B * (1 - behind) + flat * behind); high = D.get('stand', .16) * g * behind; wide = np.interp(u, out[:, 0], out[:, 1]) * g; off, th = D.get('off', 2.6), D.get('thick', 2.6)
    F = E + high * [0, 0, -1.] + N * (s.D['edge'][1] + 1.4) * (1 - behind) + flat * behind * D.get('lean', .02) * g
    def lay(p, up):                                      # never closer to the cloth below than `up`
        h, n = trunk.near(p); e = (p - h) @ n; return p + n * max(up - e, 0) if -.35 * g < e < up else p
    O = E + B * wide[:, None]; lie = np.array([(lambda h: h[0] + h[1] * off)(trunk.near(p)) for p in O]) - O
    for _ in range(12): lie[1:-1] = .5 * lie[1:-1] + .25 * (lie[:-2] + lie[2:])          # laid down evenly; the notch keeps its corner
    O = O + lie; m = 9 if film else 3; rows = [E - flat * (behind * .20 * g + 1.) + [0, 0, .16 * g] * behind - N * 1.6 + B * .10 * g * (1 - behind), E - flat * behind * 1.5 - N * 1.6 + B * .10 * g * (1 - behind), E + (F - E) * .5 - flat * behind * 1.2 - N * .4 * (1 - behind), F]
    for i in range(1, m + 1):
        c = i / m; X = F + (O - F) * c + (N * (1 - behind) + unit(flat + [0, 0, -.8]) * behind) * (D.get('roll', 5.) * np.sin(np.pi * c ** .6) * np.clip(wide / (.3 * g), 0, 1))[:, None]; rows.append(np.array([lay(p, off) for p in X]))
    R = np.stack(rows)
    if not film: c = np.unique([int(np.argmin(np.abs(u - x))) for x in few]); R = R[:, c]; N = N[c]          # the game model takes fewer columns of the same collar: with an edge of its own, the picture of its fine twin was torn along it
    R = np.concatenate([R, R[:, -2::-1] * [-1, 1, 1]], 1); R[:, len(N) - 1, 0] = 0; k = R.shape[1]; V = R.reshape(-1, 3); F_ = [(j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i) for j in range(len(R) - 1) for i in range(k - 1)]; q = W.normals(V, F_).reshape(len(R), k, 3)[-2]; up = np.concatenate([N, N[-2::-1] * [-1, 1, 1]]); F_ = F_ if (q * up).sum() > 0 else [f[::-1] for f in F_]
    s.add('lapel', *W.thicken(V, F_, 0, th), D['mat'], 'collar' if D['from'] < .2 else 'lapel', sub=1 if film else 0); s.on['lapel'] = W.Surface(V, F_); s.fold = R[3]; s.on['fall'] = W.Surface(V[3 * k:], [tuple(i - 3 * k for i in f) for f in F_ if min(f) >= 3 * k]); s.pieces[-1].layer = s
    if film and D.get('thread'):
        q = R[-1] * .82 + R[-2] * .18; n = unit(np.array([s.on['lapel'].near(p)[1] for p in q])); s.seam(q + n * (th + .2), n, 'lapel', D['thread'], rule=s.pieces[-1].rule)
    # the binding ends where the fold begins, and nothing of the trunk looks out on the neck side of the fold. `beside`: from this angle on; on a very broad chest the front edge itself lies beyond .3 and lost a face at the foot of the lapel (alpha-suit)
    for q in s.pieces:
        if getattr(q, 'layer', None) is not s: continue
        if q.name.endswith('edge'): cut(q, q.V[:, 2] < E[0, 2] - (.03 if film else .14) * g)
        elif q.name.endswith(('trunk', 'yoke')) or (q.host or '').endswith(('trunk', 'yoke')):
            r, w = polar(s, q.V); c = radius(s, w); on = (r < c) & (np.abs(w) > np.interp(D['turn'], u, np.abs(np.arctan2(E[:, 0], E[:, 1] - neck[1])))) & (q.V[:, 2] < E[-1, 2] + .5 * g)
            if q.host: cut(q, on); continue
            q.V = q.V.copy(); q.V[on, :2] = [0, neck[1]] + (q.V[on, :2] - [0, neck[1]]) * ((c + .06 * g) / np.maximum(r, 1e-6))[on, None]; fr, fa = polar(s, s.fold); o = np.argsort(fa); high = np.interp(w, fa[o], s.fold[o, 2]); tip = ~on & (r < c - .04 * g) & (q.V[:, 2] < high) & (np.abs(w) > D.get('beside', .3)); q.V[on, 2] = np.maximum(q.V[on, 2], high[on] + (.10 + .14 * step((np.abs(w[on]) - 1.6) / .6)) * g)          # its edge lies along the fold: cut along its own faces it was jagged beside the throat
            drop(q, [on[list(f)].all() or tip[list(f)].any() for f in q.F])


def polar(s, P):
    """distance from the axis of the neck and the way round it (0 = front)"""
    d = P[:, :2] - [0, float(s.M.J['neck'][1])]; return np.linalg.norm(d, axis=1), np.arctan2(d[:, 0], d[:, 1])


def radius(g, w):
    """how far out the fold of the lapels lies there"""
    r, a = polar(g, g.fold); o = np.argsort(a); return np.interp(w, a[o], r[o])


def cut(q, off):
    """takes the faces away that have a corner in `off`"""
    if off.any(): drop(q, [off[list(f)].any() for f in q.F])


def drop(q, gone):
    """takes faces away, and the corners that only they had"""
    keep = [i for i, g in enumerate(gone) if not g]; uv = getattr(q.F, 'uv', None); G = W.Faces([tuple(q.F[i]) for i in keep])
    if uv is not None: c = np.cumsum([0] + [len(f) for f in q.F]); G.uv = np.vstack([uv[c[i]:c[i + 1]] for i in keep]) if keep else uv[:0]
    G.keep = getattr(q.F, 'keep', False); use = sorted({v for f in G for v in f}); ix = {v: i for i, v in enumerate(use)}
    for i, f in enumerate(G): G[i] = tuple(ix[v] for v in f)
    q.V, q.F = q.V[use], G
    if getattr(q, 'ids', None) is not None: q.ids = np.asarray(q.ids)[use]
    if hasattr(q, 'lay'): q.lay = q.lay[use]          # a lining takes its weights from where it lay first: the same points, or it is pulled out of the sleeves in spikes


def hood(s, D):
    """the hood of the hoodie, open in front: it ends at both edges of the opening"""
    n = len(s.pieces); S.hood(s, D); t = np.linspace(.1, .4, 9); P = follow(s.T.at, S.gap(s.D)(t), t, 0.)[0]; o = np.argsort(P[:, 2]); neck = float(s.M.J['neck'][1])
    for q in list(s.pieces[n:]):
        x = np.interp(q.V[:, 2], P[o, 2], np.abs(P[o, 0])); front = q.V[:, 1] > neck + .1 * s.M.wide; on = front & (np.abs(q.V[:, 0]) < x)
        if q.host: cut(q, on); continue
        V, F = q.V, [tuple(f) for f in q.F]; edge = {}; keep = [f for f in F if not on[list(f)].any()]
        for f in keep:
            for a, b in zip(f, f[1:] + f[:1]): edge[a] = {**edge.get(a, {}), b: 1}
        rim = {b: a for a in edge for b in edge[a] if a not in edge.get(b, {})}; caps, C = [], []          # the open ends are closed, else one looks into the cloth
        while rim:
            a0 = a = next(iter(rim)); loop = [a]
            while (a := rim.pop(a, a0)) != a0: loop.append(a)
            if len(loop) > 2 and V[loop][:, 1].mean() > neck: C.append(V[loop].mean(0)); caps += [(loop[i], loop[(i + 1) % len(loop)], len(V) + len(C) - 1) for i in range(len(loop))]
        cut(q, on)
        if C: U = np.vstack([V, C]); use = sorted({v for f in caps for v in f}); ix = {v: i for i, v in enumerate(use)}; s.add('facing', U[use], [tuple(ix[v] for v in f) for f in caps], D['mat'], 'collar')


def halfbelt(s, D):
    """a strap across the small of the back, held by two buttons"""
    a = np.linspace(np.pi - D['half'], np.pi + D['half'], 16); t = np.full(16, D['at']); P, N = follow(s.T.at, a, t, 1.); w = D['width']; s.add('halfbelt', *W.ribbon(P, N, w, 2.4, 40 if s.film else 9), D['mat'])
    for e in (1, -2): s.add('button', *G.button(P[e] + N[e] * 3., N[e], D.get('r', 3.8)), D['button'])


def seams(s, D):
    """raised seams with stitches, film model only: round the back at `yoke`, down the middle of the back, down each front"""
    if not s.film: return
    L = [(np.linspace(np.pi - 1.25, np.pi + 1.25, 60), np.full(60, D['yoke']))] if 'yoke' in D else []
    if 'middle' in D: L.append((np.full(60, np.pi), np.linspace(*D['middle'], 60)))
    for a in D.get('front', ()): L += [(np.full(60, k * a), np.linspace(*D.get('front_way', (.22, .97)), 60)) for k in (1, -1)]
    for a, t in L:
        P, N = follow(s.T.at, a, t, .8); s.add('seam', *W.tube(P, 1.1, 8, up=N, flat=.7), D['mat'], host='trunk'); b = unit(np.cross(np.gradient(P, axis=0), N))
        for k in (1, -1): s.seam(P + b * 4. * k + N * .2, N, 'trunk', D['thread'])


def hooded(s, g):
    """the hood of what is worn below comes out over the jacket"""
    for q in s.pieces:
        o = getattr(q, 'layer', None)
        if o is None or o is g or not q.name.endswith('hood') and not (q.host or '').endswith('hood'): continue
        if q.host: continue
        mm = 519 if s.film else 25; P = q.V.reshape(-1, mm, 3); n = len(P); T = g.on['trunk']; U = g.on.get('fall'); T = W.Surface(np.vstack([T.V, U.V]), list(T.F) + [tuple(i + len(T.V) for i in f) for f in U.F]) if U else T; A = NS(M=s.M, on={'trunk': T}, sleeved=getattr(g, 'sleeved', None)); old = W.Surface(q.V, q.F); new = P
        for _ in range(3): new = S.lying(A, new, np.linspace(0, 1, n), over=9., under=-4.)
        move = new - P
        for _ in range(60 if s.film else 1): move[1:-1] = .5 * move[1:-1] + .25 * (move[:-2] + move[2:]); move = .5 * move + .25 * (np.roll(move, 1, 1) + np.roll(move, -1, 1))          # soft cloth: it does not copy the edge of the collar below
        new = P + move; move = move.reshape(-1, 3); q.V = new.reshape(-1, 3); tree = S.tree(P.reshape(-1, 3))
        for k in s.pieces:                               # its stitches and cords go along
            if getattr(k, 'layer', None) is o and ((k.host or '').endswith('hood') or k.name[:-1].endswith('cord')): i = [tree.find(p)[1] for p in k.V]; k.V = k.V + move[i]
        C = q.V[::max(1, len(q.V) // 2500)]; b0 = np.linspace(-np.pi, np.pi, 49); r, w = polar(s, C); far, end = np.array([(r[a].max(initial=0), C[a, 2].max(initial=-1e4)) for b in b0 for a in [np.abs(np.angle(np.exp(1j * (w - b)))) < .09]]).T; near = .07 * s.M.wide          # what of the jacket lies inside the rim of the hood and not under it would look out of its opening
        for k in s.pieces:
            if getattr(k, 'layer', None) is not g or not (k.host or k.name).endswith(('trunk', 'yoke', 'edge', 'facing')): continue
            V = k.V; r, w = polar(s, V); off = (V[:, 2] < np.interp(w, b0, end) - near) & (np.abs(w) < 2.2) & (r < np.interp(w, b0, far) - 2 * near); i = np.flatnonzero(off)
            for b in np.array_split(i, len(i) // 2000 + 1): off[b] = ~((np.hypot(V[b, None, 0] - C[None, :, 0], V[b, None, 1] - C[None, :, 1]) < near) & (C[None, :, 2] < V[b, None, 2])).any(1)
            cut(k, off)


def collared(s, g):
    """the collar of what is worn below stays inside the fold of the lapels, and where it is wider it goes under them. Of the trunks below nothing stays on the shoulders: nobody sees it there, and it would come through"""
    deep = 4.4 if s.film else 6.; neck = np.array([0, float(s.M.J['neck'][1])]); low = float(s.M.z(LAND['chest']))
    was, moved, inner = [], [], 1.
    for q in s.pieces:
        l, n = getattr(q, 'layer', None), q.host or q.name
        if l is None or l is g: continue
        r, w = polar(s, q.V); c = radius(g, w); lies = deep + (3. if n.endswith('facing') else -.5 if q.host else 0.)
        if n.endswith(('trunk', 'yoke', 'lanyard')):
            on = (r > c + .11 * s.M.wide) & (np.abs(w) > (1.1 if n == 'lanyard' else 1.25)) & (q.V[:, 2] < low)
            if q.host or n == 'lanyard': cut(q, on); continue
            q.V = q.V.copy(); near = on & (r < c + .5 * s.M.wide); q.V[near, :2] = neck + (q.V[near, :2] - neck) * ((c + .11 * s.M.wide) / np.maximum(r, 1e-6))[near, None]; drop(q, [on[list(f)].all() for f in q.F]); continue          # its edge follows the fold too, whole faces taken away left holes beside the collar
        if not n.endswith(('collar', 'facing', '_neck')): continue
        c = c - (5. if n.endswith('facing') else 2.); m = .22 * s.M.wide; k = np.maximum(r - (c - m), 0); old = q.V; P = q.V = q.V.copy(); P[:, :2] = neck + (P[:, :2] - neck) * ((np.minimum(r, c - m) + m * (1 - np.exp(-k / m))) / np.maximum(r, 1e-6))[:, None]          # pressed together towards the fold, inside and outside of the cloth in their order
        for i in np.flatnonzero((r > c) & (np.abs(w) < 1.25)):
            h, n = g.on['fall'].near(P[i]); e = (P[i] - h) @ n
            if e > -lies and np.linalg.norm(P[i] - h) < .5 * s.M.wide: k = e + lies; P[i] = P[i] - n * (k - 1.8 * k / (k + 5.))          # both sides of the cloth keep their order
        if q.name.endswith('_neck') and not q.host:          # inside a neckband there is skin: what the tee had hidden for its wide neckline shows again
            mr, mw = polar(s, s.M.P); br, bw = polar(s, P); o = np.argsort(bw); ring = np.interp(mw, bw[o], br[o]); near = s.M.P[:, 2] < np.interp(mw, bw[o], P[o, 2]) - .02 * s.M.wide * (np.abs(mw) < 1.2) + .05 * s.M.wide * (np.abs(mw) >= 1.2)
            [h.__setitem__(near & (np.abs(mw) > .75) & (mr < radius(g, mw)), False) for L in s.lines.values() for h in L['hides']]; inner = np.where(near, 1 - (1 - step((mr - ring - .13 * s.M.wide) / (.08 * s.M.wide))) * step((np.abs(mw) - .75) / .3), 1.); [L['back'].__setitem__(k, L['back'][k] * inner) for L in s.lines.values() for k in range(len(L['back']))]
        if q.name.endswith(('collar', '_neck')) and not q.host: x = slice(None, None, max(1, len(P) // 3000)); was.append(old[x]); moved.append((P - old)[x])
    if not was: return
    was, moved = np.vstack(was), np.vstack(moved); tree = S.tree(was)
    b = s.M.b; N = b.normals() * [1, -1, -1]; r, w = polar(s, s.M.P); c = radius(g, w)
    back = np.zeros(len(s.M.P))                          # and the skin below that shirt steps back as far, or it stands in front of it
    for i in np.flatnonzero((s.M.P[:, 2] < was[:, 2].max() + .2 * s.M.wide) & (b.parts['head'] < .05) & (np.abs(w) < 1.6)): _, k, d = tree.find(s.M.P[i]); back[i] = np.linalg.norm(moved[k]) * (1 - step(d / (.3 * s.M.wide)))
    # below a garment with sleeves a shirt has lost its lining, and one looked beside its collar into the empty body: a strip of it is back, close to the skin
    on = (N[:, 2] < -.6 + .35 * step((2.1 - np.abs(w)) / .5)) & (np.abs(w) > .55) & (np.abs(w) < 2.2) & (r > (.5 + .2 * (np.abs(w) < 1.6)) * c) & (r < c + .25 * s.M.wide) & (b.parts['head'] < .05) & (s.M.P[:, 2] < low) & (inner > .5); F = [f for f in b.faces if all(on[i] for i in f)]
    own = next((q for q in s.pieces if q.name.endswith('trunk') and not q.host and getattr(q, 'layer', None) not in (None, g)), None)
    if F and own is not None:
        deep = np.max([back, *s.lines[own.line]['back']], 0); ids = sorted({i for f in F for i in f}); ix = {v: i for i, v in enumerate(ids)}; V = s.M.P[ids] + N[ids] * (.1 * s.M.thick - deep[ids])[:, None]
        s.add('lining', V, [tuple(ix[i] for i in f) for f in F], own.mat, 'skin', sub=1); q = s.pieces[-1]; q.ids = np.array(ids); q.layer, q.line = own.layer, own.line
    for q in s.pieces:                                   # the shirt goes along at its seam, or skin shows between the two
        l, n = getattr(q, 'layer', None), q.host or q.name
        if l is None or l is g or q.name == 'lining' or not n.endswith(('trunk', 'yoke')): continue
        near = np.flatnonzero((q.V[:, 2] < was[:, 2].max() + .2 * s.M.wide)); P = q.V = q.V.copy()
        for i in near: _, k, d = tree.find(P[i]); P[i] = P[i] + moved[k] * (1 - step(d / (.22 * s.M.wide)))
    if own is not None: s.lines[own.line]['back'].append(back * inner)


def legs(s, g):
    """trousers stay inside a long coat"""
    T, up = g.on['trunk'], 5.
    for q in s.pieces:
        if q.rule != 'leg': continue
        P = q.V = q.V.copy()
        for i in np.flatnonzero((P[:, 2] < g.T.y1 - 2) & (P[:, 2] > float(s.M.z(LAND['waist'])))):
            h, n = T.near(P[i]); e = (P[i] - h) @ n
            if e > -up and np.linalg.norm(P[i] - h - n * e) < 3.: P[i] = P[i] - n * (e + up)


def finish(s):
    """when all layers are sewn, before they are torn"""
    for g in getattr(s, 'tops', None) or []:
        if g.tag != 'jacket_': continue
        if not g.long:
            # The shirt shows all round under a swinging short hem. Leave its
            # lower rows intact, trimming the hidden back only above the waist.
            inner = s.tops[s.tops.index(g) + 1:]
            for q in s.pieces:
                if q.host or not q.name.endswith('trunk') or getattr(q, 'layer', None) not in inner: continue
                t = g.T.t(q.V[:, 2])
                cut(q, (q.V[:, 2] >= g.T.y0 + 22) & (q.V[:, 2] < s.M.z(LAND['waist'])) & (np.abs(polar(s, q.V)[1]) > S.gap(g.D)(t) + 1.35))
        hooded(s, g)
        if hasattr(g, 'fold'): collared(s, g)
        if g.long: legs(s, g)


def settle(s):
    """and after that: all of it that hangs moves by `weigh`"""
    for q in s.pieces:
        if getattr(getattr(q, 'layer', None), 'tag', '') == 'jacket_' and q.rule in ('trunk', 'lapel'): q.rule = 'coat'


def pocket(s, D):
    """as tops.pocket, but wholly on the front of this body: beside the open edge, however far that is from the middle"""
    x, q = D['at']; w, h = D['half']; g = s.M.wide; t = s.T.t(s.M.z(S.height(s.D, np.array([q - 1.2 * h * .3, q, q + 1.2 * h * .3])))); e = np.abs(follow(s.T.at, S.gap(s.D)(t), t, 0.)[0][:, 0]).max() / g; tops.pocket(s, {**D, 'at': [max(x, e + 1.12 * w + s.D['edge'][0] * .6 / g + .03), q]})


PIECES = dict(jacket=jacket, lapels=lapels, halfbelt=halfbelt, seams=seams, placket=tops.placket, pocket=pocket, pockets=pocket, badge=tops.badge, flaps=tops.flaps, hood=hood)


def wear(s, name='casual', **over):
    from . import Layer
    D = tables.load(FILE)[name]; own = {k: v for k, v in over.items() if k not in PIECES}; g = Layer(s, 'jacket_'); g.holes = D.pop('holes', None); g.leaf = 'lapels' in D; g.inlet = False; g.details = []; n = len(s.pieces); bare = None
    if any(k == 'sweater' and 'hood' in tables.load(S.FILE).get(d.get('cut'), {}) and d.get('hood', 0) is not None for k, d in s.outfit) and 'lapels' in D and D['lapels'].get('from', 1) < .3: bare = D.pop('lapels')['from'] - .04          # a small collar would only come through the hood that lies over it
    for k, d in D.items():
        if over.get(k, 0) is not None: PIECES[k](g, {**d, **(own if k == 'jacket' else {}), **(over.get(k) or {})}); g.details.append(k)
    if bare: z = follow(g.T.at, S.gap(g.D)(np.array([bare])), np.array([bare]), 0.)[0][0, 2]; [cut(q, q.V[:, 2] < z) for q in s.pieces[n:] if q.name.endswith('edge') or (q.host or '').endswith('edge')]          # and the binding ends below it too
    tops.settle_layers(s, g, n)
    if any(k in ('top', 'sweater') and not d.get('tuck', tables.load(tops.top.FILE if k == 'top' else S.FILE).get(d.get('cut'), {}).get('sweater', {}).get('tuck')) for k, d in s.outfit): del s.T          # trousers go by the shirt that hangs over them, not by the open jacket
    return g


# ---------------------------------------------------------------- how it moves
def weigh(s, piece, near, P):
    """a long coat goes with trunk and hip, and from the hip down like a skirt. A lapel goes over from the collar into the trunk, on broad shoulders (`lined`) also outwards: there its edge lies on the cloth that rises with the arm"""
    V = S.trunk(s, P, near)
    if piece.name.endswith('lapel'): k = step((P[:, 2] - s.M.z(LAND['shoulder'])) / (.35 * s.M.wide)); k = np.maximum(k, step((np.abs(P[:, 0]) - .5 * s.M.wide) / (.15 * s.M.wide))) if s.D.get('lined') else k; return {j: V.get(j, 0) * k + S.COLLAR.get(j, 0) * (1 - k) for j in set(V) | set(S.COLLAR)}
    if s.long: a, b = float(s.M.z(LAND['hip'] + .03)), float(s.M.z(LAND['crotch'])); k = step((P[:, 2] - a) / (b - a)); T = lower.weigh(s, P); V = {j: V.get(j, 0) * (1 - k) + T.get(j, 0) * k for j in set(V) | set(T)}
    return V


def skin(s, W_):
    """as below every top, but the thighs under a long coat stay with their legs"""
    keep = s.T.y1; s.T.y1 = min(keep, float(s.M.z(LAND['hip']))); W_ = S.skin(s, W_); s.T.y1 = keep; return W_


BODY = ['trunk', 'hood', 'waist', 'pouch', 'tee', 'yoke', 'neck', 'collar', 'strip', 'button', 'pocket', 'edge', 'facing', 'binding', 'badge', 'print', 'flapL', 'flapR', 'flapbuttonL', 'flapbuttonR', 'pocket_stud', 'frayhem', 'frayhole']
def moving(s):
    """from the waist down it swings: a ring round the body, open in front. A short one lies on belly and chest too: bent forward or on the back the hoodie else came out through its front. Both lengths need the seat between belly and thighs, or a shirt or trousers come through the back when the jacket folds"""
    T, M = s.T, s.M; on = list(dict.fromkeys(q.name for q in s.pieces if getattr(q, 'layer', None) is s and q.rule in ('trunk', 'lapel') and not q.host))
    on += list(dict.fromkeys(q.name for q in s.pieces if q.name.endswith('frayhem') and q.name[:-7] + 'trunk' in on))          # its torn threads swing with the hem they hang from: left to the rig, a third of them stayed at the hip
    # A hip-length jacket is fitted below the waist. Only its last section
    # swings free, or it rides up beyond the band of the shirt in a run.
    top = float(M.z(1.05 if s.long else .99))
    z = [float(M.m([0, 0, top + (T.y1 - 3 - top) * q])[2]) for q in ((0, .30, .64, 1.) if s.long else (0, .5, 1.))]
    # The fringe of the shirt underneath stays on it even where it touches the jacket.
    apart = [t + n for t in ('', 'top_', 'vest_') for n in BODY] + ['legL', 'legR', 'hemL', 'hemR', 'band', 'loop', 'patch', 'belt', 'buckle', 'skirt', 'skirtband', 'tie', 'tieknot']
    own = S.moving(s)
    for m in own: m.on = tuple('jacket_' + n for n in m.on)
    return own + [Moving('ring', 'skirt', 'skirtcoat', 'hip', tuple(on), dict(levels=z, columns=8, apart=apart, hits=['legL', 'legR'] + (['shinL', 'shinR', 'seat'] if s.long else ['belly', 'chest', 'seat'])))]


def more(s):
    """the seat, measured on what is worn below. Its oval lies inside the corners of the trousers: on narrow hips it counts in full, or the lying coat sank into the seat and the belt came through it (technician, crawling). On wide hips four fifths: there the coat has 1 cm of air, and a body of full size pushed it up like a swim ring (voss)"""
    hips = s.M.ring(LAND['hip'])[0] / s.M.wide          # half width of hips to chest: technician 1.13, voss 1.63
    share = float(np.clip(1 - .2 * (hips - 1.15) / .45, .8, 1))
    # A short hem also rests on the belly. A full seat would flip it up.
    if not s.long: share *= .9
    return dict(solids=[('seat', 'hip', 'torso', (), round(share, 3))])
