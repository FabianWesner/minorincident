import { setBreachLeg } from '../actorState';
/**
 * L4 retreat: the breach horde that follows the player, and natives and Alphas joining the retreat after the line
 * breaks. Functions of the LevelFourWar controller.
 */
import { onBeat } from '../../../core/agent';
import { keyed } from '../../../sim/world/AgentKeys';
import { l4, l4Emergence } from '../data';
import type { EntitySnapshot } from '../../../sim/world/types';
import { dist, ticks } from '../../../core/maths';
import { dHypot } from '../../../core/deterministicMath';
import type { LevelFourWar } from '../LevelFourWar';
import { insideRing } from './line';
import { flankTarget, setArmyApproach, setFlankTarget } from '../actorState';

/** Keep breached groups moving with the nearest live defender or courier. Targets can move while the flood crosses the plaza. */
export function followBreachHorde(war: LevelFourWar): void {
  const { world } = war.mission,
    tick = world.tick,
    ai = war.infected,
    player = world.entities.get(1)!;
  if ((war.s.phase === 'collapse' || war.s.director.lines[2].brokeAt) && followRetreat(war, player)) return;
  const defenders = [player, ...war.liveSoldiers().filter(e => insideRing(e.transform))].filter(e => e.health.current > 0 && !e.hidden);
  for (const e of ai.active) {
    const origin = war.s.origin[e.id];
    // Street and wire groups track the courier or a nearby defender through
    // the hold. The collapse phase keeps its defender target so the lines
    // still engage and fall on their beats.
    const wirePressure = origin !== undefined && origin >= l4Emergence.length;
    if (origin === undefined || (wirePressure && war.s.phase !== 'war')) continue;
    const brain = e.infected?.human;
    const refreshWire = war.s.phase === 'war' && wirePressure;
    const retargetEvery = refreshWire ? 180 : 60;
    if (
      !brain ||
      (!refreshWire && (!brain.focusId || !brain.focusUntil || tick >= brain.focusUntil)) ||
      e.health.current <= 0 ||
      e.hidden ||
      e.emerging ||
      !onBeat(keyed(e), tick, retargetEvery)
    )
      continue;
    if (brain.mode === 'chase' || brain.mode === 'bite' || e.infected?.state === 'attack') continue;
    let target = player;
    if (!wirePressure) {
      const soldiers = defenders.filter(e => e.id !== 1);
      if (soldiers.length) target = soldiers.reduce((a, b) => (dist(a.transform, e.transform) < dist(b.transform, e.transform) ? a : b));
    }
    if (
      target.id === brain.focusId &&
      dist(target.transform, { x: brain.goalX, z: brain.goalZ }) < 2 &&
      (brain.focusUntil ?? 0) > tick + ticks(10)
    )
      continue;
    const until = tick + ticks(Math.max(l4.war.emergeLeashM, dist(e.transform, target.transform) / 1.6 + 20));
    ai.press(e.id, target.id, until, target.id === 1 ? 40 : 15);
    brain.search.completeApproach = true;
    if (wirePressure) {
      brain.goalX = target.transform.x;
      brain.goalZ = target.transform.z;
      brain.search.originX = target.transform.x;
      brain.search.originZ = target.transform.z;
    }
  }
}

/** The retreat is still a battle: hordes pursue the army's survivors; true when the escape phase owns the rest of the tick. */
export function followRetreat(war: LevelFourWar, player: EntitySnapshot): boolean {
  const ai = war.infected;
  const soldiers = war.liveSoldiers();
  if (!soldiers.length) {
    // The army is gone: release actors whose scripted walk was aimed at a soldier so they route to the courier instead of
    // freezing on a stale point outside the perimeter.
    for (const e of ai.active) {
      const b = e.infected;
      if (!b) continue;
      const assigned = flankTarget(e) !== undefined;
      if (!assigned && !(e.archetype === 'infected.alpha' && b.scripted && b.heardTargetId)) continue;
      delete b.scripted;
      if (assigned) {
        setFlankTarget(e, undefined);
        setArmyApproach(e, false);
      }
      ai.press(e.id, 1, war.mission.world.tick + ticks(30));
    }
    return true;
  }
  // Street encounters keep their sight-driven courier job. The retreating
  // army must not pull the cellar approach group back into the camp.
  const streetArrivals = new Set(war.s.pendingDoor?.filter(q => q.id > 0).map(q => q.id));
  const assigned = new Map<number, number>();
  for (const e of ai.active) {
    const id = e.infected?.human?.focusId ?? flankTarget(e) ?? e.infected?.heardTargetId;
    if (id && e.health.current > 0 && !e.hidden) assigned.set(id, (assigned.get(id) ?? 0) + 1);
  }
  for (const e of ai.active) war.retreatPursuer(e, soldiers, assigned, streetArrivals, player);
  return war.s.phase === 'collapse';
}

