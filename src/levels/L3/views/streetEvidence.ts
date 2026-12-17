import { paperScatter } from '../../../render/district/paperScatter';
import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import { DistrictDecals } from '../../../render/district/DistrictDecals';
import { paint } from '../../../render/district/signCanvas';
import type { DistrictDecal } from '../../../render/districtArt';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { ruts } from './outskirts';
import { l3Dressing } from '../layout';

type Brush = CanvasRenderingContext2D;
const cellPx = 256;
const width = 4 * cellPx;
const stamp = { limit: 0, papers: 1, oil: 2, tread: 3, hatch: 4, stripe: 5, ruts: 6, glass: 7, bus: 8, stopBay: 9 };
const north = Math.PI / 2;

// Painted in the direction of travel. The lane turns east with the stamp.
function lanePaint(c: Brush, checkpoint: boolean) {
  const { schoolBusYellow, picketWhite, navy } = palette;
  c.fillStyle = checkpoint ? navy + 'b8' : '#9a392eaa';
  c.fillRect(4, 3, 248, 250);
  c.fillStyle = checkpoint ? schoolBusYellow : picketWhite;
  for (const x of [6, 244]) c.fillRect(x, 3, 6, 250);
  if (checkpoint) {
    for (let x = 14; x < 220; x += 32) {
      c.beginPath();
      c.moveTo(x, 10);
      c.lineTo(x + 16, 10);
      c.lineTo(x + 33, 54);
      c.lineTo(x + 17, 54);
      c.fill();
    }
    c.fillRect(15, 219, 226, 11);
  } else {
    c.beginPath();
    c.moveTo(128, 12);
    c.lineTo(193, 63);
    c.lineTo(128, 39);
    c.lineTo(63, 63);
    c.fill();
  }
  c.font = '900 76px Arial';
  c.fillText(checkpoint ? 'STOP' : 'BUS', 128, 147, 195);
  c.font = 'bold 35px Arial';
  c.fillText(checkpoint ? 'CONTROL' : 'ONLY', 128, 192, 188);
}

