import numpy as np,cv2,trimesh,rig
POLY=np.array([(590,345),(600,400),(640,480),(710,560),(800,610),(870,610),(930,585),(935,600),(900,640),(830,668),(760,655),(680,600),(610,510),(572,410),(575,350)],np.int32)
def visible(pw,n,mesh,eye=rig.eye,eps=.012):
    d=eye-pw;L=np.linalg.norm(d,axis=1);d/=L[:,None];face=(n*d).sum(1)
    return face
def fit_collar(v,f):
    V=np.vstack([v,v*[1,1,-1]]);F=np.vstack([f,f[:,::-1]+len(v)])
    p,W=rig.skin(V,F);W=rig.top(W);w=rig.posed(p,W)
    m=trimesh.Trimesh(w,F,process=False);s,t=trimesh.sample.sample_surface(m,120000,seed=1)
    b=trimesh.triangles.points_to_barycentric(w[F[t]],s);src=(V[F[t]]*b[...,None]).sum(1)
    px,z=rig.project(s);n=m.face_normals[t]
    k=((rig.eye-s)*n).sum(1)>0
    M=np.zeros((1317,1194),np.uint8);cv2.fillPoly(M,[POLY],1)
    i=np.clip(px.astype(int),0,[1193,1316]);k&=M[i[:,1],i[:,0]]>0
    # nearest surface only
    q=src[k];zz=z[k];ii=(px[k]//4).astype(int);key=ii[:,0]*1000+ii[:,1]
    mn={};
    for a,b_ in zip(key,zz): mn[a]=min(mn.get(a,9),b_)
    k2=np.array([b_<mn[a]+.03 for a,b_ in zip(key,zz)]);q=q[k2]
    mu=q[:,:2].mean(0)
    # plane a x + b y = c (no z): robust fit
    A=np.c_[q[:,0],np.ones(len(q))]
    X=np.c_[q[:,:2]];
    for _ in range(5):
        mu=X.mean(0);u,s_,vt=np.linalg.svd(X-mu,full_matrices=False);nn=vt[1];r=(X-mu)@nn;X=X[np.abs(r)<2.2*r.std()]
    if nn[0]<0: nn=-nn
    r=(q[:,:2]-mu)@nn;print('collar plane',mu,nn,'half',np.percentile(r,[2,10,50,90,98]),q.min(0),q.max(0));np.savez('collar.npz',mu=mu,n=nn,q=q);return mu,nn
if __name__=='__main__':
    d=np.load('l0.npz');fit_collar(d['v'],d['f'])
    q=np.load('collar.npz')['q'];
    V=d['v'];im=np.full((800,1600,3),255,np.uint8);T=lambda a,o:(int(o+a[0]*900),int(900-a[1]*900))
    for p in V[::1]: cv2.circle(im,T(p,0),1,(0,0,0),-1);cv2.circle(im,T((p[2],p[1]),1000),1,(0,0,0),-1)
    for p in q: cv2.circle(im,T(p,0),0,(0,0,255),-1);cv2.circle(im,T((p[2],p[1]),1000),0,(0,0,255),-1)
    for t in np.arange(0,1,.1): cv2.putText(im,f'{t:.1f}',(int(t*900),790),0,.5,(255,0,0));cv2.putText(im,f'{t:.1f}',(0,int(900-t*900)),0,.5,(255,0,0))
    cv2.imwrite('p.png',im)
