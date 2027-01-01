import { carDoorWeight } from '../../../../src/render/characters/carTransition';
import { Quaternion, Vector3, type Object3D } from 'three';
import type { CourierFrame } from '../../../../src/render/characters/film/figureViews';
import type { RiderContacts } from '../../../../src/render/characters/RiderContacts';
import { ease, mix, qaxis, qmul, qrot, qslerp, type Vec } from '../../core/math';
import { Transfer } from '../../core/rider';
import { Seated, type Stir } from '../../core/seated';
import { Skinning } from '../../core/skinning';
import type { Skeleton } from '../../core/skeleton';
import type { GetOut } from './getOut';
import { barCentres, closeGrip } from './bars';
import { Controls } from './controls';

// Metres relative to the authored hip socket, X forward, Y up. Some
// shells bake the steering column into the dash without a wheel node.
// Painted door bounds are chassis X (trailing edge, hinge) and bottom Y.
export const rides = {
  'vehicle.sedan': { door: [-0.22, 0.88, 0.43], fit: 0.68, slide: 0.25, floor: 0.33, wheel: [0.56, 0.29, 0.14] },
  'vehicle.pickup': { door: [-0.65, 0.62, 0.52], fit: 0.88, slide: 0.2, floor: 0.44, wheel: [0.58, 0.39, 0.17] },
  'vehicle.suv': { door: [-0.46, 0.68, 0.57], fit: 0.85, slide: 0, floor: 0.42, wheel: [0.34, 0.35, 0.17] },
  'vehicle.police': { fit: 0.55, slide: 0.2, floor: 0.28, wheel: [0.45, 0.22, 0.13] },
  'vehicle.ambulance': { fit: 0.9, slide: 0.12, floor: 0.45, wheel: [0.49, 0.33, 0.18] },
  'vehicle.school-bus': { fit: 0.9, slide: 0.08, floor: 0.46, wheel: [0.5, 0.35, 0.18] },
  'vehicle.military-apc': { eye: 0.52, fit: 0.85, slide: 0.05, floor: 0.43, wheel: [0.45, 0.33, 0.18] },
  'vehicle.fire-engine': { fit: 0.9, slide: 0, floor: 0.45, wheel: [0.32, 0.35, 0.18] },
  coach: { fit: 1, slide: 0, floor: 0.5 },
  bicycle: { forward: 0.012, inset: 0.0075, width: 0.128, radius: 0.022, lift: 0.017 },
  motorbike: { forward: 0, inset: 0, width: 0.122, radius: 0.023, lift: 0.017 },
  gun: { pivot: 1.38, grip: [-0.82, 0.14, 0.17] },
} as const;

export const handlebar = ({ world }: CourierFrame) =>
  world.systems.vehicles?.bicycle.entity?.bicycle?.motorbike ? rides.motorbike : rides.bicycle;

export type Cab = { door?: number; model?: Object3D; seat: Object3D; wheel?: Object3D; kind: Exclude<keyof typeof rides, 'bicycle' | 'motorbike' | 'gun'>; driver: boolean; weight: number };
export function cabin({ vehicles, world, car, coach, alpha }: CourierFrame): Cab | undefined {
  if (coach) return { seat: coach, driver: false, kind: 'coach', weight: 1 };
  const system = world.systems.vehicles, crew = vehicles?.presentedCrew;
  const transition = car && system?.transition;
  const id = transition?.carId ?? system?.active ?? (crew?.seated ? crew.id : undefined);
  if (!vehicles || id == null) return;
  const model = vehicles.model(id), driver = crew?.id !== id;
  const seat = model?.getObjectByName(driver ? 'driverSeat' : 'crewSeat0');
  const kind = system?.cars.get(id)?.physics.def.id as Cab['kind'];
  if (!seat || !rides[kind]) return;
  const copy = vehicles.diagnostics().occupants.get(1);
  if (copy) copy.visible = false;
  const elapsed = world.tick + alpha - 1 - (car?.pose.animationTick ?? 0);
  const weight = !transition ? 1 : transition.kind === 'exit' ? ease(31, 10, elapsed)
    : car?.pose.animation === 'walk' ? 0 : ease(26, 47, elapsed);
  const door = transition ? transition.side * carDoorWeight(elapsed) : 0;
  return { model, seat, driver, kind, weight, door, wheel: model?.getObjectByName('steeringWheel') };
}

