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
    T=np.gradient(rad,axis=0);T[0]=[0,0,1];T[-1]=[0,0,-1];T/=np.linalg.norm(T,axis=1)[:,None]
    B=np.cross(T,nn);B/=np.linalg.norm(B,axis=1)[:,None]
    s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(rad,axis=0),axis=1))];s/=s[-1]
    def ride(a):
        # lie on whatever is highest under this edge: neck, ruff or nape
        g=rad+B*a;top_=np.zeros(n)
        for e in(-.012,0,.012):
            q_=S.at(g+B*e)[0];top_=np.maximum(top_,((q_-g)*nn).sum(1))
        top_=np.clip(top_,0,.035);return np.maximum(top_,np.r_[top_[1],(top_[:-2]+top_[2:])/2,top_[-2]])
    rows=[(-half*1.02,-.012,.13),(-half,out,.17),(0,out+.002,.5),(half,out,.83),(half*1.02,-.012,.87)]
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
BC=np.array([.532,.463,.016])
VIEW=.38
def bell(rect,sides=10):
    # profile (y, r) of a hawk bell with a lip, and its hanger
    prof=[(.036,.0),(.030,.011),(.017,.026),(.000,.036),(-.020,.045),(-.029,.060),(-.036,.060),(-.045,.030),(-.049,.0)]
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
    # a round split ring between the band and the bell's crown
    k=len(X);m,g=(8,3) if n>=8 else (4,3);a=np.arange(m)*2*np.pi/m;e=np.arange(g)*2*np.pi/g
    R=np.array([[.010+.0042*np.sin(q),0.054+(.0175+.0042*np.cos(q))*np.cos(p),(.0175+.0042*np.cos(q))*np.sin(p)] for p in a for q in e])
    lean=.35*np.clip((R[:,1]-.036)/.036,0,1);R[:,0]-=lean*.036
    F=np.vstack([F,[t for i in range(m) for j in range(g) for t in((k+i*g+j,k+(i+1)%m*g+j,k+i*g+(j+1)%g),(k+(i+1)%m*g+j,k+(i+1)%m*g+(j+1)%g,k+i*g+(j+1)%g))]])
    tr=F[-1];o=R[tr-k].mean(0)-[.010,.054,0];o/=np.hypot(o[1],o[2])
    if np.cross(R[tr[1]-k]-R[tr[0]-k],R[tr[2]-k]-R[tr[0]-k])@(R[tr-k].mean(0)-[.010,0.054+.0175*o[1],.0175*o[2]])<0:F[-2*m*g:]=F[-2*m*g:][:,::-1]
    X=np.vstack([X,R])
    x0,y0,w,h=rect
    lat=(X[:,2]*np.cos(VIEW)-X[:,0]*np.sin(VIEW))/.064  # its keyhole looks at the picture's camera
    U=np.c_[x0+w*(.5-.47*lat),y0+h*(.5-(X[:,1]-.0175)/.0675*.47)]
    U[k:]=np.c_[x0+w*(.36+.02*np.tile(e,m)/6),y0+h*(.60+.05*np.cos(np.repeat(a,g)))]
    return X+BC,F,U
def teeth(rect):
    x0,y0,w,h=rect;P=[];F=[];U=[]
    #  base, tip, radius
    L=[((.744,.750,.046),(.747,.714,.045),.0105),((.768,.746,.027),(.770,.724,.026),.0065),((.724,.744,.053),(.723,.722,.051),.0065),
       ((.710,.630,.048),(.714,.655,.046),.0085),((.690,.660,.054),(.692,.675,.052),.0065)]
    for a,b,r in L:
        a,b=np.array(a),np.array(b);d=b-a;d/=np.linalg.norm(d);u=np.cross(d,[0,0,1.]);u/=np.linalg.norm(u);v=np.cross(d,u);k=len(P)
        for i in range(4): t=i*np.pi/2;P.append(a+r*(u*np.cos(t)+v*np.sin(t)));U.append((x0+w*(.2+.2*i),y0+h*.9))
        P.append(b);U.append((x0+w*.5,y0+h*.12))
        for i in range(4):F.append((k+i,k+(i+1)%4,k+4))
    P=np.array(P);F=np.array(F);U=np.array(U);t=F[0];g=np.cross(P[t[1]]-P[t[0]],P[t[2]]-P[t[0]])
    if g@(P[t[0]]-np.array(L[0][0]))<0:F=F[:,::-1]
    return np.vstack([P,P*[1,1,-1]]),np.vstack([F,F[:,::-1]+len(P)]),np.vstack([U,U])

