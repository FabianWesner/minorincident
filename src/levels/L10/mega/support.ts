import { megaAlphaMoves } from '../../../data/alphaTypes';
import { dHypot } from '../../../core/deterministicMath';
import { alphaMoveFits, startAlphaMoves } from '../../../sim/ai/infected/archetypeBrain';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import { infectedSpecialMoves } from '../../../data/infected';
import { megaSupportMoves } from '../../../data/alphaTypes';
import { megaAlpha } from '../../../data/megaAlpha';
import { supportReady, supportAttack, roarTargetReady, applyRoarBuff } from '../../../sim/ai/AlphaSupportMoves';
import { pursuitProfile } from './profile';
export function startPursuitSupport(world: SimWorld, e: EntitySnapshot, target: EntitySnapshot): boolean {
  const ai = world.systems.infected!, b = e.infected!, tick = world.tick;
  if (!supportReady(ai, e)) return false;
  const moves = [...megaSupportMoves, ...(pursuitProfile(world).supportMovesByPhase[b.megaPhase ?? 0] ?? [])];
  const { t, distance, ready, start } = supportAttack(ai, e, target, moves, move => megaAlpha.moves[move as keyof typeof megaAlpha.moves]?.windup ?? infectedSpecialMoves[move].windup);
    if (ready('alpha.roar') && start('alpha.roar', 30)) return true;
    if (
      distance > 35 ||
      !(true ? ai.hearing.lineOfSight(e.transform, t) : ai.hearing.sees(e, t))
    )
      return false;
    if (true) {
      if (distance <= 8 && ready('alpha.barrage') && ai.props.nearestLight(e, 2) && start('alpha.barrage')) return true;
      if (
        distance >= 8 &&
        distance <= 30 &&
        ready('alpha.living-missile') &&
        ai.props.nearestLiving(e, 3) &&
        start('alpha.living-missile')
      )
        return true;
    }
    if (
      distance >= 10 &&
      distance <= 35 &&
      ready('alpha.grab-throw') &&
      ((!!ai.world.systems.hazards) || ai.props.nearestObject(e, 3)) &&
      start('alpha.grab-throw')
    )
      return true;
    // Pursuit owns movement outside the close-range brain, so select the
    // long-range physical moves here as well as in that brain.
    if (
      distance >= 12 &&
      distance <= 25 &&
      tick + megaAlpha.moves['alpha.pounce'].windup >= (b.specialCooldowns?.['alpha.pounce'] ?? 0) &&
      start('alpha.pounce')
    )
      return true;
    if (
      distance > 12 &&
      distance <= 20 &&
      tick + megaAlpha.moves['alpha.charge'].windup >= (b.specialCooldowns?.['alpha.charge'] ?? 0) &&
      start('alpha.charge')
    )
      return true;
  return false;
}

/** The pursuer calls every eligible infected around the telegraphed courier position for four seconds. */
export function roarPursuit(world: SimWorld, e: EntitySnapshot): void {
  const ai = world.systems.infected!, a = e.infected!.specialAttack!, roar = infectedSpecialMoves[a.move].roar!;
  ai.events.emit({ type: 'alpha.roar', tick: world.tick, actorId: e.id });
  for (const other of ai.active) {
    if (!other.infected || other.infected.pursuit || world.hooks.infected?.excludeSupportActor?.(world, other) ||
      !roarTargetReady(ai, e, other, a, 30)) continue;
    applyRoarBuff(ai, e, other, a, roar, a.target, 240);
  }
  ai.finishSpecial(e.id);
}

/** The pursuer keeps its own physical move roster and close-range distance bands. */
export function startPursuitAlpha(world: SimWorld, e: EntitySnapshot, target: EntitySnapshot): boolean {
  const ai = world.systems.infected!, b = e.infected!;
  const dx = target.transform.x - e.transform.x, dz = target.transform.z - e.transform.z, distance = dHypot(dx, dz);
  const eligible = megaAlphaMoves.filter(move => {
    const band = infectedSpecialMoves[move].alphaBand;
    return alphaMoveFits(ai, e, b, move, distance, band?.mega || band);
  });
  return startAlphaMoves(ai, e, target, dx, dz, distance, eligible);
}
