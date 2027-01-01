// A part in a film scene (src/render/filmStage.ts), put into the words of the figure: what it does, where it looks, what its face says.
import type { FilmRole } from '../../../../src/render/filmStage';
import { characterOf } from '../../../../src/sim/character/character';
import type { Doing } from '../../core/repose';
import { peace } from '../../life/moods';
import type { One } from './moves';

export function cue(o: One, role: FilmRole, tick: number, drawn: ReadonlyMap<number, One>, voice?: number) {
  const { x, z, yaw } = o.e.transform, { does, since = 0, seat, grips, bow, shut, watch, rise } = role;
  o.rest = { does: does as Doing, turn: since % 100003, said: Math.max(0, tick - since) / 60, seat, grips, bow, shut, rise, voice, place: [x, z, yaw], nature: o.rest?.nature ?? { ...characterOf(o.e) } };
  let to = watch;
  if (typeof to === 'number') { const X = drawn.get(to)?.d.figure.body.X; to = X && [X[9], X[10], X[11]]; }
  o.mood = { ...peace(), ...role.mood, watch: to };
}
