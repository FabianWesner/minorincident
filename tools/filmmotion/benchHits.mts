// node --import tsx tools/filmmotion/benchHits.mts /path/to/range5 [--verify]
import { prepare } from './crowd/street/cloud';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { FollowThrough } from './crowd/street/followThrough';
import { joints, pose, type Doll, type ContactModel } from './crowd/street/meeting';
import { faceOf, gap, handOf, skinOf } from './skins';
import type { Touch } from './core/touch';
const path = process.argv[2],
  folder = dirname(path),
  prefix = basename(path);
const models = new Map<string, { s: Doll['figure']['s']; cloth: ContactModel['cloth'] }>();
type Sample = { who: string; local: number[]; hip: number[]; mode: string };
function doll(o: Sample) {
  if (!models.has(o.who)) models.set(o.who, JSON.parse(readFileSync(path + '.' + o.who + '.mesh', 'utf8')));
  const m = models.get(o.who)!;
  const d = {
    figure: { mode: o.mode, skin: { local: new Float64Array(o.local), hip: o.hip }, s: m.s, sheet: {} },
    contactModel: { cloth: m.cloth },
  } as unknown as Doll;
  prepare(d);
  return d;
}
// The timing excludes measurement. Use the complete saved meshes here,
// independently of the decimation and projection used by the solver.
function drawn(d: Doll) {
  const f = d.figure,
    at = joints(f);
  return d.contactModel!.cloth.map(m => {
    const index = Uint32Array.from(m.index);
    const from = { position: Float32Array.from(m.rest), index, joint: Uint16Array.from(m.bone), weight: Float32Array.from(m.weight), material: '', name: '' };
    return { at: pose(f, m, at), index, from };
  });
}
const contacts = readdirSync(folder)
  .filter(f => f.startsWith(prefix + '-') && f.endsWith('.json'))
  .flatMap(file => {
    const cases: { i: number; a: Sample; b: Sample; touch: Touch }[] = JSON.parse(readFileSync(join(folder, file), 'utf8'));
    return cases.map(({ i, a, b, touch }) => {
      const source = doll(a),
        target = doll(b),
        arc = new FollowThrough();
      return { file, i, touch, source, target, solve: () => arc.pose(source, target, touch.from, { ...touch }) };
    });
  });
if (!contacts.length) throw Error('No contacts');
for (const n of [1, 3]) {
  const times: number[] = [];
  for (let round = -5; round < 20; round++)
    for (let i = 0; i < contacts.length; i++) {
      const start = performance.now();
      for (let j = 0; j < n; j++) contacts[(i + j) % contacts.length].solve();
      if (round >= 0) times.push(performance.now() - start);
    }
  times.sort((a, b) => a - b);
  console.log(n, 'contacts per picture, ms p50 p95 p99 max', ...[0.5, 0.95, 0.99, 1].map(p => times[Math.ceil(p * times.length) - 1].toFixed(3)));
}

if (process.argv.includes('--verify')) {
  let passed = 0;
  for (const { file, i, touch, source, target, solve } of contacts) {
    const next = solve(),
      f = source.figure;
    if (next) f.skin.local.set(next);
    const attacker = drawn(source),
      victim = drawn(target);
    const glb = { joints: f.s.joints, parents: Array.from(f.s.parents), bind: f.s.bind, meshes: attacker.map(m => m.from) };
    const groups = touch.kind === 'bite' || touch.kind === 'snap' ? [faceOf] : touch.hands.flatMap((v, h) => (v ? [handOf(h)] : []));
    const distance = Math.min(...groups.map(re => gap(skinOf(attacker, glb, re), victim)));
    if (distance >= -0.015 && distance <= 0.02) passed++;
    else console.log('BAD', file, i, touch.kind, distance === 9 ? 'no near surface' : (distance * 100).toFixed(2) + ' cm');
  }
  console.log(passed, 'of', contacts.length, 'contacts within range');
}
