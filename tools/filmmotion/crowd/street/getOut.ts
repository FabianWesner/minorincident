// The player gets out: the doorway of what she sat in, and where her feet are until she has caught up with where the game has her.
import { vehicleDoors } from '../../../../src/data/vehicleDoors';
import type { CourierFrame } from '../../../../src/render/characters/film/figureViews';
import { Quaternion, Vector3, type Object3D } from 'three';
import { Alight, type Doorway } from '../../core/alight';
import { clamp, ease, mix, wrap } from '../../core/math';
import type { Skinning } from '../../core/skinning';
import type { Skeleton } from '../../core/skeleton';
import type { Cab } from './rides';

/** Ticks a door has been opening before she rises. */
const opening = 6;
/** Where the game sets her down counts as the place before the door up to here, m. */
const beside = 0.75;
/** So far from the door the game has put her somewhere else: no way leads there. */
const elsewhere = 4;
/** She runs after the game's place this much faster than it goes, m/s. */
const chase = 3.2;
/** Out of a coach, with nowhere to go yet, she walks the last `near` metres, m/s; only from farther off does she hurry. */
const stroll = 1.15, near = 1;
/** A floor above this is climbed down from, below it she steps out of a low seat, m. */
const high = 0.55;

type Plan = { door: Doorway; seatYaw: number; standing: boolean };
const point = new Vector3(), turn = new Quaternion();

export class GetOut {
  private alight?: Alight;
  private plan?: Plan;
  private coach = false;
  private begun = false;
  /** Seconds since she rose, and the time of the last picture in ticks. */
  private t = 0;
  private last = 0;
  /** The transition it belongs to: one way out each. */
  private of = -1;
  private readonly eye = new Vector3();
  private readonly look = new Quaternion();
  /** Where her body stands and which way it faces while the game's is ahead of it. */
  mark?: { x: number; y: number; z: number; yaw: number };
  /** On her way from the seat to the ground. */
  get active() { return !!this.plan; }
  /** The way out of this is behind her, though the game's transition still runs. */
  over({ world, car }: CourierFrame) { return !this.plan && !!car && this.of === world.systems.vehicles?.transition?.tick; }
  /** How far her body is from where the game has her. */
  readonly behind = { x: 0, z: 0 };

  private treads(model: Object3D, way: number[][], ground: number) {
    return way.map(([x, y, z], n) => {
      const p = model.localToWorld(new Vector3(x, 0, z));
      return [p.x, ground + (n === way.length - 1 ? 0 : y), p.z];
    });
  }

  private open(cab: Cab, side: number, floor: number, fit: { width: number; doorX: number } | undefined, asset: string, frame: CourierFrame): Doorway | undefined {
    const model = cab.model ?? cab.seat.parent, player = frame.world.entities.get(1)!.transform;
    if (!model) return;
    model.updateWorldMatrix(true, false);
    const ground = player.y - 0.7, steps = vehicleDoors[asset]?.way;
    let way: number[][], low = false;
    if (steps) {
      // On the edge of its floor, on the step under it, on the road before it.
      const s = steps[1][2] > 0 ? side : 1, x = steps[2][0], [, y, z] = steps[2], out = Math.sign(z) * s, wall = Math.abs(steps[1][2]);
      way = [[x, y, out * (Math.abs(z) - 0.02)], [x, y * 0.55, out * mix(Math.abs(z), wall, 0.55)], [x, 0, out * (wall + 0.42)]];
      side = out;
    } else if (fit) {
      const seat = model.worldToLocal(cab.seat.getWorldPosition(point)), half = fit.width / 2;
      low = floor < high;
      const x = low ? seat.x + 0.18 : fit.doorX;
      way = low ? [[x, floor, side * (half - 0.14)], [x, 0, side * (half + 0.42)]]
        : [[x, floor, side * (half - 0.16)], [x, floor * 0.5, side * (half + 0.06)], [x, 0, side * (half + 0.55)]];
    } else return;
    const treads = this.treads(model, way, ground), end = treads.at(-1)!, edge = treads[0];
    const l = Math.hypot(end[0] - edge[0], end[2] - edge[2]) || 1, out = [(end[0] - edge[0]) / l, (end[2] - edge[2]) / l];
    const off = [player.x - end[0], player.z - end[2]], far = Math.hypot(...off);
    if (far > elsewhere) return;
    if (far < beside && off[0] * out[0] + off[1] * out[1] > -0.1) { end[0] = player.x; end[2] = player.z; }
    // The post behind the opening: the leaf swings forward, away from it.
    const post = model.localToWorld(point.set(way[0][0] - 0.4, 0, side * (Math.abs(way[0][2]) + 0.1)));
    const rail = [post.x, edge[1] + (low ? 0.78 : 0.95), post.z];
    return { treads, low, yaw: Math.atan2(out[0], out[1]), rail, hand: side > 0 ? 1 : 0 };
  }

