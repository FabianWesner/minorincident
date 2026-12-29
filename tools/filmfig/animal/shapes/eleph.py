from tab import row,sp; import tab; j=tab.load()
b=.1
j['frames']['elephant']=dict(size=3.7,joints={'hip':[0,-20,52],'spine':[0,-4,55],'chest':[0,12,52],'neck':[0,22,56],'head':[0,30,60],'tail1':[0,-33,50],'tail2':[0,-36,40],'tail3':[0,-37,30],'arm*':[9.5,17.5,46],'foreArm*':[10,10.4,28],'hand*':[10,14.4,12],'pawF*':[10,16.4,4.4],'leg*':[9.4,-20,45],'shin*':[9.8,-13.6,28],'foot*':[9.8,-22.4,12.5],'pawB*':[9.8,-18.4,4.4]},face=[0,2,2],
 rows=[row('chest',['chest','spine'],comb=[0,-1,-.3],len=b,e=[0,12,48,14,14,16]),row('barrel',['spine','chest','hip'],10,comb=[0,-1,-.3],len=b,e=[0,-4,49,17,19,17],belly=1),row('rump',['hip','spine'],9,comb=[0,-1,-.6],len=b,e=[0,-20,48,14.4,13,14.6]),row('neck',['neck','chest','head'],8,comb=[0,-1,-.3],len=b,c=[0,16,54,12,0,28,60,10.4]),
 row('shoulder',['arm*','chest'],7,1,[0,-.4,-1],b,c=[8.6,14.6,43,8.2,10,13.8,27,6.4]),row('forearm',['foreArm*','arm*'],4,1,[0,-.2,-1],b,c=[10,13.8,26.5,6.3,10,14.6,10,5.9]),row('haunch',['leg*','hip'],7,1,[0,-.4,-1],b,e=[8.6,-20,38,8.0,10.4,13]),row('shank',['shin*','leg*'],5,1,[0,-.2,-1],b,c=[9.8,-17.4,27,6.9,9.8,-20.2,13,5.9]),row('hock',['foot*','shin*'],3,1,[0,-.2,-1],b,c=[9.8,-20.2,13,5.9,9.8,-19.6,8,5.9])])
j['feet']['pillar']=[dict(n='heel',e=[0,-.2,3.6,6.7,7.0,4.4],k=2.4,comb=[0,.2,-1],len=b)]+[dict(n=f'nail{i}',e=[x,y,1.9,1.7,1.0,1.5],k=.5,comb=[0,1,-.5],len=b) for i,(x,y) in enumerate(((0,6.4),(3.2,5.6),(-3.2,5.6)))]
j['tails']['rope']=[row('dock',['tail1','tail2','hip'],4,comb=[0,-.3,-1],len=b,c=[0,-31,51,2.4,0,-36,40,1.4]),row('rope',['tail2','tail3'],2,comb=[0,-.1,-1],len=b,c=[0,-36,40,1.4,0,-37,30,1.1]),row('brush',['tail3'],1.5,comb=[0,0,-1],len=4.5,e=[0,-37,27.5,1.5,1.5,3.4])]
j['ears']['fan']={'base':[8.6,-1.5,6.0],'tip':[24.5,-8.5,-4.5],'wide':12.5,'thick':1.8,'blunt':1,'cup':.25,'front':[.35,1,.1],'bowl':.9,'len':b}
T=[[0,9.8,-1.0],[0,16.6,-10],[0,18.4,-20.5],[0,17.6,-31]]; tip=[0,20.8,-38.6]
def seg(n,b_,p,q,r0,r1): return dict(n=n,c=[*p,r0,*q,r1],k=3,comb=[0,.2,-1],len=b,b=b_,over=1)
j['heads']['elephant']=dict(joints={f'trunk{i+1}':T[i] for i in range(4)},
 rows=[dict(n='skull',e=[0,0,3.4,11.0,10.4,11.6],k=6,comb=[0,-1,.3],len=b),dict(n='dome',e=[4.4,-1.2,11.4,5.4,6.8,5.4],k=5,comb=[0,-.6,1],len=b),dict(n='crown',e=[0,-.6,14.4,4.0,4.8,2.6],k=4,comb=[0,.4,1],len=2.4),dict(n='cheek',e=[6.0,3.6,-3.4,5.4,6.6,7.0],k=5,comb=[0,-.6,-1],len=b),dict(n='brow',e=[6.6,6.8,5.0,3.0,2.8,1.9],k=2.5,comb=[0,-1,.4],len=b),
  dict(n='root',e=[0,8.0,1.6,6.6,5.6,7.4],k=5,comb=[0,.2,-1],len=b,b=['head','trunk1']),dict(n='socket',c=[4.6,8.0,-4.4,3.2,5.4,10.8,-9.4,2.8],k=3,comb=[0,.2,-1],len=b),
  seg('t1',['trunk1','head'],T[0],T[1],6.2,5.2),seg('t2',['trunk2','trunk1'],T[1],T[2],5.2,4.3),seg('t3',['trunk3','trunk2'],T[2],T[3],4.3,3.5),seg('t4',['trunk4','trunk3'],T[3],tip,3.5,2.9)],
 jaw=[dict(n='jaw',e=[0,3.4,-10.0,5.0,6.2,3.6],k=4,comb=[0,-1,-.3],len=b),dict(n='chin',e=[0,8.6,-12.2,2.8,3.0,2.2],k=3,comb=[0,.6,-1],len=b)],
 mouth=dict(hinge=[0,-2.0,-6.0],open=18,corner=3.4,front=11.6,lip=-9.8,rise=1.4,flew=0,tongue=[2.2,5.0],half=4.0),
 eye=dict(at=[7.9,8.0,2.2],r=2.5,out=38,up=2,half=56,upper=40,lower=38,tilt=-3,iris=.8,pupil=.52),tusk=dict(way=[[5.0,9.6,-7.4],[7.0,16.6,-14.0],[7.4,24.0,-13.2]],r=1.7))
j['coats']['elephant']=dict(ground='#98939c',ear='#c79a94',iris='#6b3f1d',uneven=.09,cloth='skin',spots=[sp('belly','#a39da2',8,.8,e=[0,-3,33,13,24,7]),sp('dust','#a88f78',10,.45,e=[0,-6,67,14,36,9]),sp('knee','#7a7682',5,.6,m=1,e=[9.8,-2,6,9,40,9]),sp('nail','#d8cbbb',.5,.95,m=1,e=[10,0,1.4,5.4,60,2.2]) if 0 else sp('trunkpink','#c09a94',5,.55,None,1,e=[0,20,-38,5,5,6]),sp('earpink','#b98f8b',6,.5,1,1,e=[22,-6,-6,8,8,9]),sp('brush','#2f2a2d',1.5,e=[0,-37,26,3,3,5])])
tab.save(j)
