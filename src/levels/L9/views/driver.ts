import { Vector3 } from 'three';
import type { LevelViewHost } from '../../../render/levelView';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l9Of } from '../access';
import { courierEyeHeight, courierHipHeight } from '../../../render/npc/figureHeight';

export function driver(world: SimWorld) {
  const level = l9Of(world.systems.missions);
  const id = level?.state.carId;
  if (!level || !id || level.state.phase !== 'driving' || world.systems.vehicles?.active !== id || level.driving.holding(id)) return;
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

/** The first-person cab: the only camera while the courier drives (PO 12-16: "This should be a first-person game. No option to
 * go out and have a look from above."). No key, button or zoom leaves it; the follow camera returns when the drive ends. */
export class RoadLens {
  available = false;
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
    if (host.view.playLens === this) {
      host.view.playLens = undefined;
      host.view.simPointer = false;
    }
    if (this.far !== undefined) {
      host.camera.far = this.far;
      host.camera.updateProjectionMatrix();
      this.far = undefined;
    }
    this.heading = undefined;
  }
  update(host: LevelViewHost) {
    const { world, view } = host;
    const car = driver(world);
    this.available = !!car && !view.spot && !view.inspectionPose;
    if (!this.available || !car) {
      this.release(host);
      return;
    }
    const { x, y, z, yaw } = car.entity.transform;
    this.origin.set(x, y, z);
    this.heading = yaw;
    this.jolt(host, car.entity.id);
    if (this.far === undefined) {
      this.far = host.camera.far;
      host.camera.far = roadFarPlaneM;
      host.camera.updateProjectionMatrix();
    }
    // With the roof gatling manned the mouse aims it through the cab picture (keys drive; PO 2026-12-17 "I click the mouse button
    // to shoot"); the follow-rig plane only serves hold-LMB steering, which a gun vehicle no longer uses.
    view.simPointer = !world.systems.vehicleGun?.manned();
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
