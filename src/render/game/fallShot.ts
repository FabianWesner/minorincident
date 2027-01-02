import { Vector3 } from 'three';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { DistrictOcclusion } from '../district/DistrictOcclusion';
import { freeReach, lookDirection, passingReach, type HeroPose } from './heroPose';

const seconds = 1.5;
const lookSeconds = 0.8;
/** Metres a second the lens moves in for a wall and out again. */
const pushIn = 7;
const drawOut = 4;
/** Metres over the ground of the place the lens turns about (over a suitcase or a wheel beside her, over a bonnet she leans on),
 * and of what it looks at: her back while she stands, then where she lies. */
const pivots = [1.35, 1.8];
const backUp = 1.1;
const bodyUp = 0.25;
const sinkSeconds = 1.2;
/** Radians round her side. Straight behind her is the last choice: whoever has fallen is looked at from the side and from above. */
const sides = [0.7, -0.7, 0.95, -0.95, 0.4, -0.4, 1.3, -1.3, 0];
/** Metres back and radians down, in the open and under a ceiling. */
const open = { back: 2.9, down: [0.62, 0.9, 1.15] };
const room = { back: 2.3, down: [0.25] };
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
/** Places on the way to look at before it is chosen. */
const looks = [1, 0.7, 0.4];
const smooth = (t: number) => t * t * (3 - 2 * t);

/** She falls, seen by the player's own camera: from behind it stays near her back and rises gently, out of her eyes it draws back
 * until she is seen. It stands above her all the time and stops at walls. */
export class FallShot {
  active = false;
  private time = 0;
  /** Metres from the pivot to the lens now. */
  private reach = 0;
  private fov = 0;
  /** Heading, pitch and metres from the pivot to the lens, at the start and at the end. */
  private readonly from = { heading: 0, down: 0, back: 0 };
  private readonly to = { heading: 0, down: 0, back: 0 };
  private readonly look = new Vector3();
  private readonly pivot = new Vector3();
  private pivotUp = pivots[0];
  /** What the start lacks to that round way about the pivot; fades. */
  private readonly rest = new Vector3();
  private readonly way = new Vector3();
  private readonly lens = new Vector3();
  private readonly torso = new Vector3();

  begin(
    world: SimWorld,
    scenery: Pick<DistrictOcclusion, 'occludesSegment'> | undefined,
    shown: HeroPose,
    feet: Vector3,
    heading: number,
    ceiling: boolean,
    trim?: import('three').Box3,
  ): void {
    const { from, to, pivot, way } = this;
    this.active = true;
    this.time = 0;
    this.fov = shown.fov;
    this.look.copy(shown.forward);
    const { back, down } = ceiling ? room : open;
    let least = Infinity,
      height = pivots[0];
    for (const up of pivots) {
      this.start(shown, feet, up, heading);
      const found = this.choose(world, scenery, heading, back, down, least, trim);
      if (found >= least) continue;
      least = found;
      height = up;
    }
    this.start(shown, feet, height, heading);
    to.heading = from.heading + wrap(to.heading - from.heading);
    lookDirection(from.heading, from.down, way).negate();
    this.rest.copy(shown.position).sub(pivot).addScaledVector(way, -from.back);
  }

  /** From where the lens is now, about a pivot `up` metres over her feet. It never starts below that pivot. */
  private start(shown: HeroPose, feet: Vector3, up: number, heading: number): void {
    const { from, pivot, way } = this;
    this.pivotUp = up;
    pivot.copy(feet).setY(feet.y + up);
    way.copy(shown.position).sub(pivot);
    const flat = Math.hypot(way.x, way.z);
    from.back = this.reach = flat > 0.4 ? way.length() : flat;
    from.heading = flat > 0.4 ? Math.atan2(-way.z, -way.x) : heading;
    from.down = flat > 0.4 ? Math.max(0.05, Math.atan2(way.y, flat)) : 0.35;
  }

