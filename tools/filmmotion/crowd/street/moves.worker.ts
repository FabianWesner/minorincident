// The moves of the crowd beside the page's own thread: gets what the game has of each body, sends back the poses (tape.ts).
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { type Character, enlist, sheetOf } from '../../cast';
import { planRise } from '../../core/down';
import { Figure } from '../../core/figure';
import { calm } from '../../core/gait';
import type { WeaponName } from '../../core/weapons';
import { World } from '../../core/world';
import { Life } from '../../life/life';
import { type Limb, limbs } from '../../page/limbs';
import type { Prey } from './attacks';
import type { Kind, Letter, Reply } from './beside';
import { Land } from './ground';
import type { Mood } from '../../life/moods';
import type { Rest } from '../../core/repose';
import { assaulted, moodOf, read, restOf, size } from './letter';
import { type Body, Moves } from './moves';
import { Tape } from './tape';

const kinds = new Map<Character, Kind>(), tape = new Tape();
/** Does what the page's doll does to its figure, in the same order, and writes it down. */
class Double implements Body {
  figure!: Figure;
  shown!: { life: Life };
  still = false;
  private carries: WeaponName | 'none' = 'none';
  private readonly lost: string[] = [];
  constructor(private readonly id: number, private readonly who: Character) {}
  reset(world: World, x: number, z: number, yaw: number, seed: number) {
    const { skeleton, spec, rich, load, thing } = kinds.get(this.who)!;
    tape.reset(this.id);
    // A borrowed body must start down. Starting upright for even one
    // physics tick leaves its hands and head falling behind the first grab.
    const sheet = sheetOf(this.who), crawler = known.get(this.id)?.e.infected?.special === 'grab';
    this.figure = new Figure(skeleton, crawler ? { ...sheet, prone: true } : sheet, world, seed, calm(x, z, yaw));
    const { carried, sheet: { carries } } = this.figure;
    carried.wear(load);
    if (carries && thing) carried.take(carries, thing);
    this.shown = { life: new Life(this.figure, this.who, spec) };
    this.shown.life.face.rich = rich;
    if (this.carries !== 'none') this.hold(this.carries);
    this.figure.tick(1 / 60);
    this.keep(); this.keep();
  }
  hold(name: WeaponName | 'none') {
    tape.hold(this.id, name);
    this.carries = name;
    this.figure.wield(name === 'none' ? undefined : name);
  }
  cut(limb: Limb, fly = true) {
    if (this.lost.includes(limb) || sheetOf(this.who).unharmed) return;
    this.lost.push(limb);
    tape.cut(this.id, limb, fly);
    this.figure.cut(limbs[limb]);
  }
  keep(dt = 1 / 60) { this.shown.life.tick(dt); tape.keep(this.id, this, dt); }
  jumped() { tape.jump(this.id); }
}

const land = new Land(), ground = new World(), words: string[] = [], known = new Map<number, { e: EntitySnapshot; at: number; mood?: Mood; rest?: Rest }>();
ground.flat = false; ground.land = land.at;
let tick = 0, planes = new Float64Array(24), picture = 0;
/** As `Crowd.sees`: a ball against the six sides of the picture. */
const sees = (at: ArrayLike<number>, height: number) => {
  let least = Infinity;
  for (let i = 0; i < 24; i += 4) least = Math.min(least, planes[i] * at[0] + planes[i + 1] * at[1] + planes[i + 2] * at[2] + planes[i + 3]);
  return least < -height * 1.7 ? 0 : least < -height * 0.8 ? 1 : 2;
};
const moves = new Moves({ get tick() { return tick; }, entities: { get: id => { const k = known.get(id); return k && k.at === picture ? k.e : undefined; } } }, ground, sees);
moves.mine = o => o.e.id !== 1;
/** She is moved on the page; here she is only looked at, and aimed at. */
const her = { figure: { body: { X: new Float64Array(48) } } } as unknown as Body;
/** Her skin and how it lies: the joints one tick on, for what is done here is drawn a picture later. */
let hers: Prey | undefined;
const others = moves.prey, was = new Float64Array(48);
moves.asks = assaulted;
moves.prey = id => (id === 1 ? hers : others(id));

const answer = (m: Reply, move: ArrayBuffer[] = []) => (globalThis as unknown as { postMessage(m: Reply, move: ArrayBuffer[]): void }).postMessage(m, move);
globalThis.onmessage = ({ data: m }: MessageEvent<Letter | { kind: Kind }>) => {
  if ('kind' in m) {
    const { who, skeleton, motion } = m.kind;
    enlist(who, { file: '', motion });
    kinds.set(who, m.kind);
    sheetOf(who, skeleton);
    // As on the page: the hold for a hand is searched once for each build of body.
    planRise(skeleton, new World(), [0, 0.12, 0], [0, 0.12, 0.3], [0, 1, 0], 1.4, 1, 0);
    return answer({ ready: who });
  }
  const start = performance.now(), { bodies } = m;
  tick = m.tick; planes = m.planes as typeof planes; picture = m.picture;
  words.push(...m.words);
  land.add(m.tiles);
  tape.fresh(m.back);
  for (const id of m.shots) moves.all.get(id)?.gun?.shot();
  for (let n = 0; n < bodies.length; n += size) {
    const id = bodies[n], k = known.get(id);
    if (k) read(bodies, n, words, k.e), (k.at = picture), (k.mood = moodOf(bodies, n, k.mood)), (k.rest = restOf(bodies, n, k.rest));
    else known.set(id, { e: read(bodies, n, words), at: picture, mood: moodOf(bodies, n), rest: restOf(bodies, n) });
  }
  (her.figure.body.X as Float64Array).set(m.her.subarray(0, 48));
  if (m.skin) hers = { s: m.skin, at: new Float64Array(48), turn: new Float64Array(64) };
  if (hers) {
    const at = m.her.subarray(48, 96), jumps = Math.hypot(at[0] - was[0], at[2] - was[2]) > 0.3;
    // While the game stands still between two pictures she keeps her lead.
    if (m.n) { for (let k = 0; k < 48; k++) (hers.at as Float64Array)[k] = at[k] + (jumps ? 0 : (at[k] - was[k]) / m.n); was.set(at); }
    (hers.turn as Float64Array).set(m.her.subarray(96));
  }
  for (const [id, who] of m.moved) {
    if (who === undefined) moves.all.delete(id);
    // Come and gone again before this was told.
    else if (known.get(id)?.at !== picture) continue;
    else if (id === 1) moves.all.set(1, Moves.one(known.get(1)!.e, who, her));
    else moves.enter(known.get(id)!.e, who, new Double(id, who));
  }
  moves.entry = m.entry; moves.sweepSteps = m.sweepSteps;
  for (const hit of m.impacts) moves.impact(hit);
  if (m.all) moves.lay(1e9);
  moves.lay(m.patience);
  for (const [id, o] of moves.all) { const k = known.get(id); o.mood = k?.mood; o.rest = k?.rest; }
  moves.step(m.n, m.eye, m.scale, m.pictures, m.large);
  for (const o of moves.all.values()) if (o.e.id !== 1) tape.state(o);
  if (picture % 600 === 0) for (const [id, k] of known) if (k.at < picture && !moves.all.has(id)) known.delete(id);
  const { data, n } = tape;
  answer({ picture, data, n, ms: performance.now() - start, missed: land.missed, by: moves.by, count: moves.count }, [data.buffer]);
};
