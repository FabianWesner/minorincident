// What passengers do on a ride besides sitting: small, slow and each at another moment. It follows from who sits there and
// the time alone, so nothing has to be kept.
import { ease, wander } from '../../core/math';
import type { Stir } from '../../core/seated';

const mixed = (a: number, b: number) => { const x = Math.sin((a % 9973) * 57.31 + (b % 9973) * 113.7) * 31415.927; return x - Math.floor(x); };
const acts = ['out', 'rub', 'over', 'bow', 'pull', 'hark'] as const;
/** Seconds from one of these to the next. */
const every = 6.4;
const out: Stir = { lean: 0, sway: 0, turn: 0, nod: 0, look: 0, tilt: 0, lift: 0, fold: 0, rub: 0 };

/** `share` 0: it sits still, as everybody does in danger. */
export function stir(id: number, seconds: number, share = 1): Stir {
  const at = seconds / every + mixed(id, 1), n = Math.floor(at), t = (at - n) * every - 1.4 * mixed(id, 40 + (n % 89));
  // Through the list in an order of its own, so nobody does the same twice in a row.
  const act = acts[(Math.floor(6 * mixed(id, 2)) + n * (mixed(id, 3) < 0.5 ? 1 : 5) + 600000) % 6], side = mixed(id, 80 + (n % 97)) < 0.5 ? 1 : -1;
  const k = share * ease(0, 0.9, t) * (1 - ease(3.6, 4.6, t));
  out.look = share * 0.16 * wander(seconds * 0.25, id); out.nod = share * 0.08 * wander(seconds * 0.2, id + 7);
  out.lean = out.sway = out.turn = out.tilt = out.lift = out.fold = out.rub = 0;
  if (!k) return out;
  if (act === 'out') { out.look += side * 0.85 * k; out.turn = side * 0.05 * k; out.lean = 0.05 * k; out.nod -= 0.06 * k; }
  else if (act === 'over') { out.look += side * 0.6 * k; out.sway = -side * 0.04 * k; out.lean = 0.12 * k; out.turn = side * 0.05 * k; out.tilt = -side * 0.12 * k; out.nod += 0.1 * k * Math.max(0, Math.sin(t * 5)); }
  else if (act === 'hark') { out.nod -= 0.26 * k; out.look += side * 0.4 * k * (t < 2.2 ? 1 : 1 - 2 * ease(2.2, 2.7, t)); }
  else if (act === 'bow') { out.nod += 0.42 * k; out.lean = 0.16 * k; out.look *= 1 - k; }
  else if (act === 'rub') { out.lift = 0.3 * k; out.fold = k; out.rub = k * Math.sin(t * 9) * ease(0.8, 1.2, t) * (1 - ease(3, 3.5, t)); out.nod += 0.2 * k; }
  else { out.lift = k; out.fold = k; out.nod += 0.14 * k; out.lean = 0.05 * k; }
  return out;
}
