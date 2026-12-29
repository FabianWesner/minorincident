"""A quick look at an animal without Blender and without the graphics card, 10 s each: python3 clay.py SHEET.jpg NAME .. (beasts/NAME.json).
Shape, colours and parts, no fur. Beside the sheet lies NAME.joints.json for tools/filmmotion/quad/check.ts."""
import json, sys
from pathlib import Path
sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import numpy as np
from PIL import Image
from animal import body, coat, parts
np.seterr(all='ignore')


def shot(V,F,col,az,el,c,tall,size=520):
    a,e=np.radians(az),np.radians(el); d=np.array([np.sin(a)*np.cos(e),np.cos(a)*np.cos(e),np.sin(e)]); r=np.array([-np.cos(a),np.sin(a),0]) ; r=np.cross(d,[0,0,1]);r/=np.linalg.norm(r); r=-r; u=np.cross(d,r); u=u if u[2]>0 else -u
    s=size/tall; N=np.cross(V[F[:,2]]-V[F[:,0]],V[F[:,3]]-V[F[:,1]]); N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
    I=np.zeros((size,size,3))+.25; Z=np.full((size,size),-1e9)
    with np.errstate(all='ignore'):
        k=N@d>0; F=F[k];N=N[k];q=V[F]-c; L=r*.35+u*.6+d*.6; L/=np.linalg.norm(L); sh=np.clip(N@L,0,1)*.8+.15+.15*np.clip(N@u,0,1); cc=col[F].mean(1)*sh[:,None]
        for a_ in np.linspace(.0,1,6):
            for b_ in np.linspace(0,1,6):
                p=(q[:,0]*(1-a_)*(1-b_)+q[:,1]*a_*(1-b_)+q[:,2]*a_*b_+q[:,3]*(1-a_)*b_); x=((p@r)*s+size/2).astype(int); y=(size/2-(p@u)*s).astype(int); z=p@d
                ok=(x>=0)&(x<size)&(y>=0)&(y<size); x,y,z,c2=x[ok],y[ok],z[ok],cc[ok]; o=np.argsort(z); x,y,z,c2=x[o],y[o],z[o],c2[o]; g=z>=Z[y,x]; Z[y[g],x[g]]=z[g]; I[y[g],x[g]]=c2[g]
    return Image.fromarray((np.clip(I,0,1)**.8*255).astype(np.uint8))


def look(n, h=.45):
    R = json.loads((Path(__file__).parent / 'beasts' / f'{n}.json').read_text()); B = body.Beast(R); B.gear = body.take('gear', R['gear']) if R.get('gear') else []; M = B.mesh(h); K = coat.Coat(B, R['coat'], R.get('state')); C = K.color(M.open); C[M.mouth] = coat.lin('#7d2f33'); Vs, Fs, Cs = [M.V], [M.F], [C]; at = len(M.V); stuff = dict(eye='#101010', nose='#1c1517', teeth='#ffffff', tongue='#d9606a')
    L = parts.eyes(B, False) + parts.nose(B, False) + parts.teeth(B, False) + parts.tongue(B, False)
    for g in B.gear: p, m = parts.WEAR[g['kind']](B, g, False); L += p; stuff.update({k: v['color'] for k, v in m.items() if 'color' in v})
    for p in L: Vs.append(p.V); Fs.append(np.array([f if len(f) == 4 else (*f, f[2]) for f in p.F if len(f) < 5]) + at); Cs.append(K.color(p.V) if p.name.startswith('lid') else np.tile(coat.lin(stuff.get(p.mat, '#c0a035')), (len(p.V), 1))); at += len(p.V)
    return R, B, [np.concatenate(q) for q in (Vs, Fs, Cs)]


if __name__ == '__main__':
    out, *names = sys.argv[1:]; W = Image.new('RGB', (2100, 420 * len(names)))
    for y, n in enumerate(names):
        R, B, X = look(n); lo, hi = X[0].min(0), X[0].max(0); b = (lo + hi) / 2; t = max(hi - lo) * 1.1; s = 44 * B.er / 3.1
        for i, (a, e, c, q) in enumerate([(35, 10, b, t), (90, 4, b, t), (45, 36, b, t), (0, 5, B.o, s), (40, 8, B.o + [0, 4, 0], s)]): W.paste(shot(*X, a, e, c, q, 420), (i * 420, y * 420))
        k = body.take('frames', R['frame']).get('size', 1.) / 100; Path(out).with_name(n + '.joints.json').write_text(json.dumps(dict(joints={j: [float(v[0] * k), float(v[2] * k), float(v[1] * k)] for j, v in B.J.items()}, parents={a: b for a, b in body.PARENT.items() if a in B.J}, beast=R)))
    W.save(out, quality=88)
