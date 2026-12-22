import numpy as np,json
from rig import parts
for k in range(3):
    d=np.load(f'tier{k}.npz');w=d['w'];o=np.argsort(-w,1)[:,:3]
    uv=d['uv'].reshape(-1,2).copy();uv[:,1]=1-uv[:,1]
    json.dump(dict(points=d['fit'].round(5).tolist(),faces=d['f'].tolist(),uv=uv.round(6).tolist(),joints=[[parts[j] for j in r] for r in o],weights=np.take_along_axis(w,o,1).round(4).tolist()),open(f'../assets/figures/inf.dog.sculpt{k}.json','w'))
