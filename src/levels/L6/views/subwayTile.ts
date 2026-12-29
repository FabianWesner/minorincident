import { bone, box, disc, honey, sea } from '../../../render/district/signCanvas';
import { Sculpt } from '../../../render/props/Sculpt';

type Brush = CanvasRenderingContext2D;
const ink = '#142d39',
  glaze = '#429297',
  cream = '#eee3c5';
const rail = 0.4;
const tile = 32;
const pixelsPerMetre = 80;
const flat = ['#c2af90', '#b8a689', '#c0ab8f', '#ccb799', '#baa488'];
const vitreous = ['#f5eac9', '#e8dabe', '#eee3c5', '#f5e7cc'];

function field(c: Brush, w: number, h: number, wall: boolean) {
  const set = wall ? vitreous : flat;
  const span = wall ? tile * 2 : tile;
  c.fillStyle = wall ? '#867c69' : '#655953';
  c.fillRect(0, 0, w, h);
  for (let row = 0; row < h / tile; row++) {
    const y = tile * row;
    for (let col = -1; col < w / span; col++) {
      const x = span * col + (wall && row % 2 ? tile : 0);
      const id = Math.abs(Math.sin(col * 9.13 + row * 2.45));
      c.fillStyle = set[Math.floor(id * set.length)];
      c.fillRect(x + 1.6, y + 1.6, span - 2, tile - 2);
      c.fillStyle = wall ? '#fffae9a1' : '#fff6e542';
      c.fillRect(x + 2, y + 2, span - 3, 2);
      if (wall) continue;
      c.fillStyle = '#15374044';
      if (col % 4 === 0 && row % 4 === 0) {
        c.save();
        c.translate(x, y);
        c.rotate(Math.PI / 4);
        c.fillStyle = ink;
        c.fillRect(-6, -6, 12, 12);
        c.restore();
      }
      if (id > 0.98) c.fillRect(x + 9, y + 6, 3, 1.8);
    }
  }
}

/** Bisque floor squares, paired brass pinstripes and a continuous evacuation band. */
export function stationTile(c: Brush, platform: boolean) {
  const w = pixelsPerMetre * (platform ? 60 : 30),
    h = pixelsPerMetre * (platform ? 10 : 20);
  c.scale(c.canvas.width / w, c.canvas.height / h);
  field(c, w, h, false);
  wornGlaze(c, w, h, platform);
  const band = rail * pixelsPerMetre;
  for (const y of [band, h - band * 2]) {
    box(c, 0, y, w, band, sea);
    box(c, 0, y + 3, w, 2, honey);
    box(c, 0, y + band - 6, w, 2, honey);
    for (let x = 16; x < w; x += tile) {
      c.save();
      c.translate(x, y + band / 2);
      c.rotate(Math.PI / 4);
      box(c, -6, -6, 12, 12, x % 64 === 16 ? glaze : bone);
      c.restore();
    }
  }
  const cols = platform ? 10 : 5;
  for (let i = 0; i < cols; i++) {
    const x = i * 6 * pixelsPerMetre;
    const shade = c.createLinearGradient(x - 45, 0, x + 40, 0);
    shade.addColorStop(0, '#1d292f00');
    shade.addColorStop(0.52, '#1d292f37');
    shade.addColorStop(1, '#1d292f00');
    c.fillStyle = shade;
    c.fillRect(x - 45, 0, 85, h);
  }
  if (platform) {
    for (let i = 0; i < cols; i++) {
      c.save();
      c.translate(((i + 0.5) * w) / cols, 656);
      box(c, -73, -29, 146, 58, sea, 9);
      disc(c, -42, 0, 22, honey);
      c.font = '900 31px Arial';
      c.fillStyle = ink;
      c.fillText('N', -42, 2);
      c.fillStyle = bone;
      c.font = '900 45px Arial';
      c.fillText('➜', 24, 2);
      c.restore();
    }
  }
}

export function glazed(c: Brush, span: number, relief = false) {
  const w = span * pixelsPerMetre,
    h = 352;
  c.scale(c.canvas.width / w, c.canvas.height / h);
  if (relief) {
    c.fillStyle = cream;
    c.fillRect(0, 0, w, h);
  } else field(c, w, h, true);
  for (const [y, height, tone] of [
    [0, 18, ink],
    [18, 56, sea],
    [68, 4, honey],
    [245, 6, honey],
    [251, 77, glaze],
    [328, 24, ink],
  ] as const) {
    box(c, 0, y, w, height, tone);
  }
  for (let x = 0; x < w; x += tile) {
    box(c, x, 253, 2, 75, sea);
    box(c, x + 2, 253, 5, 75, '#bdffdc55');
    box(c, x + 3, 31, 25, 24, glaze);
    disc(c, x + 15, 43, 9, cream);
  }
  const shade = c.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, '#12253ca6');
  shade.addColorStop(0.45, '#f1bb5100');
  shade.addColorStop(1, '#26172a7a');
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h);
}

export function board(c: Brush, label: string, badge = 'N', warm = false) {
  const { width: w, height: h } = c.canvas;
  const dark = warm ? '#7d2c22' : ink;
  box(c, 0, 0, w, h, dark);
  box(c, 4, 4, w - 8, h - 8, warm ? honey : '#46979c', 9);
  box(c, 8, 8, w - 16, h - 16, dark, 7);
  disc(c, h * 0.55, h * 0.5, h * 0.358, warm ? bone : honey);
  c.font = '900 ' + h * 0.49 + 'px Arial';
  c.fillStyle = dark;
  c.fillText(badge, h * 0.55, h * 0.54, h * 0.54);
  c.fillStyle = bone;
  c.font = '900 ' + h * 0.529 + 'px Arial';
  c.fillText(label, (w + h) * 0.5, h * 0.53, w - h * 1.52);
}

