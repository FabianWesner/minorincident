// Who fights in the game with a gun or a stick, and when it is raised, fired and filled there, or strikes. The figure does the rest (core/weapons.ts).
import { action } from '../../../../src/data/actions/catalog';
import { meleeChains, strikePlanes } from '../../../../src/data/meleeCombos';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
import { eyes } from './given';
import { unarmed } from './contact';
import { club } from './neighbours';
import { wrap } from '../../core/math';
import { toolOf, tools, type Tool } from '../../core/actions';
import { held, weapons, type WeaponName } from '../../core/weapons';
import type { Figure } from '../../core/figure';

/** Whoever can hold something. */
export interface Holder { readonly figure: Figure; hold(name: WeaponName | 'none'): void }

/** Everything somebody of the street may hold: all that the player may come by, and the allies have some of it. The crew of a mounted gun has its gun on the nest. */
export const guns = Object.keys(weapons) as WeaponName[];
export function gunOf(e: EntitySnapshot): WeaponName | undefined {
  const a = e.civilian?.ally;
  if (!a || !(a.gun || a.role === 'officer')) return;
  // The crew of a heavy gun has a machine gun in its hands.
  if (a.weapon === 'hmg') return 'machine-gun';
  return a.weapon ?? (a.role === 'officer' ? 'pistol' : 'rifle');
}
/** One fighter with a gun: what it aims at, and until when it fills up. */
export class Gunner {
  private at?: number[];
  private who = 0;
  private filling = 0;
  /** Set down anew it is another figure, that aims at nothing yet. */
  private of?: object;
  /** Off its hands while they hold on to a car. */
  private away = false;
  constructor(private readonly d: Holder, private readonly gun: WeaponName) { d.hold(gun); }
  /** Its hands have something else to do. */
  rest() { this.at = undefined; this.who = 0; }
  /** Ticks until it kicks: one after the shot, or the flash would stay behind where the muzzle was. */
  private kick = 0;
  /** After an event of the game: a shot leaves at this tick. */
  shot() { this.kick = 2; }
  /** Every tick. `aim`: the middle of whom it fires at; `climbs`: up or down the step of a car, both hands on its frame. Gives the heading to stand in, if the target decides it. */
  step(e: EntitySnapshot, now: number, facing: number, aim?: number[], climbs = false) {
    const f = this.d.figure, a = e.civilian!.ally!, until = a.reloadUntil ?? 0;
    if (f.mode !== 'up' || f !== this.of) { this.at = undefined; this.who = 0; this.of = f; }
    if (f.mode !== 'up') return void (this.kick = 0);
    // A signalling officer holsters the pistol until he resumes cover.
    const away = climbs || (e.civilian?.story?.clip === 'npc-wave-in' && !a.targetId);
    if (away !== this.away) {
      this.rest();
      this.away = away;
      this.d.hold(away ? 'none' : this.gun);
    }
    if (away) return;
    if (this.kick && !--this.kick) f.shoot();
    if (until > now && until !== this.filling) f.reload((until - now) / 60);
    if (until > now) this.filling = until;
    const [x, , z] = f.skin.hip, to = aim && Math.atan2(aim[0] - x, aim[2] - z);
    // On the run the game turns it away from its target: then the gun is down.
    if (!aim || Math.abs(wrap(to! - facing)) > 1.2 || (until > now && !f.hold)) {
      if (this.at) f.lower();
      this.at = undefined; this.who = 0;
      return;
    }
    const fresh = !this.at;
    this.at ??= [0, 0, 0];
    aim.forEach((n, c) => (this.at![c] = n));
    if (fresh || (!f.hold && this.who !== a.targetId)) f.aimAt(0.2, this.at);
    this.who = a.targetId;
    return to;
  }
}

