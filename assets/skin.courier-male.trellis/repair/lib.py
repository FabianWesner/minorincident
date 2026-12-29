import json,struct,numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
CT={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'};NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class G:
  def __init__(s,path):
    raw=open(path,'rb').read(); jl=struct.unpack_from('<I',raw,12)[0]; s.g=json.loads(raw[20:20+jl]); s.b=raw[28+jl:]
    g=s.g; p=g['meshes'][0]['primitives'][0]; s.a={k:s.acc(v).copy() for k,v in p['attributes'].items()}
    s.F=s.acc(p['indices']).reshape(-1,3).astype(int); sk=g['skins'][0]; s.names=[g['nodes'][j]['name'] for j in sk['joints']]
    s.ib=s.acc(sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float); s.rest=np.linalg.inv(s.ib)[:,:3,3]
  def acc(s,i):
    a=s.g['accessors'][i]; v=s.g['bufferViews'][a['bufferView']]; n=NC[a['type']]; dt=np.dtype(CT[a['componentType']])
    return np.frombuffer(s.b,dt,a['count']*n,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(a['count'],n)
def weld(P,q=1e-5):
  _,f,w=np.unique(np.round(P/q).astype(np.int64),axis=0,return_index=True,return_inverse=True); return f,w.reshape(-1)
def comps(F,n):
  e=np.concatenate([F[:,[0,1]],F[:,[1,2]]]); return connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),False)
