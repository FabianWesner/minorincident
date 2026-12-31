import { Vector3 } from 'three';
import type { LevelViewHost } from './levelView';

type Point = { x: number; z: number };
export interface Shot {
  size: 'wide' | 'two' | 'detail' | 'close' | 'shoulder';
  // Target along the line of action, height, angle from that line, range, rise, vertical lens, dolly travel, fill.
  frame: readonly [number, number, number, number, number, number, number, number];
  /** The lens rides inside a vehicle, where the table alone knows the free places. */
  inside?: true;
}

/** What someone does in a shot, over what the game has them do: turns of the head in radians (to their left, down, to the shoulder), of the eyes, and shapes of the face from 0 to 1. "steady" is how much of their own turning of the head is left out. */
export type Acting = Partial<
  Record<'turn' | 'nod' | 'tilt' | 'glance' | 'shut' | 'smile' | 'browUp' | 'browDown' | 'fear' | 'frown' | 'open' | 'press' | 'lookDown' | 'lookUp' | 'steady', number>
>;

/** Side of the line, and whether the view must be free of railings. */
const tries = [
  [1, true],
  [-1, true],
  [1, false],
] as const;
const wideTries = [...tries, [-1, false]] as const;
/** Beside the target, over the width of two people facing each other. */
const acrossM = [0, 0.5, -0.5];

/** A bystander nearer than this to the line of sight is in the picture's way. */
const bodyM = 0.5;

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
  /** Seconds since she looked up from what she was given; nothing: her face is her own. */
  reaction?: number;
  concerned = false;
  /** Who plays in the scene. When known, nobody else may stand before the lens. */
  players?: ReadonlySet<number>;
  /** Who acts in the running shot, by entity. */
  readonly cast = new Map<number, Acting>();
  private barred?: (from: Point, to: Point) => boolean;

  /** A picture whose lens a scene has placed itself. */
  placed(fov: number, fill: number, cut: boolean) {
    this.fov = fov;
    this.fill = fill;
    this.cut = cut;
    return this;
  }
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
    if (this.cut && shot.inside) this.choice = 0;
    else if (this.cut) {
      // First a place without a railing before the lens, if need be from the other side of the line.
      const side = this.side;
      for (const [turn, open] of shot.size === 'wide' ? wideTries : tries) {
        this.side = side * turn;
        this.choice = options.findIndex((_, i) =>
          [0, 0.5, 1].every(t => {
            place(i, t);
            return (
              host.world.solids.clear(this.position, 0.19, 1, false) &&
              !scenery?.occludesSegment(this.position, this.target) &&
              (!open || this.unbarred()) &&
              this.unhidden(host)
            );
          }),
        );
        if (this.choice >= 0) break;
        this.side = side;
      }
    }
    if (this.choice < 0) return undefined;
    place(this.choice, progress * progress * (3 - 2 * progress));
    this.fov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.5 / host.view.camera.aspect)) * 180) / Math.PI;
    this.fill = fill;
    return this;
  }
  private unhidden(host: LevelViewHost): boolean {
    const { players, position: p } = this;
    if (!players) return true;
    const dx = this.target.x - p.x,
      dz = this.target.z - p.z,
      square = dx * dx + dz * dz;
    for (const e of host.world.entities.iterate()) {
      if (players.has(e.id) || e.hidden || !(e.civilian || e.infected || e.companion || e.survivor)) continue;
      const x = e.transform.x - p.x,
        z = e.transform.z - p.z,
        k = Math.max(0, Math.min(0.85, (x * dx + z * dz) / square));
      if (Math.hypot(x - k * dx, z - k * dz) < bodyM) return false;
    }
    return true;
  }
  private readonly aim = new Vector3();
  private unbarred(): boolean {
    const { barred } = this;
    if (!barred) return true;
    const dx = this.target.x - this.position.x,
      dz = this.target.z - this.position.z,
      d = Math.hypot(dx, dz) || 1;
    return acrossM.every(
      m => !barred(this.position, this.aim.set(this.target.x - (dz / d) * m, this.target.y, this.target.z + (dx / d) * m)),
    );
  }
  /** `barred`: railings the level draws itself, which no other sight test knows. */
  reset(side = 1, barred?: (from: Point, to: Point) => boolean) {
    this.current = undefined;
    this.cast.clear();
    this.side = side;
    this.barred = barred;
  }
}
