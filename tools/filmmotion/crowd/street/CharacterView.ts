// Keep the live rig evaluating for prop transfers.
import { actionTicks } from '../../../../src/data/survivor';
import { action } from '../../../../src/data/actions/catalog';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import { Quaternion, Vector3, type Matrix4, type Mesh, type Object3D } from 'three/webgpu';
import { CharacterView as Live } from '../../../../src/render/characters/CharacterView';
import type { StagedCourier } from '../../../../src/render/levelView';
import { exchangeOffset } from '../../../../src/render/characters/motion/routines';
import { Seated } from '../../core/seated';
import { bikeLens, Rubber } from './bars';
import { Gesture } from './gesture';
import { CabTrim } from './cabTrim';
import { Fists } from './fists';
import { OwnBody } from './OwnBody';
import { Steps } from './steps';
import { GetOut } from './getOut';
import { cabin, cabinLens, handlebar, RidePose, rides, type Cab } from './rides';
import type { CourierFrame } from '../../../../src/render/characters/film/figureViews';
import type { BicycleView } from '../../../../src/render/BicycleView';
import type { RiderContacts } from '../../../../src/render/characters/RiderContacts';
import { ease, qaxis } from '../../core/math';
import type { Doll } from '../../page/doll';
import { eyes, unseen } from './given';