const east = qaxis([], 0, 1, 0, Math.PI / 2);
const point = new Vector3(), turn = new Quaternion();
// The rendered seat already includes suspension and interpolation. Sample it
// alongside the hands so the cab never moves a tick ahead of the passenger.
export function cabinLens(camera: CourierFrame['camera'], cab: Cab, glance?: CourierFrame['glance']) {
  const row = rides[cab.kind];
  const { fit, slide } = row;
  cab.seat.getWorldQuaternion(turn);
  cab.seat.getWorldPosition(camera.position);
  camera.position.add(point.set(slide + 0.09, 'eye' in row ? row.eye : 0.58 * fit, 0).applyQuaternion(turn));
  if (cab.driver && 'eye' in row) {
    // The evacuation vehicle drives itself. Face its windscreen from boarding.
    point.set(1, -0.14, 0).applyQuaternion(turn);
    camera.lookAt(point.add(camera.position));
  } else if (!cab.driver) {
    // A front passenger looks through the windscreen. A coach passenger has a side window.
    if (cab.kind === 'coach') point.set(0.35, -0.08, 1);
    else point.set(1, -0.08, 0.12);
    point.applyQuaternion(turn);
    camera.lookAt(point.add(camera.position));
  }
  // She may look around in her seat.
  if (glance) camera.rotateOnWorldAxis(point.set(0, 1, 0), -glance.turn).rotateX(-glance.down);
  camera.updateMatrixWorld();
}

export class RidePose {
  private readonly cycle: Transfer;
  private readonly rider: Transfer;
  private readonly seated: Seated;
  private readonly controls: Controls;
  private readonly blend: Skinning;
  private readonly last: Skinning;
  private lastTick = -Infinity;
  private release = 0;
  fit = 1;

  constructor(readonly s: Skeleton) {
    this.cycle = new Transfer(s);
    this.rider = new Transfer(s);
    this.seated = new Seated(s);
    this.controls = new Controls(s);
    this.blend = new Skinning(s);
    this.last = new Skinning(s);
  }

  private sit(at: number[], frame: Vec, floor: number, stir?: Stir) {
    const drop = this.seated.support, offset = qrot([], frame, [0, drop, 0]);
    return this.seated.sit(at.map((x, i) => x - offset[i]), frame, floor - drop, stir);
  }

  /** On the seat as this picture has it. Whoever steers keeps still. */
  cab(c: Cab, fit: number = rides[c.kind].fit, stir?: Stir) {
    const def = rides[c.kind];
    const frame = qmul([], c.seat.getWorldQuaternion(turn).toArray(), east);
    const at = c.seat.getWorldPosition(point).add(new Vector3(def.slide, 0, 0).applyQuaternion(turn)).toArray();
    // A cushion supports the thighs. Reaching for a distant floor would
    // straighten short legs through the seat and take both hands off the lap.
    const seatHeight = def.floor / fit;
    const floor = c.kind === 'coach' ? Math.min(seatHeight, this.s.shin + this.s.ankle) : seatHeight;
    if (!c.driver || !('wheel' in def)) return this.sit(at, frame, floor, stir);
    const [forward, height, radius] = def.wheel;
    const hub = c.wheel ? c.wheel.getWorldPosition(point).toArray().map((x, k) => (x - at[k]) / fit)
      : qrot([], frame, [0, height / fit, (forward - def.slide) / fit]);
    return this.controls.hold(at, frame, floor, hub, radius / fit);
  }

  /** The 16 turns of her own walk, for a pose that keeps her legs. */
  turns: Vec = [];
  /** At the grips of the emplacement as this picture has them, on her own feet. */
  private gun(walk: Skinning, hip: number[], view: NonNullable<CourierFrame['gun']>) {
    const { facing, pitch, position } = view, { pivot, grip: [x, y, r] } = rides.gun;
    const frame = qaxis([], 0, 1, 0, Math.atan2(Math.cos(facing), Math.sin(facing))), co = Math.cos(pitch), si = Math.sin(pitch);
    const hub = qrot([], frame, [0, pivot + y * co + x * si, x * co - y * si]);
    return this.controls.man(walk, this.turns, hip, frame, 0.26, [position.x + hub[0], position.y + hub[1], position.z + hub[2]], r);
  }

