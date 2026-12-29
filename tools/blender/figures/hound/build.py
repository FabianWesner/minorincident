"""geometry for every tier: body half + locks + bell + teeth -> tierN.npz (source space + fitted + uv + weights)"""
import os
import numpy as np,trimesh,cv2,sys
from scipy.spatial import cKDTree
from unwrap import unwrap
from flow import flow
import rig
st=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
H=os.path.expanduser('~')+'/Workspace/trellis-highs/astra-dog/from-left/downstream/fal-trellis-2/'
SIZES=[(2048,1024),(512,512),(256,256)]
RES=[(1472,824,576,200),(352,448,160,64),(176,224,80,32)]
import parts
def old_colour():
    m=trimesh.load(H+'matched/lod0.glb',force='mesh',process=False)
    p,_,_,_=rig.__dict__['fitf'](np.asarray(m.vertices)) if 'fitf' in rig.__dict__ else __import__('fit').fit(np.asarray(m.vertices),np.asarray(m.vertices))
    im=np.asarray(m.visual.material.baseColorTexture.convert('RGB'))/255.;h,w=im.shape[:2]
    rng=np.random.default_rng(0);F=np.asarray(m.faces);uv=np.asarray(m.visual.uv)
    q=p[F];ar=np.linalg.norm(np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]),axis=1);k=rng.choice(len(F),400000,p=ar/ar.sum())
    b=rng.dirichlet([1,1,1],len(k));P=(q[k]*b[...,None]).sum(1);U=(uv[F[k]]*b[...,None]).sum(1)
    c=im[np.clip(((1-U[:,1])*h).astype(int),0,h-1),np.clip((U[:,0]*w).astype(int),0,w-1)]
    P[:,2]=np.abs(P[:,2]);return P,c
class Surf:
    def __init__(s,v,f,uv=None,vm=None,lab=None,W=None):
        s.v,s.f=v,f;s.m=trimesh.Trimesh(v,f,process=False);s.uv,s.lab,s.W=uv,lab,W
        s.vn=np.asarray(s.m.vertex_normals)
    def at(s,p):
        q,_,t=trimesh.proximity.closest_point(s.m,p)
        b=trimesh.triangles.points_to_barycentric(s.v[s.f[t]],q);b=np.clip(b,0,1);b/=b.sum(1)[:,None]
        n=(s.vn[s.f[t]]*b[...,None]).sum(1);n/=np.linalg.norm(n,axis=1)[:,None]
        return q,n,t,b
def weld_normals(v,f):
    # smooth normals across the mirror plane
    n=np.asarray(trimesh.Trimesh(v,f,process=False).vertex_normals).copy();k=v[:,2]<1e-6;n[k,2]=0;n/=np.linalg.norm(n,axis=1)[:,None];return n
def seeds(S,rng,regions,collar,taken=None):
    P,t=trimesh.sample.sample_surface(S.m,60000,seed=int(rng.integers(1e6)));b=trimesh.triangles.points_to_barycentric(S.v[S.f[t]],P)
    n=(S.vn[S.f[t]]*b[...,None]).sum(1);n/=np.linalg.norm(n,axis=1)[:,None]
    x,y,z=P.T;out=[];used=np.zeros((0,3));sp=np.zeros(0)
    for name,cond,L,Wd,lift,gap in regions(x,y,z,n):
        for i in np.flatnonzero(cond):
            if len(used) and (np.linalg.norm(used-P[i],axis=1)<np.maximum(sp,gap)*.98).any(): continue
            used=np.vstack([used,P[i]]);sp=np.r_[sp,gap];out.append((P[i],n[i],L,Wd,lift,name))
    return out
