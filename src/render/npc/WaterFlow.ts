import { Color, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu';

const up = new Vector3(0, 1, 0);
const foam = new Color('#efffff'),
  blue = new Color('#61c5f8');

/** Overlapping lengths keep a continuous arc even on a paused frame or at low particle quality. */
export class WaterFlow extends InstancedMesh<SphereGeometry, MeshBasicNodeMaterial> {
  private readonly placement = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly size = new Vector3();
  private readonly at = new Vector3();
  private readonly tangent = new Vector3();

  constructor(capacity: number) {
    super(new SphereGeometry(1, 7, 5), new MeshBasicNodeMaterial({ transparent: true, opacity: 0.77, depthWrite: false }), capacity);
    this.setColorAt(0, blue);
    this.count = 0;
    this.frustumCulled = false;
    this.renderOrder = 3;
  }

  drop(x: number, y: number, z: number, radius: number, length: number, direction = up, color = foam) {
    if (this.count === this.instanceMatrix.count) return;
    this.turn.setFromUnitVectors(up, direction);
    this.placement.compose(this.at.set(x, y, z), this.turn, this.size.set(radius, length, radius));
    this.setColorAt(this.count, color);
    this.setMatrixAt(this.count++, this.placement);
  }

  arc(from: Vector3, to: Vector3, time: number, radius: number, rise: number) {
    const dx = to.x - from.x,
      dy = to.y - from.y,
      dz = to.z - from.z;
    for (let i = 0; i < 18; i++) {
      const streak = i >= 12;
      const t = streak ? (i - 12 + ((time * 4) % 1)) / 6 : (i + 0.5) / 12;
      const width = radius * (0.65 + t * 0.7);
      const dir = this.tangent.set(dx, dy + 4 * rise * (1 - 2 * t), dz);
      const length = dir.length() * (streak ? 0.063 : 0.08);
      this.drop(
        from.x + dx * t,
        from.y + dy * t + 4 * rise * t * (1 - t) + (streak ? width * 0.8 : 0),
        from.z + dz * t,
        streak ? width * 0.38 : width,
        length,
        dir.normalize(),
        streak ? foam : blue,
      );
    }
  }

  finish() {
    this.visible = this.count > 0;
    if (this.visible) {
      this.instanceMatrix.needsUpdate = true;
      this.instanceColor!.needsUpdate = true;
    }
  }

  override dispose() {
    this.geometry.dispose();
    this.material.dispose();
    return super.dispose();
  }
}
