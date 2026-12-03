/** Synchronize mission time and eased story gloom with the lighting rig. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Lighting } from '../Lighting';
import { timeOfDay as timeOfDayPresets } from '../../data/timeOfDay';
import { presentationOf } from '../../presentation/levelPresentation';

export function syncMissionLighting(world: SimWorld, lighting: Lighting | null, gloomShown: number): number {
  const mission = world.systems.missions;
  if (mission?.state.timeOfDay && lighting?.preset !== mission.state.timeOfDay) lighting?.set(mission.state.timeOfDay);
  // E23: the sunset fades with the story (the sim owns the target; the picture eases toward it).
  const target = lighting && timeOfDayPresets[lighting.preset].storyGloom ? (presentationOf(world).lighting?.gloom?.(world) ?? 1) : 1;
  gloomShown += (target - gloomShown) * (Math.abs(target - gloomShown) < 0.002 ? 1 : 0.04);
  lighting?.setGloom(gloomShown);
  return gloomShown;
}