/** The mixed native archetypes also finish the retreating army: a soldier in reach, else a spread assignment. */
export function nativeJoinsRetreat(war: LevelFourWar, e: EntitySnapshot, soldiers: EntitySnapshot[], assigned: Map<number, number>): void {
  const tick = war.mission.world.tick,
    ai = war.infected,
    b = e.infected!;
  // The mixed native archetypes also finish the retreating army. Leaving
  // them on their alarm target made most of the flood ignore its survivors.
  const targets = soldiers.slice().sort((a, q) => dist(a.transform, e.transform) - dist(q.transform, e.transform));
  const current = soldiers.find(soldier => soldier.id === (flankTarget(e) ?? b.heardTargetId));
  // A marching cohort fights a defender it actually reaches. Retaining
  // a remote assignment made native bodies pass a soldier at arm's reach.
  const contact = targets.find(
    soldier => dist(e.transform, soldier.transform) <= 3.5 && war.combat.query.visible(e.transform, soldier.transform),
  );
  const target =
    contact ??
    (!current || (assigned.get(current.id) ?? 0) > 12 ? targets.find(soldier => (assigned.get(soldier.id) ?? 0) < 8) : undefined) ??
    current ??
    targets[0];
  if (target !== current) {
    if (current) assigned.set(current.id, (assigned.get(current.id) ?? 0) - 1);
    assigned.set(target.id, (assigned.get(target.id) ?? 0) + 1);
  }
  setArmyApproach(e, true);
  setFlankTarget(e, target.id);
  b.heardTargetId = target.id;
  setBreachLeg(e, undefined);
  if (dist(e.transform, target.transform) > 3.5 || !war.combat.query.visible(e.transform, target.transform))
    b.scripted = war.snap(target.transform, 0.45);
  else {
    delete b.scripted;
    ai.press(e.id, target.id, tick + ticks(30));
  }
}

/** A surviving Alpha closes on the nearest soldier and charges or slams (other Alpha types press their attack). */
export function alphaJoinsRetreat(war: LevelFourWar, e: EntitySnapshot, soldiers: EntitySnapshot[]): void {
  const tick = war.mission.world.tick,
    ai = war.infected;
  // Surviving Alphas finish the battle with the retreating army rather
  // than retaining their now-silent tank staging point forever.
  const target = soldiers.reduce((a, b) => (dist(a.transform, e.transform) < dist(b.transform, e.transform) ? a : b)),
    b = e.infected!;
  const dx = target.transform.x - e.transform.x,
    dz = target.transform.z - e.transform.z,
    d = dHypot(dx, dz) || 1;
  b.heardTargetId = target.id;
  if (d > 11 || !war.combat.query.visible(e.transform, target.transform)) b.scripted = war.snap(target.transform, 0.55);
  else {
    delete b.scripted;
    if (b.alphaType && b.alphaType !== 'brute') {
      ai.press(e.id, target.id, tick + 120);
      return;
    }
    ai.startSpecial(
      e.id,
      d <= 3.5 ? 'alpha.ground-slam' : 'alpha.charge',
      { id: target.id, x: target.transform.x, z: target.transform.z },
      { x: e.transform.x, z: e.transform.z, radius: d <= 3.5 ? 4 : 1, dx: dx / d, dz: dz / d },
    );
  }
}
