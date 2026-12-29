"""The strand sheet: one set of maps for the hair and beards of ALL figures. Several thousand strands (curves with a round section, in clumps
inside clumps) are laid out on flat panels and baked to colour + alpha, normal, occlusion, roughness. python3 kit/groom_sheet.py OUT_DIR
A panel runs from the root (v = 0) to the tip (v = 1). Grey only: the hair colour comes from the vertices."""
import sys, numpy as np

N = 2048
# name: (x0, x1, v0, v1) as shares of the sheet
PANELS = {**{f'lock{i}': (i / 8, (i + 1) / 8, 0., 1.) for i in range(6)}, **{f'tuft{i}': (.75 + (i % 3) / 16, .75 + (i % 3 + 1) / 16, i // 3 / 4, (i // 3 + 1) / 4) for i in range(12)}, **{f'fly{i}': (15 / 16 + i / 48, 15 / 16 + (i + 1) / 48, 0., 1.) for i in range(3)}}


def blur(a, r):
    """box blur, twice"""
    for _ in range(2):
        for ax in (0, 1): p = np.concatenate([np.repeat(a.take([0], ax), r + 1, ax), a, np.repeat(a.take([-1], ax), r, ax)], ax); c = np.cumsum(p, ax, dtype=np.float64); n = p.shape[ax]; a = ((c.take(range(2 * r + 1, n), ax) - c.take(range(0, n - 2 * r - 1), ax)) / (2 * r + 1)).astype(np.float32)
    return a


def strands(rng, kind, W, H):
    """yields (x centre per row, half width per row, height per row, tone, gloss, alive rows)"""
    v = np.linspace(0, 1, H); S = lambda a, f, p: a * np.sin(6.283 * (f * v + p))
    if kind == 'lock':
        m = 7; cx = np.sort(rng.uniform(-.80, .80, m)); cw = rng.uniform(.16, .30, m); path = [c * (1 - .10 * v ** 2) + S(rng.uniform(.03, .08), rng.uniform(.5, 1.1), rng.random()) for c in cx]; top = rng.uniform(.0, 1., m); ends = rng.uniform(.975, 1.01, m)
        for n, r, zz, sp in ((170, 4.6, 0., 1.5), (320, 3.0, 4., 1.1), (560, 1.9, 7., 1.), (90, 1.4, 10., 1.2)):
            for _ in range(n):
                k = rng.integers(m); o = rng.normal(0, .55) * cw[k] * sp; e = min(ends[k] * rng.uniform(.97, 1.02) - .015 * abs(o), 1.) if rng.random() > .1 else rng.uniform(.75, .97); x = path[k] + o * (1 - .25 * np.clip(v / e, 0, 1) ** 2.2) + S(rng.uniform(.0, .018), rng.uniform(1, 3), rng.random()); x = np.clip(x, -.985, .985)
                u = o / cw[k]; z = zz + 14 * np.sqrt(np.clip(1 - x ** 2, 0, 1)) + (9 + 9 * top[k]) * (1 - np.clip(abs(u), 0, 1.4) ** 2) + rng.uniform(-2, 2); yield x, r * np.clip((e - v) / .07, 0, 1) ** .6, z, rng.normal(0, 1), rng.normal(0, 1), v < e
    else:
        n, r, sp, conv = (46, 2.7, .62, .55) if kind == 'tuft' else (9, 2.2, .55, .3); H_ = H
        for i in range(n):
            o = rng.uniform(-1, 1) * sp; e = rng.uniform(.62, 1.) * (1 - .22 * abs(o)); bend = rng.uniform(-.10, .10); x = o * (1 - conv * np.clip(v / e, 0, 1) ** 1.5) + bend * v ** 2 + S(.02, rng.uniform(.4, 1.2), rng.random()); yield np.clip(x, -.96, .96), r * np.clip((e - v) / .45, 0, 1) ** .7, 12 * np.sqrt(np.clip(1 - x ** 2, 0, 1)) + rng.uniform(0, 14), rng.normal(0, 1), rng.normal(0, 1), v < e


def bake(seed=4):
    rng = np.random.default_rng(seed); C = np.full((N, N), .8, np.float32); A = np.zeros((N, N), np.float32); NM = np.zeros((N, N, 3), np.float32); NM[..., 2] = 1; OC = np.ones((N, N), np.float32); RG = np.full((N, N), .5, np.float32); count = 0
    for name, (x0, x1, v0, v1) in PANELS.items():
        ss = 2; W, H = int(round((x1 - x0) * N)) * ss, int(round((v1 - v0) * N)); Z = np.full((H, W), -30., np.float32); T = np.zeros((H, W), np.float32); G = np.zeros((H, W), np.float32); rows = np.arange(H)
        for x, r, z, t, g, on in strands(rng, name.rstrip('0123456789'), W, H):
            count += 1; c = (x * .5 + .5) * W; r = np.maximum(r * ss, .01)
            for d in range(-int(r.max()) - 1, int(r.max()) + 2):
                q = np.round(c).astype(int) + d; u = (q - c) / r; ok = on & (np.abs(u) < 1) & (q >= 0) & (q < W); i = rows[ok]; j = q[ok]; h = z[ok] + r[ok] / ss * 1.1 * np.sqrt(1 - u[ok] ** 2); w = h > Z[i, j]; Z[i[w], j[w]] = h[w]; T[i[w], j[w]] = t; G[i[w], j[w]] = g
        a = (Z > -29).astype(np.float32); f = np.where(a > 0, Z, 0); f = np.where(a > 0, f, blur(f, 6) / np.maximum(blur(a, 6), .05)); gx = np.gradient(blur(f, 1), axis=1) * ss * .42; gy = np.gradient(blur(f, 1), axis=0) * .55; big = blur(f, 14); mid = blur(f, 5)
        occ = np.clip(1 - .055 * np.maximum(mid - f, 0) - .022 * np.maximum(big - f, 0), .25, 1); down = lambda m: m.reshape(H, W // ss, ss).mean(2) if m.ndim == 2 else m.reshape(H, W // ss, ss, 3).mean(2)
        n = np.stack([-gx, -gy, np.ones_like(gx)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True); i0, j0 = int(v0 * N), int(round(x0 * N)); sl = np.s_[i0:i0 + H, j0:j0 + W // ss]
        C[sl] = down(np.clip(.80 + .042 * T, .55, 1.) * (.70 + .30 * occ)); A[sl] = down(a); NM[sl] = down(n); OC[sl] = down(occ); RG[sl] = np.clip(down(.46 + .05 * G + .22 * (1 - occ)), .25, .85)
        cv = A[sl] > .4; k = C[sl]; m = blur(np.where(cv, k, 0), 5) / np.maximum(blur(cv.astype(np.float32), 5), .02); C[sl] = np.where(cv, k, np.clip(m, .4, 1))       # no dark fringe round the strands
    NM /= np.linalg.norm(NM, axis=2, keepdims=True); return dict(color=np.dstack([C, C, C, A]), normal=NM * .5 + .5, orm=np.dstack([OC, RG, np.zeros_like(OC)])), count


if __name__ == '__main__':
    from PIL import Image
    M, n = bake(); out = sys.argv[1]
    for k, m in M.items(): im = Image.fromarray((np.clip(m[::-1], 0, 1) * 255 + .5).astype(np.uint8)); im = im.resize((N // 2, N // 2), Image.LANCZOS) if k == 'orm' else im; im.save(f'{out}/groom_{k}.png')
    print(n, 'strands baked')
