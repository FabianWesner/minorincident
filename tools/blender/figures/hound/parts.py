"""collar ring, bell and teeth. Each returns src points, faces, per-corner uv (px in the reserve), weights source point"""
import numpy as np
BAND=np.array([(.16,.845),(.205,.80),(.262,.757),(.33,.722),(.40,.645),(.45,.575),(.50,.512),(.53,.46)])+[.017,.013]
def band(p):
    """signed distance to the collar's centre line in side view and arclength"""
    q=p[:,:2];best=np.full(len(q),9.);sg=np.zeros(len(q))
    for a,b in zip(BAND,BAND[1:]):
        d=b-a;t=np.clip((q-a)@d/(d@d),0,1);r=q-(a+t[:,None]*d);l=np.linalg.norm(r,axis=1);s=np.sign(d[0]*r[:,1]-d[1]*r[:,0])
        k=l<best;best[k]=l[k];sg[k]=s[k]
    return best*sg
def collar(S,strip,n=17,half=.034,out=.010):
    v,f=S.v,S.f;b=band(v);segs=[]
    for t in f:
        c=[]
        for i,j in((0,1),(1,2),(2,0)):
            if (b[t[i]]>0)!=(b[t[j]]>0):
                a=b[t[i]]/(b[t[i]]-b[t[j]]);c.append(v[t[i]]*(1-a)+v[t[j]]*a)
        if len(c)==2 and .1<c[0][0]<.56 and c[0][1]>.45: segs.append(c)
    P=np.array(segs).reshape(-1,3)
    # order by angle round the neck axis in the section plane
    c0=np.array([.36,.66]);ax=(BAND[-2]-BAND[1]);ax/=np.linalg.norm(ax)
    h=(P[:,:2]-c0)@ax;ang=np.arctan2(P[:,2],h);o=np.argsort(ang);P=P[o];ang=ang[o]
    k=(ang>=-.01);P,ang=P[k],ang[k]
    L=np.linspace(0,np.pi,n);rad=np.array([np.interp(L,ang,P[:,i]) for i in range(3)]).T
    for _ in range(2): rad[1:-1]=.5*rad[1:-1]+.25*(rad[:-2]+rad[2:])
    rad[[0,-1],2]=0
    q,nn,_,_=S.at(rad);nn[[0,-1],2]=0;nn/=np.linalg.norm(nn,axis=1)[:,None]
    T=np.gradient(rad,axis=0);T[[0,-1]]=[0,0,1];T/=np.linalg.norm(T,axis=1)[:,None]
    B=np.cross(T,nn);B/=np.linalg.norm(B,axis=1)[:,None]
    s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(rad,axis=0),axis=1))];s/=s[-1]
    def ride(a):
        # lie on whatever is highest under this edge: neck, ruff or nape
        g=rad+B*a;top_=np.zeros(n)
        for e in(-.012,0,.012):
            q_=S.at(g+B*e)[0];top_=np.maximum(top_,((q_-g)*nn).sum(1))
        top_=np.clip(top_,0,.035);return np.maximum(top_,np.r_[top_[1],(top_[:-2]+top_[2:])/2,top_[-2]])
    rows=[(-half*1.02,-.012,.06),(-half,out,.12),(0,out+.002,.5),(half,out,.88),(half*1.02,-.012,.94)]
    X=np.concatenate([rad+B*a+nn*(o_+ride(a))[:,None] for a,o_,_ in rows]);x0,y0,w,hh=strip
    U=np.concatenate([np.c_[x0+4+s*(w-8),np.full(n,y0+u*hh)] for _,_,u in rows])
    F=[];
    for r in range(4):
        for i in range(n-1): a,b_,c,d=r*n+i,r*n+i+1,r*n+n+i,r*n+n+i+1;F+=[(a,b_,c),(b_,d,c)]
    F=np.array(F);g=np.cross(X[F[0,1]]-X[F[0,0]],X[F[0,2]]-X[F[0,0]])
    m=n+0;t=F[2*(n-1)];g=np.cross(X[t[1]]-X[t[0]],X[t[2]]-X[t[0]])
    if g@nn[0]<0:F=F[:,::-1]
    X2=X*[1,1,-1];F2=F[:,::-1]+len(X)
    return np.vstack([X,X2]),np.vstack([F,F2]),np.vstack([U,U]),rad,B,nn,s
