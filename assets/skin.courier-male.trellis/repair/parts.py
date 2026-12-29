# New fingers, thumbs and hood cords on the repaired body.
from cut import *
from scipy.spatial import cKDTree
from locks import *
PALM,FINGER,THUMB,CORD,TIP=3,4,5,6,7
def clip(P,F,W,X,part,s,on):
  """keep s>0 of the faces in `on`; returns the open loop"""
  P=list(P);W=list(W);nf,nx,np_=[],[],[]; seam={}; nxt={}
  def mid(a,b):
    k=(min(a,b),max(a,b))
    if k not in seam: t=s[a]/(s[a]-s[b]); P.append(P[a]*(1-t)+P[b]*t); W.append(W[a]*(1-t)+W[b]*t); seam[k]=len(P)-1
    return seam[k]
  for f,x,p,o in zip(F,X,part,on):
    sf=s[f]
    if not o or (sf>0).all(): nf.append(list(f));nx.append(x);np_.append(p);continue
    if (sf<=0).all(): continue
    k=[i for i in range(3) if (sf[i]>0)!=(sf[(i+1)%3]>0) and (sf[i]>0)!=(sf[(i+2)%3]>0)][0]
    a,b,c=[f[(k+i)%3] for i in range(3)]; ua,ub,uc=[x[(k+i)%3] for i in range(3)]; ab,ac=mid(a,b),mid(a,c); tb=s[a]/(s[a]-s[b]); tc=s[a]/(s[a]-s[c]); uab=ua*(1-tb)+ub*tb;uac=ua*(1-tc)+uc*tc
    if s[a]>0: nf.append([a,ab,ac]);nx.append(np.array([ua,uab,uac]));np_.append(p); nxt[ab]=ac
    else: nf+=[[ab,b,c],[ab,c,ac]];nx+=[np.array([uab,ub,uc]),np.array([uab,uc,uac])];np_+=[p,p]; nxt[ac]=ab
  loops=[];seen=set()
  for st in nxt:
    if st in seen: continue
    c=[st];seen.add(st)
    while nxt.get(c[-1]) not in seen and c[-1] in nxt: c.append(nxt[c[-1]]);seen.add(c[-1])
    loops.append(c)
  return np.array(P),np.array(nf),np.array(W),np.array(nx),np.array(np_),max(loops,key=len),loops
