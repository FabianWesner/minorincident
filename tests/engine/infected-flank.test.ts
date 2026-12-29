/**
 * Flanking infected (src/sim/ai/infected/pursuit.ts): a flanker comes in beside the courier and still closes and
 * strikes; the rules that keep it a threat are pinned here on plain state.
 */
import { describe, expect, test } from 'vitest';
import { flank, flankAim, isFlanker, mayFlank } from '../../src/sim/ai/infected/pursuit';

const agents = Array.from({ length: 400 }, (_, i) => ({ key: i + 1, rng: 1, look: 0 }));
const flanker = agents.find(isFlanker)!;

describe('flanking rules', () => {
  test('about one infected in four is a flanker, for life', () => {
    const count = agents.filter(isFlanker).length;
    expect(count).toBeGreaterThan(70);
    expect(count).toBeLessThan(130);
    for (const a of agents.slice(0, 40)) expect(isFlanker(a)).toBe(isFlanker(a));
  });

  test('no flank inside the commit distance, beyond the far distance, without a speed advantage, after its time, or as a third', () => {
    expect(mayFlank(8, 5.6, 4.5, 0, 0)).toBe(true);
    expect(mayFlank(flank.commitM, 5.6, 4.5, 0, 0)).toBe(false);
    expect(mayFlank(flank.farM + 0.1, 5.6, 4.5, 0, 0)).toBe(false);
    // A body of her own pace would run beside her for ever: it runs straight.
    expect(mayFlank(8, 4.6, 4.5, 0, 0)).toBe(false);
    expect(mayFlank(8, 4.6, 0, 0, 0)).toBe(true);
    expect(mayFlank(8, 5.6, 4.5, flank.maxTicks, 0)).toBe(false);
    expect(mayFlank(8, 5.6, 4.5, 0, flank.maxAtOnce)).toBe(false);
  });

  test('the flank point lies beside her across the line of the chaser, and fades to her at the commit distance', () => {
    const to = { x: 0, z: 0 };
    const far = { ...flankAim(flanker, { x: -10, z: 0 }, to) };
    expect(far.x).toBeCloseTo(0, 9);
    expect(Math.abs(far.z)).toBeCloseTo(flank.sideM, 9);
    const at = { ...flankAim(flanker, { x: -flank.commitM, z: 0 }, to) };
    expect(Math.hypot(at.x, at.z)).toBeLessThan(1e-9);
    // Never 3 m or more from her: out of straight view the flank point still follows her flow field.
    expect(flank.sideM).toBeLessThan(3);
  });
});

/** Kinematic chase of a courier moving +x at `courierMs` by one body of `runMs` starting 12 m behind; returns the ticks
 * until it is within 2.5 m (lunge range) and its bearing off its starting line then (degrees), or null when it never
 * gets there. */
function chase(runMs: number, flanks: boolean, courierMs = 4.5): { ticks: number; offLineDeg: number } | null {
  const courier = { x: 0, z: 0 },
    me = { x: -12, z: 0.01 },
    dt = 1 / 60;
  let flanked = 0;
  for (let tick = 1; tick <= 60 * 60; tick++) {
    courier.x += courierMs * dt;
    const d = Math.hypot(courier.x - me.x, courier.z - me.z);
    if (d <= 2.5) return { ticks: tick, offLineDeg: Math.abs((Math.atan2(me.z - courier.z, courier.x - me.x) * 180) / Math.PI) };
    const flanking = flanks && mayFlank(d, runMs, courierMs, flanked, 0),
      aim = flanking ? flankAim(flanker, me, courier) : courier;
    if (flanking) flanked++;
    const l = Math.hypot(aim.x - me.x, aim.z - me.z) || 1;
    me.x += ((aim.x - me.x) / l) * runMs * dt;
    me.z += ((aim.z - me.z) / l) * runMs * dt;
  }
  return null;
}

describe('a flanker closes and strikes', () => {
  test('behind a running courier a fast flanker reaches lunge range at most a second later than a straight chaser', () => {
    for (const runMs of [5.2, 5.6, 6.2]) {
      const straight = chase(runMs, false)!,
        flanking = chase(runMs, true)!;
      expect(flanking).not.toBeNull();
      expect(flanking.ticks - straight.ticks).toBeLessThanOrEqual(60);
      expect(flanking.ticks).toBeLessThanOrEqual(straight.ticks * 1.15);
    }
  });

  test('at a standing or strolling courier it arrives from the side, no later than a third of a second after a straight chaser', () => {
    for (const courierMs of [0, 1.5]) {
      const straight = chase(5, false, courierMs)!,
        flanking = chase(5, true, courierMs)!;
      expect(straight.offLineDeg).toBeLessThan(1);
      expect(flanking.offLineDeg).toBeGreaterThan(18);
      expect(flanking.ticks - straight.ticks).toBeLessThanOrEqual(20);
    }
  });

  test('a body with no speed advantage chases exactly as before', () => {
    expect(chase(4.9, true)).toEqual(chase(4.9, false));
  });
});