BC=np.array([.520,.463,.016])
VIEW=.38
def bell(rect,sides=10):
    # profile (y, r) of a hawk bell with a lip, and its hanger
    prof=[(.052,.010),(.026,.011),(.017,.026),(.000,.036),(-.020,.045),(-.029,.060),(-.036,.060),(-.045,.030),(-.049,.0)]
    if sides<8: prof=[prof[i] for i in(0,2,3,5,7,8)]
    X=[];F=[];n=sides;rows=[]
    for y,r in prof:
        a=np.arange(n)*2*np.pi/n;rows.append(np.c_[r*np.cos(a),np.full(n,y),r*np.sin(a)])
    X=np.vstack(rows)
    for j in range(len(prof)-1):
        for i in range(n):
            a,b,c,d=j*n+i,j*n+(i+1)%n,j*n+n+i,j*n+n+(i+1)%n
            if j>0:F.append((a,b,c))
            if j<len(prof)-2:F.append((b,d,c))
    F=np.array(F);t=F[len(F)//2];g=np.cross(X[t[1]]-X[t[0]],X[t[2]]-X[t[0]])
    if g@X[t].mean(0)<0:F=F[:,::-1]
    # hanger ring
    k=len(X);R=np.array([(0,.055,.006),(0,.085,.012),(0,.085,-.012),(0,.055,-.006)])
    H=np.vstack([R+[.005,0,0],R+[-.005,0,0],R*[1,.985,.4]+[.005,0,0]])
    X=np.vstack([X,H[:8]]);q=[(0,1,2),(0,2,3)]
    F=np.vstack([F,np.array(q)+k,np.array(q)[:,::-1]+k+4,[(k,k+4,k+5),(k,k+5,k+1),(k+1,k+5,k+6),(k+1,k+6,k+2),(k+2,k+6,k+7),(k+2,k+7,k+3)]])
    x0,y0,w,h=rect
    lat=(X[:,2]*np.cos(VIEW)-X[:,0]*np.sin(VIEW))/.064  # its keyhole looks at the picture's camera
    U=np.c_[x0+w*(.5-.47*lat),y0+h*(.5-(X[:,1]-.0175)/.0675*.47)]
    c,s=np.cos(.35),np.sin(.35)
    return X+BC,F,U
def teeth(rect):
    x0,y0,w,h=rect;P=[];F=[];U=[]
    #  base, tip, radius
    L=[((.752,.742,.052),(.750,.708,.048),.0095),((.776,.738,.030),(.777,.722,.029),.0065),((.728,.735,.060),(.726,.720,.056),.0065),
       ((.722,.644,.045),(.727,.670,.043),.0085),((.690,.660,.054),(.692,.675,.052),.0065)]
    for a,b,r in L:
        a,b=np.array(a),np.array(b);d=b-a;d/=np.linalg.norm(d);u=np.cross(d,[0,0,1.]);u/=np.linalg.norm(u);v=np.cross(d,u);k=len(P)
        for i in range(4): t=i*np.pi/2;P.append(a+r*(u*np.cos(t)+v*np.sin(t)));U.append((x0+w*(.2+.2*i),y0+h*.9))
        P.append(b);U.append((x0+w*.5,y0+h*.12))
        for i in range(4):F.append((k+i,k+(i+1)%4,k+4))
    P=np.array(P);F=np.array(F);U=np.array(U);t=F[0];g=np.cross(P[t[1]]-P[t[0]],P[t[2]]-P[t[0]])
    if g@(P[t[0]]-np.array(L[0][0]))<0:F=F[:,::-1]
    return np.vstack([P,P*[1,1,-1]]),np.vstack([F,F[:,::-1]+len(P)]),np.vstack([U,U])
