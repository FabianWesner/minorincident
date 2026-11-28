/** Orchestrator diagnostic (PO 2026-11-28): a badly hurt L3 squad officer walks to a nearby safe medkit and heals. */
import { loadL3, runL3 } from '../../sim-runner/l3Bots';
import { emptyInput } from '../../../src/input/InputFrame';
const { world: w, mission: m } = await loadL3(1, 'high');
runL3(w, m, 'complete', { seed: 1, god: true, stopWhen: () => [...w.entities.iterate()].some(e => e.civilian?.ally?.follow && e.health.current > 0), maxSeconds: 400 });
const officer = [...w.entities.iterate()].find(e => e.civilian?.ally?.follow && e.health.current > 0);
if (!officer) { console.log('no squad officer'); process.exit(1); }
for (const o of w.infected!.active) o.health.current = 0;
officer.health.current = Math.round(officer.health.max * .15);
const at = { x: officer.transform.x + 4, z: officer.transform.z }, id = w.pickups!.spawn('medkit', at);
console.log('officer', officer.id, 'hp', officer.health.current, '/', officer.health.max, 'medkit', id, 'dist 4 m');
for (let i = 0; i < 600 && officer.health.current < officer.health.max * .5; i++) { w.applyInput(emptyInput(), 'keyboard'); w.update(); }
const p = w.entities.get(id)?.pickup as { collected?: boolean } | undefined;
console.log('after', w.tick, 'hp', officer.health.current, 'medkit still there for the courier', !p?.collected);
process.exit(officer.health.current >= officer.health.max * .5 && !p?.collected ? 0 : 1);
