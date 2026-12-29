import { Sculpt, type Point } from '../../../render/props/Sculpt';

const brass = '#e69e47',
  teal = '#148980',
  linen = '#fff3cb',
  espresso = '#42212a',
  walnut = '#9a523a',
  pine = '#143e41';

/** The stitched seams step over the eight original ribs. Each cloth panel
 * sags a little between its two ends and turns over to form a valance. */
function parasol(s: Sculpt, compact: boolean) {
  const size = compact ? 5 : 9;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      b = a + Math.PI / 4;
    const edge = (r: number, h: number, bow: number, drop = 0): Point[] =>
      Array.from({ length: size }, (_, j) => {
        const u = j / (size - 1);
        const dip = Math.sin(u * Math.PI);
        const x = Math.cos(a) * (1 - u) + Math.cos(b) * u;
        const z = Math.sin(a) * (1 - u) + Math.sin(b) * u;
        return [(r + dip * bow) * x, h - drop * dip, (r + dip * bow) * z];
      });
    // Keep detail on the canvas in the low sun. The piping and the
    // stitches catch more light than the woven faces of the panels.
    const main = i % 2 ? '#db8e26' : '#dcc89b';
    const band = i % 2 ? linen : '#b95a31';
    const crown = edge(0.017, 3.126, 0.001);
    const fold = edge(0.291, 2.965, 0.011, 0.021);
    const seam = edge(0.94, 2.733, 0.037, 0.023);
    const trim = edge(0.994, 2.717, 0.039, 0.023);
    const hem = edge(1.164, 2.659, 0.045, 0.02);
    const piping = edge(1.164, 2.588, 0.043, 0.114);
    const scallop = edge(1.167, 2.558, 0.043, 0.117);
    s.sheet(main, [crown, fold, seam], [1.04, 0.99, 0.86]);
    s.sheet(band, [seam, trim], [1, 1]);
    s.sheet(main, [trim, hem, piping], [0.85, 0.98, 0.75]);
    s.sheet(band, [piping, scallop], [0.84, 0.93]);
    s.sheet(i % 2 ? '#e98b32' : '#edbc7e', [hem.slice().reverse(), scallop.slice().reverse()], [0.6, 0.68]);
    s.rod('#fff1b1', crown[0], fold[0], 0.01, 0.012, 4);
    s.rod('#fff1b1', fold[0], seam[0], 0.012, 0.012, 4);
    s.rod(brass, [0, 2.226, 0], [0.88 * Math.cos(a), 2.553, 0.88 * Math.sin(a)], 0.016, 0.016, 5);
    s.egg(brass, scallop[0], [0.032, 0.041, 0.032], 5);
  }
  for (const [h, r] of [
    [1.239, 0.061],
    [2.22, 0.072],
    [2.78, 0.054],
    [3.092, 0.078],
  ]) {
    s.rod(pine, [0, h - 0.049, 0], [0, h + 0.049, 0], r, r, 10);
    s.rod(brass, [0, h + 0.01, 0], [0, h + 0.04, 0], r + 0.008, r + 0.008, 10);
  }
  s.egg(brass, [0, 3.182, 0], [0.061, 0.078, 0.061], 10);
}

function coffee(s: Sculpt, x: number, z: number) {
  const at: Point = [x, 1.225, z];
  s.profile(
    linen,
    at,
    [
      [0, 0.084, 0.084],
      [0.011, 0.133, 0.133],
      [0.022, 0.135, 0.135],
      [0.027, 0.075, 0.075],
    ],
    18,
  );
  s.profile(
    teal,
    at,
    [
      [0.025, 0.056, 0.056],
      [0.051, 0.078, 0.078],
      [0.139, 0.091, 0.091],
      [0.155, 0.09, 0.09],
    ],
    16,
  );
  s.rod(linen, [x, 1.369, z], [x, 1.381, z], 0.094, 0.093, 16);
  s.rod(espresso, [x, 1.38, z], [x, 1.384, z], 0.083, 0.083, 16);
  s.egg('#ce8653', [x, 1.384, z], [0.064, 0.003, 0.065], 10);
  for (const k of [-1, 1]) s.egg('#fff1da', [x + 0.018 * k, 1.387, z], [0.021, 0.003, 0.036], 8);
  const point = (i: number): Point => [x + 0.086 + 0.049 * Math.sin((i * Math.PI) / 6), 1.324 + 0.04 * Math.cos((i * Math.PI) / 6), z];
  for (let i = 0; i < 6; i++) s.rod(teal, point(i), point(i + 1), 0.012, 0.013, 6);
}
function breakfast(s: Sculpt) {
  // A folded paper with a tiny masthead and picture block, pastry on a
  // saucer, and one espresso left on the pavement side of the table.
  s.box('#eed7b2', [-0.237, 1.22, -0.044], [0.268, 0.021, 0.371], 0.007);
  s.box('#604236', [-0.241, 1.234, -0.172], [0.215, 0.005, 0.033]);
  s.box('#bb5d49', [-0.293, 1.234, -0.075], [0.104, 0.006, 0.097]);
  for (let i = 0; i < 8; i++) {
    const w = i < 4 ? 0.089 : 0.207;
    s.box('#87735e', [i < 4 ? -0.187 : -0.242, 1.234, -0.114 + i * 0.031], [w, 0.005, 0.008]);
  }
  const x = 0.048,
    z = 0.323;
  s.profile(
    linen,
    [x, 1.213, z],
    [
      [0, 0.121, 0.121],
      [0.022, 0.159, 0.159],
      [0.039, 0.154, 0.154],
      [0.04, 0.114, 0.114],
    ],
    18,
  );
  for (let i = -3; i <= 3; i++) {
    const r = 1 - 0.069 * i * i;
    const p: Point = [x + i * 0.032, 1.263 + 0.026 * r, z + i * i * 0.009 - 0.043];
    s.egg(i % 2 ? '#ee9834' : '#dc6929', p, [0.033, r * 0.057, r * 0.061], 8);
    s.egg('#ffcc6c', [p[0], p[1] + r * 0.044, p[2]], [0.018, 0.016, 0.027 * r], 5);
  }
  coffee(s, 0.268, -0.141);
}

