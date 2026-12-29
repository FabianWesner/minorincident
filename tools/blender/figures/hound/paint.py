import os
import numpy as np,cv2,trimesh,sys
from scipy.spatial import cKDTree
from scipy import ndimage as nd
from raster import raster
from flow import flow
from collar import POLY
import rig,parts
T0=os.path.expanduser('~')+'/Workspace/mi-figurebench/refs/inf.dog.reference.png'
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4);srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,None)**(1/2.4)-.055)
st=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
W,H=2048,1024;RESERVE=(1472,824,576,200)
d=np.load('tier0.npz');body=d['tag']==0;src,F=d['src'],d['f'];w3=rig.posed(d['fit'],d['w'])
pic=lin(cv2.imread(T0)[:,:,::-1].astype(np.float32)/255.);ph,pw=pic.shape[:2]
# picture-space geometry
Fb=F[body];px,z=rig.project(w3);TI,BI,DI=raster(px,Fb.astype(np.int64),z,ph,pw,0)
vn=np.zeros_like(w3);fn=np.cross(w3[Fb[:,1]]-w3[Fb[:,0]],w3[Fb[:,2]]-w3[Fb[:,0]])
for i in range(3): np.add.at(vn,Fb[:,i],fn)
vn/=np.linalg.norm(vn,axis=1)[:,None]+1e-12
NI=(vn[Fb[TI]]*BI[...,None]).sum(2);NI/=np.linalg.norm(NI,axis=2)[...,None]+1e-9
def sh(n):
    x,y,z_=np.moveaxis(n,-1,0);return np.stack([np.ones_like(x),x,y,z_,x*y,y*z_,x*z_,x*x-z_*z_,3*y*y-1],-1)
white=cv2.warpPerspective(cv2.imread('white/match.jpg'),np.array(rig.cam['toPicture']),(pw,ph))[:,:,::-1].astype(np.float32)/255.
k=(TI>=0)&(nd.binary_erosion(TI>=0,iterations=4))&(white.max(2)<.985)&(white.max(2)>.1)
A=sh(NI[k]);Y=lin(white[k])/.35;keep=np.ones(len(A),bool)
for _ in range(4):
    C,*_=np.linalg.lstsq(A[keep],Y[keep],rcond=None);r=np.abs(A@C-Y).max(1);keep=r<np.percentile(r,85)
print('shading residual',np.median(r));
def shade(n):
    c=np.maximum(sh(n)@C,.12);g=c@np.array([.3,.6,.1]);return c*.55+g[...,None]*.45
# flatten the picture into an albedo picture
alb=np.zeros_like(pic);m=TI>=0;alb[m]=pic[m]/shade(NI[m]);alb/=np.maximum(alb.max(2,keepdims=True)/.92,1);np.save('shadeC.npy',C)
edge0=nd.distance_transform_edt(TI>=0)
# masks in the picture that are not coat of the body
col=np.zeros((ph,pw),np.uint8);cv2.fillPoly(col,[POLY],1);col=cv2.dilate(col,np.ones((19,19)))
bell=np.zeros((ph,pw),np.uint8);cv2.ellipse(bell,(827,712),(72,62),0,0,360,1,-1);cv2.rectangle(bell,(800,600),(872,670),1,-1)
sat=(pic[...,0]>.55)&(pic[...,1]<.12);eyem=np.zeros((ph,pw),np.uint8)
for c,r in(((895,277),(36,34)),((1050,270),(24,29))): cv2.ellipse(eyem,c,r,0,0,360,1,-1)
eyem=cv2.dilate((sat&(eyem>0)).astype(np.uint8),np.ones((7,7)))
bg=nd.binary_dilation((pic[...,2]>pic[...,0]*.85)&(pic.max(2)<.5)&(edge0<26),iterations=2)
bad=((col|bell|eyem)>0)|bg
np.savez('pic.npz',alb=alb,bad=bad)
# atlas geometry (right half body)
hv,hf,huv,hn,hW=[d[k] for k in('hv','hf','huv','hn','hW')]
TU,BU,_=raster(huv*[W,H],hf.astype(np.int64),np.zeros(len(huv)),H,W,0)
has=TU>=0;ii=np.argwhere(has);t=TU[has];b=BU[has]
P=(hv[hf[t]]*b[...,None]).sum(1);N=(hn[hf[t]]*b[...,None]).sum(1);N/=np.linalg.norm(N,axis=1)[:,None]
wt=(hW[hf[t]]*b[...,None]).sum(1);wt/=wt.sum(1)[:,None]
sw=[rig.parts.index(p[:-1]+{'L':'R','R':'L'}[p[-1]]) if p[-1] in'LR' else rig.parts.index(p) for p in rig.parts]
def world(P,N,wt,side):
    p=P*[1,1,side];fit=rig.st.quadruped(p,rig.rest,rig.cfg)[2][0];q=wt if side>0 else wt[:,sw]
    J=np.einsum('nk,kij->nij',q,rig.joint);w=np.einsum('nij,nj->ni',J[:,:3],np.c_[fit,np.ones(len(fit))]);n=np.einsum('nij,nj->ni',J[:,:3,:3],N*[1,1,side]);return w,n/np.linalg.norm(n,axis=1)[:,None]
samp=lambda im,q:np.stack([nd.map_coordinates(im[...,c],[q[:,1]-.5,q[:,0]-.5],order=1,mode='nearest') for c in range(im.shape[2])],-1)
acc=np.zeros((len(P),3));aw=np.zeros(len(P))
band=parts.band(P);near=(P[:,0]<.56)&(P[:,1]>.44)
dirty=nd.gaussian_filter(bad.astype(np.float32),2)
edge=nd.distance_transform_edt(TI>=0)
for side in(1,-1):
    w,n=world(P,N,wt,side);q,zz=rig.project(w);v=rig.eye-w;v/=np.linalg.norm(v,axis=1)[:,None];cos=(n*v).sum(1)
    i=np.clip(q.astype(int),0,[pw-1,ph-1]);dep=DI[i[:,1],i[:,0]];vis=(zz<dep+.012)&(cos>0)
    # reject silhouette-adjacent and masked pixels
    e=edge[i[:,1],i[:,0]];g=st(.10,.42,cos)*vis*st(2,8,e)*(1-st(.02,.3,dirty[i[:,1],i[:,0]]))
    g=g*(1. if side>0 else .55)
    g=g**3
    acc+=samp(alb,q)*g[:,None];aw+=g
    if side>0: Q0,C0=q,cos*vis
proj=acc/np.maximum(aw,1e-6)[:,None];conf=st(.0,.06,aw)
img=np.zeros((H,W,3));img[has]=np.where(conf[:,None]>0,proj,0);cv2.imwrite('proj.png',(srgb(np.clip(img,0,1))[:,:,::-1]*255).astype(np.uint8))
np.savez('atlas.npz',P=P,N=N,ii=ii,proj=proj,conf=conf,aw=aw,has=has,band=band,Q0=Q0,C0=C0,t=t)
print('covered',(conf>.5).mean())
