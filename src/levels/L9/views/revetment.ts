import { Sculpt } from '../../../render/props/Sculpt';
import { Rng } from '../../../core/Rng';
const cloth = ['#af955e', '#a68052', '#98794b', '#a48b60'];
/** Sand-filled gabions and staggered cap bags at the ends of the
 * hand-off lanes. Leave the middle clear for both vehicle and crew. */
export function revetment(low: boolean) {
  const s = new Sculpt(7),
    r = new Rng(53, 'gabion');
  for (const z of [-10.8, 10.8])
    for (const x of [443, 461, 466]) {
      for (let i = 0; i < 3; i++) {
        const u = x + i * 1.35;
        s.box('#907a54', [u, 0.378, z], [1.333, 0.756, 0.898], 0.076);
        for (const y of [0.109, 0.374, 0.697]) s.box('#494440', [u, y, z], [1.349, 0.038, 0.926]);
        for (let j = 0; j < (low ? 3 : 6); j++) {
          const dx = (j + 0.5) / (low ? 3 : 6) - 0.5;
          s.box('#57544c', [u + dx * 1.343, 0.388, z], [0.026, 0.766, 0.936]);
        }
        for (const k of [-1, 1]) {
          const v = z + k * 0.205,
            ink = cloth[Math.floor(r.next() * cloth.length)];
          s.profile(
            ink,
            [u, 0.856, v],
            [
              [-0.128, 0.515, 0.165],
              [-0.016, 0.677, 0.239],
              [0.067, 0.636, 0.223],
              [0.134, 0.442, 0.15],
            ],
            low ? 7 : 10,
          );
        }
      }
    }
  return s;
}
