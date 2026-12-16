import { Group, Vector3, type Object3D, type WebGPURenderer } from 'three/webgpu';
import { AssetRegistry } from './assets/registry';
import type { SimWorld } from '../sim/root/SimWorld';
import type { Materials } from './Materials';

/** Presentation of a vehicle gun mount: the drawn base height on the vehicle model and the model scale. */
export interface VehicleGunLook {
  /** Base height above the vehicle model's origin (its ground plane), metres. */ baseY: number;
  scale: number;
}
const defaultLook: VehicleGunLook = { baseY: 2.2, scale: 0.8 };

/**
 * Draws `world.vehicleGun` (a driver-fired roof minigun) as the rotary minigun asset (`wpn.minigun-mounted`) parented to the carrying
 * vehicle's drawn model, so it rides every lean, bump and jump of the hull. The deck base is hidden (the hull roof is the base); the
 * `pivot` node turns to the aim relative to the hull, `elevation` pitches, `barrels` spin with the sim, `heatGlow` shows while hot.
 */
export class VehicleGunView extends Group {
  private readonly registry: AssetRegistry;
  private model: Object3D | null = null;
  private yawNode: Object3D | null = null;
  private elevation: Object3D | null = null;
  private barrels: Object3D | null = null;
  private glow: Object3D | null = null;
  private muzzleNode: Object3D | null = null;
  private loading: Promise<void> | null = null;
  private disposed = false;
  private readonly scratch = new Vector3();
  constructor(
    private readonly world: SimWorld,
    private readonly low: boolean,
    materials: Materials,
    renderer: WebGPURenderer,
    /** The drawn model of a vehicle, if it is loaded. */
    private readonly vehicleModel: (id: number) => Object3D | undefined,
    private readonly look: VehicleGunLook = defaultLook,
    private readonly warm?: (model: Object3D) => Promise<void>,
  ) {
    super();
    this.registry = new AssetRegistry(() => undefined, { renderer, materials });
    this.visible = false;
  }
  ready(): Promise<void> {
    return (this.loading ??= this.registry.loadAsset('wpn.minigun-mounted', this.low ? 'low' : 'high').then(async model => {
      if (this.disposed) return;
      // The deck platform and its collision helpers belong to the ground emplacement; the hull roof carries this gun.
      for (const name of ['body', 'body_pal_picketWhite']) {
        const node = model.getObjectByName(name);
        if (node) node.visible = false;
      }
      await this.warm?.(model);
      if (this.disposed) return;
      this.model = model;
      this.add(model);
      this.scale.setScalar(this.look.scale);
      this.yawNode = model.getObjectByName('pivot') ?? null;
      this.barrels = model.getObjectByName('barrels') ?? null;
      this.elevation = model.getObjectByName('elevation') ?? null;
      this.glow = model.getObjectByName('heatGlow') ?? null;
      this.muzzleNode = model.getObjectByName('muzzle') ?? null;
    }));
  }
  /** Pose from the sim: call once per rendered frame. */
  update(): void {
    const gun = this.world.systems.vehicleGun,
      car = gun ? this.world.systems.vehicles?.cars.get(gun.carId) : undefined,
      hull = gun ? this.vehicleModel(gun.carId) : undefined;
    this.visible = !!gun && !!car && !!hull && !!this.model && !car.entity.hidden;
    if (!gun || !car || !hull || !this.model) return;
    if (this.parent !== hull) hull.add(this);
    // Vehicle model frame: +x forward, +z to the vehicle's left, y up from its ground plane.
    this.position.set(gun.mount.forwardM, this.look.baseY, gun.mount.leftM);
    this.aimAt(gun.aim, gun.elevation, car.entity.transform.yaw);
    if (this.barrels) this.barrels.rotation.x = gun.gun.angle;
    if (this.glow) this.glow.visible = gun.gun.heat >= 0.6 || gun.gun.locked;
  }
  private aimAt(aim: { x: number; z: number }, elevation: number, hullYaw: number): void {
    if (this.yawNode) this.yawNode.rotation.y = -Math.atan2(aim.z, aim.x) - hullYaw;
    if (this.elevation) this.elevation.rotation.z = elevation;
  }
  /** Muzzle at the shot tick for an aim direction (the event precedes the render frame). */
  muzzle(direction: { x: number; y?: number; z: number }): Vector3 | null {
    const gun = this.world.systems.vehicleGun,
      car = gun ? this.world.systems.vehicles?.cars.get(gun.carId) : undefined;
    if (!gun || !car || !this.muzzleNode || !this.visible) return null;
    this.aimAt(direction, direction.y === undefined ? gun.elevation : Math.atan(direction.y), car.entity.transform.yaw);
    this.updateWorldMatrix(true, true);
    return this.muzzleNode.getWorldPosition(this.scratch);
  }
  dispose(): void {
    this.disposed = true;
    this.removeFromParent();
    void this.registry.dispose();
  }
}
