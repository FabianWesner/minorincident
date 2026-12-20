import { Vector3 } from 'three';
import type { EntitySnapshot } from '../../sim/world/types';
import type { DistrictOcclusion } from '../district/DistrictOcclusion';
import type { View } from '../View';

/** When the follow camera would look down on a ceiling, frame the body and its
 * attackers below it. Only the display lens changes. Keep the shot steady until retry. */
export class DeathCamera {
  private readonly target = new Vector3();
  private readonly position = new Vector3();
  private readonly lens = {
    position: this.position,
    target: this.target,
    frame: (zoom: number, aspect: number) => 64 + (zoom - 1) * 16 + Math.max(0, 1 - aspect) * 36,
  };
  private death?: number;

  update(view: View, player: EntitySnapshot, district?: Pick<DistrictOcclusion, 'occludesSegment'>): boolean {
    const death = player.survivor?.diedAt;
    if (death == null || !district || view.spot || (view.playLens && view.playLens !== this.lens)) {
      const cut = view.playLens === this.lens || (this.death != null && !!view.eye);
      if (view.playLens === this.lens) view.playLens = undefined;
      this.death = undefined;
      return cut;
    }
    const { x, y, z } = player.transform;
    if (death === this.death && this.target.x === x && this.target.y === y - 0.3 && this.target.z === z) return false;
    this.death = death;
    this.target.set(x, y - 0.3, z);
    this.position.set(x, y + view.radius, z);
    // A probe inside a solid can miss a front-facing surface on the way out.
    const blocked = () => district.occludesSegment(this.position, this.target) || district.occludesSegment(this.target, this.position);
    if (!blocked()) {
      if (view.playLens === this.lens) view.playLens = undefined;
      return false;
    }
    // Try the usual diagonal first. At a wall, try the other corners before
    // pulling in. Probe beyond the lens to leave room for the near plane.
    for (const height of [3.6, 2.8, 2.1, 1.5]) {
      for (let i = 0; i < 4; i++) {
        const angle = view.azimuth + (i * Math.PI) / 2;
        this.position
          .set(Math.sin(angle) * 0.45, 1, Math.cos(angle) * 0.45)
          .multiplyScalar(height)
          .add(this.target);
        if (blocked()) continue;
        this.position.lerp(this.target, 0.09);
        view.playLens = this.lens;
        return true;
      }
    }
    this.position.set(x, y + 1, z + 0.1);
    view.playLens = this.lens;
    return true;
  }
}
