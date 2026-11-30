/** PO 11-30 "After a few seconds this policeman spawns out of nothing": every civilian/officer within 40 m of the courier in the first 90 s:
 * first sighting, hidden flag, distance; flags entities that are new (id > baseline) or that jump position. */
import { loadL3, runL3 } from '../../sim-runner/l3Bots';
const { world: w, mission: m } = await loadL3(1, 'high');
const base = new Set<number>(); for (const e of w.entities.iterate()) base.add(e.id);
const last = new Map<number, { x: number; z: number; h: boolean }>();
const t0 = w.tick;
w.events.on('sim.tick', () => {
  const t = (w.tick - t0) / 60; if (t > 90) return;
  const p = w.entities.get(1)!.transform;
  for (const e of w.entities.iterate()) {
    if (!e.civilian) continue;
    const d = Math.hypot(e.transform.x - p.x, e.transform.z - p.z), prev = last.get(e.id), now = { x: e.transform.x, z: e.transform.z, h: !!e.hidden };
    const role = e.civilian.ally?.role ?? 'civ';
    if (!prev && d < 40) console.log(JSON.stringify({ t: +t.toFixed(2), ev: 'first', id: e.id, role, d: +d.toFixed(1), new: !base.has(e.id), hidden: now.h }));
    if (prev && Math.hypot(now.x - prev.x, now.z - prev.z) > 1.5) console.log(JSON.stringify({ t: +t.toFixed(2), ev: 'jump', id: e.id, role, from: prev, to: now, d: +d.toFixed(1) }));
    if (prev && prev.h !== now.h) console.log(JSON.stringify({ t: +t.toFixed(2), ev: 'hidden->' + now.h, id: e.id, role, d: +d.toFixed(1) }));
    if (d < 40 || prev) last.set(e.id, now);
  }
});
const r = runL3(w, m, 'complete', { seed: 1, god: true, maxSeconds: 90 });
console.log('timeline', JSON.stringify(r.timeline.slice(0, 8)));
process.exit(0);
