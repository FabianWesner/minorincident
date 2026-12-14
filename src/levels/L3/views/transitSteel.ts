import { Sculpt } from '../../../render/props/Sculpt';

const brass = '#e3a34b',
  stone = '#f6dcb3';
export function boardingTower(low: boolean) {
  const s = new Sculpt(low ? 6 : 10);
  // Canvas fixed to the two near timber uprights. Keep the centre below it
  // open to walk through, and leave the ladder on the west side exposed.
  s.box('#3e4945', [0, 3.341, 0.052], [2.517, 1.293, 0.112], 0.028);
  for (const y of [2.695, 3.961]) s.rod(brass, [-1.28, y, 0.109], [1.28, y, 0.109], 0.032);
  s.box('#4e604a', [0, 4.114, 0.08], [2.91, 0.236, 0.408], 0.027);
  s.box(stone, [0, 4.181, 0.27], [2.89, 0.066, 0.056]);
  for (const k of [-1, 1]) {
    const x = k * 1.186;
    s.rod('#494046', [x, 4.07, 0.15], [k * 0.974, 3.9, 0.41], 0.051);
    s.box('#2b3841', [k * 0.974, 3.938, 0.41], [0.39, 0.215, 0.163], 0.03);
    s.box('#ffe69b', [k * 0.974, 3.932, 0.494], [0.293, 0.133, 0.018]);
  }
  return s;
}
