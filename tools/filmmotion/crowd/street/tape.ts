// What the worker hands over: one block of numbers, all that happened to the figures in one picture, in order. Whoever plays it does the same to his own dolls and has the same poses to the bit.
import { actions, type ActionName } from '../../core/actions';
import type { Carried, Thing } from '../../core/carried';
import { weapons, type WeaponName } from '../../core/weapons';
import { type Limb, limbs } from '../../page/limbs';
import type { Body, One } from './moves';

const names = Object.keys(limbs) as Limb[], held = Object.keys(weapons) as WeaponName[], modes = ['up', 'fall', 'rise', 'crawl'] as const, does = Object.keys(actions) as ActionName[];
/** The joints that bound a figure; the last one holds the weapon. */
const ends = ['head', 'hip', 'armL', 'armR', 'footL', 'footR', 'handL', 'handR'], known = new Map<string, number[]>();
export function endsOf(who: string, joints: string[]) {
  let at = known.get(who);
  if (!at) known.set(who, (at = ends.map(n => joints.indexOf(n))));
  return at;
}
/** What it has with it besides a weapon: on both sides the same, for both know the figure. */
const things = (c: Carried) => [c.load, c.shield, c.stick].filter(t => t) as Thing[];
/** Every entry: what it is, whose, how many numbers follow. */
const is = { reset: 1, hold: 2, cut: 3, jump: 4, keep: 5, state: 6 };
export class Tape {
  data: Float64Array<ArrayBuffer> = new Float64Array(1 << 16);
  n = 0;
  /** A new block; the last one may be on its way. */
  fresh(data = new Float64Array(this.data.length)) { this.data = data; this.n = 0; }
  private begin(what: number, id: number, size: number) {
    if (this.n + size + 3 > this.data.length) {
      const more = new Float64Array(Math.max(this.data.length * 2, this.n + size + 3));
      more.set(this.data.subarray(0, this.n));
      this.data = more;
    }
    const { data: d, n } = this;
    d[n] = what; d[n + 1] = id; d[n + 2] = size;
    this.n = n + 3 + size;
    return n + 3;
  }
  reset(id: number) { this.begin(is.reset, id, 0); }
  hold(id: number, name: WeaponName | 'none') { const n = this.begin(is.hold, id, 1); this.data[n] = held.indexOf(name as WeaponName); }
  cut(id: number, limb: Limb, fly: boolean) { const n = this.begin(is.cut, id, 2); this.data[n] = names.indexOf(limb); this.data[n + 1] = +fly; }
  jump(id: number) { this.begin(is.jump, id, 0); }
  /** The pose after a step, with what hangs on it, and the face. */
  keep(id: number, { figure: f, shown: { life } }: Body, dt: number) {
    const { local, hip } = f.skin, { move, moved } = life.parts, { weight } = life.face, { at, turn } = f.inHand, has = things(f.carried);
    let n = this.begin(is.keep, id, 13 + has.length * 8 + local.length + moved.length * 3 + weight.length);
    const d = this.data;
    d[n++] = dt; d[n++] = life.face.gone; d[n++] = life.face.pupil;
    for (let k = 0; k < 3; k++) d[n++] = hip[k];
    for (let k = 0; k < 3; k++) d[n++] = at[k];
    for (let k = 0; k < 4; k++) d[n++] = turn[k];
    for (const { at, turn, lost } of has) { for (let k = 0; k < 3; k++) d[n++] = at[k]; for (let k = 0; k < 4; k++) d[n++] = turn[k]; d[n++] = lost ? 1 + +lost.rests : 0; }
    d.set(local, n); n += local.length;
    for (let i = 0; i < moved.length; i++) for (let k = 0; k < 3; k++) d[n++] = move[moved[i] * 3 + k];
    d.set(weight, n);
  }
  /** Where it stands after the picture: what the game's bars, spots and shots ask for, and how it is drawn until the next. */
  state(o: One) {
    const { figure: f } = o.d, { X } = f.body, at = endsOf(o.who, f.s.joints);
    let n = this.begin(is.state, o.e.id, 19 + at.length * 3 + X.length);
    const d = this.data;
    d[n++] = +o.out; d[n++] = o.laid; d[n++] = o.still; d[n++] = o.span; d[n++] = o.by; d[n++] = o.phase; d[n++] = +o.armed; d[n++] = +o.d.still;
    d[n++] = modes.indexOf(f.mode); d[n++] = f.since; d[n++] = +f.dead; d[n++] = +f.body.asleep; d[n++] = +f.light; d[n++] = f.actor.name ? does.indexOf(f.actor.name) : -1;
    d[n++] = Number((f.repose?.sits ?? 0) >= 0.03);
    for (let k = 36; k < 40; k++) d[n++] = f.drawn[k];
    for (const j of at) for (let k = 0; k < 3; k++) d[n++] = f.skin.place[j][k];
    d.set(X, n);
  }
}
/** What a doll of the page does beyond its double. */
export interface Player extends Body { empty(): void; played(dt: number): void }
/** Asked of the figure otherwise; a doll that only shows what the worker sends is told. */
export function mirror(d: Body) {
  const told = (o: object, k: string, value: unknown) => Object.defineProperty(o, k, { value, writable: true, configurable: true });
  told(d.shown.life.face, 'gone', 0); told(d.shown.life.face, 'pupil', 1); told(d.figure, 'light', false);
}
/** `of`: whom a block may touch, by number. */
export function play(d: Float64Array, of: (id: number) => One<Player> | undefined) {
  for (let n = 0; n < d.length; ) {
    const what = d[n], o = of(d[n + 1]);
    let i = n + 3;
    n = i + d[n + 2];
    if (!o) continue;
    const { figure: f, shown: { life } } = o.d;
    if (what === is.reset) o.d.empty();
    else if (what === is.hold) o.d.hold(held[d[i]] ?? 'none');
    else if (what === is.cut) { o.d.cut(names[d[i]], !!d[i + 1]); o.d.gore?.dry(); o.d.still = false; }
    else if (what === is.jump) o.d.jumped();
    else if (what === is.keep) {
      const dt = d[i++], { local, hip } = f.skin, { move, moved } = life.parts, { weight } = life.face, { at, turn } = f.inHand;
      const face = life.face as { gone: number; pupil: number };
      face.gone = d[i++]; face.pupil = d[i++];
      for (let k = 0; k < 3; k++) hip[k] = d[i++];
      for (let k = 0; k < 3; k++) at[k] = d[i++];
      for (let k = 0; k < 4; k++) turn[k] = d[i++];
      for (const t of things(f.carried)) {
        for (let k = 0; k < 3; k++) t.at[k] = d[i++];
        for (let k = 0; k < 4; k++) t.turn[k] = d[i++];
        const lost = d[i++];
        t.lost = lost ? ({ rests: lost > 1 } as Thing['lost']) : undefined;
      }
      for (let k = 0; k < local.length; k++) local[k] = d[i++];
      for (let j = 0; j < moved.length; j++) for (let k = 0; k < 3; k++) move[moved[j] * 3 + k] = d[i++];
      for (let k = 0; k < weight.length; k++) weight[k] = d[i++];
      o.d.played(dt);
    } else {
      o.out = !!d[i++]; o.laid = d[i++]; o.still = d[i++]; o.span = d[i++]; o.by = d[i++]; o.phase = d[i++]; o.armed = !!d[i++]; o.d.still = !!d[i++];
      f.mode = modes[d[i++]]; f.since = d[i++]; f.dead = !!d[i++]; f.body.asleep = !!d[i++]; (f as { light: boolean }).light = !!d[i++]; f.actor.name = does[d[i++]];
      o.seated = !!d[i++];
      for (let k = 36; k < 40; k++) f.drawn[k] = d[i++];
      for (const j of endsOf(o.who, f.s.joints)) for (let k = 0; k < 3; k++) f.skin.place[j][k] = d[i++];
      for (let k = 0; k < f.body.X.length; k++) f.body.X[k] = d[i++];
    }
  }
}
