import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import type { DistrictDecal } from '../../../render/districtArt';
import { DistrictDecals } from '../../../render/district/DistrictDecals';
import { paint } from '../../../render/district/signCanvas';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { rescueFires } from '../rescueDressing';

type Brush = CanvasRenderingContext2D;
const { schoolBusYellow, picketWhite, asphalt, redDark, vestTrim, navy, uiDark } = palette;
const marks = { soot: 0, brake: 1, bills: 2, clearance: 3, stop: 4, hazard: 5, drain: 6, drift: 7, trail: 8 };
const tilePx = 256;
const columns = 4;
const half = tilePx / 2;
const rightAngle = Math.PI / 2;

function cinders(c: Brush, random: Rng) {
  const ash = c.createRadialGradient(0, 0, 6, 0, 0, half);
  ash.addColorStop(0, uiDark);
  ash.addColorStop(0.39, vestTrim + '9a');
  ash.addColorStop(1, asphalt + '00');
  c.fillStyle = ash;
  c.fillRect(-half, -half, tilePx, tilePx);
  for (let i = 0; i < 200; i++) {
    c.save();
    c.rotate(random.next() * 2 * Math.PI);
    const r = 111 * random.next();
    c.globalAlpha = 0.93 - 0.007 * r;
    c.fillStyle = uiDark;
    c.fillRect(r, 0, 3 + random.next() * 12, 1 + random.next() * 7);
    c.restore();
  }
}

function skids(c: Brush, random: Rng) {
  c.strokeStyle = navy;
  c.globalAlpha = 0.16;
  for (const lane of [-69, 69]) {
    for (let i = 0; i < 19; i++) {
      const x = lane + 22 * random.next();
      c.lineWidth = 1 + 3 * random.next();
      c.beginPath();
      c.moveTo(x - 15, 119 - random.next() * 46);
      c.bezierCurveTo(x - 23, 26, x + 25, -61, x + 12, -118 + random.next() * 28);
      c.stroke();
    }
  }
}

function handbills(c: Brush, random: Rng) {
  for (let i = 0; i < 16; i++) {
    c.save();
    c.translate(random.next() * 188 - 94, random.next() * 170 - 85);
    c.rotate(random.next() * Math.PI);
    c.fillStyle = uiDark + '99';
    c.fillRect(-7, -8, 17, 26);
    c.fillStyle = i % 4 ? picketWhite : schoolBusYellow;
    c.fillRect(-8, -11, 16, 24);
    c.fillStyle = i % 3 ? navy : redDark;
    c.fillRect(-6, -9, 12, 4);
    for (let y = -2; y < 9; y += 3) c.fillRect(-6, y, 10, 1);
    c.restore();
  }
}

function roadMark(c: Brush, cell: number, random: Rng) {
  c.fillStyle = cell === marks.stop ? picketWhite : schoolBusYellow;
  if (cell === marks.hazard) {
    for (let x = -147; x < 135; x += 48) {
      c.beginPath();
      c.moveTo(x, 111);
      c.lineTo(x + 21, 111);
      c.lineTo(x + 65, -111);
      c.lineTo(x + 44, -111);
      c.fill();
    }
  } else {
    c.fillRect(-124, -114, 248, 14);
    c.font = '900 106px Arial';
    c.fillText(cell === marks.stop ? 'STOP' : 'KEEP', 0, -43, 233);
    if (cell === marks.clearance) c.fillText('CLEAR', 0, 48, 233);
    else
      for (const x of [-76, 0, 76]) {
        c.beginPath();
        c.moveTo(x, 12);
        c.lineTo(x + 28, 93);
        c.lineTo(x - 28, 93);
        c.fill();
      }
    c.fillRect(-124, 103, 248, 7);
  }
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2400; i++) {
    c.globalAlpha = random.next();
    c.fillRect(random.next() * tilePx - half, random.next() * tilePx - half, 1 + random.next() * 3, 1 + random.next() * 7);
  }
}

// Rusted drain grates in the low side of the back lane. Loose leaves
// gather against the lip instead of filling the runners’ path.
function drain(c: Brush) {
  c.fillStyle = uiDark;
  c.fillRect(-116, -104, 232, 208);
  c.fillStyle = palette.khakiSeam;
  c.fillRect(-111, -99, 222, 198);
  c.fillStyle = navy;
  c.fillRect(-104, -93, 208, 186);
  for (let x = -96; x <= 96; x += 16) {
    c.fillStyle = palette.denimLight;
    c.fillRect(x - 4, -93, 9, 186);
    c.fillStyle = palette.sidewalk;
    c.fillRect(x - 4, -93, 2, 186);
  }
  for (const z of [-90, 0, 90]) {
    c.fillStyle = asphalt;
    c.fillRect(-103, z - 6, 206, 12);
  }
}