/** What an ally strikes with who has no gun. */
export const strikes = (e: EntitySnapshot): WeaponName | undefined => {
  const a = e.civilian?.ally;
  return a?.role === 'firefighter' ? 'crowbar' : a && !a.gun && a.role !== 'officer' ? club(e) : undefined;
};
/** Strikes when the game does: a firefighter with his crowbar, an officer at arm's length with the baton, that he has out for that blow only. */
export class Striker {
  private last = 0;
  private out = false;
  constructor(private readonly d: Holder, private readonly own?: WeaponName) {}
  private drawn = false;
  /** His own tool he takes out when he first needs it, and puts away while his hands have something else. */
  private carry(e: EntitySnapshot, now: number, busy: boolean) {
    const f = this.d.figure, a = e.civilian!.ally!;
    this.drawn ||= !!f.actor.name || !!a.targetId || (a.strikeAt ?? 0) > now || e.civilian!.state !== 'calm';
    // While he forces a door the bar is laid in both his hands (signs.ts).
    if (f.actor.name === 'pry') return;
    const want = this.drawn && !busy, has = f.weapon === weapons[this.own!];
    if (want !== has) this.d.hold(want ? this.own! : 'none');
  }
  /** Every tick. `aim`: the middle of whom it strikes; `busy`: the hands hold something of everyday life. Gives the heading to stand in while it does. */
  step(e: EntitySnapshot, now: number, aim?: number[], busy = false) {
    const f = this.d.figure, a = e.civilian!.ally!, at = a.strikeAt ?? 0;
    if (f.mode !== 'up') return void (this.out = false);
    if (this.own) this.carry(e, now, busy);
    if (at > now && at !== this.last && aim && (this.own || a.baton)) {
      this.last = at;
      if (!this.own) { this.d.hold('baton'); this.out = true; }
      f.act(a.hits % 2 ? 'forehand' : 'overhead', Math.max(0.1, (at - now) / 60), aim, toolOf(f.weapon!));
    }
    // Also after a fall in the middle of the blow.
    if (!this.own && f.weapon === weapons.baton && !(this.out && f.actor.name)) { this.d.hold('pistol'); this.out = false; }
    if (!f.actor.name || !aim || (!this.own && !this.out)) return;
    const [x, , z] = f.skin.hip;
    return Math.atan2(aim[0] - x, aim[2] - z);
  }
  /** The baton is out: the pistol rests. */
  get busy() { return this.out; }
}

