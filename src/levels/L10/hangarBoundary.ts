/**
 * The sealed cure hangar doorway (the `drivesInfected` hook): while the courier, the body or the human it hunts is inside
 * the hangar, an infected within 65 m walks to the exterior instead of running its brain, and resumes once she leaves.
 */
import { phaseOf } from '../../core/agent';
import { keyed } from '../../sim/world/AgentKeys';
import { moveAgent } from '../../sim/locomotion/AgentMotion';
import { Status } from '../../sim/combat/Status';
import type { SimWorld } from '../../sim/world/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { place } from '../../sim/ai/infected/bodies';
import { cancelSpecial } from '../../sim/ai/infected/specialLifecycle';
import { cureHangar, insideCureHangar } from './data/story';
import { dHypot } from '../../core/deterministicMath';
import { steerRoute } from '../../sim/steering/steer';

const waypoint = { x: 0, z: 0 };

/** Researchers hold the sealed doorway. The hunt walks to the exterior and resumes as soon as the courier leaves. */
export function hangarBoundary(world: SimWorld, e: EntitySnapshot, courier: EntitySnapshot): boolean {
  const sys = world.infected;
  if (!sys || world.scenario !== 'L10' || dHypot(e.transform.x - cureHangar.centre.x, e.transform.z - cureHangar.centre.z) > 65)
    return false;
  const b = e.infected!,
    target = world.entities.get(b.targetId || b.pressureTarget?.id || 1);
  // Guards/researchers cannot lure hunters through the doorway before the courier arrives.
  if (!insideCureHangar(courier.transform) && !insideCureHangar(e.transform) && !(target?.civilian && insideCureHangar(target.transform)))
    return false;
  const at = { x: cureHangar.outside.x + (phaseOf(keyed(e), 5) - 2) * 2, z: cureHangar.outside.z };
  b.hidden = false;
  if (b.pursuit && world.megaPursuit) world.megaPursuit.state.mode = 'detailed';
  if (b.specialAttack) cancelSpecial(sys, e.id);
  b.state = 'wander';
  b.grabUntil = 0;
  e.combat!.attacking = false;
  const distance = dHypot(e.transform.x - at.x, e.transform.z - at.z);
  let vx = 0,
    vz = 0;
  if (!Status.stunned(e, world.tick) && distance > 1 && steerRoute(sys.nav, e.transform, at, b, e.combat!.radius, waypoint)) {
    const dx = waypoint.x - e.transform.x,
      dz = waypoint.z - e.transform.z,
      d = dHypot(dx, dz) || 1;
    vx = (dx / d) * b.speed;
    vz = (dz / d) * b.speed;
  }
  moveAgent(e, vx, vz, sys.infectedNav, world.tick, e.combat!.radius, true);
  place(sys, e);
  return true;
}
