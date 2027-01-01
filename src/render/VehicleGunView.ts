import { Color, Group, Vector3, type BufferGeometry, type Camera, type Mesh, type Object3D, type WebGPURenderer } from 'three/webgpu';
import { AssetRegistry } from './assets/registry';
import { minigun } from '../data/minigun';
import type { SimWorld } from '../sim/root/SimWorld';
import type { Materials } from './Materials';

/** Presentation of a vehicle gun mount: the drawn base height on the vehicle model and the model scale. */
export interface VehicleGunLook {
  /** Base height above the vehicle model's origin (its ground plane), metres. */ baseY: number;
  scale: number;
}
const defaultLook: VehicleGunLook = { baseY: 2.15, scale: 0.9 };
/**
 * PO 2026-12-16 ("this needs to be visible from the outside too", and from the cab): when the camera rides inside the carrying hull
 * (an eye-level cab lens) the roof gun is behind and above the eye, so a second copy of the gun is drawn in the cab picture: its
 * barrels reach in from the upper windscreen between mirror and radar, aim where the roof gun aims, spin with it, and
 * the shots leave from its muzzle. `eyeM` is how close the camera must be to the hull centre to count as inside.
 */
const cabLook = {
  right: 0.31,
  minScale: 0.55,
  up: 1.16,
  forward: 0.45,
  scale: 0.19,
  eyeM: 4.5,
  swing: 0.23,
  toe: 0.06,
  dip: 0.16,
} as const;

/** From the cab only the underside of the barrels is in the picture, black before the sky. There they are of bright steel with brass
 * clamps, so that they read as a gun. */
const cabMetal = { dark: 0.045, steel: new Color('#b4c0bd'), clamp: new Color('#d09a4c') };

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
  private readonly cabGeometry: BufferGeometry[] = [];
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
  /** The barrels of the cab copy in their own colours. */
  private polish(mesh: Mesh): void {
    const geometry = (mesh.geometry = mesh.geometry.clone()),
      colors = geometry.getAttribute('color');
    this.cabGeometry.push(geometry);
    if (!colors) return;
    for (let i = 0; i < colors.count; i++) {
      const light = colors.getX(i) * 0.2126 + colors.getY(i) * 0.7152 + colors.getZ(i) * 0.0722,
        { r, g, b } = light < cabMetal.dark ? cabMetal.steel : cabMetal.clamp;
      colors.setXYZ(i, r, g, b);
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
        // Packing strips mesh names. Hide the mount by its rigid owners, leaving the
        // nested barrel cluster, heat glow and muzzle socket on their original pivots.
        cab.traverse(node => {
          node.frustumCulled = false;
          const owner = node.parent?.name;
          if ((node as Mesh).isMesh && (owner === 'pivot' || owner === 'elevation')) node.visible = false;
          if ((node as Mesh).isMesh && owner === 'barrels') this.polish(node as Mesh);
        });
        await this.warm?.(cab);
        if (this.disposed) return;
        this.cabModel = cab;
        // The group origin is the barrel axis (the elevation joint), so the aim turns the barrels in place.
        cab.position.set(0, -minigun.muzzleHeightM, 0);
        this.cab.add(cab);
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
    if (!this.visible || !gun || !car || !hull || !this.model) {
      this.cab.visible = false;
      return;
    }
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
    // Inside the hull and looking along its heading (a QA or photo camera parked beside the hull does not count).
    const p = car.entity.transform;
    camera.getWorldDirection(this.cabTarget);
    const ahead = this.cabTarget.x * Math.cos(p.yaw) - this.cabTarget.z * Math.sin(p.yaw);
    return Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < cabLook.eyeM && ahead > 0.7 ? camera : null;
  }
  /** Places the cab copy in camera space and turns its barrels toward the roof gun's aim point. */
  private poseCab(aim: { x: number; z: number }, elevation: number): void {
    const camera = this.inCab();
    this.cab.visible = !!camera;
    // Keep the mount active for shot events, but draw only one barrel cluster.
    if (this.model) this.model.visible = !camera;
    if (!camera) return;
    camera.updateMatrixWorld();
    // The reciprocal horizontal projection scale gives the half-width at one metre.
    // Bring the barrel inward as the windscreen narrows and limit its sweep over the road.
    const halfWidth = 1 / camera.projectionMatrix.elements[0];
    const width = Math.min(1, halfWidth);
    const swing = cabLook.swing * width;
    this.cab.scale.setScalar(cabLook.scale * Math.max(cabLook.minScale, width));
    const halfHeight = 1 / camera.projectionMatrix.elements[5];
    this.cab.position
      .set(cabLook.right * width * halfWidth, (cabLook.up + 0.05 * (1 - width)) * halfHeight, -1)
      .multiplyScalar(cabLook.forward)
      .applyMatrix4(camera.matrixWorld);
    // The gun's +x is its barrel axis. It points along the view, turned toward the roof gun's bearing by at most `swing`, and dips a
    // little toward the road (the eye looks slightly down), so the barrels always read above the road.
    camera.getWorldDirection(this.cabTarget);
    const viewYaw = -Math.atan2(this.cabTarget.z, this.cabTarget.x),
      aimYaw = -Math.atan2(aim.z, aim.x),
      turn = Math.atan2(Math.sin(aimYaw - viewYaw), Math.cos(aimYaw - viewYaw));
    const yaw = viewYaw + Math.max(-swing, Math.min(swing, turn)) + cabLook.toe;
    this.cab.rotation.set(0, yaw, Math.max(-0.2, Math.min(0.1, elevation)) - cabLook.dip, 'YZX');
    const gun = this.world.systems.vehicleGun!;
    if (this.cabBarrels) this.cabBarrels.rotation.x = gun.gun.angle;
    if (this.cabGlow) this.cabGlow.visible = gun.gun.locked;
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
    for (const geometry of this.cabGeometry) geometry.dispose();
    void this.registry.dispose();
  }
}
