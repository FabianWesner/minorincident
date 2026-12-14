import { Rng } from '../../../core/Rng';
import { sunrise } from '../../../render/district/signCanvas';

type Brush = CanvasRenderingContext2D;
const blue = '#173561',
  white = '#fff2c9',
  amber = '#ffbc54';
function label(c: Brush, name: string, x: number, y: number, px: number, ink: string) {
  c.fillStyle = ink;
  c.font = '900 ' + px + 'px Arial';
  c.fillText(name, x, y);
}

export function plaque(c: Brush) {
  c.fillStyle = blue;
  c.fillRect(0, 0, 950, 300);
  c.save();
  c.translate(33, 22);
  sunrise(c);
  c.restore();
  label(c, 'S U N S E T   G R O V E', 609, 73, 45, amber);
  label(c, 'POLICE', 609, 195, 152, white);
}

export function canopy(c: Brush) {
  c.fillStyle = blue;
  c.fillRect(0, 0, 1024, 84);
  for (const x of [44, 123, 202, 821, 900, 979]) {
    c.fillStyle = x % 2 ? white : amber;
    c.fillRect(x - 25, 17, 50, 50);
  }
  label(c, 'G R O V E   P O L I C E', 512, 45, 46, white);
}

export function transit(c: Brush) {
  c.fillStyle = '#153950';
  c.fillRect(0, 0, 750, 360);
  c.fillStyle = '#d07632';
  c.fillRect(0, 256, 750, 104);
  c.fillStyle = white;
  c.fillRect(20, 25, 210, 210);
  c.fillStyle = '#d24c35';
  c.fillRect(99, 50, 52, 159);
  c.fillRect(46, 102, 158, 52);
  label(c, 'E V A C', 487, 103, 116, white);
  label(c, 'S U N S E T   G R O V E', 487, 203, 35, amber);
  label(c, 'B U S    0 1     /     0 2', 375, 313, 56, white);
}

// Work in centimetres so one paint recipe fits the square apron and narrow bus strip.
function surface(c: Brush, x: number, z: number, step: number, tiles: string[]) {
  const rng = new Rng(86, 'motor pool');
  c.scale(c.canvas.width / x, c.canvas.height / z);
  c.fillStyle = tiles[0];
  c.fillRect(0, 0, x, z);
  for (let j = 0; j < z; j += step)
    for (let i = 0; i < x; i += step) {
      c.fillStyle = tiles[1 + Math.floor(rng.next() * (tiles.length - 1))];
      c.fillRect(i + 1, j + 1, step - 2, step - 2);
      c.fillStyle = '#ffefd633';
      c.fillRect(i + 1, j + 1, step - 2, 1.4);
    }
  return () => {
    for (let i = 0; i < (x * z) / 270; i++) {
      const u = rng.next() * x,
        v = rng.next() * z;
      c.fillStyle = i % 3 ? '#261c261a' : '#ffeecc29';
      c.fillRect(u, v, 1 + rng.next() * 8, rng.next() * 4);
    }
    // Tyre arcs in opposing pairs. Broken edges let the joints show through.
    c.strokeStyle = '#28232c0d';
    c.lineWidth = 3.54;
    for (let j = 0; j < 3; j++)
      for (const d of [0, 161])
        for (let i = 0; i < 8; i++) {
          c.beginPath();
          c.arc(x * (0.26 + 0.38 * j), z + 291, 409 + d + 3 * i + j * 26, 3.54, 5.4);
          c.stroke();
        }
    for (let i = 0; i < x / 38; i++) {
      c.save();
      c.translate(i % 2 ? rng.next() * x : 70 + rng.next() * 76, i % 2 ? 38 + rng.next() * 119 : rng.next() * z);
      c.rotate(rng.next() * 5);
      c.fillStyle = '#35263440';
      c.fillRect(2, 2, 13, 19);
      c.fillStyle = i % 3 ? '#ffebc4' : '#c3d6c9';
      c.fillRect(0, 0, 13, 19);
      c.fillStyle = '#57475699';
      for (const v of [3, 6, 9, 12]) c.fillRect(2, v, 8, 1);
      c.restore();
    }
  };
}

