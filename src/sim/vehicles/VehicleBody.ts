import { dAtan2, dSin, dCos, dExp, dHypot, dAsin } from '../../core/deterministicMath';
import { boxContact } from '../world/SolidGeometry';
// Port of Bruno Simon folio-2025 PhysicsVehicle.js (MIT, 41046b5).
// Four raycast wheels, low COM, engine taper, reverse braking and bounded stuck history.
import * as RAPIER from '@dimforge/rapier3d-compat';
import { FIXED_DT } from '../../core/Clock';
import type { VehicleDef } from '../../data/vehicles';
import type { Transform } from '../world/types';
// Compliant lateral tyres let a rammed car skid. Rigid side impulses pin its
// wheels to the road, rolling it into a ramp that lifts the heavier vehicle.
const sideFrictionStiffness = 0.2;
export interface DriveIntent {
  throttle: number;
  steer: number;
  brake: boolean;
  boost: boolean;
  handbrake?: boolean;
}
/** Native resources belong to the owning Rapier world. All timing uses fixed simulation ticks. */
export class VehicleBody {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly controller: RAPIER.DynamicRayCastVehicleController;
  readonly transform: Transform;
  readonly previous: Transform;
  readonly rotation = { x: 0, y: 0, z: 0, w: 1 };
  readonly previousRotation = { x: 0, y: 0, z: 0, w: 1 };
  readonly wheels = Array.from({ length: 4 }, () => ({ rotation: 0, steer: 0, suspension: 0, contact: false }));
  readonly previousWheels = Array.from({ length: 4 }, () => ({ rotation: 0, steer: 0, suspension: 0, contact: false }));
  readonly intent: DriveIntent = { throttle: 0, steer: 0, brake: true, boost: false };
  boostScale = 1;
  /** Share of the healthy top speed (floor policy sets 0.6 at zero durability). */
  speedScale = 1;
  /** Per-tick horizontal speed damping applied while above the capped top speed. */
  overspeedDamp = 0;
  gripScale = 1;
  speed = 0;
  forwardSpeed = 0;
  roll = 0;
  stuck = false;
  steeringAngle = 0;
  braking = true;
  upsideDown = false;
  private upsideDownTicks = 0;
  private readonly travel = new Float64Array(180);
  private travelIndex = 0;
  private travelCount = 0;
  private travelSum = 0;
  constructor(
    readonly def: VehicleDef,
    readonly world: RAPIER.World,
    position: { x: number; z: number },
    yaw = 0,
  ) {
    const height = def.suspension + def.wheelRadius + 0.15;
    this.transform = { ...position, y: height, yaw };
    this.previous = { ...this.transform };
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(position.x, height, position.z)
        .setRotation({ x: 0, y: dSin(yaw / 2), z: 0, w: dCos(yaw / 2) })
        .setLinearDamping(0.01)
        .setAngularDamping(1.5)
        .setCanSleep(false)
        .setCcdEnabled(true),
    );
    const inertia = { x: def.mass * 0.5, y: (def.mass * def.length ** 2) / 12, z: (def.mass * def.length ** 2) / 12 };
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(def.length / 2, 0.3, def.width / 2)
        .setFriction(0.3)
        .setMassProperties(def.mass, { x: 0, y: def.handling.centerOfMass, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 }),
      this.body,
    );
    Object.assign(this.rotation, this.body.rotation());
    Object.assign(this.previousRotation, this.rotation);
    this.controller = world.createVehicleController(this.body);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 0;
    for (let i = 0; i < 4; i++) {
      this.controller.addWheel(
        { x: i < 2 ? def.wheelbase / 2 : -def.wheelbase / 2, y: -0.15, z: i % 2 === 0 ? def.width * 0.4 : -def.width * 0.4 },
        { x: 0, y: -1, z: 0 },
        { x: 0, y: 0, z: 1 },
        def.suspension,
        def.wheelRadius,
      );
      this.controller.setWheelSuspensionStiffness(i, def.stiffness);
      this.controller.setWheelSuspensionCompression(i, def.handling.compression);
      this.controller.setWheelSuspensionRelaxation(i, def.handling.relaxation);
      this.controller.setWheelMaxSuspensionForce(i, def.mass * 20);
      this.controller.setWheelMaxSuspensionTravel(i, def.handling.suspensionTravel);
      this.controller.setWheelFrictionSlip(i, def.handling.grip);
      this.controller.setWheelSideFrictionStiffness(i, sideFrictionStiffness);
      this.wheels[i].suspension = this.previousWheels[i].suspension = def.suspension;
    }
  }
  /** Tall transport hull: native contact prevents the chasing bus climbing into the APC. */
  private transportShell: RAPIER.Collider | null = null;
  enableTransportShell(): void {
    if (this.transportShell) return;
    this.transportShell = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(this.def.length / 2, 1.05, this.def.width / 2)
        .setTranslation(0, 0.75, 0)
        .setMass(0)
        .setFriction(0.3)
        .setCollisionGroups(0x00020002)
        .setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS),
      this.body,
    );
  }
  prePhysics(): void {
    Object.assign(this.previous, this.transform);
    Object.assign(this.previousRotation, this.rotation);
    for (let i = 0; i < 4; i++) Object.assign(this.previousWheels[i], this.wheels[i]);
    const { throttle, brake, steer, boost, handbrake } = this.intent,
      h = this.def.handling;
    const reversing = throttle * this.forwardSpeed < -0.5;
    const limit = throttle < 0 ? h.reverseSpeed : this.def.topSpeed * this.speedScale * (boost ? 1.25 * this.boostScale : 1);
    const taper = Math.max(0, Math.min(1, (1 - Math.abs(this.forwardSpeed) / limit) / (1 - h.engineTaperStart)));
    const force = brake || reversing ? 0 : throttle * this.def.engineForce * (boost ? 1.5 * this.boostScale : 1) * taper;
    const lock = this.def.steering + (h.highSpeedSteering - this.def.steering) * Math.min(1, this.speed / this.def.topSpeed);
    this.steeringAngle += (Math.max(-1, Math.min(1, steer)) * lock - this.steeringAngle) * (1 - dExp(-h.steeringResponse * FIXED_DT));
    this.braking = brake || reversing || !!handbrake;
    for (let i = 0; i < 4; i++) {
      const rearDrift = !!handbrake && i >= 2;
      this.controller.setWheelSteering(i, i < 2 ? this.steeringAngle : 0);
      this.controller.setWheelEngineForce(i, rearDrift ? 0 : force);
      this.controller.setWheelBrake(
        i,
        this.def.mass * (brake || reversing ? h.brake : rearDrift ? h.handbrake : Math.abs(throttle) < 0.05 ? h.idleBrake : 0),
      );
      this.controller.setWheelFrictionSlip(i, (rearDrift ? h.driftGrip : h.grip) * this.gripScale);
      this.controller.setWheelSideFrictionStiffness(i, sideFrictionStiffness * (rearDrift ? h.driftGrip / h.grip : 1));
    }
    if (this.speedScale < 1) {
      // Momentum carried in from above the cap bleeds off smoothly; no second damage-speed penalty stacks on top.
      const v = this.body.linvel(),
        horizontal = dHypot(v.x, v.z),
        cap = this.def.topSpeed * this.speedScale;
      if (horizontal > cap * 1.02) {
        const k = Math.max(cap / horizontal, 1 - this.overspeedDamp);
        this.body.setLinvel({ x: v.x * k, y: v.y, z: v.z * k }, true);
      }
    }
    this.controller.updateVehicle(
      FIXED_DT,
      RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      collider => collider.parent()?.handle !== this.body.handle,
    );
  }
  postPhysics(): void {
    const p = this.body.translation(),
      q = this.body.rotation(),
      v = this.body.linvel();
    Object.assign(this.rotation, q);
    this.transform.x = p.x;
    this.transform.y = p.y;
    this.transform.z = p.z;
    this.transform.yaw = dAtan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
    this.roll = dAtan2(2 * (q.w * q.x + q.y * q.z), 1 - 2 * (q.x * q.x + q.z * q.z));
    this.speed = dHypot(v.x, v.z);
    this.forwardSpeed = v.x * dCos(this.transform.yaw) - v.z * dSin(this.transform.yaw);
    this.upsideDown = 1 - 2 * (q.x * q.x + q.z * q.z) < 0.4;
    // Ram momentum and external pushes can keep an inverted chassis moving; speed must not disable roll recovery.
    this.upsideDownTicks = this.upsideDown ? this.upsideDownTicks + 1 : 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      // A kinematic scripted ride turns its wheels from its driver's actual travel (Rapier reports no reliable
      // rolling velocity for a kinematic body).
      if (!this.def.scriptedRide)
        w.rotation += (this.forwardSpeed * FIXED_DT) / this.def.wheelRadius;
      w.steer = this.steeringAngle * (i < 2 ? 1 : 0);
      w.suspension +=
        ((this.controller.wheelSuspensionLength(i) ?? this.def.suspension) - w.suspension) *
        (1 - dExp(-this.def.handling.suspensionResponse * FIXED_DT));
      w.contact = this.controller.wheelIsInContact(i);
    }
    if (Math.abs(this.intent.throttle) > 0.5 && !this.braking && !this.upsideDown) {
      const distance = dHypot(p.x - this.previous.x, p.z - this.previous.z);
      this.travelSum += distance - this.travel[this.travelIndex];
      this.travel[this.travelIndex] = distance;
      this.travelIndex = (this.travelIndex + 1) % 180;
      this.travelCount = Math.min(180, this.travelCount + 1);
      // A horde shoving the APC creeps it ~0.3 m/s (0.9 m per 3 s window), which the old 0.5 m bound never called stuck.
      this.stuck = this.travelCount === 180 && this.travelSum < 1.6;
    } else if (!(this.intent.handbrake && Math.abs(this.intent.throttle) > 0.5 && !this.upsideDown)) this.clearStuck();
    // A handbrake tap with the gas held pauses the stuck window instead of clearing it. The driver taps the handbrake every
    // ~1.5 s to throw boarders; each tap wiped the 3 s window, so an APC pinned in a horde was never recognised as stuck (no reverse, 0 m/s).
  }
  /** Exact planar distance from a point to the rectangular chassis, independent of yaw. */
  hullDistance(x: number, z: number): number {
    const p = this.transform,
      dx = x - p.x,
      dz = z - p.z,
      c = dCos(p.yaw),
      s = dSin(p.yaw);
    return dHypot(
      Math.max(0, Math.abs(dx * c - dz * s) - this.def.length / 2),
      Math.max(0, Math.abs(dx * s + dz * c) - this.def.width / 2),
    );
  }
  /** Unrigid infected stay on the chassis surface instead of walking into seated occupants. */
  separateHull(position: { x: number; z: number }, radius: number): void {
    const p = this.transform;
    const contact = boxContact(
      { ...p, halfX: this.def.length / 2, halfZ: this.def.width / 2, halfY: 0.3 },
      position.x,
      position.z,
      radius,
      { depth: 0, nx: 0, nz: 0, inside: false },
    );
    if (contact.depth > 0) {
      position.x += contact.nx * contact.depth;
      position.z += contact.nz * contact.depth;
    }
  }

  clearStuck(): void {
    this.travel.fill(0);
    this.travelCount = this.travelIndex = this.travelSum = 0;
    this.stuck = false;
  }
  /** Bruno's mass-scaled jump/roll recovery, retried in sim time while a driver is overturned. */
  recoverFlip(): boolean {
    if (this.upsideDownTicks < Math.ceil(this.def.handling.flipDelay / FIXED_DT)) return false;
    const q = this.body.rotation(),
      up = { x: 2 * (q.x * q.y - q.w * q.z), z: 2 * (q.y * q.z + q.w * q.x) };
    const length = dHypot(up.x, up.z),
      force = this.def.mass * this.def.handling.flipTorque;
    // up × worldUp rotates the chassis toward upright; choose its forward axis at exact inversion.
    const axis = length > 0.1 ? { x: -up.z / length, z: up.x / length } : { x: dCos(this.transform.yaw), z: -dSin(this.transform.yaw) };
    this.body.applyImpulse({ x: 0, y: this.def.mass * this.def.handling.flipLift, z: 0 }, true);
    this.body.applyTorqueImpulse({ x: axis.x * force, y: 0, z: axis.z * force }, true);
    this.upsideDownTicks = 0;
    this.clearStuck();
    return true;
  }
  /** Restore excessive chassis lean with a finite suspension-like spring, preserving ordinary cornering lean. */
  stabilizeTilt(maxAngle: number): void {
    const q = this.body.rotation(),
      omega = this.body.angvel(),
      inertia = this.body.principalInertia();
    const axes = [
      {
        axis: { x: 1 - 2 * (q.y * q.y + q.z * q.z), y: 2 * (q.x * q.y + q.w * q.z), z: 2 * (q.x * q.z - q.w * q.y) },
        angle: dAtan2(2 * (q.w * q.x - q.y * q.z), 1 - 2 * (q.x * q.x + q.z * q.z)),
        inertia: inertia.x,
      },
      {
        axis: { x: 2 * (q.x * q.z + q.w * q.y), y: 2 * (q.y * q.z - q.w * q.x), z: 1 - 2 * (q.x * q.x + q.y * q.y) },
        angle: dAsin(Math.max(-1, Math.min(1, 2 * (q.w * q.z + q.x * q.y)))),
        inertia: inertia.z,
      },
    ];
    const start = maxAngle * 0.6,
      frequency = 24,
      damping = 1.7;
    const impulse = { x: 0, y: 0, z: 0 };
    for (const { axis, angle, inertia: moment } of axes) {
      const projection = omega.x * axis.x + omega.y * axis.y + omega.z * axis.z;
      if (Math.abs(angle) < start && Math.abs(projection) < 0.45) continue;
      const correction = Math.max(0, Math.abs(angle) - start) * Math.sign(angle);
      const deltaRate = Math.max(-3, Math.min(3, (-damping * frequency * projection - frequency * frequency * correction) * FIXED_DT));
      impulse.x += axis.x * moment * deltaRate;
      impulse.y += axis.y * moment * deltaRate;
      impulse.z += axis.z * moment * deltaRate;
    }
    if (impulse.x || impulse.y || impulse.z) this.body.applyTorqueImpulse(impulse, true);
  }
  dispose(): void {
    this.world.removeVehicleController(this.controller);
    this.world.removeRigidBody(this.body);
  }
}
