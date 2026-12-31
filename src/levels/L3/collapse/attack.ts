/** The plan of the station attack: who comes when and from where. Functions of the LevelThreeCollapse controller. */
import { l3, l3PopulationCount } from '../data';
import { ticks } from '../../../core/maths';
import { dPow } from '../../../core/deterministicMath';
import type { Dir, LevelThreeCollapse } from '../LevelThreeCollapse';

/** The street crowd comes first and presses on the gate; the side gates join from the middle of each wave. */
const street: readonly Dir[] = ['commerce', 'oak'],
  allSides: readonly Dir[] = ['river', 'blvd', 'commerce', 'oak'];
const direction = (k: number, of: number): Dir => (k < of / 2 ? street : allSides)[k % (k < of / 2 ? 2 : 4)];

/** Spread streams (PO 10-12): every wave trickles in over streamS from all five directions; a rear station cohort complements the
 * four street approaches. */
export function planWaves({ s, world }: LevelThreeCollapse): void {
  const a = l3.attack;
  for (const [w, wave] of a.waves.entries()) {
    const n = l3PopulationCount(wave.count),
      police = Math.max(l3PopulationCount(a.stationMinimum[w]), Math.round(n * a.stationShare));
    for (let i = 0; i < n; i++) {
      // The street and side gates front-load: a visible group first, the others string out behind it. The station door sends one after another.
      const stream = i < police ? i / police : dPow((i - police) / (n - police), a.streamFront);
      s.waves.push({
        id: 0,
        dir: i < police ? 'station' : direction(i - police, n - police),
        ...(i >= police && i < Math.ceil(n * 0.4) ? { source: 'yard-cover' as const } : {}),
        at: world.tick + ticks(wave.atS + stream * a.streamS + (i % 3) * 0.15),
        wave: w,
      });
    }
  }
}
