import { Matrix4, type Object3D } from 'three/webgpu';
import type { DistrictWorld } from '../../sim/world/DistrictWorld';

/** Translate a local debris footprint into walk cells, including a shoe-width margin
 * at the kerb. A whole beam must settle if either end sticks into a clear lane. */
export function rubbleGround(world: Pick<DistrictWorld, 'nav' | 'supportBelow'>, ref: Object3D, origin: readonly number[]) {
  const { nav } = world;
  const m = new Matrix4().compose(ref.position, ref.quaternion, ref.scale).elements;
  const scale = Math.max(Math.abs(ref.scale.x), Math.abs(ref.scale.z));
  return (x: number, z: number, radius = 0): number | undefined => {
    const wx = x * m[0] + z * m[8] + m[12] + origin[0];
    const wz = x * m[2] + z * m[10] + m[14] + origin[1];
    const reach = 0.4 + radius * scale;
    const left = Math.floor((wx - reach - nav.min[0]) / nav.cellSize);
    const top = Math.floor((wz - reach - nav.min[1]) / nav.cellSize);
    const right = Math.floor((wx + reach - nav.min[0]) / nav.cellSize);
    const bottom = Math.floor((wz + reach - nav.min[1]) / nav.cellSize);
    for (let j = Math.max(0, top); j <= bottom && j < nav.height; j++)
      for (let i = Math.max(0, left); i <= right && i < nav.width; i++)
        if (nav.cells[j * nav.width + i]) return (world.supportBelow(wx, wz, m[13]) - m[13]) / ref.scale.y;
  };
}
