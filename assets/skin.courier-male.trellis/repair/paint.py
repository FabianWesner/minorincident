from bake import *
import pickle,sys
T=2; AW,AH,BH=1003,1024,1002
PAL={'hair':(118,62,58),'skin':(248,150,112),'white':(238,228,222),'red':(196,28,38),'teal':(62,98,108),'orange':(238,112,42),'tan':(128,108,68),'dark':(66,50,48)}
NAMES=list(PAL); 
def lab(c): return cv2.cvtColor(np.clip(c,0,1).astype(np.float32).reshape(-1,1,3),cv2.COLOR_RGB2LAB).reshape(-1,3)
PL=lab(np.array(list(PAL.values()))/255.)
def region(P,W,names):
  """0 head,1 trunk,2 arm,3 leg,4 foot"""
  ix=lambda f:[i for i,x in enumerate(names) if f(x)]
  g=[ix(lambda x:x in('head','neck') or x[:3] in('eye','bro','iri','mou','smi')),ix(lambda x:x in('torso','spine','chest','backpackSocket') or x.startswith('clav')),ix(lambda x:any(k in x for k in ARM) or 'weapon' in x),ix(lambda x:x in('hip','root') or x[:-1] in('leg','knee','shin')),ix(lambda x:x[:-1] in('foot','toe'))]
  return np.stack([W[:,k].sum(1) for k in g],1)
ALLOW=np.array([[1,1,0,0,0,0,0,0],[0,0,1,1,1,1,0,1],[0,1,1,1,0,0,0,1],[0,0,0,0,0,0,1,0],[0,0,1,1,0,0,0,1]],bool)
def classify(c,rg,p,prior=None,k=14,nrm=None):
  # light and shade change lightness more than hue; what the old skin showed here breaks ties
  D=np.linalg.norm((lab(c)[:,None]-PL[None])*[.4,1,1],axis=2); N_=NAMES.index
  al=ALLOW[rg].copy(); x,y,z=p.T; az=np.abs(z)
  hood=((rg==0)|(rg==1))&(y>.93)
  al[hood]=False
  for n_ in('white','red','teal','orange'): al[hood&(y<1.05),N_(n_)]=True
  al[hood&(y>.97)&(x>-.12)&(az<.11),N_('skin')]=True; al[hood&(y>1.0)&(y<1.09)&(x<.1),N_('hair')]=True
  up=hood&(y>=1.05); al[up,N_('hair')]=True; al[up,N_('skin')]=(x>-.10)[up]; al[hood&(y<1.05)&(x<-.2),N_('skin')]=False; al[up&(y<1.10)&(x<.12)&(prior is None or True),N_('white')]=True
  al[(rg==1)&(y<.66),N_('tan')]=True
  a=rg==2; al[a&(y>.665),N_('skin')]=False; al[a&(y>.73)]=False; al[a&(y>.73),N_('white')]=True; al[a&(y>.85),N_('red')]=True; al[a&(y>.665),N_('red')&15]&=(y>.85)[a&(y>.665)]
  al[a&(y<.565)]=False; al[a&(y<.565),N_('skin')]=True
  pk=(rg==1)&(x<-.13)&(y<.9); al[pk,N_('tan')]=False; al[pk,N_('red')]=False
  if nrm is not None:
    u=pk&(nrm[:,1]<-.35)&(y<.72); al[u]=False; al[u,N_('teal')]=True
  l=rg==3; al[l&(y>.60),N_('red')]=True; al[l&(y>.60),N_('white')]=True
  for n_ in('white','red','dark'): al[l&(y<.125),N_(n_)]=True
  D=np.where(al,D,1e9)
  if prior is not None: D[np.arange(len(D)),prior]-=np.where(rg==0,40,k)
  return D.argmin(1)
