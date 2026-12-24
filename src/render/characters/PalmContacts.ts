import { Matrix4, Quaternion, Vector3 } from 'three';
import type { CrowdClip } from '../assets/crowd';
import { hullLow, palmLow } from './handHull';
import { ease } from './motion/pose';

/** Moves in which the hands carry the body along or off the road. */
export const palmClips = new Set(['crawl', 'get-up', 'infection-rise']);
/** A palm bears from this height over the road on, and until it is lifted by the second one (m, body scale). */
const touch = 0.028,
  leave = 0.05;
/** How far a bearing hand may fall behind its authored place before it steps (m, body scale). */
const crawlReach = 0.26,
  riseReach = 0.12;
const stepS = 0.16;
/** The shoes of a crawl are lifted less than its hands. */
const shoeTouch = 0.012,
  shoeLeave = 0.02;

const at = new Vector3(),
  hand = new Vector3(),
  elbow = new Vector3(),
  shoulder = new Vector3(),
  knee = new Vector3(),
  goal = new Vector3(),
  line = new Vector3(),
  from = new Vector3(),
  to = new Vector3(),
  swing = new Quaternion(),
  turn = new Matrix4(),
  joint = new Matrix4(),
  world = new Matrix4(),
  back = new Matrix4();

/** Moves the hand of a joint row by `shift` (row space): shoulder and hand direction stay, the elbow keeps its side, and no
 * joint twists. The arm never stretches: a goal out of reach is approached along its line. `clearance`: height the elbow keeps. */
export function moveHand(row: Float32Array, joints: readonly number[], shift: Vector3, clearance = 0.05): void {
  shoulder.fromArray(row, joints[0] + 12);
  elbow.fromArray(row, joints[1] + 12);
  hand.fromArray(row, joints[2] + 12);
  const a = elbow.distanceTo(shoulder),
    b = hand.distanceTo(elbow);
  goal.copy(hand).add(shift);
  // Nothing moves without a shift.
  const share = Math.min(1, shift.length() / 0.05);
  line.subVectors(goal, shoulder);
  const least = Math.abs(a - b) + 1e-3,
    missing = least * least - line.lengthSq();
  if (missing > 0) {
    // The arm does not fold that short: the hand gives way level with the road, to the side it came from. Along its own line it
    // would swing round the shoulder.
    from.subVectors(hand, shoulder).setY(0);
    if (from.lengthSq() < 1e-6) from.set(1, 0, 0);
    const way = line.dot(from.normalize());
    line.addScaledVector(from, Math.sqrt(way * way + missing) - way);
  }
  const reach = Math.max(least, Math.min((a + b) * 0.998, line.length()));
  line.normalize();
  goal.copy(shoulder).addScaledVector(line, reach);
  // The side the elbow already bends to.
  knee.subVectors(elbow, shoulder);
  from.subVectors(hand, shoulder).normalize();
  knee.addScaledVector(from, -knee.dot(from));
  // A nearly straight arm has no side of its own: it bends back, up and outward.
  knee.addScaledVector(from.set(-0.5, 0.6, shoulder.z < 0 ? -1 : 1).normalize(), share * Math.max(0, 0.08 - knee.length()));
  knee.addScaledVector(line, -knee.dot(line)).normalize();
  const along = (a * a + reach * reach - b * b) / (2 * reach);
  const out = Math.sqrt(Math.max(0, a * a - along * along)),
    room = clearance - (shoulder.y + line.y * along + knee.y * out);
  // An elbow keeps off the road.
  if (room > 0 && out > 0.01) {
    from.set(0, 1, 0).addScaledVector(line, -line.y);
    knee.addScaledVector(from, share * Math.min(2, (room / out) * 1.5)).normalize();
  }
  to.copy(line).multiplyScalar(along).addScaledVector(knee, out).add(shoulder);
  rotateAbout(row, joints[0], from.subVectors(elbow, shoulder), line.subVectors(to, shoulder), shoulder, shoulder);
  rotateAbout(row, joints[1], from.subVectors(hand, elbow), line.subVectors(goal, to), elbow, to);
  goal.toArray(row, joints[2] + 12);
}
/** Turns one joint by the shortest way from `before` to `after` and sets it from `pivot` to `place`. */
function rotateAbout(row: Float32Array, offset: number, before: Vector3, after: Vector3, pivot: Vector3, place: Vector3): void {
  swing.setFromUnitVectors(before.normalize(), after.normalize());
  turn.makeRotationFromQuaternion(swing).setPosition(at.copy(pivot).applyQuaternion(swing).negate().add(place));
  joint.fromArray(row, offset).premultiply(turn).toArray(row, offset);
}

