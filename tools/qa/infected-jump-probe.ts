/**
 * Deterministic infected displacement probe. Measures an infected target's per-tick planar motion against the systems
 * that wrote it: authored knockback slides, knockdown fall replay, separation/collision pushes (against living bodies and
 * corpses), ordinary locomotion, and unexplained snaps. Install around a hit scenario to inspect the exact causes.
 */
import { SimPhase, TickSlot } from '../../src/core/SimPhase';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';

export type InfectedCauseKind =
  | 'knockback'
  | 'stagger-root'
  | 'knockdown-fall'
  | 'separation'
  | 'collision'
  | 'vehicle'
  | 'locomotion'
  | 'snap';

export interface InfectedCause {
  kind: InfectedCauseKind;
  metres: number;
  dx: number;
  dz: number;
  detail?: string;
}

export interface InfectedTickRecord {
  tick: number;
  from: { x: number; z: number };
  to: { x: number; z: number };
  dx: number;
  dz: number;
  distance: number;
  causes: InfectedCause[];
  writers: string[];
  near: { infected: number; downed: number; corpses: number };
  zone?: string;
  outcome?: string;
  fall?: { travelM: number; contactKind?: string; started: number; landsAt: number };
  flags: { singleTick: boolean; snap: boolean };
}

export interface InfectedJumpProbeOptions {
  /** Single-tick planar displacement threshold (default 0.15 m). */
  maxStepM?: number;
  /** Unexplained residual displacement treated as a snap (default 0.02 m). */
  snapM?: number;
}

interface RawDelta {
  kind: InfectedCauseKind;
  dx: number;
  dz: number;
  detail?: string;
}

export class InfectedJumpProbe {
  readonly ticks: InfectedTickRecord[] = [];
  maxSingleTick = 0;
  totalPath = 0;
  private readonly options: Required<InfectedJumpProbeOptions>;
  private readonly originalUpdate: SimWorld['update'];
  private readonly originalMethods: { target: object; key: string; value: unknown }[] = [];
  private readonly stops: (() => void)[] = [];
  private disposed = false;
  private prev = { x: 0, z: 0 };
  private raw: RawDelta[] = [];
  private writers: string[] = [];
  private phase = 'pre';
  private inApply = 0;
  private inKnockback = 0;
  private lastWriter = '';
  private tickFall = false;
  private tickResolved: { zone?: string; outcome?: string; fall?: InfectedTickRecord['fall'] } = {};
  private fallUntil = 0;
  private marker: { x: number; z: number } | null = null;

  constructor(
    private readonly world: SimWorld,
    private readonly targetId: number,
    options: InfectedJumpProbeOptions = {},
  ) {
    this.options = {
      maxStepM: options.maxStepM ?? 0.15,
      snapM: options.snapM ?? 0.02,
    };
    const t = world.entities.get(targetId);
    if (t) this.prev = { x: t.transform.x, z: t.transform.z };
    this.originalUpdate = world.update.bind(world);
    this.instrumentSolids();
    this.instrumentKnockback();
    this.instrumentNavigation();
    this.instrumentEvents();
    this.attachPhases();
    world.update = (...args: Parameters<SimWorld['update']>) => {
      this.beginTick();
      const result = this.originalUpdate(...args);
      this.endTick();
      return result;
    };
  }

