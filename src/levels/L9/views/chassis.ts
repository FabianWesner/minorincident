import { Mesh, MeshBasicNodeMaterial, PlaneGeometry, Vector3, type Quaternion } from 'three/webgpu';
import { paint } from '../../../render/district/signCanvas';
import type { L9CrashState } from '../LevelNineCrash';

// The mission reuses startedAt after impact. By then the 77-tick deck
// collapse and the 150-tick tumble are both complete.
export function collapseAge(state: Pick<L9CrashState, 'phase' | 'startedAt' | 'approachTicks'>, tick: number) {
  switch (state.phase) {
    case 'driving':
    case 'approach':
      return -1;
    case 'fall':
    case 'impact':
      return Math.max(0, tick - state.startedAt - (state.approachTicks ?? 180));
    default:
      return 150;
  }
}

/** A soft undercarriage and six tyre prints in one plane. The locations
 * match the three visual axles on the original six-wheeled transport. */
export function axleShade() {
  const map = paint(320, 192, c => {
    c.clearRect(0, 0, 320, 192);
    c.translate(160, 96);
    c.scale(40, 40);
    function patch(x: number, z: number, r: number, d: number, alpha: number) {
      c.save();
      c.translate(x, z);
      c.scale(r, d);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (const [t, k] of [
        [0, 1],
        [0.44, 0.84],
        [0.73, 0.4],
        [1, 0],
      ])
        g.addColorStop(t, 'rgba(17,12,24,' + k * alpha + ')');
      c.fillStyle = g;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    patch(-0.15, 0, 3.8, 2.38, 0.71);
    for (const x of [1.78, -0.32, -1.91]) for (const z of [-1.24, 1.24]) patch(x, z, 0.91, 0.62, 0.66);
  });
  const mat = new MeshBasicNodeMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new Mesh(new PlaneGeometry(8, 4.8).rotateX(-Math.PI / 2), mat);
  const heading = new Vector3();
  return {
    mesh,
    place(pos: Vector3, rotation: Quaternion) {
      heading.set(1, 0, 0).applyQuaternion(rotation);
      mesh.rotation.set(0, Math.atan2(-heading.z, heading.x), 0);
      mesh.position.set(pos.x, 0.039, pos.z);
      const lift = Math.max(0, pos.y - 1.11);
      mat.opacity = Math.max(0, 1 - lift / 1.6) * Math.max(0, Math.min(1, (505 - pos.x) * 0.25));
      mesh.visible = mat.opacity > 0;
    },
    dispose() {
      map.dispose();
      mesh.geometry.dispose();
      mat.dispose();
    },
  };
}
