// Tries the queue of gpu.ts with processes that only pretend to use the GPU, in a folder of its own: node --import tsx tools/filmlab/gpu-check.mts
import { spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, unlinkSync, utimesSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url), sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
if (process.argv[2] === 'job') {
  const [, , , code, name, ms] = process.argv, root = process.env.GPU_ROOT!, lock = root + 'gpu.lock', log = (what: string) => appendFileSync(root + 'log', `${what} ${name}\n`);
  let release: () => void;
  if (code === 'new') release = await (await import('./gpu')).hold();
  else {
    // The code that serve.ts had before the queue, as others may still run it.
    for (;;) {
      try { mkdirSync(lock); break; } catch {
        let age = 0;
        try { age = Date.now() - statSync(lock).mtimeMs; } catch { continue; }
        if (age > 180_000) { try { renameSync(lock, `${lock}.stale-${process.pid}-${Date.now()}`); } catch {} continue; }
        await sleep(1000);
      }
    }
    const me = statSync(lock).ino;
    release = () => { if (statSync(lock).ino === me) rmdirSync(lock); };
  }
  // A witness of its own: this file must not exist when somebody comes in.
  try { closeSync(openSync(root + 'inside', 'wx')); } catch { log('TOGETHER'); }
  log('in');
  // `busy`: the script does not come to its timers.
  if (process.env.BUSY) { const end = Date.now() + Number(ms); while (Date.now() < end); } else await sleep(Number(ms));
  unlinkSync(root + 'inside'); log('out');
  release();
  process.exit(0);
}
let bad = 0;
const check = (ok: boolean, text: string) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + text); };
async function scene(name: string, run: (go: (code: 'new' | 'old', name: string, ms: number, env?: Record<string, string>) => { p: ChildProcess; end: Promise<void>; said: () => string }, root: string, lines: () => string[]) => Promise<void>) {
  const root = mkdtempSync('/private/tmp/claude-501/gpu-check-') + '/', all: { p: ChildProcess; end: Promise<void> }[] = [], lines = () => (existsSync(root + 'log') ? readFileSync(root + 'log', 'utf8').trim().split('\n') : []);
  await run((code, who, ms, env = {}) => {
    const p = spawn(process.execPath, ['--import', 'tsx', self, 'job', code, who, String(ms)], { env: { ...process.env, GPU: '', GPU_HELD: '', GPU_NAME: who, GPU_ROOT: root, ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
    let text = ''; p.stderr!.on('data', d => (text += d));
    const job = { p, end: new Promise<void>(r => p.on('exit', () => r())), said: () => text };
    all.push(job);
    return job;
  }, root, lines);
  const slow = setTimeout(() => { check(false, `${name}: somebody waits for ever`); all.forEach(j => j.p.kill('SIGKILL')); }, 60_000);
  await Promise.all(all.map(j => j.end)); clearTimeout(slow);
  check(!lines().some(l => l.startsWith('TOGETHER')), `${name}: never two inside`);
  check(!existsSync(root + 'gpu.lock') && !readdirSync(root + 'gpu.queue').length, `${name}: nothing left behind`);
  rmSync(root, { recursive: true });
}
const order = (lines: string[]) => lines.filter(l => l.startsWith('in ')).map(l => l.slice(3)).join(' ');
/** Until this one is in. */
const inside = async (lines: () => string[], who: string) => { for (let i = 0; i < 200 && !lines().includes('in ' + who); i++) await sleep(50); };

await scene('order', async (go, _root, lines) => {
  go('new', 'a', 5000); await inside(lines, 'a');
  const b = go('new', 'b', 300); await sleep(700); go('new', 'c', 300); await sleep(700); go('new', 'd', 300); await sleep(700); const last = go('new', 'e', 300); await last.end;
  check(order(lines()) === 'a b c d e', `first come, first served: ${order(lines())}`);
  check(/number 1 of \d.*Now: a \(process \d+\) since \d\d:\d\d:\d\d/.test(b.said()), `a waiting job names the holder: ${b.said().split('\n')[0]}`);
});
await scene('rank', async (go, _root, lines) => {
  go('new', 'a', 5000); await inside(lines, 'a');
  go('new', 'sweep', 300, { GPU: 'long' }); await sleep(700); go('new', 'plain', 300); await sleep(700); const s = go('new', 'pictures', 300, { GPU: 'short' }); await s.end; await sleep(2500);
  check(order(lines()) === 'a pictures plain sweep', `short before normal before long: ${order(lines())}`);
});
await scene('patience', async (go, _root, lines) => {
  const env = { GPU_PATIENCE: '1000' };
  go('new', 'a', 5000, env); await inside(lines, 'a');
  go('new', 'sweep', 300, { ...env, GPU: 'long' }); await sleep(2600); const s = go('new', 'pictures', 300, { ...env, GPU: 'short' }); await s.end; await sleep(300);
  check(order(lines()) === 'a sweep pictures', `a long job that waited long enough is not passed: ${order(lines())}`);
});
await scene('killed', async (go, root, lines) => {
  const a = go('new', 'a', 60_000); await inside(lines, 'a');
  const dead = go('new', 'dead', 300); await sleep(1500); const c = go('new', 'c', 300); await sleep(1500);
  dead.p.kill('SIGKILL'); a.p.kill('SIGKILL'); await sleep(50); unlinkSync(root + 'inside');
  const t = Date.now(); await c.end;
  check(order(lines()) === 'a c' && Date.now() - t < 6000, `a killed holder and a killed waiter are dropped after ${((Date.now() - t) / 1000).toFixed(1)} s: ${order(lines())}`);
});
await scene('stopped politely', async (go, root, lines) => {
  const a = go('new', 'a', 60_000); await inside(lines, 'a'); const b = go('new', 'b', 60_000); await sleep(1200); const c = go('new', 'c', 200); await sleep(1200);
  b.p.kill('SIGTERM'); a.p.kill('SIGTERM'); await a.end; unlinkSync(root + 'inside'); await c.end;
  check(order(lines()) === 'a c', `a holder that is told to stop lets go: ${order(lines())}`);
});
await scene('old and new', async (go, _root, lines) => {
  for (let i = 0; i < 14; i++) { go(i % 3 ? 'new' : 'old', 'j' + i, 250); await sleep(60); }
  for (let i = 0; i < 600 && lines().filter(l => l.startsWith('out')).length < 14; i++) await sleep(50);
  check(lines().filter(l => l.startsWith('out')).length === 14, 'old and new code mixed, 14 jobs: all get their turn');
});
await scene('old holder dead', async (go, root, lines) => {
  mkdirSync(root + 'gpu.lock');
  const a = go('new', 'a', 200, { GPU_SILENT: '4000' }); await sleep(2500);
  check(!lines().length, 'a lock of the old code is respected while it is fresh');
  check(/a script with the old lock code since/.test(a.said()), `and named: ${a.said().split('\n')[0]}`);
  await a.end; check(order(lines()) === 'a', 'and taken when it was silent too long');
});
await scene('busy holder', async (go, root, lines) => {
  // Looks to the old code like silence for 170 s; without a beat from its own thread it would be taken over 10 s later.
  const a = go('new', 'a', 26_000, { BUSY: '1' }); await inside(lines, 'a'); const then = new Date(Date.now() - 158_000); utimesSync(root + 'gpu.lock', then, then);
  go('old', 'b', 200); await a.end; await sleep(1500);
  check(order(lines()) === 'a b', `a holder that is busy without a pause keeps the lock: ${order(lines())}`);
});
console.log(bad ? `${bad} FAILED` : 'all well');
process.exitCode = bad ? 1 : 0;
