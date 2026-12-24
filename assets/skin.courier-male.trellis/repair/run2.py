from paint import *
import io
m,sel,P,F,W,X,N,part=surface('model.glb')
D=pickle.load(open('tx.pkl','rb')); globals().update(D)
r=np.load('ref.npz'); refc,rl=r['out'],r['lb']; means=pickle.load(open('means.pkl','rb')); s=np.load('scr.npz'); z=s['z']; vis=s['vis']
N_=NAMES.index
Q=pose(P,W,M[:1])[0]; Vw=np.array(d['view']).reshape(4,4).T; eye=-Vw[:3,:3].T@Vw[:3,3]
pq=np.einsum('ni,nij->nj',b,Q[F[ti]]); g=Q[F]; fn=np.cross(g[:,1]-g[:,0],g[:,2]-g[:,0]); nv=np.zeros_like(Q); [np.add.at(nv,F[:,i],fn) for i in range(3)]; nv/=np.linalg.norm(nv,axis=1)[:,None]+1e-12
nq=np.einsum('ni,nij->nj',b,nv[F[ti]]); nq/=np.linalg.norm(nq,axis=1)[:,None]+1e-9; e=eye-pq; e/=np.linalg.norm(e,axis=1)[:,None]; cos=(nq*e).sum(1)
ix=np.clip(sx[:,0].astype(int),0,837); iy=np.clip(sx[:,1].astype(int),0,1876)
zz=cv2.erode(np.where(z>1e8,9.,z).astype(np.float32),np.ones((3,3)))  # nearest surface around
hid=sx[:,2]-zz[iy,ix]>.02; inside=cv2.erode((vis>=0).astype(np.uint8),np.ones((9,9)))[iy,ix]>0
conf=smooth(.22,.5,cos)*~hid*inside*(capt==0)
pl=classify(old,rg,pos,nrm=nr)           # what the old skin shows
# old class without speckles
def vote(lbl,p,rad=.010,k=24,mask=None):
  sub=np.arange(0,len(p),5); t_=cKDTree(np.c_[p[sub],nr[sub]*.012]); di,j=t_.query(np.c_[p,nr*.012],k=k,distance_upper_bound=rad*1.6,workers=2); v=np.zeros((len(p),len(NAMES)),np.float32)
  for q in range(k): ok=j[:,q]<len(sub); v[np.nonzero(ok)[0],lbl[sub[j[ok,q]]]]+=1
  return v.argmax(1)
