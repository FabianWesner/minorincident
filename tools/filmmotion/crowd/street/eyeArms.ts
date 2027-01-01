// What she holds before her own eyes: raised while she fights, steady between two shots, one after the other when she changes.
import type { Figure } from '../../core/figure';
import { clamp, ease, qaxis, qmul, spring } from '../../core/math';
import { weapons, type Weapon, type WeaponName } from '../../core/weapons';
import { below, blow, blowEnds, empty, isBlow, leaves, stance, toss, type Frame } from './eyeStances';

/** Seconds: up and down with a fight, at once for a blow or a shot; one weapon down, the next one up, and both in haste. */
const up = 0.25, down = 0.5, haste = 0.1, lower = 0.13, raise = 0.19, hurried = 0.05;
/** Ticks it stays up after the last shot, blow or throw. */
const lasts = 130, beat = 30;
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

  /** Once for each picture. `fights`: somebody comes at her, or she aims; `mark`: what a blow meets, from the lens. */
  step(f: Figure, dt: number, fights: boolean, late: number) {
    const { actor } = f, { known } = this, t = Math.max(0, actor.t - late), strikes = (isBlow(actor.name) || actor.name === 'throw') && !!f.weapon;
    const fresh = strikes && (actor.name !== known.name || actor.t < known.t - 1e-6), fired = f.shots !== known.shots;
    known.name = actor.name; known.t = actor.t; known.shots = f.shots;
    this.since = fresh || fired || strikes ? 0 : this.since + dt * 60;
    const ready = fights || this.since < lasts;
    if (this.level === 0 && !this.act) { this.weapon = f.weapon; this.height = 1; }
    const urgent = !!this.act || fresh || fired;
    this.level = clamp(this.level + (ready ? dt / (urgent ? haste : up) : -dt / down), 0, 1);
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
    this.kick(f, dt, fired);
    return this.weapon;
  }
  /** She lifts it off its place with both hands: it is in the picture at once, and stays for a beat. */
  take(f: Figure) {
    this.weapon = f.weapon;
    this.level = f.weapon ? 1 : 0;
    this.height = 1;
    this.act = undefined;
    this.since = lasts - beat;
    Object.assign(this.known, { name: f.actor.name, t: f.actor.t, shots: f.shots });
  }
  private change(f: Figure, dt: number, fresh: boolean) {
    const next = f.weapon;
    if (this.act?.name === 'throw') return;
    if (this.weapon === next) return void (this.height = Math.min(1, this.height + dt / (this.act ? haste : raise)));
    // A blow does not wait for the other one to be put away.
    this.height = Math.max(0, this.height - dt / (fresh || isBlow(f.actor.name) ? hurried : lower));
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
    const at = held.at.slice(), turn = held.turn.slice(), fills = this.filling, low = act?.name === 'throw' ? ease(0.2, empty, act.t) : this.lowered;
    at[2] -= this.back[0] * (weapon?.kind === 'long' ? 0.8 : 1);
    at[1] += 0.12 * this.climb[0] - 0.05 * fills - 0.4 * low;
    at[0] += 0.03 * fills;
    qmul(turn, qaxis([], 1, 0, 0, -this.climb[0] + 0.55 * low - 0.18 * fills), turn.slice());
    if (fills) qmul(turn, turn.slice(), qaxis([], 1, 0, 0, -0.35 * fills));
    return { at, turn };
  }
  /** Where it will be as soon as it is up: a shot leaves from there. */
  ready(f: Figure) { return this.rest(f); }
}
