// What the figures of the street do, tick by tick: the game's bodies in, moves of the film's figures out. It draws nothing and knows no renderer, so it runs on
// the page as well as in a worker (moves.worker.ts), and does the same to the bit in both.
import { getUpS } from '../../../../src/data/motionTimings';
import { infectedTraits } from '../../../../src/data/infected';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { meleeChains } from '../../../../src/data/meleeCombos';
import { drawnSurface, meeting } from './meeting';
import type { EntryStep } from '../../core/boxing';
import { catalog } from '../../../../src/data/actions/catalog';
import { answer, approach, surface, zone, type Impact } from './contact';
import { eyes, facing } from './given';
import { club, Neighbour } from './neighbours';
import { Settle } from './settle';
import { Signs } from './signs';
import { ease, wrap } from '../../core/math';
import type { Figure } from '../../core/figure';
import { B } from '../../core/skeleton';
import type { World } from '../../core/world';
import type { Life } from '../../life/life';
import { falter } from './column';
import type { Mood } from '../../life/moods';
import type { Rest } from '../../core/repose';
import { away, need, steps, stride } from '../../need';
import type { Limb } from '../../page/limbs';
import { Attack, type Assault, type Prey, preyOf } from './attacks';
import { Gunner, gunOf, type Hands, Striker, strikes, type Holder } from './guns';

/** What is moved: the doll of the page, or its double in the worker. */
export interface Body extends Holder {
  readonly shown: { readonly life: Life };
  readonly gore?: { dry(): void };
  still: boolean;
  reset(world: World, x: number, z: number, yaw: number, seed: number): void;
  cut(limb: Limb, fly?: boolean): void;
  keep(dt?: number): void;
  /** Put somewhere else: nothing in between. */
  jumped(): void;
}
/** The game, as far as it is asked. */
export type Game = { readonly tick: number; readonly entities: { get(id: number): EntitySnapshot | undefined; iterate?(): Iterable<EntitySnapshot> } };
export type One<D extends Body = Body> = { d: D; seated?: boolean; hitAt?: number; /** The player's. */ hands?: Pick<Hands, 'step' | 'attack'>; signs?: Signs; who: string; e: EntitySnapshot; x: number; z: number; off: [number, number]; yaw: number; state: string; down: boolean; /** The knockdown it is in: when that was first seen, and when the game ends it. */ knock: { from: number; until: number }; from: [number, number]; /** Stands outside the picture: rests until it comes near its edge. */ out: boolean; /** Ticks since a dead one last moved. */ still: number; /** Ticks it takes at once, and how many of them have gone since. */ by: number; phase: number; /** How many ticks its last step took, and whether a step is due that waits. */ span: number; late: boolean; /** Limbs the game has taken off so far. */ cuts: string; /** A dead one that came into reach: still being laid down, not shown yet. */ laid: number; /** The special blow under way, by the tick it began, and when it lands. */ special?: number; lands: number; /** Put somewhere else in this tick: no way in between. */ moved?: boolean; /** The blow or bite under way, and the last one that was. */ blow?: Attack; blows: number; /** Fights with a gun. */ gun?: Gunner; stick?: Striker; /** Has a gun in hand. */ armed: boolean; /** Ticks done before the picture, for a shot. */ ahead: number; /** Ticks of the game it has gone along with but not walked: pictures come too slowly. */ lag: number; /** What it feels (moods.ts). */ mood?: Mood; /** What it does at rest (rest.ts), and where that is. */ rest?: Rest; settle?: Settle; /** Strikes for another resident. */ neighbour?: Neighbour };
const step = 1 / 60, up = Math.PI / 2;
/** Ticks between two pictures that the legs can still make up for. */
const gap = 20;
/** Metres the hip of a living body may be from where the game has it, whatever it does (apart.js checks for half a metre). */
const apart = 0.36;
/** The blow by which a heavy one shows what the game has him do; it lands when the game's does. */
const heavyMoves: Record<string, 'slam' | 'throw' | 'shove'> = {
  'alpha.ground-slam': 'slam', 'alpha.roar': 'slam', 'alpha.grab-human': 'slam', 'alpha.pounce': 'slam',
  'alpha.grab-throw': 'throw', 'alpha.living-missile': 'throw', 'alpha.barrage': 'throw', 'alpha.shield-bash': 'shove', 'alpha.charge': 'shove',
};

/** Nobody strikes them, and they strike nobody: children, and those who look like one. */
export const spared = (o: One) => o.d.figure.sheet.unharmed || /^(mia|trial-woman)\b/.test(o.who);