export function terrace(compact: boolean) {
  const s = new Sculpt(compact ? 6 : 9);
  parasol(s, compact);
  // Edge of the original table with a warm enamel and brass lip.
  s.rod(pine, [0, 1.096, 0], [0, 1.146, 0], 0.54, 0.56, 24);
  s.rod(brass, [0, 1.146, 0], [0, 1.161, 0], 0.561, 0.561, 24);
  for (const k of [-1, 1]) {
    const z = k * 0.799;
    s.box(teal, [0.08, 0.773, z], [0.474, 0.084, 0.421], 0.039);
    for (const i of [-1, 1]) {
      s.box(linen, [0.081 + i * 0.147, 0.814, z], [0.023, 0.008, 0.372]);
      s.egg(brass, [0.08 + i * 0.18, 1.18, k * 0.959], [0.017, 0.017, 0.024], 6);
    }
    s.box(walnut, [0.081, 1.274, z + k * 0.204], [0.514, 0.071, 0.089], 0.029);
    s.box(linen, [0.08, 1.076, z + k * 0.199], [0.364, 0.046, 0.043], 0.015);
  }
  breakfast(s);
  return s;
}

/** Encaustic tiles in the square under the tables. Broad pale centres
 * leave the chair legs and box planting legible from the game lens. */
export function mosaic(c: CanvasRenderingContext2D) {
  c.fillStyle = '#755748';
  c.fillRect(0, 0, 768, 768);
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 12; j++) {
      c.save();
      c.translate(i * 64 + 32, j * 64 + 32);
      const n = Math.min(i, j, 11 - i, 11 - j);
      const tone = Math.sin(i * 9.3 - j * 3.79) * 4;
      c.fillStyle = n === 0 ? '#508481' : n === 1 ? '#e7c596' : 'hsl(35 49% ' + (78 + tone) + '%)';
      c.fillRect(-31, -31, 62, 62);
      c.fillStyle = 'rgba(255,244,198,.45)';
      c.fillRect(-31, -31, 62, 2);
      c.fillRect(-31, -31, 2, 62);
      if (n === 0) {
        c.rotate(Math.PI / 4);
        c.fillStyle = '#f9dda6';
        c.fillRect(-14, -14, 28, 28);
        c.fillStyle = '#a94d36';
        c.fillRect(-9, -9, 18, 18);
      } else {
        for (let k = 0; k < 4; k++) {
          c.rotate(Math.PI / 2);
          c.beginPath();
          c.moveTo(-31, -31);
          c.lineTo(-31, -20);
          c.lineTo(-20, -31);
          c.closePath();
          c.fillStyle = '#b17b57';
          c.fill();
        }
        if (n === 1) {
          c.fillStyle = '#c37a54';
          c.fillRect(-9, -9, 18, 18);
        }
      }
      c.restore();
    }
  }
  for (const [d, color, w] of [
    [4, '#e1ae6d', 5],
    [55, '#eed4ac', 3],
    [68, '#b97542', 5],
    [79, '#a16a49', 2],
    [112, '#a16a49', 2],
    [121, '#7c554a', 5],
  ] as const) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.strokeRect(d, d, 768 - 2 * d, 768 - 2 * d);
  }
  const shade = c.createRadialGradient(421, 505, 42, 421, 505, 136);
  shade.addColorStop(0, 'rgba(63,35,34,.49)');
  shade.addColorStop(1, 'rgba(81,39,42,0)');
  c.fillStyle = shade;
  c.fillRect(0, 0, 768, 768);
}
