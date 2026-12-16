import { Group, Vector3, type Camera, type Object3D, type WebGPURenderer } from 'three/webgpu';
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
 * PO 2026-12-16 ("this needs to be visible from the outside too", and from the cab): when the camera rides inside the carrying hull
 * (an eye-level cab lens) the roof gun is behind and above the eye, so a second copy of the gun is drawn in the cab picture: its
 * barrels reach in from the upper right (camera space: right, up, forward metres), aim where the roof gun aims, spin with it, and
 * the shots leave from its muzzle. `eyeM` is how close the camera must be to the hull centre to count as inside.
 */
const cabLook = { right: 0.62, up: 0.1, forward: 0.55, scale: 0.42, eyeM: 4.5 } as const;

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
  /** The cab-picture copy (scene child, posed in camera space); shown only while the camera rides in the hull. */
  readonly cab = new Group();
  private cabModel: Object3D | null = null;
  private cabBarrels: Object3D | null = null;
  private cabMuzzle: Object3D | null = null;
  private cabGlow: Object3D | null = null;
  private readonly cabTarget = new Vector3();
  constructor(
    private readonly world: SimWorld,
    private readonly low: boolean,
    materials: Materials,
    renderer: WebGPURenderer,
    /** The drawn model of a vehicle, if it is loaded. */
    private readonly vehicleModel: (id: number) => Object3D | undefined,
    private readonly look: VehicleGunLook = defaultLook,
    private readonly warm?: (model: Object3D) => Promise<void>,
    /** The rendering camera (the cab copy is posed in its space). */
    private readonly camera?: () => Camera,
  ) {
    super();
    this.registry = new AssetRegistry(() => undefined, { renderer, materials });
    this.visible = false;
    this.cab.visible = false;
  }
  /** Hide the deck base and collision helpers: the hull carries this gun. */
  private static strip(model: Object3D): void {
    for (const name of ['body', 'body_pal_picketWhite']) {
      const node = model.getObjectByName(name);
      if (node) node.visible = false;
    }
  }
  ready(): Promise<void> {
    return (this.loading ??= this.registry.loadAsset('wpn.minigun-mounted', this.low ? 'low' : 'high').then(async model => {
      if (this.disposed) return;
      VehicleGunView.strip(model);
      const cab = this.camera ? await this.registry.loadAsset('wpn.minigun-mounted', 'high') : null;
      if (this.disposed) return;
      if (cab) {
        VehicleGunView.strip(cab);
        // Only the barrel assembly reads in the cab picture; the post would fill the windscreen corner.
        for (const name of ['pivot_pal_picketWhite']) {
          const node = cab.getObjectByName(name);
          if (node) node.visible = false;
        }
        cab.traverse(node => (node.frustumCulled = false));
        await this.warm?.(cab);
        if (this.disposed) return;
        this.cabModel = cab;
        this.cab.add(cab);
        this.cab.scale.setScalar(cabLook.scale);
        this.cabBarrels = cab.getObjectByName('barrels') ?? null;
        this.cabMuzzle = cab.getObjectByName('muzzle') ?? null;
        this.cabGlow = cab.getObjectByName('heatGlow') ?? null;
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
    this.poseCab(gun.aim, gun.elevation);
  }
  /** The camera rides inside the carrying hull (cab lens) while its driver mans the gun. */
  private inCab(): Camera | null {
    const gun = this.world.systems.vehicleGun,
      car = gun ? this.world.systems.vehicles?.cars.get(gun.carId) : undefined,
      camera = this.camera?.();
    if (!gun || !car || !camera || !this.cabModel || !gun.manned()) return null;
    const p = car.entity.transform;
    return Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < cabLook.eyeM ? camera : null;
  }
  /** Places the cab copy in camera space and turns its barrels toward the roof gun's aim point. */
  private poseCab(aim: { x: number; z: number }, elevation: number): void {
    const camera = this.inCab();
    this.cab.visible = !!camera;
    if (!camera) return;
    camera.updateMatrixWorld();
    this.cab.position.set(cabLook.right, cabLook.up, -cabLook.forward).applyMatrix4(camera.matrixWorld);
    // The gun's +x is its barrel axis: aim it at a point 25 m out along the roof gun's bearing and pitch.
    this.cabTarget.set(
      this.cab.position.x + aim.x * 25,
      this.cab.position.y + Math.tan(elevation) * 25 - 1.2,
      this.cab.position.z + aim.z * 25,
    );
    const dx = this.cabTarget.x - this.cab.position.x,
      dy = this.cabTarget.y - this.cab.position.y,
      dz = this.cabTarget.z - this.cab.position.z;
    this.cab.rotation.set(0, -Math.atan2(dz, dx), Math.atan2(dy, Math.hypot(dx, dz)), 'YZX');
    const gun = this.world.systems.vehicleGun!;
    if (this.cabBarrels) this.cabBarrels.rotation.x = gun.gun.angle;
    if (this.cabGlow) this.cabGlow.visible = gun.gun.heat >= 0.6 || gun.gun.locked;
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
    if (this.cab.visible && this.cabMuzzle) {
      this.poseCab(direction, direction.y === undefined ? gun.elevation : Math.atan(direction.y));
      this.cab.updateWorldMatrix(true, true);
      return this.cabMuzzle.getWorldPosition(this.scratch);
    }
    this.aimAt(direction, direction.y === undefined ? gun.elevation : Math.atan(direction.y), car.entity.transform.yaw);
    this.updateWorldMatrix(true, true);
    return this.muzzleNode.getWorldPosition(this.scratch);
  }
  dispose(): void {
    this.disposed = true;
    this.removeFromParent();
    this.cab.removeFromParent();
    void this.registry.dispose();
  }
}
