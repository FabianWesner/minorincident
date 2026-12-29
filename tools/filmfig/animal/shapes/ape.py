from tab import row,sp; import tab,copy; j=tab.load()
def hand(k): # knuckles: a fist with four fingers and a thumb
    return [dict(n='heel',e=[0,.4*k,2.6*k,3.0*k,3.0*k,2.7*k],k=1.6,comb=[0,.4,-1],len=.4)]+[dict(n=f'f{i}',e=[x*k,2.6*k,1.5*k,.95*k,1.5*k,1.35*k],k=.45,comb=[0,1,-.3],len=.1) for i,x in enumerate((-2.1,-.7,.7,2.1))]+[dict(n='thumb',e=[-2.9*k,.6*k,2.2*k,.9*k,1.5*k,1.0*k],k=.6,comb=[0,1,-.4],len=.1)]
j['feet']['knuckles']=hand(1.75); j['feet']['knuckles-small']=hand(1.05)
def fist(k):
    out=[dict(n='heel',e=[0,.2*k,4.4*k,3.2*k,2.5*k,3.4*k],k=1.6,comb=[0,.1,-1],len=.4)]
    for i,x in enumerate((-2.25,-.75,.75,2.25)):
        out+=[dict(n=f'k{i}',c=[x*k,1.5*k,3.7*k,1.12*k,x*k,2.3*k,1.15*k,1.05*k],k=.4,comb=[0,.3,-1],len=.1),dict(n=f'u{i}',c=[x*k,2.3*k,1.1*k,1.0*k,x*k*.95,-.6*k,.95*k,.85*k],k=.4,comb=[0,-1,0],len=.1)]
    return out+[dict(n='thumb',c=[-3.0*k,-.2*k,4.4*k,1.0*k,-2.9*k,1.9*k,2.6*k,.8*k],k=.5,comb=[0,.4,-1],len=.1)]
def grip(k,L):
    out=[dict(n='heel',e=[0,.2*k,1.9*k,2.1*k,2.7*k,1.8*k],k=1.2,comb=[0,.6,-1],len=.3)]
    for i,x in enumerate((-1.7,-.6,.6,1.7)):
        l=L*(1,1.18,1.14,.94)[i]; out+=[dict(n=f'f{i}',c=[x*k*.8,2.0*k,1.5*k,.72*k,x*k*1.35,(2.0+l*.55)*k,1.35*k,.62*k],k=.35,comb=[0,1,-.2],len=.1),dict(n=f't{i}',c=[x*k*1.35,(2.0+l*.55)*k,1.35*k,.62*k,x*k*1.6,(2.0+l)*k,.62*k,.52*k],k=.3,comb=[0,1,-.2],len=.1)]
    return out+[dict(n='thumb',c=[-1.7*k,.2*k,1.5*k,.8*k,-4.0*k,1.9*k,.8*k,.58*k],k=.5,comb=[0,1,-.4],len=.1)]
j['feet']['fist']=fist(1.7); j['feet']['ape']=grip(1.75,2.5); j['feet']['grip']=grip(1.15,3.6)
j['frames']['gorilla']=dict(size=2.35,joints={'hip':[0,-17,34],'spine':[0,-6,42],'chest':[0,8,50],'neck':[0,15,57],'head':[0,21,61],'arm*':[13,11.4,50],'foreArm*':[14.6,3.4,29],'hand*':[13.6,10.6,11],'pawF*':[13.6,12.4,4],'leg*':[8.4,-17,33],'shin*':[9.8,-8.8,20.6],'foot*':[9.4,-19,9],'pawB*':[9.6,-16.6,4]},face=[0,2,2],
 rows=[row('chest',['chest','spine'],comb=[0,-.9,-.6],len=2.4,e=[0,8,49,15.4,12.8,13.6]),row('back',['spine','chest','hip'],9,comb=[0,-.9,-.5],len=2.0,e=[0,-5,42,13.4,14,12.6]),row('belly',['spine','hip'],9,comb=[0,-.6,-1],len=1.6,e=[0,-5,34,12.6,13,10.6]),row('rump',['hip','spine'],8,comb=[0,-.7,-1],len=2.0,e=[0,-16,33,10.4,9.0,10]),row('hump',['neck','chest'],7,comb=[0,-1,-.4],len=2.2,c=[0,8,60,9.8,0,17,64,8.6]),
 row('shoulder',['arm*','chest'],7,1,[.1,-.4,-1],2.6,e=[14.4,9,49,9.0,8.8,10.4]),row('upper',['arm*','foreArm*'],5,1,[0,-.3,-1],3.0,c=[14.6,8.6,44,8.6,15.4,5.4,28,7.6]),row('forearm',['foreArm*','arm*'],4,1,[0,-.5,-1],3.4,c=[15.4,5.4,27,8.0,13.8,10.6,10,4.9]),
 row('haunch',['leg*','hip'],6,1,[0,-.4,-1],1.8,e=[7.6,-16,27,6.4,7.6,8.6]),row('shank',['shin*','leg*'],4,1,[0,-.3,-1],1.8,c=[9.4,-11.6,18.6,5.0,9.4,-17.4,7,3.7])])
