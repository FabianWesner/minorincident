import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { panicsFromFire } from '../../sim/status/behaviour';
import { StrikeContacts } from './motion/StrikeContacts';
import type { CrowdLayers } from './CrowdLocomotion';
import type { GaitStyle } from './CourierGroundContacts';
import { EntityCache, fixedEpoch, type EpochClock } from '../EntityCache';
import { humanKnockdown, infectedStrikes } from '../../data/motionTimings';
import { personalHash } from '../../core/agent';
import { infectedTraits } from '../../data/infected';
type SpecialAttack = NonNullable<NonNullable<EntitySnapshot['infected']>['specialAttack']>;

const ease = (u: number): number => {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
};
/** Visible flinch per hit: short enough that every click of a fast combo reads as its own recoil. */
export const flinchSeconds = 0.3;
/** Stagger window: at least the flinch minimum, or the longer authored shove/reaction window. */
export const staggerSpanSeconds = (reaction: { started: number; until: number }): number =>
  Math.max(flinchSeconds, (reaction.until - reaction.started) / 60);
/** Normalised clip span for a light reaction (playing the stagger clip over the whole shove window). */
export const reactionClipSeconds = (lying: boolean, reaction: { started: number; until: number; heavy: boolean }, clip: string): number =>
  reaction.heavy ? (lying ? humanKnockdown.fallS : 0.48) : clip.startsWith('stagger-') ? staggerSpanSeconds(reaction) : flinchSeconds;
/**
 * The zombie move set on top of the baked infected clips (presentation only, never read by the sim):
 * walkers drag one foot, runners lurch, attacks coil and lunge into a grab, light hits flinch for at most
 * 0.30 s on planted feet. Knockdown/get-up stay with heavy reactions (deaths, finishers, blasts).
 */
