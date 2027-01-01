import { Color, Group, Mesh, SphereGeometry } from 'three/webgpu';
import type { Materials } from '../../../render/Materials';

/** The jacket is dark and wet where the tusk met Major Hale's side: a flat blot with an uneven edge and two drops, most of it under his hand. */
export class Stain extends Group {
  private readonly blot = new SphereGeometry(1, 40, 12);
  constructor(materials: Materials) {
    super();
    const at = this.blot.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const angle = Math.atan2(at.getZ(i), at.getX(i)),
        reach = 1 + 0.2 * Math.sin(3 * angle + 1) + 0.13 * Math.sin(5 * angle) + 0.06 * Math.sin(8 * angle + 2);
      at.setXYZ(i, at.getX(i) * reach, at.getY(i), at.getZ(i) * reach);
    }
    this.blot.computeVertexNormals();
    const wet = materials.fromColor('zoo-jacket-wet', new Color('#3b1f1b'));
    for (const [x, z, long, wide] of [
      [0, 0, 0.072, 0.058],
      [0.088, 0.034, 0.013, 0.01],
      [0.07, -0.05, 0.01, 0.012],
    ]) {
      const part = new Mesh(this.blot, wet);
      part.scale.set(long, 0.028, wide);
      part.position.set(x, 0, z);
      this.add(part);
    }
    this.visible = false;
  }
  dispose(): void {
    this.removeFromParent();
    this.blot.dispose();
  }
}