j['tails']['none']=[]
j['ears']['small']={'base':[9.4,-1.0,1.6],'tip':[11.8,-2.2,5.4],'wide':2.0,'thick':1.0,'blunt':1,'front':[.5,1,.1],'bowl':.7,'len':.1}
G=dict(rows=[dict(n='skull',e=[0,-1,5,9.6,9.8,9.4],k=5,comb=[0,-1,.2],len=1.6),dict(n='crest',e=[0,-3.4,13.6,4.6,6.8,4.6],k=5,comb=[0,-1,.1],len=2.2),dict(n='cheek',e=[5.4,2.4,-2.4,4.8,5.6,6.6],k=4.5,comb=[.6,-1,-.6],len=1.5),dict(n='brow',c=[0,8.6,7.6,2.2,5.2,7.2,6.9,2.3],k=3.2,comb=[0,-1,.5],len=.1),dict(n='muzzle',e=[0,8.6,-4.4,5.8,5.4,4.8],k=4,comb=[0,-1,-.2],len=.1),dict(n='lipup',e=[0,11.6,-5.8,4.8,2.8,2.8],k=2.4,comb=[0,-1,-.2],len=.1),dict(n='bridge',c=[0,8.0,4.6,2.0,0,11.6,-.6,2.6],k=2.4,comb=[0,-1,-.2],len=.1),dict(n='wing',e=[2.3,12.0,-1.4,1.7,1.6,1.5],k=1.2,comb=[0,-1,-.2],len=.1)],
 jaw=[dict(n='jaw',e=[0,5.0,-8.4,5.6,6.6,3.9],k=4,comb=[0,-1,-.4],len=.8),dict(n='chin',e=[0,9.8,-9.0,4.2,3.4,2.9],k=2.5,comb=[0,-1,-.4],len=.1)],
 mouth=dict(hinge=[0,-1.0,-4.4],open=18,corner=6.4,front=14.0,lip=-7.4,rise=.5,flew=0,tongue=[2.5,6.0],half=5.0),eye=dict(at=[4.2,8.3,2.7],r=2.5,out=13,up=2,half=60,upper=40,lower=38,tilt=3,iris=.86,pupil=.5),nose=None)
j['heads']['gorilla']=tab.grow(G,1.1)
skin='#6a5e62'
j['coats']['gorilla']=dict(ground='#575150',ear='#4a4247',iris='#6a3516',uneven=.14,spots=[sp('silver','#b3afaa',7,.9,e=[0,-10,49,16,15,9]),sp('breast','#5a5054',4,.7,e=[0,19,43,9,5,9]),sp('face',skin,1.6,None,1,e=[0,10.4,-1.0,7.0,6.4,8.6]),sp('muzzle','#75676b',2.4,.7,1,e=[0,13,-5,4.8,4,4.4]),sp('hand',skin,1.5,m=1,e=[12,0,1.5,9,40,4.6])])
# the monkey: small, slender, long tail, light face
j['frames']['monkey']=dict(size=.8,joints={'hip':[0,-15,34],'spine':[0,-4,38],'chest':[0,9,39],'neck':[0,15,43],'head':[0,20,49],'tail1':[0,-23,36],'tail2':[0,-34.5,40],'tail3':[0,-43,53],'arm*':[7.0,10,36],'foreArm*':[8.0,7.4,22],'hand*':[7.8,10.6,8],'pawF*':[7.8,12.2,3],'leg*':[6.6,-15,33],'shin*':[8.0,-9,20.4],'foot*':[7.6,-17.6,8],'pawB*':[7.6,-15.2,3]},face=[0,2,3],
 rows=[row('chest',['chest','spine'],comb=[0,-1,-.5],len=1.8,e=[0,8,36,8.4,9.4,9.4]),row('barrel',['spine','chest','hip'],7,comb=[0,-1,-.5],len=1.8,e=[0,-4,35,7.8,12,8.4]),row('rump',['hip','spine'],6,comb=[0,-.8,-.9],len=1.8,e=[0,-15,33.6,7.6,7.8,8]),row('neck',['neck','chest','head'],5,comb=[0,-1,-.5],len=1.8,c=[0,11,40,6.6,0,19,47,5.6]),
 row('shoulder',['arm*','chest'],4,1,[0,-.4,-1],1.8,c=[6.8,10,35,5.0,8.0,8,22,3.4]),row('forearm',['foreArm*','arm*'],3,1,[0,-.4,-1],1.8,c=[8.0,8,22,3.4,7.8,11.0,5,2.5]),row('haunch',['leg*','hip'],5,1,[0,-.5,-1],1.8,e=[6.8,-13.6,29,5.2,6.6,8]),row('shank',['shin*','leg*'],3,1,[0,-.3,-1],1.6,c=[7.8,-10.4,20,3.9,7.6,-16.6,5,2.7])])