pl[(capt>=3)&(capt<=5)]=1; pl[(capt==6)|(capt==7)]=2; pl[capt==8]=0; pl[capt==9]=1
side_=(rg==1)&(np.abs(pos[:,2])>.105)&(pos[:,1]<.90)&(pos[:,1]>.62)&(pos[:,0]<.085)&(pos[:,0]>-.125); pl[side_&(pl==2)]=3
pk=(rg==1)&(pos[:,0]<-.13)&(pos[:,1]<.9); pl[pk&(pl==7)]=4
pks=pk&(np.abs(pos[:,2])>.095)&(pos[:,1]<.80); pl[pks&np.isin(pl,[2,5,1])]=4; pl[(rg==1)&(pos[:,0]>0)&(pos[:,1]<.74)&(pl==5)]=3
sock=(np.isin(rg,[3,4]))&(pos[:,1]<.147)&np.isin(pl,[6,1]); pl[sock]=2
def whitefront(p): return (np.abs(p[:,2])<.052)&(p[:,1]>.855)&(p[:,1]<1.0)&(p[:,0]>.09)
wf=whitefront(pos)&(rg<=1)&(capt==0); pl[wf]=2
zz_=np.abs(pos[:,2]); shz=(capt==0)&(rg<=2)&(zz_>.11)&(pos[:,1]>.885)&(pos[:,1]<.972)&(pos[:,0]>-.085)&(zz_<0); hoodw=(rg==1)&(pos[:,1]>.94)&(zz_<.165)
fixw=shz&~hoodw&((pl==2)|(pl==5)); pl[fixw]=3
own_=(capt==0)&(WW[:,2]<.5)&(np.abs(pos[:,2])>.105)&(pos[:,1]>.655)&(pos[:,1]<.905)&(pos[:,0]>-.128)&(pos[:,0]<.09)&(plane(pos*[1,1,1],np.sign(pos[:,2]))<-.002)
pl[own_&(pl==2)]=3
pl=vote(pl,pos)
pl[own_&(pl==2)]=3
az=pos*[1,1,1]; az[:,2]=np.abs(az[:,2]); n1=np.array([.301,-.846,.44]); n1/=np.linalg.norm(n1); n2=np.array([.5,-.74,.42]); n2/=np.linalg.norm(n2); wc=np.array([.111,.652,.343])
v1=az@n1; v2=(az-wc)@n2; arm_=(rg==2)&(capt==0)&(pos[:,1]>.59)&(pos[:,1]<.76)
wd=np.linalg.norm(az-wc,axis=1)
rx=sx[:,0]-.5; ry=sx[:,1]-.5
direct=sample(refc,rx,ry); dl=rl[iy,ix]
bad=(rl[iy,ix]<0); conf[bad]=0
sh=(np.abs(pos[:,2])>.112)&(pos[:,1]>.86)&(pos[:,1]<.965)&(rg<=2)&(capt==0); conf[sh&(dl!=pl)]=0; conf[wf]=0; hi_=(np.abs(pos[:,2])>.112)&(pos[:,1]>.93)&(pos[:,1]<1.03)&(rg<=2)&(dl==2)&np.isin(pl,[3,5]); conf[hi_]=0; conf[own_&(dl==2)&(pos[:,0]<.06)]=0
# other side: the same place mirrored
Mi=pos*[1,1,-1]; sub=np.nonzero(conf>.25)[0][::2]; t_=cKDTree(np.c_[pos[sub],nr[sub]*.02]); di,j=t_.query(np.c_[Mi,nr*[1,1,-1]*.02],distance_upper_bound=.022,workers=2)
ok=np.isfinite(di); src=sub[np.where(ok,j,0)]; cm=np.where(ok,conf[src]*(1-smooth(.010,.022,np.where(ok,di,1))),0)
# follow the surface smoothly: move the lookup by the remaining gap
mir=direct[src]; ml=dl[src]
cm=np.where((np.abs(pos[:,2])<.02),cm*.3,cm)
front=(rg==1)&(pos[:,0]>.03)
# without a matching class the mirrored colour would paint a pocket on a strap
same=(ml==pl)|(rg==4)|((rg==2)&(pos[:,1]<.74))
cm*=same; conf[sock|(np.isin(rg,[3,4])&(pos[:,1]<.147)&(dl==6))]=0; cm[(np.isin(rg,[3,4])&(pos[:,1]<.147)&(ml==6))|sock|((rg==1)&(ml==5)&(pos[:,1]<.74))|wf|(own_&(ml==2))|(sh&(pl==3)&(ml!=3))|((pos[:,1]>.93)&(pos[:,1]<1.03)&(ml==2)&np.isin(pl,[3,5]))]=0
print('direct',(conf>.5).mean(),'mirror',((cm>.5)&(conf<.5)).mean())
oc=np.clip(lin(old),0,1); out=np.zeros_like(oc); L=oc@[.2126,.7152,.0722]
for k,n in enumerate(NAMES):
  mk=pl==k
  if not mk.any(): continue
  mu=lin(means[n]); mL=mu@[.2126,.7152,.0722]; med=np.median(L[mk]); f=np.clip(L[mk]/med,.35,1.9)**.8; out[mk]=mu*f[:,None]
