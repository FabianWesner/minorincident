import { Vector3 } from 'three';
import type { LevelViewHost } from '../../../render/levelView';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l9Of } from '../access';

export type DriveMode = 'cab' | 'map';
export function driver(world: SimWorld) {
  const level = l9Of(world.systems.missions);
  const id = level?.state.carId;
  if (!level || !id || level.state.phase !== 'driving' || world.systems.vehicles?.active !== id || level.driving.holding(id)) return;
  return world.systems.vehicles.cars.get(id);
}

const roadFarPlaneM = 100;
const portraitAspect = 1.25;
const rideHeightM = 0.8;
const cabPose = { back: -2.45, lift: 2.16, ahead: 13, focus: 0.44, fov: 64 };
const bumpRoll = 0.3;
const zoomResponse = { fov: 8 };
const portraitResponse = { fov: 14 };

export class RoadLens {
  mode: DriveMode = 'cab';
  available = false;
  readonly next = () => {
    this.mode = this.mode === 'cab' ? 'map' : 'cab';
  };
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
    if (host.view.cycleCamera === this.next) host.view.cycleCamera = undefined;
    if (host.view.playLens === this) host.view.playLens = undefined;
    if (this.far !== undefined) {
      host.camera.far = this.far;
      host.camera.updateProjectionMatrix();
      this.far = undefined;
    }
    this.heading = undefined;
  }
  update(host: LevelViewHost) {
    const { world, view } = host;
    const mode = this.mode;
    const car = driver(world);
    this.available = !!car && !view.spot && !view.inspectionPose;
    if (!this.available || !car || mode === 'map') {
      this.release(host);
      if (this.available) view.cycleCamera = this.next;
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
    view.cycleCamera = this.next;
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
