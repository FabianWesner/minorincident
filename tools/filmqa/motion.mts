// Motion of the figures in a built page as numbers, so that a rebuilt figure can be held against the reference.
//   node --import tsx tools/filmqa/motion.mts --build DIR --out FILE [--figure a,b]     records
//   node --import tsx tools/filmqa/motion.mts --compare OLD NEW                         compares two recordings, no browser
// `hash` is over every drawn joint of every tick: the same hash = the same motion. If the skeleton differs a little, the samples (16 joints, ten a second, mm)
// tell how far apart the two are. tools/filmmotion/record.ts proves the same for the source; this proves it for what the page really runs.
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { browser } from '../filmlab/serve';
import { locked } from './children';

type Scene = { hash: string; samples: number[][]; modes: string; path: number; fastest: number; lowHip: number; reach: number };
type Record_ = Record<string, { height: number; joints: string[]; scenes: Record<string, Scene> }>;
const arg = (n: string, d = '') => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };

if (process.argv.includes('--compare')) {
  const i = process.argv.indexOf('--compare'), [a, b] = [1, 2].map(k => JSON.parse(readFileSync(process.argv[i + k], 'utf8')) as Record_);
  let other = 0;
  for (const who of Object.keys(b)) {
    if (!a[who]) { console.log(`${who}: not in the first recording`); continue; }
    const far: [string, number, string, number][] = [], names = Object.keys(a[who].scenes);
    let same = 0;
    for (const n of names) {
      const x = a[who].scenes[n], y = b[who].scenes[n];
      if (!y) { far.push([n, NaN, 'missing', 0]); continue; }
      if (x.hash === y.hash) { same++; continue; }
      let most = 0, at = '', when = 0;
      x.samples.forEach((p, t) => p.forEach((v, k) => { const d = Math.abs(v - (y.samples[t]?.[k] ?? NaN)); if (!(d <= most)) (most = d), (at = a[who].joints[Math.floor(k / 3)]), (when = t / 10); }));
      far.push([n + (x.modes === y.modes ? '' : ' (other course: ' + x.modes + ' / ' + y.modes + ')'), most, at, when]);
    }
    far.sort((p, q) => (Number.isNaN(q[1]) ? 1e9 : q[1]) - (Number.isNaN(p[1]) ? 1e9 : p[1])); other += far.length;
    console.log(`${who}: ${same} of ${names.length} scenes identical; height ${a[who].height} / ${b[who].height} m`);
    for (const [n, d, j, t] of far.slice(0, 12)) console.log(`   ${n}: up to ${d} mm (${j}, ${t.toFixed(1)} s)`);
  }
  process.exit(other ? 1 : 0);
}

