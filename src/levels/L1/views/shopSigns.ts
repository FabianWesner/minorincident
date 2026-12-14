import { box, disc, sea, bone, honey } from '../../../render/district/signCanvas';
type Brush = CanvasRenderingContext2D;

export function welcome(c: Brush) {
  box(c, 0, 0, 1024, 388, sea, 40);
  box(c, 10, 10, 1004, 368, honey, 32);
  box(c, 17, 17, 990, 354, sea, 28);
  c.fillStyle = honey;
  c.font = 'bold 54px Arial, sans-serif';
  c.fillText('W E L C O M E    T O', 512, 82);
  for (const x of [104, 835]) {
    box(c, x, 75, 85, 6, honey, 3);
    disc(c, x + 42, 78, 13, honey);
  }
  c.font = 'bold italic 147px Georgia, serif';
  c.fillStyle = '#102b37';
  c.fillText('Sunset Grove', 512, 222, 908);
  c.fillStyle = bone;
  c.fillText('Sunset Grove', 512, 211, 908);
  c.fillStyle = honey;
  c.font = 'bold 38px Arial, sans-serif';
  c.fillText('M A P L E    &    P I N E', 512, 318);
  for (const x of [49, 975]) for (const y of [45, 343]) disc(c, x, y, 9, bone);
}

/** Warm shop windows, painted at the scale of their actual glazing. */
export function shop(c: Brush, post: boolean) {
  const sky = c.createLinearGradient(0, 0, 0, 768);
  sky.addColorStop(0, '#2d2939');
  sky.addColorStop(0.65, post ? '#ac6238' : '#945137');
  sky.addColorStop(1, '#ffb459');
  c.fillStyle = sky;
  c.fillRect(0, 0, 640, 768);
  for (let i = 0; i < 4; i++) {
    let x = 0;
    for (let j = 0; j < 12; j++) {
      const w = post ? 85 + ((j * 17 + i * 11) % 48) : 32,
        h = post ? 45 + ((j * 29 + i * 47) % 55) : 66 + ((j * 11 + i * 23) % 32);
      const y = 715 - i * 152;
      const color = post ? ['#c98e52', '#e7ba6b', '#af693f'] : ['#375055', '#6b7b62', '#753631'];
      box(c, x, y - h, w, h, color[(j + i) % 3], post ? 3 : 12);
      if (!post) box(c, x + 6, y - h - 23, w - 12, 31, '#2f4344', 4);
      box(c, x + w * 0.36, y - h, w * 0.25, post ? h : h * 0.55, '#ffdda0');
      box(c, x + w * 0.06, y - h * 0.6, w * 0.24, 15, '#fff0c4');
      x += w + 9;
    }
    box(c, 0, 715 - i * 152, 640, 24, '#452c2a');
    box(c, 0, 715 - i * 152, 640, 5, '#ffbe61');
  }
  for (const x of [125, 506]) {
    const y = x === 125 ? 157 : 114;
    box(c, x - 4, 0, 8, y, '#2f2931');
    const light = c.createRadialGradient(x, y, 0, x, y, 170);
    light.addColorStop(0, '#fff298');
    light.addColorStop(1, '#ff863400');
    c.fillStyle = light;
    c.fillRect(x - 171, y - 171, 342, 342);
    disc(c, x, y, 32, '#fff8cd');
    box(c, x - 53, y - 54, 106, 47, sea, [45, 45, 0, 0]);
    box(c, x - 56, y - 10, 112, 10, honey);
  }
  reflection(c);
  if (post) return;
  box(c, 157, 332, 326, 105, '#103742e0', 50);
  c.fillStyle = bone;
  c.font = 'bold 60px Arial, sans-serif';
  c.fillText('COFFEE', 320, 391);
}

export function reflection(c: Brush) {
  c.save();
  c.transform(1, 0, -0.46, 1, 0, 0);
  for (const [x, w] of [
    [80, 182],
    [287, 31],
    [526, 78],
    [625, 18],
    [805, 181],
  ])
    box(c, x, 0, w, 968, '#d0ecff32');
  c.restore();
}

export function clinic(c: Brush) {
  box(c, 0, 0, 512, 960, '#204256');
  for (let i = 0; i < 6; i++) {
    box(c, 12, 120 + i * 132, 488, 6, '#82c4c6');
    for (let j = 0; j < 9; j++) {
      const x = j * 53 + 23,
        y = 119 + i * 132,
        h = 48 + ((i * 31 + j * 19) % 39);
      box(c, x, y - h, 42, h, j % 3 === 0 ? '#99ece3' : '#3e939b', 6);
      box(c, x + 6, y - h - 9, 30, 12, i % 3 === 0 ? '#ec9c69' : '#b8e4de');
      box(c, x + 4, y - h + 16, 34, 26, '#d4f1d8');
    }
  }
  for (let i = 0; i < 8; i++) box(c, 0, 24 * i, 512, 17, '#77c5c6');
  box(c, 0, 770, 512, 190, '#355873');
  reflection(c);
  disc(c, 256, 454, 149, '#134753ef');
  box(c, 226, 364, 60, 180, '#c8fff2');
  box(c, 166, 424, 180, 60, '#c8fff2');
}

/** Enamel lettering on the old fascia. Leave its separately powered cross visible. */
export function annexName(c: Brush) {
  const patina = c.createLinearGradient(0, 0, 80, 260);
  patina.addColorStop(0, '#264960');
  patina.addColorStop(1, '#11303d');
  c.fillStyle = patina;
  c.fillRect(0, 0, 1200, 256);
  for (const x of [44, 871]) {
    box(c, x, 47, 285, 6, '#97cfbb');
    for (let i = 0; i < 5; i++) box(c, x + 23 * i + (x < 100 ? 0 : 177), 37, 10, 23, '#cef7e4', 4);
  }
  c.fillStyle = '#ace9d7';
  c.font = 'bold 55px Arial, sans-serif';
  c.fillText('S U N S E T   G R O V E', 600, 54, 486);
  c.fillStyle = '#fff6db';
  c.font = '900 137px Arial, sans-serif';
  c.fillText('MEDICAL ANNEX', 600, 167, 1126);
}

/** A travelling envelope on a sunburst, behind the sorting room glass. */
export function airMail(c: Brush) {
  box(c, 0, 0, 512, 584, '#243041');
  for (let i = 0; i < 11; i++) {
    const y = 16 + i * 22;
    box(c, 0, y, 512, 17, i === 9 ? '#fbb372' : '#c58356');
    box(c, 0, y + 15, 512, 3, '#ffe1a3');
  }
  box(c, 23, 40, 466, 508, '#f8cc80', 11);
  box(c, 33, 50, 446, 488, '#15454f', 8);
  disc(c, 256, 248, 154, '#ffc75e');
  disc(c, 256, 248, 144, '#e86345');
  c.save();
  c.translate(264, 242);
  c.rotate(-0.233);
  for (let i = -1; i < 2; i++) box(c, -211 + 13 * i, i * 34, 128, 16, '#ffd064', 8);
  box(c, -106, -68, 229, 155, '#913637', 10);
  box(c, -106, -78, 229, 155, bone, 9);
  c.lineWidth = 12;
  c.strokeStyle = '#d55944';
  c.beginPath();
  c.moveTo(-106, -68);
  c.lineTo(9, 21);
  c.lineTo(123, -68);
  c.stroke();
  c.restore();
  c.fillStyle = bone;
  c.font = '900 65px Arial, sans-serif';
  c.fillText('AIR MAIL', 256, 462);
  reflection(c);
}
