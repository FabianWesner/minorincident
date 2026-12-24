# The scan's lumpy hair becomes a smooth dark cap under a few large swept locks; the ears are new shells with a rim and a bowl.
from cut import *
LOCK,EAR=8,9; C0=np.array([-.04,1.28,0.])
# root, middle, tip as azimuth/elevation (degrees round the head, 0 = face, + = his right), half width, lift at the middle and at the tip
LOCKS=[
 # fringe, combed from the parting above his left eye
 (-4,60, 36,52, 66,8, .050,.034,.050),(-2,52, 20,35, 33,0, .040,.024,.026),(-7,50, 4,25, 13,-3, .032,.018,.016),(-13,50,-20,26,-11,-1, .030,.016,.014),(-12,53,-36,32,-34,0, .038,.022,.024),(-14,58,-54,44,-67,7, .047,.032,.048),
 # in front of the ears
 (66,30, 63,4, 50,-20, .027,.018,.016),(-66,30,-63,4,-51,-19, .027,.018,.016),
 # sides, two rows
 (34,66, 86,50, 104,12, .056,.038,.062),(-42,66,-90,48,-106,10, .056,.036,.060),(86,34, 96,8, 116,-13, .046,.030,.052),(-86,34,-97,8,-117,-14, .046,.030,.052),
 (96,64, 128,38, 142,10, .058,.038,.064),(-100,64,-132,36,-145,8, .058,.038,.062),(118,24, 126,0, 143,-21, .046,.032,.056),(-118,24,-127,0,-146,-22, .046,.032,.056),
 # back
 (140,72, 166,42, 174,12, .060,.038,.062),(-150,68,-172,38,-166,4, .058,.038,.060),(160,28, 160,2, 168,-24, .052,.032,.054),(-168,14,-174,-12,-172,-36, .050,.030,.044),
 # nape
 (112,-4, 122,-24, 126,-44, .040,.018,.030),(-112,-4,-122,-24,-126,-44, .040,.018,.030),(146,-12, 150,-32, 154,-47, .044,.018,.032),(-142,-12,-148,-32,-150,-47, .044,.018,.032),
 # crown: one tall flame, a small one before it, one over the back
 (-52,58, 36,86, 72,68, .050,.052,.108),(-66,54,-52,70,-20,72, .036,.036,.088),(20,78, 150,84, 172,52, .058,.034,.054)]
def direction(a,e): a,e=np.radians(a),np.radians(e); return np.array([np.cos(a)*np.cos(e),np.sin(e),np.sin(a)*np.cos(e)])
def reach(tri,dr):
  """how far the head goes out from its centre"""
  a,b,c=tri[:,0]-C0,tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]; h=np.cross(np.broadcast_to(dr,c.shape),c); de=(b*h).sum(1); ok=np.abs(de)>1e-10; q=np.where(ok,de,1)
  u=-(a*h).sum(1)/q; g=np.cross(-a,b); v=(g@dr)/q; t=(c*g).sum(1)/q; k=ok&(u>=0)&(v>=0)&(u+v<=1)&(t>.05); return t[k].max() if k.any() else .15
def outward(p,f,inside):
  c=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]); return f[:,::-1] if (c*(p[f].mean(1)-inside)).sum()<0 else f
def cap(P,F,W,X,part,names,goal=190):
  """smooths the scanned hair, draws it in and thins it out; the ears of the scan are pressed to the head, the forehead, the knotted cords and the shreds inside the hood are smoothed"""
  P=P.copy(); x,y,z=P.T; a=np.abs(z); head=W[:,names.index('head')]>.5
  ear=head&(x>-.085)&(x<.045)&(y>1.10)&(y<1.232)&(a>.112); face=(x>.03)&(y<1.305)&(a<.125)
  hair=head&(y>1.105)&~ear&~face&~((x>.0)&(y<1.225))
  e=np.unique(np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0); e=np.r_[e,e[:,::-1]]; n=np.maximum(np.bincount(e[:,0],minlength=len(P)),1)[:,None]
  brow=head&(x>.03)&(y>1.236)&(y<1.40)&(a<.135); mv=hair|ear|brow; knot=((a<.078)&(y>.925)&(y<1.05)&(x>.055)|(a<.060)&(y>.70)&(y<.94)&(x>.09))&~head
  for _ in range(24): g=np.zeros_like(P); np.add.at(g,e[:,0],P[e[:,1]]); P[mv]=.4*P[mv]+.6*(g/n)[mv]; P[knot]=.6*P[knot]+.4*(g/n)[knot]
  bowl=(P[:,0]<.0)&(P[:,0]>-.19)&(P[:,1]>1.02)&(P[:,1]<1.118)&(np.abs(P[:,2])<.128)&~hair
  for _ in range(20): g=np.zeros_like(P); np.add.at(g,e[:,0],P[e[:,1]]); P[bowl]=.45*P[bowl]+.55*(g/n)[bowl]
  P[ear,2]=np.sign(P[ear,2])*np.minimum(np.abs(P[ear,2]),.126)
  d_=P[hair]-C0; r=np.linalg.norm(d_,axis=1); up=np.clip((P[hair,1]-1.22)/.10,0,1); lim=np.where(P[hair,0]>.04,1.,.965+.085*up); P[hair]=C0+d_*lim[:,None]
  # short edges inside the cap fold up
  F=F.copy(); live=np.ones(len(F),bool); inner=hair.copy(); inner[np.unique(e[~hair[e].all(1)])]=False; tris=lambda:(live&hair[F].all(1)).sum()
  while tris()>goal:
    at={}
    for i in np.nonzero(live)[0]:
      for v in F[i]: at.setdefault(v,[]).append(i)
    q=[(np.linalg.norm(P[u]-P[v]),u,v) for u,v in e if inner[u] and hair[v] and u in at and v in at]; q.sort(); done=set(); hit=0
    for _,u,v in q:
      fs=at[u]; ring={w for i in fs for w in F[i]}
      if v not in ring or ring&done or len(ring&{w for i in at[v] for w in F[i]}-{u,v})!=2: continue
      rest=[i for i in fs if v not in F[i]]; nw=np.array([[v if w==u else w for w in F[i]] for i in rest]); nn=lambda f:np.cross(P[f[:,1]]-P[f[:,0]],P[f[:,2]]-P[f[:,0]])
      if not len(rest): continue
      A,B=nn(F[rest]),nn(nw)
      if ((A*B).sum(1)<.6*np.linalg.norm(A,axis=1)*np.linalg.norm(B,axis=1)).any(): continue
      F[rest]=nw; live[[i for i in fs if i not in rest]]=False; done|=ring; hit+=1
      if tris()<=goal: break
    if not hit: break
  print('cap',tris()); return P,F[live],X[live],part[live]