const root = arg('build', '/Users/wesner/Workspace/mi-pixar/qa/reference/build'), types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webp': 'image/webp' };
const server = createServer((q, r) => {
  const p = q.url!.split('?')[0], f = root + (p === '/' ? '/index.html' : p);
  if (!existsSync(f) || statSync(f).isDirectory()) return void r.writeHead(404).end();
  r.setHeader('content-type', types[extname(f)] ?? 'application/octet-stream');
  createReadStream(f).pipe(r);
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
const b = await browser(), all: Record_ = {};
try {
  const page = await b.newPage({ viewport: { width: 640, height: 600 } });
  page.on('pageerror', e => console.log('ERROR', String(e)));
  await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
  await page.waitForFunction(() => 'ready' in window, undefined, { timeout: 90000 });
  await page.waitForFunction(() => (window as any).lab.prepared !== false, undefined, { timeout: 60000 });
  await page.evaluate(locked());
  await page.evaluate(readFileSync(new URL('./inpage.js', import.meta.url), 'utf8'));
  for (const who of arg('figure', 'heroine,resident,zombie,alpha').split(',')) {
    all[who] = await page.evaluate(`(async who => {
      const { lab, qa } = window, step = 1 / 60, scenes = {}, list = ['hip', 'chest', 'head', 'armL', 'armR', 'foreArmL', 'foreArmR', 'handL', 'handR', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR', 'toeL'], bytes = new Float64Array(1), raw = new Uint32Array(bytes.buffer);
      const scene = async (name, seconds, { foe, gap, at, begin, act }) => {
        await qa.who(who, foe, { x: -8, z: -9, ...at, ...(gap ? { gap } : {}) });
        const d = lab.me, names = d.figure.s.joints, ids = list.map(n => names.indexOf(n));
        for (let k = 0; k < 42; k++) lab.me.tick(step), lab.foe?.tick(step);
        await begin?.(d);
        let h = 2166136261, modes = '', path = 0, fastest = 0, lowHip = 9, reach = 0, was;
        const samples = [], x0 = d.figure.intent.x, z0 = d.figure.intent.z;
        for (let k = 0; k < seconds * 60; k++) {
          act?.(k, d); lab.me.tick(step); lab.foe?.tick(step);
          const p = d.figure.skin.place, q = d.figure.skin.local;
          for (const v of [...p.flat(), ...q]) { bytes[0] = v; h = Math.imul(h ^ raw[0], 16777619); h = Math.imul(h ^ raw[1], 16777619); }
          const hip = p[ids[0]];
          if (was) { const s = Math.hypot(hip[0] - was[0], hip[2] - was[2]); path += s; fastest = Math.max(fastest, s * 60); }
          was = [...hip]; lowHip = Math.min(lowHip, hip[1]);
          for (const i of [7, 8]) reach = Math.max(reach, Math.hypot(p[ids[i]][0] - hip[0], p[ids[i]][2] - hip[2]));
          if (modes.split('>').at(-1) !== d.figure.mode) modes += (modes ? '>' : '') + d.figure.mode;
          if (k % 6 === 0) samples.push(ids.flatMap(i => i < 0 ? [0, 0, 0] : p[i].map((v, a) => Math.round((v - (a === 0 ? x0 : a === 2 ? z0 : 0)) * 1000))));
        }
        const r = v => +v.toFixed(3);
        scenes[name] = { hash: (h >>> 0).toString(16), samples, modes, path: r(path), fastest: r(fastest), lowHip: r(lowHip), reach: r(reach) };
      };
      const go = (x, z, run) => d => { d.puppet.goal = { x, z, run }; };
      await scene('stand', 12, {});
      await scene('walk', 5, { begin: go(-8, 30, false) });
      await scene('run', 4, { begin: go(-8, 30, true) });
      await scene('run and stop', 4, { begin: go(-8, -5, true) });
      await scene('turn round', 3, { begin: go(-8, -13, false) });
      for (const run of [false, true]) await scene('stairs ' + (run ? 'run' : 'walk'), run ? 5 : 8, { at: { x: 1.6, z: -0.5, yaw: Math.PI / 2 }, begin: go(9, -0.5, run) });
      const other = who === 'zombie' ? 'resident' : 'zombie';
      for (const a of ['forehand', 'backhand', 'overhead', 'shove', 'throw', 'claw', 'bite', 'slam', 'roar']) await scene(a, 2.5, { foe: other, gap: 1.2, begin: d => { if (/hand|over/.test(a)) lab.take('bat'); d.puppet.strike(a); } });
      for (const n of ['Shoulder', 'Belly', 'Leg', 'Head', 'Blast']) await scene('shot ' + n, 4, { begin: () => qa.press(n, 'Shots and falls') });
      for (const n of ['Front', 'Back', 'Left', 'Right']) await scene('push ' + n, 3, { begin: () => qa.press(n, 'Push from') });
      await scene('die', 4, { begin: d => d.figure.die(0, 1) });
      await scene('fall and rise', 6, { begin: d => d.figure.fall(0, 0) });
      for (const l of ['armL', 'foreArmR', 'legL', 'shinR', 'head']) await scene('loses ' + l, 5, { begin: d => { lab.lose(l); if (l !== 'head') d.puppet.goal = { x: -8, z: 30, run: false }; } });
      await qa.who(who);
      return { height: +lab.me.skeleton.height.toFixed(4), joints: list, scenes };
    })(${JSON.stringify(who)})`) as Record_[string];
    console.log(who, Object.keys(all[who].scenes).length, 'scenes');
  }
} finally { await b.close(); server.close(); }
writeFileSync(arg('out', '/Users/wesner/Workspace/mi-pixar/qa/reference/motion.json'), JSON.stringify(all));
