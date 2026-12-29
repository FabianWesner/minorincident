import { Rng } from '../../../core/Rng';
type Brush = CanvasRenderingContext2D;
const span = 2880;
const width = 480;

/** Wet tar at the centre, a dry ground-down edge, old chip repairs and
 * short cold seams where a roller has changed crews. One 72 m repeat. */
export function surface(c: Brush, id: string) {
  const main = id === 'road',
    dust = id === 'dry-shortcut';
  const rand = new Rng(642, id);
  c.scale(c.canvas.width / span, c.canvas.height / width);
  const base = c.createLinearGradient(0, 0, 0, width);
  const tire = main ? '#404450' : dust ? '#8f5a46' : '#856045';
  const crown = main ? '#424c5e' : dust ? '#ca9160' : '#bca074';
  for (const [t, col] of [
    [0, '#805847'],
    [0.065, crown],
    [0.14, tire],
    [0.22, crown],
    [0.31, tire],
    [0.45, crown],
    [0.5, crown],
    [0.65, tire],
    [0.74, crown],
    [0.84, tire],
    [0.93, crown],
    [1, '#805847'],
  ] as const)
    base.addColorStop(t, col);
  c.fillStyle = base;
  c.fillRect(0, 0, span, width);
  for (let i = 0; i < 34; i++) {
    const x = rand.next() * span,
      y = rand.next() * width;
    c.fillStyle = i % 2 ? '#302e3c35' : '#c3d5da19';
    c.beginPath();
    c.roundRect(x, y, rand.next() * 178 + 14, rand.next() * 86 + 4, 4);
    c.fill();
  }
  for (let i = 0; i < 64; i++) {
    let x = rand.next() * span,
      y = rand.next() * width;
    c.strokeStyle = '#211d3474';
    c.lineWidth = rand.next() * 2 + 0.54;
    c.beginPath();
    c.moveTo(x, y);
    for (let j = 0; j < 14; j++) {
      x += rand.next() * 8 - 4;
      y += rand.next() * 8;
      if (j % 5 === 1) {
        c.lineTo(x + 7, y - 7);
        c.moveTo(x, y);
      }
      c.lineTo(x, y);
    }
    c.stroke();
  }
  if (main) {
    for (const y of [20, 452]) {
      c.fillStyle = '#baa989';
      c.fillRect(0, y, span, 7);
      c.fillStyle = '#342935b2';
      for (let i = 0; i < span; i += 19) c.fillRect(i, y < 100 ? 7 : 464, 9, 8);
    }
    shoulderBars(c);
    for (const y of [231, 244]) {
      c.fillStyle = '#3e3439';
      c.fillRect(0, y - 1, span, 8);
      c.fillStyle = '#db862a';
      c.fillRect(0, y, span, 6);
      c.fillStyle = '#ffbd5b';
      c.fillRect(0, y, span, 1);
    }
    for (let i = 0; i < span; i += 120) {
      c.fillStyle = '#c48b37';
      c.fillRect(i, 235, 8, 7);
      c.fillStyle = '#fff3c9';
      c.fillRect(i, 235, 3, 7);
    }
  }
  for (let i = 0; i < 54000; i++) {
    const x = rand.next() * span,
      y = rand.next() * width;
    const r = (0.57 + rand.next() ** 4 * 3) * (main ? 1 : 1.75);
    c.fillStyle = ['#18142965', '#ffe6cc40', '#bbb9b248', '#4737345c'][i % 4];
    c.fillRect(x, y, r * 1.6, r);
  }
  for (const lane of [68, 158, 310, 399]) {
    for (let j = 0; j < 3; j++) {
      const x = rand.next() * span;
      c.beginPath();
      c.moveTo(x, lane);
      c.bezierCurveTo(x + 142, lane + 6, x + 258, lane - 14, x + 386, lane + 2);
      c.strokeStyle = '#11152634';
      c.lineWidth = 8;
      c.stroke();
    }
  }
}

function shoulderBars(c: Brush) {
  // Iron oxide shoulder strips with inset reflective bars.
  const ribPitch = span / 36;
  for (const edge of [30, 421]) {
    c.fillStyle = '#a64b29';
    c.fillRect(0, edge, span, 28);
    for (let x = 0; x < span; x += ribPitch) {
      c.fillStyle = '#341e27';
      c.fillRect(x, edge, 23, 28);
      c.fillStyle = '#ffbf52';
      c.fillRect(x, edge + 2, 16, 24);
    }
  }
}
