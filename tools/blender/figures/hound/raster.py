import numpy as np,numba as nb
@nb.njit(cache=True)
def raster(P,F,Z,h,w,pad):
    """P px coords (n,2), Z depth; returns tri id, barycentric, depth. pad grows triangles (for uv gutters)"""
    T=np.full((h,w),-1,np.int32);B=np.zeros((h,w,3),np.float32);D=np.full((h,w),1e9,np.float32)
    for t in range(len(F)):
        a,b,c=F[t];x0,y0=P[a];x1,y1=P[b];x2,y2=P[c]
        d=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)
        if abs(d)<1e-9: continue
        for y in range(max(0,int(min(y0,y1,y2)-pad)),min(h,int(max(y0,y1,y2)+pad)+2)):
            for x in range(max(0,int(min(x0,x1,x2)-pad)),min(w,int(max(x0,x1,x2)+pad)+2)):
                px,py=x+.5,y+.5
                l1=((px-x0)*(y2-y0)-(x2-x0)*(py-y0))/d;l2=((x1-x0)*(py-y0)-(px-x0)*(y1-y0))/d;l0=1-l1-l2
                if l0>=-1e-6 and l1>=-1e-6 and l2>=-1e-6:
                    z=l0*Z[a]+l1*Z[b]+l2*Z[c]
                    if z<D[y,x]: D[y,x]=z;T[y,x]=t;B[y,x,0]=l0;B[y,x,1]=l1;B[y,x,2]=l2
    return T,B,D
