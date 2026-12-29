"""Clothes that somebody has worn: where cloth is rubbed pale (`fade`) and where dirt gathers (`dirt`), 0 to 1 per point of the film model.
`aged` puts both into a finished cloth material; how strong they show is the recipe's `wear`."""
import bpy
import numpy as np
from .. import wear as W
from .sweater import step


def ridges(P, F):
    """1 on the crest of a fold, 0 in its valley"""
    N = W.normals(P, F); E = np.array(sorted({(min(a, b), max(a, b)) for f in F for a, b in zip(f, tuple(f[1:]) + (f[0],))})); d = P[E[:, 1]] - P[E[:, 0]]; l = np.maximum(np.linalg.norm(d, axis=1), 1e-6); h = np.zeros(len(P)); n = np.zeros(len(P))
    for a, b, s in ((E[:, 0], E[:, 1], 1), (E[:, 1], E[:, 0], -1)): np.add.at(h, a, -s * (d * N[a]).sum(1) / l); np.add.at(n, a, 1)
    h /= np.maximum(n, 1); m = lambda q: (lambda t: (np.add.at(t, E[:, 0], q[E[:, 1]]), np.add.at(t, E[:, 1], q[E[:, 0]]), t / np.maximum(n, 1))[2])(np.zeros(len(P)))
    for _ in range(6): h = .5 * h + .5 * m(h)
    return step(.5 + h / (4 * h.std() + 1e-9))


def leg(s, q):
    """knees, thighs, hem, the seat; the crests of the folds first"""
    M, L = s.M, s.legs; P = q.V; k, a = M.J['shinL'], M.J['footL']; l = a[2] - k[2]; x = np.abs(P[:, 0]); front = step((P[:, 1] - k[1]) / (.45 * M.wide) + .4); r = ridges(P, q.F); hem = step((P[:, 2] - L.y1 + 16) / 14)
    knee = np.exp(-((P[:, 2] - k[2] + .05 * l) / (.34 * l)) ** 2) * front * np.exp(-((x - abs(k[0])) / (.42 * M.wide)) ** 2); thigh = .45 * front * step((P[:, 2] - L.y0 - 12) / 30) * (1 - step((P[:, 2] - k[2]) / (.4 * l))) * np.exp(-((x - abs(k[0])) / (.5 * M.wide)) ** 2); seat = .35 * (1 - front) * np.exp(-((P[:, 2] - L.c) / (.4 * M.wide)) ** 2)
    return np.clip((1.5 * knee + thigh + seat) * (.60 + .75 * r) + hem * .75, 0, 1), np.clip(step((P[:, 2] - L.y1 + .42 * l) / (.42 * l)) * (.35 + .5 * (1 - front)) + .30 * knee * (1 - r), 0, 1)


def shoe(s, q): h = -s.shoe_top; return np.zeros(len(q.V)), np.clip(1.1 * step(1 - (-q.V[:, 2]) / (.45 * h)), 0, 1) * .6


def smudges(g, P, D):
    """dirt where the cut has it: `smudges` = (angle, share of the way down, radius in chest widths, strength) on trunk or trouser leg, `grime` = (from which share on, strength) towards the hem"""
    T = g.T if hasattr(g, 'tailor') else g; w = g.M.wide; A = np.array(D.get('smudges', [(0, 0, .1, 0)]), float); C = T.at(A[:, 0], A[:, 1]); d = np.max([h * np.exp(-((P - c) ** 2).sum(1) / (r * w) ** 2) for c, r, h in zip(C, A[:, 2], A[:, 3])], 0)
    if 'grime' in D: a, h = D['grime']; d = np.maximum(d, h * np.clip((T.t(P[:, 2]) - a) / (1 - a), 0, 1) ** 1.4)
    return d


def of(s, q):
    """named values for one piece, or nothing"""
    L = getattr(s, 'legs', None); g = getattr(q, 'layer', None); D = getattr(g, 'D', {})
    if not q.host and ('smudges' in D or 'grime' in D): return dict(dirt=smudges(g, q.V, D))
    if q.rule == 'leg' and L and not q.host and len(q.V) > 60:
        if q.name[:-1] in ('hem', 'leg'): f, d = leg(s, q); return dict(fade=np.maximum(f, .8 * (q.name[:-1] == 'hem')), dirt=smudges(L, np.abs(q.V * [1, 0, 0]) + q.V * [0, 1, 1], s.legD) if 'smudges' in s.legD else d)
        return dict(fade=.35 * ridges(q.V, q.F), dirt=np.zeros(len(q.V)))
    if q.rule == 'foot' and len(q.V) > 60: return dict(zip(('fade', 'dirt'), shoe(s, q)))
    return {}


