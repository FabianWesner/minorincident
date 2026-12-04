/** L8 enclosure activity owns the calm animal tour, climbing and post-breach descent. Movement and contact
 * still use the shared outbreak operations, at the same civilian-ready point as ordinary routines. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { dHypot } from '../../core/deterministicMath';
import { keyed } from '../../sim/world/AgentKeys';
import { onBeat, phaseOf } from '../../core/agent';
import { walkNpc } from '../../sim/locomotion/walk';
import { l8Of } from './access';

export function installEnclosureRoutine(world: SimWorld): void {
  world.systems.npcs!.events.on('civilian.ready', event => {
    const actor = world.entities.get(event.actorId);
    if (!actor?.civilian?.enclosureAnimal) return;
    animalRoutine(world, actor);
    world.systems.npcs!.civilians.outbreak!.steps.complete(actor.id);
  });
}

function animalRoutine(world: SimWorld, e: EntitySnapshot): void {
  const outbreak = world.systems.npcs!.civilians.outbreak!;
  const climbHeightM = l8Of(world.systems.missions)?.climbHeightM ?? 1.15;
  const c = e.civilian!,
    tick = world.tick,
    activities = c.enclosureAnimal === 'monkey' ? world.rules.civilians.enclosureActivity : null,
    monkey = !!activities;
  if (monkey) {
    const activity = c.animalActivity;
    if (activity?.kind === 'climb') {
      const ground = world.systems.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0;
      const height = Math.max(0, Math.min(1, (tick - activity.started) / 80, (activity.until - tick) / 80)) * climbHeightM;
      const support = c.floorY ?? ground;
      c.floorY = support + Math.max(-0.025, Math.min(0.025, ground + height - support));
      if ((tick < activity.until && climbHeightM > 0) || c.floorY > ground + 0.01) {
        outbreak.face(e, activities!.climbFacing, 0.1);
        c.story = { clip: 'windup', start: activity.started };
        return;
      }
      delete c.floorY;
      delete c.animalActivity;
      c.story = null;
    } else if (activity && tick >= activity.until) {
      delete c.animalActivity;
      c.story = null;
    }
    if (!c.animalActivity && outbreak.heardNear(e.transform, 12)) {
      c.animalActivity = { kind: 'scatter', started: tick, until: tick + 100 + phaseOf(keyed(e), 60) };
      c.pauseUntil = tick;
      c.waypoint = (c.waypoint + 1) % c.waypoints.length;
    }
  }
  const target = c.waypoints[c.waypoint];
  if (world.tick >= c.pauseUntil && target) {
    const arrived = dHypot(target.x - e.transform.x, target.z - e.transform.z) <= 0.2;
    const speed = c.panic!.walkSpeed * (c.animalActivity?.kind === 'scatter' ? 2.3 : 1);
    if (arrived || walkNpc(world, e, target, speed, c, 0.08) === 'no-route') {
      if (monkey && c.animalActivity?.kind !== 'scatter') {
        const climbing = arrived && c.waypoint === activities!.climbWaypoint && climbHeightM > 0;
        const grooming = !climbing && (phaseOf(keyed(e), 3) + c.waypoint) % 3 !== 0;
        const duration = 120 + ((phaseOf(keyed(e), 240) * 29 + c.waypoint * 53) % 240);
        if (climbing || grooming) {
          c.animalActivity = { kind: climbing ? 'climb' : 'groom', started: tick, until: tick + duration };
          c.story = { clip: climbing ? 'windup' : 'swing', start: tick };
        }
        c.pauseUntil = tick + duration;
      } else c.pauseUntil = tick + 90;
      c.waypoint = (c.waypoint + 1) % c.waypoints.length;
      outbreak.face(e, c.waypoints[c.waypoint], 0.2);
    }
  } else if (target) outbreak.face(e, target, 0.2);
  if (!outbreak.aiBites() && onBeat(keyed(e), world.tick, 2)) outbreak.contact(e);
}

/** Keep the existing save path while the enclosure activity type belongs to its level. */
declare module '../../sim/npc/types' {
  interface Civilian {
    animalActivity?: { kind: 'groom' | 'climb' | 'scatter'; started: number; until: number };
  }
}
