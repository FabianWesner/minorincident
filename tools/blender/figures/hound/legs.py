import numpy as np
from rig import parts
from parts import band
ss=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
CH={'F':((.26,.5,.12),(.275,.3,.125),(.3,.07,.125)),'B':((-.32,.5,.12),(-.2,.31,.14),(-.36,.065,.14))}
def legs(w,p):
    """Give the shin a length of its own. The scan's weights bled the paw and the thigh into each other, so a folded leg shrank to a stick."""
    w=w.copy()
    for e in'FB':
        a,k,h=[np.array(q) for q in CH[e]]
        for s in'LR':
            n=[parts.index(q) for q in((('leg'+e+s),('foreArm' if e=='F' else 'shin')+s,'paw'+e+s))]
            tot=w[:,n].sum(1);i=np.flatnonzero(tot>.02);q=p[i]*[1,1,1 if s=='R' else -1]
            up=(a-k)/np.linalg.norm(a-k);lo=(k-h)/np.linalg.norm(k-h);bis=up+lo;bis/=np.linalg.norm(bis)
            d=(q-k)@bis;c=(q-h)@(lo if e=='B' else np.array([0,1.,0]))
            U=ss(-.055,.06,d);A=1-ss(.012,.075,c)
            A*=1-U;w[np.ix_(i,n)]=np.stack([U,1-U-A,A],1)*tot[i,None]
    return w

def muzzle(w,p):
    """The lower lip, gums and tongue all hang on the jaw; everything above the gape stays on the skull"""
    w=w.copy();x,y=p[:,0],p[:,1];j,h=parts.index('jaw'),parts.index('head')
    tot=w[:,j]+w[:,h];soft=.012+.03*(1-ss(.58,.66,x));line=.694+.02*(x-.6)/.15
    k=ss(.555,.63,x)*(1-ss(-soft,soft,y-line))*ss(.515,.575,y)
    w[:,j]=tot*k;w[:,h]=tot*(1-k)
    return w

def ears(w,p):
    """Skull and ears move as one piece ahead of the collar. A lowered head bends at the neck instead of stretching into a tube"""
    w=w.copy();h=parts.index('head');free=[parts.index(q) for q in('neck','body','torso')]
    k=ss(.045,.11,band(p))*ss(.24,.32,p[:,0])*ss(.50,.56,p[:,1])
    m=w[:,free]*k[:,None];w[:,free]-=m;w[:,h]+=m.sum(1)
    return w
