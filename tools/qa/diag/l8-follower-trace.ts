/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 diagnostic, not shipped */
/** c1-l8 (G-13): trace the L8 group during the escape on the accept complete policy. Usage: tier fromTick everyTicks [ids...] */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
const tier = process.argv[2] as 'low' | 'high', from = Number(process.argv[3] ?? 0), every = Number(process.argv[4] ?? 120), only = process.argv.slice(5).map(Number);
const campaign = preset('L8-default'); campaign.settings.quality = tier; if (process.env.C1_SEED) campaign.seed = Number(process.env.C1_SEED);
const last = new Map<number, { x: number; z: number }>();
await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier,
  onTick: (w: any) => {
    if (w.tick < from || w.tick % every) return;
    const zoo = w.missions.l8, p = w.entities.get(1).transform;
    const ids = only.length ? only : zoo.followers().map((e: any) => e.id);
    const rows = ids.map((id: number) => {
      const e = w.entities.get(id); if (!e) return `${id}:gone`;
      const prev = last.get(id); last.set(id, { x: e.transform.x, z: e.transform.z });
      const moved = prev ? Math.hypot(e.transform.x - prev.x, e.transform.z - prev.z) : 0;
      return `${id}@${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)} d${Math.hypot(e.transform.x - p.x, e.transform.z - p.z).toFixed(0)} mv${moved.toFixed(1)} ${e.civilian?.state ?? ''}${e.civilian?.survivor?.arenaWait ? ' W' : ''}${e.civilian?.ally ? ' ally' : ''}${e.health.current <= 0 ? ' dead' : ''}${e.passengerOf !== undefined ? ' aboard' : ''}`;
    });
    console.log(`t${w.tick} P${p.x.toFixed(1)},${p.z.toFixed(1)} ${zoo.state.arenas.map((a: any) => a.id[0] + a.phase).join('')} | ${rows.join(' | ')}`);
  },
} as any);
process.exit(0);
