import trimesh,numpy as np,subprocess,sys
B='/Applications/Blender.app/Contents/MacOS/Blender'
m=trimesh.load('sculpt.ply',process=True)
v,f=np.asarray(m.vertices).copy(),np.asarray(m.faces)
f=f[(v[f][:,:,2]>1e-6).any(1)&(v[f][:,:,2].min(1)>-.0036)]
v[:,2]=np.maximum(v[:,2],0)
u,i=np.unique(f,return_inverse=True);v,f=v[u],i.reshape(-1,3)
x,y,z=v.T
st=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
head=st(.5,.58,x)*st(.45,.55,y);paw=1-st(.12,.2,y);ear=st(.36,.42,x)*st(.5,.55,y)*(1-head)
w=1-np.clip(.07+.6*head+.33*paw+.17*ear,0,1)
np.savez('half.npz',v=v,f=f,w=w)
def reduce(n,out,factor=1):
    r=subprocess.run(['nice','-n','10',B,'-b','-P','reduce.py','--','half.npz',out,str(n),str(factor)],capture_output=True,text=True)
    print([l for l in r.stdout.splitlines() if 'OUT' in l],r.stderr[-300:])
    d=np.load(out);V,F=d['v'],d['f']
    # boundary to the mirror plane
    e=np.sort(F[:,[0,1,1,2,2,0]].reshape(-1,2),1);u,c=np.unique(e,axis=0,return_counts=True)
    b=np.unique(u[c==1]);print('stray',(V[b,2]>.01).sum());b=b[V[b,2]<.01];V[b,2]=0;V[:,2]=np.maximum(V[:,2],0)
    return V,F,b
if __name__=='__main__':
    for n,o,k in ((2350,'l0.npz',1),(290,'l1.npz',.6),(124,'l2.npz',.4)):
        V,F,b=reduce(n,o,k);np.savez(o,v=V,f=F,b=b)
        t=trimesh.Trimesh(np.vstack([V,V*[1,1,-1]]),np.vstack([F,F[:,::-1]+len(V)]),process=False);t.export(o.replace('npz','ply'))
        print((V[F].mean(1)[:,0]>.55).sum(),(V[F].mean(1)[:,1]<.15).sum())
