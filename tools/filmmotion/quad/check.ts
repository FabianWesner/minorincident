// Numbers for the four-legged motion, without a picture: node --import tsx tools/filmmotion/quad/check.ts JOINTS.json|FIGURE.glb
import { readFileSync } from 'node:fs';
import { Beast, nature } from './beast';

export function rigOf(file: string) {
  const b = readFileSync(file);
  const s = file.endsWith('.glb') ? JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()).scenes[0].extras.figure : JSON.parse(b.toString());
  return { joints: s.joints, parents: s.parents, manner: { ...nature, ...s.beast?.nature } };
}
const { joints, parents, manner } = rigOf(process.argv[2]), dt = 1 / 60;
let bad = 0;
/** Feet on the ground must not move, no joint may sink or jump, legs must reach. */
function run(name: string, seconds: number, drive: (b: Beast, t: number) => void, limits = { slide: 0.004, sink: 0.012, jump: 0.09, gap: 0.03 }) {
  const b = new Beast(joints, parents, manner), last: Record<string, number[]> = {}, was: Record<string, { at: number[]; down: boolean }> = {}, worst = { slide: 0, sink: 0, jump: 0, gap: 0 };
  let late = 0, ticks = 0, jumpAt = '', gapAt = '', nan = false, top = 0;
  b.put(0, 0);
  for (let t = 0; t < seconds; t += dt) {
    drive(b, t);
    b.step(dt);
    ticks++;
    top = Math.max(top, b.speed);
    for (const f of b.feet()) {
      const w = was[f.name];
      if (f.down && w?.down && !b.intent.dead) worst.slide = Math.max(worst.slide, Math.hypot(f.drawn[0] - w.at[0], f.drawn[2] - w.at[2]));
      if (f.down && !b.intent.dead) { worst.gap = Math.max(worst.gap, f.gap); if (f.gap > worst.gap - 1e-9) gapAt = `${f.name}@${t.toFixed(2)}`; late += f.gap > 0.01 ? 1 : 0; }
      was[f.name] = { at: f.drawn, down: f.down };
    }
    for (const n of Object.keys(joints)) {
      const p = b.place[n], o = [p[0] - b.root.at[0], p[1], p[2] - b.root.at[2]];
      if (o.some(Number.isNaN)) nan = true;
      worst.sink = Math.max(worst.sink, -p[1]);
      const l = last[n], j = l ? Math.hypot(o[0] - l[0], o[1] - l[1], o[2] - l[2]) : 0;
      if (t > 0.2 && j > worst.jump) { worst.jump = j; jumpAt = `${n}@${t.toFixed(2)}`; }
      last[n] = o;
    }
  }
  // Seen from the body, a planted foot goes back at the speed of the way and a carried one comes forward faster.
  // Reach and swing grow with the legs (the numbers are those of a corgi, 22 cm); sliding and sinking stay millimetres for all.
  const size = Math.max(1, b.leg / 0.22);
  limits = { ...limits, gap: limits.gap * size, jump: 0.06 * size + top * dt * 1.8 };
  const over = nan || (Object.keys(limits) as (keyof typeof limits)[]).some(k => worst[k] > limits[k]);
  if (over) bad++;
  console.warn(over ? 'BAD ' : 'ok  ', name.padEnd(12), ...Object.entries(worst).map(([k, v]) => `${k} ${(v * 1000).toFixed(1)}`), `mm  jump ${jumpAt} gap ${gapAt}  feet out of reach ${((100 * late) / ticks / 4).toFixed(1)} %  gait ${b.gait}`, nan ? 'NaN' : '');
}
const at = (speed: number) => (b: Beast) => void (b.intent.speed = speed);
run('stand', 8, at(0));
for (const v of [0.35, 0.8, 1.6, 2.3, 3.2, 4.5, 6]) run(`${v} m/s`, 6, at(v));
run('starts', 12, (b, t) => void (b.intent.speed = [0, 1, 3, 5, 2, 0][Math.floor(t / 2)]));
run('turns', 10, (b, t) => ((b.intent.speed = 1.4), (b.intent.yaw = 1.5 * Math.sin(t * 1.3))));
run('turn round', 6, (b, t) => ((b.intent.speed = 0), (b.intent.yaw = t > 1 ? 2.6 : 0)));
run('sit', 6, (b, t) => void (b.intent.sit = t > 1 && t < 4));
run('lie', 7, (b, t) => void (b.intent.lie = t > 1 && t < 5));
run('bark', 5, (b, t) => { if (Math.abs((t % 1) - 0.5) < dt / 2) b.act('bark'); });
run('bite', 3, (b, t) => { if (Math.abs(t - 1) < dt / 2) b.act('bite'); });
run('hurt', 3, (b, t) => { if (Math.abs(t - 1) < dt / 2) b.act('hurt'); });
run('shake', 4, (b, t) => { if (Math.abs(t - 1) < dt / 2) b.act('shake'); });
run('leap', 4, (b, t) => { b.intent.speed = 3.4; if (Math.abs(t - 1.5) < dt / 2) b.act('leap'); });
run('fall', 5, (b, t) => void (b.intent.dead = t > 1));
const t0 = performance.now();
const many = Array.from({ length: 30 }, (_, i) => new Beast(joints, parents, undefined, i));
for (let i = 0; i < 600; i++) for (const b of many) { b.intent.speed = 3; b.step(dt); }
console.warn(`${((performance.now() - t0) / 600 / 30 * 1000).toFixed(0)} us per animal and tick`);
process.exitCode = bad ? 1 : 0;
