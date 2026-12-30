// What people carry about with them (a cup, a phone, a bag, a can, a box, a stick), laid in the hands of the film figures as they are drawn in this picture.
// The things are the game's own (src/render/npc/RoutineProps.ts); how the hands hold them is core/repose.ts.
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { RoutineProps } from '../../../../src/render/npc/RoutineProps';
import { cupHand, sipTilt, things } from '../../core/repose';
import type { Rest } from '../../core/repose';
import { B, bodies } from '../../core/skeleton';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { depth } from '../../core/surface';
import { preyOf } from './attacks';
import type { Doll } from '../../page/doll';

type Body = Pick<Doll, 'skeleton' | 'figure' | 'visible' | 'joint'>;

const turn = new Quaternion(), own = new Quaternion(), at = new Vector3(), other = new Vector3(), x = new Vector3(), y = new Vector3(), z = new Vector3(), up = new Vector3(0, 1, 0), m = new Matrix4(), tilt = new Matrix4();
const trunk = [B.hip, B.belly, B.chest];
/** The handle of bags and cans in the axes of their models: across, along Z. */
const handle = new Vector3(0.035, -0.045, 0);
export class Held {
  private count = 0;
  /** Wrist and turn of a hand: its fingers along -Y, its thumb along +Z. */
  private hand(d: Body, i: number, where: Vector3) {
    const s = d.skeleton, j = s.joints.indexOf(bodies[B.hand[i]]);
    d.joint(j, where, turn);
    return turn.multiply(own.fromArray(s.toStand[j]).conjugate());
  }
  /** Where the hips look, level. */
  private ahead(d: Body) {
    d.joint(d.skeleton.joints.indexOf('hip'), other, turn);
    return z.set(0, 0, 1).applyQuaternion(turn.multiply(own.fromArray(d.skeleton.toStand[d.skeleton.joints.indexOf('hip')]).conjugate())).setY(0).normalize();
  }
  /** The water, as soon as the can is over. */
  private water(e: EntitySnapshot, tick: number, props: RoutineProps) {
    const c = e.civilian, to = c?.schedule?.[c.scheduleStep ?? 0]?.facing;
    if (to) props.pour(e.id, to, e.transform, tick / 60, m);
  }
  /** For one figure, after it was laid out for this picture. */
  lay(d: Body, rest: Rest | undefined, seed: number, props: RoutineProps, e?: EntitySnapshot, tick = 0) {
    if (rest?.thing === undefined || !d.visible || d.figure.mode !== 'up') return;
    const thing = things[rest.thing], { s, carried } = d.figure, i = thing === 'coffee' ? cupHand(seed) : 1, side = i ? 1 : -1;
    if (thing === 'cane' && carried.stick) return;
    const q = this.hand(d, i, at), grip = s.grip[i];
    at.add(x.fromArray(grip).applyQuaternion(q));
    if (thing === 'parcel') {
      const k = this.hand(d, 0, other);
      other.add(x.fromArray(s.grip[0]).applyQuaternion(k));
      // From one hand to the other, level.
      z.copy(at).sub(other).setY(0).normalize(); x.crossVectors(up, z);
      at.add(other).multiplyScalar(0.5);
      // Before the belly it really has: arms that are too short for that hold the box farther back at its sides.
      const drawn = preyOf(d.figure), p = [0, 0, 0];
      let far = 0;
      for (let n = 0; n < 3; n++) {
        let most = 0;
        for (const a of [-0.15, 0, 0.15]) for (const b of [-0.11, 0, 0.12]) {
          p[0] = at.x - x.x * (0.14 - far) + z.x * a; p[1] = at.y + b; p[2] = at.z - x.z * (0.14 - far) + z.z * a;
          most = Math.max(most, depth(drawn, trunk, p));
        }
        far = Math.min(0.13, far + most);
      }
      at.addScaledVector(x, far);
      m.makeBasis(x, up, z.crossVectors(x, up)).setPosition(at);
    } else if (thing === 'phone') {
      // Flat in the palm, the glass away from it.
      y.set(0, -1, 0).applyQuaternion(q); x.set(side, 0, 0).applyQuaternion(q); z.crossVectors(x, y);
      m.makeBasis(x, y, z).setPosition(at.addScaledVector(x, 0.014 - 0.079).addScaledVector(y, 0.05));
    } else if (thing === 'coffee') {
      // Upright; it tips towards the mouth with the hand that lifts it.
      x.set(0, -1, 0).applyQuaternion(q).setY(0).normalize(); z.crossVectors(x, up);
      m.makeBasis(x, up, z).setPosition(at);
      const lean = sipTilt(rest.lift ?? 0);
      if (lean) {
        // About the axis across the face: to where he looks from.
        this.ahead(d);
        x.set(-z.z, 0, z.x);
        m.setPosition(0, 0, 0).premultiply(tilt.makeRotationAxis(x, lean)).setPosition(at);
      }
    } else {
      // Hangs from the fist: the handle along the thumb, the rest straight below it; a can that pours goes over ahead.
      z.set(0, 0, 1).applyQuaternion(q).setY(0).normalize();
      if (thing === 'watering-can') { this.ahead(d); x.copy(z); } else x.crossVectors(up, z).multiplyScalar(side);
      if (thing === 'bag' && side < 0) z.negate();
      z.crossVectors(x, up);
      m.makeBasis(x, up, z);
      if (thing === 'watering-can' && rest.lift) m.multiply(tilt.makeRotationZ(-0.88 * rest.lift));
      if (thing === 'cane') m.scale(x.set(1, (at.y - d.figure.world.land(at.x, at.z)) / 0.75, 1));
      y.copy(handle).applyMatrix4(m);
      m.setPosition(at.sub(y));
    }
    props.place(thing, m);
    if (e && thing === 'watering-can' && rest.lift! > 0.9) this.water(e, tick, props);
    this.count++;
  }
  /** After everybody. */
  end(props?: RoutineProps) {
    if (this.count) props?.finish();
    this.count = 0;
  }
}
