import json,sys,statistics as st
# usage: cmp.py name=file1,file2 name=file...
sets={}
for a in sys.argv[1:]:
  n,fs=a.split('=')
  d={}
  for f in fs.split(','):
    for l in open(f):
      if l.startswith('{'):
        r=json.loads(l); d[(r['seed'],r['save'])]=r
  sets[n]=d
keys=set.intersection(*[set(d) for d in sets.values()])
# only runs every set completed
ok=sorted(k for k in keys if all(sets[n][k]['completed'] for n in sets))
inc={n:sum(1 for k in keys if not sets[n][k]['completed']) for n in sets}
print(f"paired runs={len(ok)} (seeds x saves completed by all); incomplete runs per set: {inc}")
print("set | mean board% | median | min | runs <60% | evacuees lost | lost default | lost progressed | soldiers lost | courier deaths")
for n,d in sets.items():
  rs=[d[k] for k in ok]
  b=[r['boarded']/r['evacuees']*100 for r in rs]
  lost=lambda s: sum(r['dead']+r['turned'] for r in rs if s in r['save'])
  print(f"{n} | {st.mean(b):.1f} | {st.median(b):.1f} | {min(b):.0f} | {sum(x<60 for x in b)} | {lost('')} | {lost('default')} | {lost('progressed')} | {sum(r['soldiersLost'] for r in rs)} | {sum(r['courierDeaths'] for r in rs)}")
if len(sets)==2:
  a,b=list(sets)
  better=sum(1 for k in ok if sets[b][k]['boarded']>sets[a][k]['boarded']); worse=sum(1 for k in ok if sets[b][k]['boarded']<sets[a][k]['boarded'])
  print(f"{b} vs {a}: better {better}, worse {worse}, same {len(ok)-better-worse}")
# threat per band (attacks on the courier per minute in that band, pooled over paired runs)
print("threat per band (attacks/min on courier, pooled; attacks/seconds):")
for n,d in sets.items():
  rs=[d[k] for k in ok if 'threat' in d[k]]
  if not rs: continue
  out=[]
  for b in ['s1','s2','s3','junction','corridor']:
    a=sum(r['threat'].get(b,{}).get('attacks',0) for r in rs); sec=sum(r['threat'].get(b,{}).get('seconds',0) for r in rs)
    out.append(f"{b} {a/(sec/60) if sec else 0:.1f} ({a}/{sec:.0f}s)")
  print(f"  {n}: "+'; '.join(out))
