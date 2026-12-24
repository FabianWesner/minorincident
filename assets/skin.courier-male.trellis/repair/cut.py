# Splits the fused underarm: sleeve and trunk become two closed skins below the armpit.
from st import *
from scipy.spatial import cKDTree
ARM=('arm','Arm','hand','elbow','index','little','middle','thumb')
TOP=.872
ENDS=[]
def plane(P,sg): return sg*P[:,2]-(.150+.6*np.maximum(0,-.02-P[:,0]))
def cut(P,F,W,names,extra):
  ENDS.clear()
  """welded P,F,W + extra per-corner arrays (uv n,3,2). returns new"""
  n=names; arm=np.array([any(k in x for k in ARM) for x in n]); clav=np.array([x.startswith('clavicle') for x in n])
  P=list(map(np.array,P)); W=list(map(np.array,W)); F=[list(f) for f in F]; X=[np.array(x) for x in extra]; caps=[]
  for sg,side in((1,'R'),(-1,'L')):
    Pa=np.array(P); s=plane(Pa,sg); aw=np.array(W)[:,[i for i,x in enumerate(n) if arm[i] and x.endswith(side)]].sum(1)
    near=(Pa[:,1]<TOP)&(Pa[:,1]>.66)&(sg*Pa[:,2]>.09)&(Pa[:,0]>-.15)&(Pa[:,0]<.13)
    k=np.clip((Pa[:,1]-.70)/.03,0,1); s=.12*(aw-.5)*(1.2-k)+.8*k*s
    Fa=np.array(F); Fa=Fa[(Fa<len(s)).all(1)]
    for _ in range(3):   # no islands: a patch on the wrong side joins its surroundings
      sm=Fa[((s[Fa]>0).all(1))|((s[Fa]<0).all(1))]; same=np.concatenate([Fa[:,[0,1]],Fa[:,[1,2]],Fa[:,[2,0]]]); same=same[(s[same]>0)[:,0]==(s[same]>0)[:,1]]
      cc=connected_components(coo_matrix((np.ones(len(same)),(same[:,0],same[:,1])),(len(s),)*2),False)[1]; cnt=np.bincount(cc)
      s=np.where((cnt[cc]<60*len(s)/2962)&near,-s,s)
    s=np.where(np.abs(s)<.004,np.where(s>=0,.004,-.004),s)
    # only faces hanging together with the seam: a mixed face below TOP
    seam={}; newF=[];newX=[];armside=set();trunk=set()
    def mid(a,b):
      k=(min(a,b),max(a,b))
      if k not in seam:
        t=s[a]/(s[a]-s[b]); p=P[a]*(1-t)+P[b]*t; w=W[a]*(1-t)+W[b]*t
        P.append(p);W.append(w); i=len(P)-1; P.append(p.copy());W.append(w.copy()); seam[k]=(i,i+1,a if s[a]>0 else b,b if s[a]>0 else a)
      return seam[k]
    segs=[]
    for f,x in zip(F,X):
      sf=s[f] if max(f)<len(s) else None
      if not near[f].any() or (Pa[f][:,1]>=TOP).all() or (sf>0).all() or (sf<0).all() or not (sg*Pa[f][:,2]>.05).all(): newF.append(f);newX.append(x);continue
      k=[i for i in range(3) if (sf[i]>0)!=(sf[(i+1)%3]>0) and (sf[i]>0)!=(sf[(i+2)%3]>0)][0]
      a,b,c=f[k],f[(k+1)%3],f[(k+2)%3]; ua,ub,uc=x[k],x[(k+1)%3],x[(k+2)%3]
      ab,ac=mid(a,b),mid(a,c); tb=s[a]/(s[a]-s[b]); tc=s[a]/(s[a]-s[c]); uab=ua*(1-tb)+ub*tb; uac=ua*(1-tc)+uc*tc
      ia,io=(0,1) if s[a]>0 else (1,0)
      newF+= [[a,ab[ia],ac[ia]],[ab[io],b,c],[ab[io],c,ac[io]]]; newX+=[np.array([ua,uab,uac]),np.array([uab,ub,uc]),np.array([uab,uc,uac])]
      # directed boundary edge of the arm part: arm face contains edge e; cap uses its reverse
      if s[a]>0: segs.append((ab,ac))
      else: segs.append((ac,ab))
    F,X=newF,newX
    # chain segments: arm part has edge first->second
    nxt={q[0][0]:q[1][0] for q in segs}; twin={q[0]:q[1] for sgm in segs for q in sgm}
    starts=set(nxt)-set(nxt.values()); chains=[]
    seen=set()
    for st in list(starts)+list(nxt):
      if st in seen: continue
      c=[st];seen.add(st)
      while c[-1] in nxt and nxt[c[-1]] not in seen: c.append(nxt[c[-1]]);seen.add(c[-1])
      closed=c[-1] in nxt and nxt[c[-1]]==c[0]
      chains.append((c,closed))
    print(side,'chains',[(len(c),cl,np.round(P[c[0]],3).tolist(),np.round(P[c[-1]],3).tolist()) for c,cl in chains])
    for c,closed in chains:
      if len(c)<3: continue
      if not closed:   # the ends at the armpit stay one skin
        for e in (c[0],c[-1]):
          ENDS.append(np.array(P[e]))
          t=twin[e]; F=[[e if v==t else v for v in f] for f in F]; twin[e]=e
      for which,ring in((1,c),(0,[twin[v] for v in c])):
        ctr=np.mean([P[v] for v in ring],0); P.append(ctr); W.append(np.mean([W[v] for v in ring],0)); o=len(P)-1
        m=len(ring); rng=range(m)
        for i in rng:
          a,b=ring[i],ring[(i+1)%m]
          if a==b: continue
          F.append([b,a,o] if which else [a,b,o]); X.append(np.full((3,2),np.nan)); caps.append((len(F)-1,side,which))
    # weights: below the armpit every skin follows its own side
    Pn=np.array(P); Fn=np.array(F); 
    keep=np.array([Pn[f][:,1].min()<TOP+.01 for f in F]); mm=comps(Fn[[bool((Pn[f][:,1]<=TOP+1e-6).any()) for f in F]],len(Pn))[1]
    sn=np.zeros(len(Pn)); sn[:len(s)]=s; own=np.zeros(len(Pn))  # +1 arm, -1 trunk
    own[sn>.003]=1; own[sn<-.003]=-1
    for k,(i,j,_,_) in seam.items(): own[i]=1; own[j]=-1
    for q,sd,wh in caps:
      if sd==side: own[F[q][2]]=1 if wh else -1
    print(side,'seam at',len(segs)); A=np.array([i for i,x in enumerate(n) if arm[i] and x.endswith(side)]); 
    up=n.index('arm'+side); ch=n.index('chest'); tor=n.index('torso')
    for i,p in enumerate(Pn):
      if not(sg*p[2]>.05 and p[1]<TOP): continue
      if twin.get(i,None)==i: continue
      k=np.clip((TOP-p[1])/.05,0,1); k=k*k*(3-2*k); w=W[i]
      a=w[A].sum()
      if own[i]>0 and .60<p[1]:
        q=np.zeros_like(w); q[A]=w[A]
        if a<1e-3: q[up]=1
        q/=q.sum(); W[i]=w*(1-k)+q*k
      elif own[i]<0 and p[1]>.60:
        q=w.copy(); q[A]=0
        if q.sum()<1e-3: q[tor]=1
        q/=q.sum(); W[i]=w*(1-k)+q*k
  P,F,W=np.array(P),np.array(F),np.array(W)
  # the skin around both ends of the slit moves as one
  e=np.unique(np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0); d_=cKDTree(np.array(ENDS)).query(P)[0]; k=np.clip((.055-d_)/.03,0,1)[:,None]*.6
  for _ in range(10):
    g=np.zeros_like(W); c=np.zeros(len(P)); np.add.at(g,e[:,0],W[e[:,1]]); np.add.at(g,e[:,1],W[e[:,0]]); np.add.at(c,e.ravel(),1); W=W*(1-k)+k*g/np.maximum(c,1)[:,None]
  return P,F,W,X,caps
if __name__=='__main__':
  for l in('model.glb','model.lod1.glb','model.lod2.glb'):
    m=G(A+l); P0=m.a['POSITION'].astype(float); r=m.a['_ROLE'][:,0]; F0=m.F[(r[m.F]==0).all(1)]; W0=full(m); f,w=weld(P0)
    F=w[F0]; keep=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]); print(l,len(F),keep.sum())
    P,F,W,X,caps=cut(P0[f],F[keep],W0[f],m.names,m.a['TEXCOORD_0'][F0[keep]]); print(len(F),'tris',len(caps))
    Q=pose(P,W); E=np.unique(np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0)
    L0=np.linalg.norm(P[E[:,0]]-P[E[:,1]],axis=1); L=np.linalg.norm(Q[:,E[:,0]]-Q[:,E[:,1]],axis=2); g=L.max(0)-L0
    print([(t,int((g>t).sum())) for t in (.05,.08,.12,.2)])
    for e in np.argsort(-g)[:14]:
      a,b=E[e]; print(round(g[e],3),d['poses'][L[:,e].argmax()]['clip'],np.round(P[a],3),m.names[W[a].argmax()],np.round(P[b],3),m.names[W[b].argmax()])
