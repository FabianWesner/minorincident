"""The grain every cloth shares, cut once from the florist's skirt (2048 pictures): what is lost at 1024, as a tile of 512 x 96.
  python3 grain.py COLOUR.webp SLOPES.webp grain.png; cwebp -lossless grain.png -o MI_PIXAR/shared/grain.webp
"""
import sys
import numpy as np
from PIL import Image
colour,slopes,to=sys.argv[1:4];im=Image.open(colour).convert('RGB');a=np.asarray(im,np.float64);b=np.asarray(im.resize((1024,1024),Image.BOX).resize(im.size,Image.BILINEAR),np.float64)
w=np.array([.3,.59,.11]);L=lambda x:np.einsum('ijk,k->ij',x,w);r=L(a-b)/L(b)
im=Image.open(slopes).convert('RGB');n=np.asarray(im,np.float64);m=np.asarray(im.resize((1024,1024),Image.BOX).resize(im.size,Image.BILINEAR),np.float64);d=(n-m)/127.5
X,Y,W,H,E=985,795,512,96,22
def cut(z):
    p=z[Y:Y+H+E,X:X+W+E].copy();t=np.linspace(0,1,E);u,v=np.sqrt(1-t),np.sqrt(t)      # noise keeps its strength when mixed by roots
    p[:E]=p[:E]*v[:,None]+p[H:H+E]*u[:,None];p=p[:H];p[:,:E]=p[:,:E]*v+p[:,W:W+E]*u;return p[:,:W]
P=np.stack([cut(d[...,0]),cut(d[...,1]),cut(r)],-1);print('rms',P.std((0,1)),'max',np.abs(P).max((0,1)))
P-=P.mean(1,keepdims=True);P-=P.mean(0,keepdims=True)   # threads that lie in one row would show as bands
P/=P.std((0,1))*8;out=np.clip(np.round(127.5+P*255),0,255).astype(np.uint8)                       # 1/8 of the range is one standard deviation
Image.fromarray(out).save(to)