  /** Current position as the start marker for net authored-travel checks. */
  markStart(): void {
    const t = this.world.entities.get(this.targetId);
    this.marker = t ? { x: t.transform.x, z: t.transform.z } : null;
  }
  /** Net planar travel since `markStart()` (metres). */
  netSinceMark(): number {
    const t = this.world.entities.get(this.targetId);
    if (!t || !this.marker) return 0;
    return Math.hypot(t.transform.x - this.marker.x, t.transform.z - this.marker.z);
  }
  /** Sum of each tick's planar displacement since `markStart()` (metres). */
  pathSinceMark(): number {
    let total = 0;
    for (const row of this.ticks) total += row.distance;
    return total;
  }
  /** Movement attributed to each cause across all recorded ticks. */
  causes(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const row of this.ticks)
      for (const c of row.causes) out[c.kind] = (out[c.kind] ?? 0) + c.metres;
    return out;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const stop of this.stops.splice(0)) stop();
    for (const { target, key, value } of this.originalMethods.splice(0).reverse())
      (target as Record<string, unknown>)[key] = value;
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

  private pos(): { x: number; z: number } | undefined {
    const t = this.world.entities.get(this.targetId);
    return t ? { x: t.transform.x, z: t.transform.z } : undefined;
  }
  private record(kind: InfectedCauseKind, before: { x: number; z: number }, detail?: string): void {
    const after = this.pos();
    if (!after) return;
    const dx = after.x - before.x,
      dz = after.z - before.z;
    if (Math.hypot(dx, dz) > 1e-5) this.raw.push({ kind, dx, dz, detail });
  }
  private classifyWriter(writer: string): InfectedCauseKind {
    if (writer.includes('separation')) return 'separation';
    if (writer.includes('hull') || writer.includes('vehicle')) return 'vehicle';
    if (writer.startsWith('combat.knockback') || writer.startsWith('combat.fall')) return 'knockback';
    return 'collision';
  }

  private instrumentSolids(): void {
    const solids = this.world.solids;
    this.replace(solids, 'wrote', original => (e: unknown, writer: string) => {
      if ((e as EntitySnapshot | undefined)?.id === this.targetId) {
        this.writers.push(writer);
        this.lastWriter = writer;
      }
      return (original as (e: unknown, writer: string) => unknown)(e, writer);
    });
    this.replace(solids, 'relocate', original => (...args: unknown[]) => {
      const [e, , writer] = args as [EntitySnapshot | undefined, unknown, string];
      const tracked = e?.id === this.targetId,
        before = tracked ? this.pos() : undefined;
      const result = (original as (...args: unknown[]) => unknown)(...args);
      if (tracked && before) this.record(this.classifyWriter(writer), before, writer);
      return result;
    });
    this.replace(solids, 'commit', original => () => {
      const before = this.pos();
      const failures = solids.failures;
      const result = (original as () => unknown)();
      if (before && solids.failures !== failures) this.raw.push({ kind: 'collision', dx: 0, dz: 0, detail: 'commit-fallback' });
      if (before) {
        const after = this.pos();
        if (after) {
          const dx = after.x - before.x,
            dz = after.z - before.z;
          if (Math.hypot(dx, dz) > 1e-5)
            this.raw.push({
              kind: this.classifyWriter(this.lastWriter),
              dx,
              dz,
              detail: this.lastWriter ? `commit:${this.lastWriter}` : 'commit',
            });
        }
      }
      return result;
    });
  }

  private instrumentKnockback(): void {
    this.replace(this.world.knockback, 'apply', original => (...args: unknown[]) => {
      const [entity, direction, impulse, ticks, maxStep] = args as [
        EntitySnapshot,
        { x: number; z: number },
        number,
        number | undefined,
        number | undefined,
      ];
      const tracked = entity.id === this.targetId,
        before = tracked ? this.pos() : undefined;
      if (tracked) this.inApply++;
      if (tracked) this.inKnockback++;
      let result: unknown;
      try {
        result = (original as (...a: unknown[]) => unknown)(entity, direction, impulse, ticks, maxStep);
      } finally {
        if (tracked) {
          this.inApply--;
          this.inKnockback--;
        }
      }
      if (tracked && before) {
        const dur = typeof result === 'number' ? result : 0;
        this.record('knockback', before, `impulse=${impulse.toFixed(2)} ticks=${dur} kbTicks=${ticks ?? 1}`);
      }
      return result;
    });
    this.replace(this.world.knockback, 'slide', original => (entity: EntitySnapshot) => {
      const tracked = entity.id === this.targetId,
        before = tracked && !this.inApply ? this.pos() : undefined;
      if (tracked && !this.inApply) this.inKnockback++;
      let result: unknown;
      try {
        result = (original as (e: EntitySnapshot) => unknown)(entity);
      } finally {
        if (tracked && !this.inApply) this.inKnockback--;
      }
      if (before && !this.inApply) {
        const remaining = entity.knockbackSlide?.ticks;
        this.record('knockback', before, remaining === undefined ? 'slide-end' : `slide ticks=${remaining}`);
      }
      return result;
    });
  }

  private instrumentNavigation(): void {
    const ai = this.world.systems.infected;
    const navs = [...new Set([ai?.nav, ai?.infectedNav].filter((n): n is NonNullable<typeof n> => !!n))];
    for (const nav of navs)
      this.replace(nav, 'move', original => (...args: unknown[]) => {
        const [transform, dx, dz] = args as [EntitySnapshot['transform'], number, number];
        const target = this.world.entities.get(this.targetId);
        const tracked = !!target && transform === target.transform && !this.inKnockback;
        const before = tracked ? { x: transform.x, z: transform.z } : undefined;
        const result = (original as (...a: unknown[]) => unknown)(...args);
        if (tracked && before) {
          const ax = transform.x - before.x,
            az = transform.z - before.z;
          if (Math.hypot(ax, az) > 1e-5) {
            let kind: InfectedCauseKind = 'locomotion';
            if (this.phase === 'cleanup' || this.lastWriter.includes('separation')) kind = 'separation';
            else if (
              target.combat?.reaction &&
              this.world.tick >= target.combat.reaction.started &&
              this.world.tick < target.combat.reaction.until &&
              this.phase === 'ai'
            )
              kind = 'stagger-root';
            this.raw.push({ kind, dx: ax, dz: az, detail: `nav:${this.phase} dx=${dx.toFixed(3)} dz=${dz.toFixed(3)}` });
          }
        }
        return result;
      });
  }

  private instrumentEvents(): void {
    const world = this.world;
    const on = <T extends Parameters<SimWorld['events']['on']>[0]>(type: T, fn: (event: unknown) => void): void => {
      this.stops.push(world.events.on(type, fn as never));
    };
    on('combat.resolved', event => {
      const e = event as {
        targetId?: number;
        zone?: string;
        outcome?: string;
        fall?: { travelM: number; contact?: { kind?: string }; started: number; landsAt: number };
      };
      if (e.targetId !== this.targetId) return;
      const fall = e.fall
        ? { travelM: e.fall.travelM, contactKind: e.fall.contact?.kind, started: e.fall.started, landsAt: e.fall.landsAt }
        : undefined;
      this.tickResolved = { zone: e.zone, outcome: e.outcome, fall };
      if (fall) {
        this.tickFall = true;
        this.fallUntil = Math.max(this.fallUntil, fall.landsAt);
      }
    });
  }

  private attachPhases(): void {
    const tags: [string, number][] = [
      ['pre', SimPhase.input - 0.5],
      ['intent', SimPhase.intent + 0.5],
      ['ai', SimPhase.ai - 0.5],
      ['ai-end', SimPhase.ai + 0.9],
      ['physics', SimPhase.physics + 0.5],
      ['knockback-slot', TickSlot.knockback + 0.01],
      ['combat', SimPhase.combat + 0.5],
      ['cleanup', SimPhase.cleanup - 0.05],
      ['cleanup-end', SimPhase.cleanup + 0.2],
      ['followerClamp', TickSlot.followerClamp + 0.05],
      ['facing', TickSlot.facing + 0.05],
      ['solidsCommit', TickSlot.solidsCommit - 0.01],
      ['solidsCommit-end', TickSlot.solidsCommit + 0.05],
      ['publish', TickSlot.motionPublish + 0.5],
    ];
    for (const [tag, order] of tags)
      this.stops.push(
        this.world.events.on(
          'sim.tick',
          () => {
            this.phase = tag === 'pre' ? 'pre' : tag.replace(/-end$/, '');
          },
          order,
        ),
      );
  }

  private beginTick(): void {
    const t = this.world.entities.get(this.targetId);
    if (!t) return;
    this.prev = { x: t.transform.x, z: t.transform.z };
    this.raw = [];
    this.writers = [];
    this.phase = 'pre';
    this.lastWriter = '';
    this.tickFall = false;
    this.tickResolved = {};
  }

  private nearCounts(): { infected: number; downed: number; corpses: number } {
    const t = this.world.entities.get(this.targetId);
    let infected = 0,
      downed = 0,
      corpses = 0;
    if (!t) return { infected, downed, corpses };
    for (const e of this.world.entities.iterate()) {
      if (e.id === t.id || e.faction !== 'infected' || e.hidden) continue;
      if (Math.hypot(e.transform.x - t.transform.x, e.transform.z - t.transform.z) >= 3) continue;
      if (e.health.current <= 0) {
        if (e.corpse) corpses++;
        else downed++;
      } else infected++;
    }
    return { infected, downed, corpses };
  }

  private endTick(): void {
    const t = this.world.entities.get(this.targetId);
    if (!t) return;
    const tick = this.world.tick,
      from = this.prev,
      to = { x: t.transform.x, z: t.transform.z },
      dx = to.x - from.x,
      dz = to.z - from.z,
      distance = Math.hypot(dx, dz);
    const near = this.nearCounts();
    const raw = [...this.raw];
    let causes: InfectedCause[];
    if (this.tickFall) {
      // Fall planning moves, resets to the pre-hit pose and replays the whole landing in this tick: its net movement
      // is the fall root motion, not the planning sweeps that happened before the replay.
      causes = [
        {
          kind: 'knockdown-fall',
          metres: distance,
          dx,
          dz,
          detail: this.tickResolved.fall ? `travel=${this.tickResolved.fall.travelM.toFixed(2)}` : 'fall',
        },
        ...raw
          .filter(c => c.kind === 'separation' || c.kind === 'vehicle' || c.kind === 'collision')
          .map(c => ({ kind: c.kind, metres: Math.hypot(c.dx, c.dz), dx: c.dx, dz: c.dz, ...(c.detail ? { detail: c.detail } : {}) })),
      ];
    } else {
      let sx = 0,
        sz = 0;
      causes = [];
      for (const c of raw) {
        sx += c.dx;
        sz += c.dz;
        const kind = c.kind === 'knockback' && tick < this.fallUntil ? 'knockdown-fall' : c.kind;
        causes.push({ kind, metres: Math.hypot(c.dx, c.dz), dx: c.dx, dz: c.dz, ...(c.detail ? { detail: c.detail } : {}) });
      }
      const rx = dx - sx,
        rz = dz - sz,
        residual = Math.hypot(rx, rz);
      if (residual > (distance > 0 ? Math.min(this.options.snapM, distance * 0.5) : this.options.snapM)) {
        causes.push({
          kind: 'snap',
          metres: residual,
          dx: rx,
          dz: rz,
          detail: `unexplained residual ${residual.toFixed(3)}m (phase ${this.phase})`,
        });
      }
    }
    const record: InfectedTickRecord = {
      tick,
      from: { ...from },
      to: { ...to },
      dx,
      dz,
      distance,
      causes,
      writers: [...new Set(this.writers)],
      near,
      ...(this.tickResolved.zone ? { zone: this.tickResolved.zone } : {}),
      ...(this.tickResolved.outcome ? { outcome: this.tickResolved.outcome } : {}),
      ...(this.tickResolved.fall ? { fall: this.tickResolved.fall } : {}),
      flags: {
        singleTick: distance > this.options.maxStepM + 1e-9,
        snap: causes.some(c => c.kind === 'snap'),
      },
    };
    if (distance > 0 || causes.length || this.tickResolved.zone) this.ticks.push(record);
    this.maxSingleTick = Math.max(this.maxSingleTick, distance);
    this.totalPath += distance;
    this.prev = to;
  }
}

export function installInfectedJumpProbe(
  world: SimWorld,
  targetId: number,
  options: InfectedJumpProbeOptions = {},
): InfectedJumpProbe {
  return new InfectedJumpProbe(world, targetId, options);
}
