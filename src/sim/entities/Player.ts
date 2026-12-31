// Adapted from folio-2025 Player.js by Bruno Simon (MIT), commit 41046b5: pre/post physics intent split.
import { FIXED_DT } from '../../core/Clock';
import { actionTicks, survivor, type ActionState, type AnimationState, type GearTier, type SurvivorVariant } from '../../data/survivor';
import { EventBus } from '../../core/EventBus';
import { ClaimPoint } from '../core/ClaimPoint';
import type { InputFrame } from '../../core/InputFrame';
import type { Physics } from '../../physics/Physics';
import type { EntitySnapshot, GameEvent } from '../world/types';
import { KinematicController } from '../locomotion/KinematicController';
import { dHypot } from '../../core/deterministicMath';
import { plantedStrike } from '../../data/meleeCombos';
import { getUpS } from '../../data/motionTimings';
import { ticks as secondsToTicks } from '../../core/maths';
/** The get-up clip spans the natural get-up from lying (data/motionTimings, PO 12-19). */
const courierGetUpTicks = secondsToTicks(getUpS);

/** Owns survivor timers and animation intent; combat calls damage()/act(), missions setCheckpoint(). */
export class Player {
  readonly observations = new EventBus<{ type: 'respawn.preparing' | 'motor.preparing'; tick: number }>(event => ({ ...event }));
  private readonly motorHold = new ClaimPoint<'motor'>();
  holdMotor(): void {
    this.motorHold.claim('motor');
  }
  prepareMotor(tick: number): boolean {
    return this.motorHold.ask('motor', () => this.observations.emit({ type: 'motor.preparing', tick })) === true;
  }
  private readonly respawnPlacement = new ClaimPoint<'respawn'>();
  /** Called after an owner supplied the respawn pose and collider placement. */
  completeRespawnPlacement(): void {
    this.respawnPlacement.claim('respawn');
  }
  prepareRespawn(tick: number): boolean {
    return this.respawnPlacement.ask('respawn', () => this.observations.emit({ type: 'respawn.preparing', tick })) === true;
  }
  readonly locomotion: KinematicController;
  progressionSpeed = 1;
  private lastDamage = -Infinity;
  private action: ActionState | null = null;
  private actionUntil = 0;
  constructor(
    readonly entity: EntitySnapshot,
    private readonly physics: Physics,
    private readonly events: EventBus<GameEvent>,
  ) {
    this.locomotion = new KinematicController(physics);
    entity.locomotion = this.locomotion.response;
    entity.survivor = {
      variant: 'female',
      gearTier: 0,
      animation: 'idle',
      animationTick: 0,
      velocity: this.locomotion.velocity,
      grounded: false,
      invulnerableUntil: 0,
      checkpoint: { ...entity.transform },
      diedAt: null,
    };
  }
  private animate(state: AnimationState, tick: number): void {
    const pose = this.entity.survivor!;
    if (pose.animation !== state) {
      pose.animation = state;
      pose.animationTick = tick;
    }
  }
  prePhysics(input: InputFrame, tick: number, enabled = true): void {
    const state = this.entity.survivor!,
      health = this.entity.health;
    // Finite level floors have edges. Use the normal death/checkpoint lifecycle
    // when the survivor leaves the ground, rather than falling indefinitely.
    if (state.diedAt === null && this.entity.transform.y < survivor.fallDeathY) this.damage(health.max, tick);
    if (state.diedAt !== null && tick - state.diedAt >= survivor.respawnTicks) {
      Object.assign(this.entity.transform, state.checkpoint);
      this.physics.playerBody!.setTranslation(this.entity.transform, true);
      health.current = health.max;
      state.diedAt = null;
      delete this.entity.body;
      state.invulnerableUntil = tick;
      this.lastDamage = -Infinity;
      this.action = null;
      this.locomotion.reset();
      this.events.emit({ type: 'player.respawned', tick, id: this.entity.id });
    }
    // PO 2026-11-20: "Auto-healing ... needs to [be] much slower when I walk ... I need to rest somewhere to get healing speed
    // which we have now." Standing still heals at the full rate; any movement heals at movingRegenFactor of it.
    const resting = dHypot(this.locomotion.velocity.x, this.locomotion.velocity.z) < survivor.restingSpeed;
    if (state.diedAt === null && tick - this.lastDamage >= survivor.regenDelayTicks)
      health.current = Math.min(
        health.max,
        health.current + survivor.regenPerSecond * (resting ? 1 : survivor.movingRegenFactor) * FIXED_DT,
      );
    if (input.interact && state.diedAt === null) this.act('interact', tick);
    // E19 §5.5: running is the default; holding Walk caps the intent at walk speed (not on the bicycle).
    const walking = (input as InputFrame & { walk?: boolean }).walk && (this.entity as { riding?: number }).riding === undefined;
    const length = walking ? dHypot(input.move.x, input.move.z) : 0,
      cap = survivor.walkSpeed / survivor.speed;
    const planted =
      (state.knockdown && tick < state.knockdown.until) ||
      state.scriptedClip === 'get-up' ||
      state.scriptedClip === 'get-up-prone' ||
      (state.attack && tick < state.attack.endsAt && plantedStrike(state.attack));
    this.locomotion.move(
      length > cap ? { ...input, move: { x: (input.move.x / length) * cap, z: (input.move.z / length) * cap } } : input,
      this.entity.transform,
      state.diedAt === null && enabled && !planted,
    );
    this.locomotion.response.updatedAt = tick;
  }
  postPhysics(tick: number): void {
    const p = this.physics.playerBody!.translation(),
      state = this.entity.survivor!;
    Object.assign(this.entity.transform, p);
    state.grounded = this.physics.characterController!.computedGrounded();
    const speed = dHypot(this.locomotion.displacement.x, this.locomotion.displacement.z) / FIXED_DT;
    const knockdown = state.knockdown && tick < state.knockdown.until;
    this.animate(
      state.diedAt !== null
        ? 'die'
        : knockdown
          ? state.knockdown!.pinned || tick < state.knockdown!.until - Math.min(courierGetUpTicks, state.knockdown!.until - state.knockdown!.started)
            ? 'knockdown'
            : 'get-up'
          : tick - this.lastDamage < survivor.hurtTicks
            ? 'hurt'
            : this.action && tick < this.actionUntil
              ? this.action
              : speed > 2.5
                ? 'run'
                : speed > 0.01
                  ? 'walk'
                  : 'idle',
      tick,
    );
  }
  /** Returns accepted damage; independent herd contacts have already been deduplicated per zebra/attack. */
  damage(amount: number, tick: number, independentHit = false): number {
    if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Damage must be finite and nonnegative');
    const state = this.entity.survivor!;
    if (amount === 0 || state.diedAt !== null || (!independentHit && tick < state.invulnerableUntil)) return 0;
    const taken = Math.min(amount, this.entity.health.current);
    this.entity.health.current -= taken;
    this.lastDamage = tick;
    state.invulnerableUntil = tick + survivor.invulnerableTicks;
    this.events.emit({ type: 'player.damaged', tick, id: this.entity.id, amount: taken });
    if (this.entity.health.current === 0) {
      state.diedAt = tick;
      this.action = null;
      this.locomotion.reset();
      delete this.entity.body;
      this.animate('die', tick);
      this.events.emit({ type: 'player.died', tick, id: this.entity.id });
    } else this.animate('hurt', tick);
    return taken;
  }
  /** Presentation intent only: E05/E06 resolve weapons separately. */
  act(action: ActionState, tick: number, duration = actionTicks[action]): void {
    if (!Object.hasOwn(actionTicks, action)) throw new RangeError('Unknown survivor action');
    if (this.entity.survivor!.diedAt !== null) return;
    this.action = action;
    this.actionUntil = tick + duration;
    this.animate(action, tick);
    this.entity.survivor!.animationTick = tick;
  }
  /** A return to ordinary on-foot control must release every transient presentation layer. */
  resetPose(tick: number): void {
    const state = this.entity.survivor!;
    this.action = null;
    delete state.attack;
    delete state.knockdown;
    delete state.scriptedClip;
    state.animation = 'idle';
    state.animationTick = tick;
    this.locomotion.reset();
    state.velocity = this.locomotion.velocity;
  }
  /** Missions restore serialized records, then reset controller-local damage/action timers. */
  restoreVitals(tick: number, retry = false): void {
    const state = this.entity.survivor!;
    this.entity.health.current = this.entity.health.max;
    // The courier is not severable and carries no body-damage state; never restore a stale one.
    delete this.entity.body;
    state.diedAt = null;
    state.invulnerableUntil = tick;
    this.lastDamage = -Infinity;
    this.resetPose(tick);
    if (this.entity.combat) this.entity.combat.staggerUntil = tick;
    // A retry starts whole: a burn saved with the checkpoint would eat her with nothing burning near her.
    if (retry && this.entity.combat) this.entity.combat.statuses = [];
    this.entity.locomotion = this.locomotion.response;
  }
  setCheckpoint(position: { x: number; y: number; z: number }): void {
    if (!Object.values(position).every(Number.isFinite)) throw new RangeError('Checkpoint must be finite');
    Object.assign(this.entity.survivor!.checkpoint, position);
  }
  /** Cosmetic selection never changes gameplay stats. */
  select(variant: SurvivorVariant, gearTier: GearTier): void {
    if (!['female', 'male'].includes(variant) || !Number.isInteger(gearTier) || gearTier < 0 || gearTier > 4)
      throw new RangeError('Invalid survivor selection');
    this.entity.survivor!.variant = variant;
    this.entity.survivor!.gearTier = gearTier;
  }
}
