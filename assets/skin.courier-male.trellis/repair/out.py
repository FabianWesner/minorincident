from paint import *
def write(l,m,sel,Pv,Nv,Wv,uv,Fv,col,dst):
  """body replaced, gear islands and skeleton untouched"""
  r=m.a['_ROLE'][:,0]; g=np.unique(m.F[~sel]); re=np.full(len(r),-1); re[g]=np.arange(len(g))+len(Pv)
  o=np.argsort(-Wv,1)[:,:4]; v=np.take_along_axis(Wv,o,1); v[v<.01]=0; v/=v.sum(1,keepdims=True); o=np.where(v>0,o,0)
  A={'_ROLE':np.r_[np.zeros((len(Pv),1)),m.a['_ROLE'][g]],'POSITION':np.r_[Pv,m.a['POSITION'][g]],'NORMAL':np.r_[Nv,m.a['NORMAL'][g]],'TEXCOORD_0':np.r_[uv,m.a['TEXCOORD_0'][g]],'COLOR_0':np.r_[col,m.a['COLOR_0'][g]],'JOINTS_0':np.r_[o,m.a['JOINTS_0'][g]],'WEIGHTS_0':np.r_[v,m.a['WEIGHTS_0'][g]]}
  I=np.r_[Fv,re[m.F[~sel]]]; gl=json.loads(json.dumps(m.g)); pr=gl['meshes'][0]['primitives'][0]; ch=[];off=0
  own={**{i:k for k,i in pr['attributes'].items()},pr['indices']:None}; ty={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}
  for i,a in enumerate(gl['accessors']):
    if i in own:
      k=own[i]; dt=ty[a['componentType']]; arr=(I.reshape(-1,1) if k is None else A[k]).astype(dt)
      if k is None and a['componentType']==5123: assert I.max()<65536
      a['count']=len(arr); a.pop('byteOffset',None)
      if 'min' in a: a['min']=arr.min(0).tolist();a['max']=arr.max(0).tolist()
      dat=arr.tobytes()
    else: dat=m.acc(i).tobytes(); a.pop('byteOffset',None)
    pad=(-off)%4; ch.append(b'\0'*pad); off+=pad; bv={k:v for k,v in gl['bufferViews'][a['bufferView']].items() if k=='target'}
    a['_bv']={'buffer':0,'byteOffset':off,'byteLength':len(dat),**bv}; ch.append(dat); off+=len(dat)
  gl['bufferViews']=[]
  for i,a in enumerate(gl['accessors']): gl['bufferViews'].append(a.pop('_bv')); a['bufferView']=i
  b_=b''.join(ch); b_+=b'\0'*((-len(b_))%4); gl['buffers']=[{'byteLength':len(b_)}]; js=json.dumps(gl,separators=(',',':')).encode(); js+=b' '*((-len(js))%4)
  body=struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(b_),b'BIN\0')+b_; open(dst,'wb').write(struct.pack('<4sII',b'glTF',2,12+len(body))+body)
def atlas(C,cov,ys,xs,l,w,h,bh,T):
  """srgb colours at T times size -> padded atlas with the gear swatches below"""
  img=np.zeros(cov.shape+(3,)); img[ys,xs]=C; img=spread(img,cov)
  li=lin(img).reshape(bh,T,w,T,3).mean((1,3)); a=srgb(li)
  old=np.array(Image.open(PUB+l+'.webp').convert('RGB'))/255.; o=np.concatenate([a,old[bh:]],0); return (np.clip(o,0,1)*255+.5).astype(np.uint8)
