import { presentationOf, viewConfigOf } from '../presentation/levelPresentation';
import { ApcDamage } from './apcDamage';
import { carDoorWeight, carTransitionTicks } from './characters/carTransition';
import { VehicleOccupant } from './characters/VehicleOccupant';
import { OccupantStore } from './characters/OccupantStore';
import { tyreSurface, updateTyreMatrices } from './TyreContact';
import { speakingNpc } from './npc/talkingNpc';
import { modelLod } from './lodPolicy';
import { SubjectOcclusion } from './SubjectOcclusion';
import { seeThroughKeepHull } from './SeeThrough';
import type { Node, UniformNode } from 'three/webgpu';
import { paletteTokens } from '../data/palette';
// Adapted from Bruno Simon folio-2025 VisualVehicle.js (MIT, 41046b5): wheel pivots/suspension and lamps.
import {
  Box3,
  BoxGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Object3D,
} from 'three/webgpu';
import { productionObstacleAssets } from './EntityAssets';
import { AssetRegistry } from '../assets/registry';
import { atLeast } from '../assets/types';
import { disposeTransportCab, openTransportCab, prepareTransportModel } from './transportModel';
import { vehiclePlaceholder } from '../assets/vehiclePlaceholder';
import { color, Fn, mix, positionGeometry, sin, uniform } from 'three/tsl';
import { PaletteMaterial } from './PaletteMaterial';
import type { VehicleFeedbackEvent } from './vfx/VehicleFeedback';
import type { VehicleDef } from '../data/vehicles';
import type { SimWorld } from '../sim/world/SimWorld';
import type { View } from './View';
import type { AssetQuality } from '../assets/types';
import type { Materials } from './Materials';
import { lerp } from '../core/maths';
import { anchorsFor } from './WorldLights';
import { footprint, type LightField } from './LightField';
import { lightPalette } from '../data/lights';
import { EntityCache } from './EntityCache';
const lampPosition = new Vector3(),
  lampDirection = new Vector3(),
  beamColor = new Color();
