import { breachLeg } from '../../../../../src/levels/L4/actorState';
/** Orchestrator diagnostic (L4-07): classify infected within 30 m of the courier that have no body-clear path ≤ 2.5× direct during step/hold. */
import { runL4 } from './runner';
import { PathProbe } from '../../../../qa/accept/census';
import { loadMission } from '../../../../sim-runner/load';
const stopTick = Number(process.argv[3] ?? 12049);
const { world: w, mission: m } = await loadMission('L4', 1);
runL4(w, m, 'complete', { seed: 1, stopWhen: () => w.tick >= stopTick, maxSeconds: stopTick / 60 + 5 });
const p = w.entities.get(1)!.transform,
  probe = new PathProbe(),
  nav = w.systems.infected!.navigation;
console.log(
  'tick',
  w.tick,
  'courier',
  p.x.toFixed(1),
  p.z.toFixed(1),
  'step',
  Object.entries(m.state.steps).find(([, s]) => s.status === 'active')?.[0],
);
for (const e of w.systems.infected!.active) {
  if (e.health.current <= 0) continue;
  const d = Math.hypot(e.transform.x - p.x, e.transform.z - p.z);
  if (d > 30) continue;
  const at = e.transform,
    goal = nav.target(at, p, { x: 0, z: 0 }),
    src = nav.grid(at);
  const bounded = probe.query(src, e, p, 2.5),
    len = probe.distance(src, e, p);
  if (bounded) continue;
  console.log(
    e.id,
    e.archetype,
    `(${at.x.toFixed(1)},${at.z.toFixed(1)})`,
    'd',
    d.toFixed(1),
    'pathLen',
    Number.isFinite(len) ? len.toFixed(1) : 'none',
    'ratio',
    Number.isFinite(len) ? (len / d).toFixed(2) : '-',
    'pending',
    !!e.pendingAdmission,
    'disconnected',
    goal.x === at.x && goal.z === at.z,
    'state',
    e.infected!.state,
    'approach',
    breachLeg(e) ?? '-',
    'vault',
    !!e.infected!.vault,
    'hidden',
    !!e.hidden,
    'y',
    at.y.toFixed(2),
  );
}
process.exit(0);
