// Who does what while a group stands and waits, and who answers whom. Each has a turn of its own, by its number in the game: something small for a few seconds
// (core/waiting.ts), then it stands as it is used to. Only the picture knows of it: nobody leaves the place the game has him at.
import { wrap } from '../../core/math';
import type { Doing } from '../../core/repose';
import { waits, type Wait } from '../../core/waiting';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import type { Character } from '../../../../src/sim/character/character';
import type { Mood } from '../../life/moods';

const up = Math.PI / 2, mixed = (a: number, b: number) => { const x = Math.sin((a % 9973) * 57.31 + (b % 9973) * 113.7) * 31415.927; return x - Math.floor(x); };
/** Somebody who has nothing to do. `armed`: both hands are on a gun. */
export type Idler = { e: EntitySnapshot; nature: Character; child: boolean; armed: boolean; /** One hand is on a stick or a shield. */ holds: boolean; /** It has a telephone in it, and goes on with that. */ calls: boolean; /** On a bench, a chair, in a bus. */ sits?: boolean; mood?: Mood };
type Act = Wait | 'glance' | 'talk' | 'listen';
/** Two who talk: the ticks at which the other one goes on. */
type Chat = { of: [number, number]; ends: number[] };
type Plan = {
  who: Idler; seen: number; x: number; z: number; yaw: number;
  does?: Act; from: number; until: number; n: number; /** The last two things it did. */ before: string[];
  /** How far it has turned to whom it talks to. */ turned: number;
  chat?: Chat; /** Whom it looks at, or the place. */ mate?: number; spot?: number[];
};
/** What is asked of the figure in this tick. */
export type Turn = { does: Doing; turn: number; since: number; mate?: number; spot?: number[]; yaw?: number };
/** Beside whom an arm has no room: only things done before the own body. */
const tight = 0.85, near = 3.4;
const twoHands = new Set<Act>(['rub', 'stretch', 'glove', 'crouch', 'strap', 'wrap', 'warm', 'bury', 'comfort']);
const slim = new Set<Act>(['watch', 'rub', 'glove', 'glance', 'strap', 'follow', 'listen']);
/** How much somebody of this nature likes it. */
const likes = (c: Character): [Act, number][] => [
  ['watch', 0.35 + 0.9 * c.temper], ['look', 0.3 + 0.9 * c.wits], ['rub', 1.5 * (1 - c.courage) - 0.2], ['stretch', 0.25 + 0.7 * c.courage], ['unbend', 0.5], ['brow', 0.55],
  ['glove', 0.3 + 0.5 * c.wits], ['crouch', 0.5], ['glance', 1.6 * (1 - c.courage) - 0.45], ['point', 0.25 + 0.7 * c.wits], ['beckon', 0.7 * c.company], ['talk', 0.3 + 2.2 * c.company],
];
const crew: [Act, number][] = [['strap', 1.5], ['helmet', 1.1], ['survey', 1.5], ['beckon', 0.7]];
/** And a child: quiet things. What it does with its feet it does anyway (core/habit.ts). */
const small: [Act, number][] = [['look', 0.6], ['glove', 0.8], ['stretch', 0.5]];

/** On a seat, where nobody bumps into the next one: the elbows stay in. */
const seated = (c: Character): [Act, number][] => [
  ['wrap', 0.35 + 0.7 * (1 - c.courage)], ['warm', 0.55], ['hark', 0.3 + 0.7 * c.wits], ['bury', 1.1 * (1 - c.courage) - 0.15], ['comfort', 0.2 + 1.1 * c.company], ['watch', 0.1 + 0.6 * c.temper], ['brow', 0.3], ['talk', 0.4 + 2 * c.company],
];
const perched: [Act, number][] = [['swing', 1], ['nestle', 0.9], ['hark', 0.6]];

