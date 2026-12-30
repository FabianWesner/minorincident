import { carrierRim } from './carrierRim';
import type { Materials } from '../Materials';
import { RearHatches } from './rearHatch';
import { presentationOf } from '../../presentation/levelPresentation';
/** Wheel sampling, suspension interpolation and chassis settling on the rendered ground. */
import { Matrix4, Vector3, Group, Mesh, type Object3D } from 'three/webgpu';
import type { VehicleDef } from '../../data/vehicles';
import type { SimWorld } from '../../sim/root/SimWorld';
import { lerp } from '../../core/maths';
import { tyreSurface, updateTyreMatrices } from '../TyreContact';
import type { Car, VehicleRecord as Record, GroundHeight } from './types';
import { WreckEffect } from './WreckEffect';
/** Wheel pivot names (tools/blender/sslib motor_pool/heavy_transport) and the physics wheel (0 FL, 1 FR, 2 RL, 3 RR) each
 * follows. Middle (M) and second front (F2) axles of six/eight-wheel transports roll with the rear/front pair. */
export const chassisWheels: readonly (readonly [name: string, physics: number, transport: boolean])[] = [
  ['wheelFL', 0, false],
  ['wheelFR', 1, false],
  ['wheelRL', 2, false],
  ['wheelRR', 3, false],
  ['wheelF2L', 0, true],
  ['wheelF2R', 1, true],
  ['wheelML', 2, true],
  ['wheelMR', 3, true],
];
export class VehicleChassis {
  private rim?: ReturnType<typeof carrierRim>;
  readonly wreck = new WreckEffect();
  private readonly tyreContacts = new Map<string, Vector3[]>();
  private readonly contact = new Vector3();
  private readonly hatches: RearHatches;
  constructor(
    private readonly world: SimWorld,
    private readonly materials: Materials,
  ) {
    this.hatches = new RearHatches(world, materials);
  }
  /** Ordinary chassis effects with the owning package's explicit visibility overrides. */
  poseParts(entity: Car['entity'], record: Pick<Record, 'door' | 'smoke' | 'fire' | 'model' | 'decay'>, alpha: number): void {
    if (!record.decay) this.hatches.pose(entity.id, record.model, alpha);
    const state = entity.vehicle!;
    record.smoke.visible = state.damage !== 'normal';
    const visibility = presentationOf(this.world).vehicle?.damageVisibility?.(entity);
    if (visibility) {
      record.door.visible = visibility.door;
      record.smoke.visible = visibility.smoke;
    }
    record.fire.visible = state.damage === 'burning' || state.damage === 'exploded';
    this.wreck.pose(record.smoke, record.fire, this.world.tick + alpha, entity.id);
  }
  clear(): void {
    this.tyreContacts.clear();
    this.rim?.dispose();
  }
  /** Drawn wheel pivots of a shell (asset contract) with the physics wheel each one follows. */
  carWheels(model: Object3D, def: VehicleDef, contactPrefix: string): Record['wheels'] {
    return chassisWheels
      .filter(([name, , transport]) => (!transport || def.transport) && model.getObjectByName(name))
      .map(([name, physics]) => {
        const node = model.getObjectByName(name)!;
        node.rotation.order = 'YXZ';
        const contactKey = `${contactPrefix}:${name}`;
        let contacts = this.tyreContacts.get(contactKey);
        if (!contacts) {
          contacts = tyreSurface(node);
          this.tyreContacts.set(contactKey, contacts);
        }
        return {
          node,
          physics,
          y: node.position.y,
          steer: node.rotation.y,
          spin: node.rotation.z,
          contacts,
          contactPose: new Matrix4(),
          contactOffset: 0,
          contactGround: null,
        };
      });
  }
  rideFeel(record: Record, body: Car['physics'], state: NonNullable<Car['entity']['vehicle']>): void {
    const feel = record.feel,
      elapsed = (this.world.tick - feel.tick) / 60;
    if (elapsed > 0) {
      feel.accel = (state.speed - feel.speed) / elapsed;
      feel.speed = state.speed;
      feel.tick = this.world.tick;
    }
    // Small suspension response on the passenger ride; tyres still settle independently on drawn ground below.
    const roll = Math.max(-0.02, Math.min(0.02, ((state.speed ** 2 * Math.tan(state.steer)) / body.def.wheelbase) * 0.008));
    const pitch = Math.max(-0.016, Math.min(0.016, feel.accel * 0.004));
    const response = 1 - Math.exp(-6 / 60);
    feel.roll += (roll - feel.roll) * response;
    feel.pitch += (pitch - feel.pitch) * response;
    record.model.rotation.x = feel.restRoll + feel.roll;
    record.model.rotation.z = feel.restPitch + feel.pitch;
  }
  poseWheels(record: Record, body: Car['physics'], alpha: number, street = false): void {
    for (let i = 0; i < record.wheels.length; i++) {
      const wheel = record.wheels[i],
        physics = body.wheels[wheel.physics],
        previous = body.previousWheels[wheel.physics];
      if (__QA_HOOKS__ && street && record.lod === 'lod0' && body.def.armoured && !record.decay && !wheel.rim) {
        this.rim ??= carrierRim();
        wheel.rim = new Mesh(this.rim, this.materials.fromVertexColors('carrier-rim'));
        wheel.rim.rotation.x = Math.sign(wheel.node.position.z) * Math.PI / 2;
        wheel.node.add(wheel.rim);
      }
      if (wheel.rim) wheel.rim.visible = street;
      wheel.node.rotation.y = wheel.steer + lerp(previous.steer, physics.steer, alpha);
      // Pivots face +X with the axle on Z: rolling forward turns them clockwise seen from +Z (negative angle).
      wheel.node.rotation.z = wheel.spin - lerp(previous.rotation, physics.rotation, alpha);
      wheel.node.position.y = wheel.y + body.def.suspension - lerp(previous.suspension, physics.suspension, alpha);
    }
  }
  /** Rapier drives on the flat y = 0 plane while the district draws its roads above it: rest each supported wheel on its drawn ground. */
  settleOnGround(record: Record, body: Car['physics'], drawnGround: NonNullable<GroundHeight>): void {
    // Terrain fitting is a visual correction for supported tyres. Applying it to
    // airborne wheels snaps them down to the road below a ramp, hiding the tyres
    // inside the ramp while the chassis is still in the air.
    const supported = record.wheels.map(({ physics }) => body.previousWheels[physics].contact || body.wheels[physics].contact);
    const supportedCount = supported.filter(Boolean).length;
    if (supportedCount > 0) {
      updateTyreMatrices(record.wheels);
      const heights = record.wheels.map((w, i) => (supported[i] ? (drawnGround(...this.wheelSpot(w.node)) ?? 0) : 0));
      const mean = heights.reduce((sum, height, i) => sum + (supported[i] ? height : 0), 0) / supportedCount;
      record.parent.position.y += mean;
      for (let i = 0; i < record.wheels.length; i++) if (supported[i]) record.wheels[i].node.position.y += heights[i] - mean;
      // Tyre faces can meet a paving edge between mesh vertices, especially with steering and body lean.
      updateTyreMatrices(record.wheels);
      for (let i = 0; i < record.wheels.length; i++) {
        if (!supported[i]) continue;
        const wheel = record.wheels[i];
        // Parked wheels meet the same immutable ground every frame. Reuse their correction until the pose changes;
        // the matrix tolerance is below a micron, so this also covers sleeping physics jitter without visible sink.
        if (
          wheel.contactGround === drawnGround &&
          wheel.contactPose.elements.every((v, i) => Math.abs(v - wheel.node.matrixWorld.elements[i]) < 1e-7)
        ) {
          wheel.node.position.y += wheel.contactOffset;
          continue;
        }
        wheel.contactPose.copy(wheel.node.matrixWorld);
        wheel.contactGround = drawnGround;
        const baseY = wheel.node.position.y;
        // Moving a wheel along a leaning chassis also moves its tread sideways. Recheck the contact after settling:
        // at the station's paving boundary that small shift can put a face over a different ground triangle.
        for (let pass = 0; pass < 3; pass++) {
          if (pass > 0) wheel.node.updateWorldMatrix(false, false);
          let gap = Infinity;
          for (const local of wheel.contacts) {
            this.contact.copy(local).applyMatrix4(wheel.node.matrixWorld);
            const ground = drawnGround(this.contact.x, this.contact.z);
            if (ground !== null) gap = Math.min(gap, this.contact.y - ground);
          }
          // Only resolve penetration. A positive gap can be a real ramp or
          // airborne pose above the road sampled by drawnGround.
          if (!Number.isFinite(gap) || gap >= 0) break;
          const vertical = wheel.node.parent!.matrixWorld.elements[5];
          if (vertical > 0.1) wheel.node.position.y -= (gap - 0.001) / vertical;
        }
        wheel.contactOffset = wheel.node.position.y - baseY;
      }
    }
  }
  private readonly spot = new Vector3();
  private wheelSpot(node: Object3D): [number, number] {
    this.spot.setFromMatrixPosition(node.matrixWorld);
    return [this.spot.x, this.spot.z];
  }
  /** Damage smoke puffs and the engine fire. */
  carEffects(parent: Group, def: VehicleDef): { smoke: Group; fire: Mesh } {
    const smoke = new Group();
    smoke.position.x = def.length * 0.3;
    parent.add(smoke);
    for (let i = 0; i < 5; i++) {
      smoke.add(new Mesh(this.wreck.puff, this.wreck.ash));
    }
    const fire = new Mesh(this.wreck.fire, this.wreck.heat);
    fire.position.set(def.length * 0.3, 0.9, 0);
    parent.add(fire);
    return { smoke, fire };
  }
}
