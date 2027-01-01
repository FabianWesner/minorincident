/** The two service doors in the back wall of the hall: they shake under the blows from behind, give way, and stay open on the dark. */
import { Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';
import { l6Doors } from '../data';
import { isHall } from '../subway/doorways';

const ink = '#142433',
  panel = '#245560',
  zinc = '#98b4ac',
  honey = '#e7a23b';
/** The opening in front of the wall (stationShell.ts: back wall) and how far the leaves fly open. */
const at = { z: -17.47, floor: 0.6, half: 1.1, height: 2.58 },
  swing = { ticks: 14, open: 1.82 };

function leaf() {
  const s = new Sculpt();
  s.box(panel, [0.545, at.height / 2, 0.03], [1.07, at.height - 0.03, 0.06], 0.012);
  s.box(ink, [0.545, 1.92, 0.064], [0.8, 0.62, 0.012]);
  s.box(ink, [0.545, 0.55, 0.064], [0.8, 0.66, 0.012]);
  s.box(zinc, [0.545, 1.16, 0.1], [0.86, 0.11, 0.05], 0.02);
  for (const x of [0.16, 0.93]) s.box(zinc, [x, 1.16, 0.075], [0.06, 0.15, 0.05]);
  s.box(honey, [0.545, 0.16, 0.064], [1.03, 0.12, 0.014]);
  return s.geometry();
}
function frame() {
  const s = new Sculpt();
  for (const k of [-1, 1]) s.box(ink, [k * (at.half + 0.07), at.height / 2, 0.06], [0.14, at.height, 0.16]);
  s.box(ink, [0, at.height + 0.06, 0.06], [at.half * 2 + 0.28, 0.14, 0.16]);
  s.box(zinc, [0, 0.008, 0.06], [at.half * 2, 0.016, 0.14]);
  return s.geometry();
}

export class ServiceDoors implements LevelView {
  readonly object = new Group();
  private readonly leaf = leaf();
  private readonly surround = frame();
  private readonly plane = new PlaneGeometry(at.half * 2, at.height);
  private readonly dark = new MeshBasicNodeMaterial({ color: '#03060a' });
  private readonly doors: { door: number; leaves: Mesh[] }[] = [];
  constructor(private readonly host: LevelViewHost) {
    this.object.name = 'l6-service-doors';
    const steel = host.materials!.fromVertexColors('hatch-steel');
    for (const [door, { x }] of l6Doors.entries()) {
      if (!isHall(door)) continue;
      const bay = new Group(),
        hole = new Mesh(this.plane, this.dark);
      bay.position.set(x, at.floor, at.z);
      hole.position.y = at.height / 2;
      const leaves = [-1, 1].map(k => {
        const one = new Mesh(this.leaf, steel);
        one.position.set(k * at.half, 0, 0.02);
        // The second leaf is the first one turned about the middle of the door.
        one.scale.x = -k;
        one.castShadow = one.receiveShadow = true;
        return one;
      });
      bay.add(hole, new Mesh(this.surround, steel), ...leaves);
      this.doors.push({ door, leaves });
      this.object.add(bay);
    }
  }
  update(): void {
    const { world } = this.host,
      s = world.systems.missions?.state.l6;
    if (!s) return;
    for (const { door, leaves } of this.doors) {
      const way = s.doorways?.[door],
        since = way?.openAt ? world.tick - way.openAt : -1,
        knocked = since < 0 && s.firstBang ? world.tick - (s.breach1At - 120) : -1,
        t = Math.max(0, Math.min(1, since / swing.ticks)),
        // Thrown open, back a little from the stop.
        open = swing.open * (1 - (1 - t) ** 3) - (since > swing.ticks && since < swing.ticks + 20 ? 0.16 * Math.sin(((since - swing.ticks) / 20) * Math.PI) : 0),
        // Three blows, one second apart at first and then quicker.
        blow = [0, 48, 84].reduce((sum, b) => sum + (knocked >= b && knocked < b + 16 ? Math.sin((knocked - b) * 1.5) * (1 - (knocked - b) / 16) : 0), 0);
      leaves.forEach((one, i) => {
        const k = i ? 1 : -1;
        one.rotation.y = k * (open + 0.05 * Math.abs(blow));
      });
    }
  }
  dispose(): void {
    this.leaf.dispose();
    this.surround.dispose();
    this.plane.dispose();
    this.dark.dispose();
  }
}