def check(s, q, size=.066, wide=.5, **_):
    """the two sets of bands of a checked cloth, 0 or 1 per point: up and down the trunk and round it; on a sleeve along the arm and round it. A whole number of checks goes round, so no seam shows. size: one repeat in metres, wide: share of it that is coloured"""
    M = s.M; w = size / M.k; P = np.asarray(q.V, float)
    if q.rule == 'sleeve':
        A = P * [1, 1, 1]; A[:, 0] = np.abs(A[:, 0]); C, T, r = M.arm(np.linspace(-.3, 2.1, 240)); run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]; i = np.concatenate([((a[:, None] - C[None]) ** 2).sum(2).argmin(1) for a in np.array_split(A, len(A) // 2000 + 1)]); d = A - C[i]; along = run[i] + (d * T[i]).sum(1); up = np.stack([-T[i][:, 2], 0 * along, T[i][:, 0]], 1); turn = np.arctan2((d * up).sum(1), d[:, 1]); girth = np.pi * 2.3 * r.mean()
    else: c, _ = M._polar(M.u(P[:, 2]), 0.); turn = np.arctan2(P[:, 0], P[:, 1] - c); along = P[:, 2]; girth = 2 * np.pi * M.wide * .92
    band = lambda t: (lambda x: np.clip((wide / 2 - x) * w / (.0022 / M.k) + .5, 0, 1))(np.abs((t + .5) % 1 - .5))          # sharp to about two millimetres
    return dict(check_a=band(turn / (2 * np.pi) * max(round(girth / w), 4)), check_b=band(along / w))


def aged(m, worn=.35, dirt=.25, soil='#5a4634', pale=1.):
    """a finished cloth: rubbed places lose colour (towards the pale fibre), broken up by noise so that no soft airbrush spot appears"""
    nt = m.node_tree; L = nt.links; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); I = p.inputs['Base Color']; src = I.links[0].from_socket if I.is_linked else None; tc = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    def node(t, **k):
        n = nt.nodes.new('ShaderNode' + t); [setattr(n, a, b) for a, b in k.items()]; return n
    def value(name, scale, amount):
        a = node('Attribute', attribute_name=name); n = node('TexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 4; L.new(tc, n.inputs['Vector']); r = node('MapRange', interpolation_type='SMOOTHSTEP'); q = node('Math', operation='MULTIPLY_ADD'); L.new(n.outputs[0], q.inputs[0]); q.inputs[1].default_value = 1.1; q.inputs[2].default_value = -.55; e = node('Math', operation='ADD'); L.new(a.outputs['Fac'], e.inputs[0]); L.new(q.outputs[0], e.inputs[1]); L.new(e.outputs[0], r.inputs[0]); r.inputs[1].default_value = .25; r.inputs[2].default_value = 1.05; r.inputs[4].default_value = amount
        k = node('Math', operation='MULTIPLY'); L.new(r.outputs[0], k.inputs[0]); g = node('MapRange'); L.new(a.outputs['Fac'], g.inputs[0]); g.inputs[2].default_value = .12; L.new(g.outputs[0], k.inputs[1]); return k.outputs[0]
    def mix(c, b, f):
        x = node('Mix', data_type='RGBA'); L.new(f, x.inputs[0]); L.new(c, x.inputs[6]) if c is not None else setattr(x.inputs[6], 'default_value', I.default_value[:]); L.new(b, x.inputs[7]) if hasattr(b, 'links') else setattr(x.inputs[7], 'default_value', b); return x.outputs[2]
    hs = node('HueSaturation'); hs.inputs['Saturation'].default_value = .62; hs.inputs['Value'].default_value = 1 + 1.3 * pale; L.new(src, hs.inputs['Color']) if src else setattr(hs.inputs['Color'], 'default_value', I.default_value[:]); from ..mat import srgb
    c = mix(src, hs.outputs[0], value('fade', 26., worn)); c = mix(c, (*srgb(soil), 1), value('dirt', 14., dirt)); L.new(c, I); return m