function roadAtlas(c: Brush) {
  const rand = new Rng(871, 'crossings');
  const { picketWhite, schoolBusYellow, navy, asphalt } = palette;
  function cell(i: number, draw: () => void) {
    c.save();
    c.translate((i % 4) * cellPx, Math.floor(i / 4) * cellPx);
    c.beginPath();
    c.rect(2, 2, cellPx - 4, cellPx - 4);
    c.clip();
    draw();
    c.restore();
  }
  cell(stamp.limit, () => {
    c.font = '900 76px Arial';
    c.fillStyle = picketWhite + 'd4';
    c.fillText('STOP', 128, 132);
    c.fillRect(6, 32, 244, 18);
  });
  cell(stamp.papers, () => {
    c.save();
    c.translate(cellPx / 2, cellPx / 2);
    c.scale(7, 7);
    c.fillStyle = navy + '77';
    c.fillRect(-6, -11, 18, 26);
    c.fillStyle = '#fcecd5';
    c.fillRect(-9, -13, 18, 26);
    c.fillStyle = '#246582';
    c.fillRect(-8, -11, 16, 6);
    c.fillStyle = asphalt;
    for (const y of [-3, 1, 5, 9]) c.fillRect(-6, y, 11, 1);
    c.restore();
  });
  cell(stamp.oil, () => {
    for (let i = 0; i < 107; i++) {
      const t = rand.next() * Math.PI * 2;
      const r = rand.next() * 110;
      const x = 128 + r * Math.cos(t);
      const y = 128 + r * Math.sin(t);
      c.fillStyle = i % 5 === 0 ? '#59312e59' : '#201c2b63';
      c.beginPath();
      c.arc(x, y, 1 + (1 - r / 111) * rand.next() * 39, 0, Math.PI * 2);
      c.fill();
    }
  });
  cell(stamp.tread, () => {
    c.fillStyle = '#15121c81';
    for (const x of [38, 198])
      for (let y = 4; y < 246; y += 4) {
        const shift = Math.round((y - 102) ** 2 * 0.0007);
        if (rand.next() < 0.93) c.fillRect(x + shift, y, 19, 3);
      }
  });
  cell(stamp.hatch, () => {
    c.transform(1, 0, -0.36, 1, 0, 0);
    c.fillStyle = schoolBusYellow + 'd4';
    for (let i = 0; i < 365; i += 34) c.fillRect(i, 5, 15, 246);
  });
  cell(stamp.glass, () => {
    // Safety glass scatters in a fan. Shadow, cool face and a sunward cut.
    const fragments = 92;
    for (let i = 0; i < fragments; i++) {
      const t = rand.next() ** 1.5;
      const r = 2 + rand.next() * 8 * (1 - t);
      c.save();
      c.translate(25 + 199 * t, 128 + (rand.next() - 0.5) * (54 + t * 168));
      c.rotate(rand.next() * Math.PI);
      c.fillStyle = palette.uiDark + '98';
      c.fillRect(-r, 0, 2 * r, r);
      c.fillStyle = i % 4 ? palette.denimStitch : picketWhite;
      c.beginPath();
      c.moveTo(-r, 0);
      c.lineTo(0, -r);
      c.lineTo(r, r * 0.33);
      c.fill();
      c.fillStyle = picketWhite;
      c.fillRect(-r, 0, r, 1.5);
      c.restore();
    }
  });
  cell(stamp.bus, () => lanePaint(c, false));
  cell(stamp.stopBay, () => lanePaint(c, true));
  cell(stamp.ruts, () => ruts(c));
  cell(stamp.stripe, () => {
    c.fillStyle = picketWhite + 'd7';
    for (let i = 0; i < 8; i++) c.fillRect(4, 4 + i * 32, 248, 14);
  });
  // Paint wear once per tile. The decals already rotate and stretch independently.
  const wear = document.createElement('canvas');
  wear.width = wear.height = cellPx;
  const mask = wear.getContext('2d')!;
  const chipsPerCell = 3375;
  const maxChipPx = 4;
  mask.fillStyle = '#0006';
  for (let i = 0; i < chipsPerCell; i++)
    mask.fillRect(rand.next() * cellPx, rand.next() * cellPx, rand.next() * maxChipPx, rand.next() * maxChipPx);
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = c.createPattern(wear, 'repeat')!;
  c.fillRect(0, 0, width, width);
}

const brokenWindows = [
  [-135.6, 1.3, 3.8, 2.1, 0.4],
  [-94.8, 2.9, 3.4, 2.1, 0.5],
  [-14.5, -20.4, 3.5, 1.7, -0.33],
] as const;

