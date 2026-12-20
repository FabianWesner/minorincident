import { dudEvent } from './rocketDud';
import { withholdPickups } from './withholdPickups';
import type { Vec2 } from '../../core/maths';
import { dAtan2, dSin, dCos, dHypot, dHypot3 } from '../../core/deterministicMath';
import { replaceLoadout } from './replaceLoadout';
import type { ActionDef } from '../../data/actions/schema';
import { ActionEffects } from './ActionEffects';
import { Pickups } from './Pickups';
import { Rng } from '../../core/Rng';
import { ActionRunner, type Attack } from './ActionRunner';
import { Loadout } from './Loadout';
import { Damage } from './Damage';
import { HitQuery } from './HitQuery';
import { AimAssist } from './AimAssist';
import { Status } from '../status/Status';
import { actionTicks } from '../../data/actions/schema';
import { actionExplosions, blastDamage, explosionDef } from '../../data/explosions';
import { action, actionTraits } from '../../data/actions/catalog';
import { infectedTraits } from '../../data/infected';
import type { InputFrame } from '../../core/InputFrame';
import type { EntitySnapshot } from '../world/types';
import type { SimWorld } from '../root/SimWorld';
import type { ScenarioDefinition } from '../district/loader';
import { worldFlag } from '../level/worldFlags';
import { EventBus } from '../../core/EventBus';
import { ClaimPoint } from '../core/ClaimPoint';
interface Projectile {
  attack: Attack;
  x: number;
  y: number;
  z: number;
  from: Vec2;
  landing: Vec2 | null;
  destination?: { x: number; y: number; z: number };
  flightTicks: number;
  travelled: number;
  landed: boolean;
}
export class Combat {
  readonly observations = new EventBus<
    | { type: 'intent.preparing' | 'loadout.preparing' | 'carried.preparing'; tick: number; frame: InputFrame }
    | { type: 'damage.amount.preparing'; tick: number; hit: import('./Damage').DamageEvent; targetId: number; shieldOpen: boolean; shieldFaceDot: number }
    | { type: 'loadout.sequence.preparing'; tick: number; entities: EntitySnapshot[]; sequence: number }
    | { type: 'attack.preparing'; tick: number; attack: Attack }>(event => ({ ...event }));
  private readonly amountRequest = new ClaimPoint<number, number>();
  overrideDamageAmount(targetId: number, amount: number): void { this.amountRequest.claim(targetId, amount); }
  authoredDamageAmount(hit: import('./Damage').DamageEvent, targetId: number, shieldOpen: boolean, shieldFaceDot: number): number | undefined {
    return this.amountRequest.ask(targetId, () => this.observations.emit({ type: 'damage.amount.preparing', tick: this.world.tick, hit, targetId, shieldOpen, shieldFaceDot }));
  }
  private readonly restoreSequence = new ClaimPoint<'loadout', number>();
  overrideRestoreSequence(sequence: number): void { this.restoreSequence.claim('loadout', sequence); }
  loadoutRestoreSequence(entities: EntitySnapshot[], sequence: number): number {
    return this.restoreSequence.ask('loadout', () => this.observations.emit({ type: 'loadout.sequence.preparing', tick: this.world.tick, entities, sequence })) ?? sequence;
  }
  private readonly loadoutRequest = new ClaimPoint<'loadout', InputFrame>();
  private readonly carriedRequest = new ClaimPoint<'carried', { frame: InputFrame; enabled: boolean }>();
  private readonly intentRequest = new ClaimPoint<'intent', InputFrame>();
  /** Supply scripted intent at intent.preparing when the level owns this observation. */
  overrideIntent(frame: InputFrame): void {
    this.intentRequest.claim('intent', frame);
  }
  overrideLoadoutInput(frame: InputFrame): void {
    this.loadoutRequest.claim('loadout', frame);
  }
  /** Supply carried-weapon input at carried.preparing, including a scripted hold of that input. */
  useCarriedInput(frame: InputFrame, enabled = true): void {
    this.carriedRequest.claim('carried', { frame, enabled });
  }
  prepareIntent(frame: InputFrame): void {
    const claimed = this.intentRequest.ask('intent', () =>
      this.observations.emit({ type: 'intent.preparing', tick: this.world.tick, frame }),
    );
    const intent = claimed ?? (this.world.systems.vehicles?.active == null ? frame : undefined);
    if (intent) this.intent(intent);
  }
  private prepareCarriedInput(frame: InputFrame): { frame: InputFrame; enabled: boolean } {
    const fallback = { frame, enabled: this.world.systems.vehicles?.active == null };
    return (
      this.carriedRequest.ask('carried', () =>
        this.observations.emit({ type: 'carried.preparing', tick: this.world.tick, frame }),
      ) ?? fallback
    );
  }
  readonly query: HitQuery;
  readonly damage: Damage;
  readonly status: Status;
  readonly effects: ActionEffects;
  readonly pickups: Pickups;
  private readonly pelletHits = new Map<EntitySnapshot, { count: number; x: number; z: number }>();
  private readonly pelletDirection = { x: 1, y: 0, z: 0 };
  readonly assist: AimAssist;
  rackCapacity = 3;
  actionDefinitions: Record<string, ActionDef> | null = null;
  runner: ActionRunner;
  readonly projectiles: Projectile[] = [];
  private readonly direction = { x: 1, z: 0 };
  private readonly origin = { x: 0, y: 0, z: 0 };
  constructor(
    private readonly world: SimWorld,
    readonly definition: ScenarioDefinition,
  ) {
    this.query = new HitQuery(
      world.entities,
      world.spatial,
      definition.walls ?? [],
      world.systems.interactables?.walls,
    );
    this.effects = new ActionEffects(world);
    this.pickups = new Pickups(world);
    this.damage = new Damage(world);
    this.status = new Status(world);
    this.assist = new AimAssist(
      world.entities,
      this.query,
      point => world.systems.infected?.director.inPlayerView(point, Infinity, 1) ?? true,
    );
    this.runner = new ActionRunner(1, new Loadout(['weapon.bat', 'weapon.pistol'], ['weapon.grenade', 'ability.ground-slam']));
    this.attach();
  }
  private attach(): void {
    const player = this.world.entities.get(1)!;
    player.weapons = this.runner.loadout.state;
    player.combat ??= { radius: 0.3, armor: 0, shield: false, staggerUntil: 0, attacking: false, damageMultiplier: 1, statuses: [] };
  }
  setLoadout(left: string[], right: string[], sequence = this.runner.lastAttackId): void {
    replaceLoadout(this, left, right, sequence);
    this.attach();
  }
  /** Actions a level grants later; remove these from the start rack and warm their view up front. */
  readonly withheld = new Set<string>();
  withholdPickups(...ids: string[]): void {
    withholdPickups(this, ids);
  }
  /** Empty starting loadout: no visible/effective actions until the display pickup. */
  clearLoadout(): void {
    delete this.world.entities.get(1)!.weapons;
    this.projectiles.length = 0;
  }
  intent(frame: InputFrame): void {
    if (!this.world.entities.get(1)!.weapons) return;
    this.runner.loadout.update(this.world.tick, this.switched);
    const resolved =
      this.loadoutRequest.ask('loadout', () =>
        this.observations.emit({ type: 'loadout.preparing', tick: this.world.tick, frame }),
      ) ?? frame;
    this.runner.loadout.input(resolved, this.world.tick);
    this.status.update();
  }
  update(frame: InputFrame): void {
    const player = this.world.entities.get(1)!;
    if (!player.weapons) return;
    const carried = this.prepareCarriedInput(frame);
    frame = carried.frame;
    const loadout = this.runner.loadout;
    const emptySide = (['LEFT', 'RIGHT'] as const).find(
      side => frame[side === 'LEFT' ? 'left' : 'right'].down && !loadout.hasAmmo(loadout.current(side)),
    );
    const canUseCarriedWeapon = carried.enabled;
    if (
      emptySide &&
      player.health.current > 0 &&
      canUseCarriedWeapon &&
      !this.world.systems.mountedGun?.mounted &&
      !Status.stunned(player, this.world.tick)
    ) {
      this.world.events.emit({
        type: 'combat.empty',
        tick: this.world.tick,
        sourceId: 1,
        actionId: loadout.current(emptySide).id,
        position: { ...player.transform },
      });
      this.world.controls.reset();
      frame = { ...frame, left: { down: false, held: false, up: false }, right: { down: false, held: false, up: false } };
    }
    const hasLure =
      this.world.systems.progression?.campaign?.ownedActions.some(id => actionTraits(id)?.companion) ||
      (['LEFT', 'RIGHT'] as const).some(side => loadout.state[side].rack.some(slot => actionTraits(slot.id)?.companion));
    if (
      frame.corgiLure &&
      hasLure &&
      player.health.current > 0 &&
      canUseCarriedWeapon &&
      !this.world.systems.mountedGun?.mounted &&
      !Status.stunned(player, this.world.tick) &&
      this.world.tick >= (loadout.state.corgiReady ?? 0)
    ) {
      const def = loadout.definition('ability.corgi-lure') ?? action('ability.corgi-lure'),
        tick = this.world.tick;
      loadout.state.corgiReady = tick + actionTicks(def.cooldown);
      this.effects.create(
        {
          id: -tick - 1,
          sourceId: 1,
          side: loadout.state.selectedSide,
          def,
          combo: 0,
          inPlace: false,
          aim: { x: 1, z: 0 },
          aimPoint: null,
          started: tick,
          activeAt: tick,
          recoveryAt: tick,
          endsAt: tick,
          resolved: true,
          hit: new Set(),
        },
        player.transform,
      );
    }
    this.runner.update(
      frame,
      this.world.tick,
      player.health.current > 0 &&
        !worldFlag(this.world, 'hostilesCalmed') &&
        canUseCarriedWeapon &&
        !this.world.systems.mountedGun?.mounted &&
        !Status.stunned(player, this.world.tick),
      this.started,
      this.resolve,
      this.crowd,
      this.canFire,
    );
    this.updateProjectiles();
    this.effects.update();
    this.pickups.update();
  }
  /** Check at discharge, after aim assist and the raise: a close enemy may move into the shot. */
  private readonly canFire = (attack: Attack): boolean => {
    if (!attack.def.rocket) return true;
    const source = this.world.entities.get(attack.sourceId)!,
      point = attack.aimPoint;
    const closePoint = !!point && dHypot(point.x - source.transform.x, point.z - source.transform.z) < 5;
    const closeEnemy = this.query
      .melee(source.id, source.transform, attack.aim, 5, 30, 1000)
      .some(
        target =>
          target.faction === 'infected' &&
          !target.hidden &&
          !target.infected?.hidden &&
          dHypot(target.transform.x - source.transform.x, target.transform.z - source.transform.z) < 5,
      );
    if (!closePoint && !closeEnemy) {
      return true;
    }
    this.world.events.emit({
      type: 'combat.empty',
      tick: this.world.tick,
      sourceId: source.id,
      actionId: attack.def.id,
      position: { ...source.transform },
      reason: 'too-close',
    });
    return false;
  };
  /** Living infected a sweep of `radius` reaches from the player now (cover blocks; civilians never count). */
  private readonly crowd = (radius: number): number => {
    const player = this.world.entities.get(1)!;
    let count = 0;
    for (const target of this.query.melee(1, player.transform, this.direction, radius, 360, 1000))
      if (target.faction === 'infected' && !target.hidden && !target.infected?.hidden) count++;
    return count;
  };
  private readonly switched = (side: 'LEFT' | 'RIGHT', actionId: string): void => {
    this.world.events.emit({ type: 'loadout.switched', tick: this.world.tick, sourceId: 1, side, actionId });
  };
  private readonly started = (attack: Attack): void => {
    const source = this.world.entities.get(attack.sourceId)!;
    if (attack.def.category === 'ranged') {
      if (!attack.autoAim && !(attack.def.aimsAtPoint && attack.aimPoint))
        this.assist.apply(
          source.id,
          source.transform,
          attack.aim,
          attack.def.range,
          attack.target === undefined ? attack.def.projectile?.speed : undefined,
        );
      if (attack.def.spread && (attack.def.pellets ?? 1) === 1) {
        // One keyed draw per shot: the spread never depends on how many other shots were fired before it.
        const u = new Rng(this.world.seed, `spread:${source.agent?.key ?? source.id}:${attack.id}`).next(),
          angle = dAtan2(attack.aim.z, attack.aim.x) + ((u - 0.5) * attack.def.spread * Math.PI) / 180;
        attack.aim.x = dCos(angle);
        attack.aim.z = dSin(angle);
      }
    }
    if (attack.def.category !== 'ranged') this.attackEvent(attack);
    if (source.survivor)
      source.survivor.attack = {
        actionId: attack.def.id,
        combo: attack.combo,
        started: attack.started,
        activeAt: attack.activeAt,
        recoveryAt: attack.recoveryAt,
        endsAt: attack.endsAt,
        ...(attack.style ? { style: attack.style } : {}),
      };
    this.world.systems.player?.act(
      attack.def.kick
        ? 'kick'
        : attack.def.category === 'melee' || attack.def.category === 'ability'
          ? 'swing'
          : attack.def.category === 'throwable'
            ? 'throw'
            : 'shoot',
      this.world.tick,
      attack.endsAt - attack.started,
    );
  };
  /** The ranged event is the discharge: muzzle, sound, noise and damage share one tick. */
  private attackEvent(attack: Attack): void {
    const source = this.world.entities.get(attack.sourceId)!;
    this.world.events.emit({
      type: 'combat.attack',
      tick: this.world.tick,
      attackId: attack.id,
      actionId: attack.def.id,
      combo: attack.combo,
      sourceId: source.id,
      side: attack.side,
      position: { ...source.transform },
      direction: { ...attack.aim },
      ...(attack.style ? { style: attack.style } : {}),
    });
    if (attack.def.category === 'ranged') this.effects.noise(source.transform, attack.def.noiseRadius, attack.def.id);
  }
  private hit(
    attack: Attack,
    target: EntitySnapshot,
    origin: Vec2,
    type: 'melee' | 'bullet' | 'explosive',
    falloff = 1,
    shotOrigin?: Vec2,
    centreShot = false,
    aim = attack.aim,
  ): void {
    if (attack.hit.has(target.id)) return;
    attack.hit.add(target.id);
    // An in-place swing on a civilian is the harmless "Hey!" annoy.
    if (attack.inPlace && type === 'melee' && target.faction === 'civilian' && target.civilian) {
      this.world.systems.npcs?.civilians.annoy(target, attack.aim);
      return;
    }
    if (attack.def.kick && this.world.systems.props?.kick(target.id, attack.aim)) return;
    const dx = target.transform.x - origin.x,
      dz = target.transform.z - origin.z,
      distance = dHypot(dx, dz);
    this.direction.x = distance ? dx / distance : attack.aim.x;
    this.direction.z = distance ? dz / distance : attack.aim.z;
    const def = attack.def,
      distanceFalloff = def.distanceFalloff;
    if (distanceFalloff)
      falloff *=
        1 -
        (1 - distanceFalloff.minimum) *
          Math.max(0, Math.min(1, (distance - distanceFalloff.start) / (distanceFalloff.end - distanceFalloff.start)));
    const alive = target.health.current > 0;
    const amount = this.damage.apply({
      attackId: attack.id,
      actionId: def.id,
      sourceId: attack.sourceId,
      targetId: target.id,
      origin,
      ...(shotOrigin ? { shotOrigin } : {}),
      ...(type === 'bullet' ? { aim } : type === 'melee' && !attack.style ? { combo: attack.combo, aim } : {}),
      direction: this.direction,
      base: def.damage * falloff,
      multiplier: this.world.entities.get(attack.sourceId)?.combat?.damageMultiplier ?? 1,
      type,
      radius: def.splash?.radius ?? def.range,
      spread: def.spread,
      knockback: def.knockback * falloff,
      stagger: def.stagger,
      knockdown: def.pointBlank ? centreShot && distance <= def.pointBlank.distanceM : def.knockdown,
      ...(def.pointBlank && centreShot && distance <= def.pointBlank.distanceM ? { knockdownTicks: def.pointBlank.knockdownTicks } : {}),
      ...(def.fire ? { permanent: true } : {}),
      ...(attack.style ? { sweep: true } : {}),
      ...(def.hitStopMs === undefined ? {} : { hitStopMs: def.hitStopMs }),
    });
    if (alive && target.health.current === 0 && def.category === 'melee') this.effects.noise(origin, def.noiseRadius, def.id);
    if (alive && target.faction === 'infected' && (amount || def.damage === 0) && def.status)
      this.status.apply(target, def.status, attack.sourceId, def.id, attack.id);
    if (
      alive &&
      amount > 0 &&
      target.faction === 'infected' &&
      def.pinS !== undefined &&
      !this.world.hooks.actorCombat?.(this.world, target)?.immunePin
    ) {
      const duration = infectedTraits(target.archetype)?.nailPinS ?? def.pinS;
      this.status.apply(target, { kind: 'pinned', duration, maxStacks: 1, dps: 0, slow: 1 }, attack.sourceId, def.id, attack.id);
    }
  }
  private splash(attack: Attack, position: Vec2 & { y?: number }, directTargetId?: number): void {
    const def = attack.def,
      splash = def.splash!;
    if (def.rocket && this.world.systems.explosions) {
      this.world.systems.explosions.blast(actionExplosions[def.id], position, {
        sourceId: attack.sourceId,
        height: position.y ?? 0,
        radius: splash.radius,
        directTargetId,
        attackId: attack.id,
        actionId: def.id,
        multiplier: this.world.entities.get(attack.sourceId)?.combat?.damageMultiplier ?? 1,
      });
      return;
    }
    for (const target of this.query.splash(position, splash.radius)) {
      const distance = def.splashExplosion
        ? dHypot(target.transform.x - position.x, target.transform.z - position.z)
        : dHypot3(target.transform.x - position.x, target.transform.z - position.z, target.transform.y - 0.7);
      const molotov = def.splashExplosion ? explosionDef(def.splashExplosion) : null;
      const falloff = molotov
        ? blastDamage(molotov, distance, splash.radius) / molotov.damage
        : Math.max(0, 1 - (splash.falloff * distance) / splash.radius);
      if (def.category === 'ability' && target.faction !== 'infected') continue;
      this.hit(attack, target, position, def.category === 'ability' ? 'melee' : 'explosive', falloff);
    }
  }
  /** E27: physics impulses, props/barricades/vehicles, fx and chains for an already-resolved splash (damage stays here). */
  private blast(attack: Attack, at: Vec2): void {
    const id = actionExplosions[attack.def.id];
    if (id && !attack.def.rocket)
      this.world.systems.explosions?.blast(id, at, {
        sourceId: attack.sourceId,
        actionId: attack.def.id,
        radius: attack.def.splash!.radius,
        damage: false,
      });
  }
  private environment(
    attack: Attack,
    origin: Vec2 & { y: number },
    direction: Vec2 & { y?: number },
    range: number,
    target: EntitySnapshot | null = null,
    scale = 1,
  ): boolean {
    if (target) {
      const dx = target.transform.x - origin.x,
        dz = target.transform.z - origin.z,
        along = dx * direction.x + dz * direction.z;
      range = Math.min(
        range,
        Math.max(0, along - Math.sqrt(Math.max(0, (target.combat?.radius ?? 0.4) ** 2 - (dx * dx + dz * dz - along * along)))),
      );
    }
    return (
      this.world.systems.destruction?.strike(
        attack.def.id,
        attack.def.damage * scale * (this.world.entities.get(attack.sourceId)?.combat?.damageMultiplier ?? 1),
        origin,
        { ...direction, y: direction.y ?? 0 },
        range,
      ) ?? false
    );
  }
  private readonly resolve = (attack: Attack): void => {
    const source = this.world.entities.get(attack.sourceId)!,
      def = attack.def;
    this.observations.emit({ type: 'attack.preparing', tick: this.world.tick, attack });
    if (def.category === 'ranged') this.attackEvent(attack);
    if (def.effect && def.category === 'ability') {
      this.effects.create(attack, source.transform);
      return;
    }
    if (def.category === 'throwable' || def.projectile) this.launch(attack, source, def);
    else if (def.splash) this.splash(attack, source.transform);
    else if (attack.style === 'roundhouse') this.sweep(attack, source);
    else if (def.category === 'melee' || def.category === 'ability') {
      this.environment(attack, { ...source.transform, y: source.transform.y + 0.3 }, attack.aim, def.range);
      for (const target of this.query.melee(
        source.id,
        source.transform,
        attack.aim,
        def.range,
        def.arc,
        def.maxTargets,
        attack.inPlace,
        attack.target,
      ))
        this.hit(attack, target, source.transform, 'melee');
    } else if (def.stream) this.stream(attack, source, def);
    else if ((def.pellets ?? 1) > 1) this.pellets(attack, source, def);
    else {
      const target = this.query.ray(source.id, { ...source.transform, y: source.transform.y + 0.45 }, attack.aim, def.range);
      const blocked = this.environment(attack, { ...source.transform, y: source.transform.y + 0.45 }, attack.aim, def.range, target);
      if (target && !blocked) this.hit(attack, target, source.transform, 'bullet');
    }
  };
  /** Launches a rocket (toward its target or aim point) or a projectile/throwable (with its landing point). */
  private launch(attack: Attack, source: EntitySnapshot, def: Attack['def']): void {
    if (def.rocket) {
      // Pointer aim supplies a world point; direction-only devices keep the
      // catalog range. Never turn a ground click into a flat max-range ray.
      const target = attack.target === undefined ? undefined : this.world.entities.get(attack.target);
      const point = target?.health.current ? target.transform : attack.aimPoint;
      const dx = point ? point.x - source.transform.x : attack.aim.x * def.range;
      const dz = point ? point.z - source.transform.z : attack.aim.z * def.range;
      const x = source.transform.x + dx,
        z = source.transform.z + dz;
      const y = target?.health.current ? target.transform.y : (this.world.systems.districts?.pavingHeight(x, z) ?? 0);
      this.projectiles.push({
        attack,
        x: source.transform.x,
        y: source.transform.y + 0.45,
        z: source.transform.z,
        from: { x: source.transform.x, z: source.transform.z },
        destination: { x, y, z },
        landing: null,
        flightTicks: 0,
        travelled: 0,
        landed: false,
      });
      return;
    }
    let landing: Vec2 | null = null;
    if (def.category === 'throwable') {
      const dx = attack.aimPoint ? attack.aimPoint.x - source.transform.x : attack.aim.x * def.range;
      const dz = attack.aimPoint ? attack.aimPoint.z - source.transform.z : attack.aim.z * def.range;
      const distance = dHypot(dx, dz),
        scale = distance > def.range ? def.range / distance : 1;
      landing = { x: source.transform.x + dx * scale, z: source.transform.z + dz * scale };
    }
    this.projectiles.push({
      attack,
      x: source.transform.x,
      y: def.category === 'ranged' ? source.transform.y + 0.45 : 0.7,
      z: source.transform.z,
      from: { x: source.transform.x, z: source.transform.z },
      landing,
      flightTicks: landing
        ? Math.max(1, actionTicks(dHypot(landing.x - source.transform.x, landing.z - source.transform.z) / (def.projectile?.speed ?? 12)))
        : 0,
      travelled: 0,
      landed: false,
    });
  }
  /** A stream (flamethrower) heats every exposed infected in its cone and ignites the ground along it. */
  private stream(attack: Attack, source: EntitySnapshot, def: Attack['def']): void {
    const origin = { ...source.transform, y: source.transform.y + 0.45 };
    const streamRange = attack.aimPoint
      ? Math.max(2, Math.min(def.range, dHypot(attack.aimPoint.x - source.transform.x, attack.aimPoint.z - source.transform.z)))
      : def.range;
    const halfCone = dCos((def.spread * Math.PI) / 360);
    // Heat fills the cone: each exposed infected receives the full stream tick,
    // independently of other bodies. Walls and destructibles still stop it.
    for (const id of [...this.query.nearby(origin, streamRange)]) {
      const target = this.world.entities.get(id);
      if (!target || target.faction !== 'infected' || target.health.current <= 0 || target.hidden) continue;
      const dx = target.transform.x - origin.x,
        dz = target.transform.z - origin.z,
        distance = dHypot(dx, dz);
      if (distance > streamRange || (distance > 1e-6 && (dx * attack.aim.x + dz * attack.aim.z) / distance < halfCone)) continue;
      const direction = { x: dx / distance, y: 0, z: dz / distance };
      if (
        !this.query.visible(origin, target.transform, target.id) ||
        (this.world.systems.destruction?.trace(origin, direction, distance)?.distance ?? distance) < distance - 0.05
      )
        continue;
      this.hit(attack, target, source.transform, 'bullet');
    }
    const cover = this.world.systems.destruction?.trace(origin, { ...attack.aim, y: 0 }, streamRange)?.distance ?? streamRange;
    const distance = Math.max(0, Math.min(cover, this.query.clearDistance(origin, attack.aim, streamRange)) - 0.08);
    // Heat touches ground along the clipped stream, not just its endpoint.
    this.world.systems.hazards?.ignitePatch({ x: origin.x + attack.aim.x * distance, z: origin.z + attack.aim.z * distance }, 0.65, 5);
    for (let along = 1; along < distance; along += 2)
      this.world.systems.hazards?.ignitePatch({ x: origin.x + attack.aim.x * along, z: origin.z + attack.aim.z * along }, 0.65, 5);
  }
  /** Pellet spread: each target is hit once with its share of the pellets that reached it. */
  private pellets(attack: Attack, source: EntitySnapshot, def: Attack['def']): void {
    this.pelletHits.clear();
    const count = def.pellets!,
      angle = dAtan2(attack.aim.z, attack.aim.x);
    for (let i = 0; i < count; i++) {
      const direction = angle + ((i / (count - 1) - 0.5) * def.spread * Math.PI) / 180;
      this.pelletDirection.x = dCos(direction);
      this.pelletDirection.y = attack.aim.y ?? 0;
      this.pelletDirection.z = dSin(direction);
      const target = this.query.ray(source.id, { ...source.transform, y: source.transform.y + 0.45 }, this.pelletDirection, def.range);
      const blocked = this.environment(
        attack,
        { ...source.transform, y: source.transform.y + 0.45 },
        this.pelletDirection,
        def.range,
        target,
        1 / count,
      );
      if (target && !blocked) {
        const cluster = this.pelletHits.get(target) ?? { count: 0, x: 0, z: 0 };
        cluster.count++;
        cluster.x += this.pelletDirection.x;
        cluster.z += this.pelletDirection.z;
        this.pelletHits.set(target, cluster);
      }
    }
    const centreTarget = def.pointBlank
      ? this.query.ray(source.id, { ...source.transform, y: source.transform.y + 0.45 }, attack.aim, def.range)
      : undefined;
    for (const [target, hits] of this.pelletHits)
      this.hit(attack, target, source.transform, 'bullet', hits.count / count, undefined, target === centreTarget, {
        x: hits.x / hits.count,
        z: hits.z / hits.count,
        y: attack.aim.y,
      });
  }
  /** Roundhouse: the bat turns a full circle over the active window (the facing yaw grows from the aim, so the
   * sim angle atan2(z, x) falls); each infected in the radius is struck on the tick the sweep passes it. */
  private sweep(attack: Attack, source: EntitySnapshot): void {
    const def = attack.def,
      window = Math.max(1, attack.recoveryAt - attack.activeAt);
    const swept = Math.PI * 2 * Math.min(1, (this.world.tick - attack.activeAt + 1) / window),
      start = dAtan2(attack.aim.z, attack.aim.x);
    // The sweep connects with the nearest few only (PO: fight a few, never the whole crowd at once).
    if (!attack.sweep) {
      const d = (e: EntitySnapshot) => dHypot(e.transform.x - source.transform.x, e.transform.z - source.transform.z);
      attack.sweep = this.query
        .melee(source.id, source.transform, attack.aim, def.range, 360, 1000)
        .filter(e => e.faction === 'infected')
        .sort((a, b) => d(a) - d(b) || a.id - b.id)
        .slice(0, def.maxTargets)
        .map(e => e.id);
    }
    for (const id of attack.sweep) {
      const target = this.world.entities.get(id);
      if (!target || attack.hit.has(id) || target.health.current <= 0) continue;
      const angle = dAtan2(target.transform.z - source.transform.z, target.transform.x - source.transform.x);
      if ((((start - angle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) <= swept + 1e-9)
        this.hit(attack, target, source.transform, 'melee');
    }
  }
  private updateProjectiles(): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i],
        def = p.attack.def,
        age = this.world.tick - p.attack.activeAt;
      if (p.destination && age > 0) this.rocketStep(p, i, def);
      else if (p.landing) this.throwStep(p, i, def, age);
      else if (age > 0) this.bulletStep(p, i, def, age);
    }
  }
  /** A rocket flies toward its destination; it explodes on a body, cover or arrival (a dud before 5 m of flight). */
  private rocketStep(p: Projectile, i: number, def: Attack['def']): void {
    const destination = p.destination!;
    const dx = destination.x - p.x,
      dy = destination.y - p.y,
      dz = destination.z - p.z;
    const horizontal = dHypot(dx, dz),
      distance = dHypot(horizontal, dy);
    const arrived = distance <= def.projectile!.speed / 60;
    const step = arrived ? horizontal : ((def.projectile!.speed / 60) * horizontal) / distance;
    const direction = { x: horizontal ? dx / horizontal : 0, y: horizontal ? dy / horizontal : 0, z: horizontal ? dz / horizontal : 0 };
    const wall = Math.min(
      this.query.clearDistance(p, direction, step),
      this.world.systems.destruction?.trace(p, direction, step)?.distance ?? step,
    );
    const target = this.query.ray(p.attack.sourceId, p, direction, wall, p.attack.hit);
    let travel = wall;
    if (target) {
      const tx = target.transform.x - p.x,
        tz = target.transform.z - p.z;
      const along = tx * direction.x + tz * direction.z,
        radius = target.combat?.radius ?? 0.4;
      travel = Math.max(0, along - Math.sqrt(Math.max(0, radius * radius - (tx * tx + tz * tz - along * along))));
    }
    const impact = !!target || wall < step || arrived;
    if (impact && p.travelled + travel < 5) {
      this.world.events.emit(dudEvent(this.world.tick, p, direction, travel)); // a harmless dud (cover too); PO 12-16: puff + clunk
      this.projectiles.splice(i, 1);
      return;
    }
    p.x += direction.x * travel;
    p.y += direction.y * travel;
    p.z += direction.z * travel;
    p.travelled += travel;
    if (impact) {
      if (!target && wall === step) Object.assign(p, destination);
      this.splash(p.attack, p, target?.id);
      this.blast(p.attack, p);
      // Impact alerts use an explosion cue, rather than replaying the launch
      // sprite and competing with the next rocket's discharge voice.
      this.effects.noise(p, def.noiseRadius, 'explosion.rocket', p.attack.sourceId, 'explosionLarge');
      this.world.events.emit({
        type: 'combat.exploded',
        tick: this.world.tick,
        sourceId: p.attack.sourceId,
        attackId: p.attack.id,
        radius: def.splash?.radius ?? 0,
        position: { x: p.x, y: p.y, z: p.z },
      });
      this.projectiles.splice(i, 1);
    }
  }
  /** A thrown item arcs to its landing point and goes off after its fuse. */
  private throwStep(p: Projectile, i: number, def: Attack['def'], age: number): void {
    const landing = p.landing!;
    const progress = Math.min(1, age / p.flightTicks),
      time = p.flightTicks / 60;
    p.x = p.from.x + (landing.x - p.from.x) * progress;
    p.z = p.from.z + (landing.z - p.from.z) * progress;
    p.y = 0.7 * (1 - progress) + 0.5 * (def.projectile?.gravity ?? 9.81) * time * time * progress * (1 - progress);
    if (progress === 1 && !p.landed) {
      p.landed = true;
      this.world.events.emit({
        type: 'combat.landed',
        tick: this.world.tick,
        sourceId: p.attack.sourceId,
        attackId: p.attack.id,
        position: { x: p.x, y: p.y, z: p.z },
      });
    }
    if (p.landed && age >= actionTicks(def.fuse)) {
      if (def.splash) {
        this.splash(p.attack, p);
        this.blast(p.attack, p);
      }
      this.effects.create(p.attack, p);
      if (def.category === 'throwable' && def.damage) this.effects.noise(p, def.noiseRadius, def.id);
      this.world.events.emit({
        type: 'combat.exploded',
        tick: this.world.tick,
        sourceId: p.attack.sourceId,
        attackId: p.attack.id,
        radius: def.splash?.radius ?? 0,
        position: { x: p.x, y: p.y, z: p.z },
      });
      this.projectiles.splice(i, 1);
    }
  }
  /** A bullet or projectile step: environment, splash on contact, piercing hits, travel and expiry. */
  private bulletStep(p: Projectile, i: number, def: Attack['def'], age: number): void {
    const step = Math.min(def.range - p.travelled, def.projectile!.speed / 60);
    this.origin.x = p.x;
    this.origin.y = p.y;
    this.origin.z = p.z;
    let target = this.query.ray(p.attack.sourceId, this.origin, p.attack.aim, step, p.attack.hit);
    const wall = this.query.clearDistance(this.origin, p.attack.aim, step);
    if (!def.splash && this.environment(p.attack, this.origin, p.attack.aim, step, target)) {
      this.projectiles.splice(i, 1);
      return;
    }
    if (def.splash && (target || wall < step || p.travelled + wall >= def.range)) {
      if (target) {
        p.x = target.transform.x;
        p.z = target.transform.z;
      } else {
        p.x += p.attack.aim.x * wall;
        p.z += p.attack.aim.z * wall;
      }
      this.splash(p.attack, p, target?.id);
      this.blast(p.attack, p);
      this.effects.noise(p, def.noiseRadius, def.id);
      this.world.events.emit({
        type: 'combat.exploded',
        tick: this.world.tick,
        sourceId: p.attack.sourceId,
        attackId: p.attack.id,
        radius: def.splash?.radius ?? 0,
        position: { x: p.x, y: p.y, z: p.z },
      });
      this.projectiles.splice(i, 1);
      return;
    }
    while (target && p.attack.hit.size < def.maxTargets) {
      this.hit(p.attack, target, this.origin, 'bullet', 1, p.from);
      if (p.attack.hit.size > def.projectile!.pierce) break;
      target = this.query.ray(p.attack.sourceId, this.origin, p.attack.aim, step, p.attack.hit);
    }
    p.x += p.attack.aim.x * wall;
    p.z += p.attack.aim.z * wall;
    p.travelled += wall;
    p.y += (p.attack.aim.y ?? 0) * wall - (def.projectile!.gravity * (age - 0.5)) / 3600;
    if (
      wall < step ||
      p.travelled >= def.range ||
      p.y < 0 ||
      p.attack.hit.size > def.projectile!.pierce ||
      p.attack.hit.size >= def.maxTargets
    )
      this.projectiles.splice(i, 1);
  }
  snapshot() {
    const attack = (a: Attack) => ({
      id: a.id,
      sourceId: a.sourceId,
      side: a.side,
      actionId: a.def.id,
      autoAim: a.autoAim,
      combo: a.combo,
      inPlace: a.inPlace,
      aim: a.aim,
      aimPoint: a.aimPoint,
      started: a.started,
      activeAt: a.activeAt,
      recoveryAt: a.recoveryAt,
      endsAt: a.endsAt,
      resolved: a.resolved,
      hit: [...a.hit],
    });
    const buffered = this.runner.snapshotBuffer();
    return {
      ...(this.effects.zones.length ? { zones: this.effects.snapshot() } : {}),
      ...(Object.keys(buffered).length ? { buffered } : {}),
      sequence: this.runner.lastAttackId,
      gunReady: { ...this.runner.gunReady },
      chains: this.runner.snapshotChains(),
      god: this.damage.god,
      infiniteCharges: this.runner.infiniteCharges,
      aimAssist: this.assist.setting,
      water: this.status.water,
      running: Object.values(this.runner.running).map(attack),
      projectiles: this.projectiles.map(p => ({ ...p, attack: attack(p.attack) })),
    };
  }
}
/** Test-only seam: the same Combat typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: Combat) => target as unknown as { splash: Combat['splash'] };