  private between(walk: Skinning, hip: number[], ride: Skinning, u: number) {
    if (u === 1) return ride;
    const { blend } = this;
    for (let j = 0; j < blend.local.length; j += 4)
      qslerp(blend.local.subarray(j, j + 4), walk.local.subarray(j, j + 4), ride.local.subarray(j, j + 4), u);
    for (let k = 0; k < 3; k++) blend.hip[k] = mix(hip[k], ride.hip[k], u);
    return blend;
  }

  private wheels(bike: RiderContacts, frame: CourierFrame, landing?: number) {
    const bar = handlebar(frame);
    return {
      eyes: false, landing, seat: bike.seat.toArray(), orientation: bike.orientation.toArray(),
      grips: barCentres(bike, bar.forward, bar.inset, bar.lift), pedals: [bike.footL.toArray(), bike.footR.toArray()],
    };
  }

  /** Where the neck of the rider is as she sits on these contacts. */
  neck(bike: RiderContacts, frame: CourierFrame) {
    const pose = this.rider.draw(this.last, this.last.hip, true, 1, this.wheels(bike, frame));
    return pose!.place[this.s.joints.indexOf('neck')];
  }

  draw(walk: Skinning, hip: number[], frame: CourierFrame, cab: Cab | undefined,
    mounted: boolean, weight: number, eyes: boolean, landing?: number, bike?: RiderContacts, out?: GetOut) {
    const { world, alpha, car } = frame, time = world.tick + alpha;
    const gun = world.systems.mountedGun;
    this.fit = 1;
    // Out through the door on her own feet. Nothing of the seat is left in the walk after that.
    const way = out?.draw(this.s, walk, hip, this.last, this.seatFit);
    if (way) { this.fit = out!.size; this.release = 0; return way; }
    if (gun?.mounted && frame.gun) {
      // Her feet bring her there. Near the grips her hands go to them.
      const result = this.between(walk, hip, this.gun(walk, hip, frame.gun), ease(0.2, 0.9, gun.arrival));
      this.last.local.set(result.local);
      this.lastTick = time;
      this.letsGo = true;
      return result;
    }
    if (this.letsGo && time - this.lastTick < 14) {
      for (let k = 0; k < 3; k++) this.last.hip[k] = hip[k];
      return this.between(walk, hip, this.last, ease(14, 0, time - this.lastTick));
    }
    this.letsGo = false;
    if (cab) {
      const pose = this.cab(cab);
      if (car) {
        const height = this.s.at[0][1] + car.y - car.crouch * 0.18;
        hip = [car.x, height, car.z];
      }
      const leaves = world.systems.vehicles?.transition?.kind === 'exit';
      const u = leaves ? 1 : cab.weight;
      this.seatFit = this.fit = mix(1, rides[cab.kind].fit, u);
      // A convoy without a door near her (getOut.ts) releases the player in
      // one tick. Keep the last drawn pose as the start of the step to the pavement.
      this.release = cab.kind === 'coach' ? 42 : 0;
      this.lastTick = time;
      const result = this.between(walk, hip, pose, u);
      this.last.local.set(result.local);
      result.place.forEach((p, j) => { for (let k = 0; k < 3; k++) this.last.place[j][k] = p[k]; });
      for (let k = 0; k < 3; k++) this.last.hip[k] = result.hip[k];
      return result;
    }
    if (this.release && time - this.lastTick < this.release)
      return this.between(walk, hip, this.last, ease(this.release, 0, time - this.lastTick));
    const seated = eyes && mounted ? 1 : weight;
    const pose = this.cycle.draw(walk, hip, mounted, seated, bike && this.wheels(bike, frame, landing));
    if (pose) closeGrip(pose, seated);
    return pose;
  }
  private letsGo = false;
  private seatFit = 1;
}