function leafDrift(c: Brush, random: Rng) {
  const tones = [palette.brass, palette.corgiOrange, palette.foliageLight, palette.cardiganRose, palette.canvasTan];
  for (let i = 0; i < 93; i++) {
    const x = (random.next() - 0.5) * 232;
    const y = 25 * Math.sin(x * 0.036) + 83 * random.next() ** 3 - 22;
    c.save();
    c.translate(x, y);
    c.rotate(random.next() * Math.PI);
    c.fillStyle = tones[i % tones.length];
    c.beginPath();
    c.ellipse(0, 0, 1.3 + random.next() * 2.2, 1.1, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
}

// Worn shared-path stencil. The open centre keeps the runner's shadow readable.
function trail(c: Brush, random: Rng) {
  c.globalAlpha = 0.56;
  c.fillStyle = schoolBusYellow;
  for (const x of [-84, -19]) {
    c.beginPath();
    c.moveTo(x, -67);
    c.lineTo(x + 33, -67);
    c.lineTo(x + 90, 0);
    c.lineTo(x + 33, 67);
    c.lineTo(x, 67);
    c.lineTo(x + 56, 0);
    c.fill();
  }
  for (let i = 0; i < 390; i++) c.clearRect(random.next() * 180 - 90, random.next() * 140 - 70, 2 + random.next() * 11, 3);
}

function hazardAtlas(c: Brush) {
  const random = new Rng(164, 'rescue road paint');
  for (const cell of Object.values(marks)) {
    c.save();
    c.translate((cell % columns) * tilePx + half, Math.floor(cell / columns) * tilePx + half);
    c.beginPath();
    c.rect(-124, -124, 248, 248);
    c.clip();
    if (cell === marks.soot) cinders(c, random);
    else if (cell === marks.brake) skids(c, random);
    else if (cell === marks.bills) handbills(c, random);
    else if (cell === marks.drain) drain(c);
    else if (cell === marks.drift) leafDrift(c, random);
    else if (cell === marks.trail) trail(c, random);
    else roadMark(c, cell, random);
    c.restore();
  }
}

/** Surface paint shares the district decal atlas format, selection and depth. */
export function roadWear(host: LevelViewHost): LevelView {
  const district = host.districts();
  const low = host.quality() === 'low';
  const rows: DistrictDecal[] = [];
  const surfaceBiasM = 0.014;
  function ground(cell: number, x: number, z: number, w: number, d: number, yaw = 0) {
    const y = (district?.groundAt(x, z) ?? 0) + surfaceBiasM;
    rows.push({ id: 'wear-' + rows.length, scene: 'rescue', cell, position: [x, y, z], yaw, ground: true, size: [w, d] });
  }
  for (const { x, z, radius } of rescueFires) ground(marks.soot, x, z, radius * 3.1, radius * 2.7, x);
  for (const [x, z, yaw] of [
    [-69, 29, 1.14],
    [-37, 29, 1.65],
    [-31, -29, 0.12],
    [-66, 14, -0.27],
    [15, 38, 0.1],
    [67.42, 30.23, 1.65],
  ])
    ground(marks.brake, x, z, 2.32, 6.83, yaw);
  for (const [x, z] of [
    [-42, -34],
    [-62, -23],
    [-68.73, 15.9],
    [-69, 9],
    [-25, 41],
    [-13.06, 47.26],
    [19.1, 46.6],
    [59.43, 47.73],
    [74.6, 29.52],
  ])
    ground(marks.bills, x, z, 2.74, 2.41, x);
  // The shelter faces east. Mark its loading lane between the kerb and centre line.
  ground(marks.hazard, -64.7, -9, 5.1, 0.65, rightAngle);
  ground(marks.drain, -64.7, -12.1, 0.9, 0.6, rightAngle);
  ground(marks.drift, -65.7, -6.8, 4.2, 1.3, rightAngle);
  ground(marks.bills, -66.8, -10.9, 3.8, 2.2, -0.4);
  ground(marks.drift, 19.5, 36.1, 5.6, 2.4, 0.2);
  ground(marks.bills, 17.4, 35.9, 2.9, 2.3, 0.2);
  ground(marks.drift, 21.3, 39.7, 4.5, 1.8, rightAngle);
  ground(marks.clearance, -68.39, 35.65, 4.25, 1.71, 0);
  ground(marks.stop, 73.75, 30.07, 5.91, 2.37, -rightAngle);
  ground(marks.hazard, 75.61, 30.07, 7.44, 0.72, -rightAngle);
  ground(marks.hazard, 82.08, 30.07, 6.65, 0.86, rightAngle);
  // Resume beyond each junction so paint never extends across a cross street.
  for (const x of [-26, -17, -8, 2, 11, 29, 38, 47, 56, 65]) ground(marks.trail, x, 48, 1.9, 1.52);
  const drainZ = 49.31;
  for (const x of [-16, 5, 28, 54, 68]) ground(marks.drain, x, drainZ, 0.89, 0.71);
  for (const x of [-14, 2, 7, 23, 25, 30, 45, 54, 63, 70]) {
    ground(marks.drift, x, drainZ, 4.65, 2.21, 0.08 * Math.sin(x));
    if (x % 2) ground(marks.drift, x + 1, 46.74, 3.78, 1.7, Math.PI);
  }
  const object = new DistrictDecals(rows, paint(tilePx * columns, tilePx * columns, hazardAtlas));
  const update = () => object.update(host.view.cameraTarget, low);
  update();
  return { object, update, prewarm: update, dispose: () => object.dispose() };
}
