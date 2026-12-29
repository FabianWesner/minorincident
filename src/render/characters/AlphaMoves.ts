import type { EntitySnapshot } from '../../sim/world/types';
import { infectedTraits, type InfectedSpecialMove } from '../../data/infected';
import type { AlphaType } from '../../data/alphaTypes';
import type { alphaMoveClips } from './crowdClipNames';
import { EntityCache, fixedEpoch, type EpochClock } from '../EntityCache';

export type AlphaMoveClip = (typeof alphaMoveClips)[number] | 'stagger-left';
/** Presentation-only: one authored clip per move; `split` = end of the telegraph, `end` = end of the strike section. */
interface MoveShape {
  clip: AlphaMoveClip;
  split: number;
  end: number;
  activeTicks: number;
  loopTicks?: number;
  /** The strike section follows the ground covered, whatever the distance: he comes down where the leap ends. */
  flight?: true;
}
const shapes: Partial<Record<InfectedSpecialMove, MoveShape>> = {
  'alpha.charge': { clip: 'alpha-charge', split: 0.5, end: 1, activeTicks: 24, loopTicks: 24 },
  'alpha.ground-slam': { clip: 'alpha-slam', split: 0.55, end: 0.64, activeTicks: 6 },
  'alpha.grab-human': { clip: 'alpha-grab', split: 0.5, end: 0.8, activeTicks: 10 },
  'alpha.grab-throw': { clip: 'alpha-heave', split: 0.6, end: 0.72, activeTicks: 8 },
  'alpha.living-missile': { clip: 'alpha-heave', split: 0.6, end: 0.72, activeTicks: 8 },
  'alpha.barrage': { clip: 'alpha-heave', split: 0.55, end: 0.8, activeTicks: 20, loopTicks: 20 },
  'alpha.roar': { clip: 'alpha-roar', split: 0.6, end: 0.74, activeTicks: 8 },
  'alpha.pounce': { clip: 'alpha-pounce', split: 0.4, end: 0.8, activeTicks: 1, flight: true },
  'alpha.shield-bash': { clip: 'alpha-bash', split: 0.6, end: 0.68, activeTicks: 6 },
};
/** Share of a leap that lies behind him `since` ticks after the sim ended it. Stopped short by a body or a wall he still falls the
 * rest of the way. */
export const leapShare = (flight: number, since: number): number => (since > 0 ? Math.min(1, flight + ((1 - flight) * since) / (3 + 20 * (1 - flight))) : flight);
/** Typed Alpha recovery after a special (InfectedSystem.finishSpecial / cancelSpecial: 48 ticks). */
const recoveryTicks = 48;
/** Visible strike after the sim resolves an ordinary hit on the windup's last tick. */
export const alphaStrikeTicks = 27;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
/** A stopped charge closes its half stride, then sinks back into the lowered stance the wind-up left at phase 0.44. */
const strideTicks = 7,
  sinkTicks = 10,
  loweredPhase = 0.44;
function chargeStop(from: number, split: number, age: number): number {
  const closed = from < split + (1 - split) / 2 ? split : 1;
  return age < strideTicks
    ? from + (closed - from) * ease(age / strideTicks)
    : split + (loweredPhase - split) * ease((age - strideTicks) / sinkTicks);
}

/**
 * Which authored Alpha clip a humanoid Alpha shows and at which phase (0..1). Never read by the sim. The ordinary
 * attack shows the coil during the sim windup and keeps the rake/recovery playing for 0.45 s after the strike tick, even
 * though the brain is already back in chase. A special interrupted during its telegraph (roar hit, arm shot) staggers.
 */
export class AlphaMoves {
  constructor(private readonly epochs: EpochClock = fixedEpoch) {}
  private readonly strikes = new EntityCache<number>(() => this.epochs());
  clear(e: EntitySnapshot): void {
    this.strikes.delete(e.id);
  }
  sample(e: EntitySnapshot, renderTick: number, windupSeconds: number, speed: number, flight = 1): { clip: AlphaMoveClip; phase: number } | undefined {
    const b = e.infected;
    if (!b || !infectedTraits(e.archetype)?.alpha || b.state === 'dead' || e.health.current <= 0) {
      this.strikes.delete(e.id);
      return undefined;
    }
    const a = b.specialAttack,
      shape = a ? shapes[a.move] : undefined;
    if (a && shape) {
      this.strikes.delete(e.id);
      if (a.stage === 'telegraph')
        return { clip: shape.clip, phase: shape.split * clamp((renderTick - a.startTick) / Math.max(1, a.activeTick - a.startTick)) };
      if (a.stage === 'active') {
        const age = Math.max(0, renderTick - a.activeTick);
        return {
          clip: shape.clip,
          phase: shape.loopTicks
            ? shape.split + (shape.end - shape.split) * ((age / shape.loopTicks) % 1)
            : shape.split + (shape.end - shape.split) * (shape.flight ? flight : clamp(age / shape.activeTicks)),
        };
      }
      const started = a.recoveryUntil - recoveryTicks,
        r = clamp((renderTick - started) / recoveryTicks);
      // Cancelled before the strike: the telegraph broke (hit during the inhale/reach) and the body reels instead.
      if (started < a.activeTick) return { clip: 'stagger-left', phase: r };
      // Slam, roar, bash and single throws resolve on one tick: their strike section plays at the start of the recovery.
      const from = started - a.activeTick < 4 ? shape.split : shape.end;
      if (shape.flight) return { clip: shape.clip, phase: shape.split + (shape.end - shape.split) * flight + (1 - shape.end) * r };
      if (shape.clip === 'alpha-charge') {
        const last = shape.split + (shape.end - shape.split) * (((started - a.activeTick) / shape.loopTicks!) % 1);
        return { clip: shape.clip, phase: chargeStop(last, shape.split, renderTick - started) };
      }
      return { clip: shape.clip, phase: from + (1 - from) * r };
    }
    if (b.state === 'attack') {
      this.strikes.set(e.id, b.until);
      return { clip: 'alpha-strike', phase: 0.5 * clamp(1 - (b.until - renderTick) / Math.max(1, windupSeconds * 60)) };
    }
    const struck = this.strikes.get(e.id);
    if (struck !== undefined) {
      const since = renderTick - struck;
      if (since >= 0 && since < alphaStrikeTicks) return { clip: 'alpha-strike', phase: 0.5 + (0.5 * since) / alphaStrikeTicks };
      this.strikes.delete(e.id);
    }
    // The Leaper stalks in a half crouch whenever it stands (its look cue: crouched, ready to spring).
    if ((b.alphaType as AlphaType | undefined) === 'leaper' && speed <= 0.06) return { clip: 'alpha-pounce', phase: 0.22 };
    return undefined;
  }
}

/** Silhouette per Alpha type (instance scale, presentation only): Brute biggest, Thrower lanky, Screamer thin, Armoured bulky. */
export const alphaSilhouette: Readonly<Record<AlphaType, readonly [width: number, height: number]>> = {
  brute: [1.16, 1],
  thrower: [0.94, 1],
  // The raised hood reaches 1.79 m in idle. Keep the posed crown near
  // 1.61 m without shrinking the shared Alpha bind pose or gait scale.
  screamer: [0.9, 0.9],
  leaper: [0.97, 1],
  armoured: [1.1, 1],
};
