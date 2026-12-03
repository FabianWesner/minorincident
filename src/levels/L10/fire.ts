/** The finale authors fire barrier data: its evacuation paving and crossing roads.
 * The level installs both fire layers through the hazards API before any simulation tick. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { cure } from './district';
import { cureCrossingLines } from './crossingStories';
import { cureEvacuationLane } from './vignettes';

export function installCureFire(world: SimWorld): void {
  const geometry = {
    layouts: (world.systems.districts?.districts ?? []).map(d => ({
      origin: d.origin,
      layout: d.id === 'D-CURE' ? { ...d.layout, surfaces: [...d.layout.surfaces, ...cureEvacuationLane(d.decay.placements)] } : d.layout,
    })),
    lines: [...cure.regions.map(r => r.route), ...cure.detours.map(r => r.route), ...cureCrossingLines.map(r => r.line)],
  };
  world.systems.hazards?.installFieldFire({ field: geometry, vegetation: geometry });
}
