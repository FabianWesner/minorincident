import { cypress } from '../../../render/district/floweringTrees';
import type { BedLayout } from '../../../render/district/StreetPlanting';
import { Sculpt } from '../../../render/props/Sculpt';
import { bone, box, disc, honey, sea } from '../../../render/district/signCanvas';
import { Rng } from '../../../core/Rng';

type Brush = CanvasRenderingContext2D;
const ink = '#1c2537',
  oxide = '#934131',
  limed = '#cebd91';
const sidewalk = 440,
  curb = 490,
  edge = 1500;
const hue = ['#905843', '#5c8581', '#b87b4b', '#627183'];
const sides = [-1, 1];
export const deckHeight = 3.9;
export const shops = [
  'MARINA • CAFÉ',
  'NIGHT PHARMACY',
  'LANTERN INN',
  'DRY GOODS',
  'WASH & FOLD',
  'NO. 8 TAILORS',
  'MABEL’S',
  'LATE EDITION',
];

/** At the head of the stairs the tracks give way to a two-lane road. */
export function asphalt(c: Brush) {
  const rng = new Rng(771, 'wet asphalt');
  c.scale(c.canvas.width / edge, c.canvas.height / edge);
  box(c, 0, 0, edge, edge, '#46515b');
  for (const k of sides) {
    c.save();
    if (k > 0) {
      c.translate(0, edge);
      c.scale(1, -1);
    }
    box(c, 0, 0, edge, sidewalk, '#51494b');
    for (let i = 0; i < 30; i++)
      for (let j = 0; j < 8; j++) {
        const x = i * 50,
          y = j * 55;
        box(c, x + 1, y + 1, 48, 53, rng.next() > 0.57 ? '#988882' : '#938380', 2);
        box(c, x + 1, y + 1, 48, 2, '#c7af94');
      }
    for (let x = 0; x < edge; x += 48) {
      box(c, x, sidewalk, 47, 18, '#cda67e');
      box(c, x, sidewalk + 18, 47, 6, '#262531');
      if (x % 240 === 0) for (let i = 0; i < 8; i++) box(c, x + 6 * i, sidewalk + 27, 4, 11, '#232130');
    }
    box(c, 0, curb, edge, 5, '#e2cb9a');
    box(c, 0, 720, edge, 5, honey);
    for (const z of [522, 648]) {
      for (let i = 0; i < 5; i++) {
        const x = rng.next() * edge;
        box(c, x, z, rng.next() * 311, 11, '#20223544');
        box(c, x, z + 17, 115, 3, '#26253444');
      }
    }
    c.restore();
  }
  for (const x of [142, 1117]) for (let i = 0; i < 12; i++) box(c, x, 505 + i * 40, 131, 19, '#e7dcb6');
  for (let i = 0; i < 5700; i++) {
    const x = rng.next() * edge,
      y = rng.next() * edge;
    box(c, x, y, 1 + rng.next() * 4, 1 + rng.next() * 2, rng.next() < 0.5 ? '#ebd4ab29' : '#241b2457');
  }
  for (let i = 0; i < 62; i++) {
    c.save();
    c.translate(rng.next() * edge, rng.next() * edge);
    c.rotate(rng.next() * 5);
    box(c, 0, 0, 9, 14, '#dbc899');
    box(c, 1, 1, 7, 3, i % 2 ? oxide : sea);
    c.restore();
  }
}

