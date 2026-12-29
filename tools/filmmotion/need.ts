// Who needs what: from the height of a figure on the screen. Call before its tick; the figure itself takes its body back when it is hit,
// strikes, falls or is pulled (core/figure.ts, `far`).
import type { Figure } from './core/figure';
import type { Life } from './life/life';

/**
 * Pixels from feet to crown: above the first it comes near, below the second it is far. The game at its usual zoom shows 190 to 240.
 * Body: walking, turning and running look the same without it up to 300 (strip of 29 December, zombie and resident). Cloth and hair do not:
 * a long robe without legs under it slides up when its wearer starts to run, so they stay full from 240 on.
 */
export const near = 300, away = 270, nearCloth = 240, awayCloth = 210;
export function need(f: Figure, life: Life, pixels: number, hero = false) {
  f.far = !hero && (f.far ? pixels < near : pixels < away);
  // Hair and robe swing on without touching anything; whoever falls or lies needs the ground and the legs, until all is at rest.
  const small = !hero && (life.level ? pixels < nearCloth : pixels < awayCloth);
  life.level = small && (f.mode === 'up' || f.body.asleep) ? 1 : 0;
}
/**
 * How many ticks a small figure may take at once, and in how many steps its body is solved: two, and as many steps as before while it
 * falls, lies or gets up, or it sinks into the ground on impact; four for a dead one that has landed and only settles. (16 to 36 of each
 * both ways: hits end within 2 cm of the full ones, falls as low, at rest after the same time, no hand deeper in the ground getting up.)
 * Blend over all of them when drawing, or it judders, and let the figures of a crowd take turns.
 * `all`: whole bodies too, where many of them move in one picture.
 */
export const stride = (f: Figure, all = false) => (!f.far && !all ? 1 : f.mode === 'fall' && f.dead && f.since > 1.2 ? 4 : 2);
export const steps = (f: Figure, by: number) => (by === 1 ? 6 : f.mode !== 'up' && by === 2 ? 12 : 8);
