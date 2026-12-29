"""How far the edge of the lower lid stands off the eyeball, over every mood with the gaze up, level and down: blender -b --factory-startup --python-exit-code 1 -P kit/lid_gap.py -- A.glb B.glb ...
More than LIMIT and a dark crescent shows between lid and ball from close by. Left and right turn the ball only, the lids stay, so they are not played. Lids that are shut hide the place and are left out.
LIMIT is drawn between the kid of 2026-12-28, where one saw it (4.5 mm; the woman of that day 2.9), and the same two after the repair (1.8 and 1.9; the stout man 2.3, in fear, not looked at from close by)."""
import sys
import bpy
import numpy as np

LIMIT = .062          # share of the eyeball's radius: 2.4 mm on the kid's and the woman's
PEOPLE = dict(happy=('smile:1.25,open:.25,browUp:.55', .22), determined=('browDown:1.2,closed:.4,smile:-.2,sneer:.25', .24), angry=('browDown:1.3,sneer:.85,open:.3,smile:-.5', .1), effort=('browDown:1.25,sneer:1.25,open:.15,smile:-.3', .45), pain=('browDown:1.2,sneer:1,open:.55,smile:-.7', .95), scared=('fear:1.3,browUp:.8,open:.42,smile:-.8', -.35),
              surprised=('browUp:1.35,open:.95,fear:.3', -.35), sad=('fear:.9,smile:-.9,closed:.3', .38), relieved=('open:.45,browUp:1,smile:1.05', .42), roar=('open:1.3,sneer:.75,browDown:1', -.4), tired=('open:.4,fear:.45,smile:-.7', .68), yawn=('open:1.3,browUp:.8,sneer:.2', .8))


def read(s): return {n: float(v) for n, v in (p.split(':') for p in s.split(','))}


def played(s, lid, undead):
    """the weights that arrive at the model after the limits in face.ts (muscles, lids) and life/show.ts (`wide`, `blinkMid`)"""
    w = read(s); shut = max(lid, 0); g = lambda n: w.get(n, 0.); w['sneer'] = min(g('sneer'), 1.35 - .6 * g('open') if undead else 1.45 - .4 * shut); w['fear'] = min(g('fear'), 1.05); w['smile'] = max(g('smile'), -.75 + .4 * min(w['fear'], 1)); w['browDown'] = min(g('browDown'), 1 if undead else 1.2, 2 - .55 * w['sneer'] - .35 * shut)
    if undead: w['open'] = min(g('open'), .4 if g('open') < 1 else 1)
    return {n: v for n, v in (w | dict(blinkL=shut, blinkR=shut, blinkMidL=4 * shut * (1 - shut), blinkMidR=4 * shut * (1 - shut), wide=min(1, 3 * min(max(-lid, 0), .55 if undead else .3)))).items() if v}


def points(o, w):
    """rest points of one mesh plus the weighted shapes, in world space"""
    n = len(o.data.vertices); co = np.zeros(n * 3); o.data.vertices.foreach_get('co', co); K = o.data.shape_keys; out = co.copy()
    for k, v in w.items():
        if K and k in K.key_blocks: a = np.zeros(n * 3); K.key_blocks[k].data.foreach_get('co', a); out += v * (a - co)
    M = np.array(o.matrix_world); P = out.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    return P



CHILD=dict(sad=('frown:.9,fear:.6,smile:-.2',.22),tired=('frown:.5,fear:.3,open:.05',.5),pain=('browDown:.95,bare:.9,sneer:.8',.97),calm=('browUp:.35,smile:.5,open:.1',-.3))
def ball(P):
    A=np.c_[2*P,np.ones(len(P))]; x=np.linalg.lstsq(A,(P**2).sum(1),rcond=None)[0]; return x[:3],np.sqrt(x[3]+(x[:3]**2).sum())
bad = 0
for f in sys.argv[sys.argv.index('--')+1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f); M=[o for o in bpy.data.objects if o.type=='MESH']; E=[]
    for o in M:
        q=[i for i,m in enumerate(o.data.materials) if m and m.name.split('.')[0]=='eye']
        if q: v=sorted({v for p in o.data.polygons if p.material_index in q for v in p.vertices}); E.append(points(o,{})[v])
    P=np.concatenate(E); L=P[P[:,0]>0]; c,R=ball(L); r=np.linalg.norm(L-c,axis=1); c,R=ball(L[np.abs(r-R)<.03*R])
    o=max((o for o in M if o.data.shape_keys and any(m and m.name.startswith('skin') for m in o.data.materials)),key=lambda o:len(o.data.vertices)); tag=[(m.name if m else '') for m in o.data.materials]; sk=sorted({v for p in o.data.polygons if tag[p.material_index].startswith('skin') for v in p.vertices})
    A=points(o,{}); d=A-c; r=np.linalg.norm(d,axis=1)-R; names=[k.name for k in o.data.shape_keys.key_blocks][1:]
    near=np.array([v for v in sk if -.1*R<r[v]<.35*R and d[v,1]<-.15*R]); lo=near[d[near,2]<0]
    # the edge: in each slice of the lower lid the highest point that is still in front of the ball
    B=points(o,{}); edge=[]
    for x in np.linspace(-.6,.6,14)*R:
        q=lo[np.abs(d[lo,0]-x)<.07*R]; 
        if len(q): edge.append(q[np.argmax(d[q,2])])
    edge=np.unique(edge); half=points(o,dict(blinkL=.5,blinkMidL=1.) if 'blinkMidL' in names else {})[edge]-c; edge=edge[half[:,2]<-.25*R]; gap=lambda w:(np.linalg.norm(points(o,w)[edge]-c,axis=1)-R)*1000; g0=gap({}); n=f.split('/')[-1]
    T=dict(PEOPLE)|{'child '+k:v for k,v in CHILD.items()}; out=[]
    for m,(s,l) in T.items():
        for look in ('','lookDown','lookUp'):
            w={k:v for k,v in played(s,l,False).items() if k in names}; 
            if look: w[look]=1-max(l,0)
            G=gap(w)
            if l>.8: continue          # shut: nothing between lid and ball can be seen
            out.append((round(float(G.max()),2),round(float(G.min()),2),m+' '+look))
    worst=sorted(out,reverse=True)[0]; top=LIMIT*R*1000; bad += worst[0] > top; print('LIDGAP',n,'gap between lower lid and ball up to',worst[0],'mm, allowed',round(top,1),'in',worst[2],'FAIL' if worst[0] > top else 'ok'); print('LIDGAP',n,'widest',sorted(out,reverse=True)[:5],'deepest',sorted((b,a,c) for a,b,c in out)[:3])

sys.exit(1 if bad else 0)
