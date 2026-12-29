from cut import *
import cut as cut_
cut_SIDE=lambda:cut_.SIDE
import cv2,xatlas
from PIL import Image
from scipy.spatial import cKDTree
import os; R=os.environ['REFS']+'/courier-male.trellis.'
PUB='orig/skin.courier-male.trellis.'
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def lin(c): return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def srgb(c): c=np.clip(c,0,1); return np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)
def raster(uv,F,H,W_):
  """triangle id and barycentrics per pixel; uv in pixels"""
  tid=np.full((H,W_),-1,int); bc=np.zeros((H,W_,3),np.float32)
  for i,t in enumerate(F):
    a,b,c=uv[t]; x0,y0=np.floor(uv[t].min(0)).astype(int); x1,y1=np.ceil(uv[t].max(0)).astype(int)
    x0,y0=max(x0,0),max(y0,0); x1,y1=min(x1,W_-1),min(y1,H-1)
    if x1<x0 or y1<y0: continue
    den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
    if abs(den)<1e-9: continue
    xs,ys=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
    u=((b[1]-c[1])*(xs-c[0])+(c[0]-b[0])*(ys-c[1]))/den; v=((c[1]-a[1])*(xs-c[0])+(a[0]-c[0])*(ys-c[1]))/den; w=1-u-v
    yield i,(ys-.5).astype(int),(xs-.5).astype(int),u,v,w
def surface(l):
  from parts import details
  m=G(A+l); P0=m.a['POSITION'].astype(float); r=m.a['_ROLE'][:,0]; sel=(r[m.F]==0).all(1); F0=m.F[sel]; W0=full(m); f,w=weld(P0); F=w[F0]
  k=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]); uv=m.a['TEXCOORD_0'][F0[k]].astype(float)
  N0=np.zeros((len(f),3)); np.add.at(N0,w,m.a['NORMAL'].astype(float)*(r==0)[:,None])
  if '2' in l.split('lod')[-1]: P,F,W,X,caps=P0[f],F[k],W0[f],list(uv),[]
  else: P,F,W,X,caps=cut(P0[f],F[k],W0[f],m.names,uv,(.72,.40) if l=='model.glb' else ())
  X=np.array(X); part=np.zeros(len(F),int)
  bare=np.nonzero(np.isnan(X).all((1,2)))[0]; assert len(bare)==len(caps)
  for q,(_,_,wh) in zip(bare,caps): part[q]=1 if wh else 2
  own=np.array(cut_SIDE()) if caps else np.zeros(len(P)); X=np.concatenate([X,own[F][...,None]],2)
  if l=='model.glb': P,F,W,X,part=details(P,F,W,X,m.names,part)
  o_=np.argsort(part==8,kind='stable'); F,X,part=F[o_],X[o_],part[o_]
  # the hood and pack hang on the back, not on the head
  n=m.names; h=[n.index('head'),n.index('neck')]; keep=smooth(.93,1.03,P[:,1]); keep=np.where(P[:,0]<-.02,keep,np.maximum(keep,smooth(-.06,-.02,P[:,0])))
  mv=(W[:,h]*(1-keep[:,None])); W[:,h]-=mv; W[:,n.index('chest')]+=mv.sum(1)
  # and its back edge turns with the pack below it
  hb=smooth(-.07,-.17,P[:,0])*smooth(.84,.90,P[:,1])*(1-smooth(1.085,1.105,P[:,1])); W*=(1-hb)[:,None]; W[:,n.index('torso')]+=.8*hb; W[:,n.index('hip')]+=.2*hb
  W/=W.sum(1,keepdims=True)
  # normals: smooth, caps flat
  fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); N=np.zeros_like(P); [np.add.at(N,F[:,i],fn) for i in range(3)]; N/=np.linalg.norm(N,axis=1)[:,None]+1e-12
  n0=N0/(np.linalg.norm(N0,axis=1)[:,None]+1e-9); j=cKDTree(P0[f]).query(P); hit=(j[0]<1e-6)&(np.linalg.norm(n0[j[1]],axis=1)>.5); N[hit]=n0[j[1][hit]]
  if (part==8).any():  # locks take the light of the round head, not of their own thin edges
    v=np.unique(F[part==8]); q=P[v]-[-.04,1.26,0]; q/=np.linalg.norm(q,axis=1)[:,None]; q=N[v]*.85+q*.45; N[v]=q/np.linalg.norm(q,axis=1)[:,None]
    # one even light over the drawn face instead of the scan's dents
    x,y,z=P.T; k=smooth(.02,.07,x)*smooth(1.115,1.15,y)*(1-smooth(1.32,1.36,y))*(1-smooth(.10,.13,np.abs(z)))*(W[:,n.index('head')]>.5); k[v]=0; q=(P-[-.05,1.235,0])*[1,.8,1.15]; q/=np.linalg.norm(q,axis=1)[:,None]; q=N*(1-.85*k)[:,None]+q*.85*k[:,None]; N=q/(np.linalg.norm(q,axis=1)[:,None]+1e-12)
  return m,sel,P,F,W,X,N,part