/** Whether the arm cannot fold short enough for a hand at `spot` (row space): it would swing round its shoulder instead. */
function folded(row: Float32Array, joints: readonly number[], spot: Vector3): boolean {
  shoulder.fromArray(row, joints[0] + 12);
  elbow.fromArray(row, joints[1] + 12);
  hand.fromArray(row, joints[2] + 12);
  return spot.distanceTo(shoulder) < 1.2 * Math.abs(elbow.distanceTo(shoulder) - hand.distanceTo(elbow));
}

/** Whether the leg is nearly straight to a shoe at `spot` (row space). */
function stretched(row: Float32Array, joints: readonly number[], spot: Vector3): boolean {
  shoulder.fromArray(row, joints[0] + 12);
  elbow.fromArray(row, joints[1] + 12);
  hand.fromArray(row, joints[2] + 12);
  return spot.distanceTo(shoulder) > 0.96 * (elbow.distanceTo(shoulder) + hand.distanceTo(elbow));
}

/** Offsets of both arms' joints in a row. */
export const armsOf = (parts: readonly string[]) =>
  ['L', 'R'].map(side => ['arm', 'foreArm', 'hand'].map(name => parts.indexOf(name + side) * 16)).filter(arm => arm.every(j => j >= 0));

const none: NonNullable<CrowdClip['crawlShoes']> = [];
/** The legs of an infected crawl whose shoes bear: left, right. A leg with hardly a shin has no knee to bend and trails; so do both of
 * a body that always crawls. */
const shoesOf = ({ bearing, parts, binds, groundedCrawl }: CrowdClip) =>
  (bearing ?? []).flatMap(({ part, hull }) => {
    const side = part.slice(-1),
      joints = ['leg', 'shin', 'foot'].map(name => parts.indexOf(name + side) * 16);
    if (!part.startsWith('foot') || joints.some(j => j < 0) || !binds) return [];
    const [hip, bend, ankle] = joints.map(offset => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(binds, offset).invert()));
    return ankle.distanceTo(bend) < 0.5 * bend.distanceTo(hip) ? [] : [{ joints, hull, knee: (bearing ?? []).filter(b => b.part === 'leg' + side || b.part === 'shin' + side) }];
  });
type Shoe = NonNullable<CrowdClip['crawlShoes']>[number];
/** The height a knee needs: as much as leg and shin hang below it. */
const kneeRoom = (shoe: Shoe, row: Float32Array): number => Math.max(0.06, Math.min(0.2, row[shoe.joints[1] + 13] - kneeLow(shoe, row)));
function kneeLow({ knee }: Shoe, row: Float32Array): number {
  let low = Infinity;
  for (const { offset, hull } of knee) low = Math.min(low, hullLow(hull, row, offset));
  return low;
}

interface Palm {
  held: boolean;
  /** The hand was let go because it had fallen too far behind: it lifts itself. */
  forced: boolean;
  /** Progress of the way to the next hold. */
  u: number;
  /** World place of a bearing hand. */
  spot: Vector3;
  /** World way from the authored to the drawn hand: now, as the step began, as the hold began. */
  off: Vector3;
  start: Vector3;
  began: Vector3;
  lead: Vector3;
  /** How far the bearing palm comes down onto the road (m, body scale). */
  drop: number;
}
const palm = (): Palm => ({
  held: false,
  forced: false,
  u: 1,
  spot: new Vector3(),
  off: new Vector3(),
  start: new Vector3(),
  began: new Vector3(),
  lead: new Vector3(),
  drop: 0,
});

/** A palm that bears stays where it was set while the body moves over it, then lifts and steps on. */
export class PalmContacts {
  /** Both hands, then both shoes. */
  private readonly palms = [palm(), palm(), palm(), palm()];
  time = -Infinity;
  private clip = '';

