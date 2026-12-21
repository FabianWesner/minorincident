/**
 * Deterministic courier displacement probe. Measures the courier's actual per-tick motion against the motion expected
 * from input/controller movement, continuous knockback/push steps and scripted vehicle/pose moves, and attributes every
 * flagged jump to the system that last wrote her transform.
 */
import { SimPhase, TickSlot } from '../../src/core/SimPhase';
import { maxContactStepM } from '../../src/sim/body/motion';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

export interface JumpCause {
  kind: string;
  detail?: string;
}

export interface CourierJump {
  tick: number;
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
  dx: number;
  dy: number;
  dz: number;
  /** Planar displacement (metres). */
  distance: number;
  /** Planar displacement explained by input/controller motion plus continuous authored steps. */
  expected: { x: number; z: number; distance: number };
  /** Planar displacement not explained by expected motion. */
  beyondExpected: number;
  rolling10: { distance: number; expected: number; excess: number };
  causes: JumpCause[];
  writers: string[];
  events: string[];
  phases: Record<string, string>;
  input: { x: number; z: number };
  velocity: { x: number; z: number };
  nearInfected: number;
  nearDowned: number;
  nearCorpses: number;
  flags: { singleTick: boolean; rolling: boolean; beyondExpected: boolean };
}

export interface CourierJumpProbeOptions {
  /** Single-tick planar jump threshold (default 0.5 m). */
  singleTickM?: number;
  /** Rolling window jump threshold (default 1.5 m over 10 ticks). */
  rollingM?: number;
  rollingTicks?: number;
  /** Displacement beyond expected motion that flags a tick (default 0.15 m). */
  beyondExpectedM?: number;
  /** Cap counted as continuous for authored knockback/push (default maxContactStepM). */
  continuousStepM?: number;
}

interface Sample {
  x: number;
  z: number;
  tag: string;
}

type Player = EntitySnapshot;
const finite = (v: number): number => (Number.isFinite(v) ? v : 0);

export class CourierJumpProbe {
  readonly jumps: CourierJump[] = [];
  readonly ticks: { tick: number; distance: number; beyond: number; causes: string[] }[] = [];
  maxSingleTick = 0;
  /** Continuous authored knockback slide steps observed on the courier (metres in total). */
  knockbackSlideM = 0;
  private disposed = false;
  private readonly options: Required<CourierJumpProbeOptions>;
  private readonly stops: (() => void)[] = [];
  private player: Player | undefined;
  private prev = { x: 0, y: 0, z: 0 };
  private samples: Sample[] = [];
  private writers: string[] = [];
  private events: string[] = [];
  private causes: JumpCause[] = [];
  private inputExpected = { x: 0, z: 0 };
  private knockbackRaw = { x: 0, z: 0 };
  private pushRaw = { x: 0, z: 0 };
  private writerNames: string[] = [];
  private lastBlockerChange = -Infinity;
  private lastVehicleEvent = -Infinity;
  private lastRespawn = -Infinity;
  private lastAttack = -Infinity;
  private lastMountedEvent = -Infinity;
  private wasRiding = false;
  private wasMounted = false;
  private sliding = false;
  private recent: { dx: number; dz: number; ex: number; ez: number; tick: number }[] = [];
  private readonly originalUpdate: SimWorld['update'];
  private readonly originalMethods: { target: object; key: string; value: unknown }[] = [];

  constructor(
    private readonly world: SimWorld,
    options: CourierJumpProbeOptions = {},
  ) {
    this.options = {
      singleTickM: options.singleTickM ?? 0.5,
      rollingM: options.rollingM ?? 1.5,
      rollingTicks: options.rollingTicks ?? 10,
      beyondExpectedM: options.beyondExpectedM ?? 0.15,
      continuousStepM: options.continuousStepM ?? maxContactStepM,
    };
    this.player = world.entities.get(1);
    this.originalUpdate = world.update.bind(world);
    this.instrumentSolids();
    this.instrumentKnockback();
    this.instrumentRescue();
    this.instrumentEvents();
    this.attachPhases();
    world.update = (...args: Parameters<SimWorld['update']>) => {
      this.beginTick();
      const result = this.originalUpdate(...args);
      this.endTick();
      return result;
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const stop of this.stops.splice(0)) stop();
    for (const { target, key, value } of this.originalMethods.splice(0).reverse()) {
      (target as Record<string, unknown>)[key] = value;
    }
    this.world.update = this.originalUpdate;
  }