def details(P,F,W,X,names,part):
  n=names; I=n.index
  # ragged cords of the scan: pressed onto the shirt under the new ones
  a_=np.abs(P[:,2]); old=(a_<.075)&(P[:,1]>.70)&(P[:,1]<.94)&(P[:,0]>np.where(P[:,1]<.915,.1215,.119)); high=(a_>.026)&(a_<.062)&(P[:,1]>=.94)&(P[:,1]<.993)&(P[:,0]>.1175)
  P=P.copy(); P[old,0]=.108; P[high,0]=.1035
  P,F,X,part=cap(P,F,W,X,np.asarray(part),n)
  Pl,Fl,Wl,Xl,pl=[P],[F],[W],[X],[part]
  def add(p,f,w,kind):
    o=sum(map(len,Pl)); Pl.append(np.array(p));Fl.append(np.array(f)+o);Wl.append(np.array(w));Xl.append(np.full((len(f),3,3),np.nan));pl.append(np.full(len(f),kind))
  def tube(path,rad,wts,kind,sides=6,flat=1.,up=(1,0,0),close=True):
    path=np.array(path,float); p=[];w=[];f=[]; m=len(path)
    for i in range(m):
      t=path[min(i+1,m-1)]-path[max(i-1,0)]; t/=np.linalg.norm(t); u=np.array(up,float); u-=t*(u@t); u/=np.linalg.norm(u); v=np.cross(t,u)
      for k in range(sides): an=2*np.pi*k/sides; p.append(path[i]+rad[i]*(np.cos(an)*u*flat+np.sin(an)*v)); w.append(wts[i])
    for i in range(m-1):
      for k in range(sides): a=i*sides+k;b=i*sides+(k+1)%sides; f+=[[a,b,a+sides],[b,b+sides,a+sides]]
    if close:
      e=path[-1]+(path[-1]-path[-2])/np.linalg.norm(path[-1]-path[-2])*rad[-1]*.55; p.append(e); w.append(wts[-1]); o=(m-1)*sides
      f+=[[o+k,o+(k+1)%sides,len(p)-1] for k in range(sides)]
    # outward winding
    p=np.array(p); f=np.array(f); c=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]); mid_=p[f].mean(1); near=path[np.linalg.norm(mid_[:,None]-path[None],axis=2).argmin(1)]
    if ((c*(mid_-near)).sum(1)).sum()<0: f=f[:,::-1]
    add(p,f,w,kind)
  one=lambda **k:np.array([k.get(x,0.) for x in n])
  tree=cKDTree(P)
  def skinw(p):
    j=tree.query(p,k=4)[1]; return W[j].mean(0)
  for sg in(1,-1):
    top=[P[(np.abs(P[:,1]-y_)<.014)&(np.abs(P[:,2]-.043*sg)<.014),0].max() for y_ in(1.036,1.014)]
    pa=np.array([(top[0]-.006,1.037,.0430),(top[0]+.006,1.029,.0428),(max(top[1]+.005,.1235),1.005,.0415),(.1255,.962,.0400),(.1190,.915,.0390),(.1175,.862,.0385),(.117,.815,.039),(.1175,.783,.0395)])*[1,1,sg]
    ws=[skinw(p-[.01,0,0]) for p in pa]; tube(pa,[.0062,.0084,.0088,.0088,.0086,.0082,.0080,.0088],ws,CORD,up=(0,0,1),flat=1.15)
    tp=np.array([(.1175,.786,.0395),(.118,.757,.040)])*[1,1,sg]; tube(tp,[.0058,.0050],[ws[-1]]*2,TIP,up=(0,0,1))
  for i_,(p_,f_,x_) in enumerate(locks(P,F,W,n)):
    add(p_,f_,[one(head=1)]*len(p_),LOCK); Xl[-1]=np.concatenate([x_,0*x_[...,:1]+i_],2)
  for p_,f_,x_ in ears(): add(p_,f_,[one(head=1)]*len(p_),EAR); Xl[-1]=np.concatenate([x_,0*x_[...,:1]],2)
  P,F,W,X,part=[np.concatenate(v) for v in(Pl,Fl,Wl,Xl,pl)]
  for sg,S_ in((1,'R'),(-1,'L')):
    s=P[:,1]-.602; hand=(sg*P[:,2]>.2)&(W[:,[i for i,x in enumerate(n) if any(k in x for k in ARM)]].sum(1)>.5); on=hand[F].all(1)
    P,F,W,X,part,loop,loops=clip(P,F,W,X,part,s,on); 
    Pl,Fl,Wl,Xl,pl=[P],[F],[W],[X],[part]
    H=one(**{'hand'+S_:1}); ring0=P[loop]; c0=ring0.mean(0)
    ang=np.unwrap(np.arctan2(sg*(ring0[:,2]-c0[2]),ring0[:,0]-c0[0])); m=len(loop)
    # even the angles out along the palm
    even=ang[0]+(np.arange(m)/m)*2*np.pi*np.sign(ang[-1]-ang[0])
    spec=[(.588,.1375,.3055,.0555,.0340),(.570,.1310,.3055,.0570,.0330),(.553,.1240,.3040,.0565,.0295),(.540,.1185,.3025,.0535,.0250),(.531,.117,.302,.046,.0165)]
    p=[];w=[];f=[]
    for r_,(y,cx,cz,hx,hz) in enumerate(spec):
      k=min(1,(r_+1)/3); an=ang*(1-k)+even*k
      for a in an:
        c_,s_=np.cos(a),np.sin(a); q=(abs(c_)**2.6+abs(s_)**2.6)**(-1/2.6); p.append((cx+hx*c_*q,y,sg*(cz+hz*s_*q))); w.append(H)
    p.append((.117,.528,sg*.302)); w.append(H)
    ids=lambda r_,k:(-1-(k%m)) if r_<0 else r_*m+k%m
    for r_ in range(-1,len(spec)-1):
      for k in range(m): f+=[[ids(r_,k),ids(r_,k+1),ids(r_+1,k)],[ids(r_,k+1),ids(r_+1,k+1),ids(r_+1,k)]]
    f+=[[ids(len(spec)-1,k),ids(len(spec)-1,k+1),len(p)-1] for k in range(m)]
    o=len(P); f=np.array(f); g=np.where(f<0,np.array(loop)[np.clip(-1-f,0,m-1)],f+o); pn=np.r_[P,np.array(p)]; c=np.cross(pn[g[:,1]]-pn[g[:,0]],pn[g[:,2]]-pn[g[:,0]]); 
    if (c*(pn[g].mean(1)-np.array([.127,.565,sg*.304]))).sum()<0: g=g[:,::-1]
    Pl.append(np.array(p));Wl.append(np.array(w));Fl.append(g);Xl.append(np.full((len(g),3,3),np.nan));pl.append(np.full(len(g),PALM))
    # fingers
    for x,r,L,bones in((.1555,.0148,.064,{'index':1}),(.1300,.0153,.070,{'middle':1}),(.1045,.0147,.066,{'middle':.45,'little':.55}),(.0805,.0130,.053,{'little':1})):
      z0=.3025; path=[(x,.549,z0),(x+.001,.536,z0),(x+.002,.549-.52*L,z0-.003),(x+.002,.549-.66*L,z0-.0055),(x+.001,.549-L*.98,z0-.011)]
      B=one(**{b_+S_:v for b_,v in bones.items()}); T_=one(**{b_+'Tip'+S_:v for b_,v in bones.items()})
      tube(np.array(path)*[1,1,sg],[r*.92,r*1.02,r,r*.97,r*.74],[H*.7+B*.3,B*.8+H*.2,B*.75+T_*.25,B*.25+T_*.75,T_],FINGER,sides=7,flat=1.0,up=(1,0,0))
    th=np.array([(.163,.597,.297),(.174,.578,.283),(.180,.558,.271),(.182,.543,.263),(.181,.526,.257)])*[1,1,sg]; TB=one(**{'thumb'+S_:1})
    tube(th,[.0175,.0190,.0172,.0162,.0120],[H,H*.45+TB*.55,TB,TB,TB],THUMB,sides=7,up=(1,0,.6*sg))
    P,F,W,X,part=[np.concatenate(v) for v in(Pl,Fl,Wl,Xl,pl)]
  # unused points out
  u,inv=np.unique(F,return_inverse=True); return P[u],inv.reshape(-1,3),W[u],X,part
