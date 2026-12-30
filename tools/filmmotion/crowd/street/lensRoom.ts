// Through her eyes a swing, a kick or a habit can bring a hand or a weapon so near that nothing else is seen: then her arms give way.
import { Object3D, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Figure } from '../../core/figure';

/** Metres before the eye inside which a hand or a weapon hides the street, and the most the arms give way. */
const room = 0.46, most = 0.38, palm = 0.05;
const p = new Vector3(), shift = new Vector3();

export class LensRoom {
  /** Where the arms hang: at the eye, or a little ahead of it. */
  private readonly lens = new Object3D();
  private by = 0;
  /** What hangs beside or below the picture may be as near as it likes; from there to its middle it counts more and more. */
  private near(camera: PerspectiveCamera, at: number[], radius: number) {
    p.fromArray(at).add(shift).applyMatrix4(camera.matrixWorldInverse);
    const depth = -p.z, tall = Math.tan((camera.fov * Math.PI) / 360);
    if (depth <= 0 || depth - radius >= room) return 0;
    const off = Math.max((Math.abs(p.x) - radius) / camera.aspect, Math.abs(p.y) - radius) / (tall * depth);
    const w = Math.min(1, Math.max(0, (1.3 - off) / 0.5));
    return w * w * (3 - 2 * w) * (room + radius - depth);
  }
  of(f: Figure, camera: PerspectiveCamera): Object3D {
    const { lens } = this, { skin, s, weapon } = f, { position: eye } = camera;
    shift.set(eye.x - skin.hip[0], 0, eye.z - skin.hip[2]);
    let need = 0;
    if (f.mode === 'up') {
      s.joints.forEach((n, j) => { if (/^(hand|index|middle|little|thumb)/.test(n)) need = Math.max(need, this.near(camera, skin.place[j], palm)); });
      if (weapon && !f.loose) {
        const [end, up] = weapon.hit, from = weapon.back ?? -0.1, top = Math.max(0.08, up, weapon.box?.[1] ?? 0);
        for (let k = 0; k <= 10; k++) for (const y of [-(weapon.edge ?? 0.04), top]) need = Math.max(need, this.near(camera, f.onWeapon([from + ((end * 1.1 - from) * k) / 10, y, 0]), 0));
      }
    }
    need = Math.min(most, need);
    // Out of the way at once, back slowly.
    this.by += (need - this.by) * (need > this.by ? 0.5 : 0.12);
    const e = camera.matrixWorld.elements, flat = Math.hypot(e[8], e[10]) || 1;
    lens.position.set(eye.x - (this.by * e[8]) / flat, eye.y, eye.z - (this.by * e[10]) / flat);
    lens.matrixWorld.copy(camera.matrixWorld);
    return lens;
  }
}
