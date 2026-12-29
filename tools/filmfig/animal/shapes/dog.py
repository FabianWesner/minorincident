import tab,json,math
j=tab.load()
C=lambda c,l:dict(comb=c,len=l)
def row(n,b,k=None,m=None,comb=None,len=1.,**s):
    d={'n':n}; 
    if m:d['m']=1
    d.update(s); 
    if k:d['k']=k
    d['b']=b; d['comb']=comb; d['len']=len; return d
bk=[0,-1,-.35]
j['frames']['dog']=dict(size=1.0,joints={'hip':[0,-20,46],'spine':[0,-7,47],'chest':[0,9,47],'neck':[0,20,52],'head':[0,27,62],'tail1':[0,-29,47],'tail2':[0,-38,48],'tail3':[0,-46,52],'arm*':[7.4,16,38],'foreArm*':[8,12,25],'hand*':[8.2,15,10],'pawF*':[8.2,18.4,2.8],'leg*':[7.2,-19,38],'shin*':[8.6,-12.5,26],'foot*':[8.6,-25,15],'pawB*':[8.4,-21,3]},
 rows=[row('chest',['chest','spine'],comb=bk,len=2.6,e=[0,12,43,9.6,14,11.5]),row('barrel',['spine','chest','hip'],7,comb=bk,len=2.4,e=[0,-5,43.8,8.8,18,9.2]),row('rump',['hip','spine'],7,comb=[0,-1,-.5],len=2.8,e=[0,-20,43.5,9.2,11,9.8]),row('breast',['chest','neck'],5,comb=[0,-.25,-1],len=3.6,e=[0,20,42,8,7.6,9.6]),row('neck',['neck','chest','head'],6,comb=[0,-.7,-1],len=3.8,c=[0,17,48,8.4,0,26,61,8.4]),
 row('shoulder',['arm*','chest'],5,1,[0,-.6,-1],2.4,c=[6.8,15.5,38.5,5.6,8,12.5,25,3.9]),row('forearm',['foreArm*','arm*'],3,1,[0,-.35,-1],1.3,c=[8,12.5,24.5,3.7,8.2,15,10,3.0]),row('pastern',['hand*','foreArm*'],2.4,1,[0,-.3,-1],1.0,c=[8.2,15,10.4,3.0,8.3,17.4,4.2,2.8]),row('thigh',['leg*','shin*'],5,1,[0,-.7,-1],2.2,c=[6.9,-17.5,36,6.0,8.4,-14.2,25.5,4.3]),row('haunch',['leg*','hip'],5,1,[0,-.7,-1],2.6,e=[6.8,-19.5,34.5,4.9,8.4,11],turn=-18),row('thighback',['leg*','hip'],4,1,[0,-.8,-1],3.4,e=[6.4,-25,33,3.4,4.2,7.6]),row('shank',['shin*','leg*'],3.4,1,[0,-.6,-1],1.5,c=[8.6,-14.5,23.5,4.2,8.6,-24.6,14.6,2.9]),row('hock',['foot*','shin*'],2.6,1,[0,-.3,-1],1.0,c=[8.6,-24.6,14.4,2.8,8.4,-23,5,2.9])])
