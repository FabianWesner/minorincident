import type { SimWorld } from '../../../sim/root/SimWorld';
import { dHypot } from '../../../core/deterministicMath';

/** Distance to the active destination, independent of the route marker's waypoint. */
export function objectiveDistance(world: SimWorld): number | null | undefined {
  const mission = world.systems.missions;
  if (world.level?.id !== 'L3' || mission?.def.id !== 'L3') return undefined;
  const active = mission.def.steps.find(step => mission.state.steps[step.id].status === 'active');
  const anchor = active && mission.def.anchors[active.anchor], player = world.entities.get(1)?.transform;
  return anchor && player ? dHypot(anchor.x - player.x, anchor.z - player.z) : null;
}