function hatch(c: Brush, x: number, y: number, w: number, h: number, ink: string) {
  c.fillStyle = ink;
  c.fillRect(x, y, w, 6);
  c.fillRect(x, y + h - 6, w, 6);
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.transform(1, 0, -0.65, 1, x, y);
  for (let i = 0; i < w + h; i += 56) c.fillRect(i, 0, 12, h);
  c.restore();
}

export function forecourt(c: Brush) {
  const age = surface(c, 1400, 1550, 100, ['#8d7060', '#c8ae97', '#bea995', '#cdb09a', '#c5aa93']);
  hatch(c, 1048, 10, 338, 70, '#fce190');
  hatch(c, 1048, 850, 338, 70, '#fce190');
  c.fillStyle = '#fff0c1';
  for (let i = 0; i < 4; i++) c.fillRect(1049, 70 + 262 * i, 335, 7);
  for (let i = 0; i < 3; i++) label(c, '0' + (i + 1), 1305, 193 + i * 262, 46, '#ffecbd');
  c.save();
  c.translate(613, 557);
  c.globalAlpha = 0.63;
  c.strokeStyle = '#f8e5be';
  c.lineWidth = 8;
  c.beginPath();
  c.arc(0, 0, 216, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.arc(0, 0, 185, 0, Math.PI * 2);
  c.stroke();
  c.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      r = i % 2 ? 84 : 174;
    c.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  c.closePath();
  c.fill();
  label(c, 'SG', 0, 4, 71, '#8e7358');
  c.restore();
  hatch(c, 26, 1253, 338, 65, '#efba61');
  age();
}

const street = ['#403e4c', '#696774', '#696570', '#63616e', '#65636f'];
export function embark(c: Brush) {
  const age = surface(c, 2400, 796, 200, street);
  for (const k of [14, 718]) hatch(c, 525, k, 1370, 62, '#ffc156');
  for (const k of [112, 670]) {
    c.fillStyle = '#efe2c8';
    c.fillRect(558, k, 1316, 7);
    for (let j = 0; j < 11; j++) c.fillRect(571 + 128 * j, k - 8, 8, 21);
  }
  for (const x of [265, 2140]) {
    c.fillStyle = '#e6d9bb';
    for (let j = 0; j < 7; j++) c.fillRect(x - 75, 110 + j * 88, 150, 41);
  }
  for (const [x, y, text] of [
    [1210, 182, 'BUS    01'],
    [1210, 597, 'BUS    02'],
  ] as const)
    label(c, text, x, y, 76, '#f3d9ae');
  age();
}

export function arrival(c: Brush) {
  const age = surface(c, 980, 484, 245, street);
  hatch(c, 20, 13, 100, 457, '#ebb453');
  for (const y of [27, 447]) {
    c.fillStyle = '#dfb772';
    c.fillRect(148, y, 815, 7);
    for (let i = 0; i < 8; i++) c.fillRect(158 + i * 111, y - 6, 12, 19);
  }
  // Overlapping rubber marks arc into the yard from the bridge.
  c.strokeStyle = '#33283416';
  c.lineWidth = 3;
  for (let k = 0; k < 8; k++) {
    c.beginPath();
    c.moveTo(7, 119 + k * 3);
    c.bezierCurveTo(550, 82 + k * 3, 576, 77 + k * 3, 793, 479);
    c.stroke();
  }
  c.fillStyle = '#faeacd';
  for (let i = 2; i < 4; i++) c.fillRect(165 + 213 * i, 237, 151, 9);
  age();
}

export const loadingPad = { x: 193.5, z: -19.55, width: 37, depth: 17.9 };
export function loadingBays(c: Brush) {
  const w = loadingPad.width * 100,
    d = loadingPad.depth * 100;
  const age = surface(c, w, d, 310, ['#403442', '#65626d', '#565865', '#615c62']);
  // Stagger the box truck and trailer bays. The shared braking lane is
  // kept clear except for diagonal lines and the tyre arcs.
  for (const [x, y, length] of [
    [1240, 1210, 980],
    [2120, 355, 1500],
  ]) {
    c.fillStyle = '#ffdaa1';
    for (const side of [-1, 1]) {
      c.fillRect(x, y + side * 196, length, 9);
      c.fillRect(x, y + side * 196 - side * 32, 10, 37);
    }
    hatch(c, x - 85, y - 197, 83, 398, '#f8ae3f');
    c.fillStyle = '#28233357';
    for (const dz of [-90, 90]) c.fillRect(x + 69, y + dz, length - 80, 22);
  }
  c.fillStyle = '#ffdb9c';
  for (let x = 45; x < w; x += 155) c.fillRect(x, 878, 80, 10);
  hatch(c, 104, 1586, w - 208, 124, '#efb45c');
  for (const x of [954, 2657])
    for (let i = 0; i < 9; i++) {
      c.fillStyle = '#d5ccab';
      c.fillRect(x, 700 + i * 41, 164, 22);
    }
  age();
}

export function boardingPad(c: Brush) {
  const age = surface(c, 2400, 980, 148, ['#665451', '#b19680', '#b79887', '#baa496']);
  for (const y of [114, 464, 853]) {
    c.fillStyle = '#ffe1a3';
    c.fillRect(48, y, 2304, 8);
  }
  for (const x of [547, 1772]) {
    c.fillStyle = '#ffe1a3';
    c.fillRect(x, 120, 8, 340);
  }
  hatch(c, 140, 536, 2120, 63, '#e7a444');
  for (let i = 0; i < 6; i++) {
    c.fillStyle = '#473e4cad';
    c.fillRect(1102 + i * 98, 771, 91, 74);
  }
  age();
}

/** Worn brick and concrete service paths between the streets. Broad
 * strips of exposed aggregate and gutters carry the eye to the next road. */
export function alley(c: Brush) {
  const rand = new Rng(53, 'passage');
  const w = 300,
    d = 2100;
  c.scale(c.canvas.width / w, c.canvas.height / d);
  c.fillStyle = '#594852';
  c.fillRect(0, 0, w, d);
  const bricks = ['#b99176', '#c9a688', '#b59883', '#bea193', '#d0b596'];
  for (let row = 0; row < d / 25; row++) {
    const y = row * 25;
    for (let i = 0; i < 6; i++) {
      const x = i * 50 + (row % 2) * 25 - 1;
      c.fillStyle = bricks[Math.floor(rand.next() * bricks.length)];
      c.fillRect(x, y + 1, 49, 24);
      c.fillStyle = '#fff5cb67';
      c.fillRect(x, y + 1, 48, 1.2);
    }
  }
  for (const x of [0, 261]) {
    c.fillStyle = '#49404e';
    c.fillRect(x, 0, 39, d);
    for (let i = 0; i < 30; i++) {
      const y = i * 70;
      if (i % 9 === 1) {
        c.fillStyle = '#928581';
        for (let j = 0; j < 10; j++) c.fillRect(x + 4, y + j * 7, 31, 3);
      } else {
        c.fillStyle = i % 3 ? '#92837c' : '#a48b79';
        c.fillRect(x + 1, y + 1, 37, 68);
        c.fillStyle = '#f3c885';
        c.fillRect(x + 15, y + 6, 9, 47);
      }
    }
  }
  for (let i = 0; i < 117; i++) {
    const x = rand.next() * w,
      y = rand.next() * d;
    const stain = c.createRadialGradient(x, y, 0, x, y, 18 + rand.next() * 102);
    stain.addColorStop(0, i % 5 ? '#473c494f' : '#efe2ad69');
    stain.addColorStop(1, '#4b403c00');
    c.fillStyle = stain;
    c.fillRect(x - 120, y - 120, 240, 240);
  }
  for (let i = 0; i < 7200; i++) {
    c.fillStyle = i % 2 ? '#3621393d' : '#fff1c140';
    c.fillRect(rand.next() * w, rand.next() * d, 2 + rand.next() * 5, rand.next() * 3);
  }
}
