import numpy as np,json
from rig import parts
def pelvis(w,p):
    """the scan rides on one trunk bone. Hand the loin and rump to the pelvis, so the spine bends and the hind legs stay in it"""
    w=w.copy();a=np.clip((.03-p[:,0])/.24,0,1);a=a*a*(3-2*a)
    b,h=parts.index('body'),parts.index('hip');w[:,h]+=w[:,b]*a;w[:,b]*=1-a
    return w
for k in range(3):
    d=np.load(f'tier{k}.npz');w=pelvis(d['w'],d['fit']);o=np.argsort(-w,1)[:,:3]
    uv=d['uv'].reshape(-1,2).copy();uv[:,1]=1-uv[:,1]
    json.dump(dict(points=d['fit'].round(5).tolist(),faces=d['f'].tolist(),uv=uv.round(6).tolist(),joints=[[parts[j] for j in r] for r in o],weights=np.take_along_axis(w,o,1).round(4).tolist()),open(f'../assets/figures/inf.dog.sculpt{k}.json','w'))
