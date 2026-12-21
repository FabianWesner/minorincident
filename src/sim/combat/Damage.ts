import type { DamagePolicyEvent, DamagePolicyReply } from './damagePolicy';
import { ClaimPoint } from '../core/ClaimPoint';
import { vehicleTraits } from '../../data/vehicles';
import { phaseOf } from '../../core/agent';
import { keyed } from '../world/AgentKeys';
import { ticks, ticksCeil, type Vec2 } from '../../core/maths';
import { alphaDamageMultiplier, infectedDef, infectedTraits, riotShieldResponse, specialMoveOfAction } from '../../data/infected';
import { actionTraits, environmentalFireIds } from '../../data/actions/catalog';
import { storyProtected } from '../targeting/storyProtection';
import { friendlyCapable } from './friendlyFire';
import { Status } from '../status/Status';
import { combatHeightReachable } from '../targeting/height';
// Splash falloff/impulse adapted from Bruno Simon folio-2025 Explosions.js (MIT, 41046b5).
import type { EntitySnapshot, GameEvent } from '../world/types';
import type { SimWorld } from '../root/SimWorld';
import { dHypot, dCos, dSin } from '../../core/deterministicMath';
import { worldFlag } from '../level/worldFlags';
import { npcStep } from '../locomotion/walk';
import { BodyDamage, type BodyContact } from './BodyDamage';
import { knockbackProfile, reactionTicksFor } from './knockback';
import { fallsLikeHuman, humanKnockdownWindow, knockdownTicksFor } from '../body/motion';
import { courierKnockdownGuard } from '../../data/motionTimings';
import { courierProtected } from './courierGuard';
export interface DamageEvent {
  attackId: number;
  actionId: string;
  sourceId: number;
  targetId: number;
  origin: Vec2;
  direction: Vec2;
  /** Launch point retained by swept bullets; origin may be the last flight segment. */
  shotOrigin?: Vec2;
  /** Authored melee beat at the active tick. */
  combo?: number;
  pelletRays?: Vec2[]; // Connected rays only. Aim carries the centroid and pitch.
  aim?: { x: number; y?: number; z: number };
  direct?: boolean;
  part?: 'leg';
  radius?: number;
  spread?: number;
  base: number;
  multiplier: number;
  type: 'melee' | 'bullet' | 'explosive' | 'status' | 'vehicle' | 'prop' | 'projectile';
  knockback: number;
  stagger: number;
  /** Per-beat knockback reaction window (ticks); absent = action/stagger window. */
  knockbackTicks?: number;
  /** Authored melee impact freeze (render-only); absent = 50 ms. */
  hitStopMs?: number;
  knockdown?: boolean;
  /** Physical enemy moves use the shared hurt state without civilian infection/grab. */
  knockdownTicks?: number;
  /** Crowd sweep (roundhouse): keeps its authored shove/stagger beyond the normal-hit caps, without a knockdown. */
  sweep?: boolean;
  /** A lethal hit kills an infected for good (a burning DoT); explosive hits always do (PO "Infected recover"). */
  permanent?: boolean;
  /** Story hit admission can reserve a body or just its head through a scripted beat. */
  protectParts?: 'all' | 'head';
  /** Fire damage leaves ash; permanence alone also applies to bosses and explosives. */
  fire?: boolean;
  /** Arena scenery the boss runs into: takes no arena boss scaling. */
  arenaScenery?: boolean;
  /** A thrown object (stone, debris, car): it hurts whoever it strikes, the thrower's own side included. */
  thrown?: boolean;
}
/** A knocked-down infected that will get up again (PO "Infected recover"): 0 HP, yet not a corpse. */
export function downed(e: EntitySnapshot): boolean {
  return e.health.current <= 0 && (e.infected?.recoverAt ?? -1) >= 0;
}
const lethal = (hit: DamageEvent) => hit.type === 'explosive' || !!hit.permanent;
/** Directional shields only stop front bullets; splash is radial and ignores shields. */
export function damageAmount(
  hit: DamageEvent,
  target: EntitySnapshot,
  shieldOpen = false,
  shieldFaceDot = 0.5,
  levelDirectScale = false,
): number {
  let amount = baseDamageAmount(hit, target, shieldOpen, shieldFaceDot, levelDirectScale);
  const act = actionTraits(hit.actionId),
    traits = infectedTraits(target.archetype);
  if (traits?.alpha) {
    let multiplier = alphaDamageMultiplier(act?.vsAlpha, hit.type);
    if (target.infected?.alphaType === 'armoured' && hit.type === 'bullet') {
      const dx = hit.origin.x - target.transform.x,
        dz = hit.origin.z - target.transform.z,
        distance = dHypot(dx, dz);
      const front = distance ? (dx * dCos(target.transform.yaw) - dz * dSin(target.transform.yaw)) / distance : 1;
      if (front >= 0.5) multiplier = 0.25;
    }
    if (target.infected?.specialAttack?.stage === 'recovery') multiplier *= 1.5;
    return Math.max(0, amount * multiplier);
  }
  // PO 2026-11-11 ("almost unlimited health"): the armored plate is the armor. Front hits take half damage, flank/rear
  // hits full; the plate no longer stacks with the generic armor factor (it was 25 % × 50 % = 12.5 % from the front).
  if (target.infected?.special === 'armor') {
    if (!act?.fire && hit.type !== 'explosive' && hit.type !== 'status') {
      const dx = hit.origin.x - target.transform.x,
        dz = hit.origin.z - target.transform.z,
        distance = dHypot(dx, dz);
      if (!distance || (dx * dCos(target.transform.yaw) - dz * dSin(target.transform.yaw)) / distance >= 0.5) amount *= 0.5;
    }
    return Math.max(0, amount);
  }
  if (hit.type !== 'status') amount *= 1 - (target.combat?.armor ?? 0);
  return Math.max(0, amount);
}
/** Common base, environmental scaling and directional shield calculation before archetype resistance. */
export function baseDamageAmount(
  hit: DamageEvent,
  target: EntitySnapshot,
  shieldOpen = false,
  shieldFaceDot = 0.5,
  levelDirectScale = false,
): number {
  let amount = hit.base * hit.multiplier;
  const act = actionTraits(hit.actionId),
    traits = infectedTraits(target.archetype);
  // Preserve the old 4.5 direct tick against the campaign Mega and arena bosses.
  if (act?.bossDirectScale !== undefined && hit.type === 'bullet' && levelDirectScale) amount *= act.bossDirectScale;
  const fireScale = traits?.fireScale;
  if (fireScale && (hit.fire || !!act?.fire || (!!fireScale.environmental && environmentalFireIds.has(hit.actionId))))
    amount *= fireScale.factor;
  // E11 environmental blasts retain 30% player damage; E07 enemy bursts keep their authored damage.
  if (
    hit.type === 'explosive' &&
    target.kind === 'player' &&
    (target.id === hit.sourceId || !hit.actionId.startsWith('infected.'))
  )
    amount *= 0.3;
  if (hit.type === 'bullet' && target.combat?.shield && !shieldOpen) {
    const dx = hit.origin.x - target.transform.x,
      dz = hit.origin.z - target.transform.z,
      distance = dHypot(dx, dz);
    const dot = distance ? (dx * dCos(target.transform.yaw) - dz * dSin(target.transform.yaw)) / distance : 1;
    if (dot >= shieldFaceDot - 1e-8) return 0;
  }
  return amount;
}
export class Damage {
  private decide<V>(
    slot: ClaimPoint<number, V>,
    hook: ((world: SimWorld, event: DamagePolicyEvent) => DamagePolicyReply | undefined) | undefined,
    event: DamagePolicyEvent,
    select: (reply: DamagePolicyReply) => V | undefined,
  ): V | undefined {
    return slot.ask(event.targetId, () => {
      const reply = hook?.(this.world, event),
        value = reply && select(reply);
      if (value !== undefined) slot.claim(event.targetId, value);
    });
  }
  private readonly interruption = new ClaimPoint<number, DamageEvent>();
  private readonly staggerRequest = new ClaimPoint<number, number>();
  private readonly forcedReaction = new ClaimPoint<number>();
  private readonly flinchRequest = new ClaimPoint<number>();
  private readonly heavyRequest = new ClaimPoint<number>();
  private interruptHit(hit: DamageEvent, targetId: number, protectedWindup: boolean): DamageEvent {
    return (
      this.decide(
        this.interruption,
        this.world.hooks.hitResponse,
        { type: 'damage.interrupting', tick: this.world.tick, hit, targetId, protectedWindup },
        reply => reply.hit,
      ) ?? hit
    );
  }
  private adjustedStagger(hit: DamageEvent, targetId: number, stagger: number): number {
    return (
      this.decide(
        this.staggerRequest,
        this.world.hooks.hitResponse,
        { type: 'damage.stagger.preparing', tick: this.world.tick, hit, targetId, stagger },
        reply => reply.stagger,
      ) ?? stagger
    );
  }
  private reactionForced(hit: DamageEvent, targetId: number): boolean {
    return (
      this.decide(
        this.forcedReaction,
        this.world.hooks.hitResponse,
        { type: 'damage.reaction.considering', tick: this.world.tick, hit, targetId },
        reply => reply.claim,
      ) === true
    );
  }
  private flinchSuppressed(hit: DamageEvent, targetId: number): boolean {
    return (
      this.decide(
        this.flinchRequest,
        this.world.hooks.hitResponse,
        { type: 'damage.flinch.considering', tick: this.world.tick, hit, targetId },
        reply => reply.claim,
      ) === true
    );
  }
  private heavySuppressed(hit: DamageEvent, targetId: number): boolean {
    return (
      this.decide(
        this.heavyRequest,
        this.world.hooks.hitResponse,
        { type: 'damage.heavy.considering', tick: this.world.tick, hit, targetId },
        reply => reply.claim,
      ) === true
    );
  }
  private readonly floorRequest = new ClaimPoint<number>();
  private flooringHeld(hit: DamageEvent, targetId: number): boolean {
    return (
      this.decide(
        this.floorRequest,
        this.world.hooks.crowdImpact,
        { type: 'damage.floor.considering', tick: this.world.tick, hit, targetId },
        reply => reply.claim,
      ) === true
    );
  }
  private readonly factionHit = new ClaimPoint<number>();
  private readonly poise = new ClaimPoint<number>();
  private readonly knockdown = new ClaimPoint<number>();
  private readonly kickSweep = new ClaimPoint<number>();
  private factionAllowed(hit: DamageEvent, targetId: number, sourceId: number): boolean {
    return (
      this.decide(
        this.factionHit,
        this.world.hooks.crowdImpact,
        { type: 'damage.faction.considering', tick: this.world.tick, hit, targetId, sourceId },
        reply => reply.claim,
      ) === true
    );
  }
  private poiseHeld(hit: DamageEvent, targetId: number, sourceId: number): boolean {
    return (
      this.decide(
        this.poise,
        this.world.hooks.crowdImpact,
        { type: 'damage.poise.preparing', tick: this.world.tick, hit, targetId, sourceId },
        reply => reply.claim,
      ) === true
    );
  }
  private knockdownHeld(hit: DamageEvent, targetId: number, sourceId: number): boolean {
    return (
      this.decide(
        this.knockdown,
        this.world.hooks.crowdImpact,
        { type: 'damage.knockdown.preparing', tick: this.world.tick, hit, targetId, sourceId },
        reply => reply.claim,
      ) === true
    );
  }
  private completeAuthoredKick(hit: DamageEvent, targetId: number, bodyId: number, from: Vec2): boolean {
    return (
      this.decide(
        this.kickSweep,
        this.world.hooks.crowdImpact,
        { type: 'damage.kick.sweeping', tick: this.world.tick, hit, targetId, bodyId, from },
        reply => reply.claim,
      ) === true
    );
  }
  private readonly screenedHit = new ClaimPoint<number, DamageEvent>();
  private readonly admission = new ClaimPoint<number>();
  private screenAuthoredHit(hit: DamageEvent, targetId: number): DamageEvent {
    return (
      this.decide(
        this.screenedHit,
        this.world.hooks.hitAdmission,
        { type: 'damage.screening', tick: this.world.tick, hit, targetId },
        reply => reply.hit,
      ) ?? hit
    );
  }
  private admitsHit(hit: DamageEvent, targetId: number): boolean {
    return (
      this.decide(
        this.admission,
        this.world.hooks.hitAdmission,
        { type: 'damage.admitting', tick: this.world.tick, hit, targetId },
        reply => reply.claim,
      ) !== true
    );
  }
  get god(): boolean {
    return this.world.debug.god;
  }
  set god(enabled: boolean) {
    this.world.debug.god = enabled;
  }
  /** QA: damage the god cheat absorbed from the courier (before armour), so immortal playtests can judge fairness. Never read by the sim. */
  godAbsorbed = 0;
  private amount(hit: DamageEvent, target: EntitySnapshot): number {
    // Shared riot counter: a flinch lowers the shield, and a muzzle inside its
    // forward edge can shoot past it at contact distance. Hit origins are body
    // centres: 0.8 m includes the raised gun's barrel and the shield offset.
    const origin = hit.shotOrigin ?? hit.origin;
    const glance = this.shieldGlance(hit, target);
    const open =
      !!target.combat?.shield &&
      (glance ||
        Status.stunned(target, this.world.tick) ||
        this.world.tick < (target.combat.shieldBrokenUntil ?? 0) ||
        dHypot(origin.x - target.transform.x, origin.z - target.transform.z) <= target.combat.radius + 0.8);
    const faceDot = infectedTraits(target.archetype)?.riotShield ? dCos((riotShieldResponse.faceHalfAngleDeg * Math.PI) / 180) : 0.5;
    const directionalHit = target.combat?.shield && hit.shotOrigin ? { ...hit, origin } : hit;
    let amount =
      this.world.systems.combat!.authoredDamageAmount(directionalHit, target.id, open, faceDot) ??
      damageAmount(directionalHit, target, open, faceDot, this.world.hooks.actorCombat?.(this.world, target)?.directScale);
    const levelScale = this.world.hooks.damageScale?.(this.world, target, hit);
    if (levelScale !== undefined) amount *= levelScale;
    return glance ? amount * riotShieldResponse.chipFraction : amount;
  }
  /** True only for an actual frontal riot shield firearm hit outside contact and break windows. */
  private shieldGlance(hit: DamageEvent, target: EntitySnapshot): boolean {
    if (
      !infectedTraits(target.archetype)?.riotShield ||
      !target.combat?.shield ||
      hit.type !== 'bullet' ||
      Status.stunned(target, this.world.tick) ||
      this.world.tick < (target.combat.shieldBrokenUntil ?? 0)
    )
      return false;
    const origin = hit.shotOrigin ?? hit.origin,
      dx = origin.x - target.transform.x,
      dz = origin.z - target.transform.z,
      distance = dHypot(dx, dz);
    if (distance <= target.combat.radius + 0.8) return false;
    const dot = distance ? (dx * dCos(target.transform.yaw) - dz * dSin(target.transform.yaw)) / distance : 1;
    return dot >= dCos((riotShieldResponse.faceHalfAngleDeg * Math.PI) / 180) - 1e-8;
  }
  /** Resolved hit records, body state and loose parts (BodyDamage). */
  readonly body: BodyDamage;
  constructor(private readonly world: SimWorld) {
    this.body = new BodyDamage(world);
  }
  apply(hit: DamageEvent): number {
    const target = this.world.entities.get(hit.targetId),
      source = this.world.entities.get(hit.sourceId);
    if (!target || !source) return 0;
    const act = actionTraits(hit.actionId),
      traits = infectedTraits(target.archetype);
    const playerLitFire = environmentalFireIds.has(hit.actionId) && !!source.playerDamageSource;
    if (target.combat?.statuses.some(status => status.kind === 'burning') || playerLitFire) hit = { ...hit, permanent: true, fire: true };
    const screened = this.screenHit(hit, target, source, act);
    if (!screened) return 0;
    const routed = this.routeHit(screened, target, source, act, traits);
    if (!routed) return 0;
    const armour = this.armourHit(routed.hit, target, act);
    if (!armour) return 0;
    hit = armour.hit;
    const { shieldGlance, shieldBreak } = armour;
    const wasAlive = target.health.current > 0;
    const amount = this.dealtAmount(hit, target, source);
    const shieldBlocked = amount.shieldBlocked;
    // Keep ordinary player melee in reach even after knockback upgrades. Special
    // kicks/ground slam retain their authored shove; raw damage is never a finisher.
    const special = hit.knockdown || !!act?.shove;
    const normal = source.id === 1 && hit.type === 'melee' && !special && !hit.sweep;
    const knockback = normal ? Math.min(1.2, hit.knockback) : hit.knockback;
    const stagger = this.adjustedStagger(hit, target.id, normal ? Math.min(0.25, hit.stagger) : hit.stagger);
    const event = {
      tick: this.world.tick,
      attackId: hit.attackId,
      actionId: hit.actionId,
      sourceId: hit.sourceId,
      targetId: hit.targetId,
      position: { ...target.transform },
      direction: { ...hit.direction },
      knockback,
      amount: amount.dealt,
      damageType: hit.type,
      ...(hit.type === 'vehicle' || hit.type === 'prop' ? { cause: hit.type } : {}),
    };
    this.world.events.emit({
      ...event,
      type: 'combat.hit',
      ...(shieldBlocked ? { blocked: true } : {}),
      ...(shieldGlance ? { shieldGlance: true } : {}),
      ...(shieldBreak ? { shieldBreak: true } : {}),
    });
    // Zone, wounds and cuts at the pre-reaction pose (the record's displacement starts here).
    const contact = this.body.contact(hit, target, source, amount.raw, amount.dealt);
    if (amount.dealt > 0 || this.reactionForced(hit, target.id)) {
      const reaction = {
        ...armour,
        target,
        source,
        act,
        traits,
        knockback,
        stagger,
        special,
        normal,
        alphaSoldierHit: routed.alphaSoldierHit,
      };
      this.react(reaction);
    }
    if (contact.cuts.length && target.health.current > 0) this.world.systems.infected?.onLimbLoss(target);
    if (hit.part === 'leg' && amount.dealt > 0) this.world.systems.infected?.loseLeg(target.id, this.world.systems.infected.gore);
    if (target.escort && target.health.current === 0) {
      this.world.systems.npcs?.escorts.down(target);
      this.body.falls(contact, target, source, wasAlive);
      this.body.resolve(contact, target, source, !!shieldBlocked, shieldGlance);
      return amount.dealt;
    }
    if (wasAlive && target.health.current === 0) {
      if (target.infected) target.infected.knockdowns = (target.infected.knockdowns ?? 0) + 1;
      // Default hits down infected; explosions and explicit permanent counters leave a corpse.
      // Lethal fire leaves a charred corpse (PO 12-19); head loss is a permanent death.
      const fireDeath = lethal(hit) && (hit.fire || !!act?.fire || act?.effect?.kind === 'fire');
      if (fireDeath && target.infected) this.body.char(target);
      const permanent = lethal(hit) || this.body.headLost(contact);
      const up = target.infected && this.world.systems.infected ? this.world.systems.infected.down(target, permanent) : -1;
      this.world.events.emit({ ...event, type: 'combat.kill', ...(up >= 0 ? { downed: up } : {}) } satisfies GameEvent);
    }
    this.body.falls(contact, target, source, wasAlive);
    this.body.resolve(contact, target, source, !!shieldBlocked, shieldGlance);
    return amount.dealt;
  }
  /** Guards before any damage: props, bosses, height, immunity, level melee values, the mounted-gun shield, armour, story protection, sight, and the downed-target finish. Null means no damage. */
  private screenHit(
    hit: DamageEvent,
    target: EntitySnapshot,
    source: EntitySnapshot,
    act: ReturnType<typeof actionTraits>,
  ): DamageEvent | null {
    if (target.environmentObject) return null; // placement parts own this prop's durability
    if (this.world.hooks.actorCombat?.(this.world, target)?.protectHit)
      hit = { ...hit, permanent: true, knockback: 0, stagger: 0, knockdown: false, knockdownTicks: 0, part: undefined };
    else if (act?.infectedKnockdownTicks !== undefined && target.faction === 'infected')
      hit = { ...hit, knockdownTicks: Math.max(hit.knockdownTicks ?? 0, act.infectedKnockdownTicks) };
    if (hit.type === 'melee' && !combatHeightReachable(source, target)) return null;
    if (this.world.hooks.damage?.immune?.(this.world, hit, source, target)) return null;
    const authoredBase = this.world.hooks.damage?.base?.(hit, source, act?.courierMelee);
    if (authoredBase !== undefined) hit = { ...hit, base: authoredBase };
    if (worldFlag(this.world, 'hostilesCalmed') && (source.infected || target.id === 1 || target.companion)) return null;
    if (this.world.systems.mountedGun?.placement.shielded && target.id === 1 && source.infected && this.world.systems.mountedGun?.mounted) {
      const gun = this.world.systems.mountedGun,
        dx = source.transform.x - target.transform.x,
        dz = source.transform.z - target.transform.z;
      const distance = dHypot(dx, dz) || 1;
      // The raised deck blocks ground melee; the rotating shield covers the forward hemisphere.
      if (hit.type === 'melee' && source.transform.y < target.transform.y - 1.2) return null;
      if ((dx * gun.aim.x + dz * gun.aim.z) / distance >= 0 && (hit.type !== 'melee' || distance > 2.2)) return null;
      // An infected which climbed the stair can reach the gunner from behind. Leave and clear the stairs.
      hit = { ...hit, base: hit.base * 0.25, knockback: 0, stagger: 0, knockdown: false, knockdownTicks: 0 };
    }
    // E31 hull attacks own infected melee against the APC; seated people are inside its armor.
    const transportId = target.id === 1 ? this.world.systems.vehicles?.active : target.passengerOf;
    if (
      target.hidden &&
      transportId != null &&
      source.kind === 'infected' &&
      hit.type === 'melee' &&
      !!vehicleTraits(this.world.entities.get(transportId)?.archetype)?.armoured
    )
      return null;
    if (storyProtected(this.world, target)) {
      // Only non-fighting story actors the mission strictly needs remain protected; fighters are never story-protected
      // (the level hooks keep only cast that must hand over an item or hold a story beat).
      if (hit.knockback > 0) this.world.knockback.apply(target, hit.direction, hit.knockback);
      return null;
    }
    if (
      target.id === 1 &&
      (hit.type === 'bullet' || hit.type === 'projectile') &&
      !this.world.systems.combat!.query.visible(hit.origin, target.transform)
    )
      return null;
    hit = this.screenAuthoredHit(hit, target.id);
    if (target.health.current <= 0) {
      // Explosives and lethal fire finish a downed infected in every level.
      const raw = downed(target) ? this.amount(hit, target) : 0;
      if (raw > 0) {
        const contact = this.body.contact(hit, target, source, raw, 0, true);
        if (!lethal(hit) && !this.body.headLost(contact)) {
          this.world.systems.infected!.down(target, false);
          this.body.resolve(contact, target, source, false, false);
          return null;
        }
        if (hit.fire || act?.fire || act?.effect?.kind === 'fire') this.body.char(target);
        this.world.systems.infected!.down(target, true);
        this.groundKill(hit, target, contact, source);
      }
      return null;
    }
    return hit;
  }
  /** The finishing hit on a downed infected: its kill event and resolved record. */
  private groundKill(hit: DamageEvent, target: EntitySnapshot, contact: BodyContact, source: EntitySnapshot): void {
    this.world.events.emit({
      type: 'combat.kill',
      tick: this.world.tick,
      attackId: hit.attackId,
      actionId: hit.actionId,
      sourceId: hit.sourceId,
      targetId: hit.targetId,
      position: { ...target.transform },
      direction: { ...hit.direction },
      knockback: hit.knockback,
      amount: 0,
      damageType: hit.type,
    });
    this.body.resolve(contact, target, source, false, false);
  }
  /** Faction and friendly-fire rules, light-firearm poise, and hits that civilians, the companion and escorts take their own way. Null means no damage. */
  private routeHit(
    hit: DamageEvent,
    target: EntitySnapshot,
    source: EntitySnapshot,
    act: ReturnType<typeof actionTraits>,
    traits: ReturnType<typeof infectedTraits>,
  ): { hit: DamageEvent; alphaSoldierHit: boolean } | null {
    if (
      hit.type !== 'explosive' &&
      hit.type !== 'status' &&
      !hit.thrown &&
      target.faction === source.faction &&
      !this.factionAllowed(hit, target.id, source.id)
    )
      return null;
    // Friendly-capable bullets never damage the courier. No path produces such a hit today
    // (allies only ever aim at infected and hold fire through humans, HitQuery.alliedShotClear); the guard
    // makes the no-friendly-fire rule explicit at the damage seam.
    if ((hit.type === 'bullet' || hit.type === 'projectile') && target.id === 1 && friendlyCapable(source)) return null;
    // Light firearm hits still produce the one-frame visual reaction below, but
    // must not repeatedly cancel an attack cycle. Heavies and Alphas get a
    // longer shared poise window; ordinary infected can flinch at most once
    // every 0.8 s. Their final half-windup is committed even on the first hit.
    const brain = target.infected;
    const lightFirearmHit = (hit.type === 'bullet' || hit.type === 'projectile') && !act?.heavyFirearm;
    if (brain && lightFirearmHit && hit.stagger > 0 && !this.poiseHeld(hit, target.id, source.id)) {
      const heavy = !!this.world.hooks.actorCombat?.(this.world, target)?.heavyPoise || !!traits?.heavyPoise;
      const attack = brain.state === 'attack' || (!!brain.specialAttack && brain.specialAttack.stage === 'telegraph');
      const committed =
        brain.state === 'attack' && brain.until - this.world.tick <= Math.ceil((brain.strike?.windup ?? infectedDef(target.archetype ?? '').windup * 60) / 2);
      // Lunge poise (orchestrator 2026-12-17): a runner's windup shrugs off its first light hit; the next one that the
      // shared flinch cooldown lets through still cancels it.
      const lungePoise = brain.state === 'attack' && brain.special === 'lunge' && !brain.targetId && brain.poiseAttackId !== brain.attackId;
      if (attack && (heavy || committed || lungePoise)) {
        if (lungePoise && !heavy && !committed) brain.poiseAttackId = brain.attackId;
        hit = { ...hit, stagger: 0, knockback: 0, knockdown: false, knockdownTicks: 0 };
      } else if (this.world.tick < (brain.staggerReady ?? 0))
        hit = { ...hit, stagger: 0, knockback: 0, knockdown: false, knockdownTicks: 0 };
      else brain.staggerReady = this.world.tick + (heavy ? 90 : 48);
    }
    // PO 11-29: a human already turning is one of them; an infected blow must not "finish" the body on the ground.
    if (target.infection && source.infected) return null;
    const alphaSoldierHit = !!infectedTraits(source.archetype)?.alpha && target.civilian?.ally?.role === 'soldier';
    // Every allied fighter (soldiers, officers, firefighters, armed civilians/survivors and squad members) has real
    // health: infected blows, enemy/ambient explosions, fire and other hazards all reach the ordinary damage path below.
    // Friendly fire stays off for allies exactly as for the courier: the courier's own weapons, player-attributed hazards,
    // allied fighters and scripted friendly set pieces (tank/helicopter) never damage another allied fighter.
    const fightingAlly = !!target.civilian?.ally;
    if (fightingAlly && friendlyCapable(source)) return null;
    if (
      target.civilian &&
      !fightingAlly &&
      !alphaSoldierHit &&
      !hit.knockdownTicks &&
      // PO 2026-12-17 ("They need to be vulnerable like any other figure"): an infected's blow (human or animal) always
      // takes health from a living person, with or without a stagger.
      !(hit.stagger > 0 && hit.actionId.startsWith('infected.')) &&
      !(source.infected && hit.type === 'melee' && hit.actionId.startsWith('infected.'))
    ) {
      this.world.systems.npcs?.civilians.hit(target, hit.type);
      if (hit.type === 'explosive' && hit.knockback > 0)
        npcStep(this.world, target, hit.direction.x * hit.knockback, hit.direction.z * hit.knockback);
      return null;
    }
    if (target.companion) {
      this.world.systems.npcs?.companion.hit(target, hit.base * hit.multiplier);
      return null;
    }
    if (target.escort?.state === 'downed' || target.escort?.state === 'dead') return null;
    if (target.escort?.child) {
      target.health.current = Math.max(0, target.health.current - hit.base * hit.multiplier);
      if (!target.health.current) this.world.systems.npcs?.escorts.down(target);
      return null;
    }
    return { hit, alphaSoldierHit };
  }
  /** Mega rocket dedupe, the riot shield glance/break and the Mega stagger reaction. Null means no damage. */
  private armourHit(hit: DamageEvent, target: EntitySnapshot, act: ReturnType<typeof actionTraits>): ArmourResult | null {
    const floors = act?.floors;
    const pipeDown =
      !!floors && hit.type === 'explosive' && !!target.infected && target.health.current > 0 && !this.flooringHeld(hit, target.id);
    if (!this.admitsHit(hit, target.id)) return null;
    let shieldGlance = false,
      shieldBreak = false;
    if (this.shieldGlance(hit, target)) {
      shieldGlance = true;
      const stress = (target.combat!.shieldStress ?? 0) + Math.max(0, hit.base * hit.multiplier);
      if (stress >= riotShieldResponse.breakStress) {
        shieldBreak = true;
        target.combat!.shieldStress = 0;
        target.combat!.shieldBrokenAt = this.world.tick;
        target.combat!.shieldBrokenUntil = this.world.tick + riotShieldResponse.breakTicks;
        target.combat!.staggerUntil = Math.max(target.combat!.staggerUntil, target.combat!.shieldBrokenUntil);
        target.combat!.attacking = false;
        hit = { ...hit, knockback: Math.max(hit.knockback, riotShieldResponse.recoilM), stagger: Math.max(hit.stagger, 0.08) };
      } else {
        target.combat!.shieldStress = stress;
        hit = { ...hit, knockback: Math.max(hit.knockback, riotShieldResponse.recoilM), stagger: Math.max(hit.stagger, 0.08) };
      }
    }
    const committedAttack = target.infected?.specialAttack;
    const protectedWindup =
      !!committedAttack && committedAttack.stage !== 'recovery' && this.world.systems.infected!.protectsAttack(committedAttack.attackId);
    hit = this.interruptHit(hit, target.id, protectedWindup);
    return { hit, floors, pipeDown, shieldGlance, shieldBreak, protectedWindup };
  }
  /** The health a hit takes (after ally resistance, shields and god mode) and whether a riot shield blocked a bullet. */
  private dealtAmount(
    hit: DamageEvent,
    target: EntitySnapshot,
    source: EntitySnapshot,
  ): { dealt: number; raw: number; shieldBlocked: boolean | undefined } {
    let amount = this.amount(hit, target);
    const shieldBlocked = hit.type === 'bullet' && target.combat?.shield && amount === 0;
    if (target.combat?.allyResist !== undefined && hit.sourceId !== 1) amount *= target.combat.allyResist;
    const raw = amount;
    if (target.id === 1 && this.world.systems.combat?.effects.shielded(target.transform)) amount = 0;
    if (target.id === 1 && this.god && amount > 0) this.godAbsorbed += amount;
    if (target.id === 1 && (this.god || this.world.debug.inspectionGhost)) amount = 0;
    const down = target.survivor?.knockdown;
    if (target.id === 1 && down && this.world.tick < down.until) amount *= courierKnockdownGuard.damageScale;
    if (target.id === 1 && this.world.systems.player)
      amount = this.world.systems.player.damage(amount, this.world.tick, !!specialMoveOfAction(hit.actionId)?.independentHits);
    else {
      amount = Math.min(amount, target.health.current);
      target.health.current -= amount;
      if (amount > 0 && (source.id === 1 || source.playerDamageSource)) {
        if (target.infected) target.infected.hitByPlayer = true;
        else if (target.faction === 'environment') target.playerDamageSource = true;
      }
    }
    return { dealt: amount, raw, shieldBlocked };
  }
  /** The body's reaction to a landed hit: knockdowns, stagger, knockback, the infected flinch/heavy reaction, the pipe-bomb floor and hit-stop. */
  private react(r: HitReaction): void {
    const { hit, target, source, act, knockback, stagger, alphaSoldierHit, pipeDown, floors, protectedWindup } = r;
    // PO 11-29: a human an infected hits to 0 HP turns (same entity, ~3 s) instead of dying; fatalByInfected
    // leaves it at 1 HP, so none of the 'finished' branches below apply.
    if (target.civilian && target.health.current === 0 && source.infected)
      this.world.systems.npcs?.civilians.outbreak?.fatalByInfected(target, source.id);
    // Courier guard (motionTimings.courierKnockdownGuard): no re-knockdown while down or before she stood for 1 s.
    const heldKnockdown = this.knockdownHeld(hit, target.id, source.id) || courierProtected(target, this.world.tick);
    // PO 12-19: a human knockdown lasts the natural fall + get-up (data/motionTimings), never less than authored.
    const kd = (authored: number) => knockdownTicksFor(target, authored);
    if (hit.knockdownTicks && target.survivor && !heldKnockdown) {
      const until = Math.max(target.survivor.knockdown?.until ?? 0, this.world.tick + kd(hit.knockdownTicks));
      target.survivor.knockdown = { started: this.world.tick, until, by: [source.id] };
      target.survivor.knockdownGuardUntil = until + ticks(courierKnockdownGuard.standS);
    }
    // Human infected finish stagger on their hands. Movement stays locked through the full get-up.
    if ((hit.knockdownTicks || hit.knockdown) && target.combat && !heldKnockdown)
      target.combat.staggerUntil = Math.max(
        target.combat.staggerUntil,
        target.infected && fallsLikeHuman(target)
          ? humanKnockdownWindow(this.world.tick).staggerUntil
          : this.world.tick + kd(hit.knockdownTicks ?? 90),
      );
    if (hit.knockdownTicks && target.escort)
      target.escort.knockedUntil = Math.max(target.escort.knockedUntil ?? 0, this.world.tick + kd(hit.knockdownTicks));
    if ((alphaSoldierHit || hit.knockdownTicks) && target.civilian) {
      const until = this.world.tick + kd(hit.knockdownTicks ?? 72),
        c = target.civilian!;
      c.knockedUntil = Math.max(c.knockedUntil, until);
      c.entered = this.world.tick;
      c.story = null;
      if (c.ally) c.ally.strikeAt = 0;
      if (target.health.current === 0) c.state = 'finished';
      if (target.combat) target.combat.staggerUntil = Math.max(target.combat.staggerUntil, until);
    }
    if (target.civilian && target.health.current === 0) {
      target.civilian.state = 'finished';
      target.civilian.entered = this.world.tick;
      target.civilian.story = null;
    }
    const from = { x: target.transform.x, z: target.transform.z };
    const profile = knockbackProfile(hit.type, stagger, hit.knockbackTicks, act?.knockbackTicks);
    const kbTicks =
      knockback > 0 && target.faction !== 'environment'
        ? this.world.knockback.apply(target, hit.direction, knockback, profile.ticks, profile.maxStepM)
        : 0;
    const holdTicks = Math.max(ticksCeil(stagger), kbTicks);
    if (target.combat && holdTicks > 0) {
      target.combat.staggerUntil = Math.max(target.combat.staggerUntil, this.world.tick + holdTicks);
      target.combat.attacking = false;
    }
    if (target.combat && target.faction === 'infected' && !this.flinchSuppressed(hit, target.id)) this.reactInfected(r, from, kbTicks);
    if (pipeDown && !protectedWindup && target.health.current > 0 && target.combat && target.infected) {
      const until = this.world.tick + floors!.ticks,
        from = { x: target.transform.x, z: target.transform.z };
      this.world.hooks.crowdImpact?.(this.world, { type: 'damage.flooring', tick: this.world.tick, hit, targetId: target.id, until });
      this.world.systems.infected?.cancelSpecial(target.id);
      target.infected.specialRecoveryUntil = Math.max(target.infected.specialRecoveryUntil ?? 0, until);
      target.combat.staggerUntil = Math.max(target.combat.staggerUntil, until);
      target.combat.attacking = false;
      target.combat.reaction = {
        index: phaseOf(keyed(target), 6),
        started: this.world.tick,
        until,
        direction: { ...hit.direction },
        from,
        to: { ...from },
        heavy: true,
      };
    }
    // The impact freeze is the courier's feedback: allied fighters' (E20) strikes do not freeze the screen.
    if (hit.type === 'melee' && !source.civilian)
      this.world.events.emit({ type: 'combat.hit-stop', tick: this.world.tick, sourceId: hit.sourceId, durationMs: hit.hitStopMs ?? 50 });
  }
  /** The infected flinch or heavy reaction; a heavy melee kick also sweeps its knockback corridor. */
  private reactInfected(r: HitReaction, from: Vec2, knockbackTicks: number): void {
    const { hit, target, act, traits, knockback, stagger, special, normal } = r;
    const combat = target.combat!;
    const heavy =
      target.health.current === 0 ||
      (!this.world.hooks.actorCombat?.(this.world, target)?.avoidHeavyReaction &&
        !this.heavySuppressed(hit, target.id) &&
        ((!!special && !traits?.alpha) || (!normal && ((hit.type === 'explosive' && !act?.lightBlast) || hit.type === 'vehicle'))));
    const downed = combat.reaction?.heavy && combat.reaction.until > this.world.tick;
    const previous = combat.reaction?.index ?? phaseOf(keyed(target), 3);
    // A human knockdown takes the natural fall, ground and get-up (motionTimings); others keep the 80-tick reaction.
    const natural = heavy && fallsLikeHuman(target) ? humanKnockdownWindow(this.world.tick) : undefined;
    const minReaction = this.world.hooks.actorCombat?.(this.world, target)?.minimumReactionTicks ?? 1;
    const reactionTicks = reactionTicksFor(heavy, minReaction, stagger, knockbackTicks);
    if (downed && target.health.current === 0) combat.reaction!.groundDeath = true;
    else if (!downed || heavy)
      combat.reaction = {
        index: (previous + 1) % 6,
        started: this.world.tick,
        until: natural?.until ?? this.world.tick + reactionTicks,
        direction: { ...hit.direction },
        from,
        to: { x: target.transform.x, z: target.transform.z },
        heavy,
        ...(natural ? { downS: natural.downS } : {}),
      };
    if (heavy) combat.staggerUntil = Math.max(combat.staggerUntil, natural?.staggerUntil ?? this.world.tick + reactionTicks);
    if (natural && target.infected) target.infected.cooldown = Math.max(target.infected.cooldown, natural.until);
    // A kicked body sweeps its existing knockback corridor and staggers the next
    // infected it tumbles into. No new physics bodies or navigation rules.
    if (heavy && hit.type === 'melee' && knockback >= 1.2) {
      this.sweepKick(hit, target, from, knockback);
    }
  }
  /** A kicked body staggers the next infected in its knockback corridor (the Mega takes a capped status hit). */
  private sweepKick(hit: DamageEvent, target: EntitySnapshot, from: Vec2, knockback: number): void {
    for (const other of this.world.entities.iterate()) {
      if (other.id === target.id || other.faction !== 'infected' || other.health.current <= 0 || !other.combat) continue;
      const dx = other.transform.x - from.x,
        dz = other.transform.z - from.z;
      const along = dx * hit.direction.x + dz * hit.direction.z,
        cross = Math.abs(dx * hit.direction.z - dz * hit.direction.x);
      if (along <= 0 || along > knockback + 0.6 || cross > target.combat!.radius + other.combat.radius) continue;
      if (this.completeAuthoredKick(hit, other.id, target.id, from)) continue;
      const otherFrom = { x: other.transform.x, z: other.transform.z };
      this.world.knockback.apply(other, hit.direction, 0.5);
      const natural = fallsLikeHuman(other) ? humanKnockdownWindow(this.world.tick) : undefined;
      other.combat.staggerUntil = Math.max(other.combat.staggerUntil, natural?.staggerUntil ?? this.world.tick + 54);
      other.combat.attacking = false;
      if (natural && other.infected) other.infected.cooldown = Math.max(other.infected.cooldown, natural.until);
      other.combat.reaction = {
        index: ((other.combat.reaction?.index ?? 0) + 1) % 6,
        started: this.world.tick,
        until: natural?.until ?? this.world.tick + 54,
        ...(natural ? { downS: natural.downS } : {}),
        direction: { ...hit.direction },
        from: otherFrom,
        to: { x: other.transform.x, z: other.transform.z },
        heavy: true,
      };
    }
  }
}

/** What `armourHit` leaves for the rest of `Damage.apply`: the adjusted hit and the Mega/shield/pipe-bomb flags. */
interface ArmourResult {
  hit: DamageEvent;
  floors: NonNullable<ReturnType<typeof actionTraits>>['floors'];
  pipeDown: boolean;
  shieldGlance: boolean;
  shieldBreak: boolean;
  protectedWindup: boolean;
}
/** A landed hit for `Damage.react`: the armour result plus the bodies, the action and the final knockback/stagger. */
interface HitReaction extends ArmourResult {
  target: EntitySnapshot;
  source: EntitySnapshot;
  act: ReturnType<typeof actionTraits>;
  traits: ReturnType<typeof infectedTraits>;
  knockback: number;
  stagger: number;
  special: boolean;
  normal: boolean;
  alphaSoldierHit: boolean;
}
