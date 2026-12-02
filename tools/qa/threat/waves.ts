import { observeAttackStarts } from './attackStarts';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { RunnerLevel } from '../../sim-runner/levels';
import { levelQaPackages } from '../acceptance/levels/registry';
import type { Wave, WaveHookContext, LevelWaveHook, WavePrefix } from './waveHooks';

export interface WaveReceipt {
  key: string;
  source: string;
  startSeconds: number;
  observedSeconds: number;
  expected: number | null;
  spawned: number;
  firstAttackSeconds: number | null;
  members: string[];
  flags: string[];
  visibleWithinTwoSeconds: number;
  spawnedWithinEighteenSeconds: number;
  scheduledStreamSeconds: number;
  outletCohorts?: { outlet: number; spawned: number }[];
}
export function waveFlags(wave: Pick<WaveReceipt, 'firstAttackSeconds' | 'observedSeconds' | 'spawned'>): string[] {
  if (wave.spawned < 3) return ['WAVE_FEWER_THAN_THREE_COHORT_MEMBERS'];
  if (wave.firstAttackSeconds !== null) return wave.firstAttackSeconds > 20 ? ['WAVE_FIRST_ATTACK_OVER_20_SECONDS'] : [];
  return [wave.observedSeconds > 20 ? 'WAVE_NO_ATTACK_WITHIN_20_SECONDS' : 'WAVE_OBSERVATION_ENDED_BEFORE_ATTACK'];
}

/** Starts come from native controller clocks/events, never the first successfully spawned/nearby identity.
 * Resident street populations in L5/L7/L9 are not announced waves. */
export class WaveObserver {
  private readonly waves = new Map<string, Wave>();
  private readonly assigned = new Set<string>();
  private readonly attacks = new Map<string, number>();
  private readonly cursors: Record<string, number> = {};
  private readonly hooks: LevelWaveHook[];
  private readonly acceptancePrefixes: WavePrefix[];
  private readonly edgeQueues = new Map<number, { wave: Wave; remaining: number }[]>();
  constructor(
    private readonly world: SimWorld,
    private readonly level: RunnerLevel,
    private readonly identity: (e: EntitySnapshot) => string,
    private readonly enabled = true,
  ) {
    const policies = levelQaPackages();
    this.hooks = policies.filter(qa => qa.wave.shared || qa.id === this.level).map(qa => qa.wave.hooks);
    this.acceptancePrefixes = policies.flatMap(qa => qa.wave.acceptance);
    if (!enabled) return;
    observeAttackStarts(world, (sourceId, targetId, tick) => {
      if (targetId !== 1) return;
      const e = world.entities.get(sourceId);
      if (e) this.attacks.set(identity(e), tick);
    });
    for (const hook of this.hooks) hook.bind?.(this.hookContext());
  }
  private hookContext(): WaveHookContext {
    return {
      world: this.world,
      identity: this.identity,
      wave: this.wave.bind(this),
      findWave: key => this.waves.get(key),
      add: this.add.bind(this),
      cursors: this.cursors,
      edgeQueues: this.edgeQueues,
    };
  }
  private wave(key: string, start: number, source: string, expected: number | null = null): Wave {
    let wave = this.waves.get(key);
    if (!wave) {
      wave = {
        key,
        start,
        source,
        expected,
        members: new Map(),
        firstAttack: null,
        births: new Map(),
        visible: new Set(),
        scheduledUntil: start,
      };
      this.waves.set(key, wave);
    } else if (wave.expected === null && expected !== null) wave.expected = expected;
    return wave;
  }
  private add(wave: Wave, id: number, ledger: string): boolean {
    const key = `${wave.key}/${ledger}`;
    if (this.assigned.has(key) || id <= 0) return false;
    const e = this.world.entities.get(id);
    if (!e?.infected) return false;
    const token = this.identity(e);
    wave.members.set(token, id);
    wave.births.set(token, this.world.tick);
    this.assigned.add(key);
    return true;
  }
  beforeTick(): void {
    if (!this.enabled || this.world.systems.missions!.state.phase !== 'playing') return;
    for (const hook of this.hooks) hook.beforeTick?.(this.hookContext());
  }
  afterTick(): void {
    if (!this.enabled) return;
    const w = this.world,
      t = w.tick;
    for (const hook of this.hooks) hook.afterTick?.(this.hookContext());
    for (const wave of this.waves.values())
      for (const [token, id] of wave.members) {
        const contact = this.attacks.get(token);
        if (wave.firstAttack === null && contact !== undefined && contact >= wave.start) wave.firstAttack = (contact - wave.start) / 60;
        const e = w.entities.get(id);
        if (
          t <= wave.start + 120 &&
          e?.infected &&
          this.identity(e) === token &&
          e.health.current > 0 &&
          !e.hidden &&
          !e.pendingAdmission &&
          w.systems.infected!.director.inFrame(e.transform)
        )
          wave.visible.add(token);
      }
  }
  finish(): WaveReceipt[] {
    return [...this.waves.values()].map(wave => {
      const acceptanceWave = this.acceptancePrefixes.some(rule =>
        rule.exact ? wave.key === rule.prefix : wave.key.startsWith(rule.prefix),
      );
      const receipt: WaveReceipt = {
        key: wave.key,
        source: wave.source,
        startSeconds: wave.start / 60,
        observedSeconds: Math.max(0, this.world.tick - wave.start) / 60,
        expected: wave.expected,
        spawned: wave.members.size,
        firstAttackSeconds: wave.firstAttack,
        members: [...wave.members.keys()],
        flags: [],
        scheduledStreamSeconds: (wave.scheduledUntil - wave.start) / 60,
        visibleWithinTwoSeconds: wave.visible.size,
        spawnedWithinEighteenSeconds: [...wave.births.values()].filter(tick => tick <= wave.start + 18 * 60).length,
      };
      const baseFlags = acceptanceWave ? waveFlags(receipt) : [];
      receipt.flags = baseFlags;
      for (const hook of this.hooks) receipt.flags = hook.finish?.(this.hookContext(), receipt, baseFlags) ?? receipt.flags;
      return receipt;
    });
  }
}