if __name__=='__main__':
  m,sel,P,F,W,X,N,caps=surface('model.glb')
  Q=pose(P,W,M[:1])[0]
  P0=m.a['POSITION'].astype(float); q0=pose(P0,full(m),M[:1])[0]; bi=np.array(d['bind']).reshape(-1,3); po=np.array(d['posed']).reshape(-1,3); di,ix=cKDTree(bi).query(P0); print('pose err',di.max(),np.median(np.linalg.norm(q0-po[ix],axis=1)),np.percentile(np.linalg.norm(q0-po[ix],axis=1),99), (np.sum(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]])*N[F].mean(1),1)<0).sum(),'flipped')
  allq=pose(P,W); E=np.unique(np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0)
  g=np.linalg.norm(allq[:,E[:,0]]-allq[:,E[:,1]],axis=2).max(0)-np.linalg.norm(P[E[:,0]]-P[E[:,1]],axis=1); print([(t,int((g>t).sum())) for t in (.05,.08,.12,.2)],g.max())
  V=np.array(d['view']).reshape(4,4).T; Pr=np.array(d['proj']).reshape(4,4).T; H=np.load('H.npy')
  def screen(q):
    c=np.c_[q,np.ones(len(q))]@(Pr@V).T; s=c[:,:2]/c[:,3:]; px=np.c_[(s[:,0]+1)/2*495,(1-s[:,1])/2*1110]
    px=px@H[:,:2].T+H[:,2]; return np.c_[px*[838/495,1877/1110],c[:,3]]
  S=screen(Q); be=cv2.imread(R+'before.png'); be=cv2.resize(be,(838,1877))
  z=np.full((1877,838),1e9); vis=np.full((1877,838),-1)
  for i,ys,xs,u,v,w in raster(S[:,:2],F,1877,838):
    a,b,c=F[i]; e=S[F[i],:2]; 
    if (e[1,0]-e[0,0])*(e[2,1]-e[0,1])-(e[1,1]-e[0,1])*(e[2,0]-e[0,0])>0: continue  # back faces (screen y down)
    ok=(u>=-1e-6)&(v>=-1e-6)&(w>=-1e-6); zz=u*S[a,2]+v*S[b,2]+w*S[c,2]; yy,xx=ys[ok],xs[ok]; zz=zz[ok]; c2=zz<z[yy,xx]; z[yy[c2],xx[c2]]=zz[c2]; vis[yy[c2],xx[c2]]=i
  np.savez('scr.npz',z=z,vis=vis,S=S)
  o=be.copy(); ed=cv2.Canny((vis>=0).astype(np.uint8)*255,50,100); o[cv2.dilate(ed,np.ones((2,2)))>0]=(0,255,0); cv2.imwrite('chk.jpg',cv2.resize(o,(419,938)))
  print('visible px',(vis>=0).sum())
