/** Orchestrator diagnostic (PO 2026-11-30: "After defending the station, I want to start with my team but tons of Zombies attack right away
 * and they have zero chance"): who is near the courier and the squad in the first 60 s of the corridor, by origin. */
import { loadL3, runL3 } from '../../sim-runner/l3Bots';
const tier = (process.argv[2] as 'high' | 'low') ?? 'high';
const { world: w, mission: m } = await loadL3(1, tier);
let corridorAt = 0;
w.events.on('sim.tick', () => {
  const s = w.missions!.state.l3!; if (!corridorAt && s.phase === 'corridor') corridorAt = w.tick;
  if (!corridorAt || (w.tick - corridorAt) % 300 || w.tick - corridorAt > 3600) return;
  const p = w.entities.get(1)!.transform, waveIds = new Set(s.waveIds ?? s.waves.map(x => x.id));
  const alive = w.infected!.active.filter(e => e.health.current > 0 && !e.hidden);
  const near = alive.filter(e => Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 25);
  const wave = near.filter(e => waveIds.has(e.id)).length, turned = near.filter(e => e.civilian || (e as { turnedFrom?: unknown }).turnedFrom).length;
  console.log(JSON.stringify({ t: (w.tick - corridorAt) / 60, x: +p.x.toFixed(0), alive: alive.length, near25: near.length, fromStationWaves: wave, other: near.length - wave, squad: s.squad.length, lost: s.lost.length, turned }));
});
runL3(w, m, 'complete', { seed: 1, god: true, maxSeconds: 200 });
process.exit(0);
