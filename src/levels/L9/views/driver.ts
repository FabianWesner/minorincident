import { Vector3 } from 'three';
import type { LevelViewHost } from '../../../render/levelView';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { View } from '../../../render/View';
import { l9Of } from '../access';
import { courierEyeHeight, courierHipHeight } from '../../../render/npc/figureHeight';

export function driver(world: SimWorld) {
  const level = l9Of(world.systems.missions);
  const id = level?.state.carId;
  if (!level || !id || level.state.phase !== 'driving' || world.systems.vehicles?.active !== id) return;
  // Passengers file out while she stays at the wheel. Only a repair hands the lens back to the ordinary vehicle view.
  if (level.driving.holding(id) && level.driving.state.evacuationAt === null) return;
  return world.systems.vehicles.cars.get(id);
}

const roadFarPlaneM = 100;
const portraitAspect = 1.25;
const rideHeightM = 0.8;
/** The APC's authored `driverSeat` (hip) socket is 1.46 m over the ground; her seated eye sits her eye-over-hip above it (PO 12-17
 * "Feels like I'm twice as high": every first-person eye is the courier's own; the lift was 2.16 m). The lens keeps its forward
 * spot at the nose so the hull doesn't fill the view. */
const driverSeatM = 1.46;
const cabPose = { back: -2.45, lift: driverSeatM + courierEyeHeight - courierHipHeight, ahead: 13, focus: 0.44, fov: 64 };
const bumpRoll = 0.3;
const zoomResponse = { fov: 8 };
const portraitResponse = { fov: 14 };

/** The view from above rides ahead of the vehicle: she drives towards the lens, where the picture ends soonest, and not so far that
 * she drives under the objective. At full speed the road is in it for a second and a half to two seconds. Metres of lead per m/s,
 * its limit, and how much farther away the lens stands. */
const overRoad = { leadS: 0.85, leadM: 13.6, wide: 1.7, followPerS: 1.8, easeS: 1.2 };

/** Her eyes in the cab, and the picture from above while she drives. PO 2027-01-01: "The two levels that had fixed 1st person view, now should
 * behave like any other level" (this replaces "no option to go out and have a look from above" of 2026-12-16). Which of the three
 * views it is the player chooses, as everywhere; behind the vehicle the lens is the one of every level (HeroCamera). */
export class RoadLens {
  /** The picture is the one from the cab. */
  available = false;
  private readonly above = { target: new Vector3(), radius: 0, polar: 0, fovDeg: 0, weight: 0 };
  private readonly lead = new Vector3();
  private ease = 0;
  readonly position = new Vector3();
  readonly target = new Vector3();
  readonly origin = new Vector3();
  private heading?: number;
  private far?: number;
  private bumpLift = 0;
  private bumpPitch = 0;
  private kickCar = 0;
  private kickSeq = 0;
  private rollSide = 1;
  release(host: LevelViewHost) {
    const { view } = host;
    if (view.outlook === this.above) view.outlook = undefined;
    view.rideEyes = view.simPointer = false;
    this.ease = 0;
    this.lead.set(0, 0, 0);
    if (host.view.playLens === this) host.view.playLens = undefined;
    this.shorten(host, false);
    this.heading = undefined;
  }
  /** From the cab and from behind, what is farther away is a few pixels before the painted horizon: it is not drawn. */
  private shorten({ camera }: LevelViewHost, on: boolean) {
    if (on === (this.far !== undefined)) return;
    const far = this.far;
    this.far = on ? camera.far : undefined;
    camera.far = on ? roadFarPlaneM : far!;
    camera.updateProjectionMatrix();
  }
  /** From above: the same rig as in every level, farther away and ahead of the vehicle. Only the display; the director keeps the follow pose. */
  private overTheRoad(view: View, car: { x: number; z: number; yaw: number }, speed: number, seconds: number) {
    const { above, lead } = this,
      k = 1 - Math.exp(-overRoad.followPerS * seconds),
      // Close up it would otherwise drive out of the picture.
      m = Math.max(-overRoad.leadM, Math.min(overRoad.leadM, speed * overRoad.leadS)) * Math.min(1, view.playerZoom);
    lead.x += (m * Math.cos(car.yaw) - lead.x) * k;
    lead.z += (-m * Math.sin(car.yaw) - lead.z) * k;
    this.ease = view.heroLevel || view.showingFilm ? 0 : Math.min(1, this.ease + seconds / overRoad.easeS);
    above.weight = this.ease * this.ease * (3 - 2 * this.ease);
    const { focus } = view,
      near = Math.hypot(focus.x - car.x, focus.z - car.z) < 20 ? focus : car;
    above.target.set(near.x + lead.x, focus.y, near.z + lead.z);
    above.radius = view.radius * view.driveScale * overRoad.wide;
    above.polar = view.polar;
    above.fovDeg = view.simCamera.fov;
    view.outlook = above;
  }
  update(host: LevelViewHost, seconds = 1 / 60) {
    const { world, view } = host;
    const car = driver(world),
      mode = view.perspective?.mode ?? 'game';
    this.available = false;
    if (!car || view.spot || view.inspectionPose) {
      this.release(host);
      return;
    }
    view.rideEyes = true;
    this.overTheRoad(view, car.entity.transform, car.entity.vehicle?.forwardSpeed ?? 0, seconds);
    // With the roof gatling manned the mouse aims it through the picture that is shown (keys drive; PO 2026-12-17 "I click the mouse
    // button to shoot"); at her height the follow-rig plane only serves hold-LMB steering, which a gun vehicle no longer uses.
    view.simPointer = mode !== 'game' && !world.systems.vehicleGun?.manned();
    if (mode !== 'eyes') {
      if (host.view.playLens === this) host.view.playLens = undefined;
      this.heading = undefined;
      this.shorten(host, mode === 'behind' && view.heroLevel);
      return;
    }
    this.available = true;
    const { x, y, z, yaw } = car.entity.transform;
    this.origin.set(x, y, z);
    this.heading = yaw;
    this.jolt(host, car.entity.id);
    this.shorten(host, true);
    view.playLens = this;
  }
  /** Presentation-only: the cab eye rides the same hit/run-over bump as the drawn hull, honouring the camera-shake setting. */
  private jolt(host: LevelViewHost, id: number) {
    const bumps = host.vehicles()?.bumps,
      pose = bumps?.pose(id),
      on = host.view.cameraShake;
    this.bumpLift = on && pose ? pose.lift : 0;
    this.bumpPitch = on && pose ? pose.pitch : 0;
    // One roll kick per fresh hit of this car only, and only in the cab with camera shake on.
    const kick = bumps?.kick(id);
    if (kick && (kick.seq !== this.kickSeq || id !== this.kickCar)) {
      if (on) host.view.roll((this.rollSide = -this.rollSide) * bumpRoll * kick.strength);
      this.kickCar = id;
      this.kickSeq = kick.seq;
    }
  }
  frame(zoom: number, aspect: number) {
    const { x, y, z } = this.origin;
    const yaw = this.heading ?? 0;
    const ux = Math.cos(yaw),
      uz = -Math.sin(yaw);
    const extra = Math.max(0, portraitAspect - aspect);
    const pose = cabPose;
    const { back, lift } = pose;
    const height = Math.max(0, y - rideHeightM);
    this.position.set(x - back * ux, height + lift + this.bumpLift, z - back * uz);
    this.target.set(x + pose.ahead * ux, height + pose.focus + this.bumpLift + this.bumpPitch * pose.ahead, z + pose.ahead * uz);
    return pose.fov + extra * portraitResponse.fov + (zoom - 1) * zoomResponse.fov;
  }
}
