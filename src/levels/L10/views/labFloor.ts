import { Rng } from '../../../core/Rng';
import { palette as p } from '../../../data/palette';
import { finale } from '../data/finale';
import { cureHangar } from '../data/story';

type Brush = CanvasRenderingContext2D;
const cmPerM = 100,
  turn = 2 * Math.PI;
export const plantWidthM = 80;

function plate(c: Brush, x: number, z: number, w: number, d: number, ink: string, corner = 0) {
  c.fillStyle = ink;
  if (!corner) {
    c.fillRect(x, z, w, d);
    return;
  }
  c.beginPath();
  c.roundRect(x, z, w, d, corner);
  c.fill();
}
function stroke(c: Brush, ink: string, width: number) {
  c.lineWidth = width;
  c.strokeStyle = ink;
  c.stroke();
}
function grid(c: Brush, w: number, d: number, span: number, inks: string[]) {
  const rng = new Rng(142, 'bay floor');
  plate(c, 0, 0, w, d, p.navySeam);
  for (let x = 0; x < w; x += span)
    for (let y = 0; y < d; y += span) {
      plate(c, x + 2, y + 2, span - 4, span - 4, inks[Math.floor(rng.next() * inks.length)], 6);
      plate(c, x + 6, y + 5, span - 14, 4, p.shirt + '46');
      plate(c, x + 5, y + 5, 3, span - 12, p.shirt + '38');
      for (let i = 0; i < 60; i++)
        plate(c, x + span * rng.next(), y + span * rng.next(), 22 * rng.next() + 3, 4, i % 3 ? p.uiDark + '23' : p.bone + '27');
    }
  for (let k = 0; k < 200; k++) {
    c.save();
    c.translate(rng.next() * w, rng.next() * d);
    c.rotate(3 * rng.next());
    for (let j = 0; j < 7; j++) plate(c, rng.next() * 29, rng.next() * 18, 17 + 152 * rng.next(), 2 + rng.next() * 4, p.navySeam + '23');
    c.restore();
  }
}
function trench(c: Brush, x: number, y: number, d: number) {
  plate(c, x - 27, y, 54, d, p.navySeam);
  plate(c, x - 24, y + 4, 45, d - 8, p.denimStitch);
  for (let i = 9; i < d - 8; i += 17) plate(c, x - 17, y + i, 33, 12, p.pantsCargo, 3);
}

function sterileBay(c: Brush, x: number, z: number, isSample: boolean) {
  c.save();
  c.translate(x, z);
  plate(c, -164, -301, 488, 602, p.tealDark, 54);
  plate(c, -155, -292, 470, 584, p.shirt, 49);
  plate(c, -147, -284, 454, 568, isSample ? p.poloLight : p.poloDark, 41);
  plate(c, -103, -216, 206, 432, p.navy, 16);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 9; k++) plate(c, -92 + k * 23, s * 229, 14, 24, p.khakiLight);
    trench(c, 145, s * 144 - 78, 156);
  }
  for (let i = 0; i < 4; i++) plate(c, 202, -112 + i * 68, 52, 16, p.shirt, 6);
  c.restore();
}

/** The two service islands align to their hardware two metres behind the interaction points. */
export function lab(c: Brush) {
  const { min, max, entrance, terminal, canister } = cureHangar;
  const w = (max.x - min.x) * cmPerM,
    d = (max.z - min.z) * cmPerM;
  c.scale(c.canvas.width / w, c.canvas.height / d);
  grid(c, w, d, 200, [p.denimLight, p.pantsLight, p.denimStitch]);
  const aisle = (entrance.x - min.x) * cmPerM;
  plate(c, aisle - 218, 0, 436, d, p.tealDark);
  for (let i = 0; i < d; i += 52) plate(c, aisle - 184, i, 368, 49, i % 104 ? p.polo : p.poloLight);
  for (const side of [-1, 1]) {
    plate(c, aisle + side * 196, 0, 9, d, p.shirt);
    trench(c, aisle + side * 256, 1, d);
    trench(c, aisle + side * 1236, 50, d - 100);
    for (let y = 72; y < d; y += 85) plate(c, aisle + side * 155, y, 9, 38, p.brass);
    for (let y = 110; y < d; y += 600) plate(c, aisle + side * 1067 - 108, y, 216, 436, p.navy + '72', 16);
  }
  for (const [i, t] of [terminal, canister].entries()) sterileBay(c, (t.x - min.x - 2) * cmPerM, (t.z - min.z) * cmPerM, !!i);
  c.save();
  c.translate(aisle, 471);
  c.beginPath();
  c.arc(0, 0, 128, 0, turn);
  stroke(c, p.bone, 10);
  for (let i = 0; i < 4; i++) {
    plate(c, -26, -93, 52, 96, p.shirt, 4);
    c.rotate(Math.PI / 2);
  }
  c.restore();
  for (let j = 0; j < 5; j++) plate(c, aisle - 160 + j * 69, 35, 43, 123, p.shirt);
}

