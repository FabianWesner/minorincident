import cv2,numpy as np,json
import os; R=os.environ['REFS']+'/courier-male.trellis.'
d0=cv2.imread('d0.png',-1); a=d0[...,3:]/255. if d0.shape[2]==4 else 1; d0=(d0[...,:3]*a+90*(1-a)).astype(np.uint8)
be=cv2.imread(R+'before.png'); re=cv2.imread(R+'reference.png')
s=cv2.SIFT_create(4000); k1,f1=s.detectAndCompute(cv2.cvtColor(d0,6),None); k2,f2=s.detectAndCompute(cv2.cvtColor(be,6),None)
m=[x for x,y in cv2.BFMatcher().knnMatch(f1,f2,k=2) if x.distance<.75*y.distance]
p=np.float32([k1[x.queryIdx].pt for x in m]); q=np.float32([k2[x.trainIdx].pt for x in m])
H,ok=cv2.estimateAffine2D(p,q,ransacReprojThreshold=6); ok=ok.ravel()>0
e=np.linalg.norm(p[ok]@H[:,:2].T+H[:,2]-q[ok],axis=1); print(len(m),ok.sum(),H,e.mean(),e.max())
Hh,okh=cv2.findHomography(p,q,cv2.RANSAC,3); okh=okh.ravel()>0; e=np.linalg.norm(cv2.perspectiveTransform(p[okh][None],Hh)[0]-q[okh],axis=1); print('homo',okh.sum(),e.mean(),Hh)
np.save('H.npy',H)
be2=cv2.resize(be,(838,1877),interpolation=cv2.INTER_CUBIC)
dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); dis.setFinestScale(2); dis.setPatchSize(16); dis.setVariationalRefinementAlpha(60)
def prep(i):
  g=cv2.cvtColor(i,cv2.COLOR_BGR2LAB); c=cv2.createCLAHE(2,(8,8)); return cv2.GaussianBlur(c.apply(g[...,0]),(0,0),2)
fl=dis.calc(prep(be2),prep(re),None); fl=cv2.GaussianBlur(fl,(0,0),8); print('flow',np.abs(fl).mean((0,1)),np.percentile(np.linalg.norm(fl,axis=2),[50,90,99]))
np.save('fl.npy',fl)
y,x=np.mgrid[:1877,:838].astype(np.float32); w=cv2.remap(re,x+fl[...,0],y+fl[...,1],cv2.INTER_LINEAR)
ed=cv2.Canny(be2,60,120); o=w.copy(); o[ed>0]=(0,255,0); o2=re.copy(); o2[ed>0]=(0,255,0)
cv2.imwrite('al2.jpg',np.hstack([o2,o,w])[100:1800])
