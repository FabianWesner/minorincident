import { Sculpt, type Point } from '../../../render/props/Sculpt';

// One mesh per moving set piece. The contact span, marks and closing
// clock live in the existing view. Local +Z is the face of the panel.
export function gatePanel(width: number) {
  const s = new Sculpt(8),
    half = width / 2;
  const enamel = '#ffefcc',
    red = '#e34b2c',
    steel = '#3b4052',
    trim = '#9297a1';
  s.box(steel, [0, 0.85, 0], [width, 0.9, 0.16], 0.038);
  for (const height of [0.445, 1.255]) {
    s.box(trim, [0, height, 0], [width - 0.03, 0.055, 0.179]);
    s.box(enamel, [0, height + 0.025, 0], [width - 0.03, 0.018, 0.183]);
  }
  const span = width - 0.22,
    count = Math.round(span / 0.81) * 2;
  for (const side of [-1, 1]) {
    s.box(enamel, [0, 0.85, side * 0.084], [span, 0.72, 0.01]);
    for (let i = 0; i < count; i += 2) {
      const x = -span / 2 + (span * i) / count;
      const across = (y: number, dx: number): Point[] => [0, 1].map(k => [x + dx + (k * span) / count, y, side * 0.092]);
      const rows = [across(0.49, 0), across(0.85, 0.143), across(1.21, 0.286)];
      s.sheet(red, side === 1 ? rows : rows.reverse(), side === 1 ? [0.71, 0.96, 1.1] : [1.1, 0.96, 0.71]);
    }
    for (let i = 0; i <= count; i += 2) {
      const x = -span / 2 + (span * i) / count;
      for (const h of [0.46, 1.28]) s.egg(steel, [x, h, 0.092 * side], [0.024, 0.024, 0.013], 6);
    }
  }
  for (const sign of [-1, 1]) {
    const x = (half - 0.185) * sign;
    s.box(steel, [x, 0.285, 0], [0.106, 0.439, 0.132], 0.019);
    s.box(trim, [x, 0.31, 0], [0.118, 0.099, 0.149]);
    for (const k of [-1, 1]) {
      s.box(steel, [x, 0.121, 0.124 * k], [0.252, 0.136, 0.234], 0.031);
      s.box('#69606a', [x, 0.157, 0.124 * k], [0.228, 0.044, 0.244]);
    }
    s.box(steel, [x, 1.341, 0], [0.262, 0.124, 0.192], 0.025);
    s.profile(
      '#ff9026',
      [x, 1.389, 0],
      [
        [0, 0.106, 0.08],
        [0.139, 0.094, 0.079],
        [0.166, 0.066, 0.059],
        [0.173, 0, 0],
      ],
      10,
    );
    s.egg('#ffdd77', [x, 1.482, 0.059], [0.074, 0.042, 0.032], 7);
  }
  return s.geometry();
}
