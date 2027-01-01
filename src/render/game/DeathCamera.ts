import { Mesh, Raycaster, Vector3 } from 'three';
import { nearHer } from './nearHer';
import type { LevelView } from '../levelView';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { DistrictOcclusion } from '../district/DistrictOcclusion';
import { feetOffset, type View } from '../View';

/** When the follow camera would look down on a ceiling, frame the body and its
 * attackers below it. Only the display lens changes. Keep the shot steady until retry. */
export class DeathCamera {
  private readonly target = new Vector3();
  private readonly position = new Vector3();
  private readonly probe = new Vector3();
  private readonly lens = {
    position: this.position,
    target: this.target,
    frame: (zoom: number, aspect: number) => 64 + (zoom - 1) * 16 + Math.max(0, 1 - aspect) * 36,
  };
  private death?: number;
  private firstPerson = false;

  update(
    view: View,
    player: EntitySnapshot,
    district?: Pick<DistrictOcclusion, 'occludesSegment'>,
    solids?: Pick<SimWorld['solids'], 'clear'>,
    levels: readonly Pick<LevelView, 'object'>[] = [],
  ): boolean {
    const death = player.survivor?.diedAt;
    if (death == null || !district || view.spot || (view.playLens && view.playLens !== this.lens)) {
      const cut = view.playLens === this.lens || (this.death != null && !!view.eye);
      this.firstPerson = !!view.eye;
      if (view.playLens === this.lens) view.playLens = undefined;
      view.freeLine = false;
      this.death = undefined;
      return cut;
    }
    const { x, y, z } = player.transform;
    if (death === this.death && this.target.x === x && this.target.y === y - 0.3 && this.target.z === z) return false;
    this.death = death;
    this.target.set(x, y - 0.3, z);
    this.position.set(x, y + view.radius, z);
    // A probe inside a solid can miss a front-facing surface on the way out.
    const cover = fallCover(levels, district, this.target, view.radius + 1);
    const blocked = (to = this.target) => cover.occludesSegment(this.position, to) || district.occludesSegment(to, this.position);
    // Keep an eye-camera handoff close, even through gaps in a canopy.
    if (!this.firstPerson && !blocked() && !this.followBlocked(view, blocked)) {
      if (view.playLens === this.lens) view.playLens = undefined;
      view.freeLine = false;
      return false;
    }
    // Try the usual diagonal first. At a wall, try the other corners before
    // pulling in. Probe beyond the lens to leave room for the near plane.
    let best = Infinity;
    const chosen = new Vector3();
    for (const height of [3.6, 2.8, 2.1, 1.5]) {
      if (!best) break;
      for (let i = 0; i < 4; i++) {
        const angle = view.azimuth + (i * Math.PI) / 2;
        this.position
          .set(Math.sin(angle) * 0.45, 1, Math.cos(angle) * 0.45)
          .multiplyScalar(height)
          .add(this.target);
        if (blocked()) continue;
        // Level-built walls and gate lintels can be absent from the district
        // meshes. Leave room below the lens for the foreground of the shot.
        this.probe.copy(this.position).lerp(this.target, 0.3);
        if (solids && !solids.clear(this.probe, 0.5, player.id, false)) continue;
        let covered = 0;
        for (const offset of [-0.38, 0.38]) {
          this.probe.set(Math.cos(angle) * offset, -0.15, -Math.sin(angle) * offset).add(this.target);
          if (blocked(this.probe)) covered++;
        }
        if (covered < best) {
          best = covered;
          chosen.copy(this.position);
        }
        if (!best) break;
      }
    }
    if (Number.isFinite(best)) {
      this.position.copy(chosen).lerp(this.target, 0.09);
      view.playLens = this.lens;
      view.freeLine = true;
      return true;
    }
    this.position.set(x, y + 1, z + 0.1);
    view.freeLine = false;
    view.playLens = this.lens;
    return true;
  }

  /** A canopy truss can hide the body on the diagonal even when the vertical ray goes through a gap. */
  private followBlocked(view: View, blocked: (to: Vector3) => boolean): boolean {
    this.position.setFromSphericalCoords(view.radius, view.polar, view.azimuth).add(this.target);
    this.position.y -= feetOffset - 0.3;
    for (const offset of [0, -0.6, 0.6]) {
      this.probe.set(Math.cos(view.azimuth) * offset, 0, -Math.sin(view.azimuth) * offset).add(this.target);
      if (blocked(this.probe)) return true;
    }
    return false;
  }
}

/** Both the fixed shot and the moving street cameras need the level's
 * own roofs. Build the list once per fall, including one-sided sheets: what
 * stands within `reach` metres of her, as far as the lens goes. */
export function fallCover(
  levels: readonly Pick<LevelView, 'object'>[],
  district: Pick<DistrictOcclusion, 'occludesSegment'> | undefined,
  her: Vector3,
  reach = 6,
) {
  const meshes: Mesh[] = [];
  for (const { object } of levels) {
    object?.updateWorldMatrix(true, true);
    object?.traverseVisible(child => {
      if (!(child instanceof Mesh) || !(Array.isArray(child.material) || (child.material.visible && child.material.depthWrite))) return;
      const near = nearHer(child, her, reach);
      if (near) meshes.push(near);
    });
  }
  const ray = new Raycaster();
  const drawn = (from: Vector3, to: Vector3) => {
    ray.ray.origin.copy(from);
    ray.ray.direction.subVectors(to, from).normalize();
    ray.far = from.distanceTo(to);
    return meshes.some(mesh => ray.intersectObject(mesh, false).length > 0);
  };
  return {
    occludesSegment(from: Vector3, to: Vector3) {
      return !!district?.occludesSegment(from, to) || drawn(from, to) || drawn(to, from);
    },
  };
}