export class InfectedMoves {
  constructor(private readonly epochs: EpochClock = fixedEpoch) {}
  private readonly strikes = new EntityCache<number>(() => this.epochs());
  private readonly contacts = new StrikeContacts();
  private readonly planted = new WeakMap<NonNullable<CrowdLayers['technique']>, boolean>();
  private readonly layers: CrowdLayers = {};
  private readonly style: GaitStyle = {};
  /**
   * PO "Infected recover": a knocked-down infected is down, not dead. Once its fall has settled it stirs in short irregular
   * twitches (the end of the fall clip rewound a few percent), stronger in the last 2 s before it gets up. Returns the phase
   * to subtract from the fall clip; 0 for the living and for permanent corpses.
   */
  static stir(e: EntitySnapshot, renderTick: number, fallSeconds: number): number {
    const b = e.infected;
    if (!b || b.state !== 'dead' || b.recoverAt < 0 || e.health.current > 0) return 0;
    const lying = (renderTick - b.deadAt) / 60 - fallSeconds;
    if (lying <= 0) return 0;
    const t = renderTick / 60 + e.id * 0.61,
      twitch = Math.max(0, Math.sin(t * 2.3) * Math.sin(t * 5.9 + e.id)) ** 3;
    return Math.min(1, lying) * twitch * ((b.recoverAt - renderTick) / 60 < 2 ? 0.14 : 0.06);
  }
  /** Flinch weight 0..1 for a light (non-heavy) reaction, 0 otherwise. */
  static flinch(e: EntitySnapshot, renderTick: number): number {
    const r = e.combat?.reaction;
    if (!r || r.heavy || e.health.current <= 0) return 0;
    // Gun stagger can be one simulation tick by design. Keep a separate, fixed visual window so every hit is readable.
    const age = (renderTick - r.started) / 60,
      duration = flinchSeconds;
    if (age < 0 || age >= duration) return 0;
    return age < duration * 0.12 ? ease(age / (duration * 0.12)) : 1 - ease((age - duration * 0.12) / (duration * 0.88));
  }
  /** Ordinary melee stagger uses its authored side pose; bullets retain the moving flinch layer. */
  static staggerClip(e: EntitySnapshot, renderTick: number, yaw: number): 'stagger-left' | 'stagger-right' | undefined {
    const r = e.combat?.reaction;
    if (
      !r ||
      r.heavy ||
      r.until - r.started <= 1 ||
      e.health.current <= 0 ||
      renderTick < r.started ||
      renderTick - r.started >= staggerSpanSeconds(r) * 60
    )
      return;
    const side = r.direction.x * Math.sin(yaw) + r.direction.z * Math.cos(yaw);
    return side < 0 ? 'stagger-left' : 'stagger-right';
  }
  /**
   * Layers and gait style for one infected figure. `gait` is the displayed locomotion clip (or undefined when standing),
   * `windup` the archetype's windup in seconds, `yaw` the presented heading.
   */
  sample(
    e: EntitySnapshot,
    state: string,
    until: number,
    windup: number,
    renderTick: number,
    yaw: number,
    speed: number,
    gait: string | undefined,
    lurchScale = 1,
    world?: SimWorld,
  ): { layers: CrowdLayers; style: GaitStyle } {
    const layers = this.layers,
      style = this.style;
    this.resetLayers(e, gait);
    if (infectedTraits(e.archetype)?.riotShield && (e.combat?.shieldBrokenUntil ?? 0) > renderTick) {
      const age = renderTick - (e.combat?.shieldBrokenAt ?? renderTick),
        remain = (e.combat?.shieldBrokenUntil ?? renderTick) - renderTick;
      layers.shieldBreak = ease(Math.min(1, age / 10, remain / 10));
    }
    this.strikeLayers(e, state, until, windup, renderTick);
    // A turn can pull a departing toe inward before the gait phase advances.
    style.minLift = (state === 'chase' || state === 'attack') && !e.infected?.legLost && gait !== 'crawl' ? 0.035 : undefined;
    const strike = layers.technique;
    if (strike && strike.move !== 'flail' && strike.move !== 'ankle' && strike.move !== 'snap') {
      // An approach already has a gait swing. Stopping at impact must not spawn
      // an extra step on a planted foot halfway through the strike.
      if (!this.planted.has(strike)) this.planted.set(strike, speed <= 0.06);
      layers.strikeStep = this.planted.get(strike);
      // A runner shuffling in the ring should retain a support foot instead of
      // inheriting the airborne interval of the sprint clip.
      style.footRoll = 0;
      if (speed < 3.6) {
        style.stance = 0.68;
        style.maxSwing = 0.18;
        style.maxLift = 0.055;
      }
      if (world) layers.strikeContacts = this.contacts.prepare(world, e);
    }
    const special = e.infected?.specialAttack;
    if (special) this.specialLayers(special, renderTick);
    if (e.archetype === 'infected.gorilla') {
      // The knuckle solve owns a gorilla's arms: no biped throw or chest-beat rotations on top of it.
      layers.chestBeat = layers.throwPose = 0;
      // A fallen body lies as its clip lays it down.
      if (state !== 'dead') layers.knuckle = { move: special?.move, tick: special ? renderTick - special.startTick : 0 };
    }
    const flinch = InfectedMoves.flinch(e, renderTick);
    if (flinch) {
      const d = e.combat!.reaction!.direction,
        c = Math.cos(yaw),
        s = Math.sin(yaw);
      layers.flinch = flinch;
      layers.hitX = d.x * c - d.z * s;
      layers.hitZ = d.x * s + d.z * c;
      // A knuckle walker braces on its fists: the full biped recoil would throw them off the floor.
      if (layers.knuckle) layers.flinch = flinch * 0.35;
    }
    if (gait) {
      // Walkers (below run speed) shamble on a dragged foot; frail runners still favour it; the average tier lurches.
      if (speed <= 2.6) {
        style.drag = 0.85;
        layers.lurch = 0.3;
      } else if (gait === 'infected-frail') {
        style.drag = 0.45;
        layers.lurch = 0.25;
      } else if (gait === 'infected-lurch' || gait === 'infected-run' || gait === 'run') layers.lurch = 1;
      else layers.lurch = 0.35;
      const habit = personalHash(e.agent?.key ?? e.id, 771);
      layers.lurch *= lurchScale * (0.68 + habit * 0.54);
      if (style.drag) style.drag *= 0.7 + 0.46 * habit;
    }
    // A knuckle walker carries its weight over four limbs: no biped lurch or dragged foot.
    if (layers.knuckle) layers.lurch = style.drag = 0;
    return { layers, style };
  }
  /** Clear the reused layer/style records for a new figure. */
  private resetLayers(e: EntitySnapshot, gait: string | undefined): void {
    const layers = this.layers,
      style = this.style;
    layers.maxBodyLean = undefined;
    layers.lean =
      layers.roll =
      layers.lunge =
      layers.lurch =
      layers.flinch =
      layers.chestBeat =
      layers.trunkSwipe =
      layers.throwPose =
      layers.shieldBreak =
      layers.heavyGait =
      layers.heavyStride =
      layers.heavyRun =
        0;
    layers.heavyBody = layers.heavyAir = undefined;
    layers.heavyClip = layers.heavyMove = undefined;
    layers.attack = undefined;
    layers.knuckle = undefined;
    layers.attackStyle = undefined;
    layers.technique = undefined;
    layers.strikeContacts = undefined;
    layers.strikeStep = undefined;
    style.drag = 0;
    style.dragFoot = e.id % 2;
    style.stance =
      style.knee =
      style.maxSwing =
      style.stepRate =
      style.maxLift =
      style.pelvisHeight =
      style.widen =
      style.kneeOut =
      style.footRoll =
        undefined;
    // Broad infected soles settle flat during contact attacks instead of rolling a toe across the floor.
    if (!gait) style.footRoll = 0;
  }
  /** Lunge-grab: coil back through the windup, throw the body at the target as it ends, recover after the hit. */
  private strikeLayers(e: EntitySnapshot, state: string, until: number, windup: number, renderTick: number): void {
    const layers = this.layers;
    const b = e.infected,
      strike = b?.strike,
      tactic = b?.tactic;
    const reaction = e.combat?.reaction;
    if (state === 'chase' && !(reaction?.heavy && renderTick < reaction.until) && panicsFromFire(e, renderTick)) {
      this.strikes.delete(e.id);
      if (!b?.legLost && !infectedTraits(e.archetype)?.view?.crawls) {
        const cycle = (renderTick + e.id * 13) / 32;
        const count = Math.floor(cycle);
        layers.attack = cycle - count;
        layers.technique = { move: 'flail', count, side: count % 2 ? 1 : -1, windup: 16 };
        layers.strikeStep = false;
      }
      return;
    }
    if (state === 'chase' && tactic && tactic.until > renderTick) {
      const remaining = tactic.until - renderTick;
      const weight = ease(remaining / 6) * ease((10 - remaining) / 3);
      if (tactic.kind === 'feint') {
        layers.lunge = 0.12 * weight;
        layers.throwPose = -0.6 * weight;
      }
      if (tactic.kind === 'wait') layers.roll = 0.16 * weight;
      if (tactic.kind === 'recoil' || tactic.kind === 'backstep') {
        layers.flinch = weight * 0.83;
        layers.hitX = -1;
        layers.hitZ = 0.36;
      }
    }
    if (strike) {
      if (state !== 'attack' && (state !== 'chase' || strike.endedAt === undefined)) return;
      const recovery = Math.min(42, infectedStrikes[strike.move].recovery);
      const after = strike.endedAt === undefined ? 0 : Math.max(0, renderTick - strike.endedAt);
      if (after >= recovery) return;
      const p = Math.max(0, Math.min(1, 1 - (until - renderTick) / strike.windup));
      // Desynchronise the gather, never the active key. Extended travel holds that key to actual resolution.
      const offset = personalHash(e.agent?.key ?? e.id, strike.count) - 0.5;
      if (strike.move === 'ankle' || strike.move === 'snap') {
        layers.attack = 0.5 * (p + offset * p * (1 - p) + after / recovery);
      } else {
        const peak = Math.round(strike.windup * 0.56) / strike.windup;
        const segment = p < peak ? p / peak : (p - peak) / (1 - peak);
        const beat = segment + offset * segment * (1 - segment);
        layers.attack = (p < peak ? 0.28 * beat : 0.28 + 0.22 * beat) + (0.5 * after) / recovery;
      }
      layers.technique = strike;
      return;
    }
    if (state === 'attack') this.strikes.set(e.id, until);
    const strikeAt = this.strikes.get(e.id);
    if (state === 'attack' && strikeAt !== undefined) {
      const p = Math.max(0, Math.min(1, 1 - (strikeAt - renderTick) / Math.max(1, windup * 60)));
      layers.attack = 0.5 * p;
      layers.lunge = p < 0.78 ? -0.08 * ease(p / 0.78) : -0.08 + 0.26 * ease((p - 0.78) / 0.22);
    } else if (strikeAt !== undefined) {
      // The sim may have struck while the interpolated render clock is still in its preceding tick.
      const since = renderTick - strikeAt;
      if (since >= -1 && since < 27 && state !== 'dead') {
        layers.attack = 0.5 + (0.5 * Math.max(0, since)) / 27;
        layers.lunge = 0.18 * (since < 6 ? 1 : 1 - ease((since - 6) / 21));
      } else this.strikes.delete(e.id);
    }
    if (layers.attack !== undefined) {
      layers.attackStyle = e.infected?.legLost ? 2 : (infectedTraits(e.archetype)?.view?.attackStyle ?? 0);
    }
  }
  /** Signature-move tells: Alpha charge/roar/pounce/slam/bash, gorilla beats and throws, elephant swipes/stomps/trumpets. */
  private specialLayers(special: SpecialAttack, renderTick: number): void {
    const layers = this.layers;
    if (special.move === 'alpha.charge' && special.stage === 'telegraph') {
      const windup = ease((renderTick - special.startTick) / Math.max(1, special.activeTick - special.startTick));
      layers.lean = -0.18 * windup;
      layers.lunge = -0.12 * windup;
    }
    if (special.move === 'gorilla.roar' && special.stage === 'telegraph')
      layers.chestBeat = Math.max(0.001, (renderTick - special.startTick) / 60);
    if (special.move === 'elephant.swipe') {
      const windup = Math.max(0, Math.min(1, (renderTick - special.startTick) / (special.activeTick - special.startTick)));
      const recovery = Math.max(0, Math.min(1, (renderTick - special.activeTick) / 36));
      layers.trunkSwipe = special.stage === 'telegraph' ? (-Math.PI / 3) * ease(windup) : (Math.PI / 3) * Math.sin(Math.PI * recovery);
    }
    if (
      special.move === 'gorilla.grab-throw' ||
      special.move === 'alpha.grab-human' ||
      special.move === 'alpha.grab-throw' ||
      special.move === 'alpha.living-missile' ||
      special.move === 'alpha.barrage'
    ) {
      const windup = Math.max(0, Math.min(1, (renderTick - special.startTick) / Math.max(1, special.activeTick - special.startTick)));
      layers.throwPose = special.stage === 'telegraph' ? windup * 1.8 : Math.max(0, 1 - (renderTick - special.activeTick) / 30) * 1.8;
    }
    if (special.stage === 'telegraph') {
      const progress = ease((renderTick - special.startTick) / Math.max(1, special.activeTick - special.startTick));
      if (special.move === 'alpha.ground-slam') layers.throwPose = progress * 2;
      if (special.move === 'alpha.roar') {
        layers.lean = -0.2 * progress;
        layers.lunge = -0.1 * progress;
      }
      if (special.move === 'alpha.pounce') {
        layers.lean = -0.3 * progress;
        layers.lunge = -0.18 * progress;
      }
      if (special.move === 'alpha.shield-bash') {
        layers.throwPose = 0.7 * progress;
        layers.lean = -0.15 * progress;
      }
      // Elephant: rears back before the stomp; raises the trunk (head up) before the trumpet.
      if (special.move === 'elephant.stomp') {
        layers.lean = -0.32 * progress;
        layers.lunge = -0.1 * progress;
      }
      if (special.move === 'elephant.trumpet') {
        layers.lean = -0.18 * progress;
        layers.trunkSwipe = (-Math.PI / 4) * progress;
      }
    }
  }
}

/** Seconds of the `get-up` clip of a heavy reaction: the rest of the reaction after its 0.7 s knockdown (0.64 s for a
 * hit; the slower recovery stand-up of InfectedSystem.recover, `infectedRecovery.getUpS`, reads as getting up). */
export const getUpSpan = (reaction: { started: number; until: number; downS?: number }) =>
  Math.max(0.3, (reaction.until - reaction.started) / 60 - 0.7 - (reaction.downS ?? 0));
