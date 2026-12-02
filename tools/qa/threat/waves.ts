import { observeAttackStarts } from './attackStarts';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { RunnerLevel } from '../../sim-runner/levels';
import { levelWaveHooks } from '../acceptance/levels/waveHooks';
import type { Wave, WaveHookContext } from './waveHooks';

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
  private readonly cursors = { l4: 0, l6: 0, l8: 0 };
  private readonly edgeQueues = new Map<number, { wave: Wave; remaining: number }[]>();
  constructor(
    private readonly world: SimWorld,
    private readonly level: RunnerLevel,
    private readonly identity: (e: EntitySnapshot) => string,
    private readonly enabled = true,
  ) {
    if (!enabled) return;
    observeAttackStarts(world, (sourceId, targetId, tick) => {
      if (targetId !== 1) return;
      const e = world.entities.get(sourceId);
      if (e) this.attacks.set(identity(e), tick);
    });
    world.events.on('l2.doorsOpen', e => {
      if (e.type === 'l2.doorsOpen') this.wave('market-ambush', e.tick, 'l2.doorsOpen');
    });
    levelWaveHooks[this.level]?.bind?.(this.hookContext());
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
    levelWaveHooks[this.level]?.beforeTick?.(this.hookContext());
  }
  afterTick(): void {
    if (!this.enabled) return;
    const w = this.world,
      state = w.systems.missions!.state,
      t = w.tick;
    const rescue = state.l2;
    if (rescue?.doorsOpenAt) {
      const wave = this.wave('market-ambush', rescue.doorsOpenAt, 'l2.doorsOpen', rescue.ambush.length);
      for (const [i, q] of rescue.ambush.entries()) this.add(wave, q.id, String(i));
    }
    const station = state.l3;
    if (station)
      for (const group of new Set(station.waves.map(q => q.wave))) {
        const entries = station.waves.filter(q => q.wave === group),
          start = Math.min(...entries.map(q => q.at));
        if (t < start || (station.phase !== 'attack' && !entries.some(q => q.id))) continue;
        const wave = this.wave(`station-${group}`, start, 'L3 scheduled wave.at (before admission)', entries.length);
        wave.scheduledUntil = Math.max(...entries.map(q => q.at));
        for (const [i, q] of entries.entries()) this.add(wave, q.id, String(i));
      }
    levelWaveHooks[this.level]?.afterTick?.(this.hookContext());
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
      const acceptanceWave =
        wave.key === 'market-ambush' ||
        wave.key.startsWith('station-') ||
        wave.key.startsWith('breach-') ||
        wave.key.startsWith('l6.breach') ||
        wave.key.startsWith('tunnel-breach') ||
        wave.key === 'dispersal-assault' ||
        wave.key.startsWith('war-0@');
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
      receipt.flags = levelWaveHooks[this.level]?.finish?.(this.hookContext(), receipt, baseFlags) ?? baseFlags;
      return receipt;
    });
  }
}