export function frontage(i: number) {
  const s = new Sculpt();
  const h = 10 + (i % 3) * 2.7;
  const tint = hue[i];
  s.box(tint, [0, h / 2 + 3.74, -2.962], [7.971, h, 5.91], 0.084);
  for (const [z, y, w] of [
    [-0.015, 4.107, 0.4],
    [0.078, 7.912, 0.173],
    [0.057, h + 3.695, 0.207],
  ]) {
    s.box(limed, [0, y, z], [7.99, w, 0.33]);
    s.box(ink, [0, y - w * 0.62, z], [8.014, 0.078, 0.297]);
  }
  for (let floor = 0; floor < 2 + (i % 3); floor++) {
    const y = 9.224 + floor * 2.68;
    for (let j = 0; j < 4; j++) {
      const x = -2.96 + j * 1.973;
      s.box(ink, [x, y, 0.04], [1.468, 1.975, 0.209]);
      s.box((j + floor + i) % 4 === 0 ? honey : '#32526a', [x, y, 0.156], [1.27, 1.736, 0.07]);
      s.box(limed, [x, y, 0.194], [0.079, 1.803, 0.074]);
      s.box(limed, [x, y + 0.271, 0.198], [1.356, 0.081, 0.079]);
      s.box(limed, [x, y - 0.971, 0.15], [1.659, 0.192, 0.474]);
      if ((i + j + floor) % 3 === 1) {
        s.box(ink, [x, y - 0.342, 0.62], [1.603, 0.087, 0.07]);
        for (let k = -3; k <= 3; k++) s.box(ink, [x + k * 0.244, y - 0.682, 0.62], [0.049, 0.732, 0.054]);
      }
    }
  }
  for (const k of sides) {
    s.box(ink, [k * 2.24, 5.508, 0.06], [2.76, 2.589, 0.257]);
    s.box('#396071', [k * 2.24, 5.508, 0.19], [2.593, 2.311, 0.088]);
    for (const dx of [-0.556, 0.556]) s.box(limed, [k * 2.24 + dx, 5.51, 0.251], [0.076, 2.301, 0.071]);
    for (const y of [4.862, 5.359]) s.box('#89614a', [k * 2.24, y, 0.279], [2.66, 0.25, 0.081]);
    s.box(limed, [k * 3.771, 5.902, 0.108], [0.307, 3.911, 0.507]);
  }
  s.box(ink, [0, 5.37, 0.11], [1.578, 2.806, 0.241]);
  s.box(sea, [0, 5.433, 0.236], [1.283, 2.46, 0.089]);
  s.box(ink, [0, 7.364, 0.217], [7.254, 0.816, 0.466]);
  for (let j = 0; j < 16; j++) {
    const x = -3.485 + j * 0.465;
    const tone = j % 2 ? bone : i % 2 ? sea : oxide;
    s.box(tone, [x, 6.826, 0.689], [0.462, 0.119, 1.342]);
    s.box(tone, [x, 6.652, 1.263], [0.461, 0.294, 0.209], 0.072);
  }
  s.box(ink, [1.912, h + 4.148, -2.26], [1.631, 1.464, 1.179]);
  s.box(limed, [1.912, h + 4.86, -2.26], [1.821, 0.198, 1.439]);
  return s;
}

// Enamel district name in a riveted frame on the near fascia.
export const viaduct = { x: 288.73, y: 11.57, z: 15, span: 12.8, height: 1.83 };
export function northgate(c: Brush) {
  const { width, height } = c.canvas;
  box(c, 0, 0, width, height, ink);
  box(c, 5, 5, width - 10, height - 10, honey, 21);
  box(c, 10, 10, width - 20, height - 20, sea, 18);
  for (const k of sides) {
    const x = width / 2 + k * 584;
    disc(c, x, height / 2, 67, honey);
    disc(c, x, height / 2, 60, ink);
    c.font = 'bold 84px Arial';
    c.fillStyle = bone;
    c.fillText('M', x, height / 2 + 5);
    for (const dy of [-1, 1]) disc(c, x + k * 89, height / 2 + dy * 68, 6, bone);
  }
  c.font = '900 119px Arial';
  c.fillStyle = bone;
  c.fillText('N O R T H G A T E', width / 2, height / 2 + 7, 956);
}

