import { Mesh } from 'three/webgpu';
import type { DistrictArt } from '../../../render/districtArt';
import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';
import { zooExitGate } from './zooExitGate';

/** Paired leaves swing with the perimeter breach and the departure cut. */
export const zooGateLeavesKey = 'zoo-exit-leaves';
const east = 116,
  drive = 80;
const gap = 2.7;

function serviceGate() {
  const s = new Sculpt();
  for (const k of [-1, 1]) {
    const z = drive + k * gap * 0.5;
    for (const dy of [0.22, 1.67, 2.77]) s.box(palette.backpackTealDark, [east, dy, z], [0.183, 0.173, gap - 0.04]);
    for (let i = 0; i < 8; i++) {
      const along = drive + k * (0.186 + i * 0.334);
      s.box(palette.woodWarm, [east, 1.442, along], [0.113, 2.714, 0.122]);
      s.box(palette.schoolBusYellow, [east, 2.902, along], [0.131, 0.176, 0.135]);
    }
    s.box(palette.brick, [east, 1.425, z], [0.134, 0.361, 2.668]);
    s.box(palette.khakiLight, [east, 1.138, z], [0.142, 0.092, 2.663]);
  }
  return s.geometry();
}

/** The authored placement markers and physics come from the layout. The
 * replacement ground is built from its supports in the district dressing.
 * Keep the original leaf pivots and cut the new gate on the same plane. */
export const zooArt: DistrictArt = {
  bakedLayout(scene, { materials, keep }) {
    const base = !!scene.getObjectByName('pal_asphalt');
    scene.clear();
    if (!base) return [];
    const panel = serviceGate();
    scene.add(new Mesh(panel, materials.fromVertexColors('escape-leaves')));
    const gate = zooExitGate(scene);
    for (const leaf of gate.leaves) keep(zooGateLeavesKey, leaf);
    return [panel, ...gate.geometry];
  },
};
