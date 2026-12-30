import { Mesh } from 'three/webgpu';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';

/** The two open sides of the stock cellar face the overhead camera.
 * Close them behind the existing door, steps and low retaining wall. */
export function cellar(host: LevelViewHost): LevelView {
  const room = host.districts()!.world.districts[0].layout.placements.find(p => p.assetId === 'int.basement-cellar')!;
  const wall = new Sculpt();
  wall.box('#493b42', [-3.88, 2.26, 0], [0.2, 3.32, 6.46]);
  wall.box('#493b42', [0.06, 2.26, 3.15], [7.85, 3.38, 0.18]);
  const brick = ['#985d46', '#8e5446', '#805044', '#9c6451'];
  for (let row = 0; row < 9; row++) {
    const y = 0.91 + row * 0.35;
    for (let i = 0; i < 10; i++) {
      const color = brick[(i * 3 + row * 7) % brick.length];
      const offset = (row % 2) * 0.4 + i * 0.8;
      if (i < 8) wall.box(color, [-3.76, y, -2.96 + offset], [0.16, 0.333, 0.782]);
      wall.box(color, [-3.57 + offset, y, 3.04], [0.781, 0.333, 0.16]);
    }
  }
  wall.box('#593a32', [-3.51, 3.62, 0], [0.32, 0.26, 6.24]);
  wall.box('#785039', [-3.47, 3.04, 1.8], [0.43, 0.12, 1.08]);
  wall.box('#443538', [0, 3.97, 0], [8.52, 0.16, 6.48]);
  // Back the gaps in the cutaway handrail, inside its original profile.
  wall.rod('#684137', [1.58, 1.205, 1.249], [-2.87, 3.795, 1.249], 0.054);
  for (let i = 0; i < 15; i += 3) {
    const tread = 0.3 + 2.8 * (i + 1) / 15;
    wall.box('#362d36', [1.34 - i * 0.32, tread + 0.4, 1.249], [0.075, 0.82, 0.093]);
  }
  const object = new Mesh(wall.geometry(), host.materials!.fromVertexColors('cellar-return'));
  object.position.fromArray(room.position);
  object.rotation.y = room.yaw;
  object.visible = false;
  return {
    object,
    update() {
      object.visible = host.view.streetLevel && host.world.systems.missions?.state.l5?.phase === 'cellar';
    },
    dispose() {
      object.geometry.dispose();
    },
  };
}
