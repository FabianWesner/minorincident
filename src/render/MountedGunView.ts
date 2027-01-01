import { Group, Mesh, Vector3, type Material, type Object3D, type WebGPURenderer } from 'three/webgpu';
import { PaletteMaterial } from './PaletteMaterial';
import { keepBehind } from './SeeThrough';
import { AssetRegistry } from './assets/registry';
import type { SimWorld } from '../sim/root/SimWorld';
import type { Materials } from './Materials';

/** How far the drawn gun may run ahead of the sim's while she looks along it, radians. */
const lookLead = 0.12;
const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * E32 §5.7: draws the manned rotary minigun (`wpn.minigun-mounted`) where `world.mountedGun` stands. The base stays put, the
 * `yawNode` node turns to the aim, the `barrels` node spins with the sim's barrel angle, and the `heatGlow` sleeves show while the gun
 * is hot or locked. A level that installs a mounted gun must not also place `wpn.minigun-mounted` as a static prop.
 */
export class MountedGunView extends Group {
  private readonly surfaces = new Map<PaletteMaterial, PaletteMaterial>();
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
  /** As drawn: the way the barrels point (from +x towards +z) and how far up, radians. */
  facing = 0;
  pitch = 0;
  private before = 0;
  private now = 0;
  private tick = -1;
  constructor(
    private readonly world: SimWorld,
    private readonly low: boolean,
    materials: Materials,
    renderer: WebGPURenderer,
    private readonly warm?: (model: Object3D) => Promise<void>,
  ) {
    super();
    this.registry = new AssetRegistry(() => undefined, { renderer, materials });
    this.visible = false;
  }
  /** Starts the model load once; resolves when the gun is drawable. */
  ready(): Promise<void> {
    return (this.loading ??= this.registry.loadAsset('wpn.minigun-mounted', this.low ? 'low' : 'high').then(async model => {
      if (this.disposed) return;
      // Streaming may bring the gun into residency after the level's loading
      // warm-up. Keep it hidden until its gameplay HDR programs are ready too.
      // The barrel can swing across the lens. Only its foreground pixels open,
      // and only from Behind. Never change the palette shared with other props.
      const surface = (source: Material) => {
        if (!(source instanceof PaletteMaterial)) return source;
        let copy = this.surfaces.get(source);
        if (!copy) {
          copy = source.frozenCopy();
          copy.maskNode = keepBehind();
          this.surfaces.set(source, copy);
        }
        return copy;
      };
      model.traverse(node => {
        if (node instanceof Mesh) node.material = Array.isArray(node.material) ? node.material.map(surface) : surface(node.material);
      });
      await this.warm?.(model);
      if (this.disposed) return;
      this.model = model;
      this.add(model);

      this.yawNode = model.getObjectByName('pivot') ?? null;
      this.barrels = model.getObjectByName('barrels') ?? null;
      this.elevation = model.getObjectByName('elevation') ?? null;
      this.glow = model.getObjectByName('heatGlow') ?? null;
      this.muzzleNode = model.getObjectByName('muzzle') ?? null;
    }));
  }
  /** Pose between two ticks of the sim. Behind her own eyes (`eye`) the gun goes along with her look, as far as it can follow. */
  update(alpha = 1, eye?: { heading: number; pitch: number }): void {
    const gun = this.world.systems.mountedGun;
    this.visible = !!gun && !!this.model;
    if (!gun || !this.model) return;
    if (this.tick !== this.world.tick) {
      const aim = Math.atan2(gun.aim.z, gun.aim.x);
      this.before = this.world.tick - this.tick > 3 || this.tick > this.world.tick ? aim : this.now;
      this.now = aim;
      this.tick = this.world.tick;
    }
    this.facing = this.before + wrap(this.now - this.before) * alpha;
    if (eye && gun.mounted) {
      this.facing = this.now + Math.max(-lookLead, Math.min(lookLead, wrap(eye.heading - this.now)));
      this.pitch = -eye.pitch * gun.arrival;
    } else this.pitch += (gun.elevation - this.pitch) * 0.25;
    this.pose();
  }
  private pose(): void {
    const gun = this.world.systems.mountedGun!,
      { placement } = gun;
    this.position.set(placement.x, placement.y, placement.z);
    // Layout convention: a positive placement yaw (degrees) turns the asset's +x front towards -z, like three's rotation.y.
    this.rotation.y = (placement.yaw * Math.PI) / 180;
    if (this.yawNode) this.yawNode.rotation.y = -this.facing - this.rotation.y;
    if (this.elevation) this.elevation.rotation.z = this.pitch;
    if (this.barrels) this.barrels.rotation.x = gun.gun.angle;
    if (this.glow) this.glow.visible = gun.gun.heat >= 0.6 || gun.gun.locked;
  }
  /** Muzzle at the shot tick for an aim direction (the event precedes the render frame). */
  muzzle(direction: { x: number; y?: number; z: number }): Vector3 | null {
    const gun = this.world.systems.mountedGun;
    if (!gun || !this.model || !this.yawNode || !this.muzzleNode) return null;
    this.pose();
    this.yawNode.rotation.y = -Math.atan2(direction.z, direction.x) - this.rotation.y;
    if (this.elevation && direction.y !== undefined) this.elevation.rotation.z = Math.atan(direction.y);
    this.updateWorldMatrix(true, true);
    return this.muzzleNode.getWorldPosition(this.scratch);
  }
  dispose(): void {
    this.disposed = true;
    this.removeFromParent();
    for (const material of this.surfaces.values()) material.dispose();
    this.surfaces.clear();
    void this.registry.dispose();
  }
}