def regions0(x,y,z,n):
    ear=(np.hypot((x-.44)/.12,(y-.74)/.2)<1)&(z>.17)
    leg=y<.40
    yield 'tailtip',(x<-.72)&(y>.7),.14,.042,.020,.046
    yield 'tail',(x<-.52)&(y>.44),.13,.046,.027,.072
    yield 'crown',(x>.30)&(x<.60)&(y>.9),.09,.034,.012,.066
    yield 'earend',ear&(y<.70)&(y>.58),.065,.032,.008,.045
    yield 'nape',(x>.12)&(x<.42)&(y>.7)&~ear,.11,.044,.016,.071
    yield 'cheek',(x>.47)&(x<.56)&(y>.52)&(y<.74)&(z>.09)&(z<.2),.07,.034,.01,.06
    yield 'ruff',(x>.2)&(y>.36)&(y<.66)&~ear&(z<.3)&(x<.55),.115,.046,.018,.078
    yield 'back',(y>.66)&(x>-.5)&(x<.2),.115,.044,.018,.079
    yield 'elbow',(n[:,0]<-.35)&(y>.17)&(y<.45)&(x<.4)&(x>.1),.105,.036,.017,.066
    yield 'foreleg',(y>.27)&(y<.45)&(x>.18)&(x<.42)&(z>.2)&(abs(n[:,2])>.45),.085,.036,.014,.088
    yield 'hock',(n[:,0]<-.25)&(y>.16)&(y<.6)&(x<-.25)&(x>-.55),.10,.037,.015,.088
    yield 'belly',(n[:,1]<-.2)&(y<.46)&(y>.3)&(x>-.22)&(x<.2),.08,.044,.014,.17
    yield 'thigh',(n[:,0]>.2)&(y>.2)&(y<.45)&(x<-.1)&(x>-.5),.07,.034,.010,.3
def lock(S,W,seed,jit,collar):
    p,n,L,wd,lift,name=seed;L=L*jit[0];wd=wd*jit[1];lift=lift*jit[2]
    path=[p];nn=[n];q=p[None]
    for _ in range(6):
        d=flow(q,nn[-1][None]);a=q+d*L/6;q,m,_,_=S.at(a);path.append(q[0]);nn.append(m[0])
    d0=flow(path[0][None],nn[0][None])[0];s0=np.cross(nn[0],d0)
    d1=flow(path[3][None],nn[3][None])[0];s1=np.cross(nn[3],d1)
    # two narrow tapering strands from one root, one shorter, both curling with the coat
    G=[];Hh=[];NN=[];span=[]
    for off,ln,wb,cv in((-.24,1.,.62,jit[3]*.5),(.27,.74,.54,jit[3]*.5+.45)):
        for a,ws,hs in((0,.8,-.25),(2.1*ln,1.,.5),(4.1*ln,.62,.88),(6*ln,0,1.)):
            i=min(int(a),5);t=a-i;c=path[i]*(1-t)+path[i+1]*t;n_=nn[i]*(1-t)+nn[i+1]*t;n_/=np.linalg.norm(n_)
            s_=np.cross(n_,flow(c[None],n_[None])[0]);c=c+s_*wd*(off+cv*(a/6)**2)
            for k_ in((-1,1) if ws else (0,)): G.append(c+s_*k_*wd*wb*ws/2);Hh.append(lift*hs if hs>0 else -.005);NN.append(n_);span.append(a/6)
    q,_,t,b=S.at(np.array(G))
    if len(set(S.lab[S.f[t][:,0]]))>1: return None
    B1=lambda q_:np.abs(parts.band(q_)[(q_[:,0]<.56)&(q_[:,1]>.44)]).min(initial=1)
    if collar is not None and B1(q)<.030: return None
    NN=np.array(NN);X=q+NN*np.array(Hh)[:,None]
    # the tips keep travelling along the coat instead of wrapping under the body
    e=path[3]-path[0];dirn=e/max(np.linalg.norm(e),1e-6);sp=np.array(span);k_=sp>.5
    X[k_]=.6*X[k_]+.4*(path[3]+dirn*L*(sp[k_,None]-.5)+NN[k_]*lift+(np.array(G)[k_]-np.array(path)[np.clip((sp[k_]*6).round().astype(int),0,6)]))
    # no needles hanging free of the coat
    if np.linalg.norm(S.at(X)[0]-X,axis=1).max()>(.014 if name in('nape','hock','elbow','foreleg') else max(.017,lift*1.2)): return None
    uv=(S.uv[S.f[t]]*b[...,None]).sum(1);w=(S.W[S.f[t]]*b[...,None]).sum(1)
    for o in(0,7): w[o+2:o+7]=w[o+2:o+7]*.5+w[o:o+2].mean(0)*.5
    F=np.array([(0,2,1),(1,2,3),(2,4,3),(3,4,5),(4,6,5)]);F=np.vstack([F,F+7])
    if np.cross(X[2]-X[0],X[1]-X[0])@nn[0]<0: F=F[:,::-1]
    return X,F,uv,w,NN
