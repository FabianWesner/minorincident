import { dropPath } from '../steering/route';
import { vehicleTraits } from '../../data/vehicles';
import { phaseOf } from '../../core/agent';
import { keyed } from '../world/AgentKeys';
import { ticksCeil, type Vec2 } from '../../core/maths';
import { megaAlpha } from '../../data/megaAlpha';
import { alphaDamageMultiplier, infectedDef, infectedTraits, riotShieldResponse, specialMoveOfAction } from '../../data/infected';
import { actionTraits, calmingHitSource, environmentalFireIds } from '../../data/actions/catalog';
import { infectedOnlyTarget, storyProtected } from '../targeting/storyProtection';
import { fireTarget, friendlyCapable, friendlySource } from './friendlyFire';
import { Status } from '../status/Status';
import { combatHeightReachable } from '../targeting/height';
// Splash falloff/impulse adapted from Bruno Simon folio-2025 Explosions.js (MIT, 41046b5).
import type { EntitySnapshot, GameEvent } from '../world/types';
import type { SimWorld } from '../root/SimWorld';
import { dHypot, dCos, dSin } from '../../core/deterministicMath';
import { worldFlag } from '../level/worldFlags';
import { npcStep } from '../locomotion/walk';
export interface DamageEvent {
  attackId: number;
  actionId: string;
  sourceId: number;
  targetId: number;
  origin: Vec2;
  direction: Vec2;
  /** Launch point retained by swept bullets; origin may be the last flight segment. */
  shotOrigin?: Vec2;
  direct?: boolean;
  part?: 'leg';
  radius?: number;
  spread?: number;
  base: number;
  multiplier: number;
  type: 'melee' | 'bullet' | 'explosive' | 'status' | 'vehicle' | 'prop' | 'projectile';
  knockback: number;
  stagger: number;
  /** Authored melee impact freeze (render-only); absent = 50 ms. */
  hitStopMs?: number;
  knockdown?: boolean;
  /** Physical enemy moves use the shared hurt state without civilian infection/grab. */
  knockdownTicks?: number;
  /** Crowd sweep (roundhouse): keeps its authored shove/stagger beyond the normal-hit caps, without a knockdown. */
  sweep?: boolean;
  /** A lethal hit kills an infected for good (a burning DoT); explosive hits always do (PO "Infected recover"). */
  permanent?: boolean;
  /** Fire damage leaves ash; permanence alone also applies to bosses and explosives. */
  fire?: boolean;
  /** A living infected the mega alpha threw lands: it hurts the infected it lands on despite the shared faction. */
  thrownFall?: boolean;
  /** Arena scenery the boss runs into: takes no arena boss scaling. */
  arenaScenery?: boolean;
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
  megaVulnerable = false,
  hardFullExplosive = false,
): number {
  let amount = hit.base * hit.multiplier;
  const act = actionTraits(hit.actionId),
    traits = infectedTraits(target.archetype);
  // Preserve the old 4.5 direct tick against the campaign Mega and arena bosses.
  if (act?.bossDirectScale !== undefined && hit.type === 'bullet' && (target.infected?.pursuit || target.infected?.arenaBoss))
    amount *= act.bossDirectScale;
  const fireScale = traits?.fireScale;
  if (fireScale && (hit.fire || !!act?.fire || (!!fireScale.environmental && environmentalFireIds.has(hit.actionId))))
    amount *= fireScale.factor;
  // E11 environmental blasts retain 30% player damage; E07 enemy bursts keep their authored damage.
  // s178 Hard: friendly fire hurts me — the courier's own explosives and allied fire deal their normal damage.
  if (
    hit.type === 'explosive' &&
    target.kind === 'player' &&
    !hardFullExplosive &&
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
  if (target.infected?.pursuit) {
    if (act?.rocket && hit.type === 'explosive')
      amount = target.health.max * (hit.direct ? megaAlpha.directRocketFraction : megaAlpha.splashRocketFraction);
    if (megaVulnerable) return Math.max(0, amount);
    // PO 2026-11-12/11-20: before the cure every hit hurts but less the lower it is (headroom² above the floor),
    // so the Mega can never be brought down; MegaPursuit regenerates it.
    const floor = target.health.max * megaAlpha.conventionalFloor,
      headroom = Math.max(0, Math.min(1, (target.health.current - floor) / Math.max(1e-6, target.health.max - floor)));
    return Math.min(Math.max(0, amount) * headroom * headroom, Math.max(0, target.health.current - floor));
  }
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
export class Damage {
  get god(): boolean {
    return this.world.debug.god;
  }
  set god(enabled: boolean) {
    this.world.debug.god = enabled;
  }
  /** QA: damage the god cheat absorbed from the courier (before armour), so immortal playtests can judge fairness. Never read by the sim. */
  godAbsorbed = 0;
  private amount(hit: DamageEvent, target: EntitySnapshot, hardFullExplosive = false): number {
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
    let amount = damageAmount(directionalHit, target, open, faceDot, worldFlag(this.world, 'bossVulnerable'), hardFullExplosive);
    const armour = this.world.rules.mega.profile.armour;
    if (
      armour &&
      target.infected?.pursuit &&
      target.infected.megaPhase === armour.phase &&
      !target.infected.megaArmourBroken &&
      !hit.actionId.includes('flamethrower') &&
      !hit.actionId.startsWith('environment.')
    ) {
      const dx = origin.x - target.transform.x,
        dz = origin.z - target.transform.z,
        d = dHypot(dx, dz) || 1;
      const back = (dx * dCos(target.transform.yaw) - dz * dSin(target.transform.yaw)) / d < armour.rearDot;
      if (!(back && (target.infected.megaWeakTicks ?? 0) > 0)) amount *= armour.multiplier;
    }
    const arena = target.infected?.arenaBoss;
    // Allies (soldiers, group) only scratch the animals, so the courier owns the boss fight and the flock is not gone before its title shows.
    if (arena && !hit.arenaScenery) {
      const exposed = this.world.tick < arena.exposedUntil;
      // The gorilla keeps its authored 1,200 HP. Its thick hide and shorter
      // openings make sustained fire a duel instead of a single magazine.
      const multiplier = arena.arena === 'gorilla' ? (exposed ? 0.28 : 0.08) : exposed ? 1.8 : 0.6;
      amount *= multiplier * (hit.sourceId === 1 ? 1 : 0.2);
    }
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
  /** Cure bypasses armor, boss HP floors and recovery; uses death events without blast/gib feedback. */
  cure(target: EntitySnapshot, resident = true): void {
    if (target.id === 1 || !infectedOnlyTarget(target) || target.corpse || (target.health.current <= 0 && target.infected!.recoverAt < 0))
      return;
    const amount = Math.max(0, target.health.current),
      b = target.infected!;
    if (resident) this.world.systems.infected?.down(target, true);
    if (b.perched || b.special === 'cling')
      target.transform.y =
        (this.world.systems.districts?.supportBelow(target.transform.x, target.transform.z, target.transform.y - 0.7) ?? 0) + 0.7;
    delete target.hidden;
    delete target.attachedTo;
    target.health.current = 0;
    b.recoverAt = -1;
    b.state = 'dead';
    b.deadAt = this.world.tick;
    b.grabUntil = 0;
    b.until = 0;
    b.attackId = 0;
    b.targetId = 0;
    b.hidden = false;
    b.perched = false;
    dropPath(b, 'path');
    delete b.specialAttack;
    delete target.infectionRise;
    delete target.infection;
    if (target.civilian) {
      target.civilian.state = 'finished';
      target.civilian.entered = this.world.tick;
      target.civilian.story = null;
    }
    if (target.combat) {
      target.combat.attacking = false;
      target.combat.statuses.length = 0;
    }
    if (!resident) target.corpse = true;
    if (target.locomotion) {
      target.locomotion.vx = 0;
      target.locomotion.vz = 0;
    }
    if (infectedTraits(target.archetype)?.flock) {
      for (let i = 0; i < 20; i++) if (b.birdAlive[i]) b.birdDeadMask = (b.birdDeadMask ?? 0) | (1 << i);
      b.birds = 0;
      b.birdAlive.fill(0);
    }
    if (b.pursuit && this.world.systems.megaPursuit) {
      this.world.systems.megaPursuit.state.hp = 0;
      this.world.systems.megaPursuit.state.mode = 'dead';
    }
    if (resident)
      this.world.events.emit({
        type: 'combat.kill',
        tick: this.world.tick,
        attackId: 0,
        actionId: calmingHitSource,
        sourceId: 1,
        targetId: target.id,
        position: { ...target.transform },
        direction: { x: 0, z: 0 },
        knockback: 0,
        amount,
        damageType: 'status',
      });
  }
  constructor(private readonly world: SimWorld) {}
  apply(hit: DamageEvent): number {
    const target = this.world.entities.get(hit.targetId),
      source = this.world.entities.get(hit.sourceId);
    if (!target || !source) return 0;
    const act = actionTraits(hit.actionId),
      traits = infectedTraits(target.archetype);
    const playerLitFire = environmentalFireIds.has(hit.actionId) && !!source.playerDamageSource;
    if (target.combat?.statuses.some(status => status.kind === 'burning') || playerLitFire) hit = { ...hit, permanent: true, fire: true };
    // s178 Hard friendly fire: a friendly source (the courier or an allied fighter) hitting the courier
    // or a living human. The flag only relaxes existing guards; every other damage rule is unchanged.
    const hardHit = friendlySource(this.world, source) && (target.id === 1 || fireTarget(target));
    const screened = this.screenHit(hit, target, source, act);
    if (!screened) return 0;
    const routed = this.routeHit(screened, target, source, act, traits, hardHit);
    if (!routed) return 0;
    const armour = this.armourHit(routed.hit, target, act);
    if (!armour) return 0;
    hit = armour.hit;
    const { megaReact, shieldGlance, shieldBreak } = armour;
    const wasAlive = target.health.current > 0;
    const amount = this.dealtAmount(hit, target, source, traits, hardHit);
    const shieldBlocked = amount.shieldBlocked;
    // Keep ordinary player melee in reach even after knockback upgrades. Special
    // kicks/ground slam retain their authored shove; raw damage is never a finisher.
    const special = hit.knockdown || !!act?.shove;
    const normal = source.id === 1 && hit.type === 'melee' && !special && !hit.sweep;
    const knockback = normal ? Math.min(0.4, hit.knockback) : hit.knockback;
    const stagger = megaReact ? (target.combat!.staggerUntil - this.world.tick) / 60 : normal ? Math.min(0.25, hit.stagger) : hit.stagger;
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
    if (amount.dealt > 0 || megaReact) {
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
    if (hit.part === 'leg' && amount.dealt > 0) this.world.systems.infected?.loseLeg(target.id, this.world.systems.infected.gore);
    if (target.escort && target.health.current === 0) {
      this.world.systems.npcs?.escorts.down(target);
      return amount.dealt;
    }
    if (wasAlive && target.health.current === 0) {
      if (target.infected) target.infected.knockdowns = (target.infected.knockdowns ?? 0) + 1;
      // Default hits down infected; explosions and explicit permanent counters leave a corpse.
      const fireDeath = lethal(hit) && (hit.fire || !!act?.fire);
      if (fireDeath && target.infected)
        target.ashDeath = {
          at: this.world.tick,
          x: target.transform.x,
          y: target.transform.y,
          z: target.transform.z,
          yaw: target.transform.yaw,
        };
      const up = target.infected && this.world.systems.infected ? this.world.systems.infected.down(target, lethal(hit)) : -1;
      this.world.events.emit({ ...event, type: 'combat.kill', ...(up >= 0 ? { downed: up } : {}) } satisfies GameEvent);
    }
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
    if (target.infected?.arenaBoss)
      hit = { ...hit, permanent: true, knockback: 0, stagger: 0, knockdown: false, knockdownTicks: 0, part: undefined };
    else if (act?.infectedKnockdownTicks !== undefined && target.faction === 'infected')
      hit = { ...hit, knockdownTicks: Math.max(hit.knockdownTicks ?? 0, act.infectedKnockdownTicks) };
    if (hit.type === 'melee' && !combatHeightReachable(source, target)) return null;
    if (this.world.hooks.damage?.immune?.(this.world, hit, source, target)) return null;
    // A level's authored courier melee values (fists, bat, bat finisher) replace the weapon roster's at the damage seam.
    const melee = this.world.rules.damage.courierMelee;
    if (melee && source.id === 1 && hit.type === 'melee') {
      if (act?.courierMelee === 'fists') hit = { ...hit, base: melee.fists };
      else if (act?.courierMelee === 'bat') hit = { ...hit, base: hit.base >= melee.finisherFromBase ? melee.batFinisher : melee.bat };
    }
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
      if (hit.knockback > 0) this.world.knockback.apply(target, hit.direction, hit.knockback);
      return null;
    }
    if (
      target.id === 1 &&
      (hit.type === 'bullet' || hit.type === 'projectile') &&
      !this.world.systems.combat!.query.visible(hit.origin, target.transform)
    )
      return null;
    // The installed cure makes the final Mega mortal with every returned weapon.
    if (target.infected?.pursuit && worldFlag(this.world, 'bossVulnerable')) hit = { ...hit, permanent: true };
    if (target.health.current <= 0) {
      // Explosives and lethal fire finish a downed infected in every level.
      if (downed(target) && this.amount(hit, target) > 0) {
        if (!lethal(hit)) {
          this.world.systems.infected!.down(target, false);
          return null;
        }
        if (hit.fire || act?.fire)
          target.ashDeath = {
            at: this.world.tick,
            x: target.transform.x,
            y: target.transform.y,
            z: target.transform.z,
            yaw: target.transform.yaw,
          };
        this.world.systems.infected!.down(target, true);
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
      }
      return null;
    }
    return hit;
  }
  /** Faction and friendly-fire rules, light-firearm poise, and hits that civilians, the companion and escorts take their own way. Null means no damage. */
  private routeHit(
    hit: DamageEvent,
    target: EntitySnapshot,
    source: EntitySnapshot,
    act: ReturnType<typeof actionTraits>,
    traits: ReturnType<typeof infectedTraits>,
    hardHit: boolean,
  ): { hit: DamageEvent; alphaSoldierHit: boolean } | null {
    const megaThrownFall = !!hit.thrownFall && !!source.infected?.pursuit && !!target.infected;
    if (hit.type !== 'explosive' && hit.type !== 'status' && target.faction === source.faction && !hardHit && !megaThrownFall) return null;
    // In Simple, friendly-capable bullets never damage the courier. No path produces such a hit today
    // (allies only ever aim at infected and hold fire through humans, HitQuery.alliedShotClear); the guard
    // makes the no-friendly-fire rule explicit at the damage seam. Hard removes it.
    if ((hit.type === 'bullet' || hit.type === 'projectile') && target.id === 1 && !hardHit && friendlyCapable(source)) return null;
    // Light firearm hits still produce the one-frame visual reaction below, but
    // must not repeatedly cancel an attack cycle. Heavies and Alphas get a
    // longer shared poise window; ordinary infected can flinch at most once
    // every 0.8 s. Their final half-windup is committed even on the first hit.
    const brain = target.infected;
    const lightFirearmHit = (hit.type === 'bullet' || hit.type === 'projectile') && !act?.heavyFirearm;
    if (brain && lightFirearmHit && hit.stagger > 0 && !brain.pursuit) {
      const heavy = !!brain.arenaBoss || !!traits?.heavyPoise;
      const attack = brain.state === 'attack' || (!!brain.specialAttack && brain.specialAttack.stage === 'telegraph');
      const committed =
        brain.state === 'attack' && brain.until - this.world.tick <= Math.ceil(infectedDef(target.archetype ?? '').windup * 30);
      if (attack && (heavy || committed)) hit = { ...hit, stagger: 0, knockback: 0, knockdown: false, knockdownTicks: 0 };
      else if (this.world.tick < (brain.staggerReady ?? 0)) hit = { ...hit, stagger: 0, knockback: 0, knockdown: false, knockdownTicks: 0 };
      else brain.staggerReady = this.world.tick + (heavy ? 90 : 48);
    }
    // PO 11-29: a human already turning is one of them; an infected blow must not "finish" the body on the ground.
    if (target.infection && source.infected) return null;
    const alphaSoldierHit = !!infectedTraits(source.archetype)?.alpha && target.civilian?.ally?.role === 'soldier';
    if (
      target.civilian &&
      !alphaSoldierHit &&
      !hardHit &&
      !hit.knockdownTicks &&
      !(hit.stagger > 0 && hit.actionId.startsWith('infected.'))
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
    const mega = target.infected?.pursuit;
    const floors = act?.floors;
    const pipeDown =
      !!floors &&
      hit.type === 'explosive' &&
      !!target.infected &&
      target.health.current > 0 &&
      (!mega || this.world.tick >= (target.infected.pipeBombReady ?? 0));
    if (mega && act?.rocket && hit.type === 'explosive') {
      const ids = (target.infected!.megaRocketIds ??= []);
      if (ids.includes(hit.attackId)) return null;
      ids.push(hit.attackId);
      if (ids.length > 64) ids.shift();
    }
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
    let megaReact = false;
    const committedAttack = target.infected?.specialAttack;
    const protectedWindup =
      !!committedAttack &&
      committedAttack.stage !== 'recovery' &&
      this.world.systems.infected!.protectedSpecials.has(committedAttack.attackId);
    if (
      !protectedWindup &&
      mega &&
      hit.base * hit.multiplier > 0 &&
      (hit.stagger > 0 ||
        hit.knockback > 0 ||
        hit.knockdown ||
        hit.knockdownTicks ||
        hit.base * hit.multiplier > this.world.rules.mega.profile.damageStaggerThreshold) &&
      this.world.tick >= (target.infected!.megaStaggerReady ?? 0)
    ) {
      megaReact = true;
      target.infected!.megaStaggerReady = this.world.tick + megaAlpha.staggerCooldownTicks;
      const recovery = target.infected!.specialRecoveryUntil ?? 0;
      this.world.systems.infected?.cancelSpecial(target.id);
      // An interrupt must not turn a 0.5 s stagger into the completed move's 1.2 s immobilization.
      target.infected!.specialRecoveryUntil = Math.max(recovery, this.world.tick + megaAlpha.staggerTicks);
      target.combat!.staggerUntil = Math.max(
        target.combat!.staggerUntil,
        this.world.tick +
          Math.min(megaAlpha.staggerTicks, Math.max(this.world.rules.mega.profile.staggerFloorTicks, ticksCeil(hit.stagger))),
      );
    }
    if (mega)
      hit = {
        ...hit,
        knockback: megaReact ? Math.min(0.4, hit.knockback) : 0,
        stagger: 0,
        knockdown: false,
        knockdownTicks: 0,
        part: undefined,
      };
    return { hit, mega, floors, pipeDown, shieldGlance, shieldBreak, megaReact, protectedWindup };
  }
  /** The health a hit takes (after ally resistance, flocks, shields and god mode) and whether a riot shield blocked a bullet. */
  private dealtAmount(
    hit: DamageEvent,
    target: EntitySnapshot,
    source: EntitySnapshot,
    traits: ReturnType<typeof infectedTraits>,
    hardHit: boolean,
  ): { dealt: number; shieldBlocked: boolean | undefined } {
    let amount = this.amount(hit, target, hardHit);
    const shieldBlocked = hit.type === 'bullet' && target.combat?.shield && amount === 0;
    if (target.combat?.allyResist !== undefined && hit.sourceId !== 1) amount *= target.combat.allyResist;
    if (amount > 0 && traits?.flock && this.world.systems.infected)
      amount = this.world.systems.infected.hitFlock(
        target,
        hit.origin,
        hit.direction,
        hit.radius ?? 30,
        hit.type === 'explosive' ? 360 : (hit.spread ?? 0),
      );
    if (target.id === 1 && this.world.systems.combat?.effects.shielded(target.transform)) amount = 0;
    if (target.id === 1 && this.god && amount > 0) this.godAbsorbed += amount;
    if (target.id === 1 && (this.god || this.world.debug.inspectionGhost)) amount = 0;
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
    return { dealt: amount, shieldBlocked };
  }
  /** The body's reaction to a landed hit: knockdowns, stagger, knockback, the infected flinch/heavy reaction, the pipe-bomb floor and hit-stop. */
  private react(r: HitReaction): void {
    const { hit, target, source, act, knockback, stagger, alphaSoldierHit, mega, megaReact, pipeDown, floors, protectedWindup } = r;
    // PO 11-29: a human an infected hits to 0 HP turns (same entity, ~3 s) instead of dying; fatalByInfected
    // leaves it at 1 HP, so none of the 'finished' branches below apply.
    if (target.civilian && target.health.current === 0 && source.infected)
      this.world.systems.npcs?.civilians.outbreak?.fatalByInfected(target, source.id);
    const megaDowned = !!source.infected?.pursuit && (target.survivor?.knockdown?.until ?? 0) > this.world.tick;
    if (hit.knockdownTicks && target.survivor && !megaDowned)
      target.survivor.knockdown = {
        started: this.world.tick,
        until: Math.max(target.survivor.knockdown?.until ?? 0, this.world.tick + hit.knockdownTicks),
      };
    if ((hit.knockdownTicks || hit.knockdown) && target.combat && !megaDowned)
      target.combat.staggerUntil = Math.max(target.combat.staggerUntil, this.world.tick + (hit.knockdownTicks ?? 90));
    if (hit.knockdownTicks && target.escort)
      target.escort.knockedUntil = Math.max(target.escort.knockedUntil ?? 0, this.world.tick + hit.knockdownTicks);
    if ((alphaSoldierHit || hit.knockdownTicks) && target.civilian) {
      const until = this.world.tick + (hit.knockdownTicks ?? 72),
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
    if (target.combat && stagger > 0) {
      target.combat.staggerUntil = Math.max(target.combat.staggerUntil, this.world.tick + ticksCeil(stagger));
      target.combat.attacking = false;
    }
    const from = { x: target.transform.x, z: target.transform.z };
    if (knockback > 0 && target.faction !== 'environment')
      this.world.knockback.apply(target, hit.direction, knockback, act?.knockbackTicks ?? 1);
    if (target.combat && target.faction === 'infected' && (!mega || megaReact || target.health.current === 0)) {
      this.reactInfected(r, from);
    }
    if (pipeDown && !protectedWindup && target.health.current > 0 && target.combat && target.infected) {
      const until = this.world.tick + floors!.ticks,
        from = { x: target.transform.x, z: target.transform.z };
      if (mega) target.infected.pipeBombReady = until + floors!.megaRearmTicks;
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
  private reactInfected(r: HitReaction, from: Vec2): void {
    const { hit, target, act, traits, knockback, stagger, special, normal, mega } = r;
    const combat = target.combat!;
    const heavy =
      target.health.current === 0 ||
      (!target.infected?.arenaBoss &&
        !mega &&
        ((!!special && !traits?.alpha) || (!normal && ((hit.type === 'explosive' && !act?.lightBlast) || hit.type === 'vehicle'))));
    const downed = combat.reaction?.heavy && combat.reaction.until > this.world.tick;
    const previous = combat.reaction?.index ?? phaseOf(keyed(target), 3);
    if (downed && target.health.current === 0) combat.reaction!.groundDeath = true;
    else if (!downed || heavy)
      combat.reaction = {
        index: (previous + 1) % 6,
        started: this.world.tick,
        until: this.world.tick + (heavy ? 80 : Math.max(target.infected?.arenaBoss ? 8 : 1, ticksCeil(stagger))),
        direction: { ...hit.direction },
        from,
        to: { x: target.transform.x, z: target.transform.z },
        heavy,
      };
    if (heavy) combat.staggerUntil = Math.max(combat.staggerUntil, this.world.tick + 80);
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
      if (other.infected?.pursuit) {
        // Crowd impacts obey the same boss stagger cap as the original kick.
        this.apply({
          ...hit,
          sourceId: target.id,
          targetId: other.id,
          origin: from,
          base: 1,
          multiplier: 1,
          type: 'status',
          knockback: 0.4,
          stagger: 0.5,
          knockdown: false,
          knockdownTicks: 0,
        });
        continue;
      }
      const otherFrom = { x: other.transform.x, z: other.transform.z };
      this.world.knockback.apply(other, hit.direction, 0.5);
      other.combat.staggerUntil = Math.max(other.combat.staggerUntil, this.world.tick + 54);
      other.combat.attacking = false;
      other.combat.reaction = {
        index: ((other.combat.reaction?.index ?? 0) + 1) % 6,
        started: this.world.tick,
        until: this.world.tick + 54,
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
  mega: NonNullable<EntitySnapshot['infected']>['pursuit'];
  floors: NonNullable<ReturnType<typeof actionTraits>>['floors'];
  pipeDown: boolean;
  shieldGlance: boolean;
  shieldBreak: boolean;
  megaReact: boolean;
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
