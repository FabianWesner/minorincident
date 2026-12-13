/**
 * g-review-fixes: the flamingo fly-home (moves.ts) is a visible arc, never a jump. Runs the scripted flamingo fight
 * (uat-fight.ts, courier inside, god mode) and watches every bird's horizontal step per tick. FORCE=1 also sends each
 * bird that is still walking home more than 4 m from its pad after a dive straight into the 5 s fly-home (once per bird),
 * so the arc is exercised even when the walk home would have worked.
 *
 * Pass: the flock clears, no bird ever moves farther in one tick than its fastest move (phase-2 dive, 21 m/s), and every
 * started flight lands on its pad.
 *
 * Usage: [FORCE=1] [SPOT=inside|outside] [SEED=1] node --import tsx/esm tools/qa/acceptance/levels/L8/flamingo-home.ts
 */
import { scriptedFight, entryPoint } from './uat-fight';
import { l8Of } from '../../../../../src/levels/L8/access';
import { arenaBoss } from '../../../../../src/levels/L8/actorState';
import { l8FlamingoLanding } from '../../../../../src/levels/L8/data/bosses';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';

const maxSpeed = 21 / 60;
const force = process.env.FORCE === '1';
const last = new Map<number, { x: number; z: number }>();
const forced = new Set<number>();
let maxStep = 0,
  maxStepAt = '',
  maxFlightStep = 0,
  flights = 0,
  landed = 0,
  overSpeed = 0;
const flying = new Set<number>();

function watch(w: SimWorld): void {
  const arena = l8Of(w.systems.missions!)!.state.arenas.find(a => a.id === 'flamingo')!;
  for (const id of arena.ids) {
    const e = w.entities.get(id);
    if (!e?.infected || e.health.current <= 0) {
      last.delete(id);
      flying.delete(id);
      continue;
    }
    const boss = arenaBoss(e)!,
      prev = last.get(id),
      step = prev ? Math.hypot(e.transform.x - prev.x, e.transform.z - prev.z) : 0;
    last.set(id, { x: e.transform.x, z: e.transform.z });
    if (step > maxStep) {
      maxStep = step;
      maxStepAt = `bird ${id} tick ${w.tick} ${e.infected.specialAttack?.move ?? e.infected.state}${boss.traversal ? ' (flying home)' : ''}`;
    }
    if (step > maxSpeed + 1e-6) {
      overSpeed++;
      console.log('over speed', id, w.tick, step.toFixed(3), boss.traversal ? `flying since ${boss.traversal.start}` : '', e.infected.specialAttack?.move, e.infected.specialAttack?.stage, e.infected.state, e.transform.x.toFixed(2), e.transform.z.toFixed(2));
    }
    if (boss.traversal) {
      if (!flying.has(id)) {
        flights++;
        flying.add(id);
      }
      maxFlightStep = Math.max(maxFlightStep, step);
    } else if (flying.has(id)) {
      flying.delete(id);
      const pad = l8FlamingoLanding(boss.slot);
      if (Math.hypot(e.transform.x - pad.x, e.transform.z - pad.z) <= 3) landed++;
      else
        console.log(
          'flight ended off the pad',
          id,
          e.transform.x.toFixed(2),
          e.transform.z.toFixed(2),
          pad,
          [...w.entities.iterate()]
            .filter(o => o.id !== id && o.health.current > 0 && Math.hypot(o.transform.x - pad.x, o.transform.z - pad.z) < 2)
            .map(o => `${o.id}:${o.archetype}@${o.transform.x.toFixed(2)},${o.transform.z.toFixed(2)}`),
        );
    }
    const a = e.infected.specialAttack;
    if (force && !forced.has(id) && !boss.traversal && a?.move === 'flamingo.dive' && a.impactTick !== undefined && a.stage !== 'recovery') {
      const pad = l8FlamingoLanding(boss.slot);
      if (Math.hypot(e.transform.x - pad.x, e.transform.z - pad.z) > 4) {
        a.impactTick = w.tick - 300;
        forced.add(id);
      }
    }
  }
}

const spot = process.env.SPOT === 'outside' ? entryPoint('flamingo', -6) : undefined;
const result = await scriptedFight('flamingo', { seed: Number(process.env.SEED ?? 1), spot, capS: 240, onTick: watch });
const pass = result.clearedAfterS !== null && overSpeed === 0 && landed === flights;
console.log(
  JSON.stringify({
    force,
    clearedAfterS: result.clearedAfterS,
    telegraphs: result.telegraphs,
    hpLeft: result.hpLeft,
    flights,
    landedOnPad: landed,
    maxStepM: +maxStep.toFixed(4),
    maxStepAt,
    maxFlightStepM: +maxFlightStep.toFixed(4),
    limitM: +maxSpeed.toFixed(4),
    overSpeedTicks: overSpeed,
    pass,
  }),
);
process.exit(pass ? 0 : 1);
