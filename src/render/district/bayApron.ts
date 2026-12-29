import { Rng } from '../../core/Rng';
import type { Sculpt } from '../props/Sculpt';

type Brush = CanvasRenderingContext2D;
const teal = '#0f4554';
const brass = '#ffc66a';
const cream = '#fff0d3';

/** The station foundation ends at x=5.8 in the building model, 28 cm
 * beyond the outside row of slabs. Carry the guides out over a trench drain. */
export const apron = { x: 3.625, width: 11.6, depth: 3.95, y: 0.404 };

export function engineDrive(c: Brush) {
  const rng = new Rng(317, 'drive');
  const noise = () => rng.next();
  const fill = (x: number, y: number, w: number, h: number, ink: string) => {
    c.fillStyle = ink;
    c.fillRect(x, y, w, h);
  };
  // Work in cm. Left is south, with the station doors at the top.
  c.scale(c.canvas.width / 1160, c.canvas.height / 395);
  fill(0, 0, 1160, 395, '#78685e');
  for (let u = -4; u < 4; u++) {
    for (let row = -1; row < 2; row++) {
      const x = 580 + u * 154;
      const y = 130 + row * 156;
      const tint = ['#b2a399', '#b0a198', '#bcb1a3', '#baac9c'][Math.floor(noise() * 4)];
      fill(x + 1, y + 1, 152.5, 154.5, tint);
      fill(x + 1, y + 2, 1.6, 152, '#d6c6b7');
      fill(x + 2, y + 2, 150, 1.5, '#d6c6b7');
    }
  }
  // Old tyre paths leave the building straight, then diverge onto the grass.
  for (const centre of [290, 704]) {
    for (const k of [-1, 1]) {
      for (let j = 0; j < 42; j++) {
        const x = centre + k * 99 + j * 0.85 - 18;
        c.beginPath();
        c.moveTo(x, 0);
        c.quadraticCurveTo(x + k * 3, 224, x + (centre === 290 ? -14 : 31) + k * 7, 412 - noise() * 56);
        c.lineWidth = 0.8 + noise() * 2;
        c.strokeStyle = 'rgba(58,46,46,' + (noise() * 0.105 + 0.031) + ')';
        c.stroke();
      }
    }
  }
  for (let n = 0; n < 13500; n++) {
    fill(noise() * 1160, noise() * 395, 0.8 + noise() * 1.8, 0.6 + noise(), noise() > 0.6 ? '#fff5db52' : '#59382a45');
  }
  for (const [left, right] of [[114, 470], [535, 890], [918, 1084]]) {
    fill(left - 2, 365, right - left + 4, 25, '#665950');
    fill(left, 366, right - left, 22, '#9a9890');
    fill(left, 368, right - left, 18, '#42464b');
    for (let x = left + 2; x < right - 3; x += 8) {
      fill(x, 369, 3.5, 17, '#808481');
      fill(x, 369, 1, 17, '#b7afa0');
    }
    fill(left, 377, right - left, 1.5, '#807d78');
    for (let x = left; x < right; x += 80) fill(x, 366, 3, 22, '#a29684');
  }
  const shade = c.createLinearGradient(0, 0, 0, 112);
  shade.addColorStop(0, '#352332a6');
  shade.addColorStop(0.35, '#51373630');
  shade.addColorStop(1, '#57352700');
  c.fillStyle = shade;
  c.fillRect(0, 0, 1160, 112);
}

/** The deep capping stones on the original building reach x=1.96 and
 * hide the lower panel. Finish the door on their outer face. */
export function crewEntry(s: Sculpt, compact: boolean) {
  const z = -4.42;
  s.box('#82746b', [apron.x, 0.33, 0], [apron.depth, 0.141, apron.width]);
  s.box('#493333', [1.894, 1.605, z], [0.163, 2.049, 1.059]);
  s.box(teal, [1.976, 1.605, z], [0.045, 2.002, 0.934]);
  for (const k of [-1, 1]) {
    s.box('#98623a', [1.904, 1.604, z + k * 0.504], [0.221, 2.014, 0.092], 0.012);
    s.box(brass, [2.019, 1.604, z + k * 0.497], [0.013, 2.015, 0.023]);
  }
  s.box(cream, [1.899, 2.687, z], [0.373, 0.128, 1.211], 0.017);
  s.box('#9b733b', [2.006, 0.685, z], [0.017, 0.142, 0.847]);
  s.box('#082c39', [2.002, 1.095, z], [0.018, 0.476, 0.703], 0.008);
  s.box('#1d5962', [2.012, 1.103, z], [0.018, 0.402, 0.642], 0.008);
  s.box('#af793b', [2.015, 1.982, z], [0.034, 0.746, 0.771], 0.017);
  s.box('#4e392e', [2.024, 1.422, z - 0.35], [0.047, 0.216, 0.08], 0.018);
  s.rod(brass, [2.023, 1.464, z - 0.354], [2.095, 1.464, z - 0.354], 0.031);
  s.rod(brass, [2.091, 1.464, z - 0.354], [2.091, 1.464, z - 0.223], 0.031, 0.017);
  if (!compact) {
    for (const x of [2.167, 2.21]) s.box('#59453c', [x, 0.602, z], [0.023, 0.009, 1.22]);
    for (const k of [-1, 1]) s.box(brass, [2.009, 0.694, z + k * 0.339], [0.018, 0.026, 0.026]);
  }
}

export function dutyPane(c: Brush) {
  c.fillStyle = '#143640';
  c.fillRect(0, 0, 384, 384);
  c.fillStyle = '#326165';
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(384, 0);
  c.lineTo(0, 209);
  c.fill();
  c.strokeStyle = brass;
  c.lineWidth = 6;
  c.strokeRect(17, 17, 350, 350);
  c.fillStyle = cream;
  c.font = '900 141px Georgia';
  c.fillText('3', 192, 154);
  c.fillStyle = brass;
  c.fillRect(102, 222, 180, 5);
  c.font = 'bold 53px Arial';
  c.fillText('C R E W', 192, 291);
}
