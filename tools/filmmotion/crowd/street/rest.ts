// What the people of the street do at rest, read from the game once a tick on the page: who chats with whom and whose turn it is, who sits where, which part a
// scene gives somebody. The film figure plays it itself (core/repose.ts). Nothing here goes back into the game.
import { onVehicleStep, vehicleDoors } from '../../../../src/data/vehicleDoors';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import { deferred } from '../../../../src/presentation/deferred';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import type { RoutineProps } from '../../../../src/render/npc/RoutineProps';
import { emotionField } from '../../../../src/render/characters/emotion/field';
import { bubbleSpeaker, speakingNpc } from '../../../../src/render/npc/talkingNpc';
import { characterOf } from '../../../../src/sim/character/character';
import { sitHipHeight } from '../../../../src/sim/district/seats';
import { type Doing, type Rest, things } from '../../core/repose';
import { type One, spared } from './moves';
import { B, type Skeleton } from '../../core/skeleton';
import { deep } from '../../core/surface';
import { startled } from './startled';
import { column } from './column';
import { club } from './neighbours';
import { type Turn, Waits } from './waits';

const blocked = new WeakMap<Skeleton, boolean>();
/** A boom in front of the lips stands clear of the face on one side. Compare at mouth height, below glasses and above a strap. */
export function mouthBlocked(s: Skeleton) {
  const known = blocked.get(s);
  if (known !== undefined) return known;
  const r = s.radius[B.head], face = { s, at: new Float64Array(48), turn: new Float64Array(64) };
  face.turn[4 * B.head + 3] = 1;
  const front = (side: number) => {
    const p = [side * 0.18 * r, 0.36 * r, 1.6 * r];
    while (p[2] > 0.5 * r && deep(face, B.head, p) < 0) p[2] -= 0.002;
    return p[2];
  };
  const obstruction = Math.abs(front(1) - front(-1)) > 0.2 * r;
  blocked.set(s, obstruction);
  return obstruction;
}

