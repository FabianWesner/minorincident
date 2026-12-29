import tab,copy
from tab import row,sp; j=tab.load()
F=copy.deepcopy(j['frames']['dog']); F['size']=1.95
J=F['joints']; J.update({'neck':[0,20,50],'head':[0,28,56],'tail1':[0,-29,46],'tail2':[0,-41,39],'tail3':[0,-52,35]})
fat=dict(chest=1.12,barrel=1.14,rump=1.08,breast=1.08,neck=1.12,shoulder=1.28,forearm=1.42,pastern=1.5,thigh=1.12,haunch=1.12,thighback=1.1,shank=1.3,hock=1.42)
for r in F['rows']:
    k=fat[r['n']]
    if 'e' in r: r['e'][3:]=[round(q*k,2) for q in r['e'][3:]]
    else: r['c'][3]=round(r['c'][3]*k,2); r['c'][7]=round(r['c'][7]*k,2)
    r['len']=round(min(max(r['len'],1.6),2.4)*.95,2)
    if r['n']=='neck': r['c'][4:7]=[0,27,57]
j['frames']['lion']=F
j['feet']['paw-big']=[{**r,'e':[round(q*1.38,2) for q in r['e']]} for r in j['feet']['paw']]
j['tails']['tassel']=[row('dock',['tail1','tail2','hip'],4,comb=[0,-1,-.5],len=.9,c=[0,-28,45,2.4,0,-41,39,1.6]),row('whip',['tail2','tail3'],2,comb=[0,-1,-.3],len=.9,c=[0,-41,39,1.6,0,-50,35.6,1.5]),row('tassel',['tail3'],1.5,comb=[0,-1,-.3],len=4.0,e=[0,-54,34.4,2.4,4.2,2.4])]
j['ears']['round']={'base':[6.6,-1.0,8.6],'tip':[11.4,-1.6,14.8],'wide':5.4,'thick':1.7,'blunt':1,'front':[.3,1,-.1],'bowl':.7,'len':1.4}
H=copy.deepcopy(j['heads']['dog']); R={r['n']:r for r in H['rows']}
R['skull']['e']=[0,0,2.0,11.0,10.8,9.4]; R['cheek']['e']=[6.4,2.2,-3.6,5.8,7.2,6.4]; R['brow']['e']=[4.6,8.0,5.4,3.6,2.9,2.0]; R['bridge']['c']=[0,6.5,1.2,4.9,0,13.6,-1.4,4.1]; R['muzzle']['e']=[0,11.8,-5.0,6.6,6.2,4.4]; R['puff']['e']=[3.0,14.2,-5.2,3.9,3.7,3.3]
H['jaw'][0]['e']=[0,8,-7.6,5.8,8.2,3.9]; H['jaw'][1]['e']=[0,12.4,-8.4,4.0,3.7,3.2]
H['mouth'].update(corner=7.6,front=17.8,half=4.8,flew=1.1); H['eye'].update(at=[5.4,8.6,2.4],r=2.45,tilt=9,iris=.8,pupil=.3,half=60,upper=38,lower=34); H['nose'].update(at=[0,16.6,-1.7],size=[3.1,1.7,1.7],color='#8a5a50')
for r in H['rows']+H['jaw']: r['len']=round(min(r['len'],1.4)*.8,2)
j['heads']['lion']=H
j['coats']['lioness']=dict(ground='#c99a5b',ear='#c99b86',iris='#c08a2c',uneven=.08,spots=[sp('saddle','#a97a41',8,.7,e=[0,-6,58,9,36,10]),sp('belly','#ecdcba',3,.9,e=[0,-3,29,9,26,6]),sp('breast','#ecdcba',4,.8,e=[0,28,38,6,8,12]),sp('inside','#ecdcba',3,.7,e=[0,0,20,4,30,16]),sp('tassel','#3d2a1f',2,e=[0,-56,34,6,6,6]),sp('muzzle','#f1e6cf',1.4,None,1,e=[0,16,-7.6,8,7,5.2]),sp('chin','#f1e6cf',2,None,1,e=[0,8,-12,7,9,4.5]),sp('undereye','#f1e6cf',1.2,.8,1,1,e=[5.2,9.6,-1.4,3,2.6,1.3]),sp('earback','#4a3526',1.5,.9,1,1,e=[9.6,-4.6,13,3.6,2.2,3.4])])
L=copy.deepcopy(F); ring=[]
for r in L['rows']:
    if r['n']=='neck': r['len']=6.5; r['comb']=[0,-.8,-.7]
    if r['n']=='breast': r['len']=6.0
    if r['n']=='chest': r['len']=3.0