def ears(segs=12):
  """rim, bowl; x per corner = place across the ear (0 centre .. 1 back edge), 0"""
  out=[]
  for sg in(1,-1):
    p=[];q=[];f=[]
    for rr,o in((1.0,-.020),(1.06,.006),(.90,.014),(.70,.004),(.36,-.008)):
      for k in range(segs):
        an=2*np.pi*k/segs+.3; u,v=np.cos(an)*rr,np.sin(an)*rr; x=-.016+.033*u-.006*v; y=1.170+.041*v*(1 if v>0 else .90); p.append((x,y,sg*(.134+o*.9-.42*(x+.016)+.12*(y-1.17)))); q.append((rr if o>=0 or rr<.8 else 1.2,0))
    p.append((-.010,1.168,sg*.122)); q.append((0,0)); R=5
    for i in range(R-1):
      for k in range(segs): a,b=i*segs+k,i*segs+(k+1)%segs; f+=[[a,b,a+segs],[b,b+segs,a+segs]]
    f+=[[(R-1)*segs+k,(R-1)*segs+(k+1)%segs,len(p)-1] for k in range(segs)]
    p,f=np.array(p),np.array(f); c=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]])
    if c[-segs:,2].sum()*sg<0: f=f[:,::-1]
    out.append((p,f,np.array(q)[f]))
  return out
def locks(P,F,W,names):
  head=names.index('head'); tri=P[F[(W[F][:,:,head]>.5).all(1)&(P[F][:,:,1]>1.10).all(1)]]; out=[]
  for a0,e0,a1,e1,a2,e2,wd,lift,tip in LOCKS:
    ts=np.array([0,.17,.34,.51,.68,.82,.93,1.] if wd>.0445 else [0,.2,.42,.64,.85,1.])
    A,M_,T=direction(a0,e0),direction(a1,e1),direction(a2,e2); B=2*M_-.5*(A+T); ce=np.array([(1-t)**2*A+2*t*(1-t)*B+t*t*T for t in ts]); ce/=np.linalg.norm(ce,axis=1)[:,None]
    rr=np.array([reach(tri,q) for q in ce]); rr=np.maximum(rr,np.convolve(np.r_[rr[0],rr,rr[-1]],[.25,.5,.25],'valid'))
    if abs(a2)<45: rr=np.minimum(rr,np.maximum(rr[0],.155)+.010)
    path=C0+ce*(rr+np.interp(ts,[0,.2,.5,.8,1],[-.012,.35*lift,lift*.8,.5*lift+.35*tip,tip]))[:,None]
    p=[];x=[]
    for i,t in enumerate(ts[:-1]):
      T_=path[i+1]-path[max(i-1,0)]; T_/=np.linalg.norm(T_); n=ce[i]-T_*(ce[i]@T_); n/=np.linalg.norm(n); s=np.cross(T_,n); w=wd*np.interp(t,[0,.17,.34,.51,.68,.82,.93],[.50,.82,1,.96,.74,.46,.20])
      for o,h,k in((-1,-.20,-1.),(-.42,.26,-.42),(.36,.34,.36),(1,-.16,1.),(0,-.30,0.)): p.append(path[i]+s*w*o+n*w*h); x.append((t,k))
    p.append(path[-1]); x.append((1.,0.)); f=[]; S=len(ts)
    for i in range(S-2):
      for k in range(5): a,b=i*5+k,i*5+(k+1)%5; f+=[[a,b,a+5],[b,b+5,a+5]]
    o=(S-2)*5; f+=[[o+k,o+(k+1)%5,len(p)-1] for k in range(5)]
    p=np.array(p);f=np.array(f); near=path[np.linalg.norm(p[f].mean(1)[:,None]-path[None],axis=2).argmin(1)]
    out.append((p,outward(p,f,near),np.array(x)[f]))
  return out