export function evidence(host: LevelViewHost): LevelView {
  const marks: DistrictDecal[] = [];
  const low = host.quality() === 'low';
  const world = host.districts();
  const scatter = paperScatter(marks, 'response', (x, z) => world?.groundAt(x, z) ?? 0);
  function mark(cell: number, x: number, z: number, w: number, d: number, yaw = 0) {
    if (cell === stamp.papers) return scatter(cell, x, z, w, d, yaw);
    const y = (world?.groundAt(x, z) ?? 0) + 0.024;
    marks.push({ id: 'street-' + marks.length, scene: 'response', cell, position: [x, y, z], yaw, size: [w, d], ground: true });
  }
  for (const { x, z, decay, kind } of l3Dressing) {
    if (kind === 'jam') {
      const burstWindow = [-20, -2, 10, 28].includes(x);
      const inward = z < -28 ? 1 : -1;
      mark(stamp.oil, x - 0.65 * inward, z, 3.78, 2.37, x);
      if (burstWindow) mark(stamp.glass, x, z + 1.73 * inward, 2.33, 2.15, -inward * 1.14);
      else mark(stamp.tread, x - 2.08 * inward, z + 0.23 * inward, 2.2, 4.65, north - 0.16);
    }
    if (decay === 'wrecked' || kind === 'fire') mark(stamp.oil, x, z, 4.2, 3.8, x);
    if (kind === 'looted' || kind === 'bags') mark(stamp.papers, x, z, 3.6, 2.77, z);
  }
  for (const [x, z, w, d, yaw] of brokenWindows) mark(stamp.glass, x, z, w, d, yaw);
  mark(stamp.papers, -17.6, -18.7, 4.3, 2.9, 0.7);
  mark(stamp.oil, -94.5, 2.1, 4.2, 2.8, -0.16);
  mark(stamp.limit, -155.38, 0, 3.54, 3.34, north);
  mark(stamp.hatch, -150.91, 3.13, 5.72, 0.64);
  mark(stamp.stripe, -147.46, 0, 2.12, 5.51);
  mark(stamp.limit, -130.67, 0, 3.52, 3.11, -north);
  mark(stamp.hatch, -133.39, 3.11, 4.96, 0.61);
  mark(stamp.hatch, -133.51, -3.11, 5.84, 0.61);
  for (const [x, z, r] of [
    [-140, 0, -1.47],
    [-105, -1, -1.68],
    [-95.2, 0.7, north + 0.24],
    [-55, 18, -0.04],
    [-26, 0, 1.42],
    [33, -28, -1.31],
    [124, -23, -0.88],
    [131, -4, 0.44],
  ])
    mark(stamp.tread, x, z, 2.45, 7.99, r);
  for (const [x, z] of [
    [-151, -3.48],
    [-141.6, -6.3],
    [-134.25, -4.76],
    [-128.53, 2.5],
    [-90, 16],
    [-77.2, 24.3],
    [-56.2, 17],
    [-14.91, -15.86],
    [22, -23.8],
    [73, -24.12],
    [126, -21.58],
    [139, -0.9],
    [209, 0.3],
    [225, -2.14],
    [229.87, 1.87],
  ])
    mark(stamp.papers, x, z, 3.54, 3.28, x);
  for (const [x, z] of [
    [-55, 22],
    [-55, 6],
    [128, -22],
    [128, -7],
  ])
    mark(stamp.stripe, x, z, 2.4, 6.12, north);
  // The transit lane breaks at cross streets. The last bay ends before the turn.
  const transitZ = -25.9;
  for (const x of [-106, -75, -43, 5, 28, 57, 78, 105, 118]) {
    mark(stamp.bus, x, transitZ, 3.14, 6.8, -north);
    mark(stamp.tread, x + 1, transitZ, 2.2, 6.9, north - 0.1);
  }
  const inspectionX = 209;
  mark(stamp.stopBay, inspectionX, 0, 5.6, 6.6, -north);
  for (const side of [-1, 1]) {
    mark(stamp.hatch, inspectionX, side * 3.28, 6.6, 0.76);
    mark(stamp.tread, inspectionX - 2, side * 1.2, 1.95, 8.3, north);
  }
  // Cross-country tracks break toward the trailers and stop at the fence.
  for (const side of [-1, 1]) {
    const step = 8.6,
      overlap = 0.427;
    const track = (bay: number) => side * (31.3 + Math.sin(bay * 0.82) * 3.1);
    for (let bay = 0; bay < 8; bay++) {
      const x = 138 + bay * step;
      const start = track(bay - 0.5),
        end = track(bay + 0.5);
      const z = (start + end) / 2;
      mark(stamp.ruts, x, z, 3.8, Math.hypot(step, end - start) + overlap, Math.atan2(step, end - start));
      if (bay % 3 === 0) mark(stamp.papers, x - 1.54, z + 1.86, 3.1, 2.4, x);
    }
    for (const x of [138, 178, 202, 223, 236]) {
      const z = side * (38 + Math.sin(x) * 3.4);
      const scale = 1 + 0.4 * Math.cos(x * side * 0.84);
      if (x !== 223) mark(stamp.oil, x, z, 4.6 * scale, 3.7 * scale, x);
      mark(stamp.papers, x + 0.27, z - 0.213, 3.22, 2.74, x);
    }
  }
  const object = new DistrictDecals(marks, paint(width, width, roadAtlas));
  const update = () => object.update(host.view.cameraTarget, low);
  update();
  return { object, update, prewarm: update, dispose: () => object.dispose() };
}
