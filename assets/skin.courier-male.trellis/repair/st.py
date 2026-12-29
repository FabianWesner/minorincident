from lib import *
import sys
A='orig/'
d=json.load(open('d0.json'))
M=np.array([p['m'][:55*16] for p in d['poses']]).reshape(-1,55,4,4).transpose(0,1,3,2)
def full(m):
  W=np.zeros((len(m.a['POSITION']),len(m.names))); 
  for k in range(4): np.add.at(W,(np.arange(len(W)),m.a['JOINTS_0'][:,k].astype(int)),m.a['WEIGHTS_0'][:,k])
  return W
def pose(P,W,Ms=M): # frames,n,3
  H=np.c_[P,np.ones(len(P))]; o=np.empty((len(Ms),len(P),3),np.float32)
  for i,mm in enumerate(Ms): o[i]=np.einsum('nb,bij,nj->ni',W,mm[:,:3],H,optimize=True)
  return o
if __name__=='__main__':
  m=G(A+(sys.argv[1] if len(sys.argv)>1 else 'model.glb')); assert d['roles']==m.names
  P=m.a['POSITION'].astype(float); r=m.a['_ROLE'][:,0]; F=m.F[(r[m.F]==0).all(1)]; W=full(m); Q=pose(P,W)
  f,w=weld(P); E=np.unique(np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0)
  L0=np.linalg.norm(P[E[:,0]]-P[E[:,1]],axis=1); L=np.linalg.norm(Q[:,E[:,0]]-Q[:,E[:,1]],axis=2); g=L.max(0)-L0
  # which clips
  run=[i for i,p in enumerate(d['poses']) if p['clip'] in('run','walk')]; 
  o=np.argsort(-g)[:60]
  n=m.names
  for e in o[:30]:
    a,b=E[e]; fr=L[:,e].argmax(); print(round(g[e],3),d['poses'][fr]['clip'],round((L[run][:,e].max()-L0[e]),3),np.round(P[a],3),n[W[a].argmax()],round(W[a].max(),2),'|',np.round(P[b],3),n[W[b].argmax()],round(W[b].max(),2))
  print([(t,int((g>t).sum())) for t in (.05,.08,.12,.2)])
