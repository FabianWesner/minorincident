from paint import *
m,sel,P,F,W,X,N,part=surface('model.glb')
D=pickle.load(open('tx.pkl','rb')); globals().update(D)
t,ow,oh=oldtex('lod0',m,sel); re,be,vis,z,S,fg=screen_albedo(P,F,W,m.names)
X=np.where(np.isnan(X),0,X)
# per screen pixel: barycentric -> old albedo, region, height
A_=np.zeros((1877,838,3),np.float32); RG=np.zeros((1877,838),int); Y=np.zeros((1877,838),np.float32); FC=np.zeros((1877,838),np.float32)
Q=pose(P,W,M[:1])[0]; fn=np.cross(Q[F[:,1]]-Q[F[:,0]],Q[F[:,2]]-Q[F[:,0]]); fn/=np.linalg.norm(fn,axis=1)[:,None]+1e-12
Vw=np.array(d['view']).reshape(4,4).T; eye=-Vw[:3,:3].T@Vw[:3,3]
RW=region(P,W,m.names)
yy,xx=np.nonzero(fg); ti2=vis[yy,xx]; e=S[F[ti2],:2]; px=np.c_[xx+.5,yy+.5]
v0=e[:,1]-e[:,0];v1=e[:,2]-e[:,0];v2=px-e[:,0]; den=v0[:,0]*v1[:,1]-v1[:,0]*v0[:,1]; bv=(v2[:,0]*v1[:,1]-v1[:,0]*v2[:,1])/den; bw=(v0[:,0]*v2[:,1]-v2[:,0]*v0[:,1])/den; B=np.clip(np.c_[1-bv-bw,bv,bw],0,1); B/=B.sum(1)[:,None]
uvp=np.einsum('ni,nij->nj',B,np.nan_to_num(X[ti2])); A_[yy,xx]=sample(t,uvp[:,0]*ow-.5,uvp[:,1]*oh-.5)
RG[yy,xx]=np.einsum('ni,nij->nj',B,RW[F[ti2]]).argmax(1); PP=np.zeros((1877,838,3)); PP[yy,xx]=np.einsum('ni,nij->nj',B,P[F[ti2]]); Y=PP[...,1]
def lp(v,mk,s):
  w=cv2.GaussianBlur(mk.astype(np.float32),(0,0),s); 
  o=cv2.GaussianBlur((v*(mk[...,None] if v.ndim==3 else mk)).astype(np.float32),(0,0),s); return o/np.maximum(w,1e-4)[...,None] if v.ndim==3 else o/np.maximum(w,1e-4)
# game light = seen / albedo, soft
face=(RG==0)&(Y<1.36)&(Y>1.06)
use=fg&~face
light=lp(np.clip(lin(be),.003,1),fg,12)/np.maximum(lp(np.clip(lin(A_),.003,1),fg,12),.004)
light=lp(light,fg,14); lum=light@[.2126,.7152,.0722]; print('light',np.percentile(lum[fg],[5,50,95]), np.median(light[fg],0))
AR=np.clip(lin(re),0,1)/np.maximum(np.median(light[fg],0)*(np.maximum(lum,.3*np.median(lum[fg]))/np.median(lum[fg]))[...,None]**.5,1e-3)
ars=srgb(AR)
lb=np.full(fg.shape,-1); pr=classify(np.clip(A_[fg],0,1),RG[fg],PP[fg]); pt=np.zeros(fg.shape,int); pt[yy,xx]=part[ti2]; lb[fg]=classify(ars[fg],RG[fg],PP[fg],pr)
# majority filter
K=len(NAMES); lb[(pt>=3)&(pt<=5)]=1; lb[(pt==6)|(pt==7)]=2; lb[pt==8]=0; lb[pt==9]=1; vote=np.stack([cv2.GaussianBlur((lb==k).astype(np.float32),(0,0),1.6) for k in range(K)],-1); lb=np.where(fg,vote.argmax(-1),-1)
out=np.zeros_like(AR); means={}; HM={'white':.6,'tan':.6,'hair':.6,'skin':.5,'red':.5,'orange':.4,'teal':.5,'dark':.5}
L=AR@np.array([.2126,.7152,.0722])
for k in range(K):
  mk=lb==k
  if mk.sum()<50: continue
  mu=np.median(AR[mk],0); means[NAMES[k]]=srgb(mu); loc=lp(AR,mk,22); lg=lp(L,mk,22); ml=np.median(L[mk])
  f=(ml/np.maximum(lg,ml*.2))**.85; q=np.maximum(L*f/ml,1e-3); q2=np.where(q>1.15,1.15+.38*np.tanh((q-1.15)/.6),q); q2=np.where(q2<.5,.5-(.5-q2)*.75,q2); col=AR*(f*q2/q)[...,None]; 
  # hue drift of the warm lamps back to the cloth's own hue
  hue=(mu/ml)/np.maximum(loc/np.maximum(lg,1e-4)[...,None],.05); col=col*np.clip(hue,.5,2)**.7
  cl=col@np.array([.2126,.7152,.0722]); col=col*(1-HM.get(NAMES[k],.5))+(mu/ml)*cl[...,None]*HM.get(NAMES[k],.5)
  out[mk]=col[mk]
for k,v in means.items(): print(k,(v*255).astype(int),PAL[k])
np.savez('ref.npz',out=out,lb=lb,RG=RG,Y=Y)
pickle.dump(means,open('means.pkl','wb'))
im=np.hstack([re,ars,srgb(out),np.array([[0,0,0]]+list(PAL.values()))[lb+1]/255.,A_])
cv2.imwrite('r1.jpg',cv2.resize((np.clip(im,0,1)*255).astype(np.uint8)[...,::-1],None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA))