export class Moves<D extends Body = Body> {
  readonly all = new Map<number, One<D>>();
  entry?: EntryStep;
  sweepSteps?: EntryStep[];
  private sweepStart = -1;
  private landed?: Impact;
  impact(hit: Impact) {
    const o = this.all.get(hit.targetId);
    if (o) {
      if (!o.e.infected || o.d.figure.sheet.unharmed) return;
      if (this.mine(o)) answer(o.d.figure, hit);
      o.hitAt = hit.tick;
    } else {
      // While the cast streams, CrowdView still owns the victim and its
      // flinch. Keep the confirmed hit for her side of the exchange.
      if (this.world.entities.get(1)?.survivor?.attack?.actionId !== 'weapon.fists') return;
      const e = this.world.entities.get(hit.targetId);
      if (!e?.infected || e.hidden || e.infected.legLost || !infectedTraits(e.archetype)?.regular) return;
    }
    if (this.landed?.tick !== hit.tick) this.landed = hit;
  }
  /** The page also sees escorts still drawn by the game. A worker only
   * needs its local cast for the rifles carried by allies. */
  private among(o: One<D>) {
    const { x, y, z } = o.e.transform, yaw = o.d.figure.intent.yaw;
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    // Include the end of the courier's level bat and the space taken by a helmet.
    const reach = o.hands ? 1.6 : 1.45;
    const close = (e: EntitySnapshot) => {
      if (e.id === o.e.id || e.hidden || !(e.civilian || e.escort || e.id === 1) || e.infected || !(e.health?.current > 0)) return false;
      const t = e.transform, dx = t.x - x, dz = t.z - z;
      return dx * dx + dz * dz < reach * reach && Math.abs(t.y - y) < 0.85 && dx * sn + dz * cs > -0.35;
    };
    const people = o.hands && this.world.entities.iterate?.();
    if (people) {
      for (const e of people) if (close(e)) return true;
    } else {
      for (const p of this.all.values()) if (!p.out && close(p.e)) return true;
    }
    return false;
  }
  /** Predict only during wind-up. The event names the actual victim, even for a late hit. */
  private contact(f: Figure, e: EntitySnapshot, now: number) {
    const a = e.survivor?.attack;
    if (!a || catalog[a.actionId]?.category !== 'melee') return;
    const hit = this.landed, i = f.intent;
    const landed = hit && hit.tick >= a.activeAt && hit.tick > this.tick && hit.tick <= now;
    if (now >= a.recoveryAt && !landed) return;
    let foe = hit && landed ? this.all.get(hit.targetId) : undefined;
    if (landed && !foe && hit && a.actionId === 'weapon.fists') {
      const target = this.world.entities.get(hit.targetId);
      if (!target?.infected) return;
      // A regular standing body has its origin at the hips. Aim at the
      // near side of its capsule until the actual skin can take over.
      const { x, y, z } = target.transform, dx = x - i.x, dz = z - i.z;
      const inset = Math.min(0.5, (target.combat?.radius ?? 0.35) / (Math.hypot(dx, dz) || 1));
      const part = zone(hit.beat);
      return [x - inset * dx, y + (part === B.head ? 0.57 : part === B.shin[0] ? -0.4 : 0.1), z - inset * dz];
    }
    // Keep some elbow bend in reserve for the last correction at full reach.
    const armedReach = 0.72 + (f.weapon?.hit[0] ?? 0.6) * (f.weapon?.scale ?? 1) * f.sheet.tool;
    const sweep = a.style === 'roundhouse' && catalog[a.actionId]?.roundhouse;
    if (sweep && this.sweepStart !== a.started) {
      // A sweep meets the nearest few in angular order. Each distant
      // opponent has the whole wind-up to take its own step into the arc.
      this.sweepStart = a.started;
      const radius = (o: One<D>) => Math.hypot(o.e.transform.x - i.x, o.e.transform.z - i.z);
      const near = [...this.all.values()].filter(o => o.e.infected && !o.out && !o.e.hidden && o.e.health.current > 0 && radius(o) <= sweep.radius);
      near.sort((a, b) => radius(a) - radius(b) || a.e.id - b.e.id);
      this.sweepSteps = [];
      for (const o of near.slice(0, sweep.maxTargets)) {
        const dx = o.e.transform.x - i.x, dz = o.e.transform.z - i.z;
        const arc = (Math.atan2(dx, dz) - e.transform.yaw - up + 4 * Math.PI) % (2 * Math.PI);
        const tick = a.activeAt + Math.floor(arc / (2 * Math.PI) * (a.recoveryAt - a.activeAt));
        const step = approach(o.e.id, o.d.figure, 'sweep', a.started, tick, dx, dz, armedReach);
        if (step) this.sweepSteps.push(step);
      }
    }
    if (a.style === 'roundhouse' && now >= a.activeAt && !foe) {
      // Combat.sweep advances from the aim through a full turn. Between
      // victims carry the edge through the middle of this tick's arc.
      const angle = e.transform.yaw + up + 2 * Math.PI * (now - a.activeAt + 0.5) / (a.recoveryAt - a.activeAt);
      return [i.x + Math.sin(angle) * 1.3, f.skin.hip[1] + 0.22, i.z + Math.cos(angle) * 1.3];
    }
    if (!foe) {
      const facing = e.transform.yaw + up;
      let best = 2.6;
      for (const o of this.all.values()) {
        if (!o.e.infected || o.out || o.d.figure.dead || o.d.figure.sheet.unharmed) continue;
        const x = o.e.transform.x - i.x, z = o.e.transform.z - i.z, d = Math.hypot(x, z);
        if (d < best && x * Math.sin(facing) + z * Math.cos(facing) > 0.65 * d) { best = d; foe = o; }
      }
    }
    if (!foe) return;
    const beat = a.style === 'roundhouse' ? 'sweep' : meleeChains[a.actionId]?.[a.combo] ?? '', other = foe.d.figure;
    // The shin of a crawling victim trails behind both shoulders, below the boot.
    const low = other.mode === 'crawl', part = zone(beat);
    const b = low && part === B.shin[0] ? B.chest : part;
    const dx = foe.e.transform.x - i.x, dz = foe.e.transform.z - i.z, yaw = Math.atan2(dx, dz);
    const bare = a.actionId === 'weapon.fists' || a.actionId === 'weapon.kick';
    const reach = bare ? beat === 'knee' ? 0.64 : b === B.head ? 0.79 : 0.95 : armedReach;
    if ((now <= a.activeAt || (low && landed)) && (this.entry?.start !== a.started || this.entry.id !== foe.e.id))
      this.entry = approach(foe.e.id, other, beat, a.started, a.activeAt, dx, dz, reach, bare);
    // A long one-handed blade extends beyond the mark used for the wrist.
    const tip = b === B.chest && f.weapon?.blade && f.weapon.extent ? (f.weapon.extent[0] - f.weapon.hit[0]) * f.weapon.scale : 0;
    const room = bare ? b === B.head ? 0.094 : b === B.belly ? 0.005 : 0.13 : 0.061 + Math.max(0, tip) * 0.5;
    // The other body on the page already shows a portion of the step.
    // On contact follow its clothes instead of adding the step again.
    const drawn = landed && !this.mine(foe);
    const at = (drawn ? drawnSurface : surface)(other, b, Math.sin(yaw), Math.cos(yaw), room);
    // The worker may still be showing the beginning of his step. Aim at its end.
    const step = this.entry;
    if (!drawn && !low && step?.id === foe.e.id && step.start === a.started) {
      at[0] += step.dx + foe.e.transform.x - other.body.X[0];
      at[2] += step.dz + foe.e.transform.z - other.body.X[2];
      at[1] -= Math.hypot(step.dx, step.dz) ** 2 * 0.55 / other.gait.leg;
      if (b === B.head || b === B.chest) {
        const d = step.lean * (at[1] - other.skin.hip[1]);
        at[0] -= d * Math.sin(yaw); at[2] -= d * Math.cos(yaw);
      }
    }
    // A wide arc needs the upper shoulder, not the underside of the chest.
    if (low && !bare && b === B.chest) {
      const high = sweep ? ease(armedReach, armedReach + 0.6, Math.hypot(dx, dz)) : 0;
      at[1] += other.s.radius[b] * (0.45 + high * 0.5);
    }
    if (!bare && b === B.shin[0]) at[1] += other.s.shin * 0.35;
    return at;
  }
  /** Milliseconds by what a figure does. */
  readonly by: Record<string, number> = {};
  readonly count: Record<string, number> = {};
  readonly cost = { cut: 0, life: 0 };
  /** Whether the last picture had two ticks. */
  double = false;
  /** Whether many who move are large in the picture. */
  private dense = false;
  /** And how many those were. */
  large = 0;
  private tick = -1;
  /** Ticks the game is ahead of what has been done here: a few are made up for in the next pictures. */
  private behind = 0;
  /** `sees`: 0 for whom not even the shadow falls into the last picture, 1 for whom only that does, 2 for whom one sees. */
  constructor(private readonly world: Game, private readonly ground: World, private readonly sees: (at: ArrayLike<number>, height: number) => number) {}
  /** Whom this one moves; the others only stand in the list. */
  mine: (o: One<D>) => boolean = () => true;
  /** Puts the solids near whoever does not stand into the ground, for its own tick only, and takes them out again. The street has none; the game sets it. */
  solids?: (o: One<D>, on: boolean) => void;
  /** What the game says of somebody's attack: assault.ts on the page, the letter in the worker. */
  asks: (e: EntitySnapshot) => Assault | undefined = () => undefined;
  /** Whoever is struck or held, as it will be drawn: as last, and on by a tick of its way. */
  prey: (id: number) => Prey | undefined = id => {
    const o = this.all.get(id), f = o?.d.figure;
    if (!f?.skin || spared(o!)) return;
    const p = preyOf(f), at = p.at as Float64Array;
    if (f.mode === 'up') for (let k = 0; k < at.length; k += 3) { at[k] += f.intent.vx * step; at[k + 2] += f.intent.vz * step; }
    return p;
  };
  /**
   * Blows and bites: each one is the game's, on her skin in the tick in which the game lets it land. Gives the heading for as long as it lasts.
   */
  private attack(o: One<D>, state: string, now: number): number | undefined {
    const { d: { figure: f }, e } = o, b = e.infected, says = this.asks(e), bites = state === 'bite', key = bites ? -(says?.held || 1) : (b?.attackId ?? -1), on = state === 'attack' || bites;
    if (!b || spared(o) || (f.mode !== 'up' && f.mode !== 'crawl')) return void (o.blow = undefined);
    if (on && says && key !== o.blows && (says.move === 'howl' || says.move === 'shriek')) {
      o.blows = key;
      f.act('roar', Math.max(0.1, (b.until - now) / 60));
    }
    const prey = says && this.prey(says.on), t = e.transform;
    // The next one may begin in the tick in which the last one lands.
    const last = o.blow && !o.blow.landed && o.blow.id !== key && o.blow.due <= 2;
    if (on && says && prey && !last && key !== o.blows && !b.specialAttack) {
      o.blows = key;
      o.blow = new Attack(f, key, e.id, says, bites ? says.held : b.until, now, bites);
    }
    const { blow } = o;
    if (!blow || !(prey ?? blow.prey)) return;
    const heading = blow.step(now, t, prey ?? blow.prey, blow.id === key ? says : undefined, on && blow.id === key, (x, z) => this.room(o, x, z));
    if (blow.done || heading === undefined) o.blow = undefined;
    return heading;
  }
  /** How far somebody may step out of its place along a way before it stands on another one's feet. The way to whom it strikes is clear in the game, walls and all. */
  private room(o: One<D>, x: number, z: number) {
    let free = 1;
    const t = o.e.transform, wide = o.d.figure.s.height * 0.2;
    for (const p of this.all.values()) {
      if (p === o || p.out || p.d.figure.mode !== 'up') continue;
      const dx = p.e.transform.x - t.x, dz = p.e.transform.z - t.z, along = dx * x + dz * z, side = Math.abs(dx * z - dz * x), need = wide + 0.16;
      if (along > 0.05 && along < 1.4 && side < need) free = Math.min(free, Math.max(0, along - Math.sqrt(need * need - side * side)));
    }
    return free;
  }
  /** Also who will rise again later: until then the game shows a corpse. And the victims a level is dressed with, who have their full health. */
  dead(e: EntitySnapshot) { return !!e.corpse || this.gone(e); }
  private gone(e: EntitySnapshot) { return e.health.current <= 0 || e.infected?.state === 'dead' || (e.civilian?.state === 'finished' && !e.infected); }
  lying(o: One<D>) {
    const { e } = o;
    if (this.gone(e)) return true;
    if (e.id === 1 && eyes.stage?.downed && e.survivor?.animation === 'knockdown' && !e.survivor.scriptedClip) return true;
    const now = this.world.tick;
    return this.knocked(o) > now || ((e.civilian?.state === 'down' || e.civilian?.state === 'grabbed') && this.downUntil(e) > now);
  }
  /** The tick from which on the game has it back on its feet. */
  private downUntil(e: EntitySnapshot) {
    const r = e.combat?.reaction;
    return Math.max(this.knock(e), r?.heavy ? r.until : 0, e.infectionRise?.until ?? 0, e.civilian?.state === 'rising' ? e.civilian.until : 0);
  }
  private knock(e: EntitySnapshot) { return Math.max(e.civilian?.knockedUntil ?? 0, e.escort?.knockedUntil ?? 0, e.survivor?.knockdown?.until ?? 0); }
  /**
   * When it begins to get up, so that it stands when the game lets it go: as early as in the game, and where the game has less
   * time than a fall and a way up take, halfway. However short, every knockdown is a fall.
   */
  private knocked(o: One<D>) {
    const { e, knock: k } = o, now = this.world.tick, until = this.knock(e), r = e.combat?.reaction, whole = Math.ceil(60 * getUpS) + 1;
    if (until !== k.until) { k.from = until > now && k.until > now ? k.from : now; k.until = until; }
    const half = (from: number, to: number, falls: number) => from + Math.min(falls, Math.round((to - from) / 2));
    return Math.max(
      until > now ? Math.max(half(k.from, until, 39), until - whole) : 0,
      r?.heavy && r.until > now ? half(r.started, r.until, 42 + Math.round(60 * (r.downS ?? 0))) : 0,
      (e.infectionRise?.until ?? 0) - whole, e.civilian?.state === 'rising' ? e.civilian.until - whole : 0);
  }
  /** How high above the street a car carries whoever holds on to it or stands on its roof. The body moves as on the ground and is only drawn there. */
  carried({ attachedTo, transform: t }: EntitySnapshot) { return attachedTo === undefined ? 0 : Math.max(0, t.y - 0.7 - this.ground.land(t.x, t.z)); }
  /** Whole and on its feet where the game has it; here nobody falls for one lost leg. */
  private stand(d: D, { transform, id }: EntitySnapshot, t: { x: number; z: number; yaw: number } = transform) {
    d.reset(this.ground, t.x, t.z, t.yaw + up, id);
    d.figure.hops = true;
  }
  /** The film has cut: whoever stands and was still turning to where the game has it facing has done so meanwhile. */
  faceAnew() {
    for (const o of this.all.values()) {
      // Of her the worker knows no more than where her joints are.
      const staged = o.hands && eyes.stage?.facingYaw !== undefined ? eyes.stage : undefined;
      if (!this.mine(o) || (o.hands && !staged) || o.blow) continue;
      if (o.rest) {
        // Whom a scene has given another place is there by now, and does not walk to it through the new picture.
        const { place, seat } = o.rest;
        if (place && !seat && !o.hands && Math.hypot(place[0] - o.d.figure.intent.x, place[1] - o.d.figure.intent.z) > 1) {
          const [x, z, yaw] = place;
          this.stand(o.d, o.e, { x, z, yaw });
          Object.assign(o, { x, z, off: [0, 0], settle: undefined, moved: true, by: -1 });
        }
        continue;
      }
      const { d, e } = o, f = d.figure;
      if (f.mode !== 'up' || f.actor.name || this.lying(o)) continue;
      const yaw = staged?.facingYaw ?? facing(e), step = staged?.exchange?.step;
      if (Math.abs(wrap(yaw + up - f.gait.heading)) < 0.35) continue;
      const x = e.transform.x + (step?.x ?? 0), z = e.transform.z + (step?.z ?? 0);
      this.stand(d, e, staged && { x, z, yaw });
      if (staged) Object.assign(o, { x, z, yaw });
      o.off = [0, 0]; o.moved = true;
    }
  }
  /** One more in the list, as it stands in the game. */
  static one<D extends Body>(e: EntitySnapshot, who: string, d: D): One<D> {
    const { x, z, yaw } = e.transform;
    return { d, who, e, x, z, off: [0, 0], yaw, state: '', down: false, knock: { from: 0, until: 0 }, from: [x, z], blows: e.infected?.attackId ?? -1, out: false, still: 0, by: 0, phase: 0, span: 0, late: false, cuts: '', laid: 0, lands: 0, armed: false, ahead: 0, lag: 0 };
  }
  enter(e: EntitySnapshot, who: string, d: D, hands?: One['hands']) {
    // The player may stand elsewhere in the picture than in the game: before the door she got out of.
    const mark = hands && eyes.courier?.car;
    this.stand(d, e, mark || undefined);
    const o = Moves.one(e, who, d);
    if (mark) { o.x = mark.x; o.z = mark.z; }
    // Who comes into view with a blow still to land begins it at once.
    if (e.infected?.state === 'attack' && e.infected.until - this.world.tick > 6) o.blows = NaN;
    this.all.set(e.id, o);
    o.hands = hands;
    this.arm(o);
    if (!this.dead(e)) this.lose(o, false);
    else {
      const a = e.id * 2.4;
      o.down = true;
      d.figure.die(Math.sin(a) * 0.4, Math.cos(a) * 0.4);
      this.lose(o, false);
      o.laid = 300;
    }
    return o;
  }
  /** Lays down who came into reach dead, for so many milliseconds. */
  lay(ms: number) {
    const end = performance.now() + ms;
    for (const o of this.all.values()) {
      if (!o.laid || !this.mine(o)) continue;
      const { figure: f } = o.d;
      f.far = true;
      while (o.laid > 40 && !f.body.asleep) {
        const by = stride(f);
        f.leash(o.e.transform.x, o.e.transform.z, apart);
        f.body.substeps = steps(f, by);
        this.solids?.(o, true);
        f.tick(by * step);
        this.solids?.(o, false);
        o.laid -= by;
        if (performance.now() > end) return;
      }
      o.laid = Math.min(40, Math.max(1, o.laid));
      while (o.laid) if (o.d.keep(), !--o.laid) break; else if (performance.now() > end) return;
      if (performance.now() > end) return;
    }
  }
  /** Takes off what the game has taken off since. A hand goes with half its forearm: there is no cut at the wrist. */
  private lose(o: One<D>, fly = true) {
    // A cure keeps the actor id and the old infected body record. Never cut the new living civilian with those old wounds.
    if (o.e.civilian && !o.e.infected && !this.dead(o.e)) return;
    const lost = o.e.body?.missing ?? [], now = lost.join();
    if (now === o.cuts) return;
    o.cuts = now;
    // The head last, so that the same losses always come in the same order.
    for (const part of [...lost].sort((a, b) => +(a === 'head') - +(b === 'head') || (a < b ? -1 : 1))) { const a = performance.now(); o.d.cut(part.replace('hand', 'foreArm') as Limb, fly); this.cost.cut = Math.max(this.cost.cut, performance.now() - a); }
    o.d.gore?.dry();
    o.d.still = false;
    o.still = 0;
  }
  /** Its gun, also for whoever gets one only later. */
  private arm(o: One<D>) {
    const gun = o.gun ? undefined : gunOf(o.e);
    if (gun) { o.armed = true; o.gun = new Gunner(o.d, gun); o.stick = gun === 'pistol' && o.e.civilian!.ally!.role === 'officer' ? new Striker(o.d) : undefined; }
    else if (!o.stick && strikes(o.e)) o.stick = new Striker(o.d, strikes(o.e));
  }
  /** The middle of whom somebody fires at, as drawn here. */
  private aim(e: EntitySnapshot, id = e.civilian!.ally!.targetId) {
    const to = id ? this.world.entities.get(id) : undefined, f = this.all.get(id)?.d.figure, { X } = f?.body ?? { X: undefined };
    if (!to || to.hidden) return;
    return X ? [X[B.chest * 3], X[B.chest * 3 + 1], X[B.chest * 3 + 2]] : [to.transform.x, this.ground.land(to.transform.x, to.transform.z) + 1.2, to.transform.z];
  }
  /**
   * A shot leaves in the tick the game is in: whoever fires does that tick before the picture, up and on the target. So flash, tracer and
   * shell begin at the barrel as the next picture shows it; the barrel of the last one is up to 25 cm away.
   */
  fires(o: One<D>) {
    const f = o.d.figure, n = this.world.tick - this.tick - o.ahead;
    if (n < 1 || n > 2 || f.mode !== 'up' || !this.mine(o)) return;
    this.act(o, n);
    f.hold?.now();
    f.body.substeps = steps(f, 1);
    for (let k = 0; k < n; k++) { f.tick(step); o.d.keep(step); }
    o.by = o.span = 1; o.phase = 0; o.late = false;
    o.ahead += n;
  }
  /** Whoever sits or stands at the mark of a scene is there and not where the game's body waits; nothing: where the game has it. */
  private settle(o: One<D>, ticks: number) {
    if (o.hands) {
      // She stands where she is put. In the first tick of a shot she is in the middle of what she does.
      const { figure } = o.d, fresh = !!o.rest && !figure.repose?.rest;
      figure.calm(o.rest);
      if (fresh) figure.repose?.now();
      return;
    }
    if (o.e.infected || (!o.rest && !o.settle)) return;
    const t = o.e.transform, at = (o.settle ??= new Settle()).step(o.d.figure, { x: t.x, z: t.z, yaw: facing(o.e) }, o.rest, ticks * step, (x, z, yaw) => {
      o.d.reset(this.ground, x, z, yaw + up, o.e.id);
      o.d.figure.hops = true; o.x = x; o.z = z; o.off = [0, 0];
      return o.d.figure;
    });
    return at;
  }
  private away(e: EntitySnapshot, id?: number) {
    const t = id ? this.world.entities.get(id)?.transform : undefined;
    return t ? Math.hypot(t.x - e.transform.x, t.z - e.transform.z) : 0;
  }
  /** Flung out of a car, through the air faster than any legs go: it is where the game has it, and no step of its own. */
  private flies(o: One<D>, ticks: number) {
    const { d, e, rest } = o, { x, z } = e.transform;
    if (d.figure.mode !== 'up' || !rest?.rise || !rest.place || Math.hypot(x - o.x, z - o.z) < 0.12 * ticks) return false;
    this.stand(d, e);
    d.figure.calm(rest);
    d.figure.repose!.now();
    d.figure.tick(step); d.keep(step);
    o.x = x; o.z = z; o.off = [0, 0]; o.settle = undefined;
    return true;
  }
  private crawlStep(f: Figure, now: number) {
    if (!f.entry) return;
    const i = f.intent;
    const { start, tick, dx, dz } = f.entry.step;
    // Keep a forward pull through the displayed hit. Recoil from a
    // close weapon starts as soon as the arms have pushed back.
    const pull = dx * Math.sin(i.yaw) + dz * Math.cos(i.yaw) > 0;
    const u = ease(start - 1, tick, now) * (1 - ease(tick + (pull ? 2 : 0), tick + 12, now));
    i.x += u * dx; i.z += u * dz;
  }
  private carryAmong(o: One<D>, ticks: number) {
    const f = o.d.figure;
    const park = !f.actor.name && (f.weapon?.kind === 'two' || f.weapon?.kind === 'one' || f.hold) && this.among(o);
    const delta = ticks * step * 4;
    f.gait.tuck = park ? Math.min(1, f.gait.tuck + delta) : Math.max(0, f.gait.tuck - delta);
  }
  /** One tick of a figure: where the game has it, what it does there. */
  private act(o: One<D>, ticks: number) {
    const entry = this.sweepSteps?.find(s => s.id === o.e.id && s.start >= (this.entry?.start ?? -1) && this.world.tick < s.tick + 12) ?? this.entry;
    o.d.figure.entry = entry?.id === o.e.id && this.world.tick < entry.tick + 12 ? { step: entry, now: this.world.tick } : undefined;
    if (this.flies(o, ticks)) return;
    const { d, e } = o, calm = this.settle(o, ticks), f = d.figure, i = f.intent, stage = o.hands && eyes.stage, offset = stage?.exchange?.step;
    const mark = o.hands && eyes.courier?.car;
    const t = mark ?? (stage ? { x: e.transform.x + (offset?.x ?? 0), z: e.transform.z + (offset?.z ?? 0), yaw: stage.facingYaw ?? e.transform.yaw } : calm ?? e.transform), turned = o.hands || calm ? t.yaw : facing(e);
    const now = this.world.tick;
    let vx = ((t.x - o.x) * 60) / ticks, vz = ((t.z - o.z) * 60) / ticks;
    const way = Math.hypot(t.x - o.x, t.z - o.z);
    // Set down somewhere else by the game, as a dead one is that rises where somebody stands: there it is, at once.
    if (f.mode !== 'up' && way > 0.15) { f.carry(t.x - o.x, t.z - o.z); o.moved = true; o.by = -1; }
    o.x = t.x; o.z = t.z;
    if (f.mode === 'up' && way > ticks) return void (this.stand(d, e), (o.off = [0, 0]));
    const lying = this.lying(o), dead = this.dead(e), slide = e.knockbackSlide;
    // Another try: she does not get up as the one who died, without what fell out of her hand.
    if (o.hands && f.dead && !dead) {
      this.stand(d, e, mark ?? undefined);
      Object.assign(o, { x: t.x, z: t.z, yaw: t.yaw, off: [0, 0], down: false, moved: true, by: -1, still: 0, laid: 0, blow: undefined });
      return;
    }
    // A crawler can wear any infected model. The game supplies its gait.
    if (!lying && !dead && f.mode === 'up' && e.infected?.special === 'grab') f.prostrate();
    if (lying && !o.down) {
      o.down = true;
      o.from = [t.x, t.z];
      // The game has settled where a body ends; the push gives the way, and no more than that.
      const k = slide ? Math.min(1, 1.5 / Math.max(0.01, Math.hypot(slide.x, slide.z))) : 0.12, x = (slide ? slide.x : vx) * k, z = (slide ? slide.z : vz) * k;
      if (dead) f.die(x, z);
      // No time to topple: the blow takes its feet away.
      else if (this.knocked(o) - now < 60) f.sweep();
      else f.fall(x, z);
    } else if (dead && !f.dead) f.die();
    this.lose(o);
    // Without legs it pulls itself along; on one it hops, as the game lets it limp.
    if (!lying && f.mode === 'fall' && (o.down || !f.legs)) {
      // The game may have moved the dead one bit by bit while nobody looked after it.
      f.dead = false; o.moved = true; o.by = -1;
      if (f.legs) f.rise(e.survivor?.scriptedClip === 'get-up-prone' ? 1 : Math.min(2.6, Math.max(0.25, 0.95 * (this.downUntil(e) - now) * step)));
      else if (f.since > 0.8) { f.crawl(); o.off = [i.x - t.x, i.z - t.z]; }
      o.down = f.mode === 'fall' && o.down;
    }
    // Falling, lying, getting up and crawling it is held to its place as well: dragged along if the game moves it.
    if (f.mode !== 'up' && !(f.dead && f.body.asleep)) f.leash(t.x, t.z, apart);
    if (f.mode === 'rise') o.off = [i.x - t.x, i.z - t.z];
    this.arm(o);
    if (f.mode === 'up' || f.mode === 'crawl') {
      const crawls = f.mode === 'crawl', most = crawls ? 0.03 : 0.3;
      for (const k of [0, 1]) o.off[k] *= crawls ? 0.98 : 0.92;
      // On the roof of a car it stands; the car goes, not its legs.
      if (f.mode === 'up' && this.carried(e) > 1) { f.carry(t.x + o.off[0] - i.x, t.z + o.off[1] - i.z); vx = vz = 0; }
      const was = o.blow ? [...o.blow.off] : [0, 0], aimed = this.attack(o, e.infected?.state ?? '', now), off = o.blow?.off ?? [0, 0];
      i.x = t.x + o.off[0] + off[0]; i.z = t.z + o.off[1] + off[1]; i.vx = vx; i.vz = vz;
      if (crawls) this.crawlStep(f, now);
      if (o.blow) {
        // Its step comes on top; and nobody is told to run at the pace of the game's last leap, seven metres a second: he would lie flat in the air.
        i.vx += (off[0] - was[0]) * 60; i.vz += (off[1] - was[1]) * 60;
        const fast = Math.hypot(i.vx, i.vz), k = Math.min(1, 3.2 / (fast || 1));
        i.vx *= k; i.vz *= k;
      }
      if (e.civilian?.ally) (o.signs ??= new Signs()).step(d, e, now, strikes(e), this.away(e, e.civilian.ally.targetId));
      let to = o.hands?.step(e, now, this.contact(f, e, now)) ?? o.stick?.step(e, now, this.aim(e, e.civilian!.ally!.strikeTarget), o.rest?.thing !== undefined || !!o.rest?.grips || !!o.rest?.rise);
      if (e.civilian && !e.civilian.ally && !o.gun && !o.stick && (o.neighbour || e.mind?.strikeAt || club(e) || o.mood?.gesture)) to ??= (o.neighbour ??= new Neighbour()).step(d, e, now, e.mind?.strikeTarget ? this.aim(e, e.mind.strikeTarget) : undefined, o.mood?.gesture);
      if (o.stick?.busy) o.gun?.rest(); else to ??= o.gun?.step(e, now, turned + up, this.aim(e), (o.rest?.rise ?? 0) > 0.03);
      if (o.hands || o.gun) this.carryAmong(o, ticks);
      to ??= aimed;
      if (o.hands && eyes.courier?.sight && !e.riding && !e.survivor?.attack) to = up - eyes.courier.sight.heading;
      // A click can turn her through half a circle. Share the pivot
      // between the pictures left before contact, including this one.
      const a = e.survivor?.attack, turn = wrap((to ?? turned + up) - i.yaw);
      const pivot = a && to !== undefined && (now < a.recoveryAt || f.actor.orbit) && catalog[a.actionId]?.category === 'melee'
        ? Math.max(most, Math.abs(turn) * ticks / (ticks + Math.max(0, a.activeAt - now))) : most;
      i.yaw = wrap(i.yaw + Math.max(-pivot, Math.min(pivot, turn)));
    }
    const me = this.all.get(1), state = e.infected?.state ?? e.civilian?.state ?? '';
    if (me && o !== me && (state === 'chase' || state === 'attack')) { const X = me.d.figure.body.X; i.look = [X[9], X[10], X[11]]; } else i.look = undefined;
    if (me === o && f.guard && !f.weapon && !f.actor.name) {
      let nearest = 3;
      for (const other of this.all.values()) {
        if (!other.e.infected || other.e.hidden || other.out || other.e.health.current <= 0) continue;
        const d = Math.hypot(other.e.transform.x - i.x, other.e.transform.z - i.z);
        if (d >= nearest) continue;
        nearest = d;
        const X = other.d.figure.body.X;
        i.look = [X[9], X[10], X[11]];
      }
    }
    if (o.mood?.anger !== undefined && i.scared < 0.48 && o.mood.cower >= 0.48 && f.mode === 'up' && !f.actor.name && !f.hold)
      f.gait.catchStep(-0.45 * Math.sin(i.yaw), -0.45 * Math.cos(i.yaw));
    i.bearing = o.mood?.bearing;
    if (e.civilian && e.id !== 1) f.gait.hiding = !!o.mood?.hides && Math.hypot(i.vx, i.vz) < 0.15 && !f.actor.name && !f.hold;
    i.slow = o.mood?.slow;
    i.cadence = o.rest?.pace;
    i.stagger = i.cadence && Math.hypot(i.vx, i.vz) > 1 && !f.actor.name ? falter(e.id, now) : 0;
    i.tension = o.mood?.anger === undefined ? 0 : e.infected ? o.mood.anger : Math.max(o.mood.anger, o.mood.resolve);
    if (o.mood) { i.look = o.mood.watch; i.scared = o.mood.cower; d.shown.life.mood = o.mood; }
    const s = e.infected?.specialAttack;
    if (f.sheet.heavy && s?.startTick !== o.special) {
      // Broken off before it came to the blow, his arms sink again.
      if (!s && now < o.lands && f.mode === 'up') f.actor.cancel();
      const blow = s && s.stage === 'telegraph' && f.mode === 'up' ? heavyMoves[s.move] : undefined;
      if (blow) f.act(blow, Math.max(0.1, (s!.activeTick - now) / 60), [i.x + Math.sin(i.yaw) * 0.42 * f.s.height, f.skin.hip[1] + 0.25, i.z + Math.cos(i.yaw) * 0.42 * f.s.height]);
      // A roar without a wind-up, as a story gives it.
      const roars = s?.stage === 'active' && s.move === 'alpha.roar' && f.mode === 'up';
      if (roars) f.act('roar', 0.5);
      if (blow || roars || !s) { o.special = s?.startTick; o.lands = s?.activeTick ?? 0; }
    }
    if (state === 'stagger' && now - (o.hitAt ?? -100) > 3 && o.state !== 'stagger' && f.mode === 'up') {
      const X = f.body.X, m = f.s.total, c = B.chest * 3;
      f.hit(B.chest, [X[c], X[c + 1] + 0.05, X[c + 2]], [-Math.sin(i.yaw) * m, 0, -Math.cos(i.yaw) * m]);
    }
    o.state = state;
  }
  /** Walks `lag` ticks on the way from there to where it is to be, two at a time; the tick that is drawn follows. */
  private catchUp(f: Figure, lag: number, x: number, z: number) {
    const i = f.intent, { x: toX, z: toZ } = i, parts = Math.ceil(lag / 2), { substeps } = f.body;
    f.body.substeps = steps(f, 2);
    for (let p = 1; p <= parts; p++) {
      const k = (p * lag) / parts / (lag + 1);
      i.x = x + (toX - x) * k; i.z = z + (toZ - z) * k;
      f.tick((lag / parts) * step);
    }
    f.body.substeps = substeps;
    i.x = toX; i.z = toZ;
  }
  /**
   * So much of the game has gone by without a picture that nobody can have walked it: after a load, a scene, a hidden tab. Legs that still
   * belong to the old place would be dragged to the new one and lie flat for a second. Whoever is on his feet there stands there.
   */
  private leap() {
    this.behind = 0;
    for (const o of this.all.values()) {
      o.lag = 0;
      const f = o.d.figure, t = (o.hands && eyes.courier?.car) || o.e.transform, [x, z] = (!o.hands && o.rest?.place) || [t.x, t.z];
      if (!this.mine(o) || o.cuts || f.dead || this.dead(o.e) || this.lying(o) || o.e.infected?.special === 'grab') continue;
      if (f.mode === 'up' && Math.hypot(x - o.x, z - o.z) < 0.4) continue;
      // Whoever rests is put on his seat or mark from there, as one first seen (settle.ts), and does not walk to it from the old one.
      o.settle = undefined;
      this.stand(o.d, o.e, t);
      o.x = t.x; o.z = t.z; o.yaw = t.yaw; o.off = [0, 0]; o.down = false; o.blow = undefined;
    }
  }
  /** `n` ticks of everybody. `scale`: pixels of a metre at one metre from `eye`. `large`: how many large ones move elsewhere. */
  step(n: number, eye: ArrayLike<number>, scale: number, pictures: number, large = 0) {
    if (this.tick >= 0 && this.world.tick - this.tick > gap) this.leap();
    /**
     * Two ticks in one picture are the longest pictures there are. Of the far ones, which take turns, those whose turn comes with the first of the two wait
     * for the next picture and go on with one longer step, drawn on along their way until then; the falling dead do without a tick. Never twice in a row: a slow machine has two in every picture.
     */
    let striking: One<D> | undefined;
    const spare = n === 2 && !this.double;
    this.double = n > 1;
    // Where every picture has more ticks than are done here, the rest is walked all the same, or the feet stay behind the hip and slide.
    if (n) {
      this.behind = this.tick < 0 ? 0 : Math.max(0, this.behind + this.world.tick - this.tick - n);
      const more = Math.max(0, this.behind - 3);
      this.behind -= more;
      for (const o of this.all.values()) o.lag = Math.min(16, o.lag + more);
    }
    for (let k = 0; k < n; k++) for (const o of this.all.values()) {
      if (!this.mine(o)) continue;
      if (k < o.ahead) continue;
      // Who lies at rest and dead costs nothing until it rises.
      if (o.laid || (o.still > 60 && this.dead(o.e) && (o.e.body?.missing.join() ?? '') === o.cuts)) continue;
      let f = o.d.figure, aside = false;
      // Nor does one that only settles need a second tick in one picture: it comes to rest a moment later.
      if (k < n - 1 && (o.by > 2 || (spare && o.by > 1 && f.dead))) continue;
      if (f.mode === 'up' && !this.lying(o) && o.e.id !== 1 && !o.cuts && pictures > 3) {
        // Whom a scene has given a place is looked for there.
        const given = o.rest?.seat ? undefined : o.rest?.place, t = given ? { x: given[0], z: given[1] } : o.e.transform, height = f.s.height * 1.3;
        let sight = this.sees([t.x, this.ground.land(t.x, t.z) + f.s.height * 0.65, t.z], height);
        // The game can be round the corner while the figure is still getting up and walking away from its seat.
        if (!sight && o.settle && !o.out && !o.rest?.seat) sight = this.sees(f.skin.hip, height);
        if (!sight) { o.x = t.x; o.z = t.z; o.out = true; continue; }
        // Just outside: only its shadow falls into the picture.
        aside = sight < 2;
        if (o.out) { o.out = false; o.off = [0, 0]; o.settle = undefined; this.stand(o.d, o.e, given && { ...t, yaw: given[2] }); f = o.d.figure; }
      } else if (o.e.id !== 1 && pictures > 3) {
        const sight = this.sees(f.body.X, f.s.height * 1.3);
        aside = sight < 2;
        // Getting up where not even its shadow is seen: it stands.
        if (!sight && f.mode === 'rise' && !this.lying(o) && !o.cuts) { o.off = [0, 0]; this.stand(o.d, o.e); f = o.d.figure; }
      }
      const h = f.skin.hip, { x: fromX, z: fromZ } = f.intent;
      if (k === n - 1) this.act(o, Math.max(1, this.world.tick - this.tick - o.ahead)); else { f.intent.x += f.intent.vx * step; f.intent.z += f.intent.vz * step; }
      const tall = (scale * f.s.height) / Math.hypot(h[0] - eye[0], h[1] - eye[1], h[2] - eye[2]), hero = o.e.id === 1, crowded = !hero && (aside || (this.dense && tall < 620));
      need(f, o.d.shown.life, tall, hero);
      if (aside) { f.far = true; if (f.mode === 'up') o.d.shown.life.level = 1; }
      if (!aside && tall > away && (f.mode === 'up' || !f.body.asleep)) large++;
      // In a dense street seen from close by everybody but her walks by plan, until hit, struck or falling, and moves in steps of two ticks, blended; not during a blow, which lands on its tick.
      if (crowded) f.far = true;
      const kind = f.body.asleep ? 'asleep' : f.mode === 'up' ? (f.light ? 'light' : 'body') : f.mode !== 'fall' ? 'rise' : !f.dead ? 'down' : o.by > 2 ? 'settles' : 'fall', s = performance.now();
      // Whoever strikes takes every tick, however small: the hit lies in one of them.
      const by = hero || o.blow || f.entry || this.world.tick - (o.hitAt ?? -100) < 10 || (tall > away && f.actor.name) ? 1 : stride(f, crowded);
      if (by !== o.by) { o.phase = o.by ? 0 : o.e.id % by; o.by = by; o.late = false; }
      else o.phase++;
      f.gait.exact = hero || !!o.blow;
      const lag = k === n - 1 && f.mode === 'up' && !o.blow && !f.entry && (!f.actor.name || f.actor.name === 'aim') ? o.lag : 0;
      if (k === n - 1) o.lag = 0;
      if (!lag && o.phase && o.phase < by) continue;
      if (!lag && spare && by > 1 && f.mode === 'up' && !f.actor.name && o.e.id !== 1 && (k ? o.late : o.phase === by)) { o.late = true; continue; }
      o.span = Math.max(by, o.phase); o.phase = 0; o.late = false;
      f.body.substeps = Math.ceil((steps(f, by) * o.span) / by);
      this.solids?.(o, true);
      if (lag) this.catchUp(f, lag, fromX, fromZ);
      const lands = hero && f.actor.opponent && this.landed && this.landed.tick > this.tick;
      if (lands) f.actor.contactIn = n - k;
      f.tick(o.span * step);
      this.solids?.(o, false);
      const t = performance.now();
      this.by[kind] = (this.by[kind] ?? 0) + t - s;
      this.count[kind] = (this.count[kind] ?? 0) + 1;
      // Whoever has lain still for two seconds has nothing left that swings.
      o.still = f.dead && f.body.asleep ? o.still + 1 : 0;
      o.d.still = o.still > 60;
      if (lands && k === n - 1) striking = o;
      else if (o.still < 60) o.d.keep(o.span * step);
      if (o.moved) { o.d.jumped(); o.moved = false; }
      const u = performance.now() - t;
      this.cost.life += u;
      this.by[kind + ' life'] = (this.by[kind + ' life'] ?? 0) + u;
    }
    if (striking) {
      const f = striking.d.figure, target = this.all.get(this.landed!.targetId);
      if (target && !target.out && !target.d.figure.sheet.unharmed) {
        const yaw = Math.atan2(target.e.transform.x - f.intent.x, target.e.transform.z - f.intent.z);
        const sn = Math.sin(yaw), cs = Math.cos(yaw);
        const d = meeting(striking.d, target.d, sn, cs);
        // The descending edge needs room for the rest of the bevel,
        // a lateral cut makes contact at the edge itself.
        const clearance = f.actor.name === 'overhead' ? 0.018 : f.weapon?.edge ? 0.011 : 0.014;
        if (d !== undefined && Math.abs(d) < 0.5) f.finishStep(d - clearance, sn, cs);
      }
      striking.d.keep(striking.span * step);
    }
    for (const o of this.all.values()) o.ahead = 0;
    this.large = large;
    if (n) this.dense = large > (this.dense ? 14 : 18);
    this.tick = this.world.tick;
  }
}