def tongue(rect):
    """thick and wet, slung over the lower lip and a little to one side"""
    x0,y0,w,h=rect
    S=[(.600,.688,0,.026,.004),(.640,.689,0,.034,.009),(.675,.675,0,.040,.012),(.706,.662,0,.040,.012),(.731,.660,.001,.036,.011),(.749,.648,.003,.032,.011),(.757,.628,.005,.026,.010),(.757,.609,.007,.015,.007)]
    C=np.array([(-1,-.8),(-.55,.75),(0,.5),(.55,.75),(1,-.8),(0,-.9)]);m=len(S)-1;X=[];U=[];F=[]
    c=np.array([q[:2] for q in S]);t=np.gradient(c,axis=0);t/=np.linalg.norm(t,axis=1)[:,None]
    for i,(x,y,z,b,k) in enumerate(S):
        up=np.array([-t[i,1],t[i,0]])
        for j,(a,e) in enumerate(C):
            o=up*k*e;X.append((x+o[0],y+o[1],z+a*b));U.append((x0+w*(.5+.42*a),y0+h*(.04+.92*i/m)))
    for i in range(m):
        for j in range(6): a,b=i*6+j,i*6+(j+1)%6;F+=[(a,b,a+6),(b,b+6,a+6)]
    e=m*6;F+=[(e,e+1,e+2),(e,e+2,e+3),(e,e+3,e+4),(e,e+4,e+5)]
    X,F,U=np.array(X),np.array(F),np.array(U);q=F[4];g=np.cross(X[q[1]]-X[q[0]],X[q[2]]-X[q[0]])
    if g[1]<0:F=F[:,::-1]
    return X,F,U

def floor(v,n):
    """sink the scan's own tongue into the floor of the mouth, so only the modelled one shows"""
    st=lambda a,b,x:np.clip((x-a)/(b-a),0,1)
    x,y,z=v.T;k=st(.655,.675,x)*(1-st(.728,.742,x))*(1-st(.040,.052,np.abs(z)))*st(.625,.64,y)*(1-st(.70,.71,y))*st(.1,.5,n[:,1])
    return k

CLAWS=[(.528,.032,.124),(.558,.034,.200),(.540,.032,.260),(-.217,.027,.231),(-.178,.028,.306),(-.203,.034,.378)]
def claws(rect,sides=5):
    """short horn hooks over the painted claws, so the toes do not end in a cut edge"""
    x0,y0,w,h=rect;P=[];F=[];U=[]
    for i,(x,y,z) in enumerate(CLAWS):
        out=(z-(.196 if i<3 else .305))*2.4;d=np.array([1,0,out]);d/=np.linalg.norm(d);side=np.array([-d[2],0,d[0]])
        c=np.array([x,y+.007,z])-d*.007;tip=np.array([x,.012,z])+d*.014;k=len(P)
        for j in range(sides):
            a=j*2*np.pi/sides+np.pi/2;P.append(c+side*.0115*np.cos(a)+np.array([0,.0135,0])*np.sin(a));U.append((x0+w*(.15+.7*j/(sides-1)),y0+h*.1))
        P.append(tip);U.append((x0+w*.5,y0+h*.9))
        for j in range(sides):F.append((k+j,k+(j+1)%sides,k+sides))
    P,F,U=np.array(P),np.array(F),np.array(U);t=F[0];g=np.cross(P[t[1]]-P[t[0]],P[t[2]]-P[t[0]])
    if g@(P[t[0]]+P[t[1]]-2*P[:sides].mean(0))<0:F=F[:,::-1]
    return np.vstack([P,P*[1,1,-1]]),np.vstack([F,F[:,::-1]+len(P)]),np.vstack([U,U])
def keeper(rect,mid,nn,up):
    """brass loop on the front of the collar that holds the bell's ring"""
    x0,y0,w,h=rect;X=[];U=[]
    for a,o in((.016,.006),(.011,.0225),(-.006,.0225),(-.012,.006)):
        for e in(-1,1):X.append(mid+up*a+nn*o+np.array([0,0,BC[2]+e*.011]));U.append((x0+w*(.40+.06*e),y0+h*(.62-a*3)))
    F=[t for i in range(3) for t in((2*i,2*i+1,2*i+2),(2*i+1,2*i+3,2*i+2))];X,F=np.array(X),np.array(F)
    t=F[2];g=np.cross(X[t[1]]-X[t[0]],X[t[2]]-X[t[0]])
    if g@nn<0:F=F[:,::-1]
    return X,F,np.array(U)
