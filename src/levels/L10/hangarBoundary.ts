import { l10PursuitOf } from './services';
/**
 * The sealed cure hangar doorway (the `drivesInfected` hook): while the courier, the body or the human it hunts is inside
 * the hangar, an infected within 65 m walks to the exterior instead of running its brain, and resumes once she leaves.
 */
import { phaseOf } from '../../core/agent';
import { keyed } from '../../sim/world/AgentKeys';
import { moveAgent } from '../../sim/locomotion/AgentMotion';
import { Status } from '../../sim/status/Status';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { place } from '../../sim/ai/infected/bodies';
import { cancelSpecial } from '../../sim/ai/infected/specialLifecycle';
import { cureHangar, insideCureHangar } from './data/story';
import { dHypot } from '../../core/deterministicMath';
import { steer } from '../../sim/steering/steer';

/** Researchers hold the sealed doorway. The hunt walks to the exterior and resumes as soon as the courier leaves. */
export function hangarBoundary(world: SimWorld, e: EntitySnapshot, courier: EntitySnapshot): boolean {
  const sys = world.systems.infected;
  if (!sys || dHypot(e.transform.x - cureHangar.centre.x, e.transform.z - cureHangar.centre.z) > 65) return false;
  const b = e.infected!,
    target = world.entities.get(b.targetId || b.pressureTarget?.id || 1);
  // Guards/researchers cannot lure hunters through the doorway before the courier arrives.
  if (!insideCureHangar(courier.transform) && !insideCureHangar(e.transform) && !(target?.civilian && insideCureHangar(target.transform)))
    return false;
  const at = { x: cureHangar.outside.x + (phaseOf(keyed(e), 5) - 2) * 2, z: cureHangar.outside.z };
  b.hidden = false;
  const pursuit = b.pursuit && l10PursuitOf(world);
  if (b.specialAttack) cancelSpecial(sys, e.id);
  b.state = 'wander';
  b.grabUntil = 0;
  e.combat!.attacking = false;
  const radius = e.combat!.radius;
  const approaching = !Status.stunned(e, world.tick) && dHypot(e.transform.x - at.x, e.transform.z - at.z) > 1;
  // The ordinary steering grid strands the broader stalker against the main lab.
  // Keep its normal path and clearance while it walks around to the sealed door.
  if (pursuit) {
    pursuit.setMode('detailed');
    if (approaching) pursuit.steerTo(e, at);
  } else if (approaching)
    steer(world, e, b, at.x, at.z, {
      nav: sys.nav,
      speed: b.speed,
      radius,
      stop: 1,
      gain: 60,
      solve: { budget: 1600 },
      unstick: { radius },
      move: (vx, vz) => moveAgent(e, vx, vz, sys.infectedNav, world.tick, radius, true),
    });
  // Brakes when it did not step this tick (stunned, arrived, no route); a no-op after a step.
  moveAgent(e, 0, 0, sys.infectedNav, world.tick, radius, true);
  place(sys, e);
  return true;
}
