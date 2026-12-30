"""The shared library behind the calls of figures/SCHEMA.md, section 3: bodies, faces, wardrobe, hair. Holds what one figure needs between them."""
import numpy as np
from types import SimpleNamespace as NS
from . import body, faces, forge, groom_part, hands, recipe, rig, wardrobe
from .wardrobe.shoes import unshod
from .part import Result

HATS = {'cap', 'hat'}                       # garments the hair has to go under


class Parts:
    density = dict(body=.95, face=2.1); skin_share = 1.

    def __init__(self, R):
        self.R = R; self.T = faces.load(R)
        if 'infected' in R and not R['infected'].get('born'): from . import infect; self.T.colors = infect.sicken(self.T.colors, R['infected'])
        recipe.known(f'{R["name"]}, outfit', {p for p, _ in R['outfit']}, wardrobe.known())

    def body(self, film):
        b = body.load(self.R['body']['base'], self.R['body'].get('sink', 0.), self.R['body'].get('shape')); b.table = {**b.table, **{k: self.R['body'][k] for k in ('shoe',) if k in self.R['body']}}; [body.bare_foot(b, k) for p, D in self.R['outfit'] if p == 'shoes' for k in ((1, -1) if D.get('cut') == 'sandal' else unshod(D))]; faces.fit(b, self.T); return b          # the recipe's shoe wins over the body's

    def face(self, b, film):
        r = faces.make(b, self.T, film); self.eyes = r.notes['eyes']
        if 'infected' in self.R: from . import infect; infect.eye(r.mats['eye'], self.R['infected'])
        return r
    def nails(self, b, film): return Result() if any(p == 'gloves' for p, _ in self.R['outfit']) else hands.nails(b, film, self.T.colors, float(self.R['infected'].get('amount', .6)) if 'infected' in self.R else 0.)
    def skin(self, b):
        s = faces.skin(b, self.T)
        if 'infected' in self.R and not self.R['infected'].get('born'): from . import infect; s['tint'] = infect.paint(b.co, s['tint'], self.eyes, self.R['infected'], infect.covered(b), infect.places(b))
        if self.R.get('infected', {}).get('born'): from . import infect; s = infect.hide(b, s, self.R['infected'], self.eyes)
        return s
    def dress(self, o, b, film): faces.dress(o, b, self.T, film)
    def weights(self, b, W): return faces.weights(b, W)
    def carry(self, b, o): return faces.carry(b, self.T, o)
    def shapes(self, b): self.S = faces.shapes(b, self.T); return self.S

    def outfit(self, b, film):
        """one tailor for the whole outfit; the weights ask the tailor of the game pass"""
        L = list(self.R['outfit']); t = wardrobe.Tailor(body.Measure(b), film, L); out = [(p, wardrobe.make(p, D, t)) for p, D in L]
        if not film: self.tailor, self.worn = t, out
        return out

    def near(self, n): self.tailor.near = n

    def joints(self, b):
        T = b.table; to = lambda p: np.asarray(p, float) * [.01, -.01, .01]; J = rig.joints(b, NS(to_m=to, ARM=dict(dst=T['arm']['dst']), JOINTS=T['joints'], FACE=dict(eye=dict(x=0, d=0, y=0)))); J.update({k: np.asarray(c, float) for k, (c, _) in self.eyes.items()}); return J

    def head(self, b, g):
        man = getattr(b, 'man', b.src); on = np.array([bool(s & forge.HEAD) for s in b.vsets]) & (man[:, 2] > 1.44); F = [f for f in b.faces if all(on[i] for i in f)]; use = np.unique([i for f in F for i in f]); new = {v: i for i, v in enumerate(use)}
        names = {p.name for w, r in self.worn for p in r.pieces if not p.host and (w in HATS or w == 'outfit' and p.name.startswith('cap_'))}; import bpy; of = lambda n: bpy.data.objects.get('G_' + n) if n in names else None; edge, strap = of('hat_edge') or of('hat_cuff'), of('hat_strap'); hat = [bpy.data.objects['G_' + n] for n in sorted(names - {'hat_strap'})]
        L, R_ = (np.asarray(self.eyes[k][0], float) for k in ('eyeL', 'eyeR')); sk = b.co[b.verts('skull')]
        return dict(V=b.co[use], F=[tuple(new[i] for i in f) for f in F], ids=use, T=self.T, eyes=dict(eyeL=L, eyeR=R_), centre=(sk.max(0) + sk.min(0)) / 2, brow_line=faces.brow_line(b, self.T), brow_moves=faces.brow_moves(b, self.T), marks=faces.marks(b, self.T), hat=forge.soup(hat) if hat else None, held=forge.soup(hat) if hat and wardrobe.open_hats(self.R['outfit']) else None, rim=forge.soup([edge])[0] if edge else None, strap=forge.soup([strap]) if strap else None)

    def hair(self, head): return groom_part.make(head, groom_part.load(self.R))

    def outline(self, R):
        d = {w: r.outline for w, r in R if r.outline}; first = lambda names: next((d[n] for n in names if n in d), '')
        return [self.R['body']['base'], first(('cap', 'hat')) or d.get('hair', ''), first(('vest', 'sweater', 'top')), first(('skirt', 'shorts', 'trousers'))]
