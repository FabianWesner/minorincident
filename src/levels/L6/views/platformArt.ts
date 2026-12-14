import { bone, box, disc, honey, sea } from '../../../render/district/signCanvas';
import { Sculpt } from '../../../render/props/Sculpt';

type Brush = CanvasRenderingContext2D;
const ink = '#152936',
  azure = '#358e99',
  orange = '#dc5942';
const tile = 16;

function coast(c: Brush) {
  const sky = c.createLinearGradient(0, 0, 0, 177);
  sky.addColorStop(0, '#2c6277');
  sky.addColorStop(0.64, '#ec9371');
  sky.addColorStop(1, honey);
  c.fillStyle = sky;
  c.fillRect(0, 0, 1536, 178);
  disc(c, 508, 129, 117, '#f9b555');
  disc(c, 508, 129, 89, bone);
  for (let i = 0; i < 11; i++) box(c, 64 + i * 128, 29 + 27 * (i % 4), 72, 7, '#ffdeaf8c', 5);
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 42; i++) {
      const x = i * 38,
        h = 12 + Math.sin(i * 3.71 + j) ** 2 * (Math.abs(x - 521) > 214 ? 82 : 20);
      const y = 188 - h + j * 29;
      box(c, x, y, 43, h, j === 0 ? '#ab5754' : sea);
      if (i % 5 === 0) box(c, x + 7, y - 14, 6, 16, j === 0 ? '#ab5754' : sea);
      if (i % 3 === 0) for (let k = 0; k < 4; k++) box(c, x + 8 + k * 7, y + 6, 3, 6, honey);
    }
  }
  box(c, 0, 186, 1536, 86, azure);
  for (let i = 0; i < 34; i++) {
    const y = 192 + 9 * (i % 7);
    box(c, i * 46, y, 36, 4, Math.abs(i - 11) < 3 ? honey : sea);
  }
  for (let i = 0; i < 5; i++) {
    const x = 670 + i * 177;
    box(c, x, 143, 23, 82, ink);
    for (const sign of [-1, 1]) {
      c.save();
      c.translate(x + 12, 190);
      c.rotate(sign * 0.817);
      box(c, -5, -59, 9, 65, ink);
      c.restore();
    }
  }
  box(c, 603, 131, 933, 16, ink);
  for (let i = 0; i < 4; i++) {
    const x = 808 + i * 164;
    box(c, x, 79, 159, 50, orange, [11, 11, 0, 0]);
    box(c, x, 88, 159, 25, bone);
    for (let j = 0; j < 7; j++) box(c, x + 7 + j * 21, 91, 16, 18, ink, 3);
    box(c, x + 56, 84, 29, 44, honey);
  }
}

export function mosaic(c: Brush, west: boolean) {
  coast(c);
  const x = west ? 1017 : 216;
  box(c, x - 176, 51, 352, 118, ink, 14);
  box(c, x - 164, 107, 328, 4, honey);
  c.fillStyle = bone;
  c.font = '900 48px Arial';
  c.fillText('LAKESHORE', x, 84);
  c.font = '700 26px Arial';
  c.fillText('FAIRHAVEN   •   TRANSIT', x, 137);
  for (let i = 0; i < 1536; i += tile) box(c, i, 0, 1.3, 272, '#102b3e50');
  for (let i = 0; i < 272; i += tile) box(c, 0, i, 1536, 1.3, '#102b3e50');
  box(c, 0, 0, 1536, 7, ink);
  box(c, 0, 258, 1536, 14, ink);
}

export function dial(c: Brush) {
  box(c, 0, 0, 256, 256, ink, 0);
  disc(c, 128, 128, 118, honey);
  disc(c, 128, 128, 109, bone);
  for (let i = 0; i < 60; i++) {
    c.save();
    c.translate(128, 128);
    c.rotate((i * Math.PI) / 30);
    box(c, -3, -101, 6, i % 5 === 0 ? 19 : 8, ink);
    c.restore();
  }
  c.save();
  c.translate(128, 128);
  c.rotate(-1.41);
  box(c, -7, -66, 14, 83, ink, 6);
  c.rotate(3.21);
  box(c, -5, -86, 10, 109, ink, 4);
  c.restore();
  disc(c, 128, 128, 10, orange);
}

export function itinerary(c: Brush) {
  box(c, 0, 0, 640, 384, ink);
  box(c, 8, 8, 624, 368, bone, 6);
  box(c, 13, 13, 614, 68, sea);
  c.fillStyle = bone;
  c.font = '900 46px Arial';
  c.fillText('LAKE LINE', 320, 49);
  for (const [x, yaw] of [
    [35, 0],
    [214, -0.541],
    [335, 0],
  ]) {
    c.save();
    c.translate(x, x === 335 ? 168 : 236);
    c.rotate(yaw);
    box(c, 0, -12, x === 335 ? 275 : 175, 24, orange);
    c.restore();
  }
  for (const [x, y] of [
    [84, 236],
    [197, 236],
    [344, 168],
    [462, 168],
    [584, 168],
  ]) {
    disc(c, x, y, 23, ink);
    disc(c, x, y, 14, bone);
  }
  c.fillStyle = ink;
  c.font = '900 32px Arial';
  c.fillText('LAKESHORE', 156, 299);
  c.fillText('NORTHGATE', 487, 122);
  for (let i = 0; i < 9; i++) box(c, 46 + i * 62, 341, 48, 7, i % 2 ? sea : orange);
}

export function lightbox() {
  const s = new Sculpt();
  for (const k of [-1, 1]) {
    const x = k * 14.405;
    s.box(ink, [x, 2.809, -7.742], [0.135, 2.4, 11.235], 0.058);
    s.box(honey, [x - k * 0.071, 1.715, -7.742], [0.21, 0.074, 11.219]);
    for (const z of [-12.514, -7.614, -2.714]) {
      s.box(sea, [x - k * 0.157, 4.099, z], [0.361, 0.292, 2.821], 0.04);
      s.box(bone, [x - k * 0.256, 3.98, z], [0.32, 0.132, 2.674], 0.062);
      for (const side of [-1, 1]) s.box(ink, [x - k * 0.062, 4.251, z + side * 1.188], [0.457, 0.114, 0.159]);
    }
  }
  return s;
}