type Car = NonNullable<SimWorld['vehicles']>['cars'] extends Map<number, infer C> ? C : never;
type Occupancy = { actorId: number; seat: string; driver: boolean };
/** What a car id holds besides its active record. */
interface CarState {
  /** Built variants by `${lod}:${decay}` (the active record is one of them). */
  variants: Map<string, Record>;
  /** The car's own damage/reveal material copies, shared by its retained LODs. */
  paintCopies: Map<import('three').Material, Record['paint'][number]>;
  /** `on`: 0 off, 1 bounded hull disc. A vehicle never opens its roof over riders: riders stay under the closed roof. */
  reveal?: { on: UniformNode<'float', number>; mask: Node };
  /** The last feedback event, replayed onto a variant built later. */
  feedback?: VehicleFeedbackEvent;
}
interface Record {
  bounds: Box3;
  apc?: ApcDamage;
  doorHeldAt: number;
  decay?: string;
  lod: AssetQuality;
  parent: Group;
  model: Object3D;
  wheels: {
    node: Object3D;
    y: number;
    steer: number;
    spin: number;
    contacts: Vector3[];
    contactPose: Matrix4;
    contactOffset: number;
    contactGround: VehicleView['ground'];
  }[];
  brake: MeshBasicNodeMaterial;
  sirens: MeshBasicNodeMaterial[];
  smoke: Group;
  fire: Mesh;
  door: Mesh;
  paint: (import('three').Material & { bloodCoverage: { value: number } })[];
  blood: number;
  charred: boolean;
  feel: { tick: number; speed: number; accel: number; roll: number; pitch: number; restRoll: number; restPitch: number };
}
/** The hull reveal mask: hidden inside the screen-space disc around the courier, never in the shadow pass. */
function carReveal(): NonNullable<CarState['reveal']> {
  const on = uniform(0);
  // The screen-space hull disc does not apply in the shadow pass (its screen position is meaningless in the light's view).
  const perPass = Fn((builder: { material?: { isShadowPassMaterial?: boolean } }) =>
    builder.material?.isShadowPassMaterial ? on.greaterThanEqual(0) : on.lessThan(0.5).or(seeThroughKeepHull()),
  ) as unknown as () => Node;
  const mask = perPass();
  return { on, mask };
}
/** Registry models follow authoritative chassis/wheel snapshots; no render state feeds physics. */
export class VehicleView extends Group {
  private readonly registry: AssetRegistry;
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  /** The active record per car id (always one of the car's `variants`; the car state releases it). */
  private readonly records = new EntityCache<Record>(this.epoch);
  /** Everything else a car id holds; a restore epoch releases every car's state, `dropCar` one car's. */
  private readonly cars = new EntityCache<CarState>(this.epoch, state => this.releaseCar(state));
  /** Immutable wheel-local samples are identical for copies of the same shell. */
  private readonly tyreContacts = new Map<string, Vector3[]>();
  /** Seated copies of the courier, crews and passengers. They live as long as this view (it is rebuilt per level), so
   * their epoch is constant: a checkpoint restore keeps them, and a changed look reloads by asset. */
  private readonly occupants = new OccupantStore(
    () => 0,
    (actorId, asset) => VehicleOccupant.load(this.registry, actorId, asset, this.materials, this.low),
  );
  /** Owner key: archetype. */
  private readonly props = new EntityCache<Mesh>(this.epoch, mesh => mesh.removeFromParent());
  private propStamp = 0;
  private readonly debris: Mesh[] = [];
  private readonly propGeometry = new BoxGeometry(1, 1, 1);
  private readonly puffGeometry = new SphereGeometry(0.3, 8, 6);
  private readonly smokeMaterial = new MeshBasicNodeMaterial({ color: '#696073', transparent: true, opacity: 0.6 });
  private readonly fireMaterial = new MeshBasicNodeMaterial({ color: '#ff7d22' });
  private bloodEnabled = true;
  private disposed = false;
  private readonly contact = new Vector3();
  private readonly chassisRotation = new Quaternion();
  private readonly pending = new EntityCache<Promise<void>>(this.epoch);
  constructor(
    private readonly world: SimWorld,
    private readonly materials: Materials,
    private readonly view: View,
    private readonly low = false,
  ) {
    super();
    this.userData.nodeBuildScope = 'vehicle';
    this.registry = new AssetRegistry(() => {}, { materials: materials });
    this.fireMaterial.color.multiplyScalar(3);
  }
  /** Compile transport passenger rigs during level loading, before boarding can hitch. */
  async prewarmOccupants(): Promise<(() => void) | undefined> {
    const story = presentationOf(this.world).vehicle?.storyVehicle?.(this.world);
    const truckId = story?.id;
    const missionVehicleId = presentationOf(this.world).vehicle?.escapeId?.(this.world);
    const car =
      (truckId ?? missionVehicleId)
        ? this.world.vehicles!.cars.get(truckId ?? missionVehicleId!)
        : this.world.vehicles!.cars.values().next().value;
    const record = car && this.records.get(car.entity.id);
    if (!record) return;
    // Warming disposable prototypes still rebuilt geometry and skinned
    // buffers at the ride start. Keep the actual courier/crew copies for boarding.
    const crew = story?.crewIds;
    if (crew && !this.occupants.has(1)) {
      const copies = await Promise.all(
        [1, ...crew].map(id => {
          const entity = this.world.entities.get(id)!;
          const asset = entity.survivor
            ? `char.courier-${entity.survivor.variant}`
            : (entity.appearance?.asset ?? entity.civilian?.model ?? 'npc.firefighter-alive');
          return VehicleOccupant.load(this.registry, id, asset, this.materials, this.low);
        }),
      );
      const seat = record.model.getObjectByName('driverSeat')!;
      for (const copy of copies) {
        record.model.add(copy);
        copy.pose(seat, undefined, 1, -0.5, 0.2, this.world.entities.get(copy.actorId)?.survivor?.gearTier ?? 0);
      }
      let restored = false;
      return () => {
        if (restored) return;
        restored = true;
        for (const copy of copies) {
          copy.visible = false;
          copy.removeFromParent();
          this.occupants.adopt(copy);
        }
      };
    }
    const player = this.world.entities.get(1)!;
    const assets = new Set<string>();
    for (const entity of this.world.entities.iterate())
      if (entity.civilian && !entity.civilian.pet && !entity.civilian.zooAnimal && entity.health.current > 0)
        assets.add(entity.appearance?.asset ?? entity.civilian.model ?? 'npc.firefighter-alive');
    const copies = await Promise.all([
      ...(!this.occupants.has(player.id)
        ? [
            VehicleOccupant.load(this.registry, player.id, `char.courier-${player.survivor!.variant}`, this.materials, this.low).then(
              copy => ({ copy, retain: true }),
            ),
          ]
        : []),
      ...[...assets].map((asset, index) =>
        VehicleOccupant.load(this.registry, -index - 1, asset, this.materials, this.low).then(copy => ({ copy, retain: false })),
      ),
    ]);
    const seat = record.model.getObjectByName('driverSeat')!;
    for (const { copy } of copies) {
      record.model.add(copy);
      copy.pose(seat, undefined, 1, -0.5, 0.2, this.world.entities.get(copy.actorId)?.survivor?.gearTier ?? 0);
    }
    let cleaned = false;
    return () => {
      if (cleaned) return;
      cleaned = true;
      for (const { copy, retain } of copies) {
        copy.visible = false;
        copy.removeFromParent();
        if (retain) this.occupants.adopt(copy);
        else copy.dispose();
      }
    };
  }
  /** The mandatory wreck is loaded and compiled before driving, through the existing registry. */
  async prewarmCrash(): Promise<(() => void) | undefined> {
    const id = presentationOf(this.world).vehicle?.crashId?.(this.world),
      car = id === undefined ? undefined : this.world.vehicles!.cars.get(id);
    if (!car) return;
    for (const lod of this.low ? (['lod1', 'lod2'] as const) : (['lod0', 'lod1', 'lod2'] as const)) {
      await this.addCar(id!, lod, false, 'wrecked');
    }
  }
  async load(): Promise<void> {
    await Promise.all(
      [...this.world.vehicles!.cars.values()].map(async car => {
        await this.addCar(car.entity.id);
        for (const lod of this.low ? (['lod1', 'lod2'] as const) : (['lod0', 'lod1', 'lod2'] as const))
          await this.addCar(car.entity.id, lod, false);
      }),
    );
    this.update(1);
    await this.ready();
  }
  /** Obstacle fragments must exercise their ordinary box pipeline before the first impact. */
  prewarmDebris(at: Vector3): () => void {
    const mesh = new Mesh(this.propGeometry, this.materials.get('woodWarm'));
    mesh.name = 'vehicle-debris-warmup';
    mesh.position.copy(this.worldToLocal(at.clone()));
    mesh.scale.setScalar(0.5);
    this.add(mesh);
    return () => mesh.removeFromParent();
  }
  /** Both occluding and ridden hull graphs belong to the level warm-up. */
  prewarmReveal(enabled: boolean): () => void {
    const saved = [...this.cars.values()].flatMap(({ reveal }) => (reveal ? [[reveal.on, reveal.on.value] as const] : []));
    for (const [on] of saved) on.value = +enabled;
    return () => {
      for (const [on, value] of saved) on.value = value;
    };
  }
  private paintModel(model: Object3D, id: number, mask: Node): Record['paint'] {
    const paint: Record['paint'] = [];
    const copies = this.car(id).paintCopies;
    model.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const convert = (material: import('three').Material) => {
        const emissive =
          material.name.startsWith('emi_') || material.userData.emissiveStrength > 0 || material instanceof MeshBasicNodeMaterial;
        if (
          !(material instanceof PaletteMaterial) &&
          !(material instanceof MeshLambertNodeMaterial) &&
          !(material instanceof MeshBasicNodeMaterial)
        )
          return material;
        let copy = copies.get(material);
        if (!copy) {
          if (emissive)
            copy =
              material instanceof PaletteMaterial ? material.frozenCopy() : Object.assign(material.clone(), { bloodCoverage: uniform(0) });
          else if (material instanceof PaletteMaterial) {
            const token = material.name.startsWith('pal_') ? material.token : paletteTokens[this.materials.nearest(material.color)];
            copy = this.materials.uniqueWorld(token, material.vertexColors);
            copy.transparent = material.transparent;
            copy.opacity = material.opacity;
            copy.depthWrite = material.depthWrite;
            copy.forceSinglePass = material.forceSinglePass;
            copy.side = material.side;
            (copy as PaletteMaterial).fade.value = material.fade.value;
          } else {
            const owned = Object.assign(material.clone(), { bloodCoverage: uniform(0), char: uniform(0) });
            const grain = sin(positionGeometry.x.mul(127.1).add(positionGeometry.y.mul(311.7)).add(positionGeometry.z.mul(74.7)))
              .mul(43758.5453)
              .fract();
            // Retain imported color, vertex colors and lighting while adding the surface mask.
            owned.colorNode = mix(
              mix(uniform(owned.color), color('#b3121f'), grain.lessThan(owned.bloodCoverage).select(1, 0)),
              color('#1d1a18'),
              owned.char,
            );
            copy = owned;
          }
          // Include unlit lenses/trim and install once before warm-up. A uniform
          // switches every retained LOD without rebuilding programs in play.
          (copy as unknown as import('three/webgpu').NodeMaterial).maskNode = mask;
          copies!.set(material, copy);
        }
        if (!emissive && !paint.includes(copy)) paint.push(copy);
        return copy;
      };
      node.material = Array.isArray(node.material) ? node.material.map(convert) : convert(node.material);
    });
    return paint;
  }
  private async addCar(id: number, requestedLod?: AssetQuality, activate = true, decayOverride?: string): Promise<void> {
    const car = this.world.vehicles!.cars.get(id)!,
      def = car.physics.def;
    const distance = Math.hypot(car.entity.transform.x - this.view.cameraTarget.x, car.entity.transform.z - this.view.cameraTarget.z);
    const lod = requestedLod ?? modelLod(distance, this.records.get(id)?.lod, this.low);
    const decay = decayOverride ?? car.entity.vehicle!.decay,
      key = `${lod}:${decay ?? ''}`;
    const variants = this.car(id).variants;
    const cached = variants.get(key);
    if (cached) {
      if (activate) this.activateCached(id, cached);
      return;
    }
    const asset = def.asset,
      shell =
        decay ?? (def.bodyVariant && this.registry.definition(asset).decayVariants.includes(def.bodyVariant) ? def.bodyVariant : undefined);
    const model = atLeast(this.registry.definition(asset).status, 'integrated')
      ? await this.registry.loadAsset(asset, lod, shell)
      : vehiclePlaceholder(
          def,
          this.materials.get(def.emergency ? 'picketWhite' : def.id === 'vehicle.school-bus' ? 'schoolBusYellow' : 'survivorRed'),
        );
    if (this.disposed) return;
    model.userData.assetId = def.asset;
    prepareTransportModel(model, def);
    const state = this.car(id);
    const reveal = (state.reveal ??= carReveal());
    const paint = this.paintModel(model, id, reveal.mask);
    if (!decay) openTransportCab(model, def);
    const parent = new Group();
    parent.add(model);
    this.add(parent);
    parent.visible = activate;
    model.position.y = -(def.suspension + def.wheelRadius + 0.15);
    const wheels = this.carWheels(model, def, `${asset}:${lod}:${shell ?? ''}`);
    const lamp = (name: string, color: string) => {
      const material = new MeshBasicNodeMaterial({ color });
      material.maskNode = reveal.mask;
      const anchor = model.getObjectByName(name);
      // Authored broken lenses retain their dark palette material after a damage swap.
      if (!decay && !anchor?.userData.damagedLightOff)
        anchor?.traverse(child => {
          if (child instanceof Mesh) child.material = material;
        });
      return material;
    };
    const brake = lamp('lightsBrake', '#ff2d2d'),
      sirens = def.emergency ? [lamp('sirenL', '#ff2d2d'), lamp('sirenR', '#2f6bff')] : [];
    // Only the chassis is a reveal subject/occluder: the hidden entry ring extends beyond its body.
    const bounds = new Box3().setFromObject(model);
    // Cache in the chassis frame. setFromObject includes ancestors: placing the
    // parent first cached world coordinates, which updateReveal transformed a
    // second time (the fire engine never registered as foreground cover).
    parent.position.copy(car.entity.transform);
    parent.quaternion.copy(car.physics.rotation);
    const door = new Mesh(new TorusGeometry(0.7, 0.025, 6, 32), this.materials.get('windowGlow', 1.5));
    door.rotation.x = -Math.PI / 2;
    door.position.set(0.2, 0.025, def.width / 2 + 0.55);
    door.position.x = def.doorX;
    model.add(door);
    const { smoke, fire } = this.carEffects(parent, def);
    const apc = car.entity.vehicle!.floor && def.asset === 'veh.military-apc' ? new ApcDamage(model) : undefined;
    const record = {
      bounds,
      apc,
      doorHeldAt: -carTransitionTicks,
      decay,
      lod,
      parent,
      model,
      wheels,
      brake,
      sirens,
      smoke,
      fire,
      door,
      paint,
      blood: 0,
      charred: false,
      feel: {
        tick: this.world.tick,
        speed: car.entity.vehicle!.speed,
        accel: 0,
        roll: 0,
        pitch: 0,
        restRoll: model.rotation.x,
        restPitch: model.rotation.z,
      },
    };
    variants.set(key, record);
    if (activate) {
      const previous = this.records.get(id);
      if (previous) previous.parent.visible = false;
      this.records.set(id, record);
    }
    const feedback = this.cars.get(id)?.feedback;
    if (feedback) this.feedback(feedback, this.bloodEnabled);
  }
  /** Show an already built variant (LOD/decay), carrying door and feel state over from the one it replaces. */
  private activateCached(id: number, cached: Record): void {
    const previous = this.records.get(id);
    if (previous && previous !== cached) {
      previous.parent.visible = false;
      cached.doorHeldAt = previous.doorHeldAt;
      Object.assign(cached.feel, previous.feel);
    }
    cached.parent.visible = true;
    this.records.set(id, cached);
    const feedback = this.cars.get(id)?.feedback;
    if (feedback) this.feedback(feedback, this.bloodEnabled);
  }
  /** Wheel nodes with their cached tyre contact surfaces. */
  private carWheels(model: Object3D, def: VehicleDef, contactPrefix: string): Record['wheels'] {
    return ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR', ...(def.transport ? ['wheelML', 'wheelMR'] : [])]
      .filter(name => model.getObjectByName(name))
      .map(name => {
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
  /** Damage smoke puffs and the engine fire. */
  private carEffects(parent: Group, def: VehicleDef): { smoke: Group; fire: Mesh } {
    const smoke = new Group();
    parent.add(smoke);
    for (let i = 0; i < 5; i++) {
      const mesh = new Mesh(this.puffGeometry, this.smokeMaterial);
      mesh.position.set(def.length * 0.3, 1 + i * 0.32, (i % 2 ? 1 : -1) * 0.12);
      mesh.scale.setScalar(1 + i * 0.25);
      smoke.add(mesh);
    }
    const fire = new Mesh(this.puffGeometry, this.fireMaterial);
    fire.position.set(def.length * 0.3, 0.9, 0);
    fire.scale.set(1.8, 2.8, 1.3);
    parent.add(fire);
    return { smoke, fire };
  }
  /** The state of a car id (created on first use). */
  private car(id: number): CarState {
    let state = this.cars.get(id);
    if (!state) this.cars.set(id, (state = { variants: new Map(), paintCopies: new Map() }));
    return state;
  }
  /** Forget every variant built for an id. */
  private dropCar(id: number): void {
    const state = this.cars.get(id);
    this.records.delete(id);
    this.cars.delete(id);
    if (state) this.releaseCar(state);
  }
  private releaseCar(state: CarState): void {
    for (const variant of state.variants.values()) {
      variant.parent.removeFromParent();
      this.releaseRecord(variant);
    }
    for (const material of state.paintCopies.values()) material.dispose();
  }
  update(alpha: number): void {
    const cars = this.world.vehicles!.cars;
    for (const [id, record] of this.records) {
      const car = cars.get(id);
      if (!car || record.model.userData.assetId !== car.physics.def.asset) this.dropCar(id);
    }
    for (const [id, car] of cars) {
      let record = this.records.get(id);
      const distance = Math.hypot(car.entity.transform.x - this.view.cameraTarget.x, car.entity.transform.z - this.view.cameraTarget.z);
      const lod = modelLod(distance, record?.lod, this.low);
      const decay = car.entity.vehicle!.decay;
      if (!record || record.lod !== lod || record.decay !== decay) {
        if (!this.pending.has(id)) {
          this.pending.set(
            id,
            this.addCar(id).finally(() => {
              this.pending.delete(id);
            }),
          );
        }
        record = this.records.get(id);
        if (!record) continue;
      }
      const body = car.physics,
        p = body.transform,
        prev = body.previous,
        state = car.entity.vehicle!;
      record.parent.visible = !car.entity.hidden;
      if (body.body.isKinematic()) this.rideFeel(record, body, state);
      record.parent.position.set(lerp(prev.x, p.x, alpha), lerp(prev.y, p.y, alpha), lerp(prev.z, p.z, alpha));
      record.parent.quaternion.copy(body.previousRotation).slerp(this.chassisRotation.copy(body.rotation), alpha);
      // The squash reaction is presentation only: keep Rapier's hull grounded
      // while the drawn chassis gives a brief, readable bump over the victim.
      if (car.bumpAt !== undefined) {
        const age = (this.world.tick + alpha - car.bumpAt) / 18;
        const pitch = age >= 0 && age < 1 ? 0.08 * Math.sin(2 * Math.PI * age) : 0;
        record.model.rotation.z = record.feel.restPitch + pitch;
        if (age >= 0 && age < 1) {
          const bump = Math.sin(Math.PI * age);
          record.parent.position.y += 0.12 * bump;
        }
      }
      this.poseWheels(record, body, alpha);
      // Rapier drives on the flat y = 0 plane while the district draws its roads 5 cm above it (and kerbs, paint, paving
      // higher): rest the car on the drawn ground, each wheel on its own spot.
      // A scripted fall already supplies world height. Ground settling would pull the hull
      // into the gully a second time and lift each wheel back onto a different road lip.
      if (this.ground && !state.scripted) this.settleOnGround(record, body, this.ground);
      this.updateDoors(id, record, body, alpha);
      this.updateOccupants(id, record, alpha);
      this.updateLamps(id, car, record, alpha);
    }
    this.updateObstacles();
  }
  /** Small suspension response on the passenger ride; tyres still settle independently on drawn ground below. */
  private rideFeel(record: Record, body: Car['physics'], state: NonNullable<Car['entity']['vehicle']>): void {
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
  private poseWheels(record: Record, body: Car['physics'], alpha: number): void {
    for (let i = 0; i < record.wheels.length; i++) {
      const index = i < 4 ? i : i - 2;
      const wheel = record.wheels[i],
        physics = body.wheels[index],
        previous = body.previousWheels[index];
      wheel.node.rotation.y = wheel.steer + lerp(previous.steer, physics.steer, alpha);
      wheel.node.rotation.z = wheel.spin + lerp(previous.rotation, physics.rotation, alpha);
      wheel.node.position.y = wheel.y + body.def.suspension - lerp(previous.suspension, physics.suspension, alpha);
    }
  }
  /** Rapier drives on the flat y = 0 plane while the district draws its roads above it: rest each supported wheel on its drawn ground. */
  private settleOnGround(record: Record, body: Car['physics'], drawnGround: NonNullable<VehicleView['ground']>): void {
    // Terrain fitting is a visual correction for supported tyres. Applying it to
    // airborne wheels snaps them down to the road below a ramp, hiding the tyres
    // inside the ramp while the chassis is still in the air.
    const supported = record.wheels.map((_, i) => {
      const index = i < 4 ? i : i - 2;
      return body.previousWheels[index].contact || body.wheels[index].contact;
    });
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
  /** Door leaves open through enter/exit transitions and while an exiting courier stands in the sweep. */
  private updateDoors(id: number, record: Record, body: Car['physics'], alpha: number): void {
    const p = body.transform,
      state = this.world.vehicles!.cars.get(id)!.entity.vehicle!;
    const transition = this.world.vehicles!.transition;
    const storyApproach = transition?.kind === 'enter' && presentationOf(this.world).vehicle?.storyVehicle?.(this.world)?.id === id;
    const driverElapsed =
      transition?.carId === id ? this.world.tick + alpha - 1 - transition.tick - (storyApproach ? 60 : 0) : carTransitionTicks;
    const passenger = state.passengers?.find(p => p.phase !== 'seated');
    const elapsed =
      driverElapsed < carTransitionTicks ? driverElapsed : passenger ? this.world.tick + alpha - 1 - passenger.started : carTransitionTicks;
    const side = driverElapsed < carTransitionTicks ? transition!.side : (passenger?.side ?? transition?.side ?? 1),
      player = this.world.entities.get(1)!;
    const dx = player.transform.x - p.x,
      dz = player.transform.z - p.z;
    const along = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw),
      out = side * (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw));
    // An exiting courier stands in the door sweep: keep it open until she steps clear.
    if (
      transition?.carId === id &&
      transition.kind === 'exit' &&
      elapsed >= 12 &&
      !player.hidden &&
      player.health.current > 0 &&
      Math.abs(along - body.def.doorX) < 0.8 &&
      out > body.def.width / 2 + 0.2 &&
      out < body.def.width / 2 + 1.25
    )
      record.doorHeldAt = this.world.tick + alpha - 1;
    const sinceHeld = (this.world.tick + alpha - 1 - record.doorHeldAt) / 18;
    const open = Math.max(carDoorWeight(elapsed), 1 - Math.max(0, Math.min(1, sinceHeld)));
    for (const [name, sign] of [
      ['doorL', 1],
      ['doorR', -1],
      ['door_near_0', 1],
      ['door_near_1', 1],
      ['door_far_0', -1],
      ['door_far_1', -1],
    ] as const) {
      const leaf = record.model.getObjectByName(name);
      if (!leaf) continue;
      leaf.userData.closedYaw ??= leaf.rotation.y;
      leaf.rotation.y = leaf.userData.closedYaw + (side === sign ? sign * open * 1.15 : 0);
    }
  }
  /** Hero rim, brake/siren lamps, the entry ring, char and damage smoke/fire. */
  private updateLamps(id: number, car: Car, record: Record, alpha: number): void {
    const body = car.physics,
      p = body.transform,
      state = car.entity.vehicle!;
    record.apc?.update(state.stage ?? 0, this.world.tick + alpha, state.braking);
    // Night readability (specs/06 §6): the survivor's rim moves to the hull she drives; she is hidden inside it.
    const rim = this.world.vehicles!.active === id ? 1 : 0;
    for (const material of record.paint) if (material instanceof PaletteMaterial) material.figureRim.value = rim;
    record.brake.color.set('#ff2d2d').multiplyScalar(record.decay || (record.apc && !record.apc.lightsOn) ? 0 : state.braking ? 4 : 0.15);
    for (let i = 0; i < record.sirens.length; i++)
      record.sirens[i].color
        .set(i === 0 ? '#ff2d2d' : '#2f6bff')
        .multiplyScalar(record.decay ? 0 : Math.floor(this.world.tick / 30) % 2 === i ? 4 : 0.1);
    record.door.position.y = 0.025 + body.def.suspension + body.def.wheelRadius + 0.15 - p.y;
    record.door.visible =
      presentationOf(this.world).vehicle?.driverDoorOpen?.(this.world, id) !== false &&
      !state.floor &&
      this.world.vehicles!.active === null &&
      car.entity.health.current > 0 &&
      this.world.tick >= car.noEnterUntil;
    // E27 burned variant: an exploded car chars to soot once (shared paint copies, no new materials).
    if ((state.damage === 'exploded') !== record.charred) {
      record.charred = state.damage === 'exploded';
      for (const m of record.paint) if ('char' in m) (m as unknown as { char: { value: number } }).char.value = record.charred ? 0.88 : 0;
    }
    record.smoke.visible = !state.floor && state.damage !== 'normal';
    record.fire.visible = state.damage === 'burning' || state.damage === 'exploded';
    record.smoke.position.y = (this.world.tick % 60) / 120;
  }
  /** Placeholder obstacle props and pooled obstacle debris. */
  private updateObstacles(): void {
    const stamp = ++this.propStamp;
    for (const item of this.world.vehicles!.obstacles.items) {
      if (productionObstacleAssets[item.entity.archetype]) continue;
      let mesh = this.props.get(item.entity.id, item.entity.archetype);
      if (!mesh) {
        mesh = new Mesh(this.propGeometry, this.materials.get(item.light ? 'orange' : 'asphalt'));
        mesh.scale.set(item.halfX * 2, 1, item.halfZ * 2);
        mesh.position.copy(item.entity.transform);
        mesh.castShadow = mesh.receiveShadow = true;
        this.props.set(item.entity.id, mesh, item.entity.archetype);
        this.add(mesh);
      }
      mesh.visible = !item.broken;
      mesh.userData.stamp = stamp;
    }
    // Obstacles the sim no longer lists.
    for (const [id, mesh] of this.props)
      if (mesh.userData.stamp !== stamp) {
        mesh.removeFromParent();
        this.props.delete(id);
      }
    for (let i = 0; i < this.world.vehicles!.obstacles.debris.length; i++) {
      const d = this.world.vehicles!.obstacles.debris[i];
      let mesh = this.debris[i];
      if (!mesh) {
        mesh = new Mesh(this.propGeometry, this.materials.get('woodWarm'));
        mesh.scale.setScalar(0.24);
        this.debris.push(mesh);
        this.add(mesh);
      }
      mesh.visible = d.expires > this.world.tick;
      if (mesh.visible) {
        mesh.position.copy(d.body.translation());
        mesh.quaternion.copy(d.body.rotation());
      }
    }
  }
  /** Hidden seated actors own occupants. Exits transfer their copy to a short door-opening transition. */
  private updateOccupants(id: number, record: Record, alpha: number): void {
    const car = this.world.vehicles!.cars.get(id)!,
      storyCar = presentationOf(this.world).vehicle?.storyVehicle?.(this.world);
    const transition = this.world.vehicles!.transition,
      elapsed = transition?.carId === id ? this.world.tick + alpha - 1 - transition.tick : carTransitionTicks;
    const wanted = this.wantedOccupants(id, car, transition, elapsed, storyCar);
    const ids = new Set(wanted.map(o => o.actorId));
    for (const occupant of this.occupants.values())
      if ((occupant.parent === record.model || occupant.parent === record.parent) && !ids.has(occupant.actorId)) occupant.visible = false;
    for (const w of wanted) {
      const entity = this.world.entities.get(w.actorId);
      const boarding = transition?.carId === id && transition.kind === 'enter' && elapsed < 42;
      const leaving = transition?.carId === id && transition.kind === 'exit' && elapsed < 12;
      if (!entity) continue;
      const passenger = car.entity.vehicle!.passengers?.find(p => p.id === w.actorId);
      const passengerLeaving = passenger?.phase === 'exit' && this.world.tick - passenger.started < 12;
      const asset = entity.survivor
        ? `char.courier-${entity.survivor.variant}`
        : entity.escort?.child
          ? 'npc.brother'
          : (entity.appearance?.asset ?? entity.civilian?.model ?? 'npc.firefighter-alive');
      const occupant = this.occupants.get(w.actorId);
      if (!occupant || occupant.asset !== asset) {
        this.occupants.request(w.actorId, asset);
        if (occupant) occupant.visible = false;
        continue;
      }
      if (!entity.hidden && !leaving && !passengerLeaving) {
        occupant.visible = false;
        continue;
      }
      if (leaving && w.actorId === 1) {
        // Preserve the last seated pose while the door opens, with no seated actor left in the car.
        if (occupant.parent === record.model) record.parent.attach(occupant);
        occupant.visible = true;
        continue;
      }
      if (occupant.parent !== record.model) record.model.add(occupant);
      occupant.visible = !(w.actorId === 1 && boarding);
      const { seat, target } = this.seatAndHands(record, w, car);
      const fit =
        car.physics.def.transport && w.driver
          ? 0.85
          : car.physics.def.id === 'vehicle.police'
            ? 0.62
            : car.physics.def.id === 'vehicle.fire-engine'
              ? 0.72
              : car.physics.def.id === 'vehicle.pickup' && asset === 'char.courier-female'
                ? 0.95
                : ['vehicle.sedan', 'vehicle.pickup', 'vehicle.suv'].includes(car.physics.def.id)
                  ? 0.85
                  : 1;
      // The female rig has shorter arms; lean into the pickup's high steering column.
      // The APC's authored seat already fits its narrow cab. The generic 20 cm car-seat slide put her shoes in the firewall.
      occupant.pose(
        seat,
        target,
        fit,
        car.physics.def.id === 'vehicle.pickup' && asset === 'char.courier-female' ? -0.65 : -0.5,
        car.physics.def.id === 'vehicle.military-apc' ? 0 : 0.2,
        entity.survivor?.gearTier ?? 0,
      );
      occupant.speak(
        !w.driver && speakingNpc(this.world, w.actorId) ? this.world.tick / 60 : undefined,
        viewConfigOf(this.world).actors.talkingPassengers ? record.model.getObjectByName('driverSeat') : undefined,
      );
    }
  }
  /** Who sits in this car this frame: the exiting courier, the driver, transport passengers and the scripted rescue crew. */
  private wantedOccupants(
    id: number,
    car: Car,
    transition: NonNullable<SimWorld['vehicles']>['transition'],
    elapsed: number,
    storyCar: ReturnType<NonNullable<NonNullable<ReturnType<typeof presentationOf>['vehicle']>['storyVehicle']>>,
  ): Occupancy[] {
    const wanted: { actorId: number; seat: string; driver: boolean }[] = [];
    if (transition?.carId === id && transition.kind === 'exit' && elapsed < 12)
      wanted.push({ actorId: 1, seat: storyCar?.id === id ? 'crewSeat0' : 'driverSeat', driver: storyCar?.id !== id });
    if (car.entity.vehicle!.driver !== null) wanted.push({ actorId: car.entity.vehicle!.driver!, seat: 'driverSeat', driver: true });
    for (const [i, passenger] of (car.entity.vehicle!.passengers ?? []).slice(0, car.physics.def.transport?.seats.length ?? 0).entries()) {
      if (this.world.entities.get(passenger.id)?.companion) continue; // Retained in the closed troop bay.
      if (passenger.phase !== 'exit' || this.world.tick - passenger.started < 12)
        wanted.push({ actorId: passenger.id, seat: `passenger${passenger.seat ?? i}`, driver: false });
    }
    // The scripted rescue ride owns its passengers outside the vehicle roster.
    // Add their seated copies explicitly while the world actors are hidden.
    if (storyCar?.id === id) {
      if (storyCar.seated && this.world.entities.get(1)?.hidden) wanted.push({ actorId: 1, seat: 'crewSeat0', driver: false });
      for (const [i, actorId] of storyCar.crewIds.entries()) {
        const actor = this.world.entities.get(actorId);
        if (actor?.hidden && actor.passengerOf === id)
          wanted.push({ actorId, seat: i === 0 ? 'driverSeat' : `crewSeat${i}`, driver: false });
      }
    }
    return wanted;
  }
  /** The occupant's seat node (or a fallback crew position) and, for drivers, the steering-wheel hand target. */
  private seatAndHands(record: Record, w: Occupancy, car: Car): { seat: Object3D; target: Vector3 | undefined } {
    let seat = record.model.getObjectByName(w.seat);
    if (!seat) {
      // Older fire-engine exports have only driverSeat. Keep the seven cab positions distinct until authored nodes load.
      const index = Number(w.seat.replace('crewSeat', ''));
      const fallback = this.occupants.seat(w.actorId);
      fallback.position.set(
        index === 0 ? 3.2 : index <= 2 ? 2.25 : 1.4,
        1.25,
        index === 0 ? 0.65 : index <= 2 ? (index === 1 ? -0.65 : 0.65) : (index - 4) * 0.65,
      );
      if (fallback.parent !== record.model) record.model.add(fallback);
      seat = fallback;
    }
    const wheel = w.driver ? record.model.getObjectByName('steeringWheel') : undefined;
    const target = w.driver ? new Vector3() : undefined;
    if (target) {
      if (wheel) record.model.worldToLocal(wheel.getWorldPosition(target));
      else {
        record.model.worldToLocal(seat.getWorldPosition(target));
        const offsets: { [id: string]: [number, number] } = {
          'vehicle.sedan': [0.56, 0.29],
          'vehicle.pickup': [0.58, 0.39],
          'vehicle.suv': [0.34, 0.35],
          'vehicle.police': [0.45, 0.22],
          'vehicle.ambulance': [0.49, 0.33],
          'vehicle.school-bus': [0.5, 0.35],
          'vehicle.fire-engine': [0.5, 0.35],
          'vehicle.military-apc': [0.4, 0.35],
        };
        const [x, y] = offsets[car.physics.def.id] ?? [0.5, 0.35];
        target.x += x;
        target.y += y;
      }
    }
    return { seat, target };
  }
  /** E25: the driven car's headlights/brake lights and emergency light bars, from the asset's authored anchors.
   * `aura` is the preset's survivor aura: while she drives, it becomes a soft pool around the hull. */
  pushLights(
    field: LightField,
    aura = 0,
    beam?: (position: Vector3, direction: Vector3, length: number, angleDeg: number, color: Color) => void,
  ): void {
    for (const [id, car] of this.world.vehicles!.cars) {
      const record = this.records.get(id),
        driven = this.world.vehicles!.active === id;
      if (record && driven && aura > 0) {
        const p = car.entity.transform,
          ground = this.world.districts?.groundHeight(p.x, p.z) ?? 0;
        field.push(
          footprint(
            {
              type: 'point',
              color: 'light_led_white',
              intensity: aura * 1.5,
              range: car.physics.def.length / 2 + 2.5,
              flicker: 'none',
              position: [p.x, ground + 2.4, p.z],
              direction: [0, -1, 0],
            },
            ground,
          ),
        );
      }
      if (!record || !this.lit(id)) continue;
      record.model.updateWorldMatrix(true, false);
      for (const a of anchorsFor(car.physics.def.asset)) {
        const beacon = a.type === 'beacon' || !!a.strobe;
        if ((!a.pool && !beacon) || (!driven && !beacon)) continue;
        // Authored level beams (APC, tank) threw a 20 m saturated wedge: dip them like the other low beams (~7 degrees),
        // warm white at 60% so the two pools do not burn out the dry ground.
        const level = a.type === 'spot' && a.direction[1] > -0.04;
        lampPosition.fromArray(a.position).applyMatrix4(record.model.matrixWorld);
        lampDirection
          .set(a.direction[0], level ? -0.12 : a.direction[1], a.direction[2])
          .normalize()
          .transformDirection(record.model.matrixWorld);
        const light = footprint(
          {
            ...a,
            ...(level ? { color: 'light_led_white' as const } : {}),
            position: lampPosition.toArray(),
            direction: lampDirection.toArray(),
          },
          this.world.districts?.groundHeight(lampPosition.x, lampPosition.z) ?? 0,
          id * 3.1,
        );
        // A moving driven headlight can promote the single nearby shadow map.
        // Stable ids let Lighting follow its position without counting every frame as a new promotion.
        if (driven && a.type === 'spot') {
          light.hero = true;
          light.drivenHeadlight = true;
          light.id = `vehicle-${id}-${a.name}`;
        }
        if (level) {
          light.r *= 0.6;
          light.g *= 0.6;
          light.b *= 0.6;
        }
        if (/brake/i.test(a.name) && !car.entity.vehicle!.braking) {
          light.r *= 0.3;
          light.g *= 0.3;
          light.b *= 0.3;
        }
        field.push(light);
        // E31 addendum: the driven hull's low beams also draw a soft visible cone (and its dust motes) in the night air.
        if (level && driven && beam)
          beam(
            lampPosition,
            lampDirection,
            Math.min(14, a.range * 0.6),
            Math.min(36, a.angle ?? 36),
            beamColor.set(lightPalette.light_led_white).multiplyScalar(a.intensity * 0.35),
          );
      }
    }
  }
  /** Whether this vehicle's lamps shine now (driven or emergency, intact, powered); Scene Lab gates on it. */
  lit(id: number): boolean {
    const car = this.world.vehicles!.cars.get(id),
      record = this.records.get(id);
    if (!car || !record) return false;
    return (
      !(
        (record.apc && !record.apc.lightsOn) ||
        record.decay ||
        car.entity.health.current <= 0 ||
        record.model.getObjectByName('lightsFront')?.userData.damagedLightOff
      ) &&
      (this.world.vehicles!.active === id || car.physics.def.emergency)
    );
  }
  feedback(event: VehicleFeedbackEvent, enabled: boolean): void {
    this.car(event.id).feedback = { ...event, position: { ...event.position } };
    this.bloodEnabled = enabled;
    const record = this.records.get(event.id);
    if (!record) return;
    // The side-projected blood mask stretches into a red band on the APC's
    // flat roof. Its dents, cracked glazing and smoke carry hull damage.
    record.blood = event.blood;
    for (const material of record.paint) material.bloodCoverage.value = enabled && !record.apc ? event.blood : 0;
  }
  setBloodEnabled(enabled: boolean): void {
    this.bloodEnabled = enabled;
    for (const record of this.records.values())
      for (const material of record.paint) material.bloodCoverage.value = enabled && !record.apc ? record.blood : 0;
  }
  async ready(): Promise<void> {
    await Promise.all([...this.pending.values(), this.occupants.ready()]);
    this.update(1);
    await this.occupants.ready();
    this.update(1);
  }
  /** Drawn ground height (GameView: the district's baked roads and paving); null where it draws none. */
  ground: ((x: number, z: number) => number | null) | null = null;
  private readonly spot = new Vector3();
  private wheelSpot(node: Object3D): [number, number] {
    this.spot.setFromMatrixPosition(node.matrixWorld);
    return [this.spot.x, this.spot.z];
  }
  /** Wheel nodes per vehicle entity (Scene Lab tyre-vs-ground probe). */
  private playerVehicle(): number | undefined {
    const rescue = presentationOf(this.world).vehicle?.storyVehicle?.(this.world);
    return this.world.vehicles?.active ?? (rescue?.seated ? rescue.id : undefined);
  }
  /** The scripted ride carries the hidden sim actor at chassis centre. Frame
   * the delivered crew seat instead, so close zoom keeps the courier in view. */
  rideFocus(out: Vector3): boolean {
    const storyCar = presentationOf(this.world).vehicle?.storyVehicle?.(this.world);
    const record = storyCar?.seated ? this.records.get(storyCar.id) : undefined;
    const seat = record?.model.getObjectByName('crewSeat0');
    const car = storyCar && this.world.vehicles?.cars.get(storyCar.id);
    if (!record || !seat || !car) return false;
    seat.getWorldPosition(out);
    record.parent.worldToLocal(out);
    out.applyQuaternion(car.physics.rotation).add(car.physics.transform);
    out.y += 0.7; // View follows transform.y minus the ordinary feet offset.
    return true;
  }
  /** Same-frame Scene Lab visibility probe; retain the player vehicle in the unobstructed reference. */
  probeVisibility(courier: boolean, environment: boolean): void {
    for (const [id, record] of this.records) record.parent.visible = !(this.playerVehicle() === id ? courier : environment);
  }
  private readonly occlusion = new SubjectOcclusion();
  private silhouette: { id: number; mode: 'normal' | 'full' | 'hidden'; shadows: Map<Mesh, boolean> } | undefined;
  /** Same-frame vehicle coverage probe. Disable its shadows in every pass so only body pixels differ. */
  silhouetteProbe(id: number, mode: 'normal' | 'full' | 'hidden' | 'restore'): boolean {
    const record = this.records.get(id);
    if (!record) throw new Error(`Vehicle silhouette probe: missing record ${id}`);
    const blocking = (this.cars.get(id)?.reveal?.on.value ?? 0) > 0.5;
    if (mode === 'restore') {
      for (const [mesh, cast] of this.silhouette?.shadows ?? []) mesh.castShadow = cast;
      record.parent.visible = true;
      this.silhouette = undefined;
    } else {
      if (!this.silhouette) {
        const shadows = new Map<Mesh, boolean>();
        record.model.traverse(node => {
          if (node instanceof Mesh) {
            shadows.set(node, node.castShadow);
            node.castShadow = false;
          }
        });
        this.silhouette = { id, mode, shadows };
      }
      this.silhouette.mode = mode;
    }
    return blocking;
  }
  /** Select cars after the camera and the complete reveal subject have their current frame poses. */
  courierOccluded = false;
  updateReveal(subject?: Box3, courier?: Box3): void {
    this.courierOccluded = false;
    if (subject) this.occlusion.setSubject(this.view.camera.position, subject);
    this.occlusion.setCore(courier);
    const ridden = this.playerVehicle();
    const onFoot = !this.world.entities.get(1)?.hidden;
    for (const [id, record] of this.records) {
      record.parent.updateWorldMatrix(true, false);
      const enabled = !!subject && id !== ridden && this.occlusion.blockedBy(record.bounds, record.parent.matrixWorld);
      const hidesHer = enabled && onFoot && this.occlusion.coreBlockedBy(record.bounds, record.parent.matrixWorld);
      // An on-foot courier behind a hull no longer punches a disc through it (read as a hole in the
      // truck). The hull stays whole; `courierOccluded` draws her in the foreground slice with the gold contour instead.
      const vehicle = record.model.userData.assetId?.startsWith('veh.');
      // No roof cutaway: a seated-crew roof-off cutaway showed the
      // fire-engine crew from above in an open box. Riders stay under the closed roof (visible only through the glazing); the
      // ridden vehicle is never its own occluder, and the hull disc only opens other vehicles for a seated courier.
      const reveal = this.cars.get(id)!.reveal!,
        full = this.silhouette?.id === id && this.silhouette.mode === 'full';
      reveal.on.value = +(enabled && !onFoot && !full);
      const apc = record.model.userData.assetId === 'veh.military-apc';
      const transportRoof = record.model.getObjectByName('transportRoof');
      if (transportRoof && apc) transportRoof.visible = true;
      if (hidesHer && vehicle) this.courierOccluded = true;
      if (this.silhouette?.id === id) record.parent.visible = this.silhouette.mode !== 'hidden';
    }
  }
  /** Complete drawn chassis, including wheels, for the player's bounded reveal. */
  playerBounds(out: Box3): boolean {
    const record = this.records.get(this.playerVehicle() ?? -1);
    if (!record) return false;
    record.parent.updateWorldMatrix(true, false);
    if (presentationOf(this.world).vehicle?.storyVehicle?.(this.world)?.seated) {
      // Clear only the occupied cab, retaining the rear equipment body. Seat
      // copies already have their fitted poses; no geometry bounds scan needed.
      out.makeEmpty();
      for (const occupant of this.occupants.values())
        if (occupant.parent === record.model && occupant.visible) {
          this.spot.set(occupant.position.x - 0.35, occupant.position.y - 0.6, occupant.position.z - 0.35);
          out.expandByPoint(this.spot);
          this.spot.set(occupant.position.x + 0.35, occupant.position.y + 0.8, occupant.position.z + 0.35);
          out.expandByPoint(this.spot);
        }
      out.applyMatrix4(record.model.matrixWorld);
    } else out.copy(record.bounds).applyMatrix4(record.parent.matrixWorld);
    return !out.isEmpty();
  }
  wheelNodes(): Map<number, Object3D[]> {
    return new Map([...this.records].map(([id, r]) => [id, r.wheels.map(w => w.node)]));
  }
  snapshot() {
    return [...this.records].map(([id, r]) => ({
      id,
      entryRingVisible: r.door.visible,
      apcDamage: r.apc?.snapshot() ?? null,
      transitionCouriers: [...this.occupants.values()]
        .filter(o => o.parent === r.parent && o.visible)
        .map(o => ({ actorId: o.actorId, asset: o.asset, phase: 'exit', position: o.position.toArray() })),
      doors: ['doorL', 'doorR', 'door_near_0', 'door_near_1', 'door_far_0', 'door_far_1'].flatMap(name => {
        const node = r.model.getObjectByName(name);
        let meshes = 0;
        node?.traverse(child => {
          if (child instanceof Mesh) meshes++;
        });
        return node ? [{ name, yaw: node.rotation.y, meshes }] : [];
      }),
      decay: r.decay ?? null,
      bloodCoverage: this.bloodEnabled ? r.blood : 0,
      windshieldBloodCoverage: this.bloodEnabled ? r.blood : 0,
      wheels: r.wheels.map(w => ({
        name: w.node.name,
        position: w.node.position.toArray(),
        contactOffset: w.contactOffset,
        spin: w.node.rotation.z,
        steer: w.node.rotation.y,
      })),
      brake: r.brake.color.r,
      sirens: r.sirens.map(s => s.color.toArray()),
      placeholder: !!r.model.userData.placeholder,
      occupants: [...this.occupants.values()]
        .filter(o => o.parent === r.model && o.visible)
        .map(o => ({ actorId: o.actorId, asset: o.asset, seated: true, position: o.position.toArray(), handGapM: [...o.handGapM] })),
    }));
  }
  private releaseRecord(record: Record): void {
    record.apc?.dispose();
    disposeTransportCab(record.model);
    record.door.geometry.dispose();
    record.brake.dispose();
    for (const material of record.sirens) material.dispose();
  }
  dispose(): void {
    this.disposed = true;
    const geometries = new Set<import('three').BufferGeometry>(),
      materials = new Set<MeshBasicNodeMaterial>();
    for (const { variants } of this.cars.values())
      for (const r of variants.values()) {
        this.releaseRecord(r);
        if (r.model.userData.placeholder)
          r.model.traverse(node => {
            if (node instanceof Mesh) {
              geometries.add(node.geometry);
              const m = node.material;
              if (!Array.isArray(m) && m instanceof MeshBasicNodeMaterial) materials.add(m);
            }
          });
      }
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const { paintCopies } of this.cars.values()) for (const material of paintCopies.values()) material.dispose();
    this.occupants.dispose();
    this.registry.dispose();
    this.propGeometry.dispose();
    this.puffGeometry.dispose();
    this.smokeMaterial.dispose();
    this.fireMaterial.dispose();
    this.records.clear();
    this.cars.clear();
    this.tyreContacts.clear();
    this.props.clear();
    this.debris.length = 0;
    this.clear();
  }
}

/** Test-only seam: the same VehicleView typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: VehicleView) =>
  target as unknown as { records: VehicleView['records']; cars: VehicleView['cars']; occupants: VehicleView['occupants'] };
