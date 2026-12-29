// Does a movement get worse? Plays every clip of every crowd figure at 60 Hz with the way it covers in the game, compares with
// motionBaseline.json and fails when a figure sinks, floats, jumps or slides more than it did:
//   npx tsx tools/figurebench/motionCheck.ts [--dist <folder>] [--clips <regexp>] [--out <json>] [--update] [figure key…]
// Lengths in centimetres. --update writes what was measured into the baseline, for the figures and clips that ran.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { figures, solo } from './catalog';
import { openViewer } from './viewer';

const args = process.argv.slice(2);
const option = (name: string, preset = '') => {
  const i = args.indexOf('--' + name);
  return i < 0 ? preset : args.splice(i, 2)[1];
};
const flag = (name: string) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && !!args.splice(i, 1);
};
const update = flag('update'),
  dist = option('dist', 'tools/figurebench/dist/').replace(/\/?$/, '/'),
  out = option('out'),
  only = option('clips', '.');
const falls = '^(die|death-.*|knockdown|flung|get-up|infection-collapse|infection-rise)$';
const baselineFile = 'tools/figurebench/motionBaseline.json';

/** What is measured, up to where it is good whatever the baseline says, and how much worse it may get. */
const limits = {
  /** Deepest point under the road. */
  sunk: { good: 3, slack: 1 },
  /** Height of the trunk of a dead body at rest; in every other movement the most that the lowest point leaves the road. */
  float: { good: 3, slack: 1.5 },
  /** Largest step of a joint in one frame beyond its even way. */
  step: { good: 8, slack: 2 },
  /** Furthest way of a planted foot, paw or hand. */
  slide: { good: 3, slack: 2.5 },
};
type Measure = keyof typeof limits;
const measures = Object.keys(limits) as Measure[];
type Row = Awaited<ReturnType<typeof measure>>[number];
/** Per figure and clip the measures over their good limit; the coarsest detail level has its own rows, for the falls only. */
type Baseline = Record<string, Record<string, Partial<Record<Measure, number>>>>;

const queue = figures.filter(f => (args.length ? args.includes(f.key) : !solo.includes(f.id) && !f.turned));
const result: Record<string, Row[]> = {};
const started = performance.now();
const { frame, close } = await openViewer(dist);
try {
  await frame.evaluate(() => window.bench.stop());
  for (const f of queue)
    for (const tier of ['lod0', 'lod2'] as const) {
      const rows = await frame.evaluate(measure, { i: figures.indexOf(f), only, falls: tier === 'lod2' ? falls : '.', tier });
      if (rows.length) result[tier === 'lod0' ? f.key : f.key + ' ' + tier] = rows;
    }
} finally {
  await close();
}
if (out) writeFileSync(out, JSON.stringify(result));

const baseline: Baseline = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : {};
const worse: string[] = [];
let better = 0,
  clips = 0;
for (const [key, rows] of Object.entries(result))
  for (const row of rows) {
    clips++;
    const known = baseline[key]?.[row.clip] ?? {};
    for (const m of measures) {
      const { good, slack } = limits[m],
        before = Math.max(good, known[m] ?? 0);
      if (row[m] > before + slack) worse.push(`${key} ${row.clip}: ${m} ${before.toFixed(1)} -> ${row[m].toFixed(1)} cm (${row.where[m]})`);
      if (known[m] && row[m] < known[m] - slack) better++;
    }
    if (!update) continue;
    const own = Object.fromEntries(measures.filter(m => row[m] > limits[m].good).map(m => [m, Math.round(10 * row[m]) / 10]));
    baseline[key] ??= {};
    if (Object.keys(own).length) baseline[key][row.clip] = own;
    else delete baseline[key][row.clip];
  }
console.log(`${clips} clips of ${queue.length} figures in ${((performance.now() - started) / 1000).toFixed(0)} s`);
for (const m of measures) {
  const values = Object.values(result).flatMap(rows => rows.map(r => r[m]));
  console.log(`${m.padEnd(6)} mean ${(values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)).toFixed(2)}  over ${limits[m].good} cm: ${values.filter(v => v > limits[m].good).length}`);
}
if (update) {
  const sorted = Object.keys(baseline).sort().filter(key => Object.keys(baseline[key]).length);
  writeFileSync(baselineFile, '{\n' + sorted.map(key => `${JSON.stringify(key)}: ${JSON.stringify(baseline[key])}`).join(',\n') + '\n}\n');
  console.log('baseline written');
} else {
  if (better) console.log(`${better} values are better than the baseline: --update keeps them that way`);
  for (const line of worse) console.error('WORSE ' + line);
  if (worse.length) process.exitCode = 1;
  else console.log('nothing got worse');
}

