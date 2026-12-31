import { Vector3 } from 'three';
import type { LevelCameraFrame, LevelView, LevelViewHost } from '../../../render/levelView';
import { signalMill } from '../signalMill';

/** Where the courier rounds the first bend, and how long the picture opens for the mill. */
const bend = { minX: 603, maxX: 636, minZ: -17, maxZ: 5 } as const;
const holdS = 4.5;
/** Nobody within this reach may be fighting her while the camera looks up. */
const calmM = 7;
/** Share of the way from her to the mill that the picture centres on; higher values push her under the subtitles. */
const lean = 0.3;

/** The view from above cuts a 13 m mill off at the door. Once, at the bend, it opens until the turning sails are in frame. */
export class MillOutlook implements LevelView {
  private shownS = 0;
  private ease = 0;
  private readonly pose = { target: new Vector3(), radius: 36, polar: 1.29, fovDeg: 42, weight: 0 };
  constructor(private readonly host: LevelViewHost) {}

  camera({ player, seconds, steering }: LevelCameraFrame): void {
    const { view, world } = this.host, at = player.transform;
    const open =
      this.shownS < holdS && !steering && !view.heroLevel && view.camera.aspect > 1.2 && player.health.current > 0 &&
      at.x > bend.minX && at.x < bend.maxX && at.z > bend.minZ && at.z < bend.maxZ && !this.fought(at);
    if (open) this.shownS += seconds;
    this.ease = Math.max(0, Math.min(1, this.ease + (open ? seconds : -seconds) / 1.4));
    if (this.ease === 0) {
      if (view.outlook === this.pose) view.outlook = undefined;
      return;
    }
    if (world.systems.missions?.state.states['mega-reveal-active']) this.shownS = holdS;
    this.pose.weight = this.ease * this.ease * (3 - 2 * this.ease);
    this.pose.target.set(at.x + (signalMill.x - at.x) * lean, 3, at.z + (signalMill.z - at.z) * lean);
    view.outlook = this.pose;
  }

  private fought(at: { x: number; z: number }): boolean {
    for (const e of this.host.world.entities.iterate())
      if (e.infected && e.health.current > 0 && Math.hypot(e.transform.x - at.x, e.transform.z - at.z) < calmM) return true;
    return false;
  }

  dispose(): void {
    if (this.host.view.outlook === this.pose) this.host.view.outlook = undefined;
  }
}
