// The clothes go on below the thigh: who sags or bows brings hanging hands down past the end of the measured outline, and the hem of a skirt or apron comes down over them.
import type { Aside } from './aside';
import { qrot } from './math';
import { B, type Skeleton } from './skeleton';

const round = 24, high = 0.03, v = [0, 0, 0], push = [0, 0, 0], back = [0, 0, 0, 1], own = [0, 0, 0, 1];

/** How deep hand `a`, hanging lower than the outline of the thighs, is in the hem over it: it tells `aside`, after its own look. It begins softly, `far` rows below the last one, so the arm gives way before the hand is in. */
export function hem(aside: Aside, s: Skeleton, a: number, turn: ArrayLike<number>, place: number[][], far = 4) {
  const h = B.hand[a] * 4, skin = aside['skin'][a], hand = place[aside['at'][B.hand[a]]];
  for (const { body: b, low, far: cloth, most } of s.outline) {
    if (b < B.leg[0]) continue;
    const from = place[aside['at'][b]], wide = most[0];
    for (let k = 0; k < 4; k++) (own[k] = turn[b * 4 + k]), (back[k] = k < 3 ? -own[k] : own[k]);
    const palm = [turn[h], turn[h + 1], turn[h + 2], turn[h + 3]];
    for (let i = 0; i < skin.length; i += 3) {
      qrot(v, palm, [skin[i], skin[i + 1], skin[i + 2]]);
      qrot(v, back, [v[0] + hand[0] - from[0], v[1] + hand[1] - from[1], v[2] + hand[2] - from[2]]);
      const under = (low - v[1]) / high - 2, l = Math.hypot(v[0], v[2]);
      if (under <= 0 || under > far || l > wide) continue;
      const at = (Math.atan2(v[0], v[2]) / Math.PI / 2 + 1) * round - 0.5, k = Math.floor(at), near = cloth[k % round], next = cloth[(k + 1) % round];
      if (!near || !next) continue;
      const d = near + (next - near) * (at - k) - l - 0.02 * under;
      if (d <= aside.deep[a]) continue;
      aside.deep[a] = d; aside['free'][a] = 0;
      qrot(push, own, [v[0] / (l || 1), 0, v[2] / (l || 1)]);
      for (let c = 0; c < 3; c++) aside['push'][c] = push[c];
    }
  }
}
