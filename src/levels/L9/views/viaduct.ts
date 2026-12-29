import { Sculpt } from '../../../render/props/Sculpt';
const flange = '#7999a8',
  soot = '#252a3b',
  warning = '#f6b343';
const sides = [-1, 1];

export function swingArm(half: number) {
  const s = new Sculpt(8);
  const bays = Math.ceil(half / 4.4);
  for (const k of sides) {
    const z = (half - 0.46) * k;
    s.box('#394053', [0, 0.287, z], [0.807, 0.574, 0.912], 0.083);
    s.box('#e89d37', [0, 1.024, z], [0.648, 1.216, 0.715], 0.053);
    s.rod(soot, [0, 1.504, z], [0, 1.798, z], 0.219, 0.239);
    s.egg('#ff633c', [0, 1.847, z], [0.221, 0.218, 0.221]);
    for (let i = 0; i < bays; i++) {
      const len = (half - 0.55) / bays,
        cz = (i + 0.5) * len * k;
      s.box(soot, [0, 1.137, cz], [0.189, 0.561, len - 0.012]);
      s.box('#ede4ca', [0, 1.179, cz], [0.203, 0.401, len - 0.03]);
      s.box('#db5839', [0, 0.604, cz], [0.142, 0.122, len]);
      s.box('#4e5762', [0, 0.736, cz], [0.126, 1.431, 0.161]);
      s.box(warning, [0, 1.53, cz], [0.17, 0.169, 0.397], 0.04);
      for (let j = 0; j < 4; j++) s.box('#c13c2a', [0, 1.176, cz + ((j + 0.5) / 4 - 0.5) * len], [0.246, 0.421, len * 0.116]);
    }
  }
  return s;
}

export function roofBag() {
  const s = new Sculpt(9);
  for (const z of [-0.652, 0.652]) s.rod(soot, [0, -0.17, z], [0, 1.012, z], 0.074);
  for (const y of [0.013, 0.831]) s.rod(flange, [0, y, -0.718], [0, y, 0.718], 0.062);
  s.egg('#707552', [-0.283, -0.192, 0], [0.244, 0.238, 0.622]);
  for (const z of [-0.29, 0.29]) {
    s.box('#3e4843', [-0.494, -0.19, z], [0.083, 0.343, 0.066], 0.021);
    s.box(warning, [-0.543, -0.146, z], [0.028, 0.051, 0.097]);
    s.rod(soot, [-0.469, -0.022, z], [-0.256, 0.121, z], 0.025);
    s.rod(soot, [-0.256, 0.121, z], [-0.087, -0.048, z], 0.025);
  }
  return s;
}