w1=conf[:,None]; w2=(cm*(1-conf))[:,None]; w0=1-w1-w2
# painted corgi badge and pack trims keep their own colours
badge=(pos[:,0]<-.2)&(pos[:,1]<.93)&(pos[:,1]>.60)&(rg==1)&(np.linalg.norm(np.minimum(old,1)-np.array(PAL['teal'])/255.,axis=1)>.33)
out[badge]=oc[badge]*[.92,.9,.85]
fl_=fixw|wf; out[wf]=lin(means['white'])*(.86+.14*smooth(.86,.93,pos[wf,1]))[:,None]; out[fixw]=lin(means['red'])
C=direct*w1+mir*w2+out*w0
# authored cuffs, strap and watch
ang=np.arctan2(az[:,0]-.09,az[:,2]-.27); rib=1+.16*np.cos(ang*34)
def band(mask,col,mod=1.): C[mask]=(lin(np.array(col)/255.)*(mod if np.isscalar(mod) else mod[mask][:,None]))
low=arm_&(v1>-.474); W_=means['white']*255; K_=means['dark']*255
band(low,means['skin']*255); 
band(low&(v1<-.449),K_,rib); band(low&(v1>=-.449)&(v1<-.4365),W_*.97,rib*.5+.5); band(low&(v1>=-.4365)&(v1<-.422),K_,rib)
band(low&(v1>=-.422)&(v1<-.4185),means['skin']*255*.62)
st=low&(np.abs(v2)<.0135); band(st,K_*.95,1+.10*np.cos(v2*1400)); band(low&(np.abs(np.abs(v2)-.0135)<.0018),K_*.5)
band(low&(wd<.0285),W_); band(low&(np.abs(wd-.0275)<.0022),W_*.45); band(low&(wd<.0185),means['red']*255*1.08); band(low&(np.abs(wd-.0188)<.0017),W_*.5); band(low&(np.linalg.norm(az-wc-[.004,.006,0],axis=1)<.005)&(wd<.0185),[236,150,130])
LB=np.where(conf>.5,dl,np.where(cm>.5,ml,pl)); LB[low]=7; LB[low&(v1>=-.4185)&(np.abs(v2)>.0145)&(wd>.029)]=1
np.savez('t2.npz',C=C,LB=LB,conf=conf,cm=cm,pl=pl,badge=badge)

# --- finish: face ground, underarm, strands
x,y,zc=pos.T; hs=(rg==0)&(LB==N_('skin'))
top,bot=lin(np.array([255,200,162])/255.),lin(np.array([238,150,116])/255.); grad=bot+(top-bot)*smooth(-.113,.021,y-1.222)[:,None]
eye_=np.hypot((np.abs(zc)-.064)/.053,(y-1.233)/.069); jaw=np.hypot(zc/.056,(y-1.155)/.040); mid_=np.hypot(zc/.044,(y-1.202)/.049); mk=np.minimum(np.minimum(eye_,jaw),mid_)
face=(rg==0)&(x>.04)&(mk<1.42)&(y<1.335)&(y>1.09)
# the shader draws eyes, brows and mouth: below them only plain skin, but a fringe that hangs in keeps its hair
fringe=(LB==N_('hair'))&(mk>1.12)&(y>1.285)
fk=(1-smooth(1.22,1.42,mk))*face*~fringe
C=C*(1-fk[:,None])+grad*fk[:,None]
sk=(LB==N_('skin'))&~(fk>.99); skm=lin(means['skin']); lumr=(C@[.2126,.7152,.0722])/(skm@[.2126,.7152,.0722]); near=np.where(rg==0,.75,.35)*sk
C=C*(1-near[:,None])+grad*np.clip(lumr,.5,1.25)[:,None]**.8*near[:,None]
ck=capt==1; C[ck]=lin(means['white'])*.72; tk=capt==2; C[tk]=np.where((x[tk]<-.088)[:,None],lin(means['teal'])*.75,lin(means['red'])*.82)
# strands where the target shows none: streaks that follow the locks down from the crown
w_=(1-np.maximum(conf,cm))*(LB==N_('hair')); az=np.arctan2(zc,x+.02); el=y-1.2
rs=np.random.RandomState(4); st_=np.zeros(len(x))
for fr,am in((23,.5),(41,.35),(77,.3)): st_+=am*np.sin(az*fr+3*np.sin(el*9+rs.rand()*6)+2.2*np.sin(az*7+el*14)+rs.rand()*6)
C*=np.exp(.20*st_*w_)[:,None]
# folds and locks: hollows of the body itself are darker where the target gives no shading
ed_=np.unique(np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0); hol=np.zeros(len(P)); cnt=np.zeros(len(P))
for a_,b_ in((ed_[:,0],ed_[:,1]),(ed_[:,1],ed_[:,0])):
  dv=P[b_]-P[a_]; ln=np.linalg.norm(dv,axis=1)+1e-6; np.add.at(hol,a_,(dv*N[a_]).sum(1)/ln); np.add.at(cnt,a_,1)
