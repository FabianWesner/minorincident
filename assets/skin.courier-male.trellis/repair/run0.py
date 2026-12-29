from paint import *
m,sel,P,F,W,X,N,part=surface('model.glb')
# all locks share one painted strip at the foot of the sheet, in four variants
LS,VW=84,AW//4; body=part!=8; import paint; paint.BH=BH-LS
c_=P[F[body]].mean(1); r_=region(P,W,m.names)[F[body]].mean(1).argmax(1); p_=part[body]
# finer where the camera and the eye go: shoes, chest; coarse on the cap under the locks, the drawn face and the slit's lids
sc=np.select([p_==9,np.isin(p_,[1,2]),(r_==0)&(c_[:,0]>-.03)&(c_[:,0]<.09)&(c_[:,1]>1.18)&(c_[:,1]<1.33),(r_==0)&(c_[:,1]>1.10),r_==4,(r_==1)&(c_[:,0]>.03),(r_==1)&(c_[:,0]<-.1),(r_==3)&(c_[:,0]<-.01)],[1.1,.5,.9,.5,1.4,1.25,.85,.85],1.)
mid,vm,FF,uv,w,h,cc=unwrap(P,F[body],N,sc); uv=uv*[w,h]
lf=F[~body]; lx=np.full((len(P),3),np.nan); lx[lf]=X[~body]; lv,li=np.unique(lf,return_inverse=True); q=lx[lv]
uv=np.r_[uv,np.c_[np.where(q[:,2]<8,q[:,2]%2,2+q[:,2]%2)*VW+8+q[:,0]*(VW-16),BH-LS+7+(q[:,1]+1)/2*(LS-14)]]; FF=np.r_[FF,li.reshape(-1,3)+len(vm)]; vm=np.r_[vm,lv]
t,ow,oh=oldtex('lod0',m,sel)
tid,bc=texels(uv*T,FF,BH*T,AW*T); cov=tid>=0; ys,xs=np.nonzero(cov); ti=tid[ys,xs]; b=bc[ys,xs]
fv=vm[FF]; assert (fv==F).all()
pos=np.einsum('ni,nij->nj',b,P[F[ti]]); nr=np.einsum('ni,nij->nj',b,N[F[ti]]); nr/=np.linalg.norm(nr,axis=1)[:,None]
WW=np.einsum('ni,nij->nj',b,region(P,W,m.names)[F[ti]]); rg=WW.argmax(1)
ouv=np.einsum('ni,nij->nj',b,X[ti]); capt=part[ti]; ouv=np.nan_to_num(ouv)
ouv=np.nan_to_num(ouv); old=sample(t,ouv[:,0]*ow-.5,ouv[:,1]*oh-.5)
re,be,vis,z,S,fg=screen_albedo(P,F,W,m.names)
sx=np.einsum('ni,nij->nj',b,S[F[ti]])
pickle.dump(dict(uv=uv,vm=vm,FF=FF,ys=ys,xs=xs,ti=ti,b=b,pos=pos,nr=nr,rg=rg,WW=WW,capt=capt,old=old,sx=sx,cov=cov,part=part,uvp=ouv),open('tx.pkl','wb'))
print(len(ti),cov.mean(),capt.sum())
# old colour as seen, per pixel, for the light
I=np.full(cov.shape,-1); I[ys,xs]=np.arange(len(ti))
