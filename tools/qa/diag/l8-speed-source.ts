/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 diagnostic, not shipped */
/** c1-l8 (G-13): compare motion.speed with resolved displacement for the corgi and survivors while the courier walks. Usage: tier from to */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
const tier = process.argv[2] as 'low' | 'high', from = Number(process.argv[3]), to = Number(process.argv[4]);
const campaign = preset('L8-default'); campaign.settings.quality = tier;
const last = new Map<number, { x: number; z: number }>();
const rows: Record<string, { motion: number[]; moved: number[] }> = {};
await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier, stopWhen: (w: any) => w.tick > to,
  onTick: (w: any) => {
    const ids = [1, ...w.missions.l8.passengers()];
    for (const id of ids) {
      const e = w.entities.get(id); if (!e) continue;
      const prev = last.get(id); last.set(id, { x: e.transform.x, z: e.transform.z });
      if (w.tick < from || !prev || w.tick % 30) continue;
      const kind = id === 1 ? 'courier' : e.companion ? 'corgi' : 'survivor';
      const r = rows[kind] ??= { motion: [], moved: [] };
      r.motion.push(e.motion?.speed ?? e.survivor?.velocity ? Math.hypot(e.survivor?.velocity?.x ?? 0, e.survivor?.velocity?.z ?? 0) : 0);
      r.moved.push(Math.hypot(e.transform.x - prev.x, e.transform.z - prev.z) * 60);
    }
  },
} as any).catch(() => undefined);
const med = (v: number[]) => { const s = v.filter(x => x > .1).sort((a, b) => a - b); return s.length ? s[s.length >> 1].toFixed(2) : '-'; };
for (const [k, r] of Object.entries(rows)) console.log(k, 'motion.speed median', med(r.motion), 'displacement median', med(r.moved), 'n', r.motion.length);
process.exit(0);
