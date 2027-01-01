import { Color, Group, Mesh, SphereGeometry } from 'three/webgpu';
import type { Materials } from '../../../render/Materials';

const tilt = 0.93;

/** The jacket is dark and wet where the tusk met Major Hale's side: flat blots that face up and towards -Z, most of them under his hand. */
export class Stain extends Group {
  private readonly blot = new SphereGeometry(1, 14, 8);
  constructor(materials: Materials) {
    super();
    const blots = new Group();
    const wet = materials.fromColor('zoo-jacket-wet', new Color('#3b1f1b'));
    for (const [x, y, wide, high] of [
      [0, 0, 0.058, 0.04],
      [0.045, -0.03, 0.04, 0.034],
      [-0.035, -0.035, 0.036, 0.05],
      [0.012, -0.065, 0.026, 0.04],
      [0.07, 0.012, 0.018, 0.014],
    ]) {
      const part = new Mesh(this.blot, wet);
      part.scale.set(wide, high, 0.022);
      part.position.set(x, y, 0);
      blots.add(part);
    }
    blots.rotation.x = tilt;
    this.add(blots);
    this.visible = false;
  }
  dispose(): void {
    this.removeFromParent();
    this.blot.dispose();
  }
}
