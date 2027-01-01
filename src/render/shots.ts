import { Vector3 } from 'three';
import type { LevelViewHost } from './levelView';

type Point = { x: number; z: number };
type Point3 = Point & { y: number };
/** Whom a shot has to show, and what of the scenery only the level knows. */
export interface Sees {
  /** Heads and hands that belong into the picture, at the beginning (0) and the end (1) of the shot. */
  at(progress: number): readonly Point3[];
  /** Where the lens may stand at all. */
  free?(lens: Point3): boolean;
  /** What only the level draws, plants for example, lies between these two. */
  covered?(lens: Point3, point: Point3): boolean;
}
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

/** For a shot that says whom it shows: turns off its own angle, on this side of the line before the other, then nearer or farther, and from higher up, over a board or a pot. */
const around = [0, 18, -18, 35, -35, 52, -52, 68, -68];
const reaches = [1, 0.82, 1.25, 0.66, 0.5];
const lifts = [0, 0.45, 0.95, 1.5];
/** The part of the picture in which a face counts as shown, from its middle. */
const inside = 0.84;
/** When a shot is tried out: who walks through it must not go behind anything on the way. */
const moments = [1, 0, 0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875];
/** Half the width of whoever stands between the lens and somebody else. */
const shoulderM = 0.26;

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
  /** How many there have been: `cut` is over with the next frame, drawn or not. */
  cuts = 0;
  /** Seconds since she looked up from what she was given; nothing: her face is her own. */
  reaction?: number;
  concerned = false;
  /** Who plays in the scene. When known, nobody else may stand before the lens. */
  players?: ReadonlySet<number>;
  /** Who acts in the running shot, by entity. */
  readonly cast = new Map<number, Acting>();
  /** Standing room to keep clear in the picture, from the first frame of a crossing. */
  clearPath?: readonly (Point3 & { height: number })[];
  private barred?: (from: Point, to: Point) => boolean;

  /** A picture whose lens a scene has placed itself. */
  placed(fov: number, fill: number, cut: boolean) {
    this.fov = fov;
    this.fill = fill;
    this.cut = cut;
    if (cut) this.cuts++;
    return this;
  }
  frame(host: LevelViewHost, a: Point, b: Point, floor: number, shot: Shot, progress: number, sees?: Sees) {
    const [along, height, angle, distance, rise, fov, travel, fill] = shot.frame;
    const axis = Math.atan2(b.z - a.z, b.x - a.x);
    this.target.set(a.x + along * Math.cos(axis), floor + height, a.z + along * Math.sin(axis));
    this.cut = this.current !== shot;
    if (this.cut) {
      this.cuts++;
      this.current = shot;
      this.choice = -1;
      this.turn = this.lift = 0;
      this.reach = 1;
    }
    this.fov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(1, 1.5 / host.view.camera.aspect)) * 180) / Math.PI;
    const scenery = host.districts()?.occlusion;
    const options = [0, 18, -18, 35, -35];
    const place = (i: number, t: number) => {
      const bearing = axis + (this.side * (angle + options[i] + this.turn) * Math.PI) / 180;
      const range = distance * this.reach + travel * t;
      this.position.set(range * Math.cos(bearing), rise + this.lift, range * Math.sin(bearing)).add(this.target);
    };
    if (this.cut && shot.inside) this.choice = 0;
    else if (this.cut && sees && this.showing(host, sees, () => moments.every(t => (place(0, t), this.shows(host, sees, t))))) this.choice = 0;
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
    this.fill = fill;
    return this;
  }
  /** Turns, reaches and lifts the lens until everybody who belongs into the picture is seen; the least change comes first. */
  private showing(host: LevelViewHost, sees: Sees, good: () => boolean): boolean {
    const { side } = this;
    for (const lift of lifts)
      for (const turned of [1, -1])
        for (const reach of reaches)
          for (const turn of around) {
            Object.assign(this, { lift, side: side * turned, reach, turn });
            if (good()) return true;
          }
    Object.assign(this, { side, turn: 0, reach: 1, lift: 0 });
    return false;
  }
  private turn = 0;
  private reach = 1;
  private lift = 0;
  /** From here, at this moment of the shot, everybody it is about is in the picture and nothing stands before them. */
  private shows(host: LevelViewHost, sees: Sees, t: number): boolean {
    const { position: p, target } = this,
      { solids } = host.world;
    if (!solids.clear(p, 0.19, 1, false) || (sees.free && !sees.free(p))) return false;
    const tall = Math.tan((this.fov * Math.PI) / 360) * inside,
      wide = tall * host.view.camera.aspect,
      flat = Math.hypot(target.x - p.x, target.z - p.z),
      long = Math.hypot(flat, target.y - p.y),
      fx = (target.x - p.x) / flat,
      fz = (target.z - p.z) / flat,
      sn = (target.y - p.y) / long,
      cs = flat / long,
      points = sees.at(t);
    for (const q of points) {
      const dx = q.x - p.x,
        dy = q.y - p.y,
        dz = q.z - p.z,
        ahead = dx * fx + dz * fz,
        depth = ahead * cs + dy * sn;
      if (depth < 0.4 || Math.abs(dz * fx - dx * fz) > wide * depth || Math.abs(dy * cs - ahead * sn) > tall * depth) return false;
      // Nobody of the two covers the other one.
      const square = dx * dx + dz * dz;
      for (const o of points) {
        const x = o.x - p.x,
          z = o.z - p.z,
          k = (x * dx + z * dz) / square;
        if (o !== q && k < 0.9 && Math.hypot(o.x - q.x, o.z - q.z) > 0.6 && Math.hypot(x - k * dx, z - k * dz) < shoulderM) return false;
      }
    }
    const scenery = host.districts()?.occlusion;
    return this.unbarred() && this.unhidden(host) && !points.some(q => sees.covered?.(p, q) || scenery?.occludesSegment(p, this.aim.set(q.x, q.y, q.z)));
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
