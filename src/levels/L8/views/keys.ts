import { BoxGeometry, Color, Group, Mesh, TorusGeometry } from 'three/webgpu';
import type { Materials } from '../../../render/Materials';

/** Major Hale's key ring: two keys and a tag. They hang from the ring along -Y. */
export class Keys extends Group {
  private readonly parts = [
    new TorusGeometry(0.021, 0.0026, 6, 18),
    new TorusGeometry(0.0105, 0.0035, 6, 12),
    new BoxGeometry(0.0055, 0.042, 0.003),
    new BoxGeometry(0.012, 0.005, 0.003),
    new BoxGeometry(0.02, 0.034, 0.003),
  ];
  constructor(materials: Materials) {
    super();
    const [ring, bow, shaft, bit, tag] = this.parts;
    const brass = materials.fromColor('zoo-key-brass', new Color('#c9a24b'), 0, false, 2);
    const steel = materials.fromColor('zoo-key-steel', new Color('#aeb6bd'), 0, false, 2);
    const red = materials.fromColor('zoo-key-tag', new Color('#b3392f'));
    this.add(new Mesh(ring, steel));
    for (const [n, metal] of [brass, steel].entries()) {
      const key = new Group();
      const head = new Mesh(bow, metal),
        stem = new Mesh(shaft, metal);
      head.position.y = -0.029;
      stem.position.y = -0.058;
      key.add(head, stem);
      for (const y of [-0.068, -0.077]) {
        const tooth = new Mesh(bit, metal);
        tooth.position.set(0.006, y, 0);
        key.add(tooth);
      }
      key.rotation.z = n ? 0.42 : -0.18;
      key.rotation.y = n ? 0.5 : -0.2;
      this.add(key);
    }
    const label = new Mesh(tag, red);
    label.position.set(-0.02, -0.036, 0.002);
    label.rotation.z = -0.55;
    this.add(label);
    this.visible = false;
  }
  dispose(): void {
    this.removeFromParent();
    for (const part of this.parts) part.dispose();
  }
}
