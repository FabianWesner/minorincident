// Keep the live rig evaluating for unsupported stages and its real prop transfers.
import { actionTicks } from '../../../../src/data/survivor';
import { Quaternion, Vector3, type Matrix4, type Mesh, type Object3D } from 'three/webgpu';
import { CharacterView as Live } from '../../../../src/render/characters/CharacterView';
import type { StagedCourier } from '../../../../src/render/levelView';
import { exchangeOffset } from '../../../../src/render/characters/motion/routines';
import { EyeHands } from '../../core/eyeHands';
import { Seated } from '../../core/seated';
import { Transfer } from '../../core/rider';
import type { BicycleView } from '../../../../src/render/BicycleView';
import type { RiderContacts } from '../../../../src/render/characters/RiderContacts';
import { ease, qaxis } from '../../core/math';
import type { Doll } from '../../page/doll';
import { eyes, unseen } from './given';

const east = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
const halfTurn = new Quaternion(0, 1, 0, 0), unit = new Vector3(1, 1, 1);

export class CharacterView extends Live {
  private known = -1;
  private needsContacts = false;
  private weight = 0;
  private offer = 0;
  private readonly inverse = new Quaternion();
  private readonly centre = new Vector3();
  private readonly boxTurn = new Quaternion();
  private readonly direction = new Vector3();
  private readonly size = new Vector3();
  private transfer = 0;

  private bicycle: BicycleView | null = null;
  private carrying = false;
  private bike?: RiderContacts;
  private scripted = false;
  private seated?: Seated;
  private guard?: EyeHands;
  passenger?: Object3D;
  private riding = false;
  private transferPose?: Transfer;

  override applyRideContacts(...args: Parameters<Live['applyRideContacts']>) {
    super.applyRideContacts(...args);
    this.bike = args[0];
  }

  get occupied() { return !!this.passenger || !!eyes.stage?.seat || this.riding || this.rideWeight > 0 || this.weight > 0 || !!eyes.stage?.exchange || !!eyes.stage?.pose.greeting; }

  /** The other actor owns the mesh up to pickup and after release. Bring that
   * same box to the solved hand position as ownership changes. Its tape and
   * labels repeat after half a turn, so use the shorter rotation. */
  exchange(matrix: Matrix4) {
    const box = eyes.stage?.exchange?.box;
    if (box) {
      this.centre.copy(box.centre);
      this.boxTurn.setFromAxisAngle(this.direction.set(0, 1, 0), box.yaw);
      this.transfer = box.grip;
    }
    if (!this.transfer) return;
    matrix.decompose(this.direction, this.inverse, this.size);
    if (this.direction.distanceToSquared(this.centre) > 1) return;
    if (Math.abs(this.inverse.dot(this.boxTurn)) < Math.SQRT1_2) this.inverse.multiply(halfTurn);
    this.direction.lerp(this.centre, this.transfer);
    this.inverse.slerp(this.boxTurn, this.transfer);
    matrix.compose(this.direction, this.inverse, this.size.lerp(unit, this.transfer));
  }

  override update(...a: Parameters<Live['update']>) {
    super.update(...a);
    const [pose, tick, alpha, ride] = a;
    this.riding = !!ride;
    this.carrying = !!pose.carrying;
    this.bike = undefined;
    this.scripted = !!pose.scriptedClip;
    this.needsContacts = pose.variant === 'male' || (pose.animation === 'rack-grab' && !this.sight);
    const age = tick + alpha - pose.animationTick, take = pose.animation === 'receive', give = pose.animation === 'hand-over';
    const contact = exchangeOffset(take ? 'npc-give' : 'npc-sign', !take);
    // Set both palms before ownership changes, then keep the shared pose until release.
    const grip = take ? contact - 11 : contact + 7;
    this.weight = pose.carrying ? 1 : take ? ease(0, grip, age) : give ? ease(actionTicks['hand-over'], grip, age) : 0;
    this.offer = take || give ? ease(0, take ? grip : contact, age) * ease(take ? actionTicks.receive : actionTicks['hand-over'], take ? contact + 5 : grip, age) : 0;
    this.transfer = 0;
    // The game places the live box in its own local frame each update.
    this.carriedParcel?.quaternion.identity();
    this.carriedParcel?.scale.setScalar(1);
  }

