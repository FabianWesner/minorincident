import {
  BoxGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshLambertNodeMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu';

export const bitLimit = 288;

/** Bounded pool of small plaster, brick and earth clods that settle on the ground and stay for the level. */
export class ImpactBits {
  readonly mesh: InstancedMesh;
  private count = 0;
  private cursor = 0;
  private serial = 0;
  private readonly matrix = new Matrix4();
  private readonly point = new Vector3();
  private readonly normal = new Vector3(0, 1, 0);
  private readonly quaternion = new Quaternion();
  private readonly size = new Vector3();
  private readonly color = new Color();

  constructor() {
    this.mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertNodeMaterial({ color: '#ffffff' }), bitLimit);
    this.mesh.name = 'impact-bits';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.empty();
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, this.color.set('#ffffff'));
  }
  get total() {
    return this.count;
  }
  /** Static chips that settle on the ground where they land. */
  add(x: number, z: number, n: number, spread: number, inks: readonly string[], ground: (x: number, z: number) => number): void {
    for (let i = 0; i < n; i++) {
      const seed = ++this.serial,
        a = seed * 2.39996,
        r = Math.sqrt((seed % 11) / 11) * spread,
        px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r,
        width = 0.04 + ((seed * 7) % 5) * 0.015,
        height = 0.018 + ((seed * 5) % 4) * 0.009;
      // Average the four corners so a clod never floats over a kerb or slope.
      const h =
        (ground(px - width * 0.5, pz - width * 0.5) +
          ground(px + width * 0.5, pz - width * 0.5) +
          ground(px - width * 0.5, pz + width * 0.5) +
          ground(px + width * 0.5, pz + width * 0.5)) *
        0.25;
      const slot = this.cursor++ % bitLimit;
      this.point.set(px, h + height * 0.35, pz);
      this.quaternion.setFromAxisAngle(this.normal, a * 1.9);
      this.size.set(width, height, width * (0.65 + ((seed * 3) % 5) * 0.14));
      this.matrix.compose(this.point, this.quaternion, this.size);
      this.mesh.setMatrixAt(slot, this.matrix);
      this.mesh.setColorAt(slot, this.color.set(inks[seed % inks.length]));
      if (slot >= this.count) this.count = slot + 1;
    }
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  reset(): void {
    this.count = this.cursor = 0;
    this.empty();
  }
  /** One bit of no size stays in the pool: an empty pool is never drawn, and its shader would be built at the first blast. */
  private empty(): void {
    this.mesh.setMatrixAt(0, this.matrix.makeScale(0, 0, 0));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = 1;
  }
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshLambertNodeMaterial).dispose();
    this.mesh.dispose();
    this.reset();
  }
}
