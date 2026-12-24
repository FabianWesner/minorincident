import { isMissing } from '../../../sim/body/bodyState';
import { catalog } from '../../../data/actions/catalog';
import { infectedTraits } from '../../../data/infected';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { JointOffsets } from './JointOffsets';
import { ease } from '../motion/pose';

/** The status owns ignition and extinguishing. Never restart on a refreshed expiry tick. */
export function burning(e: EntitySnapshot, tick: number) {
  return e.infected && !charred(e) && !e.corpse && e.combat?.statuses.find(s => s.kind === 'burning' && tick < s.expires);
}

export function beatFlames(e: EntitySnapshot, tick: number, action: string, out: JointOffsets) {
  const phase = tick * 0.21 + e.id * 1.37;
  const sway = Math.sin(phase * 0.61);
  const slap = Math.sin(phase + 0.7 * sway);
  const jet = !!catalog[action]?.stream;
  const low = !jet && catalog[action]?.category !== 'throwable';
  // Who crawls by nature leans on his arms like one who lost his legs.
  const crawls = e.infected?.legLost || infectedTraits(e.archetype)?.view?.crawls;
  const down = e.infected?.state === 'dead' || crawls || (e.combat?.reaction?.heavy && e.combat.reaction.until > tick);
  const weight = e.combat?.attacking ? 0.25 : down ? 0.34 : 0.64;
  const shield = jet ? ease(-0.2, 0.55, sway) : 0;
  // The whole trunk writhes: it folds over the pain and arches back out of it, slower than the hands beat.
  const writhe = down ? 0 : Math.sin(phase * 0.305 + 0.6);
  out.add('torso', 0.3 * sway * weight, 0.4 * slap * weight, weight * ((low ? -0.29 : -0.06) + 0.18 * sway + 0.42 * writhe));
  out.add('head', -0.19 * slap * weight, -0.28 * sway * weight, ((low ? -0.25 : 0.28) + 0.24 * writhe) * weight);
  if (!down) tread(e, phase * 0.61, weight / 0.64, out);
  // A lion's forelegs carry it: it writhes with its back and head and keeps its paws down.
  if (e.archetype === 'infected.lion' || e.archetype === 'infected.lioness') return;
  for (const sign of [-1, 1]) {
    if (isMissing(e.body, sign < 0 ? 'handL' : 'handR')) continue;
    const beat = ease(-0.7, 0.7, sign * slap);
    const guard = sign < 0 ? shield : 0;
    out.add(
      sign < 0 ? 'armL' : 'armR',
      -sign * weight * (0.27 + 0.91 * (1 - beat)),
      sign * weight * (0.31 + 0.47 * beat),
      weight * (0.24 + 0.62 * beat + 0.41 * guard - (low ? 0.45 : 0)),
    );
    out.add(sign < 0 ? 'foreArmL' : 'foreArmR', -sign * 0.26 * weight, sign * 0.17 * weight, weight * (0.18 + 0.78 * beat + guard * 0.28));
  }
}

/** He cannot stand still in it: the weight is thrown from one leg onto the other, the knee gives under it, and where he
 * is not going anywhere the free foot leaves the road. */
function tread(e: EntitySnapshot, phase: number, weight: number, out: JointOffsets) {
  const over = Math.sin(phase),
    side = ease(-0.75, 0.75, over) * 2 - 1,
    stamp = 1 - ease(0.2, 1, e.motion?.speed ?? 0),
    recoil = Math.sin(phase * 0.5 + 0.6);
  // He folds forward over bent knees and comes up as he arches.
  out.stand(0.14 * recoil * weight, (0.07 + 0.16 * (1 - over * over) + 0.09 * (1 - recoil)) * weight, 0.24 * side * weight, stamp * weight * side);
}

/** Older worlds can still contain legacy ash deaths. Only versioned charred bodies opt into this tint. */
export function charred(e: EntitySnapshot) {
  return !!e.body?.charred;
}
