// Proof that a change of structure changes no face, hair or cloth: every scene with every finished figure, hashed bit for bit.
//   node --import tsx tools/filmmotion/life/record.ts write     before the change
//   node --import tsx tools/filmmotion/life/record.ts           after it: names every scene that differs
// The body feeds the life: a difference counts for life/ only while tools/filmmotion/record.ts finds none.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cases } from '../cases';
import { sheetOf, type Character } from '../cast';
import { Figure } from '../core/figure';
import { calm } from '../core/gait';
import { World } from '../core/world';
import { readGlb, skeletonOf } from '../measure';
import type { Expression } from './face';
import { Life } from './life';
import { scenes } from './scenes';

const dt = 1 / 60, home = '/Users/wesner/Workspace/mi-pixar/life/', file = home + 'record.json', out: Record<string, string> = {};
const moods: Expression[] = ['happy', 'curious', 'determined', 'angry', 'effort', 'pain', 'scared', 'surprised', 'sad', 'relieved', 'roar', 'yawn', 'tired'];
for (const who of ['heroine', 'resident', 'zombie', 'alpha'] as Character[]) {
  const glb = `/Users/wesner/Workspace/mi-pixar/play-src/${who}.glb`, raw = readFileSync(glb), j = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()), s = skeletonOf(readGlb(glb), sheetOf(who).kg), spec = JSON.parse(j.scenes[0].extras.life);
  // A figure that was built anew moves differently for that reason alone.
  out[`${who} file`] = createHash('sha1').update(raw).digest('hex').slice(0, 12) + ' ';
  const run = (name: string, seconds: number, world: World, step: (f: Figure, l: Life, t: number) => void, seed: number, rich = false) => {
    const f = new Figure(s, sheetOf(who), world, seed, calm()), l = new Life(f, who, spec), body = createHash('sha1'), h = createHash('sha1');
    l.face.rich = rich;
    for (let k = 0, t = 0; t < seconds; t = ++k * dt) {
      step(f, l, t); f.tick(dt);
      body.update(new Uint8Array(Float64Array.from(f.skin.local).buffer));
      l.tick(dt);
      const { face, parts } = l;
      for (const a of [face.weight, face.eyes, face.head, face.tilt, [face.pupil, face.gone, face.breath], parts.move, f.skin.local]) h.update(new Uint8Array(Float64Array.from(a as ArrayLike<number>).buffer));
    }
    // Body and life apart: the first half says whose the difference is.
    out[`${who} ${name} ${seed}${rich ? ' rich' : ''}`] = body.digest('hex').slice(0, 12) + ' ' + h.digest('hex').slice(0, 12);
  };
  for (const [name, c] of Object.entries({ ...cases, ...scenes })) for (const seed of [1, 6]) run(name, c.seconds, c.world?.() ?? new World(), (f, _l, t) => c.act(f, t, dt), seed);
  for (const rich of who === 'zombie' || who === 'alpha' ? [false, true] : [false]) {
    for (const m of moods) run('mood ' + m, 2.5, new World(), (_f, l, t) => { if (t === 0) l.face.express(m, 1, 1.5); }, 1, rich);
    for (const n of ['life-lunge', 'life-roar', 'shot-shoulder'].filter(n => n in { ...cases, ...scenes })) { const c = { ...cases, ...scenes }[n]; run(n, c.seconds, c.world?.() ?? new World(), (f, _l, t) => c.act(f, t, dt), 1, rich); }
  }
}
const n = Object.keys(out).filter(k => !k.endsWith(' file')).length;
if (process.argv[2] === 'write') { writeFileSync(file, JSON.stringify(out, null, 1)); console.warn(`${n} scenes kept in ${file}`); }
else {
  if (!existsSync(file)) throw Error('nothing kept yet: run with `write` first');
  const was = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>, all = [...new Set([...Object.keys(was), ...Object.keys(out)])], bad = all.filter(k => was[k] !== out[k]);
  for (const k of bad) console.warn('DIFFERS', k, k.endsWith(' file') ? '(built anew)' : was[k]?.split(' ')[0] === out[k]?.split(' ')[0] ? '(life)' : '(the body already)');
  console.warn(bad.length ? `${bad.length} of ${all.length} scenes differ` : `nothing differs in ${n} scenes`);
  process.exitCode = bad.length ? 1 : 0;
}
