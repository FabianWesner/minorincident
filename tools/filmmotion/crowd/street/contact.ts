import { meleeChains } from '../../../../src/data/meleeCombos';
import type { GameEvent } from '../../../../src/sim/world/types';
import type { ActionName } from '../../core/actions';
import type { Figure } from '../../core/figure';
import { B } from '../../core/skeleton';

const bare: Record<string, ActionName> = {
  jab: 'jab', cross: 'cross', 'front-kick': 'frontKick', 'roundhouse-kick': 'sideKick', 'spin-kick': 'sideKick',
  uppercut: 'uppercut', knee: 'knee', 'spinning-backfist': 'backfist',
};
export function unarmed(id: string, combo: number) {
  if (id === 'weapon.kick') return combo % 2 ? 'sideKick' : 'frontKick';
  return bare[meleeChains[id]?.[combo]] ?? (['jab', 'cross', 'frontKick', 'sideKick'] as const)[combo % 4];
}
export type Impact = Pick<Extract<GameEvent, { type: 'combat.hit' | 'combat.kill' }>, 'tick' | 'targetId' | 'amount' | 'direction' | 'knockback'> & { beat: string };
export function zone(beat: string) {
  if (/^(jab|cross|uppercut|spinning-backfist|overhead|split|chop|cut-left)$/.test(beat)) return B.head;
  if (/^(roundhouse-kick|spin-kick|low-sweep)$/.test(beat)) return B.shin[0];
  return beat === 'front-kick' || beat === 'knee' ? B.belly : B.chest;
}
export function surface(f: Figure, b: number, x: number, z: number, clearance = 0) {
  const X = f.body.X, at = 3 * b, r = f.s.radius[b] + clearance;
  return [X[at] - x * r, X[at + 1] - (b === B.head ? f.s.radius[b] * 0.62 : 0) + (b === B.shin[0] ? f.s.shin * 0.36 : 0), X[at + 2] - z * r];
}
export function answer(f: Figure, impact: Impact) {
  if (f.sheet.unharmed || f.dead || !impact.direction) return;
  const { x, z } = impact.direction, b = zone(impact.beat);
  // A second blow arrives while the first is still folding the trunk.
  // Leave the full first response and avoid piling three deep bows together.
  const brace = 1 - 0.45 * f.feel.pain;
  const impulse = brace * Math.min(115, 14 * Math.sqrt(impact.amount) + 32 * (impact.knockback ?? 0));
  const up = impact.beat === 'uppercut' ? 0.55 : b === B.shin[0] ? -0.3 : 0;
  f.gait.catchStep(x * impulse / f.s.total, z * impulse / f.s.total);
  f.hit(b, surface(f, b, x, z), [x * impulse, up * impulse, z * impulse]);
}

/** Divide the distance beyond a full step between his step and his lean. */
export function approach(id: number, f: Figure, beat: string, start: number, tick: number, dx: number, dz: number, reach: number, bare = false) {
  const d = Math.hypot(dx, dz), b = zone(beat);
  if (!d || f.sheet.unharmed || f.dead) return;
  if (f.mode === 'crawl') {
    // The head is already ahead of the hips. Pull on the forearms at range,
    // or draw back under a long handle when the attacker is standing over it.
    const forward = Math.min(0.44, Math.max(0, d - reach - 0.32));
    const back = bare ? 0 : Math.min(0.3, Math.max(0, 1.08 - d));
    if (forward === back) return;
    return { id, start, tick, dx: dx * (back - forward) / d, dz: dz * (back - forward) / d, lean: 0 };
  }
  const extra = d - f.s.radius[b] - reach;
  if (extra <= 0 || f.mode !== 'up') return;
  const step = Math.min(extra, beat === 'knee' ? 0.45 : Math.min(0.44, f.gait.leg * (b === B.shin[0] ? 0.62 : 0.56)));
  const lean = beat === 'knee' ? Math.min(0.62, extra) : b === B.head || b === B.chest ? Math.min(0.55, (extra - step) / (f.s.height * 0.32)) : 0;
  return { id, start, tick, dx: -dx * step / d, dz: -dz * step / d, lean };
}
