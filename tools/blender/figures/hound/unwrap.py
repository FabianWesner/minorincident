"""charts for one half, packed into a W x H atlas next to a reserved rectangle"""
import numpy as np,xatlas
from scipy.signal import fftconvolve
import cv2
def unwrap(v,f,size,boost,reserve=None,cost=6.,pad=5,cell=8,normals=2.):
    a=xatlas.Atlas();a.add_mesh(v.astype(np.float32),f.astype(np.uint32))
    o=xatlas.ChartOptions();o.max_cost=cost;o.normal_deviation_weight=normals;o.max_iterations=4
    a.generate(chart_options=o)
    vm,fi,uv=a[0];W,H=size
    # charts = connected components over split vertices
    from scipy.sparse import coo_matrix;from scipy.sparse.csgraph import connected_components
    e=np.concatenate([fi[:,[0,1]],fi[:,[1,2]]]);n,lab=connected_components(coo_matrix((np.ones(len(e)),e.T),shape=(len(vm),)*2),directed=False)
    P=v[vm];flab=lab[fi[:,0]];uv=uv.astype(float).copy()
    ar3=np.linalg.norm(np.cross(P[fi[:,1]]-P[fi[:,0]],P[fi[:,2]]-P[fi[:,0]]),axis=1)
    U=uv*[a.width,a.height]
    q=U[fi];g,h_=q[:,1]-q[:,0],q[:,2]-q[:,0];ar2=np.abs(g[:,0]*h_[:,1]-g[:,1]*h_[:,0])
    b=boost(P[fi].mean(1))
    charts=[]
    for c in range(n):
        k=flab==c;vi=lab==c
        s=np.sqrt((ar3[k]*b[k]**2).sum()/ar2[k].sum());u=U[vi]*s
        best=None
        for t in np.linspace(0,np.pi/2,31):
            r=np.array([[np.cos(t),-np.sin(t)],[np.sin(t),np.cos(t)]]);x=u@r.T;e=np.ptp(x,axis=0)
            if best is None or e.prod()<best[0]: best=(e.prod(),x-x.min(0))
        charts.append((c,vi,k,best[1]))
    charts.sort(key=lambda c:-np.ptp(c[3],axis=0).prod())
    idx=np.zeros(len(vm),int)
    def attempt(scale):
        gw,gh=W//cell,H//cell;occ=np.zeros((gh,gw),np.uint8)
        if reserve: x,y,w,h=reserve;occ[y//cell:(y+h+cell-1)//cell,x//cell:(x+w+cell-1)//cell]=1
        res=[]
        for c,vi,k,u in charts:
            loc=np.zeros(len(vm),int);loc[vi]=np.arange(vi.sum());ok=None
            for rot in range(4):
                r=[u,np.c_[u[:,1],-u[:,0]],-u,np.c_[-u[:,1],u[:,0]]][rot];r=(r-r.min(0))*scale+pad
                w,h=np.ceil((r.max(0)+pad)/cell).astype(int)
                if w>gw or h>gh: continue
                m=np.zeros((h*cell,w*cell),np.uint8)
                for t in loc[fi[k]]: cv2.fillConvexPoly(m,np.int32(np.round(r[t]*16)),1,cv2.LINE_8,4)
                m=cv2.dilate(m,np.ones((2*pad+1,)*2,np.uint8)).reshape(h,cell,w,cell).max((1,3))
                hit=np.rint(fftconvolve(occ.astype(float),m[::-1,::-1].astype(float),mode='valid'))
                z=np.argwhere(hit<.5)
                if len(z):
                    z=z[np.argmin(z[:,1]+w+1.0*(z[:,0]+h)*W/H*.5)]
                    cst=z[1]+w+.5*(z[0]+h)*W/H
                    if ok is None or cst<ok[0]: ok=(cst,z,m,r,h,w)
            if ok is None:return None
            _,z,m,r,h,w=ok;occ[z[0]:z[0]+h,z[1]:z[1]+w]|=m
            res.append((vi,r+z[::-1]*cell))
        return res
    tot=sum((ar3*b**2)/2);lo,hi=.3*np.sqrt(W*H/tot),1.05*np.sqrt(W*H/tot);good=None
    for _ in range(9):
        s=(lo+hi)/2;r=attempt(s)
        if r: good=(s,r);lo=s
        else: hi=s
    s,r=good;out=np.zeros((len(vm),2))
    for vi,u in r: out[vi]=u
    print('charts',n,'px/m',round(s),'fill',round(tot*s*s/(W*H),2))
    return vm.astype(int),fi.astype(int),out/[W,H],lab
