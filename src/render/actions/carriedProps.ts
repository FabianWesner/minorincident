import { Sculpt } from '../props/Sculpt';

/** The very same carton goes through three sets of hands and onto the bike.
 * Keep the tape and stickers symmetric under a half turn at the exchange. */
export function carton() {
  const box = new Sculpt(5);
  box.box('#b47246', [0, 0, 0], [0.31, 0.235, 0.272], 0.009);
  for (const k of [-1, 1]) {
    box.box('#e2aa6c', [0, 0.12, k * 0.068], [0.307, 0.008, 0.132]);
    box.box('#178983', [k * 0.155, 0, 0], [0.006, 0.237, 0.07]);
    box.box('#fff2cd', [k * 0.059, 0.125, k * 0.084], [0.127, 0.006, 0.079], 0, 0.057);
    for (let i = 0; i < 7; i++) box.box('#473739', [k * (0.034 + i * 0.009), 0.129, k * 0.093], [0.003 + (i % 3) * 0.001, 0.003, 0.029]);
    box.box('#00655f', [k * 0.087, 0.051, k * 0.137], [0.084, 0.083, 0.005]);
    box.box('#fff8dd', [k * 0.087, 0.051, k * 0.14], [0.061, 0.019, 0.004]);
    box.box('#fff8dd', [k * 0.087, 0.051, k * 0.14], [0.019, 0.061, 0.004]);
    for (const y of [-0.081, -0.057]) box.box('#81472f', [0, y, k * 0.137], [0.294, 0.006, 0.004]);
  }
  box.box('#19aaa0', [0, 0.126, 0], [0.313, 0.006, 0.073]);
  return box.geometry();
}

/** One shared teal first-aid case. The in-game pickup still positions,
 * presents, collects and removes it. Long edge along local Z. */
export function firstAidCase() {
  const box = new Sculpt(8);
  const teal = '#00998b',
    base = '#00655f',
    dark = '#353947',
    strap = '#64322e',
    cream = '#fff4c9';
  box.box(base, [0, 0.294, 0], [0.253, 0.566, 0.736], 0.058);
  box.box('#ffda43', [0, 0.318, 0], [0.277, 0.553, 0.725], 0.065);
  box.box(strap, [0, 0.511, 0], [0.289, 0.046, 0.732], 0.022);
  for (const k of [-1, 1]) {
    box.box(teal, [k * 0.137, 0.284, 0], [0.064, 0.357, 0.502], 0.028);
    box.box(cream, [k * 0.17, 0.289, 0], [0.011, 0.257, 0.081]);
    box.box(cream, [k * 0.17, 0.289, 0], [0.011, 0.081, 0.257]);
    for (const z of [-0.268, 0.268]) {
      box.box(dark, [0, 0.056, z], [0.248, 0.097, 0.097], 0.021);
      box.box(dark, [k * 0.144, 0.506, z], [0.034, 0.117, 0.068], 0.014);
      box.box('#e9b468', [k * 0.161, 0.523, z], [0.017, 0.041, 0.055]);
    }
    box.box(dark, [0, 0.637, k * 0.124], [0.072, 0.119, 0.056], 0.019);
    box.box(base, [0, 0.341, k * 0.365], [0.132, 0.043, 0.013]);
    box.box(base, [0, 0.341, k * 0.365], [0.043, 0.132, 0.013]);
  }
  box.box(dark, [0, 0.693, 0], [0.079, 0.067, 0.293], 0.021);
  return box.geometry();
}
