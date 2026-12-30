import type { Character } from './cast';
import { calm } from './core/gait';
import { Puppet } from './core/puppet';
import { B } from './core/skeleton';
import { World } from './core/world';
import { make } from './load';

/** Thrown on its back the living stays down: once belly or chest has touched the ground the trunk does not rise again, unless it gets up. */
export function checkBack(who: Character[], say: (good: boolean, line: string) => void) {
  for (const w of who) {
    let most = 0, where = '', lands = 0;
    for (const push of [1.8, 2.4, 3]) for (const seed of [1, 3, 5]) {
      const p = new Puppet(make(w, new World(), calm(), seed)), { f } = p, own = f as unknown as { gap(b: number): number };
      for (let k = 0; k < 30; k++) p.tick(1 / 60);
      p.shove(0, -1, push);
      let low = Infinity;
      for (let k = 0; k < 400 && f.mode !== 'rise'; k++) {
        p.tick(1 / 60);
        if (f.mode !== 'fall') continue;
        const [x, , z] = f.drawn.subarray(B.chest * 4, B.chest * 4 + 4), up = (Math.asin(1 - 2 * Math.min(1, x * x + z * z)) * 180) / Math.PI;
        if (low === Infinity && Math.min(own.gap(B.belly), own.gap(B.chest)) > 0.02) continue;
        if (low === Infinity) lands++;
        low = Math.min(low, up);
        if (up - low > most) (most = up - low), (where = ` (shoved at ${push}, seed ${seed}, ${((k + 1) / 60).toFixed(2)} s, from ${low.toFixed(0)} deg)`);
      }
    }
    say(lands > 0 && most < 15, `${w} thrown on its back: once down the chest rises again by ${most.toFixed(0)} deg at most${where}`);
  }
}
