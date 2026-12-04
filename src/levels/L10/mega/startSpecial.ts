import { releaseMegaGrab } from './physical';
import { pursuitMovePolicy } from './movePolicy';
import { installPursuitLifecycle } from './lifecycle';
import { installPursuitProjectiles } from './projectiles';
import { installPursuitSeparation } from './separation';
import { startPursuitSupport, startPursuitAlpha } from './support';
import { updatePursuitSpecial } from './updateSpecial';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../../sim/world/types';
import { infectedSpecialMoves, infectedTraits, type InfectedSpecialMove } from '../../../data/infected';
import { megaAlpha } from './constants';
import { dHypot } from '../../../core/deterministicMath';
import { specialAllowed, specialAim } from './specialPolicy';
import {
  specialReady,
  alphaStartBudget,
  leadMovingTarget,
  gatherHerd,
  lockSpecialFacing,
  aimCloseMove,
  commitSpecial,
  announceSpecial,
  startHerdFollowers,
  type SpecialTarget,
  type SpecialArea,
  type SpecialTiming,
} from '../../../sim/ai/infected/specials';
export function startPursuitSpecial(
  world: SimWorld,
  e: EntitySnapshot,
  move: InfectedSpecialMove,
  target: SpecialTarget,
  area: SpecialArea,
  follower: boolean,
): boolean | undefined {
  if (!e.infected?.pursuit) return undefined;
  const sys = world.systems.infected!;
  const b = e.infected!,
    timing: SpecialTiming = move in megaAlpha.moves ? megaAlpha.moves[move as keyof typeof megaAlpha.moves] : infectedSpecialMoves[move],
    tick = sys.world.tick,
    spec = infectedSpecialMoves[move];
  if (!specialReady(e, b, move, timing, tick, target, area)) return false;
  if (tick < (b.alphaSpecialStarted ?? -Infinity) + 180) return false;
  const grabM = pursuitMovePolicy(move).megaGrabM;
  const megaCloseGrab = !!b.pursuit && grabM !== undefined && dHypot(target.x - e.transform.x, target.z - e.transform.z) <= grabM;
  const rageSupport = !!b.pursuit && !megaCloseGrab && !!pursuitMovePolicy(move).megaRage;
  const extendedMove = !!b.pursuit && !!pursuitMovePolicy(move).megaExtended;
  if (!specialAllowed(sys.world, e, move, target, rageSupport, extendedMove)) return false;
  const alpha = !!infectedTraits(e.archetype)?.alpha;
  if (alpha && !((!!spec.roar || sys.director.inPlayerView(e.transform, 32)) && alphaStartBudget(sys, tick))) return false;
  if (!follower) target = leadMovingTarget(sys, e, target, timing.windup);
  if (rageSupport && pursuitMovePolicy(move).megaThrow) {
    const dx = target.x - e.transform.x,
      dz = target.z - e.transform.z,
      length = dHypot(dx, dz) || 1;
    area = { ...area, dx: dx / length, dz: dz / length };
  }
  let members: EntitySnapshot[] | undefined;
  if (!follower && spec.herd) {
    members = gatherHerd(sys, e, move, timing, tick);
    if (members.length < spec.herd.min) return false;
  }
  area = lockSpecialFacing(e, b, move, area);
  if (pursuitMovePolicy(move).megaRadius !== undefined) area = { ...area, radius: pursuitMovePolicy(move).megaRadius! };
  let destination: { x: number; z: number } | undefined;
  if (!follower && spec.close) ({ area, destination } = aimCloseMove(e, move, target));
  if (!rageSupport) area = specialAim(sys.world, e, move, target) ?? area;
  commitSpecial(sys, e, move, timing, target, area, destination);
  if (megaCloseGrab) e.infected!.specialAttack!.megaCloseGrab = true;
  if (spec.throwProp && !megaCloseGrab) sys.props.pickupSpecial(e, b.specialAttack!, 3);
  announceSpecial(sys, e, move, timing, target, area);
  if (members) startHerdFollowers(sys, e, members, move, target, area);
  return true;
}

/** Register the same L10 start seam in campaign worlds and bare pursuit fixtures. */
export function installPursuitSpecials(world: SimWorld): () => void {
  const ai = world.systems.infected!;
  const stopLifecycle = installPursuitLifecycle(world);
  const stopProjectiles = installPursuitProjectiles(world);
  const stopSeparation = installPursuitSeparation(world);
  const stopStart = ai.events.on('special.starting', event => {
    if (event.type !== 'special.starting') return;
    const actor = world.entities.get(event.actorId);
    if (!actor?.infected?.pursuit) return;
    const result = startPursuitSpecial(world, actor, event.move, event.target, event.area, event.follower);
    if (result !== undefined) ai.completeSpecialStart(actor.id, result);
  });
  const stopUpdate = ai.events.on('special.updating', event => {
    if (event.type !== 'special.updating') return;
    const actor = world.entities.get(event.actorId);
    if (actor?.infected?.pursuit) ai.completeSpecialUpdate(actor.id, updatePursuitSpecial(world, actor));
  });
  const stopCancel = ai.events.on('special.cancelling', event => {
    if (event.type !== 'special.cancelling') return;
    const actor = world.entities.get(event.actorId);
    if (actor?.infected?.pursuit && actor.infected.specialAttack) releaseMegaGrab(ai, actor.infected.specialAttack);
  });
  const stopRecovery = ai.events.on('special.recovering', event => {
    if (event.type !== 'special.recovering') return;
    const actor = world.entities.get(event.actorId),
      b = actor?.infected,
      a = b?.specialAttack;
    if (!b?.pursuit || !a) return;
    if (!event.cancelled) {
      a.recoveryUntil = Math.max(world.tick + megaAlpha.recoveryTicks, a.obstructionUntil ?? 0);
      b.specialRecoveryUntil = a.recoveryUntil;
    } else {
      (b.specialCooldowns ??= {})[a.move] = a.cooldownExpiry;
      b.specialRecoveryUntil = Math.max(b.specialRecoveryUntil ?? 0, world.tick + megaAlpha.recoveryTicks);
    }
  });
  const stopSupport = ai.events.on('support.considering', event => {
    if (event.type !== 'support.considering') return;
    const actor = world.entities.get(event.actorId),
      target = world.entities.get(event.targetId);
    if (actor?.infected?.pursuit && target) ai.completeSupport(actor.id, startPursuitSupport(world, actor, target));
  });
  const stopAlpha = ai.events.on('alpha.special.considering', event => {
    if (event.type !== 'alpha.special.considering') return;
    const actor = world.entities.get(event.actorId),
      target = world.entities.get(event.targetId);
    if (actor?.infected?.pursuit && target) ai.completeSupport(actor.id, startPursuitAlpha(world, actor, target));
  });
  const stopTargeting = ai.events.on('targeting.considering', event => {
    if (event.type !== 'targeting.considering') return;
    if (world.entities.get(event.actorId)?.infected?.pursuit) ai.holdTargeting(event.actorId);
  });
  return () => {
    stopLifecycle();
    stopProjectiles();
    stopAlpha();
    stopTargeting();
    stopStart();
    stopUpdate();
    stopRecovery();
    stopCancel();
    stopSupport();
    stopSeparation();
  };
}