export class Waits {
  private readonly plans = new Map<number, Plan>();
  private now = 0;
  /** For the check: everybody does what the first one does, and nobody anything. */
  same = false; off = false;
  /** Before anybody is asked. Whoever was not asked in the last tick does something else now. */
  begin(tick: number) {
    if (tick < this.now) this.plans.clear();
    this.now = tick;
    if (tick % 300 === 0) for (const [id, p] of this.plans) if (tick - p.seen > 60) this.plans.delete(id);
  }
  /** What this one does; nothing: it only stands there. */
  of(who: Idler): Turn | undefined {
    if (this.off) return;
    const { now } = this, { e, mood: m } = who, t = e.transform;
    if (this.same) return { does: (who.sits ? (['watch', 'wrap', 'warm', 'brow'] as const) : (['watch', 'stretch', 'unbend', 'brow'] as const))[Math.floor(now / 300) % 4], turn: 0, since: now - (now % 300) };
    let p = this.plans.get(e.id);
    if (!p) this.plans.set(e.id, (p = { who, seen: -99, x: t.x, z: t.z, yaw: t.yaw, from: 0, until: 0, n: Math.floor(97 * mixed(e.id, 1)), turned: 0, before: [] }));
    // Just come, on its way, turned round or uneasy: it has its mind on that, and starts anew later.
    const fresh = now - p.seen > 20, away = Math.hypot(t.x - p.x, t.z - p.z) > 0.04 || Math.abs(wrap(t.yaw - p.yaw)) > 0.35, uneasy = !!m && (!!m.watch || m.guard > 0.35 || m.fear > 0.3);
    p.who = who; p.seen = now;
    // Whoever came here to sit settles first; those who sat there when the level began have done so.
    const since = e.civilian?.activityStarted ?? 0;
    if (who.sits && since > 30 && now - since < 540) { this.end(p, 40 + 60 * mixed(e.id, 5)); return; }
    if (fresh || away || uneasy) {
      p.x = t.x; p.z = t.z; p.yaw = t.yaw; p.turned = 0;
      this.end(p, 40 + 200 * mixed(e.id, now % 997));
      return;
    }
    if (now >= p.until) { if (p.does) this.end(p, (70 + 170 * mixed(e.id, p.n + 7)) * (1.25 - 0.55 * who.nature.expression)); else this.choose(p); }
    const turn = this.told(p), at = p.mate !== undefined && turn && !who.armed && !who.sits ? this.plans.get(p.mate)?.who.e.transform : undefined;
    // Towards whom it talks to, no farther than it can without giving up its place, and slowly.
    const to = at ? Math.max(-0.75, Math.min(0.75, this.turnTo(p, at.x, at.z) * 0.8)) : 0;
    p.turned += Math.max(-0.024, Math.min(0.024, to - p.turned));
    if (Math.abs(p.turned) < 0.01) return turn;
    return { ...(turn ?? { does: 'stand', turn: p.n, since: now }), yaw: t.yaw + p.turned };
  }
  private told(p: Plan): Turn | undefined {
    if (!p.does || this.now < p.from) return;
    const { e } = p.who, turn: Turn = { does: p.does, turn: p.n, since: p.from, mate: p.mate, spot: p.spot };
    const { chat } = p;
    if (chat) {
      const other = this.plans.get(p.mate!);
      if (other?.chat !== chat || this.now - other.seen > 5) { this.end(p, 60); return; }
      const k = chat.ends.findIndex(at => this.now < at), n = k < 0 ? chat.ends.length - 1 : k;
      turn.does = chat.of[n % 2] === e.id ? 'talk' : 'listen'; turn.turn = p.n + n; turn.since = n ? chat.ends[n - 1] : p.from;
    }
    if (p.who.armed) turn.does = 'stand';
    return turn;
  }
  private end(p: Plan, rest: number) {
    if (p.does) p.before = [p.before[1] ?? '', p.does];
    p.does = p.chat = p.mate = p.spot = undefined; p.from = p.until = this.now + Math.round(rest); p.n = (p.n + 1) % 9973;
  }
  private start(p: Plan, does: Act, late = 0, seconds: number = does in waits ? waits[does as Wait] : 3) {
    if (p.does && this.now >= p.from) this.end(p, 0);
    p.does = does; p.from = this.now + Math.round(late); p.until = p.from + Math.round(seconds * 60); p.n = (p.n + 1) % 9973;
  }
  /** How far it has to turn to a place, to the left above 0. */
  private turnTo(p: Plan, x: number, z: number) { const { x: a, z: b } = p.who.e.transform; return wrap(Math.atan2(x - a, z - b) - up - p.yaw); }
  private choose(p: Plan) {
    const { e, nature, child, armed, holds, calls, sits } = p.who, { x, z, y } = e.transform, id = e.id, luck = (k: number) => mixed(id + 31 * k, p.n);
    // Who stands about it, the nearest first.
    const by: { o: Plan; far: number }[] = [];
    for (const o of this.plans.values()) if (o !== p && this.now - o.seen < 5) { const far = Math.hypot(o.who.e.transform.x - x, o.who.e.transform.z - z); if (far < 6) by.push({ o, far }); }
    by.sort((a, b) => a.far - b.far || a.o.who.e.id - b.o.who.e.id);
    const free = (o: Plan) => !o.does && !o.who.armed && !o.who.child && !o.who.calls, sees = (a: Plan, b: Plan, most: number) => Math.abs(this.turnTo(a, b.who.e.transform.x, b.who.e.transform.z)) < most;
    if (armed) {
      // Eyes and head are free: at the others by turns, and at the street between them.
      const mate = by.find(({ o, far }) => far > 0.6 && far < 5 && sees(p, o, 1.2) && p.before[1] !== 'listen');
      this.start(p, mate ? 'listen' : 'follow', 0, 1.4 + 1.6 * luck(1));
      if (mate) p.mate = mate.o.who.e.id; else p.spot = this.spot(p, (luck(2) - 0.5) * 2, y);
      return;
    }
    const role = e.civilian?.ally?.role === 'firefighter', close = by.some(b => b.far < tight), list = child ? (sits ? perched : small) : sits ? seated(nature) : role ? [...likes(nature).map(([a, w]): [Act, number] => [a, w * 0.6]), ...crew] : likes(nature), good: [Act, number][] = [];
    for (const [act, w] of list) {
      // Never what one beside it does, or has just done, nor what it did itself before.
      if (w <= 0 || p.before.includes(act) || (close && !sits && !slim.has(act)) || (holds && twoHands.has(act)) || (calls && act === 'talk') || by.some(({ o, far }) => far < near && act !== 'talk' && (o.does === act || (o.before[1] === act && this.now - o.from < 60)))) continue;
      good.push([act, w * (0.4 + 1.2 * mixed(id, act.length * 7 + act.charCodeAt(0)))]);
    }
    let left = luck(3) * good.reduce((s, g) => s + g[1], 0), act = good.at(-1)?.[0];
    for (const [a, w] of good) if ((left -= w) < 0) { act = a; break; }
    if (act === 'talk') {
      const mate = by.find(({ o, far }) => free(o) && far > 0.45 && far < 2.8 && sees(p, o, 1.75) && sees(o, p, 1.75));
      if (mate) return this.talk(p, mate.o, luck);
      act = undefined;
    }
    if (act === 'comfort' || act === 'nestle') {
      // Whoever sits right beside it and does nothing just now.
      const mate = by.find(({ o, far }) => o.who.sits && far < 0.95 && Math.abs(this.turnTo(p, o.who.e.transform.x, o.who.e.transform.z)) > 0.9 && (act === 'comfort' ? !o.does && !o.who.armed : !o.who.child));
      if (!mate) act = undefined;
      else {
        this.start(p, act); p.mate = mate.o.who.e.id;
        if (act === 'comfort') { this.start(mate.o, 'heed', 25); mate.o.mate = id; }
        return;
      }
    }
    if (act === 'beckon') {
      const mate = by.find(({ o, far }) => free(o) && far > 1.4 && sees(p, o, 1) && sees(o, p, 1.9));
      if (!mate) act = undefined;
      else { this.start(p, act); p.mate = mate.o.who.e.id; this.start(mate.o, 'listen', 30, 2.6); mate.o.mate = id; return; }
    }
    if (act === 'point') {
      // Where nobody stands in the way of the arm.
      const way = [4, 5, 6, 7].map(k => (luck(k) - 0.5) * 2).find(a => !by.some(({ o, far }) => far < 1.6 && Math.abs(wrap(this.turnTo(p, o.who.e.transform.x, o.who.e.transform.z) - a)) < 0.7));
      if (way === undefined) act = undefined;
      else {
        const spot = this.spot(p, way, y);
        this.start(p, act); p.spot = spot;
        for (const { o } of by.filter(b => free(b.o) && b.far < near && Math.abs(this.turnTo(b.o, spot[0], spot[2])) < 1.7).slice(0, 2)) { this.start(o, 'follow', 24 + 30 * mixed(o.who.e.id, p.n)); o.spot = spot; }
        return;
      }
    }
    if (!act) return this.end(p, 40 + 60 * luck(8));
    this.start(p, act);
  }
  /** Two or three sentences each, by turns. */
  private talk(p: Plan, o: Plan, luck: (k: number) => number) {
    const a = p.who.e.id, b = o.who.e.id, chat: Chat = { of: [a, b], ends: [] }, n = 3 + Math.floor(3 * luck(9));
    this.start(p, 'talk'); this.start(o, 'listen');
    let at = this.now;
    for (let k = 0; k < n; k++) chat.ends.push((at += Math.round(100 + 130 * luck(10 + k))));
    for (const [q, mate] of [[p, b], [o, a]] as const) { q.chat = chat; q.mate = mate; q.until = at; }
  }
  /** A place some way off, about as high as somebody's head there. */
  private spot(p: Plan, way: number, y: number) {
    const { x, z } = p.who.e.transform, a = p.yaw + up + way, far = 9;
    return [x + far * Math.sin(a), y + 0.4 + 1.2 * mixed(p.who.e.id, p.n + 3), z + far * Math.cos(a)];
  }
}