L['rows'].append(row('mane',['neck','head','chest'],5,comb=[0,-1,-.25],len=8.5,e=[0,20.5,55,15.6,9.4,17.0])); j['frames']['lion-maned']=L
M=copy.deepcopy(j['coats']['lioness']); M['ground']='#cb9450'; M['spots'].insert(4,sp('mane','#7a4320',3,.95,e=[0,19,55,17,10.5,19])); M['spots'].insert(5,sp('mane2','#b3692c',2.5,.9,e=[0,27.5,58,12.5,5,15])); j['coats']['lion']=M
L['rows'].append(row('ruff',['chest','neck'],5,comb=[0,-.2,-1],len=8,e=[0,21,43,10.5,8.6,10]))
import math
fat=dict(chest=1.12,breast=1.16,shoulder=1.14,forearm=1.14,pastern=1.16,hock=1.1,shank=1.05)
F2=j['frames']['lion-maned']; F2['rows']=[r for r in F2['rows'] if r['n'] not in ('mane','ruff')]
for r in F2['rows']:
    k=fat.get(r['n'],1)
    if 'e' in r: r['e'][3:]=[round(q*k,2) for q in r['e'][3:]]
    else: r['c'][3]=round(r['c'][3]*k,2); r['c'][7]=round(r['c'][7]*k,2)
j['feet']['paw-big']=[{**r,'e':[round(q*1.62,2) for q in r['e']]} for r in j['feet']['paw']]
def lock(n,p,q,r0,r1,bow,L,k=2.6):
    """one broad lock, two pieces"""
    m=[(p[i]*.5+q[i]*.5)*(1.06 if i!=1 else 1)+(bow if i==1 else 0) for i in range(3)]; out=[]
    for h,(u,v,x,y) in enumerate(((p,m,r0,r0*.92),(m,q,r0*.92,r1))): out.append(dict(n=f'{n}{"ab"[h]}',c=[*[round(t,2) for t in u],round(x,2),*[round(t,2) for t in v],round(y,2)],k=k,comb=[round(v[i]-u[i],2) for i in range(3)],len=L,b=['head','neck'],over=1))
    return out
def dome(n,e,L,b): return dict(n=n,e=e,k=6,comb=[0,-.8,-.7],len=L,b=b,over=1)
M_=tab.grow(H,1.12); M_['eye']['r']=3.0
M_['rows']+=[dome('mantle0',[0,-5.5,2.0,17.0,8.6,17.0],7.5,['head','neck']),dome('mantle1',[0,-10,-9,15.5,10.5,17.5],8.5,['neck','head','chest']),dome('mantle2',[0,-3.0,-18,11.0,8.0,13.5],8.0,['neck','chest'])]
N=7
for i in range(N+1):
    a=math.pi*i/N; x,z=math.sin(a),math.cos(a); low=(1-z)/2
    M_['rows']+=lock(f'collar{i}',[10.4*x*(1-.2*low),1.0-1.5*low,11.2*z+1.2],[(20.5+1.2*math.sin(i*2.3))*x*(1-.12*low)*(.05 if i in(0,N) else 1),-5.0+1.5*low,20.5*z*(1+.16*low)+1.5-3.0*x],4.6,1.1,1.8,6.5)
j['heads']['lion-maned']=M_
E_=j['ears']['round']; j['ears']['round-high']={**tab.ear(E_,1.12),'base':[8.4,2.2,9.6],'tip':[14.0,5.0,17.6],'thick':2.5,'fluff':2.8}
C=j['coats']['lion']; C['spots']=[s for s in C['spots'] if s['n'] not in ('mane','mane2')]
tab.growspots(C,1.12); C['ear']='#9a6440'; [z.update(much=.35,soft=2.2) for z in C['spots'] if z['n']=='undereye']; C['lock']=dict(mantle=['#5e2f13','#5e2f13'],collar=['#bd6d2c','#824620'])
for r in F2['rows']:
    if r['n'] in('breast','neck'): r['len']=7.0
    if r['n'] in('chest','shoulder'): r['len']=1.3
C['spots'].insert(0,sp('bib','#8a4a20',4,.95,e=[0,21,38,11,8,16]))
tab.save(j)