  /** `row` holds the joints of one figure standing at `instance`. */
  apply(row: Float32Array, clip: CrowdClip, instance: Matrix4, name: string, time: number): void {
    const { palms: hulls } = clip;
    if (!hulls) return;
    const dt = time - this.time,
      fresh = !(dt >= 0 && dt < 0.3) || this.clip !== name;
    this.time = time;
    this.clip = name;
    const size = Math.hypot(instance.elements[4], instance.elements[5], instance.elements[6]),
      limit = (name === 'crawl' ? crawlReach : riseReach) * size,
      arms = (clip.palmJoints ??= armsOf(clip.parts)),
      shoes = name === 'crawl' ? (clip.crawlShoes ??= shoesOf(clip)) : none;
    back.copy(instance).invert();
    for (let i = 0; i < arms.length + shoes.length; i++) {
      const shoe = i < arms.length ? undefined : shoes[i - arms.length],
        joints = shoe?.joints ?? arms[i];
      const p = this.palms[i];
      if (fresh) {
        Object.assign(p, { held: false, forced: false, u: 1, drop: 0 });
        p.off.set(0, 0, 0);
        p.lead.set(0, 0, 0);
      }
      const low = shoe ? hullLow(shoe.hull, row, joints[2]) : palmLow(hulls[i], row, joints);
      const drawn = to.fromArray(row, joints[2] + 12).applyMatrix4(world.copy(instance));
      let lift = 0;
      if (p.held) {
        p.off.subVectors(p.spot, drawn).setY(0);
        p.forced = p.off.length() > limit || (p.off.length() > 0.12 * limit && folded(row, joints, from.copy(p.spot).applyMatrix4(back))) || (!!shoe && stretched(row, joints, from.copy(p.spot).applyMatrix4(back)));
        if (p.forced || low > (shoe ? shoeLeave : leave)) {
          p.held = false;
          p.u = 0;
          p.start.copy(p.off);
          // Half of what the last hold lost goes ahead of the next one.
          p.lead
            .subVectors(p.began, p.off)
            .multiplyScalar(0.5)
            .clampLength(0, limit * 0.6);
          if (name !== 'crawl') p.lead.set(0, 0, 0);
        }
      }
      if (!p.held) {
        p.u = Math.min(1, p.u + Math.max(0, dt < 0.3 ? dt : 0) / stepS);
        p.off.lerpVectors(p.start, p.lead, ease(0, 1, p.u));
        if (fresh) p.off.set(0, 0, 0);
        if (p.u < 1) lift = Math.min(0.045 * size, 0.25 * p.start.distanceTo(p.lead)) * Math.sin(Math.PI * p.u);
        else if (low < (shoe ? shoeTouch : touch)) {
          p.held = true;
          p.spot.copy(drawn).add(p.off);
          p.began.copy(p.off);
        }
      }
      lift = Math.max(0, lift - Math.max(0, low) * size);
      p.drop += ((p.held ? Math.max(0, low - 0.002) : 0) - p.drop) * (1 - Math.exp(-Math.min(0.1, Math.max(0, dt)) / 0.03));
      lift -= p.drop * size;
      if (p.off.lengthSq() + lift * lift < 1e-8) continue;
      from
        .copy(p.off)
        .setY(lift)
        .transformDirection(back)
        .multiplyScalar(Math.hypot(p.off.x, lift, p.off.z) / size);
      moveHand(row, joints, shift.copy(from), shoe && kneeRoom(shoe, row));
      // A knee that would still go under takes the shoe up with it.
      if (shoe)
        for (let pass = 0; pass < 3; pass++) {
          const sunk = -0.02 - kneeLow(shoe, row);
          if (sunk > 0) moveHand(row, joints, shift.set(0, sunk, 0));
        }
      // A cuff that hangs on the forearm tips as the arm comes down: take back what that put under the road.
      if (!shoe && hulls[i].cuff && p.held)
        for (let pass = 0; pass < 2; pass++) {
          const sunk = Math.min(low, -0.004) - palmLow(hulls[i], row, joints);
          if (sunk > 0) moveHand(row, joints, shift.set(0, 0.5 * sunk, 0));
        }
    }
  }
}
const shift = new Vector3();
