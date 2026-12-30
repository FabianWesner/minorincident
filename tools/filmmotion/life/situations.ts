// Whether faces fit what happens: figures in the situations of the game, with the street's own moods and moves, and a rule for each face.
//   node --import tsx tools/filmmotion/life/situations.ts [heroine,sam,…] [--sheet OUT.jpg]     fails when a face does not fit; draws every state from close by and from the game's camera
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import type { EntitySnapshot, GameEvent } from '../../../src/sim/world/types';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { EventBus } from '../../../src/core/EventBus';
import { enlist, sheetOf } from '../cast';
import { Figure } from '../core/figure';
import { calm } from '../core/gait';
import { qrot } from '../core/math';
import { World } from '../core/world';
import { load } from '../load';
import { find } from '../recipes';
import { Moods } from '../crowd/street/moods';
import { type Body, Moves } from '../crowd/street/moves';
import { Life } from './life';
import { shapes, type Shape } from './names';
import { poseOf, Portrait, sheet, type Pose } from './portrait';
import type { Spec } from './secondary';
import { mouth } from './teeth';
import { pixar } from '../../filmlab/root';

const args = process.argv.slice(2), n = args.indexOf('--sheet'), out = n < 0 ? undefined : args.splice(n, 2)[1], dt = 1 / 60, up = Math.PI / 2;
const who = args[0]?.split(',') ?? ['heroine', 'sam', 'clerk', 'trial-kid', 'clerk-infected'];
const S = Object.fromEntries(shapes.map((s, i) => [s, i])) as Record<Shape, number>;
/** Seconds before it is looked at, and for how long. `foes`: where the infected are at a second. `rule` gives what is wrong, if anything. */
type Case = { from: number; long: number; foes?: (t: number) => [x: number, z: number][]; act?: (o: Scene, t: number, tick: number) => void; rule: (s: Seen) => string | undefined; still?: number };
type Seen = { mid: (n: Shape) => number; most: (n: Shape) => number; least: (n: Shape) => number; /** Highest the corners of the mouth stand over the built face, mm. */ corners: number; /** Lids: middle. */ lids: number; shut: number; /** Degrees between where it looks and its enemy. */ off: number; blinks: number; /** Blinks in twenty seconds that are still natural; the nervous do it too much by design. */ often: number; /** Most a brow or the mouth moves in one tick, from the start on. */ jump: number; kid: boolean };
// The file the game gets, not the older one of the page.
for (const w of who) { const file = `${pixar}/figures/${w}/${w}`; if (existsSync(file + '.glb')) enlist(w, { file: file + '.glb', motion: JSON.parse(readFileSync(file + '.json', 'utf8')).motion }); }
const models = new Map<string, { spec: Spec; rich: boolean; mouth: ReturnType<typeof mouth> }>();
function model(name: string) {
  let m = models.get(name);
  if (!m) {
    const { file } = find(name), raw = readFileSync(file), j = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString()), life = j.scenes[0].extras?.life;
    models.set(name, (m = { spec: life ? JSON.parse(life) : { figure: '', joints: 0, chains: [], blobs: [], solids: [], links: [] }, rich: raw.includes('"bare"'), mouth: mouth(file) }));
  }
  return m;
}
class Double implements Body {
  figure!: Figure; shown!: { life: Life }; still = false;
  constructor(private readonly who: string) {}
  reset(world: World, x: number, z: number, yaw: number, seed: number) {
    const { spec, rich } = model(this.who);
    this.figure = new Figure(load(this.who).s, sheetOf(this.who), world, seed, calm(x, z, yaw));
    this.shown = { life: new Life(this.figure, this.who, spec) };
    this.shown.life.face.rich = rich;
  }
  hold() {} cut() {} jumped() {}
  keep(d = dt) { this.shown.life.tick(d); }
}
/** One figure in the middle, looking along z, and the infected about it, who are only places. */
class Scene {
  readonly list = new Map<number, EntitySnapshot>();
  readonly me: EntitySnapshot; readonly body: Double;
  readonly world = { tick: 0, events: new EventBus<GameEvent>(), entities: { get: (id: number) => this.list.get(id), iterate: () => this.list.values() }, systems: {} } as unknown as SimWorld & { tick: number };
  readonly moves = new Moves<Double>(this.world, new World(), () => 2);
  readonly moods = new Moods(this.world, this.moves.all);
  constructor(readonly name: string, readonly bare = false) {
    const ill = !!sheetOf(name).undead, id = name === 'heroine' ? 1 : 40;
    if (id !== 1) this.add(1, 'player', ill ? 0 : 30, ill ? 6 : 30, { survivor: {} });
    this.me = this.add(id, ill ? 'infected' : 'civilian', 0, 0, name === 'heroine' ? { survivor: {} } : ill ? { infected: { state: 'wander', attackId: 0 } } : { civilian: { state: 'calm' } });
    this.moves.enter(this.me, name, (this.body = new Double(name)));
  }
  add(id: number, faction: string, x: number, z: number, more: object) {
    const e = { id, faction, archetype: '', transform: { x, y: 0.7, z, yaw: -up }, health: { current: 100, max: 100 }, combat: {}, ...more } as unknown as EntitySnapshot;
    this.list.set(id, e);
    return e;
  }
  tick(c: Case) {
    const t = ++this.world.tick * dt;
    if (c.foes) for (const [k, [x, z]] of c.foes(t).entries()) { const { transform: at } = this.list.get(100 + k) ?? this.add(100 + k, 'infected', x, z, { infected: { state: 'chase' } }); at.x = x; at.z = z; }
    c.act?.(this, t, this.world.tick);
    if (!this.bare) this.moods.step();
    this.moves.step(1, [0, 12, 9], 4500, 9);
  }
  /** Where the eyes look against where the nearest enemy's head is, degrees. */
  off() {
    const { figure: f, shown: { life } } = this.body, p = poseOf(f, life), J = (s: string) => f.s.joints.indexOf(s), e = p.place[J('eyeL')], d = qrot([0, 0, 0], p.turn[J('eyeL')], [0, 0, 1]) as number[], w = life.mood?.watch;
    if (!w) return 0;
    const to = w.map((v, k) => v - e[k]);
    return (Math.acos(Math.min(1, to.reduce((s, v, k) => s + v * d[k], 0) / Math.hypot(...to))) * 180) / Math.PI;
  }
}
/** Five who come from in front and the sides up to arm's length. */
const ring = (t: number): [number, number][] => [0.3, -0.5, 0.9, -1.1, 1.4].map((a, k) => { const r = Math.max(1.3 + 0.25 * k, 9 - 2.2 * t); return [Math.sin(a) * r, Math.cos(a) * r]; });
const flees = ({ me }: Scene) => { if (me.civilian) (me.civilian as { state: string }).state = 'flee'; };
const strike = (o: Scene, _t: number, tick: number) => { if (tick > 200 && tick % 45 === 0) o.body.figure.act(tick % 90 ? 'forehand' : 'backhand', 0.25, [0.1, 1.05, 0.95]); };
/** Loses health at two and a half seconds. */
const hurt = ({ me }: Scene, _t: number, tick: number) => { if (tick === 150) me.health.current -= 12; };
const gone = (o: Scene, t: number) => { if (t > 5) for (const e of o.list.values()) if (e.faction === 'infected') e.health.current = 0; };
const bright = (s: Seen) => (s.corners > -0.15 ? `smiles, corners ${s.corners.toFixed(2)} mm` : undefined);
const people: Record<string, Case> = {
  peace: { from: 3, long: 20, still: 1, rule: s => (s.mid('browDown') > 0.7 || s.mid('fear') > 0.2 ? 'not at ease' : s.blinks < 3 || s.blinks > s.often ? `${s.blinks} blinks in 20 s` : undefined) },
  watchful: { from: 3, long: 4, foes: () => [[4, 13]], rule: bright },
  scared: { from: 4.5, long: 4, foes: ring, act: flees, rule: s => bright(s) ?? (s.mid('browUp') < 1.2 || s.mid('fear') < 0.7 ? 'brows not up and together' : s.lids > -0.15 ? 'eyes not wide' : s.off > 25 ? `looks ${s.off.toFixed(0)} deg past them` : undefined) },
  attacks: { from: 5, long: 4, foes: ring, act: strike, rule: s => bright(s) ?? (s.mid('browDown') < 1.4 || s.mid('browUp') > 0.4 ? 'brows not down' : s.lids < -0.12 ? 'eyes torn open' : undefined) },
  hit: { from: 2.58, long: 0.35, foes: ring, act: hurt, still: 0.12, rule: s => bright(s) ?? (s.kid ? (s.mid('sneer') > 0.4 || s.mid('fear') < 0.6 ? 'a child in pain' : undefined) : s.most('sneer') < 0.5 || s.shut < 0.4 || s.most('browDown') < 1.4 || s.most('frown') < 0.6 ? 'no pain in it' : undefined) },
  relief: { from: 5.9, long: 1.5, foes: ring, act: gone, rule: s => bright(s) ?? (s.mid('browDown') > 0.4 || s.mid('browUp') < 0.5 || s.most('open') < 0.3 ? 'no breath let out' : undefined) },
  grief: { from: 1.4, long: 2.5, act: (o, t) => { const e = o.list.get(60) ?? o.add(60, 'civilian', 0.6, 2, { civilian: { state: 'calm' } }); if (t > 0.5) e.health.current = 0; }, rule: s => bright(s) ?? (s.mid('fear') < 0.6 || s.mid('frown') < 0.5 || s.mid('browDown') > 0.5 ? 'not sad' : undefined) },
};
const state = (o: Scene, s: string) => { const b = o.me.infected as unknown as { state: string }; b.state = s; };
const infected: Record<string, Case> = {
  idle: { from: 3, long: 6, act: o => { o.list.get(1)!.transform.z = 30; }, rule: s => (s.mid('bare') > 0.4 ? 'shows its teeth at nothing' : undefined) },
  hungry: { from: 2, long: 3, act: o => state(o, 'chase'), rule: s => (s.mid('browDown') < 0.8 || s.mid('bare') < 0.4 ? 'no hunger' : s.off > 25 ? `looks ${s.off.toFixed(0)} deg past its prey` : undefined) },
  rage: { from: 2, long: 2, act: (o, _t, tick) => { o.list.get(1)!.transform.z = 0.9; state(o, 'attack'); if (tick % 60 === 0) (o.me.infected as unknown as { attackId: number; until: number }).attackId++, ((o.me.infected as unknown as { until: number }).until = tick + 24); }, rule: s => (s.mid('browDown') < 1 || s.most('open') < 0.5 ? 'no rage' : undefined) },
  hit: { from: 2.58, long: 0.35, still: 0.12, act: (o, t, tick) => { state(o, t > 2.5 && t < 3 ? 'stagger' : 'chase'); hurt(o, t, tick); }, rule: s => (s.shut < 0.2 && s.most('open') < 0.2 ? 'no pain in it' : undefined) },
};
function run(name: string, c: Case, bare = false) {
  const o = new Scene(name, bare), { lift } = model(name).mouth, w: number[][] = [], offs: number[] = [];
  let pose: Pose | undefined, before: number[] | undefined, jump = 0, blinks = 0, was = 0;
  for (let k = 0; k * dt < c.from + c.long; k++) {
    o.tick(c);
    const { face } = o.body.shown.life, now = Array.from(face.weight);
    if (before && k > 30) for (const s of ['browUp', 'browDown', 'smile', 'frown', 'fear'] as const) jump = Math.max(jump, Math.abs(now[S[s]] - before[S[s]]));
    before = now;
    if (k * dt < c.from) continue;
    const lid = Math.min(now[0], now[1]); if (lid > 0.7 && was <= 0.7) blinks++; was = lid;
    w.push(now); offs.push(o.off());
    if (!pose && k * dt >= c.from + (c.still ?? 0.5 * c.long) && (lid < 0.5 || c.still !== undefined)) pose = poseOf(o.body.figure, o.body.shown.life);
  }
  const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1], all = (s: Shape) => w.map(v => v[S[s]]);
  // (`open` moves the jaw and with it the corners; pressed lips take their width from `smile`.)
  const corners = Math.max(...w.map(v => lift.reduce((t, y, i) => t + (i === S.open || i < 4 ? 0 : y * v[i]), 0))) * 1000;
  const seen: Seen = { mid: s => mid(all(s)), most: s => Math.max(...all(s)), least: s => Math.min(...all(s)), corners, lids: mid(w.map(v => Math.min(v[0], v[1]))), shut: Math.max(...w.map(v => Math.min(v[0], v[1]))), off: mid(offs), blinks, often: o.body.shown.life.face.p.every < 2.5 ? 30 : 22, jump, kid: !!sheetOf(name).unharmed };
  return { wrong: c.rule(seen), seen, pose: pose!, yaw: o.body.figure.intent.yaw };
}
let bad = 0;
const say = (ok: boolean, text: string) => { if (!ok) bad++; console.warn((ok ? 'ok   ' : 'FAIL ') + text); }, temp = '/Users/wesner/Workspace/mi-pixar/step5/faces/tmp', rows: Parameters<typeof sheet>[2] = [];
for (const name of who) {
  load(name);
  const cases = sheetOf(name).undead ? infected : people, close: (typeof rows)[number] = [], far: typeof close = [];
  let portrait: Portrait | undefined;
  if (out) mkdirSync(temp, { recursive: true }), (portrait = new Portrait(find(name).file, temp));
  for (const [title, c] of Object.entries(cases)) {
    // Children strike nobody.
    if (title === 'attacks' && sheetOf(name).unharmed) continue;
    const { wrong, seen: s, pose } = run(name, c);
    // Only a blow may pull a face about at once.
    const soft = s.jump < (title === 'hit' ? 0.7 : 0.35);
    say(!wrong && soft, `${name} ${title}: ${wrong ?? (soft ? 'fits' : 'jumps')} (brows up ${s.mid('browUp').toFixed(2)} down ${s.mid('browDown').toFixed(2)}, corners ${s.corners.toFixed(2)} mm, lids ${s.lids.toFixed(2)}, open ${s.mid('open').toFixed(2)}, ${s.off.toFixed(0)} deg off, step ${s.jump.toFixed(2)})`);
    if (!portrait) continue;
    const big = load(name).s.height / 1.45;
    close.push({ img: portrait.draw(pose, { azimuth: 0.45, elevation: 0.08, tall: 0.46 * big, w: 260, h: 260 }), w: 260, h: 260, label: `${name} ${title}` });
    // As large as she stands at the game's usual distance, 300 pixels.
    far.push({ img: portrait.draw(pose, { azimuth: 0.6, elevation: 0.72, tall: (load(name).s.height * 260) / 330, w: 260, h: 260, lift: -0.12 }), w: 260, h: 260, label: '' });
  }
  if (out) rows.push(close, far);
}
// The faces before there were moods have to fail: she smiled with five of them about her.
if (who.includes('heroine')) for (const title of ['scared', 'watchful']) { const { wrong } = run('heroine', people[title], true); say(!!wrong, `without moods heroine ${title} is found out: ${wrong}`); }
if (out) sheet(out, temp, rows);
console.warn(bad ? `${bad} FAILED` : 'all well');
process.exitCode = bad ? 1 : 0;
