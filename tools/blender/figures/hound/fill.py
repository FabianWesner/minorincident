import numpy as np,cv2
from scipy.spatial import cKDTree
from scipy import ndimage as nd
from flow import flow
from raster import raster
import rig,parts
from paint import lin,srgb,st,W,H,pic,alb,bad,has,ii,P,N,proj,aw,Q0,C0,band,near,d,C,shade,wt,world,TI,sh,RESERVE
rng=np.random.default_rng(3)
conf=st(.001,.05,aw)
# base colour: the scan's own colours without wounds and claws, matched to the picture
o=np.load('oldcol.npz');op,oc=o['p'],lin(o['c'])
red=(oc[:,1]<.32*oc[:,0]);dark=oc.max(1)<.10;good=~red&~dark
tree=cKDTree(op[good]);cc=oc[good]
sub=np.arange(0,len(P),7);_,j=tree.query(P[sub],k=700,workers=4);b=np.median(cc[j[:,::7]],1)*.5+cc[j].mean(1)*.5
k=conf[sub]>.9;lp=cKDTree(P[sub][k]);_,jj=lp.query(P[sub],k=400,workers=4)
r=np.median(proj[sub][k][jj[:,::4]]/np.maximum(b[k][jj[:,::4]],.02),1)
g=np.median(proj[sub][k]/np.maximum(b[k],.02),0);print('gain',g)
r=np.clip(r,.75*g,1.3*g);base=b*(r*.5+g*.5)
T=cKDTree(P[sub]);dd,j=T.query(P,k=12,workers=4);w=1/(dd**2+1e-5);base=(base[j]*w[...,None]).sum(1)/w.sum(1)[:,None]
# detail layer of the picture
m=((TI>=0)&~bad).astype(np.float32);G=lambda x,s:nd.gaussian_filter(x,s)
mm=G(m,16)+1e-4;low=np.stack([G(alb[...,c]*m,16)/mm for c in range(3)],-1);det=np.clip(alb/np.maximum(low,.02),.12,3.2)
ok=G(m,5)
redpic=(pic[...,1]<.3*pic[...,0])&(pic[...,0]>.05);ok*=1-np.clip(G(redpic.astype(np.float32),6)*4,0,1)
detlum=det@np.array([.35,.5,.15]);det=.65*det+.35*detlum[...,None]
# exemplars
i=np.clip(Q0.astype(int),0,[pic.shape[1]-1,pic.shape[0]-1]);o_=ok[i[:,1],i[:,0]]
notface=~((P[:,0]>.56)&(P[:,1]>.5));cand=np.flatnonzero((C0>.42)&(o_>.97)&(aw>.05)&notface&(P[:,1]>.17))
cat=lambda p:np.where((p[:,1]<.33)|((p[:,0]>.56)&(p[:,1]<.70)),0,1)   # 0 short, 1 long
cand=cand[rng.permutation(len(cand))[:6000]];cc_=cat(P[cand]);tcand=[cand[cc_==c] for c in(0,1)];print('exemplars',[len(c) for c in tcand])
need=np.flatnonzero(conf<.995);TP=cKDTree(P[need]);out=np.ones((len(P),3));fl=flow(P[need],N[need])
pts=need[rng.permutation(len(need))];cent=[];tc=None;gap=.030
grid={}
for q in pts:
    key=tuple((P[q]/gap).astype(int));c_=0
    if any(np.linalg.norm(P[z]-P[q])<gap for dx in(-1,0,1) for dy in(-1,0,1) for dz in(-1,0,1) for z in grid.get((key[0]+dx,key[1]+dy,key[2]+dz),())): continue
    grid.setdefault(key,[]).append(q);cent.append(q)