  contacts(d: Doll, t: number) {
    const f = d.figure, c = this.bike;
    const seat = eyes.stage?.seat, coach = this.passenger;
    if (coach || seat) {
      if (this.seated?.s !== f.s) this.seated = new Seated(f.s);
      if (coach) {
        const at = coach.getWorldPosition(this.direction);
        const turn = coach.getWorldQuaternion(this.inverse);
        // Coach sockets mark the hip, half a metre above the aisle.
        return this.seated.sit([at.x, at.y - this.seated.support, at.z],
          turn.multiply(east).toArray(), 0.5 - this.seated.support);
      }
      if (seat) return this.seated.sit([seat.x, seat.y, seat.z], qaxis([], 0, 1, 0, seat.yaw + Math.PI / 2), seat.y);
    }
    if (this.transferPose?.s !== f.s) this.transferPose = new Transfer(f.s);
    const hip = [d.at(0, t), d.at(1, t), d.at(2, t)];
    if (this.sight && !this.riding && !this.weight && !this.rideWeight && f.mode === 'up' &&
      !f.actor.name && (!f.weapon || f.weapon.kind === 'two')) {
      if (this.guard?.s !== f.s) this.guard = new EyeHands(f.s);
      return this.guard.draw(f, hip, this.sight.heading, this.sight.pitch);
    }
    // The rack takes the parcel on mount. The game returns it after the transfer.
    const walk = !this.riding ? this.parcelPose(d, hip) : undefined;
    const seated = this.transferPose.draw(walk ?? f.skin, hip, this.riding, this.bicycle?.seatWeight ?? this.rideWeight, c && {
      eyes: !!this.sight,
      landing: !this.riding ? this.bicycle?.parkingSide : undefined,
      seat: c.seat.toArray(), orientation: c.orientation.toArray(),
      grips: [c.handL.toArray(), c.handR.toArray()], pedals: [c.footL.toArray(), c.footR.toArray()],
    });
    return seated ?? walk;
  }

  private parcelPose(d: Doll, hip: number[]) {
    const box = this.carriedParcel;
    if (!this.weight || !box || d.figure.mode !== 'up') return;
    const geometry = (box.children[0] as Mesh).geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const load = d.figure.carried, skin = load.carton(hip, geometry.boundingBox!.max.x, this.weight, this.sight ? 1 : this.offer, eyes.stage?.exchange?.box);
    this.centre.fromArray(load.cartonAt);
    this.boxTurn.fromArray(load.cartonTurn);
    this.transfer = eyes.stage?.exchange && !box.visible ? this.offer : 0;
    this.worldToLocal(box.position.copy(this.centre));
    box.quaternion.copy(this.getWorldQuaternion(this.inverse).invert()).multiply(this.boxTurn);
    box.scale.setScalar(1 / this.scale.x);
    // Refresh BikeTransfer's hand endpoint after solving the film hands.
    if (this.carrying && this.bicycle) {
      box.visible = true;
      this.bicycle.carry(box);
    }
    return skin;
  }

  board(seat: Object3D) {
    if (this.needsContacts || this.visible) return;
    this.passenger = seat;
    eyes.courier = this;
  }

  present(blocked: boolean, stage: StagedCourier | undefined, bicycle: BicycleView | null) {
    this.passenger = undefined;
    this.bicycle = bicycle;
    if (!this.riding && this.rideWeight > 0) this.bike = bicycle?.riderContacts();
    const sitting = stage?.pose.scriptedClip === 'npc-sit' && stage.seat;
    const through = this.needsContacts || (this.riding && !this.bike) || blocked ||
      (!this.sight && !sitting && (this.scripted || !!(stage && !stage.exchange && !stage.pose.greeting)));
    eyes.stage = through ? undefined : stage;
    eyes.courier = through ? undefined : this;
    let n = 0;
    this.traverse(() => void n++);
    if (n === this.known && through === eyes.through) return;
    this.known = n;
    eyes.through = through;
    this.traverse((o: Object3D) => unseen(o, !through));
    this.carriedParcel?.traverse(o => unseen(o, false));
  }
}
