import type { SimWorld } from '../../sim/root/SimWorld';
import { worldAssets } from '../../content/assets/worldDefinitions';
import type { DistrictView } from '../DistrictView';
import { destructionBinding } from '../district/damageSource';
import type { Accent } from '../NightAccents';
import type { Object3D } from 'three/webgpu';
import type { WearView } from './WearView';

/** A lantern and the crate it stands on, which a blast can break or throw and anyone can push away. */
type Carried = { lamp: Accent; ref: Object3D; x: number; z: number; standing: boolean };

/** Roses on a fence, baskets on a lamp and flowers on a porch are drawn apart from what carries them.
 * They come down with it: nothing may hang in the air. */
export class HangingCover {
  private wearVersion = 0;
  private damageVersion = 0;
  private carried?: Carried[];
  constructor(
    private readonly district: DistrictView,
    private readonly wear: WearView,
  ) {}
  update(world: SimWorld): void {
    this.lanterns();
    const damage = world.systems.combat?.scenery.damage,
      damaged = damage?.revision ?? 0;
    if (this.wear.version === this.wearVersion && damaged === this.damageVersion) return;
    this.wearVersion = this.wear.version;
    this.damageVersion = damaged;
    const fallen = [...(damage?.states.values() ?? [])].filter(s => s.collapsed).flatMap(s => this.footprint(s.id));
    const dropped = this.district.foliage.dropCover((kind, x, y, z, dx, dz) => {
      if ((kind === 'basket' || kind === 'vine' || y > 0.3) && fallen.some(holds => holds(x, z))) return true;
      // The twigs of a rose reach half a metre along the rail to both sides.
      return kind === 'vine' && [-0.45, 0, 0.45].some(along => this.wear.gone({ x: x + dx * along, y: y - 0.12, z: z + dz * along }));
    });
    for (const [x, z] of dropped) this.wear.scatterLeaves(x, z);
  }
  private lanterns(): void {
    const { accents, lodBatches } = this.district;
    if (!accents || !lodBatches.length) return;
    this.carried ??= accents.set.points
      .filter(a => a.kind.endsWith('lantern'))
      .flatMap(lamp => {
        for (const { id, refs, origin } of lodBatches) {
          const size = worldAssets[id]?.dimensions;
          if (!size || !id.startsWith('prop.')) continue;
          for (const ref of refs) {
            const { x, y, z } = ref.position,
              top = y + size.y * ref.scale.y;
            if (
              Math.hypot(x + origin[0] - lamp.x, z + origin[1] - lamp.z) < Math.min(size.x, size.z) / 2 &&
              Math.abs(lamp.y - 0.2 - top) < 0.15
            )
              return [{ lamp, ref, x, z, standing: true }];
          }
        }
        return [];
      });
    for (const c of this.carried) {
      const standing = !c.ref.userData.destructed && Math.hypot(c.ref.position.x - c.x, c.ref.position.z - c.z) < 0.12;
      if (standing === c.standing) continue;
      c.standing = standing;
      accents.stand(c.lamp, standing);
    }
  }
  /** The ground a collapsed object stood on, as a test for what hung on it. */
  private footprint(id: string): ((x: number, z: number) => boolean)[] {
    const binding = destructionBinding(this.district.lodBatches, id);
    if (!binding) return [];
    const { entry, ref } = binding,
      size = worldAssets[entry.id].dimensions,
      yaw = 2 * Math.atan2(ref.quaternion.y, ref.quaternion.w),
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      halfX = (size.x / 2) * Math.abs(ref.scale.x) + 0.25,
      halfZ = (size.z / 2) * Math.abs(ref.scale.z) + 0.25;
    return [
      (x, z) => {
        const dx = x - ref.position.x - entry.origin[0],
          dz = z - ref.position.z - entry.origin[1];
        return Math.abs(c * dx - s * dz) < halfX && Math.abs(s * dx + c * dz) < halfZ;
      },
    ];
  }
}
