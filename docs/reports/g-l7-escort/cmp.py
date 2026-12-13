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
