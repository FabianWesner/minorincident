/** Synchronize mission time and eased story gloom with the lighting rig. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Lighting } from '../Lighting';

export function syncMissionLighting(world: SimWorld, lighting: Lighting | null): void {
  const mission = world.systems.missions;
  if (mission?.state.timeOfDay && lighting?.preset !== mission.state.timeOfDay) lighting?.set(mission.state.timeOfDay);
}