j['tails']['brush-long']=[row('dock',['tail1','tail2','hip'],4,comb=[0,-1,.1],len=2.6,c=[0,-28,46,3.3,0,-38,48,3.0]),row('brush',['tail2','tail3'],2,comb=[0,-.8,.3],len=3.6,c=[0,-38,48,3.0,0,-47,53,2.0])]
j['ears']['folded']={'base':[7.4,1.0,9.0],'tip':[14.9,5.6,-3.6],'wide':5.0,'thick':1.6,'front':[-0.6,0.35,-0.7],'bowl':0.72,'len':1.6}
H=dict(rows=[dict(n='skull',e=[0,0,2.5,11.2,10.6,9.8],k=5,comb=[0,-1,.15],len=1.4),dict(n='cheek',e=[6,2,-3.5,5.6,7.6,6.2],k=5,comb=[.45,-1,-.55],len=2.6),dict(n='brow',e=[4.5,7.6,5.8,3.7,2.7,2.3],k=3.2,comb=[.25,-.6,1],len=.9),dict(n='bridge',c=[0,7,.2,4.5,0,16,-2.8,3.4],k=4,comb=[0,-1,.6],len=.7),dict(n='muzzle',e=[0,13.6,-4.8,5.4,7.4,4.1],k=3.2,comb=[.5,-1,-.1],len=.8),dict(n='puff',e=[2.4,16.6,-5,3.1,3.5,3.0],k=1.5,comb=[.6,-1,-.4],len=.7)],
 jaw=[dict(n='jaw',e=[0,9.2,-7.2,5.0,9.2,3.5],k=3,comb=[.4,-1,-.4],len=1.3),dict(n='chin',e=[0,14.4,-7.4,3.2,3.6,2.5],k=2,comb=[.3,-1,-.5],len=.8)],
 mouth=dict(hinge=[0,1,-6.6],open=17,corner=8.4,front=19.8,lip=-7.2,rise=3.1,flew=.8,tongue=[2.6,12.5],half=3.9),eye=dict(at=[5.1,8.2,2.1],r=2.85,out=14,up=5,half=58,upper=44,lower=38,tilt=4,iris=.74,pupil=.5),nose=dict(at=[0,19.5,-2.2],size=[2.6,1.9,1.8]))
j['heads']['dog']=H
def sp(n,color,soft,much=None,head=None,m=None,**s):
    d={'n':n}; 
    if head:d['head']=1
    if m:d['m']=1
    d.update(s);d['soft']=soft;d['color']=color
    if much:d['much']=much
    return d
def coat(ground,ear,back,light,points):
    return dict(ground=ground,ear=ear,uneven=.10,spots=[sp('saddle',back,7,.85,e=[0,-6,57,9,34,9]),sp('belly',light,3,.9,e=[0,-3,31,8,24,5]),sp('breast',light,2,e=[0,27,39,7.5,8,12]),sp('socks',points,1.6,m=1,e=[8.3,0,0,7,40,9]),sp('seat',light,3,.8,e=[0,-31,34,4,5,10]),sp('tailtip',points,2,e=[0,-49,54,5,5,5]),sp('crown',back,5,.7,1,e=[0,-3,9,8,9,6]),sp('muzzle',light,1.4,None,1,e=[0,17,-7,7.4,10,6]),sp('cheek',light,2,.8,1,1,e=[5,6,-9.5,6,8,4]),sp('jaw',light,1.6,.95,1,e=[0,9,-12,7.5,12,4.6]),sp('brow',points,1.2,.8,1,1,e=[4.2,9.6,7.0,1.3,2,.8])])
j['coats']['dog-tan']=coat('#b67f49','#c08a78','#7d512c','#ecdcc2','#e3c79c'); j['coats']['dog-black']=coat('#2d2a2c','#6d5450','#1d1b1e','#b27a45','#b27a45'); j['coats']['dog-cream']=coat('#e4d0aa','#d8a894','#cdb082','#f6eee0','#f3e6cd')
F=j['frames']['dog']; J=F['joints']; J.update({'neck':[0,19,50],'head':[0,23.5,58.5]})
fat=dict(chest=1.16,barrel=1.15,rump=1.12,breast=1.2,neck=1.22,shoulder=1.2,forearm=1.24,pastern=1.3,thigh=1.12,haunch=1.12,thighback=1.1,shank=1.18,hock=1.3)
for r in F['rows']:
    r['len']=round(r['len']*(1.5 if r['len']>2 else 1.35),2)
    k=fat[r['n']]
    if 'e' in r: r['e'][3:]=[round(q*k,2) for q in r['e'][3:]]
    else: r['c'][3]=round(r['c'][3]*k,2); r['c'][7]=round(r['c'][7]*k,2)
    if r['n']=='neck': r['c'][:3]=[0,15,47]; r['c'][4:7]=[0,23,57]
    if r['n']=='breast': r['e'][1:3]=[19,41]
j['heads']['dog']=tab.grow(H,1.2); j['heads']['dog']['eye']['r']=3.55; [tab.growspots(j['coats'][k],1.2) for k in ('dog-tan','dog-black','dog-cream')]; j['ears']['folded']=tab.ear(j['ears']['folded'],1.2)
j['feet']['paw-dog']=[{**r,'e':[round(q*1.24,2) for q in r['e']]} for r in j['feet']['paw']]
tab.save(j)
