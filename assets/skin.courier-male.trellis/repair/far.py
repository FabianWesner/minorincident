# The far tiers take the near tier's paint at the same place on the body.
from paint import *; from out import *
D=pickle.load(open('tx.pkl','rb')); t3=np.load('t3.npz'); C0,LB=t3['C'],t3['LB']; ok=~np.isin(D['capt'],[1,2])&~((LB==0)&(D['capt']==0)&(D['pos'][:,1]>1.17)) # hair takes the locks, not the dark cap below them
lk=D['capt'][ok]==8; p0,n0,C0=D['pos'][ok],D['nr'][ok],C0[ok]
tr=cKDTree(np.c_[p0,n0*.02][::2]); C0=C0[::2]; lk=lk[::2]
D0=D
for l in('lod1','lod2'):
  m,sel,P,F,W,X,N,part=surface(f'model.{l}.glb'); old=Image.open(PUB+l+'.webp'); aw,ah=old.size; strip=max(1,round(ah*22/1024)); bh=ah-strip
  import paint; paint.AW,paint.AH,paint.BH=aw,ah,bh
  a=xatlas.Atlas(); a.add_mesh(P.astype(np.float32),F.astype(np.uint32),N.astype(np.float32)); lo,hi=30,700
  for _ in range(9):
    mid=(lo+hi)/2; po=xatlas.PackOptions(); po.padding=5 if l=='lod1' else 4; po.texels_per_unit=mid; po.bilinear=True; co=xatlas.ChartOptions(); co.max_iterations=4; a.generate(co,po)
    if a.width<=aw and a.height<=bh: lo=mid; best=[np.copy(q) for q in a[0]]+[a.width,a.height]
    else: hi=mid
  vm,FF,uv,w,h=best; uv=uv*[w,h]; tid,bc=texels(uv*2,FF,bh*2,aw*2); cov=tid>=0; ys,xs=np.nonzero(cov); ti=tid[ys,xs]; b=bc[ys,xs]
  pos=np.einsum('ni,nij->nj',b,P[F[ti]]); nr=np.einsum('ni,nij->nj',b,N[F[ti]]); nr/=np.linalg.norm(nr,axis=1)[:,None]
  di,j=tr.query(np.c_[pos,nr*.02],k=6,workers=2); wg=1/(di+.002); C=(C0[j]*wg[...,None]).sum(1)/wg.sum(1)[:,None]
  hr=lk[j].mean(1)*(pos[:,1]>1.17); az=np.arctan2(pos[:,2],pos[:,0]+.04); el=np.arctan2(pos[:,1]-1.28,np.hypot(pos[:,2],pos[:,0]+.04)); st=np.sin(az*np.maximum(np.cos(el),.4)*26+2.4*np.sin(el*5+az*2))
  C=C*(1-hr[:,None])+lin(np.array([110,57,45])/255.)*np.exp(.32*st+.35*(pos[:,1]-1.32)/.15)[:,None]*hr[:,None]
  pt=part[ti]; C[pt==1]=np.array([.6,.55,.5])*.9; C[pt==2]=lin(np.array([150,30,34])/255.)
  T_=2; img=np.zeros(cov.shape+(3,)); img[ys,xs]=C; img=spread(img,cov); im=srgb(img.reshape(bh,2,aw,2,3).mean((1,3))); o=np.concatenate([im,np.array(old.convert('RGB'))[bh:]/255.]); Image.fromarray((np.clip(o,0,1)*255+.5).astype(np.uint8)).save(l+'.png')
  s=m.a['_ROLE'][:,0]==0; col=m.a['COLOR_0'][s][cKDTree(m.a['POSITION'][s]).query(P[vm])[1]]
  write(l,m,sel,P[vm],N[vm],W[vm],uv/[aw,ah],FF,col,f'model.{l}.glb'); print(l,'tris',len(FF)+int((~sel).sum()),'gear v',m.a['TEXCOORD_0'][~s].min(0),m.a['TEXCOORD_0'][~s].max(0),'strip from',bh/ah)