export function suspension() {
  const s = new Sculpt();
  for (const x of [-21, -7, 7, 21]) {
    s.box(ink, [x, 3.54, 6.41], [4.09, 0.84, 0.18], 0.057);
    for (const k of [-1, 1]) {
      s.rod(steel, [x + k * 1.67, 3.93, 6.41], [x + k * 1.67, 5.366, 6.41], 0.04);
      s.box(honey, [x + k * 1.67, 3.982, 6.41], [0.191, 0.12, 0.233], 0.025);
    }
  }
  return s;
}
const steel = '#546b75';

// Bake the broken reflections and rubber tracks into the two floor maps.
function wornGlaze(c: Brush, w: number, h: number, platform: boolean) {
  const pitch = 6 * pixelsPerMetre;
  for (let x = pitch / 2; x < w; x += pitch) {
    const y = h * (platform ? 0.58 : 0.42);
    c.save();
    c.translate(x, y);
    c.scale(0.41, 1);
    const pool = c.createRadialGradient(0, 0, 0, 0, 0, h * 0.53);
    pool.addColorStop(0, '#fff2c58a');
    pool.addColorStop(0.4, '#ffdca546');
    pool.addColorStop(1, '#19374800');
    c.fillStyle = pool;
    c.fillRect(-h, -h, h * 2, h * 2);
    c.restore();
  }
  const scatter = (n: number) => Math.abs(Math.sin(n * 37.123) * 4321) % 1;
  for (let i = 1; i <= w; i++) {
    c.fillStyle = i % 3 ? '#24152536' : '#ffe6c177';
    c.fillRect(scatter(i) * w, scatter(i + 317) * h, 2 + scatter(i + 7) * 14, 2);
  }
  c.save();
  c.strokeStyle = '#1a182933';
  c.lineWidth = 7;
  for (let i = 0; i < 18; i++) {
    const x = scatter(i + 31) * w,
      y = scatter(i + 44) * h;
    c.beginPath();
    c.arc(x, y, 60, i, i + 0.65);
    c.stroke();
  }
  c.restore();
}

/** Enamel louvers and a recessed access panel below the ticket counter. */
export function ticketCounter(c: Brush) {
  field(c, 768, 256, true);
  box(c, 0, 0, 768, 256, '#123e48c9');
  for (const x of [18, 272, 526]) {
    box(c, x, 14, 224, 222, ink, 6);
    box(c, x + 3, 17, 218, 215, sea, 4);
    for (let i = 0; i < 8; i++) {
      box(c, x + 25, 46 + i * 12, 174, 6, ink, 2);
      box(c, x + 25, 44 + i * 12, 174, 2, glaze);
    }
    for (const dx of [12, 212]) for (const y of [26, 219]) disc(c, x + dx, y, 3, bone);
    box(c, x + 73, 174, 78, 18, ink, 4);
    box(c, x + 73, 173, 78, 5, cream);
  }
  box(c, 0, 240, 768, 16, ink);
}

export function fareScreen(c: Brush) {
  box(c, 0, 0, 384, 320, ink);
  box(c, 10, 10, 364, 300, '#225059', 12);
  box(c, 17, 17, 350, 49, honey, 6);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.font = '900 26px Arial';
  c.fillStyle = ink;
  c.fillText('METRO   /   FARES', 34, 51);
  for (const [i, label] of ['Single ride', 'Day pass', 'Recharge'].entries()) {
    const y = 77 + i * 68;
    box(c, 22, y, 340, 58, ink, 6);
    c.fillStyle = bone;
    c.fillText(label, 42, y + 39);
    disc(c, 327, y + 29, 11, i === 0 ? honey : glaze);
  }
  box(c, 28, 292, 328, 4, glaze);
}

export function pumpAccess(c: Brush) {
  glazed(c, 1.1);
  c.resetTransform();
  box(c, 0, 0, 192, 512, '#10394399');
  box(c, 16, 96, 160, 197, ink, 6);
  box(c, 20, 100, 152, 189, sea, 4);
  box(c, 28, 111, 136, 36, honey, 2);
  c.fillStyle = ink;
  c.font = '900 21px Arial';
  c.fillText('SERVICE', 96, 130);
  for (let j = 0; j < 10; j++) {
    box(c, 37, 162 + j * 11, 118, 6, ink, 2);
    box(c, 37, 161 + j * 11, 118, 1, glaze);
  }
  for (const x of [25, 167]) for (const y of [106, 281]) disc(c, x, y, 2, cream);
}

/** Enamel service doors on the fare gates, shared by both banks. */
export function gateDoor(c: Brush) {
  box(c, 0, 0, 256, 320, ink);
  box(c, 6, 6, 244, 308, sea, 12);
  box(c, 12, 14, 232, 78, ink, 8);
  c.textAlign = 'center';
  c.font = 'bold 43px Arial';
  c.fillStyle = honey;
  c.fillText('IN   ➜', 128, 68);
  for (let i = 0; i < 6; i++) {
    box(c, 38, 132 + i * 18, 180, 9, ink, 4);
    box(c, 38, 131 + i * 18, 180, 3, glaze);
  }
  for (const x of [21, 235]) disc(c, x, 289, 5, cream);
  box(c, 76, 268, 104, 13, honey, 4);
}
