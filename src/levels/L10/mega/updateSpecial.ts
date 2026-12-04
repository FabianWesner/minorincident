import { pursuitMovePolicy, pursuitThrowMoves } from './movePolicy';
import { roarPursuit } from './support';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import { infectedSpecialMoves, infectedTraits } from '../../../data/infected';
import { Status } from '../../../sim/status/Status';
import { cancelSpecial } from '../../../sim/ai/infected/specialLifecycle';
import { megaSpecialClear, resolveMegaGrab, resolvePursuitPhysical } from './physical';
import {
  prepareSpecialPose,
  activateSpecial,
  announceActiveSpecial,
  resolveSpecialSupport,
  finishSpecialTick,
} from '../../../sim/ai/infected/specials';
export function updatePursuitSpecial(world: SimWorld, e: EntitySnapshot): boolean {
  const sys = world.systems.infected!;
  const b = e.infected!,
    a = b.specialAttack,
    tick = sys.world.tick;
  if (!a) return tick < (b.specialRecoveryUntil ?? 0);
  const protectedAttack = !!b.pursuit && a.stage !== 'recovery' && sys.world.systems.infected!.protectsAttack(a.attackId);
  const spec = infectedSpecialMoves[a.move];
  prepareSpecialPose(sys, e);
  if (a.stage === 'telegraph' && Status.stunned(e, tick) && !protectedAttack) {
    cancelSpecial(sys, e.id);
    return true;
  }
  if (a.stage === 'telegraph' && tick >= a.activeTick) {
    if (Status.stunned(e, tick) && !protectedAttack) {
      cancelSpecial(sys, e.id);
      return true;
    }
    activateSpecial(sys, e);
    if (b.pursuit && pursuitMovePolicy(a.move).megaThrow)
      for (const move of pursuitThrowMoves) b.specialCooldowns![move] = a.cooldownExpiry;
    announceActiveSpecial(sys, e);
  }
  const rageSupport = !!b.pursuit && !a.megaCloseGrab && !!pursuitMovePolicy(a.move).megaRage;
  if (
    (b.pursuit &&
      a.stage !== 'recovery' &&
      ((Status.stunned(e, tick) && !protectedAttack) || (!rageSupport && !megaSpecialClear(sys, e)))) ||
    (a.stage === 'active' && !!infectedTraits(e.archetype)?.alpha && Status.stunned(e, tick) && !protectedAttack)
  ) {
    cancelSpecial(sys, e.id);
    return true;
  }
  if (b.pursuit && pursuitMovePolicy(a.move).megaGrabM !== undefined && !rageSupport) resolveMegaGrab(sys, e);
  else if (a.stage === 'active' && spec.roar) roarPursuit(world, e);
  else resolveSpecialSupport(sys, e);
  if (!finishSpecialTick(sys, e)) return false;
  if (a.stage === 'active' && (spec.strike || spec.travel || spec.flank)) resolvePursuitPhysical(sys, e);
  return true;
}
