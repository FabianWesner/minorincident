import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import { bone, box, disc } from '../../../render/district/signCanvas';

type Brush = CanvasRenderingContext2D;
const { tealDark, navySeam, canvasTan, brass, windowGlow, brick, schoolBusYellow, khakiLight, denimLight, picketWhite } = palette;
// Drawing in centimetres about the district survey origin, +Z down the sheet.
const flags = { x: -3600, z: -2200, width: 3800, depth: 5750 };
const seal = { x: -2030, z: 182, radius: 474 };
const tau = Math.PI * 2;

function stone(c: Brush, rng: Rng) {
  const tones = [picketWhite, canvasTan, khakiLight, khakiLight, picketWhite];
  c.fillStyle = navySeam;
  c.fillRect(flags.x, flags.z, flags.width, flags.depth);
  const course = 72;
  for (let row = 0; row * course < flags.depth; row++) {
    const z = flags.z + row * course;
    for (let x = flags.x - (row % 2) * 59; x < flags.x + flags.width; ) {
      const size = rng.next() < 0.27 ? 84 : 132;
      const stone = row < 3 || z > 3230 || x < flags.x + 86 || x > flags.x + flags.width - 165 ? brick : canvasTan;
      box(c, x + 0.76, z + 0.76, size - 1.52, course - 1.52, stone, 3);
      c.globalAlpha = 0.18 + rng.next() * 0.23;
      box(c, x + 1, z + 1, size - 2, course - 2, tones[Math.floor(rng.next() * tones.length)], 3);
      box(c, x + 3, z + 1, size - 6, 2, picketWhite);
      box(c, x + 3, z + course - 3, size - 6, 1.8, navySeam);
      c.globalAlpha = 1;
      x += size;
    }
  }
}

function course(c: Brush, r: number, width: number, ink: string) {
  c.beginPath();
  c.arc(0, 0, r, 0, tau);
  c.lineWidth = width;
  c.strokeStyle = ink;
  c.stroke();
}

function beacon(c: Brush) {
  c.save();
  c.translate(seal.x, seal.z);
  c.rotate(-Math.PI / 4);
  c.globalAlpha = 0.87;
  // Extend the harbour compass beyond the crowd gathered on the seal.
  const outer = 638;
  course(c, outer, 104, navySeam);
  course(c, outer + 45, 6, brass);
  course(c, outer - 45, 6, brass);
  for (let i = 0; i < 32; i++) {
    c.save();
    c.rotate((tau * i) / 32);
    c.translate(0, -outer);
    c.fillStyle = i % 4 ? canvasTan : windowGlow;
    const point = i % 4 ? 30 : 87;
    c.beginPath();
    c.moveTo(0, -point);
    c.lineTo(24, 22);
    c.lineTo(0, 8);
    c.lineTo(-24, 22);
    c.fill();
    c.restore();
  }
  disc(c, 0, 0, seal.radius, tealDark);
  for (const [r, w, tone] of [
    [469, 6, brass],
    [452, 15, bone],
    [407, 62, brick],
    [368, 7, windowGlow],
    [351, 14, canvasTan],
  ] as const) {
    course(c, r, w, tone);
  }
  c.setLineDash([6, 26]);
  course(c, 407, 62, canvasTan);
  c.setLineDash([]);
  for (let i = 0; i < 16; i++) {
    c.rotate(tau / 16);
    c.save();
    c.translate(0, -407);
    c.rotate(Math.PI / 4);
    box(c, -18, -18, 36, 36, tealDark);
    box(c, -12, -12, 24, 24, windowGlow);
    c.restore();
  }
  disc(c, 0, 0, 331, canvasTan);
  c.save();
  c.clip();
  // Sun rays radiate from the lantern. A cut line separates each piece of the mosaic.
  c.save();
  c.translate(0, -94);
  for (let i = 0; i < 17; i++) {
    c.rotate(tau / 17);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-34, -468);
    c.lineTo(34, -468);
    c.fillStyle = brass;
    c.fill();
  }
  c.restore();
  disc(c, 0, -94, 124, windowGlow);
  disc(c, 0, -94, 108, bone);
  box(c, -65, -118, 130, 243, tealDark);
  box(c, -45, -106, 90, 44, windowGlow);
  box(c, -30, -49, 60, 153, bone);
  box(c, -85, -140, 170, 25, tealDark);
  disc(c, 0, -142, 46, tealDark);
  box(c, -8, -213, 16, 61, tealDark);
  for (let i = 0; i < 4; i++) {
    const h = 84 + i * 63;
    for (let x = -462; x <= 462; x += 154) disc(c, x + (i % 2) * 77, h + 102, 114, i % 2 ? denimLight : tealDark);
  }
  c.restore();
  c.restore();
}

