/**
 * Slot exchange of a following group. Every follower owns a slot index (its place behind the courier). The index is
 * given when the follower joins and says nothing about where it stands later: after a corner, a door or a fight the
 * person next to her may own the last slot and the person at the back the first, and both then walk through the group
 * (one of them against the column) to places that are occupied on the way. Twice a second the group therefore trades
 * places: two followers exchange their slot indices when that shortens their two walks together by more than `gainM`.
 * The set of slots never changes, only who owns which; the margin and the cadence keep a pair from trading back.
 * Pure over plain data, deterministic (stable order, no ties broken by chance).
 */
import { dHypot } from '../../core/deterministicMath';
import type { Point } from '../npc/types';

export const slotSwap = {
  /** Exchange cadence (ticks). */
  everyTicks: 30,
  /** Two followers trade places only when it saves this much walking (m). */
  gainM: 1.5,
} as const;

export interface SlotHolder {
  at: Point;
  slot: number;
}

/**
 * One exchange pass over `holders` (mutates their `slot`); `placeOf(slot)` is the slot's position now, null when it has
 * none (then that slot is not traded). Returns the number of exchanges.
 */
export function exchangeSlots(holders: SlotHolder[], placeOf: (slot: number) => Point | null, gainM: number = slotSwap.gainM): number {
  const places = holders.map(h => placeOf(h.slot));
  let swaps = 0;
  for (let i = 0; i < holders.length; i++)
    for (let j = i + 1; j < holders.length; j++) {
      const a = holders[i],
        b = holders[j],
        pa = places[i],
        pb = places[j];
      if (!pa || !pb || a.slot === b.slot) continue;
      const now = dHypot(a.at.x - pa.x, a.at.z - pa.z) + dHypot(b.at.x - pb.x, b.at.z - pb.z),
        traded = dHypot(a.at.x - pb.x, a.at.z - pb.z) + dHypot(b.at.x - pa.x, b.at.z - pa.z);
      if (now - traded <= gainM) continue;
      const slot = a.slot;
      a.slot = b.slot;
      b.slot = slot;
      places[i] = pb;
      places[j] = pa;
      swaps++;
    }
  return swaps;
}
