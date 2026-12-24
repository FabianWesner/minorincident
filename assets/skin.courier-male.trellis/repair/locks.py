# Curved, pointed hair locks over the scan's blunt wedges, and a fringe that closes the notch above his left eye.
from cut import *
LOCK=8; C0=np.array([-.04,1.28,0.])
# root azimuth/elevation -> tip azimuth/elevation (degrees round the head, 0 = face, + = his right), half width, tip lift
FRINGE=[(-13,35,-29,3,.030,.016),(-21,38,-46,-4,.026,.018),(-12,33,2,1,.029,.017),(-3,31,16,5.5,.026,.013),(8,33,31,2.5,.027,.017),(20,33,46,-6,.026,.019),(52,30,58,-13,.023,.012),(-52,30,-58,-13,.023,.012)]
SIDES=[(78,34,70,-2,.027,.022),(-80,34,-72,-1,.027,.022),(97,22,104,-14,.026,.024),(-99,22,-106,-13,.026,.024),(122,14,126,-24,.028,.026),(-124,14,-128,-23,.028,.026),(147,20,153,-20,.029,.028),(-149,19,-155,-21,.029,.028),(172,12,176,-27,.029,.026),(-175,30,-166,-6,.030,.028),(156,48,150,10,.030,.030),(-150,50,-143,12,.030,.030),(112,50,118,14,.029,.030),(-108,50,-114,15,.029,.030),(178,64,170,26,.030,.030)]
CROWN=[(20,62,38,38,.024,.034),(-30,64,-52,44,.024,.034),(60,64,86,46,.026,.034),(-70,66,-96,47,.026,.034)]
def direction(a,e): a,e=np.radians(a),np.radians(e); return np.array([np.cos(a)*np.cos(e),np.sin(e),np.sin(a)*np.cos(e)])
def reach(tri,dr):
  """how far the head goes out from its centre"""
  a,b,c=tri[:,0]-C0,tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]; h=np.cross(np.broadcast_to(dr,c.shape),c); de=(b*h).sum(1); ok=np.abs(de)>1e-10; q=np.where(ok,de,1)
  u=-(a*h).sum(1)/q; g=np.cross(-a,b); v=(g@dr)/q; t=(c*g).sum(1)/q; k=ok&(u>=0)&(v>=0)&(u+v<=1)&(t>.05); return t[k].max() if k.any() else .16
def locks(P,F,W,names):
  head=names.index('head'); tri=P[F[(W[F][:,:,head]>.5).all(1)&(P[F][:,:,1]>1.10).all(1)]]; out=[]
  S=6
  for a0,e0,a1,e1,wd,lift in FRINGE+SIDES+CROWN:
    ts=np.linspace(0,1,S); ce=[]
    for t in ts: k=t**1.15; ce.append(direction(a0+(a1-a0)*k,e0+(e1-e0)*t))
    rr=np.array([reach(tri,q) for q in ce]); rr=np.maximum(rr,np.convolve(np.r_[rr[0],rr,rr[-1]],[.25,.5,.25],'valid')); front=abs(a1)<50
    if front: rr=np.minimum(rr,rr[0]+.012)
    path=np.array([C0+q*(r_-.004-.018*max(0,1-t*3)+(.014*np.sin(np.pi*min(1,t*1.25)) if t<.8 else .010)+lift*max(0,t-.35)**1.6) for q,r_,t in zip(ce,rr,ts)])
    p=[];x=[]
    for i,t in enumerate(ts[:-1]):
      T=path[i+1]-path[max(i-1,0)]; T/=np.linalg.norm(T); n=ce[i]-T*(ce[i]@T); n/=np.linalg.norm(n); s=np.cross(T,n); w=wd*np.interp(t,[0,.35,.6,.8,1],[.85,1,.82,.48,0])
      for o,h,k in((-1,-.12,-1.),(-.42,.27,-.4),(.36,.30,.4),(1,-.14,1.),(0,-.40,0.)): p.append(path[i]+s*w*o+n*w*h); x.append((t,k))
    p.append(path[-1]); x.append((1.,0.)); f=[]
    for i in range(S-2):
      for k in range(5): a,b=i*5+k,i*5+(k+1)%5; f+=[[a,b,a+5],[b,b+5,a+5]]
    o=(S-2)*5; f+=[[o+k,o+(k+1)%5,len(p)-1] for k in range(5)]
    p=np.array(p);f=np.array(f); c=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]); near=path[np.linalg.norm(p[f].mean(1)[:,None]-path[None],axis=2).argmin(1)]
    if (c*(p[f].mean(1)-near)).sum()<0: f=f[:,::-1]
    out.append((p,f,np.array(x)[f]))
  return out
