/**
 * Radar marks for L5's signs of life (PO 12-16: "show these voice signs on the radar for survivors"). Presentation only:
 * derived from the checkpointed rescue record (`cueAt` > 0 once a survivor's sign of life was heard), never written back.
 * - heard: a hidden survivor whose sign of life the courier has heard keeps a voice mark at the hiding place until found;
 *   it pulses while the call is sounding.
 * - hint: when nothing has been heard or found for `hintAfterS`, the nearest unheard hiding place shows a faint direction mark
 *   at the radar edge (direction only, no distance), so a missed survivor can still be found without knowing the map.
 */
import { ticks } from '../../core/maths';
import { dHypot } from '../../core/deterministicMath';
import { l5 } from './data';
import type { L5State } from './state';
import type { RadarVoiceSign } from '../../presentation/levelPresentation';

export type VoiceSign = RadarVoiceSign;

export const voiceSignTuning = { hintAfterS: 40 } as const;

type Point = { readonly x: number; readonly z: number };

/** The tick the courier last heard this survivor, 0 = never (cueAt is set to heard + cueEvery). */
export function heardAt(row: Pick<L5State['survivors'][number], 'cueAt'>): number {
  return row.cueAt > 0 ? Math.max(1, row.cueAt - ticks(l5.survivors.cueEveryS)) : 0;
}

export function voiceSigns(state: L5State, rings: (key: string) => Point | undefined, tick: number, at: Point): VoiceSign[] {
  if (state.phase !== 'search' && state.phase !== 'metro') return [];
  const out: VoiceSign[] = [];
  let quietSince = state.searchAt,
    anyHeard = false,
    hint: { key: string; ring: Point; d: number } | undefined;
  for (const r of state.survivors) {
    quietSince = Math.max(quietSince, r.foundAt, heardAt(r));
    if (r.status !== 'hidden') continue;
    const ring = rings(r.key);
    if (!ring) continue;
    if (heardAt(r)) {
      anyHeard = true;
      out.push({ key: r.key, x: ring.x, z: ring.z, kind: 'heard', active: !!state.cue && state.cue.key === r.key && tick < state.cue.until });
      continue;
    }
    const d = dHypot(ring.x - at.x, ring.z - at.z);
    if (!hint || d < hint.d) hint = { key: r.key, ring, d };
  }
  // The first-rescue route already has an objective marker; the hint starts once it is done.
  const routeOpen = state.survivors.some(r => l5.firstRescue.route.includes(r.key) && r.status === 'hidden');
  if (hint && !anyHeard && !routeOpen && tick - quietSince >= ticks(voiceSignTuning.hintAfterS))
    out.push({ key: hint.key, x: hint.ring.x, z: hint.ring.z, kind: 'hint', active: false });
  return out;
}
