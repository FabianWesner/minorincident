// What she holds before her own eyes: raised while she fights, steady between two shots, one after the other when she changes.
import type { Figure } from '../../core/figure';
import { clamp, ease, qaxis, qmul, spring } from '../../core/math';
import { weapons, type Weapon, type WeaponName } from '../../core/weapons';
import { below, blow, blowEnds, empty, isBlow, leaves, stance, toss, type Frame } from './eyeStances';

/** Seconds: up and down with a fight, at once for a blow or a shot; one weapon down, the next one up, and both in haste. */
const up = 0.25, down = 0.5, haste = 0.1, lower = 0.13, raise = 0.19, hurried = 0.05;
/** With the finger on the trigger it is up in the next picture: a shot from rest leaves a tenth of a second later. */
const pulled = 1 / 40;
/** What is around her: somebody comes at her or she aims; the trigger is pressed; infected are about; metres ahead to a friend whom it would touch. */
export type Around = { fights: boolean; fires?: boolean; wary?: boolean; friend?: number };
/** Held low, with a part of it still in the picture: seconds to there and back, and how far before a friend, metres, to go down and to stay there. */
const tucks = 0.22, clears = [0.4, 0.65];
/** Ticks it stays up after the last shot, blow or throw. */
const lasts = 130, beat = 30;
/** Ticks it stays in the picture after the last infected has gone out of reach. */
const calms = 150;
const names = new Map((Object.keys(weapons) as WeaponName[]).map(n => [weapons[n].model as string, n]));
type Act = { name: 'forehand' | 'backhand' | 'overhead' | 'throw'; t: number; hit: number; from: Frame };

export class EyeArms {
  /** What is in the picture; nothing: her empty hands. */
  weapon?: Weapon;
  /** 0: as she walks, 1: ready. */
  level = 0;
  /** The one in the picture is up: 0 to 1. */
  private height = 1;
  private act?: Act;
  private known = { name: undefined as string | undefined, t: 0, shots: 0 };
  private since = Infinity;
  /** 0: up, 1: low before a friend or while nobody is near yet. */
  private tucked = 0;
  /** Ticks since infected were about. */
  private calm = Infinity;
  private fires = false;
  private seen?: Frame;
  private readonly back = [0, 0];
  private readonly climb = [0, 0];
  private fills = 0;
  /** Seconds since the last shot, for the hand that works the fore-end. */
  private shot = 9;

  get name() { return this.weapon && !this.gone ? names.get(this.weapon.model) : undefined; }
  /** Thrown: the hand is empty. */
  private get gone() { return this.act?.name === 'throw' && this.act.t > leaves; }
  get open() { return this.gone; }
  get lowered() { return 1 - ease(0, 1, this.height); }

  /** Another time or place, or she got up again: it is at once as she has it there. */
  begin(f: Figure, around: Around) {
    this.weapon = f.weapon;
    this.height = 1;
    this.act = this.seen = undefined;
    this.since = Infinity;
    this.calm = around.wary ? 0 : Infinity;
    this.back.fill(0); this.climb.fill(0); this.fills = 0;
    this.level = around.fights || around.wary ? 1 : 0;
    this.tucked = this.low(f, around) ? 1 : 0;
    Object.assign(this.known, { name: f.actor.name, t: f.actor.t, shots: f.shots });
  }
  /** Is it to be held low? */
  private low(f: Figure, { fights, friend = Infinity }: Around) {
    const w = this.weapon ?? f.weapon;
    if (!w || this.act || this.fires || this.since < beat) return false;
    const rest = this.rest(f), end = rest.at[2] + w.hit[0] * w.scale * f.sheet.tool;
    return friend < end + clears[this.tucked ? 1 : 0] || (!fights && this.since >= lasts);
  }