  /** The best place about this pivot; keeps it when it costs less than `least`. */
  private choose(
    world: SimWorld,
    scenery: Pick<DistrictOcclusion, 'occludesSegment'> | undefined,
    heading: number,
    back: number,
    down: readonly number[],
    least: number,
    trim?: import('three').Box3,
  ): number {
    const { from, to, pivot, way } = this;
    for (const side of sides)
      for (const pitch of down) {
        // The nearer of two equal sides: no swing across her back.
        const at = heading + side,
          turn = Math.abs(wrap(at - from.heading)),
          price = 0.12 * turn + 0.25 * Math.abs(Math.abs(side) - 0.7) + 0.4 * (pitch - down[0]);
        if (price >= least) continue;
        const end = from.heading + wrap(at - from.heading);
        let cost = price;
        for (const share of looks) {
          const wanted = from.back + (back - from.back) * share;
          lookDirection(from.heading + (end - from.heading) * share, from.down + (pitch - from.down) * share, way).negate();
          const free = freeReach(world, scenery, pivot, way, wanted, trim);
          // A free boom over a wheel can still look straight into it as her shoulders go down.
          if (scenery && share >= 0.7) {
            this.lens.copy(pivot).addScaledVector(way, free);
            for (const side of [-0.28, 0, 0.28]) {
              this.torso.set(pivot.x - way.z * side, pivot.y - this.pivotUp + bodyUp, pivot.z + way.x * side);
              if (scenery.occludesSegment(this.lens, this.torso)) cost += side ? 0.7 : 2;
            }
          }
          // Somebody may stand in the way for a moment, not at the end.
          cost +=
            (share === 1 ? 2.4 : 1.2) *
            Math.max(0, 1 - (share === 1 ? Math.min(free, passingReach(world, pivot, way, wanted)) : free) / wanted);
          if (cost >= least) break;
        }
        if (cost >= least) continue;
        least = cost;
        to.heading = end;
        to.down = pitch;
        to.back = back;
      }
    return least;
  }

  step(
    world: SimWorld,
    scenery: Pick<DistrictOcclusion, 'occludesSegment'> | undefined,
    shown: HeroPose,
    feet: Vector3,
    fov: number,
    dt: number,
    trim?: import('three').Box3,
  ): void {
    const { from, to, pivot, way } = this;
    // A fatal blow can still carry her several metres. Follow the slide before probing the boom at its new position.
    pivot.lerp(way.copy(feet).setY(feet.y + this.pivotUp), 1 - Math.exp(-12 * dt));
    this.time += dt;
    const t = smooth(Math.min(1, this.time / seconds)),
      down = from.down + (to.down - from.down) * t,
      wanted = from.back + (to.back - from.back) * t;
    lookDirection(from.heading + (to.heading - from.heading) * t, down, way).negate();
    // Something beside the way pushes the lens in quickly, but it never jumps.
    const change = Math.min(wanted, freeReach(world, scenery, pivot, way, wanted, trim)) - this.reach;
    this.reach += Math.min(drawOut * dt, Math.max(-pushIn * dt, change));
    shown.position
      .copy(pivot)
      .addScaledVector(way, this.reach)
      .addScaledVector(this.rest, 1 - t);
    // At shoulder distance under a roof her head reaches the bottom edge before
    // the usual pan catches up. Eyes still needs time to draw back first.
    const shoulder = from.back > 1;
    const sunk = smooth(Math.min(1, this.time / (shoulder ? 0.65 : sinkSeconds)));
    way
      .copy(pivot)
      .setY(pivot.y - this.pivotUp + backUp + (bodyUp - backUp) * sunk)
      .sub(shown.position)
      .normalize();
    // It looks at her before it has arrived: her whole figure falls, not a pair of legs.
    shown.forward
      .copy(this.look)
      .lerp(way, smooth(Math.min(1, this.time / (shoulder ? 0.4 : lookSeconds))))
      .normalize();
    // Allow for a backward fall toward the lens while the boom is still drawing out.
    const extra = shoulder ? 14 * smooth(Math.min(1, this.time / 0.35)) * (1 - 0.4 * t) : 0;
    shown.fov = this.fov + (fov - this.fov) * t + extra;
  }
}