  /** Once a picture, before anybody walks. `was`: what she sat in the picture before. */
  step(frame: CourierFrame, cab: Cab | undefined, was: Cab | undefined, floor: number) {
    const { world, alpha } = frame, now = world.tick + alpha, player = world.entities.get(1), gone = clamp(now - this.last, 0, 1e9);
    this.last = now;
    if (!player || (cab && !this.leaves(frame)) || player.health.current <= 0 || player.riding !== undefined) return this.end();
    const seen = this.leaves(frame), at = player.transform;
    if (cab && seen && seen.tick !== this.of && now - 1 - seen.tick >= opening) {
      this.of = seen.tick;
      const def = world.systems.vehicles!.cars.get(seen.carId)!.physics.def;
      // A picture so late shows her where she is.
      if (now - seen.tick < opening + 30) this.start(cab, this.open(cab, seen.side, floor, def, def.id, frame), false);
    } else if (!cab && was?.kind === 'coach' && gone < 30)
      this.start(was, this.open(was, 1, floor, undefined, String(was.seat.parent?.userData.assetId), frame), true);
    const { plan, alight, mark } = this;
    if (!mark) return;
    const x = at.x - mark.x, z = at.z - mark.z, away = Math.hypot(x, z);
    const speed = Math.hypot(player.survivor?.velocity.x ?? 0, player.survivor?.velocity.z ?? 0);
    if (gone > 30 || away > 2 * elsewhere) return this.end();
    if (plan) {
      // She hurries when the player is on the way already.
      if (this.begun) this.t += (gone / 60) * (1 + 0.8 * ease(0.5, 3, speed));
      if (this.begun && this.t >= alight!.done) this.plan = undefined;
    }
    if (!this.plan) {
      const most = ((speed + (this.coach && speed < 0.3 ? clamp(stroll + 8 * (away - near), stroll, chase) : chase)) * gone) / 60;
      if (away <= Math.max(0.02, most)) return this.end();
      mark.x += (x / away) * most; mark.z += (z / away) * most;
    }
    const to = !this.plan ? at.yaw : mark.yaw;
    mark.yaw += clamp(wrap(to - mark.yaw), -0.2 * gone, 0.2 * gone);
    this.behind.x = mark.x - at.x; this.behind.z = mark.z - at.z;
  }
  private leaves({ world, car }: CourierFrame) {
    const transition = car && world.systems.vehicles?.transition;
    return transition && transition.kind === 'exit' ? transition : undefined;
  }
  private start(cab: Cab, door: Doorway | undefined, standing: boolean) {
    if (!door) return;
    const [x, y, z] = door.treads.at(-1)!, ahead = point.set(1, 0, 0).applyQuaternion(cab.seat.getWorldQuaternion(turn));
    this.plan = { door, seatYaw: standing ? door.yaw : Math.atan2(ahead.x, ahead.z), standing };
    this.coach = standing;
    this.begun = false;
    this.t = 0;
    this.mark = { x, y, z, yaw: door.yaw - Math.PI / 2 };
  }
  private end() {
    this.plan = this.mark = undefined;
    this.behind.x = this.behind.z = 0;
  }

  /** The body on its way out. `seat`: how she sat in the picture before, drawn `fit` of her size. */
  draw(s: Skeleton, walk: Skinning, hip: number[], seat: Skinning, fit: number) {
    const { plan } = this;
    if (!plan) return;
    if (this.alight?.s !== s) { this.alight = new Alight(s); this.begun = false; }
    const { alight } = this, { door, standing, seatYaw } = plan;
    if (!this.begun) {
      this.begun = true;
      if (standing) {
        // Out of a coach she comes down the aisle: she is first seen upright at the top of its steps.
        const [top, end] = [door.treads[0], door.treads.at(-1)!], up = (p: ArrayLike<number>) => [0, 1, 2].map(k => p[k] + top[k] - end[k]);
        alight.begin({ local: walk.local, hip: up(hip), place: walk.place.map(up) } as unknown as Skinning, door.yaw, 1, door);
        this.t = alight.up - 0.1;
      } else alight.begin(seat, seatYaw, fit, door);
    }
    return alight.draw(this.t, walk, hip);
  }
  /** Drawn this much smaller. */
  get size() { return this.alight?.size(this.t) ?? 1; }
  /** Through her own eyes: from the seat to where they are when she stands. */
  lens(camera: CourierFrame['camera'], seated: boolean) {
    if (seated) { this.eye.copy(camera.position); this.look.copy(camera.quaternion); return; }
    if (!this.plan || !this.alight || this.plan.standing) return;
    const k = ease(this.alight.landed + 0.1, 0, this.t);
    camera.position.lerp(this.eye, k);
    camera.quaternion.slerp(this.look, ease(this.alight.landed * 0.7, 0, this.t));
    camera.updateMatrixWorld();
  }
}