/** The parts of the game's scenes, by the crowd's clip. */
const parts: Record<string, Doing | undefined> = {
  'npc-gesture': 'talk', 'npc-glance': 'glance', 'npc-look-around': 'glance', 'npc-plead': 'plead', 'npc-bang': 'bang', 'npc-press': 'press', 'npc-hug': 'hug', 'npc-give': 'give', 'npc-sign': 'sign', 'npc-wave': 'wave',
  'npc-sit': 'stand', 'npc-sit-down': 'stand', 'npc-stand-up': 'stand', idle: 'stand', 'npc-carry': 'stand', 'npc-walk': 'stand', shamble: 'stand', 'death-side': 'lie',
};
/** Whether the film figure has a move for this part. */
export const played = (e: EntitySnapshot) => { const clip = e.civilian?.story?.clip; return clip === undefined || parts[clip] !== undefined; };
/** What a part does to the face: fear, grief, resolve. */
const faces: Partial<Record<Doing, [number, number, number]>> = { bang: [0.85, 0, 0], plead: [0.6, 0.6, 0], hug: [0.35, 0.75, 0], press: [0.25, 0, 0.9] };
/** And what somebody does who waits: worried, sure of it, or glad of the company. */
const miens: Partial<Record<Doing, [fear: number, grief: number, resolve: number, relief: number]>> = { wrap: [0.2, 0.25, 0, 0], heed: [0, 0.6, 0, 0.1], hark: [0.35, 0, 0.1, 0], bury: [0.1, 0.8, 0, 0], comfort: [0, 0.15, 0, 0.45], nestle: [0, 0.1, 0, 0.35], swing: [0, 0, 0, 0.4], rub: [0.22, 0.3, 0, 0], glance: [0.45, 0, 0, 0], look: [0, 0, 0.35, 0], point: [0, 0, 0.4, 0], survey: [0, 0, 0.45, 0], helmet: [0, 0, 0.3, 0], stretch: [0, 0, 0, 0.5], unbend: [0, 0.3, 0, 0], brow: [0, 0, 0, 0.55] };
/** The seat's top under the hip joint of the crowd's sitter. */
const sunk = 0.12;
/** The bed's top under the middle of the crowd's body that lies. */
const lain = 0.7;
const mixed = (a: number, b: number) => { const x = Math.sin((a % 9973) * 91.7 + (b % 9973) * 47.3) * 24634.6345; return x - Math.floor(x); };
/** So much further up than the middle of a cot are the hips of whoever lies on it: the head is on the pillow, the feet are on the cot. */
const pillow = 0.22;
/** On the step of a car, getting in or out, for the half second until its door hides him; or on foot on his way through the door; or flung out of it in a crash, through the air. */
export const boards = (e: EntitySnapshot) => !e.hidden && (/^npc-(sit-down|stand-up)$/.test(e.civilian?.story?.clip ?? '') || onVehicleStep(e) || (e.passengerOf !== undefined && !!e.emerging));
export class Rests {
  private readonly own = new Map<number, Rest>();
  private readonly spots = new Map<number, number[]>();
  private tick = -1;
  readonly waits = new Waits();
  /** `land`: how high the ground is. */
  constructor(private readonly world: SimWorld, private readonly drawn: ReadonlyMap<number, One>, private readonly land: (x: number, z: number) => number, private readonly props: () => RoutineProps | undefined) {}
  /** Every tick, after the moods: whoever has no enemy to look at looks at whom he talks to. */
  step() {
    const { tick } = this.world;
    if (tick === this.tick) return;
    this.tick = tick;
    this.waits.begin(tick);
    // Who stands together: everybody of a chat faces the same place.
    const circles = new Map<string, EntitySnapshot[]>(), props = this.props();
    for (const { e } of this.drawn.values()) {
      const key = circle(e);
      const round = key ? circles.get(key) : undefined;
      if (round) round.push(e); else if (key) circles.set(key, [e]);
    }
    for (const o of this.drawn.values()) {
      const rest = (o.rest = this.of(o, circles, props));
      if (!rest) this.own.delete(o.e.id);
    }
    if (tick % 600 === 0) for (const id of this.own.keys()) if (!this.drawn.has(id)) { this.own.delete(id); this.spots.delete(id); }
  }
  private of(o: One, circles: Map<string, EntitySnapshot[]>, props?: RoutineProps): Rest | undefined {
    const { e } = o, c = e.civilian, a = c?.ally, now = this.world.tick;
    if (!c || e.infected || e.id === 1 || (e.hidden && !deferred(e)) || e.corpse || e.health.current <= 0 || (e.passengerOf !== undefined && !boards(e)) || !(c.state === 'calm' || c.state === 'alarmed')) return;
    // Whoever makes up his mind about the infected has no part in any of this.
    if (e.mind && c.state !== 'calm' && now - (e.feelings?.at ?? -99) < 30) return;
    // A fight is over with the first foot on the step.
    if (a && !boards(e) && (a.targetId || (a.strikeAt ?? 0) > now)) return;
    const step = c.schedule?.[c.scheduleStep ?? 0], pose = props?.stagedPoses.get(e.id), moves = props?.stagedMotions.get(e.id), clip = props?.idleClips.get(e.id) ?? c.story?.clip, part = clip === undefined ? undefined : parts[clip];
    const speaks = speakingNpc(this.world, e.id) || bubbleSpeaker(this.world, e.id), alarmed = c.state === 'alarmed';
    // Who cowers in the game's words holds himself or looks about; to crouch is his fear's doing (moods.ts).
    let does: Doing = part ?? (clip === 'npc-cower' && mixed(e.id, 11) < 0.35 ? 'hug' : alarmed || clip === 'npc-cower' ? 'glance' : 'stand'), turn = c.story?.start ?? c.activityStarted ?? 0, since = turn, to: EntitySnapshot | undefined;
    if (speaks && !alarmed) {
      // A line of the story, to her: a new sentence every few seconds.
      const long = 190 + 70 * mixed(e.id, 3);
      turn = Math.floor(now / long); since = turn * long; to = this.world.entities.get(1);
      if (does === 'stand' || does === 'glance') does = 'talk';
    } else if (!part && !alarmed) {
      const key = circle(e), all = key ? circles.get(key)! : props?.conversationParticipants.has(e.id) ? [...props.conversationParticipants].map(id => this.drawn.get(id)?.e).filter(x => !!x && Math.hypot(x.transform.x - e.transform.x, x.transform.z - e.transform.z) < 4) as EntitySnapshot[] : [];
      if (all.length > 1) {
        // One speaks at a time, for two to six seconds; now and then two sentences in a row.
        const group = Math.min(...all.map(x => x.id)), at = this.turn(group, now), speaker = all[Math.floor(mixed(group, at.n) * all.length)];
        turn = at.n; since = at.from;
        does = speaker === e ? 'talk' : 'listen';
        to = speaker === e ? all.filter(x => x !== e)[Math.floor(mixed(group, at.n + 50) * (all.length - 1))] : speaker;
      } else if (key) { does = 'talk'; ({ n: turn, from: since } = this.turn(e.id, now)); if (mixed(e.id, turn) < 0.45) does = 'listen'; }
    }
    const r = this.own.get(e.id) ?? { does, turn, said: 0, nature: { ...characterOf(e) } };
    this.own.set(e.id, r);
    this.holds(r, e, o.d.figure.s, step?.prop, props);
    // Nobody to talk to and no part in a scene: it waits as people do, with the hand that is free. Whoever has something in both, or was put there by a scene, looks about.
    const seat = step?.seat, off = seat && !pose && Math.hypot(e.transform.x - step.target.x, e.transform.z - step.target.z) > 0.75, down = step?.activity === 'sit' && !!c.activityUntil && !off;
    const has = r.thing === undefined ? undefined : things[r.thing];
    const idle: Turn | undefined = does === 'stand' && clip === undefined && !c.story && !alarmed && !moves && has !== 'watering-can' && (step?.activity !== 'sit' || (down && !pose)) && !boards(e)
      ? this.waits.of({ e, nature: r.nature, child: c.adult === false || spared(o), armed: !!o.gun || !!a?.gun || !!club(e) || has === 'parcel' || !!pose, sits: down, holds: !!has || !!o.d.figure.sheet.carries, calls: has === 'phone', mood: o.mood }) : undefined;
    if (idle) { ({ does, turn, since } = idle); if (idle.mate) to = this.world.entities.get(idle.mate); }
    r.does = does; r.turn = turn % 100003; r.said = Math.max(0, now - since) / 60;
    // A sentence is taken up, not begun in the middle, by whoever has just been seen.
    r.seat = r.place = undefined;
    if (step?.activity === 'sit' && !seat && !pose && c.activityUntil && !alarmed) {
      // On whatever is there: the crowd sits at this height everywhere.
      r.seat = [e.transform.x, this.land(e.transform.x, e.transform.z) + sitHipHeight - sunk, e.transform.z];
      r.place = [e.transform.x, e.transform.z, e.transform.yaw];
    }
    const lies = does === 'lie' && pose;
    const sits = lies ? true : pose ? /sit/.test(clip ?? '') || (seat && step.activity === 'sit') : seat && !off && !!c.activityUntil && step.activity === 'sit' && !alarmed;
    if (sits) {
      const yaw = (lies ? pose!.yaw - Math.PI / 2 : pose?.yaw) ?? (step!.facing ? Math.atan2(seat!.z - step!.facing.z, step!.facing.x - seat!.x) : e.transform.yaw), up = lies ? pillow : 0;
      const x = (pose?.x ?? seat!.x) - up * Math.cos(yaw), z = (pose?.z ?? seat!.z) + up * Math.sin(yaw);
      r.seat = [x, (pose ? pose.y : this.land(e.transform.x, e.transform.z) + (step!.seatLift ?? 0) + sitHipHeight) - (lies ? lain : sunk), z];
      r.place = [x, z, yaw];
    } else if (pose) r.place = [pose.x, pose.z, pose.yaw];
    else if (moves) r.place = [moves.x, moves.z, moves.yaw];
    else if (idle?.yaw !== undefined) r.place = [e.transform.x, e.transform.z, idle.yaw];
    r.rise = boards(e) ? Math.max(0, e.transform.y - 0.7 - this.land(e.transform.x, e.transform.z)) : undefined;
    // Those with steps of their own (src/data/vehicleDoors.ts) have no one sill.
    const car = r.rise && e.passengerOf !== undefined ? this.world.systems.vehicles?.cars.get(e.passengerOf) : undefined;
    r.sill = car && !vehicleDoors[car.entity.archetype] && !c.walkOut ? car.physics.def.stepHeight : undefined;
    // Through the door on his own feet he walks as anywhere else.
    if (r.rise !== undefined && !onVehicleStep(e)) r.place = [e.transform.x, e.transform.z, e.transform.yaw];
    this.face(o, does);
    r.grips = pose?.bracedWrists ? [...pose.bracedWrists.L, ...pose.bracedWrists.R] : undefined;
    if (does === 'comfort' && idle?.mate !== undefined) r.grips = this.shoulder(e, idle.mate, r.place);
    if (pose?.waveAt !== undefined && now - pose.waveAt >= 0 && now - pose.waveAt < 44) r.does = 'wave';
    const m = o.mood, mien = idle && miens[does];
    if (m && mien) { m.fear = Math.max(m.fear, mien[0]); m.grief = Math.max(m.grief, mien[1]); m.resolve = Math.max(m.resolve, mien[2]); m.relief = Math.max(m.relief, mien[3]); }
    if (m && idle?.spot && !m.watch) m.watch = idle.spot;
    if (to && o.mood && !o.mood.watch && o.mood.guard < 0.5 && Math.hypot(to.transform.x - e.transform.x, to.transform.z - e.transform.z) < 7) {
      let spot = this.spots.get(e.id);
      if (!spot) this.spots.set(e.id, (spot = [0, 0, 0]));
      const X = this.drawn.get(to.id)?.d.figure.body.X, t = to.transform, near = X && Math.hypot(X[9] - t.x, X[11] - t.z) < 1.2;
      // Whoever speaks looks away while he thinks; whoever listens does so less.
      const away = does === 'talk' && r.said % 3.4 > 2.5;
      spot[0] = near ? X[9] : t.x; spot[1] = near ? X[10] : t.y + 0.55; spot[2] = near ? X[11] : t.z;
      if (away) { const s = mixed(e.id, Math.floor(r.said / 3.4)) < 0.5 ? 1 : -1; spot[0] += s * 1.1 * Math.sin(e.transform.yaw); spot[2] += s * 1.1 * Math.cos(e.transform.yaw); spot[1] -= 0.25; }
      o.mood.watch = spot;
    }
    if (props?.alarm && !pose && !speaks && !a && !boards(e)) startled(o, r, props.alarm);
    r.pace = undefined;
    r.voice = emotionField(this.world).voices.get(e.id);
    if (!pose && !moves && !r.grips && !boards(e)) {
      const mate = column(this.world, this.drawn, o, r);
      if (mate) {
        const { x, z, yaw } = e.transform, t = mate.transform;
        r.grips = this.shoulder(e, mate.id, [x, z, yaw], [t.x, t.z, t.yaw]);
      }
    }
    return r;
  }
  private readonly pats = new Map<number, number[]>();
  /** The outside of the nearer shoulder, half way up, of whoever sits beside it, for the hand on that side. */
  private shoulder(e: EntitySnapshot, id: number, own?: number[], walking?: number[]) {
    const f = this.drawn.get(id)?.d.figure, at = walking ?? this.own.get(id)?.place;
    if (!f || !at || !own) return;
    const { s, body: { X } } = f, [ax, ay, az] = s.offset[B.arm[0]], com = s.com[B.chest], a = at[2] + Math.PI / 2, sn = Math.sin(a), cs = Math.cos(a), b = own[2] + Math.PI / 2;
    // Whose left the other one is at.
    const mine = (at[0] - own[0]) * Math.cos(b) - (at[1] - own[1]) * Math.sin(b) > 0, sg = (own[0] - at[0]) * cs - (own[1] - at[1]) * sn > 0 ? 1 : -1;
    let g = this.pats.get(e.id);
    if (!g) this.pats.set(e.id, (g = new Array(6)));
    const n = mine ? 0 : 3, round = s.radius[B.arm[0]] + 0.02, x = sg * (Math.abs(ax) + 0.88 * round) - com[0], z = az - com[2];
    g.fill(NaN);
    g[n] = X[6] + x * cs + z * sn; g[n + 1] = X[7] + ay - com[1] + 0.56 * round; g[n + 2] = X[8] - x * sn + z * cs;
    return g;
  }
  /** The part gives the face as well: who beats against a door is afraid for his life, who holds one shut strains; nobody smiles in either. */
  private face(o: One, does: Doing) {
    const m = o.mood, [fear, grief, resolve] = faces[does] ?? [];
    if (!m || fear === undefined) return;
    m.fear = Math.max(m.fear, fear); m.grief = Math.max(m.grief, grief!); m.resolve = Math.max(m.resolve, resolve!); m.guard = Math.max(m.guard, 1); m.relief = 0;
  }
  /** What it has in the hand, and how far that is up: a drinker takes a sip every eight seconds, a gardener tips the can as long as it waters. */
  private holds(r: Rest, e: EntitySnapshot, s: Skeleton, prop: string | undefined, props?: RoutineProps) {
    const c = e.civilian!, now = this.world.tick, name = (c.story ? c.story.prop : prop) ?? props?.preferred.get(e.id) ?? e.appearance?.handProp ?? undefined, i = things.indexOf(name as never);
    // On duty the hands are free: a cup, a bag or a telephone only where the scene itself gives it.
    r.thing = i < 0 || c.state !== 'calm' || (idle.has(name!) && onDuty(e) && name !== (c.story ? c.story.prop : prop)) ? undefined : i;
    r.lift = undefined;
    if (things[i] === 'coffee' && !mouthBlocked(s)) { const t = (now / 60 + (props?.benchTime ?? 0) + e.id * 1.7) % 8; r.lift = t > 5.4 ? Math.sin(Math.PI * Math.min(1, (t - 5.4) / 2.5)) ** 1.2 : 0; }
    const step = c.schedule?.[c.scheduleStep ?? 0];
    if (things[i] === 'watering-can') r.lift = step?.activity === 'water' && step.facing && c.activityUntil ? Math.min(1, Math.max(0, (now - (c.activityStarted ?? 0) - 20) / 30)) : 0;
  }
  /** Whose turn: the same for all of a circle, whenever it is asked. Eight turns of uneven length fill 28 seconds. */
  private turn(group: number, now: number) {
    const long = 28 * 60, at = now + Math.floor(mixed(group, 1) * long), round = Math.floor(at / long);
    let from = round * long, n = 0;
    for (; n < 7; n++) { const next = round * long + ((n + 0.25 + 0.75 * mixed(group, round * 8 + n)) / 8) * long; if (next > at) break; from = next; }
    return { n: round * 8 + n, from: from - Math.floor(mixed(group, 1) * long) };
  }
}
const idle = new Set<string>(['coffee', 'bag', 'phone']);
/** Fire brigade, police and army, by what they are in the game or by the uniform they wear. */
const onDuty = ({ civilian: c }: EntitySnapshot) => (!!c?.ally && c.ally.role !== 'civilian') || /firefighter|police|guard|soldier/.test(c?.model ?? '');
/** The place round which somebody chats; only whoever has come to it. */
function circle(e: EntitySnapshot) {
  const c = e.civilian, s = c?.schedule?.[c.scheduleStep ?? 0];
  if (c?.state !== 'calm' || c.story || !s || s.activity !== 'chat' || !c.activityUntil) return;
  if (!s.facing || Math.hypot(s.target.x - e.transform.x, s.target.z - e.transform.z) > 1) return 'own' + e.id;
  return `${Math.round(s.facing.x * 2)} ${Math.round(s.facing.z * 2)}`;
}
