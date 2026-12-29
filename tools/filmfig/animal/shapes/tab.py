import json
P=__import__('pathlib').Path(__file__).resolve().parents[1]/'shelf.json'
def w(x,d=0):
    flat=json.dumps(x)
    if len(flat)<230 or not isinstance(x,(dict,list)): return flat
    s=' '*(d+1)
    if isinstance(x,dict): return '{\n'+',\n'.join(f'{s}{json.dumps(k)}: {w(v,d+1)}' for k,v in x.items())+'}'
    return '[\n'+',\n'.join(s+w(v,d+1) for v in x)+']'
def load(): return json.load(open(P))
def save(j): open(P,'w').write(w(j)+'\n')
def rows(L): return {r['n']:r for r in L}
def row(n,b,k=None,m=None,comb=None,len=1.,**s):
    d={'n':n}; 
    if m:d['m']=1
    d.update(s); 
    if k:d['k']=k
    d['b']=b; d['comb']=comb; d['len']=len; return d
def sp(n,color,soft,much=None,head=None,m=None,**s):
    d={'n':n}; 
    if head:d['head']=1
    if m:d['m']=1
    d.update(s);d['soft']=soft;d['color']=color
    if much:d['much']=much
    return d
import copy, math
def grow(H,k):
    """a head as a whole larger, about its own place"""
    H=copy.deepcopy(H)
    for r in H['rows']+H['jaw']:
        for a in 'ec':
            if a in r: r[a]=[round(q*k,2) for q in r[a]]
    m=H['mouth']
    for q in ('corner','front','lip','rise','flew','half'): m[q]=round(m[q]*k,2)
    m['hinge']=[round(q*k,2) for q in m['hinge']]; m['tongue']=[round(m['tongue'][0]*k,2),m['tongue'][1]]
    H['eye']['at']=[round(q*k,2) for q in H['eye']['at']]; H['eye']['r']=round(H['eye']['r']*k,2)
    if H.get('nose'): H['nose']['at']=[round(q*k,2) for q in H['nose']['at']]; H['nose']['size']=[round(q*k,2) for q in H['nose']['size']]
    return H
def ear(E,k): return {**E,**{q:[round(x*k,2) for x in E[q]] for q in ('base','tip')},**{q:round(E[q]*k,2) for q in ('wide','thick')}}
def growspots(C,k):
    for s in C['spots']:
        if s.get('head'):
            for a in 'ec':
                if a in s: s[a]=[round(q*k,2) for q in s[a]]
    return C
