/**
 * The station's street gate: shut until the crowd outside leans on it hard enough. A sim barrier, not a navigation blocker:
 * the infected keep their way through the gate, so they gather on it instead of walking round. Shots pass the bars.
 * Once it is down the officers in the front line fall back to the patrol cars. Functions of the LevelThreeCollapse controller.
 */
import { l3 } from '../data';
import { explosionDef } from '../../../data/explosions';
import { dist, ticks } from '../../../core/maths';
import type { SolidBox } from '../../../sim/world/SolidGeometry';
import type { LevelThreeCollapse } from '../LevelThreeCollapse';

const id = 'l3-street-gate';
export const streetGate: SolidBox = { x: l3.map.yard.x1, y: 0.95, z: 0, halfX: 0.08, halfY: 0.95, halfZ: 5, holdsBodies: true };

const outside = { x0: l3.map.yard.x1, x1: l3.map.yard.x1 + 8, z0: -9, z1: 9 },
  behind = { x0: l3.map.yard.x0, x1: l3.attack.gate.frontX, z0: l3.map.yard.z0, z1: l3.map.yard.z1 };

/** Shut from the start of the level; the retreat always finds it open. */
export const gateShut = (s: { gateBurstAt?: number; fallbackAt: number }): boolean => !s.gateBurstAt && !s.fallbackAt;

/** The barrier follows the state (start of the level and every checkpoint restore). */
export function placeGate(controller: LevelThreeCollapse): void {
  const { world, s } = controller,
    shut = gateShut(s);
  world.solids.setBarrier(id, shut ? streetGate : null);
  fireOrder(controller, 0);
}

/** While the gate holds, the front line fires through the bars one officer after another as the crowd grows (so it thins, but never
 * vanishes), and the first `gateOnly` of them have no eye for the yard behind; everyone else keeps his rounds for whoever comes through
 * the side gates and the station. */
function fireOrder({ world, s }: LevelThreeCollapse, crowd: number): void {
  const held = world.systems.npcs!.civilians.fireExclusions,
    { frontX, volleyFrom, volleyStep, gateOnly } = l3.attack.gate;
  let from: number = volleyFrom,
    fronts = 0;
  for (const officer of s.officerIds) {
    const front = (world.entities.get(officer)?.transform.x ?? -Infinity) > frontX;
    const areas = [...(front && crowd >= from ? [] : [outside]), ...(front && fronts++ < gateOnly ? [behind] : [])];
    if (!gateShut(s) || !areas.length) held.delete(officer);
    else held.set(officer, areas);
    if (front) from += volleyStep;
  }
}

/** Living infected leaning on the street side of the gate. */
export function leaning(controller: LevelThreeCollapse): number {
  const { x, halfZ } = streetGate;
  return controller.world.systems.infected!.active.filter(
    ({ health, transform: at, hidden }) =>
      health.current > 0 && !hidden && at.x > x && at.x < x + l3.attack.gate.leanM && Math.abs(at.z) < halfZ,
  ).length;
}

/** The gate goes down under the crowd, at the latest `latestS` after the alarm. */
export function gateUpdate(controller: LevelThreeCollapse): void {
  const { world, s } = controller,
    g = l3.attack.gate,
    since = world.tick - s.attackAt;
  if (!gateShut(s) || !s.attackAt) return;
  const crowd = leaning(controller);
  fireOrder(controller, crowd);
  if (since >= ticks(g.earliestS) && (since >= ticks(g.latestS) || crowd >= g.crowd)) burstGate(controller);
}

export function burstGate(controller: LevelThreeCollapse): void {
  const { world, s } = controller;
  if (s.gateBurstAt) return;
  s.gateBurstAt = world.tick;
  placeGate(controller);
  world.events.emit({ type: 'gate.changed', tick: world.tick, id, open: true });
  // The burning wreck goes up behind the crowd and throws it through the gate; a part of it stays down, so the way out is there to fight for.
  const { def, x, z } = l3.attack.gate.blast,
    player = world.entities.get(1);
  if (player && dist(player.transform, { x, z }) > explosionDef(def).radius + 2)
    world.systems.explosions?.blast(def, { x, z }, { sourceId: 0 });
  // The front line gives up the sandbags: each officer runs to the nearest free place by the patrol cars, still shooting on arrival.
  const places = l3.attack.gate.secondLine.map(([x, z]) => ({ x, z }));
  for (const officer of s.officerIds) {
    const e = world.entities.get(officer),
      ally = e?.civilian?.ally;
    if (!e || !ally?.hold || e.health.current <= 0 || e.infection || e.transform.x < l3.attack.gate.frontX) continue;
    places.sort((a, b) => dist(a, e.transform) - dist(b, e.transform));
    const place = places.shift();
    if (!place) break;
    ally.run = place;
    ally.post = { ...place };
  }
}
