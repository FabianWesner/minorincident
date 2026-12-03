/** Present the click destination and blocked-move feedback on the current ground. */
import { MeshBasicNodeMaterial, type Mesh } from 'three/webgpu';
import type { SimWorld } from '../../sim/root/SimWorld';

export function updateDestinationRing(world: SimWorld, destination: Mesh | null): void {
  if (!destination) return;
  const blocked = world.controls.blockedMove,
    active = blocked && blocked.until > world.tick;
  const target = active ? blocked.point : null;
  destination.visible = target != null;
  (destination.material as MeshBasicNodeMaterial).color.set(active ? '#ff704f' : '#64ffce');
  destination.scale.setScalar(active ? 1.4 : 1);
  // The cursor ray meets the ground at the courier's height (Game.ts setGroundHeight); the ring sits on that same ground, not at y 0.
  if (target) destination.position.set(target.x, (world.systems.districts?.groundHeight(target.x, target.z) ?? 0) + 0.12, target.z);
}
