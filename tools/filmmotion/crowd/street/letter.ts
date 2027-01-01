// The game's bodies as numbers, for the worker: only what the moves ask for (moves.ts).
import { club } from './neighbours';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { neutral, responses } from '../../core/bearing';
import { facing } from './given';
import type { Assault } from './attacks';
import { peace, type Mood } from '../../life/moods';
import { doings, type Rest } from '../../core/repose';

/** Words of the game, the same numbers on both sides; new ones travel with the picture that first has them. */
export class Words {
  readonly all: string[] = [];
  private readonly at = new Map<string, number>();
  sent = 0;
  number(w: string | undefined) {
    if (w === undefined) return -1;
    let n = this.at.get(w);
    if (n === undefined) { this.at.set(w, (n = this.all.length)); this.all.push(w); }
    return n;
  }
  /** What the other side does not know yet. */
  news() { const w = this.all.slice(this.sent); this.sent = this.all.length; return w; }
}
/** Numbers for one body. */
const resting = 27;
export const size = 70 + resting + responses.length;
const number = (x: number | undefined | null) => (x === undefined || x === null ? NaN : x), flag = (x: unknown) => +!!x;
/** Of a mood, in this order; then the place it looks at. */
const feels = ['fear', 'resolve', 'pain', 'grief', 'relief', 'guard', 'cower', 'hunger', 'rage', 'anger', 'slow', 'lurk', 'focus', 'hides', 'gesture'] as const;
export function write(e: EntitySnapshot, d: Float64Array, n: number, words: Words, mood?: Mood, says?: Assault, rest?: Rest) {
  const { transform: t, infected: i, civilian: c, survivor, escort, infectionRise, knockbackSlide: s } = e, a = c?.ally, x = i?.specialAttack, r = e.combat?.reaction, end = n + size;
  d[n++] = e.id; d[n++] = flag(e.hidden); d[n++] = e.attachedTo === undefined ? NaN : t.y; d[n++] = t.x; d[n++] = t.z; d[n++] = facing(e); d[n++] = e.health.current; d[n++] = flag(e.corpse);
  d[n++] = words.number(e.body?.missing.join('|'));
  d[n++] = flag(i?.special === 'grab'); d[n++] = words.number(i?.state); d[n++] = number(i?.attackId); d[n++] = number(i?.until);
  d[n++] = words.number(x?.move); d[n++] = words.number(x?.stage); d[n++] = number(x?.startTick); d[n++] = number(x?.activeTick);
  d[n++] = words.number(c?.state); d[n++] = number(c?.until); d[n++] = number(c?.knockedUntil);
  d[n++] = words.number(a?.role); d[n++] = words.number(a?.weapon ?? club(e)); d[n++] = flag(a?.gun); d[n++] = number(a?.targetId); d[n++] = number((a ?? e.mind)?.strikeTarget); d[n++] = number((a ?? e.mind)?.strikeAt); d[n++] = flag(a?.baton); d[n++] = number(a?.hits); d[n++] = number(a?.reloadUntil);
  d[n++] = number(survivor?.knockdown?.until); d[n++] = number(escort?.knockedUntil); d[n++] = number(infectionRise?.until);
  d[n++] = flag(r); d[n++] = flag(r?.heavy); d[n++] = number(r?.started); d[n++] = number(r?.until); d[n++] = number(r?.downS);
  d[n++] = number(s?.x); d[n++] = number(s?.z);
  d[n++] = words.number(c?.story?.clip); d[n++] = number(c?.story?.start);
  d[n++] = number(says?.on); d[n++] = words.number(says?.move); d[n++] = number(says?.count); d[n++] = number(says?.side); d[n++] = number(says?.ended); d[n++] = number(says?.last); d[n++] = number(says?.reach); d[n++] = number(says?.pace); d[n++] = number(says?.held); d[n++] = flag(says?.blocked);
  d[n++] = rest ? doings.indexOf(rest.does) : -1; d[n++] = number(rest?.turn); d[n++] = number(rest?.said);
  for (const k of natures) d[n++] = number(rest?.nature[k]);
  for (let k = 0; k < 3; k++) { d[n + k] = number(rest?.place?.[k]); d[n + 3 + k] = number(rest?.seat?.[k]); }
  n += 9;
  d[n - 3] = number(rest?.thing); d[n - 2] = number(rest?.lift);
  for (let k = 0; k < 6; k++) d[n - 1 + k] = number(rest?.grips?.[k]);
  d[n + 5] = number(rest?.rise); d[n + 6] = number(rest?.shut); d[n + 7] = number(rest?.pace); d[n + 8] = number(rest?.voice); d[n + 9] = number(rest?.bow);
  n += 10;
  d[n++] = flag(mood);
  for (const k of feels) d[n++] = number(mood?.[k]);
  for (let k = 0; k < 3; k++) d[n++] = number(mood?.watch?.[k]);
  for (const key of responses) d[n++] = number(mood?.bearing?.[key]);
  return end;
}
const maybe = (x: number) => (Number.isNaN(x) ? undefined : x);
/** The body again, with just these of its fields. */
export function read(d: Float64Array, n: number, words: string[], into?: EntitySnapshot): EntitySnapshot {
  const word = () => words[d[n++]] as never, num = () => maybe(d[n++]) as never, yes = () => !!d[n++];
  const e = (into ?? {}) as Record<string, unknown>;
  e.id = d[n++]; e.hidden = yes(); const y = num(); e.attachedTo = y === undefined ? undefined : 1; e.transform = { y, x: d[n++], z: d[n++], yaw: d[n++] }; e.health = { current: d[n++] }; e.corpse = yes() || undefined;
  const missing = word() as string | undefined;
  e.body = missing === undefined ? undefined : { missing: missing ? missing.split('|') : [] };
  const low = yes(), state = word(), attackId = num(), until = num(), move = word(), stage = word(), startTick = num(), activeTick = num();
  e.infected = state === undefined ? undefined : { state, attackId, until, special: low ? 'grab' : undefined, specialAttack: move === undefined ? undefined : { move, stage, startTick, activeTick } };
  const does = word(), then = num(), knocked = num(), role = word();
  const ally = { role, weapon: word(), gun: yes(), targetId: num(), strikeTarget: num(), strikeAt: num(), baton: yes(), hits: num(), reloadUntil: num() };
  e.civilian = does === undefined ? undefined : { state: does, until: then, knockedUntil: knocked, ally: role === undefined ? undefined : ally };
  // A resident who strikes: whom and when, and with what.
  e.mind = role === undefined && ally.strikeAt !== undefined ? { strikeAt: ally.strikeAt, strikeTarget: ally.strikeTarget } : undefined;
  e.appearance = ally.weapon !== undefined ? { handProp: ally.weapon } : undefined;
  const her = num() as number | undefined, led = num() as number | undefined, risen = num() as number | undefined;
  e.survivor = her === undefined ? undefined : { knockdown: { until: her } }; e.escort = led === undefined ? undefined : { knockedUntil: led }; e.infectionRise = risen === undefined ? undefined : { until: risen };
  const reacts = yes(), r = { heavy: yes(), started: num(), until: num(), downS: num() };
  e.combat = { reaction: reacts ? r : undefined };
  const x = num(), z = num();
  e.knockbackSlide = x === undefined ? undefined : { x, z };
  const clip = word(), start = num();
  if (e.civilian) (e.civilian as Record<string, unknown>).story = clip === undefined ? undefined : { clip, start };
  const on = num() as number | undefined, says = { move: word(), count: num(), side: num(), ended: num(), last: num(), reach: num(), pace: num(), held: num(), blocked: yes() };
  e.assault = on === undefined ? undefined : { on, ...says };
  return e as unknown as EntitySnapshot;
}
/** What the letter says of its attack (assault.ts). */
export const assaulted = (e: EntitySnapshot) => (e as { assault?: Assault }).assault;
const natures = ['courage', 'temper', 'company', 'wits', 'expression'] as const;
/** What the body at `n` does at rest. */
export function restOf(d: Float64Array, n: number, into?: Rest): Rest | undefined {
  let at = n + size - responses.length - feels.length - 4 - resting;
  if (d[at] < 0) return;
  const r = into ?? ({ nature: {} } as Rest), three = (k: number) => (Number.isNaN(d[k]) ? undefined : [d[k], d[k + 1], d[k + 2]]);
  r.does = doings[d[at++]]; r.turn = d[at++]; r.said = d[at++];
  for (const k of natures) r.nature[k] = d[at++];
  r.place = three(at); r.seat = three(at + 3); r.thing = Number.isNaN(d[at + 6]) ? undefined : d[at + 6]; r.lift = Number.isNaN(d[at + 7]) ? undefined : d[at + 7];
  r.grips = Number.isNaN(d[at + 8]) && Number.isNaN(d[at + 11]) ? undefined : Array.from(d.subarray(at + 8, at + 14)); r.rise = Number.isNaN(d[at + 14]) ? undefined : d[at + 14]; r.shut = Number.isNaN(d[at + 15]) ? undefined : d[at + 15];
  r.pace = maybe(d[at + 16]); r.voice = maybe(d[at + 17]); r.bow = maybe(d[at + 18]);
  return r;
}
/** The mood that travelled with the body at `n`. */
export function moodOf(d: Float64Array, n: number, into?: Mood): Mood | undefined {
  const at = n + size - responses.length - feels.length - 4;
  if (!d[at]) return;
  const m = into ?? peace(), look = at + 1 + feels.length;
  feels.forEach((k, i) => (m[k] = d[at + 1 + i]));
  if (Number.isNaN(m.anger)) m.anger = m.slow = m.lurk = m.focus = m.hides = undefined;
  m.watch = Number.isNaN(d[look]) ? undefined : [d[look], d[look + 1], d[look + 2]];
  if (Number.isNaN(d[look + 3])) m.bearing = undefined;
  else {
    const b = m.bearing ??= neutral();
    for (let k = 0; k < responses.length; k++) b[responses[k]] = d[look + 3 + k];
  }
  return m;
}
