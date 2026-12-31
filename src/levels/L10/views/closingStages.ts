import type { SimWorld } from '../../../sim/root/SimWorld';
import type { StagedCourier, StagedHero } from '../../../render/levelView';
import { l10Closing } from '../closing';

/** Compose the seated courier and the companion's timed approach and head contact. */
export function closingStages(world: SimWorld, heroes: Map<number, StagedHero>): StagedCourier | undefined {
  heroes.clear();
  const state = world.systems.missions?.state, ending = state?.epilogue;
  if (!ending || !(state.counters['epilogue-ticks'] >= 45 * 60)) return undefined;
  const point = l10Closing.seat(world), survivor = world.entities.get(1)?.survivor;
  const seat = point && { ...point, yaw: l10Closing.seatYaw };
  if (seat) {
    const returnTime = ending.phase === 'thanks' ? ending.phaseTicks / 60 : 6;
    const x = seat.x + 0.48 + Math.max(0, 4.5 - returnTime * 1.5);
    for (const entity of world.entities.iterate()) if (entity.companion) heroes.set(entity.id, {
      x, y: 0.08 + l10Closing.stairAt(world, x), z: seat.z + 0.48, yaw: Math.PI / 2,
      speed: ending.phase === 'thanks' && ending.phaseTicks < 180 ? 1.5 : 0,
      distance: ending.phaseTicks / 40, headTarget: { x: seat.x + 0.26, z: seat.z + 0.52, pitch: -0.2 },
    });
  }
  return survivor ? { pose: { ...survivor, scriptedClip: 'npc-sit', animation: 'idle', velocity: { x: 0, z: 0 } }, seat } : undefined;
}