/** The weapon of the game's action `id`, by the model that both draw; none for fists and calls to the dog. */
const carried = (id: string) => (Object.keys(weapons) as WeaponName[]).find(n => (weapons[n] as { model: string }).model === action(id).viewAssetId);
/** Which blow a beat of the game's chain is: from above by its name, else by the side it goes to. */
function blowOf(id: string, combo: number) {
  const beat = meleeChains[id]?.[combo] ?? '', side = strikePlanes[beat]?.sweep;
  return /^(overhead|split|chop|driving-blow)$/.test(beat) ? 'overhead' : (side === undefined ? combo % 2 : side > 0) ? 'backhand' : 'forehand';
}
/** Seconds for her gun to be up once she aims or the trigger is pressed: the next picture shows it there, and the shot leaves later. */
const pulled = 1 / 60;
/** The player: holds what is chosen in the game, aims where she aims there, and strikes, fires, throws and fills up when she does. */
export class Hands {
  private at?: number[];
  private filling = 0;
  private struck = -1;
  private nextBare = 0;
  private tried = -1;
  /** What she has thrown and not yet taken again. */
  private threw?: ReturnType<typeof carried>;
  /** When her gun kicks: the tick after the shot, or the flash would stay behind where the muzzle was. */
  private kick = 0;
  private of?: object;
  constructor(private readonly d: Holder, private readonly world: SimWorld) {}
  /** After an event of the game: a shot or a throw leaves at this tick. */
  attack(id: string) {
    const f = this.d.figure, { category } = action(id);
    if (f.mode !== 'up' || carried(id) === undefined) return;
    if (category === 'ranged') this.kick = this.world.tick + 1;
    // A retry can deliver the throw before the new figure has its weapon.
    else if (category === 'throwable' && (f.weapon || this.threw)) {
      if (!f.weapon) this.d.hold(carried(id)!);
      f.act('throw', 0.05, undefined, toolOf(f.weapon!));
      this.threw = carried(id);
    }
  }
  /** Every tick. Gives the heading to stand in, if what she aims at decides it. */
  step(e: EntitySnapshot, now: number, contact?: number[]) {
    const f = this.d.figure, run = this.world.systems.combat?.runner;
    if (f !== this.of) { this.of = f; this.at = undefined; this.threw = undefined; }
    if (f.mode !== 'up' || !run) return void (this.at = undefined);
    // The game retains the last attack for the combo. Only an ongoing
    // swing takes precedence over what is in the rack now.
    const last = e.survivor?.attack, a = last && now < last.endsAt ? last : undefined;
    f.actor.orbit = a?.style === 'roundhouse' && now >= a.activeAt && !!contact;
    // clearLoadout detaches the inventory but keeps the runner's default rack.
    if ((!e.weapons && !a) || eyes.courier?.occupied) {
      if (f.weapon) this.d.hold('none');
      this.at = undefined;
      return;
    }
    const side = run.loadout.state.selectedSide, slot = run.loadout.current(side), def = action(slot.id), has = carried(a?.actionId ?? slot.id), until = slot.reloadUntil;
    // Another one is taken once the last is thrown.
    if (this.threw && this.threw === has && f.actor.name === 'throw') { if (f.weapon && f.actor.toHit <= 0) this.d.hold('none'); }
    else if (f.weapon !== (has && held(has, f.sheet.weapons)) || (this.threw && !f.actor.name)) { this.d.hold(has ?? 'none'); this.at = undefined; this.threw = undefined; }
    const { x, y, z } = { x: f.intent.x, y: f.skin.hip[1], z: f.intent.z };
    // The rack clip tests the bat once after lifting it. Reuse the film
    // swing so the weapon follows both hands throughout the gesture.
    const pose = eyes.stage?.pose;
    if (pose?.animation === 'rack-grab' && pose.animationTick !== this.tried && has === 'bat' && f.weapon) {
      this.tried = pose.animationTick;
      const untilTest = (pose.animationTick + 81 - now) / 60;
      if (untilTest > 0) f.act(blowOf(slot.id, 0), untilTest,
        [x + Math.sin(f.intent.yaw), y + 0.25, z + Math.cos(f.intent.yaw)], toolOf(f.weapon));
    }
    if (a && !f.sheet.unharmed && a.started !== this.struck) {
      this.struck = a.started;
      if (action(a.actionId).category === 'melee') {
        const bare = !carried(a.actionId);
        const combo = a.combo ?? this.nextBare++;
        const move = a.style === 'roundhouse' ? 'forehand' : bare ? unarmed(a.actionId, combo) : blowOf(a.actionId, combo);
        const tool: Tool = bare ? tools.none : toolOf(f.weapon!);
        // A swing at nothing goes as far as arms and weapon reach: any nearer, and the hands with the end of the handle would come to her neck.
        // And on the run it is where she will be by then.
        const hit = Math.max(1, a.activeAt - now + 1) / 60, on = Math.max(0, f.intent.vx * Math.sin(f.intent.yaw) + f.intent.vz * Math.cos(f.intent.yaw)) * hit, far = Math.max(0.8, tool.reach + 1.1 * f.s.upper + f.s.fore) + 0.15 + on;
        const point = contact ?? (bare ? undefined : [x + Math.sin(f.intent.yaw) * far, y + 0.05, z + Math.cos(f.intent.yaw) * far]);
        // The studio mark is the sweet spot, 13 cm below the bat's end.
        if (has === 'bat') tool.reach = 0.752 * f.weapon!.scale;
        if (has === 'axe') { tool.reach = 0.8 * f.weapon!.scale; tool.long = tool.reach; }
        // With somebody so near the end of the handle would come to her neck: she hits with the root of the blade.
        const shorten = has === 'shovel' || has === 'katana' || (has === 'bat' && move === 'backhand');
        if (shorten && point && Math.hypot(point[0] - x, point[2] - z) < 1) tool.long = tool.reach;
        f.act(move, hit, point, tool);
      }
    }
    if (contact && a && f.actor.name) {
      f.actor.target = contact;
      f.actor.opponent = true;
      return Math.atan2(contact[0] - x, contact[2] - z);
    }
    if (def.category !== 'ranged') return void (this.kick = 0);
    if (this.kick && now >= this.kick) { this.kick = 0; f.shoot(); }
    if (until > now && until !== this.filling) f.reload((until - now) / 60);
    this.filling = until;
    const shot = run.running[side], due = shot && !shot.resolved, aims = run.gunReady.ticks > 0 || now < run.gunReady.until || due;
    if (!aims || (until > now && !f.hold)) {
      if (this.at) f.lower();
      return void (this.at = undefined);
    }
    // A point of the game's line of aim at the height of a chest.
    const way = due ? shot.aim : run.loadout.state[side].aim, fresh = !this.at;
    this.at ??= [0, 0, 0];
    this.at[0] = x + way.x * 8; this.at[1] = y + 0.3; this.at[2] = z + way.z * 8;
    if (fresh || (!f.hold && f.actor.name !== 'aim' && f.actor.name !== 'load')) {
      f.aimAt(pulled, this.at);
      // Arms with a pistol turn only so far in a tick, as in every blow: with two more it is there.
      if (!f.hold) for (let k = 0; k < 2; k++) f.tick(1 / 60);
    }
    return Math.atan2(way.x, way.z);
  }
}
