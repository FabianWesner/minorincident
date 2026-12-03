/** Emit the driven vehicle's horn or emergency siren through the shared noise path. */
import type { SimWorld } from '../root/SimWorld';
import type { Car } from './types';

export function vehicleNoise(world: SimWorld, car: Car): void {
  const p = car.entity.transform;
  const radius = car.physics.def.emergency ? 60 : 30,
    kind = car.physics.def.emergency ? 'siren' : 'horn';
  if (world.systems.combat) {
    world.systems.combat.effects.noise(p, radius, car.entity.archetype, car.entity.id, kind);
    return;
  }
  world.events.emit({
    type: 'noise',
    tick: world.tick,
    sourceId: car.entity.id,
    actionId: car.entity.archetype,
    position: { x: p.x, y: p.y, z: p.z },
    radius,
    loudness: 1,
    kind,
  });
}
