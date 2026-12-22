import numpy as np,json
from legs import ears,legs,muzzle
from rig import parts
def pelvis(w,p):
    """the scan rides on one trunk bone. Hand the loin and rump to the pelvis, so the spine bends and the hind legs stay in it"""
    w=w.copy();a=np.clip((-.07-p[:,0])/.20,0,1);a=a*a*(3-2*a)
    b,h=parts.index('body'),parts.index('hip');w[:,h]+=w[:,b]*a;w[:,b]*=1-a
    return w
for k in range(3):
    d=np.load(f'tier{k}.npz');w=muzzle(ears(legs(pelvis(d['w'],d['fit']),d['fit']),d['fit']),d['fit']);o=np.argsort(-w,1)[:,:3]
    uv=d['uv'].reshape(-1,2).copy();uv[:,1]=1-uv[:,1]
    jaw_,skull=parts.index('jaw'),parts.index('head')
    for t_ in(4,5):
        q=np.unique(d['f'][d['tag']==t_])
        if not len(q): continue
        low=np.ones(len(q),bool) if t_==5 else np.repeat(np.tile([0,0,0,1,1],2),5).astype(bool)
        w[q]=0;w[q[low],jaw_]=1;w[q[~low],skull]=1
    o=np.argsort(-w,1)[:,:3]
    json.dump(dict(points=d['fit'].round(5).tolist(),faces=d['f'].tolist(),normals=d['n'].round(4).tolist(),uv=uv.round(6).tolist(),joints=[[parts[j] for j in r] for r in o],weights=np.take_along_axis(w,o,1).round(4).tolist()),open(f'../assets/figures/inf.dog.sculpt{k}.json','w'))
