"""dense high -> game bind space (same fit as surface_transfer.quadruped)"""
import sys,json,numpy as np,trimesh
sys.path.insert(0,'../../tools/blender/figures')
import surface_transfer as st
data=json.load(open('../assets/figures/inf.dog.lod0.json'))
rest={b['name']:np.array(b['point']) for b in data['bones']}
cfg=dict(height=.996,stance=(-.322,.4),skull=(.576,.758),mane=.16,tail_root=-.452)
def fit(p,ref):
    # ref: matched lod0 for normalisation
    p=p[:,[2,1,0]].copy();p[:,2]*=-1
    q=ref[:,[2,1,0]].copy()
    p[:,1]-=q[:,1].min();p/=(q[:,1].max()-q[:,1].min())
    n,d,f=st.quadruped(p,rest,cfg)
    return p,n,np.array(d).T,f[0]
