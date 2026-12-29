#!/usr/bin/env python3
"""The deciding measurement of the street against the live game, on the wall clock. About 6 minutes.
  python3 tools/filmmotion/crowd/tonight.py [--wait MINUTES] [--check | --try]
Zoom 0.5 and 1.5, twice each, in turn; in every run first the street, then the street with the crowd moved in a worker
(the default; `street` runs with `?worker=0`), then the live game. Refuses when the Mac is busy or watched from
afar (`--wait`: tries again until it is quiet), and marks every run that something got in the way of. `--check`: only says whether it would start. `--try`: one run
at 0.5 however busy the Mac is, to see that all of it works; its numbers mean nothing."""
import json, os, re, subprocess, sys, threading, time

here = os.path.dirname(os.path.abspath(__file__)); repo = os.path.abspath(here + '/../../..'); home = os.environ.get('MI_PIXAR', '/Users/wesner/Workspace/mi-pixar')
kinds = ('street', 'street worker', 'live')
goal, mostLoad, mostOne, mostAll = 17.0, 4.0, 40.0, 100.0
# Always there and part of any evening at this Mac.
usual = re.compile(r'WindowServer|/ghostty|^claude|/claude |kernel_task|runningboardd|coreaudiod|tonight\.py|^ps |mds|launchd|MTLCompilerService')

def others(own=()):
    """Processes that work now and are none of ours: [(share of a core, id, name)], and a screen that is watched from afar."""
    rows = [l.split(None, 3) for l in subprocess.run(['ps', '-axo', 'pid=,ppid=,pcpu=,command='], capture_output=True, text=True).stdout.splitlines()]
    up = {int(r[0]): int(r[1]) for r in rows if len(r) == 4}
    def ours(p):
        while p > 1:
            if p in own: return True
            p = up.get(p, 0)
        return False
    busy = [(float(c), int(p), cmd[:90]) for p, _, c, cmd in (r for r in rows if len(r) == 4) if float(c) >= 5 and not usual.search(cmd) and not ours(int(p))]
    return sorted(busy, reverse=True), [x for x in busy if '--desktopproxy' in x[2] or 'screensharing' in x[2].lower()]

def against():
    busy, watched = others(); load = os.getloadavg()[0]; why = []
    if load > mostLoad: why.append(f'load {load:.1f}, at most {mostLoad}')
    if watched: why.append('a remote session shows this screen: please disconnect it')
    why += [f'{c:.0f} % {cmd} (process {p})' for c, p, cmd in busy if c > mostOne]
    if not any(c > mostOne for c, *_ in busy) and sum(c for c, *_ in busy) > mostAll: why.append(f'many small things together {sum(c for c, *_ in busy):.0f} %')
    return why

def run(zoom):
    seen = []; done = threading.Event()
    p = subprocess.Popen(['node', '--import', 'tsx', here + '/crowd.mts', home + '/figures', home + '/crowd/L7-1.json', f'live={home}/crowd/live', f'street={home}/crowd/street', f'zoom={zoom}', 'seconds=10', 'worker'],
        cwd=repo, env={**os.environ, 'GPU': 'short', 'GPU_NAME': 'the deciding measurement, please wait'}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    def watch():
        while not done.wait(4):
            busy, watched = others({p.pid, os.getpid()})
            seen.append((sum(c for c, *_ in busy), busy[0][2][:60] if busy else '', bool(watched)))
    t = threading.Thread(target=watch, daemon=True); t.start()
    text = p.communicate()[0]; done.set(); t.join()
    rows = [json.loads(l) for l in text.splitlines() if l.startswith('{')]
    got = {r['what']: r for r in rows if r.get('what') in kinds}
    if len(got) < 3: print(text[-1500:]); sys.exit(f'zoom {zoom}: no numbers, see above')
    worst = max(seen, default=(0, '', False)); bad = worst[0] > mostAll or any(s[2] for s in seen)
    return got, ('DISTURBED: %.0f %% %s' % (worst[0], worst[1]) if bad else '')

wait = float(sys.argv[sys.argv.index('--wait') + 1]) * 60 if '--wait' in sys.argv else 0
end = time.time() + wait
trying = '--try' in sys.argv
while not trying and (why := against()):
    if time.time() >= end:
        print('NOT MEASURED, the Mac is not quiet:'); [print('  -', w) for w in why]; sys.exit(2)
    time.sleep(15)
if '--check' in sys.argv: print('Quiet: it would start.'); sys.exit(0)
print(time.strftime('%d %B %H:%M'), 'street built', time.strftime('%d %B %H:%M', time.localtime(os.path.getmtime(home + '/crowd/street/index.html'))), 'load %.1f' % os.getloadavg()[0], flush=True)
print('ms per picture           middle  95 % under  slowest   processor*   card'); all_, bad = {}, 0
for z in ('0.5',) if trying else ('0.5', '1.5', '0.5', '1.5'):
    got, note = run(z); bad += bool(note)
    for what in kinds:
        r = got[what]; all_.setdefault((z, what), []).append(r['p95'])
        cpu = sum(r[k][0] for k in ('sim', 'figuresAndWorldMoved', 'drawing') if k in r)
        print(f"zoom {z} {what:14} {r['median']:8.1f} {r['p95']:9.1f} {r['worst']:10.1f} {cpu:10.1f} {r.get('cardMean', 0):9.1f}   {note if what == 'street' else ''}", flush=True)
print('* the middle picture: simulation, figures and world, drawing')
if trying: sys.exit('Only a trial: these numbers mean nothing.')
if bad: print(f'{bad} of 4 runs were disturbed: does not count, please run it again.'); sys.exit(3)
for what in kinds[:2]:
    near = all_[('0.5', what)]
    print(f"Goal at zoom 0.5, 95 % under {goal:.0f} ms, {what}: {'MET' if max(near) < goal else 'NOT MET'} ({near[0]:.1f} and {near[1]:.1f}; live {' and '.join('%.1f' % x for x in all_[('0.5', 'live')])})")
