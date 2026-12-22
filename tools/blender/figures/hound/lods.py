"""carry the finished surface to the lower tiers and write every webp"""
import numpy as np,cv2
from PIL import Image
from scipy.spatial import cKDTree
from scipy import ndimage as nd
from raster import raster
import parts
srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,None)**(1/2.4)-.055);lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
OUT='../../public/assets/models/skinned/skin.inf.dog'
def dye(im,coat):
    """recolour fur only: wounds, tongue, nose, claws, collar, bell and teeth keep their paint"""
    c=srgb(np.clip(im,0,1));r,g,b=np.moveaxis(c,-1,0);v=(r*.3+g*.6+b*.1)
    k=np.clip((g-.29*r)*13,0,1)*np.clip((g-b+.04)*14,0,1)
    if coat=='black':
        pale=np.clip((v-.66)*5,0,1)*np.clip(1-(r-b-.18)*6,0,1)*.45
        d=(np.clip(v,0,1)**1.35*.47)[...,None]*np.array([.98,.97,1.04]);k=k*(1-pale)
    else: d=(np.clip(v,0,1)**.62*1.02)[...,None]*np.array([1.,.945,.83])
    c=c+k[...,None]*(d-c)
    if coat=='black': # blood beside a cool dark coat reads orange: deepen it
        red=np.clip((r-1.9*g)*5,0,1)*np.clip(r*4-.6,0,1);c=c*(1-red[...,None]*np.array([.08,.5,.3]))
    return lin(np.clip(c,0,1))
def save(im,p,glow):
    lit=lambda a:a*(1-glow[...,None])+np.array([.42,.020,.012])*glow[...,None]
    for coat in('black','cream'):
        q=dye(im,coat);h,w=im.shape[:2];x,y,a,b=[round(v*h/1024) for v in(1472,824,576,200)] if h==1024 else {512:(352,448,160,64),256:(176,224,80,32)}[h]
        q[y:y+b,x:x+a]=im[y:y+b,x:x+a];put(lit(q),p.replace('inf.dog','inf.dog.'+coat))
    put(lit(im),p)
def put(im,p):
    a=np.clip(im,0,1);h,w=a.shape[:2]
    for s,n in((1,''),(2,'.mid'),(4,'.low')):
        b=a.reshape(h//s,s,w//s,s,3).mean((1,3))
        if s==2 and h>=1024: # keep strands crisp after the reduction
            b=np.clip(b+.45*(b-np.stack([nd.gaussian_filter(b[...,c],1.) for c in range(3)],-1)),0,1)
        Image.fromarray((srgb(b)*255).round().astype(np.uint8)).save(p+n+'.webp',quality=95 if s==1 else 92,method=6)
top=lin(np.asarray(Image.open('atlas.png').convert('RGB'))/255.);save(top,OUT+'.lod0',np.load('glow.npy'))
s=np.load('surface.npz');T=cKDTree(np.c_[s['P'],s['N']*.03]);X0,Y0=1472,824
for k,(S,R) in {1:(512,(352,448,160,64)),2:(256,(176,224,80,32))}.items():
    d=np.load(f'tier{k}.npz');o=2;Z=S*o;t,b,_=raster(d['huv']*Z,d['hf'].astype(np.int64),np.zeros(len(d['huv'])),Z,Z,0);h=t>=0
    P=(d['hv'][d['hf'][t[h]]]*b[h][...,None]).sum(1);N=(d['hn'][d['hf'][t[h]]]*b[h][...,None]).sum(1);N/=np.linalg.norm(N,axis=1)[:,None]
    q,j=T.query(np.c_[P,N*.03],k=16,workers=4);im=np.zeros((Z,Z,3));gm=np.zeros((Z,Z));gm[h]=s['g'][j].mean(1);c=s['c'][j].mean(1)
    if k==2:
        near=(np.abs(parts.band(P))<.034)&(P[:,0]<.56)&(P[:,1]>.44);c[near]=[.17,.012,.012]
    im[h]=c;x,y,w,hh=[v*o for v in R]
    src=top[Y0:Y0+200,X0:X0+576];f=200/hh
    im[y:y+hh,x:x+w]=cv2.resize(src[:,:int(w*f)],(min(w,int(576/f)),hh),interpolation=cv2.INTER_AREA)[:, :w] if int(576/f)>=w else np.pad(cv2.resize(src,(int(576/f),hh),interpolation=cv2.INTER_AREA),((0,0),(0,w-int(576/f)),(0,0)))
    g=h.copy();g[y:y+hh,x:x+w]=1;_,i=nd.distance_transform_edt(~g,return_indices=True);im=im[i[0],i[1]];gm=gm[i[0],i[1]]
    save(im.reshape(S,o,S,o,3).mean((1,3)),OUT+f'.lod{k}',gm.reshape(S,o,S,o).mean((1,3)))
