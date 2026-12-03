import type { Mission } from '../../../sim/missions/Mission';
import { dHypot } from '../../../core/deterministicMath';
import { l8Of } from '../access';

/** After the tour, the distance disappears while the plaza remains calm. */
export function sanctuaryResting(mission: Mission | null | undefined): boolean {
  if (mission?.world.level?.id !== 'L8' || mission.def.id !== 'L8' || mission.state.steps.sanctuary?.status !== 'active' ||
    mission.state.states.breached || !l8Of(mission)?.state.guideDone) return false;
  const plaza = mission.def.anchors['central-plaza'], player = mission.world.entities.get(1)?.transform;
  return !!plaza && !!player && dHypot(player.x - plaza.x, player.z - plaza.z) <= (plaza.radius ?? 6);
}

/** The protection warning takes priority over the resting instruction. */
export function sanctuaryText(mission: Mission): string {
  return l8Of(mission)?.protecting() ? 'Protect the group!' : 'Rest at the plaza with the group';
}
