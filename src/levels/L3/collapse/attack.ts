/** The plan of the station attack: who comes when and from where. Functions of the LevelThreeCollapse controller. */
import { l3, l3PopulationCount } from '../data';
import { ticks } from '../../../core/maths';
import { dPow } from '../../../core/deterministicMath';
import type { Dir, LevelThreeCollapse } from '../LevelThreeCollapse';

/** The street crowd comes first and presses on the gate, the side gates join from the middle of the wave. The last wave
 * comes when the gate is long down: it drives her out from the sides instead of meeting her in the gap. */
const street: readonly Dir[] = ['commerce', 'oak'],
  sides: readonly Dir[] = ['river', 'blvd'],
  allSides: readonly Dir[] = [...sides, ...street];
const direction = (k: number, of: number, wave: number): Dir =>
  k < of / 2 ? (wave === l3.attack.waves.length - 1 ? sides : street)[k % 2] : allSides[k % 4];

/** Spread streams (PO 10-12): every wave trickles in over streamS from all five directions; a rear station cohort complements the
 * four street approaches. */
export function planWaves({ s }: LevelThreeCollapse, alarmAt: number): void {
  const a = l3.attack;
  for (const [w, wave] of a.waves.entries()) {
    const n = l3PopulationCount(wave.count),
      police = Math.max(l3PopulationCount(a.stationMinimum[w]), Math.round(n * a.stationShare));
    for (let i = 0; i < n; i++) {
      // The street and side gates front-load: a visible group first, the others string out behind it. The station door sends one after
      // another. A few come round the truck in the yard at once and the runners follow one by one: the fight is at her too, not only at
      // the gate.
      // Each group has its own clock, so the street crowd is in the picture at once as well.
      const cover = i >= police && i < police + a.yardCover[w],
        run = i - police - a.yardCover[w],
        runner = run >= 0 && run < a.runners[w],
        crowd = police + a.yardCover[w] + a.runners[w],
        gateFirst = i >= crowd && i < crowd + a.gateFirst[w];
      const stream =
        i < police
          ? i / police
          : cover
            ? dPow((i - police) / n, a.streamFront)
            : runner
              ? (run + 1) / (a.runners[w] + 1)
              : dPow((i - crowd) / (n - crowd), a.streamFront);
      const dir = i < police ? 'station' : runner ? sides[i % 2] : gateFirst ? 'commerce' : direction(i - police, n - police, w);
      // Whoever comes up the two streets sets out round a corner so much earlier, to be there in time.
      const approachS = !runner && street.includes(dir) ? a.approachS : 0;
      s.waves.push({
        id: 0,
        dir,
        ...(cover ? { source: 'yard-cover' as const } : runner ? { source: 'runner' as const } : {}),
        at: alarmAt + ticks(wave.atS - approachS + stream * a.streamS + (gateFirst ? 0 : (i % 3) * 0.15)),
        wave: w,
      });
    }
  }
}
