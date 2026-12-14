import { harborFires } from '../presentation';
import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import { DistrictDecals } from '../../../render/district/DistrictDecals';
import type { DistrictDecal } from '../../../render/districtArt';
import { paint } from '../../../render/district/signCanvas';
import type { LevelView, LevelViewHost } from '../../../render/levelView';

const edge = 256;
const roadPaintY = 0.073;
const { asphalt, navy, uiDark, canvasTan, redDark, denimBlue } = palette;

function aftermath(c: CanvasRenderingContext2D) {
  const rand = new Rng(47, 'manifest');
  // Brake marks interrupted by the grooves in the tread.
  for (const lane of [68, 188]) {
    for (let y = 5; y < edge - 5; y += 3) {
      const curve = 0.00092 * (y - 170) ** 2;
      c.globalAlpha = rand.next() * 0.32 + (y / edge) * 0.57;
      c.fillStyle = uiDark;
      c.fillRect(lane + curve - 12, y, 24, 2.6);
    }
  }
  c.globalAlpha = 1;
  c.translate(edge, 0);
  // Soot directly under the burning vehicles.
  const stain = c.createRadialGradient(128, 128, 10, 128, 128, 123);
  stain.addColorStop(0, uiDark);
  stain.addColorStop(0.6, navy + 'ac');
  stain.addColorStop(1, asphalt + '00');
  c.fillStyle = stain;
  c.fillRect(0, 0, edge, edge);
  c.translate(edge, 0);
  // Torn check-in forms carrying the same navy masthead as the counters.
  for (let i = 0; i < 17; i++) {
    c.save();
    c.translate(25 + rand.next() * 206, 25 + rand.next() * 206);
    c.rotate(rand.next() * Math.PI);
    c.fillStyle = uiDark + '93';
    c.fillRect(-6, -9, 18, 24);
    c.fillStyle = canvasTan;
    c.fillRect(-9, -12, 18, 24);
    c.fillStyle = i % 4 ? denimBlue : redDark;
    c.fillRect(-8, -11, 16, 6);
    for (let j = 0; j < 4; j++) c.fillRect(-7, -3 + j * 3, 11, 1);
    c.restore();
  }
}

/** Harbor Street is clear on arrival. Once the perimeter gives way, the
 * trail starts at the cars lit by the existing evacuation fire sequence. */
export function convoyWake(view: LevelViewHost): LevelView {
  const marks: DistrictDecal[] = [];
  function mark(cell: number, x: number, z: number, w: number, d: number, yaw: number) {
    marks.push({ id: 'evac-' + marks.length, scene: 'withdrawal', cell, position: [x, roadPaintY, z], yaw, size: [w, d], ground: true });
  }
  for (const { x, z } of harborFires) {
    mark(1, x, z, 7.2, 5.7, 0);
    mark(0, x + 5, z + 1.23, 3.8, 9.3, 1.31);
    mark(2, x + 7, z + 1.65, 4.7, 3.2, 0.2);
  }
  mark(0, 49.8, -28, 3.8, 10.82, -0.23);
  mark(2, 48.6, 7.9, 3.7, 4.5, 0.5);
  mark(2, -74.7, -41.8, 4.8, 3.5, -0.38);
  const object = new DistrictDecals(marks, paint(edge * 4, edge * 4, aftermath));
  const update = () => {
    const state = view.world.systems.missions?.state.l4;
    object.visible = !!state?.lineBreakAt && !state.descendAt;
    if (object.visible) object.update(view.view.cameraTarget, view.quality() === 'low');
  };
  update();
  return { object, update, dispose: () => object.dispose() };
}
