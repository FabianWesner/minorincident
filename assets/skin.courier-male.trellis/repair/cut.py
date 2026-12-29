# Splits the fused underarm: sleeve and trunk become two closed skins below the armpit.
from st import *
from scipy.spatial import cKDTree
ARM=('arm','Arm','hand','elbow','index','little','middle','thumb')
TOP=.872
ENDS=[]
SIDE=[]  # per vertex: +1 sleeve, -1 trunk, 0 neither
def plane(P,sg): return sg*P[:,2]-(.150+.6*np.maximum(0,-.02-P[:,0]))
def cut(P,F,W,names,extra,rings=(.72,.40)):
  ENDS.clear(); SIDE.clear(); total=np.zeros(0)
  """welded P,F,W + extra per-corner arrays (uv n,3,2). returns new"""
  n=names; arm=np.array([any(k in x for k in ARM) for x in n]); clav=np.array([x.startswith('clavicle') for x in n])
  ringv=set(); inner={(a,b):[] for a in 'RL' for b in(0,1)}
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
    # an even line instead of the scan's ragged weights
    e_=np.concatenate([Fa[:,[0,1]],Fa[:,[1,2]],Fa[:,[2,0]]]); e_=np.concatenate([e_,e_[:,::-1]]); s0=s.copy()
    for _ in range(14):
      g_=np.bincount(e_[:,0],s[e_[:,1]],len(s))/np.maximum(np.bincount(e_[:,0],minlength=len(s)),1); s=np.where(near,.45*s+.55*g_,s)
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
          # the unsplit neighbour shares this point too, or the slit's end opens to a see-through crack
          ka,kb=[k_ for k_,v_ in seam.items() if e in v_[:2]][0]; tt_=s[ka]/(s[ka]-s[kb])
          for q_i in [i for i,f in enumerate(F) if ka in f and kb in f]:
            f,u_=F[q_i],X[q_i]; i=[i for i in range(3) if {f[i],f[(i+1)%3]}=={ka,kb}][0]; a,b,c_=f[i],f[(i+1)%3],f[(i+2)%3]; ua,ub,uc=u_[i],u_[(i+1)%3],u_[(i+2)%3]; ue=ua+(ub-ua)*(tt_ if a==ka else 1-tt_)
            F[q_i]=[a,e,c_]; X[q_i]=np.array([ua,ue,uc]); F.append([e,b,c_]); X.append(np.array([ue,ub,uc]))
      q_=np.array([P[v] for v in c]); m=len(c)
      for _ in range(25):  # the seam itself runs smoothly
        nb=.5*(np.roll(q_,1,0)+np.roll(q_,-1,0))
        if not closed: nb[[0,-1]]=q_[[0,-1]]
        q_=q_+.5*(nb-q_)
      ringv|={v for v in c}|{twin[v] for v in c}
      for i,v in enumerate(c): P[v]=q_[i]; P[twin[v]]=q_[i].copy()
      ax=np.mean([np.cross(q_[i]-q_.mean(0),q_[(i+1)%m]-q_.mean(0)) for i in range(m)],0); ax/=np.linalg.norm(ax); ax*=np.sign(ax[2]*sg)  # away from the trunk
      for which,ring in((1,c),(0,[twin[v] for v in c])):
        # a rounded lid, not a flat fan: the sleeve bulges in, the jacket's side bulges out
        base=np.array([P[v] for v in ring]); wb=np.array([W[v] for v in ring]); mean=base.mean(0); up_=1-2*which
        for k_ in rings:
          o0=len(P); a_=base*k_+mean*(1-k_); w_=wb*k_+wb.mean(0)*(1-k_)
          P+=list(a_); W+=list(w_); new=list(range(o0,o0+m)); inner[side,which]+=new
          for i in range(m):
            a,b,a2,b2=ring[i],ring[(i+1)%m],new[i],new[(i+1)%m]
            for tri in ([a,b,b2],[a,b2,a2]):
              if len(set(tri))<3: continue
              F.append(tri[::-1] if which else tri); X.append(np.full((3,2),np.nan)); caps.append((len(F)-1,side,which))
          ring=new
        P.append(mean.copy()); W.append(wb.mean(0)); o=len(P)-1; inner[side,which].append(o)
        # stretched like a drum skin between the seam, then pushed out a little
        if rings:
          rows=[np.arange(m)]+[np.arange(m)+m*(i+1) for i in range(len(rings))]; V=np.r_[base,np.array(P[-m*len(rings)-1:])]; top_=len(V)-1
          for _ in range(60):
            for i in range(1,len(rows)):
              v=rows[i]; out_=V[rows[i-1]]; in_=V[rows[i+1]] if i+1<len(rows) else V[top_][None]; V[v]=(np.roll(V[v],1,0)+np.roll(V[v],-1,0)+out_+in_)/4
            V[top_]=V[rows[-1]].mean(0)
          k_=np.r_[np.repeat([1-q*q for q in rings],m),1.][:,None]; P[-m*len(rings)-1:]=list(V[m:]+ax*up_*.012*k_)
        rng=range(m)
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
    for wh in(0,1): own[inner[side,wh]]=1 if wh else -1
    total=np.maximum(np.r_[total,np.full(len(own)-len(total),-1.)],own); print(side,'seam at',len(segs)); A=np.array([i for i,x in enumerate(n) if arm[i] and x.endswith(side)]); 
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
  # cloth next to the seam follows its new line
  e=np.unique(np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1),axis=0); rg_=np.array(sorted(ringv),int); d_=cKDTree(P[rg_]).query(P)[0]; k=np.clip((.030-d_)/.015,0,1)*.5; k[rg_]=0; k[[i for v in inner.values() for i in v]]=0
  for _ in range(8):
    g=np.zeros_like(P); c=np.zeros(len(P)); np.add.at(g,e[:,0],P[e[:,1]]); np.add.at(g,e[:,1],P[e[:,0]]); np.add.at(c,e.ravel(),1); P=P*(1-k)[:,None]+k[:,None]*g/np.maximum(c,1)[:,None]
  SIDE.extend(total)
  # cloth that folded back on itself beside the slit is smoothed flat
  lid=np.zeros(len(F),bool); lid[[q for q,_,_ in caps]]=True; idx=np.nonzero(~lid)[0]
  h=np.concatenate([F[idx][:,[0,1]],F[idx][:,[1,2]],F[idx][:,[2,0]]]); hf=np.tile(idx,3); hs=np.sort(h,1); o_=np.lexsort((hs[:,1],hs[:,0])); hs,hf=hs[o_],hf[o_]; same=(hs[1:]==hs[:-1]).all(1); fa,fb=hf[:-1][same],hf[1:][same]
  for _ in range(25):
    nf=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); nf/=np.linalg.norm(nf,axis=1)[:,None]+1e-12; bad=(nf[fa]*nf[fb]).sum(1)<.1
    v=np.unique(np.r_[F[fa[bad]].ravel(),F[fb[bad]].ravel()]); q=P[v]; v=v[(q[:,0]>-.07)&(q[:,0]<.075)&(q[:,1]>.67)&(q[:,1]<.90)&(np.abs(q[:,2])>.10)]
    if not len(v): break
    g=np.zeros_like(P); c=np.zeros(len(P)); np.add.at(g,e[:,0],P[e[:,1]]); np.add.at(g,e[:,1],P[e[:,0]]); np.add.at(c,e.ravel(),1); P[v]=.5*P[v]+.5*g[v]/c[v][:,None]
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
