"""Eyeball with a sunken iris behind a clear cornea, lash band with spikes, brows as raised hair shapes."""
import numpy as np
from .shape import catmull, smooth_lerp
from .face import eye_dir, on_ball


def revolve(profile, seg):
    """profile [(radius, forward)], first point on the axis -> verts (x, forward, up), faces, uv in [-1,1] (front projection)"""
    v = [(0, profile[0][1], 0)]; f = []; a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    for r, h in profile[1:]: v += [(r * np.cos(t), h, r * np.sin(t)) for t in a]
    for i in range(seg): f.append((0, 1 + i, 1 + (i + 1) % seg))
    for k in range(len(profile) - 2):
        o = 1 + k * seg
        for i in range(seg): j = (i + 1) % seg; f.append((o + i, o + seg + i, o + seg + j, o + j))
    return np.array(v), f


def eyeball(R, iris, seg=32, rings=9, back=115, bowl=True):
    """returns (eye verts, faces), (cornea verts, faces) in pixels, axis = +forward"""
    a0 = np.arcsin(iris / R); lim = R * np.cos(a0)
    prof = [(0, lim - 1.5), (iris * .4, lim - 1.45), (iris * .72, lim - 1.05), (iris * .97, lim - .25), (iris * 1.0, lim)]
    if not bowl: prof = [(R * np.sin(a), R * np.cos(a)) for a in np.linspace(0, a0, 5)]; prof[0] = (0, R)       # the engine shades depth on a plain ball
    for a in np.linspace(a0, np.radians(back), rings + 1)[1:]: prof.append((R * np.sin(a), R * np.cos(a)))
    cor = []
    for a in np.linspace(0, a0 * 1.32, 7):
        u = a / (a0 * 1.32); r = R + .12 + 1.15 * (1 - u * u) ** 1.5; cor.append((r * np.sin(a), r * np.cos(a)))
    return revolve(prof, seg), revolve(cor, seg)


def tube(center, frames_n, frames_b, hw, hh, m=8, flat=0.):
    """Closed tapered tube. center (n,3), normal/binormal (n,3), half widths along b and n."""
    n = len(center); a = np.linspace(0, 2 * np.pi, m, endpoint=False)
    v = [center[i] + frames_b[i] * hw[i] * np.cos(t) + frames_n[i] * hh[i] * np.sin(t) for i in range(n) for t in a]
    f = [(i * m + k, i * m + (k + 1) % m, (i + 1) * m + (k + 1) % m, (i + 1) * m + k) for i in range(n - 1) for k in range(m)]
    f += [tuple(range(m))[::-1], tuple(range((n - 1) * m, n * m))]
    return np.array(v), f


def merge(parts):
    V, F, o = [], [], 0
    for v, f in parts: V.append(np.asarray(v)); F += [tuple(i + o for i in q) for q in f]; o += len(v)
    return np.vstack(V), F


def lashes(E, L, n=30, m=8):
    """L: band = [(t, height px)], spikes = [(t along lid, length, sweep outward)], out = how far the band stands off."""
    c = np.array([E['x'], E['d'], E['y']]); R = E['r']; t = np.linspace(0, 1, n)
    C = catmull(E['upper'], t); yaw, pit = eye_dir(C[:, 0], C[:, 1], R); a = np.stack([yaw, pit], 1)
    tg = np.gradient(a, axis=0); tg /= np.linalg.norm(tg, axis=1, keepdims=True); nr = np.stack([-tg[:, 1], tg[:, 0]], 1)
    h = np.interp(t, *np.array(L['band']).T)
    lo = on_ball(c, *(a + nr * -.02).T, R + 1.0); hi = on_ball(c, *(a + nr * (h / R)[:, None]).T, R + 2.0 + .12 * h)
    mid = (lo + hi) / 2; B = hi - lo; hw = np.linalg.norm(B, axis=1) / 2; B /= np.maximum(2 * hw, 1e-6)[:, None]
    out = mid - c; out /= np.linalg.norm(out, axis=1, keepdims=True); out -= (out * B).sum(1)[:, None] * B
    k = np.clip((t - L.get('from', -1)) / .2, 0, 1)                          # 'from': the band runs out to nothing towards the inner corner
    i0 = max(int(np.searchsorted(k, 1e-6)) - 1, 0); s_ = slice(i0, n); parts = [tube(mid[s_], out[s_], B[s_], (hw * np.maximum(k, .1) + .12 * k + .01)[s_], ((.35 + .28 * h) * np.maximum(k, .05))[s_], m)]
    for ts, ln, sweep in L['spikes']:
        i = ts * (n - 1); at = lambda A: np.array([np.interp(i, np.arange(n), A[:, k]) for k in range(A.shape[1])])
        p0, o0, b0 = at(mid), at(out), at(B); T = np.gradient(mid, axis=0); T = at(T); T /= np.linalg.norm(T)
        d = o0 * .3 + b0 * .4 + T * sweep; d /= np.linalg.norm(d)
        u = np.linspace(0, 1, 6)[:, None]
        P = p0 + d * ln * u + b0 * ln * .45 * u ** 2
        w = (1.25 * (1 - u[:, 0]) ** .8 + .03); side = np.cross(d, b0); side /= np.linalg.norm(side)
        parts.append(tube(P, np.tile(b0, (6, 1)), np.tile(side, (6, 1)), w, w * .7, 5))
    # lower lash line, only the outer half
    C = catmull(E['lower'], t); yaw, pit = eye_dir(C[:, 0], C[:, 1], R)
    lw = np.interp(t, [0, .45, .8, 1], [0.02, .06, .22, .42]); P = on_ball(c, yaw, pit - .012, R + 1.15)
    o = P - c; o /= np.linalg.norm(o, axis=1, keepdims=True); T = np.gradient(P, axis=0); B = np.cross(T, o); B /= np.linalg.norm(B, axis=1, keepdims=True)
    k = slice(n // 3, n); parts.append(tube(P[k], o[k], B[k], lw[k], lw[k] * .6, 5))
    return merge(parts)


def brow(B, surface, n=16, m=10):
    """surface(x, y) -> (point px, normal px) on the face"""
    P = catmull(np.array(B['pts'], float), np.linspace(0, 1, n)); w = smooth_lerp(np.linspace(0, 1, n), np.linspace(0, 1, len(B['width'])), np.array(B['width'], float)) / 2
    w[0] *= .55; V, F = [], []
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); N = np.stack([T[:, 1], -T[:, 0]], 1)
    for i in range(n):
        for k in range(m):
            a = 2 * np.pi * k / m; q = P[i] + N[i] * w[i] * np.cos(a); p, nr = surface(*q)
            V.append(p + nr * (B['lift'] * np.sin(a) * (w[i] / max(w)) ** .5 - (.5 if np.sin(a) < -1e-3 else 0)))
    F = [(i * m + k, i * m + (k + 1) % m, (i + 1) * m + (k + 1) % m, (i + 1) * m + k) for i in range(n - 1) for k in range(m)]
    F += [tuple(range(m))[::-1], tuple(range((n - 1) * m, n * m))]
    return np.array(V), F
