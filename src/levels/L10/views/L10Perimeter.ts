import { Group, InstancedMesh, Object3D } from 'three/webgpu';
import { palette as p } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';
import type { Materials } from '../../../render/Materials';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { perimeterBoxes } from '../LevelTenFinale';

const panelM = 3.2;
function bay() {
  const s = new Sculpt(6);
  s.box(p.pantsCargo, [0, 0.089, 0], [3.17, 0.178, 0.5]);
  s.box(p.pantsLight, [0, 0.428, 0], [3.15, 0.608, 0.365]);
  s.box(p.silver, [0, 0.761, 0], [3.16, 0.098, 0.439]);
  for (const sign of [-1, 1]) {
    const x = sign * 1.53;
    s.box(p.navy, [x, 1.691, 0], [0.112, 2.008, 0.153]);
    s.box(p.khaki, [x, 2.627, 0], [0.124, 0.142, 0.162]);
    s.box(p.denim, [x, 0.581, 0], [0.135, 0.51, 0.472]);
    s.box(p.schoolBusYellow, [sign * 1.281, 0.49, 0], [0.193, 0.136, 0.395]);
  }
  for (const y of [0.895, 2.493]) s.box(p.navy, [0, y, 0], [3.02, 0.083, 0.086]);
  // Opposite faces of the welded mesh. End the last diamonds on the posts.
  for (const dir of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      const x = i * 1.48;
      const a = Math.max(-1.48, x - 0.74),
        b = Math.min(1.48, x + 0.74);
      const y = (u: number) => 1.694 + dir * (u - x) * 1.08;
      s.rod(p.denimStitch, [a, y(a), 0.024 * dir], [b, y(b), 0.024 * dir], 0.026, 0.026, 4);
    }
  }
  return s.geometry();
}

/** One repeated bay, fitted between the exact two ends of each barrier. */
export class L10Perimeter extends Group {
  private screen?: InstancedMesh;
  constructor(
    private readonly world: SimWorld,
    materials: Materials,
  ) {
    super();
    this.name = 'l10-perimeter';
    const centre = world.systems.missions?.def.anchors['cure-console'];
    if (!centre) return;
    const runs = perimeterBoxes(centre).map(box => {
      const length = 2 * Math.max(box.halfX, box.halfZ);
      return { box, length, count: Math.ceil(length / panelM) };
    });
    const m = materials.fromVertexColors('compound:wire');
    m.seeThrough(true);
    const screen = (this.screen = new InstancedMesh(
      bay(),
      m,
      runs.reduce((n, r) => n + r.count, 0),
    ));
    const at = new Object3D();
    let index = 0;
    for (const { box, length, count } of runs) {
      const step = length / count,
        across = box.halfX > box.halfZ;
      at.rotation.y = across ? 0 : -Math.PI / 2;
      at.scale.x = step / panelM;
      for (let i = 0; i < count; i++) {
        const d = step * (i + 0.5) - length / 2;
        at.position.set(box.x + (across ? d : 0), 0, box.z + (across ? 0 : d));
        at.updateMatrix();
        screen.setMatrixAt(index++, at.matrix);
      }
    }
    screen.castShadow = screen.receiveShadow = true;
    this.add(screen);
    this.update();
  }
  update(): void {
    this.visible = !!this.world.systems.missions?.state.states['perimeter-up'];
  }
  dispose(): void {
    this.screen?.geometry.dispose();
    this.screen?.dispose();
  }
}
