import os
import json,numpy as np
from fit import rest,cfg,st
from scipy.sparse import coo_matrix
cam=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'match.json')));R=cam['rig'];parts=R['parts']
M=lambda a:np.array(a,float).reshape(-1,4,4).transpose(0,2,1)
binds,pose=M(R['binds']),M(R['pose']);inst=M(R['instance'])[0]
joint=np.einsum('ij,kjl,klm->kim',inst,pose,binds)
VP=M(cam['proj'])[0]@M(cam['view'])[0];S=np.array(cam['toPicture'])
eye=np.linalg.inv(M(cam['view'])[0])[:3,3]
def skin(src,f,smooth=6):
    """fitted points, n x parts weights (top three)"""
    names,dist,poses=st.quadruped(src,rest,cfg)
    dist=np.array(dist).T;pts=poses[0]
    W=np.exp((dist.min(1)[:,None]-dist)/.012);W[W<.01]=0;W/=W.sum(1)[:,None]
    n=len(src);e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]);
    l=1/(np.linalg.norm(pts[e[:,0]]-pts[e[:,1]],axis=1)+1e-3)
    G=coo_matrix((np.r_[l,l],(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(n,n)).tocsr()
    G=G.multiply(1/np.maximum(np.asarray(G.sum(1)).ravel(),1e-9)[:,None]).tocsr()
    for _ in range(smooth): W=.5*W+.5*(G@W)
    full=np.zeros((n,len(parts)))
    for i,k in enumerate(names): full[:,parts.index(k)]+=W[:,i]
    # Only a jaw below the lip line may drop. Keep the skull rigid.
    return pts,full
def top(W,k=3):
    o=np.argsort(-W,1)[:,k:];W=W.copy();np.put_along_axis(W,o,0,1);W[W<.03]=0
    return W/W.sum(1)[:,None]
def posed(pts,W):
    h=np.c_[pts,np.ones(len(pts))]
    return np.einsum('nk,kij,nj->ni',W,joint,h)[:,:3]
def project(w):
    c=np.c_[w,np.ones(len(w))]@VP.T;nd=c[:,:3]/c[:,3:]
    px=np.c_[(nd[:,0]+1)*600,(1-nd[:,1])*600,np.ones(len(w))]@S.T
    return px[:,:2],c[:,3]