def unwrap(P,F,N,scale=None):
  """one sheet; faces with a larger scale get finer texels"""
  scale=np.ones(len(F)) if scale is None else scale; gs=[np.nonzero(scale==s)[0] for s in np.unique(scale)]; a=xatlas.Atlas(); vs=[]
  for g in gs: v,i=np.unique(F[g],return_inverse=True); vs.append(v); a.add_mesh((P[v]*scale[g[0]]).astype(np.float32),i.reshape(-1,3).astype(np.uint32),N[v].astype(np.float32))
  co=xatlas.ChartOptions(); co.max_iterations=4; co.normal_deviation_weight=1.2; co.max_cost=3.5; lo,hi=100,1500
  for _ in range(9):
    mid=(lo+hi)/2; po=xatlas.PackOptions(); po.padding=4; po.resolution=0; po.texels_per_unit=mid; po.bilinear=True; po.rotate_charts=True; a.generate(co,po)
    if max(a.width/AW,a.height/BH)<=1: lo=mid; best=[tuple(np.copy(x) for x in a[k]) for k in range(len(gs))]; size=(mid,a.width,a.height,a.chart_count)
    else: hi=mid
  vm=[];uv=[];FF=np.zeros_like(F);o=0
  for g,v,(m_,f_,u_) in zip(gs,vs,best): FF[g]=f_.astype(int)+o; vm.append(v[m_]); uv.append(u_); o+=len(m_)
  print('atlas',size,'verts',o); return size[0],np.concatenate(vm),FF,np.concatenate(uv),*size[1:]
def texels(uv,F,h,w):
  tid=np.full((h,w),-1,np.int32); bc=np.zeros((h,w,3),np.float32); sc=np.full((h,w),-9.,np.float32)
  for i,ys,xs,u,v,q in raster(uv,F,h,w):
    s=np.minimum(np.minimum(u,v),q); ok=(s>-.02)&(s>sc[ys,xs]); y,x=ys[ok],xs[ok]; tid[y,x]=i; sc[y,x]=s[ok]; bc[y,x]=np.stack([u[ok],v[ok],q[ok]],1)
  return tid,bc
def sample(img,x,y):
  from scipy.ndimage import map_coordinates
  return np.stack([map_coordinates(img[...,k].astype(np.float32),[y,x],order=1,mode='nearest') for k in range(img.shape[2])],1)
def spread(img,cov):
  from scipy.ndimage import distance_transform_edt
  ix=distance_transform_edt(~cov,return_distances=False,return_indices=True); return img[ix[0],ix[1]]
def oldtex(l,m,sel):
  t=np.array(Image.open(PUB+l+'.webp').convert('RGB'))/255.; h,w=t.shape[:2]; uv=m.a['TEXCOORD_0']*[w,h]; F=m.F[sel]; cov=np.zeros((h,w),bool)
  for i,ys,xs,u,v,q in raster(uv,F,h,w):
    ok=(u>.0)&(v>.0)&(q>.0); cov[ys[ok],xs[ok]]=True
  cov&=t.max(2)>.0
  # the bake's dark gutter bleeds one texel inwards
  return spread(t,cv2.erode(cov.astype(np.uint8),np.ones((2,2)))>0),w,h
def screen_albedo(P,F,W,names):
  """the target picture over the game's light on this body = albedo, flattened"""
  s=np.load('scr.npz'); vis,z,S=s['vis'],s['z'],s['S']; fg=vis>=0
  re=cv2.imread(R+'reference.png')[...,::-1]/255.; be=cv2.resize(cv2.imread(R+'before.png'),(838,1877),interpolation=cv2.INTER_CUBIC)[...,::-1]/255.
  fl=np.load('fl.npy'); fl=cv2.GaussianBlur(fl*np.minimum(1,14/np.maximum(1e-6,np.linalg.norm(fl,axis=2)))[...,None],(0,0),12)
  y,x=np.mgrid[:1877,:838].astype(np.float32); re=cv2.remap(re.astype(np.float32),x+fl[...,0],y+fl[...,1],cv2.INTER_LINEAR)
  return re,be,vis,z,S,fg
