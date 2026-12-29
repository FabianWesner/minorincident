from tab import row,sp; import tab,copy; j=tab.load()
F=dict(size=1.9,joints={'hip':[0,-20,55],'spine':[0,-6,56],'chest':[0,10,56],'neck':[0,19,60],'head':[0,33,83],'tail1':[0,-30,57],'tail2':[0,-35,47],'tail3':[0,-37,37],'arm*':[7.0,16,44],'foreArm*':[7.2,14,30],'hand*':[7.2,14.6,14],'pawF*':[7.2,17.2,4],'leg*':[7.4,-20,45],'shin*':[7.8,-14.5,33],'foot*':[7.6,-25,19],'pawB*':[7.4,-22,4]},face=[0,3,2],
 rows=[row('chest',['chest','spine'],comb=[0,-1,-.35],len=.8,e=[0,11,50,10.2,13,13]),row('barrel',['spine','chest','hip'],8,comb=[0,-1,-.35],len=.8,e=[0,-6,50,11.4,17,12.2],belly=1),row('rump',['hip','spine'],7,comb=[0,-1,-.6],len=.8,e=[0,-20,51.5,10.8,11.4,12],along=[0,.75,-.65]),row('breast',['chest','neck'],5,comb=[0,-.2,-1],len=.8,e=[0,18.5,50,8,7.6,10]),
 row('neck',['neck','chest','head'],7,comb=[0,-.6,-1],len=.8,c=[0,16,56,8.8,0,32,82,6.4],along=[0,.5,.85]),row('crest',['neck','head'],1.5,comb=[0,-.75,.65],len=6.2,c=[0,13.5,68,1.1,0,28,91,1.1],along=[0,.5,.85]),
 row('shoulder',['arm*','chest'],6,1,[0,-.5,-1],.8,c=[6.0,15,46,6.0,7.2,14,30,3.9],along=[0,.25,1]),row('forearm',['foreArm*','arm*'],3,1,[0,-.3,-1],.7,c=[7.2,14,29.5,3.7,7.2,14.6,14,2.9],along=[0,0,1.15]),row('cannon',['hand*','foreArm*'],2,1,[0,-.2,-1],.7,c=[7.2,14.6,13.6,2.7,7.2,16,6,2.4],along=[0,0,1.25]),
 row('haunch',['leg*','hip'],6,1,[0,-.6,-1],.8,e=[6.6,-20.5,42,5.4,9.2,12],turn=-14,along=[0,.45,-1]),row('gaskin',['shin*','leg*'],5,1,[0,-.4,-1],.8,c=[7.4,-16.5,34,5.4,7.6,-24.4,19.5,3.0],along=[0,0,-1.1]),row('hock',['foot*','shin*'],2.4,1,[0,-.3,-1],.7,c=[7.6,-24.6,19,2.8,7.4,-23.2,6,2.4],along=[0,0,-1.25])])
