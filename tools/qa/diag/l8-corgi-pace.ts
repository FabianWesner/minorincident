/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 diagnostic, not shipped */
/** c1-l8 (G-13): corgi versus survivor walking speeds at the observer's 2 Hz cadence on the accept complete policy. Usage: tier */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
const tier = process.argv[2] as 'low' | 'high';
const campaign = preset('L8-default'); campaign.settings.quality = tier;
const rows: { tick: number; dog: number; courier: number; gap: number; group: number; why: string }[] = [];
let last: any = null;
await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier,
  onTick: (w: any) => {
    const p = w.entities.get(1);
    const leader = last ? Math.hypot(p.transform.x - last.x, p.transform.z - last.z) * 60 : 0; last = { x: p.transform.x, z: p.transform.z };
    if (w.tick % 30 || !w.missions.l8.state.breachedAt || w.vehicles.active !== null) return;
    const dog = [...w.entities.iterate()].find((e: any) => e.companion && e.health.current > 0);
    if (!dog?.motion || leader <= .2) return;
    const speeds = w.missions.l8.followers().map((e: any) => e.motion?.speed ?? 0).filter((s: number) => s > .1).sort((a: number, b: number) => a - b);
    const c = dog.companion;
    rows.push({ tick: w.tick, dog: dog.motion.speed, courier: leader, gap: Math.hypot(dog.transform.x - p.transform.x, dog.transform.z - p.transform.z), group: speeds[speeds.length >> 1] ?? 0,
      why: `${c.state}${c.following ? ' F' : ''}${c.arenaWait ? ' W' : ''}${c.warn ? ' warn' : ''}${c.rejoining ? ' rej' : ''}` });
  },
} as any);
const walking = rows.filter(r => r.dog > .1 || r.gap > 6);
const med = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0; };
console.log('samples', walking.length, 'dog median', med(walking.map(r => r.dog)).toFixed(2), 'courier median', med(walking.map(r => r.courier)).toFixed(2), 'group median', med(walking.map(r => r.group)).toFixed(2));
for (const [lo, hi] of [[0, 1.5], [1.5, 3], [3, 6], [6, 99]]) { const b = walking.filter(r => r.gap >= lo && r.gap < hi); console.log(`gap ${lo}-${hi}: n=${b.length} dog ${med(b.map(r => r.dog)).toFixed(2)} courier ${med(b.map(r => r.courier)).toFixed(2)}`); }
for (const r of walking.filter(r => r.dog < 4)) console.log('slow', r.tick, r.dog.toFixed(2), 'courier', r.courier.toFixed(2), 'gap', r.gap.toFixed(1), r.why);
process.exit(0);
