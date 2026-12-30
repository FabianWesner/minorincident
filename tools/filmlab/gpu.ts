// One GPU browser at a time on this Mac, for all agents, first come first served.
//   npx tsx tools/filmlab/gpu.ts                      who holds the GPU, since when, who waits
//   npx tsx tools/filmlab/gpu.ts run COMMAND ARGS     any other program that needs the GPU (Blender, Python); browser() inside it goes through
//   GPU=short | long, GPU_NAME="hair pictures"        before any script: a job under two minutes, a long sweep; what the others read
// `gpu.lock` is the lock itself: a folder, taken by mkdir, touched every 20 s. Scripts that still run the old code know only this, so nobody gets in beside
// them. `gpu.queue` stands before it: one ticket each, and only the first one reaches for the lock.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { pixar } from './root';

export type Kind = 'short' | 'normal' | 'long';
type Ticket = { pid: number; /** When the process began: a number alone may come back for another one. */ born: string; who: string; since: number; kind: Kind };
type Holder = Ticket & { ino: number };
const root = process.env.GPU_ROOT ?? pixar + '/', lock = root + 'gpu.lock', queue = root + 'gpu.queue/', holderFile = root + 'gpu.holder.json';
/** The old code takes a lock over that was silent for 180 s. Later than that, so that the two never do it at the same moment. */
const silent = Number(process.env.GPU_SILENT ?? 200_000), beat = 20_000;
/** Waiting this long lifts a job by one rank: a long sweep is not passed for ever. */
const patience = Number(process.env.GPU_PATIENCE ?? 600_000), rank = { short: 0, normal: 1, long: 2 };
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const quiet = <T>(f: () => T) => { try { return f(); } catch { return undefined; } };
const read = <T>(file: string) => quiet(() => JSON.parse(readFileSync(file, 'utf8')) as T);
/** Whole or not at all. */
const put = (file: string, data: unknown) => { const half = `${root}.gpu-${process.pid}-${Math.random().toString(36).slice(2)}`; writeFileSync(half, JSON.stringify(data)); renameSync(half, file); };
const born = (pid: number) => quiet(() => execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { LC_ALL: 'C', PATH: '/bin:/usr/bin' } }).trim()) ?? '';
const seen = new Map<string, number>();
/** Is the process of this ticket still there? Whether it is the same process is asked every 30 s: that takes a program of its own. */
function alive({ pid, born: at }: Ticket) {
  try { process.kill(pid, 0); } catch (e) { if ((e as { code?: string }).code !== 'EPERM') return false; }
  const key = pid + at;
  if (Date.now() - (seen.get(key) ?? 0) < 30_000) return true;
  const now = born(pid);
  // No answer from ps proves nothing.
  if (now && at && now !== at) return false;
  seen.set(key, Date.now());
  return true;
}
const folder = () => quiet(() => statSync(lock));
/** Who has the lock. Without a name: a script with the old code. */
function holder() {
  const now = folder();
  if (!now) return undefined;
  const h = read<Holder>(holderFile), known = h?.ino === now.ino ? h : undefined;
  return { ino: now.ino, silent: Date.now() - now.mtimeMs, since: known?.since ?? now.birthtimeMs, known };
}
/** Tickets in their order; those of dead processes are thrown away. */
function line() {
  const now = Date.now(), list: (Ticket & { file: string })[] = [];
  for (const file of quiet(() => readdirSync(queue)) ?? []) {
    const t = read<Ticket>(queue + file);
    if (!t) continue; // gone in between
    if (alive(t)) list.push({ ...t, file }); else quiet(() => unlinkSync(queue + file));
  }
  const at = (t: Ticket) => Math.max(0, rank[t.kind] - Math.floor((now - t.since) / patience));
  return list.sort((a, b) => at(a) - at(b) || a.since - b.since || (a.file < b.file ? -1 : 1));
}
const clock = (ms: number) => new Date(ms).toTimeString().slice(0, 8), long = (ms: number) => (ms < 90_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);
const words = (h: NonNullable<ReturnType<typeof holder>>) => `${h.known ? `${h.known.who} (process ${h.known.pid})` : 'a script with the old lock code'} since ${clock(h.since)}, ${long(Date.now() - h.since)}`;
export function status() {
  const h = holder();
  return [h ? `GPU: ${words(h)}` : 'GPU: free', ...line().map((t, i) => `  ${i + 1}. ${t.who} (process ${t.pid}, ${t.kind}) waits since ${clock(t.since)}, ${long(Date.now() - t.since)}`)].join('\n');
}
/** Takes away the lock of someone who is gone. Only the first in the queue does this, so no two of us can. */
let missing = 0;
function clear(h: NonNullable<ReturnType<typeof holder>>) {
  if (h.known ? alive(h.known) : h.silent < silent) return void (missing = 0);
  // A browser needs a moment to follow its script.
  if (h.known && !missing) return void (missing = Date.now());
  if (h.known && Date.now() - missing < 2000) return;
  missing = 0;
  const aside = `${lock}.stale-${process.pid}-${Date.now()}`;
  if (folder()?.ino !== h.ino || !quiet(() => (renameSync(lock, aside), true))) return;
  // It was somebody else's by then: back with it.
  if (statSync(aside).ino !== h.ino) return void quiet(() => renameSync(aside, lock));
  quiet(() => rmdirSync(aside));
  console.error(`gpu.lock was left behind by ${words(h)}: taking it`);
}
/** Waits for its turn and gives back what lets the GPU go. It goes by itself when the process ends. */
export async function hold(kind: Kind = 'normal') {
  // Inside `gpu.ts run` the lock is held already.
  const outer = Number(process.env.GPU_HELD);
  if (outer && holder()?.known?.pid === outer) return () => {};
  const said = process.env.GPU as Kind, me: Ticket = {
    pid: process.pid, born: born(process.pid), since: Date.now(), kind: said in rank ? said : kind,
    who: process.env.GPU_NAME ?? process.argv.slice(1, 5).map(a => basename(a)).join(' ').slice(0, 90),
  };
  const mine = `${String(me.since).padStart(15, '0')}-${process.pid}-${Math.random().toString(36).slice(2, 7)}.json`;
  // Whoever is stopped while still waiting has no thread yet.
  const helper: { worker?: Worker } = {};
  let ino = 0, ended = false;
  const release = () => {
    if (ended) return;
    ended = true;
    quiet(() => unlinkSync(queue + mine));
    void helper.worker?.terminate();
    if (ino && folder()?.ino === ino) quiet(() => rmdirSync(lock));
  };
  process.on('exit', release);
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(s, () => process.exit(130));
  mkdirSync(queue, { recursive: true });
  put(queue + mine, me);
  for (let told = '', when = 0; ; await wait(200)) {
    const all = line(), place = all.findIndex(t => t.file === mine), h = holder();
    if (place < 0) { put(queue + mine, me); continue; } // thrown away by mistake
    if (place === 0) {
      if (h) clear(h);
      else if (quiet(() => (mkdirSync(lock), true))) {
        ino = statSync(lock).ino;
        put(holderFile, { ...me, since: Date.now(), ino } satisfies Holder);
        break;
      }
    }
    const text = `${h?.ino ?? 0} ${place}`;
    if (h && (text !== told || Date.now() - when > 60_000)) {
      if (Date.now() - me.since > 400) { console.error(`waiting for the GPU, number ${place + 1} of ${all.length}${me.kind === 'normal' ? '' : ` (${me.kind})`}. Now: ${words(h)}`); told = text; when = Date.now(); }
    }
  }
  quiet(() => unlinkSync(queue + mine));
  // Keeps the lock fresh from a thread of its own: a script that is busy for minutes must not lose it to the old code.
  helper.worker = new Worker(`const { statSync, utimesSync } = require('node:fs'), { workerData: d } = require('node:worker_threads');
    setInterval(() => { try { if (statSync(d.lock).ino === d.ino) utimesSync(d.lock, new Date(), new Date()); } catch {} }, d.beat);`, { eval: true, execArgv: [], workerData: { lock, ino, beat } });
  helper.worker.unref();
  return release;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] !== 'run') console.log(status());
  else {
    const command = process.argv.slice(3);
    process.env.GPU_NAME ??= command.map(a => basename(a)).join(' ').slice(0, 90);
    const release = await hold(), child = spawn(command[0], command.slice(1), { stdio: 'inherit', env: { ...process.env, GPU_HELD: String(process.pid) } });
    process.on('exit', () => child.kill());
    const end = (code: number) => (release(), process.exit(code));
    child.on('error', e => (console.error(String(e)), end(127)));
    child.on('exit', (code, signal) => end(code ?? (signal ? 130 : 1)));
  }
}
