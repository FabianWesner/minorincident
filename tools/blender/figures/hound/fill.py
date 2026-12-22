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
out=np.clip(out,.05,3)**1.35;filled=base*out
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
c=conf[:,None];res=PJ*c+filled*(1-c)
# eye socket under the lens: a wet dark lid
ey=np.array([.6815,.8505,.0785]);r_=np.linalg.norm((P-ey)*[.6,1,1],axis=1);e=1-st(.026,.034,r_);res=res*(1-e[:,None])+np.array([.05,.008,.008])*e[:,None]
sole=st(.45,.8,-N[:,1])*(1-st(.035,.055,P[:,1]));res=res*(1-sole[:,None])+np.array([.055,.032,.026])*sole[:,None]
img=np.zeros((H,W,3));img[has]=res
# reserve: collar, bell, teeth
x0,y0,rw,rh=RESERVE
rg=np.load('ring0.npz');ss=np.linspace(0,1,rw-8);rad=np.stack([np.interp(ss,rg['s'],rg['rad'][:,c]) for c in range(3)],-1);B=np.stack([np.interp(ss,rg['s'],rg['B'][:,c]) for c in range(3)],-1);nn=np.stack([np.interp(ss,rg['s'],rg['n'][:,c]) for c in range(3)],-1)
strip=np.zeros((56,rw-8,3));vis=np.zeros((56,rw-8))
tb=cKDTree(d['hv']);wq=d['hW'][tb.query(rad)[1]];wq=wq/wq.sum(1)[:,None]
w_,n__=world(rad+nn*.02,nn,wq,1);qc,_=rig.project(w_)
top=np.array([(590,345),(600,400),(640,480),(710,560),(800,610),(870,610),(930,585)],float);bot=np.array([(575,350),(572,410),(610,510),(680,600),(760,655),(830,668),(900,640),(935,600)],float)
def walk(L,n=600):
    c=np.r_[0,np.cumsum(np.linalg.norm(np.diff(L,axis=0),axis=1))];return np.stack([np.interp(np.linspace(0,c[-1],n),c,L[:,k]) for k in(0,1)],-1)
tp,bt=walk(top),walk(bot);mid=(tp+bt)/2;dm,um=cKDTree(mid).query(qc);seen=np.flatnonzero((dm<30)&(um>8)&(um<590));a0,a1=seen.min(),seen.max();print('collar seen',a0,a1,um[a0],um[a1])
xs=np.arange(rw-8);uu=np.interp(xs,seen,um[seen]);rate=(um[a1]-um[a0])/(a1-a0)
uu=np.where(xs>a1,um[a1]-(xs-a1)*rate,uu);uu=np.where(xs<a0,um[a0]+(a0-xs)*rate,uu);uu=np.clip(nd.gaussian_filter1d(uu,4),6,590)
ed=[np.stack([np.interp(uu,np.arange(600),e[:,k]) for k in(0,1)],-1) for e in(tp,bt)]
full=np.zeros((56,rw-8,3))
for y in range(56):
    f_=.17+.70*(y+.5)/56;p=ed[1]*(1-f_)+ed[0]*f_;full[y]=np.stack([nd.map_coordinates(pic[...,c],[p[:,1],p[:,0]],order=1) for c in range(3)],-1)
lowc=G(lum(full),(30,30));full=full*np.clip(.085/np.maximum(lowc,.004),.6,3.2)[...,None]
img[y0:y0+56,x0+4:x0+rw-4]=full;img[y0:y0+56,x0:x0+4]=full[:,:1];img[y0:y0+56,x0+rw-4:x0+rw]=full[:,-1:]
s=136;v,u=np.mgrid[0:s,0:s]/s;py=612+(v-.03)/.94*147;px=827+(u-.5)/.47*61+np.clip((.33-v)/.3,0,1)*20
bc=np.stack([nd.map_coordinates(pic[...,c],[py,px],order=1) for c in range(3)],-1)/shade(np.array([[.8,.2,.5]])/.96)[0]
img[y0+60:y0+60+s,x0:x0+s]=bc
v,u=np.mgrid[0:60,0:40]/60.;tq=st(.55,.95,v)[...,None];img[y0+64:y0+124,x0+144:x0+184]=np.array([.80,.68,.47])*(1-tq)+np.array([.36,.10,.07])*tq
# gutters
hh=has.copy();hh[y0:y0+rh,x0:x0+rw]=1;hh[y0+60:,x0+190:]=0
dd,idx=nd.distance_transform_edt(~hh,return_indices=True);img=img[idx[0],idx[1]]
out8=(srgb(np.clip(img,0,1))*255).round().astype(np.uint8);cv2.imwrite('atlas.png',out8[:,:,::-1]);np.savez('surface.npz',P=P,N=N,c=res)
