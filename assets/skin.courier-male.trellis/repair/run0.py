from paint import *
m,sel,P,F,W,X,N,part=surface('model.glb')
mid,vm,FF,uv,w,h,cc=unwrap(P,F,N)
uv=uv*[w,h]
t,ow,oh=oldtex('lod0',m,sel)
tid,bc=texels(uv*T,FF,BH*T,AW*T); cov=tid>=0; ys,xs=np.nonzero(cov); ti=tid[ys,xs]; b=bc[ys,xs]
fv=vm[FF]; assert (fv==F).all()
pos=np.einsum('ni,nij->nj',b,P[F[ti]]); nr=np.einsum('ni,nij->nj',b,N[F[ti]]); nr/=np.linalg.norm(nr,axis=1)[:,None]
WW=np.einsum('ni,nij->nj',b,region(P,W,m.names)[F[ti]]); rg=WW.argmax(1)
ouv=np.einsum('ni,nij->nj',b,X[ti]); capt=part[ti]; ouv=np.nan_to_num(ouv)
ouv=np.nan_to_num(ouv); old=sample(t,ouv[:,0]*ow-.5,ouv[:,1]*oh-.5)
re,be,vis,z,S,fg=screen_albedo(P,F,W,m.names)
sx=np.einsum('ni,nij->nj',b,S[F[ti]])
pickle.dump(dict(uv=uv,vm=vm,FF=FF,ys=ys,xs=xs,ti=ti,b=b,pos=pos,nr=nr,rg=rg,WW=WW,capt=capt,old=old,sx=sx,cov=cov,part=part),open('tx.pkl','wb'))
print(len(ti),cov.mean(),capt.sum())
# old colour as seen, per pixel, for the light
I=np.full(cov.shape,-1); I[ys,xs]=np.arange(len(ti))