  private replace(target: object, key: string, wrap: (original: (...args: never[]) => unknown) => unknown): void {
    const record = target as Record<string, unknown>;
    const original = record[key] as (...args: never[]) => unknown;
    if (typeof original !== 'function') return;
    const value = wrap(original.bind(target) as (...args: never[]) => unknown);
    this.originalMethods.push({ target, key, value: original });
    record[key] = value;
  }

  private bodyPosition(): { x: number; y: number; z: number } {
    const body = this.world.physics.playerBody?.translation();
    if (body) return { x: body.x, y: body.y, z: body.z };
    const p = this.player?.transform;
    return p ? { x: p.x, y: p.y, z: p.z } : { x: 0, y: 0, z: 0 };
  }

  private instrumentSolids(): void {
    const solids = this.world.solids;
    const courier = (e: unknown): boolean => e === this.player || (e as EntitySnapshot | undefined)?.id === 1;
    this.replace(solids, 'wrote', original => (e: unknown, writer: string) => {
      if (courier(e)) {
        this.writers.push(`wrote:${writer}`);
        this.writerNames.push(writer);
      }
      return (original as (e: unknown, writer: string) => unknown)(e, writer);
    });
    this.replace(solids, 'relocate', original => (...args: unknown[]) => {
      const [e, , writer] = args as [unknown, unknown, string];
      const before = this.player ? { x: this.player.transform.x, z: this.player.transform.z } : undefined;
      const result = (original as (...args: unknown[]) => boolean)(...args);
      if (courier(e) && before && this.player) {
        const dx = this.player.transform.x - before.x,
          dz = this.player.transform.z - before.z;
        this.writers.push(`relocate:${writer}${result ? '' : ':rejected'}`);
        this.writerNames.push(writer);
        if (writer === 'special.swept-contact') {
          this.pushRaw.x += dx;
          this.pushRaw.z += dz;
        }
      }
      return result;
    });
    this.replace(solids, 'admit', original => (...args: unknown[]) => {
      const [e, writer] = args as [unknown, string];
      const result = (original as (...args: unknown[]) => boolean)(...args);
      if (courier(e)) {
        this.writers.push(`admit:${writer}${result ? '' : ':pending'}`);
        this.writerNames.push(writer);
      }
      return result;
    });
    this.replace(solids, 'commit', original => () => {
      const before = this.player ? { x: this.player.transform.x, z: this.player.transform.z } : undefined;
      const failures = solids.failures;
      const result = (original as () => void)();
      if (before && this.player) {
        const dx = this.player.transform.x - before.x,
          dz = this.player.transform.z - before.z;
        const moved = Math.hypot(dx, dz);
        if (moved > 1e-4)
          this.causes.push({
            kind: solids.failures > failures ? 'collision-failure' : moved > this.options.continuousStepM ? 'collision-fallback' : 'collision-projection',
            detail: `commit moved ${moved.toFixed(3)}m`,
          });
      }
      return result;
    });
  }

  private instrumentKnockback(): void {
    this.replace(this.world.knockback, 'apply', original => (entity: EntitySnapshot, direction: { x: number; z: number }, impulse: number, ticks = 1) => {
      const before = entity === this.player ? this.bodyPosition() : undefined;
      const result = (original as (...args: unknown[]) => void)(entity, direction, impulse, ticks);
      if (before && entity === this.player && !this.sliding) {
        const after = this.bodyPosition();
        const dx = after.x - before.x,
          dz = after.z - before.z;
        this.knockbackRaw.x += dx;
        this.knockbackRaw.z += dz;
        this.causes.push({
          kind: 'knockback',
          detail: `impulse=${impulse.toFixed(2)} ticks=${ticks} moved=${Math.hypot(dx, dz).toFixed(3)}`,
        });
      }
      return result;
    });
    this.replace(this.world.knockback, 'slide', original => (entity: EntitySnapshot) => {
      if (entity !== this.player) return (original as (e: EntitySnapshot) => void)(entity);
      const before = this.bodyPosition();
      this.sliding = true;
      let result: unknown;
      try {
        result = (original as (e: EntitySnapshot) => void)(entity);
      } finally {
        this.sliding = false;
      }
      const after = this.bodyPosition();
      const dx = after.x - before.x,
        dz = after.z - before.z;
      this.knockbackRaw.x += dx;
      this.knockbackRaw.z += dz;
      if (Math.hypot(dx, dz) > 1e-4) {
        this.knockbackSlideM += Math.hypot(dx, dz);
        this.causes.push({ kind: 'knockback-slide', detail: `step=${Math.hypot(dx, dz).toFixed(3)}m` });
      }
      return result;
    });
  }

