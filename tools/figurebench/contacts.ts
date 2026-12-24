// Do planted feet, paws and hands stay where they were set down? Do joints jump? Does anything sink into the floor?
//   npx tsx tools/figurebench/contacts.ts [--dist <folder>] [--out <json>] [--clips <regexp>] [figure key…]
// Plays every clip of every crowd figure at 60 Hz with the way it covers in the game. Lengths in centimetres.
import { writeFileSync } from 'node:fs';
import { figures, solo } from './catalog';
import { openViewer } from './viewer';

const args = process.argv.slice(2);
const option = (name: string, preset: string) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? preset : args.splice(i, 2)[1];
};
const dist = option('dist', 'tools/figurebench/dist/').replace(/\/?$/, '/'),
  out = option('out', 'test-results/figurebench/contacts.json'),
  only = option('clips', '.');
const queue = figures.filter(f => (args.length ? args.includes(f.key) : !f.turned && !solo.includes(f.id)));
export type Row = Awaited<ReturnType<typeof measure>>[number];
const result: Record<string, Row[]> = {};
const { frame, close } = await openViewer(dist);
try {
  await frame.evaluate(() => window.bench.stop());
  for (const f of queue) {
    result[f.key] = await frame.evaluate(measure, { i: figures.indexOf(f), only });
    process.stdout.write('.');
  }
} finally {
  await close();
}
writeFileSync(out, JSON.stringify(result));
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const rows = Object.entries(result).flatMap(([key, clips]) => clips.map(c => ({ key, ...c })));
console.log('\nclip, figures: mean / worst slide of a planted limb (figure limb), worst single-frame step, deepest point under the floor');
for (const clip of new Set(rows.map(r => r.clip))) {
  const own = rows.filter(r => r.clip === clip);
  const top = (value: (r: (typeof own)[number]) => number) => own.reduce((a, b) => (value(b) > value(a) ? b : a));
  const slide = top(r => r.slide),
    step = top(r => r.jump),
    sunk = top(r => r.sunk);
  console.log(
    `${clip.padEnd(24)}${String(own.length).padStart(3)}  slide ${mean(own.map(r => r.slide)).toFixed(1)} / ${slide.slide.toFixed(1)} (${slide.key} ${slide.limb} ${slide.at.toFixed(2)})` +
      `  step ${mean(own.map(r => r.jump)).toFixed(1)} / ${step.jump.toFixed(1)} (${step.key} ${step.joint} ${step.jumpAt.toFixed(2)})  sunk ${mean(own.map(r => r.sunk)).toFixed(1)} / ${sunk.sunk.toFixed(1)} (${sunk.key} ${sunk.part} ${sunk.sunkAt.toFixed(2)})`,
  );
}

/** Runs in the page. A limb is planted while one of its own points stays within a centimetre of the floor for four frames or more;
 * it slides by the furthest that point then drifts. A step is what one joint moves in one frame beyond the mean of the
 * frames before and after it: a fast even swing counts nothing. */
async function measure({ i, only }: { i: number; only: string }) {
  const { bench } = window;
  await bench.openFigure(bench.figures[i], 'lod0');
  bench.stop();
  const actor = bench.actor();
  const { bind, parts, role } = actor.dump();
  // Extreme vertices of every part in the rest pose; the limbs that can carry weight get more of them.
  const chosen: number[] = [],
    owner: string[] = [];
  const limb = /^(foot|toe|paw|hand)/;
  for (const [part, name] of role.entries()) {
    const own: number[] = [];
    for (let v = 0; v < bind.length / 3; v++) if (parts[4 * v] === part && parts[4 * v + 3] < 1024) own.push(v);
    if (!own.length) continue;
    const picked = new Set<number>();
    for (const x of [-1, -0.4, 0, 0.4, 1])
      for (const y of limb.test(name) ? [-1, -0.3, 0.6] : [-1, 1])
        for (const z of [-1, 0, 1]) {
          if (!limb.test(name) && Math.abs(x) === 0.4) continue;
          const reach = (v: number) => bind[3 * v] * x + bind[3 * v + 1] * y + bind[3 * v + 2] * z;
          picked.add(own.reduce((a, b) => (reach(b) > reach(a) ? b : a)));
        }
    for (const v of picked) {
      chosen.push(v);
      owner.push(name);
    }
  }
  const rows = [];
  for (const [c, clip] of actor.clips.entries()) {
    if (!new RegExp(only).test(clip.name)) continue;
    bench.choose(c);
    const row = { clip: clip.name, slide: 0, limb: '', at: 0, limbs: {} as Record<string, number>, down: {} as Record<string, number>, jump: 0, joint: '', jumpAt: 0, sunk: 0, part: '', sunkAt: 0 };
    const start = chosen.map(() => undefined as undefined | { x: number; z: number; n: number });
    let before: number[] | undefined,
      last: number[] | undefined;
    const frames = Math.ceil(clip.seconds * 60);
    for (let n = 0; n <= frames; n++) {
      const t = Math.min(n / 60, clip.seconds);
      bench.seek(t);
      const { names, joints, points } = actor.probe!(chosen),
        travelled = actor.way!();
      const touching = new Set<string>();
      for (let k = 0; k < chosen.length; k++) {
        const [x, y, z] = [points[3 * k] + travelled, points[3 * k + 1], points[3 * k + 2]];
        if (-y * 100 > row.sunk) Object.assign(row, { sunk: -y * 100, part: owner[k], sunkAt: t });
        if (!limb.test(owner[k])) continue;
        if (y > 0.01) {
          start[k] = undefined;
          continue;
        }
        touching.add(owner[k]);
        const from = (start[k] ??= { x, z, n });
        const drift = 100 * Math.hypot(x - from.x, z - from.z);
        if (n - from.n < 3) continue;
        row.limbs[owner[k]] = Math.max(row.limbs[owner[k]] ?? 0, drift);
        if (drift > row.slide) Object.assign(row, { slide: drift, limb: owner[k], at: t });
      }
      for (const name of touching) row.down[name] = (row.down[name] ?? 0) + 1 / (frames + 1);
      const world = joints.map((v, k) => (k % 3 ? v : v + travelled));
      if (last && before && n < frames)
        for (let j = 0; j < names.length; j++) {
          if (/Socket|root/.test(names[j])) continue;
          let d = 0;
          for (let k = 3 * j; k < 3 * j + 3; k++) d += (world[k] - 2 * last[k] + before[k]) ** 2;
          d = 100 * Math.sqrt(d);
          if (d > row.jump) Object.assign(row, { jump: d, joint: names[j], jumpAt: t });
        }
      before = last;
      last = world;
    }
    rows.push(row);
  }
  return rows;
}
