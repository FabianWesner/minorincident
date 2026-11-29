/** Lane diagnostic (L5-05 / L7-05 bounded reach): run the accept probe's native route to a tick and classify the
 * infected within 30 m of the courier that have no body-clear path ≤ 2.5× direct, with an ASCII body-clear map.
 * Usage: node --import tsx/esm tools/qa/diag/reach-probe.ts L7 low 14534 [map-id]  (POLICY=stationary for the passive route) */
import { runLevel, type RunnerLevel } from '../../sim-runner/levels';
import { preset, type ProgressionPreset } from '../../../src/sim/progression/Campaign';
import { ThreatObserver, PathProbe } from '../threat/observer';
import type { SimWorld } from '../../../src/sim/world/SimWorld';

const level = process.argv[2] as RunnerLevel, tier = (process.argv[3] ?? 'low') as 'low' | 'high', stopTick = Number(process.argv[4]);
const policy = (process.env.POLICY ?? 'complete') as 'complete' | 'stationary', mapId = process.argv[5] ? Number(process.argv[5]) : undefined;
const campaign = preset(`${level}-default` as ProgressionPreset);
campaign.settings.quality = tier;
const report = (w: SimWorld) => {
  const player = w.entities.get(1)!, p = player.transform, probe = new PathProbe(), nav = w.infected!.navigation;
  console.log('tick', w.tick, 'courier', p.x.toFixed(1), p.z.toFixed(1), 'steps', Object.entries(w.missions!.state.steps).filter(([, s]) => s.status === 'active').map(([k]) => k).join(','));
  for (const e of w.infected!.active) {
    if (e.health.current <= 0 || e.corpse) continue;
    const d = Math.hypot(e.transform.x - p.x, e.transform.z - p.z); if (d > 30) continue;
    const src = nav.grid(e.transform), goal = nav.target(e.transform, p);
    const bounded = probe.query(src, e, p, 2.5), len = probe.distance(src, e, p);
    if (bounded && e.id !== mapId) continue;
    const b = e.infected!;
    console.log(bounded ? 'OK' : 'BLOCKED', e.id, e.archetype, `(${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)},y${e.transform.y.toFixed(2)})`, 'd', d.toFixed(1), 'pathLen', Number.isFinite(len) ? len.toFixed(1) : 'none',
      'ratio', Number.isFinite(len) ? (len / d).toFixed(2) : '-', 'r', e.combat?.radius, 'pack', b.pack, 'state', b.state, 'l1', b.l1?.mode, 'home', b.l1 ? `${b.l1.homeX?.toFixed(1)},${b.l1.homeZ?.toFixed(1)} leash ${b.l1.leashM}` : '-',
      'territory', JSON.stringify(b.territory ?? null), 'pending', !!e.pendingAdmission, 'hidden', !!e.hidden, 'disconnected', goal === e.transform, 'gridClear', src.clear(e.transform.x, e.transform.z, e.combat?.radius ?? .35));
    if (mapId !== undefined && e.id !== mapId) continue;
    const radius = e.combat?.radius ?? .35, body = probe.bodyGrid(src, radius), from = body.nearestCell(p.x, p.z, radius);
    const reach = from >= 0 ? body.reachableFrom(from) : undefined;
    const start = body.nearestCell(e.transform.x, e.transform.z, radius), plain = body.nearestCell(e.transform.x, e.transform.z);
    console.log('courier cell', from, from >= 0 ? `${body.x(from)},${body.z(from)}` : '-', 'actor cell(radius)', start, start >= 0 ? `${body.x(start)},${body.z(start)} reach ${reach?.[start]}` : '-',
      'actor cell(plain)', plain, plain >= 0 ? `${body.x(plain)},${body.z(plain)} reach ${reach?.[plain]} blocked ${body.blocked[plain]}` : '-', 'clearance', body.clearance, 'source clearance', src.clearance);
    const x0 = Math.min(p.x, e.transform.x) - 12, x1 = Math.max(p.x, e.transform.x) + 12, z0 = Math.min(p.z, e.transform.z) - 12, z1 = Math.max(p.z, e.transform.z) + 12;
    const step = Math.max(.5, (x1 - x0) / 110);
    let out = '';
    for (let z = z0; z <= z1; z += step) {
      let row = '';
      for (let x = x0; x <= x1; x += step) {
        const c = body.cell(x, z);
        const here = Math.abs(x - p.x) < step / 2 && Math.abs(z - p.z) < step / 2, it = Math.abs(x - e.transform.x) < step / 2 && Math.abs(z - e.transform.z) < step / 2;
        row += here ? '@' : it ? 'X' : !w.solids.clear({ x, y: .7, z, yaw: 0 }, .2, 0, false, .02) ? '#' : c < 0 || body.blocked[c] ? '+' : reach?.[c] ? '.' : 'o';
      }
      out += `${z.toFixed(1).padStart(6)} ${row}\n`;
    }
    console.log(`map for ${e.id}: x ${x0.toFixed(1)}..${x1.toFixed(1)} step ${step.toFixed(2)}; @ courier, X actor, # solid, + not body-clear, . reachable from courier, o clear but unreachable`);
    console.log(out);
  }
};
await runLevel(level, 'complete', 1, policy === 'stationary' ? 240 : undefined, 'auto', campaign, undefined, 0, {
  quality: tier, passive: policy === 'stationary',
  beforeBegin: world => { new ThreatObserver(world, level); },
  stopWhen: world => { if (world.tick >= stopTick) { report(world); return true; } return false; },
});
process.exit(0);