  private instrumentRescue(): void {
    const rescue = this.world.trapRescue;
    if (!rescue) return;
    this.replace(rescue, 'update', original => () => {
      const before = this.player ? { x: this.player.transform.x, z: this.player.transform.z, rescues: rescue.rescues } : undefined;
      const result = (original as () => void)();
      if (before && this.player && rescue.rescues !== before.rescues) {
        const dx = this.player.transform.x - before.x,
          dz = this.player.transform.z - before.z;
        this.writers.push('trapRescue');
        this.writerNames.push('trapRescue');
        this.causes.push({ kind: 'rescue', detail: `trapRescue moved ${Math.hypot(dx, dz).toFixed(3)}m` });
      }
      return result;
    });
  }

  private instrumentEvents(): void {
    const world = this.world;
    const on = <T extends Parameters<SimWorld['events']['on']>[0]>(type: T, fn: (event: unknown) => void): void => {
      this.stops.push(world.events.on(type, fn as never));
    };
    on('player.died', () => {
      this.events.push('player.died');
      this.lastAttack = world.tick;
    });
    on('player.respawned', () => {
      this.events.push('player.respawned');
      this.lastRespawn = world.tick;
    });
    on('vehicle.entered', () => {
      this.events.push('vehicle.entered');
      this.lastVehicleEvent = world.tick;
    });
    on('vehicle.exited', () => {
      this.events.push('vehicle.exited');
      this.lastVehicleEvent = world.tick;
    });
    on('mounted-gun.mounted', () => {
      this.events.push('mounted-gun.mounted');
      this.lastMountedEvent = world.tick;
    });
    on('mounted-gun.dismounted', () => {
      this.events.push('mounted-gun.dismounted');
      this.lastMountedEvent = world.tick;
    });
    on('world.blocker.changed', () => {
      this.lastBlockerChange = world.tick;
    });
    on('infected.attack', e => {
      const event = e as { targetId?: number; special?: string };
      if (event.targetId === 1) {
        this.events.push(`infected.attack:${event.special ?? ''}`);
        this.lastAttack = world.tick;
      }
    });
    on('combat.hit', e => {
      const event = e as { targetId?: number; actionId?: string; knockback?: number };
      if (event.targetId === 1) {
        this.events.push(`combat.hit:${event.actionId ?? ''}:${event.knockback ?? 0}`);
        this.lastAttack = world.tick;
      }
    });
    on('infected.special', e => {
      const event = e as { stage?: string; move?: string };
      if (event.stage === 'active' && event.move) this.events.push(`special:${event.move}`);
    });
    on('telegraph', e => {
      const event = e as { special?: string; target?: { id?: number } };
      if (event.special && event.target?.id === 1) this.events.push(`telegraph:${event.special}`);
    });
  }

  private attachPhases(): void {
    const orders: [string, number][] = [
      ['input', SimPhase.input + 0.9],
      ['intent', SimPhase.intent + 0.5],
      ['ai', SimPhase.ai + 0.9],
      ['physics', SimPhase.physics + 0.5],
      ['knockback', TickSlot.knockback + 0.01],
      ['combat', SimPhase.combat + 0.5],
      ['missions', SimPhase.missions + 0.4],
      ['cleanup', SimPhase.cleanup + 0.2],
      ['followerClamp', TickSlot.followerClamp + 0.05],
      ['facing', TickSlot.facing + 0.05],
      ['solidsCommit', TickSlot.solidsCommit + 0.05],
      ['publish', TickSlot.motionPublish + 0.5],
    ];
    for (const [tag, order] of orders)
      this.stops.push(
        this.world.events.on(
          'sim.tick',
          () => {
            if (this.player) this.samples.push({ x: this.player.transform.x, z: this.player.transform.z, tag });
            if (tag === 'intent') this.captureInputExpected();
          },
          order,
        ),
      );
  }

  private captureInputExpected(): void {
    const loco = this.world.systems.player?.locomotion;
    if (!this.player || !loco || loco.response.updatedAt !== this.world.tick) return;
    this.inputExpected.x = loco.displacement.x;
    this.inputExpected.z = loco.displacement.z;
  }

  private beginTick(): void {
    this.player = this.world.entities.get(1);
    const p = this.player;
    if (!p) return;
    this.prev = { x: p.transform.x, y: p.transform.y, z: p.transform.z };
    this.samples = [{ x: p.transform.x, z: p.transform.z, tag: 'pre' }];
    this.writers.length = 0;
    this.events.length = 0;
    this.causes.length = 0;
    this.writerNames.length = 0;
    this.inputExpected.x = this.inputExpected.z = 0;
    this.knockbackRaw.x = this.knockbackRaw.z = 0;
    this.pushRaw.x = this.pushRaw.z = 0;
  }