def tier(k,collar):
    d=np.load(f'l{k}.npz');v,f=d['v'].copy(),d['f'];W,H_=SIZES[k]
    if k==0: v[:,1]-=.017*parts.floor(v,weld_normals(v,f))
    B=lambda p:1+.75*st(.55,.6,p[:,0])*st(.5,.56,p[:,1])+.15*(1-st(.12,.2,p[:,1]))
    vm,fi,uv,lab=unwrap(v,f,(W,H_),B,RES[k],2. if k==0 else 8.,pad=[5,3,2][k],cell=[8,4,2][k])
    full=np.vstack([v,v*[1,1,-1]]);ff=np.vstack([f,f[:,::-1]+len(v)])
    # weld the mirror plane for weights
    key=np.arange(len(full));mid=np.flatnonzero(v[:,2]<1e-6);key[mid+len(v)]=mid
    fit,wt=rig.skin(full,key[ff],[6,2,1][k])
    wt[mid+len(v)]=wt[mid]
    half=Surf(v[vm],fi,uv,lab=lab,W=wt[:len(v)][vm]);half.vn=weld_normals(v,f)[vm]
    # output: welded positions + per-corner uv
    NR=[np.vstack([half.vn[np.unique(vm,return_index=True)[1]]]*2)];NR[0][len(v):,2]*=-1;P=[full];F=[key[ff]];UV=[np.vstack([uv[fi],uv[fi][:,::-1]])];WT=[wt];n=len(full);tag=[np.zeros(len(ff),int)]
    stats={}
    if k<2:
        for side in(1,-1):
            rng=np.random.default_rng(5)
            S=seeds(half,rng,regions0,collar);r2=np.random.default_rng(11 if side>0 else 23)
            made=[]
            for s in S:
                if k==1 and s[5] not in('tail','tailtip','nape','ruff'): continue
                if k==1 and r2.random()<.91: r2.random(4);continue
                j=(r2.uniform(.85,1.2),r2.uniform(.85,1.2),r2.uniform(.75,1.3),r2.uniform(-1,1));o=lock(half,None,s,j,collar)
                if o is None: 
                    j=(.6,.8,.8,0);o=lock(half,None,s,j,collar)
                    if o is None: continue
                X,LF,lu,lw,ln_=o;stats[s[5]]=stats.get(s[5],0)+1
                if side<0:
                    X=X*[1,1,-1];ln_=ln_*[1,1,-1];LF=LF[:,::-1]
                    sw=[rig.parts.index(p[:-1]+{'L':'R','R':'L'}[p[-1]]) if p[-1] in'LR' else rig.parts.index(p) for p in rig.parts];lw=lw[:,sw]
                NR.append(ln_);P.append(X);F.append(LF+n);UV.append(lu[LF]);WT.append(lw);tag.append(np.ones(len(LF),int));n+=len(X)
    def add(X,Fa,U,wfrom,t,lit=None):
        nonlocal n
        _,_,tt,b=half.at(wfrom*[1,1,0]+np.abs(wfrom)*[0,0,1]);lw=(half.W[half.f[tt]]*b[...,None]).sum(1)
        # the far side hangs on the mirrored bones
        far=wfrom[:,2]<-1e-6;sw=[rig.parts.index(p[:-1]+{'L':'R','R':'L'}[p[-1]]) if p[-1] in'LR' else rig.parts.index(p) for p in rig.parts];lw[far]=lw[far][:,sw]
        nr=np.asarray(trimesh.Trimesh(X,Fa,process=False).vertex_normals).copy()
        if lit is not None: nr=nr+lit;nr/=np.linalg.norm(nr,axis=1)[:,None]
        NR.append(nr);P.append(X);F.append(Fa+n);UV.append((U/[W,H_])[Fa]);WT.append(lw);tag.append(np.full(len(Fa),t));n+=len(X)
    rx,ry,rw,rh=RES[k];u=rh/200
    cx,cf,cu,rad,B_,nn_,s_=parts.collar(half,(rx,ry,rw,56*u),[17,7,5][k]);m=len(cx)//2
    src_w=np.tile(rad,(10,1));
    if k<2:add(cx,cf,cu,src_w*[1,1,1],2)
    np.savez(f'ring{k}.npz',rad=rad,B=B_,n=nn_,s=s_)
    if k<2:
        bx,bf,bu=parts.bell((rx,ry+60*u,136*u,136*u),[9,6][k]);add(bx,bf,bu,np.tile(rad[0],(len(bx),1)),3)
    if k==0:
        tx,tf,tu=parts.teeth((rx+144,ry+64,40,60));q=np.where((tx[:,1:2]<.69)&(tx[:,1:2]>0),[[.70,.64,.03]],[[.76,.76,.03]]);
        low=np.repeat(np.tile([0,0,0,1,1],2),5).astype(bool);q=np.where(low[:,None],[.70,.60,.03],[.76,.80,.03])
        # enamel catches the sky, also on the fangs that point down
        add(tx,tf,tu,q,4,np.where(low[:,None],[0,0,0],[.3,.38,0]))
        gx,gf,gu=parts.tongue((rx+192,ry+62,110,132));add(gx,gf,gu,np.tile([[.70,.60,.03]],(len(gx),1)),5,np.outer(np.repeat(np.linspace(1.3,0,len(gx)//6),6),[1,.25,0]))
        kx,kf,ku=parts.claws((rx+312,ry+64,40,60));add(kx,kf,ku,kx,0,np.array([.3,.6,0]))
        hx,hf,hu=parts.keeper((rx,ry+60,136,136),rad[0],nn_[0],B_[0]);add(hx,hf,hu,np.tile(rad[0],(len(hx),1)),3)
    print('locks',stats,sum(stats.values()))
    P=np.vstack(P);F=np.vstack(F);UV=np.vstack(UV);WT=np.vstack(WT);tag=np.concatenate(tag)
    fitp=rig.st.quadruped(P,rig.rest,rig.cfg)[2][0]
    np.savez(f'tier{k}.npz',src=P,fit=fitp,f=F,uv=UV,w=rig.top(WT),n=np.vstack(NR),tag=tag,hv=half.v,hf=half.f,huv=half.uv,hn=half.vn,hW=half.W)
    print(k,'tris',[(int(t),int((tag==t).sum())) for t in np.unique(tag)],len(F))
if __name__=='__main__':
    P,c=old_colour();np.savez('oldcol.npz',p=P,c=c)
    red=(c[:,0]>.3)&(c[:,1]<.42*c[:,0])&(c[:,2]<.5*c[:,0]);x,y,z=P.T
    # collar band: a plane through nape and throat
    k=red&(x>.2)&(x<.52)&(y>.5)
    np.savez('red.npz',p=P[k])
    A=np.c_[P[k][:,:2]];mu=np.median(A,0);u,s,vt=np.linalg.svd(A-mu);print('collar',k.sum(),mu,vt)
    for t in [int(a) for a in sys.argv[1:]] or (0,1,2): tier(t,cKDTree(P[k]) if k.any() else None)
