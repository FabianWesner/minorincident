import numpy as np,trimesh,sys
from scipy import ndimage as nd
from skimage.measure import marching_cubes
P=0.0035
d=np.load('dense.npz');src=d['src'];F=d['f']
m=trimesh.Trimesh(src*[1,1,1],F,process=False)
vx=m.voxelized(P).fill();T=vx.transform[:3,3]
occ=vx.matrix
# world grid symmetric in z
lo=src.min(0)-.05;hi=src.max(0)+.05
nz=int(np.ceil(hi[2]/P));nx,ny=[int(np.ceil((hi[i]-lo[i])/P)) for i in(0,1)]
g=np.zeros((nx,ny,2*nz),bool)
ii=[np.rint((o+np.arange(n)*P-t)/P+1e-3).astype(int) for o,n,t in zip((lo[0],lo[1],(-nz+.5)*P),g.shape,T)]
sel=[(q>=0)&(q<k) for q,k in zip(ii,occ.shape)]
g[np.ix_(*[np.flatnonzero(q) for q in sel])]=occ[np.ix_(*[q[k] for q,k in zip(ii,sel)])]
g[:,:,:nz]=g[:,:,nz:][:,:,::-1]   # mirror +z half
sd=lambda o:(nd.distance_transform_edt(o)-nd.distance_transform_edt(~o)).astype(np.float32)*P-P*.5*np.sign(o-.5)-P*.45
S=sd(g)
X=(lo[0]+np.arange(nx)*P)[:,None,None];Y=(lo[1]+np.arange(ny)*P)[None,:,None];Z=np.abs((np.arange(2*nz)-nz+.5)*P)[None,None,:]
st=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
fine=nd.gaussian_filter(S,1.6)
mid=nd.gaussian_filter(S,3.2)
# opening with a ball removes the scanned daggers of fur; the locks come back as their own geometry
def opening(S,r,s): 
    e=S>r; o=nd.distance_transform_edt(~e)*P<r
    c=sd(o);return nd.gaussian_filter(c,s)
big=opening(S,.022,5.5)
tail=opening(S,.017,6)
head=st(.42,.5,X-.15*(Y-.75))*st(.5,.56,Y)          # skull, ears
face=st(.565,.61,X)*st(.44,.5,Y)*(1-st(.12,.15,Z))
paw=1-st(.13,.2,Y)
body=1-np.maximum(np.maximum(head,face),paw)
tl=1-st(-.55,-.47,X)*1.0
tl=tl*st(.4,.46,Y)
out=body*(tl*(tail+.008)+(1-tl)*(big+.006))
hm=np.maximum(head,0)*(1-paw)
out=out+(1-body)*np.where(np.maximum(face,paw)>0,np.maximum(face,paw)*fine+(1-np.maximum(face,paw))*mid,mid)
out=nd.gaussian_filter(out,.8)
v,f,_,_=marching_cubes(out,0)
v=v*P+[lo[0],lo[1],(-nz+.5)*P]
o=trimesh.Trimesh(v,f,process=True)
c=o.split(only_watertight=False);c=max(c,key=lambda q:len(q.faces))
if c.volume<0:c.invert()
print(len(c.vertices),len(c.faces),c.bounds.round(3).tolist())
c.export('sculpt.ply')