  private collectCauses(tick: number, dy: number): void {
    const p = this.player!;
    const riding = !!this.world.systems.vehicles?.bicycle.riding,
      mounted = !!this.world.systems.mountedGun?.mounted;
    if (riding !== this.wasRiding) {
      this.causes.push({ kind: 'bicycle', detail: riding ? 'mounted' : 'dismounted' });
      this.wasRiding = riding;
    }
    if (mounted !== this.wasMounted) {
      this.causes.push({ kind: 'mounted-gun', detail: mounted ? 'mounted' : 'dismounted' });
      this.wasMounted = mounted;
    }
    if (riding) this.causes.push({ kind: 'bicycle', detail: 'riding' });
    if (mounted || tick - this.lastMountedEvent <= 2) this.causes.push({ kind: 'mounted-gun', detail: 'pose' });
    const vehicles = this.world.systems.vehicles;
    if (
      vehicles?.active != null ||
      p.passengerOf !== undefined ||
      p.hidden === true ||
      riding ||
      tick - this.lastVehicleEvent <= 2
    )
      this.causes.push({ kind: 'vehicle', detail: p.hidden ? 'hidden passenger' : p.passengerOf !== undefined ? 'passenger' : 'vehicle motion' });
    if (tick - this.lastRespawn <= 1 || this.writerNames.some(w => w.startsWith('checkpoint.')))
      this.causes.push({ kind: 'checkpoint', detail: 'respawn/restore' });
    const scriptedWriter = this.writerNames.find(w =>
      /^(l\d\.)?(vehicle\.exit|cellar|teleport|scripted|checkpoint|boarding|shutter)/.test(w) || /\.(cellar|teleport|vehicle\.exit)$/.test(w),
    );
    if (scriptedWriter) this.causes.push({ kind: 'scripted', detail: scriptedWriter });
    if (p.survivor?.scriptedClip) this.causes.push({ kind: 'scripted', detail: `clip=${p.survivor.scriptedClip}` });
    if (this.writerNames.some(w => w === 'special.swept-contact')) this.causes.push({ kind: 'push', detail: 'special.swept-contact' });
    if (this.writerNames.some(w => w.startsWith('cleanup.separation')) || this.movedInPhase('cleanup') > 1e-4)
      if (!this.causes.some(c => c.kind === 'collision-projection' || c.kind === 'collision-fallback'))
        this.causes.push({ kind: 'separation', detail: this.writerNames.find(w => w.startsWith('cleanup.separation')) ?? 'cleanup phase' });
    if (tick - this.lastBlockerChange <= 5) this.causes.push({ kind: 'destruction-collision', detail: 'blocker changed recently' });
    if (Math.abs(dy) > 0.3) this.causes.push({ kind: 'ground', detail: `dy=${dy.toFixed(3)}` });
    if (tick - this.lastAttack <= 1) this.causes.push({ kind: 'attack', detail: this.events.find(e => e.startsWith('infected.attack') || e.startsWith('combat.hit')) ?? 'recent hit' });
    const explained = this.causes.some(c =>
      ['knockback', 'knockback-slide', 'push', 'collision-projection', 'collision-fallback', 'collision-failure', 'separation', 'rescue', 'scripted', 'checkpoint', 'vehicle'].includes(c.kind),
    );
    if (!explained && this.writerNames.length) this.causes.push({ kind: 'writer', detail: this.writerNames.at(-1)! });
  }

  private expectedMotion(dx: number, dz: number): { ex: number; ez: number } {
    const hasNonScripted = this.causes.some(c =>
      ['knockback', 'knockback-slide', 'push', 'collision-projection', 'collision-fallback', 'collision-failure', 'separation', 'rescue'].includes(c.kind),
    );
    const scripted = this.causes.some(c => ['checkpoint', 'vehicle', 'mounted-gun', 'bicycle', 'scripted'].includes(c.kind));
    let ex = this.inputExpected.x,
      ez = this.inputExpected.z;
    const addCapped = (rawX: number, rawZ: number): void => {
      const length = Math.hypot(rawX, rawZ);
      if (length <= 1e-9) return;
      const scale = Math.min(1, this.options.continuousStepM / length);
      ex += rawX * scale;
      ez += rawZ * scale;
    };
    addCapped(this.knockbackRaw.x, this.knockbackRaw.z);
    addCapped(this.pushRaw.x, this.pushRaw.z);
    if (scripted && !hasNonScripted) {
      ex = dx;
      ez = dz;
    }
    return { ex, ez };
  }