cent=np.array(cent);cent=cent[np.argsort(P[cent,0]*1+P[cent,1]*.7+rng.normal(0,.02,len(cent)))];print('patches',len(cent))
FC=flow(P[cent],N[cent]);cov=np.zeros(len(P))
noise=nd.gaussian_filter1d(rng.standard_normal(4096),3,mode='wrap');noise/=noise.std()
for n_,q in enumerate(cent):
    t=FC[n_];s=np.cross(N[q],t);nb=need[TP.query_ball_point(P[q],.075)];nb=nb[(N[nb]@N[q])>.15]
    D=P[nb]-P[q];a=D@t;b_=D@s;c=cat(P[q][None])[0]
    pool=tcand[c];pick=pool[rng.integers(len(pool),size=24)]
    # prefer an exemplar lit and foreshortened well
    e=pick[np.argmax(C0[pick]+.3*rng.random(24)-2*np.abs(np.log((base[pick].sum(1)+.05)/(base[q].sum()+.05)))*.25)]
    te=flow(P[e][None],N[e][None])[0];se=np.cross(N[e],te);flip=1 if rng.random()<.5 else -1
    we,_=world(P[[e]*3]+np.array([[0,0,0],te*.01,se*.01]),N[[e]*3],wt[[e]*3],1);pe,_=rig.project(we)
    sc=(1.,1.35)[c];px=pe[0]+(a[:,None]/sc*(pe[1]-pe[0])+flip*b_[:,None]/sc*(pe[2]-pe[0]))/.01
    v=np.stack([nd.map_coordinates(det[...,z],[px[:,1]-.5,px[:,0]-.5],order=1,mode='nearest') for z in range(3)],-1)
    o2=nd.map_coordinates(ok,[px[:,1],px[:,0]],order=1,mode='constant')
    ra,rb=(.062,.042)
    rr=np.sqrt((a/ra)**2+(b_/rb)**2)+.17*noise[(b_*2600+n_*97).astype(int)%4096]*(a>-.01)
    al=(1-st(.62,.95,rr))*st(.5,.9,o2)
    out[nb]=out[nb]*(1-al[:,None])+v*al[:,None];cov[nb]=1-(1-cov[nb])*(1-al)
print('uncovered',(cov[need]<.5).mean())
out=np.clip(out,.05,3)**1.35
# strands: noise combed along the coat, fine hairs over broader locks
from numba import njit
def comb(sigma,reach,seed):
    g=np.random.default_rng(seed).standard_normal((H,W));g=nd.gaussian_filter(g,sigma);g/=g.std();g[~has]=0
    return walk_(g.astype(np.float64),has,VX,VY,reach)
@njit
def walk_(g,has,vx,vy,reach):
    H_,W_=g.shape;o=np.zeros_like(g)
    for y in range(H_):
        for x in range(W_):
            if not has[y,x]: continue
            s=g[y,x];n=1
            for d in(1.,-1.):
                a,b=x+.5,y+.5;u,v=vx[y,x],vy[y,x]
                for k in range(reach):
                    a+=u*d;b+=v*d;i,j=int(a),int(b)
                    if i<0 or j<0 or i>=W_ or j>=H_ or not has[j,i]: break
                    p,q=vx[j,i],vy[j,i]
                    if p*u+q*v<0: p,q=-p,-q
                    u,v=p,q;s+=g[j,i];n+=1
            o[y,x]=s/np.sqrt(n)
    return o
