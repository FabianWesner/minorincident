import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import { Status } from '../../../sim/status/Status';
import { resetResponse } from '../../../core/MotionResponse';
import { alerted } from '../../../sim/ai/infected/awareness';
import { turnToward, roarTelegraph } from '../../../sim/ai/infected/archetypeBrain';
import { l10PursuitOf } from '../services';
import { driveFinaleMega } from './entrance';
import { poseMega } from './showing';
/** Pursuit notice, long-range support acquisition and global movement at the authored infected step. */
export function drivePursuer(world: SimWorld, e: EntitySnapshot): boolean | undefined {
  const b = e.infected!;
  if (!b.pursuit) return undefined;
  const sys = world.systems.infected!,
    finalePursuit = l10PursuitOf(world);
  if (poseMega(world, e)) return true;
  // Finale entrance: held outside the wall until 80 %, then heads for the console cable before the ordinary fight.
  if (finalePursuit) {
    const staged = driveFinaleMega(world, finalePursuit, e);
    if (staged !== undefined) return staged;
  }
  // Mega notices nearby humans too, while its global target stays the courier.
  if (
    b.pursuit &&
    !b.specialAttack &&
    b.state !== 'attack' &&
    b.state !== 'stagger' &&
    b.grabUntil <= sys.world.tick &&
    sys.world.tick >= (b.specialRecoveryUntil ?? 0) &&
    !Status.stunned(e, sys.world.tick)
  ) {
    const heard = sys.hearing.closestHeard(e);
    if (!heard) delete b.proximityNotice;
    else {
      if (!b.proximityNotice) {
        b.proximityNotice = { id: heard.id, until: sys.world.tick + 36 };
        alerted(sys, e, heard.id, 'hearing');
        roarTelegraph(sys, e);
      }
      if (heard.id !== 1 && sys.world.tick < b.proximityNotice.until) {
        turnToward(e, heard.position);
        if (e.locomotion) resetResponse(e.locomotion);
        e.combat!.attacking = false;
        return true;
      }
    }
  }
  // Mega Alpha: global pursuit owns its movement; close range and recovery hand the tick to the Alpha brain below.
  if (b.pursuit && !b.hidden && !Status.stunned(e, sys.world.tick) && sys.alphaSupport.tryStart(e, sys.world.entities.get(1)!)) return false;
  if (l10PursuitOf(world)?.drive(e)) return true;
  return undefined;
}