  /** Once for each picture. */
  step(f: Figure, dt: number, around: Around, late: number) {
    const { fights, fires = false, wary = false } = around;
    const { actor } = f, { known } = this, t = Math.max(0, actor.t - late), strikes = (isBlow(actor.name) || actor.name === 'throw') && !!f.weapon;
    this.fires = fires || f.shots !== known.shots;
    const fresh = strikes && (actor.name !== known.name || actor.t < known.t - 1e-6), fired = f.shots !== known.shots;
    known.name = actor.name; known.t = actor.t; known.shots = f.shots;
    this.since = fresh || fired || strikes ? 0 : this.since + dt * 60;
    this.calm = wary ? 0 : this.calm + dt * 60;
    const ready = fights || this.calm < calms || this.fires || this.since < lasts, rests = this.level === 0;
    if (rests && !this.act) { this.weapon = f.weapon; this.height = 1; }
    const urgent = !!this.act || fresh || fired;
    this.level = clamp(this.level + (ready ? dt / (this.fires ? pulled : urgent ? haste : up) : -dt / down), 0, 1);
    this.change(f, dt, fresh);
    if (fresh && f.weapon) {
      const name = actor.name as Act['name'], known = this.weapon === f.weapon && !this.gone;
      // What she throws leaves her hand at once: there is no time to put anything away.
      if (name === 'throw') { this.weapon = f.weapon; this.height = 1; }
      const rest = this.rest(f);
      this.act = { name, t, hit: Math.max(0.05, actor.hitAt), from: known ? this.seen ?? rest : name === 'throw' ? below(rest) : rest };
    } else if (this.act) this.act.t += dt;
    const { act } = this;
    if (act && act.t > (act.name === 'throw' ? empty : act.hit + blowEnds)) {
      this.act = undefined;
      // The next one comes from below.
      if (act.name === 'throw') { this.weapon = f.weapon; this.height = 0; }
    }
    const low = this.low(f, around);
    this.tucked = rests ? (low ? 1 : 0) : clamp(this.tucked + (low ? dt / tucks : -dt / (this.fires ? pulled : this.act ? haste : tucks)), 0, 1);
    this.kick(f, dt, fired);
    return this.weapon;
  }
  /** She lifts it off its place with both hands: it is in the picture at once, and stays for a beat. */
  take(f: Figure) {
    this.weapon = f.weapon;
    this.tucked = 0;
    this.level = f.weapon ? 1 : 0;
    this.height = 1;
    this.act = undefined;
    this.since = lasts - beat;
    Object.assign(this.known, { name: f.actor.name, t: f.actor.t, shots: f.shots });
  }
  private change(f: Figure, dt: number, fresh: boolean) {
    const next = f.weapon;
    if (this.act?.name === 'throw') return;
    if (this.weapon === next) return void (this.height = Math.min(1, this.height + dt / (this.fires ? pulled : this.act ? haste : raise)));
    // A blow does not wait for the other one to be put away.
    this.height = Math.max(0, this.height - dt / (this.fires ? pulled : fresh || isBlow(f.actor.name) ? hurried : lower));
    if (this.height > 0) return;
    this.act = undefined;
    this.weapon = next;
    if (isBlow(f.actor.name) && next) this.act = { name: f.actor.name, t: f.actor.t, hit: f.actor.hitAt, from: this.rest(f) };
  }
  private kick(f: Figure, dt: number, fired: boolean) {
    const force = this.weapon?.kick ?? 0;
    this.shot = fired ? 0 : this.shot + dt;
    if (fired) { this.back[1] += 1.25 * Math.min(1.4, 0.35 + force); this.climb[1] += 4.2 * Math.min(1.4, 0.25 + force); }
    for (let n = 0; n < 2; n++) { spring(this.back, 0, 5.5, 0.9, dt / 2); spring(this.climb, 0, 4.2, 0.85, dt / 2); }
    this.back[0] = clamp(this.back[0], -0.01, 0.05);
    this.climb[0] = clamp(this.climb[0], -0.02, 0.2);
    const fills = !!f.hold?.reloading || f.actor.name === 'load';
    this.fills = clamp(this.fills + (fills ? dt : -dt) / 0.2, 0, 1);
  }
  /** How far the left hand is at the magazine or the shells. */
  get filling() { return ease(0, 1, this.fills); }
  /** How far the fore-end is drawn back. */
  get pumped() { return this.weapon?.pump ? ease(0.16, 0.26, this.shot) * ease(0.44, 0.32, this.shot) : 0; }

  private rest(f: Figure) { return stance(this.weapon ?? f.weapon!, (this.weapon ?? f.weapon!).scale * f.sheet.tool); }
  /** Where it is in this picture, from the lens. `mark`: what a blow meets. */
  frame(f: Figure, mark?: number[]): Frame {
    const rest = this.rest(f), { act, weapon } = this;
    const held = !act ? rest : act.name === 'throw' ? toss(act.t, act.from) : blow(weapon!, act.name, act.t, act.hit, act.from, rest, mark);
    this.seen = held;
    const at = held.at.slice(), turn = held.turn.slice(), fills = this.filling, low = act?.name === 'throw' ? ease(0.2, empty, act.t) : Math.max(this.lowered, 1 - ease(0, 1, this.level));
    at[2] -= this.back[0] * (weapon?.kind === 'long' ? 0.8 : 1);
    at[1] += 0.12 * this.climb[0] - 0.05 * fills - 0.4 * low;
    at[0] += 0.03 * fills;
    qmul(turn, qaxis([], 1, 0, 0, -this.climb[0] + 0.55 * low - 0.18 * fills), turn.slice());
    if (this.tucked) {
      const w = ease(0, 1, this.tucked), stands = weapon?.kind === 'one' || weapon?.kind === 'two', [down, back, tip] = stands ? [0.16, 0, 0] : weapon?.kind === 'long' ? [0.1, 0.1, 0.34] : [0.06, 0.06, 0.5];
      at[1] -= down * w; at[2] -= back * w;
      qmul(turn, qaxis([], 1, 0, 0, tip * w), turn.slice());
    }
    if (fills) qmul(turn, turn.slice(), qaxis([], 1, 0, 0, -0.35 * fills));
    return { at, turn };
  }
  /** Is it where it belongs, not on its way up or down? */
  get steady() { return this.level === 1 && this.height === 1 && !this.tucked; }
  /** Where it will be as soon as it is up. */
  ready(f: Figure) { return this.rest(f); }
}