function serviceTrack(c: Brush, half: number) {
  plate(c, -221, 1123, 442, half - 1123, p.navy + '7b');
  plate(c, -242, 1130, 484, half - 1130, p.tealDark);
  for (const side of [-1, 1]) {
    const x = side * 209;
    plate(c, x, 1130, 11, half - 1130, p.bone);
    trench(c, side * 306, 1035, half - 1035);
    plate(c, side * 1646, 808, 25, 1672, p.khaki);
    for (let i = 0; i < 13; i++) plate(c, side * 186, 1243 + i * 228, 9, 72, p.canvasTan);
  }
  for (let i = 0; i < 9; i++) plate(c, -167 + i * 39, 1620, 21, 132, p.denimStitch);
}

/** The octagonal pump foundation is deliberately distinct from live circular danger cues. */
function pump(c: Brush) {
  for (const [radius, ink] of [
    [1217, p.navy],
    [1190, p.brass],
    [1154, p.tealDark],
    [958, p.mustardLight],
    [935, p.tealDark],
    [914, p.poloDark],
    [782, p.polo],
  ] as const) {
    c.fillStyle = ink;
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (turn * (i + 0.5)) / 8;
      c.lineTo(radius * Math.cos(a), radius * Math.sin(a));
    }
    c.closePath();
    c.fill();
  }
  for (let i = 0; i < 8; i++) {
    // Eight copper collector branches radiate from the clean-water manifold.
    plate(c, -83, 364, 166, 568, p.navySeam, 22);
    plate(c, -44, 384, 88, 532, p.hairCopper, 20);
    for (let y = 433; y < 900; y += 86) plate(c, -61, y, 122, 18, p.khakiSeam);
    plate(c, -432, 943, 864, 67, p.pantsDark, 11);
    for (let j = -7; j <= 7; j++) {
      plate(c, j * 54 - 12, 948, 25, 54, p.denimStitch);
      if (Math.abs(j) > 3) plate(c, j * 54 - 12, 879, 24, 17, p.khakiLight);
    }
    for (const s of [-1, 1]) {
      plate(c, s * 281, 527, 24, 187, p.pantsCargo);
      plate(c, s * 281, 658, 13, 39, p.shirt);
    }
    c.rotate(turn / 8);
  }
}

export function marshalling(c: Brush) {
  const side = plantWidthM * cmPerM,
    half = side / 2;
  c.scale(c.canvas.width / side, c.canvas.height / side);
  grid(c, side, side, 320, [p.denim, p.pantsDark, p.denim, p.pantsCargo]);
  c.translate(half, half);
  for (let i = 0; i < 4; i++) {
    serviceTrack(c, half);
    plate(c, 622, 1112, 837, 939, p.navy + '73', 37);
    plate(c, 652, 1142, 777, 879, p.pantsDark, 29);
    for (let j = 0; j < 7; j++) {
      plate(c, 719 + j * 102, 1250, 61, 648, p.denim);
      plate(c, 719 + j * 102, 1250, 61, 23, p.brass);
    }
    c.rotate(Math.PI / 2);
  }
  pump(c);
  plate(c, -402, -292, 408, 584, p.navySeam, 36);
  plate(c, -388, -278, 380, 556, p.poloDark, 28);
  for (const s of [-1, 1]) {
    trench(c, -46, s * 159 - 94, 188);
    for (let j = 0; j < 7; j++) plate(c, -356 + 49 * j, s * 243, 23, 21, p.brass);
    c.beginPath();
    c.moveTo(-269, 162 * s);
    c.lineTo(-269, 356 * s);
    c.lineTo(-23, 552 * s);
    c.lineTo(129, 552 * s);
    stroke(c, p.pantsCargo, 33);
    stroke(c, p.silver, 13);
  }
  // The receiving bay is north of the gun platform. Follow the slab
  // joints past its west corner, leaving the central pump dial intact.
  const [dx, dz] = finale.installation.at;
  const x = dx * cmPerM,
    z = dz * cmPerM;
  c.beginPath();
  c.moveTo(-half, -620);
  c.lineTo(-3120, -620);
  c.lineTo(-2540, z);
  c.lineTo(x - 184, z);
  stroke(c, p.navySeam, 76);
  stroke(c, p.schoolBusYellow, 38);
  for (let u = -2390; u < x - 300; u += 420) {
    c.beginPath();
    c.moveTo(u, z - 104);
    c.lineTo(u + 104, z);
    c.lineTo(u, z + 104);
    stroke(c, p.navySeam, 60);
    stroke(c, p.bone, 32);
  }
  plate(c, x - 194, z - 194, 388, 388, p.schoolBusYellow, 50);
  plate(c, x - 163, z - 163, 326, 326, p.tealDark, 39);
}