Pi=np.full((H,W,3),np.nan);Pi[has]=P;dx=np.gradient(Pi,axis=1)[has];dy=np.gradient(Pi,axis=0)[has];tt=flow(P,N)
aa=(dx*dx).sum(1);bb=(dx*dy).sum(1);cc2=(dy*dy).sum(1);e1=(dx*tt).sum(1);e2=(dy*tt).sum(1);dt=aa*cc2-bb*bb+1e-18
VX=np.zeros((H,W));VY=np.zeros((H,W));p1=(cc2*e1-bb*e2)/dt;p2=(aa*e2-bb*e1)/dt;l=np.hypot(p1,p2)+1e-12;VX[has]=np.nan_to_num(p1/l);VY[has]=np.nan_to_num(p2/l)
nz=lambda q:(q-q[has].mean())/q[has].std()
hair=nz(comb(.9,26,1))[has];tress=nz(comb(3.2,44,2))[has]
coarse=np.where(P[:,1]<.2,.55,1.)*(.25+.75*st(.002,.02,np.abs(P[:,2])))
out=out*np.exp(np.clip(.17*hair+.21*tress,-.75,.42)*coarse)[:,None]*np.array([1,1.,1.])
filled=base*out
# collar underside stays dark, mouth lining stays wet
mouth=(P[:,0]>.6)&(P[:,1]<.76)&(P[:,1]>.6)
filled[mouth]=(base*(.8+.2*out))[mouth]
# tame rims that the picture lights harder than the game
lum=lambda c:c@np.array([.3,.6,.1])
PJ=proj.copy()
sm=np.zeros((H,W));sw=np.zeros((H,W));sm[has]=lum(proj)*(conf>.5);sw[has]=conf>.5
s1=(G(sm,14)/(G(sw,14)+1e-3))[has];bl=np.zeros((H,W));bl[has]=lum(base);hw=np.zeros((H,W));hw[has]=1
b1=(G(bl,14)/(G(hw,14)+1e-3))[has];q=s1/np.maximum(b1,.02);f=np.where(q>1.12,(1.12/np.maximum(q,1e-3))**.75,1)
head=(P[:,0]>.56)&(P[:,1]>.5);f=np.where(head,np.maximum(f,.75),f);PJ*=f[:,None]
hue=base/np.maximum(lum(base),.02)[:,None];over=np.clip((lum(PJ)/np.maximum(lum(base),.02)-1.12)/.7,0,1)*~head*.8;PJ=PJ*(1-over[:,None])+(hue*(lum(PJ)*.55+lum(base)*.6)[:,None])*over[:,None]
# pale and greenish edges of the picture's lit locks go back to the coat's hue
satu=lambda c:1-c.min(1)/np.maximum(c.max(1),.02)
fade=st(.05,.3,satu(base)-satu(PJ))*(1-st(.60,.66,P[:,0]))*st(.18,.3,P[:,1])*st(.12,.3,lum(PJ));green=st(.86,1.,PJ[:,1]/np.maximum(PJ[:,0],.02))*(P[:,0]<.62)
fade=np.maximum(fade*.85,green)[:,None];PJ=PJ*(1-fade)+hue*lum(PJ)[:,None]*.85*fade
c=conf[:,None];res=PJ*c+filled*(1-c)
# the picture's hard shadow between ear and collar is not part of the coat
bd=parts.band(P);torn=st(.028,.04,bd)*(1-st(.10,.13,bd))*st(.56,.62,P[:,1])*(1-st(.84,.9,P[:,1]))*(P[:,0]<.5)*st(.35,.6,1-lum(res)/np.maximum(lum(base),.02));res=res*(1-torn[:,None])+filled*torn[:,None]
# across the cuts of the texture both sides share one set of strands, averaged along the coat
edge=nd.distance_transform_edt(has)[has];near_=np.flatnonzero((edge<15)&(np.abs(P[:,2])>.003)&~((P[:,0]>.57)&(P[:,1]>.56)&(P[:,1]<.79))&(np.linalg.norm(P-np.array([.6815,.8505,.0785]),axis=1)>.07))
TS=cKDTree(P);seam=res.copy()
for part in np.array_split(near_,max(1,len(near_)//40000)):
    _,j=TS.query(P[part],k=160,workers=4);D=P[j]-P[part][:,None];al_=(D*tt[part][:,None]).sum(2);ac=np.linalg.norm(D-al_[...,None]*tt[part][:,None],axis=2)
    w=np.exp(-(ac/.0022)**2-(al_/.012)**2)*np.clip((N[j]*N[part][:,None]).sum(2),0,1)*(.03+np.clip(edge[j]/15,0,1));w/=w.sum(1)[:,None]+1e-9
    k_=(1-st(3,14,edge[part]))[:,None]
    seam[part]=res[part]*(1-k_)+(res[j]*w[...,None]).sum(1)*k_
res=seam
# eye socket under the lens: a wet dark lid
ey=np.array([.6815,.8505,.0785]);r_=np.linalg.norm((P-ey)*[.6,1,1],axis=1);gl=(1-st(.030,.058,r_))*.6;e=1-st(.026,.034,r_);res=res*(1-e[:,None])+np.array([.05,.008,.008])*e[:,None]
glow=gl*(1-e)
# inside of the cheeks and jaw: dark wet gum, never fur
inner=st(.575,.60,P[:,0])*(1-st(.765,.775,P[:,0]))*st(.585,.60,P[:,1])*(1-st(.752,.765,P[:,1]))*st(.12,.35,-N[:,2])*(P[:,2]>.004);res=res*(1-inner[:,None])+np.array([.13,.014,.018])*inner[:,None]
wall=st(.60,.63,P[:,0])*(1-st(.676,.684,P[:,0]))*(1-st(.054,.062,np.abs(P[:,2])))*st(.60,.62,P[:,1])*(1-st(.70,.715,P[:,1]))*st(.3,.6,N[:,0]);res=res*(1-wall[:,None])+np.array([.12,.012,.016])*wall[:,None]
# floor of the mouth under the tongue
fl=parts.floor(P+np.array([0,.017,0]),N);fl=np.maximum(fl,parts.floor(P,N))[:,None];res=res*(1-fl)+np.array([.11,.010,.014])*fl
# roof of the mouth: dark wet red with ridges
roof=(1-st(.060,.068,np.abs(P[:,2])))*st(.585,.61,P[:,0])*(1-st(.764,.772,P[:,0]))*st(.690,.700,P[:,1])*(1-st(.77,.78,P[:,1]))*st(.1,.35,-N[:,1])
res=res*(1-roof[:,None])+np.array([.15,.016,.018])*(.9+.12*np.sin(P[:,0:1]*620+3*np.abs(P[:,2:3])*60))*(1-.45*st(.03,.06,np.abs(P[:,2:3])))*roof[:,None]
sole=st(.45,.8,-N[:,1])*(1-st(.035,.055,P[:,1]));res=res*(1-sole[:,None])+np.array([.055,.032,.026])*sole[:,None]
img=np.zeros((H,W,3));img[has]=res;gi=np.zeros((H,W));gi[has]=glow
# reserve: collar, bell, teeth
x0,y0,rw,rh=RESERVE
length=rw-8
# even worn leather all the way round, stitched along both edges
v_=(np.arange(56)+.5)/56;n1=G(rng.standard_normal((56,length)),(1.1,1.6));n1/=n1.std();n2=G(rng.standard_normal((56,length)),(5,16));n2/=n2.std()
bev=st(.08,.2,v_)*(1-st(.8,.92,v_));shine=.80+.42*np.exp(-((v_-.36)/.2)**2)
lea=np.array([.205,.0125,.0135])*((.42+.58*bev)*shine)[:,None,None]*np.exp(.10*n1+.15*n2)[...,None]
xx=np.arange(length)
for c0 in(.235,.765):
    groove=np.exp(-((v_-c0)/.040)**2)[:,None];lea*=(1-.45*groove)[...,None]
    ph_=(xx%17)/17.;on=(st(.10,.2,ph_)*(1-st(.72,.82,ph_)))[None]*(1-st(.004,.020,np.abs(v_[:,None]-c0+.03*(ph_[None]-.45))))
    lea=lea*(1-on[...,None])+np.array([.33,.13,.065])*on[...,None]
full=lea
img[y0:y0+56,x0+4:x0+rw-4]=full;img[y0:y0+56,x0:x0+4]=full[:,:1];img[y0:y0+56,x0+rw-4:x0+rw]=full[:,-1:]
s=136;v,u=np.mgrid[0:s,0:s]/s;py=612+(v-.03)/.94*147;px=827+(u-.5)/.47*61+np.clip((.33-v)/.3,0,1)*20
bc=np.stack([nd.map_coordinates(pic[...,c],[py,px],order=1) for c in range(3)],-1)/shade(np.array([[.8,.2,.5]])/.96)[0]
g_=lum(bc)[...,None];bc=(bc*.5+g_*np.array([1.75,.80,.20])*.6)*.56;img[y0+60:y0+60+s,x0:x0+s]=bc
v,u=np.mgrid[0:60,0:40]/60.;tq=st(.55,.95,v)[...,None];img[y0+64:y0+124,x0+144:x0+184]=np.array([.95,.88,.72])*(1-tq)+np.array([.30,.045,.04])*tq
# tongue: dark throat, pink wet tip, centre groove and a long highlight
v,u=np.mgrid[0:132,0:110]/np.array([132.,110.])[:,None,None];a_=(u-.5)/.42;tn=G(rng.standard_normal(v.shape),1.3);tn/=tn.std()
tg=np.array([.16,.014,.022])*(1-st(.12,.48,v))[...,None]+np.array([.56,.085,.095])*st(.12,.48,v)[...,None]
tg*=((1-.45*np.exp(-(a_/.10)**2))*(1-.35*st(.7,1.,np.abs(a_)))*np.exp(.07*tn))[...,None]
wet=np.exp(-((np.abs(a_)-.42)/.13)**2)*st(.38,.62,v)*(1-st(.86,.98,v));tg+=np.array([.34,.25,.25])*(wet*(.75+.25*np.sin(v*31+a_*3)))[...,None]
img[y0+62:y0+194,x0+192:x0+302]=tg
v,u=np.mgrid[0:60,0:40]/np.array([60.,40.])[:,None,None];img[y0+64:y0+124,x0+312:x0+352]=np.array([.030,.021,.019])*(1+1.8*np.exp(-((u-.42)/.12)**2))[...,None]
# gutters
hh=has.copy();hh[y0:y0+rh,x0:x0+rw]=1;hh[y0+60:,x0+304:]=0;hh[y0+64:y0+124,x0+312:x0+352]=1
dd,idx=nd.distance_transform_edt(~hh,return_indices=True);img=img[idx[0],idx[1]];np.save('glow.npy',gi[idx[0],idx[1]])
out8=(srgb(np.clip(img,0,1))*255).round().astype(np.uint8);cv2.imwrite('atlas.png',out8[:,:,::-1]);np.savez('surface.npz',P=P,N=N,c=res,g=glow)