/** Runs in the page. A limb is planted while one of its own points stays within a centimetre of the floor for four frames or more;
 * it slides by the furthest that point then drifts. A step is what one joint moves in one frame beyond the mean of the
 * frames before and after it: a fast even swing counts nothing. */
async function measure({ i, only, falls, tier }: { i: number; only: string; falls: string; tier: 'lod0' | 'lod2' }) {
  type Kind = 'sunk' | 'float' | 'step' | 'slide';
  const { bench } = window;
  await bench.openFigure(bench.figures[i], tier);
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
  // A lost limb is folded away or masked: its joints say nothing.
  const severed = (name: string) => {
    const [, part, side] = /^cut\.(head|arm|foreArm|hand|leg|shin)([LR]?)$/.exec(name) ?? [];
    if (!part) return new Set<string>();
    if (part === 'head') return new Set(['head', 'jaw', 'groveMouth', 'groveChin']);
    const arm = ['arm', 'foreArm', 'hand'],
      leg = ['leg', 'shin', 'foot', 'toes'];
    const chain = arm.includes(part) ? arm.slice(arm.indexOf(part)) : leg.slice(leg.indexOf(part));
    return new Set(chain.map(joint => joint + side));
  };
  const note = (row: { where: Record<string, string> } & Record<Kind, number>, kind: Kind, value: number, part: string, t: number) => {
    row[kind] = value;
    row.where[kind] = (part + ' at ' + t.toFixed(2) + ' s').trim();
  };
  const rows = [];
  for (const [c, clip] of actor.clips.entries()) {
    if (!new RegExp(only).test(clip.name) || !new RegExp(falls).test(clip.name)) continue;
    const gone = severed(clip.name);
    bench.choose(c);
    const row = {
      clip: clip.name,
      sunk: 0,
      float: 0,
      step: 0,
      slide: 0,
      /** Limb or joint and moment of each. */
      where: { sunk: '', float: '', step: '', slide: '' },
      limbs: {} as Record<string, number>,
    };
    const lying = /^(die|death-|charred|knockdown|flung|infection-collapse|cut\.head)/.test(clip.name);
    const start = chosen.map(() => undefined as undefined | { x: number; z: number; n: number });
    let before: number[] | undefined,
      last: number[] | undefined;
    const frames = Math.ceil(clip.seconds * 60);
    for (let n = 0; n <= frames; n++) {
      const t = Math.min(n / 60, clip.seconds);
      bench.seek(t);
      const { names, joints, points } = actor.probe!(chosen),
        travelled = actor.way!();
      let lowest = Infinity;
      const end = lying && n === frames;
      for (let k = 0; k < chosen.length; k++) {
        const [x, y, z] = [points[3 * k] + travelled, points[3 * k + 1], points[3 * k + 2]];
        if (gone.has(owner[k])) continue;
        if (!end || /^(hip|torso)$/.test(owner[k])) lowest = Math.min(lowest, y);
        if (-y * 100 > row.sunk) note(row, 'sunk', -y * 100, owner[k], t);
        if (!limb.test(owner[k])) continue;
        if (y > 0.01) {
          start[k] = undefined;
          continue;
        }
        const from = (start[k] ??= { x, z, n });
        const drift = 100 * Math.hypot(x - from.x, z - from.z);
        if (n - from.n < 3) continue;
        row.limbs[owner[k]] = Math.max(row.limbs[owner[k]] ?? 0, drift);
        if (drift > row.slide) note(row, 'slide', drift, owner[k], t);
      }
      if ((end || !lying) && Number.isFinite((lowest = end ? actor.bounds!(/^(hip|torso)$/).min.y : lowest)) && 100 * lowest > row.float) note(row, 'float', 100 * lowest, '', t);
      const world = joints.map((v, k) => (k % 3 ? v : v + travelled));
      if (last && before && n < frames)
        for (let j = 0; j < names.length; j++) {
          if (/Socket|root/.test(names[j]) || gone.has(names[j])) continue;
          let d = 0;
          for (let k = 3 * j; k < 3 * j + 3; k++) d += (world[k] - 2 * last[k] + before[k]) ** 2;
          d = 100 * Math.sqrt(d);
          if (d > row.step) note(row, 'step', d, names[j], t);
        }
      before = last;
      last = world;
    }
    rows.push(row);
  }
  return rows;
}