hol/=np.maximum(cnt,1); hv=np.einsum('ni,ni->n',b,hol[F[ti]]); un=(1-.6*np.maximum(conf,cm))*(capt==0)*(rg!=4)*(LB!=1)
C*=np.exp(np.clip(-1.5*hv,-.42,.16)*un)[:,None]
# shoes: a welt over a ribbed sole, laces over the tongue
sh_=np.isin(rg,[3,4])&(y<.15)&(nr[:,1]>-.5); fz=np.abs(zc)-.144; so=sh_&(y<.043)&(np.abs(nr[:,1])<.75); C[so]=lin(means['white'])*.98
C[so]*=(1-.30*np.exp(-((y[so]-.021)/.0022)**2)-.22*(np.cos(np.arctan2(fz[so],x[so]-.07)*30)>.72)*(y[so]<.019))[:,None]
C[sh_]*=(1-.55*np.exp(-((y[sh_]-.0445)/.0024)**2)*(np.abs(nr[sh_,1])<.8))[:,None]
lc=sh_&(np.abs(fz)<.030)&(x>.075)&(x<.165)&(y>.058)&(nr[:,0]+nr[:,1]>.55); q_=(x[lc]-.075)/.018+np.abs(fz[lc])*16; bar=np.abs((q_%1)-.5); C[lc]=lin(means['white'])*np.where(bar<.27,1.08,.50)[:,None]
# woven cloth grain, faint
gr=rs.standard_normal(cov.shape); gr=cv2.GaussianBlur(gr,(0,0),1.5); gr/=gr.std(); cloth=np.isin(LB,[N_('white'),N_('tan'),N_('red'),N_('teal')])*(1-np.maximum(conf,cm))
C*=np.exp(.055*gr[ys,xs]*cloth)[:,None]
# hands: skin that darkens between the fingers, a crease at the joint, nails
hd=(capt>=3)&(capt<=5); hb=grad*0+lin(np.array([244,168,126])/255.); C[hd]=hb[hd]
sgn=np.sign(zc); outw=nr[:,2]*sgn
fi=capt==4; C[fi]*=(1-.30*smooth(.45,.95,np.abs(nr[fi,0])))[:,None]; C[fi]*=(1-.16*np.exp(-((y[fi]-.514)/.0022)**2)*(outw[fi]>.2))[:,None]; C[hd]*=(1-.16*smooth(.1,.9,-outw[hd]))[:,None]
C[fi]*=(1-.22*smooth(.528,.546,y[fi])*(np.abs(nr[fi,0])>.3))[:,None]
kn=np.stack([np.exp(-((x-k)**2+(y-.547)**2)/.006**2) for k in(.1555,.13,.1045,.0805)]).max(0)*(capt==3)*(outw>.3); C*=(1+np.stack([0*kn,-.16*kn,-.20*kn],1))
nail=(fi&(y<.5005)&(outw>.55))|((capt==5)&(y<.541)&(nr[:,0]>.55)); C[nail]=lin(np.array([252,196,164])/255.)
cd=capt==6; C[cd]=lin(means['white'])*(1.06+.12*np.sign(np.sin(y[cd]*900+np.arctan2(nr[cd,2],nr[cd,0])*2)))[:,None]; C[capt==7]=lin(np.array([150,146,142])/255.)
# paler warmth on the pale cloth; front and back of the trousers in one tone
wh=LB==2; gy=(C@[.2126,.7152,.0722])[:,None]; C[wh]=(C*.55+gy*np.array([1.04,.995,.94])*.45)[wh]
tn=(LB==6); kv=np.maximum(conf,cm); C[tn]*=(1.20*kv+.86*(1-kv))[tn][:,None]
from trim import trim; C,LB=trim(C,LB,D,means,rs)
np.savez('t3.npz',C=C,LB=LB)
from out import *
im=atlas(srgb(C),cov,ys,xs,'lod0',AW,AH,BH,T); Image.fromarray(im).save('lod0.png')
# vertices
Pv,Nv,Wv=P[vm],N[vm],W[vm]; uvn=uv/[AW,AH]
j=cKDTree(m.a['POSITION'][m.a['_ROLE'][:,0]==0]).query(Pv)[1]; col=m.a['COLOR_0'][m.a['_ROLE'][:,0]==0][j]
write('lod0',m,sel,Pv,Nv,Wv,uvn,FF,col,'model.glb'); 
img=np.zeros(cov.shape+(3,)); img[ys,xs]=srgb(C); cv2.imwrite('t2.jpg',cv2.resize((np.clip(img,0,1)*255).astype(np.uint8)[...,::-1],None,fx=.6,fy=.6,interpolation=cv2.INTER_AREA))