  private buildRecord(
    tick: number,
    dx: number,
    dy: number,
    dz: number,
    distance: number,
    ex: number,
    ez: number,
    beyond: number,
    rollingDistance: number,
    rollingExpected: number,
    rollingExcess: number,
  ): CourierJump {
    const p = this.player!;
    const phases: Record<string, string> = {};
    for (let i = 1; i < this.samples.length; i++) {
      const a = this.samples[i - 1]!,
        b = this.samples[i]!;
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > 1e-3) phases[b.tag] = d.toFixed(3);
    }
    const pos = p.transform;
    let nearInfected = 0,
      nearDowned = 0,
      nearCorpses = 0;
    for (const e of this.world.systems.infected?.active ?? []) {
      if (Math.hypot(e.transform.x - pos.x, e.transform.z - pos.z) >= 4) continue;
      if (e.health.current <= 0) {
        if (e.corpse) nearCorpses++;
        else nearDowned++;
      } else if (!e.hidden) nearInfected++;
    }
    const flags = {
      singleTick: distance >= this.options.singleTickM,
      rolling: rollingExcess >= this.options.rollingM,
      beyondExpected: beyond >= this.options.beyondExpectedM,
    };
    const causes = [...this.causes];
    if (!causes.length && distance > 0.15) causes.push({ kind: 'unknown' });
    return {
      tick,
      from: { ...this.prev },
      to: { x: pos.x, y: pos.y, z: pos.z },
      dx,
      dy,
      dz,
      distance,
      expected: { x: ex, z: ez, distance: Math.hypot(ex, ez) },
      beyondExpected: beyond,
      rolling10: { distance: rollingDistance, expected: rollingExpected, excess: rollingExcess },
      causes,
      writers: [...this.writers],
      events: [...this.events],
      phases,
      input: { x: finite(this.world.inputFrame.move.x), z: finite(this.world.inputFrame.move.z) },
      velocity: {
        x: finite(this.world.systems.player?.locomotion.velocity.x ?? p.survivor?.velocity.x ?? 0),
        z: finite(this.world.systems.player?.locomotion.velocity.z ?? p.survivor?.velocity.z ?? 0),
      },
      nearInfected,
      nearDowned,
      nearCorpses,
      flags,
    };
  }

  private endTick(): void {
    const p = this.player;
    if (!p) return;
    const tick = this.world.tick;
    const to = { x: p.transform.x, y: p.transform.y, z: p.transform.z };
    const dx = to.x - this.prev.x,
      dy = to.y - this.prev.y,
      dz = to.z - this.prev.z,
      distance = Math.hypot(dx, dz);
    this.maxSingleTick = Math.max(this.maxSingleTick, distance);
    this.collectCauses(tick, dy);
    const { ex, ez } = this.expectedMotion(dx, dz);
    // Excess actual motion beyond expected: a blocked/reverted move is not a jump, while sideways/extra travel is.
    const beyond = Math.min(distance, Math.hypot(dx - ex, dz - ez));
    this.recent.push({ dx, dz, ex, ez, tick });
    if (this.recent.length > this.options.rollingTicks) this.recent.shift();
    let rollingDistance = 0,
      rollingExpected = 0;
    for (const row of this.recent) {
      rollingDistance += Math.hypot(row.dx, row.dz);
      rollingExpected += Math.hypot(row.ex, row.ez);
    }
    const rollingExcess = rollingDistance - rollingExpected;
    if (distance < 0.15 && beyond < this.options.beyondExpectedM && rollingExcess < this.options.rollingM) {
      if (distance > 0 || beyond > 0) this.ticks.push({ tick, distance, beyond, causes: [] });
      return;
    }
    const record = this.buildRecord(tick, dx, dy, dz, distance, ex, ez, beyond, rollingDistance, rollingExpected, rollingExcess);
    this.jumps.push(record);
    this.ticks.push({ tick, distance, beyond, causes: record.causes.map(c => c.kind) });
  }

  private movedInPhase(tag: string): number {
    const index = this.samples.findIndex(s => s.tag === tag);
    if (index <= 0) return 0;
    const a = this.samples[index - 1]!,
      b = this.samples[index]!;
    return Math.hypot(b.x - a.x, b.z - a.z);
  }
}

export function installCourierJumpProbe(world: SimWorld, options: CourierJumpProbeOptions = {}): CourierJumpProbe {
  return new CourierJumpProbe(world, options);
}
