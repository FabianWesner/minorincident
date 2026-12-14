import { Sculpt } from '../../../render/props/Sculpt';

// Drop cloth edge, rubber wheel tracks and two colors of chipped enamel.
// Coordinates in the top-down paint run from the open sill to the back wall.
export function serviceBay(c: CanvasRenderingContext2D) {
  let seed = 173;
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function paint(x: number, y: number, w: number, h: number, ink: string) {
    c.fillStyle = ink;
    c.fillRect(x, y, w, h);
  }
  function stop(x: number, y: number, w: number, h: number) {
    paint(x, y, w, h, '#39424c');
    for (let i = 0; i < Math.floor(w / 38); i++) {
      const px = x + i * 38;
      c.beginPath();
      c.moveTo(px, y + h);
      c.lineTo(px + 17, y + h);
      c.lineTo(px + 34, y);
      c.lineTo(px + 17, y);
      c.closePath();
      c.fillStyle = '#ffb547';
      c.fill();
    }
  }
  paint(0, 0, 1024, 704, '#676668');
  for (let j = 0; j < 7; j++)
    for (let i = 0; i < 10; i++) {
      const x = i * 102.4,
        y = j * 100.57;
      const shade = ['#ab9b88', '#b4a590', '#bca994', '#a79784', '#b7a593'][Math.floor(noise() * 5)];
      paint(x + 1.6, y + 1.6, 99.2, 97.3, shade);
      paint(x + 2, y + 2, 98, 1.8, '#e1ceb5');
      for (const k of [10, 92]) paint(x + k, y + 9, 3, 3, '#7d7368');
    }
  // Old wheel marks, uneven along the outside edge.
  for (const x of [324, 734]) {
    for (let i = 0; i < 46; i++) {
      const px = x + i;
      c.beginPath();
      c.moveTo(px, 0);
      c.quadraticCurveTo(px - 26, 101, px - 27, 377 + noise() * 165);
      c.lineWidth = 1 + noise() * 1.8;
      c.strokeStyle = 'rgba(53,42,45,' + (0.04 + noise() * 0.16) + ')';
      c.stroke();
    }
  }
  stop(93, 20, 836, 24);
  for (const x of [189, 875]) {
    paint(x, 70, 6, 590, '#ffdea3');
    for (let i = 0; i < 5; i++) paint(x + 11, 80 + i * 113, 9, 47, '#dad2b3');
  }
  for (const [x, y, r] of [
    [451, 352, 58],
    [741, 424, 35],
    [298, 323, 18],
    [509, 416, 15],
  ]) {
    for (let k = 0; k < 19; k++) {
      c.fillStyle = 'rgba(46,45,56,0.062)';
      c.beginPath();
      c.ellipse(
        x + (noise() - 0.5) * r * 1.72,
        y + (noise() - 0.5) * r * 1.57,
        noise() * r,
        noise() * r * 0.68,
        noise() * 3,
        0,
        2 * Math.PI,
      );
      c.fill();
    }
  }
  // Ribbed rubber mat below the drawers.
  paint(36, 87, 121, 540, '#363943');
  for (let j = 0; j < 57; j++) paint(44, 100 + j * 9, 104, 4, '#58636a');
  // Faded stall number under the shelving.
  c.save();
  c.translate(532, 548);
  c.rotate(Math.PI);
  c.fillStyle = '#eeddba';
  c.font = '900 120px Arial';
  c.fillText('02', 0, 0);
  c.restore();
  for (let i = 0; i < 53000; i++) {
    const d = noise();
    const a = 0.11 + noise() * 0.12;
    paint(
      noise() * 1024,
      noise() * 704,
      0.6 + d * 3,
      0.6 + noise() * 2,
      d < 0.7 ? 'rgba(75,63,53,' + a + ')' : 'rgba(250,218,156,' + a + ')',
    );
  }
  const shade = c.createRadialGradient(590, 45, 140, 590, 45, 724);
  shade.addColorStop(0, 'rgba(255,235,194,0.12)');
  shade.addColorStop(0.65, 'rgba(76,46,57,0.10)');
  shade.addColorStop(1, 'rgba(36,21,36,0.6)');
  c.fillStyle = shade;
  c.fillRect(0, 0, 1024, 704);
}

// A low skirting board follows the walls that lift off with the roof.
// Everything sits within the existing wall thickness.
export function sill() {
  const s = new Sculpt();
  for (const k of [-1, 1]) {
    s.box('#495463', [2.083 * k, 0.374, 0], [0.146, 0.254, 2.88]);
    s.box('#87a1a1', [2.083 * k, 0.503, 0], [0.152, 0.027, 2.88]);
    s.box('#e3ab4f', [2.002 * k, 0.405, 0], [0.019, 0.064, 2.87]);
    s.box('#43485a', [1.926 * k, 0.395, -1.47], [0.465, 0.28, 0.174]);
    s.box('#e1a968', [1.926 * k, 0.542, -1.47], [0.47, 0.025, 0.18]);
    s.box('#bba38a', [1.862 * k, 0.282, -1.253], [0.21, 0.052, 0.217]);
    for (let i = 0; i < 11; i++) s.box('#4d4946', [1.845 * k, 0.257, -0.976 + i * 0.193], [0.204, 0.013, 0.079]);
  }
  s.box('#384855', [0, 0.376, 1.389], [4.05, 0.264, 0.138]);
  s.box('#a7b5ab', [0, 0.517, 1.389], [4.067, 0.024, 0.152]);
  // Roll-up door track and drain.
  s.box('#514953', [0, 0.249, -1.483], [3.57, 0.024, 0.164]);
  for (let i = -22; i <= 22; i++) s.box('#938481', [i * 0.079, 0.265, -1.484], [0.028, 0.008, 0.147]);
  // The apron in front of the door is a different slab, one step down.
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 10; i++) {
      const shade = ['#beaa95', '#c7b29b', '#c4b099', '#c6af98'][(i * 3 + j * j) % 4];
      s.box(shade, [(i - 4.5) * 0.681, 0.171, -2.932 + j * 0.577], [0.674, 0.014, 0.571]);
    }
  for (const k of [-1, 1]) {
    s.box('#ffe0a6', [k * 1.393, 0.181, -2.353], [0.049, 0.005, 1.7]);
    for (let i = 0; i < 5; i++) s.box('#d3945b', [k * 1.476, 0.181, -3.01 + i * 0.322], [0.113, 0.006, 0.051]);
  }
  // Slats and soil beneath the existing climbers stay in view when
  // the roof lifts, including the low-detail garage.
  s.box('#86594d', [0, 0.29, 2.338], [6.028, 0.316, 0.466]);
  s.box('#4c4136', [0, 0.443, 2.338], [5.98, 0.034, 0.389]);
  for (const x of [-2.72, -1.412, 0, 1.707, 2.49]) {
    const h = x === 0 ? 1.19 : Math.abs(x) < 2 ? 2.16 : 1.75;
    for (const k of [-1, 1]) s.box('#8c6b51', [x + 0.244 * k, h * 0.5 + 0.24, 2.12], [0.041, h, 0.05]);
    for (let j = 0; j < 5; j++) s.box('#a97f5d', [x, 0.315 + (h * j) / 5, 2.14], [0.57, 0.054, 0.046]);
  }
  return s;
}
