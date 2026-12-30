import { Vector3 } from 'three';
import type { LevelViewHost } from './levelView';

type Point = { x: number; z: number };
export interface Shot {
  size: 'wide' | 'two' | 'detail' | 'close' | 'shoulder';
  // Target along the line of action, height, angle from that line, range, rise, vertical lens, dolly travel, fill.
  frame: readonly [number, number, number, number, number, number, number, number];
}

/** Camera coordinates are relative to the actors. Keep the chosen side of their line across cuts. */
export class Shots {
  private side = 1;
  private choice = -1;
  private current?: Shot;
  readonly position = new Vector3();
  readonly target = new Vector3();
  fov = 0;
  fill = 0;
  cut = false;
  reaction = 0;
  concerned = false;
  caption?: string;

  frame(host: LevelViewHost, a: Point, b: Point, floor: number, shot: Shot, progress: number) {
    const [along, height, angle, distance, rise, fov, travel, fill] = shot.frame;
    const axis = Math.atan2(b.z - a.z, b.x - a.x);
    this.target.set(a.x + along * Math.cos(axis), floor + height, a.z + along * Math.sin(axis));
    this.cut = this.current !== shot;
    if (this.cut) {
      this.current = shot;
      this.choice = -1;
    }
    const scenery = host.districts()?.occlusion;
    const options = [0, 18, -18, 35, -35];
    const place = (i: number, t: number) => {
      const bearing = axis + (this.side * (angle + options[i]) * Math.PI) / 180;
      const range = distance + travel * t;
      this.position.set(range * Math.cos(bearing), rise, range * Math.sin(bearing)).add(this.target);
    };
    if (this.cut) {
      for (let pass = 0; pass < (shot.size === 'wide' ? 2 : 1); pass++) {
        if (pass) this.side *= -1;
        this.choice = options.findIndex((_, i) =>
          [0, 0.5, 1].every(t => {
            place(i, t);
            return host.world.solids.clear(this.position, 0.19, 1, false) && !scenery?.occludesSegment(this.position, this.target);
          }),
        );
        if (this.choice >= 0) break;
      }
    }
    if (this.choice < 0) return undefined;
    place(this.choice, progress * progress * (3 - 2 * progress));
    this.fov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.5 / host.view.camera.aspect)) * 180) / Math.PI;
    this.fill = fill;
    return this;
  }
  reset(side = 1) {
    this.current = undefined;
    this.side = side;
  }
}