// Numbered unloading boxes on the east edge of the staging area. The
// painted lines stop at the coach lane and leave the centre seal untouched.
function marshalling(c: Brush) {
  c.save();
  c.globalAlpha = 0.72;
  const bayDepth = 398;
  for (let i = 0; i < 6; i++) {
    const x = -781,
      z = -1350 + bayDepth * i;
    box(c, x, z, 701, 9, tealDark);
    box(c, x, z + 10, 701, 6, bone);
    box(c, x + 685, z, 16, bayDepth, tealDark);
    for (let j = 0; j < 5; j++) box(c, x + 649, z + j * 78 + 14, 33, 48, schoolBusYellow);
    c.font = '900 85px Arial';
    c.fillStyle = tealDark;
    c.fillText('0' + (i + 1), x + 108, z + 103);
    for (const track of [92, 293]) {
      c.save();
      c.globalAlpha = i % 3 === 0 ? 0.14 : 0.08;
      for (let j = 0; j < 40; j++) box(c, x + j * 14, z + track + 0.041 * (j - 32) ** 2, 10, 26, navySeam);
      c.restore();
    }
  }
  c.restore();
}

function relief(c: Brush) {
  c.save();
  c.globalAlpha = 0.75;
  // The receiving team's chalk queue, with worn soles in front of each desk.
  for (let i = 0; i < 3; i++) {
    const x = -2549 + i * 212;
    for (let j = 0; j < 4; j++) {
      const z = -425 + 81 * j;
      box(c, x - 26, z, 52, 5, bone);
      for (const side of [-1, 1]) {
        box(c, x + side * 10 - 5, z + 11, 10, 19, tealDark, 5);
        box(c, x + side * 10 - 5, z + 33, 10, 7, tealDark, 3);
      }
    }
  }
  for (const x of [-1340, -912]) {
    box(c, x - 4, -1450, 8, 3030, tealDark);
    for (let z = -1450; z < 1580; z += 78) box(c, x - 4, z, 8, 45, schoolBusYellow);
    for (const z of [-1330, 810]) {
      c.fillStyle = bone;
      c.font = '900 57px sans-serif';
      c.fillText('BUS', x + (x < -1000 ? 88 : -88), z);
    }
  }
  c.strokeStyle = navySeam;
  c.globalAlpha = 0.095;
  for (const width of [470, 682])
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(-537, -34, width + i * 6, Math.PI / 2, Math.PI);
      c.lineWidth = 3.5;
      c.stroke();
    }
  c.restore();
}

export function harbourSquare(c: Brush) {
  const rng = new Rng(401, 'harbour causeway');
  c.scale(c.canvas.width / flags.width, c.canvas.height / flags.depth);
  c.translate(-flags.x, -flags.z);
  stone(c, rng);
  for (const axis of [0, 1]) {
    c.save();
    c.translate(seal.x, seal.z);
    c.rotate((axis * Math.PI) / 2);
    c.globalAlpha = 0.66;
    for (const side of [-1, 1]) {
      const x = side * 336;
      box(c, x - 39, -4000, 78, 8000, brick);
      box(c, x - 28, -4000, 56, 8000, tealDark);
      for (let z = -4000; z < 4000; z += 48) box(c, x - 19, z, 38, 43, brass);
    }
    c.restore();
  }
  marshalling(c);
  beacon(c);
  relief(c);
  c.globalAlpha = 0.13;
  for (let i = 0; i < 15400; i++) {
    c.fillStyle = i % 2 ? navySeam : bone;
    c.fillRect(flags.x + rng.next() * flags.width, flags.z + rng.next() * flags.depth, 1 + rng.next() * 9, 1 + rng.next() * 4);
  }
}