export function overpass() {
  const s = new Sculpt();
  const { x: face, y: centre, z: axis, span, height } = viaduct;
  s.box(ink, [face + 0.18, centre, axis], [0.33, height + 0.24, span + 0.29]);
  for (const k of sides) {
    s.box(oxide, [face + 0.07, centre + k * (height / 2 + 0.06), axis], [0.35, 0.124, span + 0.33]);
    for (const offset of [2.4, 5.86]) {
      const z = axis + k * offset;
      s.rod(ink, [face + 0.264, centre + 0.82, z], [face - 0.71, centre + 1.36, z], 0.069);
      s.rod(oxide, [face - 0.71, centre + 1.23, z], [face - 0.71, centre + 1.42, z], 0.28, 0.091);
      s.egg(honey, [face - 0.71, centre + 1.19, z], [0.164, 0.121, 0.164]);
    }
  }
  for (const x of [289.39, 294]) {
    for (const z of [4.8, 25.9]) {
      s.box(ink, [x, 7.566, z], [1.23, 7.743, 1.242]);
      s.box(limed, [x, 5.066, z], [1.48, 2.499, 1.5]);
      for (const k of sides) s.rod(ink, [x, 8.314, z], [x, 11.115, z + k * 3.42], 0.219);
    }
    s.box(ink, [x, 11.269, 15], [0.678, 1.028, 53]);
    for (const y of [10.735, 11.793, 12.747]) s.box(oxide, [x, y, 15], [0.974, 0.124, 53]);
    for (let i = -11; i < 41; i++) {
      s.box(ink, [x, 12.246, i], [0.085, 0.955, 0.096]);
      s.box(honey, [x - 0.344, 11.269, i], [0.056, 0.531, 0.195]);
    }
  }
  s.box(ink, [291.5, 11.129, 15], [4.531, 0.409, 52]);
  s.box(ink, [291.5, 3.501, 15], [6.92, 0.723, 32]);
  // Curbs and parapets close the drop beyond the street slab without
  // covering the exit. The underpass still frames a view of the fires.
  for (const k of sides) {
    s.box(ink, [272.9, 3.737, 15 + k * 15.862], [35.601, 0.327, 1.788]);
    for (let i = 0; i < 5; i++) {
      const z = 15 + k * (5.282 + i * 2.206);
      s.box(oxide, [257.341, 5.282, z], [0.827, 3.105, 2.185]);
      s.box(limed, [257.291, 6.821, z], [1.015, 0.187, 2.191]);
      for (const h of [4.364, 5.773]) s.box(ink, [257.803, h, z], [0.241, 0.251, 2.177]);
      s.box(ink, [257.647, 5.386, z - 1.071], [0.547, 3.149, 0.226]);
    }
  }
  s.box(ink, [293.087, 4.246, 15], [0.571, 0.958, 32.2]);
  for (let i = 0; i < 20; i++) {
    const z = 1.56 * i;
    s.box(limed, [292.9, 4.447, z], [0.573, 1.075, 0.194]);
    s.box(oxide, [292.778, 4.869, z], [0.29, 0.176, 1.571]);
  }
  return s;
}

export function skyline(c: Brush, moon: boolean) {
  const rng = new Rng(417, 'skyline');
  const w = 1856,
    h = 1200;
  const haze = c.createLinearGradient(0, 0, 0, h);
  for (const [stop, colour] of [
    [0, '#241e3c'],
    [0.47, '#483450'],
    [0.77, '#ad5345'],
    [0.94, '#ffb553'],
  ] as const)
    haze.addColorStop(stop, colour);
  c.fillStyle = haze;
  c.fillRect(0, 0, w, h);
  if (moon) {
    const glow = c.createRadialGradient(1140, 438, 32, 1140, 438, 206);
    glow.addColorStop(0, '#ffb9696b');
    glow.addColorStop(1, '#ffaf6700');
    c.fillStyle = glow;
    c.fillRect(906, 205, 470, 474);
    disc(c, 1140, 438, 39, '#ffefce');
  }
  for (let layer = 0; layer < 3; layer++) {
    let x = -12;
    const block = ['#703f4b', '#392e42', '#211e30'][layer];
    while (x < w) {
      const width = 34 + rng.next() * 134;
      const top = 736 + layer * 115 + rng.next() * 227;
      box(c, x, top, width, h - top, block);
      box(c, x + 13, top - 23, 24, 24, block);
      if (rng.next() > 0.81) box(c, x + 37, top - 93, 3, 111, block);
      for (let u = 11; u < width - 10; u += 15)
        for (let y = top + 14; y < h; y += 26) if (rng.next() > 0.815) box(c, x + u, y, 8, 12, rng.next() > 0.68 ? '#ffbf68' : '#996260');
      x += width + 2;
    }
  }
}

// Bake the cool shop-window reflection into the upward-facing sprays once.
function nightCypress(compact: boolean) {
  const tree = cypress(compact);
  const color = tree.getAttribute('color');
  const normal = tree.getAttribute('normal');
  const position = tree.getAttribute('position');
  const crownHeight = 2.4;
  for (let i = 0; i < color.count; i++) {
    const sky = Math.max(0, normal.getY(i)) * (0.25 + 0.75 * position.getY(i) / crownHeight);
    color.setXYZ(i, color.getX(i) + sky * 0.24, color.getY(i) + sky * 0.56, color.getZ(i) + sky * 0.32);
  }
  return tree;
}

export const avenue: BedLayout = (_plant, shrub, compact, random, _pine, ornament) => {
  const pine = ornament(nightCypress(compact));
  for (const z of [-0.38, 30.38]) {
    for (let i = 0; i < 4; i++) {
      const x = 264.54 + 8 * i;
      pine(x, deckHeight, z, i, 1.15 + random() * 0.72);
      for (let j = 0; j < (compact ? 2 : 4); j++) shrub(x - 0.73 + random() * 1.46, deckHeight + 0.14, z, random() * 6.28, 1.08 + random());
    }
  }
};