j['frames']['zebra']=F
j['feet']['hoof']=[dict(n='heel',e=[0,1.4,2.6,3.3,3.9,3.0],k=1.4,comb=[0,.4,-1],len=.6)]
j['tails']['switch']=[row('dock',['tail1','tail2','hip'],3,comb=[0,-.4,-1],len=1,c=[0,-29,57,2.5,0,-35,44,1.7]),row('switch',['tail3','tail2'],2,comb=[0,-.1,-1],len=7,e=[0,-37,33,3.4,3.4,10.5])]
j['ears']['leaf']={'base':[4.4,-2.2,8.2],'tip':[7.0,-2.4,20.4],'wide':3.1,'thick':1.6,'front':[.45,1,-.1],'bowl':.72,'len':.9}
import math
H=dict(rows=[dict(n='skull',e=[0,0,2.2,8.2,8.6,8.2],k=5,comb=[0,-1,.15],len=.7),dict(n='cheek',e=[4.2,2.6,-2.6,4.4,7.2,6.8],k=5,comb=[.4,-1,-.5],len=.7),dict(n='brow',e=[5.6,6.2,5.6,2.7,3.0,1.9],k=3,comb=[.25,-.6,1],len=.6),dict(n='bridge',c=[0,5,2.2,5.4,0,17.5,-4.2,4.1],k=5,comb=[0,-1,.6],len=.6),dict(n='muzzle',e=[0,18.4,-6.0,5.0,4.8,4.3],k=3.4,comb=[.5,-1,-.1],len=.5),dict(n='puff',e=[2.4,20.4,-6.0,2.7,2.9,2.9],k=1.8,comb=[.6,-1,-.4],len=.5),dict(n='forelock',e=[0,3.0,9.6,1.3,2.4,1.6],k=2.6,comb=[0,.9,.3],len=4)],
 jaw=[dict(n='jaw',e=[0,9.6,-7.4,3.9,9.6,3.4],k=3,comb=[.4,-1,-.4],len=.6),dict(n='chin',e=[0,17.6,-9.2,3.0,3.3,2.5],k=2,comb=[.3,-1,-.5],len=.5)],
 mouth=dict(hinge=[0,1,-5.6],open=17,corner=14.0,front=23.0,lip=-8.4,rise=1.6,flew=.3,tongue=[2.0,12.5],half=3.6),eye=dict(at=[6.3,6.6,2.6],r=2.6,out=40,up=4,half=56,upper=46,lower=38,tilt=4,iris=.82,pupil=.6),nose=dict(at=[0,22.4,-4.4],size=[.6,.5,.4]))
for r in H['rows']+H['jaw']: r['along']=[0,.72,.55] if r['n'] in('skull','brow','cheek') else [0,1.1,-.2]
def sh(r):
    for a in 'ec':
        if a in r:
            for i in ((1,) if a=='e' else (1,5)): r[a][i]=round(r[a][i]*(.80 if r[a][i]>8 else 1),2)
for r in H['rows']+H['jaw']: sh(r)
H['mouth'].update(corner=10.8,front=18.6); H['nose']['at'][1]=18.2; H['eye'].update(r=3.5,at=[6.2,6.8,2.8],out=34,upper=44,lower=40); H['rows'][2]['e']=[5.0,5.8,5.4,3.0,3.0,1.5]
H['rows']=[r for r in H['rows'] if r['n']!='forelock']
for i,(f,u,df,du) in enumerate(((6.0,8.0,3.0,4.4),(3.8,9.6,1.8,5.6),(1.4,10.4,.6,6.4),(-1.2,10.6,-.6,6.8),(-3.6,10.0,-1.6,6.8))): H['rows'].append(dict(n=f'mane{i}',c=[0,f,u,1.7,0,f+df,u+du,1.25],k=1.7,comb=[0,df,du],len=2.6,b=['head'],over=1,along=[0,1.0,.3]))
j['heads']['zebra']=tab.grow(H,1.16); j['ears']['leaf']=tab.ear(j['ears']['leaf'],1.12)
F['rows']=[r for r in F['rows'] if r['n']!='crest']
for i in range(13):
    t=i/12; f,u=29.5-17*t,92.0-25*t; F['rows'].append(row(f'mane{i+5}',['neck','head','chest'],2.2,comb=[0,-.35,1],len=3.0,c=[0,round(f+1.5,2),round(u-3,2),1.9,0,round(f-2.4+1.0*t,2),round(u+9.6-5.0*t*t,2),1.35],along=[0,.5,.85]))
j['coats']['zebra']=dict(ground='#efe8db',ear='#8d7a72',iris='#2f1c12',uneven=.05,stripes=dict(color='#221d1f',every=7.2,share=.46),spots=[sp('muzzle','#2a2324',2.4,None,1,e=[0,22,-6.5,7,5.6,6.4],plain=1),sp('hoof','#2a2422',.7,m=1,e=[7.3,0,0,6,40,3.6],plain=1),sp('switch','#221d1f',2,e=[0,-37,31,6,6,12],plain=1)])
j['coats']['zebra']['lock']=dict(mane=[['#221d1f','#171315'],['#efe8db','#2a2324']])
tab.save(j)
