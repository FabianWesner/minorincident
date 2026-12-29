import sys,json,os
# OUT BASE BUILD: the table of jumps.sh, the older build beside the new one
P,BASE,T=sys.argv[1]+'/',sys.argv[2],sys.argv[3]; W=['alpha','zombie','resident','heroine']; PH=['alive','dead, falling','dead, down']; Q=['hip','trunk','neck','head','upper arm','forearm','hand','thigh','shin','foot','toe']
def load(t,w):
  d={}
  for r in json.load(open(f'{P}jumps-{t}-{w}.json'))['raw']:
    for m,v in zip(('turn','shift','jt','js'),r[5:]): d.setdefault((r[1],r[2],m),[]).append((v[0],v[1],v[2],v[3],v[4]))
  return d
look=[]
for w in W:
  A,B=load(BASE,w),load(T,w); print(f'\n{w}: largest in one tick, {BASE} > {T}; jump = above both neighbouring ticks')
  print(f"{'':15}"+''.join(f'{p:^52}' for p in PH)); print(f"{'':15}"+f"{'turn deg':>13}{'shift cm':>13}{'jump deg':>13}{'jump cm':>13}"*3)
  for q in Q:
    s=f'{q:15}'
    for p in PH:
      for m in ('turn','shift','jt','js'):
        a=max(A.get((p,q,m),[(0,)])); b=max(B.get((p,q,m),[(0,)])); s+=f"{a[0]:6.1f}>{b[0]:5.1f} "
        lim={'turn':(1.3,8),'shift':(1.3,4),'jt':(1.3,5),'js':(1.3,2)}[m]
        if b[0]>a[0]*lim[0] and b[0]-a[0]>lim[1]: look.append((w,p,q,m,a[0],b))
    print(s)
  # action by action: the same action of play-b7 is the yardstick
  for p in PH:
    for m,c in (('jt',6),('js',3)):
      ca=sum(1 for q in Q for v in A.get((p,q,m),[]) if v[0]>c); cb=sum(1 for q in Q for v in B.get((p,q,m),[]) if v[0]>c); print(f'  {p}, {m}: jumps over {c}: {ca} > {cb}')
print('\nclearly above '+BASE+':')
for l in look: print(*l)

print('\nflips: arm, forearm or hand turned 60 degrees or more about its own line in one tick (alive); runs with one, of 6; the worst')
N={}
for t in (BASE,T):
  for w in W:
    for f in json.load(open(f'{P}jumps-{t}-{w}.json')).get('flips',[]):
      if f[1]=='alive': N.setdefault((w,f[2]),{}).setdefault(t,[]).append(f)
for (w,a),v in sorted(N.items()):
  c=lambda t:(lambda L:f"{len(set(f[3] for f in L))} runs, {len(L):2} ticks"+(lambda m:f", {m[5]} {m[6]} deg (line {m[7]}) seed {m[3]} at {m[4]} s")(max(L,key=lambda f:f[6]-f[7])) if L else 'none')(v.get(t,[]))
  print(f'{w:9}{a:20} {BASE}: {c(BASE):66} {T}: {c(T)}')

print('\ndead hands: way between 1.5 and 5.5 s after landing, % of the height (reported only; goal: none over 10)')
for t in (BASE,T):
  for w,r in json.load(open(f'{P}handway-{t}.json')).items(): print(f"{t:9}{w:9} middle {r['middle']:4}  over 10: {r['over10']:2} of {r['hands']}  over 20: {r['over20']:2}  known: {', '.join(r['known']) or '-'}  worst: {'; '.join(r['worst'][:3])}  (way, direction, seed, hand, s after landing)")
print('\ndead trunk: turn of the chest between 1.5 and 5.5 s after landing, degrees (reported only; goal: it does not roll on)')
for t in (BASE,T):
  for w,r in json.load(open(f'{P}handway-{t}.json')).items():
    k=r['trunk']; print(f"{t:9}{w:9} middle {k['middle']:4}  over 5: {k['over5']:2}  over 10: {k['over10']:2}  over 20: {k['over20']:2} of {k['falls']}  known: {', '.join(k['known']) or '-'}  worst: {'; '.join(k['worst'])}")
