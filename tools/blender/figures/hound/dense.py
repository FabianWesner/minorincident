import os
import numpy as np,trimesh
from fit import *
H=os.path.expanduser('~')+'/Workspace/trellis-highs/astra-dog/from-left/downstream/fal-trellis-2/'
ref=np.asarray(trimesh.load(H+'matched/lod0.glb',force='mesh',process=False).vertices)
m=trimesh.load(H+'solid-volume.ply',process=False)
src,n,d,f=fit(np.asarray(m.vertices),ref)
fc=np.asarray(m.faces)
o=trimesh.Trimesh(f,fc,process=False)
if o.volume<0: fc=fc[:,::-1];o=trimesh.Trimesh(f,fc,process=False)
print(o.volume,o.is_watertight,o.bounds.round(3).tolist(),o.area)
trimesh.Trimesh(f*[1,1,1],fc,process=False).export('dense.ply');np.savez('dense.npz',v=f,f=fc,src=src)
