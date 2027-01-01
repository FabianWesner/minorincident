import { Group, Mesh, Vector3, Quaternion, type BufferGeometry, type Object3D } from 'three/webgpu';
import { AssetRegistry } from '../../../render/assets/registry';
import { catalog } from '../../../data/actions/catalog';
import { l9Course as cfg } from '../data';
import type { Materials } from '../../../render/Materials';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { axleShade, collapseAge } from './chassis';
import { l9Of } from '../access';
import { roofBag, swingArm } from './viaduct';
import { span, spanBays } from '../../../render/district/crossingSite/span';
import { jump, boost } from './jumpWorks';
import { pressedM, rollOntoSide } from '../../../render/district/parkedContact';

const { count: spanCount, length: spanLength, deckHeight } = spanBays;
const fallDelayTicks = 14,
  fallDurationTicks = 35;

/** Crushed cars around the jump of the wreck pile, from its middle; one lies on its side. */
export const wreckPile = [
  { dx: 8.5, dz: -6.4, yaw: 0.15 },
  { dx: 14.5, dz: -6.2, yaw: 2.6, onSide: true },
  { dx: -9, dz: -5.6, yaw: 1.2 },
];
export const pileAsset = 'veh.saloon';
/** Puts one of them on level ground at `x`, `z`. */
export function placeWreck(wreck: Object3D, size: { y: number; z: number }, x: number, z: number, { yaw, onSide }: (typeof wreckPile)[number]): void {
  wreck.position.set(x, 0, z);
  wreck.rotation.y = yaw;
  if (onSide) rollOntoSide(wreck, size, pressedM);
}

/** Only pieces that move with the vehicle, change state or share the
 * driveable surfaces' exact geometry. Static signs belong to the district. */
export class L9Props extends Group {
  private readonly bridge: Group[] = [];
  private readonly gate = new Group();
  private readonly bridgeGate = new Group();
  private readonly shade = axleShade();
  private readonly rack = new Group();
  private readonly registry: AssetRegistry;
  private readonly positionV = new Vector3();
  private readonly rotationQ = new Quaternion();
  private readonly geometry = new Set<BufferGeometry>();
  constructor(
    private readonly world: SimWorld,
    materials: Materials,
    low = false,
  ) {
    super();
    this.registry = new AssetRegistry(() => {}, { materials });
    const finish = materials.fromVertexColors('crossing:structure');
    const install = (parent: Group, geo: BufferGeometry, x = 0, z = 0) => {
      this.geometry.add(geo);
      const m = new Mesh(geo, finish);
      m.receiveShadow = m.castShadow = true;
      m.position.set(x, 0, z);
      parent.add(m);
    };
    install(this.rack, roofBag().geometry());
    install(this.gate, swingArm(cfg.gate.halfZ).geometry());
    this.gate.position.x = cfg.gate.x;
    install(this.bridgeGate, swingArm(cfg.bridgeGate.halfZ).geometry());
    this.bridgeGate.position.x = cfg.bridgeGate.x;
    this.add(this.gate, this.bridgeGate, this.rack, this.shade.mesh);
    const geo = span(low).geometry();
    for (let i = 0; i < spanCount; i++) {
      const bay = new Group();
      install(bay, geo);
      bay.position.set(spanBays.fromX + i * spanLength, deckHeight, cfg.bridge.z);
      this.bridge.push(bay);
      this.add(bay);
    }
    for (const ramp of cfg.ramps) install(this, jump(ramp, low).geometry(), ramp.x, ramp.z);
    const marks = boost().geometry();
    for (const b of cfg.boosts) install(this, marks, b.x, b.z);
  }
  /** Compile both gate variants before the crossing can reveal them. */
  warm(): () => void {
    const gate = this.gate.visible,
      bridge = this.bridgeGate.visible;
    this.gate.visible = this.bridgeGate.visible = true;
    return () => {
      this.gate.visible = gate;
      this.bridgeGate.visible = bridge;
    };
  }
  async load(): Promise<void> {
    // The wreck-pile jump reads as one: crushed cars flank its landing block (render only, outside the flight path). All on the far (north) side; one on the camera side drew see-through when it stood between the camera and the APC.
    const pile = cfg.ramps.find(r => r.id === 'wreck-pile');
    if (pile)
      for (const car of wreckPile) {
        const wreck = await this.registry.loadAsset(pileAsset, 'lod1', 'wrecked');
        placeWreck(wreck, this.registry.definition(pileAsset).dimensions, pile.x + car.dx, pile.z + car.dz, car);
        wreck.traverse(node => {
          if (node instanceof Mesh) node.castShadow = node.receiveShadow = true;
        });
        this.add(wreck);
      }
    for (const [i, id] of ['weapon.shotgun', 'weapon.army-mg', 'weapon.handgun'].entries()) {
      const model = await this.registry.loadAsset(catalog[id].viewAssetId, 'lod1');
      model.position.set(0.15, i * 0.3, 0);
      model.scale.setScalar(0.8);
      model.rotation.z = Math.PI / 2;
      this.rack.add(model);
    }
  }
  update(alpha = 1): void {
    const crash = l9Of(this.world.systems.missions),
      s = crash?.state,
      driving = s?.driving;
    if (!s || !driving) return;
    const car = this.world.entities.get(s.carId)!,
      age = collapseAge(s, this.world.tick + alpha);
    this.gate.visible = driving.gateClosed;
    this.bridgeGate.visible = !driving.evacuationDone;
    for (const [i, span] of this.bridge.entries()) {
      const fall = Math.max(0, Math.min(1, (age - i * fallDelayTicks) / fallDurationTicks));
      span.rotation.z = fall * spanBays.roll;
      span.position.y = deckHeight - fall * spanBays.drop;
    }
    const p = car.transform;
    if (age < 0) {
      const body = this.world.systems.vehicles?.cars.get(s.carId)?.physics;
      if (body) {
        // Match VehicleView's interpolated chassis, including ramp pitch/roll.
        // A tick-pose rack slid through the interpolated roof between sim ticks.
        this.rack.quaternion.copy(body.previousRotation).slerp(this.rotationQ.copy(body.rotation), alpha);
        this.positionV.set(-2.2, 0.35, 0).applyQuaternion(this.rack.quaternion);
        this.rack.position.set(
          body.previous.x + (p.x - body.previous.x) * alpha,
          body.previous.y + (p.y - body.previous.y) * alpha,
          body.previous.z + (p.z - body.previous.z) * alpha,
        );
        this.shade.place(this.rack.position, this.rack.quaternion);
        this.rack.position.add(this.positionV);
      } else {
        this.rack.position.set(p.x - Math.cos(p.yaw) * 2.2, p.y + 0.35, p.z + Math.sin(p.yaw) * 2.2);
        this.rack.rotation.set(0, p.yaw, 0);
        this.shade.place(this.positionV.set(p.x, p.y, p.z), this.rack.quaternion);
      }
    } else {
      this.shade.mesh.visible = false;
      const from = s.fallFrom ?? s.from,
        fall = Math.min(2.5, age / 60);
      this.rack.position.set(
        from.x + Math.cos(from.yaw) * Math.min(10, fall * 5) - 2,
        Math.max(-4.4, from.y + 0.5 - fall * fall * 3),
        from.z + Math.min(5, fall * 2),
      );
      this.rack.rotation.set(fall * 2.5, from.yaw, fall * 1.7);
    }
  }
  dispose(): void {
    this.registry.dispose();
    this.shade.dispose();
    for (const geo of this.geometry) geo.dispose();
  }
}
