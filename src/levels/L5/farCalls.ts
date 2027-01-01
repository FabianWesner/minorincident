/**
 * When the streets have been quiet for a while, a sign of life carries from far off: a line of text that says what it is and from
 * which quarter it comes, as the N on the radar has it. No mark at the place, no distance (L5-06); the calls close by take over
 * within 25 m (LevelFiveAftermath.cues).
 */
import { dAtan2, dHypot } from '../../core/deterministicMath';
import { ticks } from '../../core/maths';
import type { Mission } from '../../sim/missions/Mission';
import { l5 } from './data';
import type { L5State } from './state';
import { heardAt } from './voiceSigns';

const quarters = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
const signs: Record<string, string> = {
  dale: 'somebody bangs on metal.',
  rosa: 'somebody knocks on a door, again and again.',
  okafor: 'a church bell rings, once.',
  mia: 'a radio crackles and breaks off.',
  sam: 'a light blinks: short, short, short.',
};
/** Quiet for so long, and then so long between two of them. */
export const farCallTuning = { quietS: 20, everyS: 32 } as const;
/** `L5.far.<who>.<quarter>` */
export const farCallLines: Record<string, string> = Object.fromEntries(
  Object.entries(signs).flatMap(([key, sign]) => quarters.map(q => [`L5.far.${key}.${q}`, `Far off to the ${q}, ${sign}`])),
);
/** The quarter of the sky from `a` to `b`: x is east, z is south. */
export function quarterOf(a: { x: number; z: number }, b: { x: number; z: number }): (typeof quarters)[number] {
  return quarters[(Math.round(dAtan2(b.x - a.x, a.z - b.z) / (Math.PI / 4)) + 8) % 8];
}

export function farCall(mission: Mission, s: L5State): void {
  const { tick } = mission.world,
    at = mission.world.entities.get(1)!.transform;
  if (s.phase !== 'search') return;
  let since = Math.max(s.searchAt, (s.farCallAt ?? -Infinity) + ticks(farCallTuning.everyS - farCallTuning.quietS)),
    nearest: { key: string; x: number; z: number; d: number } | undefined;
  for (const r of s.survivors) {
    since = Math.max(since, r.foundAt, heardAt(r));
    if (r.status !== 'hidden') continue;
    // The first two have a marker.
    if (l5.firstRescue.route.includes(r.key)) return;
    const ring = mission.def.anchors[`l5-ring-${r.key}`],
      d = dHypot(ring.x - at.x, ring.z - at.z);
    if (!nearest || d < nearest.d) nearest = { key: r.key, x: ring.x, z: ring.z, d };
  }
  if (!nearest || nearest.d <= l5.survivors.cueRangeM || tick - since < ticks(farCallTuning.quietS)) return;
  // Somebody is still speaking.
  if (mission.state.subtitle && mission.state.subtitle.until > tick) return;
  s.farCallAt = tick;
  mission.radio(`L5.far.${nearest.key}.${quarterOf(at, nearest)}`);
}
