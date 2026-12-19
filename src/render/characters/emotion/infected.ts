import type { EntitySnapshot } from '../../../sim/world/types';
import { appearanceSample } from '../../../data/crowdAppearance';

type Drive = 'hunger' | 'rage' | 'pain';
const drives = ['hunger', 'rage', 'pain'] as const;
const raging = new Set(['alerted', 'chase', 'attack', 'bite']);
const rates: Record<Drive, [rise: number, fall: number]> = { hunger: [1.5, 0.8], rage: [6, 0.7], pain: [20, 1.6] };

/** The infected repertoire: hunger while drifting, rage on the hunt, pain
 * when hit. Smoothed per body, quantised into the portrait code's free
 * upper bits (the portrait choice stays below 512). */
export class InfectedMoods {
  private readonly book = new Map<number, Float32Array>();
  private last = -1;

  /** 512 x (rage + 16 hunger + 256 pain + 4096 twitch); 0 when not infected. */
  code(e: EntitySnapshot, tick: number): number {
    const state = e.infected?.state;
    if (!state || state === 'dead' || e.health.current <= 0) return 0;
    if (tick < this.last - 60 || tick > this.last + 600) this.book.clear();
    this.last = Math.max(this.last, tick);
    let m = this.book.get(e.id);
    const health = e.health.current / Math.max(1, e.health.max);
    // hunger, rage, pain, previous health, previous tick, temper
    if (!m) {
      const temper = 0.7 + 0.3 * ((appearanceSample(e.id, 49) % 1000) / 999);
      // hunger, rage, pain, previous health, previous tick, temper, next twitch tick, twitch strength
      this.book.set(e.id, (m = new Float32Array([0.6, raging.has(state) ? 1 : 0, 0, health, tick, temper, tick + (e.id % 97), 0])));
    }
    const dt = Math.max(0, Math.min(0.5, (tick - m[4]) / 60));
    if (dt === 0 && m[4] === tick && m[3] === health) return pack(m, tick);
    const hit = health < m[3] - 0.004;
    const temper = m[5];
    const goals = [raging.has(state) ? 0.25 : 0.55 + 0.4 * temper, raging.has(state) ? temper : 0, state === 'stagger' ? 0.8 : 0];
    for (let i = 0; i < 3; i++) {
      const [rise, fall] = rates[drives[i]];
      if (goals[i] !== m[i]) m[i] += (goals[i] - m[i]) * (1 - Math.exp(-dt * (goals[i] > m[i] ? rise : fall)));
    }
    if (hit) m[2] = Math.max(m[2], Math.min(1, 0.6 + (m[3] - health) * 4));
    m[3] = health;
    m[4] = tick;
    // Lid twitches: short spasms at uneven intervals, more often in rage or pain.
    if (tick >= m[6] + 8) {
      const roll = appearanceSample(e.id + Math.floor(m[6]), 50) % 1000;
      m[6] = tick + 25 + (roll % 160) * (1 - 0.6 * Math.max(m[1], m[2]));
      m[7] = 0.5 + 0.5 * ((roll >> 3) % 2);
    }
    return pack(m, tick);
  }
  forget(id: number) {
    this.book.delete(id);
  }
}

/** 512 x (rage + 16 hunger + 256 pain + 4096 twitch), twitch 0..7 (lid closure). */
function pack(m: Float32Array, tick: number) {
  const q = (x: number) => Math.max(0, Math.min(15, Math.round(15 * x)));
  const age = tick - m[6];
  const twitch = age >= 0 && age < 8 ? Math.round(7 * m[7] * (1 - Math.abs(age - 3) / 5)) : 0;
  const code = q(m[1]) + 16 * q(m[0]) + 256 * q(m[2]);
  // Code 0 means "no mood written"; keep at least one hunger step.
  return 512 * ((code || 16) + 4096 * Math.max(0, twitch));
}