/** Is her gun on its way up, or fired a moment ago? */
function aims({ tick, systems }: SimWorld) {
  const run = systems.combat?.runner;
  return !!run && action(run.loadout.current(run.loadout.state.selectedSide).id).category === 'ranged' && (run.gunReady.ticks > 0 || tick < run.gunReady.until || !!run.running[run.loadout.state.selectedSide]);
}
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
  private gesture?: Gesture;
  private rack = 1;
  private readonly rubber = new Rubber();
  private readonly trim = new CabTrim();
  override dispose() { this.trim.dispose(); this.rubber.dispose(); super.dispose(); }
  private frame!: CourierFrame;
  private rides?: RidePose;
  private cab?: ReturnType<typeof cabin>;
  get mark() { return this.frame.mark; }
  private readonly out = new GetOut();
  /** She stands where she got out until she has caught up with the game's place. */
  get car() { return this.out.mark ?? (this.out.over(this.frame) ? undefined : this.frame.car); }
  get passenger() { return this.out.mark ? undefined : this.cab?.seat; }
  get leaving() { return this.out.active; }
  get behind() { return this.out.behind; }
  get operating() { return !!this.frame.world.systems.mountedGun?.mounted; }
  private seated?: Seated;
  private own?: OwnBody;
  private readonly fists = new Fists();
  private readonly steps = new Steps();
  /** Set down so far; nothing while something carries her. */
  get footfalls() { return this.riding || this.cab || this.leaving || this.operating ? undefined : this.steps.landed; }
  private riding = false;

  override applyRideContacts(...args: Parameters<Live['applyRideContacts']>) {
    super.applyRideContacts(...args);
    this.bike = args[0];
  }

  get occupied() { return !!this.mark || this.rack < 0.3 || this.operating || !!eyes.stage?.stowed || !!this.passenger || this.leaving || !!eyes.stage?.seat || this.riding || this.rideWeight > 0 || this.weight > 0 || !!eyes.stage?.exchange || !!eyes.stage?.pose.greeting; }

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
    this.needsContacts = pose.variant === 'male';
    const age = tick + alpha - pose.animationTick, take = pose.animation === 'receive', give = pose.animation === 'hand-over';
    this.rack = pose.animation === 'rack-grab' ? age / actionTicks['rack-grab'] : 1;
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
    const seat = eyes.stage?.seat;
    d.contactScale = 1;
    d.seen = undefined;
    if (this.mark) {
      if (this.gesture?.s !== f.s) this.gesture = new Gesture(f.s);
      return this.gesture.standing(this.mark);
    }
    if (seat) {
      if (this.seated?.s !== f.s) this.seated = new Seated(f.s);
      return this.seated.sit([seat.x, seat.y, seat.z], qaxis([], 0, 1, 0, seat.yaw + Math.PI / 2), seat.y);
    }
    if (this.rides?.s !== f.s) this.rides = new RidePose(f.s);
    const hip = [d.at(0, t), d.at(1, t), d.at(2, t)];
    this.steps.step(f, this.frame.world.tick);
    // Nobody scratches an ear before the player's eyes.
    f.gait.quietly = !!this.sight;
    if (this.sight && !this.operating && !this.cab && !this.leaving && !this.riding && !this.rideWeight) {
      const { world, alpha } = this.frame, { heading, pitch } = this.sight;
      if (this.own?.s !== f.s) this.own = new OwnBody(f.s);
      const up = this.fists.step(world);
      if (f.mode === 'up' && !this.weight && !eyes.stage?.exchange) {
        const skin = this.own.draw(f, world.tick, alpha, this.frame.camera, this.steps.eye, heading, pitch, up, this.fists.raised || aims(world));
        d.seen = this.own.seen;
        return skin;
      }
      if (f.mode !== 'up') return this.own.gone(f);
      if (!eyes.stage?.exchange) hip.splice(0, 3, ...this.own.under(f, this.steps.eye, heading, hip[1]));
    }
    // The rack takes the parcel on mount. The game returns it after the transfer.
    const walk = !this.riding ? this.parcelPose(d, hip) : undefined;
    const seated = this.rides.draw(walk ?? f.skin, hip, this.frame, this.cab, this.riding,
      this.bicycle?.seatWeight ?? this.rideWeight, !!this.sight, !this.riding ? this.bicycle?.parkingSide : undefined, c, this.out);
    d.contactScale = this.rides.fit;
    if (!seated && !walk && eyes.stage && f.mode === 'up') {
      if (this.gesture?.s !== f.s) this.gesture = new Gesture(f.s);
      if (eyes.stage.hold) return this.gesture.hold(f, hip, eyes.stage.hold);
      return this.gesture.draw(f, hip, eyes.stage.pose, this.rack);
    }
    return seated ?? walk;
  }

  /** A point of what she holds before her own eyes, while she does. */
  onWeapon(p: number[]) { return this.sight && !this.occupied ? this.own?.onWeapon(p) : undefined; }

  /** What she throws before her own eyes leaves the hand that she sees. */
  override socket(...a: Parameters<Live['socket']>) {
    const found = super.socket(...a), { socket } = found ?? {};
    if (a[0] === 'RIGHT' && socket && !socket.userData.palm) {
      const own = socket.getWorldPosition.bind(socket);
      socket.userData.palm = true;
      socket.getWorldPosition = out => {
        const palm = this.sight && !this.occupied ? this.own?.palm : undefined;
        return palm ? out.copy(palm) : own(out);
      };
    }
    return found;
  }

  /** Of the cab over the road. */
  private floor(cab: Cab, { world }: CourierFrame) {
    return cab.seat.getWorldPosition(this.centre).y - rides[cab.kind].floor - (world.entities.get(1)!.transform.y - 0.7);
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

  present(blocked: boolean, stage: StagedCourier | undefined, bicycle: BicycleView | null, frame: CourierFrame) {
    this.frame = frame;
    if (this.riding && this.bike && this.sight && this.rides && !blocked && !this.needsContacts)
      bikeLens(frame.camera, frame.world, this.rides.neck(this.bike, frame));
    const was = this.cab;
    this.cab = this.needsContacts ? undefined : cabin(frame);
    if (!this.needsContacts) this.out.step(frame, this.cab, was, this.cab ? this.floor(this.cab, frame) : 0);
    if (this.out.over(frame)) this.cab = undefined;
    const inside = this.cab && !this.leaving && (!this.cab.driver || this.cab.weight === 1 || !!frame.world.storyLock || frame.world.systems.vehicles?.transition?.kind === 'exit');
    if (frame.streetEyes && inside) cabinLens(frame.camera, this.cab!, frame.glance);
    if (frame.streetEyes) this.out.lens(frame.camera, !!inside);
    this.steps.move(frame.camera, frame.world.tick + frame.alpha, blocked || this.cab || this.riding || this.rideWeight ? 0 : frame.steps);
    this.trim.update(this.cab, frame.gun?.getObjectByName('pivot'));
    this.bicycle = bicycle;
    if (bicycle && this.bike && !this.needsContacts) this.rubber.mount(bicycle, handlebar(frame));
    if (!this.riding && this.rideWeight > 0) this.bike = bicycle?.riderContacts();
    const through = this.needsContacts || (!this.visible && !this.cab) || blocked;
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
