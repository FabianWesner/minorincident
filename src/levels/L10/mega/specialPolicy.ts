import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import { infectedSpecialMoves, type InfectedSpecialMove } from '../../../data/infected';
import { megaAlpha } from '../../../data/megaAlpha';
import { megaSpecialClear } from './physical';
import { dHypot, dAtan2 } from '../../../core/deterministicMath';
type SpecialTarget = { id: number; x: number; z: number };
type SpecialArea = { x: number; z: number; radius: number; dx: number; dz: number };
/** The mega alpha (pursuit) only uses its own moves, within the move's range and from clear ground. */
export function specialAllowed(
  world: SimWorld,
  e: EntitySnapshot,
  move: InfectedSpecialMove,
  target: SpecialTarget,
  rageSupport: boolean,
  extendedMove: boolean,
): boolean {
  if (!e.infected?.pursuit) return true;
  const sys = world.systems.infected!;
  const specialRange = infectedSpecialMoves[move].roar
    ? Infinity
    : rageSupport
      ? 35
      : extendedMove
        ? megaAlpha.moves[move as 'alpha.charge' | 'alpha.pounce'].range
        : megaAlpha.closeM;
  return (
    move in megaAlpha.moves &&
    !(dHypot(target.x - e.transform.x, target.z - e.transform.z) > specialRange) &&
    (rageSupport || extendedMove ? sys.infectedNav.clear(e.transform.x, e.transform.z, e.combat!.radius) : megaSpecialClear(sys, e))
  );
}

/** The mega alpha's own moves use its tuned radius, aimed straight at the target. */
export function specialAim(_world: SimWorld, e: EntitySnapshot, move: InfectedSpecialMove, target: SpecialTarget): SpecialArea | undefined {
  if (!e.infected?.pursuit) return undefined;
  const tune = megaAlpha.moves[move as keyof typeof megaAlpha.moves];
  const dx = target.x - e.transform.x,
    dz = target.z - e.transform.z,
    length = dHypot(dx, dz);
  const area = { x: e.transform.x, z: e.transform.z, radius: tune.radius, dx: dx / (length || 1), dz: dz / (length || 1) };
  e.transform.yaw = -dAtan2(area.dz, area.dx);
  return area;
}