j['tails']['long']=[row('dock',['tail1','tail2','hip'],4,comb=[0,-1,.4],len=1.4,c=[0,-21,35.6,2.4,0,-36,42,1.9]),row('whip',['tail2','tail3'],3,comb=[0,-1,1],len=1.4,c=[0,-36,42,1.9,0,-46,53,1.8]),row('end',['tail3'],3,comb=[0,-.3,1],len=1.6,c=[0,-46,53,1.8,0,-48,65,1.7])]
def bow(P,n=26):
    out=[]
    for k in range(n):
        t=k/(n-1)*(len(P)-1); i=min(int(t),len(P)-2); u=t-i; g=lambda a: P[min(max(a,0),len(P)-1)]; a,b,c,d=g(i-1),g(i),g(i+1),g(i+2)
        out.append(tuple(round(.5*(2*b[q]+(c[q]-a[q])*u+(2*a[q]-5*b[q]+4*c[q]-d[q])*u*u+(3*b[q]-a[q]-3*c[q]+d[q])*u**3),2) for q in (0,1)))
    return out
pts=[(-21,35.5),(-28,36.5),(-34.5,40),(-39.5,45.5),(-42.8,52.5),(-44.2,60),(-43.2,67),(-39.6,72),(-34.6,73.4),(-30.4,70.8),(-29.4,66.6),(-32.0,63.8)]
pts=bow(pts)
j['tails']['long']=[row(f'curl{i}',['tail1','tail2','hip'] if i<4 else ['tail1','tail2','tail3'],1.2,comb=[0,q[0]-p[0],q[1]-p[1]],len=1.3,c=[0,*p,round(2.3-.03*i,2),0,*q,round(2.27-.03*i,2)]) for i,(p,q) in enumerate(zip(pts,pts[1:]))]
j['ears']['side']={'base':[8.6,-.4,.6],'tip':[14.0,-2.4,6.4],'wide':4.0,'thick':1.3,'blunt':1,'front':[.35,1,.05],'bowl':.74,'len':.3}
M=copy.deepcopy(G); R={r['n']:r for r in M['rows']}
R['skull']['e']=[0,-.6,4.2,9.4,9.4,8.8]; R['skull']['len']=1.5; R['crest'].update(e=[0,1.6,12.6,3.0,3.4,2.2],len=2.8,comb=[0,-.2,1],k=3); R['cheek'].update(e=[5.0,3.4,-2.2,4.4,5.0,5.2]); R['brow'].update(c=[0,7.8,6.6,1.7,4.6,7.0,6.2,1.7]); R['muzzle']['e']=[0,8.2,-3.8,4.6,4.8,3.9]; R['lipup']['e']=[0,10.8,-4.6,3.7,2.5,2.2]; R['bridge']['c']=[0,8.2,3.4,1.5,0,11.6,-1.0,1.4]; R['wing']['e']=[1.1,12.0,-1.5,.9,1.0,.8]
M['jaw'][0]['e']=[0,4.6,-6.8,4.7,6.0,3.2]; M['jaw'][1]['e']=[0,8.8,-7.2,3.3,3.0,2.3]; M['mouth'].update(lip=-5.9,front=13.0,half=3.9,rise=1.1); M['eye'].update(at=[3.9,8.0,3.2],r=2.5,out=14,upper=42,lower=36,tilt=0,pupil=.56)
j['heads']['monkey']=tab.grow(M,1.12); j['ears']['side']=tab.ear(j['ears']['side'],1.12)
j['coats']['monkey']=dict(ground='#8c5a34',ear='#d69f86',iris='#5a3115',uneven=.1,spots=[sp('belly','#dfbf95',4,.9,e=[0,2,28,6,20,7]),sp('inner','#dfbf95',3,.6,e=[0,0,22,5,30,14]),sp('cap','#6a3f22',2.5,.8,1,e=[0,-2,13,8,9,5]),sp('ruff','#ecd3ac',1.6,.95,1,e=[0,7.4,.4,8.6,5.4,8.0]),sp('face','#e0a888',1.0,None,1,e=[0,10.4,.6,5.8,5,6.6]),sp('muzzle','#ebbd9d',2,.8,1,e=[0,12,-5,4.4,4,3.4]),sp('hand','#7a4f3c',1.4,m=1,e=[7.7,0,1,6,40,3.4]),sp('tip','#6a3f22',4,.8,e=[0,-36,70,4,11,9])])
tab.save(j)
